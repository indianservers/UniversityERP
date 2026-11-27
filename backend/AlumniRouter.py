"""Tenant-scoped alumni profiles and engagement records.

Alumni rows reference the existing student identifier; they do not duplicate the
student register or create a second identity system.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
import json
from AuthRouter import get_current_user

router = APIRouter(prefix="/api/alumni", tags=["Alumni"])


class AlumniProfile(BaseModel):
    student_id: str = Field(min_length=1, max_length=80)
    username: Optional[str] = Field(default=None, max_length=120)
    graduation_year: Optional[int] = Field(default=None, ge=1900, le=2200)
    programme: Optional[str] = Field(default=None, max_length=160)
    employer: Optional[str] = Field(default=None, max_length=180)
    job_title: Optional[str] = Field(default=None, max_length=160)
    city: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=180)
    phone: Optional[str] = Field(default=None, max_length=40)
    linkedin_url: Optional[str] = Field(default=None, max_length=500)
    consent_to_contact: bool = True
    notes: Optional[str] = Field(default=None, max_length=2000)


class AlumniEvent(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    event_date: str = Field(min_length=8, max_length=20)
    location: Optional[str] = Field(default=None, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)


class EventRegistration(BaseModel):
    profile_id: int = Field(gt=0)
    response: str = Field(default="registered", pattern="^(registered|attended|cancelled)$")


class MentorshipRequest(BaseModel):
    mentor_profile_id: int = Field(gt=0)
    mentee_student_id: str = Field(min_length=1, max_length=80)
    focus_area: Optional[str] = Field(default=None, max_length=200)
    notes: Optional[str] = Field(default=None, max_length=2000)


class MentorshipUpdate(BaseModel):
    status: str = Field(default="requested", pattern="^(requested|accepted|active|completed|declined|cancelled)$")
    notes: Optional[str] = Field(default=None, max_length=2000)


class AlumniDonation(BaseModel):
    profile_id: int = Field(gt=0)
    amount: float = Field(gt=0)
    purpose: str = Field(min_length=2, max_length=160)
    payment_reference: Optional[str] = Field(default=None, max_length=160)
    status: str = Field(default="pledged", pattern="^(pledged|received|refunded|cancelled)$")


class AlumniDonationUpdate(BaseModel):
    status: str = Field(pattern="^(pledged|received|refunded|cancelled)$")
    payment_reference: Optional[str] = Field(default=None, max_length=160)


def ensure_tables(conn):
    cursor = conn.cursor()
    try:
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_alumni_profiles (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            school_id VARCHAR(80) NOT NULL,
            student_id VARCHAR(80) NOT NULL,
            username VARCHAR(120) DEFAULT NULL,
            graduation_year SMALLINT DEFAULT NULL,
            programme VARCHAR(160) DEFAULT NULL,
            employer VARCHAR(180) DEFAULT NULL,
            job_title VARCHAR(160) DEFAULT NULL,
            city VARCHAR(100) DEFAULT NULL,
            email VARCHAR(180) DEFAULT NULL,
            phone VARCHAR(40) DEFAULT NULL,
            linkedin_url VARCHAR(500) DEFAULT NULL,
            consent_to_contact BOOLEAN NOT NULL DEFAULT TRUE,
            notes VARCHAR(2000) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_alumni_school_student(school_id, student_id),
            KEY idx_alumni_school_search(school_id, graduation_year, programme)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_alumni_events (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, school_id VARCHAR(80) NOT NULL,
            title VARCHAR(200) NOT NULL, event_date VARCHAR(20) NOT NULL,
            location VARCHAR(200) DEFAULT NULL, description VARCHAR(2000) DEFAULT NULL,
            created_by VARCHAR(120) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            KEY idx_alumni_events_school_date(school_id,event_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_alumni_event_registrations (
            event_id BIGINT NOT NULL, profile_id BIGINT NOT NULL, response VARCHAR(20) NOT NULL DEFAULT 'registered',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY(event_id,profile_id),
            CONSTRAINT fk_alumni_event_registration_event FOREIGN KEY(event_id) REFERENCES university_alumni_events(id) ON DELETE CASCADE,
            CONSTRAINT fk_alumni_event_registration_profile FOREIGN KEY(profile_id) REFERENCES university_alumni_profiles(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_alumni_audit (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, school_id VARCHAR(80) NOT NULL,
            actor_username VARCHAR(120) NOT NULL, action VARCHAR(40) NOT NULL,
            record_type VARCHAR(40) NOT NULL, record_id BIGINT DEFAULT NULL, detail JSON DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            KEY idx_alumni_audit_school_time(school_id,created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_alumni_mentorships (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, school_id VARCHAR(80) NOT NULL,
            mentor_profile_id BIGINT NOT NULL, mentee_student_id VARCHAR(80) NOT NULL,
            focus_area VARCHAR(200) DEFAULT NULL, notes VARCHAR(2000) DEFAULT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'requested',
            created_by VARCHAR(120) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_alumni_mentorship_school_status(school_id,status),
            CONSTRAINT fk_alumni_mentorship_mentor FOREIGN KEY(mentor_profile_id) REFERENCES university_alumni_profiles(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS university_alumni_donations (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, school_id VARCHAR(80) NOT NULL,
            profile_id BIGINT NOT NULL, amount DECIMAL(14,2) NOT NULL,
            purpose VARCHAR(160) NOT NULL, payment_reference VARCHAR(160) DEFAULT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'pledged', created_by VARCHAR(120) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_alumni_donations_school_status(school_id,status),
            CONSTRAINT fk_alumni_donation_profile FOREIGN KEY(profile_id) REFERENCES university_alumni_profiles(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        conn.commit()
    finally:
        cursor.close()


def _school_id(user):
    return str(user.get("school_id") or user.get("college_code") or user.get("school_code") or "university")


def _can_manage(user):
    return str(user.get("role") or "").lower() in {"admin", "university_admin", "college_admin", "university_member"}


def _connection():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    ensure_tables(conn)
    return conn


def _audit(cursor, user, action, record_type, record_id=None, detail=None):
    cursor.execute("""INSERT INTO university_alumni_audit
        (school_id,actor_username,action,record_type,record_id,detail) VALUES(%s,%s,%s,%s,%s,%s)""",
        (_school_id(user), user.get("username") or "unknown", action, record_type, record_id,
         json.dumps(detail or {}, ensure_ascii=False)))


def _assert_student_reference(cursor, student_id: str) -> None:
    """Reuse the canonical student register when it is available; never create an alumni identity copy."""
    if not database._table_exists(cursor, "studfulldetails"):
        return
    cursor.execute("SELECT 1 FROM studfulldetails WHERE Stud_ID=%s LIMIT 1", (student_id,))
    if cursor.fetchone() is None:
        raise HTTPException(422, "Student ID must reference an existing student record")


@router.get("/profiles")
def list_alumni(search: str = Query(default="", max_length=120), limit: int = Query(default=100, ge=1, le=500), user: dict = Depends(get_current_user)):
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            term = f"%{search.strip()}%"
            sql = """SELECT * FROM university_alumni_profiles
                WHERE school_id=%s AND (%s='' OR student_id LIKE %s OR username LIKE %s OR programme LIKE %s OR employer LIKE %s)"""
            params = [_school_id(user), search.strip(), term, term, term, term]
            if not _can_manage(user):
                sql += " AND username=%s"
                params.append(user.get("username"))
            sql += " ORDER BY updated_at DESC, id DESC LIMIT %s"
            params.append(limit)
            cursor.execute(sql, tuple(params))
            return {"profiles": cursor.fetchall(), "count": cursor.rowcount}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/profiles", status_code=201)
def create_alumni(payload: AlumniProfile, user: dict = Depends(get_current_user)):
    if not _can_manage(user) and str(user.get("role") or "").lower() != "alumni":
        raise HTTPException(403, "Alumni management access required")
    if not _can_manage(user) and payload.username and payload.username != user.get("username"):
        raise HTTPException(403, "You may only create your own alumni profile")
    conn = _connection()
    try:
        cursor = conn.cursor()
        try:
            _assert_student_reference(cursor, payload.student_id)
            cursor.execute("""INSERT INTO university_alumni_profiles
                (school_id,student_id,username,graduation_year,programme,employer,job_title,city,email,phone,linkedin_url,consent_to_contact,notes)
                VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (_school_id(user), payload.student_id, payload.username or user.get("username"), payload.graduation_year,
                 payload.programme, payload.employer, payload.job_title, payload.city, payload.email, payload.phone,
                 payload.linkedin_url, payload.consent_to_contact, payload.notes))
            _audit(cursor, user, "created", "profile", cursor.lastrowid, {"student_id": payload.student_id})
            conn.commit()
            return {"status": "created", "id": cursor.lastrowid}
        except Exception as exc:
            conn.rollback()
            if "Duplicate" in str(exc):
                raise HTTPException(409, "An alumni profile already exists for this student") from exc
            raise
        finally:
            cursor.close()
    finally:
        conn.close()


