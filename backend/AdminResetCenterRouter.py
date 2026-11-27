from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import database
from AuthRouter import require_roles
from EmergencyBackup import create_encrypted_emergency_backup


router = APIRouter(prefix="/api/admin-reset-center", tags=["Admin Reset Center"])


def require_reset_admin(user: dict = Depends(require_roles("admin"))) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return user


class ResetExecutePayload(BaseModel):
    typed_confirmation: str
    acknowledge_backup: bool = False
    final_confirmation: bool = False


@dataclass(frozen=True)
class ResetOperation:
    table: str
    where_sql: str = ""
    params: Tuple[Any, ...] = ()
    label: str = ""


@dataclass(frozen=True)
class ResetAction:
    key: str
    title: str
    category: str
    color: str
    icon: str
    impact: str
    confirmation: str
    operations: Tuple[ResetOperation, ...]


def op(table: str, where_sql: str = "", params: Tuple[Any, ...] = (), label: str = "") -> ResetOperation:
    return ResetOperation(table=table, where_sql=where_sql, params=params, label=label or table)


FEE_TRANSACTION_OPS = (
    op("fees_refunds"),
    op("fees_misli_collections"),
    op("fees_feestransactions"),
    op("fees_audit_log"),
    op("fee_counters"),
)

FEE_SETUP_OPS = (
    op("fee_consessions"),
    op("fees_studentfeesstructure"),
    op("fees_feefines"),
    op("fees_feestructure"),
    op("fees_account2"),
    op("fees_misli_subgroupheaders"),
    op("fees_misli_groupheaders"),
)

STUDENT_LINKED_FEE_OPS = (
    op("fees_refunds"),
    op("fees_feestransactions"),
    op("fee_consessions"),
    op("fees_studentfeesstructure"),
)

ATTENDANCE_OPS = (
    op("attendance_audit_log"),
    op("student_attendance_defaults"),
    op("stud_attendance_abscents"),
    op("stud_attendance_course"),
    op("attendance_monthlyattendance_student"),
    op("attendance_monthlyattendance_course"),
    op("face_attendance_records"),
    op("face_attendance_daily_marks"),
    op("face_attendance_users"),
)

STUDENT_LINKED_ATTENDANCE_OPS = (
    op("stud_attendance_abscents"),
    op("stud_attendance_course"),
    op("attendance_monthlyattendance_student"),
    op("attendance_monthlyattendance_course"),
    op("face_attendance_records"),
    op("face_attendance_daily_marks"),
    op("face_attendance_users"),
)

EXAM_MARKS_OPS = (
    op("Exams_Absents"),
    op("Exams_Marks"),
    op("Exams_Grades"),
    op("Exams_Marks_Grades"),
    op("Exams_Credits"),
    op("Exams_PD_PaperNamesAndMaxPassMarks"),
    op("Exams_PD_Exams_List"),
    op("Exams_PD_Total_Papers"),
)

STUDENT_LINKED_EXAM_OPS = (
    op("Exams_Absents"),
    op("Exams_Marks"),
    op("Exams_Credits"),
)

ADMISSION_OPS = (
    op("admissions_pipeline_followups"),
    op("admissions_pipeline_leads"),
)

HOSTEL_OPS = (
    op("hostel_attendance"),
    op("hostel_outpasses"),
    op("hostel_mess_menus"),
    op("hostel_safety_inspections"),
    op("hostel_visitors"),
    op("hostel_incidents"),
    op("hostel_maintenance"),
    op("hostel_inventory"),
    op("hostel_announcements"),
    op("hostel_profiles"),
)

STUDENT_LINKED_HOSTEL_OPS = (
    op("hostel_attendance"),
    op("hostel_outpasses"),
    op("hostel_visitors"),
    op("hostel_incidents"),
    op("hostel_maintenance"),
    op("hostel_profiles"),
)

TRANSPORT_OPS = (
    op("transport_live_locations"),
    op("transport_transport"),
    op("transport_stoppings"),
    op("transport_routeno"),
    op("transport_vehicledetails"),
)

