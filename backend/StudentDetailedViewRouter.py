from datetime import datetime
from FeeTerms import active_concession_sql
from fastapi import APIRouter, HTTPException, Depends, Query, Response
from typing import Dict, Any, List, Optional
import database
from AuthRouter import get_current_user
import base64
import binascii
import traceback
from utils import parse_datetime
from student_insurance import load_student_insurance

router = APIRouter(prefix="/api/studentDetailedView", tags=["StudentDetailedView"])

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


def _student_image_tables(cursor) -> list[str]:
    cursor.execute("SHOW TABLES")
    tables: list[str] = []
    for row in cursor.fetchall() or []:
        table_name = next(iter(row.values())) if isinstance(row, dict) else row[0]
        if str(table_name).lower() == "studentimages" and table_name not in tables:
            tables.append(table_name)
    return sorted(tables, key=lambda name: 0 if name == "studentimages" else 1) or ["studentimages"]


def _normalize_photo_bytes(value) -> bytes:
    if value is None:
        return b""
    if isinstance(value, memoryview):
        return value.tobytes()
    if isinstance(value, bytearray):
        return bytes(value)
    if isinstance(value, bytes):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return b""
        if text.startswith("data:image"):
            try:
                text = text.split(",", 1)[1]
            except IndexError:
                return b""
        try:
            return base64.b64decode(text, validate=True)
        except (binascii.Error, ValueError):
            return text.encode("utf-8")
    return bytes(value)


def _image_media_type(raw: bytes) -> str:
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw.startswith(b"GIF87a") or raw.startswith(b"GIF89a"):
        return "image/gif"
    if raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        return "image/webp"
    if raw.lstrip().startswith(b"<svg"):
        return "image/svg+xml"
    return "image/jpeg"

def safe_float(val):
    if val is None: return 0.0
    try: return float(val)
    except: return 0.0


def merge_profile_fee_structures(student_rows, course_rows, seat_type, is_hostler):
    """Fill missing course dues without replacing student-specific amounts."""
    rows = list(student_rows)
    assigned = {row.get("Type") for row in rows}
    for row in course_rows:
        target = str(row.get("StudSeatType") or "ALL").strip() or "ALL"
        applies = (
            target.upper() == "ALL"
            or (target.lower() == "hostel" and is_hostler)
            or (seat_type and target == seat_type)
        )
        if applies and row.get("Type") not in assigned:
            rows.append(row)
            assigned.add(row.get("Type"))
    return rows


def table_exists(cursor, table_name: str) -> bool:
    try:
        cursor.execute("SHOW TABLES LIKE %s", (table_name,))
        exists = cursor.fetchone() is not None
        try:
            cursor.fetchall()
        except Exception:
            pass
        return exists
    except Exception:
        return False


def column_exists(cursor, table_name: str, column_name: str) -> bool:
    try:
        cursor.execute(f"SHOW COLUMNS FROM `{table_name}` LIKE %s", (column_name,))
        exists = cursor.fetchone() is not None
        try:
            cursor.fetchall()
        except Exception:
            pass
        return exists
    except Exception:
        return False


def get_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone()
        if isinstance(row, dict):
            return row.get("AcademicYear") or ""
        if row:
            return row[0] or ""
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