@router.put("/profiles/{profile_id}")
def update_alumni(profile_id: int, payload: AlumniProfile, user: dict = Depends(get_current_user)):
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM university_alumni_profiles WHERE id=%s AND school_id=%s", (profile_id, _school_id(user)))
            row = cursor.fetchone()
            if not row:
                raise HTTPException(404, "Alumni profile not found")
            if not _can_manage(user) and row.get("username") != user.get("username"):
                raise HTTPException(403, "You may only update your own alumni profile")
            if payload.student_id != row.get("student_id"):
                _assert_student_reference(cursor, payload.student_id)
            cursor.execute("""UPDATE university_alumni_profiles SET student_id=%s,username=%s,graduation_year=%s,programme=%s,
                employer=%s,job_title=%s,city=%s,email=%s,phone=%s,linkedin_url=%s,consent_to_contact=%s,notes=%s WHERE id=%s AND school_id=%s""",
                (payload.student_id, payload.username or row.get("username"), payload.graduation_year, payload.programme,
                 payload.employer, payload.job_title, payload.city, payload.email, payload.phone, payload.linkedin_url,
                 payload.consent_to_contact, payload.notes, profile_id, _school_id(user)))
            _audit(cursor, user, "updated", "profile", profile_id, {"student_id": payload.student_id})
            conn.commit()
            return {"status": "updated", "id": profile_id}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.get("/events")