PARENT_OPS = (
    op("Parent_Attendance_Absence_Notes"),
    op("Parent_Documents"),
    op("Parent_Service_Requests"),
    op("Parent_Profile_Change_Requests"),
    op("Parent_Consents"),
    op("Parent_Preferences"),
    op("Parent_Login_Sessions"),
    op("Parent_Communication_Log"),
    op("Parent_Admin_Audit_Log"),
    op("Parent_Access_Audit"),
    op("Parent_Notification_Read_Status"),
    op("Parent_Notifications"),
    op("Parent_Student_Map"),
    op("Parent_Details"),
    op("ERP_Sessions", "WHERE username IN (SELECT username FROM ERP_Users WHERE role = %s)", ("parent",), "parent sessions"),
    op("ERP_Users", "WHERE role = %s", ("parent",), "parent login users"),
)

STUDENT_LINKED_PARENT_OPS = (
    op("Parent_Attendance_Absence_Notes"),
    op("Parent_Documents"),
    op("Parent_Service_Requests"),
    op("Parent_Consents"),
    op("Notification_Read_Status"),
    op("Parent_Student_Map"),
)

NOTIFICATION_OPS = (
    op("Notification_Read_Status"),
    op("Parent_Notification_Read_Status"),
    op("Parent_Notifications"),
    op("School_Notifications"),
)

COMMUNICATION_OPS = (
    op("mega_communication_queue"),
    op("sms_bridge_messages"),
)

CERTIFICATE_OPS = (
    op("transfer_certificate_print_log"),
    op("transfer_certificate_records"),
    op("tcreport_copy1"),
    op("student_certificate_log"),
)

WELLBEING_OPS = (
    op("student_sickroom_visits"),
    op("student_vaccination_records"),
    op("student_health_profiles"),
    op("grievance_tickets"),
)

FACULTY_OPS = (
    op("faculty_salary_slips"),
    op("faculty_document_vault"),
    op("faculty_late_register"),
    op("faculty_leave_applications"),
    op("faculty_leave_settings"),
    op("faculty_holidays"),
    op("faculty_publications"),
    op("faculty_profile_extended"),
    op("facultyacademicdetails"),
    op("facultyattendance"),
    op("biofacultyattendance"),
    op("biofacultydetails"),
    op("facultyappraisalreports"),
    op("faculty_general_staff_appraisal"),
    op("faculty_performance"),
    op("facultyincrements"),
    op("faculty_memos"),
    op("faculty_complaints"),
    op("payroll_faculty_additions"),
    op("payroll_faculty_deductions"),
    op("faculty"),
)

ACADEMIC_PLANNING_OPS = (
    op("assignment_tracker_students"),
    op("assignment_tracker_master"),
    op("lesson_plan_execution_log"),
    op("lesson_plan_master"),
    op("timetable2_teacher_subjects"),
    op("timetable2_teacher_unavailability"),
    op("timetable2_mappings"),
    op("timetable2_saved_slots"),
    op("timetable2_saved_master"),
    op("timetable2_draft_slots"),
    op("timetable2_teachers"),
    op("timetable2_subjects"),
    op("timetable2_rooms"),
    op("timetable2_classes"),
    op("timetable2_schedule_days"),
    op("timetable2_constraints"),
)

STUDENT_LINKED_ACADEMIC_PLANNING_OPS = (
    op("assignment_tracker_students"),
)

CAMPUS_OPS = (
    op("school_event_tasks"),
    op("school_event_planner"),
    op("school_visitors"),
)

STUDENT_CORE_OPS = (
    op("deleted_student_archive"),
    op("studentimages"),
    op("StudentImages"),
    op("studacademicdetails"),
    op("StudAcademicDetails"),
    op("StudDetails"),
    op("studfulldetails"),
)

STUDENT_LINKED_CERTIFICATE_OPS = CERTIFICATE_OPS
STUDENT_LINKED_WELLBEING_OPS = WELLBEING_OPS
STUDENT_LINKED_TRANSPORT_OPS = (op("transport_transport"),)