def ensure_exams_academic_year_columns(conn) -> None:
    database.ensure_legacy_exam_tables(conn)
    cursor = conn.cursor()
    try:
        database._ensure_columns(cursor, "exams_pd_exams_list", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        database._ensure_columns(cursor, "exams_pd_papernamesandmaxpassmarks", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        database._ensure_columns(cursor, "exams_pd_total_papers", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        database._ensure_columns(cursor, "exams_marks", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Section"})
        probe = conn.cursor(dictionary=True)
        current_year = get_current_academic_year(probe)
        probe.close()
        if current_year:
            for table_name in ("exams_pd_exams_list", "exams_pd_papernamesandmaxpassmarks", "exams_pd_total_papers", "exams_marks"):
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


def resolve_attendance_academic_year(cursor, course: str, section: str, stud_id: str, preferred_year: str) -> str:
    candidate_queries = []
    if preferred_year:
        candidate_queries.append((
            """
            SELECT AcademicYear
            FROM attendance_monthlyattendance_student
            WHERE Course = %s AND Section = %s AND Stud_ID = %s AND AcademicYear = %s
            LIMIT 1
            """,
            (course, section, stud_id, preferred_year),
            preferred_year,
        ))

    candidate_queries.extend([
        (
            """
            SELECT AcademicYear
            FROM attendance_monthlyattendance_student
            WHERE Course = %s AND Section = %s AND Stud_ID = %s
            ORDER BY AcademicYear DESC
            LIMIT 1
            """,
            (course, section, stud_id),
            None,
        ),
        (
            """
            SELECT AcademicYear
            FROM attendance_monthlyattendance_course
            WHERE Course = %s AND Section = %s
            ORDER BY AcademicYear DESC
            LIMIT 1
            """,
            (course, section),
            None,
        ),
    ])

    for query, params, fallback in candidate_queries:
        try:
            cursor.execute(query, params)
            row = cursor.fetchone()
            if isinstance(row, dict) and row.get("AcademicYear"):
                return row["AcademicYear"]
            if fallback:
                return fallback
        except Exception:
            continue

    return preferred_year or ""


def parse_attendance_date(raw_value: str):
    return parse_datetime(raw_value)


def summarize_absent_periods(row: Dict[str, Any]) -> List[str]:
    period_labels = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
    return [label for label in period_labels if row.get(label)]


def month_group_sort_key(label: str):
    try:
        return datetime.strptime(label, "%B %Y")
    except Exception:
        return datetime.max


def month_to_short(label: str) -> str:
    for month_name, short_name in MONTH_COLUMNS:
        if month_name == label:
            return short_name
    return label[:3]


def academic_year_matches_date(raw_academic_year: str, parsed_date: Optional[datetime]) -> bool:
    if not parsed_date or not raw_academic_year:
        return True

    parts = str(raw_academic_year).split("-")
    if len(parts) != 2:
        return True

    try:
        start_year = int(parts[0])
        end_year = int(parts[1])
    except Exception:
        return True

    return parsed_date.year in {start_year, end_year}


def build_attendance_from_daily_rows(
    cursor,
    course: str,
    section: str,
    stud_id: str,
    academic_year: str,
):
    course_year_filter = ""
    course_params: list[Any] = [course, section]
    if academic_year and column_exists(cursor, "stud_attendance_course", "AcademicYear"):
        course_year_filter = " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
        course_params.append(academic_year)
    cursor.execute(
        f"""
        SELECT On_Date, Hours
        FROM stud_attendance_course
        WHERE Course = %s AND Section = %s
        {course_year_filter}
        ORDER BY On_Date
        """,
        tuple(course_params),
    )
    course_day_rows = cursor.fetchall() or []

    absent_year_filter = ""
    absent_params: list[Any] = [stud_id]
    if academic_year and column_exists(cursor, "stud_attendance_abscents", "AcademicYear"):
        absent_year_filter = " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
        absent_params.append(academic_year)
    cursor.execute(
        f"""
        SELECT *
        FROM stud_attendance_abscents
        WHERE Stud_ID = %s
        {absent_year_filter}
        ORDER BY On_Date
        """,
        tuple(absent_params),
    )
    absent_rows = cursor.fetchall() or []

    absent_by_date: Dict[str, Dict[str, Any]] = {}
    for row in absent_rows:
        raw_date = str(row.get("On_Date") or "")
        absent_by_date[raw_date] = row

    months_map = {
        month_name: {
            "month": month_name,
            "month_short": month_short,
            "working_days": 0.0,
            "present_days": 0.0,
            "absent_days": 0.0,
            "percentage": 0.0,
        }
        for month_name, month_short in MONTH_COLUMNS
    }

    for day_row in course_day_rows:
        raw_date = str(day_row.get("On_Date") or "")
        parsed_date = parse_attendance_date(raw_date)
        if not academic_year_matches_date(academic_year, parsed_date):
            continue

        month_name = parsed_date.strftime("%B") if parsed_date else "Unknown"
        if month_name not in months_map:
            continue

        hours = safe_float(day_row.get("Hours"))
        working_unit = 1.0
        absent_row = absent_by_date.get(raw_date)
        absent_periods = summarize_absent_periods(absent_row or {})
        absent_fraction = min(len(absent_periods) / hours, 1.0) if hours > 0 else (1.0 if absent_periods else 0.0)
        present_fraction = max(0.0, working_unit - absent_fraction)

        months_map[month_name]["working_days"] += working_unit
        months_map[month_name]["present_days"] += present_fraction
        months_map[month_name]["absent_days"] += absent_fraction

    monthly_rows = []
    total_days = 0.0
    present_days = 0.0
    absent_days = 0.0
    for month_name, month_short in MONTH_COLUMNS:
        month_data = months_map[month_name]
        month_data["working_days"] = round(month_data["working_days"], 2)
        month_data["present_days"] = round(month_data["present_days"], 2)
        month_data["absent_days"] = round(month_data["absent_days"], 2)
        month_data["percentage"] = round((month_data["present_days"] / month_data["working_days"]) * 100, 2) if month_data["working_days"] > 0 else 0
        monthly_rows.append(month_data)
        total_days += month_data["working_days"]
        present_days += month_data["present_days"]
        absent_days += month_data["absent_days"]

    return {
        "months": monthly_rows,
        "total_days": round(total_days, 2),
        "present_days": round(present_days, 2),
        "absent_days": round(absent_days, 2),
        "percentage": round((present_days / total_days) * 100, 2) if total_days > 0 else 0,
    }

@router.get("/filters")
async def get_student_filters():
    conn = database.get_db_connection()
    if not conn:
         raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        # Fetch courses
        cursor.execute("SELECT Course FROM primarydata_courses ORDER BY Course")
        courses = [r['Course'] for r in cursor.fetchall() if r.get('Course')]
        
        # Fetch sections map
        cursor.execute("SELECT Course, Section FROM primarydata_sections")
        sections_map = {}
        for r in cursor.fetchall():
            c = r.get('Course')
            s = r.get('Section')
            if c not in sections_map: sections_map[c] = []
            if s and s not in sections_map[c]: sections_map[c].append(s)
            
        return {"status": "success", "courses": courses, "sections": sections_map}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()

@router.get("/students")
async def get_students_for_selection(course: str, section: str, academic_year: str | None = None):
    conn = database.get_db_connection()
    if not conn:
         raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        if academic_year and database._table_exists(cursor, "school_student_promotions"):
            cursor.execute("""SELECT s.Stud_ID, s.Stud_Name, s.Sex FROM studfulldetails s
                LEFT JOIN school_student_promotions p
                  ON CAST(p.student_id AS BINARY)=CAST(s.Stud_ID AS BINARY) AND p.source_year=%s
                LEFT JOIN school_student_promotions n
                  ON CAST(n.student_id AS BINARY)=CAST(s.Stud_ID AS BINARY) AND n.target_year=%s
                WHERE COALESCE(p.source_course,s.Course)=%s AND COALESCE(p.source_section,s.Section)=%s
                  AND (p.student_id IS NOT NULL OR n.student_id IS NULL OR n.target_course IS NOT NULL)
                ORDER BY s.Stud_Name""", (academic_year, academic_year, course, section))
        else:
            cursor.execute("SELECT Stud_ID, Stud_Name, Sex FROM studfulldetails WHERE Course = %s AND Section = %s ORDER BY Stud_Name", (course, section))
        res = cursor.fetchall()
        return {"status": "success", "data": res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()

@router.get("/photo/{stud_id}")
async def get_student_photo(stud_id: str):
    conn = database.get_db_connection()
    if not conn:
         raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        for table_name in _student_image_tables(cursor):
            cursor.execute(f"SELECT Photo FROM `{table_name}` WHERE Stud_ID = %s ORDER BY id DESC LIMIT 1", (stud_id,))
            res = cursor.fetchone()
            photo = _normalize_photo_bytes(res.get("Photo") if res else None)

            if photo:
                return Response(
                    content=photo,
                    media_type=_image_media_type(photo),
                    headers={"Cache-Control": "no-store, max-age=0"},
                )
            
        # Return empty 404 image or empty response
        return Response(status_code=404, headers={"Cache-Control": "no-store, max-age=0"})
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()

@router.get("/profile/{stud_id}")
async def get_full_student_profile(stud_id: str, academic_year: str = Query(default=""), user: dict = Depends(get_current_user)):
    conn = database.get_db_connection()
    if not conn:
         raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        # Profile reads must not run schema repairs or backfill marks.
        profile_data = {
            "data_status": {key: "unavailable" for key in ("academic", "attendance", "marks", "fees", "complaints", "parent_engagement")},
            "personal": {},
            "academic": [],
            "attendance": {
                "total_days": 0,
                "absent_days": 0,
                "present_days": 0,
                "percentage": 0,
                "academic_year": "",
                "months": [],
                "monthly_groups": [],
                "absent_dates": [],
            },
            "marks": [],
            "fees_summary": {"total_expected": 0, "total_paid": 0, "total_concession": 0, "balance": 0},
            "fee_transactions": [],
            "fee_structures": [],
            "complaints": [],
            "parent_engagement": {
                "contacts": [],
                "parent_notifications": [],
                "school_notifications": [],
                "queue_messages": [],
                "grievances": [],
                "support_records": [],
            },
        }
        
        # 1. Personal Details
        cursor.execute("SELECT * FROM studfulldetails WHERE Stud_ID = %s LIMIT 1", (stud_id,))
        personal_row = cursor.fetchone()
        if personal_row:
            course = personal_row.get("Course", "")
            section = personal_row.get("Section", "")
            academic_year = academic_year or get_current_academic_year(cursor)
            # A profile year must remain consistent across marks, attendance and fees.
            # Never replace the current/requested year with an older attendance year.
            if not academic_year:
                academic_year = resolve_attendance_academic_year(cursor, course, section, stud_id, academic_year)
            profile_data["personal"] = personal_row
            profile_data["insurance"] = load_student_insurance(cursor, personal_row.get("Stud_ID") or stud_id)
        else:
            return {"status": "error", "message": "Student not found"}
            
        # 2. Academic History
        try:
            cursor.execute("SELECT * FROM studacademicdetails WHERE Stud_ID = %s", (stud_id,))
            profile_data["academic"] = cursor.fetchall()
            profile_data["data_status"]["academic"] = "loaded"
        except Exception:
            traceback.print_exc()
        
        # 3. Attendance
        try:
            attendance_mode = get_attendance_mode(cursor)
            absent_dates = []
            monthly_groups: Dict[str, Dict[str, Any]] = {}

            if attendance_mode == "month_wise":
                cursor.execute(
                    """
                    SELECT *
                    FROM attendance_monthlyattendance_course
                    WHERE Course = %s AND Section = %s AND AcademicYear = %s
                    LIMIT 1
                    """,
                    (course, section, academic_year),
                )
                course_attendance = cursor.fetchone() or {}

                cursor.execute(
                    """
                    SELECT *
                    FROM attendance_monthlyattendance_student
                    WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s
                    LIMIT 1
                    """,
                    (course, section, academic_year, stud_id),
                )
                student_attendance = cursor.fetchone() or {}

                monthly_rows = []
                total_days = 0.0
                present_days = 0.0
                for month_name, month_short in MONTH_COLUMNS:
                    working_days = round(safe_float(course_attendance.get(month_name, 0)), 2)
                    student_present_days = round(safe_float(student_attendance.get(month_name, 0)), 2)
                    total_days += working_days
                    present_days += student_present_days
                    monthly_rows.append({
                        "month": month_name,
                        "month_short": month_short,
                        "working_days": working_days,
                        "present_days": student_present_days,
                        "absent_days": round(max(0.0, working_days - student_present_days), 2),
                        "percentage": round((student_present_days / working_days) * 100, 2) if working_days > 0 else 0,
                    })
                absent_days = round(max(0.0, total_days - present_days), 2)
                percentage = round((present_days / total_days) * 100, 2) if total_days > 0 else 0
            else:
                daily_rollup = build_attendance_from_daily_rows(cursor, course, section, stud_id, academic_year)
                monthly_rows = daily_rollup["months"]
                total_days = daily_rollup["total_days"]
                present_days = daily_rollup["present_days"]
                absent_days = daily_rollup["absent_days"]
                percentage = daily_rollup["percentage"]

                cursor.execute(
                    "SELECT * FROM stud_attendance_abscents WHERE Stud_ID = %s ORDER BY On_Date",
                    (stud_id,)
                )
                absent_rows = cursor.fetchall() or []
                for row in absent_rows:
                    raw_date = row.get("On_Date") or ""
                    parsed_date = parse_attendance_date(raw_date)
                    if not academic_year_matches_date(academic_year, parsed_date):
                        continue
                    month_key = parsed_date.strftime("%B %Y") if parsed_date else "Unknown Month"
                    formatted_date = parsed_date.strftime("%d %b %Y") if parsed_date else str(raw_date)
                    periods = summarize_absent_periods(row)
                    absent_entry = {
                        "date": formatted_date,
                        "raw_date": raw_date,
                        "month_group": month_key,
                        "periods": periods,
                        "period_count": len(periods),
                    }
                    absent_dates.append(absent_entry)

                    if month_key not in monthly_groups:
                        monthly_groups[month_key] = {
                            "month": month_key,
                            "absent_dates": 0,
                            "periods_missed": 0,
                            "dates": [],
                        }
                    monthly_groups[month_key]["absent_dates"] += 1
                    monthly_groups[month_key]["periods_missed"] += len(periods)
                    monthly_groups[month_key]["dates"].append(absent_entry)

            profile_data["attendance"] = {
                "entry_type": attendance_mode,
                "total_days": round(total_days, 2),
                "absent_days": absent_days,
                "present_days": round(present_days, 2),
                "percentage": percentage,
                "academic_year": academic_year,
                "months": monthly_rows,
                "monthly_groups": sorted(monthly_groups.values(), key=lambda item: month_group_sort_key(item.get("month", ""))),
                "absent_dates": absent_dates,
                "absent_date_count": len(absent_dates),
                "periods_missed_total": sum(item.get("period_count", 0) for item in absent_dates),
            }
            profile_data["data_status"]["attendance"] = "loaded"
        except Exception:
            traceback.print_exc()
            
        # 4. Exams/Marks
        try:
            cursor.execute("SELECT * FROM exams_marks WHERE Stud_ID = %s AND AcademicYear = %s", (stud_id, academic_year))
            marks = cursor.fetchall()
            
            for m_idx, m in enumerate(marks):
                exam_name = m.get('Exam', '')
                cursor.execute("SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course = %s AND AcademicYear = %s AND Exam = %s", (course, academic_year, exam_name))
                paper_def = cursor.fetchone()
                if paper_def:
                    m['MaxMarks'] = {
                        "p1": paper_def.get('Paper1_Max_Tot', 0), "p2": paper_def.get('Paper2_Max_Tot', 0), 
                        "p3": paper_def.get('Paper3_Max_Tot', 0), "p4": paper_def.get('Paper4_Max_Tot', 0),
                        "p5": paper_def.get('Paper5_Max_Tot', 0), "p6": paper_def.get('Paper6_Max_Tot', 0),
                        "p7": paper_def.get('Paper7_Max_Tot', 0), "p8": paper_def.get('Paper8_Max_Tot', 0),
                        "p9": paper_def.get('Paper9_Max_Tot', 0), "p10": paper_def.get('Paper10_Max_Tot', 0),
                        "p11": paper_def.get('Paper11_Max_Tot', 0), "p12": paper_def.get('Paper12_Max_Tot', 0)
                    }
                profile_data["marks"].append(m)
            profile_data["data_status"]["marks"] = "loaded"
        except Exception as e: print("Marks Error", e)

        # 5. Fees Structure & Transactions
        try:
            # Structures
            seat_type = str(personal_row.get("Seattype") or "")
            hostler_flag = 1 if str(personal_row.get("Hostler") or "").strip().lower() in {"1", "true", "yes", "y"} else 0
            cursor.execute(
                """
                SELECT s.*
                FROM fees_studentfeesstructure s
                WHERE s.Stud_ID = %s
                  AND s.AcademicYear = %s
                  AND EXISTS (
                      SELECT 1
                      FROM fees_feestructure fs
                      WHERE fs.Course = s.Course
                        AND fs.Type = s.Type
                        AND fs.AcademicYear = s.AcademicYear
                        AND COALESCE(fs.AddToDue, 0) = 1
                        AND (
                            COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                            OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND %s = 1)
                            OR TRIM(fs.StudSeatType) = %s
                        )
                  )
                """,
                (stud_id, academic_year, hostler_flag, seat_type),
            )
            fees_struct = cursor.fetchall()
            # Match Fee Payment: retain student overrides and include newly added
            # course dues even before a student-specific structure has been saved.
            cursor.execute(
                """
                SELECT Type, Amount, StudSeatType
                FROM fees_feestructure
                WHERE Course = %s AND AcademicYear = %s AND AddToDue = 1
                ORDER BY ID
                """,
                (personal_row.get("Course"), academic_year),
            )
            fees_struct = merge_profile_fee_structures(
                fees_struct, cursor.fetchall(), seat_type, hostler_flag
            )
            profile_data["fee_structures"] = fees_struct
            tot_expected = sum([safe_float(r.get("Amount")) for r in fees_struct])
            due_fee_types = [str(r.get("Type")) for r in fees_struct if r.get("Type")]
            
            # Transactions
            cursor.execute("SELECT * FROM fees_feestransactions WHERE Stud_ID = %s AND AcademicYear = %s ORDER BY On_Date DESC", (stud_id, academic_year))
            fees_trans = cursor.fetchall()
            profile_data["fee_transactions"] = fees_trans
            tot_paid = sum([safe_float(r.get("Amount_Paid")) for r in fees_trans if str(r.get("Type")) in due_fee_types])
            
            # Concessions
            cursor.execute(f"SELECT * FROM fee_consessions WHERE Stud_ID = %s AND AcademicYear = %s AND {active_concession_sql()}", (stud_id, academic_year))
            consessions = cursor.fetchall()
            tot_conc = sum([safe_float(r.get("Amount", 0)) for r in consessions if str(r.get("Feetype")) in due_fee_types])
            
            profile_data["fees_summary"] = {
                "total_expected": tot_expected,
                "total_paid": tot_paid,
                "total_concession": tot_conc,
                "balance": tot_expected - (tot_paid + tot_conc)
            }
            profile_data["data_status"]["fees"] = "loaded"
            profile_data["fee_concessions"] = consessions
        except Exception:
            traceback.print_exc()
        
        # 6. Complaints
        try:
            cursor.execute("SELECT * FROM complaints WHERE Stud_id = %s", (stud_id,))
            profile_data["complaints"] = cursor.fetchall()
            profile_data["data_status"]["complaints"] = "loaded"
        except Exception:
            traceback.print_exc()

        # 7. Parent communication, notes, and support history
        try:
            parent_contacts = []

            cursor.execute(
                """
                SELECT
                    m.parent_username,
                    COALESCE(d.first_name, '') AS first_name,
                    COALESCE(d.middle_name, '') AS middle_name,
                    COALESCE(d.last_name, '') AS last_name,
                    COALESCE(d.email, '') AS email,
                    COALESCE(d.mobile1, '') AS mobile1,
                    COALESCE(d.mobile2, '') AS mobile2,
                    COALESCE(d.address, '') AS address
                FROM parent_student_map m
                LEFT JOIN parent_details d ON d.username = m.parent_username
                WHERE m.stud_id = %s
                ORDER BY d.first_name, m.parent_username
                """,
                (stud_id,),
            )
            parent_contacts = cursor.fetchall() or []
            parent_usernames = [row.get("parent_username") for row in parent_contacts if row.get("parent_username")]

            parent_notifications = []
            if parent_usernames:
                placeholders = ",".join(["%s"] * len(parent_usernames))
                cursor.execute(
                    f"""
                    SELECT id, message, recipient_type, recipient_value,
                           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
                           DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
                    FROM parent_notifications
                    WHERE is_active = 1
                      AND (
                            (recipient_type = 'by_student' AND recipient_value = %s)
                            OR recipient_type IN ('all_parents', 'all')
                            OR (recipient_type IN ('by_username', 'parent_username') AND recipient_value IN ({placeholders}))
                          )
                    ORDER BY created_at DESC
                    LIMIT 12
                    """,
                    tuple([stud_id] + parent_usernames),
                )
            else:
                cursor.execute(
                    """
                    SELECT id, message, recipient_type, recipient_value,
                           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
                           DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
                    FROM parent_notifications
                    WHERE is_active = 1
                      AND (
                            (recipient_type = 'by_student' AND recipient_value = %s)
                            OR recipient_type IN ('all_parents', 'all')
                          )
                    ORDER BY created_at DESC
                    LIMIT 12
                    """,
                    (stud_id,),
                )
            parent_notifications = cursor.fetchall() or []

            cursor.execute(
                """
                SELECT id, message, target_type, target_value, parent_username, stud_id,
                       DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
                       DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
                FROM school_notifications
                WHERE is_active = 1
                  AND (
                        stud_id = %s
                        OR (target_type = 'student' AND target_value = %s)
                        OR (target_type = 'section' AND target_value IN (%s, %s))
                        OR (target_type = 'class' AND target_value = %s)
                        OR target_type = 'all'
                      )
                ORDER BY created_at DESC
                LIMIT 12
                """,
                (stud_id, stud_id, section, f"{course}-{section}", course),
            )
            school_notifications = cursor.fetchall() or []

            queue_messages = []
            if table_exists(cursor, "mega_communication_queue"):
                cursor.execute(
                    """
                    SELECT id, batch_id, campaign_type, audience, channel, subject, rendered_message,
                           recipient_name, recipient_role, parent_username, mobile_number, email,
                           status, error_message, info_note,
                           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
                           DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at,
                           DATE_FORMAT(sent_at, '%Y-%m-%d %H:%i') AS sent_at
                    FROM mega_communication_queue
                    WHERE stud_id = %s
                    ORDER BY COALESCE(sent_at, updated_at, created_at) DESC
                    LIMIT 15
                    """,
                    (stud_id,),
                )
                queue_messages = cursor.fetchall() or []

            grievances = []
            if table_exists(cursor, "grievance_tickets"):
                cursor.execute(
                    """
                    SELECT id, parent_username, complainant_name, complainant_type, category,
                           priority, title, description, assigned_to, status, source_channel, resolution_notes,
                           DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date,
                           DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up_date,
                           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
                           DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at,
                           DATE_FORMAT(resolved_at, '%Y-%m-%d %H:%i') AS resolved_at
                    FROM grievance_tickets
                    WHERE stud_id = %s
                    ORDER BY CASE WHEN status = 'resolved' THEN 1 ELSE 0 END, updated_at DESC, id DESC
                    LIMIT 12
                    """,
                    (stud_id,),
                )
                grievances = cursor.fetchall() or []

            profile_data["parent_engagement"] = {
                "contacts": parent_contacts,
                "parent_notifications": parent_notifications,
                "school_notifications": school_notifications,
                "queue_messages": queue_messages,
                "grievances": grievances,
                "support_records": [],
            }
            profile_data["data_status"]["parent_engagement"] = "loaded"
        except Exception:
            traceback.print_exc()
        
        # Support history is independent of legacy parent-contact / notification tables.
        try:
            if user.get("role") == "admin" and table_exists(cursor, "student_support_records"):
                from StudentSupportRouter import read_support_records
                profile_data["parent_engagement"]["support_records"] = read_support_records(cursor, stud_id=stud_id, scope="history")
        except Exception:
            traceback.print_exc()

        return {"status": "success", "data": profile_data}
        
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()
