import json
import os
import re
import threading
import time
from contextlib import contextmanager
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path

import mysql.connector
from mysql.connector import Error

from app_logging import log_db_event, shorten_payload, shorten_sql
from request_context import get_school_id, get_tenant_id
from tenant_config import get_tenant_by_id, is_multi_tenant_mode

DEFAULT_DB_CONFIG = {
    "host": os.getenv("ERP_DB_HOST", "127.0.0.1"),
    "port": int(os.getenv("ERP_DB_PORT", "3306")),
    "database": os.getenv("ERP_DB_NAME", "management_software"),
    "user": os.getenv("ERP_DB_USER", "root"),
    "password": os.getenv("ERP_DB_PASSWORD", "123456"),
}

DEFAULT_MASTER_DB_CONFIG = {
    "host": os.getenv("ERP_MASTER_DB_HOST", DEFAULT_DB_CONFIG["host"]),
    "port": int(os.getenv("ERP_MASTER_DB_PORT", str(DEFAULT_DB_CONFIG["port"]))),
    "database": os.getenv("ERP_MASTER_DB_NAME", "erp_master"),
    "user": os.getenv("ERP_MASTER_DB_USER", DEFAULT_DB_CONFIG["user"]),
    "password": os.getenv("ERP_MASTER_DB_PASSWORD", DEFAULT_DB_CONFIG["password"]),
}

SCHEMA_SNAPSHOT_PATH = Path(__file__).with_name("database_schema_snapshot.json")
SCHEMA_SQL_PATH = Path(__file__).with_name("management_software_schema.sql")
COLUMN_SNAPSHOT_PATH = Path(__file__).with_name("database_columns_snapshot.json")
_SCHEMA_MAINTENANCE = ContextVar('company_schema_maintenance', default=False)
DB_CONFIG_PATH = Path(__file__).with_name("db_config.json")
MASTER_DB_CONFIG_PATH = Path(__file__).with_name("master_db_config.json")

DB_NAME_PATTERN = re.compile(r"^[A-Za-z0-9_]+$")
SCHEMA_WRITE_PATTERN = re.compile(
    r"^\s*(CREATE\s+(?:DATABASE|TABLE|SCHEMA)|ALTER\s+TABLE|DROP\b|TRUNCATE\b)",
    re.IGNORECASE,
)
IDEMPOTENT_SCHEMA_PROBE_PATTERN = re.compile(
    r"^\s*CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b",
    re.IGNORECASE,
)

LEGACY_CASE_TABLE_NAMES = {
    "erp_sessions": "ERP_Sessions",
    "erp_users": "ERP_Users",
    "exams_absents": "Exams_Absents",
    "exams_credits": "Exams_Credits",
    "exams_grades": "Exams_Grades",
    "exams_marks": "Exams_Marks",
    "exams_marks_grades": "Exams_Marks_Grades",
    "exams_pd_exams_list": "Exams_PD_Exams_List",
    "exams_pd_papernamesandmaxpassmarks": "Exams_PD_PaperNamesAndMaxPassMarks",
    "exams_pd_total_papers": "Exams_PD_Total_Papers",
    "fee_consessions": "Fee_Consessions",
    "fees_feestransactions": "Fees_feesTransactions",
    "fees_studentfeesstructure": "Fees_StudentFeesStructure",
    "notification_read_status": "Notification_Read_Status",
    "parent_details": "Parent_Details",
    "parent_notification_read_status": "Parent_Notification_Read_Status",
    "parent_notifications": "Parent_Notifications",
    "parent_student_map": "Parent_Student_Map",
    "primarydata_courses": "PrimaryData_Courses",
    "primarydata_sections": "Primarydata_Sections",
    "school_notifications": "School_Notifications",
    "stud_attendance_abscents": "Stud_Attendance_Abscents",
    "stud_attendance_course": "Stud_Attendance_Course",
    "studacademicdetails": "StudAcademicDetails",
    "student_categories": "Student_Categories",
    "studentimages": "StudentImages",
    "users": "Users",
}

CODE_CASE_TABLE_ALIASES = {
    "erp_user_page_access": {"ERP_User_Page_Access"},
    "exams_marks": {"Exams_Marks"},
    "exams_pd_exams_list": {"Exams_PD_Exams_List"},
    "exams_pd_total_papers": {"Exams_PD_Total_Papers"},
    "fee_consessions": {"Fee_Consessions"},
    "fees_feestransactions": {"Fees_feesTransactions"},
    "fees_studentfeesstructure": {"Fees_StudentFeesStructure"},
    "parent_details": {"Parent_Details"},
    "parent_notification_read_status": {"Parent_Notification_Read_Status"},
    "parent_notifications": {"Parent_Notifications"},
    "parent_student_map": {"Parent_Student_Map"},
    "primarydata_courses": {"PrimaryData_Courses"},
    "primarydata_sections": {"Primarydata_Sections"},
    "school_notifications": {"School_Notifications"},
    "stud_attendance_abscents": {"Stud_Attendance_Abscents"},
    "stud_attendance_course": {"Stud_Attendance_Course"},
    "studacademicdetails": {"StudAcademicDetails"},
    "studdetails": {"StudDetails"},
    "student_categories": {"Student_Categories"},
    "studentimages": {"StudentImages"},
}

LEGACY_EXAM_TABLE_NAMES = {
    lower_name: legacy_name
    for lower_name, legacy_name in LEGACY_CASE_TABLE_NAMES.items()
    if lower_name.startswith("exams_")
}

_CASE_COMPAT_READY_DATABASES: set[str] = set()
_CASE_COMPAT_IN_PROGRESS = False
SETUP_CACHE_TTL_SECONDS = max(30, int(os.getenv("ERP_SETUP_CACHE_TTL_SECONDS", "600") or "600"))
_SETUP_CACHE: dict[str, tuple[float, dict[str, object], object]] = {}
_SETUP_CACHE_LOCK = threading.Lock()


def _env_int(name: str, default: int, *, minimum: int = 0) -> int:
    try:
        return max(minimum, int(os.getenv(name, str(default)) or str(default)))
    except (TypeError, ValueError):
        return max(minimum, default)


def is_production_safe_mode() -> bool:
    if is_multi_tenant_mode() and get_tenant_id():
        return True  # School runtime accounts never perform schema maintenance.
    if _SCHEMA_MAINTENANCE.get():
        return False
    return str(os.getenv("PRODUCTION_SAFE_MODE", "false")).strip().lower() in {"1", "true", "yes", "on"}


@contextmanager
def schema_maintenance():
    """Internal company provisioning/CLI scope; never a process-wide env toggle."""
    if is_multi_tenant_mode() and get_tenant_id():
        raise RuntimeError('School requests cannot enter company schema maintenance')
    token = _SCHEMA_MAINTENANCE.set(True)
    try:
        yield
    finally:
        _SCHEMA_MAINTENANCE.reset(token)


def is_schema_write_sql(operation: object) -> bool:
    return bool(SCHEMA_WRITE_PATTERN.match(str(operation or "")))


def is_idempotent_schema_probe_sql(operation: object) -> bool:
    return bool(IDEMPOTENT_SCHEMA_PROBE_PATTERN.match(str(operation or "")))


def assert_schema_writes_allowed(operation: object, *, action: str = "schema write") -> None:
    if is_production_safe_mode() and is_schema_write_sql(operation):
        log_db_event(
            "schema_write_blocked",
            level="ERROR",
            action=action,
            sql=shorten_sql(operation),
            production_safe_mode=True,
        )
        raise RuntimeError(f"{action} is blocked while PRODUCTION_SAFE_MODE=true")


class LoggedCursor:
    def __init__(self, cursor):
        self._cursor = cursor

    def __enter__(self):
        entered = self._cursor.__enter__() if hasattr(self._cursor, "__enter__") else self._cursor
        return self if entered is self._cursor else entered

    def __exit__(self, exc_type, exc_val, exc_tb):
        if hasattr(self._cursor, "__exit__"):
            return self._cursor.__exit__(exc_type, exc_val, exc_tb)
        self.close()
        return False

    def execute(self, operation, params=None, *args, **kwargs):
        started = time.perf_counter()
        try:
            if is_production_safe_mode() and is_idempotent_schema_probe_sql(operation):
                log_db_event(
                    "schema_probe_skipped",
                    level="WARNING",
                    action="query_execute",
                    sql=shorten_sql(operation),
                    production_safe_mode=True,
                )
                return 0
            assert_schema_writes_allowed(operation, action="query_execute")
            return self._cursor.execute(operation, params, *args, **kwargs)
        except Exception as exc:
            sensitive = is_multi_tenant_mode() or "coe_" in str(operation).lower()
            log_db_event(
                "query_execute",
                success=False,
                duration_ms=round((time.perf_counter() - started) * 1000, 2),
                sql=shorten_sql(operation),
                params='[redacted]' if sensitive else shorten_payload(params),
                error=f'{type(exc).__name__} ({getattr(exc, "errno", "")})' if sensitive else str(exc),
            )
            raise

    def executemany(self, operation, seq_params, *args, **kwargs):
        started = time.perf_counter()
        try:
            assert_schema_writes_allowed(operation, action="query_executemany")
            return self._cursor.executemany(operation, seq_params, *args, **kwargs)
        except Exception as exc:
            sensitive = is_multi_tenant_mode() or "coe_" in str(operation).lower()
            log_db_event(
                "query_executemany",
                success=False,
                duration_ms=round((time.perf_counter() - started) * 1000, 2),
                sql=shorten_sql(operation),
                params='[redacted]' if sensitive else shorten_payload(seq_params),
                error=f'{type(exc).__name__} ({getattr(exc, "errno", "")})' if sensitive else str(exc),
            )
            raise

    def __iter__(self):
        return iter(self._cursor)

    def __getattr__(self, name):
        return getattr(self._cursor, name)


