from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator

import database
from AuthRouter import require_roles

router = APIRouter(prefix="/api/wellbeing", tags=["Student Wellbeing"])


def _get_conn():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    return conn


def _normalize_date(value: str | None) -> str | None:
    raw = (value or "").strip()
    if not raw:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    raise HTTPException(status_code=400, detail=f"Invalid date '{raw}'. Use YYYY-MM-DD.")


def ensure_student_wellbeing_tables(conn) -> None:
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        cursor.execute(HEALTH_NOTES_DDL)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS student_health_profiles (
                stud_id VARCHAR(45) NOT NULL,
                blood_group VARCHAR(30) DEFAULT NULL,
                medical_history TEXT,
                allergies TEXT,
                chronic_conditions TEXT,
                doctor_name VARCHAR(180) DEFAULT NULL,
                last_checkup_date DATE DEFAULT NULL,
                emergency_medications TEXT,
                vaccination_notes TEXT,
                general_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (stud_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS student_vaccination_records (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) NOT NULL,
                vaccine_name VARCHAR(160) NOT NULL,
                dose_label VARCHAR(80) DEFAULT NULL,
                date_administered DATE DEFAULT NULL,
                next_due_date DATE DEFAULT NULL,
                status VARCHAR(40) DEFAULT 'completed',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_vaccination_student (stud_id, date_administered)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS student_sickroom_visits (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) NOT NULL,
                visit_date DATE DEFAULT NULL,
                in_time VARCHAR(10) DEFAULT NULL,
                out_time VARCHAR(10) DEFAULT NULL,
                reason VARCHAR(180) DEFAULT NULL,
                temperature VARCHAR(30) DEFAULT NULL,
                action_taken VARCHAR(180) DEFAULT NULL,
                staff_name VARCHAR(180) DEFAULT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_sickroom_student (stud_id, visit_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS grievance_tickets (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) DEFAULT NULL,
                parent_username VARCHAR(90) DEFAULT NULL,
                course VARCHAR(60) DEFAULT NULL,
                section VARCHAR(30) DEFAULT NULL,
                complainant_name VARCHAR(180) DEFAULT NULL,
                complainant_type VARCHAR(40) DEFAULT 'student',
                category VARCHAR(90) DEFAULT NULL,
                priority VARCHAR(30) DEFAULT 'medium',
                title VARCHAR(180) NOT NULL,
                description TEXT,
                assigned_to VARCHAR(180) DEFAULT NULL,
                status VARCHAR(40) DEFAULT 'open',
                source_channel VARCHAR(40) DEFAULT 'manual',
                resolution_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                resolved_at TIMESTAMP NULL DEFAULT NULL,
                PRIMARY KEY (id),
                KEY idx_grievance_student (stud_id, status),
                KEY idx_grievance_status (status, priority, category),
                KEY idx_grievance_assignee (assigned_to, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        database._ensure_columns(cursor, "grievance_tickets", {
            "sub_category": "sub_category VARCHAR(90) DEFAULT NULL",
            "department": "department VARCHAR(90) DEFAULT NULL",
            "internal_notes": "internal_notes TEXT",
            "follow_up_date": "follow_up_date DATE DEFAULT NULL",
            "due_date": "due_date DATE DEFAULT NULL",
            "date_filed": "date_filed DATE DEFAULT NULL",
            "escalation_level": "escalation_level VARCHAR(40) DEFAULT NULL",
            "closure_reason": "closure_reason VARCHAR(120) DEFAULT NULL",
            "archived_at": "archived_at TIMESTAMP NULL DEFAULT NULL",
        })
        conn.commit()
    finally:
        cursor.close()


def _ensure_student_exists(cursor, stud_id: str) -> dict:
    cursor.execute(
        "SELECT Stud_ID, Stud_Name, Course, Section, BloodGroup FROM studfulldetails WHERE Stud_ID = %s LIMIT 1",
        (stud_id,),
    )
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Student not found")
    return row


def _create_grievance_notification(conn, ticket: dict, mode: str) -> None:
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor()
        title = str(ticket.get("title") or "Grievance update").strip()
        stud_id = str(ticket.get("stud_id") or "").strip()
        parent_username = str(ticket.get("parent_username") or "").strip()
        status = str(ticket.get("status") or "open").strip()
        assigned_to = str(ticket.get("assigned_to") or "").strip()
        resolution = str(ticket.get("resolution_notes") or "").strip()
        message = f"Grievance '{title}' is now {status}."
        if assigned_to:
            message += f" Assigned to {assigned_to}."
        if mode == "resolved" and resolution:
            message += f" Resolution: {resolution[:180]}"

        if stud_id:
            cursor.execute(
                """
                INSERT INTO School_Notifications (sender_id, stud_id, message, target_type, target_value, is_active)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (1, stud_id, message, "student", stud_id, 1),
            )
        if parent_username:
            cursor.execute(
                """
                INSERT INTO Parent_Notifications (sender_id, message, recipient_type, recipient_value, is_active)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (1, message, "parent_username", parent_username, 1),
            )
        conn.commit()
    except Exception:
        conn.rollback()


HEALTH_NOTES_DDL = """CREATE TABLE IF NOT EXISTS student_health_notes (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, stud_id VARCHAR(45) NOT NULL,
 recorded_on DATE NOT NULL, category VARCHAR(40) NOT NULL DEFAULT 'Observation',
 notes TEXT NOT NULL, follow_up_on DATE NULL, recorded_by VARCHAR(180) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY idx_health_notes_student(stud_id,recorded_on,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"""


class HealthNotePayload(BaseModel):
    recorded_on: str = Field(min_length=1, max_length=10)
    category: str = Field(default='Observation', max_length=40)
    notes: str = Field(min_length=1, max_length=10000)
    follow_up_on: str = Field(default='', max_length=10)

    @field_validator('*', mode='before')
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


@router.get('/health/{stud_id}/notes')
def health_notes(stud_id: str, limit: int = Query(25, ge=1, le=100), offset: int = Query(0, ge=0), user: dict = Depends(require_roles('admin'))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cur = conn.cursor(dictionary=True)
        _ensure_student_exists(cur, stud_id)
        cur.execute('SELECT COUNT(*) AS total FROM student_health_notes WHERE stud_id=%s', (stud_id,))
        total = cur.fetchone()['total']
        cur.execute('SELECT * FROM student_health_notes WHERE stud_id=%s ORDER BY recorded_on DESC,id DESC LIMIT %s OFFSET %s', (stud_id, limit, offset))
        return {'items': cur.fetchall(), 'total': total, 'limit': limit, 'offset': offset}
    finally:
        conn.close()


@router.post('/health/{stud_id}/notes')
def add_health_note(stud_id: str, payload: HealthNotePayload, user: dict = Depends(require_roles('admin'))):
    from datetime import date
    recorded = _normalize_date(payload.recorded_on)
    follow_up = _normalize_date(payload.follow_up_on)
    if payload.category not in {'Observation', 'Consultation', 'Medication', 'Allergy', 'Follow-up', 'Emergency'}:
        raise HTTPException(400, 'Select a valid health-note category')
    if recorded > date.today().isoformat():
        raise HTTPException(400, 'A health observation cannot be recorded in the future')
    if follow_up and follow_up < recorded:
        raise HTTPException(400, 'Follow-up date cannot precede the observation')
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cur = conn.cursor(dictionary=True)
        _ensure_student_exists(cur, stud_id)
        cur.execute('INSERT INTO student_health_notes(stud_id,recorded_on,category,notes,follow_up_on,recorded_by) VALUES (%s,%s,%s,%s,%s,%s)',
                    (stud_id, recorded, payload.category, payload.notes, follow_up, str(user.get('username') or user.get('user_id') or 'admin')))
        record_id = cur.lastrowid
        conn.commit()
        return {'id': record_id}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


class HealthProfilePayload(BaseModel):
    stud_id: str = Field(min_length=1, max_length=45)
    blood_group: str = ""
    medical_history: str = ""
    allergies: str = ""
    chronic_conditions: str = ""
    doctor_name: str = ""
    last_checkup_date: str = ""
    emergency_medications: str = ""
    vaccination_notes: str = ""
    general_notes: str = ""


class VaccinationPayload(BaseModel):
    stud_id: str = Field(min_length=1, max_length=45)
    vaccine_name: str = Field(min_length=1, max_length=160)
    dose_label: str = ""
    date_administered: str = ""
    next_due_date: str = ""
    status: str = "completed"
    notes: str = ""


class SickroomVisitPayload(BaseModel):
    stud_id: str = Field(min_length=1, max_length=45)
    visit_date: str = ""
    in_time: str = ""
    out_time: str = ""
    reason: str = ""
    temperature: str = ""
    action_taken: str = ""
    staff_name: str = ""
    notes: str = ""


class GrievancePayload(BaseModel):
    stud_id: str = ""
    parent_username: str = ""
    complainant_name: str = ""
    complainant_type: str = "student"
    category: str = ""
    sub_category: str = ""
    department: str = ""
    priority: str = "medium"
    title: str = Field(min_length=1, max_length=180)
    description: str = ""
    assigned_to: str = ""
    status: str = "open"
    source_channel: str = "manual"
    resolution_notes: str = ""
    internal_notes: str = ""
    follow_up_date: str = ""
    due_date: str = ""
    date_filed: str = ""
    escalation_level: str = ""
    closure_reason: str = ""


class GrievanceStatusPayload(BaseModel):
    status: str = "open"
    resolution_notes: str = ""
    closure_reason: str = ""


@router.get("/health/{stud_id}")
def get_student_health(stud_id: str, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        student = _ensure_student_exists(cursor, stud_id)

        cursor.execute("SELECT * FROM student_health_profiles WHERE stud_id = %s LIMIT 1", (stud_id,))
        profile = cursor.fetchone() or {}
        cursor.execute("SHOW TABLES LIKE 'hostel_profiles'")
        hostel_notes = {}
        if cursor.fetchone():
            cursor.execute('SELECT medical_notes,emergency_notes FROM hostel_profiles WHERE stud_id=%s', (stud_id,))
            hostel_notes = cursor.fetchone() or {}
        cursor.execute(
            """
            SELECT id, vaccine_name, dose_label, date_administered, next_due_date, status, notes
            FROM student_vaccination_records
            WHERE stud_id = %s
            ORDER BY COALESCE(date_administered, next_due_date) DESC, id DESC
            """,
            (stud_id,),
        )
        vaccinations = cursor.fetchall()
        cursor.execute(
            """
            SELECT id, visit_date, in_time, out_time, reason, temperature, action_taken, staff_name, notes
            FROM student_sickroom_visits
            WHERE stud_id = %s
            ORDER BY visit_date DESC, id DESC
            """,
            (stud_id,),
        )
        sickroom_visits = cursor.fetchall()

        profile.setdefault("blood_group", student.get("BloodGroup") or "")

        return {
            "status": "success",
            "data": {
                "student": student,
                "profile": profile,
                "hostel_notes": hostel_notes,
                "vaccinations": vaccinations,
                "sickroom_visits": sickroom_visits,
            },
        }
    finally:
        conn.close()


@router.post("/health/profile")
def save_health_profile(payload: HealthProfilePayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        _ensure_student_exists(cursor, payload.stud_id.strip())
        write_cursor = conn.cursor()
        write_cursor.execute(
            """
            INSERT INTO student_health_profiles
                (stud_id, blood_group, medical_history, allergies, chronic_conditions, doctor_name, last_checkup_date,
                 emergency_medications, vaccination_notes, general_notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                blood_group = VALUES(blood_group),
                medical_history = VALUES(medical_history),
                allergies = VALUES(allergies),
                chronic_conditions = VALUES(chronic_conditions),
                doctor_name = VALUES(doctor_name),
                last_checkup_date = VALUES(last_checkup_date),
                emergency_medications = VALUES(emergency_medications),
                vaccination_notes = VALUES(vaccination_notes),
                general_notes = VALUES(general_notes)
            """,
            (
                payload.stud_id.strip(),
                payload.blood_group.strip(),
                payload.medical_history.strip(),
                payload.allergies.strip(),
                payload.chronic_conditions.strip(),
                payload.doctor_name.strip(),
                _normalize_date(payload.last_checkup_date),
                payload.emergency_medications.strip(),
                payload.vaccination_notes.strip(),
                payload.general_notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Health profile saved"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/health/vaccinations")
def add_vaccination(payload: VaccinationPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        _ensure_student_exists(cursor, payload.stud_id.strip())
        write_cursor = conn.cursor()
        write_cursor.execute(
            """
            INSERT INTO student_vaccination_records
                (stud_id, vaccine_name, dose_label, date_administered, next_due_date, status, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.stud_id.strip(),
                payload.vaccine_name.strip(),
                payload.dose_label.strip(),
                _normalize_date(payload.date_administered),
                _normalize_date(payload.next_due_date),
                payload.status.strip() or "completed",
                payload.notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Vaccination record added", "id": write_cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/health/vaccinations/{record_id}")
def delete_vaccination(record_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM student_vaccination_records WHERE id = %s", (record_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Vaccination record not found")
        conn.commit()
        return {"status": "success", "message": "Vaccination record deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/health/sickroom")
def add_sickroom_visit(payload: SickroomVisitPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        _ensure_student_exists(cursor, payload.stud_id.strip())
        write_cursor = conn.cursor()
        write_cursor.execute(
            """
            INSERT INTO student_sickroom_visits
                (stud_id, visit_date, in_time, out_time, reason, temperature, action_taken, staff_name, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.stud_id.strip(),
                _normalize_date(payload.visit_date),
                payload.in_time.strip(),
                payload.out_time.strip(),
                payload.reason.strip(),
                payload.temperature.strip(),
                payload.action_taken.strip(),
                payload.staff_name.strip(),
                payload.notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Sick room visit recorded", "id": write_cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/health/sickroom/{record_id}")
def delete_sickroom_visit(record_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM student_sickroom_visits WHERE id = %s", (record_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Sick room visit not found")
        conn.commit()
        return {"status": "success", "message": "Sick room visit deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/grievances/meta")
def get_grievance_meta(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets")
        total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets WHERE status IN ('open', 'in_progress')")
        open_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets WHERE status = 'in_progress'")
        in_progress_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets WHERE status = 'resolved'")
        resolved_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets WHERE status = 'closed'")
        closed_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets WHERE status = 'archived'")
        archived_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM grievance_tickets WHERE priority IN ('high', 'critical') AND status NOT IN ('resolved', 'closed', 'archived')")
        urgent_total = int(cursor.fetchone()["total"] or 0)
        return {
            "status": "success",
            "data": {
                "counts": {
                    "total": total,
                    "open": open_total,
                    "in_progress": in_progress_total,
                    "resolved": resolved_total,
                    "closed": closed_total,
                    "archived": archived_total,
                    "urgent": urgent_total,
                }
            },
        }
    finally:
        conn.close()


@router.get("/grievances/filters")
def get_grievance_filters(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT Course FROM primarydata_courses ORDER BY Course")
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]

        cursor.execute("SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section")
        sections_map: dict[str, list[str]] = {}
        for row in cursor.fetchall():
            course = row.get("Course")
            section = row.get("Section")
            if not course or not section:
                continue
            sections_map.setdefault(course, [])
            if section not in sections_map[course]:
                sections_map[course].append(section)

        staff = []
        try:
            cursor.execute("SELECT username FROM ERP_Users WHERE role NOT IN ('parent', 'student') AND COALESCE(is_active, 1)=1 ORDER BY username")
            staff = [row["username"] for row in cursor.fetchall() if row.get("username")]
        except Exception:
            staff = []

        return {"status": "success", "data": {"courses": courses, "sections": sections_map, "staff": staff}}
    finally:
        conn.close()


@router.get("/grievances/tickets")
def list_grievance_tickets(
    q: str = Query(""),
    student: str = Query(""),
    complainant_type: str = Query(""),
    status: str = Query(""),
    priority: str = Query(""),
    category: str = Query(""),
    department: str = Query(""),
    date_from: str = Query(""),
    date_to: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT id, stud_id, parent_username, course, section, complainant_name, complainant_type, category,
                   sub_category, department, priority, title, description, assigned_to, status, source_channel,
                   resolution_notes, internal_notes, escalation_level, closure_reason,
                   DATE_FORMAT(date_filed, '%Y-%m-%d') AS date_filed,
                   DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date,
                   DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up_date,
                   DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
                   DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at,
                   DATE_FORMAT(resolved_at, '%Y-%m-%d %H:%i') AS resolved_at,
                   DATE_FORMAT(archived_at, '%Y-%m-%d %H:%i') AS archived_at
            FROM grievance_tickets
            WHERE 1=1
        """
        params: list[object] = []
        if q.strip():
            like = f"%{q.strip()}%"
            sql += " AND (title LIKE %s OR description LIKE %s OR complainant_name LIKE %s OR stud_id LIKE %s)"
            params.extend([like, like, like, like])
        if student.strip():
            like = f"%{student.strip()}%"
            sql += " AND (stud_id LIKE %s OR complainant_name LIKE %s)"
            params.extend([like, like])
        if complainant_type.strip():
            sql += " AND complainant_type = %s"
            params.append(complainant_type.strip())
        if status.strip():
            sql += " AND status = %s"
            params.append(status.strip())
        else:
            sql += " AND COALESCE(status, 'open') <> 'archived'"
        if priority.strip():
            sql += " AND priority = %s"
            params.append(priority.strip())
        if category.strip():
            sql += " AND category = %s"
            params.append(category.strip())
        if department.strip():
            sql += " AND department = %s"
            params.append(department.strip())
        normalized_from = _normalize_date(date_from)
        normalized_to = _normalize_date(date_to)
        if normalized_from:
            sql += " AND DATE(COALESCE(date_filed, created_at)) >= %s"
            params.append(normalized_from)
        if normalized_to:
            sql += " AND DATE(COALESCE(date_filed, created_at)) <= %s"
            params.append(normalized_to)
        sql += " ORDER BY CASE WHEN status = 'resolved' THEN 1 ELSE 0 END, updated_at DESC, id DESC"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "tickets": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/grievances/tickets")
def create_grievance_ticket(payload: GrievancePayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        course = ""
        section = ""
        if payload.stud_id.strip():
            student = _ensure_student_exists(cursor, payload.stud_id.strip())
            course = student.get("Course") or ""
            section = student.get("Section") or ""

        write_cursor = conn.cursor()
        write_cursor.execute(
            """
            INSERT INTO grievance_tickets
                (stud_id, parent_username, course, section, complainant_name, complainant_type, category, priority,
                 title, description, assigned_to, status, source_channel, resolution_notes, resolved_at,
                 sub_category, department, internal_notes, follow_up_date, due_date, date_filed, escalation_level,
                 closure_reason)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.stud_id.strip(),
                payload.parent_username.strip(),
                course,
                section,
                payload.complainant_name.strip(),
                payload.complainant_type.strip() or "student",
                payload.category.strip(),
                payload.priority.strip() or "medium",
                payload.title.strip(),
                payload.description.strip(),
                payload.assigned_to.strip(),
                payload.status.strip() or "open",
                payload.source_channel.strip() or "manual",
                payload.resolution_notes.strip(),
                datetime.now() if payload.status.strip() in ("resolved", "closed") else None,
                payload.sub_category.strip(),
                payload.department.strip(),
                payload.internal_notes.strip(),
                _normalize_date(payload.follow_up_date),
                _normalize_date(payload.due_date),
                _normalize_date(payload.date_filed),
                payload.escalation_level.strip(),
                payload.closure_reason.strip(),
            ),
        )
        ticket_id = write_cursor.lastrowid
        conn.commit()

        ticket = {
            "stud_id": payload.stud_id.strip(),
            "parent_username": payload.parent_username.strip(),
            "title": payload.title.strip(),
            "assigned_to": payload.assigned_to.strip(),
            "status": payload.status.strip() or "open",
            "resolution_notes": payload.resolution_notes.strip(),
        }
        _create_grievance_notification(conn, ticket, "created")

        return {"status": "success", "message": "Grievance ticket created", "ticket_id": ticket_id}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/grievances/tickets/{ticket_id}")
def update_grievance_ticket(ticket_id: int, payload: GrievancePayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id, stud_id, parent_username FROM grievance_tickets WHERE id = %s LIMIT 1", (ticket_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Ticket not found")

        course = ""
        section = ""
        stud_id = payload.stud_id.strip() or str(existing.get("stud_id") or "").strip()
        if stud_id:
            student = _ensure_student_exists(cursor, stud_id)
            course = student.get("Course") or ""
            section = student.get("Section") or ""

        write_cursor = conn.cursor()
        resolved_at = datetime.now() if payload.status.strip() in ("resolved", "closed") else None
        write_cursor.execute(
            """
            UPDATE grievance_tickets
            SET stud_id = %s,
                parent_username = %s,
                course = %s,
                section = %s,
                complainant_name = %s,
                complainant_type = %s,
                category = %s,
                priority = %s,
                title = %s,
                description = %s,
                assigned_to = %s,
                status = %s,
                source_channel = %s,
                resolution_notes = %s,
                resolved_at = %s,
                sub_category = %s,
                department = %s,
                internal_notes = %s,
                follow_up_date = %s,
                due_date = %s,
                date_filed = %s,
                escalation_level = %s,
                closure_reason = %s
            WHERE id = %s
            """,
            (
                stud_id,
                payload.parent_username.strip(),
                course,
                section,
                payload.complainant_name.strip(),
                payload.complainant_type.strip() or "student",
                payload.category.strip(),
                payload.priority.strip() or "medium",
                payload.title.strip(),
                payload.description.strip(),
                payload.assigned_to.strip(),
                payload.status.strip() or "open",
                payload.source_channel.strip() or "manual",
                payload.resolution_notes.strip(),
                resolved_at,
                payload.sub_category.strip(),
                payload.department.strip(),
                payload.internal_notes.strip(),
                _normalize_date(payload.follow_up_date),
                _normalize_date(payload.due_date),
                _normalize_date(payload.date_filed),
                payload.escalation_level.strip(),
                payload.closure_reason.strip(),
                ticket_id,
            ),
        )
        conn.commit()

        ticket = {
            "stud_id": stud_id,
            "parent_username": payload.parent_username.strip(),
            "title": payload.title.strip(),
            "assigned_to": payload.assigned_to.strip(),
            "status": payload.status.strip() or "open",
            "resolution_notes": payload.resolution_notes.strip(),
        }
        _create_grievance_notification(conn, ticket, "resolved" if ticket["status"] == "resolved" else "updated")

        return {"status": "success", "message": "Grievance ticket updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/grievances/tickets/{ticket_id}/status")
@router.patch("/grievances/tickets/{ticket_id}/status")
def update_grievance_ticket_status(ticket_id: int, payload: GrievanceStatusPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM grievance_tickets WHERE id = %s LIMIT 1", (ticket_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Ticket not found")
        status = (payload.status or "open").strip()
        resolved_at = datetime.now() if status in ("resolved", "closed") else None
        conn.cursor().execute(
            """
            UPDATE grievance_tickets
            SET status = %s, resolution_notes = %s, closure_reason = %s, resolved_at = %s
            WHERE id = %s
            """,
            (status, payload.resolution_notes.strip(), payload.closure_reason.strip(), resolved_at, ticket_id),
        )
        conn.commit()
        return {"status": "success", "message": "Ticket status updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/grievances/tickets/{ticket_id}/archive")
@router.patch("/grievances/tickets/{ticket_id}/archive")
def archive_grievance_ticket(ticket_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE grievance_tickets SET status = 'archived', archived_at = NOW() WHERE id = %s",
            (ticket_id,),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Ticket not found")
        conn.commit()
        return {"status": "success", "message": "Ticket archived"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/grievances/tickets/{ticket_id}/restore")
@router.patch("/grievances/tickets/{ticket_id}/restore")
def restore_grievance_ticket(ticket_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE grievance_tickets SET status = 'open', archived_at = NULL WHERE id = %s",
            (ticket_id,),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Ticket not found")
        conn.commit()
        return {"status": "success", "message": "Ticket restored"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/grievances/tickets/{ticket_id}")
def delete_grievance_ticket(ticket_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM grievance_tickets WHERE id = %s", (ticket_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Ticket not found")
        conn.commit()
        return {"status": "success", "message": "Ticket deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()
