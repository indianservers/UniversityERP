from fastapi.responses import FileResponse
from contextvars import copy_context
from backup_jobs import BackupJobs
from fastapi import APIRouter, HTTPException, Depends, File, Form, UploadFile, Response
from typing import Dict, Any, List, Optional
from pydantic import BaseModel
import database
import traceback
import base64
import json
import hashlib
import hmac
import io
import os
import re
import shutil
import threading
import time
import uuid
import zipfile
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from AuthRouter import require_roles
from institution_profiles import INSTITUTION_PROFILES, institution_profile as normalize_institution_profile
from CollegeAcademicsRouter import ensure_tables as ensure_college_academic_tables
from app_logging import BACKEND_LOG_DIR, FRONTEND_LOG_DIR, log_backend_event
from SetupReadiness import get_student_setup_readiness

router = APIRouter(prefix="/api/admin", tags=["Administration"])

# Table Schema Definitions
# "type_key": {"table": "table_name", "id_col": "ID_Column", "fields": ["field1", "field2"], "auto_max_id": True/False}
# Note: auto_max_id handles the WinForms logic of `Select max(ID) + 1`
TABLE_SCHEMAS = {
    "courses": {"table": "primarydata_courses", "id_col": "ID", "fields": ["Course", "Show"], "auto_max_id": True, "sort_by": "Course"},
    "sections": {"table": "primarydata_sections", "id_col": "ID", "fields": ["Section", "Course"], "auto_max_id": True, "sort_by": "Section"},
    "categories": {"table": "primarydata_category", "id_col": "ID", "fields": ["Catogery"], "auto_max_id": True, "sort_by": "Catogery"},
    "subcat": {"table": "primarydata_subcat", "id_col": "ID", "fields": ["Category", "SubCategery"], "auto_max_id": True, "sort_by": ["Category", "SubCategery"]},
    "religion": {"table": "primarydata_religion", "id_col": "ID", "fields": ["Religion"], "auto_max_id": True},
    "medium": {"table": "primarydata_medium", "id_col": "ID", "fields": ["Medium"], "auto_max_id": True},
    "mothertongue": {"table": "primarydata_mothertongue", "id_col": "ID", "fields": ["MT"], "auto_max_id": True},
    "nationality": {"table": "primarydata_nationality", "id_col": "ID", "fields": ["Nation"], "auto_max_id": True},
    "firstlanguage": {"table": "primarydata_firstlanguage", "id_col": "ID", "fields": ["FL"], "auto_max_id": True},
    "secondlanguage": {"table": "primarydata_secondlanguage", "id_col": "ID", "fields": ["SL"], "auto_max_id": True},
    "seattype": {"table": "primarydata_seattype", "id_col": None, "fields": ["Seattype"]},
    "shifts": {"table": "primarydata_shifts", "id_col": None, "fields": ["Seattype"]}, # column name is actually Seattype
    "publishers": {"table": "library_publishers", "id_col": None, "fields": ["Publisher"]},
    "rowno": {"table": "library_rowno", "id_col": None, "fields": ["RowNo"]},
    "rackno": {"table": "library_rackno", "id_col": None, "fields": ["RackNo"]},
    "banks": {"table": "primarydata_bankslist", "id_col": None, "fields": ["Bank"]},
    "attended_exams": {"table": "primarydata_attended_exams", "id_col": None, "fields": ["Attended_Exam"]},
    "departments": {"table": "primarydata_departments", "id_col": None, "fields": ["department"]},
    "academicyears": {"table": "academicyears", "id_col": None, "fields": ["AcademicYears"]},
    "batches": {"table": "batcheslist", "id_col": None, "fields": ["Batch"]},
    "misc_groups": {"table": "fees_misli_groupheaders", "id_col": None, "fields": ["id"]},
    "misc_subgroups": {"table": "fees_misli_subgroupheaders", "id_col": "id", "fields": ["Group", "SubGroup", "Amount"], "auto_max_id": True},
    "semesters": {"table": "semesters", "id_col": "id", "fields": ["Course", "Semester"], "auto_max_id": True},
}

class AdminDataPayload(BaseModel):
    data: Dict[str, Any]
    identifier: Optional[str] = None # Used for deletes/updates on non-id tables (e.g. the value itself)


class DataTransferExportPayload(BaseModel):
    tables: Optional[List[str]] = None


class DataTransferImportPayload(BaseModel):
    tables: Optional[List[str]] = None
    overwrite_existing: bool = True
    payload: Dict[str, Any]


class FullBackupRestorePayload(BaseModel):
    file_name: str
    confirmation: str


class FullBackupTestRestorePayload(BaseModel):
    file_name: str


class AutoSnapshotZipRestorePayload(BaseModel):
    relative_path: str
    confirmation: str


class AutoSnapshotZipTestRestorePayload(BaseModel):
    relative_path: str


class AutoSnapshotZipDeletePayload(BaseModel):
    relative_path: str
    confirmation: str = ""


class StatusSnapshotPayload(BaseModel):
    reason: Optional[str] = "manual-status-snapshot"


DATA_TRANSFER_EXCLUDED_TABLES = {
    "ERP_Sessions",
}
PROJECT_ROOT = Path(__file__).resolve().parent.parent
FULL_BACKUP_DIR = PROJECT_ROOT / "backups"
STATUS_SNAPSHOT_DIR = FULL_BACKUP_DIR / "status-snapshots"
AUTO_SNAPSHOT_DIR = FULL_BACKUP_DIR / "auto-snapshots"
BACKUP_STATE_FILE = FULL_BACKUP_DIR / "backup_scheduler_state.json"
BACKUP_AUDIT_FILE = FULL_BACKUP_DIR / "backup_audit.jsonl"
TRANSFER_BUNDLE_FORMAT = "erp-secure-transfer-v1"
TRANSFER_BUNDLE_SECRET = os.getenv("ERP_AUTH_SECRET", "change-me-in-production")
TRANSFER_MAX_IMPORT_BYTES = int(os.getenv("ERP_TRANSFER_MAX_IMPORT_BYTES", str(200 * 1024 * 1024)))
SAFE_BUNDLE_SEGMENT_RE = re.compile(r"[^A-Za-z0-9_.-]+")
BACKUP_RETENTION_LIMITS = {
    "scheduled-daily": 7,
    "scheduled-weekly": 4,
    "scheduled-monthly": 6,
}
STATUS_SNAPSHOT_RETENTION_LIMIT = int(os.getenv("ERP_STATUS_SNAPSHOT_RETENTION_LIMIT", "120"))
ERP_STATUS_KEY_TABLES = (
    "school_profile",
    "studfulldetails",
    "StudDetails",
    "studacademicdetails",
    "studentimages",
    "primarydata_courses",
    "primarydata_sections",
    "fees_feestructure",
    "fees_studentfeesstructure",
    "fees_account2",
    "fees_feestransactions",
    "fee_consessions",
    "Exams_Marks",
    "exams_marks",
    "stud_attendance_course",
    "stud_attendance_abscents",
    "faculty",
    "facultydetails",
    "facultyprofile",
)
BACKUP_SCHEDULER_INTERVAL_SECONDS = int(os.getenv("ERP_BACKUP_SCHEDULER_INTERVAL_SECONDS", str(60 * 60)))
BACKUP_MIN_FREE_BYTES = int(os.getenv("ERP_BACKUP_MIN_FREE_BYTES", str(1024 * 1024 * 1024)))
AUTO_SNAPSHOT_TIMES = os.getenv("ERP_AUTO_SNAPSHOT_TIMES", "22:30")
backup_scheduler_lock = threading.Lock()
backup_scheduler_started = False

EXPORT_PRESET_DEFINITIONS = {
    "students": {
        "label": "Export Students",
        "description": "Core student profile data, academic history, and images.",
        "candidates": [
            "studfulldetails",
            "studacademicdetails",
            "studentimages",
            "StudDetails",
        ],
    },
    "students_fee": {
        "label": "Students + Fee",
        "description": "Student profile plus fee structure, concessions, and fee transactions.",
        "candidates": [
            "studfulldetails",
            "studacademicdetails",
            "studentimages",
            "StudDetails",
            "fees_studentfeesstructure",
            "fees_account2",
            "fees_feestransactions",
            "fee_consessions",
            "fees_feestructure",
        ],
    },
    "students_marks_attendance_fee": {
        "label": "Students + Marks + Attendance + Fee",
        "description": "Student profile, exam data, attendance ledgers, and fee records in one bundle.",
        "candidates": [
            "studfulldetails",
            "studacademicdetails",
            "studentimages",
            "StudDetails",
            "fees_studentfeesstructure",
            "fees_account2",
            "fees_feestransactions",
            "fee_consessions",
            "fees_feestructure",
            "Exams_Marks",
            "exams_marks",
            "Exams_Grades",
            "exams_grades",
            "Exams_Absents",
            "exams_absents",
            "Exams_PD_Exams_List",
            "exams_pd_exams_list",
            "Exams_PD_PaperNamesAndMaxPassMarks",
            "exams_pd_papernamesandmaxpassmarks",
            "Exams_PD_Total_Papers",
            "exams_pd_total_papers",
            "stud_attendance_course",
            "stud_attendance_abscents",
            "stud_attendance_subjectnames",
            "attendance_monthlyattendance_course",
            "attendance_monthlyattendance_student",
        ],
    },
    "export_all": {
        "label": "Export All",
        "description": "All importable ERP tables except live session records.",
        "candidates": "__all__",
    },
}


class SecureDataTransferExportPayload(BaseModel):
    mode: str = "custom"
    tables: Optional[List[str]] = None


def _canonical_json_bytes(payload: Any) -> bytes:
    return json.dumps(payload, ensure_ascii=True, separators=(",", ":"), sort_keys=True).encode("utf-8")


def _sign_transfer_manifest(manifest: Dict[str, Any]) -> str:
    return hmac.new(
        TRANSFER_BUNDLE_SECRET.encode("utf-8"),
        _canonical_json_bytes(manifest),
        hashlib.sha256,
    ).hexdigest()


def _verify_transfer_manifest_signature(manifest: Dict[str, Any]) -> bool:
    signature = str(manifest.get("signature") or "")
    if not signature:
        return False
    unsigned_manifest = dict(manifest)
    unsigned_manifest.pop("signature", None)
    expected = _sign_transfer_manifest(unsigned_manifest)
    return hmac.compare_digest(expected, signature)


def _safe_bundle_segment(value: str, fallback: str) -> str:
    cleaned = SAFE_BUNDLE_SEGMENT_RE.sub("_", (value or "").strip()).strip("._")
    return cleaned or fallback


def _quote_identifier(identifier: str) -> str:
    return f"`{str(identifier).replace('`', '``')}`"


def _sql_literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float, Decimal)):
        return str(value)
    if isinstance(value, (bytes, bytearray)):
        return "0x" + bytes(value).hex()
    if isinstance(value, (datetime, date)):
        value = value.isoformat(sep=" ") if isinstance(value, datetime) else value.isoformat()

    text = str(value)
    escaped = (
        text.replace("\\", "\\\\")
        .replace("\0", "\\0")
        .replace("'", "''")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\t", "\\t")
        .replace("\b", "\\b")
        .replace("\x1a", "\\Z")
    )
    return f"'{escaped}'"


def _schema_fingerprint(schema: Dict[str, List[str]]) -> str:
    canonical = {
        table: list(columns or [])
        for table, columns in sorted(schema.items(), key=lambda item: item[0].lower())
    }
    return hashlib.sha256(_canonical_json_bytes(canonical)).hexdigest()


def _safe_count_expression(column_name: str) -> str:
    return f"SUM(CASE WHEN NULLIF(TRIM({_quote_identifier(column_name)}), '') IS NULL THEN 1 ELSE 0 END)"


def _collect_school_profile_snapshot(cursor, table_names: List[str], schema: Dict[str, List[str]]) -> Dict[str, Any]:
    if "school_profile" not in table_names:
        return {}
    columns = set(schema.get("school_profile") or [])
    wanted = [
        "school_name",
        "sub_line",
        "address_line1",
        "address_line2",
        "address_line3",
        "contact_info",
        "receipt_note",
        "institution_profile",
        "affiliated_university",
        "institution_code",
        "academic_calendar_type",
        "updated_at",
    ]
    select_columns = [column for column in wanted if column in columns]
    if not select_columns:
        return {}
    try:
        cursor.execute(f"SELECT {', '.join(_quote_identifier(column) for column in select_columns)} FROM `school_profile` LIMIT 1")
        row = cursor.fetchone() or {}
        return {column: str(row.get(column) or "") for column in select_columns}
    except Exception:
        return {}


def _collect_student_quality_snapshot(cursor, table_names: List[str], schema: Dict[str, List[str]]) -> Dict[str, Any]:
    if "studfulldetails" not in table_names:
        return {}
    columns = set(schema.get("studfulldetails") or [])
    expressions = ["COUNT(*) AS total_students"]
    metric_columns = {
        "missing_mobile": "MobileNumber",
        "missing_apaar": "APAAR_Number",
        "missing_aadhaar": "Student_Aadhar_Number",
        "missing_father_name": "Father_Name",
        "missing_mother_name": "Mother_Name",
    }
    for metric, column in metric_columns.items():
        if column in columns:
            expressions.append(f"{_safe_count_expression(column)} AS {metric}")
    if "Sex" in columns:
        expressions.extend([
            "SUM(CASE WHEN LOWER(TRIM(`Sex`)) IN ('m', 'male', 'boy', 'boys') THEN 1 ELSE 0 END) AS boys",
            "SUM(CASE WHEN LOWER(TRIM(`Sex`)) IN ('f', 'female', 'girl', 'girls') THEN 1 ELSE 0 END) AS girls",
        ])
    try:
        cursor.execute(f"SELECT {', '.join(expressions)} FROM `studfulldetails`")
        row = cursor.fetchone() or {}
        return {key: int(row.get(key) or 0) for key in row.keys()}
    except Exception:
        return {}


