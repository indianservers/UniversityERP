from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List, Dict, Any
from AuthRouter import require_roles
from database import get_cached_setup_data, get_db_connection, ensure_legacy_exam_tables, _ensure_columns, _table_exists
import base64
import calendar
from datetime import datetime

router = APIRouter(prefix="/api/progress-report", tags=["ProgressReport"])

MONTH_COLUMNS = [
    ("January", "Jan"),
    ("February", "Feb"),
    ("March", "Mar"),
    ("April", "Apr"),
    ("May", "May"),
    ("June", "Jun"),
    ("July", "Jul"),
    ("August", "Aug"),
    ("September", "Sep"),
    ("October", "Oct"),
    ("November", "Nov"),
    ("December", "Dec"),
]


def parse_academic_year_start_year(academic_year: str) -> int:
    try:
        return int(str(academic_year or "").split("-")[0])
    except Exception:
        return datetime.now().year


def academic_year_month_columns(academic_year: str, start_month: int = 6) -> List[Dict[str, Any]]:
    first_month = start_month if 1 <= int(start_month or 6) <= 12 else 6
    start_year = parse_academic_year_start_year(academic_year)
    sequence = [((first_month - 1 + offset) % 12) + 1 for offset in range(12)]
    months = []
    for offset, month_number in enumerate(sequence):
        year = start_year if offset == 0 or month_number >= first_month else start_year + 1
        months.append({
            "column": calendar.month_name[month_number],
            "month": calendar.month_name[month_number],
            "label": f"{calendar.month_abbr[month_number]} {year}",
            "short_label": calendar.month_abbr[month_number],
            "year": year,
        })
    return months


class ProgressReportPayload(BaseModel):
    course: str
    section: str
    stud_id: str
    academic_year: str
    exams: List[str] = []


def safe_float(val):
    if val is None:
        return 0.0
    try:
        return float(val)
    except Exception:
        return 0.0


def safe_int(val):
    if val is None:
        return 0
    try:
        return int(val)
    except Exception:
        return 0


def get_current_academic_year(cursor) -> str:
    try:
        cached = get_cached_setup_data()
        if cached.get("academic_year"):
            return str(cached.get("academic_year") or "")
    except Exception:
        pass
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone() or {}
        if isinstance(row, dict):
            return row.get("AcademicYear") or ""
        return row[0] or ""
    except Exception:
        return ""


def get_student_photo_data_url(cursor, stud_id: str) -> str:
    try:
        cursor.execute("SHOW TABLES")
        tables = []
        for row in cursor.fetchall() or []:
            table_name = next(iter(row.values())) if isinstance(row, dict) else row[0]
            if str(table_name).lower() == "studentimages":
                tables.append(table_name)
        for table_name in (tables or ["studentimages"]):
            cursor.execute(f"SELECT Photo FROM `{table_name}` WHERE Stud_ID = %s ORDER BY id DESC LIMIT 1", (stud_id,))
            row = cursor.fetchone() or {}
            photo = row.get("Photo") if isinstance(row, dict) else None
            if photo:
                raw = bytes(photo) if isinstance(photo, (bytearray, memoryview)) else photo
                encoded = base64.b64encode(raw).decode("ascii")
                return f"data:image/jpeg;base64,{encoded}"
    except Exception:
        return ""
    return ""


def get_attendance_mode(cursor) -> str:
    try:
        cursor.execute("SELECT attendance_mode FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
        mode = row.get("attendance_mode") if isinstance(row, dict) else row[0]
        return mode if mode in ("period_wise", "month_wise") else "period_wise"
    except Exception:
        return "period_wise"


def academic_year_matches_date(raw_academic_year: str, parsed_date) -> bool:
    if not parsed_date or not raw_academic_year:
        return True
    parts = str(raw_academic_year).split("-")
    if len(parts) != 2:
        return True
    try:
        return parsed_date.year in {int(parts[0]), int(parts[1])}
    except Exception:
        return True


def period_columns() -> List[str]:
    return ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]