def _unique_ops(*groups: Tuple[ResetOperation, ...]) -> Tuple[ResetOperation, ...]:
    seen: set[tuple[str, str, Tuple[Any, ...]]] = set()
    merged: List[ResetOperation] = []
    for group in groups:
        for operation in group:
            marker = (operation.table.lower(), operation.where_sql, operation.params)
            if marker in seen:
                continue
            seen.add(marker)
            merged.append(operation)
    return tuple(merged)


RESET_ACTIONS: Dict[str, ResetAction] = {
    "students_all": ResetAction(
        key="students_all",
        title="Reset Students + Linked Data",
        category="Critical Student Data",
        color="red",
        icon="ph ph-student",
        impact="Deletes live students and student-linked rows in attendance, marks, fee ledgers, hostel, transport assignments, parent maps, certificates, wellbeing, and student images. Master setup like classes, fee heads, exam setup, routes, vehicles, timetable, and parent logins is kept.",
        confirmation="RESET STUDENTS",
        operations=_unique_ops(
            STUDENT_LINKED_PARENT_OPS,
            STUDENT_LINKED_CERTIFICATE_OPS,
            STUDENT_LINKED_WELLBEING_OPS,
            STUDENT_LINKED_HOSTEL_OPS,
            STUDENT_LINKED_TRANSPORT_OPS,
            STUDENT_LINKED_ACADEMIC_PLANNING_OPS,
            STUDENT_LINKED_EXAM_OPS,
            STUDENT_LINKED_ATTENDANCE_OPS,
            STUDENT_LINKED_FEE_OPS,
            STUDENT_CORE_OPS,
        ),
    ),
    "fee_setup": ResetAction("fee_setup", "Reset Fee Setup", "Fee", "amber", "ph ph-sliders-horizontal", "Deletes fee heads, assigned student fee structures, concessions, fines, and fee account setup. Transactions are separate.", "RESET FEE SETUP", FEE_SETUP_OPS),
    "fee_transactions": ResetAction("fee_transactions", "Reset Fee Transactions", "Fee", "orange", "ph ph-receipt", "Deletes payments, refunds, miscellaneous collections, fee audit rows, and fee counters. Fee setup remains.", "RESET FEE TRANSACTIONS", FEE_TRANSACTION_OPS),
    "attendance": ResetAction("attendance", "Reset Attendance", "Attendance", "blue", "ph ph-calendar-x", "Deletes student attendance entries, monthly summaries, defaults, audit rows, and face attendance user/mark data.", "RESET ATTENDANCE", ATTENDANCE_OPS),
    "exams_marks": ResetAction("exams_marks", "Reset Exams and Marks", "Academics", "violet", "ph ph-exam", "Deletes exam definitions, paper setup, grades, marks, credits, and absent records.", "RESET EXAMS MARKS", EXAM_MARKS_OPS),
    "admissions": ResetAction("admissions", "Reset Admissions Pipeline", "Admissions", "teal", "ph ph-funnel-simple-x", "Deletes admissions leads and follow-up history.", "RESET ADMISSIONS", ADMISSION_OPS),
    "hostel": ResetAction("hostel", "Reset Hostel Module", "Campus", "cyan", "ph ph-bed", "Deletes hostel profiles, attendance, outpasses, mess menus, inspections, visitors, incidents, maintenance, inventory, and announcements.", "RESET HOSTEL", HOSTEL_OPS),
    "transport": ResetAction("transport", "Reset Transport Module", "Campus", "indigo", "ph ph-bus", "Deletes routes, stops, vehicles, student transport assignments, and live locations.", "RESET TRANSPORT", TRANSPORT_OPS),
    "parents": ResetAction("parents", "Reset Parents Module", "Parents", "pink", "ph ph-users-three", "Deletes parent profiles, parent logins, parent sessions, student mappings, consents, documents, service requests, preferences, and parent audit rows.", "RESET PARENTS", PARENT_OPS),
    "notifications": ResetAction("notifications", "Reset Notifications", "Communication", "purple", "ph ph-bell-ringing", "Deletes school and parent notifications plus read/unread tracking.", "RESET NOTIFICATIONS", NOTIFICATION_OPS),
    "communications": ResetAction("communications", "Reset Communication Queue", "Communication", "sky", "ph ph-paper-plane-tilt", "Deletes WhatsApp/SMS/email queue rows and SMS bridge message history. Device setup is kept.", "RESET COMMUNICATIONS", COMMUNICATION_OPS),
    "certificates": ResetAction("certificates", "Reset Certificates and TC Records", "Certificates", "slate", "ph ph-certificate", "Deletes student certificate logs, transfer certificate records, TC print logs, and TC generated copy rows. Settings are kept.", "RESET CERTIFICATES", CERTIFICATE_OPS),
    "wellbeing": ResetAction("wellbeing", "Reset Wellbeing and Grievances", "Student Support", "green", "ph ph-heartbeat", "Deletes health profiles, vaccination records, sickroom visits, and grievance tickets.", "RESET WELLBEING", WELLBEING_OPS),
    "faculty": ResetAction("faculty", "Reset Faculty HRM", "Staff", "brown", "ph ph-identification-badge", "Deletes faculty profiles and linked HRM rows including attendance, leaves, payroll slips, documents, increments, memos, and complaints.", "RESET FACULTY", FACULTY_OPS),
    "academic_planning": ResetAction("academic_planning", "Reset Assignments, Lesson Plans, Timetable", "Academics", "lime", "ph ph-calendar-dots", "Deletes assignment tracker data, lesson plans, timetable drafts, saved timetables, classes, rooms, subjects, teachers, and constraints.", "RESET ACADEMIC PLANNING", ACADEMIC_PLANNING_OPS),
    "campus_operations": ResetAction("campus_operations", "Reset Visitors and Events", "Campus", "gray", "ph ph-buildings", "Deletes visitor records, event planner records, and event tasks.", "RESET CAMPUS OPERATIONS", CAMPUS_OPS),
}