def list_events(user: dict = Depends(get_current_user)):
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM university_alumni_events WHERE school_id=%s ORDER BY event_date DESC,id DESC", (_school_id(user),))
            return {"events": cursor.fetchall()}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/events", status_code=201)
def create_event(payload: AlumniEvent, user: dict = Depends(get_current_user)):
    if not _can_manage(user):
        raise HTTPException(403, "Alumni event management access required")
    conn = _connection()
    try:
        cursor = conn.cursor()
        try:
            cursor.execute("INSERT INTO university_alumni_events(school_id,title,event_date,location,description,created_by) VALUES(%s,%s,%s,%s,%s,%s)",
                           (_school_id(user), payload.title, payload.event_date, payload.location, payload.description, user.get("username") or "unknown"))
            _audit(cursor, user, "created", "event", cursor.lastrowid, {"title": payload.title})
            conn.commit()
            return {"status": "created", "id": cursor.lastrowid}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/events/{event_id}/registrations")
def register_event(event_id: int, payload: EventRegistration, user: dict = Depends(get_current_user)):
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id FROM university_alumni_events WHERE id=%s AND school_id=%s", (event_id, _school_id(user)))
            if not cursor.fetchone():
                raise HTTPException(404, "Alumni event not found")
            cursor.execute("SELECT id,username FROM university_alumni_profiles WHERE id=%s AND school_id=%s", (payload.profile_id, _school_id(user)))
            profile = cursor.fetchone()
            if not profile or (not _can_manage(user) and profile.get("username") != user.get("username")):
                raise HTTPException(403, "You may only register your own alumni profile")
            cursor.execute("""INSERT INTO university_alumni_event_registrations(event_id,profile_id,response) VALUES(%s,%s,%s)
                ON DUPLICATE KEY UPDATE response=VALUES(response)""", (event_id, payload.profile_id, payload.response))
            _audit(cursor, user, "registered", "event_registration", event_id, {"profile_id": payload.profile_id, "response": payload.response})
            conn.commit()
            return {"status": "registered", "event_id": event_id, "profile_id": payload.profile_id, "response": payload.response}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.get("/mentorships")
def list_mentorships(user: dict = Depends(get_current_user)):
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("""SELECT m.*,p.student_id AS mentor_student_id,p.username AS mentor_username
                FROM university_alumni_mentorships m JOIN university_alumni_profiles p ON p.id=m.mentor_profile_id
                WHERE m.school_id=%s ORDER BY m.updated_at DESC,m.id DESC""", (_school_id(user),))
            rows = cursor.fetchall()
            if not _can_manage(user):
                rows = [row for row in rows if row.get("mentor_username") == user.get("username")]
            return {"mentorships": rows}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/mentorships", status_code=201)