class LoggedConnection:
    def __init__(self, connection):
        self._connection = connection

    def __enter__(self):
        entered = self._connection.__enter__() if hasattr(self._connection, "__enter__") else self._connection
        return self if entered is self._connection else entered

    def __exit__(self, exc_type, exc_val, exc_tb):
        if hasattr(self._connection, "__exit__"):
            return self._connection.__exit__(exc_type, exc_val, exc_tb)
        self.close()
        return False

    def cursor(self, *args, **kwargs):
        return LoggedCursor(self._connection.cursor(*args, **kwargs))

    def commit(self):
        return self._connection.commit()

    def rollback(self):
        log_db_event("transaction_rollback", level="WARNING")
        return self._connection.rollback()

    def close(self):
        return self._connection.close()

    def __getattr__(self, name):
        return getattr(self._connection, name)


def load_db_config() -> dict[str, object]:
    config = DEFAULT_DB_CONFIG.copy()
    if DB_CONFIG_PATH.exists():
        try:
            stored_config = json.loads(DB_CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(stored_config, dict):
                config.update(stored_config)
        except json.JSONDecodeError:
            pass
    env_overrides = {
        "host": os.getenv("ERP_DB_HOST"),
        "port": os.getenv("ERP_DB_PORT"),
        "database": os.getenv("ERP_DB_NAME"),
        "user": os.getenv("ERP_DB_USER"),
        "password": os.getenv("ERP_DB_PASSWORD"),
    }
    for key, value in env_overrides.items():
        if value is not None:
            config[key] = value
    config["port"] = int(config.get("port", 3306) or 3306)
    return config


DB_CONFIG = load_db_config()


def load_master_db_config() -> dict[str, object]:
    config = DEFAULT_MASTER_DB_CONFIG.copy()
    if MASTER_DB_CONFIG_PATH.exists():
        try:
            stored_config = json.loads(MASTER_DB_CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(stored_config, dict):
                config.update(stored_config)
        except json.JSONDecodeError:
            pass
    env_overrides = {
        "host": os.getenv("ERP_MASTER_DB_HOST"),
        "port": os.getenv("ERP_MASTER_DB_PORT"),
        "database": os.getenv("ERP_MASTER_DB_NAME"),
        "user": os.getenv("ERP_MASTER_DB_USER"),
        "password": os.getenv("ERP_MASTER_DB_PASSWORD"),
    }
    for key, value in env_overrides.items():
        if value is not None:
            config[key] = value
    config["port"] = int(config.get("port", 3306) or 3306)
    return config


MASTER_DB_CONFIG = load_master_db_config()


def refresh_db_config() -> dict[str, object]:
    global DB_CONFIG
    DB_CONFIG = load_db_config()
    return DB_CONFIG


def refresh_master_db_config() -> dict[str, object]:
    global MASTER_DB_CONFIG
    MASTER_DB_CONFIG = load_master_db_config()
    return MASTER_DB_CONFIG


def save_db_config(config: dict[str, object]) -> dict[str, object]:
    cleaned = {
        "host": str(config.get("host", "127.0.0.1")).strip() or "127.0.0.1",
        "port": int(config.get("port", 3306) or 3306),
        "database": str(config.get("database", "")).strip(),
        "user": str(config.get("user", "root")).strip() or "root",
        "password": str(config.get("password", "")),
    }
    validate_database_name(cleaned["database"])
    DB_CONFIG_PATH.write_text(json.dumps(cleaned, indent=2), encoding="utf-8")
    return refresh_db_config()


def save_master_db_config(config: dict[str, object]) -> dict[str, object]:
    cleaned = {
        "host": str(config.get("host", "127.0.0.1")).strip() or "127.0.0.1",
        "port": int(config.get("port", 3306) or 3306),
        "database": str(config.get("database", "erp_master")).strip() or "erp_master",
        "user": str(config.get("user", "root")).strip() or "root",
        "password": str(config.get("password", "")),
    }
    validate_database_name(cleaned["database"])
    MASTER_DB_CONFIG_PATH.write_text(json.dumps(cleaned, indent=2), encoding="utf-8")
    return refresh_master_db_config()


def is_database_configured() -> bool:
    config = refresh_db_config()
    has_explicit_config = DB_CONFIG_PATH.exists() or any(
        os.getenv(key) is not None
        for key in ("ERP_DB_HOST", "ERP_DB_NAME", "ERP_DB_USER", "ERP_DB_PASSWORD")
    )
    return bool(has_explicit_config and config.get("database") and config.get("host") and config.get("user"))


def is_master_database_configured() -> bool:
    config = refresh_master_db_config()
    has_explicit_config = MASTER_DB_CONFIG_PATH.exists() or any(
        os.getenv(key) is not None
        for key in ("ERP_MASTER_DB_HOST", "ERP_MASTER_DB_NAME", "ERP_MASTER_DB_USER", "ERP_MASTER_DB_PASSWORD")
    )
    return bool(has_explicit_config and config.get("database") and config.get("host") and config.get("user"))


def validate_database_name(database_name: str) -> str:
    database_name = (database_name or "").strip()
    if not database_name:
        raise ValueError("Database name is required")
    if not DB_NAME_PATTERN.fullmatch(database_name):
        raise ValueError("Database name can only contain letters, numbers, and underscores")
    return database_name


def _merge_config(base_config: dict[str, object], overrides: dict[str, object] | None = None) -> dict[str, object]:
    config = base_config.copy()
    if overrides:
        config.update(overrides)
    config["port"] = int(config.get("port", 3306) or 3306)
    return config


def _strip_connection_metadata(config: dict[str, object]) -> dict[str, object]:
    cleaned = config.copy()
    # These values are useful for routing and logging, but mysql.connector does not accept them.
    cleaned.pop("school_id", None)
    cleaned.pop("school_code", None)
    cleaned.pop("school_name", None)
    cleaned.pop("branch_code", None)
    cleaned.pop("display_name", None)
    cleaned.pop("tenant_id", None)
    cleaned.pop("database_url", None)
    cleaned.pop("master_database_name", None)
    return cleaned


def _pool_key(config: dict[str, object], tenant_id: str) -> str:
    return "|".join([
        tenant_id,
        str(config.get("host") or ""),
        str(config.get("port") or ""),
        str(config.get("database") or ""),
        str(config.get("user") or ""),
    ])


def _pooled_connection(config: dict[str, object], tenant_id: str):
    from connection_budget import connections
    return connections.acquire(_strip_connection_metadata(config), tenant_id)


def clear_tenant_connection_pools() -> None:
    from connection_budget import connections
    connections.clear()


def clear_setup_cache(tenant_key: str | None = None) -> None:
    with _SETUP_CACHE_LOCK:
        if tenant_key:
            _SETUP_CACHE.pop(tenant_key, None)
            return
        _SETUP_CACHE.clear()


def _active_setup_cache_key(connection=None) -> str:
    tenant_id = get_tenant_id() or get_school_id() or ""
    if tenant_id:
        return f"tenant:{tenant_id}"
    database_name = ""
    if connection is not None:
        cursor = None
        try:
            cursor = connection.cursor()
            cursor.execute("SELECT DATABASE()")
            row = cursor.fetchone()
            database_name = str((row[0] if isinstance(row, tuple) else row) or "")
        except Exception:
            database_name = ""
        finally:
            try:
                if cursor:
                    cursor.close()
            except Exception:
                pass
    return f"database:{database_name or DB_CONFIG.get('database') or 'default'}"


def _fetch_setup_cache_payload(connection) -> dict[str, object]:
    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]

        cursor.execute("SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section")
        section_rows = cursor.fetchall()
        sections = [row["Section"] for row in section_rows if row.get("Section")]
        sections_by_course: dict[str, list[str]] = {}
        for row in section_rows:
            course = str(row.get("Course") or "")
            section = row.get("Section")
            if course and section:
                sections_by_course.setdefault(course, []).append(section)

        academic_year = ""
        academic_years: list[str] = []
        for table_name, column_name in (("academicyear", "AcademicYear"), ("academicyears", "AcademicYears")):
            try:
                cursor.execute(f"SELECT {column_name} FROM {table_name}")
                values = [row[column_name] for row in cursor.fetchall() if row.get(column_name)]
                if values:
                    if not academic_year:
                        academic_year = str(values[0] or "")
                    academic_years.extend(str(value) for value in values)
            except Exception:
                try:
                    cursor.fetchall()
                except Exception:
                    pass

        exam_names: list[str] = []
        for sql, column_name in (
            ("SELECT Attended_Exam FROM primarydata_attended_exams ORDER BY Attended_Exam", "Attended_Exam"),
            ("SELECT DISTINCT Exam FROM Exams_PD_Exams_List ORDER BY Exam", "Exam"),
            ("SELECT DISTINCT Exam FROM exams_pd_exams_list ORDER BY Exam", "Exam"),
        ):
            try:
                cursor.execute(sql)
                exam_names.extend(str(row[column_name]) for row in cursor.fetchall() if row.get(column_name))
            except Exception:
                try:
                    cursor.fetchall()
                except Exception:
                    pass

        return {
            "courses": list(dict.fromkeys(str(item) for item in courses if item)),
            "sections": list(dict.fromkeys(str(item) for item in sections if item)),
            "sections_by_course": sections_by_course,
            "academic_year": academic_year,
            "academic_years": list(dict.fromkeys(item for item in academic_years if item)),
            "exam_names": list(dict.fromkeys(item for item in exam_names if item)),
            "ttl_seconds": SETUP_CACHE_TTL_SECONDS,
            "cached_at": time.time(),
        }
    finally:
        cursor.close()


def get_cached_setup_data(connection=None) -> dict[str, object]:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        raise RuntimeError("Database connection failed")
    try:
        cache_key = _active_setup_cache_key(connection)
        # Other backend workers have independent memory caches. Compare the
        # tenant-local sample ledger before reusing setup loaded by any worker.
        sample_revision = None
        tenant = get_tenant_by_id(get_tenant_id()) if get_tenant_id() else None
        if tenant and tenant.settings.get('sample_data_eligible') is True:
            cursor = connection.cursor()
            try:
                cursor.execute('SELECT state,batch,updated_at FROM school_sample_data WHERE id=1')
                sample_revision = cursor.fetchone()
            finally:
                cursor.close()
        now = time.time()
        with _SETUP_CACHE_LOCK:
            cached = _SETUP_CACHE.get(cache_key)
            if cached and now - cached[0] <= SETUP_CACHE_TTL_SECONDS and (cached[2] if len(cached) > 2 else None) == sample_revision:
                return dict(cached[1])
        payload = _fetch_setup_cache_payload(connection)
        with _SETUP_CACHE_LOCK:
            _SETUP_CACHE[cache_key] = (now, payload, sample_revision)
        return dict(payload)
    finally:
        if owns_connection:
            connection.close()


def get_master_db_connection(use_database: bool = True, overrides: dict[str, object] | None = None):
    config = _strip_connection_metadata(_merge_config(refresh_master_db_config(), overrides))

    try:
        if use_database:
            validate_database_name(str(config.get("database", "")).strip())
        else:
            config.pop("database", None)
        from connection_budget import connections
        connection = connections.acquire(config, '__company__')
        if connection.is_connected():
            return LoggedConnection(connection)
    except (Error, ValueError) as e:
        log_db_event("connection_error", error=str(e), database=config.get("database") if use_database else "", scope="master")
        print(f"Error while connecting to master MySQL: {e}")
        return None


def get_provisioning_connection(database_name=None, *, host=None, port=None):
    """Separate maintenance credentials; never used by school runtime routing."""
    config = refresh_db_config().copy()
    for key in ('host', 'port', 'user', 'password'):
        value = os.getenv('ERP_PROVISION_DB_' + key.upper())
        if value is not None:
            config[key] = value
    config['host'] = host or config['host']
    config['port'] = int(port or config['port'])
    if database_name:
        config['database'] = validate_database_name(database_name)
    else:
        config.pop('database', None)
    from connection_budget import connections
    return LoggedConnection(connections.acquire(_strip_connection_metadata(config), '__company__'))


def ensure_master_database_exists(config: dict[str, object] | None = None) -> None:
    target_config = refresh_master_db_config().copy()
    if config:
        target_config.update(config)

    database_name = validate_database_name(str(target_config.get("database", "")).strip())
    connection = get_master_db_connection(use_database=False, overrides=target_config)
    if not connection:
        raise RuntimeError("Unable to connect to MySQL server for master database")

    assert_schema_writes_allowed(
        f"CREATE DATABASE IF NOT EXISTS `{database_name}`",
        action="ensure_master_database_exists",
    )
    cursor = connection.cursor()
    try:
        cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{database_name}` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        connection.commit()
    finally:
        cursor.close()
        connection.close()


def ensure_master_tables(connection) -> None:
    assert_schema_writes_allowed("CREATE TABLE IF NOT EXISTS erp_schools", action="ensure_master_tables")
    cursor = connection.cursor(buffered=True)
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS erp_schools (
                id INT AUTO_INCREMENT PRIMARY KEY,
                school_code VARCHAR(80) NOT NULL UNIQUE,
                school_name VARCHAR(255) NOT NULL,
                db_name VARCHAR(80) NOT NULL UNIQUE,
                db_host VARCHAR(255) DEFAULT NULL,
                db_port INT DEFAULT NULL,
                is_active TINYINT(1) DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """
        )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


@lru_cache(maxsize=256)
def _resolve_school_db_config_cached(school_id: str) -> dict[str, object] | None:
    school_id = str(school_id or "").strip()
    if not school_id:
        return None

    master_conn = get_master_db_connection()
    if not master_conn:
        return None

    try:
        cursor = master_conn.cursor(dictionary=True)
        try:
            cursor.execute(
                "SELECT id, school_code, school_name, db_name, db_host, db_port, is_active FROM erp_schools WHERE id = %s LIMIT 1",
                (school_id,),
            )
            row = cursor.fetchone()
            if not row or not row.get("is_active", 1):
                return None

            config = refresh_master_db_config().copy()
            config["database"] = row["db_name"]
            if row.get("db_host"):
                config["host"] = row["db_host"]
            if row.get("db_port"):
                config["port"] = int(row["db_port"])
            config["school_id"] = str(row["id"])
            config["school_code"] = row.get("school_code") or ""
            config["school_name"] = row.get("school_name") or ""
            from local_school_credentials import lookup
            config.update(lookup(config) or {})
            return config
        finally:
            cursor.close()
    finally:
        master_conn.close()


def clear_school_db_config_cache() -> None:
    _resolve_school_db_config_cached.cache_clear()


def get_school_db_config(school_id: str) -> dict[str, object] | None:
    return _resolve_school_db_config_cached(str(school_id or "").strip())


def get_db_connection(use_database: bool = True, overrides: dict[str, object] | None = None):
    overrides = overrides.copy() if overrides else {}
    explicit_overrides = bool(overrides)
    school_id = str(overrides.pop("school_id", "") or get_school_id()).strip()
    requested_tenant = str(overrides.pop("tenant_id", "") or '').strip()
    context_tenant = str(get_tenant_id() or '').strip()
    if context_tenant and requested_tenant and context_tenant != requested_tenant:
        raise ValueError('Cannot switch schools inside a school request')
    tenant_id = requested_tenant or context_tenant

    if is_multi_tenant_mode() and not tenant_id:
        log_db_event("connection_error", error="Missing tenant context; refusing local database fallback")
        return None

    if is_multi_tenant_mode() and tenant_id:
        tenant = get_tenant_by_id(tenant_id)
        if not tenant or not tenant.is_active:
            log_db_event("connection_error", error="Unable to resolve tenant database config", tenant_id=tenant_id)
            return None
        config = tenant.mysql_config()
        if any(k in overrides and str(overrides[k]) != str(config.get(k)) for k in ('database', 'host', 'port', 'user', 'password')):
            raise ValueError('Tenant connection overrides cannot change database identity')
        config.update(overrides)
    elif school_id:
        school_config = get_school_db_config(school_id)
        if not school_config:
            log_db_event("connection_error", error="School database unresolved; refusing fallback", school_id=school_id)
            return None
        else:
            config = _strip_connection_metadata(school_config.copy())
            config.update(overrides)
    else:
        config = _strip_connection_metadata(refresh_db_config().copy())
        config.update(overrides)
        if not explicit_overrides:
            from local_school_credentials import lookup
            config.update(lookup(config) or {})

    try:
        if use_database:
            validate_database_name(str(config.get("database", "")).strip())
        else:
            config.pop("database", None)
        if is_multi_tenant_mode() and tenant_id and use_database:
            connection = _pooled_connection(config, tenant_id)
        else:
            connection = mysql.connector.connect(**_strip_connection_metadata(config))
        if connection.is_connected():
            logged_connection = LoggedConnection(connection)
            if use_database and not is_multi_tenant_mode():
                _ensure_connection_case_compatibility(
                    logged_connection,
                    str(config.get("database") or ""),
                    scope="tenant",
                    school_id=school_id,
                )
            return logged_connection
    except (Error, ValueError) as e:
        log_db_event(
            "connection_error",
            error=str(e),
            database=config.get("database") if use_database else "",
            school_id=school_id,
            tenant_id=tenant_id,
        )
        print(f"Error while connecting to MySQL: {e}")
        return None


def can_connect_to_database(config: dict[str, object] | None = None, use_database: bool = True) -> bool:
    connection = get_db_connection(use_database=use_database, overrides=config)
    if not connection:
        return False
    connection.close()
    return True


def ensure_database_exists(config: dict[str, object] | None = None) -> None:
    target_config = refresh_db_config().copy()
    if config:
        target_config.update(config)

    database_name = validate_database_name(str(target_config.get("database", "")).strip())
    connection = get_db_connection(use_database=False, overrides=target_config)
    if not connection:
        raise RuntimeError("Unable to connect to MySQL server")

    assert_schema_writes_allowed(
        f"CREATE DATABASE IF NOT EXISTS `{database_name}`",
        action="ensure_database_exists",
    )
    cursor = connection.cursor()
    try:
        cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{database_name}` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        connection.commit()
    finally:
        cursor.close()
        connection.close()


def create_school_database(
    school_db_name: str,
    *,
    host: str | None = None,
    port: int | None = None,
    user: str | None = None,
    password: str | None = None,
) -> dict[str, object]:
    cleaned_name = validate_database_name(school_db_name)
    base_config = refresh_master_db_config().copy()
    if host is not None:
        base_config["host"] = host
    if port is not None:
        base_config["port"] = int(port)
    if user is not None:
        base_config["user"] = user
    if password is not None:
        base_config["password"] = password

    connection = get_master_db_connection(use_database=False, overrides=base_config)
    if not connection:
        raise RuntimeError("Unable to connect to MySQL server for school database creation")

    cursor = connection.cursor()
    try:
        cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{cleaned_name}` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        connection.commit()
        return {
            "host": base_config["host"],
            "port": int(base_config["port"]),
            "user": base_config["user"],
            "password": base_config["password"],
            "database": cleaned_name,
        }
    finally:
        cursor.close()
        connection.close()


def register_school(
    *,
    school_code: str,
    school_name: str,
    db_name: str,
    db_host: str | None = None,
    db_port: int | None = None,
) -> dict[str, object]:
    connection = get_master_db_connection()
    if not connection:
        raise RuntimeError("Unable to connect to master database")

    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO erp_schools (school_code, school_name, db_name, db_host, db_port, is_active)
            VALUES (%s, %s, %s, %s, %s, 1)
            ON DUPLICATE KEY UPDATE
                school_name = VALUES(school_name),
                db_name = VALUES(db_name),
                db_host = VALUES(db_host),
                db_port = VALUES(db_port),
                is_active = 1
            """,
            (
                school_code.strip(),
                school_name.strip(),
                validate_database_name(db_name),
                db_host,
                db_port,
            ),
        )
        connection.commit()
        cursor.execute("SELECT * FROM erp_schools WHERE school_code = %s LIMIT 1", (school_code.strip(),))
        row = cursor.fetchone() or {}
        clear_school_db_config_cache()
        return row
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


def load_schema_snapshot() -> dict[str, str]:
    if not SCHEMA_SNAPSHOT_PATH.exists():
        return {}
    return json.loads(SCHEMA_SNAPSHOT_PATH.read_text(encoding="utf-8"))


def load_schema_sql() -> str:
    if not SCHEMA_SQL_PATH.exists():
        return ""
    return SCHEMA_SQL_PATH.read_text(encoding="utf-8")


def load_column_snapshot() -> dict[str, list[dict]]:
    if not COLUMN_SNAPSHOT_PATH.exists():
        return {}
    return json.loads(COLUMN_SNAPSHOT_PATH.read_text(encoding="utf-8"))


def get_existing_tables(connection=None) -> list[str]:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return []

    cursor = connection.cursor()
    try:
        cursor.execute("SHOW TABLES")
        return sorted(row[0] for row in cursor.fetchall())
    finally:
        cursor.close()
        if owns_connection:
            connection.close()


def get_table_columns(table_name: str, connection=None) -> list[dict]:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return []

    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute(f"DESCRIBE `{table_name}`")
        return cursor.fetchall()
    finally:
        cursor.close()
        if owns_connection:
            connection.close()


def get_table_row_count(table_name: str, connection=None) -> int:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return 0

    cursor = connection.cursor()
    try:
        cursor.execute(f"SELECT COUNT(*) FROM `{table_name}`")
        result = cursor.fetchone()
        return int(result[0]) if result else 0
    finally:
        cursor.close()
        if owns_connection:
            connection.close()


def get_schema_snapshot(table_names: list[str] | None = None, include_counts: bool = True) -> dict[str, dict]:
    connection = get_db_connection()
    if not connection:
        return {}

    try:
        selected_tables = table_names or get_existing_tables(connection)
        snapshot = {}
        for table_name in selected_tables:
            table_info = {
                "columns": get_table_columns(table_name, connection),
            }
            if include_counts:
                table_info["row_count"] = get_table_row_count(table_name, connection)
            snapshot[table_name] = table_info
        return snapshot
    finally:
        connection.close()


def get_all_tables_and_columns(connection=None) -> dict[str, list[dict]]:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return {}

    cursor = connection.cursor(dictionary=True)
    try:
        active_database = getattr(connection, "database", None) or DB_CONFIG["database"]
        cursor.execute(
            """
            SELECT
                TABLE_NAME,
                COLUMN_NAME,
                COLUMN_TYPE,
                IS_NULLABLE,
                COLUMN_KEY,
                COLUMN_DEFAULT,
                EXTRA,
                ORDINAL_POSITION
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = %s
            ORDER BY TABLE_NAME, ORDINAL_POSITION
            """,
            (active_database,),
        )

        schema: dict[str, list[dict]] = {}
        for row in cursor.fetchall():
            table_name = row.pop("TABLE_NAME")
            schema.setdefault(table_name, []).append(row)
        return schema
    finally:
        cursor.close()
        if owns_connection:
            connection.close()


def get_table_column_names(table_name: str, connection=None) -> list[str]:
    return [column["COLUMN_NAME"] for column in get_all_tables_and_columns(connection).get(table_name, [])]


def get_database_schema_summary(connection=None) -> dict[str, list[str]]:
    schema = get_all_tables_and_columns(connection)
    return {
        table_name: [column["COLUMN_NAME"] for column in columns]
        for table_name, columns in schema.items()
    }


def refresh_database_catalog() -> dict[str, object]:
    connection = get_db_connection()
    if not connection:
        return {"tables": [], "schema": {}}

    try:
        schema = get_all_tables_and_columns(connection)
        return {
            "tables": sorted(schema.keys()),
            "schema": schema,
        }
    finally:
        connection.close()


def get_all_create_table_statements(connection=None) -> dict[str, str]:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return {}

    cursor = connection.cursor()
    try:
        statements: dict[str, str] = {}
        cursor.execute("SHOW TABLES")
        table_names = sorted(row[0] for row in cursor.fetchall())
        for table_name in table_names:
            cursor.execute(f"SHOW CREATE TABLE `{table_name}`")
            row = cursor.fetchone()
            if row and len(row) > 1:
                statements[table_name] = row[1]
        return statements
    finally:
        cursor.close()
        if owns_connection:
            connection.close()


def save_schema_snapshot(connection=None) -> dict[str, str]:
    statements = get_all_create_table_statements(connection)
    SCHEMA_SNAPSHOT_PATH.write_text(
        json.dumps(statements, indent=2),
        encoding="utf-8",
    )
    return statements


def save_schema_sql_dump(schema_statements: dict[str, str] | None = None) -> str:
    schema_statements = schema_statements or load_schema_snapshot()
    lines = [
        "-- Auto-generated from live management_software schema",
        f"CREATE SCHEMA IF NOT EXISTS `{DB_CONFIG['database']}` DEFAULT CHARACTER SET utf8;",
        f"USE `{DB_CONFIG['database']}`;",
        "",
    ]

    for table_name in sorted(schema_statements):
        lines.append(f"-- Table `{table_name}`")
        lines.append(schema_statements[table_name] + ";")
        lines.append("")

    sql_text = "\n".join(lines)
    SCHEMA_SQL_PATH.write_text(sql_text, encoding="utf-8")
    return sql_text


def save_column_snapshot(connection=None) -> dict[str, list[dict]]:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return {}

    table_cursor = connection.cursor()
    try:
        table_cursor.execute("SHOW TABLES")
        table_names = sorted(row[0] for row in table_cursor.fetchall())
        snapshot: dict[str, list[dict]] = {}

        for table_name in table_names:
            cursor = connection.cursor(dictionary=True)
            try:
                cursor.execute(f"SHOW FULL COLUMNS FROM `{table_name}`")
                table_columns = []
                for row in cursor.fetchall():
                    definition = f"`{row['Field']}` {row['Type']}"
                    if row.get("Collation"):
                        definition += f" COLLATE {row['Collation']}"
                    definition += " NULL" if row["Null"] == "YES" else " NOT NULL"

                    default = row.get("Default")
                    if default is not None:
                        default_upper = str(default).upper()
                        if default_upper == "CURRENT_TIMESTAMP":
                            definition += " DEFAULT CURRENT_TIMESTAMP"
                        else:
                            escaped_default = str(default).replace("'", "''")
                            definition += f" DEFAULT '{escaped_default}'"
                    elif row["Null"] == "YES":
                        definition += " DEFAULT NULL"

                    if row.get("Extra"):
                        definition += f" {row['Extra']}"

                    if row.get("Comment"):
                        escaped_comment = row["Comment"].replace("'", "''")
                        definition += f" COMMENT '{escaped_comment}'"

                    table_columns.append({
                        "name": row["Field"],
                        "definition": definition,
                    })

                snapshot[table_name] = table_columns
            finally:
                cursor.close()

        COLUMN_SNAPSHOT_PATH.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
        return snapshot
    finally:
        table_cursor.close()
        if owns_connection:
            connection.close()


def ensure_all_tables_exist(connection, schema_statements: dict[str, str] | None = None) -> list[str]:
    schema_statements = schema_statements or load_schema_snapshot()
    if not schema_statements:
        return []

    cursor = connection.cursor(buffered=True)
    created_tables: list[str] = []
    try:
        for table_name, create_sql in schema_statements.items():
            if _table_exists(cursor, table_name):
                continue
            cursor.execute(create_sql)
            created_tables.append(table_name)
        connection.commit()
        return created_tables
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def _sync_legacy_case_columns(cursor, source_name: str, legacy_name: str, column_snapshot: dict[str, list[dict]]) -> list[str]:
    added_columns: list[str] = []
    for column in column_snapshot.get(source_name, []):
        column_name = str(column.get("name") or "").strip()
        definition = str(column.get("definition") or "").strip()
        if not column_name or not definition:
            continue
        if _column_exists(cursor, legacy_name, column_name):
            continue
        try:
            cursor.execute(f"ALTER TABLE `{legacy_name}` ADD COLUMN {definition.replace(' DEFAULT_GENERATED', '')}")
            added_columns.append(f"{legacy_name}.{column_name}")
        except Exception:
            # Old/partial installs may have engine-specific definitions. The
            # module-level ensure_* functions still handle critical columns.
            continue
    return added_columns


def _sync_case_pair_columns(cursor, lower_name: str, legacy_name: str, column_snapshot: dict[str, list[dict]]) -> list[str]:
    added_columns: list[str] = []
    if _table_exists(cursor, lower_name) and _table_exists(cursor, legacy_name):
        added_columns.extend(_sync_legacy_case_columns(cursor, lower_name, legacy_name, column_snapshot))
        added_columns.extend(_sync_legacy_case_columns(cursor, legacy_name, lower_name, column_snapshot))
    return added_columns


def _normalize_case_table_aliases(table_map: dict[str, str] | dict[str, set[str]] | None = None) -> dict[str, set[str]]:
    aliases: dict[str, set[str]] = {}

    def add_alias(lower_name: str, alias_name: str) -> None:
        lower_name = str(lower_name or "").strip()
        alias_name = str(alias_name or "").strip()
        if not lower_name or not alias_name or alias_name == lower_name:
            return
        aliases.setdefault(lower_name, set()).add(alias_name)

    source_map = table_map or LEGACY_CASE_TABLE_NAMES
    for lower_name, value in source_map.items():
        if isinstance(value, (set, list, tuple)):
            for alias_name in value:
                add_alias(lower_name, str(alias_name))
        else:
            add_alias(lower_name, str(value))

    if table_map is None:
        for lower_name, values in CODE_CASE_TABLE_ALIASES.items():
            for alias_name in values:
                add_alias(lower_name, alias_name)

    return aliases


def ensure_legacy_case_tables(connection, table_map: dict[str, str] | None = None) -> list[str]:
    """Ensure legacy WinForms-cased tables exist on Linux/MySQL.

    The schema snapshot stores table names in lower case, but much of the ERP
    still queries names such as `ERP_Users`, `Fees_feesTransactions`, and
    `Exams_PD_Total_Papers`. On Linux MySQL those are different table names, so
    fresh installs need capitalized compatibility tables too.
    """
    schema_statements = load_schema_snapshot()
    column_snapshot = load_column_snapshot()
    table_aliases = _normalize_case_table_aliases(table_map)
    cursor = connection.cursor(buffered=True)
    created_tables: list[str] = []
    try:
        for lower_name, aliases in table_aliases.items():
            target_names = [lower_name, *sorted(aliases)]
            existing_names = [name for name in target_names if _table_exists(cursor, name)]

            if not existing_names:
                create_sql = schema_statements.get(lower_name)
                if not create_sql:
                    continue
                cursor.execute(create_sql)
                created_tables.append(lower_name)
                existing_names.append(lower_name)

            source_name = existing_names[0]
            for target_name in target_names:
                if _table_exists(cursor, target_name):
                    continue
                cursor.execute(f"CREATE TABLE `{target_name}` LIKE `{source_name}`")
                try:
                    cursor.execute(f"INSERT INTO `{target_name}` SELECT * FROM `{source_name}`")
                except Exception:
                    # Structure compatibility matters most; data copy can fail if
                    # the compatibility table was partially repaired by an older build.
                    pass
                created_tables.append(target_name)

            for target_name in target_names:
                if target_name != lower_name and _table_exists(cursor, target_name):
                    created_tables.extend(_sync_legacy_case_columns(cursor, lower_name, target_name, column_snapshot))
            if lower_name != source_name and _table_exists(cursor, lower_name):
                created_tables.extend(_sync_legacy_case_columns(cursor, source_name, lower_name, column_snapshot))

        connection.commit()
        return created_tables
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def _ensure_connection_case_compatibility(connection, database_name: str, *, scope: str = "tenant", school_id: str = "") -> None:
    global _CASE_COMPAT_IN_PROGRESS
    database_name = str(database_name or "").strip()
    if not database_name:
        return
    if is_production_safe_mode():
        log_db_event(
            "case_compat_repair_skipped",
            scope=scope,
            database=database_name,
            school_id=school_id,
            reason="production_safe_mode",
        )
        return
    cache_key = f"{scope}:{database_name}"
    if cache_key in _CASE_COMPAT_READY_DATABASES or _CASE_COMPAT_IN_PROGRESS:
        return

    _CASE_COMPAT_IN_PROGRESS = True
    try:
        created_tables = ensure_legacy_case_tables(connection)
        if created_tables:
            log_db_event(
                "case_compat_tables_repaired",
                scope=scope,
                database=database_name,
                school_id=school_id,
                tables=created_tables,
            )
        _CASE_COMPAT_READY_DATABASES.add(cache_key)
    except Exception as exc:
        log_db_event(
            "case_compat_repair_warning",
            level="WARNING",
            scope=scope,
            database=database_name,
            school_id=school_id,
            error=str(exc),
        )
    finally:
        _CASE_COMPAT_IN_PROGRESS = False


def ensure_legacy_exam_tables(connection) -> list[str]:
    return ensure_legacy_case_tables(connection, LEGACY_EXAM_TABLE_NAMES)


def ensure_schema_sql_dump_exists() -> str:
    sql_text = load_schema_sql()
    if sql_text:
        return sql_text
    return save_schema_sql_dump()


def ensure_column_snapshot_exists() -> dict[str, list[dict]]:
    snapshot = load_column_snapshot()
    if snapshot:
        return snapshot
    return save_column_snapshot()


def ensure_database_and_tables_from_sql(connection=None) -> bool:
    owns_connection = connection is None
    connection = connection or get_db_connection()
    if not connection:
        return False

    cursor = connection.cursor()
    try:
        sql_text = ensure_schema_sql_dump_exists()
        cleaned_lines = []
        for line in sql_text.splitlines():
            stripped = line.strip()
            if stripped.startswith("--"):
                continue
            cleaned_lines.append(line)
        cleaned_sql = "\n".join(cleaned_lines)
        statements = [
            statement.strip()
            for statement in cleaned_sql.split(";")
            if statement.strip()
        ]
        for statement in statements:
            upper_statement = statement.upper()
            if upper_statement.startswith("CREATE SCHEMA") or upper_statement.startswith("CREATE DATABASE") or upper_statement.startswith("USE "):
                continue
            create_table_match = re.match(
                r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z0-9_]+)`?",
                statement,
                flags=re.IGNORECASE,
            )
            if create_table_match and _table_exists(cursor, create_table_match.group(1)):
                continue
            cursor.execute(statement)
        connection.commit()
        ensure_legacy_case_tables(connection)
        ensure_all_columns_exist(connection)
        return True
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        if owns_connection:
            connection.close()


