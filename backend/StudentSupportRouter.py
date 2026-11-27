"""Student-linked meetings, feedback and actions, alongside existing grievances."""
from datetime import date, datetime, time, timedelta
import json
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from StudentWellbeingRouter import _get_conn, _ensure_student_exists, ensure_student_wellbeing_tables
from AuthRouter import require_roles
import database

router = APIRouter(prefix="/api/student-support", tags=["Student Support"])
access = require_roles("admin")

class Action(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    owner: str = Field(min_length=1, max_length=180)
    due_date: date
    status: Literal["open", "in_progress", "awaiting_parent", "completed", "cancelled"] = "open"
    outcome: str = Field(default="", max_length=4000)
    owner_role: Literal["staff", "teacher", "parent", "student"] = "staff"
    owner_username: str = Field(default="", max_length=90)

    @model_validator(mode="after")
    def validate_action(self):
        if not self.text.strip() or not self.owner.strip():
            raise ValueError("Action and owner are required")
        if self.status == "completed" and not self.outcome.strip():
            raise ValueError("Completed actions require an outcome")
        return self


class ContactAttempt(BaseModel):
    occurred_at: datetime
    channel: Literal["phone", "email", "in_person", "portal", "other"] = "phone"
    result: Literal["contacted", "no_answer", "callback_requested", "message_left", "declined"] = "contacted"
    notes: str = Field(min_length=1, max_length=4000)

    @model_validator(mode="after")
    def validate_notes(self):
        if not self.notes.strip():
            raise ValueError("Contact notes are required")
        return self


class VersionPayload(BaseModel):
    version: int = Field(ge=1)


class SupportPayload(BaseModel):
    stud_id: str = Field(min_length=1, max_length=45)
    kind: Literal["meeting", "feedback"] = "meeting"
    title: str = Field(min_length=1, max_length=180)
    meeting_date: date
    teacher: str = Field(min_length=1, max_length=180)
    participants: str = Field(default="", max_length=1000)
    mode: Literal["in_person", "phone", "online"] = "in_person"
    status: Literal["scheduled", "completed", "absent", "rescheduled", "cancelled"] = "scheduled"
    strengths: str = Field(default="", max_length=8000)
    concerns: str = Field(default="", max_length=8000)
    parent_feedback: str = Field(default="", max_length=8000)
    student_feedback: str = Field(default="", max_length=8000)
    internal_notes: str = Field(default="", max_length=8000)
    parent_summary: str = Field(default="", max_length=8000)
    next_review: date | None = None
    grievance_id: int | None = Field(default=None, gt=0)
    actions: list[Action] = Field(default_factory=list, max_length=50)
    version: int | None = Field(default=None, ge=1)
    start_time: time | None = None
    duration_minutes: int = Field(default=15, ge=5, le=240)
    location: str = Field(default="", max_length=500)
    agenda: str = Field(default="", max_length=8000)
    category: Literal["general", "academic", "attendance", "behaviour", "wellbeing", "appreciation", "other"] = "general"
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    parent_response: Literal["invited", "confirmed", "declined", "no_response"] = "invited"
    attendance: Literal["unmarked", "present", "absent"] = "unmarked"
    acknowledged_by: str = Field(default="", max_length=180)
    acknowledged_on: date | None = None
    parent_rating: int | None = Field(default=None, ge=1, le=5)
    contacts: list[ContactAttempt] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def validate_record(self):
        if not all(v.strip() for v in (self.stud_id, self.title, self.teacher)):
            raise ValueError("Student, title and teacher are required")
        if self.start_time:
            if self.start_time.tzinfo or self.start_time.second or self.start_time.microsecond:
                raise ValueError("Use school local time in HH:MM format")
            if self.start_time.hour * 60 + self.start_time.minute + self.duration_minutes >= 1440:
                raise ValueError("Meeting must finish before midnight")
        if bool(self.acknowledged_by.strip()) != bool(self.acknowledged_on):
            raise ValueError("Parent acknowledgement requires both a name and date")
        if self.status == "absent" and self.attendance == "present":
            raise ValueError("Absent meetings cannot have present attendance")
        return self

def ensure_support_tables(conn):
    cursor = conn.cursor()
    try:
        cursor.execute("""CREATE TABLE IF NOT EXISTS student_support_records (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            stud_id VARCHAR(45) NOT NULL,
            kind VARCHAR(20) NOT NULL,
            teacher VARCHAR(180) NOT NULL,
            meeting_date DATE NOT NULL,
            status VARCHAR(30) NOT NULL,
            grievance_id INT DEFAULT NULL,
            details LONGTEXT NOT NULL,
            created_by VARCHAR(180) NOT NULL,
            updated_by VARCHAR(180) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_support_student (stud_id, meeting_date),
            KEY idx_support_teacher (teacher, status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        database._ensure_columns(cursor, "student_support_records", {
            "version": "version INT NOT NULL DEFAULT 1",
            "start_at": "start_at TIME DEFAULT NULL",
            "end_at": "end_at TIME DEFAULT NULL",
            "archived_at": "archived_at TIMESTAMP NULL DEFAULT NULL",
            "deleted_at": "deleted_at TIMESTAMP NULL DEFAULT NULL",
            "notes_revision": "notes_revision INT NOT NULL DEFAULT 1",
        })
        cursor.execute("""CREATE TABLE IF NOT EXISTS student_support_history (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            record_id INT NOT NULL,
            action VARCHAR(30) NOT NULL,
            actor VARCHAR(180) NOT NULL,
            snapshot LONGTEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            KEY idx_support_history (record_id, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS student_support_day_locks (
            teacher VARCHAR(180) NOT NULL,
            meeting_date DATE NOT NULL,
            PRIMARY KEY (teacher, meeting_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS student_support_responses (
            record_id INT NOT NULL,
            audience VARCHAR(20) NOT NULL,
            username VARCHAR(90) NOT NULL,
            feedback TEXT,
            parent_rating INT DEFAULT NULL,
            parent_response VARCHAR(30) DEFAULT NULL,
            acknowledged_revision INT DEFAULT NULL,
            acknowledged_at DATETIME DEFAULT NULL,
            version INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (record_id, audience, username)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        conn.commit()
    finally:
        cursor.close()

def decode_record(row):
    row = dict(row)
    details = json.loads(row.pop("details"))
    row.pop("start_at", None)
    row.pop("end_at", None)
    return {**details, **row}


def read_portal_responses(cursor, record_id):
    cursor.execute("""SELECT audience,username,feedback,parent_rating,parent_response,acknowledged_revision,
        acknowledged_at,version FROM student_support_responses WHERE record_id=%s ORDER BY audience,username""", (record_id,))
    return cursor.fetchall()


def read_support_records(cursor, stud_id="", teacher="", course="", section="", *,
                         q="", status="", priority="", date_from=None, date_to=None, scope="active"):
    sql = """SELECT r.*, s.Stud_Name AS student_name, s.Course AS course, s.Section AS section
             FROM student_support_records r JOIN studfulldetails s ON s.Stud_ID=r.stud_id WHERE 1=1"""
    params = []
    for column, value in (("r.stud_id", stud_id), ("r.teacher", teacher), ("s.Course", course), ("s.Section", section)):
        if value:
            sql += f" AND {column}=%s"
            params.append(value)
    if scope == "deleted":
        sql += " AND r.deleted_at IS NOT NULL"
    elif scope == "archived":
        sql += " AND r.deleted_at IS NULL AND r.archived_at IS NOT NULL"
    elif scope == "history":
        # Student 360 retains archived meeting history, while trash is excluded.
        sql += " AND r.deleted_at IS NULL"
    else:
        sql += " AND r.deleted_at IS NULL AND r.archived_at IS NULL"
    for column, value in (("r.status", status), ("COALESCE(JSON_UNQUOTE(JSON_EXTRACT(r.details, '$.priority')), 'medium')", priority)):
        if value:
            sql += f" AND {column}=%s"
            params.append(value)
    if q.strip():
        sql += " AND (r.details LIKE %s OR s.Stud_Name LIKE %s OR r.stud_id LIKE %s)"
        params.extend([f"%{q.strip()}%"] * 3)
    if date_from:
        sql += " AND r.meeting_date >= %s"
        params.append(date_from)
    if date_to:
        sql += " AND r.meeting_date <= %s"
        params.append(date_to)
    cursor.execute(sql + " ORDER BY r.meeting_date DESC, r.id DESC", tuple(params))
    records = [decode_record(row) for row in cursor.fetchall()]
    for record in records:
        record["portal_responses"] = read_portal_responses(cursor, record["id"])
    return records

@router.get("/records")
def list_records(stud_id: str = "", teacher: str = "", course: str = "", section: str = "",
                 q: str = "", status: str = "", priority: str = "", date_from: date | None = None,
                 date_to: date | None = None, scope: Literal["active", "archived", "deleted"] = "active",
                 user: dict = Depends(access)):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(400, "From date must not be after To date")
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        cursor = conn.cursor(dictionary=True)
        return {"status": "success", "records": read_support_records(cursor, stud_id, teacher, course, section,
                q=q, status=status, priority=priority, date_from=date_from, date_to=date_to, scope=scope)}
    finally:
        conn.close()

def actor_name(user):
    return str(user.get("username") or user.get("id") or "admin")


def record_history(cursor, record_id, action, user, snapshot):
    cursor.execute("INSERT INTO student_support_history (record_id,action,actor,snapshot) VALUES (%s,%s,%s,%s)",
                   (record_id, action, actor_name(user), json.dumps(snapshot, default=str, ensure_ascii=False)))


def lock_record(cursor, record_id, version):
    cursor.execute("SELECT * FROM student_support_records WHERE id=%s FOR UPDATE", (record_id,))
    existing = cursor.fetchone()
    if not existing:
        raise HTTPException(404, "Support record not found")
    if version is None or version != existing["version"]:
        raise HTTPException(409, "Record changed. Reload it before saving to preserve the latest changes.")
    return existing


def check_slot(cursor, payload, record_id=None):
    start_at = end_at = None
    if payload.kind == "meeting" and payload.start_time:
        start_at = payload.start_time.strftime("%H:%M:%S")
        end_at = (datetime.combine(payload.meeting_date, payload.start_time) + timedelta(minutes=payload.duration_minutes)).strftime("%H:%M:%S")
        if payload.status in ("scheduled", "rescheduled"):
            teacher = payload.teacher.strip()
            cursor.execute("INSERT IGNORE INTO student_support_day_locks (teacher,meeting_date) VALUES (%s,%s)", (teacher, payload.meeting_date))
            cursor.execute("SELECT teacher FROM student_support_day_locks WHERE teacher=%s AND meeting_date=%s FOR UPDATE", (teacher, payload.meeting_date))
            cursor.fetchone()
            cursor.execute("""SELECT id FROM student_support_records WHERE teacher=%s AND meeting_date=%s
                AND kind='meeting' AND status IN ('scheduled','rescheduled')
                AND deleted_at IS NULL AND archived_at IS NULL
                AND start_at < %s AND end_at > %s AND id <> %s LIMIT 1""",
                (teacher, payload.meeting_date, end_at, start_at, record_id or 0))
            if cursor.fetchone():
                raise HTTPException(409, "Teacher already has a meeting in this time slot")
    return start_at, end_at


def save_record(payload, user, record_id=None):
    conn = _get_conn()
    try:
        ensure_student_wellbeing_tables(conn)
        ensure_support_tables(conn)
        conn.start_transaction(isolation_level="READ COMMITTED")
        cursor = conn.cursor(dictionary=True)
        _ensure_student_exists(cursor, payload.stud_id.strip())
        if record_id is not None:
            existing = lock_record(cursor, record_id, payload.version)
            if existing.get("deleted_at") or existing.get("archived_at"):
                raise HTTPException(409, "Restore this record before editing")
        if payload.grievance_id:
            cursor.execute("SELECT id FROM grievance_tickets WHERE id=%s AND stud_id=%s", (payload.grievance_id, payload.stud_id.strip()))
            if not cursor.fetchone():
                raise HTTPException(400, "Linked grievance must belong to this student")
        for action in payload.actions:
            target = action.owner_username.strip()
            if action.owner_role == "teacher" and target and target.casefold() != payload.teacher.strip().casefold():
                raise HTTPException(400, "Teacher actions must be assigned to the meeting teacher")
            if action.owner_role == "parent" and target:
                cursor.execute("SELECT stud_id FROM Parent_Student_Map WHERE parent_username=%s AND stud_id=%s LIMIT 1",
                               (target, payload.stud_id.strip()))
                if not cursor.fetchone():
                    raise HTTPException(400, "Parent action owner must be linked to this student")
        start_at, end_at = check_slot(cursor, payload, record_id)
        details = payload.model_dump(mode="json", exclude={"version"})
        version = 1 if record_id is None else existing["version"] + 1
        values = (payload.stud_id.strip(), payload.kind, payload.teacher.strip(), payload.meeting_date,
                  payload.status, payload.grievance_id, json.dumps(details, ensure_ascii=False), actor_name(user), start_at, end_at)
        if record_id is None:
            cursor.execute("""INSERT INTO student_support_records
                (stud_id,kind,teacher,meeting_date,status,grievance_id,details,updated_by,start_at,end_at,created_by)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""", values + (actor_name(user),))
            record_id = cursor.lastrowid
        else:
            cursor.execute("""UPDATE student_support_records SET stud_id=%s,kind=%s,teacher=%s,meeting_date=%s,
                status=%s,grievance_id=%s,details=%s,updated_by=%s,start_at=%s,end_at=%s,version=version+1,notes_revision=notes_revision+1 WHERE id=%s""", values + (record_id,))
        record_history(cursor, record_id, "created" if version == 1 else "updated", user, {**details, "version": version})
        conn.commit()
        return {"status": "success", "record_id": record_id, "version": version}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

@router.post("/records")
def create_record(payload: SupportPayload, user: dict = Depends(access)):
    return save_record(payload, user)

@router.put("/records/{record_id}")
def update_record(record_id: int, payload: SupportPayload, user: dict = Depends(access)):
    return save_record(payload, user, record_id)


@router.get("/records/{record_id}")
def get_record(record_id: int, user: dict = Depends(access)):
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM student_support_records WHERE id=%s", (record_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Support record not found")
        record = decode_record(row)
        record["portal_responses"] = read_portal_responses(cursor,record_id)
        return {"status": "success", "record": record}
    finally:
        conn.close()


@router.get("/records/{record_id}/history")
def get_history(record_id: int, user: dict = Depends(access)):
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM student_support_records WHERE id=%s", (record_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "Support record not found")
        cursor.execute("SELECT id, action, actor, snapshot, created_at FROM student_support_history WHERE record_id=%s ORDER BY id DESC", (record_id,))
        return {"status": "success", "history": [{**r, "snapshot": json.loads(r["snapshot"])} for r in cursor.fetchall()]}
    finally:
        conn.close()


def change_lifecycle(record_id, payload, user, action):
    conn = _get_conn()
    try:
        ensure_support_tables(conn)
        conn.start_transaction(isolation_level="READ COMMITTED")
        cursor = conn.cursor(dictionary=True)
        existing = lock_record(cursor, record_id, payload.version)
        if action in ("archived", "deleted") and existing.get("deleted_at"):
            raise HTTPException(409, "Record is already deleted")
        if action == "archived" and existing.get("archived_at"):
            raise HTTPException(409, "Record is already archived")
        if action == "restored":
            if not existing.get("deleted_at") and not existing.get("archived_at"):
                raise HTTPException(409, "Record is already active")
            _ensure_student_exists(cursor, existing["stud_id"])
            check_slot(cursor, SupportPayload(**json.loads(existing["details"])), record_id)
            clause = "archived_at=NULL, deleted_at=NULL"
        elif action == "archived":
            clause = "archived_at=CURRENT_TIMESTAMP"
        else:
            clause = "deleted_at=CURRENT_TIMESTAMP"
        cursor.execute(f"UPDATE student_support_records SET {clause}, version=version+1, updated_by=%s WHERE id=%s", (actor_name(user), record_id))
        cursor.execute("SELECT * FROM student_support_records WHERE id=%s", (record_id,))
        snapshot = decode_record(cursor.fetchone())
        record_history(cursor, record_id, action, user, snapshot)
        conn.commit()
        return {"status": "success", "record_id": record_id, "version": snapshot["version"]}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/records/{record_id}/archive")
def archive_record(record_id: int, payload: VersionPayload, user: dict = Depends(access)):
    return change_lifecycle(record_id, payload, user, "archived")


@router.post("/records/{record_id}/restore")
def restore_record(record_id: int, payload: VersionPayload, user: dict = Depends(access)):
    return change_lifecycle(record_id, payload, user, "restored")


@router.delete("/records/{record_id}")
def delete_record(record_id: int, version: int = Query(ge=1), user: dict = Depends(access)):
    """Move a record to trash while preserving its history and allowing recovery."""
    return change_lifecycle(record_id, VersionPayload(version=version), user, "deleted")