def _conn():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    return conn


def _ensure_audit_table(cursor) -> None:
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS erp_reset_center_audit (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            action_key VARCHAR(80) NOT NULL,
            action_title VARCHAR(180) NOT NULL,
            counts_json JSON NULL,
            deleted_json JSON NULL,
            executed_by VARCHAR(80) DEFAULT '',
            executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_reset_center_audit_action (action_key, executed_at)
        )
        """
    )


def _table_map(cursor) -> Dict[str, str]:
    cursor.execute("SHOW TABLES")
    rows = cursor.fetchall() or []
    mapping: Dict[str, str] = {}
    for row in rows:
        if isinstance(row, dict):
            table_name = next(iter(row.values()))
        else:
            table_name = row[0]
        mapping[str(table_name).lower()] = str(table_name)
    return mapping


def _quote_identifier(identifier: str) -> str:
    return f"`{identifier.replace('`', '``')}`"


def _resolve_table(mapping: Dict[str, str], table_name: str) -> Optional[str]:
    return mapping.get(table_name.lower())


def _count_operation(cursor, mapping: Dict[str, str], operation: ResetOperation) -> dict:
    actual = _resolve_table(mapping, operation.table)
    if not actual:
        return {"table": operation.table, "label": operation.label, "exists": False, "count": 0}
    cursor.execute(f"SELECT COUNT(*) AS total FROM {_quote_identifier(actual)} {operation.where_sql}", operation.params)
    row = cursor.fetchone() or {}
    total = row.get("total") if isinstance(row, dict) else row[0]
    return {"table": actual, "label": operation.label, "exists": True, "count": int(total or 0)}


def _preview_action(cursor, action: ResetAction) -> dict:
    mapping = _table_map(cursor)
    tables = [_count_operation(cursor, mapping, operation) for operation in action.operations]
    return {
        "key": action.key,
        "title": action.title,
        "category": action.category,
        "color": action.color,
        "icon": action.icon,
        "impact": action.impact,
        "confirmation": action.confirmation,
        "tables": tables,
        "total_rows": sum(int(item["count"] or 0) for item in tables if item["exists"]),
        "missing_tables": [item["table"] for item in tables if not item["exists"]],
    }


@router.get("/actions")
def list_reset_actions(user: dict = Depends(require_reset_admin)):
    return {"actions": [_serialize_action(action) for action in RESET_ACTIONS.values()]}


@router.get("/actions/{action_key}/preview")
def preview_reset_action(action_key: str, user: dict = Depends(require_reset_admin)):
    action = RESET_ACTIONS.get(action_key)
    if not action:
        raise HTTPException(status_code=404, detail="Unknown reset action")
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_audit_table(cursor)
        conn.commit()
        return _preview_action(cursor, action)
    finally:
        conn.close()


@router.post("/actions/{action_key}/execute")
def execute_reset_action(action_key: str, payload: ResetExecutePayload, user: dict = Depends(require_reset_admin)):
    action = RESET_ACTIONS.get(action_key)
    if not action:
        raise HTTPException(status_code=404, detail="Unknown reset action")
    if payload.typed_confirmation.strip() != action.confirmation:
        raise HTTPException(status_code=400, detail=f"Type exactly: {action.confirmation}")
    if not payload.final_confirmation:
        raise HTTPException(status_code=400, detail="Final confirmation is required")

    conn = _conn()
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_audit_table(cursor)
        emergency_backup = create_encrypted_emergency_backup(
            conn,
            reason=f"before-reset-{action.key}",
            created_by=user.get("username", "admin"),
        )
        before = _preview_action(cursor, action)
        mapping = _table_map(cursor)
        deleted: List[dict] = []
        cursor.execute("SET FOREIGN_KEY_CHECKS=0")
        for operation in action.operations:
            actual = _resolve_table(mapping, operation.table)
            if not actual:
                deleted.append({"table": operation.table, "deleted": 0, "exists": False})
                continue
            cursor.execute(f"DELETE FROM {_quote_identifier(actual)} {operation.where_sql}", operation.params)
            deleted.append({"table": actual, "deleted": max(int(cursor.rowcount or 0), 0), "exists": True})
        cursor.execute("SET FOREIGN_KEY_CHECKS=1")
        cursor.execute(
            """
            INSERT INTO erp_reset_center_audit (action_key, action_title, counts_json, deleted_json, executed_by)
            VALUES (%s,%s,%s,%s,%s)
            """,
            (
                action.key,
                action.title,
                json.dumps(before, ensure_ascii=True, default=str),
                json.dumps({"deleted": deleted, "emergency_backup": emergency_backup}, ensure_ascii=True, default=str),
                user.get("username", "admin"),
            ),
        )
        conn.commit()
        return {
            "status": "success",
            "message": f"{action.title} completed",
            "action": _serialize_action(action),
            "before": before,
            "deleted": deleted,
            "emergency_backup": {
                "file_name": emergency_backup.get("file_name"),
                "manifest": emergency_backup.get("manifest"),
            },
        }
    except Exception as exc:
        if cursor:
            try:
                cursor.execute("SET FOREIGN_KEY_CHECKS=1")
            except Exception:
                pass
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Reset failed: {exc}") from exc
    finally:
        conn.close()


@router.get("/audit")
def list_reset_audit(user: dict = Depends(require_reset_admin)):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_audit_table(cursor)
        conn.commit()
        cursor.execute(
            """
            SELECT id, action_key, action_title, executed_by, executed_at
            FROM erp_reset_center_audit
            ORDER BY executed_at DESC, id DESC
            LIMIT 100
            """
        )
        return {"items": cursor.fetchall() or []}
    finally:
        conn.close()


def _serialize_action(action: ResetAction) -> dict:
    return {
        "key": action.key,
        "title": action.title,
        "category": action.category,
        "color": action.color,
        "icon": action.icon,
        "impact": action.impact,
        "confirmation": action.confirmation,
        "table_count": len(action.operations),
    }