def create_mentorship(payload: MentorshipRequest, user: dict = Depends(get_current_user)):
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id,username FROM university_alumni_profiles WHERE id=%s AND school_id=%s", (payload.mentor_profile_id, _school_id(user)))
            mentor = cursor.fetchone()
            if not mentor or (not _can_manage(user) and mentor.get("username") != user.get("username")):
                raise HTTPException(403, "You may only create mentorship from your own alumni profile")
            _assert_student_reference(cursor, payload.mentee_student_id)
            cursor.execute("""INSERT INTO university_alumni_mentorships
                (school_id,mentor_profile_id,mentee_student_id,focus_area,notes,status,created_by) VALUES(%s,%s,%s,%s,%s,'requested',%s)""",
                (_school_id(user), payload.mentor_profile_id, payload.mentee_student_id, payload.focus_area, payload.notes, user.get("username") or "unknown"))
            _audit(cursor, user, "created", "mentorship", cursor.lastrowid, payload.model_dump())
            conn.commit()
            return {"status": "created", "id": cursor.lastrowid}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.put("/mentorships/{mentorship_id}")
def update_mentorship(mentorship_id: int, payload: MentorshipUpdate, user: dict = Depends(get_current_user)):
    if not _can_manage(user):
        raise HTTPException(403, "Mentorship management access required")
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id FROM university_alumni_mentorships WHERE id=%s AND school_id=%s", (mentorship_id, _school_id(user)))
            if not cursor.fetchone():
                raise HTTPException(404, "Mentorship record not found")
            cursor.execute("UPDATE university_alumni_mentorships SET status=%s,notes=%s WHERE id=%s AND school_id=%s", (payload.status, payload.notes, mentorship_id, _school_id(user)))
            _audit(cursor, user, "updated", "mentorship", mentorship_id, payload.model_dump())
            conn.commit()
            return {"status": "updated", "id": mentorship_id}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.get("/donations")
def list_donations(user: dict = Depends(get_current_user)):
    if not _can_manage(user) and str(user.get("role") or "").lower() != "alumni":
        raise HTTPException(403, "Alumni access required")
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            sql = """SELECT d.*,p.student_id,p.username FROM university_alumni_donations d
                JOIN university_alumni_profiles p ON p.id=d.profile_id WHERE d.school_id=%s"""
            params = [_school_id(user)]
            if not _can_manage(user):
                sql += " AND p.username=%s"; params.append(user.get("username"))
            cursor.execute(sql + " ORDER BY d.created_at DESC,d.id DESC", tuple(params))
            return {"donations": cursor.fetchall()}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/donations", status_code=201)
def create_donation(payload: AlumniDonation, user: dict = Depends(get_current_user)):
    if not _can_manage(user) and payload.status != "pledged":
        raise HTTPException(403, "Alumni users may only create pledged donations; institutional staff must update status")
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id,username FROM university_alumni_profiles WHERE id=%s AND school_id=%s", (payload.profile_id, _school_id(user)))
            profile = cursor.fetchone()
            if not profile or (not _can_manage(user) and profile.get("username") != user.get("username")):
                raise HTTPException(403, "You may only submit a donation for your own alumni profile")
            cursor.execute("""INSERT INTO university_alumni_donations
                (school_id,profile_id,amount,purpose,payment_reference,status,created_by) VALUES(%s,%s,%s,%s,%s,%s,%s)""",
                (_school_id(user), payload.profile_id, payload.amount, payload.purpose, payload.payment_reference, payload.status, user.get("username") or "unknown"))
            _audit(cursor, user, "created", "donation", cursor.lastrowid, payload.model_dump())
            conn.commit()
            return {"status": "created", "id": cursor.lastrowid}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.put("/donations/{donation_id}")
def update_donation(donation_id: int, payload: AlumniDonationUpdate, user: dict = Depends(get_current_user)):
    if not _can_manage(user):
        raise HTTPException(403, "Only institutional managers may update donation status")
    conn = _connection()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id FROM university_alumni_donations WHERE id=%s AND school_id=%s", (donation_id, _school_id(user)))
            if not cursor.fetchone():
                raise HTTPException(404, "Donation not found")
            cursor.execute("""UPDATE university_alumni_donations SET status=%s,payment_reference=%s
                WHERE id=%s AND school_id=%s""", (payload.status, payload.payment_reference, donation_id, _school_id(user)))
            _audit(cursor, user, "updated", "donation", donation_id, payload.model_dump())
            conn.commit()
            return {"status": "updated", "id": donation_id}
        finally:
            cursor.close()
    finally:
        conn.close()
