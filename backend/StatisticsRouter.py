from fastapi import APIRouter, HTTPException, Query, Body
from database import get_db_connection
import database
from typing import Optional, List, Dict, Any
from datetime import datetime
from utils import parse_datetime
from pathlib import Path
import shutil

router = APIRouter()

PROJECT_ROOT = Path(__file__).resolve().parents[1]

def _get_table_columns(cursor, table_name: str) -> list[str]:
    cursor.execute(f"SHOW COLUMNS FROM `{table_name}`")
    return [row[0] for row in cursor.fetchall()]


def _pick_legacy_column(cursor, table_name: str, preferred_columns: list[str]) -> str:
    columns = _get_table_columns(cursor, table_name)
    for column_name in preferred_columns:
        if column_name in columns:
            return column_name
    if columns:
        return columns[0]
    return preferred_columns[0]


def _table_lookup(cursor) -> dict[str, str]:
    cursor.execute("SHOW TABLES")
    lookup = {}
    for row in cursor.fetchall() or []:
        table_name = next(iter(row.values())) if isinstance(row, dict) else row[0]
        lookup[str(table_name).lower()] = str(table_name)
    return lookup


def _columns_for(cursor, table_lookup: dict[str, str], table_name: str) -> set[str]:
    actual = table_lookup.get(table_name.lower())
    if not actual:
        return set()
    try:
        cursor.execute(f"SHOW COLUMNS FROM `{actual}`")
        return {
            str(row.get("Field") if isinstance(row, dict) else row[0])
            for row in cursor.fetchall() or []
        }
    except Exception:
        return set()


def _first_column(columns: set[str], candidates: list[str]) -> str:
    lower_map = {column.lower(): column for column in columns}
    for candidate in candidates:
        found = lower_map.get(candidate.lower())
        if found:
            return found
    return ""


def _safe_count(cursor, table_lookup: dict[str, str], table_name: str, where_sql: str = "", params: tuple = ()) -> int:
    actual = table_lookup.get(table_name.lower())
    if not actual:
        return 0
    try:
        cursor.execute(f"SELECT COUNT(*) AS total FROM `{actual}` {where_sql}", params)
        row = cursor.fetchone() or {}
        return int((row.get("total") if isinstance(row, dict) else row[0]) or 0)
    except Exception:
        return 0


def _safe_missing_field_count(
    cursor,
    table_lookup: dict[str, str],
    table_name: str,
    columns: set[str],
    candidate_columns: list[str],
    extra_where: str = "",
    params: tuple = (),
) -> int:
    column = _first_column(columns, candidate_columns)
    if not column:
        return 0
    where_prefix = f"{extra_where} AND" if extra_where else "WHERE"
    return _safe_count(
        cursor,
        table_lookup,
        table_name,
        f"{where_prefix} (`{column}` IS NULL OR TRIM(`{column}`)='')",
        params,
    )


def _safe_missing_any_field_count(
    cursor,
    table_lookup: dict[str, str],
    table_name: str,
    columns: set[str],
    candidate_groups: list[list[str]],
    extra_where: str = "",
    params: tuple = (),
) -> int:
    actual_columns = [_first_column(columns, candidates) for candidates in candidate_groups]
    actual_columns = [column for column in actual_columns if column]
    if not actual_columns:
        return 0
    missing_sql = " OR ".join(f"(`{column}` IS NULL OR TRIM(`{column}`)='')" for column in actual_columns)
    where_prefix = f"{extra_where} AND" if extra_where else "WHERE"
    return _safe_count(cursor, table_lookup, table_name, f"{where_prefix} ({missing_sql})", params)


def _safe_duplicate_field_count(
    cursor,
    table_lookup: dict[str, str],
    table_name: str,
    columns: set[str],
    candidate_columns: list[str],
    extra_where: str = "",
    params: tuple = (),
) -> int:
    actual = table_lookup.get(table_name.lower())
    column = _first_column(columns, candidate_columns)
    if not actual or not column:
        return 0
    where_parts = []
    if extra_where:
        where_parts.append(extra_where.removeprefix("WHERE").strip())
    where_parts.append(f"`{column}` IS NOT NULL AND TRIM(`{column}`) <> ''")
    where_sql = f"WHERE {' AND '.join(where_parts)}"
    try:
        cursor.execute(
            f"""
            SELECT COUNT(*) AS total FROM (
                SELECT `{column}`
                FROM `{actual}`
                {where_sql}
                GROUP BY `{column}`
                HAVING COUNT(*) > 1
            ) d
            """,
            params,
        )
        row = cursor.fetchone() or {}
        return int((row.get("total") if isinstance(row, dict) else row[0]) or 0)
    except Exception:
        return 0