def ensure_all_columns_exist(connection, column_snapshot: dict[str, list[dict]] | None = None) -> dict[str, list[str]]:
    column_snapshot = column_snapshot or ensure_column_snapshot_exists()
    if not column_snapshot:
        return {}

    cursor = connection.cursor(buffered=True)
    added_columns: dict[str, list[str]] = {}
    try:
        for table_name, columns in column_snapshot.items():
            if not _table_exists(cursor, table_name):
                continue

            for column in columns:
                column_name = column["name"]
                if _column_exists(cursor, table_name, column_name):
                    continue

                cursor.execute(f"ALTER TABLE `{table_name}` ADD COLUMN {column['definition']}")
                added_columns.setdefault(table_name, []).append(column_name)

        connection.commit()
        return added_columns
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


def _table_exists(cursor, table_name: str) -> bool:
    cursor.execute("SHOW TABLES LIKE %s", (table_name,))
    return _fetchone_and_drain(cursor) is not None


def _column_exists(cursor, table_name: str, column_name: str) -> bool:
    try:
        cursor.execute(
            """
            SELECT COUNT(*) AS column_count
            FROM information_schema.columns
            WHERE table_schema = DATABASE()
              AND table_name = %s
              AND LOWER(column_name) = LOWER(%s)
            """,
            (table_name, column_name),
        )
        row = _fetchone_and_drain(cursor)
        if isinstance(row, dict):
            return int(row.get("column_count") or 0) > 0
        if row:
            return int(row[0] or 0) > 0
    except Exception:
        cursor.execute(f"SHOW COLUMNS FROM `{table_name}` LIKE %s", (column_name,))
        return _fetchone_and_drain(cursor) is not None
    return False