def _collect_erp_status_snapshot(
    conn,
    *,
    database_name: Optional[str] = None,
    table_names: Optional[List[str]] = None,
    row_counts: Optional[Dict[str, int]] = None,
    total_rows: Optional[int] = None,
) -> Dict[str, Any]:
    cursor = conn.cursor(dictionary=True)
    try:
        if not database_name:
            cursor.execute("SELECT DATABASE() AS database_name")
            database_name = str((cursor.fetchone() or {}).get("database_name") or database.DB_CONFIG.get("database") or "database")
        if table_names is None:
            table_names = database.get_existing_tables(conn)
        if row_counts is None:
            row_counts = {table_name: database.get_table_row_count(table_name, conn) for table_name in table_names}
        if total_rows is None:
            total_rows = sum(int(value or 0) for value in row_counts.values())

        schema = database.get_database_schema_summary(conn)
        key_counts = {
            table_name: int(row_counts.get(table_name) or 0)
            for table_name in ERP_STATUS_KEY_TABLES
            if table_name in row_counts
        }
        snapshot = {
            "format": "erp-status-snapshot-v1",
            "captured_at": datetime.utcnow().isoformat() + "Z",
            "database": database_name,
            "table_count": len(table_names),
            "row_count": int(total_rows or 0),
            "schema_fingerprint": _schema_fingerprint(schema),
            "key_counts": key_counts,
            "school_profile": _collect_school_profile_snapshot(cursor, table_names, schema),
            "student_quality": _collect_student_quality_snapshot(cursor, table_names, schema),
        }
        return snapshot
    finally:
        cursor.close()


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        with temp_path.open("w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_path, path)
    finally:
        try:
            temp_path.unlink(missing_ok=True)
        except Exception:
            pass


def _atomic_write_json(path: Path, payload: Dict[str, Any]) -> None:
    _atomic_write_text(path, json.dumps(payload, indent=2, default=str))


def _backup_free_space_payload() -> Dict[str, Any]:
    FULL_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    usage = shutil.disk_usage(FULL_BACKUP_DIR)
    return {
        "path": str(FULL_BACKUP_DIR),
        "free_bytes": usage.free,
        "min_required_bytes": BACKUP_MIN_FREE_BYTES,
        "ok": usage.free >= BACKUP_MIN_FREE_BYTES,
    }


def _ensure_backup_free_space() -> Dict[str, Any]:
    free_space = _backup_free_space_payload()
    if not free_space["ok"]:
        raise RuntimeError(
            f"Backup disk space is low. Free {free_space['free_bytes']} bytes; "
            f"minimum required {free_space['min_required_bytes']} bytes."
        )
    return free_space


def _status_snapshot_path(reason: str, database_name: str, stamp: str) -> Path:
    safe_reason = _safe_bundle_segment(reason, "snapshot")
    safe_database = _safe_bundle_segment(database_name, "database")
    return STATUS_SNAPSHOT_DIR / f"erp-status-snapshot-{safe_database}-{safe_reason}-{stamp}.json"


def _write_status_snapshot_file(snapshot: Dict[str, Any], *, reason: str, database_name: str, stamp: str) -> Dict[str, Any]:
    STATUS_SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    snapshot_path = _status_snapshot_path(reason, database_name, stamp)
    envelope = {
        "format": "erp-status-snapshot-file-v1",
        "created_at": datetime.utcnow().isoformat() + "Z",
        "reason": reason,
        "database": database_name,
        "snapshot": snapshot,
    }
    _atomic_write_json(snapshot_path, envelope)
    sha = _calculate_file_sha256(snapshot_path)
    return {
        "file_name": snapshot_path.name,
        "path": str(snapshot_path),
        "size_bytes": snapshot_path.stat().st_size,
        "sha256": sha,
    }


def _create_complete_database_backup(conn, reason: str = "manual", progress=None) -> Dict[str, Any]:
    FULL_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    free_space = _ensure_backup_free_space()

    cursor = conn.cursor(dictionary=True, buffered=False)
    table_names = database.get_existing_tables(conn)
    cursor.execute("SELECT DATABASE() AS database_name")
    database_name = str((cursor.fetchone() or {}).get("database_name") or database.DB_CONFIG.get("database") or "database")
    safe_database = _safe_bundle_segment(database_name, "database")
    safe_reason = _safe_bundle_segment(reason, "manual")
    stamp = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
    backup_path = FULL_BACKUP_DIR / f"complete-db-backup-{safe_database}-{safe_reason}-{stamp}.sql"
    temp_backup_path = backup_path.with_name(f".{backup_path.name}.{uuid.uuid4().hex}.partial")

    row_counts: Dict[str, int] = {}
    total_rows = 0
    sha256 = hashlib.sha256()
    started_at = datetime.utcnow().isoformat() + "Z"

    def write_line(handle, line: str = "") -> None:
        encoded = (line + "\n").encode("utf-8")
        handle.write(encoded)
        sha256.update(encoded)

    try:
        with temp_backup_path.open("wb") as handle:
            write_line(handle, "-- AI School ERP complete database backup")
            write_line(handle, f"-- Created UTC: {started_at}")
            write_line(handle, f"-- Database: {database_name}")
            write_line(handle, f"-- Reason: {reason}")
            write_line(handle)
            write_line(handle, "SET FOREIGN_KEY_CHECKS=0;")
            write_line(handle, "SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';")
            write_line(handle, f"CREATE DATABASE IF NOT EXISTS {_quote_identifier(database_name)};")
            write_line(handle, f"USE {_quote_identifier(database_name)};")
            write_line(handle)

            for table_name in table_names:
                quoted_table = _quote_identifier(table_name)
                cursor.execute(f"SHOW CREATE TABLE {quoted_table}")
                create_row = cursor.fetchone() or {}
                create_sql = create_row.get("Create Table") or create_row.get("Create View")
                if not create_sql:
                    continue

                write_line(handle, f"-- Table: {table_name}")
                write_line(handle, f"DROP TABLE IF EXISTS {quoted_table};")
                write_line(handle, create_sql + ";")

                cursor.execute(f"SELECT * FROM {quoted_table}")
                row_counts[table_name] = 0
                columns = None
                while True:
                    rows = cursor.fetchmany(100)
                    if not rows:
                        break
                    if columns is None:
                        columns = list(rows[0].keys())
                        column_sql = ", ".join(_quote_identifier(column) for column in columns)
                    for row in rows:
                        value_sql = ", ".join(_sql_literal(row.get(column)) for column in columns)
                        write_line(handle, f"INSERT INTO {quoted_table} ({column_sql}) VALUES ({value_sql});")
                    row_counts[table_name] += len(rows)
                    total_rows += len(rows)
                    if progress:
                        progress(table=table_name, rows=total_rows, tables=len(row_counts), total_tables=len(table_names))
                write_line(handle)

            write_line(handle, "SET FOREIGN_KEY_CHECKS=1;")
            handle.flush()
            os.fsync(handle.fileno())

        os.replace(temp_backup_path, backup_path)
        finished_at = datetime.utcnow().isoformat() + "Z"
        status_snapshot = _collect_erp_status_snapshot(
            conn,
            database_name=database_name,
            table_names=table_names,
            row_counts=row_counts,
            total_rows=total_rows,
        )
        snapshot_file = _write_status_snapshot_file(
            status_snapshot,
            reason=reason,
            database_name=database_name,
            stamp=stamp,
        )

        backup = {
            "path": str(backup_path),
            "file_name": backup_path.name,
            "database": database_name,
            "table_count": len(table_names),
            "row_count": total_rows,
            "row_counts": row_counts,
            "sha256": sha256.hexdigest(),
            "created_at": started_at,
            "finished_at": finished_at,
            "reason": reason,
            "size_bytes": backup_path.stat().st_size if backup_path.exists() else 0,
            "status_snapshot": status_snapshot,
            "status_snapshot_file": snapshot_file,
            "free_space_before": free_space,
            "completed": True,
        }
        _write_full_backup_manifest(backup)
        backup["validation"] = _validate_full_backup_file(backup_path, require_manifest=True)
        return backup
    finally:
        try:
            temp_backup_path.unlink(missing_ok=True)
        except Exception:
            pass
        cursor.close()


def _full_backup_manifest_path(backup_path: Path) -> Path:
    return backup_path.with_suffix(backup_path.suffix + ".manifest.json")


def _write_full_backup_manifest(backup: Dict[str, Any]) -> None:
    backup_path = Path(str(backup.get("path") or ""))
    manifest_path = _full_backup_manifest_path(backup_path)
    manifest = {
        "format": "erp-complete-db-backup-v4",
        "file_name": backup.get("file_name"),
        "database": backup.get("database"),
        "created_at": backup.get("created_at"),
        "finished_at": backup.get("finished_at"),
        "reason": backup.get("reason"),
        "table_count": backup.get("table_count"),
        "row_count": backup.get("row_count"),
        "row_counts": backup.get("row_counts") or {},
        "sha256": backup.get("sha256"),
        "size_bytes": backup.get("size_bytes"),
        "status_snapshot": backup.get("status_snapshot") or {},
        "status_snapshot_file": backup.get("status_snapshot_file") or {},
        "free_space_before": backup.get("free_space_before") or {},
        "completed": bool(backup.get("completed")),
    }
    _atomic_write_json(manifest_path, manifest)


def _read_backup_state() -> Dict[str, Any]:
    if not BACKUP_STATE_FILE.exists():
        return {}
    try:
        data = json.loads(BACKUP_STATE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write_backup_state(state: Dict[str, Any]) -> None:
    FULL_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    _atomic_write_json(BACKUP_STATE_FILE, state)


def _append_backup_audit(event: str, status: str, details: Dict[str, Any]) -> None:
    FULL_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    record = {
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "event": event,
        "status": status,
        "details": details,
    }
    with BACKUP_AUDIT_FILE.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, default=str) + "\n")


def _read_backup_audit(limit: int = 50) -> List[Dict[str, Any]]:
    if not BACKUP_AUDIT_FILE.exists():
        return []
    try:
        lines = BACKUP_AUDIT_FILE.read_text(encoding="utf-8", errors="replace").splitlines()
    except Exception:
        return []
    records: List[Dict[str, Any]] = []
    for line in reversed(lines[-max(limit * 2, limit):]):
        try:
            item = json.loads(line)
            if isinstance(item, dict):
                records.append(item)
        except Exception:
            continue
        if len(records) >= limit:
            break
    return records


def _backup_manifest_sort_key(path: Path) -> str:
    manifest = _read_full_backup_manifest(path)
    return str(manifest.get("created_at") or datetime.utcfromtimestamp(path.stat().st_mtime).isoformat() + "Z")


def _prune_scheduled_backups() -> Dict[str, int]:
    pruned: Dict[str, int] = {}
    for reason, limit in BACKUP_RETENTION_LIMITS.items():
        backups = [
            path for path in FULL_BACKUP_DIR.glob("complete-db-backup-*.sql")
            if (_read_full_backup_manifest(path).get("reason") == reason)
        ]
        backups.sort(key=_backup_manifest_sort_key, reverse=True)
        for path in backups[limit:]:
            manifest_path = _full_backup_manifest_path(path)
            try:
                path.unlink(missing_ok=True)
                manifest_path.unlink(missing_ok=True)
                pruned[reason] = pruned.get(reason, 0) + 1
            except Exception as exc:
                _append_backup_audit("backup_retention_delete", "error", {"file_name": path.name, "error": str(exc)})
    return pruned


def _prune_status_snapshots(limit: int = STATUS_SNAPSHOT_RETENTION_LIMIT) -> int:
    STATUS_SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    snapshots = sorted(
        STATUS_SNAPSHOT_DIR.glob("erp-status-snapshot-*.json"),
        key=lambda item: item.stat().st_mtime,
        reverse=True,
    )
    pruned = 0
    for path in snapshots[max(1, int(limit or STATUS_SNAPSHOT_RETENTION_LIMIT)):]:
        try:
            path.unlink(missing_ok=True)
            pruned += 1
        except Exception as exc:
            _append_backup_audit("status_snapshot_retention_delete", "error", {"file_name": path.name, "error": str(exc)})
    return pruned


def _latest_backup_for_reason(reason: str) -> Dict[str, Any]:
    candidates = []
    for path in FULL_BACKUP_DIR.glob("complete-db-backup-*.sql"):
        manifest = _read_full_backup_manifest(path)
        if manifest.get("reason") == reason:
            candidates.append((path, manifest))
    if not candidates:
        return {}
    candidates.sort(key=lambda item: str(item[1].get("created_at") or ""), reverse=True)
    path, manifest = candidates[0]
    return {
        "file_name": path.name,
        "created_at": manifest.get("created_at") or "",
        "row_count": manifest.get("row_count") or 0,
        "table_count": manifest.get("table_count") or 0,
        "sha256": manifest.get("sha256") or "",
    }


def _scheduled_backup_due(reason: str, now: datetime) -> bool:
    latest = _latest_backup_for_reason(reason)
    created_at = str(latest.get("created_at") or "")
    if not created_at:
        return True
    if reason == "scheduled-daily":
        return not created_at.startswith(now.strftime("%Y-%m-%d"))
    if reason == "scheduled-weekly":
        try:
            latest_dt = datetime.fromisoformat(created_at.replace("Z", "+00:00")).replace(tzinfo=None)
            return latest_dt.isocalendar()[:2] != now.isocalendar()[:2]
        except Exception:
            return True
    if reason == "scheduled-monthly":
        return not created_at.startswith(now.strftime("%Y-%m"))
    return False


def _auto_snapshot_due_slots(state: Dict[str, Any], now: datetime) -> List[str]:
    created = state.get("auto_snapshots_created") if isinstance(state.get("auto_snapshots_created"), dict) else {}
    today = now.strftime("%Y-%m-%d")
    due: List[str] = []
    for slot in _auto_snapshot_slots():
        slot_dt = datetime.strptime(f"{today} {slot}", "%Y-%m-%d %H:%M")
        slot_key = f"{today}|{slot}"
        if now >= slot_dt and not created.get(slot_key):
            due.append(slot)
    return due


def _mark_auto_snapshot_created(state: Dict[str, Any], slot: str, result: Dict[str, Any], now: datetime) -> None:
    created = state.get("auto_snapshots_created") if isinstance(state.get("auto_snapshots_created"), dict) else {}
    today = now.strftime("%Y-%m-%d")
    slot_key = f"{today}|{slot}"
    created[slot_key] = {
        "created_at": datetime.utcnow().isoformat() + "Z",
        "file_name": result.get("file_name"),
        "relative_path": result.get("relative_path"),
        "period": result.get("period"),
        "sha256": result.get("sha256"),
    }
    cutoff = now - timedelta(days=45)
    state["auto_snapshots_created"] = {
        key: value for key, value in created.items()
        if key[:10] >= cutoff.strftime("%Y-%m-%d")
    }


