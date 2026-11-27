from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Dict
import calendar
from datetime import datetime

import database
from AuthRouter import require_roles
from utils import parse_date
from request_context import get_request_ip

router = APIRouter(prefix="/api/student-attendance", tags=["Student Attendance"])

PERIOD_COLUMNS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
INSTITUTE_DEFAULT_KEY = "__INSTITUTE__"
MONTH_COLUMNS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]


class AttendanceSavePayload(BaseModel):
    course: str = Field(..., min_length=1, max_length=45)
    section: str = Field(default="", max_length=45)
    academic_year: str = Field(default="", max_length=45)
    on_date: str = Field(..., min_length=1, max_length=45)
    is_working_day: bool
    student_periods: Dict[str, List[str]] = Field(default_factory=dict)
    hours: Optional[int] = Field(default=None, ge=1, le=12)

    @field_validator("on_date")
    @classmethod
    def validate_on_date(cls, value: str) -> str:
        parsed = parse_date(value)
        if parsed is None:
            raise ValueError("Enter a valid attendance date")
        return parsed.isoformat()


class AttendanceDefaultPayload(BaseModel):
    course: str = Field(default=INSTITUTE_DEFAULT_KEY, min_length=1, max_length=45)
    section: str = Field(default=INSTITUTE_DEFAULT_KEY, min_length=1, max_length=45)
    hours: int = Field(..., ge=1, le=12)
    mode: str = Field(default="school", max_length=20)


class MonthlyAttendanceSavePayload(BaseModel):
    course: str = Field(..., min_length=1, max_length=45)
    section: str = Field(default="", max_length=45)
    academic_year: str = Field(default="", max_length=45)
    start_month: int = Field(default=6, ge=1, le=12)
    working_days: Dict[str, float] = Field(default_factory=dict)
    student_months: Dict[str, Dict[str, float]] = Field(default_factory=dict)


def ensure_attendance_default_table(conn) -> None:
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS student_attendance_defaults (
                id INT AUTO_INCREMENT PRIMARY KEY,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) NOT NULL,
                hours INT NOT NULL DEFAULT 8,
                mode VARCHAR(20) NOT NULL DEFAULT 'school',
                updated_by VARCHAR(120) DEFAULT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_attendance_default_class (course, section)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        conn.commit()
    finally:
        cursor.close()


