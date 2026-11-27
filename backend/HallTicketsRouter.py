from datetime import datetime
import base64
import json
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

import database
from AuthRouter import get_current_parent, get_current_user, require_roles

router = APIRouter(prefix="/api/halltickets", tags=["Hall Tickets"])


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return default


def _normalize_text(value: Any) -> str:
    return str(value or "").strip()


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^A-Z0-9]+", "-", _normalize_text(value).upper())
    return cleaned.strip("-") or "HT"


def _student_photo_source_sql(cursor) -> str:
    cursor.execute("SHOW TABLES")
    tables: List[str] = []
    for row in cursor.fetchall() or []:
        table_name = next(iter(row.values())) if isinstance(row, dict) else row[0]
        if str(table_name).lower() == "studentimages" and table_name not in tables:
            tables.append(table_name)

    ordered_tables = sorted(tables, key=lambda name: 0 if name == "studentimages" else 1) or ["studentimages"]
    if len(ordered_tables) == 1:
        table_name = ordered_tables[0].replace("`", "")
        return f"""
            SELECT Stud_ID, Photo
            FROM `{table_name}`
            WHERE Photo IS NOT NULL
              AND (Relation IS NULL OR Relation IN ('Self', 'Student', ''))
        """

    union_parts = []
    for priority, table_name in enumerate(ordered_tables):
        safe_table_name = table_name.replace("`", "")
        union_parts.append(f"""
            SELECT Stud_ID, Photo, id, {priority} AS source_priority
            FROM `{safe_table_name}`
            WHERE Photo IS NOT NULL
              AND (Relation IS NULL OR Relation IN ('Self', 'Student', ''))
        """)
    union_sql = " UNION ALL ".join(union_parts)
    return f"""
        SELECT Stud_ID, Photo
        FROM (
            SELECT photo_pool.*,
                   ROW_NUMBER() OVER (PARTITION BY Stud_ID ORDER BY source_priority ASC, id DESC) AS photo_rank
            FROM ({union_sql}) photo_pool
        ) ranked_photos
        WHERE photo_rank = 1
    """


def _first_student_photo_join(student_alias: str, photo_source_sql: str) -> str:
    return f"""
        LEFT JOIN ({photo_source_sql}) si ON si.Stud_ID = {student_alias}
    """