def _index_exists(cursor, table_name: str, index_name: str) -> bool:
    cursor.execute(f"SHOW INDEX FROM `{table_name}` WHERE Key_name = %s", (index_name,))
    return _fetchone_and_drain(cursor) is not None


def _ensure_columns(cursor, table_name: str, column_definitions: dict[str, str]):
    for column_name, definition in column_definitions.items():
        if not _column_exists(cursor, table_name, column_name):
            try:
                cursor.execute(f"ALTER TABLE `{table_name}` ADD COLUMN {definition}")
            except Error as exc:
                if getattr(exc, "errno", None) == 1060:
                    continue
                raise


def _ensure_index(cursor, table_name: str, index_name: str, columns_sql: str, unique: bool = False):
    if _index_exists(cursor, table_name, index_name):
        return
    unique_sql = "UNIQUE " if unique else ""
    cursor.execute(f"CREATE {unique_sql}INDEX `{index_name}` ON `{table_name}` ({columns_sql})")


def ensure_notification_tables(connection):
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "School_Notifications"):
            cursor.execute("""CREATE TABLE School_Notifications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                sender_id INT DEFAULT 1,
                message TEXT,
                target_type ENUM('all', 'class', 'section', 'student', 'category') DEFAULT 'all',
                target_value VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                is_active BOOLEAN DEFAULT 1,
                parent_username VARCHAR(50),
                stud_id VARCHAR(50)
            )""")
        else:
            _ensure_columns(cursor, "School_Notifications", {
                "sender_id": "sender_id INT DEFAULT 1",
                "message": "message TEXT",
                "target_type": "target_type ENUM('all', 'class', 'section', 'student', 'category') DEFAULT 'all'",
                "target_value": "target_value VARCHAR(255)",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
                "is_active": "is_active BOOLEAN DEFAULT 1",
                "parent_username": "parent_username VARCHAR(50)",
                "stud_id": "stud_id VARCHAR(50)",
            })

        if not _table_exists(cursor, "Notification_Read_Status"):
            cursor.execute("""CREATE TABLE Notification_Read_Status (
                id INT AUTO_INCREMENT PRIMARY KEY,
                notification_id INT NOT NULL,
                stud_id VARCHAR(50) NOT NULL,
                is_read BOOLEAN DEFAULT 0,
                read_at TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY unique_notif_stud (notification_id, stud_id)
            )""")
        else:
            _ensure_columns(cursor, "Notification_Read_Status", {
                "notification_id": "notification_id INT NOT NULL",
                "stud_id": "stud_id VARCHAR(50) NOT NULL",
                "is_read": "is_read BOOLEAN DEFAULT 0",
                "read_at": "read_at TIMESTAMP NULL",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
            })
            _ensure_index(cursor, "Notification_Read_Status", "unique_notif_stud", "`notification_id`, `stud_id`", unique=True)

        if not _table_exists(cursor, "Student_Categories"):
            cursor.execute("""CREATE TABLE Student_Categories (
                id INT AUTO_INCREMENT PRIMARY KEY,
                stud_id VARCHAR(50) NOT NULL,
                category_name VARCHAR(100) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY unique_stud_category (stud_id, category_name)
            )""")
        else:
            _ensure_columns(cursor, "Student_Categories", {
                "stud_id": "stud_id VARCHAR(50) NOT NULL",
                "category_name": "category_name VARCHAR(100) NOT NULL",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
            })
            _ensure_index(cursor, "Student_Categories", "unique_stud_category", "`stud_id`, `category_name`", unique=True)

        _ensure_index(cursor, "School_Notifications", "idx_notif_target", "`target_type`, `target_value`, `is_active`")
        _ensure_index(cursor, "School_Notifications", "idx_notif_sender", "`sender_id`")
        _ensure_index(cursor, "Notification_Read_Status", "idx_read_status_stud", "`stud_id`")
        _ensure_index(cursor, "Notification_Read_Status", "idx_read_status_notif", "`notification_id`")
        _ensure_index(cursor, "Student_Categories", "idx_student_category", "`stud_id`")
        _ensure_index(cursor, "Student_Categories", "idx_category_name", "`category_name`")

        if not _table_exists(cursor, "Parent_Notifications"):
            cursor.execute("""CREATE TABLE Parent_Notifications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                sender_id INT DEFAULT 1,
                message TEXT,
                recipient_type VARCHAR(50),
                recipient_value VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                is_active BOOLEAN DEFAULT 1
            )""")
        else:
            _ensure_columns(cursor, "Parent_Notifications", {
                "sender_id": "sender_id INT DEFAULT 1",
                "message": "message TEXT",
                "recipient_type": "recipient_type VARCHAR(50)",
                "recipient_value": "recipient_value VARCHAR(255)",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
                "is_active": "is_active BOOLEAN DEFAULT 1",
            })

        if not _table_exists(cursor, "Parent_Notification_Read_Status"):
            cursor.execute("""CREATE TABLE Parent_Notification_Read_Status (
                id INT AUTO_INCREMENT PRIMARY KEY,
                notification_id INT NOT NULL,
                parent_username VARCHAR(50) NOT NULL,
                is_read BOOLEAN DEFAULT 0,
                read_at TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY unique_notif_parent (notification_id, parent_username)
            )""")
        else:
            _ensure_columns(cursor, "Parent_Notification_Read_Status", {
                "notification_id": "notification_id INT NOT NULL",
                "parent_username": "parent_username VARCHAR(50) NOT NULL",
                "is_read": "is_read BOOLEAN DEFAULT 0",
                "read_at": "read_at TIMESTAMP NULL",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
            })
            _ensure_index(cursor, "Parent_Notification_Read_Status", "unique_notif_parent", "`notification_id`, `parent_username`", unique=True)

        _ensure_index(cursor, "Parent_Notifications", "idx_parent_notif_recipient", "`recipient_type`, `recipient_value`, `is_active`")
        _ensure_index(cursor, "Parent_Notifications", "idx_parent_notif_sender", "`sender_id`")
        _ensure_index(cursor, "Parent_Notification_Read_Status", "idx_parent_read_status_user", "`parent_username`")
        _ensure_index(cursor, "Parent_Notification_Read_Status", "idx_parent_read_status_notif", "`notification_id`")

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_school_profile_table(connection):
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "school_profile"):
            cursor.execute(
                """
                CREATE TABLE school_profile (
                    id TINYINT NOT NULL,
                    school_name VARCHAR(255) DEFAULT NULL,
                    sub_line VARCHAR(255) DEFAULT NULL,
                    address_line1 VARCHAR(255) DEFAULT NULL,
                    address_line2 VARCHAR(255) DEFAULT NULL,
                    address_line3 VARCHAR(255) DEFAULT NULL,
                    contact_info VARCHAR(255) DEFAULT NULL,
                    receipt_note VARCHAR(500) DEFAULT NULL,
                    login_ticker_text TEXT,
                    show_login_news TINYINT DEFAULT 1,
                    show_parent_login_news TINYINT DEFAULT 1,
                    show_parent_dashboard_news TINYINT DEFAULT 0,
                    attendance_mode VARCHAR(20) DEFAULT 'period_wise',
                    institution_profile VARCHAR(32) NOT NULL DEFAULT 'school',
                    affiliated_university VARCHAR(160) CHARACTER SET utf8mb4 DEFAULT NULL,
                    institution_code VARCHAR(60) CHARACTER SET utf8mb4 DEFAULT NULL,
                    academic_calendar_type VARCHAR(12) DEFAULT NULL,
                    signature_left VARCHAR(120) DEFAULT NULL,
                    signature_center VARCHAR(120) DEFAULT NULL,
                    signature_right VARCHAR(120) DEFAULT NULL,
                    logo LONGBLOB,
                    login_header_image LONGBLOB,
                    login_left_image LONGBLOB,
                    login_footer_image LONGBLOB,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """
            )
            cursor.execute("INSERT INTO school_profile (id) VALUES (1)")
        else:
            _ensure_columns(cursor, "school_profile", {
                "institution_profile": "institution_profile VARCHAR(32) NOT NULL DEFAULT 'school'",
                "affiliated_university": "affiliated_university VARCHAR(160) CHARACTER SET utf8mb4 DEFAULT NULL",
                "institution_code": "institution_code VARCHAR(60) CHARACTER SET utf8mb4 DEFAULT NULL",
                "academic_calendar_type": "academic_calendar_type VARCHAR(12) DEFAULT NULL",
                "school_name": "school_name VARCHAR(255) DEFAULT NULL",
                "sub_line": "sub_line VARCHAR(255) DEFAULT NULL",
                "address_line1": "address_line1 VARCHAR(255) DEFAULT NULL",
                "address_line2": "address_line2 VARCHAR(255) DEFAULT NULL",
                "address_line3": "address_line3 VARCHAR(255) DEFAULT NULL",
                "contact_info": "contact_info VARCHAR(255) DEFAULT NULL",
                "receipt_note": "receipt_note VARCHAR(500) DEFAULT NULL",
                "login_ticker_text": "login_ticker_text TEXT",
                "show_login_news": "show_login_news TINYINT DEFAULT 1",
                "show_parent_login_news": "show_parent_login_news TINYINT DEFAULT 1",
                "show_parent_dashboard_news": "show_parent_dashboard_news TINYINT DEFAULT 0",
                "attendance_mode": "attendance_mode VARCHAR(20) DEFAULT 'period_wise'",
                "signature_left": "signature_left VARCHAR(120) DEFAULT NULL",
                "signature_center": "signature_center VARCHAR(120) DEFAULT NULL",
                "signature_right": "signature_right VARCHAR(120) DEFAULT NULL",
                "logo": "logo LONGBLOB",
                "login_header_image": "login_header_image LONGBLOB",
                "login_left_image": "login_left_image LONGBLOB",
                "login_footer_image": "login_footer_image LONGBLOB",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })

            cursor.execute("SELECT id FROM school_profile WHERE id = 1 LIMIT 1")
            if cursor.fetchone() is None:
                cursor.execute("INSERT INTO school_profile (id) VALUES (1)")

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_whatsapp_settings_table(connection):
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "whatsapp_api_settings"):
            cursor.execute(
                """
                CREATE TABLE whatsapp_api_settings (
                    id TINYINT NOT NULL,
                    provider_name VARCHAR(120) DEFAULT NULL,
                    api_base_url VARCHAR(500) DEFAULT NULL,
                    instance_id VARCHAR(255) DEFAULT NULL,
                    business_account_id VARCHAR(255) DEFAULT NULL,
                    sender_phone VARCHAR(60) DEFAULT NULL,
                    access_token TEXT,
                    webhook_url VARCHAR(500) DEFAULT NULL,
                    status_callback_url VARCHAR(500) DEFAULT NULL,
                    default_country_code VARCHAR(12) DEFAULT NULL,
                    template_namespace VARCHAR(255) DEFAULT NULL,
                    allow_text TINYINT(1) DEFAULT 1,
                    allow_image TINYINT(1) DEFAULT 1,
                    allow_pdf TINYINT(1) DEFAULT 1,
                    media_notes VARCHAR(500) DEFAULT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """
            )
            cursor.execute("INSERT INTO whatsapp_api_settings (id) VALUES (1)")
        else:
            _ensure_columns(cursor, "whatsapp_api_settings", {
                "provider_name": "provider_name VARCHAR(120) DEFAULT NULL",
                "api_base_url": "api_base_url VARCHAR(500) DEFAULT NULL",
                "instance_id": "instance_id VARCHAR(255) DEFAULT NULL",
                "business_account_id": "business_account_id VARCHAR(255) DEFAULT NULL",
                "sender_phone": "sender_phone VARCHAR(60) DEFAULT NULL",
                "access_token": "access_token TEXT",
                "webhook_url": "webhook_url VARCHAR(500) DEFAULT NULL",
                "status_callback_url": "status_callback_url VARCHAR(500) DEFAULT NULL",
                "default_country_code": "default_country_code VARCHAR(12) DEFAULT NULL",
                "template_namespace": "template_namespace VARCHAR(255) DEFAULT NULL",
                "allow_text": "allow_text TINYINT(1) DEFAULT 1",
                "allow_image": "allow_image TINYINT(1) DEFAULT 1",
                "allow_pdf": "allow_pdf TINYINT(1) DEFAULT 1",
                "media_notes": "media_notes VARCHAR(500) DEFAULT NULL",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
            cursor.execute("SELECT id FROM whatsapp_api_settings WHERE id = 1 LIMIT 1")
            if cursor.fetchone() is None:
                cursor.execute("INSERT INTO whatsapp_api_settings (id) VALUES (1)")

        _ensure_columns(cursor, "whatsapp_api_settings", {"fee_options_json": "fee_options_json TEXT NULL"})
        # Local installation bootstrap only; saved communication settings always win.
        # Cloud tenants must configure credentials individually through admin settings.
        bootstrap = Path(__file__).with_name(".whatsapp-bootstrap.json")
        if not is_multi_tenant_mode() and bootstrap.exists():
            cursor.execute("SELECT access_token FROM whatsapp_api_settings WHERE id = 1")
            existing = cursor.fetchone()
            if not existing or not existing[0]:
                config = json.loads(bootstrap.read_text())
                keys = ("provider_name", "api_base_url", "sender_phone", "business_account_id", "instance_id", "access_token", "default_country_code")
                cursor.execute("UPDATE whatsapp_api_settings SET " + ", ".join(key + "=%s" for key in keys) + " WHERE id=1", tuple(config.get(key, "") for key in keys))
                cursor.execute("UPDATE whatsapp_api_settings SET fee_options_json=%s WHERE id=1", (json.dumps(config.get("fee_options", {})),))

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_payment_gateway_settings_table(connection):
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "payment_gateway_settings"):
            cursor.execute(
                """
                CREATE TABLE payment_gateway_settings (
                    id TINYINT NOT NULL,
                    provider_name VARCHAR(120) DEFAULT NULL,
                    merchant_id VARCHAR(255) DEFAULT NULL,
                    gateway_key VARCHAR(255) DEFAULT NULL,
                    secret_key TEXT,
                    salt_key VARCHAR(255) DEFAULT NULL,
                    webhook_secret VARCHAR(255) DEFAULT NULL,
                    webhook_url VARCHAR(500) DEFAULT NULL,
                    success_url VARCHAR(500) DEFAULT NULL,
                    cancel_url VARCHAR(500) DEFAULT NULL,
                    collect_fee_online TINYINT(1) DEFAULT 1,
                    test_mode TINYINT(1) DEFAULT 1,
                    currency_code VARCHAR(12) DEFAULT 'INR',
                    convenience_fee_mode VARCHAR(40) DEFAULT 'none',
                    convenience_fee_value DECIMAL(10,2) DEFAULT 0,
                    gateway_notes VARCHAR(500) DEFAULT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """
            )
            cursor.execute("INSERT INTO payment_gateway_settings (id) VALUES (1)")
        else:
            _ensure_columns(cursor, "payment_gateway_settings", {
                "provider_name": "provider_name VARCHAR(120) DEFAULT NULL",
                "merchant_id": "merchant_id VARCHAR(255) DEFAULT NULL",
                "gateway_key": "gateway_key VARCHAR(255) DEFAULT NULL",
                "secret_key": "secret_key TEXT",
                "salt_key": "salt_key VARCHAR(255) DEFAULT NULL",
                "webhook_secret": "webhook_secret VARCHAR(255) DEFAULT NULL",
                "webhook_url": "webhook_url VARCHAR(500) DEFAULT NULL",
                "success_url": "success_url VARCHAR(500) DEFAULT NULL",
                "cancel_url": "cancel_url VARCHAR(500) DEFAULT NULL",
                "collect_fee_online": "collect_fee_online TINYINT(1) DEFAULT 1",
                "test_mode": "test_mode TINYINT(1) DEFAULT 1",
                "currency_code": "currency_code VARCHAR(12) DEFAULT 'INR'",
                "convenience_fee_mode": "convenience_fee_mode VARCHAR(40) DEFAULT 'none'",
                "convenience_fee_value": "convenience_fee_value DECIMAL(10,2) DEFAULT 0",
                "gateway_notes": "gateway_notes VARCHAR(500) DEFAULT NULL",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
            cursor.execute("SELECT id FROM payment_gateway_settings WHERE id = 1 LIMIT 1")
            if cursor.fetchone() is None:
                cursor.execute("INSERT INTO payment_gateway_settings (id) VALUES (1)")

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_sms_settings_table(connection):
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "sms_api_settings"):
            cursor.execute(
                """
                CREATE TABLE sms_api_settings (
                    id TINYINT NOT NULL,
                    provider_name VARCHAR(120) DEFAULT NULL,
                    api_base_url VARCHAR(500) DEFAULT NULL,
                    sender_id VARCHAR(120) DEFAULT NULL,
                    route_name VARCHAR(120) DEFAULT NULL,
                    username VARCHAR(255) DEFAULT NULL,
                    api_key TEXT,
                    entity_id VARCHAR(255) DEFAULT NULL,
                    template_base_url VARCHAR(500) DEFAULT NULL,
                    supports_unicode TINYINT(1) DEFAULT 1,
                    supports_flash TINYINT(1) DEFAULT 0,
                    supports_bulk TINYINT(1) DEFAULT 1,
                    notes VARCHAR(500) DEFAULT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """
            )
            cursor.execute("INSERT INTO sms_api_settings (id) VALUES (1)")
        else:
            _ensure_columns(cursor, "sms_api_settings", {
                "provider_name": "provider_name VARCHAR(120) DEFAULT NULL",
                "api_base_url": "api_base_url VARCHAR(500) DEFAULT NULL",
                "sender_id": "sender_id VARCHAR(120) DEFAULT NULL",
                "route_name": "route_name VARCHAR(120) DEFAULT NULL",
                "username": "username VARCHAR(255) DEFAULT NULL",
                "api_key": "api_key TEXT",
                "entity_id": "entity_id VARCHAR(255) DEFAULT NULL",
                "template_base_url": "template_base_url VARCHAR(500) DEFAULT NULL",
                "supports_unicode": "supports_unicode TINYINT(1) DEFAULT 1",
                "supports_flash": "supports_flash TINYINT(1) DEFAULT 0",
                "supports_bulk": "supports_bulk TINYINT(1) DEFAULT 1",
                "notes": "notes VARCHAR(500) DEFAULT NULL",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
            cursor.execute("SELECT id FROM sms_api_settings WHERE id = 1 LIMIT 1")
            if cursor.fetchone() is None:
                cursor.execute("INSERT INTO sms_api_settings (id) VALUES (1)")

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_certificate_templates_table(connection):
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "certificate_templates"):
            cursor.execute(
                """
                CREATE TABLE certificate_templates (
                    id INT NOT NULL AUTO_INCREMENT,
                    template_name VARCHAR(180) NOT NULL,
                    certificate_type VARCHAR(120) DEFAULT NULL,
                    page_size VARCHAR(40) DEFAULT 'A4',
                    orientation VARCHAR(20) DEFAULT 'portrait',
                    body_html MEDIUMTEXT,
                    placeholders_text TEXT,
                    header_note VARCHAR(500) DEFAULT NULL,
                    footer_note VARCHAR(500) DEFAULT NULL,
                    is_active TINYINT(1) DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """
            )
        else:
            _ensure_columns(cursor, "certificate_templates", {
                "id": "id INT NOT NULL AUTO_INCREMENT UNIQUE",
                "template_name": "template_name VARCHAR(180) NOT NULL",
                "certificate_type": "certificate_type VARCHAR(120) DEFAULT NULL",
                "page_size": "page_size VARCHAR(40) DEFAULT 'A4'",
                "orientation": "orientation VARCHAR(20) DEFAULT 'portrait'",
                "body_html": "body_html MEDIUMTEXT",
                "placeholders_text": "placeholders_text TEXT",
                "header_note": "header_note VARCHAR(500) DEFAULT NULL",
                "footer_note": "footer_note VARCHAR(500) DEFAULT NULL",
                "is_active": "is_active TINYINT(1) DEFAULT 1",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_message_templates_table(connection):
    from message_text_unicode import ensure_message_text_unicode
    ensure_message_text_unicode(connection, "message_templates")
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "message_templates"):
            cursor.execute(
                """
                CREATE TABLE message_templates (
                    id INT NOT NULL AUTO_INCREMENT,
                    template_name VARCHAR(180) NOT NULL,
                    channel_type VARCHAR(40) DEFAULT 'multichannel',
                    subject_line VARCHAR(255) DEFAULT NULL,
                    body_text MEDIUMTEXT,
                    placeholders_text TEXT,
                    notes VARCHAR(500) DEFAULT NULL,
                    is_active TINYINT(1) DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """
            )
        else:
            _ensure_columns(cursor, "message_templates", {
                "template_name": "template_name VARCHAR(180) NOT NULL",
                "channel_type": "channel_type VARCHAR(40) DEFAULT 'multichannel'",
                "subject_line": "subject_line VARCHAR(255) DEFAULT NULL",
                "body_text": "body_text MEDIUMTEXT",
                "placeholders_text": "placeholders_text TEXT",
                "notes": "notes VARCHAR(500) DEFAULT NULL",
                "is_active": "is_active TINYINT(1) DEFAULT 1",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def ensure_sms_bridge_tables(connection):
    from message_text_unicode import ensure_message_text_unicode
    ensure_message_text_unicode(connection, "sms_bridge_messages")
    cursor = connection.cursor(buffered=True)
    try:
        if not _table_exists(cursor, "sms_bridge_devices"):
            cursor.execute(
                """
                CREATE TABLE sms_bridge_devices (
                    id INT NOT NULL AUTO_INCREMENT,
                    device_key VARCHAR(80) NOT NULL,
                    pairing_code VARCHAR(20) DEFAULT NULL,
                    device_name VARCHAR(180) DEFAULT NULL,
                    platform VARCHAR(80) DEFAULT NULL,
                    app_version VARCHAR(80) DEFAULT NULL,
                    connection_status VARCHAR(40) DEFAULT 'provisioned',
                    last_seen_at TIMESTAMP NULL DEFAULT NULL,
                    last_connected_at TIMESTAMP NULL DEFAULT NULL,
                    last_disconnected_at TIMESTAMP NULL DEFAULT NULL,
                    last_error TEXT,
                    capabilities_json LONGTEXT,
                    metadata_json LONGTEXT,
                    created_by INT DEFAULT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_sms_bridge_device_key (device_key),
                    KEY idx_sms_bridge_status (connection_status, last_seen_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """
            )
        else:
            _ensure_columns(cursor, "sms_bridge_devices", {
                "device_key": "device_key VARCHAR(80) NOT NULL",
                "pairing_code": "pairing_code VARCHAR(20) DEFAULT NULL",
                "device_name": "device_name VARCHAR(180) DEFAULT NULL",
                "platform": "platform VARCHAR(80) DEFAULT NULL",
                "app_version": "app_version VARCHAR(80) DEFAULT NULL",
                "connection_status": "connection_status VARCHAR(40) DEFAULT 'provisioned'",
                "last_seen_at": "last_seen_at TIMESTAMP NULL DEFAULT NULL",
                "last_connected_at": "last_connected_at TIMESTAMP NULL DEFAULT NULL",
                "last_disconnected_at": "last_disconnected_at TIMESTAMP NULL DEFAULT NULL",
                "last_error": "last_error TEXT",
                "capabilities_json": "capabilities_json LONGTEXT",
                "metadata_json": "metadata_json LONGTEXT",
                "created_by": "created_by INT DEFAULT NULL",
                "created_at": "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
            _ensure_index(cursor, "sms_bridge_devices", "uq_sms_bridge_device_key", "`device_key`", unique=True)
            _ensure_index(cursor, "sms_bridge_devices", "idx_sms_bridge_status", "`connection_status`, `last_seen_at`")

        if not _table_exists(cursor, "sms_bridge_messages"):
            cursor.execute(
                """
                CREATE TABLE sms_bridge_messages (
                    id INT NOT NULL AUTO_INCREMENT,
                    message_uuid VARCHAR(64) NOT NULL,
                    batch_id VARCHAR(64) DEFAULT NULL,
                    batch_label VARCHAR(180) DEFAULT NULL,
                    device_key VARCHAR(80) DEFAULT NULL,
                    sender_id INT DEFAULT NULL,
                    sender_username VARCHAR(80) DEFAULT NULL,
                    recipient_name VARCHAR(180) DEFAULT NULL,
                    mobile_number VARCHAR(30) DEFAULT NULL,
                    message_body TEXT,
                    reference_id VARCHAR(120) DEFAULT NULL,
                    status VARCHAR(40) DEFAULT 'queued',
                    ack_code VARCHAR(120) DEFAULT NULL,
                    ack_message TEXT,
                    device_message_id VARCHAR(120) DEFAULT NULL,
                    retry_count INT DEFAULT 0,
                    metadata_json LONGTEXT,
                    payload_json LONGTEXT,
                    queued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    accepted_at TIMESTAMP NULL DEFAULT NULL,
                    sent_at TIMESTAMP NULL DEFAULT NULL,
                    delivered_at TIMESTAMP NULL DEFAULT NULL,
                    failed_at TIMESTAMP NULL DEFAULT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_sms_bridge_message_uuid (message_uuid),
                    KEY idx_sms_bridge_message_status (status, queued_at),
                    KEY idx_sms_bridge_message_device (device_key, status, queued_at),
                    KEY idx_sms_bridge_batch (batch_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """
            )
        else:
            _ensure_columns(cursor, "sms_bridge_messages", {
                "message_uuid": "message_uuid VARCHAR(64) NOT NULL",
                "batch_id": "batch_id VARCHAR(64) DEFAULT NULL",
                "batch_label": "batch_label VARCHAR(180) DEFAULT NULL",
                "device_key": "device_key VARCHAR(80) DEFAULT NULL",
                "sender_id": "sender_id INT DEFAULT NULL",
                "sender_username": "sender_username VARCHAR(80) DEFAULT NULL",
                "recipient_name": "recipient_name VARCHAR(180) DEFAULT NULL",
                "mobile_number": "mobile_number VARCHAR(30) DEFAULT NULL",
                "message_body": "message_body TEXT",
                "reference_id": "reference_id VARCHAR(120) DEFAULT NULL",
                "status": "status VARCHAR(40) DEFAULT 'queued'",
                "ack_code": "ack_code VARCHAR(120) DEFAULT NULL",
                "ack_message": "ack_message TEXT",
                "device_message_id": "device_message_id VARCHAR(120) DEFAULT NULL",
                "retry_count": "retry_count INT DEFAULT 0",
                "metadata_json": "metadata_json LONGTEXT",
                "payload_json": "payload_json LONGTEXT",
                "queued_at": "queued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP",
                "accepted_at": "accepted_at TIMESTAMP NULL DEFAULT NULL",
                "sent_at": "sent_at TIMESTAMP NULL DEFAULT NULL",
                "delivered_at": "delivered_at TIMESTAMP NULL DEFAULT NULL",
                "failed_at": "failed_at TIMESTAMP NULL DEFAULT NULL",
                "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
            })
            _ensure_index(cursor, "sms_bridge_messages", "uq_sms_bridge_message_uuid", "`message_uuid`", unique=True)
            _ensure_index(cursor, "sms_bridge_messages", "idx_sms_bridge_message_status", "`status`, `queued_at`")
            _ensure_index(cursor, "sms_bridge_messages", "idx_sms_bridge_message_device", "`device_key`, `status`, `queued_at`")
            _ensure_index(cursor, "sms_bridge_messages", "idx_sms_bridge_batch", "`batch_id`")

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