def build_daily_attendance(cursor, course: str, section: str, stud_id: str, academic_year: str) -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT On_Date, Hours
        FROM stud_attendance_course
        WHERE Course = %s AND Section = %s
        ORDER BY On_Date
        """,
        (course, section),
    )
    day_rows = cursor.fetchall() or []
    cursor.execute(
        """
        SELECT *
        FROM stud_attendance_abscents
        WHERE Stud_ID = %s
        ORDER BY On_Date
        """,
        (stud_id,),
    )
    absent_by_date = {str(row.get("On_Date") or ""): row for row in (cursor.fetchall() or [])}

    month_map = {
        month["month"]: {
            "month": month["month"],
            "label": month["label"],
            "short_label": month["short_label"],
            "year": month["year"],
            "working_days": 0.0,
            "present_days": 0.0,
        }
        for month in academic_year_month_columns(academic_year)
    }

    for day in day_rows:
        raw_date = str(day.get("On_Date") or "")
        try:
            parsed_date = datetime.strptime(raw_date[:10], "%Y-%m-%d")
        except Exception:
            continue
        if not academic_year_matches_date(academic_year, parsed_date):
            continue
        month_name = calendar.month_name[parsed_date.month]
        if month_name not in month_map:
            continue
        hours = safe_float(day.get("Hours"))
        absent_row = absent_by_date.get(raw_date) or absent_by_date.get(raw_date[:10]) or {}
        absent_periods = sum(1 for col in period_columns() if safe_float(absent_row.get(col)) > 0)
        absent_fraction = min(absent_periods / hours, 1.0) if hours > 0 else (1.0 if absent_periods else 0.0)
        month_map[month_name]["working_days"] += 1.0
        month_map[month_name]["present_days"] += max(0.0, 1.0 - absent_fraction)

    months = []
    total_working = 0.0
    total_present = 0.0
    for month in academic_year_month_columns(academic_year):
        row = month_map[month["month"]]
        row["working_days"] = round(row["working_days"], 2)
        row["present_days"] = round(row["present_days"], 2)
        total_working += row["working_days"]
        total_present += row["present_days"]
        months.append(row)

    return {
        "months": months,
        "total_working_days": round(total_working, 2),
        "total_present_days": round(total_present, 2),
        "percentage": round((total_present / total_working) * 100, 2) if total_working > 0 else 0.0,
        "academic_year": academic_year,
        "entry_type": "period_wise",
    }


def ensure_exams_academic_year_columns(conn) -> None:
    ensure_legacy_exam_tables(conn)
    cursor = conn.cursor()
    try:
        _ensure_columns(cursor, "Exams_PD_Exams_List", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        _ensure_columns(cursor, "Exams_PD_PaperNamesAndMaxPassMarks", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        _ensure_columns(cursor, "Exams_PD_Total_Papers", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        _ensure_columns(cursor, "Exams_Marks", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Section"})
        _ensure_columns(cursor, "Exams_Grades", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        current_year_cursor = conn.cursor(dictionary=True)
        current_year = get_current_academic_year(current_year_cursor)
        current_year_cursor.close()
        if current_year:
            for table_name in (
                "Exams_PD_Exams_List",
                "Exams_PD_PaperNamesAndMaxPassMarks",
                "Exams_PD_Total_Papers",
                "Exams_Marks",
                "Exams_Grades",
            ):
                try:
                    cursor.execute(
                        f"UPDATE {table_name} SET AcademicYear = %s WHERE AcademicYear IS NULL OR AcademicYear = ''",
                        (current_year,),
                    )
                except Exception:
                    pass
        conn.commit()
    finally:
        cursor.close()


def fetch_school_profile(cursor) -> Dict[str, Any]:
    try:
        cursor.execute("SELECT * FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
    except Exception:
        row = {}

    logo_bytes = row.get("logo")
    return {
        "school_name": row.get("school_name") or "",
        "sub_line": row.get("sub_line") or "",
        "address_line1": row.get("address_line1") or "",
        "address_line2": row.get("address_line2") or "",
        "address_line3": row.get("address_line3") or "",
        "contact_info": row.get("contact_info") or "",
        "receipt_note": row.get("receipt_note") or "",
        "signature_left": row.get("signature_left") or "Class Teacher",
        "signature_center": row.get("signature_center") or "Principal",
        "signature_right": row.get("signature_right") or "Parent / Guardian",
        "logo_base64": base64.b64encode(logo_bytes).decode("ascii") if logo_bytes else "",
    }


def detect_student_mobile_column(cursor) -> str:
    cursor.execute("SHOW COLUMNS FROM studfulldetails")
    available_columns = {row.get("Field") for row in cursor.fetchall()}
    return "MobileNumber" if "MobileNumber" in available_columns else ""


def detect_student_email_column(cursor) -> str:
    cursor.execute("SHOW COLUMNS FROM studfulldetails")
    available = {str(row.get("Field", "")).lower(): row.get("Field") for row in cursor.fetchall()}
    for name in ("emailid", "email", "email_id", "student_email", "emailaddress"):
        if name in available:
            return available[name]
    return ""


def fetch_grade_rules(cursor, course: str, exam: str, academic_year: str) -> List[Dict[str, Any]]:
    try:
        cursor.execute(
            """
            SELECT Grade, Min, Max, Remark
            FROM Exams_Grades
            WHERE Course = %s AND Exam = %s AND AcademicYear = %s
            ORDER BY Max DESC, Min DESC, Grade
            """,
            (course, exam, academic_year),
        )
        return cursor.fetchall() or []
    except Exception:
        return []


def resolve_grade_from_percentage(grade_rules: List[Dict[str, Any]], percentage: float) -> Dict[str, Any]:
    normalized_percentage = safe_float(percentage)
    for rule in grade_rules or []:
        min_value = safe_float(rule.get("Min"))
        max_value = safe_float(rule.get("Max"))
        if min_value <= normalized_percentage <= max_value:
            return {
                "grade": rule.get("Grade") or "",
                "remark": rule.get("Remark") or "",
            }
    return {"grade": "", "remark": ""}


def hydrate_report_marks(cursor, rows, course, section, exam, academic_year):
    """Read explicit blank/exempt metadata and absence flags used by marks entry."""
    import json
    ids = [row["ID"] for row in rows if row.get("ID") is not None]
    states = {}
    if ids:
        try:
            cursor.execute("SELECT marks_id, values_json FROM marks_entry_state WHERE marks_id IN (" + ",".join(["%s"] * len(ids)) + ")", tuple(ids))
            states = {row["marks_id"]: json.loads(row["values_json"]) for row in cursor.fetchall() or []}
        except Exception:
            # Legacy installations can have marks without workspace metadata.
            states = {}
    cursor.execute("SELECT * FROM Exams_Absents WHERE Course=%s AND Section=%s AND Exam=%s AND AcademicYear=%s", (course, section, exam, academic_year))
    absents = {str(row.get("Stud_ID")): row for row in cursor.fetchall() or []}
    for row in rows:
        state = states.get(row.get("ID"), {})
        absent = absents.get(str(row.get("Stud_ID")), {})
        for i in range(1, 13):
            key = f"mark{i}"
            if key in state and state[key] in (None, "EX"):
                row[f"Paper-{i}"] = state[key]
            elif safe_int(absent.get(f"Paper-{i}")) == 1:
                row[f"Paper-{i}"] = "AB"
    return rows


def build_exam_report(cursor, course: str, section: str, stud_id: str, exam: str, academic_year: str) -> Dict[str, Any]:
    cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course = %s AND AcademicYear = %s", (course, academic_year))
    total_papers_row = cursor.fetchone() or {}
    total_papers = safe_int(total_papers_row.get("Total_Papers")) or 12

    cursor.execute(
        "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course = %s AND AcademicYear = %s AND Exam = %s LIMIT 1",
        (course, academic_year, exam),
    )
    paper_row = cursor.fetchone() or {}

    cursor.execute(
        "SELECT * FROM Exams_Marks WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s AND Exam = %s LIMIT 1",
        (course, section, academic_year, stud_id, exam),
    )
    student_row = cursor.fetchone() or {}
    hydrate_report_marks(cursor, [student_row] if student_row else [], course, section, exam, academic_year)
    configured_papers = [i for i in range(1, total_papers + 1) if paper_row.get(f"Paper{i}") or safe_float(paper_row.get(f"MaxMark{i}")) > 0]
    if not student_row or all(student_row.get(f"Paper-{i}") in (None, "") for i in configured_papers):
        return None

    cursor.execute(
        "SELECT * FROM Exams_Marks WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Exam = %s",
        (course, section, academic_year, exam),
    )
    class_rows = hydrate_report_marks(cursor, cursor.fetchall() or [], course, section, exam, academic_year)
    grade_rules = fetch_grade_rules(cursor, course, exam, academic_year)

    subjects = []
    student_total = 0.0
    class_total_marks = 0.0
    total_max = 0.0
    result = "Pass"

    for i in range(1, total_papers + 1):
        paper_name = str(paper_row.get(f"Paper{i}") or "").strip() or f"Paper {i}"
        max_mark = safe_float(paper_row.get(f"MaxMark{i}", 0))
        pass_mark = safe_float(paper_row.get(f"PassMark{i}", 0))
        raw_mark = student_row.get(f"Paper-{i}")
        student_mark = safe_float(raw_mark)
        entered_marks = [row.get(f"Paper-{i}") for row in class_rows if row.get(f"Paper-{i}") not in (None, "") and str(row.get(f"Paper-{i}")).upper() != "EX"]
        class_avg = round(sum(safe_float(value) for value in entered_marks) / len(entered_marks), 2) if entered_marks else 0.0
        student_percentage = round((student_mark / max_mark) * 100, 2) if max_mark > 0 else 0.0
        class_avg_percentage = round((class_avg / max_mark) * 100, 2) if max_mark > 0 else 0.0
        grade_meta = resolve_grade_from_percentage(grade_rules, student_percentage)
        class_grade_meta = resolve_grade_from_percentage(grade_rules, class_avg_percentage)

        mark_status = "Incomplete" if raw_mark in (None, "") else ("Absent" if str(raw_mark).upper() == "AB" else ("Exempt" if str(raw_mark).upper() == "EX" else ("Pass" if pass_mark <= 0 or student_mark >= pass_mark else "Fail")))
        if mark_status == "Incomplete":
            result = "Incomplete"
        elif mark_status in ("Fail", "Absent") and result != "Incomplete":
            result = "Fail"

        if paper_name or max_mark > 0 or student_mark > 0 or class_avg > 0:
            subjects.append({
                "index": i,
                "name": paper_name,
                "max_mark": max_mark,
                "pass_mark": pass_mark,
                "student_mark": ("--" if raw_mark in (None, "") else str(raw_mark).upper()) if raw_mark in (None, "") or str(raw_mark).upper() in ("AB", "EX") else student_mark,
                "student_percentage": student_percentage,
                "student_grade": "" if mark_status in ("Incomplete", "Absent", "Exempt") else grade_meta.get("grade") or "",
                "student_grade_remark": grade_meta.get("remark") or "",
                "class_average_mark": class_avg,
                "class_average_percentage": class_avg_percentage,
                "class_average_grade": class_grade_meta.get("grade") or "",
                "status": mark_status,
            })
            student_total += student_mark
            class_total_marks += class_avg
            total_max += max_mark

    class_average_percentage = round((class_total_marks / total_max) * 100, 2) if total_max > 0 else 0.0
    student_percentage = round((student_total / total_max) * 100, 2) if total_max > 0 else 0.0
    overall_grade_meta = resolve_grade_from_percentage(grade_rules, student_percentage)
    class_grade_meta = resolve_grade_from_percentage(grade_rules, class_average_percentage)
    class_totals = []
    for row in class_rows:
        if any(row.get(f"Paper-{i}") in (None, "") for i in configured_papers):
            continue
        total_marks = 0.0
        for i in range(1, total_papers + 1):
            total_marks += safe_float(row.get(f"Paper-{i}", 0))
        class_totals.append({
            "stud_id": str(row.get("Stud_ID") or ""),
            "total": round(total_marks, 2),
        })
    sorted_totals = sorted(class_totals, key=lambda item: item["total"], reverse=True)
    student_rank = None
    student_percentile = 0.0
    if sorted_totals:
        if any(item["stud_id"] == str(stud_id) for item in sorted_totals):
            # Equal totals share a rank regardless of database row order.
            student_rank = 1 + sum(item["total"] > round(student_total, 2) for item in sorted_totals)
        below_count = sum(1 for item in sorted_totals if item["total"] < student_total)
        student_percentile = round((below_count / len(sorted_totals)) * 100, 2)

    return {
        "exam": exam,
        "subjects": subjects,
        "student_total": round(student_total, 2),
        "class_average_total": round(class_total_marks, 2),
        "total_max": round(total_max, 2),
        "student_percentage": student_percentage,
        "student_grade": "Incomplete" if result == "Incomplete" else overall_grade_meta.get("grade") or "",
        "student_grade_remark": overall_grade_meta.get("remark") or "",
        "class_average_percentage": class_average_percentage,
        "class_average_grade": class_grade_meta.get("grade") or "",
        "class_strength": len(sorted_totals),
        "student_rank": student_rank,
        "student_percentile": student_percentile,
        "result": result if subjects else "N/A",
        "chart": {
            "labels": [subject["name"] for subject in subjects],
            "student_marks": [None if subject["status"] in ("Incomplete", "Exempt") else safe_float(subject["student_mark"]) for subject in subjects],
            "class_average_marks": [subject["class_average_mark"] for subject in subjects],
        },
    }


def build_subject_catalog(cursor, course: str, exams: List[str], academic_year: str) -> List[Dict[str, Any]]:
    catalog: Dict[int, Dict[str, Any]] = {}
    for exam in exams:
        if not exam:
            continue
        cursor.execute(
            "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course = %s AND AcademicYear = %s AND Exam = %s LIMIT 1",
            (course, academic_year, exam),
        )
        paper_row = cursor.fetchone() or {}
        for i in range(1, 13):
            name = str(paper_row.get(f"Paper{i}") or "").strip()
            max_mark = safe_float(paper_row.get(f"MaxMark{i}", 0))
            pass_mark = safe_float(paper_row.get(f"PassMark{i}", 0))
            if not name and max_mark <= 0 and pass_mark <= 0:
                continue
            catalog.setdefault(i, {
                "index": i,
                "name": name or f"Paper {i}",
                "max_mark": max_mark,
                "pass_mark": pass_mark,
            })
    return [catalog[index] for index in sorted(catalog)]


@router.get("/exams")
def get_exams_for_progress_report(course: str, academic_year: str = "", user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute("SELECT Exam FROM Exams_PD_Exams_List WHERE Course = %s AND AcademicYear = %s ORDER BY Exam", (course, resolved_year))
        return {"status": "success", "exams": [row["Exam"] for row in cursor.fetchall() if row.get("Exam")]}
    finally:
        conn.close()


@router.post("/generate")
def generate_progress_report(payload: ProgressReportPayload, user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        mobile_column = detect_student_mobile_column(cursor)
        email_column = detect_student_email_column(cursor)
        mobile_select = f", `{mobile_column}`" if mobile_column else ""
        if email_column:
            mobile_select += f", `{email_column}`"
        resolved_year = payload.academic_year or get_current_academic_year(cursor)

        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Father_Name, Mother_Name, AdmnNo, Course, Section, DOB, Sex
            """ + mobile_select + """
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
            """,
            (payload.stud_id,),
        )
        student_row = cursor.fetchone()
        if not student_row:
            raise HTTPException(status_code=404, detail="Student not found")
        if _table_exists(cursor, "school_student_promotions"):
            cursor.execute("""SELECT source_course AS Course, source_section AS Section
                FROM school_student_promotions WHERE student_id=%s AND source_year=%s LIMIT 1""",
                (payload.stud_id, resolved_year))
            student_row.update(cursor.fetchone() or {})

        attendance_mode = get_attendance_mode(cursor)
        if attendance_mode == "month_wise":
            cursor.execute(
                """
                SELECT *
                FROM attendance_monthlyattendance_course
                WHERE Course = %s AND Section = %s AND AcademicYear = %s
                LIMIT 1
                """,
                (payload.course, payload.section, resolved_year),
            )
            course_attendance = cursor.fetchone() or {}

            cursor.execute(
                """
                SELECT *
                FROM attendance_monthlyattendance_student
                WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s
                LIMIT 1
                """,
                (payload.course, payload.section, resolved_year, payload.stud_id),
            )
            student_attendance = cursor.fetchone() or {}

            months = []
            total_working_days = 0.0
            total_present_days = 0.0
            for month in academic_year_month_columns(resolved_year):
                column_name = month["column"]
                working_days = round(safe_float(course_attendance.get(column_name, 0)), 2)
                present_days = round(safe_float(student_attendance.get(column_name, 0)), 2)
                total_working_days += working_days
                total_present_days += present_days
                months.append({
                    "month": month["month"],
                    "label": month["label"],
                    "short_label": month["short_label"],
                    "year": month["year"],
                    "working_days": working_days,
                    "present_days": present_days,
                })

            attendance = {
                "months": months,
                "total_working_days": round(total_working_days, 2),
                "total_present_days": round(total_present_days, 2),
                "percentage": round((total_present_days / total_working_days) * 100, 2) if total_working_days > 0 else 0.0,
                "academic_year": resolved_year,
                "entry_type": "month_wise",
            }
        else:
            attendance = build_daily_attendance(cursor, payload.course, payload.section, payload.stud_id, resolved_year)

        selected_exams = [exam for exam in payload.exams if exam]
        exam_reports = [report for exam in selected_exams if (report := build_exam_report(cursor, payload.course, payload.section, payload.stud_id, exam, resolved_year)) is not None]
        subject_catalog = build_subject_catalog(cursor, payload.course, selected_exams, resolved_year)

        return {
            "status": "success",
            "school_profile": fetch_school_profile(cursor),
            "student": {
                "stud_id": student_row.get("Stud_ID") or payload.stud_id,
                "name": student_row.get("Stud_Name") or "",
                "father_name": student_row.get("Father_Name") or "",
                "mother_name": student_row.get("Mother_Name") or "",
                "admn_no": student_row.get("AdmnNo") or "",
                "course": payload.course,
                "section": payload.section,
                "dob": student_row.get("DOB") or "",
                "gender": student_row.get("Sex") or "",
                "mobile": student_row.get(mobile_column) if mobile_column else "",
                "email": student_row.get(email_column) if email_column else "",
                "photo_url": f"/api/studentDetailedView/photo/{payload.stud_id}",
                "photo_data_url": get_student_photo_data_url(cursor, payload.stud_id),
                "academic_year": resolved_year,
            },
            "attendance": attendance,
            "subject_catalog": subject_catalog,
            "exam_reports": exam_reports,
        }
    finally:
        conn.close()