def _ensure_hall_ticket_tables(connection) -> None:
    cursor = connection.cursor(buffered=True)
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hall_ticket_batches (
                id INT AUTO_INCREMENT PRIMARY KEY,
                batch_code VARCHAR(80) NOT NULL UNIQUE,
                exam_name VARCHAR(120) NOT NULL,
                academic_year VARCHAR(45) NOT NULL,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) DEFAULT NULL,
                exam_date VARCHAR(45) DEFAULT NULL,
                exam_time VARCHAR(45) DEFAULT NULL,
                exam_center VARCHAR(255) DEFAULT NULL,
                hall_ticket_prefix VARCHAR(45) DEFAULT 'HT',
                instructions_json MEDIUMTEXT,
                subjects_json MEDIUMTEXT,
                generated_by VARCHAR(50) DEFAULT NULL,
                generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                status VARCHAR(20) DEFAULT 'generated',
                KEY idx_hall_ticket_batch_exam (exam_name, academic_year),
                KEY idx_hall_ticket_batch_course (course, section)
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hall_ticket_records (
                id INT AUTO_INCREMENT PRIMARY KEY,
                batch_id INT NOT NULL,
                stud_id VARCHAR(50) NOT NULL,
                stud_name VARCHAR(255) DEFAULT NULL,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) DEFAULT NULL,
                hall_ticket_no VARCHAR(80) NOT NULL UNIQUE,
                seat_no VARCHAR(45) DEFAULT NULL,
                roll_no VARCHAR(45) DEFAULT NULL,
                father_name VARCHAR(255) DEFAULT NULL,
                dob VARCHAR(45) DEFAULT NULL,
                gender VARCHAR(45) DEFAULT NULL,
                exam_name VARCHAR(120) NOT NULL,
                academic_year VARCHAR(45) NOT NULL,
                exam_date VARCHAR(45) DEFAULT NULL,
                exam_time VARCHAR(45) DEFAULT NULL,
                exam_center VARCHAR(255) DEFAULT NULL,
                instructions_json MEDIUMTEXT,
                subjects_json MEDIUMTEXT,
                photo_blob LONGBLOB,
                generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_batch_student (batch_id, stud_id),
                KEY idx_ticket_student (stud_id),
                KEY idx_ticket_exam (exam_name, academic_year),
                CONSTRAINT fk_ticket_batch FOREIGN KEY (batch_id) REFERENCES hall_ticket_batches(id) ON DELETE CASCADE
            )
            """
        )
        for table_name in ("hall_ticket_batches", "hall_ticket_records"):
            cursor.execute(f"SHOW COLUMNS FROM {table_name} LIKE 'subjects_json'")
            if not cursor.fetchone():
                cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN subjects_json MEDIUMTEXT AFTER instructions_json")
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def _get_current_academic_year(cursor) -> str:
    try:
        cached = database.get_cached_setup_data()
        if cached.get("academic_year"):
            return str(cached.get("academic_year") or "")
    except Exception:
        pass
    for table_name, column_name in (("academicyear", "AcademicYear"), ("academicyears", "AcademicYears")):
        try:
            cursor.execute(f"SELECT {column_name} AS academic_year FROM {table_name} LIMIT 1")
            row = cursor.fetchone() or {}
            if isinstance(row, dict) and row.get("academic_year"):
                return str(row["academic_year"])
        except Exception:
            continue
    return ""


def _get_academic_years(cursor) -> List[str]:
    try:
        cached = database.get_cached_setup_data()
        years = cached.get("academic_years") or []
        if years:
            return [str(year) for year in years]
    except Exception:
        pass
    years: List[str] = []
    for table_name, column_name in (("academicyear", "AcademicYear"), ("academicyears", "AcademicYears")):
        try:
            cursor.execute(f"SELECT {column_name} AS academic_year FROM {table_name} ORDER BY {column_name} DESC")
            for row in cursor.fetchall() or []:
                year = str(row.get("academic_year") or "").strip()
                if year and year not in years:
                    years.append(year)
        except Exception:
            continue
    return years


def _get_courses(cursor) -> List[str]:
    try:
        cached = database.get_cached_setup_data()
        courses = cached.get("courses") or []
        if courses:
            return [str(course) for course in courses]
    except Exception:
        pass
    try:
        cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        return [str(row.get("Course") or "").strip() for row in cursor.fetchall() or [] if str(row.get("Course") or "").strip()]
    except Exception:
        return []


def _get_sections(cursor, course: str) -> List[str]:
    if not course:
        return []
    try:
        cached = database.get_cached_setup_data()
        sections_by_course = cached.get("sections_by_course") or {}
        sections = sections_by_course.get(course, [])
        if sections:
            return [str(section) for section in sections]
    except Exception:
        pass
    try:
        cursor.execute(
            "SELECT DISTINCT Section FROM primarydata_sections WHERE Course = %s ORDER BY Section",
            (course,),
        )
        return [str(row.get("Section") or "").strip() for row in cursor.fetchall() or [] if str(row.get("Section") or "").strip()]
    except Exception:
        return []


def _get_exams(cursor, course: str, academic_year: str) -> List[Dict[str, Any]]:
    try:
        cursor.execute(
            """
            SELECT ID, Course, AcademicYear, Exam
            FROM Exams_PD_Exams_List
            WHERE Course = %s AND AcademicYear = %s
            ORDER BY Exam
            """,
            (course, academic_year),
        )
        return cursor.fetchall() or []
    except Exception:
        return []


def _get_exam_papers(cursor, course: str, exam: str, academic_year: str) -> List[Dict[str, Any]]:
    try:
        cursor.execute(
            """
            SELECT *
            FROM Exams_PD_PaperNamesAndMaxPassMarks
            WHERE Course = %s AND Exam = %s AND AcademicYear = %s
            LIMIT 1
            """,
            (course, exam, academic_year),
        )
        row = cursor.fetchone() or {}
    except Exception:
        row = {}

    papers: List[Dict[str, Any]] = []
    for i in range(1, 13):
        paper_name = str(row.get(f"Paper{i}") or "").strip()
        max_mark = row.get(f"MaxMark{i}")
        pass_mark = row.get(f"PassMark{i}")
        if not paper_name and max_mark in (None, "", 0) and pass_mark in (None, "", 0):
            continue
        papers.append(
            {
                "index": i,
                "paper": paper_name or f"Paper {i}",
                "max_mark": max_mark,
                "pass_mark": pass_mark,
                "timing": "",
            }
        )
    return papers


def _serialize_school_profile(cursor) -> Dict[str, Any]:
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
        "has_logo": bool(logo_bytes),
        "logo_base64": base64.b64encode(logo_bytes).decode("ascii") if logo_bytes else "",
    }


def _student_assignment_exists(cursor, parent_username: str, stud_id: str) -> bool:
    cursor.execute(
        "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
        (parent_username, stud_id),
    )
    return cursor.fetchone() is not None


def _fetch_student_rows(cursor, course: str, section: Optional[str], student_ids: Optional[List[str]]) -> List[Dict[str, Any]]:
    photo_source_sql = _student_photo_source_sql(cursor)
    query = """
        SELECT s.*, si.Photo AS StudentPhoto
        FROM studfulldetails s
        {photo_join}
        WHERE s.Course = %s AND COALESCE(s.Deactive, 0) = 0
    """.format(photo_join=_first_student_photo_join("s.Stud_ID", photo_source_sql))
    params: List[Any] = [course]
    if section:
        query += " AND s.Section = %s"
        params.append(section)
    if student_ids:
        placeholders = ", ".join(["%s"] * len(student_ids))
        query += f" AND s.Stud_ID IN ({placeholders})"
        params.extend(student_ids)
    query += " ORDER BY s.Stud_Name, s.Stud_ID"
    cursor.execute(query, tuple(params))
    return cursor.fetchall() or []


def _image_to_base64(value: Any) -> str:
    if not value:
        return ""
    try:
        raw = bytes(value)
        return f"data:image/jpeg;base64,{base64.b64encode(raw).decode('ascii')}"
    except Exception:
        return ""


def _build_ticket_number(prefix: str, exam: str, academic_year: str, seat_no: str, stud_id: str, batch_id: Optional[int] = None) -> str:
    exam_code = _slugify(exam)[:18]
    year_code = _slugify(academic_year).replace("-", "")[:12]
    batch_code = f"B{batch_id}" if batch_id else ""
    student_code = re.sub(r"[^A-Z0-9]", "", str(stud_id).upper())[-6:]
    return "-".join(part for part in [prefix or "HT", exam_code, year_code, batch_code, seat_no, student_code] if part)


def _json_list(value: Any) -> List[Any]:
    try:
        parsed = json.loads(value or "[]")
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _serialize_batch(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": row.get("id"),
        "batch_code": row.get("batch_code"),
        "exam_name": row.get("exam_name"),
        "academic_year": row.get("academic_year"),
        "course": row.get("course"),
        "section": row.get("section"),
        "exam_date": row.get("exam_date"),
        "exam_time": row.get("exam_time"),
        "exam_center": row.get("exam_center"),
        "hall_ticket_prefix": row.get("hall_ticket_prefix"),
        "instructions": _json_list(row.get("instructions_json")),
        "subjects": _json_list(row.get("subjects_json")),
        "generated_by": row.get("generated_by"),
        "generated_at": row.get("generated_at"),
        "updated_at": row.get("updated_at"),
        "status": row.get("status"),
    }


def _serialize_ticket(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": row.get("id"),
        "batch_id": row.get("batch_id"),
        "stud_id": row.get("stud_id"),
        "stud_name": row.get("stud_name"),
        "course": row.get("course"),
        "section": row.get("section"),
        "hall_ticket_no": row.get("hall_ticket_no"),
        "seat_no": row.get("seat_no"),
        "roll_no": row.get("roll_no"),
        "father_name": row.get("father_name"),
        "dob": row.get("dob"),
        "gender": row.get("gender"),
        "exam_name": row.get("exam_name"),
        "academic_year": row.get("academic_year"),
        "exam_date": row.get("exam_date"),
        "exam_time": row.get("exam_time"),
        "exam_center": row.get("exam_center"),
        "instructions": _json_list(row.get("instructions_json")),
        "subjects": _json_list(row.get("subjects_json")),
        "generated_at": row.get("generated_at"),
        "updated_at": row.get("updated_at"),
        "photo_base64": _image_to_base64(row.get("StudentPhoto") or row.get("photo_blob")),
    }


class HallTicketGeneratePayload(BaseModel):
    exam_name: str = Field(min_length=1)
    academic_year: str = Field(min_length=1)
    course: str = Field(min_length=1)
    section: Optional[str] = None
    exam_date: Optional[str] = None
    exam_time: Optional[str] = None
    exam_center: Optional[str] = None
    hall_ticket_prefix: str = Field(default="HT", min_length=1, max_length=20)
    seat_start: int = Field(default=1, ge=1, le=9999)
    instructions: List[str] = Field(default_factory=list)
    subjects: List[Dict[str, Any]] = Field(default_factory=list)
    student_ids: Optional[List[str]] = None
    overwrite_existing: bool = False


@router.get("/meta")
def get_meta(course: str = Query(default=""), academic_year: str = Query(default=""), user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_legacy_exam_tables(conn)
        cursor = conn.cursor(dictionary=True)
        course_list = _get_courses(cursor)
        current_year = _get_current_academic_year(cursor)
        resolved_course = course or (course_list[0] if course_list else "")
        resolved_year = academic_year or current_year
        return {
            "status": "success",
            "courses": course_list,
            "sections": _get_sections(cursor, resolved_course) if resolved_course else [],
            "academic_years": _get_academic_years(cursor),
            "current_academic_year": current_year,
            "exams": _get_exams(cursor, resolved_course, resolved_year) if resolved_course and resolved_year else [],
            "school_profile": _serialize_school_profile(cursor),
        }
    finally:
        conn.close()


@router.get("/courses")
def get_courses(user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        return {"status": "success", "courses": _get_courses(cursor), "academic_years": _get_academic_years(cursor)}
    finally:
        conn.close()


@router.get("/sections")
def get_sections(course: str = Query(...), user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        return {"status": "success", "sections": _get_sections(cursor, course)}
    finally:
        conn.close()


@router.get("/exams")
def get_exams(course: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        current_year = academic_year or _get_current_academic_year(cursor)
        return {
            "status": "success",
            "academic_year": current_year,
            "exams": _get_exams(cursor, course, current_year),
            "papers": [
                {
                    "exam": exam_row.get("Exam"),
                    "papers": _get_exam_papers(cursor, course, exam_row.get("Exam"), current_year),
                }
                for exam_row in _get_exams(cursor, course, current_year)
            ],
        }
    finally:
        conn.close()


@router.get("/students")
def get_students(
    course: str = Query(...),
    section: Optional[str] = Query(default=None),
    student_ids: Optional[str] = Query(default=None),
    exam_name: Optional[str] = Query(default=None),
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "examsmanager")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        ids_list = [item.strip() for item in student_ids.split(",")] if student_ids else None
        students = _fetch_student_rows(cursor, course, section, ids_list)
        issued = {}
        if exam_name and academic_year:
            cursor.execute("SELECT stud_id, hall_ticket_no FROM hall_ticket_records WHERE course = %s AND exam_name = %s AND academic_year = %s ORDER BY id", (course, exam_name, academic_year))
            issued = {str(row["stud_id"]): row["hall_ticket_no"] for row in cursor.fetchall() or []}
        return {
            "status": "success",
            "students": [
                {
                    "Stud_ID": row.get("Stud_ID"),
                    "existing_ticket_no": issued.get(str(row.get("Stud_ID"))),
                    "Stud_Name": row.get("Stud_Name"),
                    "Course": row.get("Course"),
                    "Section": row.get("Section"),
                    "Father_Name": row.get("Father_Name"),
                    "DOB": row.get("DOB"),
                    "Gender": row.get("Sex") or row.get("Gender"),
                    "photo_base64": _image_to_base64(row.get("StudentPhoto")),
                }
                for row in students
            ],
        }
    finally:
        conn.close()


@router.post("/generate")
def generate_hall_tickets(
    payload: HallTicketGeneratePayload,
    user: dict = Depends(require_roles("admin", "examsmanager")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT 1
            FROM Exams_PD_Exams_List
            WHERE Course = %s AND Exam = %s AND AcademicYear = %s
            LIMIT 1 FOR UPDATE
            """,
            (payload.course, payload.exam_name, payload.academic_year),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Exam not found for this course and academic year")

        if payload.student_ids is not None and not payload.student_ids:
            raise HTTPException(status_code=422, detail="Select at least one student")
        ids_list = payload.student_ids or None
        students = _fetch_student_rows(cursor, payload.course, payload.section, ids_list)
        if not students:
            raise HTTPException(status_code=404, detail="No students found for the selected course/section")

        # Serialize generation per exam. Keep historical batches immutable and skip
        # previously issued students unless regeneration was explicitly requested.
        requested_ids = set(payload.student_ids or [])
        found_ids = {str(student.get("Stud_ID")) for student in students}
        if requested_ids - found_ids:
            raise HTTPException(status_code=422, detail="Unknown or ineligible student IDs: " + ", ".join(sorted(requested_ids - found_ids)))
        cursor.execute(
            "SELECT stud_id, seat_no FROM hall_ticket_records WHERE course = %s AND exam_name = %s AND academic_year = %s FOR UPDATE",
            (payload.course, payload.exam_name, payload.academic_year),
        )
        existing = cursor.fetchall() or []
        issued_ids = {str(row["stud_id"]) for row in existing}
        skipped_count = 0
        if not payload.overwrite_existing:
            pending = [student for student in students if str(student.get("Stud_ID")) not in issued_ids]
            skipped_count = len(students) - len(pending)
            students = pending
            if not students:
                raise HTTPException(status_code=409, detail="All selected students already have tickets. Load a saved batch or explicitly enable regeneration.")
        seat_start = max(payload.seat_start, max((_safe_int(row.get("seat_no")) for row in existing), default=0) + 1)

        subject_schedule = [
            {
                "index": _safe_int(item.get("index"), index + 1),
                "subject": _normalize_text(item.get("subject") or item.get("paper")),
                "date": _normalize_text(item.get("date")),
                "timing": _normalize_text(item.get("timing")),
                "time_from": _normalize_text(item.get("time_from") or item.get("timeFrom")),
                "time_to": _normalize_text(item.get("time_to") or item.get("timeTo")),
            }
            for index, item in enumerate(payload.subjects or [])
            if _normalize_text(item.get("subject") or item.get("paper"))
        ]
        if not subject_schedule:
            subject_schedule = [
                {
                    "index": item.get("index"),
                    "subject": item.get("paper"),
                    "date": _normalize_text(payload.exam_date),
                    "timing": _normalize_text(payload.exam_time),
                    "time_from": "",
                    "time_to": "",
                }
                for item in _get_exam_papers(cursor, payload.course, payload.exam_name, payload.academic_year)
                if _normalize_text(item.get("paper"))
            ]
        if not subject_schedule:
            raise HTTPException(status_code=422, detail="No examination subjects configured")
        seen_subjects = set()
        for subject in subject_schedule:
            name = subject["subject"].casefold()
            if name in seen_subjects:
                raise HTTPException(status_code=422, detail="Duplicate subject: " + subject["subject"])
            seen_subjects.add(name)
            try:
                datetime.strptime(subject["date"], "%Y-%m-%d")
                if subject["timing"] and not subject["time_from"] and not subject["time_to"]:
                    continue  # Preserve the legacy free-text timing payload.
                start = datetime.strptime(subject["time_from"], "%H:%M")
                end = datetime.strptime(subject["time_to"], "%H:%M")
                if end <= start:
                    raise ValueError("End must follow start")
            except (ValueError, TypeError):
                raise HTTPException(status_code=422, detail="Complete a valid date and start/end time for " + subject["subject"])
        subjects_json = json.dumps(subject_schedule)
        instructions_json = json.dumps(payload.instructions or [])

        batch_code = f"HTB-{_slugify(payload.course)}-{_slugify(payload.exam_name)}-{datetime.utcnow().strftime('%Y%m%d%H%M%S%f')}"
        cursor.execute(
            """
            INSERT INTO hall_ticket_batches
            (batch_code, exam_name, academic_year, course, section, exam_date, exam_time, exam_center, hall_ticket_prefix, instructions_json, subjects_json, generated_by, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'generated')
            """,
            (
                batch_code,
                payload.exam_name,
                payload.academic_year,
                payload.course,
                payload.section,
                payload.exam_date,
                payload.exam_time,
                payload.exam_center,
                payload.hall_ticket_prefix.strip().upper(),
                instructions_json,
                subjects_json,
                user.get("username"),
            ),
        )
        batch_id = cursor.lastrowid

        ticket_rows = []
        for index, student in enumerate(students, start=seat_start):
            seat_no = f"{index:03d}"
            hall_ticket_no = _build_ticket_number(
                payload.hall_ticket_prefix.strip().upper(),
                payload.exam_name,
                payload.academic_year,
                seat_no,
                str(student.get("Stud_ID") or ""),
                batch_id,
            )
            ticket_rows.append(
                (
                    batch_id,
                    student.get("Stud_ID"),
                    student.get("Stud_Name"),
                    student.get("Course"),
                    student.get("Section"),
                    hall_ticket_no,
                    seat_no,
                    student.get("Stud_ID"),
                    student.get("Father_Name"),
                    student.get("DOB"),
                    student.get("Sex") or student.get("Gender"),
                    payload.exam_name,
                    payload.academic_year,
                    payload.exam_date,
                    payload.exam_time,
                    payload.exam_center,
                    instructions_json,
                    subjects_json,
                    student.get("StudentPhoto"),
                )
            )


        cursor.executemany(
            """
            INSERT INTO hall_ticket_records
            (batch_id, stud_id, stud_name, course, section, hall_ticket_no, seat_no, roll_no, father_name, dob, gender,
             exam_name, academic_year, exam_date, exam_time, exam_center, instructions_json, subjects_json, photo_blob)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                stud_name = VALUES(stud_name),
                course = VALUES(course),
                section = VALUES(section),
                hall_ticket_no = VALUES(hall_ticket_no),
                seat_no = VALUES(seat_no),
                roll_no = VALUES(roll_no),
                father_name = VALUES(father_name),
                dob = VALUES(dob),
                gender = VALUES(gender),
                exam_date = VALUES(exam_date),
                exam_time = VALUES(exam_time),
                exam_center = VALUES(exam_center),
                instructions_json = VALUES(instructions_json),
                subjects_json = VALUES(subjects_json),
                photo_blob = VALUES(photo_blob),
                updated_at = CURRENT_TIMESTAMP
            """,
            ticket_rows,
        )
        conn.commit()

        cursor.execute("SELECT * FROM hall_ticket_batches WHERE id = %s LIMIT 1", (batch_id,))
        batch_row = cursor.fetchone() or {}
        photo_source_sql = _student_photo_source_sql(cursor)
        cursor.execute(
            """
            SELECT r.*, si.Photo AS StudentPhoto
            FROM hall_ticket_records r
            {photo_join}
            WHERE r.batch_id = %s
            ORDER BY r.seat_no, r.stud_name
            """.format(photo_join=_first_student_photo_join("r.stud_id", photo_source_sql)),
            (batch_id,),
        )
        tickets = cursor.fetchall() or []

        return {
            "status": "success",
            "message": "Hall tickets generated successfully",
            "batch": _serialize_batch(batch_row),
            "tickets": [_serialize_ticket(row) for row in tickets],
            "count": len(tickets),
            "skipped_count": skipped_count,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/batches")
def list_batches(
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    academic_year: Optional[str] = Query(default=None),
    exam_name: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "examsmanager")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        conditions = []
        params: List[Any] = []
        if course:
            conditions.append("b.course = %s")
            params.append(course)
        if section:
            conditions.append("(b.section = %s OR b.section IS NULL)")
            params.append(section)
        if academic_year:
            conditions.append("b.academic_year = %s")
            params.append(academic_year)
        if exam_name:
            conditions.append("b.exam_name = %s")
            params.append(exam_name)
        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        cursor.execute(
            f"""
            SELECT b.id, b.batch_code, b.exam_name, b.academic_year, b.course, b.section,
                   b.exam_date, b.exam_time, b.exam_center, b.hall_ticket_prefix,
                   b.instructions_json, b.subjects_json, b.generated_by, b.generated_at, b.updated_at, b.status,
                   COUNT(r.id) AS ticket_count
            FROM hall_ticket_batches b
            LEFT JOIN hall_ticket_records r ON b.id = r.batch_id
            {where_clause}
            GROUP BY b.id, b.batch_code, b.exam_name, b.academic_year, b.course, b.section,
                     b.exam_date, b.exam_time, b.exam_center, b.hall_ticket_prefix,
                     b.instructions_json, b.subjects_json, b.generated_by, b.generated_at, b.updated_at, b.status
            ORDER BY b.generated_at DESC
            """,
            tuple(params),
        )
        rows = cursor.fetchall() or []
        return {
            "status": "success",
            "batches": [
                {**_serialize_batch(row), "ticket_count": _safe_int(row.get("ticket_count"))}
                for row in rows
            ],
        }
    finally:
        conn.close()


@router.get("/batches/{batch_id}")
def get_batch(batch_id: int, user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM hall_ticket_batches WHERE id = %s LIMIT 1", (batch_id,))
        batch = cursor.fetchone()
        if not batch:
            raise HTTPException(status_code=404, detail="Batch not found")
        photo_source_sql = _student_photo_source_sql(cursor)
        cursor.execute(
            """
            SELECT r.*, si.Photo AS StudentPhoto
            FROM hall_ticket_records r
            {photo_join}
            WHERE r.batch_id = %s
            ORDER BY r.seat_no, r.stud_name
            """.format(photo_join=_first_student_photo_join("r.stud_id", photo_source_sql)),
            (batch_id,),
        )
        tickets = cursor.fetchall() or []
        return {"status": "success", "batch": _serialize_batch(batch), "tickets": [_serialize_ticket(row) for row in tickets]}
    finally:
        conn.close()


@router.get("/batches/{batch_id}/tickets")
def get_batch_tickets(batch_id: int, user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        photo_source_sql = _student_photo_source_sql(cursor)
        cursor.execute(
            """
            SELECT r.*, si.Photo AS StudentPhoto
            FROM hall_ticket_records r
            {photo_join}
            WHERE r.batch_id = %s
            ORDER BY r.seat_no, r.stud_name
            """.format(photo_join=_first_student_photo_join("r.stud_id", photo_source_sql)),
            (batch_id,),
        )
        tickets = cursor.fetchall() or []
        return {"status": "success", "tickets": [_serialize_ticket(row) for row in tickets]}
    finally:
        conn.close()


@router.get("/batches/{batch_id}/tickets/{stud_id}")
def get_ticket(batch_id: int, stud_id: str, user: dict = Depends(require_roles("admin", "examsmanager"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        photo_source_sql = _student_photo_source_sql(cursor)
        cursor.execute(
            """
            SELECT r.*, si.Photo AS StudentPhoto
            FROM hall_ticket_records r
            {photo_join}
            WHERE r.batch_id = %s AND r.stud_id = %s
            LIMIT 1
            """.format(photo_join=_first_student_photo_join("r.stud_id", photo_source_sql)),
            (batch_id, stud_id),
        )
        ticket = cursor.fetchone()
        if not ticket:
            raise HTTPException(status_code=404, detail="Hall ticket not found")
        cursor.execute("SELECT * FROM hall_ticket_batches WHERE id = %s LIMIT 1", (batch_id,))
        batch = cursor.fetchone() or {}
        return {"status": "success", "batch": _serialize_batch(batch), "ticket": _serialize_ticket(ticket)}
    finally:
        conn.close()


@router.get("/students/{stud_id}/ticket")
def get_latest_ticket_for_student(
    stud_id: str,
    exam_name: str = Query(...),
    academic_year: str = Query(...),
    user: dict = Depends(require_roles("admin", "examsmanager")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        photo_source_sql = _student_photo_source_sql(cursor)
        cursor.execute(
            """
            SELECT r.*, b.batch_code, si.Photo AS StudentPhoto
            FROM hall_ticket_records r
            JOIN hall_ticket_batches b ON b.id = r.batch_id
            {photo_join}
            WHERE r.stud_id = %s AND r.exam_name = %s AND r.academic_year = %s
            ORDER BY r.generated_at DESC
            LIMIT 1
            """.format(photo_join=_first_student_photo_join("r.stud_id", photo_source_sql)),
            (stud_id, exam_name, academic_year),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Hall ticket not found")
        return {"status": "success", "ticket": _serialize_ticket(row)}
    finally:
        conn.close()


@router.get("/parent/students/{stud_id}/ticket")
def get_parent_ticket(
    stud_id: str,
    response: Response,
    exam_name: str = Query(...),
    academic_year: str = Query(...),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_hall_ticket_tables(conn)
        cursor = conn.cursor(dictionary=True)
        if not _student_assignment_exists(cursor, user["username"], stud_id):
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")
        photo_source_sql = _student_photo_source_sql(cursor)
        cursor.execute(
            """
            SELECT r.*, b.batch_code, si.Photo AS StudentPhoto
            FROM hall_ticket_records r
            JOIN hall_ticket_batches b ON b.id = r.batch_id
            {photo_join}
            WHERE r.stud_id = %s AND r.exam_name = %s AND r.academic_year = %s
            ORDER BY r.generated_at DESC
            LIMIT 1
            """.format(photo_join=_first_student_photo_join("r.stud_id", photo_source_sql)),
            (stud_id, exam_name, academic_year),
        )
        ticket = cursor.fetchone()
        if not ticket:
            raise HTTPException(status_code=404, detail="Hall ticket not found")

        cursor.execute("SELECT * FROM studfulldetails WHERE Stud_ID = %s LIMIT 1", (stud_id,))
        student = cursor.fetchone() or {}
        response.headers["Cache-Control"] = "private, no-store"
        return {
            "status": "success",
            "school_profile": _serialize_school_profile(cursor),
            "student": student,
            "ticket": _serialize_ticket(ticket),
        }
    finally:
        conn.close()
