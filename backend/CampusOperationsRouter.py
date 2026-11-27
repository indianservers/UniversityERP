from __future__ import annotations

import json
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
import HostelWorkspace
import AdmissionsWorkflow as admissions
from AddStudent import StudentPayload, _save_students
from AuthRouter import require_roles

router = APIRouter(tags=["Campus Operations"])

ADMISSION_SOURCE_DEFAULTS = [
    ("Direct", "Walk-in", "Campus walk-in enquiry", "front_office", 1),
    ("Direct", "Phone Call", "Incoming admission call", "front_office", 1),
    ("Direct", "WhatsApp", "WhatsApp enquiry", "digital", 1),
    ("Digital", "Website", "Website enquiry form", "digital", 1),
    ("Digital", "Google Ads", "Paid search campaign", "marketing", 1),
    ("Digital", "Facebook", "Facebook lead campaign", "marketing", 1),
    ("Digital", "Instagram", "Instagram enquiry", "marketing", 1),
    ("Partner", "Education Consultancy", "Consultancy or admission partner", "partner", 1),
    ("Partner", "Admission Agent", "External admission agent", "partner", 1),
    ("Internal", "Faculty Referral", "Faculty generated lead", "faculty", 1),
    ("Internal", "Staff Referral", "Staff generated lead", "staff", 1),
    ("Referral", "Existing Parent", "Existing parent referral", "referral", 1),
    ("Referral", "Alumni Referral", "Alumni generated lead", "referral", 1),
    ("Event", "School Event", "Campus event or open house", "event", 1),
    ("Event", "Education Fair", "Education fair lead", "event", 1),
]


def _server_error(message: str) -> HTTPException:
    return HTTPException(status_code=500, detail=message)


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


def _normalize_time(value: str | None) -> str | None:
    raw = (value or "").strip()
    if not raw:
        return None
    for fmt in ("%H:%M", "%H:%M:%S", "%I:%M %p", "%I:%M%p"):
        try:
            return datetime.strptime(raw, fmt).strftime("%H:%M")
        except ValueError:
            continue
    raise HTTPException(status_code=400, detail=f"Invalid time '{raw}'. Use HH:MM.")


def _normalize_datetime(value: str | None) -> str | None:
    raw = (value or "").strip()
    if not raw:
        return None
    raw = raw.replace("T", " ")
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%d-%m-%Y %H:%M", "%d/%m/%Y %H:%M"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d %H:%M:%S")
        except ValueError:
            continue
    raise HTTPException(status_code=400, detail=f"Invalid datetime '{raw}'. Use YYYY-MM-DD HH:MM.")