def _student_data_quality_stats(cursor) -> dict[str, Any]:
    tables = _table_lookup(cursor)
    student_columns = _columns_for(cursor, tables, "studfulldetails")
    active_where = "WHERE COALESCE(`Deactive`, 0) = 0" if "Deactive" in student_columns else ""

    check_defs = [
        {
            "key": "missing_mobile",
            "label": "Missing mobile",
            "description": "Students without a guardian mobile number",
            "severity": "critical",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["MobileNumber", "Mobile", "MobileNo", "FatherMobile", "Phone"], active_where),
        },
        {
            "key": "missing_apaar",
            "label": "Missing APAAR",
            "description": "Students without APAAR ID",
            "severity": "warning",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["APAAR_Number", "APAAR", "APAR_Number", "APAR"], active_where),
        },
        {
            "key": "missing_aadhar",
            "label": "Missing Aadhaar",
            "description": "Students without Aadhaar number",
            "severity": "warning",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["Student_Aadhar_Number", "Student_Aadhaar_Number", "Aadhaar", "Aadhar", "AadhaarNo", "AadharNo"], active_where),
        },
        {
            "key": "missing_identity",
            "label": "Missing identity",
            "description": "APAAR or Aadhaar not completed",
            "severity": "critical",
            "count": _safe_missing_any_field_count(
                cursor,
                tables,
                "studfulldetails",
                student_columns,
                [["APAAR_Number", "APAAR", "APAR_Number", "APAR"], ["Student_Aadhar_Number", "Student_Aadhaar_Number", "Aadhaar", "Aadhar", "AadhaarNo", "AadharNo"]],
                active_where,
            ),
        },
        {
            "key": "missing_pen",
            "label": "Missing PEN",
            "description": "Students without permanent education number",
            "severity": "warning",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["PEN", "PenNumber", "PEN_Number"], active_where),
        },
        {
            "key": "missing_dob",
            "label": "Missing DOB",
            "description": "Date of birth not recorded",
            "severity": "warning",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["DOB", "DateOfBirth", "Date_Of_Birth"], active_where),
        },
        {
            "key": "missing_class",
            "label": "Missing class",
            "description": "Class/course not assigned",
            "severity": "critical",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["Course", "Class"], active_where),
        },
        {
            "key": "missing_section",
            "label": "Missing section",
            "description": "Section not assigned",
            "severity": "warning",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["Section", "Sec"], active_where),
        },
        {
            "key": "missing_gender",
            "label": "Missing gender",
            "description": "Gender/sex field is empty",
            "severity": "info",
            "count": _safe_missing_field_count(cursor, tables, "studfulldetails", student_columns, ["Sex", "Gender"], active_where),
        },
        {
            "key": "missing_parent_aadhar",
            "label": "Parent Aadhaar missing",
            "description": "Father or mother Aadhaar not completed",
            "severity": "info",
            "count": _safe_missing_any_field_count(
                cursor,
                tables,
                "studfulldetails",
                student_columns,
                [["Father_Aadhar_Number", "Father_Aadhaar_Number"], ["Mother_Aadhar_Number", "Mother_Aadhaar_Number"]],
                active_where,
            ),
        },
        {
            "key": "duplicate_mobile",
            "label": "Duplicate mobile",
            "description": "Mobile number shared by multiple student records",
            "severity": "info",
            "count": _safe_duplicate_field_count(cursor, tables, "studfulldetails", student_columns, ["MobileNumber", "Mobile", "MobileNo", "FatherMobile", "Phone"], active_where),
        },
        {
            "key": "duplicate_aadhar",
            "label": "Duplicate Aadhaar",
            "description": "Aadhaar number appears on multiple student records",
            "severity": "critical",
            "count": _safe_duplicate_field_count(cursor, tables, "studfulldetails", student_columns, ["Student_Aadhar_Number", "Student_Aadhaar_Number", "Aadhaar", "Aadhar", "AadhaarNo", "AadharNo"], active_where),
        },
    ]
    checks = [item for item in check_defs if item["count"] > 0]
    checks.sort(key=lambda item: ({"critical": 0, "warning": 1, "info": 2}.get(item["severity"], 3), -item["count"], item["label"]))
    return {
        "checks": checks,
        "summary": {
            "total_open": sum(item["count"] for item in checks),
            "critical": sum(1 for item in checks if item["severity"] == "critical"),
            "warning": sum(1 for item in checks if item["severity"] == "warning"),
            "info": sum(1 for item in checks if item["severity"] == "info"),
        },
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


def _safe_count_with_column(
    cursor,
    table_lookup: dict[str, str],
    table_name: str,
    columns: set[str],
    candidate_column: list[str],
    operator_sql: str,
    params: tuple = (),
) -> int:
    column = _first_column(columns, candidate_column)
    if not column:
        return 0
    return _safe_count(cursor, table_lookup, table_name, f"WHERE `{column}` {operator_sql}", params)


def _home_action_queue_stats(cursor) -> dict[str, Any]:
    tables = _table_lookup(cursor)
    today = datetime.now().strftime("%Y-%m-%d")
    items: list[dict[str, Any]] = []

    complaint_count = _safe_count(cursor, tables, "complaints", "WHERE COALESCE(Resolved, 0) = 0")
    if complaint_count:
        items.append({
            "key": "open_complaints",
            "label": "Open complaints",
            "value": complaint_count,
            "severity": "warning",
            "href": "GrievanceManagement.html",
            "detail": "Operational issues still need closure",
        })

    failed_messages = (
        _safe_count(cursor, tables, "mega_communication_queue", "WHERE LOWER(COALESCE(status,'')) IN ('failed','error')")
        + _safe_count(cursor, tables, "sms_bridge_messages", "WHERE LOWER(COALESCE(status,'')) IN ('failed','error')")
    )
    pending_messages = (
        _safe_count(cursor, tables, "mega_communication_queue", "WHERE LOWER(COALESCE(status,'')) IN ('pending','queued','waiting_device')")
        + _safe_count(cursor, tables, "sms_bridge_messages", "WHERE LOWER(COALESCE(status,'')) IN ('pending','queued','waiting_device')")
    )
    if failed_messages:
        items.append({
            "key": "failed_messages",
            "label": "Failed messages",
            "value": failed_messages,
            "severity": "critical",
            "href": "MessageQueue.html",
            "detail": "SMS or communication delivery failed",
        })
    if pending_messages:
        items.append({
            "key": "pending_messages",
            "label": "Pending messages",
            "value": pending_messages,
            "severity": "info",
            "href": "MessageQueue.html",
            "detail": "Messages waiting in delivery queue",
        })

    unread_notices = _safe_count(cursor, tables, "Notification_Read_Status", "WHERE COALESCE(is_read,0)=0")
    if unread_notices:
        items.append({
            "key": "unread_notices",
            "label": "Unread notices",
            "value": unread_notices,
            "severity": "info",
            "href": "MegaCommunication.html",
            "detail": "Recipients have not opened notices",
        })

    attendance_columns = _columns_for(cursor, tables, "stud_attendance_course")
    attendance_date_col = _first_column(attendance_columns, ["On_Date", "OnDate", "Date", "AttendanceDate"])
    today_attendance_records = _safe_count(cursor, tables, "stud_attendance_course", f"WHERE `{attendance_date_col}`=%s", (today,)) if attendance_date_col else 0
    if today_attendance_records == 0:
        items.append({
            "key": "attendance_not_marked",
            "label": "Attendance not marked",
            "value": 1,
            "severity": "critical",
            "href": "StudentAttendance.html",
            "detail": "No class attendance records found for today",
        })

    follow_columns = _columns_for(cursor, tables, "admissions_pipeline_followups")
    follow_date_col = _first_column(follow_columns, ["next_followup_date", "next_date", "followup_date", "due_date"])
    overdue_followups = _safe_count(cursor, tables, "admissions_pipeline_followups", f"WHERE `{follow_date_col}` < %s", (today,)) if follow_date_col else 0
    if overdue_followups:
        items.append({
            "key": "overdue_followups",
            "label": "Overdue follow-ups",
            "value": overdue_followups,
            "severity": "warning",
            "href": "AdmissionsPipeline.html",
            "detail": "Admission enquiries need follow-up",
        })

    setup_checks = 0
    if not _safe_count(cursor, tables, "academicyear"):
        setup_checks += 1
    if not _safe_count(cursor, tables, "primarydata_courses"):
        setup_checks += 1
    if setup_checks:
        items.append({
            "key": "setup_missing",
            "label": "Setup checks",
            "value": setup_checks,
            "severity": "critical",
            "href": "Administration.html",
            "detail": "Core setup data needs review",
        })

    items.sort(key=lambda item: ({"critical": 0, "warning": 1, "info": 2}.get(item["severity"], 3), -int(item["value"] or 0)))
    return {
        "items": items[:8],
        "summary": {
            "critical": sum(1 for item in items if item["severity"] == "critical"),
            "warning": sum(1 for item in items if item["severity"] == "warning"),
            "info": sum(1 for item in items if item["severity"] == "info"),
            "total": len(items),
            "failed_messages": failed_messages,
            "pending_messages": pending_messages,
            "today_attendance_records": today_attendance_records,
        },
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


def _safe_sum(cursor, table_lookup: dict[str, str], table_name: str, column: str, where_sql: str = "", params: tuple = ()) -> float:
    actual = table_lookup.get(table_name.lower())
    if not actual or not column:
        return 0.0
    try:
        cursor.execute(f"SELECT COALESCE(SUM(`{column}`), 0) AS total FROM `{actual}` {where_sql}", params)
        row = cursor.fetchone() or {}
        return float((row.get("total") if isinstance(row, dict) else row[0]) or 0)
    except Exception:
        return 0.0


def _safe_group_count(cursor, table_lookup: dict[str, str], table_name: str, column: str, where_sql: str = "", params: tuple = (), limit: int = 12) -> dict[str, int]:
    actual = table_lookup.get(table_name.lower())
    if not actual or not column:
        return {}
    try:
        cursor.execute(
            f"""
            SELECT COALESCE(NULLIF(TRIM(`{column}`), ''), 'Unknown') AS label, COUNT(*) AS total
            FROM `{actual}` {where_sql}
            GROUP BY COALESCE(NULLIF(TRIM(`{column}`), ''), 'Unknown')
            ORDER BY total DESC
            LIMIT %s
            """,
            (*params, limit),
        )
        return {str(row["label"]): int(row["total"] or 0) for row in cursor.fetchall() or []}
    except Exception:
        return {}


def _latest_backup_summary() -> dict[str, Any]:
    backup_dir = PROJECT_ROOT / "backups"
    files = list(backup_dir.glob("complete-db-backup-*.sql")) if backup_dir.exists() else []
    files.sort(key=lambda path: path.stat().st_mtime if path.exists() else 0, reverse=True)
    if not files:
        return {"status": "Not Found", "file": "", "updated_at": "", "size_mb": 0}
    latest = files[0]
    return {
        "status": "Available",
        "file": latest.name,
        "updated_at": datetime.fromtimestamp(latest.stat().st_mtime).strftime("%Y-%m-%d %H:%M"),
        "size_mb": round(latest.stat().st_size / (1024 * 1024), 2),
    }


def _log_error_summary() -> dict[str, int]:
    log_root = PROJECT_ROOT / "logs"
    counts = {"backend_errors": 0, "frontend_errors": 0, "failed_api_calls": 0}
    if not log_root.exists():
        return counts
    for log_file in list((log_root / "backend").glob("*.log"))[-8:]:
        try:
            text = log_file.read_text(errors="ignore")
            counts["backend_errors"] += text.count("ERROR")
        except Exception:
            continue
    for log_file in list((log_root / "frontend").glob("*.log"))[-8:]:
        try:
            text = log_file.read_text(errors="ignore")
            counts["frontend_errors"] += text.count("ERROR")
            counts["failed_api_calls"] += text.count("api_get_error") + text.count("api_post_error")
        except Exception:
            continue
    return counts


def ensure_homepage_stats_tables(conn):
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `stats_laststudentid` (
                `idStats` VARCHAR(45) NOT NULL,
                PRIMARY KEY (`idStats`)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `stats_lastadmno` (
                `Admno` VARCHAR(45) DEFAULT NULL
            )
            """
        )

        student_column = _pick_legacy_column(cursor, "stats_laststudentid", ["idStats", "Admno"])
        admno_column = _pick_legacy_column(cursor, "stats_lastadmno", ["Admno", "idStats"])
        cursor.execute(f"INSERT IGNORE INTO `stats_laststudentid` (`{student_column}`) VALUES ('')")
        cursor.execute(f"INSERT IGNORE INTO `stats_lastadmno` (`{admno_column}`) VALUES ('')")
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()


def _read_single_optional_value(cursor, table_name: str, fallback: str = "N/A") -> str:
    try:
        cursor.execute(f"SELECT * FROM `{table_name}` LIMIT 1")
        row = cursor.fetchone()
        return next(iter(row.values())) if row else fallback
    except Exception:
        return fallback


@router.get("/api/stats/dashboard")
def get_dashboard_stats():
    """Returns general dashboard metrics: total counts, last ID, last Admission No, finance and notices."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        ensure_homepage_stats_tables(conn)
        conn.commit()
        cursor = conn.cursor(dictionary=True)
        stats = {}

        stats["last_student_id"] = _read_single_optional_value(cursor, "stats_laststudentid")
        stats["last_admn_no"] = _read_single_optional_value(cursor, "stats_lastadmno")

        # Overall Counts
        cursor.execute("SELECT count(*) as total FROM studfulldetails")
        stats["total_students"] = cursor.fetchone()["total"]

        cursor.execute("SELECT count(*) as total FROM studfulldetails WHERE sex='Male'")
        stats["total_males"] = cursor.fetchone()["total"]

        cursor.execute("SELECT count(*) as total FROM studfulldetails WHERE sex='Female'")
        stats["total_females"] = cursor.fetchone()["total"]

        cursor.execute("SELECT count(*) as total FROM studfulldetails WHERE Hostler=1")
        stats["total_hostlers"] = cursor.fetchone()["total"]

        # Current academic year
        stats["academic_year"] = ""
        try:
            cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
            year_row = cursor.fetchone()
            stats["academic_year"] = year_row["AcademicYear"] if year_row and year_row.get("AcademicYear") else ""
        except Exception:
            stats["academic_year"] = ""

        # Fee realized
        if stats["academic_year"]:
            cursor.execute(
                """
                SELECT COALESCE(SUM(Amount_Paid), 0) as total
                FROM fees_feestransactions t
                WHERE t.AcademicYear = %s
                  AND EXISTS (
                      SELECT 1
                      FROM studfulldetails live_student
                      WHERE live_student.Stud_ID = t.Stud_ID
                  )
                """,
                (stats["academic_year"],),
            )
        else:
            cursor.execute(
                """
                SELECT COALESCE(SUM(Amount_Paid), 0) as total
                FROM fees_feestransactions t
                WHERE EXISTS (
                    SELECT 1
                    FROM studfulldetails live_student
                    WHERE live_student.Stud_ID = t.Stud_ID
                )
                """
            )
        stats["fee_realized"] = float(cursor.fetchone()["total"] or 0)

        # Open tickets / unresolved complaints
        cursor.execute(
            """
            SELECT COUNT(*) as total
            FROM complaints
            WHERE COALESCE(Resolved, 0) = 0
            """
        )
        stats["open_tickets"] = cursor.fetchone()["total"]

        # Notifications that still have unread recipients
        try:
            database.ensure_notification_tables(conn)
            cursor.execute(
                """
                SELECT COUNT(*) as total
                FROM (
                    SELECT n.id
                    FROM School_Notifications n
                    LEFT JOIN Notification_Read_Status r ON n.id = r.notification_id
                    WHERE n.is_active = 1
                    GROUP BY n.id
                    HAVING COUNT(r.id) = 0 OR SUM(CASE WHEN COALESCE(r.is_read, 0) = 0 THEN 1 ELSE 0 END) > 0
                ) pending_notices
                """
            )
            stats["unread_notices"] = cursor.fetchone()["total"]
        except Exception:
            stats["unread_notices"] = 0

        # Category Counts
        cursor.execute("SELECT Category, count(*) as count FROM studfulldetails GROUP BY Category")
        stats["categories"] = {r["Category"]: r["count"] for r in cursor.fetchall() if r.get("Category")}

        # SubCategory Counts, scoped by parent category like class-section.
        cursor.execute(
            """
            SELECT Category, SubCategory, count(*) as count
            FROM studfulldetails
            GROUP BY Category, SubCategory
            """
        )
        stats["sub_categories"] = {
            " - ".join([str(r.get("Category") or "Uncategorised"), str(r.get("SubCategory") or "")]).strip(" - "): r["count"]
            for r in cursor.fetchall()
            if r.get("SubCategory")
        }

        # Seat Type Counts
        cursor.execute("SELECT Seattype, count(*) as count FROM studfulldetails GROUP BY Seattype")
        stats["seat_types"] = {r["Seattype"]: r["count"] for r in cursor.fetchall() if r.get("Seattype")}

        # Religion Counts
        cursor.execute("SELECT Religion, count(*) as count FROM studfulldetails GROUP BY Religion")
        stats["religions"] = {r["Religion"]: r["count"] for r in cursor.fetchall() if r.get("Religion")}

        # Course Counts
        cursor.execute("SELECT Course, count(*) as count FROM studfulldetails GROUP BY Course")
        stats["courses"] = {r["Course"]: r["count"] for r in cursor.fetchall() if r.get("Course")}

        # Section Counts
        cursor.execute("SELECT Section, count(*) as count FROM studfulldetails GROUP BY Section")
        stats["sections"] = {r["Section"]: r["count"] for r in cursor.fetchall() if r.get("Section")}

        # Course + Section grouped Counts
        cursor.execute(
            """
            SELECT CONCAT(COALESCE(Course, ''), ' - ', COALESCE(Section, '')) as label, count(*) as count
            FROM studfulldetails
            GROUP BY Course, Section
            """
        )
        stats["course_sections"] = {r["label"]: r["count"] for r in cursor.fetchall() if r.get("label") and r.get("label") != " - "}

        # Hostler Split
        cursor.execute("SELECT COALESCE(Hostler, 0) as hostler_flag, count(*) as count FROM studfulldetails GROUP BY COALESCE(Hostler, 0)")
        hostler_counts = {"Day Scholar": 0, "Hostler": 0}
        for row in cursor.fetchall():
            if int(row.get("hostler_flag") or 0) == 1:
                hostler_counts["Hostler"] = row["count"]
            else:
                hostler_counts["Day Scholar"] = row["count"]
        stats["hostler_split"] = hostler_counts
        stats["total_day_scholars"] = hostler_counts["Day Scholar"]
        stats["total_courses"] = len(stats["courses"])
        stats["total_sections"] = len(stats["sections"])
        stats["total_course_sections"] = len(stats["course_sections"])
        stats["total_categories"] = len(stats["categories"])

        stats["last_admission_id"] = stats["last_admn_no"]

        return {"status": "success", "data": stats}
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

@router.get("/api/stats/course-section")
def get_course_section_stats(course: str = Query(...), section: Optional[str] = Query(None)):
    """Returns total, male, female and hostler counts for specific course/section."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        query = "SELECT count(*) as count, sex, Hostler FROM studfulldetails WHERE Course=%s"
        params = [course]
        if section:
            query += " AND Section=%s"
            params.append(section)
        
        query += " GROUP BY sex, Hostler"
        cursor.execute(query, tuple(params))
        rows = cursor.fetchall()

        total = 0
        males = 0
        females = 0
        hostlers = 0

        for r in rows:
            c = r["count"]
            total += c
            if r["sex"] == 'Male': males += c
            elif r["sex"] == 'Female': females += c
            if r["Hostler"]: hostlers += c

        # Add Category breakdown for segment
        cursor.execute("SELECT Category, count(*) as count FROM studfulldetails WHERE Course=%s" + (" AND Section=%s" if section else "") + " GROUP BY Category", tuple(params))
        cat_rows = cursor.fetchall()

        # Add SubCategory breakdown for segment, scoped by parent category like class-section.
        cursor.execute("SELECT Category, SubCategory, count(*) as count FROM studfulldetails WHERE Course=%s" + (" AND Section=%s" if section else "") + " GROUP BY Category, SubCategory", tuple(params))
        subcat_rows = cursor.fetchall()

        # Add Religion breakdown for segment
        cursor.execute("SELECT Religion, count(*) as count FROM studfulldetails WHERE Course=%s" + (" AND Section=%s" if section else "") + " GROUP BY Religion", tuple(params))
        rel_rows = cursor.fetchall()

        # Add Seat Type breakdown for segment
        cursor.execute("SELECT Seattype, count(*) as count FROM studfulldetails WHERE Course=%s" + (" AND Section=%s" if section else "") + " GROUP BY Seattype", tuple(params))
        seat_rows = cursor.fetchall()

        # Add gender split for segment
        cursor.execute("SELECT Sex, count(*) as count FROM studfulldetails WHERE Course=%s" + (" AND Section=%s" if section else "") + " GROUP BY Sex", tuple(params))
        gender_rows = cursor.fetchall()

        return {
            "status": "success",
            "data": {
                "total": total,
                "males": males,
                "females": females,
                "hostlers": hostlers,
                "categories": {r["Category"]: r["count"] for r in cat_rows if r.get("Category")},
                "sub_categories": {
                    " - ".join([str(r.get("Category") or "Uncategorised"), str(r.get("SubCategory") or "")]).strip(" - "): r["count"]
                    for r in subcat_rows
                    if r.get("SubCategory")
                },
                "religions": {r["Religion"]: r["count"] for r in rel_rows if r.get("Religion")},
                "seat_types": {r["Seattype"]: r["count"] for r in seat_rows if r.get("Seattype")},
                "genders": {r["Sex"]: r["count"] for r in gender_rows if r.get("Sex")},
            }
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()


@router.get("/api/stats/student-data-quality")
def get_student_data_quality_stats():
    """Returns student profile completion checks without slowing the main homepage dashboard."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        return _student_data_quality_stats(cursor)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load student data quality stats: {str(e)}")
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()


@router.get("/api/stats/home-action-queue")
def get_home_action_queue_stats():
    """Returns lightweight operational alerts for the homepage action queue."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        return _home_action_queue_stats(cursor)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load home action queue: {str(e)}")
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()


@router.get("/api/stats/command-center")
def get_statistics_command_center(
    academic_year: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    section: Optional[str] = Query(None),
):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        tables = _table_lookup(cursor)
        if not academic_year:
            try:
                cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
                year_row = cursor.fetchone() or {}
                academic_year = str(year_row.get("AcademicYear") if isinstance(year_row, dict) else year_row[0] or "").strip()
            except Exception:
                academic_year = ""
        student_columns = _columns_for(cursor, tables, "studfulldetails")
        where = []
        params: list[Any] = []
        if course and "Course" in student_columns:
            where.append("Course=%s")
            params.append(course)
        if section and "Section" in student_columns:
            where.append("Section=%s")
            params.append(section)
        student_where = f"WHERE {' AND '.join(where)}" if where else ""
        student_params = tuple(params)

        total_students = _safe_count(cursor, tables, "studfulldetails", student_where, student_params)
        archived_students = _safe_count(cursor, tables, "deleted_student_archive")
        sex_col = _first_column(student_columns, ["Sex", "sex", "Gender", "gender"])
        male_students = _safe_count(cursor, tables, "studfulldetails", f"{student_where} {'AND' if student_where else 'WHERE'} `{sex_col}`=%s", (*student_params, "Male")) if sex_col else 0
        female_students = _safe_count(cursor, tables, "studfulldetails", f"{student_where} {'AND' if student_where else 'WHERE'} `{sex_col}`=%s", (*student_params, "Female")) if sex_col else 0

        fee_columns = _columns_for(cursor, tables, "fees_feestransactions")
        fee_amount_col = _first_column(fee_columns, ["Amount_Paid", "AmountPaid", "PaidAmount", "Amount"])
        fee_where = ""
        fee_params: tuple[Any, ...] = ()
        if academic_year and "AcademicYear" in fee_columns:
            fee_where = "WHERE AcademicYear=%s"
            fee_params = (academic_year,)
        fee_collected = _safe_sum(cursor, tables, "fees_feestransactions", fee_amount_col, fee_where, fee_params)
        assigned_fee_columns = _columns_for(cursor, tables, "fees_studentfeesstructure")
        assigned_fee_col = _first_column(assigned_fee_columns, ["Amount", "Total", "FeeAmount"])
        assigned_fee_where = "WHERE AcademicYear=%s" if academic_year and "AcademicYear" in assigned_fee_columns else ""
        assigned_fee_params = (academic_year,) if assigned_fee_where else ()
        fee_assigned = _safe_sum(cursor, tables, "fees_studentfeesstructure", assigned_fee_col, assigned_fee_where, assigned_fee_params)
        fee_pending = max(fee_assigned - fee_collected, 0)

        attendance_columns = _columns_for(cursor, tables, "stud_attendance_abscents")
        attendance_date_col = _first_column(attendance_columns, ["On_Date", "OnDate", "Date", "AttendanceDate", "AbsentDate"])
        today = datetime.now().strftime("%Y-%m-%d")
        today_absent = 0
        if attendance_date_col:
            today_absent_where = f"WHERE `{attendance_date_col}`=%s"
            today_absent_params: list[Any] = [today]
            if academic_year and "AcademicYear" in attendance_columns:
                today_absent_where += " AND (AcademicYear=%s OR AcademicYear IS NULL OR AcademicYear='')"
                today_absent_params.append(academic_year)
            today_absent = _safe_count(cursor, tables, "stud_attendance_abscents", today_absent_where, tuple(today_absent_params))
        attendance_course_columns = _columns_for(cursor, tables, "stud_attendance_course")
        attendance_rows_where = ""
        attendance_rows_params: tuple[Any, ...] = ()
        if academic_year and "AcademicYear" in attendance_course_columns:
            attendance_rows_where = "WHERE AcademicYear=%s OR AcademicYear IS NULL OR AcademicYear=''"
            attendance_rows_params = (academic_year,)
        attendance_rows = _safe_count(cursor, tables, "stud_attendance_course", attendance_rows_where, attendance_rows_params)
        attendance_pct = round(max(0, min(100, 100 - ((today_absent / total_students) * 100))), 2) if total_students else 0

        lead_columns = _columns_for(cursor, tables, "admissions_pipeline_leads")
        lead_status_col = _first_column(lead_columns, ["status", "Status"])
        lead_source_col = _first_column(lead_columns, ["source", "Source"])
        lead_stage_col = _first_column(lead_columns, ["stage", "Stage"])
        total_leads = _safe_count(cursor, tables, "admissions_pipeline_leads")
        won_leads = _safe_count(cursor, tables, "admissions_pipeline_leads", f"WHERE `{lead_status_col}` IN (%s,%s)", ("won", "Won")) if lead_status_col else 0
        lost_leads = _safe_count(cursor, tables, "admissions_pipeline_leads", f"WHERE `{lead_status_col}` IN (%s,%s)", ("lost", "Lost")) if lead_status_col else 0
        open_leads = max(total_leads - won_leads - lost_leads, 0)
        conversion_rate = round((won_leads / total_leads) * 100, 2) if total_leads else 0

        follow_columns = _columns_for(cursor, tables, "admissions_pipeline_followups")
        next_date_col = _first_column(follow_columns, ["next_followup_date", "next_date", "followup_date", "due_date"])
        overdue_followups = _safe_count(cursor, tables, "admissions_pipeline_followups", f"WHERE `{next_date_col}` < %s", (today,)) if next_date_col else 0

        parent_logins = _safe_count(cursor, tables, "ERP_Users", "WHERE role=%s", ("parent",))
        parent_unread = _safe_count(cursor, tables, "Parent_Notification_Read_Status", "WHERE COALESCE(is_read,0)=0")
        delivery_failed = (
            _safe_count(cursor, tables, "mega_communication_queue", "WHERE LOWER(COALESCE(status,'')) IN ('failed','error')")
            + _safe_count(cursor, tables, "sms_bridge_messages", "WHERE LOWER(COALESCE(status,'')) IN ('failed','error')")
        )

        faculty_count = _safe_count(cursor, tables, "faculty")
        faculty_attendance = _safe_count(cursor, tables, "facultyattendance")
        faculty_leaves = _safe_count(cursor, tables, "faculty_leave_applications")
        transport_routes = _safe_count(cursor, tables, "transport_routeno")
        hostel_profiles = _safe_count(cursor, tables, "hostel_profiles")
        hostel_incidents = _safe_count(cursor, tables, "hostel_incidents")
        grievances_open = _safe_count(cursor, tables, "grievance_tickets", "WHERE LOWER(COALESCE(status,'')) NOT IN ('closed','resolved')")
        visitor_columns = _columns_for(cursor, tables, "school_visitors")
        visitor_date_col = _first_column(visitor_columns, ["visitor_date", "visit_date", "created_at"])
        visitors_today = (
            _safe_count(cursor, tables, "school_visitors", f"WHERE DATE(`{visitor_date_col}`)=%s", (today,))
            if visitor_date_col
            else 0
        )
        events_count = _safe_count(cursor, tables, "school_event_planner")

        exam_marks_columns = _columns_for(cursor, tables, "Exams_Marks")
        exam_grade_columns = _columns_for(cursor, tables, "Exams_Grades")
        exam_absent_columns = _columns_for(cursor, tables, "Exams_Absents")
        marks_col = _first_column(exam_marks_columns, ["Marks", "Mark", "ObtainedMarks", "MarksObtained"])
        marks_year_where = ""
        marks_year_params: tuple[Any, ...] = ()
        if academic_year and "AcademicYear" in exam_marks_columns:
            marks_year_where = "WHERE AcademicYear=%s"
            marks_year_params = (academic_year,)
        grade_year_where = "WHERE AcademicYear=%s" if academic_year and "AcademicYear" in exam_grade_columns else ""
        grade_year_params = (academic_year,) if grade_year_where else ()
        absent_year_where = "WHERE AcademicYear=%s" if academic_year and "AcademicYear" in exam_absent_columns else ""
        absent_year_params = (academic_year,) if absent_year_where else ()
        avg_marks = 0
        if marks_col and tables.get("exams_marks"):
            try:
                cursor.execute(f"SELECT AVG(`{marks_col}`) AS average_marks FROM `{tables['exams_marks']}` {marks_year_where}", marks_year_params)
                row = cursor.fetchone() or {}
                avg_marks = round(float(row.get("average_marks") or 0), 2)
            except Exception:
                avg_marks = 0

        missing_fields = {}
        for label, candidates in {
            "Missing Mobile": ["Mobile", "MobileNo", "FatherMobile", "Phone"],
            "Missing DOB": ["DOB", "DateOfBirth"],
            "Missing Aadhaar": ["Aadhaar", "Aadhar", "AadhaarNo", "AadharNo"],
            "Missing Class": ["Course", "Class"],
            "Missing Section": ["Section"],
        }.items():
            column = _first_column(student_columns, candidates)
            missing_fields[label] = _safe_count(cursor, tables, "studfulldetails", f"{student_where} {'AND' if student_where else 'WHERE'} (`{column}` IS NULL OR TRIM(`{column}`)='')", student_params) if column else 0

        mobile_col = _first_column(student_columns, ["Mobile", "MobileNo", "FatherMobile", "Phone"])
        duplicate_students = 0
        if mobile_col and tables.get("studfulldetails"):
            try:
                cursor.execute(
                    f"""
                    SELECT COUNT(*) AS total FROM (
                        SELECT `{mobile_col}`
                        FROM `{tables['studfulldetails']}`
                        WHERE `{mobile_col}` IS NOT NULL AND TRIM(`{mobile_col}`) <> ''
                        GROUP BY `{mobile_col}`
                        HAVING COUNT(*) > 1
                    ) d
                    """
                )
                duplicate_students = int((cursor.fetchone() or {}).get("total") or 0)
            except Exception:
                duplicate_students = 0

        duplicate_parents = 0
        parent_columns = _columns_for(cursor, tables, "Parent_Details")
        parent_mobile_col = _first_column(parent_columns, ["mobile", "Mobile", "phone", "Phone", "email", "Email"])
        if parent_mobile_col and tables.get("parent_details"):
            try:
                cursor.execute(
                    f"""
                    SELECT COUNT(*) AS total FROM (
                        SELECT `{parent_mobile_col}`
                        FROM `{tables['parent_details']}`
                        WHERE `{parent_mobile_col}` IS NOT NULL AND TRIM(`{parent_mobile_col}`) <> ''
                        GROUP BY `{parent_mobile_col}`
                        HAVING COUNT(*) > 1
                    ) d
                    """
                )
                duplicate_parents = int((cursor.fetchone() or {}).get("total") or 0)
            except Exception:
                duplicate_parents = 0

        disk = shutil.disk_usage(PROJECT_ROOT)
        log_counts = _log_error_summary()
        backup = _latest_backup_summary()
        data_quality_score = round(max(0, 100 - ((sum(missing_fields.values()) / max(total_students * max(len(missing_fields), 1), 1)) * 100)), 2)

        return {
            "status": "success",
            "filters": {
                "academic_year": academic_year or "",
                "course": course or "",
                "section": section or "",
            },
            "metrics": {
                "students": {
                    "total": total_students,
                    "active": total_students,
                    "inactive": 0,
                    "archived": archived_students,
                    "withdrawn": archived_students,
                    "male": male_students,
                    "female": female_students,
                    "duplicates": duplicate_students,
                },
                "fees": {
                    "collected": fee_collected,
                    "assigned": fee_assigned,
                    "pending": fee_pending,
                    "collection_rate": round((fee_collected / fee_assigned) * 100, 2) if fee_assigned else 0,
                },
                "attendance": {
                    "today_absent": today_absent,
                    "overall_percentage": attendance_pct,
                    "records": attendance_rows,
                    "low_attendance": today_absent,
                },
                "exams": {
                    "average_marks": avg_marks,
                    "marks_records": _safe_count(cursor, tables, "Exams_Marks", marks_year_where, marks_year_params),
                    "grade_records": _safe_count(cursor, tables, "Exams_Grades", grade_year_where, grade_year_params),
                    "needs_attention": _safe_count(cursor, tables, "Exams_Absents", absent_year_where, absent_year_params),
                },
                "admissions": {
                    "total_leads": total_leads,
                    "open": open_leads,
                    "won": won_leads,
                    "lost": lost_leads,
                    "conversion_rate": conversion_rate,
                    "overdue_followups": overdue_followups,
                },
                "parents": {
                    "parent_logins": parent_logins,
                    "unread_notifications": parent_unread,
                    "duplicate_parents": duplicate_parents,
                    "failed_messages": delivery_failed,
                },
                "campus": {
                    "faculty": faculty_count,
                    "faculty_attendance_records": faculty_attendance,
                    "faculty_leaves": faculty_leaves,
                    "transport_routes": transport_routes,
                    "hostel_occupancy": hostel_profiles,
                    "hostel_incidents": hostel_incidents,
                    "open_grievances": grievances_open,
                    "visitors_today": visitors_today,
                    "events": events_count,
                },
                "system": {
                    "backend_status": "Online",
                    "db_status": "Connected",
                    "backup_status": backup.get("status"),
                    "last_backup": backup,
                    "last_restore": "",
                    "disk_free_gb": round(disk.free / (1024 ** 3), 2),
                    "disk_total_gb": round(disk.total / (1024 ** 3), 2),
                    **log_counts,
                },
                "quality": {
                    "score": data_quality_score,
                    "missing": missing_fields,
                    "duplicate_students": duplicate_students,
                    "duplicate_parents": duplicate_parents,
                },
            },
            "charts": {
                "class_strength": _safe_group_count(cursor, tables, "studfulldetails", _first_column(student_columns, ["Course", "Class"]), student_where, student_params, 18),
                "section_strength": _safe_group_count(cursor, tables, "studfulldetails", _first_column(student_columns, ["Section"]), student_where, student_params, 18),
                "gender": {"Male": male_students, "Female": female_students},
                "lead_sources": _safe_group_count(cursor, tables, "admissions_pipeline_leads", lead_source_col, limit=10),
                "lead_stages": _safe_group_count(cursor, tables, "admissions_pipeline_leads", lead_stage_col, limit=10),
                "lost_reasons": _safe_group_count(cursor, tables, "admissions_pipeline_leads", _first_column(lead_columns, ["lost_reason", "LostReason", "reason"]), f"WHERE `{lead_status_col}` IN ('lost','Lost')" if lead_status_col else "", limit=10),
                "payment_modes": _safe_group_count(cursor, tables, "fees_feestransactions", _first_column(fee_columns, ["Payment_Mode", "PaymentMode", "Mode", "PayMode"]), fee_where, fee_params, 10),
            },
            "recent_activity": [
                {"label": "Students in master", "value": total_students, "kind": "Students"},
                {"label": "Fee collected", "value": round(fee_collected, 2), "kind": "Fees"},
                {"label": "Open leads", "value": open_leads, "kind": "Admissions"},
                {"label": "Open grievances", "value": grievances_open, "kind": "Campus"},
                {"label": "Failed API calls in logs", "value": log_counts["failed_api_calls"], "kind": "System"},
            ],
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        if 'conn' in locals() and conn:
            conn.close()

@router.get("/api/stats/birthdays")
def get_birthdays(date_str: str = Query(...)):
    """Finds students whose birthday falls on the given month and day, ignoring year."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            dt = datetime.strptime(date_str, '%Y-%m-%d')
        except ValueError:
            try:
                dt = datetime.strptime(date_str, '%m-%d')
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Birthday search expects YYYY-MM-DD or MM-DD format.") from exc

        target_month = dt.month
        target_day = dt.day

        cursor.execute("SELECT Stud_ID, Stud_Name, Course, Section, DOB FROM studfulldetails WHERE DOB IS NOT NULL AND DOB != ''")
        rows = []
        for row in cursor.fetchall():
            parsed = parse_datetime(row.get("DOB"))
            if not parsed:
                continue
            if parsed.month == target_month and parsed.day == target_day:
                rows.append(row)

        return {"status": "success", "data": rows}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

@router.post("/api/stats/age-wise-matrix")
def get_age_wise_matrix(payload: Dict[str, Any] = Body(...)):
    """
    Computes the matrix of Ages vs Courses.
    Payload: { start_age, end_age, as_of_date, category (optional) }
    """
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        start_age = int(payload.get("start_age", 0))
        end_age = int(payload.get("end_age", 99))
        as_of_date = datetime.strptime(payload.get("as_of_date", datetime.now().strftime('%Y-%m-%d')), '%Y-%m-%d')
        category = payload.get("category")

        # Get all active courses
        cursor.execute("SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1")
        courses = [r["Course"] for r in cursor.fetchall() if r["Course"]]

        # Query all students with DOB and Gender
        query = "SELECT Course, Sex, DOB FROM studfulldetails WHERE 1=1"
        params = []
        if category:
            query += " AND Category=%s"
            params.append(category)
        
        cursor.execute(query, tuple(params))
        students = cursor.fetchall()

        # Matrix: matrix[age][course] = {m: 0, f: 0}
        matrix = {age: {c: {"M": 0, "F": 0} for c in courses} for age in range(start_age, end_age + 1)}
        
        for s in students:
            dob_str = s.get("DOB")
            if not dob_str: continue
            
            try:
                # Assuming DOB format "DD-MM-YYYY" or similar. Python's parser is flexible but let's be careful.
                # Common formats in this project: "DD-MM-YYYY" or "YYYY-MM-DD"
                dob = parse_datetime(dob_str)
                if not dob: continue

                # Calculate Age
                age = as_of_date.year - dob.year - ((as_of_date.month, as_of_date.day) < (dob.month, dob.day))
                
                if start_age <= age <= end_age and s["Course"] in courses:
                    sex = "M" if s["Sex"] == "Male" else "F"
                    matrix[age][s["Course"]][sex] += 1
            except:
                continue

        # Convert to flat rows for ag-grid
        # Row: { age: 10, CourseA: "M:1 F:2", CourseB: "M:0 F:1", ... }
        grid_data = []
        course_totals = {c: {"M": 0, "F": 0} for c in courses}

        for age in range(start_age, end_age + 1):
            row = {"age": age}
            has_data = False
            for c in courses:
                m = matrix[age][c]["M"]
                f = matrix[age][c]["F"]
                row[c] = f"M:{m} F:{f}"
                course_totals[c]["M"] += m
                course_totals[c]["F"] += f
                if m > 0 or f > 0: has_data = True
            
            if has_data: # Only add rows that have at least one student
                grid_data.append(row)

        total_row = {"age": "TOTAL"}
        for c in courses:
            total_row[c] = f"M:{course_totals[c]['M']} F:{course_totals[c]['F']}"
        
        grid_data.append(total_row)

        return {
            "status": "success", 
            "courses": courses, 
            "data": grid_data
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()