def ensure_attendance_audit_table(conn) -> None:
    if database.is_production_safe_mode():
        return
    """Create the attendance audit log table if it does not already exist."""
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS attendance_audit_log (
                id            INT AUTO_INCREMENT PRIMARY KEY,
                acted_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
                actor         VARCHAR(120)  NOT NULL DEFAULT '',
                actor_ip      VARCHAR(64)   NOT NULL DEFAULT '',
                course        VARCHAR(80)   NOT NULL DEFAULT '',
                section       VARCHAR(80)   NOT NULL DEFAULT '',
                on_date       VARCHAR(20)   NOT NULL DEFAULT '',
                is_working_day TINYINT(1)  NOT NULL DEFAULT 0,
                hours         INT           NOT NULL DEFAULT 0,
                absent_students INT         NOT NULL DEFAULT 0,
                absent_period_marks INT     NOT NULL DEFAULT 0,
                notes         TEXT
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        conn.commit()
    except Exception:
        pass
    finally:
        try:
            cursor.close()
        except Exception:
            pass


def _write_attendance_audit(
    cursor,
    actor: str,
    course: str,
    section: str,
    on_date: str,
    is_working_day: bool,
    hours: int,
    absent_students: int,
    absent_period_marks: int,
) -> None:
    """Insert one audit record.  Failures are silently swallowed so they never
    roll back the main attendance transaction."""
    try:
        actor_ip = get_request_ip() or ""
        cursor.execute(
            """
            INSERT INTO attendance_audit_log
            (actor, actor_ip, course, section, on_date, is_working_day, hours, absent_students, absent_period_marks)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (actor, actor_ip, course, section, on_date, int(is_working_day), hours, absent_students, absent_period_marks),
        )
    except Exception:
        pass


def get_next_id(cursor, table_name: str, column_name: str = "ID") -> int:
    cursor.execute(f"SELECT MAX(`{column_name}`) AS max_id FROM `{table_name}`")
    row = cursor.fetchone()
    max_id = 0
    if row:
        if isinstance(row, dict):
            max_id = row.get("max_id") or 0
        else:
            max_id = row[0] or 0
    return int(max_id) + 1


def get_default_hours(cursor) -> int:
    try:
        cursor.execute("SELECT MAX(id) AS hours FROM totalperiods")
        row = cursor.fetchone()
        hours = row["hours"] if isinstance(row, dict) else row[0]
        hours = int(hours or 0)
        return min(max(hours, 1), 12) if hours else 8
    except Exception:
        return 8


def get_attendance_default_preset(cursor, course: str = INSTITUTE_DEFAULT_KEY, section: str = INSTITUTE_DEFAULT_KEY) -> dict:
    try:
        cursor.execute(
            """
            SELECT course, section, hours, mode
            FROM student_attendance_defaults
            WHERE course = %s AND section = %s
            LIMIT 1
            """,
            (INSTITUTE_DEFAULT_KEY, INSTITUTE_DEFAULT_KEY),
        )
        row = cursor.fetchone()
        if row:
            return row
    except Exception:
        pass

    return {"course": INSTITUTE_DEFAULT_KEY, "section": INSTITUTE_DEFAULT_KEY, "hours": get_default_hours(cursor), "mode": "school"}


def get_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone()
        if not row:
            return ""
        return row["AcademicYear"] if isinstance(row, dict) else (row[0] or "")
    except Exception:
        return ""


def _column_exists(cursor, table_name: str, column_name: str) -> bool:
    cursor.execute(f"SHOW COLUMNS FROM `{table_name}` LIKE %s", (column_name,))
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row is not None


def ensure_daily_attendance_academic_year_columns(conn) -> dict:
    """Add AcademicYear to legacy daily attendance tables when DB writes are allowed."""
    cursor = conn.cursor(dictionary=True)
    try:
        result = {
            "course": _column_exists(cursor, "stud_attendance_course", "AcademicYear"),
            "absents": _column_exists(cursor, "stud_attendance_abscents", "AcademicYear"),
        }
        if database.is_production_safe_mode():
            return result
        changed = False
        if not result["course"]:
            cursor.execute("ALTER TABLE stud_attendance_course ADD COLUMN AcademicYear VARCHAR(45) NULL AFTER Section")
            result["course"] = True
            changed = True
        if not result["absents"]:
            cursor.execute("ALTER TABLE stud_attendance_abscents ADD COLUMN AcademicYear VARCHAR(45) NULL AFTER On_Date")
            result["absents"] = True
            changed = True
        if changed:
            conn.commit()
        return result
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        return {"course": False, "absents": False}
    finally:
        cursor.close()


def get_attendance_mode(cursor) -> str:
    try:
        cursor.execute("SELECT attendance_mode FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
        mode = row.get("attendance_mode") if isinstance(row, dict) else row[0]
        return mode if mode in ("period_wise", "month_wise") else "period_wise"
    except Exception:
        return "period_wise"


def parse_academic_year_start_year(academic_year: str) -> int:
    current_year = datetime.now().year
    raw = str(academic_year or "").strip()
    if not raw:
        return current_year
    for token in raw.replace("/", "-").split("-"):
        token = token.strip()
        if len(token) == 4 and token.isdigit():
            return int(token)
    return current_year


def normalize_start_month(start_month: int | str | None) -> int:
    try:
        month_number = int(start_month or 6)
    except Exception:
        return 6
    return month_number if 1 <= month_number <= 12 else 6


def academic_year_months(academic_year: str, start_month: int | str | None = 6) -> list[dict]:
    start_year = parse_academic_year_start_year(academic_year)
    first_month = normalize_start_month(start_month)
    sequence = [((first_month - 1 + offset) % 12) + 1 for offset in range(12)]
    return [
        {
            "column": calendar.month_name[month_number],
            "label": f"{calendar.month_abbr[month_number]} {start_year if offset == 0 or month_number >= first_month else start_year + 1}",
            "year": start_year if offset == 0 or month_number >= first_month else start_year + 1,
            "max_days": calendar.monthrange(
                start_year if offset == 0 or month_number >= first_month else start_year + 1,
                month_number,
            )[1],
        }
        for offset, month_number in enumerate(sequence)
    ]


def safe_month_number(value) -> float:
    try:
        parsed = float(value or 0)
    except Exception:
        return 0.0
    return round(max(parsed, 0.0), 2)


def validate_month_number(value, month: dict, field_label: str, saved_value=None) -> float:
    try:
        parsed = float(value or 0)
    except Exception:
        raise HTTPException(status_code=400, detail=f"{field_label} must be a number")

    month_label = month.get("label") or month.get("column") or "month"
    max_days = int(month.get("max_days") or 31)
    if parsed < 0:
        raise HTTPException(status_code=400, detail=f"{field_label} for {month_label} cannot be negative")
    if parsed > max_days:
        raise HTTPException(status_code=400, detail=f"{field_label} for {month_label} cannot exceed {max_days} days")
    if round(parsed * 2) != parsed * 2 and (saved_value is None or parsed != float(saved_value)):
        raise HTTPException(status_code=400, detail=f"{field_label} for {month_label} must be in half-day steps")
    return round(parsed, 2)


def month_column_from_date(raw_date: str) -> Optional[str]:
    parsed = parse_date(raw_date)
    return calendar.month_name[parsed.month] if parsed else None


def active_period_values(hours: int) -> dict[str, int]:
    safe_hours = max(1, min(int(hours or 1), len(PERIOD_COLUMNS)))
    return {column: 1 if index < safe_hours else 0 for index, column in enumerate(PERIOD_COLUMNS)}


def sanitize_periods(periods: List[str], hours: int) -> List[str]:
    allowed = set(PERIOD_COLUMNS[: max(1, min(int(hours or 1), len(PERIOD_COLUMNS)))])
    ordered_unique: List[str] = []
    for period in periods or []:
        if period in allowed and period not in ordered_unique:
            ordered_unique.append(period)
    return ordered_unique


def get_subject_name_map(cursor, course: str, section: str) -> dict[str, str]:
    try:
        cursor.execute(
            """
            SELECT *
            FROM stud_attendance_subjectnames
            WHERE Course = %s AND Section = %s
            ORDER BY ID DESC
            LIMIT 1
            """,
            (course, section),
        )
        row = cursor.fetchone() or {}
        return {column: (row.get(column) or column) for column in PERIOD_COLUMNS}
    except Exception:
        return {column: column for column in PERIOD_COLUMNS}


def count_absent_periods_from_row(row: dict, hours: int) -> int:
    return sum(1 for column in PERIOD_COLUMNS[:hours] if int(row.get(column) or 0) == 1)


def active_student_filter(cursor, alias: str = "") -> str:
    try:
        if _column_exists(cursor, "studfulldetails", "Deactive"):
            prefix = f"{alias}." if alias else ""
            return f" AND COALESCE({prefix}Deactive, 0) = 0"
    except Exception:
        pass
    return ""


@router.get("/meta")
def get_attendance_meta(user: dict = Depends(require_roles("faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_attendance_default_table(conn)
        if not database.is_production_safe_mode():
            database.ensure_school_profile_table(conn)
        setup_cache = database.get_cached_setup_data(conn)
        courses = setup_cache.get("courses") or []
        sections_map = setup_cache.get("sections_by_course") or {}

        default_hours = get_default_hours(cursor)
        academic_year = str(setup_cache.get("academic_year") or "") or get_current_academic_year(cursor)
        attendance_mode = get_attendance_mode(cursor)
        academic_years = setup_cache.get("academic_years") or []
        return {
            "status": "success",
            "courses": courses,
            "sections": sections_map,
            "default_hours": default_hours,
            "academic_year": academic_year,
            "academic_years": academic_years,
            "attendance_mode": attendance_mode,
            "academic_months": academic_year_months(academic_year),
        }
    finally:
        conn.close()


@router.get("/defaults")
def get_attendance_default(
    course: str = Query(default=INSTITUTE_DEFAULT_KEY),
    section: str = Query(default=INSTITUTE_DEFAULT_KEY),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_attendance_default_table(conn)
        cursor = conn.cursor(dictionary=True)
        row = get_attendance_default_preset(cursor, course, section)
        return {"status": "success", "default": row, "scope": "institute" if row.get("course") == INSTITUTE_DEFAULT_KEY else "class"}
    finally:
        conn.close()


@router.post("/defaults")
def save_attendance_default(payload: AttendanceDefaultPayload, user: dict = Depends(require_roles("faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_attendance_default_table(conn)
        cursor = conn.cursor()
        mode = payload.mode if payload.mode in ("school", "college") else "school"
        course = payload.course or INSTITUTE_DEFAULT_KEY
        section = payload.section or INSTITUTE_DEFAULT_KEY
        cursor.execute(
            """
            INSERT INTO student_attendance_defaults (course, section, hours, mode, updated_by)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                hours = VALUES(hours),
                mode = VALUES(mode),
                updated_by = VALUES(updated_by),
                updated_at = CURRENT_TIMESTAMP
            """,
            (course, section, payload.hours, mode, user.get("username") or ""),
        )
        conn.commit()
        return {"status": "success", "message": "Default attendance periods saved"}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/students")
def get_attendance_students(
    course: str = Query(default=""),
    section: str = Query(default=""),
    search: str = Query(default=""),
    limit: int = Query(default=2000, ge=1, le=5000),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        course = (course or "").strip()
        section = (section or "").strip()
        search = (search or "").strip()
        active_sql = active_student_filter(cursor)

        where = [f"1=1{active_sql}"]
        params: list = []
        if course:
            where.append("Course = %s")
            params.append(course)
        if section:
            where.append("Section = %s")
            params.append(section)
        if search:
            where.append("(Stud_ID LIKE %s OR Stud_Name LIKE %s OR AdmnNo LIKE %s OR MobileNumber LIKE %s)")
            token = f"%{search}%"
            params.extend([token, token, token, token])
        where_sql = " AND ".join(where)

        cursor.execute(f"SELECT COUNT(*) AS total FROM studfulldetails WHERE {where_sql}", tuple(params))
        total = int((cursor.fetchone() or {}).get("total") or 0)

        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Course, Section, AdmnNo, MobileNumber
            FROM studfulldetails
            WHERE {where_sql}
            ORDER BY Course, Section, Stud_Name
            LIMIT %s
            """,
            tuple(params + [limit]),
        )
        students = cursor.fetchall()

        cursor.execute(
            f"""
            SELECT Course, Section, COUNT(*) AS total
            FROM studfulldetails
            WHERE {where_sql}
            GROUP BY Course, Section
            ORDER BY Course, Section
            """,
            tuple(params),
        )
        sections = cursor.fetchall()

        return {
            "status": "success",
            "scope": {
                "course": course,
                "section": section,
                "label": f"{course} - {section}" if course and section else course or "Whole Institute",
            },
            "total": total,
            "limit": limit,
            "students": students,
            "sections": sections,
        }
    finally:
        conn.close()


@router.get("/calendar")
def get_attendance_calendar(
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
    course: str = Query(default=""),
    section: str = Query(default=""),
    academic_year: str = Query(default=""),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        course = (course or "").strip()
        section = (section or "").strip()
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()
        start_date = f"{year:04d}-{month:02d}-01"
        last_day = calendar.monthrange(year, month)[1]
        end_date = f"{year:04d}-{month:02d}-{last_day:02d}"

        course_where = ["STR_TO_DATE(On_Date, '%Y-%m-%d') BETWEEN STR_TO_DATE(%s, '%Y-%m-%d') AND STR_TO_DATE(%s, '%Y-%m-%d')"]
        course_params: list = [start_date, end_date]
        if academic_year and daily_year_columns.get("course"):
            course_where.append("(AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')")
            course_params.append(academic_year)
        if course:
            course_where.append("Course = %s")
            course_params.append(course)
        if section:
            course_where.append("Section = %s")
            course_params.append(section)

        cursor.execute(
            f"""
            SELECT
                On_Date,
                COUNT(*) AS attendance_rows,
                COUNT(DISTINCT Course) AS course_count,
                COUNT(DISTINCT CONCAT(COALESCE(Course,''), '||', COALESCE(Section,''))) AS section_count,
                MAX(COALESCE(Hours, 0)) AS hours
            FROM stud_attendance_course
            WHERE {" AND ".join(course_where)}
            GROUP BY On_Date
            """,
            tuple(course_params),
        )
        working_rows = {str(row.get("On_Date")): row for row in cursor.fetchall()}

        absent_where = ["STR_TO_DATE(a.On_Date, '%Y-%m-%d') BETWEEN STR_TO_DATE(%s, '%Y-%m-%d') AND STR_TO_DATE(%s, '%Y-%m-%d')"]
        absent_params: list = [start_date, end_date]
        if academic_year and daily_year_columns.get("absents"):
            absent_where.append("(a.AcademicYear = %s OR a.AcademicYear IS NULL OR a.AcademicYear = '')")
            absent_params.append(academic_year)
        if course:
            absent_where.append("s.Course = %s")
            absent_params.append(course)
        if section:
            absent_where.append("s.Section = %s")
            absent_params.append(section)
        active_sql = active_student_filter(cursor, "s")
        if active_sql:
            absent_where.append(active_sql.replace(" AND ", "", 1))

        cursor.execute(
            f"""
            SELECT
                a.On_Date,
                COUNT(DISTINCT a.Stud_Id) AS absent_students,
                COALESCE(SUM(
                    COALESCE(a.I,0) + COALESCE(a.II,0) + COALESCE(a.III,0) + COALESCE(a.IV,0) +
                    COALESCE(a.V,0) + COALESCE(a.VI,0) + COALESCE(a.VII,0) + COALESCE(a.VIII,0) +
                    COALESCE(a.IX,0) + COALESCE(a.X,0) + COALESCE(a.XI,0) + COALESCE(a.XII,0)
                ), 0) AS absent_period_marks
            FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_Id
            WHERE {" AND ".join(absent_where)}
            GROUP BY a.On_Date
            """,
            tuple(absent_params),
        )
        absent_rows = {str(row.get("On_Date")): row for row in cursor.fetchall()}

        days = []
        for day in range(1, last_day + 1):
            on_date = f"{year:04d}-{month:02d}-{day:02d}"
            working = working_rows.get(on_date) or {}
            absent = absent_rows.get(on_date) or {}
            is_working = bool(working)
            days.append({
                "date": on_date,
                "day": day,
                "weekday": calendar.weekday(year, month, day),
                "is_working_day": is_working,
                "status": "working" if is_working else "non_working",
                "attendance_rows": int(working.get("attendance_rows") or 0),
                "course_count": int(working.get("course_count") or 0),
                "section_count": int(working.get("section_count") or 0),
                "hours": int(working.get("hours") or 0),
                "absent_students": int(absent.get("absent_students") or 0),
                "absent_period_marks": int(absent.get("absent_period_marks") or 0),
            })

        working_days = sum(1 for day in days if day["is_working_day"])
        return {
            "status": "success",
            "year": year,
            "month": month,
            "month_label": f"{calendar.month_name[month]} {year}",
            "academic_year": academic_year,
            "scope": {
                "course": course,
                "section": section,
                "label": f"{course} - {section}" if course and section else course or "Whole Institute",
            },
            "summary": {
                "days_in_month": last_day,
                "working_days": working_days,
                "non_working_days": last_day - working_days,
            },
            "days": days,
        }
    finally:
        conn.close()


@router.get("/day-students")
def get_attendance_day_students(
    on_date: str = Query(...),
    course: str = Query(default=""),
    section: str = Query(default=""),
    academic_year: str = Query(default=""),
    limit: int = Query(default=3000, ge=1, le=5000),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        course = (course or "").strip()
        section = (section or "").strip()
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()

        student_where = ["1=1"]
        student_params: list = []
        if course:
            student_where.append("s.Course = %s")
            student_params.append(course)
        if section:
            student_where.append("s.Section = %s")
            student_params.append(section)
        active_sql = active_student_filter(cursor, "s")
        if active_sql:
            student_where.append(active_sql.replace(" AND ", "", 1))

        absent_year_sql = ""
        absent_year_params: list = []
        if academic_year and daily_year_columns.get("absents"):
            absent_year_sql = " AND (a.AcademicYear = %s OR a.AcademicYear IS NULL OR a.AcademicYear = '')"
            absent_year_params.append(academic_year)

        course_year_sql = ""
        course_year_params: list = []
        if academic_year and daily_year_columns.get("course"):
            course_year_sql = " AND (c.AcademicYear = %s OR c.AcademicYear IS NULL OR c.AcademicYear = '')"
            course_year_params.append(academic_year)

        cursor.execute(
            f"""
            SELECT
                s.Stud_ID,
                s.Stud_Name,
                s.Course,
                s.Section,
                s.AdmnNo,
                s.MobileNumber,
                COALESCE(c.Hours, 0) AS Hours,
                CASE WHEN c.ID IS NULL THEN 0 ELSE 1 END AS is_working_day,
                a.I, a.II, a.III, a.IV, a.V, a.VI, a.VII, a.VIII, a.IX, a.X, a.XI, a.XII
            FROM studfulldetails s
            LEFT JOIN stud_attendance_course c
                ON c.Course = s.Course
               AND c.Section = s.Section
               AND c.On_Date = %s
               {course_year_sql}
            LEFT JOIN stud_attendance_abscents a
                ON a.Stud_Id = s.Stud_ID
               AND a.On_Date = %s
               {absent_year_sql}
            WHERE {" AND ".join(student_where)}
            ORDER BY s.Course, s.Section, s.Stud_Name
            LIMIT %s
            """,
            tuple([on_date, *course_year_params, on_date, *absent_year_params, *student_params, limit]),
        )

        students = []
        working_rows = 0
        absent_students = 0
        scope_defaults = {}
        for row in cursor.fetchall():
            scope = (row.get('Course') or '', row.get('Section') or '')
            if scope not in scope_defaults:
                scope_defaults[scope] = get_attendance_default_preset(cursor, *scope).get('hours') or get_default_hours(cursor)
            hours = max(1, min(int(row.get("Hours") or scope_defaults[scope]), len(PERIOD_COLUMNS)))
            absent_periods = [column for column in PERIOD_COLUMNS[:hours] if int(row.get(column) or 0) == 1]
            is_working_day = bool(row.get("is_working_day"))
            if is_working_day:
                working_rows += 1
            if absent_periods:
                absent_students += 1
            status = "non_working"
            if is_working_day:
                status = "absent" if len(absent_periods) == hours else "partial" if absent_periods else "present"
            students.append({
                "Stud_ID": row.get("Stud_ID"),
                "Stud_Name": row.get("Stud_Name"),
                "Course": row.get("Course"),
                "Section": row.get("Section"),
                "AdmnNo": row.get("AdmnNo"),
                "MobileNumber": row.get("MobileNumber"),
                "hours": hours,
                "is_working_day": is_working_day,
                "status": status,
                "absent_periods": absent_periods,
                "absent_period_count": len(absent_periods),
            })

        return {
            "status": "success",
            "on_date": on_date,
            "scope": {
                "course": course,
                "section": section,
                "label": f"{course} - {section}" if course and section else course or "Whole Institute",
            },
            "summary": {
                "students": len(students),
                "working_students": working_rows,
                "absent_students": absent_students,
            },
            "students": students,
        }
    finally:
        conn.close()


@router.get("/day")
def get_attendance_day(
    course: str = Query(...),
    section: str = Query(default=""),
    on_date: str = Query(...),
    academic_year: str = Query(default=""),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()
        section = (section or "").strip()
        course_year_sql = ""
        course_year_params: list = []
        absent_year_sql = ""
        absent_year_params: list = []
        if academic_year and daily_year_columns.get("course"):
            course_year_sql = " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
            course_year_params.append(academic_year)
        if academic_year and daily_year_columns.get("absents"):
            absent_year_sql = " AND (a.AcademicYear = %s OR a.AcademicYear IS NULL OR a.AcademicYear = '')"
            absent_year_params.append(academic_year)
        if section:
            cursor.execute(
                f"""
                SELECT ID, Hours
                FROM stud_attendance_course
                WHERE Course = %s AND Section = %s AND On_Date = %s
                {course_year_sql}
                ORDER BY ID DESC
                LIMIT 1
                """,
                (course, section, on_date, *course_year_params),
            )
        else:
            cursor.execute(
                f"""
                SELECT ID, Hours
                FROM stud_attendance_course
                WHERE Course = %s AND On_Date = %s
                {course_year_sql}
                ORDER BY ID DESC
                LIMIT 1
                """,
                (course, on_date, *course_year_params),
            )
        working_day_row = cursor.fetchone()
        is_working_day = bool(working_day_row)
        default_preset = get_attendance_default_preset(cursor, course, section)
        hours = int((working_day_row or {}).get("Hours") or default_preset.get("hours") or get_default_hours(cursor))
        hours = max(1, min(hours, len(PERIOD_COLUMNS)))
        mode = default_preset.get("mode") if default_preset.get("mode") in ("school", "college") else "school"
        subject_name_map = get_subject_name_map(cursor, course, section) if section else {column: column for column in PERIOD_COLUMNS}

        section_filter_sql = "AND s.Section = %s" if section else ""
        active_sql = active_student_filter(cursor, "s")
        params = [on_date, *absent_year_params, course]
        if section:
            params.append(section)
        cursor.execute(
            f"""
            SELECT
                s.Stud_ID,
                s.Stud_Name,
                s.AdmnNo,
                s.MobileNumber,
                s.Father_Name,
                s.Section,
                a.ID AS attendance_row_id,
                a.I, a.II, a.III, a.IV, a.V, a.VI, a.VII, a.VIII, a.IX, a.X, a.XI, a.XII
            FROM studfulldetails s
            LEFT JOIN stud_attendance_abscents a
                ON a.Stud_Id = s.Stud_ID
               AND a.On_Date = %s
               {absent_year_sql}
            WHERE s.Course = %s {section_filter_sql} {active_sql}
            ORDER BY s.Section, s.Stud_Name
            """,
            tuple(params),
        )
        students = []
        for row in cursor.fetchall():
            absent_periods = [column for column in PERIOD_COLUMNS[:hours] if int(row.get(column) or 0) == 1]
            students.append({
                "Stud_ID": row.get("Stud_ID"),
                "Stud_Name": row.get("Stud_Name"),
                "AdmnNo": row.get("AdmnNo"),
                "MobileNumber": row.get("MobileNumber"),
                "Father_Name": row.get("Father_Name"),
                "Section": row.get("Section"),
                "absent_periods": absent_periods,
                "absent_period_count": len(absent_periods),
            })

        return {
            "status": "success",
            "is_working_day": is_working_day,
            "hours": hours,
            "mode": mode,
            "subject_name_map": subject_name_map,
            "students": students,
        }
    finally:
        conn.close()


@router.post("/save")
def save_attendance_day(
    payload: AttendanceSavePayload,
    user: dict = Depends(require_roles("faculty")),
):
    return save_attendance_transaction(payload, user)


def save_attendance_transaction(payload, user, connection=None, include_inactive=False):
    """Existing register save, optionally participating in a caller-owned transaction."""
    owns_connection = connection is None
    conn = connection if connection is not None else database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        conn.autocommit = False
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        # Serialize legacy MAX(id)+1 writers when the workflow extension is installed.
        # This row lock also prevents an approved correction from losing a concurrent class save.
        from AttendanceIntelligenceRouter import ready as workflows_ready
        audit_workflows = workflows_ready(cursor)
        if audit_workflows:
            cursor.execute("SELECT id FROM attendance_intelligence_settings WHERE id=1 FOR UPDATE")
            cursor.fetchall()
        hours = min(max(int(payload.hours or get_default_hours(cursor)), 1), len(PERIOD_COLUMNS))
        selected_section = (payload.section or "").strip()
        academic_year = (payload.academic_year or get_current_academic_year(cursor)).strip()

        section_filter_sql = "AND Section = %s" if selected_section else ""
        active_sql = "" if include_inactive else active_student_filter(cursor)
        student_params = [payload.course]
        if selected_section:
            student_params.append(selected_section)
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Section
            FROM studfulldetails
            WHERE Course = %s {section_filter_sql} {active_sql}
            ORDER BY Section, Stud_Name
            """,
            tuple(student_params),
        )
        class_students = cursor.fetchall()
        student_name_map = {str(row["Stud_ID"]): row.get("Stud_Name") or str(row["Stud_ID"]) for row in class_students}
        student_section_map = {str(row["Stud_ID"]): row.get("Section") or "" for row in class_students}
        target_sections = sorted({row.get("Section") or "" for row in class_students if row.get("Section")})

        if not class_students:
            raise HTTPException(status_code=404, detail="No students found for the selected class")
        if not target_sections:
            target_sections = [selected_section]

        prior_register = None
        if audit_workflows:
            prior_clause = "Course=%s AND On_Date=%s"
            prior_params = [payload.course, payload.on_date]
            if selected_section:
                prior_clause += " AND Section=%s"
                prior_params.append(selected_section)
            if daily_year_columns.get('course'):
                prior_clause += " AND (AcademicYear=%s OR AcademicYear IS NULL OR AcademicYear='')"
                prior_params.append(academic_year)
            cursor.execute(f"SELECT Course,Section,On_Date,Hours FROM stud_attendance_course WHERE {prior_clause}", tuple(prior_params))
            prior_days = cursor.fetchall()
            prior_absence_params = [payload.on_date]
            prior_absence_clause = "a.On_Date=%s"
            if daily_year_columns.get('absents'):
                prior_absence_clause += " AND (a.AcademicYear=%s OR a.AcademicYear IS NULL OR a.AcademicYear='')"
                prior_absence_params.append(academic_year)
            placeholders = ','.join(['%s'] * len(class_students))
            prior_absence_clause += f" AND a.Stud_Id IN ({placeholders})"
            prior_absence_params.extend(str(row['Stud_ID']) for row in class_students)
            cursor.execute(f"SELECT a.Stud_Id,a.On_Date,{','.join('a.`'+p+'`' for p in PERIOD_COLUMNS)} FROM stud_attendance_abscents a WHERE {prior_absence_clause}", tuple(prior_absence_params))
            prior_register = {'days': prior_days, 'student_periods': {str(row['Stud_Id']): [p for p in PERIOD_COLUMNS if int(row.get(p) or 0) == 1] for row in cursor.fetchall()}}

        delete_student_year_sql = ""
        delete_student_params = [payload.on_date]
        if academic_year and daily_year_columns.get("absents"):
            delete_student_year_sql = " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
            delete_student_params.append(academic_year)
        delete_student_sql = f"DELETE FROM stud_attendance_abscents WHERE On_Date = %s{delete_student_year_sql} AND Stud_Id IN (SELECT Stud_ID FROM studfulldetails WHERE Course = %s {section_filter_sql} {active_sql})"
        delete_student_params.append(payload.course)
        if selected_section:
            delete_student_params.append(selected_section)
        cursor.execute(delete_student_sql, tuple(delete_student_params))

        delete_course_sql = "DELETE FROM stud_attendance_course WHERE Course = %s AND On_Date = %s"
        delete_course_params = [payload.course, payload.on_date]
        if academic_year and daily_year_columns.get("course"):
            delete_course_sql += " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
            delete_course_params.append(academic_year)
        if selected_section:
            delete_course_sql += " AND Section = %s"
            delete_course_params.append(selected_section)
        cursor.execute(delete_course_sql, tuple(delete_course_params))

        month_column = month_column_from_date(payload.on_date)

        student_periods = {
            stud_id: sanitize_periods(periods, hours)
            for stud_id, periods in (payload.student_periods or {}).items()
            if stud_id in student_name_map
        }
        student_periods = {stud_id: periods for stud_id, periods in student_periods.items() if periods}
        if payload.is_working_day:
            next_course_id = get_next_id(cursor, "stud_attendance_course")
            for section_name in target_sections:
                if daily_year_columns.get("course"):
                    cursor.execute(
                        """
                        INSERT INTO stud_attendance_course (ID, Course, Section, AcademicYear, On_Date, Hours)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        """,
                        (next_course_id, payload.course, section_name, academic_year, payload.on_date, hours),
                    )
                else:
                    cursor.execute(
                        """
                        INSERT INTO stud_attendance_course (ID, Course, Section, On_Date, Hours)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (next_course_id, payload.course, section_name, payload.on_date, hours),
                    )
                next_course_id += 1

            if student_periods:
                next_absent_id = get_next_id(cursor, "stud_attendance_abscents")
                if daily_year_columns.get("absents"):
                    absent_sql = f"""
                        INSERT INTO stud_attendance_abscents
                        (ID, Stud_Id, Stud_Name, On_Date, AcademicYear, {", ".join(f"`{column}`" for column in PERIOD_COLUMNS)})
                        VALUES (%s, %s, %s, %s, %s, {", ".join(["%s"] * len(PERIOD_COLUMNS))})
                    """
                else:
                    absent_sql = f"""
                        INSERT INTO stud_attendance_abscents
                        (ID, Stud_Id, Stud_Name, On_Date, {", ".join(f"`{column}`" for column in PERIOD_COLUMNS)})
                        VALUES (%s, %s, %s, %s, {", ".join(["%s"] * len(PERIOD_COLUMNS))})
                    """
                for stud_id, periods in student_periods.items():
                    period_values = {column: 1 if column in periods else 0 for column in PERIOD_COLUMNS}
                    values = (
                        next_absent_id,
                        stud_id,
                        student_name_map.get(stud_id, stud_id),
                        payload.on_date,
                        academic_year,
                        *[period_values[column] for column in PERIOD_COLUMNS],
                    ) if daily_year_columns.get("absents") else (
                        next_absent_id,
                        stud_id,
                        student_name_map.get(stud_id, stud_id),
                        payload.on_date,
                        *[period_values[column] for column in PERIOD_COLUMNS],
                    )
                    cursor.execute(absent_sql, values)
                    next_absent_id += 1

        if month_column:
            for section_name in target_sections:
                working_year_sql = ""
                working_year_params: list = []
                if academic_year and daily_year_columns.get("course"):
                    working_year_sql = " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
                    working_year_params.append(academic_year)
                cursor.execute(
                    f"""
                    SELECT COUNT(*) AS working_day_count
                    FROM stud_attendance_course
                    WHERE Course = %s
                      AND Section = %s
                      {working_year_sql}
                      AND MONTH(STR_TO_DATE(On_Date, '%Y-%m-%d')) = MONTH(STR_TO_DATE(%s, '%Y-%m-%d'))
                      AND YEAR(STR_TO_DATE(On_Date, '%Y-%m-%d')) = YEAR(STR_TO_DATE(%s, '%Y-%m-%d'))
                    """,
                    (payload.course, section_name, *working_year_params, payload.on_date, payload.on_date),
                )
                working_day_row = cursor.fetchone()
                working_day_count = int((working_day_row or {}).get("working_day_count") or 0)

                cursor.execute(
                    """
                    SELECT ID, `Course`, `Section`
                    FROM attendance_monthlyattendance_course
                    WHERE Course = %s AND Section = %s AND AcademicYear = %s
                    LIMIT 1
                    """,
                    (payload.course, section_name, academic_year),
                )
                monthly_course = cursor.fetchone()
                if monthly_course:
                    cursor.execute(
                        f"UPDATE attendance_monthlyattendance_course SET `{month_column}` = %s WHERE ID = %s",
                        (working_day_count, monthly_course["ID"]),
                    )
                elif working_day_count > 0:
                    next_monthly_id = get_next_id(cursor, "attendance_monthlyattendance_course", "id")
                    values = {calendar.month_name[index]: 0 for index in range(1, 13)}
                    values[month_column] = working_day_count
                    cursor.execute(
                        """
                        INSERT INTO attendance_monthlyattendance_course
                        (id, Course, Section, AcademicYear, January, February, March, April, May, June, July, August, September, October, November, December)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (
                            next_monthly_id,
                            payload.course,
                            section_name,
                            academic_year,
                            values["January"], values["February"], values["March"], values["April"],
                            values["May"], values["June"], values["July"], values["August"],
                            values["September"], values["October"], values["November"], values["December"],
                        ),
                    )

            for student in class_students:
                stud_id = str(student["Stud_ID"])
                student_section = student_section_map.get(stud_id) or ""
                course_year_sql = ""
                course_year_params: list = []
                absent_year_sql = ""
                absent_year_params: list = []
                if academic_year and daily_year_columns.get("course"):
                    course_year_sql = " AND (c.AcademicYear = %s OR c.AcademicYear IS NULL OR c.AcademicYear = '')"
                    course_year_params.append(academic_year)
                if academic_year and daily_year_columns.get("absents"):
                    absent_year_sql = " AND (a.AcademicYear = %s OR a.AcademicYear IS NULL OR a.AcademicYear = '')"
                    absent_year_params.append(academic_year)
                cursor.execute(
                    f"""
                    SELECT
                        c.On_Date,
                        c.Hours,
                        a.I, a.II, a.III, a.IV, a.V, a.VI, a.VII, a.VIII, a.IX, a.X, a.XI, a.XII
                    FROM stud_attendance_course c
                    LEFT JOIN stud_attendance_abscents a
                        ON a.Stud_Id = %s
                       AND a.On_Date = c.On_Date
                       {absent_year_sql}
                    WHERE c.Course = %s
                      AND c.Section = %s
                      {course_year_sql}
                      AND MONTH(STR_TO_DATE(c.On_Date, '%Y-%m-%d')) = MONTH(STR_TO_DATE(%s, '%Y-%m-%d'))
                      AND YEAR(STR_TO_DATE(c.On_Date, '%Y-%m-%d')) = YEAR(STR_TO_DATE(%s, '%Y-%m-%d'))
                    """,
                    (stud_id, *absent_year_params, payload.course, student_section, *course_year_params, payload.on_date, payload.on_date),
                )
                present_units = 0.0
                for day_row in cursor.fetchall():
                    day_hours = max(1, min(int(day_row.get("Hours") or hours), len(PERIOD_COLUMNS)))
                    absent_period_count = count_absent_periods_from_row(day_row, day_hours)
                    present_units += max(day_hours - absent_period_count, 0) / day_hours
                cursor.execute(
                    """
                    SELECT id
                    FROM attendance_monthlyattendance_student
                    WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s
                    LIMIT 1
                    """,
                    (payload.course, student_section, academic_year, stud_id),
                )
                monthly_student = cursor.fetchone()
                if monthly_student:
                    cursor.execute(
                        f"UPDATE attendance_monthlyattendance_student SET `{month_column}` = %s WHERE id = %s",
                        (round(present_units, 2), monthly_student["id"]),
                    )
                else:
                    next_monthly_student_id = get_next_id(cursor, "attendance_monthlyattendance_student", "id")
                    values = {calendar.month_name[index]: 0 for index in range(1, 13)}
                    values[month_column] = round(present_units, 2)
                    cursor.execute(
                        """
                        INSERT INTO attendance_monthlyattendance_student
                        (id, Course, Section, AcademicYear, Stud_ID, January, February, March, April, May, June, July, August, September, October, November, December)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (
                            next_monthly_student_id,
                            payload.course,
                            student_section,
                            academic_year,
                            stud_id,
                            values["January"], values["February"], values["March"], values["April"],
                            values["May"], values["June"], values["July"], values["August"],
                            values["September"], values["October"], values["November"], values["December"],
                        ),
                    )

        absent_period_marks_total = sum(len(periods) for periods in student_periods.values())
        _write_attendance_audit(
            cursor,
            actor=user.get("username", ""),
            course=payload.course,
            section=selected_section or "ALL",
            on_date=payload.on_date,
            is_working_day=payload.is_working_day,
            hours=hours,
            absent_students=len(student_periods),
            absent_period_marks=absent_period_marks_total,
        )

        if audit_workflows:
            from AttendanceIntelligenceRouter import event
            event(cursor, user, academic_year, 'register_saved', 'Class attendance saved through the existing register',
                  payload.course, selected_section or 'ALL', day=payload.on_date,
                  before=prior_register,
                  after={'hours': hours, 'working': payload.is_working_day, 'student_periods': student_periods})
        if owns_connection:
            conn.commit()
        return {
            "status": "success",
            "message": (
                f"Attendance saved for {payload.course} - {selected_section or 'All Sections'}. Students marked absent in one or more periods: {len(student_periods)}."
                if payload.is_working_day
                else "Marked as non-working day. Existing attendance for this date was cleared."
            ),
            "absent_count": len(student_periods),
            "absent_period_marks": absent_period_marks_total,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if 'cursor' in locals():
            cursor.close()
        if owns_connection:
            conn.close()


@router.get("/monthly")
def get_monthly_attendance(
    course: str = Query(...),
    section: str = Query(default=""),
    academic_year: str = Query(default=""),
    start_month: int = Query(default=6, ge=1, le=12),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        selected_section = (section or "").strip()
        resolved_year = academic_year or get_current_academic_year(cursor)
        month_meta = academic_year_months(resolved_year, start_month)

        section_filter_sql = "AND Section = %s" if selected_section else ""
        student_params = [course]
        if selected_section:
            student_params.append(selected_section)
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, AdmnNo, MobileNumber, Section
            FROM studfulldetails
            WHERE Course = %s {section_filter_sql}
            ORDER BY Section, Stud_Name
            """,
            tuple(student_params),
        )
        students = cursor.fetchall()

        course_section_params = [course, resolved_year]
        course_section_filter = ""
        if selected_section:
            course_section_filter = "AND Section = %s"
            course_section_params.append(selected_section)
        cursor.execute(
            f"""
            SELECT *
            FROM attendance_monthlyattendance_course
            WHERE Course = %s AND AcademicYear = %s {course_section_filter}
            """,
            tuple(course_section_params),
        )
        course_rows = cursor.fetchall()
        working_days = {}
        for month in month_meta:
            column = month["column"]
            values = [safe_month_number(row.get(column)) for row in course_rows]
            working_days[column] = max(values) if values else 0

        student_ids = [str(row.get("Stud_ID")) for row in students if row.get("Stud_ID") is not None]
        monthly_by_student = {}
        if student_ids:
            placeholders = ", ".join(["%s"] * len(student_ids))
            cursor.execute(
                f"""
                SELECT *
                FROM attendance_monthlyattendance_student
                WHERE Course = %s
                  AND AcademicYear = %s
                  AND Stud_ID IN ({placeholders})
                """,
                tuple([course, resolved_year, *student_ids]),
            )
            for row in cursor.fetchall():
                monthly_by_student[str(row.get("Stud_ID"))] = row

        response_students = []
        for student in students:
            stud_id = str(student.get("Stud_ID"))
            monthly_row = monthly_by_student.get(stud_id) or {}
            response_students.append({
                "Stud_ID": student.get("Stud_ID"),
                "Stud_Name": student.get("Stud_Name"),
                "AdmnNo": student.get("AdmnNo"),
                "MobileNumber": student.get("MobileNumber"),
                "Section": student.get("Section"),
                "months": {month["column"]: safe_month_number(monthly_row.get(month["column"])) for month in month_meta},
            })

        return {
            "status": "success",
            "academic_year": resolved_year,
            "months": month_meta,
            "working_days": working_days,
            "students": response_students,
        }
    finally:
        conn.close()


@router.post("/monthly/save")
def save_monthly_attendance(
    payload: MonthlyAttendanceSavePayload,
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        selected_section = (payload.section or "").strip()
        resolved_year = payload.academic_year or get_current_academic_year(cursor)
        month_meta = academic_year_months(resolved_year, payload.start_month)
        month_columns = [month["column"] for month in month_meta]

        section_filter_sql = "AND Section = %s" if selected_section else ""
        student_params = [payload.course]
        if selected_section:
            student_params.append(selected_section)
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Section
            FROM studfulldetails
            WHERE Course = %s {section_filter_sql}
            ORDER BY Section, Stud_Name
            """,
            tuple(student_params),
        )
        students = cursor.fetchall()
        if not students:
            raise HTTPException(status_code=404, detail="No students found for the selected class")

        student_section_map = {str(row.get("Stud_ID")): row.get("Section") or "" for row in students}
        target_sections = sorted({row.get("Section") or "" for row in students if row.get("Section")})
        if not target_sections:
            target_sections = [selected_section]

        month_meta_by_column = {month["column"]: month for month in month_meta}
        working_values = {
            column: validate_month_number(payload.working_days.get(column), month_meta_by_column[column], "Working days")
            for column in month_columns
        }
        next_course_id = get_next_id(cursor, "attendance_monthlyattendance_course", "id")
        for section_name in target_sections:
            cursor.execute(
                """
                SELECT id
                FROM attendance_monthlyattendance_course
                WHERE Course = %s AND Section = %s AND AcademicYear = %s
                LIMIT 1
                """,
                (payload.course, section_name, resolved_year),
            )
            existing_course = cursor.fetchone()
            if existing_course:
                set_clause = ", ".join(f"`{column}` = %s" for column in MONTH_COLUMNS)
                cursor.execute(
                    f"UPDATE attendance_monthlyattendance_course SET {set_clause} WHERE id = %s",
                    tuple([working_values.get(column, 0) for column in MONTH_COLUMNS] + [existing_course["id"]]),
                )
            else:
                values = {column: working_values.get(column, 0) for column in MONTH_COLUMNS}
                cursor.execute(
                    """
                    INSERT INTO attendance_monthlyattendance_course
                    (id, Course, Section, AcademicYear, January, February, March, April, May, June, July, August, September, October, November, December)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        next_course_id, payload.course, section_name, resolved_year,
                        values["January"], values["February"], values["March"], values["April"],
                        values["May"], values["June"], values["July"], values["August"],
                        values["September"], values["October"], values["November"], values["December"],
                    ),
                )
                next_course_id += 1

        next_student_id = get_next_id(cursor, "attendance_monthlyattendance_student", "id")
        saved_students = 0
        for stud_id, section_name in student_section_map.items():
            cursor.execute(
                """
                SELECT *
                FROM attendance_monthlyattendance_student
                WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s
                LIMIT 1
                """,
                (payload.course, section_name, resolved_year, stud_id),
            )
            existing_student = cursor.fetchone()
            raw_months = payload.student_months.get(stud_id) or {}
            values = {column: 0 for column in MONTH_COLUMNS}
            for column in month_columns:
                present_days = validate_month_number(raw_months.get(column), month_meta_by_column[column], "Present days", (existing_student or {}).get(column))
                working_days = working_values.get(column, 0)
                if working_days > 0 and present_days > working_days:
                    month_label = month_meta_by_column[column].get("label") or column
                    raise HTTPException(
                        status_code=400,
                        detail=f"Present days for {month_label} cannot exceed working days ({working_days})",
                    )
                values[column] = present_days
            if existing_student:
                set_clause = ", ".join(f"`{column}` = %s" for column in MONTH_COLUMNS)
                cursor.execute(
                    f"UPDATE attendance_monthlyattendance_student SET {set_clause} WHERE id = %s",
                    tuple([values[column] for column in MONTH_COLUMNS] + [existing_student["id"]]),
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO attendance_monthlyattendance_student
                    (id, Course, Section, AcademicYear, Stud_ID, January, February, March, April, May, June, July, August, September, October, November, December)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        next_student_id, payload.course, section_name, resolved_year, stud_id,
                        values["January"], values["February"], values["March"], values["April"],
                        values["May"], values["June"], values["July"], values["August"],
                        values["September"], values["October"], values["November"], values["December"],
                    ),
                )
                next_student_id += 1
            saved_students += 1

        _write_attendance_audit(
            cursor,
            actor=user.get("username", ""),
            course=payload.course,
            section=selected_section or "ALL",
            on_date=resolved_year,
            is_working_day=True,
            hours=0,
            absent_students=0,
            absent_period_marks=0,
        )

        conn.commit()
        return {
            "status": "success",
            "message": f"Monthly attendance saved for {payload.course} - {selected_section or 'All Sections'} ({resolved_year}).",
            "students": saved_students,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/day-overview")
def get_attendance_day_overview(
    on_date: str = Query(...),
    academic_year: str = Query(default=""),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()
        absent_year_sql = ""
        absent_year_params: list = []
        if academic_year and daily_year_columns.get("absents"):
            absent_year_sql = " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
            absent_year_params.append(academic_year)

        cursor.execute(
            f"""
            SELECT COUNT(*) AS total_absent_students
            FROM stud_attendance_abscents
            WHERE On_Date = %s
            {absent_year_sql}
            """,
            (on_date, *absent_year_params),
        )
        school_row = cursor.fetchone() or {}

        cursor.execute(
            f"""
            SELECT
                s.Course,
                s.Section,
                COUNT(DISTINCT a.Stud_Id) AS absent_students
            FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_Id
            WHERE a.On_Date = %s
            {absent_year_sql.replace('AcademicYear', 'a.AcademicYear')}
            GROUP BY s.Course, s.Section
            ORDER BY s.Course, s.Section
            """,
            (on_date, *absent_year_params),
        )
        section_rows = cursor.fetchall()

        cursor.execute(
            f"""
            SELECT
                s.Course,
                COUNT(DISTINCT a.Stud_Id) AS absent_students
            FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_Id
            WHERE a.On_Date = %s
            {absent_year_sql.replace('AcademicYear', 'a.AcademicYear')}
            GROUP BY s.Course
            ORDER BY s.Course
            """,
            (on_date, *absent_year_params),
        )
        class_rows = cursor.fetchall()

        return {
            "status": "success",
            "on_date": on_date,
            "total_school_absents": int(school_row.get("total_absent_students") or 0),
            "class_rows": class_rows,
            "section_rows": section_rows,
        }
    finally:
        conn.close()


@router.get("/share-absentees")
def get_shareable_attendance_absentees(
    on_date: str = Query(...),
    academic_year: str = Query(default=""),
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        academic_year = (academic_year or get_current_academic_year(cursor)).strip()

        absent_year_sql = ""
        absent_year_params: list = []
        if academic_year and daily_year_columns.get("absents"):
            absent_year_sql = " AND (a.AcademicYear = %s OR a.AcademicYear IS NULL OR a.AcademicYear = '')"
            absent_year_params.append(academic_year)

        course_year_sql = ""
        course_year_params: list = []
        if academic_year and daily_year_columns.get("course"):
            course_year_sql = " AND (c.AcademicYear = %s OR c.AcademicYear IS NULL OR c.AcademicYear = '')"
            course_year_params.append(academic_year)

        where = ["a.On_Date = %s"]
        params: list = [on_date]
        if course:
            where.append("s.Course = %s")
            params.append(course)
        if section:
            where.append("s.Section = %s")
            params.append(section)
        active_sql = active_student_filter(cursor, "s")
        if active_sql:
            where.append(active_sql.replace(" AND ", "", 1))

        cursor.execute(
            f"""
            SELECT
                s.Stud_ID,
                COALESCE(a.Stud_Name, s.Stud_Name, s.Stud_ID) AS Stud_Name,
                s.Course,
                s.Section,
                s.AdmnNo,
                s.MobileNumber,
                COALESCE(c.Hours, 0) AS Hours,
                a.I, a.II, a.III, a.IV, a.V, a.VI, a.VII, a.VIII, a.IX, a.X, a.XI, a.XII
            FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_Id
            LEFT JOIN stud_attendance_course c
                ON c.Course = s.Course
               AND c.Section = s.Section
               AND c.On_Date = a.On_Date
               {course_year_sql}
            WHERE {" AND ".join(where)}
            {absent_year_sql}
            ORDER BY s.Course, s.Section, s.Stud_Name, s.Stud_ID
            """,
            tuple([*course_year_params, *params, *absent_year_params]),
        )

        groups: dict[tuple[str, str], dict] = {}
        total_period_marks = 0
        total_full_day_absents = 0
        total_partial_absents = 0
        for row in cursor.fetchall():
            group_key = (row.get("Course") or "", row.get("Section") or "")
            hours = max(1, min(int(row.get("Hours") or get_default_hours(cursor)), len(PERIOD_COLUMNS)))
            absent_periods = [column for column in PERIOD_COLUMNS[:hours] if int(row.get(column) or 0) == 1]
            absent_period_count = len(absent_periods)
            if not absent_period_count:
                continue
            total_period_marks += absent_period_count
            if absent_period_count >= hours:
                total_full_day_absents += 1
                status = "Full Day"
            else:
                total_partial_absents += 1
                status = "Partial"

            group = groups.setdefault(group_key, {
                "course": group_key[0],
                "section": group_key[1],
                "label": f"{group_key[0]} - {group_key[1]}" if group_key[1] else group_key[0],
                "absent_count": 0,
                "full_day_absents": 0,
                "partial_absents": 0,
                "absent_period_marks": 0,
                "students": [],
            })
            group["absent_count"] += 1
            group["absent_period_marks"] += absent_period_count
            if status == "Full Day":
                group["full_day_absents"] += 1
            else:
                group["partial_absents"] += 1
            group["students"].append({
                "Stud_ID": row.get("Stud_ID"),
                "Stud_Name": row.get("Stud_Name"),
                "Course": row.get("Course"),
                "Section": row.get("Section"),
                "AdmnNo": row.get("AdmnNo"),
                "MobileNumber": row.get("MobileNumber"),
                "hours": hours,
                "status": status,
                "absent_periods": absent_periods,
                "absent_period_count": absent_period_count,
            })

        group_rows = sorted(groups.values(), key=lambda item: (item.get("course") or "", item.get("section") or ""))
        return {
            "status": "success",
            "on_date": on_date,
            "academic_year": academic_year,
            "scope": {
                "course": course or "",
                "section": section or "",
                "label": f"{course} - {section}" if course and section else course or "Whole Institute",
            },
            "summary": {
                "groups": len(group_rows),
                "absent_students": sum(int(group.get("absent_count") or 0) for group in group_rows),
                "full_day_absents": total_full_day_absents,
                "partial_absents": total_partial_absents,
                "absent_period_marks": total_period_marks,
            },
            "groups": group_rows,
        }
    finally:
        conn.close()


@router.get("/analysis/summary")
def get_attendance_summary(
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    academic_year: Optional[str] = Query(default=None),
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2000, le=2100),
    start_month: int = Query(default=6, ge=1, le=12),
    analysis_mode: Optional[str] = Query(default=None),
    include_inactive: bool = Query(default=False),
    user: dict = Depends(require_roles("faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        daily_year_columns = ensure_daily_attendance_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Academic year is required for attendance analysis")
        month_meta = academic_year_months(resolved_year, start_month)
        analysis_start_month = normalize_start_month(start_month)
        analysis_start_year = parse_academic_year_start_year(resolved_year)
        analysis_end_month = ((analysis_start_month - 1 + 11) % 12) + 1
        analysis_end_year = analysis_start_year if analysis_end_month >= analysis_start_month else analysis_start_year + 1
        analysis_start_date = f"{analysis_start_year:04d}-{analysis_start_month:02d}-01"
        analysis_end_date = f"{analysis_end_year:04d}-{analysis_end_month:02d}-{calendar.monthrange(analysis_end_year, analysis_end_month)[1]:02d}"
        for item in month_meta:
            month_number = list(calendar.month_name).index(item["column"])
            item["month"] = month_number
            item["key"] = f"{int(item['year']):04d}-{month_number:02d}"
        attendance_mode = analysis_mode if analysis_mode in ("period_wise", "month_wise") else get_attendance_mode(cursor)
        if attendance_mode == "month_wise":
            month_columns = [calendar.month_name[month]] if month else [item["column"] for item in month_meta]
            month_items = [item for item in month_meta if item["column"] in month_columns]
            course_where = ["AcademicYear = %s", "Course <> '__INSTITUTE__'"]
            course_params: list = [resolved_year]
            if course:
                course_where.append("Course = %s")
                course_params.append(course)
            if section:
                course_where.append("Section = %s")
                course_params.append(section)
            working_expr = " + ".join(f"COALESCE(`{column}`,0)" for column in month_columns)
            cursor.execute(
                f"""
                SELECT Course, Section, {", ".join(f"MAX(COALESCE(`{column}`,0)) AS `{column}`" for column in MONTH_COLUMNS)}, ROUND(SUM({working_expr}), 2) AS working_days
                FROM attendance_monthlyattendance_course
                WHERE {" AND ".join(course_where)}
                GROUP BY Course, Section
                ORDER BY Course, Section
                """,
                tuple(course_params),
            )
            summary = []
            for row in cursor.fetchall():
                month_values = {
                    item["key"]: safe_month_number(row.get(item["column"]))
                    for item in month_items
                }
                summary.append({**row, "months": month_values})

            student_where = ["a.AcademicYear = %s"]
            student_params: list = [resolved_year]
            if course:
                student_where.append("a.Course = %s")
                student_params.append(course)
            if section:
                student_where.append("a.Section = %s")
                student_params.append(section)
            working_select = ", ".join(f"MAX(COALESCE(`{column}`,0)) AS `{column}`" for column in MONTH_COLUMNS)
            present_expr = " + ".join(
                f"LEAST(COALESCE(a.`{column}`,0), COALESCE(wc.`{column}`,0))"
                for column in month_columns
            )
            working_student_expr = " + ".join(f"COALESCE(wc.`{column}`,0)" for column in month_columns)
            cursor.execute(
                f"""
                SELECT
                    a.Stud_ID AS Stud_Id,
                    COALESCE(s.Stud_Name, a.Stud_ID) AS Stud_Name,
                    a.Course,
                    a.Section,
                    {", ".join(f"a.`{column}` AS `{column}_recorded`" for column in MONTH_COLUMNS)},
                    {", ".join(f"LEAST(COALESCE(a.`{column}`,0), COALESCE(wc.`{column}`,0)) AS `{column}_present`" for column in MONTH_COLUMNS)},
                    {", ".join(f"COALESCE(wc.`{column}`,0) AS `{column}_working`" for column in MONTH_COLUMNS)},
                    ROUND({present_expr}, 2) AS present_days,
                    ROUND({working_student_expr}, 2) AS working_days,
                    ROUND(GREATEST(({working_student_expr}) - ({present_expr}), 0), 2) AS absent_days
                FROM attendance_monthlyattendance_student a
                LEFT JOIN studfulldetails s ON s.Stud_ID = a.Stud_ID
                LEFT JOIN (
                    SELECT Course, Section, AcademicYear, {working_select}
                    FROM attendance_monthlyattendance_course
                    WHERE AcademicYear = %s
                    GROUP BY Course, Section, AcademicYear
                ) wc
                    ON wc.Course = a.Course
                   AND wc.Section = a.Section
                   AND wc.AcademicYear = a.AcademicYear
                WHERE {" AND ".join(student_where)}
                ORDER BY present_days ASC, Stud_Name
                """,
                tuple([resolved_year, *student_params]),
            )
            student_rows = []
            data_quality = []
            for row in cursor.fetchall():
                month_values = {}
                details = []
                for item in month_items:
                    present_value = safe_month_number(row.get(f"{item['column']}_present"))
                    working_value = safe_month_number(row.get(f"{item['column']}_working"))
                    absent_value = round(max(working_value - present_value, 0), 2)
                    recorded_value = row.get(f"{item['column']}_recorded")
                    if recorded_value is None and working_value > 0:
                        data_quality.append(f"{row.get('Stud_Id')}: {item['label']} has no saved present count; excluded from new monthly percentages.")
                    elif recorded_value is not None and (float(recorded_value) < 0 or float(recorded_value) > working_value):
                        data_quality.append(f"{row.get('Stud_Id')}: {item['label']} has an invalid present count; existing capped totals are preserved for review.")
                    if working_value > calendar.monthrange(int(item['year']), int(item['month']))[1]:
                        data_quality.append(f"{row.get('Stud_Id')}: {item['label']} working days exceed calendar days.")
                    month_values[item["key"]] = {
                        "recorded": recorded_value is not None,
                        "present": present_value,
                        "working": working_value,
                        "absent": absent_value,
                    }
                    if absent_value:
                        details.append({
                            "label": item["label"],
                            "date": item["label"],
                            "absent_dates": [],
                            "absent_days": absent_value,
                            "present_days": present_value,
                            "working_days": working_value,
                            "source": "Monthly entry",
                        })
                student_rows.append({**row, "months": month_values, "absence_details": details})
            return {
                "status": "success",
                "attendance_mode": attendance_mode,
                "academic_year": resolved_year,
                "months": month_meta,
                "summary": summary,
                "data_quality": data_quality,
                "daily_rows": [],
                "student_rows": student_rows,
            }

        from attendance_analysis_totals import rollup_period_register
        month_items = [item for item in month_meta if (not month or (item["month"] == month and (not year or item["year"] == year)))]
        # Use one institute-wide set of observed attendance dates so applying a
        # class/section filter cannot change which dates mean default-present.
        working_where = ["STR_TO_DATE(c.On_Date, '%Y-%m-%d') BETWEEN STR_TO_DATE(%s, '%Y-%m-%d') AND STR_TO_DATE(%s, '%Y-%m-%d')"]
        working_params = [analysis_start_date, analysis_end_date]
        if daily_year_columns.get("course"):
            working_where.append("(c.AcademicYear = %s OR c.AcademicYear IS NULL OR c.AcademicYear = '')")
            working_params.append(resolved_year)
        cursor.execute(f"SELECT c.ID, c.Course, c.Section, c.On_Date, c.Hours FROM stud_attendance_course c WHERE {' AND '.join(working_where)} ORDER BY c.ID", tuple(working_params))
        working_rows = cursor.fetchall()
        absent_where = ["STR_TO_DATE(a.On_Date, '%Y-%m-%d') BETWEEN STR_TO_DATE(%s, '%Y-%m-%d') AND STR_TO_DATE(%s, '%Y-%m-%d')"]
        absent_params = [analysis_start_date, analysis_end_date]
        if daily_year_columns.get("absents"):
            absent_where.append("(a.AcademicYear = %s OR a.AcademicYear IS NULL OR a.AcademicYear = '')")
            absent_params.append(resolved_year)
        cursor.execute(f"""
            SELECT a.ID, a.Stud_Id, a.On_Date, s.Course, s.Section,
                   {', '.join(f'a.`{column}`' for column in PERIOD_COLUMNS)}
            FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_Id
            WHERE {' AND '.join(absent_where)} {'' if include_inactive is True else active_student_filter(cursor, 's')}
            ORDER BY a.ID
        """, tuple(absent_params))
        absence_rows = cursor.fetchall()
        student_where = ["1=1"]
        student_params = []
        if course:
            student_where.append("Course = %s")
            student_params.append(course)
        if section:
            student_where.append("Section = %s")
            student_params.append(section)
        cursor.execute(f"SELECT Stud_ID, Stud_Name, Course, Section FROM studfulldetails WHERE {' AND '.join(student_where)} {'' if include_inactive is True else active_student_filter(cursor)} ORDER BY Course, Section, Stud_Name", tuple(student_params))
        students = cursor.fetchall()
        default_hours = {}
        for scope in {(row.get('Course') or '', row.get('Section') or '') for row in students}:
            preset = get_attendance_default_preset(cursor, *scope)
            default_hours[scope] = preset.get('hours') or get_default_hours(cursor)
        rollup = rollup_period_register(students, working_rows, absence_rows, month_items, default_hours)
        return {"status": "success", "attendance_mode": attendance_mode,
                "academic_year": resolved_year, "months": month_meta, **rollup}
    finally:
        conn.close()


@router.get("/audit-log")
def get_attendance_audit_log(
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    from_date: Optional[str] = Query(default=None),
    to_date: Optional[str] = Query(default=None),
    actor: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=500),
    user: dict = Depends(require_roles("faculty")),
):
    """Returns a paginated list of attendance save actions for audit / compliance review."""
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)

        where: list[str] = ["1=1"]
        params: list = []

        if course:
            where.append("course = %s")
            params.append(course)
        if section:
            where.append("section = %s")
            params.append(section)
        if actor:
            where.append("actor LIKE %s")
            params.append(f"%{actor}%")
        if from_date:
            where.append("DATE(acted_at) >= %s")
            parsed_from = parse_date(from_date)
            params.append(str(parsed_from) if parsed_from else from_date)
        if to_date:
            where.append("DATE(acted_at) <= %s")
            parsed_to = parse_date(to_date)
            params.append(str(parsed_to) if parsed_to else to_date)

        where_sql = " AND ".join(where)

        cursor.execute(f"SELECT COUNT(*) AS cnt FROM attendance_audit_log WHERE {where_sql}", tuple(params))
        total_count = int((cursor.fetchone() or {}).get("cnt") or 0)

        offset = (page - 1) * limit
        cursor.execute(
            f"""
            SELECT id, acted_at, actor, actor_ip, course, section, on_date,
                   is_working_day, hours, absent_students, absent_period_marks
            FROM attendance_audit_log
            WHERE {where_sql}
            ORDER BY acted_at DESC
            LIMIT %s OFFSET %s
            """,
            (*params, limit, offset),
        )
        rows = cursor.fetchall()

        return {
            "status": "success",
            "total_count": total_count,
            "page": page,
            "limit": limit,
            "data": rows,
        }
    finally:
        conn.close()


# The additive workflow router uses the same register save transaction and tenant connection.
from AttendanceIntelligenceRouter import router as intelligence_router
router.include_router(intelligence_router)