def run_scheduled_backup_cycle(trigger: str = "scheduler") -> Dict[str, Any]:
    with backup_scheduler_lock:
        now = datetime.now()
        state = _read_backup_state()
        state["last_cycle_started_at"] = now.isoformat() + "Z"
        state["last_trigger"] = trigger
        created: List[Dict[str, Any]] = []
        auto_snapshots_created: List[Dict[str, Any]] = []
        errors: List[Dict[str, Any]] = []
        conn = database.get_db_connection()
        if not conn:
            error = {"scope": "database", "error": "Database connection failed"}
            errors.append(error)
            state["last_status"] = "error"
            state["last_error"] = error["error"]
            state["last_cycle_finished_at"] = datetime.utcnow().isoformat() + "Z"
            _write_backup_state(state)
            _append_backup_audit("backup_scheduler_cycle", "error", {"trigger": trigger, "errors": errors})
            return {"status": "error", "created": created, "errors": errors}
        try:
            try:
                from COEScansRouter import apply_retention_maintenance
                coe_retention = apply_retention_maintenance()
                state["last_coe_retention"] = coe_retention
                _append_backup_audit("coe_retention_maintenance", "success", coe_retention)
            except Exception as exc:
                coe_retention = {"purged": 0, "error": str(exc)}
                errors.append({"reason": "coe-retention", "error": str(exc)})
                _append_backup_audit("coe_retention_maintenance", "error", coe_retention)
            for reason in ("scheduled-daily", "scheduled-weekly", "scheduled-monthly"):
                if not _scheduled_backup_due(reason, now):
                    continue
                try:
                    backup = _create_complete_database_backup(conn, reason=reason)
                    created.append({
                        "reason": reason,
                        "file_name": backup.get("file_name"),
                        "row_count": backup.get("row_count"),
                        "table_count": backup.get("table_count"),
                        "sha256": backup.get("sha256"),
                        "validation": backup.get("validation") or {},
                        "status_snapshot_file": backup.get("status_snapshot_file") or {},
                    })
                    _append_backup_audit("scheduled_backup_created", "success", created[-1])
                except Exception as exc:
                    errors.append({"reason": reason, "error": str(exc)})
                    _append_backup_audit("scheduled_backup_created", "error", {"reason": reason, "error": str(exc)})
            for slot in _auto_snapshot_due_slots(state, now):
                try:
                    snapshot = _create_auto_snapshot_zip(conn, slot=slot, trigger=trigger)
                    auto_snapshots_created.append(snapshot)
                    _mark_auto_snapshot_created(state, slot, snapshot, now)
                except Exception as exc:
                    errors.append({"reason": f"auto-snapshot-{slot}", "error": str(exc)})
                    _append_backup_audit("auto_snapshot_zip_created", "error", {"slot": slot, "trigger": trigger, "error": str(exc)})
            pruned = _prune_scheduled_backups()
            pruned_status_snapshots = _prune_status_snapshots()
            state["last_status"] = "success" if not errors else "error"
            state["last_error"] = "; ".join(item.get("error", "") for item in errors)
            state["last_cycle_finished_at"] = datetime.utcnow().isoformat() + "Z"
            state["last_created"] = created
            state["last_auto_snapshots_created"] = auto_snapshots_created
            state["last_pruned"] = pruned
            state["last_status_snapshots_pruned"] = pruned_status_snapshots
            state["retention"] = BACKUP_RETENTION_LIMITS
            state["status_snapshot_retention"] = STATUS_SNAPSHOT_RETENTION_LIMIT
            _write_backup_state(state)
            _append_backup_audit(
                "backup_scheduler_cycle",
                state["last_status"],
                {
                    "trigger": trigger,
                    "created": created,
                    "auto_snapshots_created": auto_snapshots_created,
                    "pruned": pruned,
                    "status_snapshots_pruned": pruned_status_snapshots,
                    "errors": errors,
                },
            )
            return {
                "status": state["last_status"],
                "created": created,
                "auto_snapshots_created": auto_snapshots_created,
                "pruned": pruned,
                "status_snapshots_pruned": pruned_status_snapshots,
                "coe_retention": coe_retention,
                "errors": errors,
            }
        finally:
            conn.close()


def _backup_scheduler_loop() -> None:
    while True:
        try:
            run_scheduled_backup_cycle(trigger="automatic")
        except Exception as exc:
            _append_backup_audit("backup_scheduler_cycle", "error", {"trigger": "automatic", "error": str(exc)})
            log_backend_event("backup_scheduler_error", error=str(exc))
        time.sleep(max(300, BACKUP_SCHEDULER_INTERVAL_SECONDS))


def start_backup_scheduler() -> None:
    global backup_scheduler_started
    if __import__('tenant_config').is_multi_tenant_mode():
        log_backend_event('backup_scheduler_external', reason='Use company-db.py backup-school with offsite storage for each school')
        return
    if backup_scheduler_started or os.getenv("ERP_BACKUP_SCHEDULER_DISABLED", "").strip().lower() in {"1", "true", "yes"}:
        return
    backup_scheduler_started = True
    thread = threading.Thread(target=_backup_scheduler_loop, name="erp-backup-scheduler", daemon=True)
    thread.start()
    log_backend_event("backup_scheduler_started", interval_seconds=BACKUP_SCHEDULER_INTERVAL_SECONDS, retention=BACKUP_RETENTION_LIMITS)


def _calculate_file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _read_full_backup_manifest(backup_path: Path) -> Dict[str, Any]:
    manifest_path = _full_backup_manifest_path(backup_path)
    if not manifest_path.exists():
        return {}
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _resolve_full_backup_path(file_name: str) -> Path:
    clean_name = Path(file_name or "").name
    if not clean_name.lower().endswith(".sql"):
        raise HTTPException(status_code=400, detail="Choose a .sql backup file.")
    backup_path = (FULL_BACKUP_DIR / clean_name).resolve()
    allowed_root = FULL_BACKUP_DIR.resolve()
    if not str(backup_path).startswith(str(allowed_root)) or not backup_path.exists() or not backup_path.is_file():
        raise HTTPException(status_code=404, detail="Backup file not found.")
    return backup_path


def _validate_full_backup_file(backup_path: Path, require_manifest: bool = False) -> Dict[str, Any]:
    manifest = _read_full_backup_manifest(backup_path)
    if require_manifest and not manifest:
        raise HTTPException(status_code=409, detail="Restore requires a backup manifest. Create a new complete DB backup and restore from that verified file.")
    if require_manifest and manifest and not manifest.get("completed"):
        raise HTTPException(status_code=409, detail="Backup manifest does not mark this backup as completed. Restore blocked.")
    actual_sha = _calculate_file_sha256(backup_path)
    expected_sha = str(manifest.get("sha256") or "")
    valid_hash = bool(expected_sha) and hmac.compare_digest(expected_sha, actual_sha)
    if manifest and not valid_hash:
        raise HTTPException(status_code=409, detail="Backup hash mismatch. Restore blocked.")
    expected_size = int(manifest.get("size_bytes") or 0) if manifest else 0
    actual_size = backup_path.stat().st_size
    if manifest and expected_size and expected_size != actual_size:
        raise HTTPException(status_code=409, detail="Backup size mismatch. Restore blocked.")
    with backup_path.open("rb") as handle:
        first_bytes = handle.read(4096)
    if b"AI School ERP complete database backup" not in first_bytes:
        raise HTTPException(status_code=400, detail="This file is not an ERP complete database backup.")
    snapshot_file = manifest.get("status_snapshot_file") if isinstance(manifest.get("status_snapshot_file"), dict) else {}
    return {
        "file_name": backup_path.name,
        "size_bytes": actual_size,
        "sha256": actual_sha,
        "hash_verified": valid_hash,
        "size_verified": bool(not expected_size or expected_size == actual_size),
        "completed": bool(manifest.get("completed")) if manifest else False,
        "manifest": manifest,
        "status_snapshot": manifest.get("status_snapshot") if isinstance(manifest.get("status_snapshot"), dict) else {},
        "status_snapshot_file": snapshot_file,
    }


def _list_full_database_backups() -> List[Dict[str, Any]]:
    FULL_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backups: List[Dict[str, Any]] = []
    for path in sorted(FULL_BACKUP_DIR.glob("complete-db-backup-*.sql"), key=lambda item: item.stat().st_mtime, reverse=True):
        manifest = _read_full_backup_manifest(path)
        status_snapshot = manifest.get("status_snapshot") if isinstance(manifest.get("status_snapshot"), dict) else {}
        backups.append({
            "file_name": path.name,
            "size_bytes": path.stat().st_size,
            "modified_at": datetime.utcfromtimestamp(path.stat().st_mtime).isoformat() + "Z",
            "database": manifest.get("database") or "",
            "created_at": manifest.get("created_at") or "",
            "reason": manifest.get("reason") or "",
            "table_count": manifest.get("table_count") or 0,
            "row_count": manifest.get("row_count") or 0,
            "sha256": manifest.get("sha256") or "",
            "manifest_available": bool(manifest),
            "completed": bool(manifest.get("completed")) if manifest else False,
            "status_snapshot_file": manifest.get("status_snapshot_file") if isinstance(manifest.get("status_snapshot_file"), dict) else {},
            "schema_fingerprint": status_snapshot.get("schema_fingerprint") or "",
            "school_profile": status_snapshot.get("school_profile") or {},
            "student_quality": status_snapshot.get("student_quality") or {},
            "key_counts": status_snapshot.get("key_counts") or {},
        })
    return backups


def _read_status_snapshot_file(path: Path) -> Dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _list_status_snapshot_files() -> List[Dict[str, Any]]:
    STATUS_SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    snapshots: List[Dict[str, Any]] = []
    for path in sorted(STATUS_SNAPSHOT_DIR.glob("erp-status-snapshot-*.json"), key=lambda item: item.stat().st_mtime, reverse=True):
        envelope = _read_status_snapshot_file(path)
        snapshot = envelope.get("snapshot") if isinstance(envelope.get("snapshot"), dict) else {}
        snapshots.append({
            "file_name": path.name,
            "size_bytes": path.stat().st_size,
            "modified_at": datetime.utcfromtimestamp(path.stat().st_mtime).isoformat() + "Z",
            "created_at": envelope.get("created_at") or "",
            "reason": envelope.get("reason") or "",
            "database": envelope.get("database") or snapshot.get("database") or "",
            "table_count": snapshot.get("table_count") or 0,
            "row_count": snapshot.get("row_count") or 0,
            "schema_fingerprint": snapshot.get("schema_fingerprint") or "",
            "school_profile": snapshot.get("school_profile") or {},
            "student_quality": snapshot.get("student_quality") or {},
            "key_counts": snapshot.get("key_counts") or {},
            "sha256": _calculate_file_sha256(path),
        })
    return snapshots


