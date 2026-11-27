from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from urllib.parse import quote
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
import json
import base64
import binascii
import calendar
from datetime import date, timedelta
from uuid import uuid4
import database
from AuthRouter import require_roles, get_current_parent
from homework_reminders import ensure_reminder_tables, get_settings as reminder_settings, validate_settings

router = APIRouter(prefix="/api/assignment-tracker", tags=["Assignment Tracker"])

ALLOWED_STATUSES = {"assigned", "pending", "processing", "completed", "reviewed", "on_hold", "submitted", "needs_correction"}


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


class ClassTarget(BaseModel):
    course: str = Field(min_length=1, max_length=45)
    section: str = Field(min_length=1, max_length=45)


class CreateAssignmentPayload(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    course: str = Field(..., min_length=1, max_length=45)
    section: str = Field(..., min_length=1, max_length=45)
    subject_name: Optional[str] = Field(default=None, max_length=100)
    description: Optional[str] = None
    assignment_date: Optional[str] = Field(default=None, max_length=20)
    due_date: Optional[str] = Field(default=None, max_length=20)
    work_type: Optional[str] = Field(default="homework", max_length=50)
    homework_text: Optional[str] = None
    classwork_text: Optional[str] = None
    teaching_plan: Optional[str] = Field(default=None, max_length=8000)
    student_notes: Optional[str] = None
    status: str = Field(default="assigned", max_length=20)
    student_ids: Optional[List[str]] = None
    attachments: Optional[List[Dict[str, Any]]] = None
    targets: List[ClassTarget] = Field(default_factory=list, max_length=30)
    period: str = "daily"
    repeat: str = "none"
    repeat_until: Optional[str] = None
    goal_id: Optional[int] = None


class UpdateAssignmentStudentPayload(BaseModel):
    status: str = Field(..., min_length=1, max_length=20)
    remarks: Optional[str] = None
    goal_progress: Optional[int] = Field(default=None, ge=0, le=100)


class ParentAssignmentCompletePayload(BaseModel):
    status: str = Field(default="completed", max_length=20)
    notes: Optional[str] = None


class ParentAssignmentSubmissionPayload(BaseModel):
    notes: Optional[str] = None
    attachments: Optional[List[Dict[str, Any]]] = None


def ensure_assignment_tracker_tables(conn) -> None:
    if database.is_production_safe_mode():
        return  # Schema and legacy-note backfills belong to explicit maintenance.
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS assignment_tracker_master (
                id INT NOT NULL AUTO_INCREMENT,
                title VARCHAR(200) NOT NULL,
                description TEXT NULL,
                subject_name VARCHAR(100) NULL,
                assignment_date VARCHAR(20) NULL,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) NOT NULL,
                academic_year VARCHAR(45) NULL,
                due_date VARCHAR(20) NULL,
                work_type VARCHAR(50) NOT NULL DEFAULT 'homework',
                homework_text TEXT NULL,
                classwork_text TEXT NULL,
                student_notes TEXT NULL,
                attachments_json LONGTEXT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'assigned',
                assigned_by VARCHAR(50) NOT NULL,
                assigned_by_role VARCHAR(20) NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_assignment_tracker_master_class (course, section),
                KEY idx_assignment_tracker_master_status (status)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        extra_columns = {
            "teaching_plan": "ALTER TABLE assignment_tracker_master ADD COLUMN teaching_plan TEXT NULL",
            "assignment_date": "ALTER TABLE assignment_tracker_master ADD COLUMN assignment_date VARCHAR(20) NULL AFTER subject_name",
            "work_type": "ALTER TABLE assignment_tracker_master ADD COLUMN work_type VARCHAR(50) NOT NULL DEFAULT 'homework' AFTER due_date",
            "homework_text": "ALTER TABLE assignment_tracker_master ADD COLUMN homework_text TEXT NULL AFTER work_type",
            "classwork_text": "ALTER TABLE assignment_tracker_master ADD COLUMN classwork_text TEXT NULL AFTER homework_text",
            "student_notes": "ALTER TABLE assignment_tracker_master ADD COLUMN student_notes TEXT NULL AFTER classwork_text",
            "attachments_json": "ALTER TABLE assignment_tracker_master ADD COLUMN attachments_json LONGTEXT NULL AFTER student_notes",
        }
        for column_name, sql in extra_columns.items():
            cursor.execute("SHOW COLUMNS FROM assignment_tracker_master LIKE %s", (column_name,))
            if _fetchone_and_drain(cursor) is None:
                cursor.execute(sql)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS assignment_tracker_students (
                id INT NOT NULL AUTO_INCREMENT,
                assignment_id INT NOT NULL,
                stud_id VARCHAR(45) NOT NULL,
                student_name VARCHAR(150) NULL,
                course VARCHAR(45) NOT NULL,
                section VARCHAR(45) NOT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'assigned',
                remarks TEXT NULL,
                submitted_at DATETIME NULL,
                completed_at DATETIME NULL,
                parent_seen_at DATETIME NULL,
                parent_seen_by VARCHAR(50) NULL,
                submission_attachments_json LONGTEXT NULL,
                last_updated_by VARCHAR(50) NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_assignment_tracker_student (assignment_id, stud_id),
                KEY idx_assignment_tracker_students_student (stud_id),
                KEY idx_assignment_tracker_students_status (status),
                CONSTRAINT fk_assignment_tracker_students_master
                    FOREIGN KEY (assignment_id) REFERENCES assignment_tracker_master(id)
                    ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        student_extra_columns = {
            "parent_seen_at": "ALTER TABLE assignment_tracker_students ADD COLUMN parent_seen_at DATETIME NULL AFTER completed_at",
            "parent_seen_by": "ALTER TABLE assignment_tracker_students ADD COLUMN parent_seen_by VARCHAR(50) NULL AFTER parent_seen_at",
            "submission_attachments_json": "ALTER TABLE assignment_tracker_students ADD COLUMN submission_attachments_json LONGTEXT NULL AFTER parent_seen_by",
        }
        for column_name, sql in student_extra_columns.items():
            cursor.execute("SHOW COLUMNS FROM assignment_tracker_students LIKE %s", (column_name,))
            if _fetchone_and_drain(cursor) is None:
                cursor.execute(sql)
        for table, columns in {
            "assignment_tracker_master": {
                "period": "VARCHAR(20) NOT NULL DEFAULT 'daily'",
                "batch_id": "VARCHAR(36) NULL", "goal_id": "INT NULL",
            },
            "assignment_tracker_students": {
                "parent_notes": "TEXT NULL", "teacher_feedback": "TEXT NULL",
                "goal_progress": "INT NOT NULL DEFAULT 0",
            },
        }.items():
            for column, definition in columns.items():
                cursor.execute(f"SHOW COLUMNS FROM {table} LIKE %s", (column,))
                if _fetchone_and_drain(cursor) is None:
                    cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
        cursor.execute("UPDATE assignment_tracker_students SET parent_notes=remarks WHERE parent_notes IS NULL AND remarks IS NOT NULL AND last_updated_by LIKE 'parent:%%'")
        cursor.execute("UPDATE assignment_tracker_students SET teacher_feedback=remarks WHERE teacher_feedback IS NULL AND remarks IS NOT NULL AND COALESCE(last_updated_by,'') NOT LIKE 'parent:%%'")
        cursor.execute("""CREATE TABLE IF NOT EXISTS homework_submission_history (
            id INT AUTO_INCREMENT PRIMARY KEY, tracker_id INT NOT NULL,
            parent_username VARCHAR(50) NOT NULL, notes TEXT NULL, attachments_json LONGTEXT NULL,
            submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_homework_history(tracker_id),
            FOREIGN KEY (tracker_id) REFERENCES assignment_tracker_students(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS homework_teacher_scopes (
            id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) NOT NULL,
            academic_year VARCHAR(45) NOT NULL, course VARCHAR(45) NOT NULL,
            section VARCHAR(45) NOT NULL, subject_name VARCHAR(100) NOT NULL,
            UNIQUE KEY uq_homework_scope(username,academic_year,course,section,subject_name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        ensure_reminder_tables(conn)
        conn.commit()
    finally:
        cursor.close()


def ensure_student_deactive_column(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
        if _fetchone_and_drain(cursor) is None:
            cursor.execute("ALTER TABLE studfulldetails ADD COLUMN Deactive TINYINT(1) NOT NULL DEFAULT 0")
            conn.commit()
    finally:
        cursor.close()


def normalize_status(status: str) -> str:
    normalized = (status or "").strip().lower().replace(" ", "_")
    if normalized not in ALLOWED_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Allowed values: {', '.join(sorted(ALLOWED_STATUSES))}",
        )
    return normalized


def normalize_attachments(raw_attachments):
    if len(raw_attachments or []) > 5:
        raise HTTPException(400, "Maximum 5 attachments allowed")
    attachments = []
    allowed = {"image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain"}
    for item in raw_attachments or []:
        name = str(item.get("name") or "attachment").strip()[:180]
        data_url = str(item.get("data_url") or item.get("dataUrl") or "")
        try:
            header, encoded = data_url.split(",", 1)
            mime = header.removeprefix("data:").removesuffix(";base64")
            if header != f"data:{mime};base64" or mime not in allowed:
                raise ValueError()
            if len(encoded) > 3_333_336:
                raise ValueError()
            content = base64.b64decode(encoded, validate=True)
            if not content or len(content) > 2_500_000:
                raise ValueError()
        except (ValueError, binascii.Error):
            raise HTTPException(400, "Invalid attachment; use images, PDF or text up to 2.5 MB")
        attachments.append({"name": name, "mime": mime, "size": len(content), "data_url": data_url})
    return attachments


def staff_scope(user, alias="a"):
    if user.get("role") == "admin":
        return "1=1", []
    return (f"EXISTS (SELECT 1 FROM homework_teacher_scopes h WHERE h.username=%s "
            f"AND h.academic_year={alias}.academic_year AND h.course={alias}.course "
            f"AND h.section={alias}.section AND h.subject_name={alias}.subject_name)", [user.get("username", "")])


def require_class_scope(cursor, user, course, section, subject=None):
    if user.get("role") == "admin":
        return
    sql = "SELECT 1 FROM homework_teacher_scopes WHERE username=%s AND academic_year=%s AND course=%s AND section=%s"
    params = [user.get("username", ""), get_current_academic_year(cursor), course, section]
    if subject is not None:
        sql += " AND subject_name=%s"
        params.append(subject)
    cursor.execute(sql + " LIMIT 1", tuple(params))
    if not _fetchone_and_drain(cursor):
        raise HTTPException(403, "No homework permission for this class/subject. Ask the admin to assign it.")


def require_assignment_scope(cursor, user, assignment_id):
    clause, params = staff_scope(user)
    cursor.execute(f"SELECT a.id FROM assignment_tracker_master a WHERE a.id=%s AND {clause}", tuple([assignment_id]+params))
    if not _fetchone_and_drain(cursor):
        raise HTTPException(403, "Assignment is outside your permitted classes/subjects")


def parse_day(value, label):
    try:
        return date.fromisoformat(value or "")
    except ValueError:
        raise HTTPException(400, f"{label} must be a valid date")


def occurrence_dates(payload):
    start = parse_day(payload.assignment_date, "Assignment date")
    due = parse_day(payload.due_date, "Due date") if payload.due_date else start
    if due < start:
        raise HTTPException(400, "Due date cannot be before assignment date")
    if payload.period not in {"daily", "weekly", "monthly", "year_goal"} or payload.repeat not in {"none", "daily", "weekly", "monthly"}:
        raise HTTPException(400, "Invalid period or repeat interval")
    if payload.period == "year_goal" and payload.repeat != "none":
        raise HTTPException(400, "Year goals cannot repeat")
    end = parse_day(payload.repeat_until, "Repeat end") if payload.repeat != "none" else start
    if end < start or (end-start).days > 366:
        raise HTTPException(400, "Repeat end must be within one year of the start")
    result = []
    current = start
    while current <= end:
        result.append((current.isoformat(), (current+(due-start)).isoformat()))
        if payload.repeat == "none":
            break
        if payload.repeat == "monthly":
            months = start.month - 1 + len(result)
            year, month = start.year + months//12, months%12+1
            current = date(year, month, min(start.day, calendar.monthrange(year, month)[1]))
        else:
            current += timedelta(days=1 if payload.repeat == "daily" else 7)
    return result


def refresh_master(cursor, assignment_id):
    cursor.execute("SELECT status FROM assignment_tracker_students WHERE assignment_id=%s", (assignment_id,))
    states = [row["status"] for row in cursor.fetchall()]
    status = "assigned"
    if states and all(s == "reviewed" for s in states):
        status = "reviewed"
    elif states and all(s in {"completed", "reviewed"} for s in states):
        status = "completed"
    else:
        for candidate in ["needs_correction", "submitted", "processing", "on_hold", "pending"]:
            if candidate in states:
                status = candidate
                break
    cursor.execute("UPDATE assignment_tracker_master SET status=%s WHERE id=%s", (status, assignment_id))
    return status


def decode_attachments(value: Any) -> List[Dict[str, Any]]:
    if not value:
        return []
    try:
        data = json.loads(value)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def get_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone()
        if not row:
            return ""
        if isinstance(row, dict):
            return row.get("AcademicYear", "") or ""
        return row[0] or ""
    except Exception:
        return ""


@router.get("/meta")
def get_assignment_tracker_meta(
    course: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        setup_cache = database.get_cached_setup_data(conn)
        courses = setup_cache.get("courses") or []
        sections_by_course = setup_cache.get("sections_by_course") or {}
        sections = sections_by_course.get(course, []) if course else (setup_cache.get("sections") or [])
        academic_year = str(setup_cache.get("academic_year") or "") or get_current_academic_year(cursor)
        cursor.execute("SELECT id, username, academic_year, course, section, subject_name FROM homework_teacher_scopes" +
                       ("" if user.get("role") == "admin" else " WHERE username=%s"),
                       () if user.get("role") == "admin" else (user.get("username", ""),))
        scopes = cursor.fetchall()
        if user.get("role") != "admin":
            active = [r for r in scopes if r["academic_year"] == academic_year]
            courses = sorted({r["course"] for r in active})
            sections = sorted({r["section"] for r in active if not course or r["course"] == course})
        return {
            "role": user.get("role"), "scopes": scopes,
            "reminders": reminder_settings(conn),
            "sections_by_course": sections_by_course if user.get("role") == "admin" else {
                c: sorted({r["section"] for r in active if r["course"] == c}) for c in courses},
            "status": "success",
            "courses": courses,
            "sections": sections,
            "academic_year": academic_year,
            "assignment_statuses": sorted(ALLOWED_STATUSES),
        }
    finally:
        conn.close()


class ReminderSettingsPayload(BaseModel):
    enabled: bool = True
    send_time: str = Field(default="08:00", max_length=5)
    timezone_name: str = Field(default="Asia/Kolkata", max_length=80)


@router.put("/reminder-settings")
def update_reminder_settings(payload: ReminderSettingsPayload, user: dict = Depends(require_roles("admin"))):
    try:
        validate_settings(payload.send_time, payload.timezone_name)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor()
        cursor.execute("UPDATE homework_reminder_settings SET enabled=%s,send_time=%s,timezone_name=%s WHERE id=1",
                       (int(payload.enabled), payload.send_time, payload.timezone_name))
        conn.commit()
        cursor.close()
        return {"status": "success", "message": "Automatic homework reminders updated", "reminders": reminder_settings(conn)}
    finally:
        conn.close()


@router.get("/students")
def get_students_for_assignment_tracker(
    course: str = Query(...),
    section: str = Query(...),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        ensure_student_deactive_column(conn)
        cursor = conn.cursor(dictionary=True)
        require_class_scope(cursor, user, course, section)
        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Course, Section
            FROM studfulldetails
            WHERE Course = %s AND Section = %s AND COALESCE(Deactive, 0) = 0
            ORDER BY Stud_Name
            """,
            (course, section),
        )
        return {"status": "success", "students": cursor.fetchall()}
    finally:
        conn.close()


@router.post("")
def create_assignment(
    payload: CreateAssignmentPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    normalized_status = normalize_status(payload.status)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        ensure_student_deactive_column(conn)
        cursor = conn.cursor(dictionary=True)
        academic_year = get_current_academic_year(cursor)

        dates = occurrence_dates(payload)
        if not (payload.subject_name or "").strip() or not any((value or "").strip() for value in (payload.homework_text, payload.teaching_plan, payload.student_notes)):
            raise HTTPException(400, "Subject and homework, teaching plan, or shared daily note are required")
        targets = [ClassTarget(course=payload.course, section=payload.section)] + payload.targets
        targets = list({(t.course.strip(), t.section.strip()): t for t in targets}.values())
        if len(targets)*len(dates) > 400:
            raise HTTPException(400, "Maximum 400 class tasks per publication")
        if payload.student_ids and len(targets) > 1:
            raise HTTPException(400, "Selected students can only be used for one class")
        if payload.goal_id:
            require_assignment_scope(cursor, user, payload.goal_id)
            cursor.execute("SELECT period, subject_name, academic_year FROM assignment_tracker_master WHERE id=%s", (payload.goal_id,))
            goal = cursor.fetchone()
            if goal["period"] != "year_goal" or goal["subject_name"] != payload.subject_name.strip() or goal["academic_year"] != academic_year:
                raise HTTPException(400, "Choose a year goal for the same subject and academic year")
        for target in targets:
            if payload.goal_id:
                cursor.execute("SELECT course,section FROM assignment_tracker_master WHERE id=%s", (payload.goal_id,))
                goal_target = cursor.fetchone()
                if (target.course, target.section) != (goal_target["course"], goal_target["section"]):
                    raise HTTPException(400, "Milestones must use the same class and section as the linked goal")
            require_class_scope(cursor, user, target.course, target.section, payload.subject_name.strip())
        batch_id = str(uuid4())
        created_ids = []
        total_students = 0
        for target in targets:
            for assigned_date, due_date in dates:
                student_filter_sql = ""
                student_params: list = [target.course, target.section]
                if payload.student_ids:
                    placeholders = ", ".join(["%s"] * len(payload.student_ids))
                    student_filter_sql = f" AND Stud_ID IN ({placeholders})"
                    student_params.extend(payload.student_ids)

                cursor.execute(
                    f"""
                    SELECT Stud_ID, Stud_Name, Course, Section
                    FROM studfulldetails
                    WHERE Course = %s AND Section = %s AND COALESCE(Deactive, 0) = 0{student_filter_sql}
                    ORDER BY Stud_Name
                    """,
                    tuple(student_params),
                )
                students = cursor.fetchall()

                if not students:
                    raise HTTPException(status_code=404, detail="No students found for the selected class/section")

                if payload.student_ids and set(payload.student_ids) != {r["Stud_ID"] for r in students}:
                    raise HTTPException(400, "Selected students must all belong to the chosen active class")
                subject_name = (payload.subject_name or "").strip()
                auto_title_parts = [subject_name, (payload.work_type or "").strip(), (payload.assignment_date or "").strip()]
                generated_title = " - ".join([part for part in auto_title_parts if part])
                final_title = (payload.title or "").strip() or generated_title or "Class Assignment"
                attachments = normalize_attachments(payload.attachments)

                cursor.execute(
                    """
                    INSERT INTO assignment_tracker_master
                    (title, description, subject_name, assignment_date, course, section, academic_year, due_date, work_type, homework_text, classwork_text, student_notes, attachments_json, status, assigned_by, assigned_by_role, teaching_plan)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        final_title,
                        payload.description,
                        subject_name or None,
                        assigned_date,
                        target.course.strip(),
                        target.section.strip(),
                        academic_year,
                        due_date,
                        (payload.work_type or "homework").strip() or "homework",
                        payload.homework_text,
                        payload.classwork_text,
                        payload.student_notes,
                        json.dumps(attachments),
                        normalized_status,
                        user.get("username", ""),
                        user.get("role", ""),
                        payload.teaching_plan,
                    ),
                )
                assignment_id = cursor.lastrowid
                cursor.execute("UPDATE assignment_tracker_master SET period=%s,batch_id=%s,goal_id=%s WHERE id=%s",
                               (payload.period, batch_id, payload.goal_id, assignment_id))
                created_ids.append(assignment_id)

                insert_rows = [
                    (
                        assignment_id,
                        student["Stud_ID"],
                        student.get("Stud_Name"),
                        student.get("Course") or target.course.strip(),
                        student.get("Section") or target.section.strip(),
                        normalized_status,
                        None,
                        user.get("username", ""),
                    )
                    for student in students
                ]
                cursor.executemany(
                    """
                    INSERT INTO assignment_tracker_students
                    (assignment_id, stud_id, student_name, course, section, status, remarks, last_updated_by)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    insert_rows,
                )

                total_students += len(insert_rows)
        conn.commit()

        return {
            "status": "success",
            "message": "Assignment created successfully",
            "assignment_id": assignment_id,
            "student_count": total_students,
            "assignment_ids": created_ids,
            "task_count": len(created_ids),
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/classwise")
def get_classwise_assignments(
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)

        clause, scope_params = staff_scope(user)
        where_clauses = [clause]
        params: list = list(scope_params)
        if course:
            where_clauses.append("a.course = %s")
            params.append(course)
        if section:
            where_clauses.append("a.section = %s")
            params.append(section)
        if status:
            where_clauses.append("a.status = %s")
            params.append(normalize_status(status))
        if search:
            where_clauses.append("(a.title LIKE %s OR a.subject_name LIKE %s OR a.description LIKE %s OR a.homework_text LIKE %s OR a.classwork_text LIKE %s)")
            like = f"%{search}%"
            params.extend([like, like, like, like, like])

        cursor.execute(
            f"""
            SELECT
                a.id,
                a.title,
                a.description,
                a.subject_name,
                a.assignment_date,
                a.course,
                a.section,
                a.academic_year,
                a.due_date,
                a.period, a.goal_id, a.work_type,
                a.homework_text,
                a.classwork_text,
                a.student_notes, a.teaching_plan,
                a.attachments_json,
                a.status,
                a.assigned_by,
                a.assigned_by_role,
                a.created_at,
                a.updated_at,
                COUNT(s.id) AS total_students,
                SUM(CASE WHEN s.status = 'assigned' THEN 1 ELSE 0 END) AS assigned_count,
                SUM(CASE WHEN s.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
                SUM(CASE WHEN s.status = 'processing' THEN 1 ELSE 0 END) AS processing_count,
                SUM(CASE WHEN s.status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
                SUM(CASE WHEN s.status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed_count,
                SUM(CASE WHEN s.status = 'on_hold' THEN 1 ELSE 0 END) AS on_hold_count
            FROM assignment_tracker_master a
            LEFT JOIN assignment_tracker_students s ON s.assignment_id = a.id
            WHERE {" AND ".join(where_clauses)}
            GROUP BY
                a.id, a.title, a.description, a.subject_name, a.assignment_date, a.course, a.section,
                a.academic_year, a.period, a.goal_id, a.due_date, a.work_type, a.homework_text, a.classwork_text, a.student_notes, a.teaching_plan,
                a.attachments_json,
                a.status, a.assigned_by, a.assigned_by_role,
                a.created_at, a.updated_at
            ORDER BY a.created_at DESC, a.id DESC
            """,
            tuple(params),
        )
        rows = cursor.fetchall() or []
        for row in rows:
            row["attachments"] = decode_attachments(row.pop("attachments_json", None))
            if "submission_attachments_json" in row:
                row["submission_attachments"] = decode_attachments(row.pop("submission_attachments_json"))
        for row in rows:
            for i, file in enumerate(row["attachments"]):
                file["download_url"] = f"/api/assignment-tracker/staff/assignments/{row['id']}/files/{i}"
        return {"status": "success", "assignments": rows}
    finally:
        conn.close()


@router.get("/studentwise")
def get_studentwise_assignments(
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    stud_id: Optional[str] = Query(default=None),
    assignment_id: Optional[int] = Query(default=None),
    status: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        clause, scope_params = staff_scope(user)
        where_clauses = [clause]
        params: list = list(scope_params)

        if course:
            where_clauses.append("s.course = %s")
            params.append(course)
        if section:
            where_clauses.append("s.section = %s")
            params.append(section)
        if stud_id:
            where_clauses.append("s.stud_id = %s")
            params.append(stud_id)
        if assignment_id:
            where_clauses.append("s.assignment_id = %s")
            params.append(assignment_id)
        if status:
            where_clauses.append("s.status = %s")
            params.append(normalize_status(status))

        cursor.execute(
            f"""
            SELECT
                s.id,
                s.assignment_id,
                s.stud_id,
                s.student_name,
                s.course,
                s.section,
                s.status,
                s.remarks, s.parent_notes, s.teacher_feedback, s.goal_progress,
                s.parent_seen_at, s.submission_attachments_json,
                s.submitted_at,
                s.completed_at,
                s.last_updated_by,
                s.created_at,
                s.updated_at,
                a.title,
                a.subject_name,
                a.assignment_date,
                a.description,
                a.due_date,
                a.period, a.goal_id, a.work_type,
                a.homework_text,
                a.classwork_text,
                a.student_notes, a.teaching_plan,
                a.attachments_json,
                a.assigned_by,
                a.assigned_by_role
            FROM assignment_tracker_students s
            INNER JOIN assignment_tracker_master a ON a.id = s.assignment_id
            WHERE {" AND ".join(where_clauses)}
            ORDER BY s.updated_at DESC, s.id DESC
            """,
            tuple(params),
        )
        rows = cursor.fetchall() or []
        for row in rows:
            row["attachments"] = decode_attachments(row.pop("attachments_json", None))
            if "submission_attachments_json" in row:
                row["submission_attachments"] = decode_attachments(row.pop("submission_attachments_json"))
        if rows:
            placeholders = ",".join(["%s"] * len(rows))
            cursor.execute(f"SELECT id,tracker_id,parent_username,notes,attachments_json,submitted_at FROM homework_submission_history WHERE tracker_id IN ({placeholders}) ORDER BY id DESC", tuple(r["id"] for r in rows))
            histories = {}
            for entry in cursor.fetchall():
                entry["attachments"] = decode_attachments(entry.pop("attachments_json"))
                histories.setdefault(entry["tracker_id"], []).append(entry)
            for row in rows:
                row["submission_history"] = histories.get(row["id"], [])
        for row in rows:
            for i, file in enumerate(row["attachments"]):
                file["download_url"] = f"/api/assignment-tracker/staff/assignments/{row['assignment_id']}/files/{i}"
            for i, file in enumerate(row.get("submission_attachments", [])):
                file["download_url"] = f"/api/assignment-tracker/staff/trackers/{row['id']}/files/{i}"
            for history in row.get("submission_history", []):
                for i, file in enumerate(history["attachments"]):
                    file["download_url"] = f"/api/assignment-tracker/staff/trackers/{row['id']}/files/{i}?version_id={history['id']}"
        return {"status": "success", "trackers": rows}
    finally:
        conn.close()


@router.put("/student-status/{tracker_id}")
def update_student_assignment_status(
    tracker_id: int,
    payload: UpdateAssignmentStudentPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    normalized_status = normalize_status(payload.status)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT assignment_id FROM assignment_tracker_students WHERE id=%s", (tracker_id,))
        tracker = cursor.fetchone()
        if not tracker:
            raise HTTPException(404, "Student assignment not found")
        require_assignment_scope(cursor, user, tracker["assignment_id"])
        cursor.execute("SELECT id FROM assignment_tracker_master WHERE id=%s FOR UPDATE", (tracker["assignment_id"],))
        _fetchone_and_drain(cursor)
        completion_sql = "completed_at = COALESCE(completed_at, NOW())" if normalized_status in {"completed", "reviewed"} else "completed_at = NULL"
        submission_sql = "submitted_at = submitted_at"

        cursor.execute(
            f"""
            UPDATE assignment_tracker_students
            SET
                status = %s,
                teacher_feedback = %s,
                {submission_sql},
                {completion_sql},
                last_updated_by = %s
            WHERE id = %s
            """,
            (normalized_status, payload.remarks, user.get("username", ""), tracker_id),
        )
        if payload.goal_progress is not None:
            cursor.execute("UPDATE assignment_tracker_students SET goal_progress=%s WHERE id=%s", (payload.goal_progress, tracker_id))

        cursor.execute("SELECT assignment_id FROM assignment_tracker_students WHERE id = %s", (tracker_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Assignment tracker row not found after update")
        assignment_id = row["assignment_id"]

        master_status = refresh_master(cursor, assignment_id)
        conn.commit()
        return {
            "status": "success",
            "message": "Assignment status updated",
            "assignment_id": assignment_id,
            "assignment_status": master_status,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


class TeacherScopePayload(ClassTarget):
    username: str = Field(min_length=1, max_length=50)
    subject_name: str = Field(min_length=1, max_length=100)


@router.post("/teacher-scopes")
def save_teacher_scope(payload: TeacherScopePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role='faculty'", (payload.username,))
        if not cursor.fetchone():
            raise HTTPException(400, "Choose an existing faculty username")
        year = get_current_academic_year(cursor)
        setup = database.get_cached_setup_data(conn)
        if payload.section not in (setup.get("sections_by_course") or {}).get(payload.course, []):
            raise HTTPException(400, "Choose an existing class and section")
        from UserManagementRouter import _ensure_user_page_access_table
        _ensure_user_page_access_table(cursor)
        cursor.execute("INSERT IGNORE INTO ERP_User_Page_Access(username,page) VALUES(%s,'assignmenttracker.html')", (payload.username,))
        cursor.execute("INSERT IGNORE INTO homework_teacher_scopes(username,academic_year,course,section,subject_name) VALUES(%s,%s,%s,%s,%s)",
                       (payload.username, year, payload.course, payload.section, payload.subject_name.strip()))
        conn.commit()
        return {"status": "success", "message": "Teacher homework permission saved"}
    finally:
        conn.close()


@router.delete("/teacher-scopes/{scope_id}")
def remove_teacher_scope(scope_id: int, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM homework_teacher_scopes WHERE id=%s", (scope_id,))
        conn.commit()
        return {"status": "success"}
    finally:
        conn.close()


@router.delete("/{assignment_id}")
def delete_assignment(
    assignment_id: int,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor()
        require_assignment_scope(cursor, user, assignment_id)
        cursor.execute("SELECT id FROM assignment_tracker_master WHERE goal_id=%s LIMIT 1", (assignment_id,))
        if _fetchone_and_drain(cursor):
            raise HTTPException(409, "Remove linked milestones before deleting this year goal")
        cursor.execute("DELETE FROM assignment_tracker_master WHERE id = %s", (assignment_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Assignment not found")
        conn.commit()
        return {"status": "success", "message": "Assignment deleted"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/parent/student/{stud_id}")
def get_parent_student_assignments(
    stud_id: str,
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS Parent_Student_Map (
                id INT AUTO_INCREMENT PRIMARY KEY,
                parent_username VARCHAR(50),
                stud_id VARCHAR(50),
                UNIQUE(parent_username, stud_id)
            )
            """
        )
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user.get("username", ""), stud_id),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")

        cursor.execute(
            """
            SELECT
                s.id,
                s.assignment_id,
                s.stud_id,
                s.student_name,
                s.course,
                s.section,
                s.status,
                s.parent_notes, s.teacher_feedback, s.goal_progress,
                s.submitted_at,
                s.completed_at,
                s.parent_seen_at,
                s.parent_seen_by,
                s.submission_attachments_json,
                s.updated_at,
                a.title,
                a.subject_name,
                a.assignment_date,
                a.due_date,
                a.period, a.goal_id, a.work_type,
                a.homework_text,
                a.classwork_text,
                a.student_notes, a.teaching_plan,
                a.attachments_json,
                a.assigned_by
            FROM assignment_tracker_students s
            INNER JOIN assignment_tracker_master a ON a.id = s.assignment_id
            WHERE s.stud_id = %s AND (a.academic_year=%s OR a.academic_year IS NULL)
              AND (a.assignment_date IS NULL OR a.assignment_date<=%s)
            ORDER BY
                COALESCE(a.assignment_date, a.due_date, DATE_FORMAT(a.created_at, '%Y-%m-%d')) DESC,
                s.updated_at DESC
            """,
            (stud_id, get_current_academic_year(cursor), date.today().isoformat()),
        )
        rows = cursor.fetchall() or []
        for row in rows:
            row["attachments"] = decode_attachments(row.pop("attachments_json", None))
            if "submission_attachments_json" in row:
                row["submission_attachments"] = decode_attachments(row.pop("submission_attachments_json"))
        for row in rows:
            for kind, files in [("material", row["attachments"]), ("submission", row.get("submission_attachments", []))]:
                for i, file in enumerate(files):
                    file["download_url"] = f"/api/assignment-tracker/parent/trackers/{row['id']}/files/{i}?kind={kind}"
        return {"status": "success", "assignments": rows}
    finally:
        conn.close()


@router.put("/parent/tracker/{tracker_id}/seen")
def parent_mark_assignment_seen(
    tracker_id: int,
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, stud_id
            FROM assignment_tracker_students
            WHERE id = %s
            LIMIT 1
            """,
            (tracker_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Assignment tracker row not found")

        cursor.execute("SELECT a.id FROM assignment_tracker_master a JOIN assignment_tracker_students s ON s.assignment_id=a.id WHERE s.id=%s AND (a.academic_year=%s OR a.academic_year IS NULL) AND (a.assignment_date IS NULL OR a.assignment_date<=%s)",
                       (tracker_id, get_current_academic_year(cursor), date.today().isoformat()))
        if not cursor.fetchone():
            raise HTTPException(403, "Homework is not available yet or is from another academic year")
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user.get("username", ""), row["stud_id"]),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")

        cursor.execute(
            """
            UPDATE assignment_tracker_students
            SET parent_seen_at = COALESCE(parent_seen_at, NOW()),
                parent_seen_by = %s,
                last_updated_by = %s
            WHERE id = %s
            """,
            (user.get("username", ""), f"parent:{user.get('username', '')}", tracker_id),
        )
        conn.commit()
        return {"status": "success", "message": "Homework marked as seen"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.put("/parent/tracker/{tracker_id}/submission")
def parent_upload_assignment_submission(
    tracker_id: int,
    payload: ParentAssignmentSubmissionPayload,
    user: dict = Depends(get_current_parent),
):
    attachments = normalize_attachments(payload.attachments)
    if not attachments:
        raise HTTPException(status_code=400, detail="Please attach at least one photo or PDF.")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, stud_id, assignment_id, status
            FROM assignment_tracker_students
            WHERE id = %s
            LIMIT 1
            """,
            (tracker_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Assignment tracker row not found")

        cursor.execute("SELECT a.id FROM assignment_tracker_master a JOIN assignment_tracker_students s ON s.assignment_id=a.id WHERE s.id=%s AND (a.academic_year=%s OR a.academic_year IS NULL) AND (a.assignment_date IS NULL OR a.assignment_date<=%s)",
                       (tracker_id, get_current_academic_year(cursor), date.today().isoformat()))
        if not cursor.fetchone():
            raise HTTPException(403, "Homework is not available yet or is from another academic year")
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user.get("username", ""), row["stud_id"]),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")

        cursor.execute("SELECT id FROM assignment_tracker_master WHERE id=%s FOR UPDATE", (row["assignment_id"],))
        _fetchone_and_drain(cursor)
        cursor.execute("SELECT status FROM assignment_tracker_students WHERE id=%s FOR UPDATE", (tracker_id,))
        row["status"] = cursor.fetchone()["status"]
        if row.get("status") == "reviewed":
            raise HTTPException(409, "This homework has been reviewed; ask the teacher to reopen it")
        cursor.execute("INSERT INTO homework_submission_history(tracker_id,parent_username,notes,attachments_json) VALUES(%s,%s,%s,%s)",
                       (tracker_id, user.get("username", ""), payload.notes, json.dumps(attachments)))
        new_status = "submitted"
        cursor.execute(
            """
            UPDATE assignment_tracker_students
            SET status = %s,
                parent_notes = %s,
                submitted_at = NOW(),
                submission_attachments_json = %s,
                last_updated_by = %s
            WHERE id = %s
            """,
            (
                new_status,
                payload.notes,
                json.dumps(attachments),
                f"parent:{user.get('username', '')}",
                tracker_id,
            ),
        )

        master_status = refresh_master(cursor, row["assignment_id"])
        conn.commit()
        return {"status": "success", "message": "Homework submission uploaded", "assignment_status": master_status}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


class ParentHomeworkFeedbackPayload(BaseModel):
    notes: str = Field(min_length=1, max_length=8000)


@router.put("/parent/tracker/{tracker_id}/feedback")
def parent_homework_feedback(tracker_id: int, payload: ParentHomeworkFeedbackPayload,
                             user: dict = Depends(get_current_parent)):
    notes = payload.notes.strip()
    if not notes:
        raise HTTPException(400, "Enter feedback before saving")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        year = get_current_academic_year(cursor)
        cursor.execute("""
            SELECT s.id FROM assignment_tracker_students s
            JOIN assignment_tracker_master a ON a.id=s.assignment_id
            JOIN Parent_Student_Map p ON p.stud_id=s.stud_id
            WHERE s.id=%s AND p.parent_username=%s
              AND (a.academic_year=%s OR a.academic_year IS NULL)
              AND (a.assignment_date IS NULL OR a.assignment_date<=%s)
            FOR UPDATE
        """, (tracker_id, user.get("username", ""), year, date.today().isoformat()))
        if not _fetchone_and_drain(cursor):
            raise HTTPException(403, "Homework is not available for this parent")
        cursor.execute("""UPDATE assignment_tracker_students
            SET parent_notes=%s, last_updated_by=%s WHERE id=%s""",
            (notes, f"parent:{user.get('username', '')}", tracker_id))
        conn.commit()
        return {"status": "success", "message": "Feedback shared with the school team"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/parent/tracker/{tracker_id}/complete")
def parent_mark_assignment_complete(
    tracker_id: int,
    payload: ParentAssignmentCompletePayload,
    user: dict = Depends(get_current_parent),
):
    normalized_status = normalize_status(payload.status or "completed")
    if normalized_status not in {"completed", "processing", "pending", "submitted"}:
        raise HTTPException(status_code=400, detail="Parents can mark homework as pending, processing, or completed only")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT s.id, s.stud_id, s.assignment_id, s.status
            FROM assignment_tracker_students s
            WHERE s.id = %s
            LIMIT 1
            """,
            (tracker_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Assignment tracker row not found")

        cursor.execute("SELECT a.id FROM assignment_tracker_master a JOIN assignment_tracker_students s ON s.assignment_id=a.id WHERE s.id=%s AND (a.academic_year=%s OR a.academic_year IS NULL) AND (a.assignment_date IS NULL OR a.assignment_date<=%s)",
                       (tracker_id, get_current_academic_year(cursor), date.today().isoformat()))
        if not cursor.fetchone():
            raise HTTPException(403, "Homework is not available yet or is from another academic year")
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user.get("username", ""), row["stud_id"]),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")

        cursor.execute("SELECT id FROM assignment_tracker_master WHERE id=%s FOR UPDATE", (row["assignment_id"],))
        _fetchone_and_drain(cursor)
        cursor.execute("SELECT status FROM assignment_tracker_students WHERE id=%s FOR UPDATE", (tracker_id,))
        row["status"] = cursor.fetchone()["status"]
        if row.get("status") == "reviewed":
            raise HTTPException(409, "This homework has been reviewed; ask the teacher to reopen it")
        if normalized_status == "completed":
            normalized_status = "submitted"
        completion_sql = "completed_at = COALESCE(completed_at, NOW())" if normalized_status in {"completed", "reviewed"} else "completed_at = NULL"
        submission_sql = "submitted_at = NOW()" if normalized_status in {"processing", "completed", "submitted"} else "submitted_at = NULL"
        cursor.execute(
            f"""
            UPDATE assignment_tracker_students
            SET status = %s,
                parent_notes = %s,
                {submission_sql},
                {completion_sql},
                last_updated_by = %s
            WHERE id = %s
            """,
            (normalized_status, payload.notes, f"parent:{user.get('username', '')}", tracker_id),
        )

        master_status = refresh_master(cursor, row["assignment_id"])
        conn.commit()
        return {"status": "success", "message": "Homework status updated", "assignment_status": master_status}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()



def attachment_response(raw, file_index):
    files = decode_attachments(raw)
    if file_index < 0 or file_index >= len(files):
        raise HTTPException(404, "Attachment not found")
    file = normalize_attachments([files[file_index]])[0]
    content = base64.b64decode(file["data_url"].split(",", 1)[1], validate=True)
    return Response(content, media_type=file["mime"], headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(file["name"], safe=""),
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })


@router.get("/staff/assignments/{assignment_id}/files/{file_index}")
def download_staff_material(assignment_id: int, file_index: int, user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        require_assignment_scope(cursor, user, assignment_id)
        cursor.execute('SELECT attachments_json FROM assignment_tracker_master WHERE id=%s', (assignment_id,))
        return attachment_response(cursor.fetchone()["attachments_json"], file_index)
    finally:
        conn.close()


@router.get("/staff/trackers/{tracker_id}/files/{file_index}")
def download_staff_submission(tracker_id: int, file_index: int, version_id: Optional[int] = None,
                              user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT assignment_id,submission_attachments_json FROM assignment_tracker_students WHERE id=%s', (tracker_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Homework not found")
        require_assignment_scope(cursor, user, row["assignment_id"])
        raw = row["submission_attachments_json"]
        if version_id is not None:
            cursor.execute('SELECT attachments_json FROM homework_submission_history WHERE id=%s AND tracker_id=%s', (version_id, tracker_id))
            history = cursor.fetchone()
            if not history:
                raise HTTPException(404, "Submission version not found")
            raw = history["attachments_json"]
        return attachment_response(raw, file_index)
    finally:
        conn.close()


@router.get("/parent/trackers/{tracker_id}/files/{file_index}")
def download_parent_homework_file(tracker_id: int, file_index: int, kind: str = "submission",
                                  user: dict = Depends(get_current_parent)):
    if kind not in {"material", "submission"}:
        raise HTTPException(400, "Invalid attachment type")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_assignment_tracker_tables(conn)
        cursor = conn.cursor(dictionary=True)
        year = get_current_academic_year(cursor)
        cursor.execute("""SELECT a.attachments_json,s.submission_attachments_json
            FROM assignment_tracker_students s JOIN assignment_tracker_master a ON a.id=s.assignment_id
            JOIN Parent_Student_Map m ON m.stud_id=s.stud_id
            WHERE s.id=%s AND m.parent_username=%s
              AND (a.academic_year=%s OR a.academic_year IS NULL)
              AND (a.assignment_date IS NULL OR a.assignment_date<=%s)""",
            (tracker_id, user.get("username", ""), year, date.today().isoformat()))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(403, "Homework is not available to this parent")
        return attachment_response(row["attachments_json"] if kind == "material" else row["submission_attachments_json"], file_index)
    finally:
        conn.close()
