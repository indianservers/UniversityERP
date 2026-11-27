from FeeTerms import active_concession_sql
from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from typing import Optional, List, Any, Dict
from datetime import datetime
import json
import os
import re
import urllib.error
import urllib.request
import database
from AuthRouter import get_current_parent, get_current_user, ensure_parent_auth_tables
from security import hash_password, verify_password
from utils import parse_datetime

router = APIRouter(prefix="/api/parent", tags=["Parent"])


class ParentExamInsightPayload(BaseModel):
    exam: Optional[str] = None


def _safe_float(value: Any) -> float:
    if value is None:
        return 0.0
    try:
        return float(value)
    except Exception:
        return 0.0


def _get_academic_years(cursor) -> List[str]:
    years: List[str] = []
    for table_name in ("academicyears", "academicyear"):
        try:
            cursor.execute(f"SELECT * FROM {table_name}")
            for row in cursor.fetchall() or []:
                values = list(row.values())
                if values:
                    year = str(values[0]).strip()
                    if year and year not in years:
                        years.append(year)
        except Exception:
            continue
    years.sort(reverse=True)
    return years


def _get_current_academic_year(cursor) -> str:
    for table_name in ("academicyear", "academicyears"):
        try:
            cursor.execute(f"SELECT * FROM {table_name} LIMIT 1")
            row = cursor.fetchone() or {}
            values = list(row.values())
            if values and str(values[0]).strip():
                return str(values[0]).strip()
        except Exception:
            continue
    return ""


def _has_column(cursor, table_name: str, column_name: str) -> bool:
    cursor.execute(f"SHOW COLUMNS FROM {table_name} LIKE %s", (column_name,))
    exists = cursor.fetchone() is not None
    try:
        cursor.fetchall()
    except Exception:
        pass
    return exists


def _active_student_filter(cursor, alias: str = "") -> str:
    if not _has_column(cursor, "studfulldetails", "Deactive"):
        return ""
    prefix = f"{alias}." if alias else ""
    return f" AND COALESCE({prefix}Deactive, 0) = 0"


def _ensure_parent_student_mapping(cursor, parent_username: str, stud_id: str) -> None:
    cursor.execute(
        "SELECT 1 FROM Parent_Student_Map WHERE parent_username=%s AND stud_id=%s",
        (parent_username, stud_id),
    )
    if not cursor.fetchone():
        raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")


def _get_parent_student_permissions(cursor, parent_username: str, stud_id: str) -> Dict[str, int]:
    _ensure_parent_admin_tables(cursor)
    cursor.execute(
        """
        SELECT COALESCE(can_view_fees,1) AS can_view_fees,
               COALESCE(can_view_exams,1) AS can_view_exams,
               COALESCE(can_view_attendance,1) AS can_view_attendance
        FROM Parent_Student_Map
        WHERE parent_username=%s AND stud_id=%s
        LIMIT 1
        """,
        (parent_username, stud_id),
    )
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")
    def _perm(key: str, index: int) -> int:
        value = row.get(key) if isinstance(row, dict) else row[index]
        return 1 if value is None else int(value)
    return {
        "can_view_fees": _perm("can_view_fees", 0),
        "can_view_exams": _perm("can_view_exams", 1),
        "can_view_attendance": _perm("can_view_attendance", 2),
    }


def _require_parent_student_permission(cursor, parent_username: str, stud_id: str, permission: str) -> None:
    permissions = _get_parent_student_permissions(cursor, parent_username, stud_id)
    if not permissions.get(permission, 1):
        raise HTTPException(status_code=403, detail=f"Forbidden: {permission.replace('_', ' ')} is disabled for this guardian")


def _ensure_parent_notification_tables(conn) -> None:
    if database.is_production_safe_mode():return
    database.ensure_notification_tables(conn)
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS Parent_Notifications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                sender_id INT DEFAULT 1,
                message TEXT,
                recipient_type VARCHAR(50),
                recipient_value VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                is_active TINYINT(1) DEFAULT 1
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS Parent_Notification_Read_Status (
                id INT AUTO_INCREMENT PRIMARY KEY,
                notification_id INT,
                parent_username VARCHAR(50),
                is_read TINYINT(1) DEFAULT 0,
                read_at TIMESTAMP NULL DEFAULT NULL,
                UNIQUE KEY uq_parent_notification_read (notification_id, parent_username)
            )
            """
        )
        conn.commit()
    finally:
        cursor.close()


def _ensure_parent_admin_tables(cursor) -> None:
    if database.is_production_safe_mode():return
    cursor.execute("CREATE TABLE IF NOT EXISTS ERP_Users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) UNIQUE, password VARCHAR(255), role VARCHAR(20) DEFAULT 'admin')")
    cursor.execute("CREATE TABLE IF NOT EXISTS ERP_Sessions (username VARCHAR(50), session_id VARCHAR(100), expires BIGINT)")
    cursor.execute("CREATE TABLE IF NOT EXISTS Parent_Details (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) UNIQUE, first_name VARCHAR(150), middle_name VARCHAR(150), last_name VARCHAR(150), email VARCHAR(255), mobile1 VARCHAR(20), mobile2 VARCHAR(20), address TEXT, relationship_type VARCHAR(40) DEFAULT 'Guardian', is_active TINYINT(1) DEFAULT 1)")
    cursor.execute("CREATE TABLE IF NOT EXISTS Parent_Student_Map (id INT AUTO_INCREMENT PRIMARY KEY, parent_username VARCHAR(50), stud_id VARCHAR(50), UNIQUE(parent_username, stud_id))")
    for column_name, sql in {
        "relationship_type": "ALTER TABLE Parent_Details ADD COLUMN relationship_type VARCHAR(40) DEFAULT 'Guardian' AFTER address",
        "is_active": "ALTER TABLE Parent_Details ADD COLUMN is_active TINYINT(1) DEFAULT 1 AFTER relationship_type",
        "primary_guardian": "ALTER TABLE Parent_Details ADD COLUMN primary_guardian TINYINT(1) DEFAULT 0 AFTER is_active",
        "emergency_contact": "ALTER TABLE Parent_Details ADD COLUMN emergency_contact TINYINT(1) DEFAULT 0 AFTER primary_guardian",
        "sponsor_access": "ALTER TABLE Parent_Details ADD COLUMN sponsor_access TINYINT(1) DEFAULT 0 AFTER emergency_contact",
        "preferred_language": "ALTER TABLE Parent_Details ADD COLUMN preferred_language VARCHAR(40) DEFAULT 'English' AFTER sponsor_access",
    }.items():
        if not _has_column(cursor, "Parent_Details", column_name):
            cursor.execute(sql)
    for column_name, sql in {
        "relationship_type": "ALTER TABLE Parent_Student_Map ADD COLUMN relationship_type VARCHAR(40) DEFAULT 'Guardian' AFTER stud_id",
        "is_primary": "ALTER TABLE Parent_Student_Map ADD COLUMN is_primary TINYINT(1) DEFAULT 0 AFTER relationship_type",
        "can_view_fees": "ALTER TABLE Parent_Student_Map ADD COLUMN can_view_fees TINYINT(1) DEFAULT 1 AFTER is_primary",
        "can_view_exams": "ALTER TABLE Parent_Student_Map ADD COLUMN can_view_exams TINYINT(1) DEFAULT 1 AFTER can_view_fees",
        "can_view_attendance": "ALTER TABLE Parent_Student_Map ADD COLUMN can_view_attendance TINYINT(1) DEFAULT 1 AFTER can_view_exams",
    }.items():
        if not _has_column(cursor, "Parent_Student_Map", column_name):
            cursor.execute(sql)
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Admin_Audit_Log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            actor_username VARCHAR(80),
            action VARCHAR(80),
            parent_username VARCHAR(80),
            details TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_parent_audit_parent (parent_username),
            INDEX idx_parent_audit_created (created_at)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Login_Sessions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80),
            session_id VARCHAR(120),
            device_label VARCHAR(120) DEFAULT '',
            ip_address VARCHAR(80) DEFAULT '',
            user_agent TEXT,
            expires BIGINT DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_parent_login_sessions (parent_username, expires)
        )
        """
    )