def ensure_campus_operations_tables(conn) -> None:
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS admissions_pipeline_leads (
                id INT NOT NULL AUTO_INCREMENT,
                lead_code VARCHAR(30) DEFAULT NULL,
                student_name VARCHAR(180) NOT NULL,
                parent_name VARCHAR(180) DEFAULT NULL,
                primary_phone VARCHAR(20) DEFAULT NULL,
                alternate_phone VARCHAR(20) DEFAULT NULL,
                email VARCHAR(180) DEFAULT NULL,
                class_interest VARCHAR(80) DEFAULT NULL,
                academic_year VARCHAR(45) DEFAULT NULL,
                source VARCHAR(80) DEFAULT NULL,
                stage VARCHAR(40) DEFAULT 'new',
                priority VARCHAR(20) DEFAULT 'medium',
                status VARCHAR(30) DEFAULT 'open',
                assigned_to VARCHAR(120) DEFAULT NULL,
                follow_up_date DATE DEFAULT NULL,
                next_action VARCHAR(255) DEFAULT NULL,
                address TEXT,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_admission_stage (stage, status),
                KEY idx_admission_followup (follow_up_date, status),
                KEY idx_admission_class (class_interest, academic_year)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS admissions_pipeline_followups (
                id INT NOT NULL AUTO_INCREMENT,
                lead_id INT NOT NULL,
                follow_up_date DATE DEFAULT NULL,
                interaction_mode VARCHAR(40) DEFAULT NULL,
                outcome VARCHAR(120) DEFAULT NULL,
                remarks TEXT,
                next_stage VARCHAR(40) DEFAULT NULL,
                next_follow_up_date DATE DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lead_followups (lead_id, follow_up_date),
                CONSTRAINT fk_admission_followups_lead FOREIGN KEY (lead_id)
                    REFERENCES admissions_pipeline_leads(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS admissions_pipeline_sources (
                id INT NOT NULL AUTO_INCREMENT,
                category VARCHAR(80) NOT NULL DEFAULT 'Direct',
                source_name VARCHAR(120) NOT NULL,
                description VARCHAR(255) DEFAULT NULL,
                owner_type VARCHAR(60) DEFAULT NULL,
                active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_admission_source_name (source_name),
                KEY idx_admission_source_category (category, active)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.executemany(
            """
            INSERT IGNORE INTO admissions_pipeline_sources
                (category, source_name, description, owner_type, active)
            VALUES (%s, %s, %s, %s, %s)
            """,
            ADMISSION_SOURCE_DEFAULTS,
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_profiles (
                stud_id VARCHAR(45) NOT NULL,
                hostel_status VARCHAR(30) DEFAULT 'active',
                hostel_name VARCHAR(120) DEFAULT NULL,
                block_name VARCHAR(120) DEFAULT NULL,
                room_number VARCHAR(50) DEFAULT NULL,
                bed_number VARCHAR(50) DEFAULT NULL,
                admission_date DATE DEFAULT NULL,
                checkout_date DATE DEFAULT NULL,
                guardian_contact VARCHAR(20) DEFAULT NULL,
                local_guardian VARCHAR(180) DEFAULT NULL,
                warden_name VARCHAR(180) DEFAULT NULL,
                mess_plan VARCHAR(80) DEFAULT NULL,
                fee_plan_status VARCHAR(80) DEFAULT NULL,
                medical_notes TEXT,
                emergency_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (stud_id),
                KEY idx_hostel_status (hostel_status, hostel_name, room_number)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_attendance (
                id INT NOT NULL AUTO_INCREMENT,
                attendance_date DATE NOT NULL,
                session_name VARCHAR(60) DEFAULT NULL,
                stud_id VARCHAR(45) NOT NULL,
                status VARCHAR(30) DEFAULT 'Present',
                note TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_attendance (attendance_date, session_name, stud_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_outpasses (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) NOT NULL,
                outpass_type VARCHAR(60) DEFAULT 'Outpass',
                from_time DATETIME DEFAULT NULL,
                expected_return DATETIME DEFAULT NULL,
                actual_return DATETIME DEFAULT NULL,
                destination VARCHAR(180) DEFAULT NULL,
                reason TEXT,
                approved_by VARCHAR(120) DEFAULT NULL,
                status VARCHAR(30) DEFAULT 'Pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_outpass (status, from_time, stud_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_mess_menus (
                id INT NOT NULL AUTO_INCREMENT,
                menu_date DATE NOT NULL,
                meal VARCHAR(40) DEFAULT NULL,
                menu_items TEXT,
                special_diet_count INT DEFAULT 0,
                kitchen_note TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_mess (menu_date, meal)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_safety_inspections (
                id INT NOT NULL AUTO_INCREMENT,
                inspection_date DATE NOT NULL,
                area VARCHAR(180) DEFAULT NULL,
                status VARCHAR(40) DEFAULT 'Safe',
                owner_name VARCHAR(120) DEFAULT NULL,
                observation TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_inspection (inspection_date, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_visitors (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) DEFAULT NULL,
                visitor_name VARCHAR(180) NOT NULL,
                relation_name VARCHAR(80) DEFAULT NULL,
                mobile_number VARCHAR(20) DEFAULT NULL,
                visit_date DATE DEFAULT NULL,
                in_time VARCHAR(10) DEFAULT NULL,
                out_time VARCHAR(10) DEFAULT NULL,
                purpose VARCHAR(180) DEFAULT NULL,
                status VARCHAR(30) DEFAULT 'inside',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_visitors (visit_date, status, stud_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_incidents (
                id INT NOT NULL AUTO_INCREMENT,
                incident_date DATE NOT NULL,
                stud_id VARCHAR(45) DEFAULT NULL,
                incident_type VARCHAR(80) DEFAULT NULL,
                severity VARCHAR(30) DEFAULT 'Medium',
                status VARCHAR(30) DEFAULT 'Open',
                action_taken TEXT,
                reported_by VARCHAR(120) DEFAULT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_incidents (incident_date, severity, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_maintenance (
                id INT NOT NULL AUTO_INCREMENT,
                complaint_date DATE NOT NULL,
                area VARCHAR(180) DEFAULT NULL,
                category VARCHAR(80) DEFAULT NULL,
                priority VARCHAR(30) DEFAULT 'Medium',
                status VARCHAR(30) DEFAULT 'Open',
                assigned_to VARCHAR(120) DEFAULT NULL,
                complaint TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_maintenance (complaint_date, priority, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_inventory (
                id INT NOT NULL AUTO_INCREMENT,
                stud_id VARCHAR(45) DEFAULT NULL,
                item_name VARCHAR(180) NOT NULL,
                quantity INT DEFAULT 1,
                condition_status VARCHAR(60) DEFAULT 'Good',
                issue_date DATE DEFAULT NULL,
                return_date DATE DEFAULT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_inventory (stud_id, item_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS hostel_announcements (
                id INT NOT NULL AUTO_INCREMENT,
                title VARCHAR(180) NOT NULL,
                audience VARCHAR(120) DEFAULT 'All Hostellers',
                publish_date DATE DEFAULT NULL,
                expiry_date DATE DEFAULT NULL,
                message TEXT,
                status VARCHAR(30) DEFAULT 'Active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_hostel_announcements (status, publish_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS school_visitors (
                id INT NOT NULL AUTO_INCREMENT,
                visitor_name VARCHAR(180) NOT NULL,
                mobile_number VARCHAR(20) DEFAULT NULL,
                visitor_date DATE DEFAULT NULL,
                in_time VARCHAR(10) DEFAULT NULL,
                out_time VARCHAR(10) DEFAULT NULL,
                purpose VARCHAR(120) DEFAULT NULL,
                person_to_meet VARCHAR(180) DEFAULT NULL,
                department VARCHAR(120) DEFAULT NULL,
                id_type VARCHAR(60) DEFAULT NULL,
                id_number VARCHAR(120) DEFAULT NULL,
                vehicle_number VARCHAR(40) DEFAULT NULL,
                badge_number VARCHAR(40) DEFAULT NULL,
                status VARCHAR(30) DEFAULT 'expected',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_visitors_date (visitor_date, status),
                KEY idx_visitors_host (person_to_meet, department)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS school_event_planner (
                id INT NOT NULL AUTO_INCREMENT,
                title VARCHAR(180) NOT NULL,
                event_type VARCHAR(80) DEFAULT NULL,
                audience VARCHAR(120) DEFAULT NULL,
                start_date DATE DEFAULT NULL,
                end_date DATE DEFAULT NULL,
                venue VARCHAR(180) DEFAULT NULL,
                coordinator VARCHAR(180) DEFAULT NULL,
                budget DECIMAL(12,2) DEFAULT 0,
                status VARCHAR(30) DEFAULT 'planning',
                description TEXT,
                checklist_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_events_dates (start_date, end_date, status),
                KEY idx_events_type (event_type, audience)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS school_event_tasks (
                id INT NOT NULL AUTO_INCREMENT,
                event_id INT NOT NULL,
                task_title VARCHAR(180) NOT NULL,
                owner_name VARCHAR(180) DEFAULT NULL,
                due_date DATE DEFAULT NULL,
                status VARCHAR(30) DEFAULT 'pending',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_event_tasks (event_id, status, due_date),
                CONSTRAINT fk_event_tasks_event FOREIGN KEY (event_id)
                    REFERENCES school_event_planner(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        database._ensure_columns(cursor, "admissions_pipeline_leads", {
            "lead_code": "lead_code VARCHAR(30) DEFAULT NULL",
            "archived": "archived TINYINT(1) DEFAULT 0",
            "archive_reason": "archive_reason VARCHAR(255) DEFAULT NULL",
            "followup_base_stage": "followup_base_stage VARCHAR(60) DEFAULT NULL",
            "followup_base_date": "followup_base_date DATE DEFAULT NULL",
            "closed_at": "closed_at DATETIME DEFAULT NULL",
            "lost_reason": "lost_reason VARCHAR(120) DEFAULT NULL",
            "admission_number": "admission_number VARCHAR(80) DEFAULT NULL",
            "joining_date": "joining_date DATE DEFAULT NULL",
            "application_fee_status": "application_fee_status VARCHAR(40) DEFAULT NULL",
            "document_checklist": "document_checklist TEXT",
            "converted_student_id": "converted_student_id VARCHAR(45) DEFAULT NULL",
            "source_category": "source_category VARCHAR(80) DEFAULT NULL",
            "source_partner": "source_partner VARCHAR(160) DEFAULT NULL",
            "campaign_name": "campaign_name VARCHAR(160) DEFAULT NULL",
            "lead_type": "lead_type VARCHAR(60) DEFAULT NULL",
            "lead_quality": "lead_quality VARCHAR(40) DEFAULT NULL",
            "expected_fee_plan": "expected_fee_plan VARCHAR(80) DEFAULT NULL",
            "preferred_contact_time": "preferred_contact_time VARCHAR(80) DEFAULT NULL",
            "area_location": "area_location VARCHAR(160) DEFAULT NULL",
            "transport_required": "transport_required VARCHAR(20) DEFAULT NULL",
            "hostel_required": "hostel_required VARCHAR(20) DEFAULT NULL",
        })
        database._ensure_columns(cursor, "admissions_pipeline_followups", {
            "updated_at": "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
        })
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()


def _get_conn():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        with HostelWorkspace.SCHEMA_LOCK:
            ensure_campus_operations_tables(conn)
            HostelWorkspace.ensure_tables(conn)
        conn.autocommit = False
        return conn
    except Exception:
        conn.close()
        raise


class LeadPayload(BaseModel):
    student_name: str = Field(min_length=1, max_length=180)
    parent_name: str = ""
    primary_phone: str = ""
    alternate_phone: str = ""
    email: str = ""
    class_interest: str = ""
    academic_year: str = ""
    source: str = ""
    source_category: str = ""
    source_partner: str = ""
    campaign_name: str = ""
    lead_type: str = ""
    lead_quality: str = ""
    expected_fee_plan: str = ""
    preferred_contact_time: str = ""
    area_location: str = ""
    transport_required: str = ""
    hostel_required: str = ""
    stage: str = "new"
    priority: str = "medium"
    status: str = "open"
    assigned_to: str = ""
    follow_up_date: str = ""
    next_action: str = ""
    address: str = ""
    notes: str = ""


class AdmissionSourcePayload(BaseModel):
    category: str = Field(default="Direct", max_length=80)
    source_name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=255)
    owner_type: str = Field(default="", max_length=60)
    active: bool = True


class LeadFollowupPayload(BaseModel):
    follow_up_date: str = ""
    interaction_mode: str = ""
    outcome: str = ""
    remarks: str = ""
    next_stage: str = ""
    next_follow_up_date: str = ""


class LeadArchivePayload(BaseModel):
    reason: str = ""


class LeadClosingPayload(BaseModel):
    close_status: str = ""
    lost_reason: str = ""
    admission_number: str = ""
    class_interest: str = ""
    joining_date: str = ""
    application_fee_status: str = ""
    document_checklist: list[str] = Field(default_factory=list)
    converted_student_id: str = ""


class HostelProfilePayload(BaseModel):
    stud_id: str = Field(min_length=1, max_length=45)
    hostel_status: str = "active"
    hostel_name: str = ""
    block_name: str = ""
    room_number: str = ""
    bed_number: str = ""
    admission_date: str = ""
    checkout_date: str = ""
    guardian_contact: str = ""
    local_guardian: str = ""
    warden_name: str = ""
    mess_plan: str = ""
    fee_plan_status: str = ""
    medical_notes: str = ""
    emergency_notes: str = ""


class HostelAttendancePayload(BaseModel):
    attendance_date: str = ""
    session_name: str = "Night Roll Call"
    stud_id: str = Field(min_length=1, max_length=45)
    status: str = "Present"
    note: str = ""


class HostelOutpassPayload(BaseModel):
    stud_id: str = Field(min_length=1, max_length=45)
    outpass_type: str = "Outpass"
    from_time: str = ""
    expected_return: str = ""
    actual_return: str = ""
    destination: str = ""
    reason: str = ""
    approved_by: str = ""
    status: str = "Pending"


class HostelStatusPayload(BaseModel):
    status: str = Field(min_length=1, max_length=30)


class HostelMessPayload(BaseModel):
    menu_date: str = ""
    meal: str = "Breakfast"
    menu_items: str = ""
    special_diet_count: int | None = 0
    kitchen_note: str = ""


class HostelInspectionPayload(BaseModel):
    inspection_date: str = ""
    area: str = ""
    status: str = "Safe"
    owner_name: str = ""
    observation: str = ""


class HostelVisitorPayload(BaseModel):
    stud_id: str = ""
    visitor_name: str = Field(min_length=1, max_length=180)
    relation_name: str = ""
    mobile_number: str = ""
    visit_date: str = ""
    in_time: str = ""
    out_time: str = ""
    purpose: str = ""
    status: str = "inside"
    notes: str = ""


class HostelIncidentPayload(BaseModel):
    incident_date: str = ""
    stud_id: str = ""
    incident_type: str = ""
    severity: str = "Medium"
    status: str = "Open"
    action_taken: str = ""
    reported_by: str = ""
    notes: str = ""


class HostelMaintenancePayload(BaseModel):
    complaint_date: str = ""
    area: str = ""
    category: str = ""
    priority: str = "Medium"
    status: str = "Open"
    assigned_to: str = ""
    complaint: str = ""


class HostelInventoryPayload(BaseModel):
    stud_id: str = ""
    item_name: str = Field(min_length=1, max_length=180)
    quantity: int | None = 1
    condition_status: str = "Good"
    issue_date: str = ""
    return_date: str = ""
    notes: str = ""


class HostelAnnouncementPayload(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    audience: str = "All Hostellers"
    publish_date: str = ""
    expiry_date: str = ""
    message: str = ""
    status: str = "Active"


class VisitorPayload(BaseModel):
    visitor_name: str = Field(min_length=1, max_length=180)
    mobile_number: str = ""
    visitor_date: str = ""
    in_time: str = ""
    out_time: str = ""
    purpose: str = ""
    person_to_meet: str = ""
    department: str = ""
    id_type: str = ""
    id_number: str = ""
    vehicle_number: str = ""
    badge_number: str = ""
    status: str = "expected"
    notes: str = ""


class EventPayload(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    event_type: str = ""
    audience: str = ""
    start_date: str = ""
    end_date: str = ""
    venue: str = ""
    coordinator: str = ""
    budget: float | None = 0
    status: str = "planning"
    description: str = ""
    checklist_notes: str = ""


class EventTaskPayload(BaseModel):
    task_title: str = Field(min_length=1, max_length=180)
    owner_name: str = ""
    due_date: str = ""
    status: str = "pending"
    notes: str = ""


@router.get("/api/admissions-pipeline/meta")
def get_admissions_meta(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE COALESCE(archived, 0)=0")
        total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE status='open' AND COALESCE(archived, 0)=0")
        open_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE status='won' AND COALESCE(archived, 0)=0")
        won_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE status='lost' AND COALESCE(archived, 0)=0")
        lost_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE follow_up_date = CURDATE() AND status='open' AND COALESCE(archived, 0)=0")
        due_today = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE follow_up_date < CURDATE() AND status='open' AND COALESCE(archived, 0)=0")
        overdue = int(cursor.fetchone()["total"] or 0)
        cursor.execute(
            """
            SELECT stage, COUNT(*) AS total
            FROM admissions_pipeline_leads
            WHERE COALESCE(archived, 0)=0
            GROUP BY stage
            ORDER BY total DESC, stage
            """
        )
        stage_breakdown = cursor.fetchall()
        cursor.execute(
            """
            SELECT id, category, source_name, description, owner_type, active
            FROM admissions_pipeline_sources
            WHERE active = 1
            ORDER BY category, source_name
            """
        )
        sources = cursor.fetchall()
        cursor.execute(
            """
            SELECT COALESCE(source_category, 'Unmapped') AS category,
                   COUNT(*) AS total,
                   SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) AS won,
                   SUM(CASE WHEN status='lost' THEN 1 ELSE 0 END) AS lost
            FROM admissions_pipeline_leads
            WHERE COALESCE(archived, 0)=0
            GROUP BY COALESCE(source_category, 'Unmapped')
            ORDER BY total DESC, category
            """
        )
        source_category_breakdown = cursor.fetchall()
        return {
            "status": "success",
            "data": {
                "counts": {
                    "total": total,
                    "open": open_total,
                    "won": won_total,
                    "lost": lost_total,
                    "due_today": due_today,
                    "overdue": overdue,
                },
                "stage_breakdown": stage_breakdown,
                "sources": sources,
                "source_category_breakdown": source_category_breakdown,
            },
        }
    finally:
        conn.close()


@router.get("/api/admissions-pipeline/sources")
def list_admissions_sources(active: str = Query("true"), user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT id, category, source_name, description, owner_type, active, created_at, updated_at
            FROM admissions_pipeline_sources
            WHERE 1=1
        """
        params: list[object] = []
        if active.strip().lower() in {"true", "1", "yes"}:
            sql += " AND active = 1"
        sql += " ORDER BY category, source_name"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "sources": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/api/admissions-pipeline/sources")
def create_admissions_source(payload: AdmissionSourcePayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO admissions_pipeline_sources
                (category, source_name, description, owner_type, active)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                category = VALUES(category),
                description = VALUES(description),
                owner_type = VALUES(owner_type),
                active = VALUES(active),
                updated_at = CURRENT_TIMESTAMP
            """,
            (
                payload.category.strip() or "Direct",
                payload.source_name.strip(),
                payload.description.strip(),
                payload.owner_type.strip(),
                1 if payload.active else 0,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Admission lead source saved"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save admission lead source right now") from exc
    finally:
        conn.close()


@router.get("/api/admissions-pipeline/leads")
def list_admissions_leads(
    q: str = Query(""),
    stage: str = Query(""),
    status: str = Query(""),
    followup_bucket: str = Query(""),
    archive: str = Query("active"),
    user: dict = Depends(require_roles("admin")),
):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT
                l.*,
                (
                    SELECT COUNT(*)
                    FROM admissions_pipeline_followups f
                    WHERE f.lead_id = l.id
                ) AS followup_count,
                (
                    SELECT MAX(f.follow_up_date)
                    FROM admissions_pipeline_followups f
                    WHERE f.lead_id = l.id
                ) AS last_followup_date
            FROM admissions_pipeline_leads l
            WHERE 1=1
        """
        params: list[object] = []
        archive_mode = archive.strip().lower()
        if archive_mode == "archived":
            sql += " AND COALESCE(l.archived, 0)=1"
        elif archive_mode != "all":
            sql += " AND COALESCE(l.archived, 0)=0"
        if q.strip():
            like = f"%{q.strip()}%"
            sql += """
                AND (
                    l.student_name LIKE %s OR l.parent_name LIKE %s OR l.primary_phone LIKE %s
                    OR l.class_interest LIKE %s OR l.source LIKE %s OR l.source_partner LIKE %s
                    OR l.campaign_name LIKE %s OR l.area_location LIKE %s
                )
            """
            params.extend([like, like, like, like, like, like, like, like])
        if stage.strip():
            sql += " AND l.stage = %s"
            params.append(stage.strip())
        if status.strip():
            sql += " AND l.status = %s"
            params.append(status.strip())
        bucket = followup_bucket.strip().lower()
        if bucket == "overdue":
            sql += " AND l.follow_up_date < CURDATE() AND l.status='open'"
        elif bucket == "today":
            sql += " AND l.follow_up_date = CURDATE() AND l.status='open'"
        elif bucket == "upcoming":
            sql += " AND l.follow_up_date > CURDATE() AND l.status='open'"
        sql += " ORDER BY CASE WHEN l.status='open' THEN 0 ELSE 1 END, l.follow_up_date IS NULL, l.follow_up_date, l.updated_at DESC"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "leads": cursor.fetchall()}
    finally:
        conn.close()


@router.get("/api/admissions-pipeline/leads/{lead_id}/followups")
def list_admissions_followups(lead_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, lead_id, follow_up_date, interaction_mode, outcome, remarks, next_stage, next_follow_up_date, created_at, updated_at
            FROM admissions_pipeline_followups
            WHERE lead_id = %s
            ORDER BY created_at DESC, id DESC
            """,
            (lead_id,),
        )
        return {"status": "success", "followups": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/api/admissions-pipeline/leads/{lead_id}/convert")
def convert_admissions_lead(lead_id: int, payload: StudentPayload, user: dict = Depends(require_roles("admin"))):
    return _save_students([payload], admission_lead_id=lead_id)


@router.get("/api/admissions-pipeline/leads/{lead_id}")
def get_admissions_lead(lead_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        lead = admissions.lock_lead(conn, lead_id)
        return {"status": "success", "lead": lead}
    finally:
        conn.rollback()
        conn.close()


@router.post("/api/admissions-pipeline/leads")
def create_admissions_lead(payload: LeadPayload, user: dict = Depends(require_roles("admin"))):
    admissions.validate_lead(payload)
    conn = _get_conn()
    identity_lock = None
    try:
        identity_lock = admissions.lock_enquiry_identity(conn, payload)
        admissions.check_duplicate(conn, payload)
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO admissions_pipeline_leads
                (student_name, parent_name, primary_phone, alternate_phone, email, class_interest, academic_year,
                 source, source_category, source_partner, campaign_name, lead_type, lead_quality, expected_fee_plan,
                 preferred_contact_time, area_location, transport_required, hostel_required,
                 stage, priority, status, assigned_to, follow_up_date, next_action, address, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.student_name.strip(),
                payload.parent_name.strip(),
                payload.primary_phone.strip(),
                payload.alternate_phone.strip(),
                payload.email.strip(),
                payload.class_interest.strip(),
                payload.academic_year.strip(),
                payload.source.strip(),
                payload.source_category.strip(),
                payload.source_partner.strip(),
                payload.campaign_name.strip(),
                payload.lead_type.strip(),
                payload.lead_quality.strip(),
                payload.expected_fee_plan.strip(),
                payload.preferred_contact_time.strip(),
                payload.area_location.strip(),
                payload.transport_required.strip(),
                payload.hostel_required.strip(),
                payload.stage.strip() or "new",
                payload.priority.strip() or "medium",
                payload.status.strip() or "open",
                payload.assigned_to.strip(),
                _normalize_date(payload.follow_up_date),
                payload.next_action.strip(),
                payload.address.strip(),
                payload.notes.strip(),
            ),
        )
        lead_id = cursor.lastrowid
        cursor.execute(
            "UPDATE admissions_pipeline_leads SET lead_code = %s WHERE id = %s",
            (f"LEAD-{lead_id:05d}", lead_id),
        )
        conn.commit()
        return {"status": "success", "message": "Lead created", "lead_id": lead_id}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save admissions lead right now") from exc
    finally:
        try:
            admissions.unlock_enquiry_identity(conn, identity_lock)
        finally:
            conn.close()


@router.put("/api/admissions-pipeline/leads/{lead_id}")
def update_admissions_lead(lead_id: int, payload: LeadPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    identity_lock = None
    try:
        identity_lock = admissions.lock_enquiry_identity(conn, payload)
        existing = admissions.lock_lead(conn, lead_id)
        if existing.get("archived"):
            raise HTTPException(409, "Restore the lead before editing")
        admissions.validate_lead(payload, existing)
        admissions.check_duplicate(conn, payload, lead_id)
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE admissions_pipeline_leads
            SET student_name=%s, parent_name=%s, primary_phone=%s, alternate_phone=%s, email=%s,
                class_interest=%s, academic_year=%s, source=%s, source_category=%s, source_partner=%s,
                campaign_name=%s, lead_type=%s, lead_quality=%s, expected_fee_plan=%s, preferred_contact_time=%s,
                area_location=%s, transport_required=%s, hostel_required=%s, stage=%s, priority=%s, status=%s,
                assigned_to=%s, follow_up_date=%s, next_action=%s, address=%s, notes=%s
            WHERE id=%s
            """,
            (
                payload.student_name.strip(),
                payload.parent_name.strip(),
                payload.primary_phone.strip(),
                payload.alternate_phone.strip(),
                payload.email.strip(),
                payload.class_interest.strip(),
                payload.academic_year.strip(),
                payload.source.strip(),
                payload.source_category.strip(),
                payload.source_partner.strip(),
                payload.campaign_name.strip(),
                payload.lead_type.strip(),
                payload.lead_quality.strip(),
                payload.expected_fee_plan.strip(),
                payload.preferred_contact_time.strip(),
                payload.area_location.strip(),
                payload.transport_required.strip(),
                payload.hostel_required.strip(),
                payload.stage.strip() or "new",
                payload.priority.strip() or "medium",
                payload.status.strip() or "open",
                payload.assigned_to.strip(),
                _normalize_date(payload.follow_up_date),
                payload.next_action.strip(),
                payload.address.strip(),
                payload.notes.strip(),
                lead_id,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Lead updated"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to update admissions lead right now") from exc
    finally:
        try:
            admissions.unlock_enquiry_identity(conn, identity_lock)
        finally:
            conn.close()


@router.delete("/api/admissions-pipeline/leads/{lead_id}")
def delete_admissions_lead(lead_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM admissions_pipeline_leads WHERE id=%s", (lead_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Lead not found")
        conn.commit()
        return {"status": "success", "message": "Lead deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/api/admissions-pipeline/leads/{lead_id}/archive")
def archive_admissions_lead(lead_id: int, payload: LeadArchivePayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        admissions.lock_lead(conn, lead_id)
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE admissions_pipeline_leads
            SET archived=1, archive_reason=%s
            WHERE id=%s
            """,
            (payload.reason.strip(), lead_id),
        )
        conn.commit()
        return {"status": "success", "message": "Lead archived"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/api/admissions-pipeline/leads/{lead_id}/restore")
def restore_admissions_lead(lead_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        admissions.lock_lead(conn, lead_id)
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE admissions_pipeline_leads
            SET archived=0, archive_reason=NULL, status=CASE WHEN status='archived' THEN CASE WHEN admission_number<>'' THEN 'won' WHEN lost_reason<>'' THEN 'lost' ELSE 'open' END ELSE status END
            WHERE id=%s
            """,
            (lead_id,),
        )
        conn.commit()
        return {"status": "success", "message": "Lead restored"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/api/admissions-pipeline/leads/{lead_id}/close")
def close_admissions_lead(lead_id: int, payload: LeadClosingPayload, user: dict = Depends(require_roles("admin"))):
    admissions.validate_closing(payload)
    status = payload.close_status
    conn = _get_conn()
    try:
        lead = admissions.lock_lead(conn, lead_id)
        if lead.get("archived") or lead.get("converted_student_id"):
            raise HTTPException(409, "Archived or converted leads cannot be closed again")
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE admissions_pipeline_leads
            SET status=%s,
                stage='closing',
                closed_at=NOW(),
                lost_reason=%s,
                admission_number=%s,
                class_interest=COALESCE(NULLIF(%s, ''), class_interest),
                joining_date=%s,
                application_fee_status=%s,
                document_checklist=%s,
                archived=0
            WHERE id=%s
            """,
            (
                status,
                payload.lost_reason.strip() if status == "lost" else "",
                payload.admission_number.strip() if status == "won" else "",
                payload.class_interest.strip(),
                _normalize_date(payload.joining_date),
                payload.application_fee_status.strip(),
                json.dumps(payload.document_checklist),
                lead_id,
            ),
        )
        conn.commit()
        return {"status": "success", "message": f"Lead closed as {status}"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to close admissions lead right now") from exc
    finally:
        conn.close()


@router.post("/api/admissions-pipeline/leads/{lead_id}/followups")
def add_admissions_followup(lead_id: int, payload: LeadFollowupPayload, user: dict = Depends(require_roles("admin"))):
    payload.follow_up_date = _normalize_date(payload.follow_up_date) or ""
    payload.next_follow_up_date = _normalize_date(payload.next_follow_up_date) or ""
    admissions.validate_followup(payload)
    conn = _get_conn()
    try:
        lead = admissions.lock_lead(conn, lead_id, active=True)
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM admissions_pipeline_followups WHERE lead_id=%s", (lead_id,))
        if cursor.fetchone()[0] == 0:
            cursor.execute("UPDATE admissions_pipeline_leads SET followup_base_stage=stage, followup_base_date=follow_up_date WHERE id=%s", (lead_id,))
        cursor.execute(
            """
            INSERT INTO admissions_pipeline_followups
                (lead_id, follow_up_date, interaction_mode, outcome, remarks, next_stage, next_follow_up_date)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                lead_id,
                _normalize_date(payload.follow_up_date),
                payload.interaction_mode.strip(),
                payload.outcome.strip(),
                payload.remarks.strip(),
                payload.next_stage.strip(),
                _normalize_date(payload.next_follow_up_date),
            ),
        )
        admissions.sync_latest_followup(conn, lead_id, cursor.lastrowid)
        conn.commit()
        return {"status": "success", "message": "Follow-up logged"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to add follow-up right now") from exc
    finally:
        conn.close()


@router.put("/api/admissions-pipeline/followups/{followup_id}")
def update_admissions_followup(followup_id: int, payload: LeadFollowupPayload, user: dict = Depends(require_roles("admin"))):
    payload.follow_up_date = _normalize_date(payload.follow_up_date) or ""
    payload.next_follow_up_date = _normalize_date(payload.next_follow_up_date) or ""
    admissions.validate_followup(payload)
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT lead_id FROM admissions_pipeline_followups WHERE id=%s", (followup_id,))
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Follow-up not found")
        lead_id = row["lead_id"]
        admissions.lock_lead(conn, lead_id, active=True)
        cursor.execute("SELECT lead_id FROM admissions_pipeline_followups WHERE id=%s FOR UPDATE", (followup_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "Follow-up not found")
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE admissions_pipeline_followups
            SET follow_up_date=%s, interaction_mode=%s, outcome=%s, remarks=%s,
                next_stage=%s, next_follow_up_date=%s
            WHERE id=%s
            """,
            (
                _normalize_date(payload.follow_up_date),
                payload.interaction_mode.strip(),
                payload.outcome.strip(),
                payload.remarks.strip(),
                payload.next_stage.strip(),
                _normalize_date(payload.next_follow_up_date),
                followup_id,
            ),
        )
        admissions.sync_latest_followup(conn, lead_id, followup_id)
        conn.commit()
        return {"status": "success", "message": "Follow-up updated"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to update follow-up right now") from exc
    finally:
        conn.close()


@router.delete("/api/admissions-pipeline/followups/{followup_id}")
def delete_admissions_followup(followup_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT lead_id FROM admissions_pipeline_followups WHERE id=%s", (followup_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Follow-up not found")
        admissions.lock_lead(conn, row['lead_id'], active=True)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM admissions_pipeline_followups WHERE id=%s", (followup_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Follow-up not found")
        admissions.sync_latest_followup(conn, row['lead_id'], followup_id)
        conn.commit()
        return {"status": "success", "message": "Follow-up deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/api/hostel-management/meta")
def get_hostel_meta(user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS total_students FROM studfulldetails")
        total_students = int(cursor.fetchone()["total_students"] or 0)
        cursor.execute("SELECT COUNT(*) AS total_hostlers FROM studfulldetails WHERE COALESCE(Hostler, 0) = 1")
        total_hostlers = int(cursor.fetchone()["total_hostlers"] or 0)
        cursor.execute("SELECT COUNT(DISTINCT hostel_name) AS total_hostels FROM (SELECT hostel_name FROM hostel_rooms UNION SELECT hostel_name FROM hostel_profiles WHERE hostel_status='active') hostels WHERE COALESCE(hostel_name, '') <> ''")
        total_hostels = int(cursor.fetchone()["total_hostels"] or 0)
        cursor.execute("SELECT COUNT(DISTINCT CONCAT(COALESCE(hostel_name,''), '|', COALESCE(block_name,''), '|', COALESCE(room_number,''))) AS occupied_rooms FROM hostel_profiles WHERE COALESCE(hostel_status, 'active') = 'active' AND COALESCE(room_number, '') <> ''")
        occupied_rooms = int(cursor.fetchone()["occupied_rooms"] or 0)
        return {
            "status": "success",
            "data": {
                "counts": {
                    "students": total_students,
                    "hostlers": total_hostlers,
                    "hostels": total_hostels,
                    "occupied_rooms": occupied_rooms,
                }
            },
        }
    finally:
        conn.close()


@router.get("/api/hostel-management/filters")
def get_hostel_filters(
    course: str = Query(""),
    section: str = Query(""),
    user: dict = Depends(require_roles("admin", "warden")),
):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT DISTINCT Course
            FROM studfulldetails
            WHERE COALESCE(Course, '') <> ''
            ORDER BY Course
            """
        )
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]

        section_sql = """
            SELECT DISTINCT Section
            FROM studfulldetails
            WHERE COALESCE(Section, '') <> ''
        """
        section_params: list[object] = []
        if course.strip():
            section_sql += " AND Course = %s"
            section_params.append(course.strip())
        section_sql += " ORDER BY Section"
        cursor.execute(section_sql, tuple(section_params))
        sections = [row["Section"] for row in cursor.fetchall() if row.get("Section")]

        student_sql = """
            SELECT Stud_ID, Stud_Name, Course, Section, COALESCE(Hostler, 0) AS Hostler
            FROM studfulldetails
            WHERE 1=1
        """
        student_params: list[object] = []
        if course.strip():
            student_sql += " AND Course = %s"
            student_params.append(course.strip())
        if section.strip():
            student_sql += " AND Section = %s"
            student_params.append(section.strip())
        student_sql += " ORDER BY Stud_Name, Stud_ID LIMIT 400"
        cursor.execute(student_sql, tuple(student_params))
        students = cursor.fetchall()

        return {
            "status": "success",
            "data": {
                "courses": courses,
                "sections": sections,
                "students": students,
            },
        }
    finally:
        conn.close()


@router.get("/api/hostel-management/students")
def list_hostel_students(
    q: str = Query(""),
    course: str = Query(""),
    section: str = Query(""),
    hostel_status: str = Query(""),
    user: dict = Depends(require_roles("admin", "warden")),
):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT
                s.Stud_ID,
                s.Stud_Name,
                s.Father_Name AS FatherName,
                s.Mother_Name AS MotherName,
                s.Res_Door_no, s.Res_Street, s.Res_City, s.Res_Dist, s.Res_Phone_Number,
                s.EmegencyName, s.EmegencyNameNumber, s.EmailId,
                s.MobileNumber,
                s.Course,
                s.Section,
                COALESCE(s.Hostler, 0) AS Hostler,
                h.hostel_status,
                h.hostel_name,
                h.block_name,
                h.room_number,
                h.bed_number,
                h.admission_date,
                h.checkout_date,
                h.guardian_contact,
                h.local_guardian,
                h.warden_name,
                h.mess_plan,
                h.fee_plan_status,
                h.medical_notes,
                h.emergency_notes
            FROM studfulldetails s
            LEFT JOIN hostel_profiles h ON h.stud_id = s.Stud_ID
            WHERE 1=1
        """
        params: list[object] = []
        if q.strip():
            like = f"%{q.strip()}%"
            sql += " AND (s.Stud_ID LIKE %s OR s.Stud_Name LIKE %s OR s.MobileNumber LIKE %s)"
            params.extend([like, like, like])
        if course.strip():
            sql += " AND s.Course = %s"
            params.append(course.strip())
        if section.strip():
            sql += " AND s.Section = %s"
            params.append(section.strip())
        status_filter = hostel_status.strip().lower()
        if status_filter == "active":
            sql += " AND COALESCE(h.hostel_status, CASE WHEN COALESCE(s.Hostler, 0) = 1 THEN 'active' ELSE 'day_scholar' END) = 'active'"
        elif status_filter == "day_scholar":
            sql += " AND COALESCE(h.hostel_status, CASE WHEN COALESCE(s.Hostler, 0) = 1 THEN 'active' ELSE 'day_scholar' END) = 'day_scholar'"
        elif status_filter:
            sql += " AND COALESCE(h.hostel_status, '') = %s"
            params.append(status_filter)
        sql += " ORDER BY s.Course, s.Section, s.Stud_Name"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "students": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/api/hostel-management/students")
def upsert_hostel_profile(payload: HostelProfilePayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        HostelWorkspace.lock(cursor)
        payload.admission_date=_normalize_date(payload.admission_date) or ""
        payload.checkout_date=_normalize_date(payload.checkout_date) or ""
        HostelWorkspace.validate_allocation(cursor, payload)
        cursor.execute("SELECT * FROM hostel_profiles WHERE stud_id=%s", (payload.stud_id.strip(),))
        previous = cursor.fetchone()
        cursor.execute("SELECT 1 FROM studfulldetails WHERE Stud_ID=%s LIMIT 1", (payload.stud_id.strip(),))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Student not found")

        status_value = payload.hostel_status.strip().lower() or "active"
        cursor.execute(
            """
            INSERT INTO hostel_profiles
                (stud_id, hostel_status, hostel_name, block_name, room_number, bed_number, admission_date, checkout_date,
                 guardian_contact, local_guardian, warden_name, mess_plan, fee_plan_status, medical_notes, emergency_notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                hostel_status = VALUES(hostel_status),
                hostel_name = VALUES(hostel_name),
                block_name = VALUES(block_name),
                room_number = VALUES(room_number),
                bed_number = VALUES(bed_number),
                admission_date = VALUES(admission_date),
                checkout_date = VALUES(checkout_date),
                guardian_contact = VALUES(guardian_contact),
                local_guardian = VALUES(local_guardian),
                warden_name = VALUES(warden_name),
                mess_plan = VALUES(mess_plan),
                fee_plan_status = VALUES(fee_plan_status),
                medical_notes = VALUES(medical_notes),
                emergency_notes = VALUES(emergency_notes)
            """,
            (
                payload.stud_id.strip(),
                status_value,
                payload.hostel_name.strip(),
                payload.block_name.strip(),
                payload.room_number.strip(),
                payload.bed_number.strip(),
                _normalize_date(payload.admission_date),
                _normalize_date(payload.checkout_date),
                payload.guardian_contact.strip(),
                payload.local_guardian.strip(),
                payload.warden_name.strip(),
                payload.mess_plan.strip(),
                payload.fee_plan_status.strip(),
                payload.medical_notes.strip(),
                payload.emergency_notes.strip(),
            ),
        )
        cursor.execute(
            "UPDATE studfulldetails SET Hostler=%s WHERE Stud_ID=%s",
            (1 if status_value == "active" else 0, payload.stud_id.strip()),
        )
        HostelWorkspace.audit(cursor, user, "profile_saved", payload.stud_id, {"previous": previous, "current": payload.model_dump()})
        conn.commit()
        return {"status": "success", "message": "Hostel profile saved"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save hostel profile right now") from exc
    finally:
        conn.close()


@router.get("/api/hostel-management/operations")
def list_hostel_operations(user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT a.*, s.Stud_Name AS student_name, s.Course, s.Section
            FROM hostel_attendance a
            LEFT JOIN studfulldetails s ON s.Stud_ID = a.stud_id
            ORDER BY a.attendance_date DESC, a.id DESC
            LIMIT 300
            """
        )
        attendance = cursor.fetchall()
        cursor.execute(
            """
            SELECT o.*, s.Stud_Name AS student_name, s.Course, s.Section
            FROM hostel_outpasses o
            LEFT JOIN studfulldetails s ON s.Stud_ID = o.stud_id
            ORDER BY o.from_time DESC, o.id DESC
            LIMIT 300
            """
        )
        outpasses = cursor.fetchall()
        cursor.execute("SELECT * FROM hostel_mess_menus ORDER BY menu_date DESC, id DESC LIMIT 120")
        mess = cursor.fetchall()
        cursor.execute("SELECT * FROM hostel_safety_inspections ORDER BY inspection_date DESC, id DESC LIMIT 160")
        inspections = cursor.fetchall()
        cursor.execute(
            """
            SELECT v.*, s.Stud_Name AS student_name, s.Course, s.Section
            FROM hostel_visitors v
            LEFT JOIN studfulldetails s ON s.Stud_ID = v.stud_id
            ORDER BY v.visit_date DESC, COALESCE(v.in_time, '') DESC, v.id DESC
            LIMIT 200
            """
        )
        visitors = cursor.fetchall()
        cursor.execute(
            """
            SELECT i.*, s.Stud_Name AS student_name, s.Course, s.Section
            FROM hostel_incidents i
            LEFT JOIN studfulldetails s ON s.Stud_ID = i.stud_id
            ORDER BY i.incident_date DESC, i.id DESC
            LIMIT 200
            """
        )
        incidents = cursor.fetchall()
        cursor.execute("SELECT * FROM hostel_maintenance ORDER BY complaint_date DESC, FIELD(status, 'Open', 'In Progress', 'Resolved'), id DESC LIMIT 200")
        maintenance = cursor.fetchall()
        cursor.execute(
            """
            SELECT inv.*, s.Stud_Name AS student_name, s.Course, s.Section
            FROM hostel_inventory inv
            LEFT JOIN studfulldetails s ON s.Stud_ID = inv.stud_id
            ORDER BY inv.issue_date DESC, inv.id DESC
            LIMIT 200
            """
        )
        inventory = cursor.fetchall()
        cursor.execute("SELECT * FROM hostel_announcements ORDER BY publish_date DESC, id DESC LIMIT 100")
        announcements = cursor.fetchall()
        return {
            "status": "success",
            "data": {
                "attendance": attendance,
                "outpasses": outpasses,
                "mess": mess,
                "inspections": inspections,
                "visitors": visitors,
                "incidents": incidents,
                "maintenance": maintenance,
                "inventory": inventory,
                "announcements": announcements,
            },
        }
    finally:
        conn.close()


@router.post("/api/hostel-management/attendance")
def create_hostel_attendance(payload: HostelAttendancePayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True);HostelWorkspace.lock(cursor)
        record_id=HostelWorkspace.record_attendance(cursor,user,payload.stud_id.strip(),_normalize_date(payload.attendance_date) or date.today(),payload.session_name,payload.status,payload.note.strip())
        conn.commit()
        return {'status':'success','id':record_id,'message':'Attendance saved'}
    except Exception:
        conn.rollback(); raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/attendance/{record_id}")
def delete_hostel_attendance(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_attendance", record_id, user)


@router.post("/api/hostel-management/outpasses")
def create_hostel_outpass(payload: HostelOutpassPayload, user: dict = Depends(require_roles("admin", "warden"))):
    start=_normalize_datetime(payload.from_time); due=_normalize_datetime(payload.expected_return)
    if not start or not due or due<=start:
        raise HTTPException(400,'Expected return must be after departure time')
    if payload.status!='Pending' or payload.actual_return or not payload.reason.strip():
        raise HTTPException(400,'New outpasses must be pending with a reason and no return timestamp')
    conn = _get_conn()
    try:
        cursor=conn.cursor(dictionary=True); HostelWorkspace.lock(cursor)
        HostelWorkspace.active_student(cursor,payload.stud_id.strip())
        cursor.execute("SELECT id FROM hostel_outpasses WHERE stud_id=%s AND status IN ('Pending','Approved','Departed') AND from_time<%s AND expected_return>%s LIMIT 1",(payload.stud_id.strip(),due,start))
        if cursor.fetchone(): raise HTTPException(409,'This student already has an overlapping outpass')
        cursor.execute("INSERT INTO hostel_outpasses(stud_id,outpass_type,from_time,expected_return,destination,reason,status) VALUES (%s,%s,%s,%s,%s,%s,'Pending')",(payload.stud_id.strip(),payload.outpass_type.strip(),start,due,payload.destination.strip(),payload.reason.strip()))
        record_id=cursor.lastrowid
        HostelWorkspace.audit(cursor,user,'outpass_requested',record_id,payload.model_dump()); conn.commit()
        return {'status':'success','id':record_id}
    except Exception:
        conn.rollback(); raise
    finally: conn.close()


@router.put("/api/hostel-management/outpasses/{record_id}/status")
def update_hostel_outpass_status(record_id: int, payload: HostelStatusPayload, user: dict = Depends(require_roles("admin", "warden"))):
    transitions={'Pending':{'Approved','Rejected','Cancelled'},'Approved':{'Departed','Cancelled'},'Departed':{'Returned'},'Returned':set(),'Rejected':set(),'Cancelled':set()}
    conn=_get_conn()
    try:
        cursor=conn.cursor(dictionary=True); HostelWorkspace.lock(cursor)
        cursor.execute('SELECT * FROM hostel_outpasses WHERE id=%s FOR UPDATE',(record_id,)); row=cursor.fetchone()
        if not row: raise HTTPException(404,'Outpass not found')
        status=payload.status.strip()
        if row['status']==status: return {'status':'success'}
        if status not in transitions.get(row['status'],set()): raise HTTPException(409,'Invalid outpass transition')
        if status=='Departed':
            HostelWorkspace.active_student(cursor,row['stud_id'])
            cursor.execute("SELECT id FROM hostel_outpasses WHERE stud_id=%s AND status='Departed' AND id<>%s LIMIT 1",(row['stud_id'],record_id))
            if cursor.fetchone(): raise HTTPException(409,'Student already has an outstanding departure')
        actor=str(user.get('username') or user.get('user_id') or user.get('id') or 'admin')
        cursor.execute("UPDATE hostel_outpasses SET status=%s,actual_return=IF(%s='Returned',NOW(),actual_return),approved_by=IF(%s='Approved',%s,approved_by) WHERE id=%s",(status,status,status,actor,record_id))
        HostelWorkspace.audit(cursor,user,'outpass_'+status.lower(),record_id,{'from':row['status'],'to':status}); conn.commit()
        return {'status':'success'}
    except Exception:
        conn.rollback(); raise
    finally: conn.close()


@router.delete("/api/hostel-management/outpasses/{record_id}")
def delete_hostel_outpass(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_outpasses", record_id, user)


@router.post("/api/hostel-management/mess")
def create_hostel_mess(payload: HostelMessPayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        if payload.special_diet_count is None or payload.special_diet_count<0 or not payload.menu_items.strip():
            raise HTTPException(400,'Enter a menu and a nonnegative special diet count')
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO hostel_mess_menus (menu_date, meal, menu_items, special_diet_count, kitchen_note)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                _normalize_date(payload.menu_date) or date.today().isoformat(),
                payload.meal.strip(),
                payload.menu_items.strip(),
                payload.special_diet_count or 0,
                payload.kitchen_note.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Mess menu saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/mess/{record_id}")
def delete_hostel_mess(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_mess_menus", record_id, user)


@router.post("/api/hostel-management/inspections")
def create_hostel_inspection(payload: HostelInspectionPayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        if not payload.area.strip(): raise HTTPException(400,'Enter the inspection area')
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO hostel_safety_inspections (inspection_date, area, status, owner_name, observation)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                _normalize_date(payload.inspection_date) or date.today().isoformat(),
                payload.area.strip(),
                payload.status.strip() or "Safe",
                payload.owner_name.strip(),
                payload.observation.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Inspection saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/inspections/{record_id}")
def delete_hostel_inspection(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_safety_inspections", record_id, user)


@router.post("/api/hostel-management/visitors")
def create_hostel_visitor(payload: HostelVisitorPayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        if not payload.visitor_name.strip() or payload.status.lower() not in {'inside','left','expected'}:
            raise HTTPException(400,'Visitor name and valid status are required')
        if payload.in_time and payload.out_time and _normalize_time(payload.out_time)<_normalize_time(payload.in_time):
            raise HTTPException(400,'Use checkout for overnight visits; initial out time cannot precede in time')
        if payload.status.lower()=='left' and not payload.out_time:
            raise HTTPException(400,'Out time is required for a completed visit')
        if payload.status.lower()=='inside':
            if payload.out_time: raise HTTPException(400,'Use Left status for a completed visit')
            if not payload.in_time:
                if payload.visit_date and _normalize_date(payload.visit_date)!=date.today().isoformat():raise HTTPException(400,'Enter the arrival time for a historical visit')
                payload.in_time=datetime.now().strftime('%H:%M')
        if payload.status.lower()=='expected' and (payload.in_time or payload.out_time):raise HTTPException(400,'Expected visits cannot have actual arrival or exit times')
        if payload.status.lower()=='left' and not payload.in_time:raise HTTPException(400,'Arrival time is required for a completed visit')
        cursor = conn.cursor()
        payload.status=payload.status.strip().title()
        if payload.stud_id.strip():
            cursor.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s',(payload.stud_id.strip(),))
            if not cursor.fetchone(): raise HTTPException(400,'Student not found')

        cursor.execute(
            """
            INSERT INTO hostel_visitors
                (stud_id, visitor_name, relation_name, mobile_number, visit_date, in_time, out_time, purpose, status, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.stud_id.strip() or None,
                payload.visitor_name.strip(),
                payload.relation_name.strip(),
                payload.mobile_number.strip(),
                _normalize_date(payload.visit_date) or date.today().isoformat(),
                _normalize_time(payload.in_time),
                _normalize_time(payload.out_time),
                payload.purpose.strip(),
                payload.status.strip() or "inside",
                payload.notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Visitor saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/visitors/{record_id}")
def delete_hostel_visitor(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_visitors", record_id, user)


@router.post("/api/hostel-management/incidents")
def create_hostel_incident(payload: HostelIncidentPayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO hostel_incidents
                (incident_date, stud_id, incident_type, severity, status, action_taken, reported_by, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                _normalize_date(payload.incident_date) or date.today().isoformat(),
                payload.stud_id.strip() or None,
                payload.incident_type.strip(),
                payload.severity.strip() or "Medium",
                payload.status.strip() or "Open",
                payload.action_taken.strip(),
                payload.reported_by.strip(),
                payload.notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Incident saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/incidents/{record_id}")
def delete_hostel_incident(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_incidents", record_id, user)


@router.post("/api/hostel-management/maintenance")
def create_hostel_maintenance(payload: HostelMaintenancePayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        if not payload.area.strip() or not payload.complaint.strip(): raise HTTPException(400,'Enter an area and complaint')
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO hostel_maintenance
                (complaint_date, area, category, priority, status, assigned_to, complaint)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                _normalize_date(payload.complaint_date) or date.today().isoformat(),
                payload.area.strip(),
                payload.category.strip(),
                payload.priority.strip() or "Medium",
                payload.status.strip() or "Open",
                payload.assigned_to.strip(),
                payload.complaint.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Maintenance complaint saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/api/hostel-management/maintenance/{record_id}/status")
def update_hostel_maintenance_status(record_id: int, payload: HostelStatusPayload, user: dict = Depends(require_roles("admin", "warden"))):
    transitions={'Open':{'In Progress','Resolved'},'In Progress':{'Open','Resolved'},'Resolved':{'Open'}}
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True);HostelWorkspace.lock(cursor)
        cursor.execute('SELECT * FROM hostel_maintenance WHERE id=%s FOR UPDATE',(record_id,))
        previous=cursor.fetchone()
        if not previous: raise HTTPException(404,'Maintenance record not found')
        status=payload.status.strip()
        if status==previous['status']:return {'status':'success','message':'Maintenance already updated'}
        if status not in transitions.get(previous['status'],set()):raise HTTPException(409,'Invalid maintenance transition; reopen resolved complaints first')
        cursor.execute('UPDATE hostel_maintenance SET status=%s WHERE id=%s',(status,record_id))
        HostelWorkspace.audit(cursor,user,'maintenance_status',record_id,{'previous':previous['status'],'status':status})
        conn.commit();return {'status':'success','message':'Maintenance updated'}
    except Exception:
        conn.rollback();raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/maintenance/{record_id}")
def delete_hostel_maintenance(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_maintenance", record_id, user)


@router.post("/api/hostel-management/inventory")
def create_hostel_inventory(payload: HostelInventoryPayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        if not payload.item_name.strip() or payload.quantity is None or payload.quantity<=0:
            raise HTTPException(400,'Item name and positive quantity are required')
        issued=_normalize_date(payload.issue_date);returned=_normalize_date(payload.return_date)
        if issued and returned and returned<issued: raise HTTPException(400,'Return cannot precede issue')
        if payload.condition_status=='Returned' and not returned: raise HTTPException(400,'Enter the return date for returned items')
        if returned: payload.condition_status='Returned'
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO hostel_inventory
                (stud_id, item_name, quantity, condition_status, issue_date, return_date, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.stud_id.strip() or None,
                payload.item_name.strip(),
                payload.quantity or 1,
                payload.condition_status.strip() or "Good",
                _normalize_date(payload.issue_date) or date.today().isoformat(),
                _normalize_date(payload.return_date),
                payload.notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Inventory item saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/inventory/{record_id}")
def delete_hostel_inventory(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_inventory", record_id, user)


@router.post("/api/hostel-management/announcements")
def create_hostel_announcement(payload: HostelAnnouncementPayload, user: dict = Depends(require_roles("admin", "warden"))):
    conn = _get_conn()
    try:
        publish=_normalize_date(payload.publish_date)
        expiry=_normalize_date(payload.expiry_date)
        if not payload.title.strip() or payload.status not in {'Active','Draft','Expired'} or (publish and expiry and expiry<publish):
            raise HTTPException(400,'Enter a title, valid status and expiry on or after publish date')
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO hostel_announcements (title, audience, publish_date, expiry_date, message, status)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                payload.title.strip(),
                payload.audience.strip() or "All Hostellers",
                _normalize_date(payload.publish_date) or date.today().isoformat(),
                _normalize_date(payload.expiry_date),
                payload.message.strip(),
                payload.status.strip() or "Active",
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Announcement saved", "id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/hostel-management/announcements/{record_id}")
def delete_hostel_announcement(record_id: int, user: dict = Depends(require_roles("admin", "warden"))):
    return _delete_hostel_record("hostel_announcements", record_id, user)


def _delete_hostel_record(table_name: str, record_id: int, user=None):
    allowed_tables = {
        "hostel_attendance",
        "hostel_outpasses",
        "hostel_mess_menus",
        "hostel_safety_inspections",
        "hostel_visitors",
        "hostel_incidents",
        "hostel_maintenance",
        "hostel_inventory",
        "hostel_announcements",
    }
    if table_name not in allowed_tables:
        raise HTTPException(status_code=400, detail="Unsupported hostel register")
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        HostelWorkspace.lock(cursor)
        cursor.execute(f'SELECT * FROM {table_name} WHERE id=%s FOR UPDATE',(record_id,))
        previous=cursor.fetchone()
        if not previous: raise HTTPException(404,'Hostel record not found')
        if table_name=='hostel_outpasses' and previous['status']=='Departed':
            raise HTTPException(409,'Record the return before deleting an outpass')
        HostelWorkspace.audit(cursor,user or {},'record_deleted',f'{table_name}/{record_id}',previous)
        cursor.execute(f"DELETE FROM {table_name} WHERE id=%s", (record_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Hostel record not found")
        conn.commit()
        return {"status": "success", "message": "Record deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/api/visitor-management/meta")
def get_visitor_meta(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS total FROM school_visitors")
        total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_visitors WHERE visitor_date = CURDATE()")
        today_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_visitors WHERE status = 'inside'")
        inside_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_visitors WHERE status = 'expected' AND visitor_date >= CURDATE()")
        expected_total = int(cursor.fetchone()["total"] or 0)
        return {
            "status": "success",
            "data": {
                "counts": {
                    "total": total,
                    "today": today_total,
                    "inside": inside_total,
                    "expected": expected_total,
                }
            },
        }
    finally:
        conn.close()


@router.get("/api/visitor-management/visitors")
def list_visitors(
    q: str = Query(""),
    status: str = Query(""),
    visit_date: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT *
            FROM school_visitors
            WHERE 1=1
        """
        params: list[object] = []
        if q.strip():
            like = f"%{q.strip()}%"
            sql += " AND (visitor_name LIKE %s OR mobile_number LIKE %s OR person_to_meet LIKE %s OR purpose LIKE %s)"
            params.extend([like, like, like, like])
        if status.strip():
            sql += " AND status = %s"
            params.append(status.strip())
        if visit_date.strip():
            sql += " AND visitor_date = %s"
            params.append(_normalize_date(visit_date))
        sql += " ORDER BY visitor_date DESC, COALESCE(in_time, '') DESC, id DESC"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "visitors": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/api/visitor-management/visitors")
def create_visitor(payload: VisitorPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO school_visitors
                (visitor_name, mobile_number, visitor_date, in_time, out_time, purpose, person_to_meet, department,
                 id_type, id_number, vehicle_number, badge_number, status, notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.visitor_name.strip(),
                payload.mobile_number.strip(),
                _normalize_date(payload.visitor_date) or date.today().isoformat(),
                _normalize_time(payload.in_time),
                _normalize_time(payload.out_time),
                payload.purpose.strip(),
                payload.person_to_meet.strip(),
                payload.department.strip(),
                payload.id_type.strip(),
                payload.id_number.strip(),
                payload.vehicle_number.strip(),
                payload.badge_number.strip(),
                payload.status.strip() or "expected",
                payload.notes.strip(),
            ),
        )
        visitor_id = cursor.lastrowid
        conn.commit()
        return {"status": "success", "message": "Visitor saved", "visitor_id": visitor_id}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save visitor right now") from exc
    finally:
        conn.close()


@router.get("/api/visitor-management/visitors/{visitor_id}")
def get_visitor(visitor_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM school_visitors WHERE id = %s", (visitor_id,))
        visitor = cursor.fetchone()
        if not visitor:
            raise HTTPException(status_code=404, detail="Visitor record not found")
        return {"status": "success", "visitor": visitor}
    finally:
        conn.close()


@router.put("/api/visitor-management/visitors/{visitor_id}")
def update_visitor(visitor_id: int, payload: VisitorPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE school_visitors
            SET visitor_name=%s, mobile_number=%s, visitor_date=%s, in_time=%s, out_time=%s, purpose=%s,
                person_to_meet=%s, department=%s, id_type=%s, id_number=%s, vehicle_number=%s, badge_number=%s,
                status=%s, notes=%s
            WHERE id=%s
            """,
            (
                payload.visitor_name.strip(),
                payload.mobile_number.strip(),
                _normalize_date(payload.visitor_date) or date.today().isoformat(),
                _normalize_time(payload.in_time),
                _normalize_time(payload.out_time),
                payload.purpose.strip(),
                payload.person_to_meet.strip(),
                payload.department.strip(),
                payload.id_type.strip(),
                payload.id_number.strip(),
                payload.vehicle_number.strip(),
                payload.badge_number.strip(),
                payload.status.strip() or "expected",
                payload.notes.strip(),
                visitor_id,
            ),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Visitor record not found")
        conn.commit()
        return {"status": "success", "message": "Visitor updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/visitor-management/visitors/{visitor_id}")
def delete_visitor(visitor_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM school_visitors WHERE id=%s", (visitor_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Visitor record not found")
        conn.commit()
        return {"status": "success", "message": "Visitor deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/api/event-planner/meta")
def get_event_meta(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS total FROM school_event_planner")
        total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_event_planner WHERE status IN ('planning', 'approval', 'active')")
        active_pipeline = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_event_planner WHERE start_date >= CURDATE()")
        upcoming = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_event_tasks WHERE status <> 'done' AND due_date IS NOT NULL AND due_date < CURDATE()")
        overdue_tasks = int(cursor.fetchone()["total"] or 0)
        return {
            "status": "success",
            "data": {
                "counts": {
                    "events": total,
                    "pipeline": active_pipeline,
                    "upcoming": upcoming,
                    "overdue_tasks": overdue_tasks,
                }
            },
        }
    finally:
        conn.close()


@router.get("/api/event-planner/events")
def list_events(
    q: str = Query(""),
    status: str = Query(""),
    month: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT
                e.*,
                COUNT(t.id) AS total_tasks,
                SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS completed_tasks
            FROM school_event_planner e
            LEFT JOIN school_event_tasks t ON t.event_id = e.id
            WHERE 1=1
        """
        params: list[object] = []
        if q.strip():
            like = f"%{q.strip()}%"
            sql += " AND (e.title LIKE %s OR e.event_type LIKE %s OR e.venue LIKE %s OR e.coordinator LIKE %s)"
            params.extend([like, like, like, like])
        if status.strip():
            sql += " AND e.status = %s"
            params.append(status.strip())
        if month.strip():
            sql += " AND DATE_FORMAT(e.start_date, '%Y-%m') = %s"
            params.append(month.strip())
        sql += " GROUP BY e.id ORDER BY e.start_date IS NULL, e.start_date, e.id DESC"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "events": cursor.fetchall()}
    finally:
        conn.close()


@router.get("/api/event-planner/events/{event_id}/tasks")
def list_event_tasks(event_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, event_id, task_title, owner_name, due_date, status, notes, created_at, updated_at
            FROM school_event_tasks
            WHERE event_id = %s
            ORDER BY due_date IS NULL, due_date, id DESC
            """,
            (event_id,),
        )
        return {"status": "success", "tasks": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/api/event-planner/events")
def create_event(payload: EventPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO school_event_planner
                (title, event_type, audience, start_date, end_date, venue, coordinator, budget, status, description, checklist_notes)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.title.strip(),
                payload.event_type.strip(),
                payload.audience.strip(),
                _normalize_date(payload.start_date),
                _normalize_date(payload.end_date),
                payload.venue.strip(),
                payload.coordinator.strip(),
                payload.budget or 0,
                payload.status.strip() or "planning",
                payload.description.strip(),
                payload.checklist_notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Event saved", "event_id": cursor.lastrowid}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _server_error("Unable to save event right now") from exc
    finally:
        conn.close()


@router.put("/api/event-planner/events/{event_id}")
def update_event(event_id: int, payload: EventPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE school_event_planner
            SET title=%s, event_type=%s, audience=%s, start_date=%s, end_date=%s, venue=%s, coordinator=%s,
                budget=%s, status=%s, description=%s, checklist_notes=%s
            WHERE id=%s
            """,
            (
                payload.title.strip(),
                payload.event_type.strip(),
                payload.audience.strip(),
                _normalize_date(payload.start_date),
                _normalize_date(payload.end_date),
                payload.venue.strip(),
                payload.coordinator.strip(),
                payload.budget or 0,
                payload.status.strip() or "planning",
                payload.description.strip(),
                payload.checklist_notes.strip(),
                event_id,
            ),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Event not found")
        conn.commit()
        return {"status": "success", "message": "Event updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/event-planner/events/{event_id}")
def delete_event(event_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM school_event_planner WHERE id=%s", (event_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Event not found")
        conn.commit()
        return {"status": "success", "message": "Event deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/api/event-planner/events/{event_id}/tasks")
def create_event_task(event_id: int, payload: EventTaskPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM school_event_planner WHERE id=%s", (event_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Event not found")
        cursor.execute(
            """
            INSERT INTO school_event_tasks (event_id, task_title, owner_name, due_date, status, notes)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                event_id,
                payload.task_title.strip(),
                payload.owner_name.strip(),
                _normalize_date(payload.due_date),
                payload.status.strip() or "pending",
                payload.notes.strip(),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Task added"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/api/event-planner/tasks/{task_id}")
def update_event_task(task_id: int, payload: EventTaskPayload, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE school_event_tasks
            SET task_title=%s, owner_name=%s, due_date=%s, status=%s, notes=%s
            WHERE id=%s
            """,
            (
                payload.task_title.strip(),
                payload.owner_name.strip(),
                _normalize_date(payload.due_date),
                payload.status.strip() or "pending",
                payload.notes.strip(),
                task_id,
            ),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
        conn.commit()
        return {"status": "success", "message": "Task updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.delete("/api/event-planner/tasks/{task_id}")
def delete_event_task(task_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM school_event_tasks WHERE id=%s", (task_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
        conn.commit()
        return {"status": "success", "message": "Task deleted"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/api/ai-academic-intelligence/overview")
def get_ai_academic_intelligence_overview(user: dict = Depends(require_roles("admin"))):
    conn = _get_conn()
    try:
        cursor = conn.cursor(dictionary=True)
        dashboard = {"total_students": 0, "total_hostlers": 0, "fee_realized": 0}
        try:
            cursor.execute("SELECT COUNT(*) AS total_students FROM studfulldetails")
            dashboard["total_students"] = int(cursor.fetchone()["total_students"] or 0)
            cursor.execute("SELECT COUNT(*) AS total_hostlers FROM studfulldetails WHERE COALESCE(Hostler, 0) = 1")
            dashboard["total_hostlers"] = int(cursor.fetchone()["total_hostlers"] or 0)
            cursor.execute(
                """
                SELECT COALESCE(SUM(Amount_Paid), 0) AS total_paid
                FROM fees_feestransactions t
                WHERE EXISTS (
                    SELECT 1
                    FROM studfulldetails live_student
                    WHERE live_student.Stud_ID = t.Stud_ID
                )
                """
            )
            dashboard["fee_realized"] = float(cursor.fetchone()["total_paid"] or 0)
        except Exception:
            pass

        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads")
        leads_total = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM admissions_pipeline_leads WHERE follow_up_date < CURDATE() AND status='open'")
        overdue_leads = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_visitors WHERE visitor_date = CURDATE()")
        visitors_today = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_event_planner WHERE start_date >= CURDATE()")
        upcoming_events = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM school_event_tasks WHERE status <> 'done' AND due_date < CURDATE()")
        overdue_event_tasks = int(cursor.fetchone()["total"] or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM hostel_profiles WHERE COALESCE(hostel_status, 'active') = 'active'")
        active_hostel_profiles = int(cursor.fetchone()["total"] or 0)

        cursor.execute(
            """
            SELECT lead_code, student_name, class_interest, follow_up_date, stage, assigned_to
            FROM admissions_pipeline_leads
            WHERE follow_up_date IS NOT NULL AND status='open'
            ORDER BY follow_up_date, updated_at DESC
            LIMIT 5
            """
        )
        lead_watchlist = cursor.fetchall()

        cursor.execute(
            """
            SELECT title, event_type, start_date, coordinator, status
            FROM school_event_planner
            WHERE start_date IS NOT NULL
            ORDER BY start_date
            LIMIT 5
            """
        )
        upcoming_event_rows = cursor.fetchall()

        cursor.execute(
            """
            SELECT visitor_name, visitor_date, purpose, person_to_meet, status
            FROM school_visitors
            WHERE visitor_date >= CURDATE()
            ORDER BY visitor_date, COALESCE(in_time, '00:00')
            LIMIT 5
            """
        )
        visitor_watchlist = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                COALESCE(h.hostel_name, 'Unassigned') AS hostel_name,
                COUNT(*) AS total
            FROM hostel_profiles h
            WHERE COALESCE(h.hostel_status, 'active') = 'active'
            GROUP BY COALESCE(h.hostel_name, 'Unassigned')
            ORDER BY total DESC, hostel_name
            """
        )
        hostel_split = cursor.fetchall()

        readiness_score = max(
            0,
            min(
                100,
                55
                + min(leads_total, 25)
                + min(active_hostel_profiles, 10)
                + min(upcoming_events * 2, 10)
                - min(overdue_leads * 3, 20)
                - min(overdue_event_tasks * 2, 20),
            ),
        )

        priorities = [
            {
                "title": "Admissions Follow-up Load",
                "value": overdue_leads,
                "detail": f"{overdue_leads} overdue lead follow-ups need action.",
                "severity": "high" if overdue_leads >= 5 else ("medium" if overdue_leads else "low"),
            },
            {
                "title": "Upcoming Event Coordination",
                "value": upcoming_events,
                "detail": f"{upcoming_events} planned events are in the pipeline.",
                "severity": "medium" if upcoming_events >= 3 else "low",
            },
            {
                "title": "Visitor Desk Activity",
                "value": visitors_today,
                "detail": f"{visitors_today} visitor entries are scheduled or logged for today.",
                "severity": "medium" if visitors_today >= 8 else "low",
            },
        ]

        return {
            "status": "success",
            "data": {
                "dashboard": dashboard,
                "counts": {
                    "leads_total": leads_total,
                    "overdue_leads": overdue_leads,
                    "visitors_today": visitors_today,
                    "upcoming_events": upcoming_events,
                    "overdue_event_tasks": overdue_event_tasks,
                    "active_hostel_profiles": active_hostel_profiles,
                },
                "readiness_score": readiness_score,
                "lead_watchlist": lead_watchlist,
                "upcoming_event_rows": upcoming_event_rows,
                "visitor_watchlist": visitor_watchlist,
                "hostel_split": hostel_split,
                "priorities": priorities,
                "roadmap": [
                    "Predict admission conversion probability from follow-up history and source quality.",
                    "Detect hostel risk patterns from health notes, room density, and delayed fee-plan status.",
                    "Forecast visitor peaks for parent-meeting and event-heavy school days.",
                    "Recommend event staffing and checklist focus from upcoming schedule pressure.",
                    "Blend marks, attendance, and fee behavior into student support signals.",
                ],
            },
        }
    finally:
        conn.close()