def _write_uploaded_backup_manifest(backup_path: Path, *, reason: str, status_snapshot: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    sha = _calculate_file_sha256(backup_path)
    manifest = {
        "format": "erp-complete-db-backup-v4",
        "file_name": backup_path.name,
        "database": "",
        "created_at": datetime.utcnow().isoformat() + "Z",
        "finished_at": datetime.utcnow().isoformat() + "Z",
        "reason": reason,
        "table_count": 0,
        "row_count": 0,
        "row_counts": {},
        "sha256": sha,
        "size_bytes": backup_path.stat().st_size,
        "status_snapshot": status_snapshot or {},
        "status_snapshot_file": {},
        "free_space_before": _backup_free_space_payload(),
        "completed": True,
    }
    _atomic_write_json(_full_backup_manifest_path(backup_path), manifest)
    return manifest


def _safe_uploaded_backup_name(file_name: str, fallback_extension: str = ".sql") -> str:
    source = Path(file_name or "").name
    stem = _safe_bundle_segment(Path(source).stem or "uploaded-backup", "uploaded-backup")
    suffix = Path(source).suffix.lower() or fallback_extension
    if suffix not in {".sql", ".zip"}:
        suffix = fallback_extension
    stamp = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
    return f"uploaded-{stem}-{stamp}{suffix}"


def _store_uploaded_sql_backup(file_name: str, content: bytes, *, reason: str = "uploaded-sql") -> Dict[str, Any]:
    if not content.strip():
        raise HTTPException(status_code=400, detail="Uploaded SQL file is empty.")
    if b"AI School ERP complete database backup" not in content[:4096]:
        raise HTTPException(status_code=400, detail="Upload an ERP complete database backup SQL file.")
    FULL_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backup_path = FULL_BACKUP_DIR / _safe_uploaded_backup_name(file_name, ".sql")
    backup_path.write_bytes(content)
    manifest = _write_uploaded_backup_manifest(backup_path, reason=reason)
    validation = _validate_full_backup_file(backup_path, require_manifest=True)
    return {
        "file_name": backup_path.name,
        "path": str(backup_path),
        "manifest": manifest,
        "validation": validation,
    }


def _store_uploaded_zip_backup(file_name: str, content: bytes) -> Dict[str, Any]:
    if not zipfile.is_zipfile(io.BytesIO(content)):
        raise HTTPException(status_code=400, detail="Uploaded ZIP is not a valid ZIP archive.")
    with tempfile.TemporaryDirectory(prefix="erp-uploaded-backup-") as temp_dir:
        temp_path = Path(temp_dir)
        with zipfile.ZipFile(io.BytesIO(content), "r") as archive:
            for member in archive.infolist():
                member_name = Path(member.filename).name
                if not member_name or member.is_dir():
                    continue
                target = temp_path / member_name
                with archive.open(member) as source, target.open("wb") as output:
                    shutil.copyfileobj(source, output)
        sql_files = sorted(temp_path.glob("*.sql"))
        if not sql_files:
            raise HTTPException(status_code=400, detail="ZIP does not contain an ERP SQL backup.")
        sql_source = sql_files[0]
        stored = _store_uploaded_sql_backup(sql_source.name, sql_source.read_bytes(), reason="uploaded-zip")
        backup_path = Path(stored["path"])
        manifest_sources = sorted(temp_path.glob("*.manifest.json"))
        if manifest_sources:
            try:
                manifest = json.loads(manifest_sources[0].read_text(encoding="utf-8"))
                if isinstance(manifest, dict):
                    manifest["file_name"] = backup_path.name
                    manifest["sha256"] = _calculate_file_sha256(backup_path)
                    manifest["size_bytes"] = backup_path.stat().st_size
                    manifest["reason"] = manifest.get("reason") or "uploaded-zip"
                    manifest["completed"] = True
                    _atomic_write_json(_full_backup_manifest_path(backup_path), manifest)
                    stored["manifest"] = manifest
                    stored["validation"] = _validate_full_backup_file(backup_path, require_manifest=True)
            except Exception as exc:
                _append_backup_audit("uploaded_zip_manifest_rewrite", "error", {"file_name": file_name, "error": str(exc)})
        return stored


def _auto_snapshot_slots() -> List[str]:
    slots: List[str] = []
    for raw in str(AUTO_SNAPSHOT_TIMES or "").split(","):
        value = raw.strip()
        if not re.match(r"^\d{2}:\d{2}$", value):
            continue
        hour, minute = [int(part) for part in value.split(":", 1)]
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            slots.append(f"{hour:02d}:{minute:02d}")
    return slots or ["06:00", "18:00"]


def _auto_snapshot_period_name(slot: str) -> str:
    try:
        hour = int(str(slot).split(":", 1)[0])
    except Exception:
        hour = 0
    if 4 <= hour < 12:
        return "morning"
    if 12 <= hour < 20:
        return "evening"
    return "night"


def _auto_snapshot_folder(now: datetime) -> Path:
    iso = now.isocalendar()
    return AUTO_SNAPSHOT_DIR / now.strftime("%Y-%m") / f"week-{iso.week:02d}" / now.strftime("%Y-%m-%d")


def _auto_snapshot_info_from_zip(path: Path) -> Dict[str, Any]:
    info: Dict[str, Any] = {}
    try:
        with zipfile.ZipFile(path, "r") as archive:
            with archive.open("backup-info.json") as handle:
                info = json.loads(handle.read().decode("utf-8"))
    except Exception:
        info = {}
    rel = path.relative_to(AUTO_SNAPSHOT_DIR) if AUTO_SNAPSHOT_DIR in path.parents else path.name
    return {
        "file_name": path.name,
        "relative_path": str(rel).replace("\\", "/"),
        "size_bytes": path.stat().st_size,
        "modified_at": datetime.utcfromtimestamp(path.stat().st_mtime).isoformat() + "Z",
        "sha256": _calculate_file_sha256(path),
        "month": path.parents[2].name if len(path.parents) >= 3 and path.parents[2] != AUTO_SNAPSHOT_DIR else "",
        "week": path.parents[1].name if len(path.parents) >= 2 and path.parents[1] != AUTO_SNAPSHOT_DIR else "",
        "day": path.parent.name,
        **info,
    }


def _create_auto_snapshot_zip(conn, *, slot: str, trigger: str = "automatic") -> Dict[str, Any]:
    now = datetime.now()
    period = _auto_snapshot_period_name(slot)
    reason = f"auto-snapshot-{period}"
    backup = _create_complete_database_backup(conn, reason=reason)
    sql_path = Path(str(backup.get("path") or ""))
    manifest_path = _full_backup_manifest_path(sql_path)
    snapshot_file = backup.get("status_snapshot_file") if isinstance(backup.get("status_snapshot_file"), dict) else {}
    snapshot_path = Path(str(snapshot_file.get("path") or ""))
    if not sql_path.exists() or not manifest_path.exists():
        raise RuntimeError("Auto snapshot source backup was not created correctly.")

    folder = _auto_snapshot_folder(now)
    folder.mkdir(parents=True, exist_ok=True)
    safe_db = _safe_bundle_segment(str(backup.get("database") or "database"), "database")
    stamp = now.strftime("%Y%m%d_%H%M%S")
    zip_path = folder / f"auto-snapshot-{safe_db}-{period}-{stamp}.zip"
    backup_info = {
        "format": "erp-auto-snapshot-zip-v1",
        "created_at": datetime.utcnow().isoformat() + "Z",
        "local_created_at": now.isoformat(timespec="seconds"),
        "slot": slot,
        "period": period,
        "trigger": trigger,
        "database": backup.get("database"),
        "sql_file_name": sql_path.name,
        "manifest_file_name": manifest_path.name,
        "status_snapshot_file_name": snapshot_path.name if snapshot_path.exists() else "",
        "table_count": backup.get("table_count"),
        "row_count": backup.get("row_count"),
        "sql_sha256": backup.get("sha256"),
        "status_snapshot": backup.get("status_snapshot") or {},
    }

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        archive.write(sql_path, sql_path.name)
        archive.write(manifest_path, manifest_path.name)
        if snapshot_path.exists():
            archive.write(snapshot_path, snapshot_path.name)
        archive.writestr("backup-info.json", json.dumps(backup_info, indent=2, default=str))

    zip_sha = _calculate_file_sha256(zip_path)
    for path in (sql_path, manifest_path, snapshot_path):
        try:
            if path.exists():
                path.unlink()
        except Exception as exc:
            _append_backup_audit("auto_snapshot_temp_cleanup", "error", {"path": str(path), "error": str(exc)})

    result = {
        **_auto_snapshot_info_from_zip(zip_path),
        "path": str(zip_path),
        "sha256": zip_sha,
    }
    _append_backup_audit("auto_snapshot_zip_created", "success", result)
    return result


def _list_auto_snapshot_zips() -> List[Dict[str, Any]]:
    AUTO_SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    snapshots = [
        _auto_snapshot_info_from_zip(path)
        for path in sorted(AUTO_SNAPSHOT_DIR.glob("*/*/*/*.zip"), key=lambda item: item.stat().st_mtime, reverse=True)
    ]
    return snapshots


def _resolve_auto_snapshot_zip(relative_path: str) -> Path:
    clean = str(relative_path or "").replace("\\", "/").strip().lstrip("/")
    if not clean.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Choose a ZIP snapshot.")
    path = (AUTO_SNAPSHOT_DIR / clean).resolve()
    allowed = AUTO_SNAPSHOT_DIR.resolve()
    if not str(path).startswith(str(allowed)) or not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Snapshot ZIP not found.")
    return path


def _extract_auto_snapshot_zip(zip_path: Path) -> Path:
    extract_root = FULL_BACKUP_DIR / "auto-snapshot-restore-work"
    extract_dir = extract_root / zip_path.stem
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as archive:
        for member in archive.infolist():
            member_name = Path(member.filename).name
            if not member_name or member.is_dir():
                continue
            target = extract_dir / member_name
            with archive.open(member) as source, target.open("wb") as output:
                shutil.copyfileobj(source, output)
    return extract_dir


def _split_sql_backup_statements(sql_text: str) -> List[str]:
    sql_text = "\n".join(
        line for line in sql_text.splitlines()
        if not line.lstrip().startswith("--")
    )
    statements: List[str] = []
    current: List[str] = []
    quote: Optional[str] = None
    escaped = False
    for char in sql_text:
        current.append(char)
        if escaped:
            escaped = False
            continue
        if char == "\\":
            escaped = True
            continue
        if quote:
            if char == quote:
                quote = None
            continue
        if char in {"'", '"', "`"}:
            quote = char
            continue
        if char == ";":
            statement = "".join(current).strip()
            if statement and not statement.startswith("--"):
                statements.append(statement[:-1].strip())
            current = []
    tail = "".join(current).strip()
    if tail:
        statements.append(tail)
    return statements


def _restore_complete_database_backup(conn, backup_path: Path) -> Dict[str, Any]:
    _validate_full_backup_file(backup_path, require_manifest=True)
    sql_text = backup_path.read_text(encoding="utf-8", errors="ignore")
    statements = _split_sql_backup_statements(sql_text)
    if not statements:
        raise HTTPException(status_code=400, detail="Backup does not contain SQL statements.")
    cursor = conn.cursor()
    executed = 0
    try:
        cursor.execute("SET FOREIGN_KEY_CHECKS=0")
        for statement in statements:
            stripped = statement.strip()
            if not stripped or stripped.startswith("--"):
                continue
            cursor.execute(stripped)
            executed += 1
        cursor.execute("SET FOREIGN_KEY_CHECKS=1")
        conn.commit()
        return {"executed_statements": executed}
    except Exception:
        conn.rollback()
        try:
            cursor.execute("SET FOREIGN_KEY_CHECKS=1")
        except Exception:
            pass
        raise
    finally:
        cursor.close()


def _statement_targets_database(statement: str) -> bool:
    return bool(re.match(r"^\s*(CREATE|DROP)\s+(DATABASE|SCHEMA)\b", statement, re.IGNORECASE))


def _statement_uses_database(statement: str) -> bool:
    return bool(re.match(r"^\s*USE\s+", statement, re.IGNORECASE))


def _test_restore_complete_database_backup(conn, backup_path: Path, *, source_label: str = "") -> Dict[str, Any]:
    validation = _validate_full_backup_file(backup_path, require_manifest=True)
    sql_text = backup_path.read_text(encoding="utf-8", errors="ignore")
    statements = _split_sql_backup_statements(sql_text)
    if not statements:
        raise HTTPException(status_code=400, detail="Backup does not contain SQL statements.")

    expected_snapshot = validation.get("status_snapshot") if isinstance(validation.get("status_snapshot"), dict) else {}
    executed = 0
    cursor = conn.cursor()
    cursor.execute("SELECT DATABASE()")
    live_row = cursor.fetchone()
    live_database = str((live_row[0] if isinstance(live_row, tuple) else live_row) or database.DB_CONFIG.get("database") or "database")
    temp_database = _safe_bundle_segment(f"test_restore_{live_database}_{uuid.uuid4().hex[:10]}", "test_restore")[:60]
    try:
        cursor.execute(f"DROP DATABASE IF EXISTS {_quote_identifier(temp_database)}")
        cursor.execute(
            f"CREATE DATABASE {_quote_identifier(temp_database)} "
            "DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        )
        cursor.execute(f"USE {_quote_identifier(temp_database)}")
        cursor.execute("SET FOREIGN_KEY_CHECKS=0")
        for statement in statements:
            stripped = statement.strip()
            if not stripped or stripped.startswith("--"):
                continue
            if _statement_targets_database(stripped):
                continue
            if _statement_uses_database(stripped):
                cursor.execute(f"USE {_quote_identifier(temp_database)}")
                executed += 1
                continue
            cursor.execute(stripped)
            executed += 1
        cursor.execute("SET FOREIGN_KEY_CHECKS=1")
        conn.commit()
        cursor.execute(f"USE {_quote_identifier(temp_database)}")
        restored_snapshot = _collect_erp_status_snapshot(conn, database_name=temp_database)
        expected_table_count = int(expected_snapshot.get("table_count") or 0)
        expected_row_count = int(expected_snapshot.get("row_count") or 0)
        restored_table_count = int(restored_snapshot.get("table_count") or 0)
        restored_row_count = int(restored_snapshot.get("row_count") or 0)
        expected_schema = str(expected_snapshot.get("schema_fingerprint") or "")
        restored_schema = str(restored_snapshot.get("schema_fingerprint") or "")
        checks = {
            "table_count_match": not expected_table_count or expected_table_count == restored_table_count,
            "row_count_match": not expected_row_count or expected_row_count == restored_row_count,
            "schema_fingerprint_match": not expected_schema or expected_schema == restored_schema,
        }
        passed = bool(checks["table_count_match"] and checks["row_count_match"] and checks["schema_fingerprint_match"])
        result = {
            "passed": passed,
            "source": source_label or backup_path.name,
            "test_database": temp_database,
            "executed_statements": executed,
            "expected": {
                "table_count": expected_table_count,
                "row_count": expected_row_count,
                "schema_fingerprint": expected_schema,
            },
            "restored": {
                "table_count": restored_table_count,
                "row_count": restored_row_count,
                "schema_fingerprint": restored_schema,
            },
            "checks": checks,
            "status_snapshot": restored_snapshot,
        }
        if not passed:
            raise HTTPException(status_code=409, detail={"message": "Test restore completed but validation checks did not match.", "test_restore": result})
        return result
    except HTTPException:
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Test restore failed before touching live database: {exc}") from exc
    finally:
        try:
            cursor.execute("SET FOREIGN_KEY_CHECKS=1")
        except Exception:
            pass
        try:
            cursor.execute(f"DROP DATABASE IF EXISTS {_quote_identifier(temp_database)}")
            conn.commit()
        except Exception as exc:
            _append_backup_audit("test_restore_cleanup", "error", {"test_database": temp_database, "error": str(exc)})
        try:
            cursor.execute(f"USE {_quote_identifier(live_database)}")
        except Exception:
            pass
        try:
            cursor.close()
        except Exception:
            pass


def _sql_backup_from_auto_snapshot(zip_path: Path) -> tuple[Path, Path]:
    extract_dir = _extract_auto_snapshot_zip(zip_path)
    sql_files = sorted(extract_dir.glob("*.sql"))
    if not sql_files:
        raise HTTPException(status_code=400, detail="Snapshot ZIP does not contain a SQL backup.")
    return sql_files[0], extract_dir


def _disk_usage_payload(path: Path) -> Dict[str, Any]:
    usage = shutil.disk_usage(path)
    return {
        "path": str(path),
        "total": usage.total,
        "used": usage.used,
        "free": usage.free,
        "used_percent": round((usage.used / usage.total) * 100, 2) if usage.total else 0,
    }


def _recent_log_lines(path: Path, max_lines: int = 800) -> List[str]:
    if not path.exists():
        return []
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        return lines[-max_lines:]
    except Exception:
        return []


BOT_USER_AGENT_MARKERS = (
    "bot",
    "crawler",
    "spider",
    "slurp",
    "bingpreview",
    "duckduckgo",
    "baiduspider",
    "yandex",
    "facebookexternalhit",
    "whatsapp",
    "telegrambot",
    "linkedinbot",
)


def _is_bot_user_agent(user_agent: str) -> bool:
    text = str(user_agent or "").strip().lower()
    return bool(text and any(marker in text for marker in BOT_USER_AGENT_MARKERS))


def _status_from_message(message: str) -> int:
    match = re.search(r"\((\d{3})\)", str(message or ""))
    if not match:
        return 0
    try:
        return int(match.group(1))
    except ValueError:
        return 0


def _is_expected_frontend_log_noise(source: str, parsed: Dict[str, Any], message: str) -> bool:
    if source != "frontend":
        return False
    event = str(parsed.get("event") or parsed.get("event_type") or "").strip().lower()
    if event not in {"api_get_error", "api_post_error", "api_put_error", "api_delete_error"}:
        return False
    details = parsed.get("details") if isinstance(parsed.get("details"), dict) else {}
    user_agent = str(details.get("user_agent") or parsed.get("user_agent") or "")
    status_code = parsed.get("status_code") or details.get("status_code")
    try:
        status = int(status_code or 0)
    except Exception:
        status = 0
    if not status:
        status = _status_from_message(parsed.get("message") or message)
    return status in {401, 403} and _is_bot_user_agent(user_agent)


def _collect_system_log_health() -> Dict[str, Any]:
    sources = [
        ("backend", BACKEND_LOG_DIR),
        ("frontend", FRONTEND_LOG_DIR),
    ]
    error_count = 0
    failed_api_count = 0
    recent_errors: List[Dict[str, Any]] = []
    for source, directory in sources:
        if not directory.exists():
            continue
        files = sorted(directory.glob("*.log"), key=lambda item: item.stat().st_mtime, reverse=True)[:4]
        for path in files:
            for line in _recent_log_lines(path):
                parts = line.split(" | ", 3)
                level = parts[2] if len(parts) >= 3 else ""
                message = parts[3] if len(parts) >= 4 else line
                parsed: Dict[str, Any] = {}
                try:
                    maybe = json.loads(message)
                    if isinstance(maybe, dict):
                        parsed = maybe
                except Exception:
                    parsed = {}
                if _is_expected_frontend_log_noise(source, parsed, message):
                    continue
                event = str(parsed.get("event") or parsed.get("event_type") or "").lower()
                lower_message = message.lower()
                is_error = str(level).upper() in {"ERROR", "CRITICAL"} or event.endswith("_error") or "failed" in lower_message
                if is_error:
                    error_count += 1
                    if len(recent_errors) < 12:
                        recent_errors.append({
                            "source": source,
                            "file": path.name,
                            "event": parsed.get("event") or parsed.get("event_type") or "",
                            "message": parsed.get("message") or parsed.get("error") or message[:240],
                        })
                details = parsed.get("details") if isinstance(parsed.get("details"), dict) else {}
                status_code = parsed.get("status_code") or details.get("status_code")
                if event in {"api_get_error", "api_post_error", "api_put_error", "api_delete_error"}:
                    failed_api_count += 1
                else:
                    try:
                        if int(status_code or 0) >= 400:
                            failed_api_count += 1
                    except Exception:
                        pass
    return {
        "error_count": error_count,
        "failed_api_count": failed_api_count,
        "recent_errors": recent_errors,
    }


def _build_backup_health() -> Dict[str, Any]:
    backups = _list_full_database_backups()
    snapshots = _list_status_snapshot_files()
    auto_snapshots = _list_auto_snapshot_zips()
    state = _read_backup_state()
    audit = _read_backup_audit(limit=30)
    last_restore = next((item for item in audit if item.get("event") == "full_restore"), None)
    return {
        "scheduler": {
            "enabled": os.getenv("ERP_BACKUP_SCHEDULER_DISABLED", "").strip().lower() not in {"1", "true", "yes"},
            "started": backup_scheduler_started,
            "interval_seconds": BACKUP_SCHEDULER_INTERVAL_SECONDS,
            "retention": BACKUP_RETENTION_LIMITS,
            "state": state,
        },
        "free_space": _backup_free_space_payload(),
        "latest": backups[0] if backups else None,
        "latest_status_snapshot": snapshots[0] if snapshots else None,
        "latest_auto_snapshot": auto_snapshots[0] if auto_snapshots else None,
        "latest_by_schedule": {
            "daily": _latest_backup_for_reason("scheduled-daily"),
            "weekly": _latest_backup_for_reason("scheduled-weekly"),
            "monthly": _latest_backup_for_reason("scheduled-monthly"),
        },
        "backup_count": len(backups),
        "status_snapshot_count": len(snapshots),
        "auto_snapshot_count": len(auto_snapshots),
        "auto_snapshot_times": _auto_snapshot_slots(),
        "last_restore": last_restore,
        "recent_events": audit[:12],
    }


def _build_system_health_alerts(db_health: Dict[str, Any], disk: Dict[str, Dict[str, Any]], backup_health: Dict[str, Any], log_health: Dict[str, Any]) -> List[Dict[str, Any]]:
    alerts = []
    if len(os.getenv("ERP_AUTH_SECRET", "").strip()) < 32:
        alerts.append({"severity": "critical", "code": "weak_auth_secret", "message": "ERP_AUTH_SECRET is missing or shorter than the minimum operational length."})
    if not db_health.get("reachable"):
        alerts.append({"severity": "critical", "code": "database_unreachable", "message": "Database health check failed."})
    for name, usage in disk.items():
        if usage.get("used_percent", 0) >= 90:
            alerts.append({"severity": "warning", "code": "disk_capacity", "scope": name, "message": f"{name} storage is at or above 90% usage."})
    scheduler_state = backup_health.get("scheduler", {}).get("state", {})
    if scheduler_state.get("last_status") == "error":
        alerts.append({"severity": "critical", "code": "backup_scheduler_error", "message": "The latest backup scheduler cycle reported an error."})
    if log_health.get("error_count", 0) > 0:
        alerts.append({"severity": "warning", "code": "recent_log_errors", "count": log_health["error_count"], "message": "Recent backend or frontend log errors require review."})
    return alerts


def _normalize_bool(value: Any, default: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if value is None:
        return default
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _validate_plain_json_value(value: Any) -> None:
    if value is None or isinstance(value, (str, int, float, bool)):
        return
    if isinstance(value, dict):
        if set(value.keys()) == {"__type", "base64"} and value.get("__type") == "bytes":
            if not isinstance(value.get("base64"), str):
                raise HTTPException(status_code=400, detail="Invalid bytes payload found in import bundle.")
            return
        raise HTTPException(status_code=400, detail="Import rows cannot contain nested objects.")
    if isinstance(value, list):
        raise HTTPException(status_code=400, detail="Import rows cannot contain nested arrays.")
    raise HTTPException(status_code=400, detail="Import bundle contains unsupported value types.")


def _validate_import_row(table_name: str, row: Any, allowed_columns: set[str]) -> Dict[str, Any]:
    if not isinstance(row, dict):
        raise HTTPException(status_code=400, detail=f"Invalid row found for table '{table_name}'.")

    cleaned: Dict[str, Any] = {}
    for key, value in row.items():
        if not isinstance(key, str) or key not in allowed_columns:
            raise HTTPException(status_code=400, detail=f"Import bundle contains unsupported column '{key}' for table '{table_name}'.")
        _validate_plain_json_value(value)
        cleaned[key] = value
    return cleaned


def _resolve_tables_from_candidates(available_tables: List[str], candidates: List[str]) -> List[str]:
    lookup = {table.lower(): table for table in available_tables}
    resolved: List[str] = []
    for candidate in candidates:
        actual = lookup.get(str(candidate).lower())
        if actual and actual not in resolved:
            resolved.append(actual)
    return resolved


def _build_secure_export_presets(allowed_tables: List[str]) -> List[Dict[str, Any]]:
    presets: List[Dict[str, Any]] = []
    for key, definition in EXPORT_PRESET_DEFINITIONS.items():
        candidates = definition["candidates"]
        if candidates == "__all__":
            tables = list(allowed_tables)
        else:
            tables = _resolve_tables_from_candidates(allowed_tables, candidates)
        presets.append({
            "key": key,
            "label": definition["label"],
            "description": definition["description"],
            "tables": tables,
        })
    return presets


def _resolve_secure_export_tables(mode: str, requested_tables: Optional[List[str]], allowed_tables: List[str]) -> List[str]:
    requested_mode = (mode or "custom").strip().lower()
    preset_map = {preset["key"]: preset for preset in _build_secure_export_presets(allowed_tables)}

    if requested_mode != "custom":
        preset = preset_map.get(requested_mode)
        if not preset:
            raise HTTPException(status_code=400, detail="Unsupported export mode requested.")
        if not preset["tables"]:
            raise HTTPException(status_code=400, detail="No matching tables are available for the selected preset.")
        return preset["tables"]

    selected_tables = requested_tables or []
    if not selected_tables:
        raise HTTPException(status_code=400, detail="Select at least one table to export.")
    invalid = [table for table in selected_tables if table not in allowed_tables]
    if invalid:
        raise HTTPException(status_code=400, detail=f"Unsupported tables requested: {', '.join(invalid)}")

    deduped: List[str] = []
    for table in selected_tables:
        if table not in deduped:
            deduped.append(table)
    return deduped


def _build_secure_bundle_bytes(
    *,
    export_mode: str,
    selected_tables: List[str],
    export_tables: Dict[str, List[Dict[str, Any]]],
) -> tuple[bytes, str]:
    stamp = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
    file_entries: List[Dict[str, Any]] = []
    file_payloads: Dict[str, bytes] = {}

    for index, table_name in enumerate(selected_tables, start=1):
        safe_table_name = _safe_bundle_segment(table_name, f"table_{index}")
        relative_path = f"data/{index:03d}_{safe_table_name}.json"
        table_rows = export_tables.get(table_name, [])
        file_bytes = json.dumps(table_rows, ensure_ascii=True, indent=2).encode("utf-8")
        file_payloads[relative_path] = file_bytes
        file_entries.append({
            "table": table_name,
            "path": relative_path,
            "row_count": len(table_rows),
            "sha256": hashlib.sha256(file_bytes).hexdigest(),
        })

    unsigned_manifest = {
        "format": TRANSFER_BUNDLE_FORMAT,
        "bundle_type": "erp-secure-data-transfer",
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "database": str(database.DB_CONFIG.get("database") or ""),
        "export_mode": export_mode,
        "table_count": len(selected_tables),
        "tables": selected_tables,
        "files": file_entries,
    }
    manifest = dict(unsigned_manifest)
    manifest["signature"] = _sign_transfer_manifest(unsigned_manifest)

    archive_buffer = io.BytesIO()
    with zipfile.ZipFile(archive_buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=True, indent=2))
        for relative_path, file_bytes in file_payloads.items():
            archive.writestr(relative_path, file_bytes)

    file_name = f"erp-secure-export-{_safe_bundle_segment(export_mode, 'custom')}-{stamp}.zip"
    return archive_buffer.getvalue(), file_name


def _read_secure_bundle_payload(file_bytes: bytes) -> Dict[str, Any]:
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            archive_names = archive.namelist()
            if "manifest.json" not in archive_names:
                raise HTTPException(status_code=400, detail="Import bundle is missing manifest.json.")

            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
            if not isinstance(manifest, dict) or manifest.get("format") != TRANSFER_BUNDLE_FORMAT:
                raise HTTPException(status_code=400, detail="This ZIP file is not a valid ERP secure export bundle.")
            if not _verify_transfer_manifest_signature(manifest):
                raise HTTPException(status_code=400, detail="Import bundle signature is invalid.")

            manifest_tables = manifest.get("tables")
            manifest_files = manifest.get("files")
            if not isinstance(manifest_tables, list) or not isinstance(manifest_files, list):
                raise HTTPException(status_code=400, detail="Import bundle manifest is incomplete.")

            bundle_tables: Dict[str, List[Dict[str, Any]]] = {}
            allowed_archive_names = {"manifest.json"}

            for entry in manifest_files:
                if not isinstance(entry, dict):
                    raise HTTPException(status_code=400, detail="Import bundle manifest has invalid file entries.")

                table_name = entry.get("table")
                relative_path = entry.get("path")
                expected_hash = entry.get("sha256")
                if not isinstance(table_name, str) or table_name not in manifest_tables:
                    raise HTTPException(status_code=400, detail="Import bundle manifest has invalid table references.")
                if not isinstance(relative_path, str) or not relative_path.startswith("data/") or ".." in relative_path or relative_path.startswith("/"):
                    raise HTTPException(status_code=400, detail="Import bundle contains unsafe archive paths.")
                if not isinstance(expected_hash, str) or len(expected_hash) != 64:
                    raise HTTPException(status_code=400, detail="Import bundle manifest has invalid file hashes.")
                if relative_path not in archive_names:
                    raise HTTPException(status_code=400, detail=f"Import bundle is missing data file '{relative_path}'.")

                raw_file = archive.read(relative_path)
                actual_hash = hashlib.sha256(raw_file).hexdigest()
                if not hmac.compare_digest(actual_hash, expected_hash):
                    raise HTTPException(status_code=400, detail=f"Import bundle file hash mismatch for '{table_name}'.")

                try:
                    rows = json.loads(raw_file.decode("utf-8"))
                except json.JSONDecodeError as exc:
                    raise HTTPException(status_code=400, detail=f"Import bundle file '{relative_path}' contains invalid JSON.") from exc

                if not isinstance(rows, list):
                    raise HTTPException(status_code=400, detail=f"Import bundle file '{relative_path}' must contain a JSON array.")

                bundle_tables[table_name] = rows
                allowed_archive_names.add(relative_path)

            unexpected_names = [name for name in archive_names if name not in allowed_archive_names]
            if unexpected_names:
                raise HTTPException(status_code=400, detail="Import bundle contains unexpected files.")

            if sorted(bundle_tables.keys()) != sorted(manifest_tables):
                raise HTTPException(status_code=400, detail="Import bundle tables do not match the signed manifest.")

            return {
                "manifest": manifest,
                "tables": bundle_tables,
            }
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid ZIP archive.") from exc


def _json_safe_value(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (bytes, bytearray)):
        return {"__type": "bytes", "base64": base64.b64encode(value).decode("ascii")}
    return value


def _restore_import_value(value: Any) -> Any:
    if isinstance(value, dict) and value.get("__type") == "bytes" and "base64" in value:
        return base64.b64decode(value["base64"])
    return value


def _get_allowed_data_transfer_tables(conn) -> List[str]:
    existing = database.get_existing_tables(conn)
    return [table for table in existing if table not in DATA_TRANSFER_EXCLUDED_TABLES]


def _get_table_rows(cursor, table_name: str) -> List[Dict[str, Any]]:
    cursor.execute(f"SELECT * FROM `{table_name}`")
    rows = cursor.fetchall()
    return [
        {key: _json_safe_value(value) for key, value in row.items()}
        for row in rows
    ]


def _extract_import_tables(payload: Dict[str, Any]) -> Dict[str, List[Dict[str, Any]]]:
    tables = payload.get("tables")
    if not isinstance(tables, dict):
        raise HTTPException(status_code=400, detail="Invalid payload: 'tables' object is required.")

    normalized: Dict[str, List[Dict[str, Any]]] = {}
    for table_name, rows in tables.items():
        if not isinstance(table_name, str) or not table_name.strip():
            raise HTTPException(status_code=400, detail="Invalid payload: table name must be a non-empty string.")
        if not isinstance(rows, list):
            raise HTTPException(status_code=400, detail=f"Invalid payload: table '{table_name}' rows must be an array.")
        normalized[table_name] = rows
    return normalized


def _serialize_school_profile(row: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    from platform_login_branding import locked
    row = row or {}
    profile = normalize_institution_profile(row.get("institution_profile"))
    institution_type, college_category, academic_authority = INSTITUTION_PROFILES[profile]
    logo_bytes = row.get("logo")
    login_header_bytes = row.get("login_header_image")
    login_left_bytes = row.get("login_left_image")
    login_footer_bytes = row.get("login_footer_image")
    def bool_flag(name: str, default: bool = False) -> bool:
        value = row.get(name)
        if value is None:
            return default
        return str(value).strip().lower() not in ("0", "false", "no", "off", "")
    return {
        "school_name": row.get("school_name") or "",
        "institution_profile": profile,
        "institution_type": institution_type,
        "college_category": college_category,
        "academic_authority": academic_authority,
        "affiliated_university": row.get("affiliated_university") or "",
        "institution_code": row.get("institution_code") or "",
        "academic_calendar_type": row.get("academic_calendar_type") or "",
        "sub_line": row.get("sub_line") or "",
        "address_line1": row.get("address_line1") or "",
        "address_line2": row.get("address_line2") or "",
        "address_line3": row.get("address_line3") or "",
        "contact_info": row.get("contact_info") or "",
        "receipt_note": row.get("receipt_note") or "",
        "login_ticker_text": row.get("login_ticker_text") or "",
        "show_login_news": bool_flag("show_login_news", True),
        "show_parent_login_news": bool_flag("show_parent_login_news", True),
        "show_parent_dashboard_news": bool_flag("show_parent_dashboard_news", False),
        "attendance_mode": row.get("attendance_mode") if row.get("attendance_mode") in ("period_wise", "month_wise") else "period_wise",
        "signature_left": row.get("signature_left") or "Class Teacher",
        "signature_center": row.get("signature_center") or "Principal",
        "signature_right": row.get("signature_right") or "Parent / Guardian",
        "logo_base64": base64.b64encode(logo_bytes).decode("ascii") if logo_bytes else "",
        "has_logo": bool(logo_bytes),
        "login_images_editable": not locked(),
        "login_header_image_base64": base64.b64encode(login_header_bytes).decode("ascii") if login_header_bytes else "",
        "login_left_image_base64": base64.b64encode(login_left_bytes).decode("ascii") if login_left_bytes else "",
        "login_footer_image_base64": base64.b64encode(login_footer_bytes).decode("ascii") if login_footer_bytes else "",
        "has_login_header_image": bool(login_header_bytes),
        "has_login_left_image": bool(login_left_bytes),
        "has_login_footer_image": bool(login_footer_bytes),
        "updated_at": row.get("updated_at"),
    }

@router.get("/settings/{setting_type}")
async def get_settings(setting_type: str):
    if setting_type not in TABLE_SCHEMAS:
        raise HTTPException(status_code=400, detail="Invalid setting type")
    
    schema = TABLE_SCHEMAS[setting_type]
    table = schema["table"]
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        sort_by = schema.get("sort_by")
        if isinstance(sort_by, list):
            order_clause = " ORDER BY " + ", ".join(f"`{col}`" for col in sort_by)
        elif sort_by:
            order_clause = f" ORDER BY `{sort_by}`"
        else:
            order_clause = ""
        cursor.execute(f"SELECT * FROM {table}{order_clause}")
        records = cursor.fetchall()
        if setting_type == "medium" and not records:
            # Persist the initial medium so all student forms use the same value.
            cursor.execute("INSERT IGNORE INTO primarydata_medium (ID, Medium) VALUES (1, %s)", ("English",))
            conn.commit()
            cursor.execute("SELECT * FROM primarydata_medium")
            records = cursor.fetchall()
        return {"status": "success", "data": records}
    except Exception as e:
        print(e)
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.get("/school-profile")
async def get_school_profile():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        if not database.is_production_safe_mode():
            database.ensure_school_profile_table(conn)
        with conn.cursor(dictionary=True) as cursor:
            cursor.execute("SELECT * FROM school_profile WHERE id = 1 LIMIT 1")
            return {"status": "success", "data": _serialize_school_profile(cursor.fetchone())}
    finally:
        conn.close()


@router.post("/school-profile", dependencies=[Depends(require_roles("admin"))])
async def save_school_profile(
    school_name: str = Form(""),
    sub_line: str = Form(""),
    address_line1: str = Form(""),
    address_line2: str = Form(""),
    address_line3: str = Form(""),
    contact_info: str = Form(""),
    receipt_note: str = Form(""),
    login_ticker_text: str = Form(""),
    show_login_news: str = Form("true"),
    show_parent_login_news: str = Form("true"),
    show_parent_dashboard_news: str = Form("false"),
    attendance_mode: str = Form("period_wise"),
    institution_profile: Optional[str] = Form(default=None),
    affiliated_university: Optional[str] = Form(default=None, max_length=160),
    institution_code: Optional[str] = Form(default=None, max_length=60),
    academic_calendar_type: Optional[str] = Form(default=None),
    signature_left: str = Form(""),
    signature_center: str = Form(""),
    signature_right: str = Form(""),
    clear_logo: str = Form("false"),
    clear_login_header_image: str = Form("false"),
    clear_login_left_image: str = Form("false"),
    clear_login_footer_image: str = Form("false"),
    logo: Optional[UploadFile] = File(default=None),
    login_header_image: Optional[UploadFile] = File(default=None),
    login_left_image: Optional[UploadFile] = File(default=None),
    login_footer_image: Optional[UploadFile] = File(default=None),
):
    if institution_profile is not None and institution_profile not in INSTITUTION_PROFILES:
        raise HTTPException(422, "Select a valid institution profile.")
    if academic_calendar_type not in (None, "", "annual", "semester"):
        raise HTTPException(422, "Select a valid academic calendar structure.")
    from platform_login_branding import locked
    if locked() and (
        any(upload is not None and bool(getattr(upload, 'filename', '')) for upload in (login_header_image, login_left_image, login_footer_image))
        or any(str(flag).lower() == 'true' for flag in (clear_login_header_image, clear_login_left_image, clear_login_footer_image))
    ):
        raise HTTPException(403, 'Login page images are managed by the platform. You can change your school logo for internal pages.')
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    cursor = None
    try:
        database.ensure_school_profile_table(conn)
        if institution_profile not in (None, "school"):
            ensure_college_academic_tables(conn)
        cursor = conn.cursor(dictionary=True)

        update_sql = """
            UPDATE school_profile
            SET school_name = %s,
                sub_line = %s,
                address_line1 = %s,
                address_line2 = %s,
                address_line3 = %s,
                contact_info = %s,
                receipt_note = %s,
                login_ticker_text = %s,
                show_login_news = %s,
                show_parent_login_news = %s,
                show_parent_dashboard_news = %s,
                attendance_mode = %s,
                signature_left = %s,
                signature_center = %s,
                signature_right = %s
            WHERE id = 1
        """
        cursor.execute(
            update_sql,
            (
                school_name.strip(),
                sub_line.strip(),
                address_line1.strip(),
                address_line2.strip(),
                address_line3.strip(),
                contact_info.strip(),
                receipt_note.strip(),
                login_ticker_text.strip(),
                1 if str(show_login_news).lower() == "true" else 0,
                1 if str(show_parent_login_news).lower() == "true" else 0,
                1 if str(show_parent_dashboard_news).lower() == "true" else 0,
                attendance_mode if attendance_mode in ("period_wise", "month_wise") else "period_wise",
                signature_left.strip(),
                signature_center.strip(),
                signature_right.strip(),
            ),
        )

        if institution_profile is not None:
            cursor.execute("SELECT institution_profile FROM school_profile WHERE id = 1")
            previous = normalize_institution_profile((cursor.fetchone() or {}).get("institution_profile"))
            if (INSTITUTION_PROFILES[previous][:2] != INSTITUTION_PROFILES[institution_profile][:2]
                    and database._table_exists(cursor, "college_curricula")):
                cursor.execute("SELECT id FROM college_curricula LIMIT 1")
                if cursor.fetchone():
                    raise HTTPException(409, "Changing the institution profile with college academic records requires a migration.")
            cursor.execute(
                """
                UPDATE school_profile
                SET institution_profile = %s,
                    affiliated_university = COALESCE(%s, affiliated_university),
                    institution_code = COALESCE(%s, institution_code),
                    academic_calendar_type = COALESCE(%s, academic_calendar_type)
                WHERE id = 1
                """,
                (
                    institution_profile,
                    affiliated_university.strip() if affiliated_university is not None else None,
                    institution_code.strip() if institution_code is not None else None,
                    academic_calendar_type,
                ),
            )

        if str(clear_logo).lower() == "true":
            cursor.execute("UPDATE school_profile SET logo = NULL WHERE id = 1")

        if logo and logo.filename:
            cursor.execute("UPDATE school_profile SET logo = %s WHERE id = 1", (await logo.read(),))

        image_updates = [
            ("login_header_image", login_header_image, clear_login_header_image),
            ("login_left_image", login_left_image, clear_login_left_image),
            ("login_footer_image", login_footer_image, clear_login_footer_image),
        ]
        for column_name, upload, clear_flag in image_updates:
            if str(clear_flag).lower() == "true":
                cursor.execute(f"UPDATE school_profile SET {column_name} = NULL WHERE id = 1")
            if upload and upload.filename:
                cursor.execute(f"UPDATE school_profile SET {column_name} = %s WHERE id = 1", (await upload.read(),))

        conn.commit()
        cursor.execute("SELECT * FROM school_profile WHERE id = 1 LIMIT 1")
        return {"status": "success", "message": "School profile saved.", "data": _serialize_school_profile(cursor.fetchone())}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            if cursor is not None:
                cursor.close()
            conn.close()

@router.post("/settings/{setting_type}", dependencies=[Depends(require_roles("admin"))])
async def add_setting(setting_type: str, payload: AdminDataPayload):
    if setting_type not in TABLE_SCHEMAS:
        raise HTTPException(status_code=400, detail="Invalid setting type")
        
    schema = TABLE_SCHEMAS[setting_type]
    table = schema["table"]
    data = payload.data
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor()
        
        # Build insert query
        cols = schema["fields"].copy()
        vals = [data.get(c) for c in cols]

        if setting_type == "categories":
            category_name = str(data.get("Catogery") or "").strip()
            if not category_name:
                raise HTTPException(status_code=400, detail="Category name is required.")
            cursor.execute("SELECT COUNT(*) FROM primarydata_category WHERE Catogery = %s", (category_name,))
            if cursor.fetchone()[0] > 0:
                raise HTTPException(status_code=400, detail=f"Category '{category_name}' already exists.")
            vals = [category_name]

        if setting_type == "subcat":
            category_name = str(data.get("Category") or "").strip()
            subcategory_name = str(data.get("SubCategery") or "").strip()
            if not category_name or not subcategory_name:
                raise HTTPException(status_code=400, detail="Category and Sub Category are required.")
            cursor.execute("SELECT COUNT(*) FROM primarydata_category WHERE Catogery = %s", (category_name,))
            if cursor.fetchone()[0] == 0:
                raise HTTPException(status_code=400, detail=f"Category '{category_name}' does not exist.")
            cursor.execute(
                "SELECT COUNT(*) FROM primarydata_subcat WHERE Category = %s AND SubCategery = %s",
                (category_name, subcategory_name),
            )
            if cursor.fetchone()[0] > 0:
                raise HTTPException(status_code=400, detail=f"Sub Category '{subcategory_name}' already exists under '{category_name}'.")
            vals = [category_name, subcategory_name]
        
        if schema.get("auto_max_id") and schema.get("id_col"):
            # Emulate Winforms max(ID) logic
            cursor.execute(f"SELECT MAX({schema['id_col']}) FROM {table}")
            max_id_res = cursor.fetchone()
            next_id = (max_id_res[0] or 0) + 1
            
            cols.insert(0, schema['id_col'])
            vals.insert(0, next_id)

            # Special case for courses, total papers table also updated in winforms
            if setting_type == "courses":
                # Ensure Show=1
                if "Show" in cols:
                    idx = cols.index("Show")
                    vals[idx] = 1
                
                cursor.execute("SELECT MAX(ID) FROM exams_pd_total_papers")
                max_tp_res = cursor.fetchone()
                next_tp_id = (max_tp_res[0] or 0) + 1
                tp_sql = "INSERT INTO exams_pd_total_papers (`ID`, `Course`, `Total_Papers`) VALUES (%s, %s, %s)"
                cursor.execute(tp_sql, (next_tp_id, data.get("Course"), 0))
                
        
        placeholders = ", ".join(["%s"] * len(cols))
        col_str = ", ".join([f"`{c}`" for c in cols])
        sql = f"INSERT INTO {table} ({col_str}) VALUES ({placeholders})"
        
        cursor.execute(sql, tuple(vals))
        conn.commit()
        if setting_type in {"courses", "sections", "academicyears", "attended_exams"}:
            database.clear_setup_cache()
        return {"status": "success", "message": "Added successfully"}
    except HTTPException:
        if conn:
            conn.rollback()
        raise
    except Exception as e:
        if conn:
            conn.rollback()
        print(e)
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()

@router.delete("/settings/{setting_type}/{identifier}", dependencies=[Depends(require_roles("admin"))])
async def delete_setting(setting_type: str, identifier: str):
    if setting_type not in TABLE_SCHEMAS:
        raise HTTPException(status_code=400, detail="Invalid setting type")
        
    schema = TABLE_SCHEMAS[setting_type]
    table = schema["table"]
    
    # Identifier is either the ID column, or if no ID, the first field
    where_col = schema["id_col"] if schema.get("id_col") else schema["fields"][0]
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        
        # Dependency Checks
        if setting_type == "courses":
            # Get the course name first
            cursor.execute(f"SELECT Course FROM {table} WHERE `{where_col}` = %s", (identifier,))
            course_res = cursor.fetchone()
            if course_res:
                course_name = course_res["Course"]
                
                # Check for sections
                cursor.execute("SELECT COUNT(*) as cnt FROM primarydata_sections WHERE Course = %s", (course_name,))
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete course '{course_name}' because it has associated sections. Delete sections first.")
                
                # Check for students
                cursor.execute("SELECT COUNT(*) as cnt FROM studfulldetails WHERE Course = %s", (course_name,))
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete course '{course_name}' because it has enrolled students. Move or delete students first.")

                # Check for exams
                cursor.execute("SELECT COUNT(*) as cnt FROM Exams_PD_Exams_List WHERE Course = %s", (course_name,))
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete course '{course_name}' because it has associated exams.")

        elif setting_type == "sections":
            # Get section and course
            cursor.execute(f"SELECT Section, Course FROM {table} WHERE `{where_col}` = %s", (identifier,))
            sec_res = cursor.fetchone()
            if sec_res:
                sec_name = sec_res["Section"]
                course_name = sec_res["Course"]
                
                # Check for students
                cursor.execute("SELECT COUNT(*) as cnt FROM studfulldetails WHERE Course = %s AND Section = %s", (course_name, sec_name))
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete section '{sec_name}' because it has enrolled students.")

        elif setting_type == "categories":
            cursor.execute(f"SELECT Catogery FROM {table} WHERE `{where_col}` = %s", (identifier,))
            cat_res = cursor.fetchone()
            if cat_res:
                category_name = cat_res["Catogery"]
                cursor.execute("SELECT COUNT(*) as cnt FROM primarydata_subcat WHERE Category = %s", (category_name,))
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete category '{category_name}' because it has sub categories. Delete sub categories first.")
                cursor.execute("SELECT COUNT(*) as cnt FROM studfulldetails WHERE Category = %s", (category_name,))
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete category '{category_name}' because students are assigned to it.")

        elif setting_type == "subcat":
            cursor.execute(f"SELECT Category, SubCategery FROM {table} WHERE `{where_col}` = %s", (identifier,))
            subcat_res = cursor.fetchone()
            if subcat_res:
                category_name = subcat_res["Category"]
                subcategory_name = subcat_res["SubCategery"]
                cursor.execute(
                    "SELECT COUNT(*) as cnt FROM studfulldetails WHERE Category = %s AND SubCategory = %s",
                    (category_name, subcategory_name),
                )
                if cursor.fetchone()["cnt"] > 0:
                    raise HTTPException(status_code=400, detail=f"Cannot delete sub category '{subcategory_name}' because students are assigned to it.")

        sql = f"DELETE FROM {table} WHERE `{where_col}` = %s"
        cursor.execute(sql, (identifier,))
        conn.commit()
        if setting_type in {"courses", "sections", "academicyears", "attended_exams"}:
            database.clear_setup_cache()
        return {"status": "success", "message": "Deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        if conn:
            conn.rollback()
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()

# Special operations

@router.get("/currentAcademicYear")
def get_current_academic_year():
    # This lookup is shared by every staff role. Run blocking DB work in the
    # FastAPI thread pool so it cannot hold up other users' requests.
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="Current academic year is temporarily unavailable")
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        res = cursor.fetchone()
        return {"status": "success", "data": res}
    finally:
        if cursor is not None:
            cursor.close()
        conn.close()

@router.post("/currentAcademicYear", dependencies=[Depends(require_roles("admin"))])
async def set_current_academic_year(payload: AdminDataPayload):
    year = str(payload.data.get("AcademicYear") or "").strip()
    if not year:
        raise HTTPException(status_code=400, detail="AcademicYear required")
    conn = database.get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM academicyears WHERE AcademicYears = %s LIMIT 1", (year,))
        if not cursor.fetchone():
            raise HTTPException(status_code=400, detail="Add this academic year to the Academic Years list first")
        cursor.execute("DELETE FROM academicyear")
        cursor.execute("INSERT INTO academicyear (AcademicYear) VALUES (%s)", (year,))
        conn.commit()
        database.clear_setup_cache(database._active_setup_cache_key(conn))
        return {"status": "success", "message": "Academic year updated"}
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.get("/setup-readiness")
async def get_setup_readiness():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    cursor = conn.cursor(dictionary=True)
    try:
        return {"status": "success", "data": get_student_setup_readiness(cursor)}
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.post("/danger/deleteCourseStudents", dependencies=[Depends(require_roles("admin"))])
async def delete_course_students(payload: AdminDataPayload):
    course = payload.data.get("Course")
    if not course:
        raise HTTPException(status_code=400, detail="Course required")
        
    conn = database.get_db_connection()
    try:
        cursor = conn.cursor()
        
        # Get all students in the course
        cursor.execute("SELECT Stud_id FROM studfulldetails WHERE Course = %s", (course,))
        students = cursor.fetchall()
        student_ids = [s[0] for s in students]
        
        if not student_ids:
            return {"status": "success", "message": "No students found in this course."}
            
        format_strings = ','.join(['%s'] * len(student_ids))
        
        tables_to_delete = [
            "studfulldetails", "Certificates", "complaints", "Enquiry", 
            "exams_marks", "exams_absents", "exams_grades", 
            "fees_studentfeesstructure", "fees_account2", "fees_feestransactions", 
            "fees_feestructure", "studacademicdetails", "fee_consessions", "studentimages", "StudentImages"
        ]
        
        for table in tables_to_delete:
            if table in ["fees_account2"]:
                if table == "fees_account2":
                    cursor.execute(f"DELETE FROM {table} WHERE Student_Id IN ({format_strings})", tuple(student_ids))
            else:
                try:
                    cursor.execute(f"DELETE FROM {table} WHERE Stud_id IN ({format_strings})", tuple(student_ids))
                except:
                    # Ignore if column doesn't exist
                    pass
        
        conn.commit()
        return {"status": "success", "message": f"Deleted records for {len(student_ids)} students."}
    except Exception as e:
        if conn:
            conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.get("/data-transfer/catalog")
async def get_data_transfer_catalog(user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        tables = _get_allowed_data_transfer_tables(conn)
        schema = database.get_database_schema_summary(conn)
        summary = []
        for table_name in tables:
            summary.append({
                "name": table_name,
                "row_count": database.get_table_row_count(table_name, conn),
                "columns": schema.get(table_name, []),
            })
        return {"status": "success", "tables": summary}
    finally:
        conn.close()


@router.get("/data-transfer/secure-options")
async def get_secure_data_transfer_options(user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        allowed_tables = _get_allowed_data_transfer_tables(conn)
        schema = database.get_database_schema_summary(conn)
        catalog = []
        for table_name in allowed_tables:
            catalog.append({
                "name": table_name,
                "row_count": database.get_table_row_count(table_name, conn),
                "columns": schema.get(table_name, []),
            })

        return {
            "status": "success",
            "catalog": catalog,
            "presets": _build_secure_export_presets(allowed_tables),
        }
    finally:
        conn.close()


backup_jobs = BackupJobs(FULL_BACKUP_DIR / "backup_jobs.sqlite3")


def _run_manual_backup(progress):
    conn = database.get_db_connection()
    if not conn:
        raise RuntimeError("Database connection failed")
    try:
        backup = _create_complete_database_backup(conn, reason="manual-download", progress=progress)
        return {key: backup[key] for key in ("file_name", "table_count", "row_count", "size_bytes", "sha256")}
    finally:
        conn.close()


@router.post("/data-transfer/full-backup", status_code=202)
def start_complete_database_backup(user: dict = Depends(require_roles('admin'))):
    context = copy_context()
    return backup_jobs.start(lambda progress: context.run(_run_manual_backup, progress))


@router.get("/data-transfer/full-backup")
def download_complete_database_backup(user: dict = Depends(require_roles('admin'))):
    # Old clients also receive a short-lived response instead of blocking the server.
    return start_complete_database_backup(user)


@router.get("/data-transfer/backup-jobs/{job_id}")
def get_complete_backup_job(job_id: str, user: dict = Depends(require_roles('admin'))):
    job = backup_jobs.get(job_id)
    if job is None:
        raise HTTPException(404, "Backup job not found")
    return job


@router.get("/data-transfer/full-backups")
async def list_complete_database_backups(user: dict = Depends(require_roles('admin'))):
    return {"status": "success", "backups": _list_full_database_backups()}


@router.post("/data-transfer/full-backups/upload")
async def upload_complete_database_backup(file: UploadFile = File(...), user: dict = Depends(require_roles('admin'))):
    file_name = Path(file.filename or "").name
    suffix = Path(file_name).suffix.lower()
    if suffix not in {".sql", ".zip"}:
        raise HTTPException(status_code=400, detail="Upload a .sql backup or .zip snapshot.")
    content = await file.read()
    try:
        if suffix == ".zip":
            stored = _store_uploaded_zip_backup(file_name, content)
        else:
            stored = _store_uploaded_sql_backup(file_name, content)
        _append_backup_audit(
            "full_backup_uploaded",
            "success",
            {
                "source_file": file_name,
                "stored_file": stored.get("file_name"),
                "uploaded_by": user.get("username") or "admin",
                "sha256": stored.get("validation", {}).get("sha256"),
            },
        )
        return {"status": "success", "message": "Backup uploaded and validated.", "backup": stored}
    except HTTPException:
        _append_backup_audit("full_backup_uploaded", "error", {"source_file": file_name, "error": "HTTPException"})
        raise
    except Exception as exc:
        _append_backup_audit("full_backup_uploaded", "error", {"source_file": file_name, "error": str(exc)})
        raise HTTPException(status_code=500, detail=f"Backup upload failed: {exc}") from exc


@router.get("/data-transfer/status-snapshots")
async def list_erp_status_snapshots(user: dict = Depends(require_roles('admin'))):
    return {"status": "success", "snapshots": _list_status_snapshot_files()}


@router.get("/data-transfer/current-status")
async def get_current_erp_status_snapshot(user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        return {"status": "success", "snapshot": _collect_erp_status_snapshot(conn)}
    finally:
        conn.close()


@router.post("/data-transfer/status-snapshot")
async def create_erp_status_snapshot(payload: StatusSnapshotPayload, user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    reason = _safe_bundle_segment(payload.reason or "manual-status-snapshot", "manual-status-snapshot")
    try:
        backup = _create_complete_database_backup(conn, reason=reason)
        _append_backup_audit(
            "status_snapshot_created",
            "success",
            {
                "file_name": backup.get("file_name"),
                "reason": reason,
                "row_count": backup.get("row_count"),
                "table_count": backup.get("table_count"),
                "sha256": backup.get("sha256"),
                "created_by": user.get("username") or "admin",
            },
        )
        return {
            "status": "success",
            "message": "ERP status snapshot created.",
            "backup": {
                "file_name": backup.get("file_name"),
                "database": backup.get("database"),
                "created_at": backup.get("created_at"),
                "reason": backup.get("reason"),
                "table_count": backup.get("table_count"),
                "row_count": backup.get("row_count"),
                "sha256": backup.get("sha256"),
                "size_bytes": backup.get("size_bytes"),
                "validation": backup.get("validation") or {},
                "status_snapshot": backup.get("status_snapshot") or {},
                "status_snapshot_file": backup.get("status_snapshot_file") or {},
            },
        }
    except Exception as exc:
        _append_backup_audit("status_snapshot_created", "error", {"reason": reason, "error": str(exc)})
        raise HTTPException(status_code=500, detail=f"Snapshot failed: {exc}") from exc
    finally:
        conn.close()


@router.post("/data-transfer/scheduled-backups/run")
async def run_scheduled_database_backups_now(user: dict = Depends(require_roles('admin'))):
    return run_scheduled_backup_cycle(trigger=f"manual:{user.get('username') or 'admin'}")


@router.get("/data-transfer/auto-snapshots")
async def list_auto_snapshot_zips(user: dict = Depends(require_roles('admin'))):
    snapshots = _list_auto_snapshot_zips()
    grouped: Dict[str, Dict[str, Dict[str, List[Dict[str, Any]]]]] = {}
    for snapshot in snapshots:
        month = str(snapshot.get("month") or "unknown-month")
        week = str(snapshot.get("week") or "unknown-week")
        day = str(snapshot.get("day") or "unknown-day")
        grouped.setdefault(month, {}).setdefault(week, {}).setdefault(day, []).append(snapshot)
    return {
        "status": "success",
        "root": str(AUTO_SNAPSHOT_DIR),
        "times": _auto_snapshot_slots(),
        "snapshots": snapshots,
        "grouped": grouped,
    }


@router.delete("/data-transfer/auto-snapshots")
async def delete_auto_snapshot_zip(payload: AutoSnapshotZipDeletePayload, user: dict = Depends(require_roles('admin'))):
    zip_path = _resolve_auto_snapshot_zip(payload.relative_path)
    expected = f"DELETE {zip_path.name}"
    if (payload.confirmation or "").strip() != expected:
        raise HTTPException(status_code=400, detail=f"Type {expected} to delete this snapshot.")
    info = _auto_snapshot_info_from_zip(zip_path)
    zip_path.unlink()
    _append_backup_audit(
        "auto_snapshot_zip_deleted",
        "success",
        {"relative_path": payload.relative_path, "file_name": info.get("file_name"), "deleted_by": user.get("username") or "admin"},
    )
    return {"status": "success", "message": "Snapshot ZIP deleted.", "snapshot": info}


@router.get("/data-transfer/full-backups/{file_name}/validate")
async def validate_complete_database_backup(file_name: str, user: dict = Depends(require_roles('admin'))):
    backup_path = _resolve_full_backup_path(file_name)
    validation = _validate_full_backup_file(backup_path)
    return {"status": "success", "backup": validation}


@router.post("/data-transfer/full-backups/test-restore")
async def test_restore_complete_database_backup(payload: FullBackupTestRestorePayload, user: dict = Depends(require_roles('admin'))):
    backup_path = _resolve_full_backup_path(payload.file_name)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        result = _test_restore_complete_database_backup(conn, backup_path, source_label=backup_path.name)
        _append_backup_audit(
            "full_backup_test_restore",
            "success",
            {
                "file_name": backup_path.name,
                "executed_statements": result.get("executed_statements"),
                "expected": result.get("expected"),
                "restored": result.get("restored"),
                "tested_by": user.get("username") or "admin",
            },
        )
        return {"status": "success", "message": "Test restore passed. Live database was not changed.", "test_restore": result}
    except HTTPException:
        _append_backup_audit("full_backup_test_restore", "error", {"file_name": backup_path.name, "error": "HTTPException"})
        raise
    except Exception as exc:
        _append_backup_audit("full_backup_test_restore", "error", {"file_name": backup_path.name, "error": str(exc)})
        raise HTTPException(status_code=500, detail=f"Test restore failed: {exc}") from exc
    finally:
        conn.close()


@router.get("/data-transfer/full-backups/{file_name}/download")
def download_stored_complete_database_backup(file_name: str, user: dict = Depends(require_roles('admin'))):
    backup_path = _resolve_full_backup_path(file_name)
    validation = _validate_full_backup_file(backup_path)
    return FileResponse(
        path=backup_path,
        media_type="application/sql",
        headers={
            "Content-Disposition": f'attachment; filename="{backup_path.name}"',
            "X-Backup-SHA256": str(validation.get("sha256") or ""),
            "X-Backup-Manifest": f"{backup_path.name}.manifest.json",
        },
    )


@router.post("/data-transfer/full-backups/restore")
async def restore_complete_database_backup(payload: FullBackupRestorePayload, user: dict = Depends(require_roles('admin'))):
    backup_path = _resolve_full_backup_path(payload.file_name)
    validation = _validate_full_backup_file(backup_path, require_manifest=True)
    expected = f"RESTORE {backup_path.name}"
    if (payload.confirmation or "").strip() != expected:
        raise HTTPException(status_code=400, detail=f"Type {expected} to restore this database backup.")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        test_restore = _test_restore_complete_database_backup(conn, backup_path, source_label=backup_path.name)
        pre_restore_status = _collect_erp_status_snapshot(conn)
        safety_backup = _create_complete_database_backup(conn, reason=f"before-full-restore-{backup_path.name}")
        result = _restore_complete_database_backup(conn, backup_path)
        post_restore_status = _collect_erp_status_snapshot(conn)
        _append_backup_audit(
            "full_restore",
            "success",
            {
                "restored_file": backup_path.name,
                "safety_backup": safety_backup.get("file_name"),
                "executed_statements": result.get("executed_statements"),
                "test_restore": test_restore,
                "pre_restore_status": pre_restore_status,
                "post_restore_status": post_restore_status,
            },
        )
        return {
            "status": "success",
            "message": "Database restored from backup.",
            "restored_backup": validation,
            "test_restore": test_restore,
            "pre_restore_status": pre_restore_status,
            "post_restore_status": post_restore_status,
            "safety_backup": {
                "file_name": safety_backup.get("file_name"),
                "table_count": safety_backup.get("table_count"),
                "row_count": safety_backup.get("row_count"),
                "sha256": safety_backup.get("sha256"),
            },
            "executed_statements": result.get("executed_statements"),
        }
    except HTTPException:
        _append_backup_audit("full_restore", "error", {"restored_file": backup_path.name, "error": "HTTPException"})
        raise
    except Exception as exc:
        _append_backup_audit("full_restore", "error", {"restored_file": backup_path.name, "error": str(exc)})
        raise HTTPException(status_code=500, detail=f"Restore failed: {exc}") from exc
    finally:
        conn.close()


@router.post("/data-transfer/auto-snapshots/test-restore")
async def test_restore_auto_snapshot_zip(payload: AutoSnapshotZipTestRestorePayload, user: dict = Depends(require_roles('admin'))):
    zip_path = _resolve_auto_snapshot_zip(payload.relative_path)
    backup_path, extract_dir = _sql_backup_from_auto_snapshot(zip_path)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        result = _test_restore_complete_database_backup(conn, backup_path, source_label=zip_path.name)
        _append_backup_audit(
            "auto_snapshot_zip_test_restore",
            "success",
            {
                "zip_file": zip_path.name,
                "relative_path": payload.relative_path,
                "executed_statements": result.get("executed_statements"),
                "expected": result.get("expected"),
                "restored": result.get("restored"),
                "tested_by": user.get("username") or "admin",
            },
        )
        return {
            "status": "success",
            "message": "ZIP snapshot test restore passed. Live database was not changed.",
            "snapshot": _auto_snapshot_info_from_zip(zip_path),
            "test_restore": result,
        }
    except HTTPException:
        _append_backup_audit("auto_snapshot_zip_test_restore", "error", {"zip_file": zip_path.name, "error": "HTTPException"})
        raise
    except Exception as exc:
        _append_backup_audit("auto_snapshot_zip_test_restore", "error", {"zip_file": zip_path.name, "error": str(exc)})
        raise HTTPException(status_code=500, detail=f"ZIP snapshot test restore failed: {exc}") from exc
    finally:
        conn.close()
        shutil.rmtree(extract_dir, ignore_errors=True)


@router.post("/data-transfer/auto-snapshots/restore")
async def restore_auto_snapshot_zip(payload: AutoSnapshotZipRestorePayload, user: dict = Depends(require_roles('admin'))):
    zip_path = _resolve_auto_snapshot_zip(payload.relative_path)
    expected = f"RESTORE {zip_path.name}"
    if (payload.confirmation or "").strip() != expected:
        raise HTTPException(status_code=400, detail=f"Type {expected} to restore this snapshot.")

    backup_path, extract_dir = _sql_backup_from_auto_snapshot(zip_path)
    validation = _validate_full_backup_file(backup_path, require_manifest=True)

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        test_restore = _test_restore_complete_database_backup(conn, backup_path, source_label=zip_path.name)
        pre_restore_status = _collect_erp_status_snapshot(conn)
        safety_backup = _create_complete_database_backup(conn, reason=f"before-auto-snapshot-restore-{zip_path.name}")
        result = _restore_complete_database_backup(conn, backup_path)
        post_restore_status = _collect_erp_status_snapshot(conn)
        _append_backup_audit(
            "auto_snapshot_zip_restore",
            "success",
            {
                "zip_file": zip_path.name,
                "relative_path": payload.relative_path,
                "safety_backup": safety_backup.get("file_name"),
                "executed_statements": result.get("executed_statements"),
                "test_restore": test_restore,
                "restored_by": user.get("username") or "admin",
            },
        )
        return {
            "status": "success",
            "message": "Database restored from automatic snapshot ZIP.",
            "snapshot": _auto_snapshot_info_from_zip(zip_path),
            "restored_backup": validation,
            "test_restore": test_restore,
            "executed_statements": result.get("executed_statements"),
            "pre_restore_status": pre_restore_status,
            "post_restore_status": post_restore_status,
            "safety_backup": {
                "file_name": safety_backup.get("file_name"),
                "table_count": safety_backup.get("table_count"),
                "row_count": safety_backup.get("row_count"),
                "sha256": safety_backup.get("sha256"),
            },
        }
    except HTTPException:
        _append_backup_audit("auto_snapshot_zip_restore", "error", {"zip_file": zip_path.name, "error": "HTTPException"})
        raise
    except Exception as exc:
        _append_backup_audit("auto_snapshot_zip_restore", "error", {"zip_file": zip_path.name, "error": str(exc)})
        raise HTTPException(status_code=500, detail=f"Snapshot restore failed: {exc}") from exc
    finally:
        conn.close()
        shutil.rmtree(extract_dir, ignore_errors=True)


@router.get("/system-health")
async def get_admin_system_health(user: dict = Depends(require_roles('admin'))):
    started_at = datetime.utcnow()
    db_health: Dict[str, Any] = {"reachable": False}
    conn = database.get_db_connection()
    if conn:
        cursor = None
        try:
            cursor = conn.cursor(dictionary=True)
            cursor.execute("SELECT DATABASE() AS database_name, NOW() AS server_time")
            row = cursor.fetchone() or {}
            tables = database.get_existing_tables(conn)
            db_health = {
                "reachable": True,
                "database": row.get("database_name") or database.DB_CONFIG.get("database") or "",
                "server_time": str(row.get("server_time") or ""),
                "table_count": len(tables),
            }
        except Exception as exc:
            db_health = {"reachable": False, "error": str(exc)}
        finally:
            if cursor:
                try:
                    cursor.close()
                except Exception:
                    pass
            conn.close()
    log_health = _collect_system_log_health()
    disk = {
        "project": _disk_usage_payload(PROJECT_ROOT),
        "backups": _disk_usage_payload(FULL_BACKUP_DIR),
        "logs": _disk_usage_payload(PROJECT_ROOT / "logs"),
    }
    backup_health = _build_backup_health()
    alerts = _build_system_health_alerts(db_health, disk, backup_health, log_health)
    duration_ms = round((datetime.utcnow() - started_at).total_seconds() * 1000, 2)
    return {
        "status": "success",
        "backend": {
            "reachable": True,
            "checked_at": datetime.utcnow().isoformat() + "Z",
            "health_check_ms": duration_ms,
        },
        "database": db_health,
        "backup": backup_health,
        "disk": disk,
        "logs": log_health,
        "alerts": alerts,
    }


@router.post("/data-transfer/secure-export")
async def export_secure_data_transfer(payload: SecureDataTransferExportPayload, user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        allowed_tables = _get_allowed_data_transfer_tables(conn)
        selected_tables = _resolve_secure_export_tables(payload.mode, payload.tables, allowed_tables)

        cursor = conn.cursor(dictionary=True)
        export_tables: Dict[str, List[Dict[str, Any]]] = {}
        for table_name in selected_tables:
            export_tables[table_name] = _get_table_rows(cursor, table_name)

        bundle_bytes, file_name = _build_secure_bundle_bytes(
            export_mode=(payload.mode or "custom").strip().lower() or "custom",
            selected_tables=selected_tables,
            export_tables=export_tables,
        )
        return Response(
            content=bundle_bytes,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
        )
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        conn.close()


@router.post("/data-transfer/secure-import")
async def import_secure_data_transfer(
    file: UploadFile = File(...),
    overwrite_existing: str = Form("true"),
    user: dict = Depends(require_roles('admin')),
):
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Upload a ZIP bundle to import.")
    if len(file_bytes) > TRANSFER_MAX_IMPORT_BYTES:
        raise HTTPException(status_code=400, detail="Import bundle is too large.")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        bundle = _read_secure_bundle_payload(file_bytes)
        manifest = bundle["manifest"]
        incoming_tables = bundle["tables"]

        allowed_tables = _get_allowed_data_transfer_tables(conn)
        invalid_tables = [table for table in incoming_tables.keys() if table not in allowed_tables]
        if invalid_tables:
            raise HTTPException(status_code=400, detail=f"Import bundle contains unsupported tables: {', '.join(invalid_tables)}")

        cursor = conn.cursor(dictionary=True)
        schema = database.get_database_schema_summary(conn)
        imported_counts: Dict[str, int] = {}
        target_tables = list(incoming_tables.keys())
        safety_backup = None

        cursor.execute("SET FOREIGN_KEY_CHECKS = 0")
        if _normalize_bool(overwrite_existing, default=True):
            cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
            safety_backup = _create_complete_database_backup(conn, reason="before-secure-import-overwrite")
            cursor.execute("SET FOREIGN_KEY_CHECKS = 0")
            for table_name in reversed(target_tables):
                cursor.execute(f"DELETE FROM `{table_name}`")

        for table_name in target_tables:
            rows = incoming_tables.get(table_name, [])
            columns = schema.get(table_name, [])
            if not columns:
                imported_counts[table_name] = 0
                continue
            if not rows:
                imported_counts[table_name] = 0
                continue

            allowed_columns = set(columns)
            validated_rows = [_validate_import_row(table_name, row, allowed_columns) for row in rows]
            insert_columns = [column for column in columns if any(column in row for row in validated_rows)]
            if not insert_columns:
                imported_counts[table_name] = 0
                continue

            placeholders = ", ".join(["%s"] * len(insert_columns))
            column_sql = ", ".join(f"`{column}`" for column in insert_columns)
            sql = f"INSERT INTO `{table_name}` ({column_sql}) VALUES ({placeholders})"

            inserted = 0
            for row in validated_rows:
                values = tuple(_restore_import_value(row.get(column)) for column in insert_columns)
                cursor.execute(sql, values)
                inserted += 1
            imported_counts[table_name] = inserted

        cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
        conn.commit()

        return {
            "status": "success",
            "message": "Secure bundle imported successfully.",
            "safety_backup": {
                "file_name": safety_backup.get("file_name"),
                "table_count": safety_backup.get("table_count"),
                "row_count": safety_backup.get("row_count"),
                "sha256": safety_backup.get("sha256"),
            } if safety_backup else None,
            "manifest": {
                "format": manifest.get("format"),
                "export_mode": manifest.get("export_mode"),
                "exported_at": manifest.get("exported_at"),
                "table_count": manifest.get("table_count"),
            },
            "tables": imported_counts,
        }
    except Exception:
        conn.rollback()
        try:
            cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
        except Exception:
            pass
        raise
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        conn.close()


@router.post("/data-transfer/export")
async def export_data_transfer(payload: DataTransferExportPayload, user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        allowed_tables = _get_allowed_data_transfer_tables(conn)
        requested_tables = payload.tables or allowed_tables
        invalid = [table for table in requested_tables if table not in allowed_tables]
        if invalid:
            raise HTTPException(status_code=400, detail=f"Unsupported tables requested: {', '.join(invalid)}")

        cursor = conn.cursor(dictionary=True)
        export_tables: Dict[str, List[Dict[str, Any]]] = {}
        for table_name in requested_tables:
            export_tables[table_name] = _get_table_rows(cursor, table_name)

        return {
            "status": "success",
            "payload": {
                "format": "erp-data-transfer-v1",
                "exported_at": datetime.utcnow().isoformat() + "Z",
                "database": str(database.DB_CONFIG.get("database") or ""),
                "table_count": len(requested_tables),
                "tables": export_tables,
            },
        }
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        conn.close()


@router.post("/data-transfer/import")
async def import_data_transfer(payload: DataTransferImportPayload, user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        allowed_tables = _get_allowed_data_transfer_tables(conn)
        incoming_tables = _extract_import_tables(payload.payload)
        requested_tables = payload.tables or list(incoming_tables.keys())
        invalid = [table for table in requested_tables if table not in allowed_tables]
        if invalid:
            raise HTTPException(status_code=400, detail=f"Unsupported tables requested: {', '.join(invalid)}")

        target_tables = [table for table in requested_tables if table in incoming_tables]
        if not target_tables:
            raise HTTPException(status_code=400, detail="No matching tables found in the import payload.")

        cursor = conn.cursor(dictionary=True)
        schema = database.get_database_schema_summary(conn)
        imported_counts: Dict[str, int] = {}
        safety_backup = None

        cursor.execute("SET FOREIGN_KEY_CHECKS = 0")
        if payload.overwrite_existing:
            cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
            safety_backup = _create_complete_database_backup(conn, reason="before-json-import-overwrite")
            cursor.execute("SET FOREIGN_KEY_CHECKS = 0")
            for table_name in reversed(target_tables):
                cursor.execute(f"DELETE FROM `{table_name}`")

        for table_name in target_tables:
            columns = schema.get(table_name, [])
            rows = incoming_tables.get(table_name, [])
            if not rows:
                imported_counts[table_name] = 0
                continue

            valid_columns = set(columns)
            insert_columns = [column for column in columns if any(column in row for row in rows)]
            if not insert_columns:
                imported_counts[table_name] = 0
                continue

            placeholders = ", ".join(["%s"] * len(insert_columns))
            column_sql = ", ".join(f"`{column}`" for column in insert_columns)
            sql = f"INSERT INTO `{table_name}` ({column_sql}) VALUES ({placeholders})"

            inserted = 0
            for row in rows:
                if not isinstance(row, dict):
                    raise HTTPException(status_code=400, detail=f"Invalid row found for table '{table_name}'.")
                values = [_restore_import_value(row.get(column)) for column in insert_columns if column in valid_columns]
                cursor.execute(sql, tuple(values))
                inserted += 1
            imported_counts[table_name] = inserted

        cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
        conn.commit()

        return {
            "status": "success",
            "message": "Import completed successfully.",
            "safety_backup": {
                "file_name": safety_backup.get("file_name"),
                "table_count": safety_backup.get("table_count"),
                "row_count": safety_backup.get("row_count"),
                "sha256": safety_backup.get("sha256"),
            } if safety_backup else None,
            "tables": imported_counts,
        }
    except Exception:
        conn.rollback()
        try:
            cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
        except Exception:
            pass
        raise
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        conn.close()