def _ensure_parent_engagement_tables(cursor) -> None:
    if database.is_production_safe_mode():return
    _ensure_parent_admin_tables(cursor)
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Preferences (
            parent_username VARCHAR(80) NOT NULL PRIMARY KEY,
            whatsapp_enabled TINYINT(1) DEFAULT 1,
            sms_enabled TINYINT(1) DEFAULT 1,
            email_enabled TINYINT(1) DEFAULT 1,
            attendance_alerts TINYINT(1) DEFAULT 1,
            fee_alerts TINYINT(1) DEFAULT 1,
            exam_alerts TINYINT(1) DEFAULT 1,
            homework_alerts TINYINT(1) DEFAULT 1,
            language VARCHAR(40) DEFAULT 'English',
            quiet_hours VARCHAR(80) DEFAULT '',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Communication_Log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80),
            stud_id VARCHAR(50) DEFAULT NULL,
            subject VARCHAR(180) DEFAULT '',
            message TEXT,
            channel VARCHAR(40) DEFAULT 'portal',
            status VARCHAR(40) DEFAULT 'queued',
            sent_by VARCHAR(80) DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_parent_comm_parent (parent_username, created_at),
            INDEX idx_parent_comm_channel (channel, status)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Profile_Change_Requests (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80) NOT NULL,
            requested_payload LONGTEXT,
            reason TEXT,
            status VARCHAR(40) DEFAULT 'pending',
            admin_note TEXT,
            reviewed_by VARCHAR(80) DEFAULT NULL,
            reviewed_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_parent_profile_change (parent_username, status)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Consents (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80) NOT NULL,
            stud_id VARCHAR(50) DEFAULT NULL,
            consent_type VARCHAR(80) NOT NULL,
            consent_status VARCHAR(30) DEFAULT 'pending',
            consent_text TEXT,
            signed_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_parent_consent (parent_username, stud_id, consent_type),
            INDEX idx_parent_consent_status (consent_status)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Service_Requests (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80) NOT NULL,
            stud_id VARCHAR(50) DEFAULT NULL,
            request_type VARCHAR(80) NOT NULL,
            subject VARCHAR(180) NOT NULL,
            description TEXT,
            preferred_date DATE NULL,
            status VARCHAR(40) DEFAULT 'submitted',
            priority VARCHAR(30) DEFAULT 'normal',
            assigned_to VARCHAR(120) DEFAULT NULL,
            admin_note TEXT,
            closed_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_parent_request_status (status, request_type),
            INDEX idx_parent_request_user (parent_username, stud_id)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Documents (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80) NOT NULL,
            stud_id VARCHAR(50) DEFAULT NULL,
            document_type VARCHAR(100) NOT NULL,
            document_name VARCHAR(180) NOT NULL,
            file_url TEXT,
            verification_status VARCHAR(40) DEFAULT 'pending',
            verified_by VARCHAR(80) DEFAULT NULL,
            verified_at DATETIME NULL,
            admin_note TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_parent_doc_status (verification_status, document_type),
            INDEX idx_parent_doc_user (parent_username, stud_id)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Access_Audit (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(80) NOT NULL,
            action VARCHAR(80) NOT NULL,
            stud_id VARCHAR(50) DEFAULT NULL,
            details TEXT,
            ip_address VARCHAR(80) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_parent_access_audit (parent_username, created_at)
        )
        """
    )


def _audit_parent_admin(cursor, actor: str, action: str, parent_username: str, details: str = "") -> None:
    cursor.execute(
        """
        INSERT INTO Parent_Admin_Audit_Log (actor_username, action, parent_username, details)
        VALUES (%s, %s, %s, %s)
        """,
        (actor or "admin", action, parent_username, details[:1000]),
    )


def _audit_parent_access(cursor, parent_username: str, action: str, stud_id: str = "", details: str = "") -> None:
    cursor.execute(
        """
        INSERT INTO Parent_Access_Audit (parent_username, action, stud_id, details)
        VALUES (%s, %s, %s, %s)
        """,
        (parent_username, action, stud_id or None, details[:1000]),
    )


def _revoke_parent_access(cursor, parent_username: str, revoke_devices: bool = True, except_session_id: str = "") -> Dict[str, int]:
    if except_session_id:
        cursor.execute(
            "DELETE FROM ERP_Sessions WHERE username=%s AND session_id<>%s",
            (parent_username, except_session_id),
        )
    else:
        cursor.execute("DELETE FROM ERP_Sessions WHERE username=%s", (parent_username,))
    sessions_revoked = cursor.rowcount or 0

    devices_revoked = 0
    if revoke_devices:
        ensure_parent_auth_tables(cursor)
        cursor.execute("DELETE FROM Parent_Device_Tokens WHERE username=%s", (parent_username,))
        devices_revoked = cursor.rowcount or 0

    return {"sessions_revoked": sessions_revoked, "devices_revoked": devices_revoked}


def _fetch_parent_active_sessions(cursor, parent_username: str) -> List[Dict[str, Any]]:
    cursor.execute(
        """
        SELECT session_id, created_at, last_seen, ip_address, user_agent, expires
        FROM ERP_Sessions
        WHERE username=%s AND expires > %s
        ORDER BY last_seen DESC, created_at DESC
        """,
        (parent_username, int(datetime.now().timestamp())),
    )
    return cursor.fetchall() or []


def _fetch_parent_remembered_devices(cursor, parent_username: str) -> List[Dict[str, Any]]:
    ensure_parent_auth_tables(cursor)
    cursor.execute(
        """
        SELECT id, created_at, last_used_at, ip_address, user_agent, expires
        FROM Parent_Device_Tokens
        WHERE username=%s AND expires > %s
        ORDER BY COALESCE(last_used_at, created_at) DESC
        """,
        (parent_username, int(datetime.now().timestamp())),
    )
    return cursor.fetchall() or []


def _insert_school_notification(cursor, parent_username: str, stud_id: Optional[str], message: str, sender_id: int = 1) -> None:
    target_type = "student" if stud_id else "all"
    target_value = stud_id or ""
    cursor.execute(
        """
        INSERT INTO School_Notifications
            (sender_id, message, target_type, target_value, parent_username, stud_id, is_active)
        VALUES (%s, %s, %s, %s, %s, %s, 1)
        """,
        (sender_id, message, target_type, target_value, parent_username or None, stud_id or None),
    )


def _require_admin(user: dict) -> None:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")


def _normalize_parent_mobile(value: Any) -> str:
    return re.sub(r"\D+", "", str(value or ""))


def _normalized_mobile_sql(column_name: str = "MobileNumber") -> str:
    expr = f"COALESCE({column_name}, '')"
    for token in (" ", "-", "+", "(", ")", "."):
        expr = f"REPLACE({expr}, '{token}', '')"
    return expr


def _student_state_select_expr(cursor) -> str:
    if _has_column(cursor, "studfulldetails", "Res_State"):
        return "Res_State"
    if _has_column(cursor, "studfulldetails", "Res_Dist"):
        return "Res_Dist AS Res_State"
    return "'' AS Res_State"


def _student_parent_display_name(student: Dict[str, Any]) -> Dict[str, str]:
    father_name = str(student.get("Father_Name") or "").strip()
    mother_name = str(student.get("Mother_Name") or "").strip()
    student_name = str(student.get("Stud_Name") or "").strip()
    full_name = father_name or mother_name or f"{student_name} Parent".strip() or "Parent"
    parts = full_name.split()
    return {
        "first_name": parts[0] if parts else "Parent",
        "middle_name": " ".join(parts[1:-1]) if len(parts) > 2 else "",
        "last_name": parts[-1] if len(parts) > 1 else "",
        "relationship_type": "Father" if father_name else ("Mother" if mother_name else "Guardian"),
    }


def _fetch_active_students_for_parent_mobile(cursor, mobile: str) -> List[Dict[str, Any]]:
    active_filter = _active_student_filter(cursor)
    mobile_expr = _normalized_mobile_sql("MobileNumber")
    state_expr = _student_state_select_expr(cursor)
    cursor.execute(
        f"""
        SELECT Stud_ID, Stud_Name, Course, Section, MobileNumber, EmailId,
               Father_Name, Mother_Name, Res_Door_no, Res_Street, Res_City, {state_expr}
        FROM studfulldetails
        WHERE {mobile_expr} = %s{active_filter}
        ORDER BY Course, Section, Stud_Name, Stud_ID
        """,
        (mobile,),
    )
    return cursor.fetchall() or []


def _sync_parent_students_for_mobile(cursor, parent_username: str, mobile: str) -> List[Dict[str, Any]]:
    students = _fetch_active_students_for_parent_mobile(cursor, mobile)
    for student in students:
        name_parts = _student_parent_display_name(student)
        cursor.execute(
            """
            INSERT INTO Parent_Student_Map
                (parent_username, stud_id, relationship_type, is_primary, can_view_fees, can_view_exams, can_view_attendance)
            VALUES (%s, %s, %s, 1, 1, 1, 1)
            ON DUPLICATE KEY UPDATE
                relationship_type = IF(COALESCE(relationship_type,'')='', VALUES(relationship_type), relationship_type),
                is_primary = IF(COALESCE(is_primary,0)=0, VALUES(is_primary), is_primary),
                can_view_fees = IF(can_view_fees IS NULL, VALUES(can_view_fees), can_view_fees),
                can_view_exams = IF(can_view_exams IS NULL, VALUES(can_view_exams), can_view_exams),
                can_view_attendance = IF(can_view_attendance IS NULL, VALUES(can_view_attendance), can_view_attendance)
            """,
            (parent_username, student.get("Stud_ID"), name_parts["relationship_type"]),
        )
    return students


def _build_parent_fee_summary(cursor, stud_id: str, academic_year: str) -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT Stud_ID, Stud_Name, Course, Section, Seattype, Hostler,
               PEN, APAAR_Number, Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number
        FROM studfulldetails
        WHERE Stud_ID = %s
        LIMIT 1
        """,
        (stud_id,),
    )
    student = cursor.fetchone()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    seat_type = student.get("Seattype") or ""
    is_hostler = str(student.get("Hostler") or "").strip() in {"1", "True", "true", "YES", "Yes"}
    fee_map: Dict[str, Dict[str, float]] = {}

    cursor.execute(
        """
        SELECT s.Type, s.Amount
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
        (stud_id, academic_year, 1 if is_hostler else 0, seat_type),
    )
    for row in cursor.fetchall() or []:
        fee_type = row["Type"]
        fee_map[fee_type] = {
            "FeeType": fee_type,
            "TotalFee": _safe_float(row["Amount"]),
        }

    cursor.execute(
        """
        SELECT Type, Amount, AddToDue, StudSeatType
        FROM fees_feestructure
        WHERE Course = %s AND AcademicYear = %s AND AddToDue = 1
        ORDER BY ID
        """,
        (student["Course"], academic_year),
    )
    for row in cursor.fetchall() or []:
        target_seat = str(row.get("StudSeatType") or "ALL").strip()
        include_row = (
            target_seat.upper() == "ALL"
            or (target_seat.lower() == "hostel" and is_hostler)
            or (seat_type and target_seat == seat_type)
        )
        if not include_row:
            continue

        fee_type = row["Type"]
        if fee_type not in fee_map:
            fee_map[fee_type] = {
                "FeeType": fee_type,
                "TotalFee": _safe_float(row["Amount"]),
            }

    fee_data: List[Dict[str, Any]] = []
    for fee_type, row in fee_map.items():
        expected = _safe_float(row["TotalFee"])
        due_date = _get_fee_due_date(cursor, student.get("Course") or "", academic_year, fee_type)

        cursor.execute(
            """
            SELECT SUM(Amount_Paid) AS Tot
            FROM fees_feestransactions
            WHERE Stud_ID = %s AND Type = %s AND AcademicYear = %s
            """,
            (stud_id, fee_type, academic_year),
        )
        paid_row = cursor.fetchone() or {}
        paid = _safe_float(paid_row.get("Tot"))

        cursor.execute(
            f"""
            SELECT SUM(Amount) AS Tot
            FROM fee_consessions
            WHERE Stud_ID = %s AND Feetype = %s AND AcademicYear = %s
              AND {active_concession_sql()}
            """,
            (stud_id, fee_type, academic_year),
        )
        concession_row = cursor.fetchone() or {}
        concession = _safe_float(concession_row.get("Tot"))

        balance = max(expected - paid - concession, 0.0)
        fee_data.append(
            {
                "FeeType": fee_type,
                "TotalFee": expected,
                "Paid": paid,
                "Concession": concession,
                "Balance": balance,
                "DueDate": due_date,
            }
        )

    fee_data.sort(key=lambda row: str(row["FeeType"]))

    cursor.execute(
        """
        SELECT ID, Amount_Paid, On_Date, Type, Details, Time, PaidBy, Payment_Mode, Ack_Number, Fee_Reciept_No
        FROM fees_feestransactions
        WHERE Stud_ID = %s AND AcademicYear = %s
        ORDER BY On_Date DESC, ID DESC
        """,
        (stud_id, academic_year),
    )
    transaction_history = cursor.fetchall() or []

    total_expected = sum(_safe_float(row.get("TotalFee")) for row in fee_data)
    total_paid = sum(_safe_float(row.get("Paid")) for row in fee_data)
    total_concession = sum(_safe_float(row.get("Concession")) for row in fee_data)
    total_balance = sum(_safe_float(row.get("Balance")) for row in fee_data)
    unpaid_fee_data = [row for row in fee_data if _safe_float(row.get("Balance")) > 0]

    return {
        "student": student,
        "academic_year": academic_year,
        "summary": {
            "total_expected": total_expected,
            "total_paid": total_paid,
            "total_concession": total_concession,
            "balance": total_balance,
        },
        "fee_data": fee_data,
        "unpaid_fee_data": unpaid_fee_data,
        "transaction_history": transaction_history,
    }


def _get_fee_due_date(cursor, course: str, academic_year: str, fee_type: str) -> str:
    try:
        cursor.execute(
            """
            SELECT AfterDate
            FROM fees_feefines
            WHERE Course = %s AND AcademicYear = %s AND FeeType = %s
            ORDER BY AfterDate
            """,
            (course, academic_year, fee_type),
        )
        parsed_dates = []
        for row in cursor.fetchall() or []:
            parsed = parse_datetime(row.get("AfterDate"))
            if parsed:
                parsed_dates.append(parsed)
        if not parsed_dates:
            return ""
        today = datetime.now().date()
        upcoming = [value for value in parsed_dates if value.date() >= today]
        selected = min(upcoming) if upcoming else max(parsed_dates)
        return selected.strftime("%Y-%m-%d")
    except Exception:
        return ""


class AssignStudentPayload(BaseModel):
    parent_username: str
    stud_id: str

class ParentProfilePayload(BaseModel):
    first_name: str
    middle_name: Optional[str] = None
    last_name: str
    email: Optional[str] = None
    mobile1: str
    mobile2: Optional[str] = None
    address: Optional[str] = None
    relationship_type: Optional[str] = "Guardian"

class ParentCreatePayload(ParentProfilePayload):
    username: str
    password: str

class ParentFromStudentMobilePayload(BaseModel):
    stud_id: str
    reset_password_to_mobile: Optional[bool] = True

class UpdateParentPasswordPayload(BaseModel):
    parent_username: str
    new_password: str

class ParentSelfPasswordPayload(BaseModel):
    current_password: str
    new_password: str

class ParentAbsenceReasonPayload(BaseModel):
    absence_date: str
    reason: str
    note_type: Optional[str] = "leave_reason"

class NotificationPayload(BaseModel):
    parent_username: str
    stud_id: Optional[str] = None
    message: str


class ParentImportRow(BaseModel):
    username: str
    password: str
    first_name: str
    middle_name: Optional[str] = ""
    last_name: str
    email: Optional[str] = ""
    mobile1: str
    mobile2: Optional[str] = ""
    address: Optional[str] = ""
    stud_ids: Optional[List[str]] = []
    relationship_type: Optional[str] = "Guardian"


class ParentBulkImportPayload(BaseModel):
    parents: List[ParentImportRow]
    update_existing: bool = True


class ParentCredentialDispatchPayload(BaseModel):
    parent_username: str
    temp_password: str


class ParentStatusPayload(BaseModel):
    is_active: bool


class ParentBulkActionPayload(BaseModel):
    parent_usernames: List[str]

class ParentAssignmentPermissionPayload(BaseModel):
    relationship_type: Optional[str] = "Guardian"
    is_primary: bool = False
    can_view_fees: bool = True
    can_view_exams: bool = True
    can_view_attendance: bool = True

class ParentBulkMessagePayload(BaseModel):
    parent_usernames: Optional[List[str]] = []
    class_name: Optional[str] = ""
    section: Optional[str] = ""
    subject: Optional[str] = "Parent communication"
    message: str
    channel: Optional[str] = "portal"


class ParentPreferencesPayload(BaseModel):
    whatsapp_enabled: bool = True
    sms_enabled: bool = True
    email_enabled: bool = True
    attendance_alerts: bool = True
    fee_alerts: bool = True
    exam_alerts: bool = True
    homework_alerts: bool = True
    language: str = "English"
    quiet_hours: str = ""


class ParentConsentPayload(BaseModel):
    stud_id: Optional[str] = None
    consent_type: str
    consent_status: str = "accepted"
    consent_text: Optional[str] = ""


class ParentRequestPayload(BaseModel):
    stud_id: Optional[str] = None
    request_type: str
    subject: str
    description: Optional[str] = ""
    preferred_date: Optional[str] = ""
    priority: Optional[str] = "normal"


class ParentRequestStatusPayload(BaseModel):
    status: str
    assigned_to: Optional[str] = ""
    admin_note: Optional[str] = ""


class ParentDocumentPayload(BaseModel):
    stud_id: Optional[str] = None
    document_type: str
    document_name: str
    file_url: Optional[str] = ""


class ParentDocumentStatusPayload(BaseModel):
    verification_status: str
    admin_note: Optional[str] = ""

class ParentProfileChangePayload(ParentProfilePayload):
    reason: Optional[str] = ""


class ParentProfileChangeStatusPayload(BaseModel):
    status: str
    admin_note: Optional[str] = ""


def _normalize_parent_date(value: Optional[str]) -> Optional[str]:
    raw = (value or "").strip()
    if not raw:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    raise HTTPException(status_code=400, detail=f"Invalid date '{raw}'. Use YYYY-MM-DD.")


# Admin-only helper endpoints for parent user mapping / list
@router.get("/admin/overview")
def get_parent_admin_overview(user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute("SELECT COUNT(*) AS total FROM ERP_Users WHERE role='parent'")
        total_parents = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute("SELECT COUNT(DISTINCT stud_id) AS total FROM Parent_Student_Map")
        linked_students = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM Parent_Service_Requests WHERE status NOT IN ('closed','rejected','completed')")
        open_requests = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM Parent_Documents WHERE verification_status='pending'")
        pending_documents = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM Parent_Consents WHERE consent_status='pending'")
        pending_consents = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute("SELECT COUNT(*) AS total FROM Parent_Details WHERE COALESCE(is_active,1)=0")
        locked_accounts = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute(
            """
            SELECT request_type, COUNT(*) AS total
            FROM Parent_Service_Requests
            GROUP BY request_type
            ORDER BY total DESC, request_type
            LIMIT 12
            """
        )
        request_breakdown = cursor.fetchall() or []
        return {
            "status": "success",
            "counts": {
                "total_parents": total_parents,
                "linked_students": linked_students,
                "open_requests": open_requests,
                "pending_documents": pending_documents,
                "pending_consents": pending_consents,
                "locked_accounts": locked_accounts,
            },
            "request_breakdown": request_breakdown,
        }
    finally:
        conn.close()


@router.get("/admin/parents")
def get_parent_users(user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        ensure_parent_auth_tables(cursor)
        cursor.execute(
            "SELECT u.username, d.first_name, d.middle_name, d.last_name, d.email, d.mobile1, d.mobile2, d.address, "
            "COALESCE(d.relationship_type, 'Guardian') AS relationship_type, COALESCE(d.is_active, 1) AS is_active, "
            "GROUP_CONCAT(DISTINCT m.stud_id) AS assigned_students, MAX(l.login_at) AS last_login_at "
            "FROM ERP_Users u "
            "LEFT JOIN Parent_Details d ON u.username = d.username "
            "LEFT JOIN Parent_Student_Map m ON u.username = m.parent_username "
            "LEFT JOIN Parent_Login_Activity l ON u.username = l.username "
            "WHERE u.role = %s "
            "GROUP BY u.username, d.first_name, d.middle_name, d.last_name, d.email, d.mobile1, d.mobile2, d.address, d.relationship_type, d.is_active",
            ('parent',)
        )
        rows = cursor.fetchall()
        now_ts = int(datetime.now().timestamp())
        seven_days = 7 * 24 * 60 * 60
        for r in rows:
            if r.get('assigned_students'):
                r['assigned_students'] = r['assigned_students'].split(',')
            else:
                r['assigned_students'] = []
            last_login_at = int(r.get("last_login_at") or 0)
            r["active_last_7_days"] = bool(last_login_at and now_ts - last_login_at <= seven_days)
        return {"status": "success", "parents": rows}
    finally:
        conn.close()


@router.post("/admin/parents")
def create_parent_user(payload: ParentCreatePayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    if len(payload.password or "") < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        username = payload.username.strip()
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s", (username,))
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="Username already exists")
        cursor.execute(
            "INSERT INTO ERP_Users (username, password, role) VALUES (%s, %s, 'parent')",
            (username, hash_password(payload.password)),
        )
        cursor.execute(
            """
            INSERT INTO Parent_Details
                (username, first_name, middle_name, last_name, email, mobile1, mobile2, address, relationship_type, is_active)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,1)
            """,
            (
                username, payload.first_name, payload.middle_name or "", payload.last_name,
                payload.email or "", payload.mobile1, payload.mobile2 or "", payload.address or "",
                payload.relationship_type or "Guardian",
            ),
        )
        _audit_parent_admin(cursor, user.get("username", "admin"), "create_parent", username, "Created parent account")
        conn.commit()
        return {"status": "success", "message": "Parent registered successfully", "username": username}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/admin/parents/from-student-mobile")
def create_parent_user_from_student_mobile(payload: ParentFromStudentMobilePayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    stud_id = str(payload.stud_id or "").strip()
    if not stud_id:
        raise HTTPException(status_code=400, detail="Student ID is required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        active_filter = _active_student_filter(cursor)
        state_expr = _student_state_select_expr(cursor)
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Course, Section, MobileNumber, EmailId,
                   Father_Name, Mother_Name, Res_Door_no, Res_Street, Res_City, {state_expr}
            FROM studfulldetails
            WHERE Stud_ID=%s{active_filter}
            LIMIT 1
            """,
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Active student not found")

        mobile = _normalize_parent_mobile(student.get("MobileNumber"))
        if len(mobile) < 6:
            raise HTTPException(status_code=400, detail="Student mobile number is missing or invalid")

        cursor.execute("SELECT username, role FROM ERP_Users WHERE username=%s LIMIT 1", (mobile,))
        existing_user = cursor.fetchone()
        created = False
        if existing_user and existing_user.get("role") != "parent":
            raise HTTPException(status_code=409, detail="This mobile number is already used by a non-parent user")
        if not existing_user:
            cursor.execute(
                "INSERT INTO ERP_Users (username, password, role) VALUES (%s, %s, 'parent')",
                (mobile, hash_password(mobile)),
            )
            created = True
        elif payload.reset_password_to_mobile:
            cursor.execute(
                "UPDATE ERP_Users SET password=%s WHERE username=%s AND role='parent'",
                (hash_password(mobile), mobile),
            )
            _revoke_parent_access(cursor, mobile, revoke_devices=True)

        name_parts = _student_parent_display_name(student)
        address = ", ".join(
            str(student.get(key) or "").strip()
            for key in ("Res_Door_no", "Res_Street", "Res_City", "Res_State")
            if str(student.get(key) or "").strip()
        )
        cursor.execute(
            """
            INSERT INTO Parent_Details
                (username, first_name, middle_name, last_name, email, mobile1, mobile2, address, relationship_type, is_active)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,1)
            ON DUPLICATE KEY UPDATE
                first_name=IF(COALESCE(first_name,'')='',VALUES(first_name),first_name),
                middle_name=IF(COALESCE(middle_name,'')='',VALUES(middle_name),middle_name),
                last_name=IF(COALESCE(last_name,'')='',VALUES(last_name),last_name),
                email=IF(COALESCE(email,'')='',VALUES(email),email),
                mobile1=VALUES(mobile1),
                address=IF(COALESCE(address,'')='',VALUES(address),address),
                relationship_type=IF(COALESCE(relationship_type,'')='',VALUES(relationship_type),relationship_type),
                is_active=1
            """,
            (
                mobile,
                name_parts["first_name"],
                name_parts["middle_name"],
                name_parts["last_name"],
                student.get("EmailId") or "",
                mobile,
                "",
                address,
                name_parts["relationship_type"],
            ),
        )
        synced_students = _sync_parent_students_for_mobile(cursor, mobile, mobile)
        mapped_student_ids = [str(row.get("Stud_ID") or "") for row in synced_students if row.get("Stud_ID")]
        mapped = stud_id in mapped_student_ids
        _audit_parent_admin(
            cursor,
            user.get("username", "admin"),
            "create_parent_from_student_mobile" if created else "map_student_to_mobile_parent",
            mobile,
            f"Student {stud_id} requested; synced {len(mapped_student_ids)} active student(s) for parent mobile",
        )
        conn.commit()
        return {
            "status": "success",
            "message": (
                f"Parent account created from student mobile and synced {len(mapped_student_ids)} student(s)."
                if created
                else f"Existing parent mobile account synced with {len(mapped_student_ids)} student(s)."
            ),
            "username": mobile,
            "mobile": mobile,
            "stud_id": stud_id,
            "student_name": student.get("Stud_Name") or "",
            "created": created,
            "password_reset_to_mobile": bool((not created) and payload.reset_password_to_mobile),
            "mapped": mapped,
            "synced_students": mapped_student_ids,
            "synced_count": len(mapped_student_ids),
            "initial_password": mobile if (created or payload.reset_password_to_mobile) else "",
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/admin/parents/import")
def import_parent_users(payload: ParentBulkImportPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    if not payload.parents:
        raise HTTPException(status_code=400, detail="No parent rows supplied")
    if len(payload.parents) > 1000:
        raise HTTPException(status_code=400, detail="Import up to 1000 parents at a time")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    created = 0
    updated = 0
    mapped = 0
    skipped: List[Dict[str, Any]] = []
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        for index, row in enumerate(payload.parents, start=1):
            username = (row.username or "").strip()
            password = (row.password or "").strip()
            first_name = (row.first_name or "").strip()
            last_name = (row.last_name or "").strip()
            mobile1 = (row.mobile1 or "").strip()
            if not username or not password or not first_name or not last_name or not mobile1:
                skipped.append({"row": index, "username": username, "reason": "Missing username, password, first_name, last_name, or mobile1"})
                continue

            cursor.execute("SELECT username FROM ERP_Users WHERE username=%s", (username,))
            existing = cursor.fetchone()
            if existing and not payload.update_existing:
                skipped.append({"row": index, "username": username, "reason": "Parent already exists"})
                continue
            if existing:
                cursor.execute("UPDATE ERP_Users SET role='parent' WHERE username=%s", (username,))
                updated += 1
            else:
                cursor.execute(
                    "INSERT INTO ERP_Users (username, password, role) VALUES (%s, %s, 'parent')",
                    (username, hash_password(password)),
                )
                created += 1

            cursor.execute(
                """
                INSERT INTO Parent_Details (username, first_name, middle_name, last_name, email, mobile1, mobile2, address, relationship_type)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON DUPLICATE KEY UPDATE
                    first_name=VALUES(first_name),
                    middle_name=VALUES(middle_name),
                    last_name=VALUES(last_name),
                    email=VALUES(email),
                    mobile1=VALUES(mobile1),
                    mobile2=VALUES(mobile2),
                    address=VALUES(address),
                    relationship_type=VALUES(relationship_type)
                """,
                (
                    username,
                    first_name,
                    (row.middle_name or "").strip(),
                    last_name,
                    (row.email or "").strip(),
                    mobile1,
                    (row.mobile2 or "").strip(),
                    (row.address or "").strip(),
                    (row.relationship_type or "Guardian").strip() or "Guardian",
                ),
            )
            _audit_parent_admin(cursor, user.get("username", "admin"), "bulk_import_parent", username, "CSV import/upsert")

            for stud_id in row.stud_ids or []:
                clean_stud_id = str(stud_id or "").strip()
                if not clean_stud_id:
                    continue
                cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s LIMIT 1", (clean_stud_id,))
                if not cursor.fetchone():
                    skipped.append({"row": index, "username": username, "reason": f"Student not found: {clean_stud_id}"})
                    continue
                cursor.execute(
                    "INSERT IGNORE INTO Parent_Student_Map (parent_username, stud_id) VALUES (%s, %s)",
                    (username, clean_stud_id),
                )
                if cursor.rowcount:
                    mapped += 1
        conn.commit()
        return {
            "status": "success",
            "message": f"Imported {created} new and updated {updated} parent account(s).",
            "created": created,
            "updated": updated,
            "mapped": mapped,
            "skipped": skipped,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/admin/parents/{parent_username}/communication-log")
def get_parent_communication_log(parent_username: str, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        _ensure_parent_notification_tables(conn)
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role='parent'", (parent_username,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Parent user not found")
        cursor.execute("SELECT stud_id FROM Parent_Student_Map WHERE parent_username=%s", (parent_username,))
        stud_ids = [row["stud_id"] for row in cursor.fetchall() or [] if row.get("stud_id")]
        logs: List[Dict[str, Any]] = []

        school_params: List[Any] = [parent_username]
        school_conditions = ["parent_username = %s"]
        if stud_ids:
            placeholders = ",".join(["%s"] * len(stud_ids))
            school_conditions.append(f"stud_id IN ({placeholders})")
            school_params.extend(stud_ids)
        cursor.execute(
            f"""
            SELECT id, 'School Notification' AS channel, message, stud_id, created_at, 'sent' AS status
            FROM School_Notifications
            WHERE {' OR '.join(school_conditions)}
            ORDER BY created_at DESC
            LIMIT 100
            """,
            tuple(school_params),
        )
        for row in cursor.fetchall() or []:
            logs.append({
                "id": row.get("id"),
                "source": "school",
                "channel": row.get("channel"),
                "message": row.get("message") or "",
                "stud_id": row.get("stud_id") or "",
                "status": row.get("status") or "",
                "created_at": str(row.get("created_at") or ""),
            })

        parent_conditions = ["recipient_type = 'all_parents'", "(recipient_type IN ('by_username', 'parent_username') AND recipient_value = %s)"]
        parent_params: List[Any] = [parent_username]
        if stud_ids:
            placeholders = ",".join(["%s"] * len(stud_ids))
            parent_conditions.append(f"(recipient_type = 'by_student' AND recipient_value IN ({placeholders}))")
            parent_params.extend(stud_ids)
        cursor.execute(
            f"""
            SELECT n.id, 'Parent Notification' AS channel, n.message, n.recipient_type, n.recipient_value,
                   n.created_at, COALESCE(r.is_read, 0) AS is_read, r.read_at
            FROM Parent_Notifications n
            LEFT JOIN Parent_Notification_Read_Status r
                   ON n.id = r.notification_id AND r.parent_username = %s
            WHERE COALESCE(n.is_active, 1) = 1 AND ({' OR '.join(parent_conditions)})
            ORDER BY n.created_at DESC
            LIMIT 100
            """,
            tuple([parent_username] + parent_params),
        )
        for row in cursor.fetchall() or []:
            logs.append({
                "id": row.get("id"),
                "source": "parent_notification",
                "channel": row.get("channel"),
                "message": row.get("message") or "",
                "stud_id": row.get("recipient_value") if row.get("recipient_type") == "by_student" else "",
                "status": "read" if int(row.get("is_read") or 0) else "unread",
                "created_at": str(row.get("created_at") or ""),
                "read_at": str(row.get("read_at") or ""),
            })

        try:
            cursor.execute(
                """
                SELECT id, channel, subject, rendered_message, stud_id, status, created_at, sent_at
                FROM mega_communication_queue
                WHERE parent_username = %s
                ORDER BY created_at DESC
                LIMIT 100
                """,
                (parent_username,),
            )
            for row in cursor.fetchall() or []:
                logs.append({
                    "id": row.get("id"),
                    "source": "communication_queue",
                    "channel": row.get("channel") or "queue",
                    "subject": row.get("subject") or "",
                    "message": row.get("rendered_message") or "",
                    "stud_id": row.get("stud_id") or "",
                    "status": row.get("status") or "",
                    "created_at": str(row.get("sent_at") or row.get("created_at") or ""),
                })
        except Exception:
            pass

        logs.sort(key=lambda row: row.get("created_at") or "", reverse=True)
        return {"status": "success", "logs": logs[:150]}
    finally:
        conn.close()


@router.post("/admin/parents/send-credentials")
def send_parent_login_credentials(payload: ParentCredentialDispatchPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    username = (payload.parent_username or "").strip()
    temp_password = (payload.temp_password or "").strip()
    if not username or not temp_password:
        raise HTTPException(status_code=400, detail="Parent username and temporary password are required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute(
            """
            SELECT u.username, d.first_name, d.last_name, d.mobile1, d.email
            FROM ERP_Users u
            LEFT JOIN Parent_Details d ON u.username = d.username
            WHERE u.username = %s AND u.role = 'parent'
            LIMIT 1
            """,
            (username,),
        )
        parent = cursor.fetchone()
        if not parent:
            raise HTTPException(status_code=404, detail="Parent user not found")

        message = (
            f"Parent portal login details: username {username}, temporary password {temp_password}. "
            "Please log in and change your password."
        )
        try:
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS mega_communication_queue (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    batch_id VARCHAR(64) NOT NULL,
                    campaign_type VARCHAR(50) NOT NULL,
                    audience VARCHAR(20) NOT NULL,
                    channel VARCHAR(20) NOT NULL,
                    delivery_channels_json TEXT NULL,
                    subject VARCHAR(255) NULL,
                    template_message TEXT NULL,
                    rendered_message TEXT NOT NULL,
                    workspace_mode VARCHAR(40) NULL,
                    source_type VARCHAR(40) NULL,
                    source_ref VARCHAR(100) NULL,
                    stud_id VARCHAR(50) NULL,
                    stud_name VARCHAR(255) NULL,
                    course VARCHAR(100) NULL,
                    section VARCHAR(50) NULL,
                    exam_name VARCHAR(150) NULL,
                    recipient_name VARCHAR(255) NULL,
                    recipient_role VARCHAR(50) NULL,
                    parent_username VARCHAR(100) NULL,
                    mobile_number VARCHAR(30) NULL,
                    email VARCHAR(255) NULL,
                    info_note TEXT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'draft',
                    error_message TEXT NULL,
                    created_by VARCHAR(100) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    sent_at DATETIME NULL
                )
                """
            )
            cursor.execute(
                """
                INSERT INTO mega_communication_queue (
                    batch_id, campaign_type, audience, channel, delivery_channels_json, subject,
                    template_message, rendered_message, workspace_mode, source_type, source_ref,
                    recipient_name, recipient_role, parent_username, mobile_number, email,
                    info_note, status, created_by
                ) VALUES (%s, 'parent_credentials', 'parent', 'sms', '["sms","email"]', %s,
                          %s, %s, 'system', 'parent_credentials', %s, %s, 'parent', %s, %s, %s,
                          'Parent login credentials', 'waiting', %s)
                """,
                (
                    f"parent-credentials-{int(datetime.now().timestamp())}",
                    "Parent portal login credentials",
                    "Parent portal login details: username {{username}}, temporary password {{password}}",
                    message,
                    username,
                    f"{parent.get('first_name') or ''} {parent.get('last_name') or ''}".strip() or username,
                    username,
                    parent.get("mobile1") or "",
                    parent.get("email") or "",
                    user.get("username") or "admin",
                ),
            )
        except Exception:
            database.ensure_notification_tables(conn)
            _insert_school_notification(cursor, username, "", message)
        _audit_parent_admin(cursor, user.get("username", "admin"), "send_credentials", username, "Queued parent login credentials")
        conn.commit()
        return {"status": "success", "message": "Login credentials queued for SMS / email delivery."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.put("/admin/parents/{parent_username}/status")
def update_parent_status(parent_username: str, payload: ParentStatusPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role='parent'", (parent_username,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Parent user not found")
        cursor.execute(
            """
            INSERT INTO Parent_Details (username, is_active)
            VALUES (%s, %s)
            ON DUPLICATE KEY UPDATE is_active=VALUES(is_active)
            """,
            (parent_username, 1 if payload.is_active else 0),
        )
        if not payload.is_active:
            _revoke_parent_access(cursor, parent_username, revoke_devices=True)
        _audit_parent_admin(cursor, user.get("username", "admin"), "toggle_status", parent_username, "active" if payload.is_active else "inactive")
        conn.commit()
        return {"status": "success", "message": "Parent account status updated", "is_active": payload.is_active}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/admin/parents/bulk-reset-passwords")
def bulk_reset_parent_passwords(payload: ParentBulkActionPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    usernames = [name.strip() for name in payload.parent_usernames if name.strip()]
    if not usernames:
        raise HTTPException(status_code=400, detail="Select at least one parent")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_parent_admin_tables(cursor)
        changed = 0
        for username in usernames:
            temp_password = f"Parent@{datetime.now().strftime('%Y%m%d')}"
            cursor.execute("UPDATE ERP_Users SET password=%s WHERE username=%s AND role='parent'", (hash_password(temp_password), username))
            if cursor.rowcount:
                changed += 1
                _revoke_parent_access(cursor, username, revoke_devices=True)
                _audit_parent_admin(cursor, user.get("username", "admin"), "bulk_reset_password", username, "Bulk password reset")
        conn.commit()
        return {"status": "success", "message": f"Reset passwords for {changed} parent account(s).", "updated": changed}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/admin/communication-log")
def get_parent_admin_communication_log(user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_notification_tables(conn)
        _ensure_parent_engagement_tables(cursor)
        logs: List[Dict[str, Any]] = []
        database.ensure_notification_tables(conn)
        cursor.execute(
            """
            SELECT id, 'in-app' AS channel, 'School Notification' AS subject, message, parent_username,
                   stud_id, 'sent' AS status, created_at
            FROM School_Notifications
            ORDER BY created_at DESC
            LIMIT 150
            """
        )
        logs.extend(cursor.fetchall() or [])
        cursor.execute(
            """
            SELECT id, 'in-app' AS channel, 'Parent Notification' AS subject, message,
                   recipient_value AS parent_username, '' AS stud_id, 'sent' AS status, created_at
            FROM Parent_Notifications
            ORDER BY created_at DESC
            LIMIT 150
            """
        )
        logs.extend(cursor.fetchall() or [])
        cursor.execute(
            """
            SELECT id, channel, subject, message, parent_username, stud_id, status, created_at
            FROM Parent_Communication_Log
            ORDER BY created_at DESC
            LIMIT 150
            """
        )
        logs.extend(cursor.fetchall() or [])
        try:
            cursor.execute(
                """
                SELECT id, channel, subject, rendered_message AS message, parent_username, stud_id, status,
                       COALESCE(sent_at, created_at) AS created_at
                FROM mega_communication_queue
                WHERE audience = 'parent' OR parent_username IS NOT NULL
                ORDER BY created_at DESC
                LIMIT 150
                """
            )
            logs.extend(cursor.fetchall() or [])
        except Exception:
            pass
        logs.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
        return {"status": "success", "logs": logs[:200]}
    finally:
        conn.close()


@router.get("/admin/audit-log")
def get_parent_admin_audit_log(user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute(
            """
            SELECT id, actor_username, action, parent_username, details, created_at
            FROM Parent_Admin_Audit_Log
            ORDER BY created_at DESC
            LIMIT 200
            """
        )
        return {"status": "success", "logs": cursor.fetchall() or []}
    finally:
        conn.close()


@router.get("/admin/requests")
def list_parent_service_requests(status: str = Query(default=""), user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        sql = """
            SELECT r.*, s.Stud_Name, s.Course, s.Section
            FROM Parent_Service_Requests r
            LEFT JOIN studfulldetails s ON s.Stud_ID = r.stud_id
            WHERE 1=1
        """
        params: List[Any] = []
        if status:
            sql += " AND r.status = %s"
            params.append(status)
        sql += " ORDER BY FIELD(r.status,'submitted','in_review','approved','completed','closed','rejected'), r.created_at DESC LIMIT 300"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "requests": cursor.fetchall() or []}
    finally:
        conn.close()


@router.put("/admin/requests/{request_id}")
def update_parent_service_request(request_id: int, payload: ParentRequestStatusPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        closed_sql = ", closed_at = NOW()" if payload.status in {"closed", "completed", "rejected"} else ""
        cursor.execute(
            f"""
            UPDATE Parent_Service_Requests
            SET status=%s, assigned_to=%s, admin_note=%s{closed_sql}
            WHERE id=%s
            """,
            (payload.status, payload.assigned_to or "", payload.admin_note or "", request_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Parent request not found")
        cursor.execute("SELECT parent_username FROM Parent_Service_Requests WHERE id=%s", (request_id,))
        row = cursor.fetchone() or {}
        _audit_parent_admin(cursor, user.get("username", "admin"), "update_parent_request", row.get("parent_username") or "", f"Request #{request_id}: {payload.status}")
        conn.commit()
        return {"status": "success", "message": "Parent request updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/admin/documents")
def list_parent_documents(verification_status: str = Query(default=""), user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        sql = """
            SELECT d.*, s.Stud_Name, s.Course, s.Section
            FROM Parent_Documents d
            LEFT JOIN studfulldetails s ON s.Stud_ID = d.stud_id
            WHERE 1=1
        """
        params: List[Any] = []
        if verification_status:
            sql += " AND d.verification_status=%s"
            params.append(verification_status)
        sql += " ORDER BY FIELD(d.verification_status,'pending','verified','rejected'), d.created_at DESC LIMIT 300"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "documents": cursor.fetchall() or []}
    finally:
        conn.close()


@router.put("/admin/documents/{document_id}")
def update_parent_document_status(document_id: int, payload: ParentDocumentStatusPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        verified_sql = ", verified_by=%s, verified_at=NOW()" if payload.verification_status == "verified" else ", verified_by=%s"
        cursor.execute(
            f"""
            UPDATE Parent_Documents
            SET verification_status=%s, admin_note=%s{verified_sql}
            WHERE id=%s
            """,
            (payload.verification_status, payload.admin_note or "", user.get("username", "admin"), document_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Parent document not found")
        cursor.execute("SELECT parent_username FROM Parent_Documents WHERE id=%s", (document_id,))
        row = cursor.fetchone() or {}
        _audit_parent_admin(cursor, user.get("username", "admin"), "verify_parent_document", row.get("parent_username") or "", f"Document #{document_id}: {payload.verification_status}")
        conn.commit()
        return {"status": "success", "message": "Document status updated"}
    except HTTPException:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/admin/consents")
def list_parent_consents(consent_status: str = Query(default=""), user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        sql = """
            SELECT c.*, s.Stud_Name, s.Course, s.Section
            FROM Parent_Consents c
            LEFT JOIN studfulldetails s ON s.Stud_ID = c.stud_id
            WHERE 1=1
        """
        params: List[Any] = []
        if consent_status:
            sql += " AND c.consent_status=%s"
            params.append(consent_status)
        sql += " ORDER BY c.updated_at DESC LIMIT 300"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "consents": cursor.fetchall() or []}
    finally:
        conn.close()


@router.get("/admin/profile-change-requests")
def list_parent_profile_change_requests(status: str = Query(default="pending"), user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        sql = """
            SELECT r.*, d.first_name, d.middle_name, d.last_name, d.mobile1, d.email
            FROM Parent_Profile_Change_Requests r
            LEFT JOIN Parent_Details d ON d.username = r.parent_username
            WHERE 1=1
        """
        params: List[Any] = []
        if status:
            sql += " AND r.status=%s"
            params.append(status)
        sql += " ORDER BY r.created_at DESC LIMIT 250"
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall() or []
        for row in rows:
            try:
                row["requested_payload"] = json.loads(row.get("requested_payload") or "{}")
            except Exception:
                row["requested_payload"] = {}
        return {"status": "success", "requests": rows}
    finally:
        conn.close()


@router.put("/admin/profile-change-requests/{request_id}")
def update_parent_profile_change_request(request_id: int, payload: ParentProfileChangeStatusPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    status = (payload.status or "").strip().lower()
    if status not in {"approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Status must be approved or rejected")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute("SELECT * FROM Parent_Profile_Change_Requests WHERE id=%s", (request_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Profile change request not found")
        parent_username = row.get("parent_username")
        if status == "approved":
            try:
                profile = json.loads(row.get("requested_payload") or "{}")
            except Exception:
                profile = {}
            cursor.execute(
                """
                INSERT INTO Parent_Details (username, first_name, middle_name, last_name, email, mobile1, mobile2, address, relationship_type)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON DUPLICATE KEY UPDATE
                    first_name=VALUES(first_name), middle_name=VALUES(middle_name), last_name=VALUES(last_name),
                    email=VALUES(email), mobile1=VALUES(mobile1), mobile2=VALUES(mobile2),
                    address=VALUES(address), relationship_type=VALUES(relationship_type)
                """,
                (
                    parent_username,
                    profile.get("first_name") or "",
                    profile.get("middle_name") or "",
                    profile.get("last_name") or "",
                    profile.get("email") or "",
                    profile.get("mobile1") or "",
                    profile.get("mobile2") or "",
                    profile.get("address") or "",
                    profile.get("relationship_type") or "Guardian",
                ),
            )
        cursor.execute(
            """
            UPDATE Parent_Profile_Change_Requests
            SET status=%s, admin_note=%s, reviewed_by=%s, reviewed_at=NOW()
            WHERE id=%s
            """,
            (status, payload.admin_note or "", user.get("username", "admin"), request_id),
        )
        _audit_parent_admin(cursor, user.get("username", "admin"), f"profile_change_{status}", parent_username, payload.admin_note or "")
        conn.commit()
        return {"status": "success", "message": f"Profile change {status}"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/admin/sessions")
def list_parent_login_sessions(parent_username: str = Query(default=""), user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        ensure_parent_auth_tables(cursor)
        where = "WHERE u.role='parent'"
        params: List[Any] = []
        if parent_username:
            where += " AND u.username=%s"
            params.append(parent_username)
        cursor.execute(
            f"""
            SELECT u.username AS parent_username, l.login_at, l.ip_address, l.user_agent, l.method
            FROM ERP_Users u
            LEFT JOIN Parent_Login_Activity l ON l.username = u.username
            {where}
            ORDER BY l.login_at DESC
            LIMIT 300
            """,
            tuple(params),
        )
        sessions = cursor.fetchall() or []
        active_sessions: List[Dict[str, Any]] = []
        remembered_devices: List[Dict[str, Any]] = []
        if parent_username:
            active_sessions = _fetch_parent_active_sessions(cursor, parent_username)
            remembered_devices = _fetch_parent_remembered_devices(cursor, parent_username)
        return {
            "status": "success",
            "sessions": sessions,
            "active_sessions": active_sessions,
            "remembered_devices": remembered_devices,
        }
    finally:
        conn.close()


@router.delete("/admin/parents/{parent_username}/sessions")
def revoke_parent_sessions(
    parent_username: str,
    revoke_devices: bool = Query(default=True),
    user: dict = Depends(get_current_user),
):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        ensure_parent_auth_tables(cursor)
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role='parent'", (parent_username,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Parent user not found")
        result = _revoke_parent_access(cursor, parent_username, revoke_devices=revoke_devices)
        _audit_parent_admin(cursor, user.get("username", "admin"), "revoke_parent_access", parent_username, f"Revoked sessions={result['sessions_revoked']} devices={result['devices_revoked']}")
        conn.commit()
        return {"status": "success", "message": "Parent access revoked", **result}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/admin/bulk-message")
def send_parent_bulk_message(payload: ParentBulkMessagePayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    if not (payload.message or "").strip():
        raise HTTPException(status_code=400, detail="Message is required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        database.ensure_notification_tables(conn)
        parent_usernames = [p.strip() for p in (payload.parent_usernames or []) if p.strip()]
        if not parent_usernames:
            sql = """
                SELECT DISTINCT m.parent_username
                FROM Parent_Student_Map m
                JOIN studfulldetails s ON s.Stud_ID = m.stud_id
                WHERE 1=1
            """
            params: List[Any] = []
            if payload.class_name:
                sql += " AND s.Course=%s"
                params.append(payload.class_name)
            if payload.section:
                sql += " AND s.Section=%s"
                params.append(payload.section)
            cursor.execute(sql, tuple(params))
            parent_usernames = [row.get("parent_username") for row in cursor.fetchall() or [] if row.get("parent_username")]
        for parent_username in parent_usernames:
            _insert_school_notification(cursor, parent_username, None, payload.message)
            cursor.execute(
                """
                INSERT INTO Parent_Communication_Log (parent_username, subject, message, channel, status, sent_by)
                VALUES (%s,%s,%s,%s,'sent',%s)
                """,
                (parent_username, payload.subject or "Parent communication", payload.message, payload.channel or "portal", user.get("username", "admin")),
            )
        _audit_parent_admin(cursor, user.get("username", "admin"), "bulk_message", "", f"Sent to {len(parent_usernames)} parents")
        conn.commit()
        return {"status": "success", "message": f"Message sent to {len(parent_usernames)} parent(s)", "sent": len(parent_usernames)}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.put("/admin/parents/{parent_username}")
def update_parent_user(parent_username: str, payload: ParentProfilePayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_parent_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role='parent'", (parent_username,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Parent user not found")
        cursor.execute(
            """
                INSERT INTO Parent_Details (username, first_name, middle_name, last_name, email, mobile1, mobile2, address, relationship_type)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON DUPLICATE KEY UPDATE
                first_name=VALUES(first_name),
                middle_name=VALUES(middle_name),
                last_name=VALUES(last_name),
                email=VALUES(email),
                mobile1=VALUES(mobile1),
                mobile2=VALUES(mobile2),
                    address=VALUES(address),
                    relationship_type=VALUES(relationship_type)
            """,
            (
                parent_username,
                payload.first_name,
                payload.middle_name or "",
                payload.last_name,
                payload.email or "",
                payload.mobile1,
                payload.mobile2 or "",
                payload.address or "",
                payload.relationship_type or "Guardian",
            ),
        )
        _audit_parent_admin(cursor, user.get("username", "admin"), "update_parent", parent_username, "Updated parent profile")
        conn.commit()
        return {"status": "success", "message": "Parent profile updated"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/admin/parents/{parent_username}")
def delete_parent_user(parent_username: str, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_parent_admin_tables(cursor)
        cursor.execute("DELETE FROM Parent_Student_Map WHERE parent_username=%s", (parent_username,))
        cursor.execute("DELETE FROM Parent_Details WHERE username=%s", (parent_username,))
        _revoke_parent_access(cursor, parent_username, revoke_devices=True)
        _audit_parent_admin(cursor, user.get("username", "admin"), "delete_parent", parent_username, "Deleted parent account")
        cursor.execute("DELETE FROM ERP_Users WHERE username=%s AND role='parent'", (parent_username,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Parent user not found")
        conn.commit()
        return {"status": "success", "message": "Parent account deleted"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/admin/students")
def get_all_students(user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        active_filter = _active_student_filter(cursor)
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Course, Section, MobileNumber, Father_Name, Mother_Name,
                   PEN, APAAR_Number, Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number
            FROM studfulldetails
            WHERE 1=1{active_filter}
            ORDER BY Stud_Name
            """
        )
        return {"status": "success", "students": cursor.fetchall()}
    finally:
        conn.close()


@router.get("/admin/assignments")
def get_parent_assignments(user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        active_filter = _active_student_filter(cursor, "s")
        cursor.execute(
            f"""
            SELECT m.id, m.parent_username, m.stud_id, s.Stud_Name,
                   COALESCE(m.relationship_type, 'Guardian') AS relationship_type,
                   COALESCE(m.is_primary, 0) AS is_primary,
                   COALESCE(m.can_view_fees, 1) AS can_view_fees,
                   COALESCE(m.can_view_exams, 1) AS can_view_exams,
                   COALESCE(m.can_view_attendance, 1) AS can_view_attendance
            FROM Parent_Student_Map m
            LEFT JOIN studfulldetails s ON m.stud_id = s.Stud_ID
            WHERE 1=1{active_filter}
            ORDER BY m.parent_username
            """
        )
        return {"status": "success", "assignments": cursor.fetchall()}
    finally:
        conn.close()


@router.put("/admin/assignments/{assignment_id}/permissions")
def update_parent_assignment_permissions(assignment_id: int, payload: ParentAssignmentPermissionPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute("SELECT parent_username, stud_id FROM Parent_Student_Map WHERE id=%s", (assignment_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Assignment not found")
        cursor.execute(
            """
            UPDATE Parent_Student_Map
            SET relationship_type=%s, is_primary=%s, can_view_fees=%s, can_view_exams=%s, can_view_attendance=%s
            WHERE id=%s
            """,
            (
                payload.relationship_type or "Guardian",
                1 if payload.is_primary else 0,
                1 if payload.can_view_fees else 0,
                1 if payload.can_view_exams else 0,
                1 if payload.can_view_attendance else 0,
                assignment_id,
            ),
        )
        _audit_parent_admin(
            cursor,
            user.get("username", "admin"),
            "update_assignment_permissions",
            row.get("parent_username") or "",
            f"Student {row.get('stud_id')}: fees={payload.can_view_fees}, exams={payload.can_view_exams}, attendance={payload.can_view_attendance}",
        )
        conn.commit()
        return {"status": "success", "message": "Assignment permissions updated"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/admin/assignments/{assignment_id}")
def delete_parent_assignment(assignment_id: int, user: dict = Depends(get_current_user)):
    _require_admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_parent_admin_tables(cursor)
        cursor.execute("DELETE FROM Parent_Student_Map WHERE id=%s", (assignment_id,))
        _audit_parent_admin(cursor, user.get("username", "admin"), "delete_assignment", "", f"Deleted parent assignment {assignment_id}")
        conn.commit()
        return {"status": "success", "message": "Assignment deleted"}
    finally:
        conn.close()

@router.get("/students")
def get_assigned_students(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("CREATE TABLE IF NOT EXISTS Parent_Student_Map (id INT AUTO_INCREMENT PRIMARY KEY, parent_username VARCHAR(50), stud_id VARCHAR(50), UNIQUE(parent_username, stud_id))")
        active_filter = _active_student_filter(cursor, "s")
        cursor.execute(
            f"""
            SELECT s.Stud_ID, s.Stud_Name, s.Course, s.Section, s.PEN, s.APAAR_Number,
                   s.Student_Aadhar_Number, s.Father_Aadhar_Number, s.Mother_Aadhar_Number
            FROM Parent_Student_Map m
            JOIN studfulldetails s ON m.stud_id = s.Stud_ID
            WHERE m.parent_username = %s{active_filter}
            ORDER BY s.Course, s.Section, s.Stud_Name
            """,
            (user['username'],),
        )
        return {"status": "success", "students": cursor.fetchall()}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/me")
def get_parent_account(user: dict = Depends(get_current_parent)):
    login_activity: List[Dict[str, Any]] = []
    conn = database.get_db_connection()
    if conn:
        try:
            cursor = conn.cursor(dictionary=True)
            ensure_parent_auth_tables(cursor)
            cursor.execute(
                """
                SELECT login_at, ip_address, method
                FROM Parent_Login_Activity
                WHERE username = %s
                ORDER BY login_at DESC
                LIMIT 3
                """,
                (user.get("username"),),
            )
            login_activity = cursor.fetchall() or []
        finally:
            conn.close()
    return {
        "status": "success",
        "parent": {
            "username": user.get("username"),
            "first_name": user.get("first_name") or "",
            "middle_name": user.get("middle_name") or "",
            "last_name": user.get("last_name") or "",
            "email": user.get("email") or "",
            "mobile1": user.get("mobile1") or "",
            "mobile2": user.get("mobile2") or "",
            "address": user.get("address") or "",
            "login_activity": login_activity,
        },
    }


@router.get("/me/preferences")
def get_parent_preferences(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute("SELECT * FROM Parent_Preferences WHERE parent_username=%s", (user["username"],))
        row = cursor.fetchone() or {
            "parent_username": user["username"],
            "whatsapp_enabled": 1,
            "sms_enabled": 1,
            "email_enabled": 1,
            "attendance_alerts": 1,
            "fee_alerts": 1,
            "exam_alerts": 1,
            "homework_alerts": 1,
            "language": "English",
            "quiet_hours": "",
        }
        return {"status": "success", "preferences": row}
    finally:
        conn.close()


@router.put("/me/preferences")
def update_parent_preferences(payload: ParentPreferencesPayload, user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute(
            """
            INSERT INTO Parent_Preferences
                (parent_username, whatsapp_enabled, sms_enabled, email_enabled, attendance_alerts, fee_alerts, exam_alerts, homework_alerts, language, quiet_hours)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE
                whatsapp_enabled=VALUES(whatsapp_enabled), sms_enabled=VALUES(sms_enabled), email_enabled=VALUES(email_enabled),
                attendance_alerts=VALUES(attendance_alerts), fee_alerts=VALUES(fee_alerts), exam_alerts=VALUES(exam_alerts),
                homework_alerts=VALUES(homework_alerts), language=VALUES(language), quiet_hours=VALUES(quiet_hours)
            """,
            (
                user["username"], int(payload.whatsapp_enabled), int(payload.sms_enabled), int(payload.email_enabled),
                int(payload.attendance_alerts), int(payload.fee_alerts), int(payload.exam_alerts), int(payload.homework_alerts),
                payload.language[:40], payload.quiet_hours[:80],
            ),
        )
        _audit_parent_access(cursor, user["username"], "update_preferences", details="Parent communication preferences updated")
        conn.commit()
        return {"status": "success", "message": "Preferences updated"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/me/consents")
def get_parent_consents(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute(
            """
            SELECT c.*, s.Stud_Name, s.Course, s.Section
            FROM Parent_Consents c
            LEFT JOIN studfulldetails s ON s.Stud_ID = c.stud_id
            WHERE c.parent_username=%s
            ORDER BY c.updated_at DESC
            """,
            (user["username"],),
        )
        return {"status": "success", "consents": cursor.fetchall() or []}
    finally:
        conn.close()


@router.put("/me/consents")
def upsert_parent_consent(payload: ParentConsentPayload, user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        if payload.stud_id:
            _ensure_parent_student_mapping(cursor, user["username"], payload.stud_id)
        signed_sql = "NOW()" if payload.consent_status in {"accepted", "declined"} else "NULL"
        cursor.execute(
            f"""
            INSERT INTO Parent_Consents (parent_username, stud_id, consent_type, consent_status, consent_text, signed_at)
            VALUES (%s,%s,%s,%s,%s,{signed_sql})
            ON DUPLICATE KEY UPDATE consent_status=VALUES(consent_status), consent_text=VALUES(consent_text), signed_at={signed_sql}
            """,
            (user["username"], payload.stud_id or None, payload.consent_type[:80], payload.consent_status[:30], payload.consent_text or ""),
        )
        _audit_parent_access(cursor, user["username"], "update_consent", payload.stud_id or "", f"{payload.consent_type}: {payload.consent_status}")
        conn.commit()
        return {"status": "success", "message": "Consent updated"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.put("/me")
def update_parent_account(payload: ParentProfilePayload, user: dict = Depends(get_current_parent)):
    change_payload = ParentProfileChangePayload(**payload.dict(), reason="Submitted from My Account")
    return create_my_profile_change_request(change_payload, user)


@router.get("/me/profile-change-requests")
def list_my_profile_change_requests(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute(
            """
            SELECT id, requested_payload, reason, status, admin_note, reviewed_by, reviewed_at, created_at, updated_at
            FROM Parent_Profile_Change_Requests
            WHERE parent_username=%s
            ORDER BY created_at DESC
            LIMIT 50
            """,
            (user["username"],),
        )
        rows = cursor.fetchall() or []
        for row in rows:
            try:
                row["requested_payload"] = json.loads(row.get("requested_payload") or "{}")
            except Exception:
                row["requested_payload"] = {}
        return {"status": "success", "requests": rows}
    finally:
        conn.close()


@router.post("/me/profile-change-requests")
def create_my_profile_change_request(payload: ParentProfileChangePayload, user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        profile = payload.dict()
        reason = profile.pop("reason", "") or ""
        cursor.execute(
            """
            INSERT INTO Parent_Profile_Change_Requests (parent_username, requested_payload, reason)
            VALUES (%s,%s,%s)
            """,
            (user["username"], json.dumps(profile), reason),
        )
        _audit_parent_access(cursor, user["username"], "profile_change_request", details=reason)
        conn.commit()
        return {"status": "success", "message": "Profile change request submitted", "request_id": cursor.lastrowid}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/me/sessions")
def list_my_parent_sessions(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_parent_auth_tables(cursor)
        cursor.execute(
            """
            SELECT login_at, ip_address, user_agent, method
            FROM Parent_Login_Activity
            WHERE username=%s
            ORDER BY login_at DESC
            LIMIT 100
            """,
            (user["username"],),
        )
        return {
            "status": "success",
            "sessions": cursor.fetchall() or [],
            "active_sessions": _fetch_parent_active_sessions(cursor, user["username"]),
            "remembered_devices": _fetch_parent_remembered_devices(cursor, user["username"]),
        }
    finally:
        conn.close()


@router.delete("/me/sessions/{session_id}")
def revoke_my_parent_session(session_id: str, user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            "DELETE FROM ERP_Sessions WHERE username=%s AND session_id=%s",
            (user["username"], session_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Session not found")
        _audit_parent_access(cursor, user["username"], "revoke_session", details=f"Revoked session {session_id[:12]}")
        conn.commit()
        return {"status": "success", "message": "Session revoked"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/me/devices")
def revoke_my_parent_devices(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_parent_auth_tables(cursor)
        cursor.execute("DELETE FROM Parent_Device_Tokens WHERE username=%s", (user["username"],))
        devices_revoked = cursor.rowcount or 0
        _audit_parent_access(cursor, user["username"], "revoke_remembered_devices", details=f"Revoked {devices_revoked} remembered devices")
        conn.commit()
        return {"status": "success", "message": "Remembered devices cleared", "devices_revoked": devices_revoked}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/me/sessions")
def revoke_my_other_parent_sessions(
    revoke_devices: bool = Query(default=False),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        result = _revoke_parent_access(
            cursor,
            user["username"],
            revoke_devices=revoke_devices,
            except_session_id=str(user.get("session_id") or ""),
        )
        _audit_parent_access(cursor, user["username"], "revoke_other_sessions", details=f"Revoked sessions={result['sessions_revoked']} devices={result['devices_revoked']}")
        conn.commit()
        return {"status": "success", "message": "Other sessions revoked", **result}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/me/password")
def change_parent_password(payload: ParentSelfPasswordPayload, user: dict = Depends(get_current_parent)):
    if len(payload.new_password or "") < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute("SELECT password FROM ERP_Users WHERE username=%s AND role='parent'", (user["username"],))
        row = cursor.fetchone()
        if not row or not verify_password(payload.current_password, row.get("password")):
            raise HTTPException(status_code=401, detail="Current password is incorrect")
        cursor.execute(
            "UPDATE ERP_Users SET password=%s WHERE username=%s AND role='parent'",
            (hash_password(payload.new_password), user["username"]),
        )
        _revoke_parent_access(cursor, user["username"], revoke_devices=True, except_session_id=str(user.get("session_id") or ""))
        conn.commit()
        return {"status": "success", "message": "Password changed. Other sessions and remembered devices were revoked."}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/requests")
def list_my_parent_requests(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute(
            """
            SELECT r.*, s.Stud_Name, s.Course, s.Section
            FROM Parent_Service_Requests r
            LEFT JOIN studfulldetails s ON s.Stud_ID = r.stud_id
            WHERE r.parent_username=%s
            ORDER BY r.created_at DESC
            LIMIT 150
            """,
            (user["username"],),
        )
        return {"status": "success", "requests": cursor.fetchall() or []}
    finally:
        conn.close()


@router.post("/requests")
def create_parent_service_request(payload: ParentRequestPayload, user: dict = Depends(get_current_parent)):
    if not payload.request_type or not payload.subject:
        raise HTTPException(status_code=400, detail="Request type and subject are required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        if payload.stud_id:
            _ensure_parent_student_mapping(cursor, user["username"], payload.stud_id)
        cursor.execute(
            """
            INSERT INTO Parent_Service_Requests
                (parent_username, stud_id, request_type, subject, description, preferred_date, priority)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
            """,
            (
                user["username"], payload.stud_id or None, payload.request_type[:80], payload.subject[:180],
                payload.description or "", _normalize_parent_date(payload.preferred_date), (payload.priority or "normal")[:30],
            ),
        )
        _audit_parent_access(cursor, user["username"], "create_request", payload.stud_id or "", payload.request_type)
        conn.commit()
        return {"status": "success", "message": "Request submitted", "request_id": cursor.lastrowid}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/documents")
def list_my_parent_documents(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute(
            """
            SELECT d.*, s.Stud_Name, s.Course, s.Section
            FROM Parent_Documents d
            LEFT JOIN studfulldetails s ON s.Stud_ID = d.stud_id
            WHERE d.parent_username=%s
            ORDER BY d.created_at DESC
            LIMIT 150
            """,
            (user["username"],),
        )
        return {"status": "success", "documents": cursor.fetchall() or []}
    finally:
        conn.close()


@router.post("/documents")
def create_parent_document(payload: ParentDocumentPayload, user: dict = Depends(get_current_parent)):
    if not payload.document_type or not payload.document_name:
        raise HTTPException(status_code=400, detail="Document type and name are required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        if payload.stud_id:
            _ensure_parent_student_mapping(cursor, user["username"], payload.stud_id)
        cursor.execute(
            """
            INSERT INTO Parent_Documents (parent_username, stud_id, document_type, document_name, file_url)
            VALUES (%s,%s,%s,%s,%s)
            """,
            (user["username"], payload.stud_id or None, payload.document_type[:100], payload.document_name[:180], payload.file_url or ""),
        )
        _audit_parent_access(cursor, user["username"], "upload_document", payload.stud_id or "", payload.document_type)
        conn.commit()
        return {"status": "success", "message": "Document submitted for verification", "document_id": cursor.lastrowid}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/access-audit")
def list_my_parent_access_audit(user: dict = Depends(get_current_parent)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_engagement_tables(cursor)
        cursor.execute(
            """
            SELECT action, stud_id, details, created_at
            FROM Parent_Access_Audit
            WHERE parent_username=%s
            ORDER BY created_at DESC
            LIMIT 120
            """,
            (user["username"],),
        )
        return {"status": "success", "audit": cursor.fetchall() or []}
    finally:
        conn.close()


_MONTH_COLUMNS = [
    ("January",   "Jan"), ("February",  "Feb"), ("March",     "Mar"),
    ("April",     "Apr"), ("May",       "May"), ("June",      "Jun"),
    ("July",      "Jul"), ("August",    "Aug"), ("September", "Sep"),
    ("October",   "Oct"), ("November",  "Nov"), ("December",  "Dec"),
]


def _detect_mobile_column(cursor) -> str:
    cursor.execute("SHOW COLUMNS FROM studfulldetails")
    cols = {r.get("Field") for r in cursor.fetchall()}
    return "MobileNumber" if "MobileNumber" in cols else ""


def _parse_attendance_date(raw_value: Any):
    return parse_datetime(raw_value)


def _academic_year_matches_date(academic_year: str, parsed_date) -> bool:
    if not academic_year or not parsed_date:
        return True
    parts = str(academic_year).split("-")
    if len(parts) != 2:
        return True
    try:
        start_year = int(parts[0])
        end_year = int(parts[1])
    except Exception:
        return True
    return parsed_date.year in {start_year, end_year}


def _get_attendance_mode(cursor) -> str:
    try:
        cursor.execute("SELECT attendance_mode FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
        mode = row.get("attendance_mode") if isinstance(row, dict) else row[0]
        return mode if mode in ("period_wise", "month_wise") else "period_wise"
    except Exception:
        return "period_wise"


def _summarize_absent_periods(row: Dict[str, Any]) -> List[str]:
    period_labels = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
    return [label for label in period_labels if row.get(label)]


def _ensure_parent_absence_notes_table(cursor) -> None:
    if database.is_production_safe_mode():return
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Attendance_Absence_Notes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            parent_username VARCHAR(50) NOT NULL,
            stud_id VARCHAR(50) NOT NULL,
            absence_date DATE NOT NULL,
            reason TEXT NOT NULL,
            note_type VARCHAR(40) DEFAULT 'leave_reason',
            status VARCHAR(40) DEFAULT 'submitted',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_parent_absence_note (parent_username, stud_id, absence_date),
            INDEX idx_parent_absence_student (stud_id, absence_date)
        )
        """
    )


def _build_period_attendance(cursor, course: str, section: str, stud_id: str, academic_year: str, parent_username: str = "") -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT On_Date, Hours
        FROM Stud_Attendance_Course
        WHERE Course = %s AND Section = %s
        ORDER BY On_Date
        """,
        (course, section),
    )
    course_rows = cursor.fetchall() or []
    cursor.execute(
        "SELECT * FROM Stud_Attendance_Abscents WHERE Stud_ID = %s ORDER BY On_Date",
        (stud_id,),
    )
    absent_rows = cursor.fetchall() or []
    absent_by_date = {str(row.get("On_Date") or ""): row for row in absent_rows}

    absence_notes: Dict[str, Dict[str, Any]] = {}
    if parent_username:
        _ensure_parent_absence_notes_table(cursor)
        cursor.execute(
            """
            SELECT absence_date, reason, note_type, status, updated_at
            FROM Parent_Attendance_Absence_Notes
            WHERE parent_username = %s AND stud_id = %s
            """,
            (parent_username, stud_id),
        )
        for note in cursor.fetchall() or []:
            parsed_note_date = _parse_attendance_date(note.get("absence_date"))
            note_key = parsed_note_date.strftime("%Y-%m-%d") if parsed_note_date else str(note.get("absence_date"))
            absence_notes[note_key] = note

    months_map = {
        col_name: {
            "label": short,
            "month": col_name,
            "working_days": 0.0,
            "present_days": 0.0,
            "absent_days": 0.0,
        }
        for col_name, short in _MONTH_COLUMNS
    }
    absent_dates: List[Dict[str, Any]] = []
    working_dates = []

    for day in course_rows:
        raw_date = str(day.get("On_Date") or "")
        parsed_date = _parse_attendance_date(raw_date)
        if not _academic_year_matches_date(academic_year, parsed_date):
            continue
        month_name = parsed_date.strftime("%B") if parsed_date else ""
        if month_name not in months_map:
            continue
        working_dates.append(parsed_date.strftime("%Y-%m-%d"))
        hours = _safe_float(day.get("Hours"))
        absent_row = absent_by_date.get(raw_date) or absent_by_date.get(raw_date[:10]) or {}
        periods = _summarize_absent_periods(absent_row)
        absent_fraction = min(len(periods) / hours, 1.0) if hours > 0 else (1.0 if periods else 0.0)
        months_map[month_name]["working_days"] += 1.0
        months_map[month_name]["present_days"] += max(0.0, 1.0 - absent_fraction)
        months_map[month_name]["absent_days"] += absent_fraction

        if periods:
            iso_date = parsed_date.strftime("%Y-%m-%d") if parsed_date else str(raw_date)
            parent_note = absence_notes.get(iso_date) or {}
            absent_dates.append({
                "date": parsed_date.strftime("%d %b %Y") if parsed_date else str(raw_date),
                "iso_date": iso_date,
                "month": parsed_date.strftime("%b %Y") if parsed_date else "Unknown",
                "periods": periods,
                "period_count": len(periods),
                "status": "Period Marked",
                "parent_reason": parent_note.get("reason") or "",
                "parent_note_type": parent_note.get("note_type") or "",
                "parent_note_status": parent_note.get("status") or "",
                "parent_note_updated_at": str(parent_note.get("updated_at") or "") if parent_note else "",
            })

    months = []
    total_working = 0.0
    total_present = 0.0
    total_absent = 0.0
    for col_name, _short in _MONTH_COLUMNS:
        month = months_map[col_name]
        month["working_days"] = round(month["working_days"], 2)
        month["present_days"] = round(month["present_days"], 2)
        month["absent_days"] = round(month["absent_days"], 2)
        total_working += month["working_days"]
        total_present += month["present_days"]
        total_absent += month["absent_days"]
        months.append(month)

    return {
        "entry_type": "period_wise",
        "months": months,
        "total_working_days": round(total_working, 2),
        "total_present_days": round(total_present, 2),
        "total_absent_days": round(total_absent, 2),
        "percentage": round((total_present / total_working) * 100, 2) if total_working > 0 else 0.0,
        "academic_year": academic_year,
        "working_dates": sorted(set(working_dates)),
        "absent_dates": absent_dates,
        "absent_date_count": len(absent_dates),
    }


def _build_monthly_attendance(cursor, course: str, section: str, stud_id: str, academic_year: str, parent_username: str = "") -> Dict[str, Any]:
    attendance_mode = _get_attendance_mode(cursor)
    if attendance_mode != "month_wise":
        return _build_period_attendance(cursor, course, section, stud_id, academic_year, parent_username)

    cursor.execute(
        """
        SELECT * FROM attendance_monthlyattendance_course
        WHERE Course = %s AND Section = %s AND AcademicYear = %s LIMIT 1
        """,
        (course, section, academic_year),
    )
    course_att = cursor.fetchone() or {}

    cursor.execute(
        """
        SELECT * FROM attendance_monthlyattendance_student
        WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s LIMIT 1
        """,
        (course, section, academic_year, stud_id),
    )
    stud_att = cursor.fetchone() or {}

    months = []
    total_working = 0.0
    total_present = 0.0
    for col_name, short in _MONTH_COLUMNS:
        working = round(_safe_float(course_att.get(col_name, 0)), 2)
        present = round(_safe_float(stud_att.get(col_name, 0)), 2)
        total_working += working
        total_present += present
        months.append({
            "label": short,
            "month": col_name,
            "working_days": working,
            "present_days": present,
            "absent_days": round(max(0.0, working - present), 2),
        })

    percentage = round((total_present / total_working) * 100, 2) if total_working > 0 else 0.0
    return {
        "entry_type": "month_wise",
        "months": months,
        "total_working_days": round(total_working, 2),
        "total_present_days": round(total_present, 2),
        "total_absent_days": round(max(0.0, total_working - total_present), 2),
        "percentage": percentage,
        "academic_year": academic_year,
        "absent_dates": [],
        "absent_date_count": 0,
    }


def _fetch_school_profile(cursor) -> Dict[str, Any]:
    try:
        cursor.execute("SELECT * FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
    except Exception:
        row = {}
    def bool_flag(name: str, default: bool = False) -> bool:
        value = row.get(name)
        if value is None:
            return default
        return str(value).strip().lower() not in ("0", "false", "no", "off", "")
    return {
        "school_name": row.get("school_name") or "AI School ERP",
        "sub_line": row.get("sub_line") or "",
        "address_line1": row.get("address_line1") or "",
        "address_line2": row.get("address_line2") or "",
        "address_line3": row.get("address_line3") or "",
        "contact_info": row.get("contact_info") or "",
        "login_ticker_text": row.get("login_ticker_text") or "",
        "show_parent_dashboard_news": bool_flag("show_parent_dashboard_news", False),
        "signature_left": row.get("signature_left") or "Class Teacher",
        "signature_center": row.get("signature_center") or "Principal",
        "signature_right": row.get("signature_right") or "Parent / Guardian",
    }


def _build_exam_reports(cursor, course: str, section: str, stud_id: str, academic_year: str) -> List[Dict[str, Any]]:
    from ProgressReportRouter import build_exam_report
    cursor.execute("SELECT Exam FROM Exams_PD_Exams_List WHERE Course = %s AND AcademicYear = %s ORDER BY Exam", (course, academic_year))
    exam_names = [row["Exam"] for row in cursor.fetchall() or [] if row.get("Exam")]
    reports = []
    for exam in exam_names:
        report = build_exam_report(cursor, course, section, stud_id, exam, academic_year)
        if report is None:
            continue
        for subject in report["subjects"]:
            avg = subject["class_average_mark"]
            mark = _safe_float(subject["student_mark"])
            subject.update(class_avg=avg, class_avg_percentage=subject["class_average_percentage"],
                           class_delta=round(mark - avg, 2), class_position_label="Above avg" if mark >= avg else "Below avg")
        report["failed_count"] = sum(subject["status"] in ("Fail", "Absent") for subject in report["subjects"])
        report["academic_year"] = academic_year
        reports.append(report)
    return reports


def _build_parent_marks_analysis(exams: List[Dict[str, Any]]) -> Dict[str, Any]:
    valid_exams = [exam for exam in exams or [] if exam.get("subjects")]
    if not valid_exams:
        return {
            "has_marks": False,
            "exam_trend": [],
            "latest_exam": {},
            "summary": {},
            "subject_comparison": [],
            "strengths": [],
            "attention": [],
            "improvements": [],
            "declines": [],
            "parent_notes": ["No marks have been published for this child yet."],
        }

    latest = valid_exams[-1]
    previous = valid_exams[-2] if len(valid_exams) > 1 else None
    latest_subjects = latest.get("subjects") or []
    previous_subjects = {
        str(subject.get("name") or "").strip().lower(): subject
        for subject in (previous.get("subjects") or [])
        if str(subject.get("name") or "").strip()
    } if previous else {}

    exam_trend = []
    for exam in valid_exams:
        student_pct = _safe_float(exam.get("student_percentage"))
        class_pct = _safe_float(exam.get("class_average_percentage"))
        exam_trend.append({
            "exam": exam.get("exam") or "",
            "student_percentage": round(student_pct, 2),
            "class_average_percentage": round(class_pct, 2),
            "difference": round(student_pct - class_pct, 2),
            "student_total": _safe_float(exam.get("student_total")),
            "total_max": _safe_float(exam.get("total_max")),
            "result": exam.get("result") or "",
            "failed_count": int(_safe_float(exam.get("failed_count"))),
        })

    subject_comparison = []
    movement_rows = []
    for subject in latest_subjects:
        name = str(subject.get("name") or "").strip()
        student_mark = _safe_float(subject.get("student_mark"))
        class_avg = _safe_float(subject.get("class_avg"))
        max_mark = _safe_float(subject.get("max_mark"))
        previous_subject = previous_subjects.get(name.lower()) if name else None
        previous_mark = _safe_float(previous_subject.get("student_mark")) if previous_subject else None
        mark_delta = round(student_mark - previous_mark, 2) if previous_subject is not None else None
        row = {
            "name": name or f"Paper {subject.get('index') or ''}".strip(),
            "student_mark": student_mark,
            "class_avg": class_avg,
            "max_mark": max_mark,
            "pass_mark": _safe_float(subject.get("pass_mark")),
            "student_percentage": _safe_float(subject.get("student_percentage")),
            "class_avg_percentage": _safe_float(subject.get("class_avg_percentage")),
            "class_delta": round(student_mark - class_avg, 2),
            "status": subject.get("status") or "",
            "movement_from_previous": mark_delta,
            "previous_mark": previous_mark,
        }
        subject_comparison.append(row)
        if mark_delta is not None:
            movement_rows.append(row)

    strengths = sorted(
        [row for row in subject_comparison if _safe_float(row.get("class_delta")) >= 0],
        key=lambda row: (_safe_float(row.get("class_delta")), _safe_float(row.get("student_percentage"))),
        reverse=True,
    )[:3]
    attention = sorted(
        [row for row in subject_comparison if _safe_float(row.get("class_delta")) < 0 or row.get("status") == "Fail"],
        key=lambda row: (_safe_float(row.get("class_delta")), -_safe_float(row.get("student_percentage"))),
    )[:3]
    improvements = sorted(
        [row for row in movement_rows if _safe_float(row.get("movement_from_previous")) > 0],
        key=lambda row: _safe_float(row.get("movement_from_previous")),
        reverse=True,
    )[:3]
    declines = sorted(
        [row for row in movement_rows if _safe_float(row.get("movement_from_previous")) < 0],
        key=lambda row: _safe_float(row.get("movement_from_previous")),
    )[:3]

    latest_student_pct = _safe_float(latest.get("student_percentage"))
    latest_class_pct = _safe_float(latest.get("class_average_percentage"))
    previous_delta = None
    if previous:
        previous_delta = round(latest_student_pct - _safe_float(previous.get("student_percentage")), 2)

    parent_notes: List[str] = []
    if previous_delta is not None:
        trend_word = "improved" if previous_delta >= 0 else "dropped"
        parent_notes.append(f"{latest.get('exam') or 'Latest exam'} {trend_word} by {abs(previous_delta)} percentage points from the previous exam.")
    else:
        parent_notes.append(f"{latest.get('exam') or 'Latest exam'} score is {latest_student_pct}%." )
    if strengths:
        parent_notes.append(f"Strongest subject: {strengths[0].get('name')} is {strengths[0].get('class_delta')} marks above class average.")
    if attention:
        parent_notes.append(f"Needs attention: {attention[0].get('name')} is {abs(_safe_float(attention[0].get('class_delta')))} marks below class average.")

    average_percentage = round(
        sum(_safe_float(exam.get("student_percentage")) for exam in valid_exams) / len(valid_exams),
        2,
    )

    return {
        "has_marks": True,
        "exam_trend": exam_trend,
        "latest_exam": {
            "exam": latest.get("exam") or "",
            "student_total": _safe_float(latest.get("student_total")),
            "total_max": _safe_float(latest.get("total_max")),
            "student_percentage": latest_student_pct,
            "class_average_percentage": latest_class_pct,
            "difference": round(latest_student_pct - latest_class_pct, 2),
            "result": latest.get("result") or "",
            "failed_count": int(_safe_float(latest.get("failed_count"))),
        },
        "summary": {
            "exam_count": len(valid_exams),
            "average_percentage": average_percentage,
            "latest_vs_previous": previous_delta,
            "latest_vs_class_average": round(latest_student_pct - latest_class_pct, 2),
            "subjects_count": len(latest_subjects),
            "failed_subjects_count": sum(1 for subject in latest_subjects if subject.get("status") == "Fail"),
        },
        "subject_comparison": subject_comparison,
        "strengths": strengths,
        "attention": attention,
        "improvements": improvements,
        "declines": declines,
        "parent_notes": parent_notes[:4],
    }


def _local_exam_insight(selected_exam: Dict[str, Any], previous_exam: Optional[Dict[str, Any]]) -> str:
    subjects = selected_exam.get("subjects") or []
    above = sorted(subjects, key=lambda row: _safe_float(row.get("class_delta")), reverse=True)
    below = sorted(subjects, key=lambda row: _safe_float(row.get("class_delta")))
    lines: List[str] = []
    if previous_exam:
        delta = round(_safe_float(selected_exam.get("student_percentage")) - _safe_float(previous_exam.get("student_percentage")), 2)
        direction = "improved" if delta >= 0 else "dropped"
        lines.append(f"{selected_exam.get('exam') or 'This exam'} {direction} by {abs(delta)} percentage points compared with {previous_exam.get('exam') or 'the previous exam'}.")
    else:
        lines.append(f"{selected_exam.get('exam') or 'This exam'} score is {selected_exam.get('student_percentage', 0)}% with result {selected_exam.get('result') or '-'}." )
    if above and _safe_float(above[0].get("class_delta")) > 0:
        lines.append(f"Strongest area: {above[0].get('name')} is {above[0].get('class_delta')} marks above class average.")
    if below and _safe_float(below[0].get("class_delta")) < 0:
        lines.append(f"Needs attention: {below[0].get('name')} is {abs(_safe_float(below[0].get('class_delta')))} marks below class average.")
    return " ".join(lines[:3])


def _call_claude_for_exam_insight(selected_exam: Dict[str, Any], previous_exam: Optional[Dict[str, Any]]) -> Optional[str]:
    api_key = os.getenv("ANTHROPIC_API_KEY") or os.getenv("CLAUDE_API_KEY")
    if not api_key:
        return None
    model = os.getenv("ANTHROPIC_MODEL") or os.getenv("CLAUDE_MODEL") or "claude-3-5-haiku-20241022"
    prompt_payload = {
        "selected_exam": selected_exam,
        "previous_exam": previous_exam,
    }
    body = {
        "model": model,
        "max_tokens": 160,
        "temperature": 0.2,
        "messages": [
            {
                "role": "user",
                "content": (
                    "Write a warm, parent-facing exam performance insight in 2-3 short lines. "
                    "Mention improvement/decline if previous exam data exists, strongest subject, and one attention area. "
                    "Do not invent data. Exam JSON: "
                    + json.dumps(prompt_payload, default=str)[:8000]
                ),
            }
        ],
    }
    request = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "content-type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            data = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    chunks = data.get("content") or []
    text = " ".join(str(chunk.get("text") or "").strip() for chunk in chunks if isinstance(chunk, dict)).strip()
    return text or None


@router.get("/students/{stud_id}/dashboard")
def get_parent_student_dashboard(
    stud_id: str,
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        permissions = _get_parent_student_permissions(cursor, user["username"], stud_id)
        selected_year = academic_year or _get_current_academic_year(cursor)
        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Course, Section, PEN, APAAR_Number, Seattype, Hostler
            FROM studfulldetails
            WHERE Stud_ID=%s
            LIMIT 1
            """,
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")
        attendance: Dict[str, Any] = {}
        if permissions.get("can_view_attendance", 1):
            try:
                attendance = _build_monthly_attendance(
                    cursor, student.get("Course") or "", student.get("Section") or "", stud_id, selected_year, user["username"]
                )
            except Exception:
                attendance = {"percentage": 0, "academic_year": selected_year}
        fee_summary: Dict[str, Any] = {}
        if permissions.get("can_view_fees", 1):
            try:
                fee_summary = _build_parent_fee_summary(cursor, stud_id, selected_year)
            except Exception:
                fee_summary = {"balance": 0, "paid": 0, "payable": 0}
        exams: List[Dict[str, Any]] = []
        if permissions.get("can_view_exams", 1):
            try:
                exams = _build_exam_reports(cursor, student.get("Course") or "", student.get("Section") or "", stud_id, selected_year)
            except Exception:
                exams = []
        cursor.execute(
            """
            SELECT COUNT(*) AS total
            FROM Parent_Notifications n
            LEFT JOIN Parent_Notification_Read_Status r
                ON r.notification_id = n.id AND r.parent_username=%s
            WHERE n.is_active=1
              AND (n.recipient_type='all' OR (n.recipient_type='parent' AND n.recipient_value=%s) OR (n.recipient_type='student' AND n.recipient_value=%s))
              AND COALESCE(r.is_read,0)=0
            """,
            (user["username"], user["username"], stud_id),
        )
        unread = int((cursor.fetchone() or {}).get("total") or 0)
        _audit_parent_access(cursor, user["username"], "view_child_dashboard", stud_id, selected_year)
        conn.commit()
        return {
            "status": "success",
            "academic_year": selected_year,
            "student": student,
            "attendance": attendance,
            "fee_summary": fee_summary,
            "latest_exam": exams[-1] if exams else {},
            "exam_count": len(exams),
            "permissions": permissions,
            "unread_notifications": unread,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/students/{stud_id}/profile")
def get_parent_student_profile(
    stud_id: str,
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        permissions = _get_parent_student_permissions(cursor, user["username"], stud_id)

        # ── Student profile ───────────────────────────────────────────────────
        mobile_col = _detect_mobile_column(cursor)
        mobile_select = f", {mobile_col}" if mobile_col else ""
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Father_Name, Mother_Name, AdmnNo,
                   Course, Section, DOB, Sex, EmailId,
                   Res_Door_no, Res_Street, Res_City, Res_Dist,
                   Seattype, Hostler, PEN, APAAR_Number, Student_Aadhar_Number,
                   Father_Aadhar_Number, Mother_Aadhar_Number{mobile_select}
            FROM studfulldetails WHERE Stud_ID = %s LIMIT 1
            """,
            (stud_id,),
        )
        stud = cursor.fetchone()
        if not stud:
            raise HTTPException(status_code=404, detail="Student not found")
        mobile_value = stud.pop(mobile_col, None) if mobile_col else ""
        stud["MobileNumber"] = mobile_value or ""
        stud["Mobile"] = mobile_value or ""
        stud["Mobile_No"] = mobile_value or ""
        stud["mobile"] = mobile_value or ""

        course  = stud.get("Course",  "")
        section = stud.get("Section", "")

        # ── Academic years ────────────────────────────────────────────────────
        available_years = _get_academic_years(cursor)
        current_year = _get_current_academic_year(cursor)
        selected_year = academic_year or (current_year if current_year in available_years else (available_years[0] if available_years else current_year))

        # ── Monthly attendance (Progress Report logic) ────────────────────────
        attendance = (
            _build_monthly_attendance(cursor, course, section, stud_id, selected_year, user["username"])
            if selected_year and permissions.get("can_view_attendance", 1)
            else {"months": [], "total_working_days": 0, "total_present_days": 0, "percentage": 0, "academic_year": ""}
        )

        # ── Exams with subject-level marks ────────────────────────────────────
        exams = _build_exam_reports(cursor, course, section, stud_id, selected_year) if permissions.get("can_view_exams", 1) else []

        return {
            "status": "success",
            "student": stud,
            "school_profile": _fetch_school_profile(cursor),
            "academic_year": selected_year,
            "academic_years": available_years,
            "attendance": attendance,
            "exams": exams,
            "permissions": permissions,
        }
    finally:
        conn.close()


@router.get("/students/{stud_id}/marks-analysis")
def get_parent_student_marks_analysis(
    stud_id: str,
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        permissions = _get_parent_student_permissions(cursor, user["username"], stud_id)
        if not permissions.get("can_view_exams", 1):
            raise HTTPException(status_code=403, detail="Forbidden: exam access is disabled for this guardian")

        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Course, Section
            FROM studfulldetails
            WHERE Stud_ID=%s
            LIMIT 1
            """,
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        available_years = _get_academic_years(cursor)
        current_year = _get_current_academic_year(cursor)
        selected_year = academic_year or (current_year if current_year in available_years else (available_years[0] if available_years else current_year))
        exams = _build_exam_reports(
            cursor,
            student.get("Course") or "",
            student.get("Section") or "",
            stud_id,
            selected_year,
        ) if selected_year else []
        analysis = _build_parent_marks_analysis(exams)
        _audit_parent_access(cursor, user["username"], "view_marks_analysis", stud_id, selected_year)
        conn.commit()
        return {
            "status": "success",
            "academic_year": selected_year,
            "academic_years": available_years,
            "student": {
                "Stud_ID": student.get("Stud_ID") or stud_id,
                "Stud_Name": student.get("Stud_Name") or "",
                "Course": student.get("Course") or "",
                "Section": student.get("Section") or "",
            },
            "exams": exams,
            "analysis": analysis,
            "permissions": {
                "can_view_exams": permissions.get("can_view_exams", 1),
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/students/{stud_id}/exam-insight")
def get_parent_student_exam_insight(
    stud_id: str,
    payload: ParentExamInsightPayload,
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        permissions = _get_parent_student_permissions(cursor, user["username"], stud_id)
        if not permissions.get("can_view_exams", 1):
            raise HTTPException(status_code=403, detail="Forbidden: exam access is disabled for this guardian")

        cursor.execute(
            "SELECT Course, Section FROM studfulldetails WHERE Stud_ID = %s LIMIT 1",
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        available_years = _get_academic_years(cursor)
        current_year = _get_current_academic_year(cursor)
        selected_year = academic_year or (current_year if current_year in available_years else (available_years[0] if available_years else current_year))
        exams = _build_exam_reports(cursor, student.get("Course", ""), student.get("Section", ""), stud_id, selected_year) if selected_year else []
        if not exams:
            raise HTTPException(status_code=404, detail="No exam data available for AI insight")

        selected_index = len(exams) - 1
        requested_exam = (payload.exam or "").strip().lower()
        if requested_exam:
            for index, exam in enumerate(exams):
                if str(exam.get("exam") or "").strip().lower() == requested_exam:
                    selected_index = index
                    break
        selected_exam = exams[selected_index]
        previous_exam = exams[selected_index - 1] if selected_index > 0 else None
        insight = _call_claude_for_exam_insight(selected_exam, previous_exam)
        source = "claude" if insight else "local"
        if not insight:
            insight = _local_exam_insight(selected_exam, previous_exam)
        return {
            "status": "success",
            "source": source,
            "exam": selected_exam.get("exam") or "",
            "insight": insight,
        }
    finally:
        conn.close()


@router.get("/students/{stud_id}/fee-summary")
def get_parent_student_fee_summary(
    stud_id: str,
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        _require_parent_student_permission(cursor, user['username'], stud_id, "can_view_fees")

        available_years = _get_academic_years(cursor)
        current_year = _get_current_academic_year(cursor)
        selected_year = academic_year or (current_year if current_year in available_years else (available_years[0] if available_years else current_year))

        if not selected_year:
            return {
                "status": "success",
                "academic_year": "",
                "academic_years": [],
                "summary": {
                    "total_expected": 0,
                    "total_paid": 0,
                    "total_concession": 0,
                    "balance": 0,
                },
                "fee_data": [],
                "unpaid_fee_data": [],
                "transaction_history": [],
            }

        summary = _build_parent_fee_summary(cursor, stud_id, selected_year)
        return {
            "status": "success",
            "academic_year": summary["academic_year"],
            "academic_years": available_years,
            "student": summary["student"],
            "summary": summary["summary"],
            "fee_data": summary["fee_data"],
            "unpaid_fee_data": summary["unpaid_fee_data"],
            "transaction_history": summary["transaction_history"],
        }
    finally:
        conn.close()


@router.post("/students/{stud_id}/attendance/absence-reason")
def submit_parent_absence_reason(
    stud_id: str,
    payload: ParentAbsenceReasonPayload,
    user: dict = Depends(get_current_parent),
):
    reason = (payload.reason or "").strip()
    if len(reason) < 3:
        raise HTTPException(status_code=400, detail="Enter a leave reason or medical note")
    parsed_date = parse_datetime(payload.absence_date)
    if not parsed_date:
        raise HTTPException(status_code=400, detail="Choose a valid absent date")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _require_parent_student_permission(cursor, user["username"], stud_id, "can_view_attendance")
        _ensure_parent_absence_notes_table(cursor)
        absence_date = parsed_date.strftime("%Y-%m-%d")
        cursor.execute("SELECT On_Date FROM Stud_Attendance_Abscents WHERE Stud_ID=%s", (stud_id,))
        has_absence = False
        for row in cursor.fetchall() or []:
            row_date = _parse_attendance_date(row.get("On_Date"))
            if row_date and row_date.strftime("%Y-%m-%d") == absence_date:
                has_absence = True
                break
        if not has_absence:
            raise HTTPException(status_code=400, detail="Reason can be submitted only for a recorded absent date")
        note_type = payload.note_type if payload.note_type in {"leave_reason", "medical_note"} else "leave_reason"
        cursor.execute(
            """
            INSERT INTO Parent_Attendance_Absence_Notes
                (parent_username, stud_id, absence_date, reason, note_type, status)
            VALUES (%s, %s, %s, %s, %s, 'submitted')
            ON DUPLICATE KEY UPDATE
                reason=VALUES(reason),
                note_type=VALUES(note_type),
                status='submitted',
                updated_at=CURRENT_TIMESTAMP
            """,
            (user["username"], stud_id, absence_date, reason, note_type),
        )
        conn.commit()
        return {"status": "success", "message": "Absence reason submitted to the school.", "absence_date": absence_date}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/students/{stud_id}/report-card")
def get_parent_student_report_card(
    stud_id: str,
    exam: str = Query(default=""),
    academic_year: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        permissions = _get_parent_student_permissions(cursor, user["username"], stud_id)
        if not permissions.get("can_view_exams", 1):
            raise HTTPException(status_code=403, detail="Forbidden: exam access is disabled for this guardian")

        mobile_col = _detect_mobile_column(cursor)
        mobile_select = f", {mobile_col}" if mobile_col else ""
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Father_Name, Mother_Name, AdmnNo,
                   Course, Section, DOB, Sex, EmailId, PEN, APAAR_Number,
                   Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number{mobile_select}
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
            """,
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")
        mobile_value = student.pop(mobile_col, None) if mobile_col else ""
        student["MobileNumber"] = mobile_value or ""
        student["Mobile"] = mobile_value or ""
        student["Mobile_No"] = mobile_value or ""
        student["mobile"] = mobile_value or ""

        available_years = _get_academic_years(cursor)
        current_year = _get_current_academic_year(cursor)
        selected_year = academic_year or (current_year if current_year in available_years else (available_years[0] if available_years else current_year))
        course = student.get("Course", "")
        section = student.get("Section", "")
        attendance = _build_monthly_attendance(cursor, course, section, stud_id, selected_year, user["username"]) if selected_year and permissions.get("can_view_attendance", 1) else {"months": [], "total_working_days": 0, "total_present_days": 0, "total_absent_days": 0, "percentage": 0, "academic_year": "", "absent_dates": []}
        exams = _build_exam_reports(cursor, course, section, stud_id, selected_year) if selected_year else []

        selected_exam = None
        if exam:
            for row in exams:
                if str(row.get("exam", "")).strip().lower() == exam.strip().lower():
                    selected_exam = row
                    break
        if not selected_exam and exams:
            selected_exam = exams[-1]
        if not selected_exam:
            raise HTTPException(status_code=404, detail="No report card data found for this student")

        return {
            "status": "success",
            "school_profile": _fetch_school_profile(cursor),
            "student": student,
            "academic_year": selected_year,
            "attendance": attendance,
            "exam_report": selected_exam,
            "permissions": permissions,
        }
    finally:
        conn.close()

@router.get("/notifications")
def get_parent_notifications(
    stud_id: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_parent_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        mapped_student_ids: List[str] = []
        active_filter = _active_student_filter(cursor, "s")
        cursor.execute(
            f"""
            SELECT m.stud_id, s.Course, s.Section
            FROM Parent_Student_Map m
            JOIN studfulldetails s ON s.Stud_ID = m.stud_id
            WHERE m.parent_username = %s{active_filter}
            """,
            (user["username"],),
        )
        mapped_rows = cursor.fetchall() or []
        mapped_student_ids = [str(row.get("stud_id") or "") for row in mapped_rows if row.get("stud_id")]
        if stud_id:
            _ensure_parent_student_mapping(cursor, user["username"], stud_id)
            mapped_rows = [row for row in mapped_rows if str(row.get("stud_id")) == str(stud_id)]
            mapped_student_ids = [str(stud_id)]

        notifications: List[Dict[str, Any]] = []

        school_conditions = ["(n.parent_username = %s)"]
        school_params: List[Any] = [user["username"]]
        for row in mapped_rows:
            sid = str(row.get("stud_id") or "")
            course = row.get("Course") or ""
            section = row.get("Section") or ""
            school_conditions.extend([
                "(n.stud_id = %s)",
                "(n.target_type = 'student' AND n.target_value = %s)",
                "(n.target_type = 'class' AND (n.target_value = %s OR n.target_value = %s))",
                "(n.target_type = 'section' AND n.target_value = %s)",
            ])
            school_params.extend([sid, sid, course, f"{course}|{section}", f"{course}|{section}"])
        if mapped_rows:
            school_conditions.append("(n.target_type = 'all')")

        cursor.execute(
            f"""
            SELECT n.id, 'school' AS source, n.message, n.target_type, n.target_value, n.stud_id,
                   n.created_at, n.updated_at, COALESCE(r.is_read, 0) AS is_read, r.read_at
            FROM School_Notifications n
            LEFT JOIN Notification_Read_Status r
                   ON n.id = r.notification_id AND r.stud_id = COALESCE(NULLIF(n.stud_id, ''), %s)
            WHERE COALESCE(n.is_active, 1) = 1 AND ({' OR '.join(school_conditions)})
            ORDER BY n.created_at DESC
            LIMIT 100
            """,
            tuple([(stud_id or (mapped_student_ids[0] if mapped_student_ids else ""))] + school_params),
        )
        notifications.extend(cursor.fetchall() or [])

        parent_conditions = [
            "(n.recipient_type = 'all_parents')",
            "(n.recipient_type = 'by_username' AND n.recipient_value = %s)",
        ]
        parent_params: List[Any] = [user["username"]]
        if mapped_student_ids:
            placeholders = ",".join(["%s"] * len(mapped_student_ids))
            parent_conditions.append(f"(n.recipient_type = 'by_student' AND n.recipient_value IN ({placeholders}))")
            parent_params.extend(mapped_student_ids)
        cursor.execute(
            f"""
            SELECT n.id, 'parent' AS source, n.message, n.recipient_type AS target_type,
                   n.recipient_value AS target_value, NULL AS stud_id,
                   n.created_at, n.updated_at, COALESCE(r.is_read, 0) AS is_read, r.read_at
            FROM Parent_Notifications n
            LEFT JOIN Parent_Notification_Read_Status r
                   ON n.id = r.notification_id AND r.parent_username = %s
            WHERE COALESCE(n.is_active, 1) = 1 AND ({' OR '.join(parent_conditions)})
            ORDER BY n.created_at DESC
            LIMIT 100
            """,
            tuple([user["username"]] + parent_params),
        )
        notifications.extend(cursor.fetchall() or [])
        notifications.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
        return {"status": "success", "notifications": notifications[:150]}
    finally:
        conn.close()


@router.put("/notifications/{source}/{notification_id}/read")
def mark_parent_notification_read(
    source: str,
    notification_id: int,
    stud_id: Optional[str] = Query(default=None),
    user: dict = Depends(get_current_parent),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_parent_notification_tables(conn)
        cursor = conn.cursor()
        normalized_source = source.lower().strip()
        if normalized_source == "school":
            if not stud_id:
                raise HTTPException(status_code=400, detail="Student ID is required for school notification read status")
            _ensure_parent_student_mapping(cursor, user["username"], stud_id)
            cursor.execute(
                """
                INSERT INTO Notification_Read_Status (notification_id, stud_id, is_read, read_at)
                VALUES (%s, %s, 1, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE is_read = 1, read_at = CURRENT_TIMESTAMP
                """,
                (notification_id, stud_id),
            )
        elif normalized_source == "parent":
            cursor.execute(
                """
                INSERT INTO Parent_Notification_Read_Status (notification_id, parent_username, is_read, read_at)
                VALUES (%s, %s, 1, CURRENT_TIMESTAMP)
                ON DUPLICATE KEY UPDATE is_read = 1, read_at = CURRENT_TIMESTAMP
                """,
                (notification_id, user["username"]),
            )
        else:
            raise HTTPException(status_code=400, detail="Unknown notification source")
        conn.commit()
        return {"status": "success", "message": "Notification marked as read"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

@router.post("/assign")
def assign_student_to_parent(payload: AssignStudentPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_parent_admin_tables(cursor)
        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s AND role='parent'", (payload.parent_username,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Parent user not found")
        active_filter = _active_student_filter(cursor)
        cursor.execute(f"SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s{active_filter}", (payload.stud_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Active student not found")
        cursor.execute("INSERT IGNORE INTO Parent_Student_Map (parent_username, stud_id) VALUES (%s, %s)", (payload.parent_username, payload.stud_id))
        if cursor.rowcount:
            _audit_parent_admin(cursor, user.get("username", "admin"), "assign_student", payload.parent_username, f"Assigned student {payload.stud_id}")
        conn.commit()
        return {"status": "success", "message": "Student assigned to parent"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.post("/notifications")
def post_notification(payload: NotificationPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        database.ensure_notification_tables(conn)
        _insert_school_notification(cursor, payload.parent_username, payload.stud_id, payload.message)
        conn.commit()
        return {"status": "success", "message": "Notification sent"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/admin/password")
def update_parent_password(payload: UpdateParentPasswordPayload, user: dict = Depends(get_current_user)):
    _require_admin(user)

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_parent_admin_tables(cursor)
        cursor.execute("UPDATE ERP_Users SET password=%s WHERE username=%s AND role='parent'", (hash_password(payload.new_password), payload.parent_username))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Parent user not found")
        _revoke_parent_access(cursor, payload.parent_username, revoke_devices=True)
        conn.commit()
        return {"status": "success", "message": "Password updated and parent access revoked"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()
