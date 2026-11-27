from faculty_leave_reconciliation import approved_status, leave_days_in_range, reconcile_rows, payroll_attendance_rows
import calendar
import base64
from datetime import date, datetime, time, timedelta
import io
import json
from pathlib import Path
import re
from typing import Optional
import zipfile
import uuid
import hashlib

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field, field_validator

import database
from AuthRouter import require_roles
from utils import parse_date, parse_time
from student_performance_plan import PerformancePlan, decode_plan, check_plan_student, performance_scope

router = APIRouter(prefix="/api/faculty-hrm", tags=["Faculty HRM"])

FACULTY_ARCHIVE_TABLE = "deleted_faculty_archive"
FACULTY_ID_COLUMN_ALIASES = ["facultyid", "faculty_id", "faculty_ref_id"]
FACULTY_TIMETABLE_TABLES = [
    ("timetable2_teachers", "client_id"),
    ("timetable2_teacher_subjects", "teacher_client_id"),
    ("timetable2_teacher_unavailability", "teacher_client_id"),
    ("timetable2_mappings", "teacher_client_id"),
    ("timetable2_saved_slots", "teacher_id"),
    ("timetable2_draft_slots", "teacher_id"),
]

ATTENDANCE_STATUSES = [
    "Present",
    "Absent",
    "Half Day",
    "On Leave",
    "On Duty",
    "Work From Home",
    "Holiday",
]
LEAVE_TYPES = [
    "Casual Leave",
    "Sick Leave",
    "Earned Leave",
    "Loss Of Pay",
    "On Duty",
    "Work From Home",
    "Half Day",
]
LEAVE_APP_STATUSES = ["Pending", "Approved", "Rejected", "Cancelled"]
WORKFLOW_TASK_TYPES = ["Onboarding", "Offboarding", "Document", "Payroll", "Attendance", "Leave", "Compliance", "General"]
WORKFLOW_TASK_STATUSES = ["Open", "In Progress", "Waiting", "Done", "Cancelled"]
WORKFLOW_PRIORITIES = ["Low", "Normal", "High", "Urgent"]


class FacultyStatusPayload(BaseModel):
    active: bool
    reason: str = Field(..., min_length=1, max_length=300)
    expected_revision: str = Field(..., min_length=1, max_length=64)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value):
        if not value.strip():
            raise ValueError("Enter a reason for the status change.")
        return value.strip()


class AttendanceRowPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    status: str = Field(..., min_length=1, max_length=45)
    remarks: Optional[str] = Field(default=None, max_length=300)


class SaveAttendancePayload(BaseModel):
    expected_revision: Optional[str] = Field(default=None, max_length=64)
    reason: str = Field(default="", max_length=500)
    on_date: str = Field(..., min_length=1, max_length=20)
    rows: list[AttendanceRowPayload] = Field(default_factory=list)


class ApplyFaceAttendancePayload(BaseModel):
    expected_revision: Optional[str] = Field(default=None, max_length=64)
    reason: str = Field(default="", max_length=500)
    on_date: str = Field(..., min_length=1, max_length=20)
    faculty_ids: list[str] = Field(default_factory=list)


class FacultyPeriodAttendanceRowPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    periods: dict[str, str] = Field(default_factory=dict)
    remarks: Optional[str] = Field(default=None, max_length=300)


class SaveFacultyPeriodAttendancePayload(BaseModel):
    expected_revision: Optional[str] = Field(default=None, max_length=64)
    reason: str = Field(default="", max_length=500)
    on_date: str = Field(..., min_length=1, max_length=20)
    period_count: int = Field(default=8, ge=1, le=12)
    rows: list[FacultyPeriodAttendanceRowPayload] = Field(default_factory=list)


class SaveFacultyMonthlyAttendancePayload(BaseModel):
    expected_revision: Optional[str] = Field(default=None, max_length=64)
    reason: str = Field(default="", max_length=500)
    academic_year: str = Field(default="", max_length=20)
    start_month: int = Field(default=6, ge=1, le=12)
    working_days: dict[str, float] = Field(default_factory=dict)
    faculty_months: dict[str, dict[str, float]] = Field(default_factory=dict)


class LeaveApplicationPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    leave_type: str = Field(..., min_length=1, max_length=50)
    from_date: str = Field(..., min_length=1, max_length=20)
    to_date: str = Field(..., min_length=1, max_length=20)
    session_mode: str = Field(default="Full Day", max_length=30)
    reason: Optional[str] = Field(default=None, max_length=500)
    academic_year: Optional[str] = Field(default=None, max_length=20)
    client_key: Optional[str] = Field(default=None, min_length=8, max_length=80)


class LeaveDecisionPayload(BaseModel):
    status: str = Field(..., min_length=1, max_length=20)
    approver_note: Optional[str] = Field(default=None, max_length=300)
    expected_revision: Optional[int] = Field(default=None, ge=0)
    override: bool = False


class HolidayPayload(BaseModel):
    holiday_date: str = Field(..., min_length=1, max_length=20)
    title: str = Field(..., min_length=1, max_length=120)
    holiday_type: str = Field(default="Holiday", max_length=45)
    applies_to: str = Field(default="All Faculty", max_length=80)
    remarks: Optional[str] = Field(default=None, max_length=250)


class LeaveTypeConfigPayload(BaseModel):
    leave_type: str = Field(..., min_length=1, max_length=50)
    default_days: float = Field(default=0, ge=0, le=365)
    is_paid: bool = True
    carry_forward: bool = False
    requires_approval: bool = True
    active: bool = True
    description: Optional[str] = Field(default=None, max_length=250)


class FacultyLeaveAllotmentPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    leave_type: str = Field(..., min_length=1, max_length=50)
    allotted_days: float = Field(..., ge=0, le=365)
    academic_year: Optional[str] = Field(default=None, max_length=20)
    valid_from: Optional[str] = Field(default=None, max_length=20)
    valid_to: Optional[str] = Field(default=None, max_length=20)
    reason: Optional[str] = Field(default=None, max_length=250)


class PayrollAdjustmentPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    adjustment_type: str = Field(..., pattern="^(addition|deduction)$")
    head_name: str = Field(..., min_length=1, max_length=45)
    amount: float = Field(..., ge=0)


class IncrementPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    on_date: str = Field(..., min_length=1, max_length=20)
    amount: float = Field(..., ge=0)


class RecordPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    reason: str = Field(..., min_length=1, max_length=45)
    note: str = Field(..., min_length=1, max_length=300)
    on_date: str = Field(..., min_length=1, max_length=20)


class FacultyEducationItem(BaseModel):
    id: Optional[str] = Field(default=None, max_length=45)
    qualify_exam: str = Field(..., min_length=1, max_length=45)
    year_of_passing: Optional[str] = Field(default=None, max_length=45)
    board_institute: Optional[str] = Field(default=None, max_length=45)
    class_division: Optional[str] = Field(default=None, max_length=45)
    percentage: Optional[str] = Field(default=None, max_length=45)


class FacultyPublicationItem(BaseModel):
    id: Optional[int] = None
    publication_type: str = Field(..., min_length=1, max_length=45)
    title: str = Field(..., min_length=1, max_length=200)
    authors: Optional[str] = Field(default=None, max_length=500)
    book_title: Optional[str] = Field(default=None, max_length=200)
    editors: Optional[str] = Field(default=None, max_length=300)
    publisher_or_journal: Optional[str] = Field(default=None, max_length=120)
    publication_date: Optional[str] = Field(default=None, max_length=20)
    publication_year: Optional[str] = Field(default=None, max_length=20)
    doi: Optional[str] = Field(default=None, max_length=255)
    isbn_issn: Optional[str] = Field(default=None, max_length=45)
    volume_pages: Optional[str] = Field(default=None, max_length=120)
    indexed_in: Optional[str] = Field(default=None, max_length=80)
    url: Optional[str] = Field(default=None, max_length=500)
    keywords: Optional[str] = Field(default=None, max_length=500)
    abstract: Optional[str] = Field(default=None, max_length=4000)
    remarks: Optional[str] = Field(default=None, max_length=200)
    research_area: Optional[str] = Field(default=None, max_length=200)
    funding_agency: Optional[str] = Field(default=None, max_length=200)
    grant_reference: Optional[str] = Field(default=None, max_length=120)
    project_status: Optional[str] = Field(default=None, max_length=45)
    collaborators: Optional[str] = Field(default=None, max_length=500)
    grant_amount: Optional[str] = Field(default=None, max_length=45)


class FacultyProfilePayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    first_name: str = Field(..., min_length=1, max_length=45)
    last_name: Optional[str] = Field(default=None, max_length=45)
    designation: Optional[str] = Field(default=None, max_length=45)
    department: Optional[str] = Field(default=None, max_length=45)
    qualification: Optional[str] = Field(default=None, max_length=45)
    experience: Optional[str] = Field(default=None, max_length=45)
    gender: Optional[str] = Field(default=None, max_length=45)
    dob: Optional[str] = Field(default=None, max_length=45)
    doj: Optional[str] = Field(default=None, max_length=45)
    address: Optional[str] = Field(default=None, max_length=200)
    landline: Optional[str] = Field(default=None, max_length=45)
    mobile_no: Optional[str] = Field(default=None, max_length=45)
    website: Optional[str] = Field(default=None, max_length=45)
    books_published: Optional[str] = Field(default=None, max_length=200)
    national_journals: Optional[str] = Field(default=None, max_length=200)
    international_journals: Optional[str] = Field(default=None, max_length=200)
    seminars_conference: Optional[str] = Field(default=None, max_length=200)
    teaching_nonteaching: Optional[str] = Field(default=None, max_length=45)
    blood_group: Optional[str] = Field(default=None, max_length=45)
    employment_type: Optional[str] = Field(default=None, max_length=45)
    remarks: Optional[str] = Field(default=None, max_length=200)
    email: Optional[str] = Field(default=None, max_length=45)
    active: bool = True
    marital_status: Optional[str] = Field(default=None, max_length=45)
    aadhaar_no: Optional[str] = Field(default=None, max_length=45)
    pan_no: Optional[str] = Field(default=None, max_length=45)
    emergency_contact_name: Optional[str] = Field(default=None, max_length=80)
    emergency_contact_no: Optional[str] = Field(default=None, max_length=45)
    alternate_mobile: Optional[str] = Field(default=None, max_length=45)
    current_address: Optional[str] = Field(default=None, max_length=200)
    permanent_address: Optional[str] = Field(default=None, max_length=200)
    city: Optional[str] = Field(default=None, max_length=60)
    state: Optional[str] = Field(default=None, max_length=60)
    pincode: Optional[str] = Field(default=None, max_length=20)
    country: Optional[str] = Field(default=None, max_length=60)
    bank_name: Optional[str] = Field(default=None, max_length=80)
    bank_account_no: Optional[str] = Field(default=None, max_length=60)
    ifsc_code: Optional[str] = Field(default=None, max_length=30)
    branch_name: Optional[str] = Field(default=None, max_length=80)
    uan_no: Optional[str] = Field(default=None, max_length=45)
    pf_no: Optional[str] = Field(default=None, max_length=45)
    esi_no: Optional[str] = Field(default=None, max_length=45)
    salary_grade: Optional[str] = Field(default=None, max_length=45)
    reporting_to: Optional[str] = Field(default=None, max_length=80)
    subject_specialization: Optional[str] = Field(default=None, max_length=200)
    primary_subject: Optional[str] = Field(default=None, max_length=80)
    secondary_subject: Optional[str] = Field(default=None, max_length=80)
    shift_name: Optional[str] = Field(default=None, max_length=45)
    joining_source: Optional[str] = Field(default=None, max_length=80)
    transport_required: Optional[str] = Field(default=None, max_length=20)
    hostel_incharge: Optional[str] = Field(default=None, max_length=20)
    biometric_enroll_id: Optional[str] = Field(default=None, max_length=45)
    education_background: list[FacultyEducationItem] = Field(default_factory=list)
    publications: list[FacultyPublicationItem] = Field(default_factory=list)
    academic_data: Optional[dict] = None
    expected_revision: Optional[str] = Field(default=None, max_length=64)

    @field_validator("faculty_id", "first_name")
    @classmethod
    def validate_required_identity(cls, value):
        if not value.strip():
            raise ValueError("Faculty ID and first name cannot be blank.")
        return value.strip()

    @field_validator("email")
    @classmethod
    def validate_official_email(cls, value):
        if value and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Enter a valid official email address.")
        return value

    @field_validator("academic_data")
    @classmethod
    def validate_academic_data(cls, value):
        if value is None:
            return value
        if len(json.dumps(value).encode("utf-8")) > 3 * 1024 * 1024:
            raise ValueError("Academic profile exceeds 3 MB.")
        photo = value.get("photo") or ""
        if photo:
            if not isinstance(photo, str) or not re.fullmatch(r"data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+", photo):
                raise ValueError("Photo must be a PNG or JPEG image.")
            raw = base64.b64decode(photo.split(",", 1)[1], validate=True)
            if len(raw) > 2 * 1024 * 1024 or not (raw.startswith(b"\x89PNG\r\n\x1a\n") or raw.startswith(b"\xff\xd8\xff")):
                raise ValueError("Photo must be a valid PNG/JPEG within 2 MB.")
        for key in ("skills", "credentials", "experience_records", "emergency_contacts"):
            rows = value.get(key, [])
            if not isinstance(rows, list) or len(rows) > 500 or any(not isinstance(row, dict) for row in rows):
                raise ValueError(f"Invalid {key} collection.")
        for key in ("education_details", "publication_details"):
            details = value.get(key, {})
            if not isinstance(details, dict) or len(details) > 500 or any(not isinstance(row, dict) for row in details.values()):
                raise ValueError(f"Invalid {key} metadata.")
        required = {"skills": ("name",), "credentials": ("name",),
                    "experience_records": ("organization", "designation", "start_date"),
                    "emergency_contacts": ("name", "mobile")}
        for key, fields in required.items():
            for row in value.get(key, []):
                if any(not str(row.get(field, "")).strip() for field in fields):
                    raise ValueError(f"Complete the required fields in {key}.")
                for url_key in ("url",):
                    if row.get(url_key) and not re.match(r"^https?://[^\s]+$", str(row[url_key]), re.I):
                        raise ValueError("Use http:// or https:// for credential and publication URLs.")
                for phone_key in ("mobile", "alternate_mobile"):
                    if row.get(phone_key) and not re.fullmatch(r"\+?[0-9 ()-]{7,25}", str(row[phone_key])):
                        raise ValueError("Enter a valid emergency contact phone number.")
        for row in value.get("publication_details", {}).values():
            if row.get("doi") and not re.fullmatch(r"10\.\d{4,9}/\S+", str(row["doi"]), re.I):
                raise ValueError("Enter a valid publication DOI.")
        skill_names = [str(row.get("name", "")).strip().casefold() for row in value.get("skills", [])]
        if len(skill_names) != len(set(skill_names)):
            raise ValueError("Duplicate skills are not allowed.")
        if sum(bool(row.get("primary")) for row in value.get("emergency_contacts", [])) > 1:
            raise ValueError("Choose only one primary emergency contact.")
        for row in value.get("experience_records", []):
            if row.get("start_date"):
                start = date.fromisoformat(row["start_date"])
                if not row.get("current") and not row.get("end_date"):
                    raise ValueError("Enter an experience end date or mark Currently Working.")
                end = date.today() if row.get("current") else date.fromisoformat(row.get("end_date") or date.today().isoformat())
                if start > end or start > date.today():
                    raise ValueError("Experience dates are invalid.")
        for row in value.get("credentials", []):
            if row.get("expiry_date") and row.get("issue_date") and row["expiry_date"] < row["issue_date"]:
                raise ValueError("Credential expiry must follow issue date.")
        return value


class FacultyImportPreviewPayload(BaseModel):
    rows: list[dict] = Field(default_factory=list)


class FacultyImportSavePayload(BaseModel):
    rows: list[FacultyProfilePayload] = Field(default_factory=list)


class FacultyHealthProfilePayload(BaseModel):
    blood_group: Optional[str] = Field(default=None, max_length=45)
    medical_history: Optional[str] = Field(default=None, max_length=500)
    allergies: Optional[str] = Field(default=None, max_length=300)
    chronic_conditions: Optional[str] = Field(default=None, max_length=300)
    doctor_name: Optional[str] = Field(default=None, max_length=120)
    doctor_phone: Optional[str] = Field(default=None, max_length=45)
    last_checkup_date: Optional[str] = Field(default=None, max_length=20)
    emergency_medications: Optional[str] = Field(default=None, max_length=300)
    general_notes: Optional[str] = Field(default=None, max_length=500)


class FacultyFamilyNomineePayload(BaseModel):
    spouse_name: Optional[str] = Field(default=None, max_length=120)
    father_name: Optional[str] = Field(default=None, max_length=120)
    mother_name: Optional[str] = Field(default=None, max_length=120)
    nominee_name: Optional[str] = Field(default=None, max_length=120)
    nominee_relation: Optional[str] = Field(default=None, max_length=60)
    nominee_mobile: Optional[str] = Field(default=None, max_length=45)
    dependents: Optional[str] = Field(default=None, max_length=300)
    insurance_no: Optional[str] = Field(default=None, max_length=80)


class FacultyCertificatePayload(BaseModel):
    certificate_type: str = Field(..., min_length=1, max_length=80)
    academic_year: Optional[str] = Field(default=None, max_length=20)
    issued_to: Optional[str] = Field(default=None, max_length=120)
    purpose: Optional[str] = Field(default=None, max_length=250)
    conduct: Optional[str] = Field(default=None, max_length=120)
    remarks: Optional[str] = Field(default=None, max_length=300)
    issued_on: Optional[str] = Field(default=None, max_length=20)


DOCUMENT_TYPES = [
    "10th Certificate",
    "10th Rank Card",
    "Intermediate Certificate",
    "Intermediate Rank Card",
    "Degree Certificate",
    "Degree Marks Memo",
    "PG Certificate",
    "Specialization Certificate",
    "Qualification Certificate",
    "Rank Card",
    "Certificate",
    "Joining Letter",
    "ID Proof",
    "Bank Document",
    "Contract",
    "Resume",
    "Other",
]


class SalarySlipGeneratePayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    salary_month: str = Field(..., min_length=1, max_length=7, pattern=r"^\d{4}-\d{2}$")
    basic_pay: float = Field(..., ge=0)
    remarks: Optional[str] = Field(default=None, max_length=250)


class PayrollOperationPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    salary_month: str = Field(..., min_length=1, max_length=7, pattern=r"^\d{4}-\d{2}$")
    status: str = Field(default="Draft", max_length=30)
    payment_mode: Optional[str] = Field(default=None, max_length=45)
    payment_reference: Optional[str] = Field(default=None, max_length=80)
    paid_on: Optional[str] = Field(default=None, max_length=20)
    hold_reason: Optional[str] = Field(default=None, max_length=250)
    locked: bool = False


class FacultyWorkflowTaskPayload(BaseModel):
    performance_plan: Optional[PerformancePlan] = None
    faculty_id: Optional[str] = Field(default=None, max_length=45)
    task_type: str = Field(default="General", max_length=45)
    task_title: str = Field(..., min_length=1, max_length=180)
    owner_name: Optional[str] = Field(default=None, max_length=120)
    due_date: Optional[str] = Field(default=None, max_length=20)
    priority: str = Field(default="Normal", max_length=20)
    status: str = Field(default="Open", max_length=30)
    source: Optional[str] = Field(default="Manual", max_length=60)
    notes: Optional[str] = Field(default=None, max_length=500)


class FacultyHRSetupPayload(BaseModel):
    use_default: bool = True
    effective_from: Optional[str] = Field(default=None, max_length=20)
    basic_pay: float = Field(default=0, ge=0)
    hra: float = Field(default=0, ge=0)
    ta: float = Field(default=0, ge=0)
    da: float = Field(default=0, ge=0)
    other_allowance: float = Field(default=0, ge=0)
    lop_per_day: float = Field(default=0, ge=0)
    extra_hour_rate: float = Field(default=0, ge=0)
    replacement_class_rate: float = Field(default=0, ge=0)
    cl_total: float = Field(default=12, ge=0, le=365)
    sl_total: float = Field(default=12, ge=0, le=365)
    el_total: float = Field(default=15, ge=0, le=365)
    special_leave_total: float = Field(default=0, ge=0, le=365)
    leave_carry_forward: bool = False
    opening_leave_balance: float = Field(default=0, ge=0, le=365)
    shift_start: str = Field(default="09:00", max_length=10)
    shift_end: str = Field(default="16:00", max_length=10)
    grace_minutes: int = Field(default=15, ge=0, le=240)
    late_allowed_per_month: int = Field(default=3, ge=0, le=31)
    full_day_hours: float = Field(default=7.5, ge=0, le=24)
    half_day_hours: float = Field(default=4, ge=0, le=24)
    missing_punch_rule: str = Field(default="Needs Review", max_length=45)
    late_deduction_rule: str = Field(default="Warn after limit", max_length=60)
    remarks: Optional[str] = Field(default=None, max_length=500)


class SalaryComponentConfigPayload(BaseModel):
    component_name: str = Field(..., min_length=1, max_length=80)
    component_type: str = Field(default="earning", pattern="^(earning|deduction)$")
    calculation_type: str = Field(default="Fixed", max_length=30)
    default_value: float = Field(default=0, ge=0)
    active: bool = True
    taxable: bool = True
    description: Optional[str] = Field(default=None, max_length=250)


class SalaryFormulaConfigPayload(BaseModel):
    formula_name: str = Field(..., min_length=1, max_length=80)
    formula_key: str = Field(..., min_length=1, max_length=80)
    formula_text: str = Field(..., min_length=1, max_length=500)
    applies_to: str = Field(default="All Faculty", max_length=120)
    active: bool = True
    description: Optional[str] = Field(default=None, max_length=250)


HR_SETUP_DEFAULTS = {
    "use_default": True,
    "effective_from": "",
    "basic_pay": 0,
    "hra": 0,
    "ta": 0,
    "da": 0,
    "other_allowance": 0,
    "lop_per_day": 0,
    "extra_hour_rate": 0,
    "replacement_class_rate": 0,
    "cl_total": 12,
    "sl_total": 12,
    "el_total": 15,
    "special_leave_total": 0,
    "leave_carry_forward": False,
    "opening_leave_balance": 0,
    "shift_start": "09:00",
    "shift_end": "16:00",
    "grace_minutes": 15,
    "late_allowed_per_month": 3,
    "full_day_hours": 7.5,
    "half_day_hours": 4,
    "missing_punch_rule": "Needs Review",
    "late_deduction_rule": "Warn after limit",
    "remarks": "",
}


def ensure_faculty_hrm_tables(conn) -> None:
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        # Provision with the other faculty tables. Runtime school accounts cannot
        # create this table when the first faculty record is archived.
        ensure_deleted_faculty_archive_table(cursor)
        ensure_faculty_status_history_table(cursor)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_leave_applications (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                LeaveType VARCHAR(50) NOT NULL,
                FromDate VARCHAR(20) NOT NULL,
                ToDate VARCHAR(20) NOT NULL,
                TotalDays DOUBLE NOT NULL DEFAULT 1,
                SessionMode VARCHAR(30) NOT NULL DEFAULT 'Full Day',
                Reason VARCHAR(500) NULL,
                AppliedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                Status VARCHAR(20) NOT NULL DEFAULT 'Pending',
                ApproverID VARCHAR(50) CHARACTER SET utf8mb4 NULL,
                ApproverNote VARCHAR(300) NULL,
                DecisionOn DATETIME NULL,
                PRIMARY KEY (id),
                KEY idx_faculty_leave_applications_faculty (FacultyID),
                KEY idx_faculty_leave_applications_status (Status)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_holidays (
                id INT NOT NULL AUTO_INCREMENT,
                HolidayDate VARCHAR(20) NOT NULL,
                Title VARCHAR(120) NOT NULL,
                HolidayType VARCHAR(45) NOT NULL DEFAULT 'Holiday',
                AppliesTo VARCHAR(80) NOT NULL DEFAULT 'All Faculty',
                Remarks VARCHAR(250) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_faculty_holidays_date (HolidayDate)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_leave_types (
                id INT NOT NULL AUTO_INCREMENT,
                LeaveType VARCHAR(50) NOT NULL,
                DefaultDays DOUBLE NOT NULL DEFAULT 0,
                IsPaid TINYINT(1) NOT NULL DEFAULT 1,
                CarryForward TINYINT(1) NOT NULL DEFAULT 0,
                RequiresApproval TINYINT(1) NOT NULL DEFAULT 1,
                Active TINYINT(1) NOT NULL DEFAULT 1,
                Description VARCHAR(250) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_leave_types_name (LeaveType)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_leave_allotments (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                LeaveType VARCHAR(50) NOT NULL,
                AcademicYear VARCHAR(20) NOT NULL DEFAULT '',
                AllottedDays DOUBLE NOT NULL DEFAULT 0,
                ValidFrom VARCHAR(20) NULL,
                ValidTo VARCHAR(20) NULL,
                Reason VARCHAR(250) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_leave_allotment (FacultyID, LeaveType, AcademicYear),
                KEY idx_faculty_leave_allotments_faculty (FacultyID),
                KEY idx_faculty_leave_allotments_type (LeaveType)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_leave_settings (
                FacultyID VARCHAR(45) NOT NULL,
                Casual_Leaves INT NOT NULL DEFAULT 0,
                Sick_Leaves INT NOT NULL DEFAULT 0,
                Earned_Leaves INT NOT NULL DEFAULT 0,
                PRIMARY KEY (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        for leave_type, default_days, is_paid, carry_forward, requires_approval, description in (
            ("Casual Leave", 12, 1, 0, 1, "Regular casual leave quota."),
            ("Sick Leave", 12, 1, 0, 1, "Medical leave quota."),
            ("Earned Leave", 15, 1, 1, 1, "Earned or privilege leave quota."),
            ("Loss Of Pay", 0, 0, 0, 1, "Unpaid leave."),
            ("On Duty", 0, 1, 0, 1, "Official duty outside campus."),
            ("Work From Home", 0, 1, 0, 1, "Approved remote work day."),
            ("Half Day", 0, 1, 0, 1, "Half-day absence."),
            ("Special Leave", 0, 1, 0, 1, "Faculty-specific special allotment."),
        ):
            cursor.execute(
                """
                INSERT INTO faculty_leave_types
                    (LeaveType, DefaultDays, IsPaid, CarryForward, RequiresApproval, Active, Description)
                VALUES (%s, %s, %s, %s, %s, 1, %s)
                ON DUPLICATE KEY UPDATE LeaveType = VALUES(LeaveType)
                """,
                (leave_type, default_days, is_paid, carry_forward, requires_approval, description),
            )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_profile_extended (
                FacultyID VARCHAR(45) NOT NULL,
                MaritalStatus VARCHAR(45) NULL,
                AadhaarNo VARCHAR(45) NULL,
                PanNo VARCHAR(45) NULL,
                EmergencyContactName VARCHAR(80) NULL,
                EmergencyContactNo VARCHAR(45) NULL,
                AlternateMobile VARCHAR(45) NULL,
                CurrentAddress VARCHAR(200) NULL,
                PermanentAddress VARCHAR(200) NULL,
                City VARCHAR(60) NULL,
                State VARCHAR(60) NULL,
                Pincode VARCHAR(20) NULL,
                Country VARCHAR(60) NULL,
                BankName VARCHAR(80) NULL,
                BankAccountNo VARCHAR(60) NULL,
                IFSCCode VARCHAR(30) NULL,
                BranchName VARCHAR(80) NULL,
                UANNo VARCHAR(45) NULL,
                PFNo VARCHAR(45) NULL,
                ESINo VARCHAR(45) NULL,
                SalaryGrade VARCHAR(45) NULL,
                ReportingTo VARCHAR(80) NULL,
                SubjectSpecialization VARCHAR(200) NULL,
                PrimarySubject VARCHAR(80) NULL,
                SecondarySubject VARCHAR(80) NULL,
                ShiftName VARCHAR(45) NULL,
                JoiningSource VARCHAR(80) NULL,
                TransportRequired VARCHAR(20) NULL,
                HostelIncharge VARCHAR(20) NULL,
                BiometricEnrollID VARCHAR(45) NULL,
                PRIMARY KEY (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        database._ensure_columns(cursor, "faculty_profile_extended", {
            "AcademicData": "AcademicData LONGTEXT CHARACTER SET utf8mb4 NULL",
        })
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_publications (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                PublicationType VARCHAR(45) NOT NULL,
                Title VARCHAR(200) NOT NULL,
                PublisherOrJournal VARCHAR(120) NULL,
                Authors VARCHAR(500) NULL,
                BookTitle VARCHAR(200) NULL,
                Editors VARCHAR(300) NULL,
                PublicationDate VARCHAR(20) NULL,
                PublicationYear VARCHAR(20) NULL,
                DOI VARCHAR(255) NULL,
                ISBN_ISSN VARCHAR(45) NULL,
                VolumePages VARCHAR(120) NULL,
                IndexedIn VARCHAR(80) NULL,
                PublicationURL VARCHAR(500) NULL,
                Keywords VARCHAR(500) NULL,
                Abstract TEXT NULL,
                Remarks VARCHAR(200) NULL,
                ResearchArea VARCHAR(200) NULL,
                FundingAgency VARCHAR(200) NULL,
                GrantReference VARCHAR(120) NULL,
                ProjectStatus VARCHAR(45) NULL,
                Collaborators VARCHAR(500) NULL,
                GrantAmount VARCHAR(45) NULL,
                PRIMARY KEY (id),
                KEY idx_faculty_publications_faculty (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        database._ensure_columns(cursor, "faculty_publications", {
            "Authors": "Authors VARCHAR(500) NULL",
            "BookTitle": "BookTitle VARCHAR(200) NULL",
            "Editors": "Editors VARCHAR(300) NULL",
            "PublicationDate": "PublicationDate VARCHAR(20) NULL",
            "DOI": "DOI VARCHAR(255) NULL",
            "VolumePages": "VolumePages VARCHAR(120) NULL",
            "PublicationURL": "PublicationURL VARCHAR(500) NULL",
            "Keywords": "Keywords VARCHAR(500) NULL",
            "Abstract": "Abstract TEXT NULL",
            "ResearchArea": "ResearchArea VARCHAR(200) NULL",
            "FundingAgency": "FundingAgency VARCHAR(200) NULL",
            "GrantReference": "GrantReference VARCHAR(120) NULL",
            "ProjectStatus": "ProjectStatus VARCHAR(45) NULL",
            "Collaborators": "Collaborators VARCHAR(500) NULL",
            "GrantAmount": "GrantAmount VARCHAR(45) NULL",
        })
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_health_profiles (
                FacultyID VARCHAR(45) NOT NULL,
                BloodGroup VARCHAR(45) NULL,
                MedicalHistory VARCHAR(500) NULL,
                Allergies VARCHAR(300) NULL,
                ChronicConditions VARCHAR(300) NULL,
                DoctorName VARCHAR(120) NULL,
                DoctorPhone VARCHAR(45) NULL,
                LastCheckupDate VARCHAR(20) NULL,
                EmergencyMedications VARCHAR(300) NULL,
                GeneralNotes VARCHAR(500) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_family_nominees (
                FacultyID VARCHAR(45) NOT NULL,
                SpouseName VARCHAR(120) NULL,
                FatherName VARCHAR(120) NULL,
                MotherName VARCHAR(120) NULL,
                NomineeName VARCHAR(120) NULL,
                NomineeRelation VARCHAR(60) NULL,
                NomineeMobile VARCHAR(45) NULL,
                Dependents VARCHAR(300) NULL,
                InsuranceNo VARCHAR(80) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_service_certificates (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                CertificateType VARCHAR(80) NOT NULL,
                AcademicYear VARCHAR(20) NULL,
                IssuedTo VARCHAR(120) NULL,
                Purpose VARCHAR(250) NULL,
                Conduct VARCHAR(120) NULL,
                Remarks VARCHAR(300) NULL,
                IssuedOn VARCHAR(20) NULL,
                CreatedBy VARCHAR(60) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_faculty_service_certificates_faculty (FacultyID),
                KEY idx_faculty_service_certificates_issued (IssuedOn)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_document_vault (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                DocumentType VARCHAR(45) NOT NULL,
                Title VARCHAR(180) NULL,
                FileName VARCHAR(255) NOT NULL,
                MimeType VARCHAR(120) NULL,
                FileSize BIGINT NULL,
                IssueDate VARCHAR(20) NULL,
                ExpiryDate VARCHAR(20) NULL,
                RenewalReminderDate VARCHAR(20) NULL,
                Remarks VARCHAR(300) NULL,
                UploadedBy VARCHAR(60) NULL,
                UploadedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                ActualFile LONGBLOB NULL,
                PRIMARY KEY (id),
                KEY idx_faculty_document_vault_faculty (FacultyID),
                KEY idx_faculty_document_vault_type (DocumentType),
                KEY idx_faculty_document_vault_expiry (ExpiryDate)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute("""CREATE TABLE IF NOT EXISTS faculty_document_policy (
            id INT PRIMARY KEY, RulesJSON LONGTEXT NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS faculty_document_versions (
            id INT AUTO_INCREMENT PRIMARY KEY, DocumentID INT NOT NULL,
            FileName VARCHAR(255), MimeType VARCHAR(120), ActualFile LONGBLOB,
            ReplacedBy VARCHAR(60), ReplacedOn TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            KEY idx_vault_version_document (DocumentID)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        database._ensure_columns(cursor, "faculty_document_vault", {
            "VerificationStatus": "VerificationStatus VARCHAR(30) NOT NULL DEFAULT 'Pending'",
            "VerifiedBy": "VerifiedBy VARCHAR(60) NULL",
            "UpdatedOn": "UpdatedOn VARCHAR(30) NULL",
            "HistoryJSON": "HistoryJSON LONGTEXT NULL",
        })
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_salary_slips (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                SalaryMonth VARCHAR(7) NOT NULL,
                BasicPay DOUBLE NOT NULL DEFAULT 0,
                TotalAdditions DOUBLE NOT NULL DEFAULT 0,
                TotalDeductions DOUBLE NOT NULL DEFAULT 0,
                TotalIncrements DOUBLE NOT NULL DEFAULT 0,
                GrossPay DOUBLE NOT NULL DEFAULT 0,
                NetPay DOUBLE NOT NULL DEFAULT 0,
                Remarks VARCHAR(250) NULL,
                BreakdownJSON LONGTEXT NULL,
                PayrollStatus VARCHAR(30) NOT NULL DEFAULT 'Draft',
                PaymentMode VARCHAR(45) NULL,
                PaymentReference VARCHAR(80) NULL,
                PaidOn VARCHAR(20) NULL,
                HoldReason VARCHAR(250) NULL,
                IsLocked TINYINT(1) NOT NULL DEFAULT 0,
                ApprovedBy VARCHAR(60) NULL,
                ApprovedOn DATETIME NULL,
                PaidBy VARCHAR(60) NULL,
                UpdatedBy VARCHAR(60) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                GeneratedBy VARCHAR(60) NULL,
                GeneratedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_salary_month (FacultyID, SalaryMonth)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        database._ensure_columns(cursor, "faculty_salary_slips", {
            "PayrollStatus": "PayrollStatus VARCHAR(30) NOT NULL DEFAULT 'Draft'",
            "PaymentMode": "PaymentMode VARCHAR(45) NULL",
            "PaymentReference": "PaymentReference VARCHAR(80) NULL",
            "PaidOn": "PaidOn VARCHAR(20) NULL",
            "HoldReason": "HoldReason VARCHAR(250) NULL",
            "IsLocked": "IsLocked TINYINT(1) NOT NULL DEFAULT 0",
            "ApprovedBy": "ApprovedBy VARCHAR(60) NULL",
            "ApprovedOn": "ApprovedOn DATETIME NULL",
            "PaidBy": "PaidBy VARCHAR(60) NULL",
            "UpdatedBy": "UpdatedBy VARCHAR(60) NULL",
            "UpdatedOn": "UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
        })
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_late_register (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                OnDate VARCHAR(20) NOT NULL,
                FirstPunch VARCHAR(20) NULL,
                LastPunch VARCHAR(20) NULL,
                GraceTime VARCHAR(10) NOT NULL DEFAULT '09:15',
                LateMinutes INT NOT NULL DEFAULT 0,
                Severity VARCHAR(20) NOT NULL DEFAULT 'On Time',
                Notes VARCHAR(250) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_late_day (FacultyID, OnDate)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_attendance_periods (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                OnDate VARCHAR(20) NOT NULL,
                PeriodNo INT NOT NULL,
                Status VARCHAR(45) NOT NULL DEFAULT 'Present',
                Remarks VARCHAR(300) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_attendance_period (FacultyID, OnDate, PeriodNo),
                KEY idx_faculty_attendance_period_date (OnDate),
                KEY idx_faculty_attendance_period_faculty (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_monthly_attendance (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                AcademicYear VARCHAR(20) NOT NULL DEFAULT '',
                MonthKey VARCHAR(7) NOT NULL,
                WorkingDays DOUBLE NOT NULL DEFAULT 0,
                PresentDays DOUBLE NOT NULL DEFAULT 0,
                Remarks VARCHAR(250) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_monthly_attendance (FacultyID, AcademicYear, MonthKey),
                KEY idx_faculty_monthly_year_month (AcademicYear, MonthKey),
                KEY idx_faculty_monthly_faculty (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_hrm_tasks (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NULL,
                TaskType VARCHAR(45) NOT NULL DEFAULT 'General',
                TaskTitle VARCHAR(180) NOT NULL,
                OwnerName VARCHAR(120) NULL,
                DueDate VARCHAR(20) NULL,
                Priority VARCHAR(20) NOT NULL DEFAULT 'Normal',
                Status VARCHAR(30) NOT NULL DEFAULT 'Open',
                Source VARCHAR(60) NULL DEFAULT 'Manual',
                Notes VARCHAR(500) NULL,
                CreatedBy VARCHAR(60) NULL,
                CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_faculty_hrm_tasks_faculty (FacultyID),
                KEY idx_faculty_hrm_tasks_status (Status, DueDate),
                KEY idx_faculty_hrm_tasks_type (TaskType)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        database._ensure_columns(cursor, "faculty_hrm_tasks", {
            "PerformancePlanJSON": "`PerformancePlanJSON` MEDIUMTEXT CHARACTER SET utf8mb4 NULL"
        })
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_hr_policies (
                FacultyID VARCHAR(45) NOT NULL,
                UseDefault TINYINT(1) NOT NULL DEFAULT 1,
                EffectiveFrom VARCHAR(20) NULL,
                BasicPay DOUBLE NOT NULL DEFAULT 0,
                HRA DOUBLE NOT NULL DEFAULT 0,
                TA DOUBLE NOT NULL DEFAULT 0,
                DA DOUBLE NOT NULL DEFAULT 0,
                OtherAllowance DOUBLE NOT NULL DEFAULT 0,
                LOPPerDay DOUBLE NOT NULL DEFAULT 0,
                ExtraHourRate DOUBLE NOT NULL DEFAULT 0,
                ReplacementClassRate DOUBLE NOT NULL DEFAULT 0,
                CLTotal DOUBLE NOT NULL DEFAULT 12,
                SLTotal DOUBLE NOT NULL DEFAULT 12,
                ELTotal DOUBLE NOT NULL DEFAULT 15,
                SpecialLeaveTotal DOUBLE NOT NULL DEFAULT 0,
                LeaveCarryForward TINYINT(1) NOT NULL DEFAULT 0,
                OpeningLeaveBalance DOUBLE NOT NULL DEFAULT 0,
                ShiftStart VARCHAR(10) NOT NULL DEFAULT '09:00',
                ShiftEnd VARCHAR(10) NOT NULL DEFAULT '16:00',
                GraceMinutes INT NOT NULL DEFAULT 15,
                LateAllowedPerMonth INT NOT NULL DEFAULT 3,
                FullDayHours DOUBLE NOT NULL DEFAULT 7.5,
                HalfDayHours DOUBLE NOT NULL DEFAULT 4,
                MissingPunchRule VARCHAR(45) NOT NULL DEFAULT 'Needs Review',
                LateDeductionRule VARCHAR(60) NOT NULL DEFAULT 'Warn after limit',
                Remarks VARCHAR(500) NULL,
                UpdatedBy VARCHAR(60) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_salary_components (
                id INT NOT NULL AUTO_INCREMENT,
                ComponentName VARCHAR(80) NOT NULL,
                ComponentType VARCHAR(30) NOT NULL DEFAULT 'earning',
                CalculationType VARCHAR(30) NOT NULL DEFAULT 'Fixed',
                DefaultValue DOUBLE NOT NULL DEFAULT 0,
                Active TINYINT(1) NOT NULL DEFAULT 1,
                Taxable TINYINT(1) NOT NULL DEFAULT 1,
                Description VARCHAR(250) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_salary_component (ComponentName)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        for component_name, component_type, calculation_type, default_value, taxable, description in (
            ("Basic Pay", "earning", "Fixed", 0, 1, "Monthly basic salary."),
            ("HRA", "earning", "Percent of Basic", 0, 1, "House rent allowance."),
            ("TA", "earning", "Fixed", 0, 1, "Travel allowance."),
            ("DA", "earning", "Percent of Basic", 0, 1, "Dearness allowance."),
            ("Other Allowance", "earning", "Fixed", 0, 1, "Any other recurring allowance."),
            ("LOP Deduction", "deduction", "Formula", 0, 0, "Loss of pay deduction."),
            ("Late Deduction", "deduction", "Formula", 0, 0, "Late coming deduction."),
        ):
            cursor.execute(
                """
                INSERT INTO faculty_salary_components
                    (ComponentName, ComponentType, CalculationType, DefaultValue, Active, Taxable, Description)
                VALUES (%s, %s, %s, %s, 1, %s, %s)
                ON DUPLICATE KEY UPDATE ComponentName = VALUES(ComponentName)
                """,
                (component_name, component_type, calculation_type, default_value, taxable, description),
            )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS faculty_salary_formulas (
                id INT NOT NULL AUTO_INCREMENT,
                FormulaName VARCHAR(80) NOT NULL,
                FormulaKey VARCHAR(80) NOT NULL,
                FormulaText VARCHAR(500) NOT NULL,
                AppliesTo VARCHAR(120) NOT NULL DEFAULT 'All Faculty',
                Active TINYINT(1) NOT NULL DEFAULT 1,
                Description VARCHAR(250) NULL,
                UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_faculty_salary_formula_key (FormulaKey)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        for formula_name, formula_key, formula_text, description in (
            ("Gross Salary", "gross_salary", "Basic + HRA + TA + DA + Other Allowance + Manual Additions + Increments", "Total monthly earnings before deductions."),
            ("LOP Deduction", "lop_deduction", "LOP Days x LOP Per Day", "Loss of pay deduction formula."),
            ("Late Deduction", "late_deduction", "Apply faculty late rule after allowed late count", "Late coming deduction rule."),
            ("Net Salary", "net_salary", "Gross Salary - Manual Deductions - LOP Deduction - Late Deduction", "Final payable salary."),
        ):
            cursor.execute(
                """
                INSERT INTO faculty_salary_formulas
                    (FormulaName, FormulaKey, FormulaText, AppliesTo, Active, Description)
                VALUES (%s, %s, %s, 'All Faculty', 1, %s)
                ON DUPLICATE KEY UPDATE FormulaKey = VALUES(FormulaKey)
                """,
                (formula_name, formula_key, formula_text, description),
            )
        from faculty_leave_migrations import provision_leave_workflows
        provision_leave_workflows(cursor)
        from faculty_attendance_migrations import provision_attendance
        provision_attendance(cursor)
        conn.commit()
    finally:
        cursor.close()


def get_next_id(cursor, table_name: str, column_name: str = "ID") -> int:
    cursor.execute(f"SELECT MAX(`{column_name}`) AS max_id FROM `{table_name}`")
    row = cursor.fetchone() or {}
    if isinstance(row, dict):
        return int(row.get("max_id") or 0) + 1
    return int(row[0] or 0) + 1


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


def _table_exists(cursor, table_name: str) -> bool:
    cursor.execute("SHOW TABLES LIKE %s", (table_name,))
    return _fetchone_and_drain(cursor) is not None


def ensure_deleted_faculty_archive_table(cursor) -> None:
    cursor.execute(
        f"""
        CREATE TABLE IF NOT EXISTS `{FACULTY_ARCHIVE_TABLE}` (
            Archive_ID BIGINT NOT NULL AUTO_INCREMENT,
            FacultyID VARCHAR(100) NOT NULL,
            FacultyName VARCHAR(255) NULL,
            Deleted_At TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Restored_At TIMESTAMP NULL DEFAULT NULL,
            Is_Restored TINYINT(1) NOT NULL DEFAULT 0,
            Payload_JSON LONGTEXT NOT NULL,
            PRIMARY KEY (Archive_ID),
            KEY idx_deleted_faculty_archive_faculty (FacultyID),
            KEY idx_deleted_faculty_archive_restored (Is_Restored, Deleted_At)
        )
        """
    )


def ensure_faculty_status_history_table(cursor) -> None:
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS faculty_status_history (
            id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            FacultyID VARCHAR(45) NOT NULL,
            PreviousActive TINYINT(1) NOT NULL,
            NextActive TINYINT(1) NOT NULL,
            Reason VARCHAR(300) NOT NULL,
            ChangedBy VARCHAR(100) NOT NULL,
            ChangedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_faculty_status_history (FacultyID, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """)


def record_faculty_status_change(cursor, faculty_id, previous, active, reason, user):
    cursor.execute("""
        INSERT INTO faculty_status_history
            (FacultyID, PreviousActive, NextActive, Reason, ChangedBy)
        VALUES (%s, %s, %s, %s, %s)
    """, (faculty_id, int(previous), int(active), reason, user.get("username") or "system"))


def _json_safe_value(value):
    if isinstance(value, bytes):
        return {
            "__type__": "bytes",
            "base64": base64.b64encode(value).decode("ascii"),
        }
    return value


def _json_restore_value(value):
    if isinstance(value, dict) and value.get("__type__") == "bytes":
        return base64.b64decode(value.get("base64", ""))
    return value


def _faculty_related_tables(cursor) -> list[dict[str, str]]:
    placeholders = ", ".join(["%s"] * len(FACULTY_ID_COLUMN_ALIASES))
    cursor.execute(
        f"""
        SELECT TABLE_NAME, COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(COLUMN_NAME) IN ({placeholders})
        ORDER BY TABLE_NAME, COLUMN_NAME
        """,
        tuple(FACULTY_ID_COLUMN_ALIASES),
    )
    tables: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for row in cursor.fetchall() or []:
        table_name = row.get("TABLE_NAME")
        column_name = row.get("COLUMN_NAME")
        if not table_name or not column_name:
            continue
        key = (str(table_name).lower(), str(column_name).lower())
        if key in seen or str(table_name).lower() == FACULTY_ARCHIVE_TABLE.lower():
            continue
        seen.add(key)
        tables.append({"table_name": table_name, "id_column": column_name})
    return tables


def _fetch_faculty_rows(cursor, table_name: str, id_column: str, faculty_id: str) -> list[dict]:
    if not _table_exists(cursor, table_name):
        return []
    cursor.execute(f"SELECT * FROM `{table_name}` WHERE `{id_column}` = %s", (faculty_id,))
    return [
        {key: _json_safe_value(value) for key, value in row.items()}
        for row in (cursor.fetchall() or [])
    ]


def _insert_archived_row(cursor, table_name: str, row: dict) -> None:
    if not row or not _table_exists(cursor, table_name):
        return
    columns = list(row.keys())
    column_sql = ", ".join(f"`{column}`" for column in columns)
    placeholders = ", ".join(["%s"] * len(columns))
    values = tuple(_json_restore_value(row[column]) for column in columns)
    cursor.execute(
        f"INSERT INTO `{table_name}` ({column_sql}) VALUES ({placeholders})",
        values,
    )


def _faculty_timetable_teacher_ids(cursor, faculty_id: str) -> list[str]:
    if not _table_exists(cursor, "timetable2_teachers"):
        return []
    cursor.execute(
        """
        SELECT client_id
        FROM timetable2_teachers
        WHERE faculty_ref_id = %s OR client_id = %s
        """,
        (faculty_id, faculty_id),
    )
    return sorted(
        {
            str(row.get("client_id") or "").strip()
            for row in (cursor.fetchall() or [])
            if str(row.get("client_id") or "").strip()
        }
    )


def _fetch_rows_for_values(cursor, table_name: str, id_column: str, values: list[str]) -> list[dict]:
    if not values or not _table_exists(cursor, table_name):
        return []
    placeholders = ", ".join(["%s"] * len(values))
    cursor.execute(
        f"SELECT * FROM `{table_name}` WHERE `{id_column}` IN ({placeholders})",
        tuple(values),
    )
    return [
        {key: _json_safe_value(value) for key, value in row.items()}
        for row in (cursor.fetchall() or [])
    ]


def _build_faculty_archive_payload(cursor, faculty_id: str) -> dict:
    payload = {"tables": {}}
    for table_meta in _faculty_related_tables(cursor):
        table_name = table_meta["table_name"]
        id_column = table_meta["id_column"]
        rows = _fetch_faculty_rows(cursor, table_name, id_column, faculty_id)
        if rows:
            payload["tables"][table_name] = {"id_column": id_column, "rows": rows}
    teacher_ids = _faculty_timetable_teacher_ids(cursor, faculty_id)
    for table_name, id_column in FACULTY_TIMETABLE_TABLES:
        rows = _fetch_rows_for_values(cursor, table_name, id_column, teacher_ids)
        if rows:
            payload["tables"][table_name] = {"id_column": id_column, "rows": rows}
    return payload


def _delete_faculty_related_rows(cursor, faculty_id: str) -> list[str]:
    deleted_tables: list[str] = []
    teacher_ids = _faculty_timetable_teacher_ids(cursor, faculty_id)
    for table_name, id_column in reversed(FACULTY_TIMETABLE_TABLES):
        if not teacher_ids or not _table_exists(cursor, table_name):
            continue
        placeholders = ", ".join(["%s"] * len(teacher_ids))
        cursor.execute(
            f"DELETE FROM `{table_name}` WHERE `{id_column}` IN ({placeholders})",
            tuple(teacher_ids),
        )
        if cursor.rowcount:
            deleted_tables.append(table_name)
    tables = sorted(
        _faculty_related_tables(cursor),
        key=lambda item: 1 if str(item["table_name"]).lower() == "faculty" else 0,
    )
    for table_meta in tables:
        table_name = table_meta["table_name"]
        id_column = table_meta["id_column"]
        if str(table_name).lower() == FACULTY_ARCHIVE_TABLE.lower() or not _table_exists(cursor, table_name):
            continue
        cursor.execute(f"DELETE FROM `{table_name}` WHERE `{id_column}` = %s", (faculty_id,))
        if cursor.rowcount:
            deleted_tables.append(table_name)
    return sorted(set(deleted_tables))


def get_current_academic_year(cursor) -> str:
    for table_name in ("academicyear", "academicyears"):
        try:
            cursor.execute(f"SELECT * FROM {table_name} LIMIT 1")
            row = cursor.fetchone()
            try:
                cursor.fetchall()
            except Exception:
                pass
            if not row:
                continue
            if isinstance(row, dict):
                return str(next(iter(row.values())) or "")
            return str(row[0] or "")
        except Exception:
            continue
    return ""


def parse_time_value(raw_value: str) -> Optional[time]:
    return parse_time(raw_value)


def normalize_status(value: str, allowed_values: list[str], label: str) -> str:
    candidate = (value or "").strip()
    if candidate not in allowed_values:
        raise HTTPException(status_code=400, detail=f"Invalid {label}. Allowed: {', '.join(allowed_values)}")
    return candidate


def validate_optional_phone(value: Optional[str], label: str) -> None:
    if not value:
        return
    digits = re.sub(r"\D", "", str(value))
    if len(digits) < 7 or len(digits) > 15:
        raise HTTPException(status_code=400, detail=f"{label} must be a valid phone number.")


def validate_not_future_date(value: Optional[str], label: str) -> None:
    if not value:
        return
    parsed = parse_date(str(value))
    if parsed and parsed > date.today():
        raise HTTPException(status_code=400, detail=f"{label} cannot be in the future.")


def status_present_equivalent(status: str) -> float:
    if status in ("Present", "On Duty", "Work From Home"):
        return 1.0
    if status == "Half Day":
        return 0.5
    return 0.0


def derive_day_status_from_periods(period_statuses: list[str]) -> str:
    statuses = [status for status in period_statuses if status]
    if not statuses:
        return "Present"
    if all(status == "On Leave" for status in statuses):
        return "On Leave"
    if all(status == "Holiday" for status in statuses):
        return "Holiday"
    if all(status in ("Absent", "Loss Of Pay") for status in statuses):
        return "Absent"
    present_value = sum(status_present_equivalent(status) for status in statuses)
    if present_value <= 0:
        return "Absent"
    if present_value >= len(statuses):
        return "Present"
    return "Half Day"


def build_academic_months(academic_year: str, start_month: int) -> list[dict]:
    start_month = min(max(int(start_month or 6), 1), 12)
    today = date.today()
    year_text = (academic_year or "").strip()
    try:
        start_year = int(year_text.split("-")[0])
    except Exception:
        start_year = today.year if today.month >= start_month else today.year - 1
        year_text = f"{start_year}-{start_year + 1}"

    short_names = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    months = []
    for offset in range(12):
        month_number = ((start_month - 1 + offset) % 12) + 1
        year = start_year if month_number >= start_month else start_year + 1
        month_key = f"{year}-{month_number:02d}"
        months.append(
            {
                "key": month_key,
                "column": calendar.month_name[month_number],
                "label": f"{short_names[month_number]} {year}",
                "year": year,
                "month": month_number,
                "max_days": calendar.monthrange(year, month_number)[1],
            }
        )
    return months


def normalize_day_value(value, max_days: int) -> float:
    try:
        number = float(value or 0)
    except Exception:
        number = 0.0
    return min(max(number, 0.0), float(max_days))


def compute_total_days(from_date: str, to_date: str, session_mode: str) -> float:
    start = parse_date(from_date)
    end = parse_date(to_date)
    if not start or not end:
        raise HTTPException(status_code=400, detail="Use valid dates in YYYY-MM-DD or DD-MM-YYYY format.")
    if end < start:
        raise HTTPException(status_code=400, detail="To date cannot be before from date.")
    days = float((end - start).days + 1)
    if session_mode == "Half Day":
        return 0.5 if days <= 1 else max(0.5, days - 0.5)
    return days


def get_leave_type_configs(cursor, active_only: bool = False) -> list[dict]:
    where_sql = "WHERE Active = 1" if active_only else ""
    cursor.execute(
        f"""
        SELECT id, LeaveType, DefaultDays, IsPaid, CarryForward, RequiresApproval, Active, Description, UpdatedOn
        FROM faculty_leave_types
        {where_sql}
        ORDER BY Active DESC, LeaveType
        """
    )
    rows = cursor.fetchall() or []
    if rows:
        return rows
    return [
        {
            "LeaveType": item,
            "DefaultDays": 0,
            "IsPaid": 1,
            "CarryForward": 0,
            "RequiresApproval": 1,
            "Active": 1,
            "Description": None,
        }
        for item in LEAVE_TYPES
    ]


def get_active_leave_type_names(cursor) -> list[str]:
    names = [row.get("LeaveType") for row in get_leave_type_configs(cursor, active_only=True) if row.get("LeaveType")]
    return names or LEAVE_TYPES


def get_leave_consumed(cursor, faculty_id: str, first=None, last=None) -> dict[str, float]:
    if first is not None and last is not None:
        cursor.execute("SELECT LeaveType, FromDate, ToDate, SessionMode FROM faculty_leave_applications WHERE FacultyID=%s AND Status='Approved' AND FromDate <= %s AND ToDate >= %s", (faculty_id,last,first))
        totals = {}
        for row in cursor.fetchall():
            key = row['LeaveType']; totals[key] = totals.get(key,0) + leave_days_in_range(row, first, last)
        return totals

    cursor.execute(
        """
        SELECT LeaveType, COALESCE(SUM(TotalDays), 0) AS total_days
        FROM faculty_leave_applications
        WHERE FacultyID = %s AND Status = 'Approved'
        GROUP BY LeaveType
        """,
        (faculty_id,),
    )
    consumed: dict[str, float] = {}
    for row in cursor.fetchall():
        leave_type = row.get("LeaveType")
        if leave_type:
            consumed[leave_type] = float(row.get("total_days") or 0)
    return consumed


def get_month_date_range(salary_month: str) -> tuple[date, date]:
    try:
        year_text, month_text = str(salary_month or "").split("-", 1)
        year = int(year_text)
        month = int(month_text)
        last_day = calendar.monthrange(year, month)[1]
        return date(year, month, 1), date(year, month, last_day)
    except Exception:
        raise HTTPException(status_code=400, detail="Salary month must be in YYYY-MM format.")


def get_approved_leave_days_for_month(cursor, faculty_id: str, salary_month: str) -> dict[str, float]:
    month_start, month_end = get_month_date_range(salary_month)
    cursor.execute(
        """
        SELECT a.LeaveType,a.FromDate,a.ToDate,a.TotalDays,a.SessionMode,s.DaysJSON
        FROM faculty_leave_applications a LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
        WHERE a.FacultyID=%s AND a.Status='Approved'
        """,
        (faculty_id,),
    )
    leave_days: dict[str, float] = {}
    for row in cursor.fetchall():
        leave_type = row.get("LeaveType") or "Leave"
        start = parse_date(str(row.get("FromDate") or ""))
        end = parse_date(str(row.get("ToDate") or ""))
        if not start or not end or end < month_start or start > month_end:
            continue
        payable_days = leave_days_in_range(row,month_start,month_end)
        leave_days[leave_type] = round(float(leave_days.get(leave_type) or 0) + payable_days,2)
    return leave_days


def build_leave_payroll_summary(cursor, faculty_id: str, salary_month: str, basic_pay: float = 0) -> dict:
    month_start, month_end = get_month_date_range(salary_month)
    month_days = float((month_end - month_start).days + 1)
    leave_days = get_approved_leave_days_for_month(cursor, faculty_id, salary_month)
    from faculty_leave_service import month_classification
    classified=month_classification(cursor,faculty_id,salary_month)
    lop_days=classified['unpaid']
    per_day_basic = round(float(basic_pay or 0) / month_days, 2) if month_days else 0
    lop_deduction = round(per_day_basic * lop_days, 2)
    paid_leave_days=round(classified['paid'],2)
    return {
        "salary_month": salary_month,
        "month_days": month_days,
        "leave_days": leave_days,
        "paid_leave_days": paid_leave_days,
        "lop_days": lop_days,
        "per_day_basic": per_day_basic,
        "lop_deduction": lop_deduction,
    }


def get_faculty_leave_allotments(cursor, academic_year: str = "") -> dict[str, dict[str, float]]:
    cursor.execute(
        """
        SELECT FacultyID, LeaveType, COALESCE(SUM(AllottedDays), 0) AS AllottedDays
        FROM faculty_leave_allotments
        WHERE COALESCE(AcademicYear, '') = %s
        GROUP BY FacultyID, LeaveType
        """,
        (academic_year or "",),
    )
    allotments: dict[str, dict[str, float]] = {}
    for row in cursor.fetchall() or []:
        faculty_id = row.get("FacultyID")
        leave_type = row.get("LeaveType")
        if faculty_id and leave_type:
            allotments.setdefault(faculty_id, {})[leave_type] = float(row.get("AllottedDays") or 0)
    return allotments


def split_subject_text(raw_value: Optional[str]) -> list[str]:
    if not raw_value:
        return []
    normalized = str(raw_value).replace(";", ",").replace("|", ",").replace("/", ",")
    return [part.strip() for part in normalized.split(",") if part.strip()]


def build_faculty_document_rows(cursor, faculty_id: Optional[str] = None, library: Optional[dict] = None) -> list[dict]:
    params: list = []
    where_sql = ""
    if faculty_id:
        where_sql = "WHERE d.FacultyID = %s"
        params.append(faculty_id)
    order_sql = "d.UploadedOn DESC, d.id DESC"
    limit_sql = ""
    count_sql = ""
    if library is not None:
        conditions = ["d.FacultyID = %s"] if faculty_id else []
        for field, column in (("type", "d.DocumentType"), ("department", "f.department"), ("designation", "f.Designation"), ("verification", "d.VerificationStatus")):
            if library.get(field):
                conditions.append(f"{column} = %s")
                params.append(library[field])
        if library.get("search"):
            conditions.append("CONCAT_WS(' ',d.id,CONCAT('FCERT-',LPAD(d.id,5,'0')),d.FacultyID,f.Faculty_Name,f.Last_Name,d.Title,d.DocumentType,d.FileName,d.Remarks,d.UploadedBy) LIKE %s")
            params.append("%" + library["search"] + "%")
        for field, column, operator in (("from_date", "d.UploadedOn", ">="), ("to_date", "DATE(d.UploadedOn)", "<="), ("issue_from", "d.IssueDate", ">="), ("expiry_to", "d.ExpiryDate", "<=")):
            if library.get(field):
                conditions.append(f"{column} {operator} %s")
                params.append(library[field])
        today = date.today()
        for mode in (library.get("tab"), library.get("status"), library.get("insight")):
            if mode == "verified":
                conditions.append("d.VerificationStatus='Verified'")
            elif mode == "pending":
                conditions.append("d.VerificationStatus='Pending'")
            elif mode == "expired":
                conditions.append("d.ExpiryDate < %s AND d.ExpiryDate <> ''")
                params.append(today.isoformat())
            elif mode in {"attention", "30", "60", "90"}:
                conditions.append("d.ExpiryDate >= %s AND d.ExpiryDate <= %s")
                params.extend((today.isoformat(), (today + timedelta(days=int(mode) if mode.isdigit() else 90)).isoformat()))
            elif mode == "active":
                conditions.append("(d.ExpiryDate IS NULL OR d.ExpiryDate = '' OR d.ExpiryDate > %s)")
                params.append((today + timedelta(days=90)).isoformat())
            elif mode == "duplicates":
                conditions.append("EXISTS (SELECT 1 FROM faculty_document_vault other WHERE other.id<>d.id AND other.FacultyID=d.FacultyID AND other.FileName=d.FileName AND other.FileSize=d.FileSize)")
        where_sql = "WHERE " + " AND ".join(conditions) if conditions else ""
        order_sql = {"uploaded_asc":"d.UploadedOn ASC,d.id ASC", "expiry_asc":"COALESCE(NULLIF(d.ExpiryDate,''),'9999-12-31') ASC,d.id ASC", "faculty_asc":"FacultyName ASC,d.id ASC", "type_asc":"d.DocumentType ASC,d.id ASC"}.get(library.get("sort"), order_sql)
        count_sql = ", COUNT(*) OVER() AS FilteredTotal"
        limit_sql = "LIMIT %s OFFSET %s"
        params.extend((library["page_size"], (library["page"] - 1) * library["page_size"]))
    cursor.execute(
        f"""
        SELECT
            d.id,
            d.FacultyID,
            CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
            f.department,
            f.Designation,
            d.DocumentType,
            d.Title,
            d.FileName,
            d.MimeType,
            d.FileSize,
            d.IssueDate,
            d.ExpiryDate,
            d.RenewalReminderDate,
            d.Remarks,
            d.UploadedBy,
            d.UploadedOn, d.VerificationStatus, d.VerifiedBy, d.UpdatedOn
            {count_sql}
        FROM faculty_document_vault d
        LEFT JOIN faculty f ON f.Facultyid = d.FacultyID
        {where_sql}
        ORDER BY {order_sql}
        {limit_sql}
        """,
        tuple(params),
    )
    rows = cursor.fetchall()
    today_value = date.today()
    for row in rows:
        expiry = parse_date(str(row.get("ExpiryDate") or ""))
        reminder = parse_date(str(row.get("RenewalReminderDate") or ""))
        row["is_expired"] = bool(expiry and expiry < today_value)
        row["needs_attention"] = bool(
            row["is_expired"]
            or (reminder and reminder <= today_value)
            or (expiry and expiry <= today_value + timedelta(days=30))
        )
    return rows


def _json_default(value):
    if isinstance(value, (datetime, date, time)):
        return value.isoformat(sep=" ") if isinstance(value, datetime) else value.isoformat()
    return str(value)


def _safe_backup_name(value: str, fallback: str = "document") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "-", str(value or "").strip()).strip(".-")
    return cleaned[:120] or fallback


def _faculty_certificate_id(document_id: int | str) -> str:
    return f"FCERT-{str(document_id or '').zfill(5)}"


def _backup_manifest_row(row: dict, backup_path: str) -> dict:
    return {
        "certificate_id": _faculty_certificate_id(row.get("id")),
        "original_db_id": row.get("id"),
        "faculty_id": row.get("FacultyID"),
        "faculty_name": row.get("FacultyName"),
        "department": row.get("department"),
        "designation": row.get("Designation"),
        "document_type": row.get("DocumentType"),
        "title": row.get("Title"),
        "file_name": row.get("FileName"),
        "mime_type": row.get("MimeType") or "application/octet-stream",
        "file_size": row.get("FileSize") or 0,
        "issue_date": row.get("IssueDate"),
        "expiry_date": row.get("ExpiryDate"),
        "renewal_reminder_date": row.get("RenewalReminderDate"),
        "remarks": row.get("Remarks"),
        "uploaded_by": row.get("UploadedBy"),
        "uploaded_on": row.get("UploadedOn"),
        "verification_status": row.get("VerificationStatus") or "Pending",
        "verified_by": row.get("VerifiedBy"),
        "updated_on": row.get("UpdatedOn"),
        "history": json.loads(row.get("HistoryJSON") or "[]"),
        "backup_path": backup_path,
    }


def build_faculty_timetable_rows(cursor, class_teacher_roles: list[dict], academic_year: str) -> list[dict]:
    if not class_teacher_roles:
        return []
    courses = sorted({row.get("course") for row in class_teacher_roles if row.get("course")})
    if not courses:
        return []
    try:
        placeholders = ", ".join(["%s"] * len(courses))
        query = f"""
            SELECT Course, Section, Day, Period, Subject, Semester, AcademicYear
            FROM academiccalenderschedule
            WHERE Course IN ({placeholders})
        """
        params: list = list(courses)
        if academic_year:
            query += " AND (AcademicYear = %s OR AcademicYear IS NULL OR AcademicYear = '')"
            params.append(academic_year)
        query += " ORDER BY Course, Section, Day, Period"
        cursor.execute(query, tuple(params))
        role_pairs = {(row.get("course"), row.get("section")) for row in class_teacher_roles}
        return [
            {
                "course": row.get("Course"),
                "section": row.get("Section"),
                "day": row.get("Day"),
                "period": row.get("Period"),
                "subject": row.get("Subject"),
                "semester": row.get("Semester"),
                "academic_year": row.get("AcademicYear"),
            }
            for row in cursor.fetchall()
            if (row.get("Course"), row.get("Section")) in role_pairs
        ]
    except Exception:
        return []


def build_faculty_profile_360(cursor, faculty_id: str) -> dict:
    profile = get_faculty_profile(cursor, faculty_id)
    academic_year = get_current_academic_year(cursor)

    cursor.execute(
        """
        SELECT Course, Section
        FROM courseheads
        WHERE Faculty_ID = %s
        ORDER BY Course, Section
        """,
        (faculty_id,),
    )
    class_teacher_roles = [
        {"course": row.get("Course"), "section": row.get("Section")}
        for row in cursor.fetchall()
        if row.get("Course")
    ]

    subjects: set[str] = set()
    for key in ("primary_subject", "secondary_subject", "subject_specialization"):
        for subject in split_subject_text(profile.get(key)):
            subjects.add(subject)
    try:
        cursor.execute(
            """
            SELECT DISTINCT SubjectTitle
            FROM faculty_performance
            WHERE FacultyID = %s AND SubjectTitle IS NOT NULL AND SubjectTitle <> ''
            ORDER BY SubjectTitle
            """,
            (faculty_id,),
        )
        for row in cursor.fetchall():
            if row.get("SubjectTitle"):
                subjects.add(str(row.get("SubjectTitle")).strip())
    except Exception:
        pass

    attendance_month = date.today().strftime("%Y-%m")
    cursor.execute(
        """
        SELECT FacultyID, OnDate, `Leave`
        FROM facultyattendance
        WHERE FacultyID = %s AND OnDate LIKE %s
        ORDER BY OnDate DESC
        """,
        (faculty_id, f"{attendance_month}%"),
    )
    attendance_rows = cursor.fetchall()
    working_days = len(attendance_rows)
    present_days = 0.0
    leave_days = 0.0
    for row in attendance_rows:
        status = row.get("Leave") or "Unmarked"
        if status in ("Present", "On Duty", "Work From Home"):
            present_days += 1
        elif status == "Half Day":
            present_days += 0.5
            leave_days += 0.5
        elif status in ("On Leave", "Absent", "Holiday"):
            leave_days += 1
    attendance_percentage = round((present_days / working_days) * 100, 2) if working_days else 0

    cursor.execute(
        """
        SELECT id, LeaveType, FromDate, ToDate, TotalDays, SessionMode, Status, Reason, AppliedOn
        FROM faculty_leave_applications
        WHERE FacultyID = %s
        ORDER BY AppliedOn DESC, id DESC
        LIMIT 8
        """,
        (faculty_id,),
    )
    leave_applications = cursor.fetchall()
    consumed = get_leave_consumed(cursor, faculty_id)
    cursor.execute(
        "SELECT Casual_Leaves, Sick_Leaves, Earned_Leaves FROM faculty_leave_settings WHERE FacultyID = %s LIMIT 1",
        (faculty_id,),
    )
    settings = cursor.fetchone() or {}
    leave_balance = {
        "casual_allotted": int(settings.get("Casual_Leaves") or 0),
        "casual_used": consumed.get("Casual Leave", 0),
        "casual_balance": round(int(settings.get("Casual_Leaves") or 0) - consumed.get("Casual Leave", 0), 2),
        "sick_allotted": int(settings.get("Sick_Leaves") or 0),
        "sick_used": consumed.get("Sick Leave", 0),
        "sick_balance": round(int(settings.get("Sick_Leaves") or 0) - consumed.get("Sick Leave", 0), 2),
        "earned_allotted": int(settings.get("Earned_Leaves") or 0),
        "earned_used": consumed.get("Earned Leave", 0),
        "earned_balance": round(int(settings.get("Earned_Leaves") or 0) - consumed.get("Earned Leave", 0), 2),
    }

    payroll_snapshot = get_faculty_payroll_snapshot(faculty_id, {"role": "admin"})

    cursor.execute("SELECT * FROM facultyappraisalreports WHERE FacultyID = %s LIMIT 1", (faculty_id,))
    appraisal = cursor.fetchone() or {}

    try:
        cursor.execute(
            """
            SELECT Course, Section, Exam, SubjectTitle
            FROM faculty_performance
            WHERE FacultyID = %s
            ORDER BY Exam DESC, Course, Section, SubjectTitle
            LIMIT 24
            """,
            (faculty_id,),
        )
        performance_rows = cursor.fetchall()
    except Exception:
        performance_rows = []

    documents = build_faculty_document_rows(cursor, faculty_id)
    timetable_rows = build_faculty_timetable_rows(cursor, class_teacher_roles, academic_year)

    return {
        "academic_year": academic_year,
        "profile": profile,
        "subjects": sorted(subjects),
        "class_teacher_roles": class_teacher_roles,
        "timetable_rows": timetable_rows,
        "attendance": {
            "month": attendance_month,
            "working_days": working_days,
            "present_days": present_days,
            "leave_days": leave_days,
            "attendance_percentage": attendance_percentage,
            "recent_rows": attendance_rows[:12],
        },
        "leave_balance": leave_balance,
        "leave_applications": leave_applications,
        "payroll": payroll_snapshot,
        "documents": documents,
        "performance": {
            "rows": performance_rows,
            "class_count": len({(row.get("Course"), row.get("Section")) for row in performance_rows}),
            "exam_count": len({row.get("Exam") for row in performance_rows if row.get("Exam")}),
            "subject_count": len({row.get("SubjectTitle") for row in performance_rows if row.get("SubjectTitle")}),
            "appraisal": appraisal,
        },
    }


def sync_late_register(cursor, month: str, grace_time_raw: str | None = None) -> None:
    # Keep the existing materialized register, but derive it from the same
    # effective policy/time evidence as the attendance workspace. The legacy
    # optional grace argument is retained for callers, never used as a policy.
    import faculty_attendance_service as attendance
    first,last = get_month_date_range(month)
    timings = attendance.timing_range(cursor,str(first),str(last),get_faculty_list(cursor))
    for (fid,on_date),timing in timings.items():
        minutes=timing['late_minutes'] or 0
        severity='Needs Review' if timing['late_minutes'] is None else 'Critical' if minutes>=31 else 'Late' if minutes>=11 else 'Grace Breach' if minutes else 'On Time'
        start=datetime.fromisoformat(timing['scheduled_start']) if timing.get('scheduled_start') else None
        grace=(start+timedelta(minutes=timing.get('grace_minutes',0))).strftime('%H:%M') if start else ''
        cursor.execute("""INSERT INTO faculty_late_register(FacultyID,OnDate,FirstPunch,LastPunch,GraceTime,LateMinutes,Severity)
            VALUES(%s,%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE FirstPunch=VALUES(FirstPunch),LastPunch=VALUES(LastPunch),
            GraceTime=VALUES(GraceTime),LateMinutes=VALUES(LateMinutes),Severity=VALUES(Severity)""",
            (fid,on_date,timing['first_punch'],timing['last_punch'],grace,minutes,severity))


def get_faculty_list(cursor) -> list[dict]:
    cursor.execute(
        """
        SELECT
            Facultyid,
            Faculty_Name,
            Last_Name,
            Designation,
            department,
            Qualification,
            Experience,
            Gender,
            doj,
            MobileNo,
            email,
            Teaching_Nonteaching,
            Employment_Type,
            COALESCE(CAST(Active AS UNSIGNED), 1) AS ActiveFlag
        FROM faculty
        ORDER BY Faculty_Name, Last_Name, Facultyid
        """
    )
    rows = []
    for row in cursor.fetchall():
        rows.append(
            {
                "Facultyid": row.get("Facultyid"),
                "Faculty_Name": row.get("Faculty_Name"),
                "Last_Name": row.get("Last_Name"),
                "FullName": " ".join([part for part in [row.get("Faculty_Name"), row.get("Last_Name")] if part]).strip(),
                "Designation": row.get("Designation"),
                "department": row.get("department"),
                "Qualification": row.get("Qualification"),
                "Experience": row.get("Experience"),
                "Gender": row.get("Gender"),
                "doj": row.get("doj"),
                "MobileNo": row.get("MobileNo"),
                "email": row.get("email"),
                "Teaching_Nonteaching": row.get("Teaching_Nonteaching"),
                "Employment_Type": row.get("Employment_Type"),
                "Active": bool(row.get("ActiveFlag") if row.get("ActiveFlag") is not None else 1),
            }
        )
    return rows


def hr_policy_from_row(row: dict | None = None) -> dict:
    source = row or {}
    return {
        "use_default": bool(source.get("UseDefault", HR_SETUP_DEFAULTS["use_default"])),
        "effective_from": source.get("EffectiveFrom") or HR_SETUP_DEFAULTS["effective_from"],
        "basic_pay": float(source.get("BasicPay") or HR_SETUP_DEFAULTS["basic_pay"]),
        "hra": float(source.get("HRA") or HR_SETUP_DEFAULTS["hra"]),
        "ta": float(source.get("TA") or HR_SETUP_DEFAULTS["ta"]),
        "da": float(source.get("DA") or HR_SETUP_DEFAULTS["da"]),
        "other_allowance": float(source.get("OtherAllowance") or HR_SETUP_DEFAULTS["other_allowance"]),
        "lop_per_day": float(source.get("LOPPerDay") or HR_SETUP_DEFAULTS["lop_per_day"]),
        "extra_hour_rate": float(source.get("ExtraHourRate") or HR_SETUP_DEFAULTS["extra_hour_rate"]),
        "replacement_class_rate": float(source.get("ReplacementClassRate") or HR_SETUP_DEFAULTS["replacement_class_rate"]),
        "cl_total": float(source.get("CLTotal") if source.get("CLTotal") is not None else HR_SETUP_DEFAULTS["cl_total"]),
        "sl_total": float(source.get("SLTotal") if source.get("SLTotal") is not None else HR_SETUP_DEFAULTS["sl_total"]),
        "el_total": float(source.get("ELTotal") if source.get("ELTotal") is not None else HR_SETUP_DEFAULTS["el_total"]),
        "special_leave_total": float(source.get("SpecialLeaveTotal") or HR_SETUP_DEFAULTS["special_leave_total"]),
        "leave_carry_forward": bool(source.get("LeaveCarryForward", HR_SETUP_DEFAULTS["leave_carry_forward"])),
        "opening_leave_balance": float(source.get("OpeningLeaveBalance") or HR_SETUP_DEFAULTS["opening_leave_balance"]),
        "shift_start": source.get("ShiftStart") or HR_SETUP_DEFAULTS["shift_start"],
        "shift_end": source.get("ShiftEnd") or HR_SETUP_DEFAULTS["shift_end"],
        "grace_minutes": int(source.get("GraceMinutes") if source.get("GraceMinutes") is not None else HR_SETUP_DEFAULTS["grace_minutes"]),
        "late_allowed_per_month": int(source.get("LateAllowedPerMonth") if source.get("LateAllowedPerMonth") is not None else HR_SETUP_DEFAULTS["late_allowed_per_month"]),
        "full_day_hours": float(source.get("FullDayHours") if source.get("FullDayHours") is not None else HR_SETUP_DEFAULTS["full_day_hours"]),
        "half_day_hours": float(source.get("HalfDayHours") if source.get("HalfDayHours") is not None else HR_SETUP_DEFAULTS["half_day_hours"]),
        "missing_punch_rule": source.get("MissingPunchRule") or HR_SETUP_DEFAULTS["missing_punch_rule"],
        "late_deduction_rule": source.get("LateDeductionRule") or HR_SETUP_DEFAULTS["late_deduction_rule"],
        "remarks": source.get("Remarks") or HR_SETUP_DEFAULTS["remarks"],
        "updated_by": source.get("UpdatedBy"),
        "updated_on": source.get("UpdatedOn"),
    }


def get_hr_policy_map(cursor) -> dict[str, dict]:
    if not _table_exists(cursor, "faculty_hr_policies"):
        return {}
    cursor.execute("SELECT * FROM faculty_hr_policies")
    return {row.get("FacultyID"): hr_policy_from_row(row) for row in cursor.fetchall()}


def get_salary_component_configs(cursor) -> list[dict]:
    if not _table_exists(cursor, "faculty_salary_components"):
        return []
    cursor.execute(
        """
        SELECT id, ComponentName, ComponentType, CalculationType, DefaultValue, Active, Taxable, Description, UpdatedOn
        FROM faculty_salary_components
        ORDER BY ComponentType, ComponentName
        """
    )
    return cursor.fetchall() or []


def get_salary_formula_configs(cursor) -> list[dict]:
    if not _table_exists(cursor, "faculty_salary_formulas"):
        return []
    cursor.execute(
        """
        SELECT id, FormulaName, FormulaKey, FormulaText, AppliesTo, Active, Description, UpdatedOn
        FROM faculty_salary_formulas
        ORDER BY FormulaName
        """
    )
    return cursor.fetchall() or []


def hr_policy_for_faculty(policy_map: dict[str, dict], faculty_id: str) -> dict:
    return {**HR_SETUP_DEFAULTS, **(policy_map.get(faculty_id) or {})}


def policy_gross_pay(policy: dict) -> float:
    return round(
        float(policy.get("basic_pay") or 0)
        + float(policy.get("hra") or 0)
        + float(policy.get("ta") or 0)
        + float(policy.get("da") or 0)
        + float(policy.get("other_allowance") or 0),
        2,
    )


def leave_quota_from_policy(policy: dict) -> dict[str, float]:
    return {
        "Casual Leave": float(policy.get("cl_total") or 0),
        "Sick Leave": float(policy.get("sl_total") or 0),
        "Earned Leave": float(policy.get("el_total") or 0),
        "Special Leave": float(policy.get("special_leave_total") or 0) + float(policy.get("opening_leave_balance") or 0),
    }


def get_faculty_face_attendance_map(cursor, on_date: str) -> dict[str, dict]:
    try:
        cursor.execute(
            """
            SELECT
                r.student_id AS FacultyID,
                MIN(TIME(r.attendance_time)) AS first_face_scan,
                MAX(TIME(r.attendance_time)) AS last_face_scan,
                COUNT(*) AS face_scan_count,
                GROUP_CONCAT(DISTINCT NULLIF(r.device_name, '') ORDER BY r.device_name SEPARATOR ', ') AS face_devices,
                MAX(r.attendance_time) AS latest_face_scan
            FROM face_attendance_records r
            INNER JOIN faculty f ON f.Facultyid = r.student_id
            WHERE r.attendance_date = %s AND r.sync_status = 'synced'
            GROUP BY r.student_id
            """,
            (on_date,),
        )
        return {row.get("FacultyID"): row for row in cursor.fetchall()}
    except Exception:
        return {}


def get_faculty_health_profile(cursor, faculty_id: str) -> dict:
    cursor.execute("SELECT * FROM faculty_health_profiles WHERE FacultyID = %s LIMIT 1", (faculty_id,))
    row = cursor.fetchone() or {}
    return {
        "blood_group": row.get("BloodGroup"),
        "medical_history": row.get("MedicalHistory"),
        "allergies": row.get("Allergies"),
        "chronic_conditions": row.get("ChronicConditions"),
        "doctor_name": row.get("DoctorName"),
        "doctor_phone": row.get("DoctorPhone"),
        "last_checkup_date": row.get("LastCheckupDate"),
        "emergency_medications": row.get("EmergencyMedications"),
        "general_notes": row.get("GeneralNotes"),
        "updated_on": row.get("UpdatedOn"),
    }


def get_faculty_family_nominee(cursor, faculty_id: str) -> dict:
    cursor.execute("SELECT * FROM faculty_family_nominees WHERE FacultyID = %s LIMIT 1", (faculty_id,))
    row = cursor.fetchone() or {}
    return {
        "spouse_name": row.get("SpouseName"),
        "father_name": row.get("FatherName"),
        "mother_name": row.get("MotherName"),
        "nominee_name": row.get("NomineeName"),
        "nominee_relation": row.get("NomineeRelation"),
        "nominee_mobile": row.get("NomineeMobile"),
        "dependents": row.get("Dependents"),
        "insurance_no": row.get("InsuranceNo"),
        "updated_on": row.get("UpdatedOn"),
    }


def get_faculty_certificates(cursor, faculty_id: str) -> list[dict]:
    cursor.execute(
        """
        SELECT id, CertificateType, AcademicYear, IssuedTo, Purpose, Conduct, Remarks, IssuedOn, CreatedBy, CreatedOn
        FROM faculty_service_certificates
        WHERE FacultyID = %s
        ORDER BY COALESCE(IssuedOn, CreatedOn) DESC, id DESC
        """,
        (faculty_id,),
    )
    return [
        {
            "id": row.get("id"),
            "certificate_type": row.get("CertificateType"),
            "academic_year": row.get("AcademicYear"),
            "issued_to": row.get("IssuedTo"),
            "purpose": row.get("Purpose"),
            "conduct": row.get("Conduct"),
            "remarks": row.get("Remarks"),
            "issued_on": row.get("IssuedOn"),
            "created_by": row.get("CreatedBy"),
            "created_on": row.get("CreatedOn"),
        }
        for row in cursor.fetchall()
    ]


def get_faculty_timeline(cursor, faculty_id: str) -> list[dict]:
    events: list[dict] = []
    try:
        cursor.execute(
            "SELECT Reason, Memo, OnDate FROM faculty_memos WHERE Faculty_ID = %s ORDER BY OnDate DESC, id DESC LIMIT 10",
            (faculty_id,),
        )
        events.extend(
            {
                "type": "Memo",
                "title": row.get("Reason") or "Memo",
                "detail": row.get("Memo"),
                "on_date": row.get("OnDate"),
            }
            for row in cursor.fetchall()
        )
    except Exception:
        pass
    try:
        cursor.execute(
            "SELECT Reason, Complaint, OnDate FROM faculty_complaints WHERE Faculty_ID = %s ORDER BY OnDate DESC, id DESC LIMIT 10",
            (faculty_id,),
        )
        events.extend(
            {
                "type": "Complaint",
                "title": row.get("Reason") or "Complaint",
                "detail": row.get("Complaint"),
                "on_date": row.get("OnDate"),
            }
            for row in cursor.fetchall()
        )
    except Exception:
        pass
    for item in get_faculty_certificates(cursor, faculty_id)[:10]:
        events.append(
            {
                "type": "Certificate",
                "title": item.get("certificate_type") or "Certificate",
                "detail": item.get("purpose") or item.get("remarks"),
                "on_date": item.get("issued_on") or item.get("created_on"),
            }
        )
    return sorted(events, key=lambda item: str(item.get("on_date") or ""), reverse=True)[:15]


def faculty_profile_revision(profile: dict) -> str:
    stable = {key: value for key, value in profile.items() if key not in ("_revision", "timeline")}
    return hashlib.sha256(json.dumps(stable, sort_keys=True, default=str).encode()).hexdigest()


def get_faculty_profile(cursor, faculty_id: str) -> dict:
    cursor.execute(
        """
        SELECT
            Facultyid,
            Faculty_Name,
            Last_Name,
            Designation,
            department,
            Qualification,
            Experience,
            Gender,
            DOB,
            doj,
            Address,
            Landline,
            MobileNo,
            website,
            BooksPublished,
            `National Journals` AS NationalJournals,
            `International Journals` AS InternationalJournals,
            Seminars_Conference,
            Teaching_Nonteaching,
            BloodGroup,
            Employment_Type,
            Remarks,
            email,
            COALESCE(CAST(Active AS UNSIGNED), 1) AS ActiveFlag
        FROM faculty
        WHERE Facultyid = %s
        LIMIT 1
        """,
        (faculty_id,),
    )
    base = cursor.fetchone()
    if not base:
        raise HTTPException(status_code=404, detail="Faculty not found.")

    cursor.execute("SELECT * FROM faculty_profile_extended WHERE FacultyID = %s LIMIT 1", (faculty_id,))
    extra = cursor.fetchone() or {}

    cursor.execute(
        """
        SELECT ID, Qualify_Exam, Year_Of_Passing, Board_Institute, Class_Division, Percentage
        FROM facultyacademicdetails
        WHERE Faculty_ID = %s
        ORDER BY ID
        """,
        (faculty_id,),
    )
    education_background = [
        {
            "id": row.get("ID"),
            "qualify_exam": row.get("Qualify_Exam"),
            "year_of_passing": row.get("Year_Of_Passing"),
            "board_institute": row.get("Board_Institute"),
            "class_division": row.get("Class_Division"),
            "percentage": row.get("Percentage"),
        }
        for row in cursor.fetchall()
    ]

    cursor.execute(
        """
        SELECT id, PublicationType, Title, Authors, BookTitle, Editors, PublisherOrJournal, PublicationDate,
               PublicationYear, DOI, ISBN_ISSN, VolumePages, IndexedIn, PublicationURL, Keywords, Abstract, Remarks
        FROM faculty_publications
        WHERE FacultyID = %s
        ORDER BY id
        """,
        (faculty_id,),
    )
    publications = [
        {
            "id": row.get("id"),
            "publication_type": row.get("PublicationType"),
            "title": row.get("Title"),
            "authors": row.get("Authors"),
            "book_title": row.get("BookTitle"),
            "editors": row.get("Editors"),
            "publisher_or_journal": row.get("PublisherOrJournal"),
            "publication_date": row.get("PublicationDate"),
            "publication_year": row.get("PublicationYear"),
            "doi": row.get("DOI"),
            "isbn_issn": row.get("ISBN_ISSN"),
            "volume_pages": row.get("VolumePages"),
            "indexed_in": row.get("IndexedIn"),
            "url": row.get("PublicationURL"),
            "keywords": row.get("Keywords"),
            "abstract": row.get("Abstract"),
            "remarks": row.get("Remarks"),
            "research_area": row.get("ResearchArea"),
            "funding_agency": row.get("FundingAgency"),
            "grant_reference": row.get("GrantReference"),
            "project_status": row.get("ProjectStatus"),
            "collaborators": row.get("Collaborators"),
            "grant_amount": row.get("GrantAmount"),
        }
        for row in cursor.fetchall()
    ]

    return {
        "faculty_id": base.get("Facultyid"),
        "first_name": base.get("Faculty_Name"),
        "last_name": base.get("Last_Name"),
        "designation": base.get("Designation"),
        "department": base.get("department"),
        "qualification": base.get("Qualification"),
        "experience": base.get("Experience"),
        "gender": base.get("Gender"),
        "dob": base.get("DOB"),
        "doj": base.get("doj"),
        "address": base.get("Address"),
        "landline": base.get("Landline"),
        "mobile_no": base.get("MobileNo"),
        "website": base.get("website"),
        "books_published": base.get("BooksPublished"),
        "national_journals": base.get("NationalJournals"),
        "international_journals": base.get("InternationalJournals"),
        "seminars_conference": base.get("Seminars_Conference"),
        "teaching_nonteaching": base.get("Teaching_Nonteaching"),
        "blood_group": base.get("BloodGroup"),
        "employment_type": base.get("Employment_Type"),
        "remarks": base.get("Remarks"),
        "email": base.get("email"),
        "active": bool(base.get("ActiveFlag") if base.get("ActiveFlag") is not None else 1),
        "marital_status": extra.get("MaritalStatus"),
        "aadhaar_no": extra.get("AadhaarNo"),
        "pan_no": extra.get("PanNo"),
        "emergency_contact_name": extra.get("EmergencyContactName"),
        "emergency_contact_no": extra.get("EmergencyContactNo"),
        "alternate_mobile": extra.get("AlternateMobile"),
        "current_address": extra.get("CurrentAddress"),
        "permanent_address": extra.get("PermanentAddress"),
        "city": extra.get("City"),
        "state": extra.get("State"),
        "pincode": extra.get("Pincode"),
        "country": extra.get("Country"),
        "bank_name": extra.get("BankName"),
        "bank_account_no": extra.get("BankAccountNo"),
        "ifsc_code": extra.get("IFSCCode"),
        "branch_name": extra.get("BranchName"),
        "uan_no": extra.get("UANNo"),
        "pf_no": extra.get("PFNo"),
        "esi_no": extra.get("ESINo"),
        "salary_grade": extra.get("SalaryGrade"),
        "reporting_to": extra.get("ReportingTo"),
        "subject_specialization": extra.get("SubjectSpecialization"),
        "primary_subject": extra.get("PrimarySubject"),
        "secondary_subject": extra.get("SecondarySubject"),
        "shift_name": extra.get("ShiftName"),
        "joining_source": extra.get("JoiningSource"),
        "transport_required": extra.get("TransportRequired"),
        "hostel_incharge": extra.get("HostelIncharge"),
        "biometric_enroll_id": extra.get("BiometricEnrollID"),
        "academic_data": json.loads(extra.get("AcademicData") or "{}"),
        "education_background": education_background,
        "publications": publications,
        "health_profile": get_faculty_health_profile(cursor, faculty_id),
        "family_nominee": get_faculty_family_nominee(cursor, faculty_id),
        "certificates": get_faculty_certificates(cursor, faculty_id),
        "timeline": get_faculty_timeline(cursor, faculty_id),
    }


def find_duplicate_faculty_name(cursor, first_name: str, last_name: str = "", exclude_faculty_id: str = "") -> Optional[dict]:
    first_key = (first_name or "").strip().lower()
    last_key = (last_name or "").strip().lower()
    exclude_key = (exclude_faculty_id or "").strip().lower()
    if not first_key:
        return None
    cursor.execute(
        """
        SELECT Facultyid, Faculty_Name, Last_Name
        FROM faculty
        WHERE LOWER(TRIM(COALESCE(Faculty_Name, ''))) = %s
        """,
        (first_key,),
    )
    for row in cursor.fetchall():
        faculty_id = str(row.get("Facultyid") or "").strip()
        if exclude_key and faculty_id.lower() == exclude_key:
            continue
        row_last_key = str(row.get("Last_Name") or "").strip().lower()
        if row_last_key == last_key:
            return row
    return None


def find_duplicate_faculty_profile_value(
    cursor,
    table_name: str,
    column_name: str,
    value: Optional[str],
    exclude_faculty_id: str = "",
) -> Optional[dict]:
    value_key = str(value or "").strip().lower()
    if not value_key:
        return None
    id_column = "Facultyid" if table_name == "faculty" else "FacultyID"
    exclude_key = str(exclude_faculty_id or "").strip().lower()
    cursor.execute(
        f"""
        SELECT x.{id_column} AS Facultyid,
               CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FullName
        FROM {table_name} x
        LEFT JOIN faculty f ON f.Facultyid = x.{id_column}
        WHERE LOWER(TRIM(COALESCE(x.{column_name}, ''))) = %s
        LIMIT 5
        """,
        (value_key,),
    )
    for row in cursor.fetchall():
        faculty_id = str(row.get("Facultyid") or "").strip()
        if exclude_key and faculty_id.lower() == exclude_key:
            continue
        return row
    return None


def ensure_no_duplicate_faculty_identity_fields(cursor, payload: FacultyProfilePayload) -> None:
    duplicate_checks = [
        ("Mobile No", "faculty", "MobileNo", payload.mobile_no),
        ("Email", "faculty", "email", payload.email),
        ("Aadhaar No", "faculty_profile_extended", "AadhaarNo", payload.aadhaar_no),
        ("PAN No", "faculty_profile_extended", "PanNo", payload.pan_no),
        ("Bank Account No", "faculty_profile_extended", "BankAccountNo", payload.bank_account_no),
    ]
    for label, table_name, column_name, value in duplicate_checks:
        duplicate = find_duplicate_faculty_profile_value(cursor, table_name, column_name, value, payload.faculty_id)
        if duplicate:
            holder = duplicate.get("FullName") or duplicate.get("Facultyid")
            raise HTTPException(status_code=409, detail=f"{label} already used by {holder}.")


def save_faculty_profile(cursor, payload: FacultyProfilePayload, is_update: bool) -> None:
    if not is_update:
        from subscription_policy import require_capacity
        require_capacity(cursor, 'staff')
    first_name_key = (payload.first_name or "").strip().lower()
    last_name_key = (payload.last_name or "").strip().lower()
    ensure_no_duplicate_faculty_identity_fields(cursor, payload)
    if is_update:
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (payload.faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        duplicate_name = find_duplicate_faculty_name(cursor, first_name_key, last_name_key, payload.faculty_id)
        if duplicate_name:
            raise HTTPException(
                status_code=409,
                detail=f"Faculty name already exists for Faculty ID {duplicate_name.get('Facultyid')}.",
            )
        cursor.execute(
            """
            UPDATE faculty
            SET Faculty_Name = %s, Last_Name = %s, Designation = %s, department = %s, Qualification = %s,
                Experience = %s, Gender = %s, DOB = %s, doj = %s, Address = %s, Landline = %s,
                MobileNo = %s, website = %s, BooksPublished = %s, `National Journals` = %s,
                `International Journals` = %s, Seminars_Conference = %s, Teaching_Nonteaching = %s,
                BloodGroup = %s, Employment_Type = %s, Remarks = %s, email = %s, Active = %s
            WHERE Facultyid = %s
            """,
            (
                payload.first_name, payload.last_name, payload.designation, payload.department, payload.qualification,
                payload.experience, payload.gender, payload.dob, payload.doj, payload.address, payload.landline,
                payload.mobile_no, payload.website, payload.books_published, payload.national_journals,
                payload.international_journals, payload.seminars_conference, payload.teaching_nonteaching,
                payload.blood_group, payload.employment_type, payload.remarks, payload.email, 1 if payload.active else 0,
                payload.faculty_id,
            ),
        )
    else:
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (payload.faculty_id,))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="Faculty ID already exists.")
        duplicate_name = find_duplicate_faculty_name(cursor, first_name_key, last_name_key)
        if duplicate_name:
            raise HTTPException(
                status_code=409,
                detail=f"Faculty name already exists for Faculty ID {duplicate_name.get('Facultyid')}.",
            )
        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Course, Section
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
            """,
            (payload.faculty_id,),
        )
        student_row = cursor.fetchone()
        if student_row:
            student_name = student_row.get("Stud_Name") or "a student"
            class_bits = " / ".join(
                part for part in [student_row.get("Course"), student_row.get("Section")] if part
            )
            assigned_to = f"{student_name} ({class_bits})" if class_bits else student_name
            raise HTTPException(
                status_code=409,
                detail=f"Faculty ID '{payload.faculty_id}' is already used as Student ID for {assigned_to}. Use a different Faculty ID.",
            )
        cursor.execute(
            """
            INSERT INTO faculty (
                Facultyid, Faculty_Name, Last_Name, Designation, department, Qualification, Experience, Gender, DOB, doj,
                Address, Landline, MobileNo, website, BooksPublished, `National Journals`, `International Journals`,
                Seminars_Conference, Teaching_Nonteaching, BloodGroup, Employment_Type, Remarks, email, Active
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.faculty_id, payload.first_name, payload.last_name, payload.designation, payload.department, payload.qualification,
                payload.experience, payload.gender, payload.dob, payload.doj, payload.address, payload.landline,
                payload.mobile_no, payload.website, payload.books_published, payload.national_journals,
                payload.international_journals, payload.seminars_conference, payload.teaching_nonteaching,
                payload.blood_group, payload.employment_type, payload.remarks, payload.email, 1 if payload.active else 0,
            ),
        )

    cursor.execute(
        """
        INSERT INTO faculty_profile_extended (
            FacultyID, MaritalStatus, AadhaarNo, PanNo, EmergencyContactName, EmergencyContactNo, AlternateMobile,
            CurrentAddress, PermanentAddress, City, State, Pincode, Country, BankName, BankAccountNo, IFSCCode,
            BranchName, UANNo, PFNo, ESINo, SalaryGrade, ReportingTo, SubjectSpecialization, PrimarySubject,
            SecondarySubject, ShiftName, JoiningSource, TransportRequired, HostelIncharge, BiometricEnrollID
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            MaritalStatus = VALUES(MaritalStatus), AadhaarNo = VALUES(AadhaarNo), PanNo = VALUES(PanNo),
            EmergencyContactName = VALUES(EmergencyContactName), EmergencyContactNo = VALUES(EmergencyContactNo),
            AlternateMobile = VALUES(AlternateMobile), CurrentAddress = VALUES(CurrentAddress),
            PermanentAddress = VALUES(PermanentAddress), City = VALUES(City), State = VALUES(State), Pincode = VALUES(Pincode),
            Country = VALUES(Country), BankName = VALUES(BankName), BankAccountNo = VALUES(BankAccountNo),
            IFSCCode = VALUES(IFSCCode), BranchName = VALUES(BranchName), UANNo = VALUES(UANNo), PFNo = VALUES(PFNo),
            ESINo = VALUES(ESINo), SalaryGrade = VALUES(SalaryGrade), ReportingTo = VALUES(ReportingTo),
            SubjectSpecialization = VALUES(SubjectSpecialization), PrimarySubject = VALUES(PrimarySubject),
            SecondarySubject = VALUES(SecondarySubject), ShiftName = VALUES(ShiftName), JoiningSource = VALUES(JoiningSource),
            TransportRequired = VALUES(TransportRequired), HostelIncharge = VALUES(HostelIncharge),
            BiometricEnrollID = VALUES(BiometricEnrollID)
        """,
        (
            payload.faculty_id, payload.marital_status, payload.aadhaar_no, payload.pan_no, payload.emergency_contact_name,
            payload.emergency_contact_no, payload.alternate_mobile, payload.current_address, payload.permanent_address,
            payload.city, payload.state, payload.pincode, payload.country, payload.bank_name, payload.bank_account_no,
            payload.ifsc_code, payload.branch_name, payload.uan_no, payload.pf_no, payload.esi_no, payload.salary_grade,
            payload.reporting_to, payload.subject_specialization, payload.primary_subject, payload.secondary_subject,
            payload.shift_name, payload.joining_source, payload.transport_required, payload.hostel_incharge, payload.biometric_enroll_id,
        ),
    )

    if payload.academic_data is not None:
        data = payload.academic_data
        attachments = list(data.get("credentials", [])) + list(data.get("experience_records", []))
        attachments += list(data.get("education_details", {}).values()) + list(data.get("publication_details", {}).values())
        for item in attachments:
            document_id = item.get("document_id")
            if document_id:
                cursor.execute("SELECT FacultyID FROM faculty_document_vault WHERE id = %s", (document_id,))
                document = cursor.fetchone()
                if not document or document.get("FacultyID") != payload.faculty_id:
                    raise HTTPException(status_code=400, detail="Document does not belong to this faculty profile.")
        cursor.execute("UPDATE faculty_profile_extended SET AcademicData = %s WHERE FacultyID = %s",
                       (json.dumps(payload.academic_data, ensure_ascii=False), payload.faculty_id))
    sync_faculty_academic_rows(cursor, payload.faculty_id, "facultyacademicdetails", "Faculty_ID", "ID",
        payload.education_background, {
            "qualify_exam": "Qualify_Exam", "year_of_passing": "Year_Of_Passing",
            "board_institute": "Board_Institute", "class_division": "Class_Division", "percentage": "Percentage",
        })
    sync_faculty_academic_rows(cursor, payload.faculty_id, "faculty_publications", "FacultyID", "id",
        payload.publications, {
            "publication_type": "PublicationType", "title": "Title", "publisher_or_journal": "PublisherOrJournal",
            "authors": "Authors", "book_title": "BookTitle", "editors": "Editors", "publication_date": "PublicationDate",
            "publication_year": "PublicationYear", "doi": "DOI", "isbn_issn": "ISBN_ISSN", "volume_pages": "VolumePages",
            "indexed_in": "IndexedIn", "url": "PublicationURL", "keywords": "Keywords", "abstract": "Abstract", "remarks": "Remarks",
            "research_area": "ResearchArea", "funding_agency": "FundingAgency", "grant_reference": "GrantReference", "project_status": "ProjectStatus", "collaborators": "Collaborators", "grant_amount": "GrantAmount",
        })


def sync_faculty_academic_rows(cursor, faculty_id, table, owner_column, id_column, items, fields):
    """Update individual owned rows, retaining IDs of unrelated and legacy rows."""
    cursor.execute(f"SELECT * FROM `{table}` WHERE `{owner_column}` = %s", (faculty_id,))
    existing = {str(row[id_column]): row for row in cursor.fetchall()}
    retained = set()
    columns = list(fields.values())
    for item in items:
        values = [getattr(item, key) for key in fields]
        row_id = str(item.id) if item.id is not None else None
        if row_id and (row_id not in existing or row_id in retained):
            raise HTTPException(status_code=400, detail="Invalid or duplicate academic record ID.")
        if not row_id:
            row_id = next((key for key, row in existing.items() if key not in retained and
                           all((row.get(col) or None) == (val or None) for col, val in zip(columns, values))), None)
        if row_id:
            retained.add(row_id)
            if any((existing[row_id].get(col) or None) != (val or None) for col, val in zip(columns, values)):
                assignments = ", ".join(f"`{col}` = %s" for col in columns)
                cursor.execute(f"UPDATE `{table}` SET {assignments} WHERE `{id_column}` = %s AND `{owner_column}` = %s",
                               tuple(values) + (row_id, faculty_id))
        else:
            insert_columns = [owner_column] + columns
            insert_values = [faculty_id] + values
            if table == "facultyacademicdetails":
                insert_columns.insert(0, id_column)
                insert_values.insert(0, f"{faculty_id[:20]}-{uuid.uuid4().hex[:20]}")
            column_sql = ", ".join(f"`{col}`" for col in insert_columns)
            placeholders = ", ".join(["%s"] * len(insert_values))
            cursor.execute(f"INSERT INTO `{table}` ({column_sql}) VALUES ({placeholders})", tuple(insert_values))
    for row_id in existing.keys() - retained:
        cursor.execute(f"DELETE FROM `{table}` WHERE `{id_column}` = %s AND `{owner_column}` = %s", (row_id, faculty_id))


def normalize_faculty_import_row(row: dict) -> dict:
    aliases = {
        "facultyid": "faculty_id",
        "faculty_id": "faculty_id",
        "id": "faculty_id",
        "first_name": "first_name",
        "firstname": "first_name",
        "faculty_name": "first_name",
        "name": "first_name",
        "last_name": "last_name",
        "lastname": "last_name",
        "surname": "last_name",
        "designation": "designation",
        "department": "department",
        "qualification": "qualification",
        "highest_qualification": "qualification",
        "experience": "experience",
        "gender": "gender",
        "dob": "dob",
        "date_of_birth": "dob",
        "doj": "doj",
        "date_of_joining": "doj",
        "mobile": "mobile_no",
        "mobile_no": "mobile_no",
        "mobileno": "mobile_no",
        "email": "email",
        "teaching_nonteaching": "teaching_nonteaching",
        "type": "teaching_nonteaching",
        "employment_type": "employment_type",
        "primary_subject": "primary_subject",
        "subject": "primary_subject",
        "aadhaar_no": "aadhaar_no",
        "aadhaar": "aadhaar_no",
        "pan_no": "pan_no",
        "pan": "pan_no",
        "bank_account_no": "bank_account_no",
        "ifsc_code": "ifsc_code",
        "active": "active",
    }
    normalized: dict = {"education_background": [], "publications": []}
    for key, value in (row or {}).items():
        clean_key = re.sub(r"[^a-z0-9]+", "_", str(key or "").strip().lower()).strip("_")
        target = aliases.get(clean_key)
        if not target:
            continue
        if target == "active":
            normalized[target] = str(value).strip().lower() not in {"0", "false", "inactive", "no"}
        else:
            normalized[target] = str(value).strip() if value is not None else None
    normalized.setdefault("active", True)
    return normalized


def validate_faculty_import_row(cursor, payload: dict, seen_ids: set[str], seen_names: set[str]) -> list[str]:
    errors: list[str] = []
    faculty_id = str(payload.get("faculty_id") or "").strip()
    first_name = str(payload.get("first_name") or "").strip()
    last_name = str(payload.get("last_name") or "").strip()
    name_key = f"{first_name} {last_name}".strip().lower()
    if not faculty_id:
        errors.append("Faculty ID is required.")
    if not first_name:
        errors.append("First name is required.")
    if faculty_id and faculty_id.lower() in seen_ids:
        errors.append("Duplicate Faculty ID inside import file.")
    if name_key and name_key in seen_names:
        errors.append("Duplicate faculty name inside import file.")
    if faculty_id:
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if cursor.fetchone():
            errors.append("Faculty ID already exists in live records.")
        cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE Stud_ID = %s LIMIT 1", (faculty_id,))
        if cursor.fetchone():
            errors.append("Faculty ID is already used as a Student ID.")
    if first_name:
        duplicate_name = find_duplicate_faculty_name(cursor, first_name, last_name)
        if duplicate_name:
            errors.append(f"Faculty name already exists for Faculty ID {duplicate_name.get('Facultyid')}.")
    if faculty_id:
        seen_ids.add(faculty_id.lower())
    if name_key:
        seen_names.add(name_key)
    return errors


@router.get("/manage/list")
def get_manage_faculty_list(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                f.Facultyid,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FullName,
                f.Designation,
                f.department,
                f.Qualification,
                f.Experience,
                f.Gender,
                f.doj,
                f.MobileNo,
                f.email,
                f.Employment_Type,
                f.Teaching_Nonteaching,
                COALESCE(CAST(f.Active AS UNSIGNED), 1) AS ActiveFlag,
                e.PrimarySubject,
                e.SecondarySubject,
                e.SubjectSpecialization,
                e.ReportingTo,
                e.AadhaarNo,
                e.PanNo,
                e.BankName,
                e.BankAccountNo,
                e.IFSCCode,
                e.BranchName,
                e.UANNo,
                e.PFNo,
                e.ESINo,
                e.SalaryGrade,
                e.BiometricEnrollID,
                e.AcademicData
            FROM faculty f
            LEFT JOIN faculty_profile_extended e ON e.FacultyID = f.Facultyid
            ORDER BY f.Faculty_Name, f.Last_Name, f.Facultyid
            """
        )
        rows = []
        for row in cursor.fetchall():
            try:
                academic = json.loads(row.pop("AcademicData", None) or "{}")
            except (ValueError, TypeError):
                academic = {}
            skills = academic.get("skills", []) if isinstance(academic, dict) else []
            row["Skills"] = [item["name"].strip() for item in skills
                             if isinstance(item, dict) and isinstance(item.get("name"), str) and item["name"].strip()] if isinstance(skills, list) else []
            row["Active"] = bool(row.get("ActiveFlag") if row.get("ActiveFlag") is not None else 1)
            rows.append(row)
        return {"status": "success", "faculty": rows}
    finally:
        conn.close()


@router.get("/manage/id-conflict")
def check_faculty_id_conflict(
    faculty_id: str = Query(..., min_length=1),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Course, Section
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
            """,
            (faculty_id,),
        )
        student_row = cursor.fetchone()
        if not student_row:
            return {"status": "success", "student_conflict": False, "has_conflict": False}
        student_name = student_row.get("Stud_Name") or "a student"
        class_bits = " / ".join(
            part for part in [student_row.get("Course"), student_row.get("Section")] if part
        )
        assigned_to = f"{student_name} ({class_bits})" if class_bits else student_name
        return {
            "status": "success",
            "student_conflict": True,
            "has_conflict": True,
            "message": f"Faculty ID '{faculty_id}' is already used as Student ID for {assigned_to}. Use a different Faculty ID.",
            "student": {
                "student_id": student_row.get("Stud_ID"),
                "name": student_row.get("Stud_Name"),
                "course": student_row.get("Course"),
                "section": student_row.get("Section"),
            },
        }
    finally:
        conn.close()


@router.post("/manage/import/preview")
def preview_faculty_import(
    payload: FacultyImportPreviewPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        seen_ids: set[str] = set()
        seen_names: set[str] = set()
        preview_rows = []
        for index, raw_row in enumerate(payload.rows or [], start=1):
            normalized = normalize_faculty_import_row(raw_row)
            errors = validate_faculty_import_row(cursor, normalized, seen_ids, seen_names)
            preview_rows.append({
                "row_number": index,
                "payload": normalized,
                "errors": errors,
                "status": "ready" if not errors else "error",
            })
        ready_count = sum(1 for row in preview_rows if row["status"] == "ready")
        return {
            "status": "success",
            "rows": preview_rows,
            "ready_count": ready_count,
            "error_count": len(preview_rows) - ready_count,
        }
    finally:
        conn.close()


@router.post("/manage/import/save")
def save_faculty_import(
    payload: FacultyImportSavePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        seen_ids: set[str] = set()
        seen_names: set[str] = set()
        validation_errors = []
        for index, row in enumerate(payload.rows or [], start=1):
            row_data = row.model_dump() if hasattr(row, "model_dump") else row.dict()
            errors = validate_faculty_import_row(cursor, row_data, seen_ids, seen_names)
            if errors:
                validation_errors.append({"row_number": index, "errors": errors})
        if validation_errors:
            raise HTTPException(status_code=400, detail={"message": "Import contains invalid rows.", "rows": validation_errors})
        saved = 0
        for row in payload.rows or []:
            save_faculty_profile(cursor, row, is_update=False)
            saved += 1
        conn.commit()
        return {"status": "success", "message": f"Imported {saved} faculty record(s).", "saved_count": saved}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/manage/restore/{archive_id}")
def restore_faculty_profile(
    archive_id: int,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        ensure_deleted_faculty_archive_table(cursor)
        cursor.execute(
            f"""
            SELECT Archive_ID, FacultyID, FacultyName, Payload_JSON, Is_Restored
            FROM `{FACULTY_ARCHIVE_TABLE}`
            WHERE Archive_ID = %s FOR UPDATE
            """,
            (archive_id,),
        )
        archive_row = cursor.fetchone()
        if not archive_row:
            raise HTTPException(status_code=404, detail="Archived faculty record not found.")
        if int(archive_row.get("Is_Restored") or 0) == 1:
            raise HTTPException(status_code=409, detail="This faculty archive was already restored.")

        faculty_id = archive_row.get("FacultyID")
        payload = json.loads(archive_row.get("Payload_JSON") or "{}")
        tables = payload.get("tables") or {}
        if not tables.get("faculty", {}).get("rows"):
            raise HTTPException(status_code=400, detail="Faculty archive payload is incomplete.")

        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail=f"Faculty {faculty_id} already exists in live records.")

        from subscription_policy import require_capacity
        require_capacity(cursor, 'staff', len(tables['faculty']['rows']))
        restored_tables: list[str] = []
        restore_order = ["faculty", "faculty_profile_extended", "facultyacademicdetails", "faculty_publications"]
        ordered_table_names = [
            table_name for table_name in restore_order if table_name in tables
        ] + [
            table_name for table_name in tables.keys() if table_name not in restore_order
        ]
        for table_name in ordered_table_names:
            table_payload = tables.get(table_name) or {}
            rows = table_payload.get("rows") or []
            for row in rows:
                _insert_archived_row(cursor, table_name, row)
            if rows:
                restored_tables.append(table_name)

        cursor.execute(
            f"""
            UPDATE `{FACULTY_ARCHIVE_TABLE}`
            SET Is_Restored = 1, Restored_At = CURRENT_TIMESTAMP
            WHERE Archive_ID = %s
            """,
            (archive_id,),
        )
        conn.commit()
        return {
            "status": "success",
            "faculty_id": faculty_id,
            "message": f"Faculty {faculty_id} restored from archive.",
            "restored_tables": sorted(set(restored_tables)),
        }
    except HTTPException:
        conn.rollback()
        raise
    except json.JSONDecodeError:
        conn.rollback()
        raise HTTPException(status_code=500, detail="Archived faculty payload is corrupted.")
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.put("/manage/{faculty_id}/health")
def update_faculty_health_profile(
    faculty_id: str,
    payload: FacultyHealthProfilePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        validate_optional_phone(payload.doctor_phone, "Doctor phone")
        validate_not_future_date(payload.last_checkup_date, "Last checkup date")
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        cursor.execute(
            """
            INSERT INTO faculty_health_profiles (
                FacultyID, BloodGroup, MedicalHistory, Allergies, ChronicConditions, DoctorName, DoctorPhone,
                LastCheckupDate, EmergencyMedications, GeneralNotes
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                BloodGroup = VALUES(BloodGroup), MedicalHistory = VALUES(MedicalHistory), Allergies = VALUES(Allergies),
                ChronicConditions = VALUES(ChronicConditions), DoctorName = VALUES(DoctorName),
                DoctorPhone = VALUES(DoctorPhone), LastCheckupDate = VALUES(LastCheckupDate),
                EmergencyMedications = VALUES(EmergencyMedications), GeneralNotes = VALUES(GeneralNotes)
            """,
            (
                faculty_id,
                payload.blood_group,
                payload.medical_history,
                payload.allergies,
                payload.chronic_conditions,
                payload.doctor_name,
                payload.doctor_phone,
                payload.last_checkup_date,
                payload.emergency_medications,
                payload.general_notes,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Health profile updated."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.put("/manage/{faculty_id}/family")
def update_faculty_family_nominee(
    faculty_id: str,
    payload: FacultyFamilyNomineePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        validate_optional_phone(payload.nominee_mobile, "Nominee mobile")
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        cursor.execute(
            """
            INSERT INTO faculty_family_nominees (
                FacultyID, SpouseName, FatherName, MotherName, NomineeName, NomineeRelation,
                NomineeMobile, Dependents, InsuranceNo
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                SpouseName = VALUES(SpouseName), FatherName = VALUES(FatherName), MotherName = VALUES(MotherName),
                NomineeName = VALUES(NomineeName), NomineeRelation = VALUES(NomineeRelation),
                NomineeMobile = VALUES(NomineeMobile), Dependents = VALUES(Dependents),
                InsuranceNo = VALUES(InsuranceNo)
            """,
            (
                faculty_id,
                payload.spouse_name,
                payload.father_name,
                payload.mother_name,
                payload.nominee_name,
                payload.nominee_relation,
                payload.nominee_mobile,
                payload.dependents,
                payload.insurance_no,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Family and nominee details updated."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/manage/{faculty_id}/certificate")
def issue_faculty_certificate(
    faculty_id: str,
    payload: FacultyCertificatePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        validate_not_future_date(payload.issued_on, "Certificate issue date")
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        cursor.execute(
            """
            INSERT INTO faculty_service_certificates (
                FacultyID, CertificateType, AcademicYear, IssuedTo, Purpose, Conduct, Remarks, IssuedOn, CreatedBy
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                faculty_id,
                payload.certificate_type,
                payload.academic_year,
                payload.issued_to,
                payload.purpose,
                payload.conduct,
                payload.remarks,
                payload.issued_on or date.today().isoformat(),
                user.get("username") or user.get("email") or "system",
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Certificate issued.", "id": cursor.lastrowid}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/manage/archives")
def list_faculty_archives(
    search: str = Query(default="", max_length=100),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        where = "Is_Restored = 0 AND (FacultyID LIKE %s OR FacultyName LIKE %s)"
        params = (f"%{search.strip()}%",) * 2
        cursor.execute(f"SELECT COUNT(*) AS total FROM `{FACULTY_ARCHIVE_TABLE}` WHERE {where}", params)
        total = cursor.fetchone()["total"]
        cursor.execute(f"""
            SELECT Archive_ID, FacultyID, FacultyName, Deleted_At
            FROM `{FACULTY_ARCHIVE_TABLE}` WHERE {where}
            ORDER BY Deleted_At DESC, Archive_ID DESC LIMIT %s OFFSET %s
        """, (*params, limit, offset))
        return {"status": "success", "archives": cursor.fetchall(), "total": total}
    finally:
        conn.close()


@router.get("/manage/{faculty_id}/status-history")
def get_faculty_status_history(faculty_id: str, user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid=%s", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        cursor.execute("""
            SELECT id, PreviousActive, NextActive, Reason, ChangedBy, ChangedOn
            FROM faculty_status_history WHERE FacultyID=%s ORDER BY id DESC LIMIT 100
        """, (faculty_id,))
        return {"status": "success", "history": cursor.fetchall()}
    finally:
        conn.close()


@router.put("/manage/{faculty_id}/status")
def update_faculty_status(faculty_id: str, payload: FacultyStatusPayload, user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid=%s FOR UPDATE", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        current = get_faculty_profile(cursor, faculty_id)
        if faculty_profile_revision(current) != payload.expected_revision:
            raise HTTPException(status_code=409, detail="Profile changed in another session. Reload before changing status.")
        if current["active"] == payload.active:
            raise HTTPException(status_code=409, detail="Faculty already has this status. Reload the profile.")
        cursor.execute("UPDATE faculty SET Active=%s WHERE Facultyid=%s", (int(payload.active), faculty_id))
        record_faculty_status_change(cursor, faculty_id, current["active"], payload.active, payload.reason, user)
        conn.commit()
        return {"status": "success", "message": "Faculty status updated."}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/manage/{faculty_id}")
def get_manage_faculty_profile(
    faculty_id: str,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        profile = get_faculty_profile(cursor, faculty_id)
        profile["_revision"] = faculty_profile_revision(profile)
        return {"status": "success", "profile": profile}
    finally:
        conn.close()


@router.post("/manage")
def create_faculty_profile(
    payload: FacultyProfilePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        save_faculty_profile(cursor, payload, is_update=False)
        conn.commit()
        return {"status": "success", "message": "Faculty profile created."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.put("/manage/{faculty_id}")
def update_faculty_profile(
    faculty_id: str,
    payload: FacultyProfilePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    if faculty_id != payload.faculty_id:
        raise HTTPException(status_code=400, detail="Faculty ID cannot be changed during update.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s FOR UPDATE", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        current = get_faculty_profile(cursor, faculty_id)
        if payload.expected_revision and payload.expected_revision != faculty_profile_revision(current):
            raise HTTPException(status_code=409, detail="Profile changed in another session. Reload before saving; your draft is retained.")
        merged = {**current, **payload.model_dump(exclude_unset=True)}
        save_faculty_profile(cursor, FacultyProfilePayload(**merged), is_update=True)
        if current["active"] != merged["active"]:
            record_faculty_status_change(cursor, faculty_id, current["active"], merged["active"], "Status changed in profile editor", user)
        conn.commit()
        return {"status": "success", "message": "Faculty profile updated."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.delete("/manage/{faculty_id}")
def delete_faculty_profile(
    faculty_id: str,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        ensure_deleted_faculty_archive_table(cursor)
        cursor.execute(
            """
            SELECT Facultyid, Faculty_Name, Last_Name
            FROM faculty
            WHERE Facultyid = %s
            LIMIT 1 FOR UPDATE
            """,
            (faculty_id,),
        )
        faculty_row = cursor.fetchone()
        if not faculty_row:
            raise HTTPException(status_code=404, detail="Faculty not found.")

        faculty_name = " ".join(
            part for part in [faculty_row.get("Faculty_Name"), faculty_row.get("Last_Name")] if part
        ).strip() or faculty_id
        archive_payload = _build_faculty_archive_payload(cursor, faculty_id)
        if not archive_payload.get("tables", {}).get("faculty", {}).get("rows"):
            raise HTTPException(status_code=404, detail="Faculty archive snapshot could not be created.")

        cursor.execute(
            f"""
            INSERT INTO `{FACULTY_ARCHIVE_TABLE}` (FacultyID, FacultyName, Payload_JSON)
            VALUES (%s, %s, %s)
            """,
            (faculty_id, faculty_name, json.dumps(archive_payload, default=str)),
        )
        archive_id = cursor.lastrowid
        deleted_tables = _delete_faculty_related_rows(cursor, faculty_id)
        conn.commit()
        return {
            "status": "success",
            "archive_id": archive_id,
            "message": (
                f"Faculty {faculty_id} and all linked live records moved to archive. "
                "Restore is available from Restore Last."
            ),
            "deleted_tables": deleted_tables,
        }
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/meta")
def get_faculty_hrm_meta(user: dict = Depends(require_roles("admin", "faculty")), attendance_scope: bool = False):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        faculty_rows = get_faculty_list(cursor)
        if attendance_scope:
            from faculty_attendance_service import visible
            faculty_rows = visible(cursor,user,faculty_rows)
        departments = sorted({row.get("department") for row in faculty_rows if row.get("department")})
        designations = sorted({row.get("Designation") for row in faculty_rows if row.get("Designation")})
        academic_year = get_current_academic_year(cursor)
        leave_type_configs = get_leave_type_configs(cursor)
        active_leave_types = [row.get("LeaveType") for row in leave_type_configs if int(row.get("Active") or 0) == 1]
        return {
            "status": "success",
            "user": {"username": user.get("username"), "role": user.get("role")},
            "academic_year": academic_year,
            "today": datetime.now(__import__("zoneinfo").ZoneInfo("Asia/Kolkata")).date().isoformat(),
            "leave_types": active_leave_types or LEAVE_TYPES,
            "leave_type_configs": leave_type_configs,
            "attendance_statuses": ATTENDANCE_STATUSES,
            "leave_statuses": LEAVE_APP_STATUSES,
            "departments": departments,
            "designations": designations,
            "faculty": faculty_rows,
        }
    finally:
        conn.close()


@router.get("/dashboard")
def get_faculty_hrm_dashboard(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    today = date.today().isoformat()
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        faculty_rows = get_faculty_list(cursor)
        active_count = sum(1 for row in faculty_rows if row.get("Active"))

        cursor.execute(
            """
            SELECT `Leave`, COUNT(*) AS total
            FROM facultyattendance
            WHERE OnDate = %s
            GROUP BY `Leave`
            """,
            (today,),
        )
        attendance_counts = {row.get("Leave") or "Unmarked": int(row.get("total") or 0) for row in cursor.fetchall()}
        present_today = sum(attendance_counts.get(status, 0) for status in ("Present", "On Duty", "Work From Home", "Half Day"))
        leave_today = attendance_counts.get("On Leave", 0) + attendance_counts.get("Holiday", 0)

        cursor.execute("SELECT COUNT(*) AS total FROM faculty_leave_applications WHERE Status = 'Pending'")
        pending_leave = int((cursor.fetchone() or {}).get("total") or 0)

        cursor.execute(
            """
            SELECT
                a.id,
                a.FacultyID,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
                a.LeaveType,
                a.FromDate,
                a.ToDate,
                a.TotalDays,
                a.SessionMode,
                a.Status,
                a.Reason,
                a.AppliedOn
            FROM faculty_leave_applications a
            LEFT JOIN faculty f ON f.Facultyid = a.FacultyID
            ORDER BY a.AppliedOn DESC
            LIMIT 8
            """
        )
        recent_leave_applications = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                f.Facultyid AS FacultyID,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
                COALESCE(att.`Leave`, 'Unmarked') AS attendance_status,
                MIN(bio.OnTime) AS first_punch,
                MAX(bio.OnTime) AS last_punch
            FROM faculty f
            LEFT JOIN facultyattendance att
                ON att.FacultyID = f.Facultyid AND att.OnDate = %s
            LEFT JOIN biofacultyattendance bio
                ON bio.FacultyID = f.Facultyid AND bio.OnDate = %s
            GROUP BY f.Facultyid, f.Faculty_Name, f.Last_Name, att.`Leave`
            ORDER BY FacultyName
            LIMIT 15
            """,
            (today, today),
        )
        today_attendance = cursor.fetchall()

        cursor.execute(
            """
            SELECT id, HolidayDate, Title, HolidayType, AppliesTo, Remarks
            FROM faculty_holidays
            ORDER BY HolidayDate DESC
            LIMIT 10
            """
        )
        holidays = cursor.fetchall()

        return {
            "status": "success",
            "kpis": {
                "active_faculty": active_count,
                "present_today": present_today,
                "leave_today": leave_today,
                "pending_leave": pending_leave,
            },
            "faculty": faculty_rows,
            "recent_leave_applications": recent_leave_applications,
            "today_attendance": today_attendance,
            "holidays": holidays,
        }
    finally:
        conn.close()


@router.get("/hr-setup")
def get_faculty_hr_setup(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        faculty_rows = get_faculty_list(cursor)
        policies = get_hr_policy_map(cursor)
        configured = sum(1 for policy in policies.values() if not policy.get("use_default"))
        return {
            "status": "success",
            "defaults": HR_SETUP_DEFAULTS,
            "faculty": faculty_rows,
            "policies": policies,
            "summary": {
                "faculty_count": len(faculty_rows),
                "custom_policy_count": configured,
                "default_policy_count": max(0, len(faculty_rows) - configured),
            },
        }
    finally:
        conn.close()


@router.put("/hr-setup/{faculty_id}")
def save_faculty_hr_setup(
    faculty_id: str,
    payload: FacultyHRSetupPayload,
    user: dict = Depends(require_roles("admin")),
):
    if not parse_time_value(payload.shift_start):
        raise HTTPException(status_code=400, detail="Start time must be valid.")
    if not parse_time_value(payload.shift_end):
        raise HTTPException(status_code=400, detail="End time must be valid.")
    if payload.half_day_hours > payload.full_day_hours:
        raise HTTPException(status_code=400, detail="Half-day hours cannot be more than full-day hours.")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")

        cursor.execute(
            """
            INSERT INTO faculty_hr_policies
                (FacultyID, UseDefault, EffectiveFrom, BasicPay, HRA, TA, DA, OtherAllowance,
                 LOPPerDay, ExtraHourRate, ReplacementClassRate, CLTotal, SLTotal, ELTotal,
                 SpecialLeaveTotal, LeaveCarryForward, OpeningLeaveBalance, ShiftStart, ShiftEnd,
                 GraceMinutes, LateAllowedPerMonth, FullDayHours, HalfDayHours, MissingPunchRule,
                 LateDeductionRule, Remarks, UpdatedBy)
            VALUES
                (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                 %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                UseDefault = VALUES(UseDefault),
                EffectiveFrom = VALUES(EffectiveFrom),
                BasicPay = VALUES(BasicPay),
                HRA = VALUES(HRA),
                TA = VALUES(TA),
                DA = VALUES(DA),
                OtherAllowance = VALUES(OtherAllowance),
                LOPPerDay = VALUES(LOPPerDay),
                ExtraHourRate = VALUES(ExtraHourRate),
                ReplacementClassRate = VALUES(ReplacementClassRate),
                CLTotal = VALUES(CLTotal),
                SLTotal = VALUES(SLTotal),
                ELTotal = VALUES(ELTotal),
                SpecialLeaveTotal = VALUES(SpecialLeaveTotal),
                LeaveCarryForward = VALUES(LeaveCarryForward),
                OpeningLeaveBalance = VALUES(OpeningLeaveBalance),
                ShiftStart = VALUES(ShiftStart),
                ShiftEnd = VALUES(ShiftEnd),
                GraceMinutes = VALUES(GraceMinutes),
                LateAllowedPerMonth = VALUES(LateAllowedPerMonth),
                FullDayHours = VALUES(FullDayHours),
                HalfDayHours = VALUES(HalfDayHours),
                MissingPunchRule = VALUES(MissingPunchRule),
                LateDeductionRule = VALUES(LateDeductionRule),
                Remarks = VALUES(Remarks),
                UpdatedBy = VALUES(UpdatedBy),
                UpdatedOn = CURRENT_TIMESTAMP
            """,
            (
                faculty_id,
                1 if payload.use_default else 0,
                payload.effective_from,
                payload.basic_pay,
                payload.hra,
                payload.ta,
                payload.da,
                payload.other_allowance,
                payload.lop_per_day,
                payload.extra_hour_rate,
                payload.replacement_class_rate,
                payload.cl_total,
                payload.sl_total,
                payload.el_total,
                payload.special_leave_total,
                1 if payload.leave_carry_forward else 0,
                payload.opening_leave_balance,
                payload.shift_start,
                payload.shift_end,
                payload.grace_minutes,
                payload.late_allowed_per_month,
                payload.full_day_hours,
                payload.half_day_hours,
                payload.missing_punch_rule,
                payload.late_deduction_rule,
                payload.remarks,
                user.get("username"),
            ),
        )
        conn.commit()
        cursor.execute("SELECT * FROM faculty_hr_policies WHERE FacultyID = %s LIMIT 1", (faculty_id,))
        return {"status": "success", "message": "Faculty HR setup saved.", "policy": hr_policy_from_row(cursor.fetchone())}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/hr-config")
def get_faculty_hr_config(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        return {
            "status": "success",
            "leave_types": get_leave_type_configs(cursor),
            "salary_components": get_salary_component_configs(cursor),
            "salary_formulas": get_salary_formula_configs(cursor),
        }
    finally:
        conn.close()


@router.post("/hr-config/salary-components")
def save_salary_component_config(
    payload: SalaryComponentConfigPayload,
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO faculty_salary_components
                (ComponentName, ComponentType, CalculationType, DefaultValue, Active, Taxable, Description)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                ComponentType = VALUES(ComponentType),
                CalculationType = VALUES(CalculationType),
                DefaultValue = VALUES(DefaultValue),
                Active = VALUES(Active),
                Taxable = VALUES(Taxable),
                Description = VALUES(Description)
            """,
            (
                payload.component_name.strip(),
                payload.component_type,
                payload.calculation_type,
                payload.default_value,
                1 if payload.active else 0,
                1 if payload.taxable else 0,
                payload.description,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Salary component saved."}
    finally:
        conn.close()


@router.post("/hr-config/formulas")
def save_salary_formula_config(
    payload: SalaryFormulaConfigPayload,
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO faculty_salary_formulas
                (FormulaName, FormulaKey, FormulaText, AppliesTo, Active, Description)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                FormulaName = VALUES(FormulaName),
                FormulaText = VALUES(FormulaText),
                AppliesTo = VALUES(AppliesTo),
                Active = VALUES(Active),
                Description = VALUES(Description)
            """,
            (
                payload.formula_name.strip(),
                payload.formula_key.strip(),
                payload.formula_text.strip(),
                payload.applies_to,
                1 if payload.active else 0,
                payload.description,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Salary formula saved."}
    finally:
        conn.close()


@router.get("/hr-summary/monthly")
def get_monthly_hr_summary(
    month: Optional[str] = Query(default=None),
    faculty_id: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    target_month = month or date.today().strftime("%Y-%m")
    month_start, month_end = get_month_date_range(target_month)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        sync_late_register(cursor, target_month)
        faculty_rows = get_faculty_list(cursor)
        if faculty_id:
            faculty_rows = [row for row in faculty_rows if str(row.get("Facultyid") or "") == str(faculty_id)]
        faculty_map = {row.get("Facultyid"): row for row in faculty_rows if row.get("Facultyid")}
        policy_map = get_hr_policy_map(cursor)
        import faculty_attendance_service as attendance
        effective_timings = attendance.timing_range(cursor,month_start.isoformat(),month_end.isoformat(),faculty_rows)

        cursor.execute(
            """
            SELECT FacultyID, OnDate, `Leave`
            FROM facultyattendance
            WHERE OnDate >= %s AND OnDate <= %s
            """,
            (month_start.isoformat(), month_end.isoformat()),
        )
        attendance_by_faculty: dict[str, list[dict]] = {}
        for row in cursor.fetchall() or []:
            fid = row.get("FacultyID")
            if fid in faculty_map:
                attendance_by_faculty.setdefault(fid, []).append(row)

        cursor.execute(
            """
            SELECT FacultyID, OnDate, MIN(OnTime) AS first_punch, MAX(OnTime) AS last_punch
            FROM biofacultyattendance
            WHERE OnDate >= %s AND OnDate <= %s
            GROUP BY FacultyID, OnDate
            """,
            (month_start.isoformat(), month_end.isoformat()),
        )
        punch_map = {(row.get("FacultyID"), row.get("OnDate")): row for row in cursor.fetchall() or []}

        cursor.execute(
            """
            SELECT FacultyID, COUNT(*) AS late_count, COALESCE(SUM(LateMinutes), 0) AS late_minutes
            FROM faculty_late_register
            WHERE OnDate >= %s AND OnDate <= %s AND LateMinutes > 0
            GROUP BY FacultyID
            """,
            (month_start.isoformat(), month_end.isoformat()),
        )
        cursor.fetchall()

        cursor.execute(
            """
            SELECT a.*,s.DaysJSON,s.PolicyJSON FROM faculty_leave_applications a
            LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id WHERE a.Status='Approved'
            """
        )
        approved_leaves=cursor.fetchall() or []
        for fid in faculty_map:
            attendance_by_faculty[fid]=payroll_attendance_rows(attendance_by_faculty.get(fid,[]),
                [r for r in approved_leaves if r['FacultyID']==fid],month_start,month_end)
        monthly_unpaid = {}
        unpaid_types={r["LeaveType"] for r in get_leave_type_configs(cursor) if not r.get("IsPaid",1)}
        monthly_leave_map: dict[str, dict[str, float]] = {}
        yearly_leave_map: dict[str, dict[str, float]] = {}
        for row in approved_leaves:
            fid = row.get("FacultyID")
            if fid not in faculty_map:
                continue
            leave_type = row.get("LeaveType") or "Leave"
            start = parse_date(str(row.get("FromDate") or ""))
            end = parse_date(str(row.get("ToDate") or ""))
            if not start or not end:
                continue
            total_days = float(row.get("TotalDays") or ((end - start).days + 1))
            yearly_leave_map.setdefault(fid, {})[leave_type] = round(float(yearly_leave_map.setdefault(fid, {}).get(leave_type) or 0) + total_days, 2)
            if end < month_start or start > month_end:
                continue
            payable_days = leave_days_in_range(row,month_start,month_end)
            snapshot=json.loads(row['PolicyJSON']) if isinstance(row.get('PolicyJSON'),str) else row.get('PolicyJSON') or {}
            unpaid=snapshot.get('classification')=='unpaid' if snapshot.get('classification') else leave_type in unpaid_types or leave_type in ('Loss Of Pay','LOP')
            if unpaid:
                monthly_unpaid[fid]=monthly_unpaid.get(fid,0)+payable_days
            monthly_leave_map.setdefault(fid,{})[leave_type]=round(float(monthly_leave_map.setdefault(fid,{}).get(leave_type) or 0)+payable_days,2)

        from faculty_leave_service import balance_data
        balance_year=month_start.year-(month_start.month<6)
        ledger_balances={r['faculty_id']:r['leave_balances'] for r in balance_data(cursor,f'{balance_year}-{str(balance_year+1)[-2:]}',as_of=month_end)}
        rows = []
        totals = {
            "faculty": len(faculty_rows),
            "present_days": 0.0,
            "leave_days": 0.0,
            "lop_days": 0.0,
            "late_beyond_allowed": 0,
            "missing_punches": 0,
            "estimated_deduction": 0.0,
            "issues": 0,
        }
        for faculty in faculty_rows:
            fid = faculty.get("Facultyid")
            policy = hr_policy_for_faculty(policy_map, fid)
            gross = policy_gross_pay(policy)
            lop_per_day = float(policy.get("lop_per_day") or 0) or round(gross / max(1, (month_end - month_start).days + 1), 2)
            attendance_rows = attendance_by_faculty.get(fid, [])
            status_counts: dict[str, int] = {}
            present_days = 0.0
            leave_days = 0.0
            absent_days = 0.0
            missing_punches = 0
            late_count = 0
            late_minutes = 0
            start_time = parse_time_value(str(policy.get("shift_start") or "09:00")) or time(9, 0)
            grace_limit = start_time.hour * 60 + start_time.minute + int(policy.get("grace_minutes") or 0)
            for row in attendance_rows:
                status = row.get("Leave") or "Unmarked"
                status_counts[status] = int(status_counts.get(status, 0)) + 1
                present_equivalent = status_present_equivalent(status)
                present_days += present_equivalent
                if status == "Half Day":
                    leave_days += 0.5
                elif status in ("On Leave", "Holiday"):
                    leave_days += 1
                elif status == "Absent":
                    absent_days += 1
                absent_days += float(row.get("uncovered_absence") or 0)
                timing = effective_timings.get((str(fid),str(row.get("OnDate"))),{})
                if status in ("Present", "Half Day", "On Duty", "Work From Home"):
                    if not timing.get("first_punch"):
                        missing_punches += 1
                    day_late = timing.get("late_minutes") or 0
                    if day_late:
                        late_count += 1
                        late_minutes += day_late

            month_leaves = monthly_leave_map.get(fid, {})
            yearly_leaves = yearly_leave_map.get(fid, {})
            leave_balances={item['leave_type']:item['balance'] for item in ledger_balances.get(fid,[])}
            over_quota_days=sum(max(0,-balance) for balance in leave_balances.values())

            explicit_lop = float(monthly_unpaid.get(fid,0))
            late_allowed = int(policy.get("late_allowed_per_month") or 0)
            late_extra = max(0, late_count - late_allowed)
            late_rule = policy.get("late_deduction_rule") or "Warn after limit"
            late_lop_days = 0.0
            late_deduction = 0.0
            if late_extra and late_rule == "Half Day after limit":
                late_lop_days = late_extra * 0.5
            elif late_extra and late_rule == "LOP after limit":
                late_lop_days = float(late_extra)
            elif late_extra and late_rule == "Per minute deduction":
                hourly_rate = float(policy.get("extra_hour_rate") or 0) or round(lop_per_day / max(1, float(policy.get("full_day_hours") or 7.5)), 2)
                late_deduction = round((late_minutes / 60) * hourly_rate, 2)

            lop_days = round(explicit_lop + absent_days + late_lop_days, 2)
            estimated_deduction = round((lop_days * lop_per_day) + late_deduction, 2)
            issues = []
            if over_quota_days:
                issues.append(f"{over_quota_days:g} leave day(s) over quota")
            if late_extra:
                issues.append(f"{late_extra} late beyond allowed")
            if missing_punches:
                issues.append(f"{missing_punches} missing punch")
            if absent_days:
                issues.append(f"{absent_days:g} absent day(s)")
            schedule_reviews=sum(t.get('needs_schedule_review',False) for (employee,_),t in effective_timings.items() if employee==str(fid))
            if schedule_reviews:
                issues.append(f"{schedule_reviews} attendance schedule exception(s) require review; lateness is undetermined")

            totals["present_days"] += present_days
            totals["leave_days"] += leave_days
            totals["lop_days"] += lop_days
            totals["late_beyond_allowed"] += late_extra
            totals["missing_punches"] += missing_punches
            totals["estimated_deduction"] += estimated_deduction
            totals["issues"] += len(issues)

            rows.append(
                {
                    "faculty_id": fid,
                    "faculty_name": faculty.get("FullName") or fid,
                    "department": faculty.get("department"),
                    "designation": faculty.get("Designation"),
                    "policy_mode": "Default" if policy.get("use_default") else "Custom",
                    "basic_pay": float(policy.get("basic_pay") or 0),
                    "hra": float(policy.get("hra") or 0),
                    "ta": float(policy.get("ta") or 0),
                    "da": float(policy.get("da") or 0),
                    "other_allowance": float(policy.get("other_allowance") or 0),
                    "gross_pay": gross,
                    "lop_per_day": lop_per_day,
                    "working_days": len(attendance_rows),
                    "present_days": round(present_days, 2),
                    "leave_days": round(leave_days, 2),
                    "absent_days": round(absent_days, 2),
                    "monthly_leaves": month_leaves,
                    "leave_balances": leave_balances,
                    "lop_days": lop_days,
                    "late_count": late_count,
                    "late_allowed": late_allowed,
                    "late_beyond_allowed": late_extra,
                    "late_minutes": late_minutes,
                    "missing_punches": missing_punches,
                    "estimated_deduction": estimated_deduction,
                    "status_counts": status_counts,
                    "issues": issues,
                }
            )
        conn.commit()
        totals["present_days"] = round(totals["present_days"], 2)
        totals["leave_days"] = round(totals["leave_days"], 2)
        totals["lop_days"] = round(totals["lop_days"], 2)
        totals["estimated_deduction"] = round(totals["estimated_deduction"], 2)
        rows.sort(key=lambda row: (len(row.get("issues") or []) == 0, row.get("faculty_name") or ""))
        return {"status": "success", "month": target_month, "summary": totals, "rows": rows}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/workflow/board")
def get_faculty_workflow_board(source: str = Query("", max_length=60), user: dict = Depends(require_roles("admin", "faculty", "examsmanager"))):
    if user.get("role") == "examsmanager" and not source.startswith(("SP:", "StudentPerformance:")):
        raise HTTPException(403, "Exam managers may access student performance tasks only.")
    if source:
        conn = database.get_db_connection()
        if not conn:
            raise HTTPException(500, "Database connection failed")
        try:
            ensure_faculty_hrm_tables(conn)
            cursor = conn.cursor(dictionary=True)
            cursor.execute("SELECT * FROM faculty_hrm_tasks WHERE Source=%s ORDER BY id DESC", (source,))
            tasks = cursor.fetchall()
            for task in tasks:
                task["performance_plan"] = decode_plan(task.pop("PerformancePlanJSON", None))
            return {"tasks": tasks, "task_statuses": WORKFLOW_TASK_STATUSES, "priorities": WORKFLOW_PRIORITIES}
        finally:
            conn.close()
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    salary_month = date.today().strftime("%Y-%m")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        faculty_rows = get_faculty_list(cursor)
        active_faculty = [row for row in faculty_rows if row.get("Active")]

        cursor.execute(
            """
            SELECT
                t.id,
                t.FacultyID,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
                t.TaskType,
                t.TaskTitle,
                t.OwnerName,
                t.DueDate,
                t.Priority,
                t.Status,
                t.Source,
                t.Notes,
                t.CreatedBy,
                t.CreatedOn,
                t.UpdatedOn
            FROM faculty_hrm_tasks t
            LEFT JOIN faculty f ON f.Facultyid = t.FacultyID
            ORDER BY
                FIELD(t.Status, 'Open', 'In Progress', 'Waiting', 'Done', 'Cancelled'),
                FIELD(t.Priority, 'Urgent', 'High', 'Normal', 'Low'),
                COALESCE(t.DueDate, '9999-12-31'),
                t.id DESC
            LIMIT 80
            """
        )
        tasks = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                a.id,
                a.FacultyID,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
                a.LeaveType,
                a.FromDate,
                a.ToDate,
                a.TotalDays,
                a.SessionMode,
                a.Reason,
                a.AppliedOn
            FROM faculty_leave_applications a
            LEFT JOIN faculty f ON f.Facultyid = a.FacultyID
            WHERE a.Status = 'Pending'
            ORDER BY a.AppliedOn ASC, a.id ASC
            LIMIT 20
            """
        )
        pending_leaves = cursor.fetchall()

        documents = build_faculty_document_rows(cursor)
        document_alerts = [
            row for row in documents
            if row.get("is_expired") or row.get("needs_attention")
        ][:20]

        cursor.execute(
            """
            SELECT COUNT(DISTINCT FacultyID) AS generated_count
            FROM faculty_salary_slips
            WHERE SalaryMonth = %s
            """,
            (salary_month,),
        )
        generated_count = int((cursor.fetchone() or {}).get("generated_count") or 0)
        active_count = len(active_faculty)

        cursor.execute(
            """
            SELECT FacultyID, SalaryMonth, NetPay, GeneratedOn
            FROM faculty_salary_slips
            WHERE SalaryMonth = %s
            ORDER BY GeneratedOn DESC
            LIMIT 8
            """,
            (salary_month,),
        )
        recent_salary_slips = cursor.fetchall()

        open_statuses = {"Open", "In Progress", "Waiting"}
        open_tasks = [task for task in tasks if task.get("Status") in open_statuses]
        urgent_tasks = [task for task in open_tasks if task.get("Priority") in {"High", "Urgent"}]
        completed_tasks = [task for task in tasks if task.get("Status") == "Done"]

        system_queues = [
            {
                "queue": "Leave Approvals",
                "count": len(pending_leaves),
                "href": "FacultyLeaves.html",
                "tone": "warning" if pending_leaves else "good",
            },
            {
                "queue": "Document Review",
                "count": len(document_alerts),
                "href": "FacultyDocumentVault.html",
                "tone": "warning" if document_alerts else "good",
            },
            {
                "queue": "Salary Slips Pending",
                "count": max(0, active_count - generated_count),
                "href": "FacultyPayroll.html",
                "tone": "warning" if active_count > generated_count else "good",
            },
            {
                "queue": "Open HR Tasks",
                "count": len(open_tasks),
                "href": "FacultyHRM.html",
                "tone": "warning" if open_tasks else "good",
            },
        ]

        return {
            "status": "success",
            "task_types": WORKFLOW_TASK_TYPES,
            "task_statuses": WORKFLOW_TASK_STATUSES,
            "priorities": WORKFLOW_PRIORITIES,
            "tasks": tasks,
            "pending_leaves": pending_leaves,
            "document_alerts": document_alerts,
            "payroll": {
                "salary_month": salary_month,
                "active_faculty": active_count,
                "generated_slips": generated_count,
                "pending_slips": max(0, active_count - generated_count),
                "recent_slips": recent_salary_slips,
            },
            "system_queues": system_queues,
            "summary": {
                "open_tasks": len(open_tasks),
                "urgent_tasks": len(urgent_tasks),
                "completed_tasks": len(completed_tasks),
                "pending_leaves": len(pending_leaves),
                "document_alerts": len(document_alerts),
                "salary_slips_pending": max(0, active_count - generated_count),
            },
        }
    finally:
        conn.close()


@router.post("/workflow/tasks")
def create_faculty_workflow_task(
    payload: FacultyWorkflowTaskPayload,
    user: dict = Depends(require_roles("admin", "faculty", "examsmanager")),
):
    if user.get("role") == "examsmanager" and not payload.performance_plan:
        raise HTTPException(403, "A structured student performance plan is required.")
    task_type = normalize_status(payload.task_type, WORKFLOW_TASK_TYPES, "task type")
    status = normalize_status(payload.status, WORKFLOW_TASK_STATUSES, "task status")
    priority = normalize_status(payload.priority, WORKFLOW_PRIORITIES, "task priority")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        if payload.performance_plan:
            check_plan_student(cursor, payload.performance_plan)
            if payload.source != performance_scope(payload.performance_plan.student_id, payload.performance_plan.academic_year):
                raise HTTPException(422, "Student performance scope does not match the plan.")
        if payload.faculty_id:
            cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (payload.faculty_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Faculty not found.")
        cursor.execute(
            """
            INSERT INTO faculty_hrm_tasks
                (FacultyID, TaskType, TaskTitle, OwnerName, DueDate, Priority, Status, Source, Notes, CreatedBy, PerformancePlanJSON)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.faculty_id or None,
                task_type,
                payload.task_title.strip(),
                payload.owner_name or None,
                payload.due_date or None,
                priority,
                status,
                payload.source or "Manual",
                payload.notes or None,
                user.get("username"),
                payload.performance_plan.model_dump_json() if payload.performance_plan else None,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Faculty HR task created.", "task_id": cursor.lastrowid}
    finally:
        conn.close()


@router.put("/workflow/tasks/{task_id}")
def update_faculty_workflow_task(
    task_id: int,
    payload: FacultyWorkflowTaskPayload,
    user: dict = Depends(require_roles("admin", "faculty", "examsmanager")),
):
    if user.get("role") == "examsmanager" and not payload.performance_plan:
        raise HTTPException(403, "A structured student performance plan is required.")
    task_type = normalize_status(payload.task_type, WORKFLOW_TASK_TYPES, "task type")
    status = normalize_status(payload.status, WORKFLOW_TASK_STATUSES, "task status")
    priority = normalize_status(payload.priority, WORKFLOW_PRIORITIES, "task priority")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id, Source, PerformancePlanJSON FROM faculty_hrm_tasks WHERE id = %s LIMIT 1 FOR UPDATE", (task_id,))
        existing_task = cursor.fetchone()
        if not existing_task:
            raise HTTPException(status_code=404, detail="Task not found.")
        if user.get("role") == "examsmanager" and not str(existing_task.get("Source") or "").startswith(("SP:", "StudentPerformance:")):
            raise HTTPException(403, "Exam managers cannot update other HR tasks.")
        if existing_task.get("PerformancePlanJSON") and payload.source != existing_task["Source"]:
            raise HTTPException(422, "Structured student tasks must retain their original student/year scope.")
        if payload.performance_plan:
            check_plan_student(cursor, payload.performance_plan)
            expected = performance_scope(payload.performance_plan.student_id, payload.performance_plan.academic_year)
            if payload.source != expected or existing_task["Source"] != expected:
                raise HTTPException(422, "A task cannot be reassigned to another student or academic year.")
        cursor.execute(
            """
            UPDATE faculty_hrm_tasks
            SET FacultyID=%s, TaskType=%s, TaskTitle=%s, OwnerName=%s, DueDate=%s,
                Priority=%s, Status=%s, Source=%s, Notes=%s, PerformancePlanJSON=%s
            WHERE id=%s
            """,
            (
                payload.faculty_id or None,
                task_type,
                payload.task_title.strip(),
                payload.owner_name or None,
                payload.due_date or None,
                priority,
                status,
                payload.source or "Manual",
                payload.notes or None,
                payload.performance_plan.model_dump_json() if payload.performance_plan else existing_task.get("PerformancePlanJSON"),
                task_id,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Faculty HR task updated."}
    finally:
        conn.close()


@router.delete("/workflow/tasks/{task_id}")
def delete_faculty_workflow_task(
    task_id: int,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("DELETE FROM faculty_hrm_tasks WHERE id = %s", (task_id,))
        conn.commit()
        return {"status": "success", "message": "Faculty HR task deleted."}
    finally:
        conn.close()


@router.get("/profile360/{faculty_id}")
def get_faculty_profile_360(
    faculty_id: str,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        return {"status": "success", **build_faculty_profile_360(cursor, faculty_id)}
    finally:
        conn.close()


@router.get("/documents")
def get_faculty_documents(
    faculty_id: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        if faculty_id:
            cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Faculty not found.")
        rows = build_faculty_document_rows(cursor, faculty_id)
        today_value = date.today()
        reminders = [
            row for row in rows
            if row.get("is_expired")
            or row.get("needs_attention")
            or (parse_date(str(row.get("RenewalReminderDate") or "")) and parse_date(str(row.get("RenewalReminderDate") or "")) <= today_value + timedelta(days=30))
        ]
        return {"status": "success", "documents": rows, "reminders": reminders, "document_types": DOCUMENT_TYPES, "permissions": {"admin": user.get("role") == "admin"}}
    finally:
        conn.close()


def validate_faculty_document_dates(issue_date: str, expiry_date: str, reminder_date: str):
    dates = []
    for label, value in (("Issue", issue_date), ("Expiry", expiry_date), ("Reminder", reminder_date)):
        try:
            if value and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                raise ValueError("Use an ISO calendar date")
            dates.append(date.fromisoformat(value) if value else None)
        except ValueError:
            raise HTTPException(status_code=400, detail=f"{label} date must be a valid YYYY-MM-DD date.")
    issue, expiry, reminder = dates
    if issue and expiry and expiry < issue:
        raise HTTPException(status_code=400, detail="Expiry date cannot be before issue date.")
    if reminder and expiry and reminder > expiry:
        raise HTTPException(status_code=400, detail="Reminder date cannot be after expiry date.")


@router.post("/documents/upload")
async def upload_faculty_document(
    faculty_id: str = Form(...),
    document_type: str = Form(...),
    title: str = Form(default=""),
    issue_date: str = Form(default=""),
    expiry_date: str = Form(default=""),
    renewal_reminder_date: str = Form(default=""),
    remarks: str = Form(default=""),
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    if document_type not in DOCUMENT_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid document type. Allowed: {', '.join(DOCUMENT_TYPES)}")
    validate_faculty_document_dates(issue_date, expiry_date, renewal_reminder_date)
    if not file or not file.filename:
        raise HTTPException(status_code=400, detail="Choose a document file first.")
    file_bytes = await file.read(10 * 1024 * 1024 + 1)
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File is too large. Keep uploads within 10 MB.")

    if document_type == "Certificate":
        valid_content = (
            file.content_type == "application/pdf" and file_bytes.startswith(b"%PDF-")
            or file.content_type == "image/png" and file_bytes.startswith(b"\x89PNG\r\n\x1a\n")
            or file.content_type == "image/jpeg" and file_bytes.startswith(b"\xff\xd8\xff")
        )
        if not valid_content:
            raise HTTPException(status_code=400, detail="Academic certificates must be valid PDF, PNG or JPEG files.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        cursor.execute(
            """
            INSERT INTO faculty_document_vault
                (FacultyID, DocumentType, Title, FileName, MimeType, FileSize, IssueDate, ExpiryDate, RenewalReminderDate, Remarks, UploadedBy, ActualFile)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                faculty_id,
                document_type,
                title or None,
                file.filename,
                file.content_type or "application/octet-stream",
                len(file_bytes),
                issue_date or None,
                expiry_date or None,
                renewal_reminder_date or None,
                remarks or None,
                user.get("username"),
                file_bytes,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Faculty document uploaded.", "document_id": cursor.lastrowid}
    finally:
        conn.close()


@router.get("/documents/backup/export")
def export_faculty_document_backup(
    faculty_id: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        params: list = []
        where_sql = ""
        if faculty_id:
            cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Faculty not found.")
            where_sql = "WHERE d.FacultyID = %s"
            params.append(faculty_id)
        cursor.execute(
            f"""
            SELECT
                d.id,
                d.FacultyID,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
                f.department,
                f.Designation,
                d.DocumentType,
                d.Title,
                d.FileName,
                d.MimeType,
                d.FileSize,
                d.IssueDate,
                d.ExpiryDate,
                d.RenewalReminderDate,
                d.Remarks,
                d.UploadedBy,
                d.UploadedOn,
                d.VerificationStatus, d.VerifiedBy, d.UpdatedOn, d.HistoryJSON,
                d.ActualFile
            FROM faculty_document_vault d
            LEFT JOIN faculty f ON f.Facultyid = d.FacultyID
            {where_sql}
            ORDER BY d.FacultyID, d.DocumentType, d.id
            """,
            tuple(params),
        )
        rows = cursor.fetchall()
        archive = io.BytesIO()
        manifest_documents = []
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zip_file:
            for row in rows:
                original_name = _safe_backup_name(row.get("FileName") or f"document-{row.get('id')}")
                faculty_folder = _safe_backup_name(row.get("FacultyID") or "unknown-faculty")
                backup_path = f"files/{faculty_folder}/{_faculty_certificate_id(row.get('id'))}-{original_name}"
                file_bytes = row.get("ActualFile") or b""
                zip_file.writestr(backup_path, file_bytes)
                entry = _backup_manifest_row(row, backup_path)
                cursor.execute("SELECT id,FileName,MimeType,ActualFile,ReplacedBy,ReplacedOn FROM faculty_document_versions WHERE DocumentID=%s ORDER BY id", (row["id"],))
                entry["versions"] = []
                for version in cursor.fetchall():
                    version_path = f"versions/{row['id']}/{version['id']}-{_safe_backup_name(version.get('FileName'))}"
                    zip_file.writestr(version_path, version.get("ActualFile") or b"")
                    entry["versions"].append({"original_version_id": version["id"], "backup_path": version_path,
                        "file_name": version.get("FileName"), "mime_type": version.get("MimeType"),
                        "replaced_by": version.get("ReplacedBy"), "replaced_on": str(version.get("ReplacedOn") or "")})
                manifest_documents.append(entry)
            manifest = {
                "format": "faculty-document-vault-backup",
                "version": 1,
                "exported_at": datetime.now().replace(microsecond=0).isoformat(sep=" "),
                "exported_by": user.get("username") or "admin",
                "faculty_id": faculty_id or "",
                "document_count": len(manifest_documents),
                "documents": manifest_documents,
            }
            zip_file.writestr("manifest.json", json.dumps(manifest, default=_json_default, indent=2))
            zip_file.writestr(
                "README.txt",
                "Faculty Document Vault backup. Restore using FacultyDocumentVault.html Import Backup.\n"
                "manifest.json identifies every certificate and the matching file path.\n",
            )
        archive.seek(0)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        scope = _safe_backup_name(faculty_id, "all-faculty") if faculty_id else "all-faculty"
        file_name = f"faculty-document-vault-{scope}-{stamp}.zip"
        headers = {"Content-Disposition": f"attachment; filename=\"{file_name}\""}
        return Response(content=archive.getvalue(), media_type="application/zip", headers=headers)
    finally:
        conn.close()


@router.post("/documents/backup/import")
async def import_faculty_document_backup(
    backup_file: UploadFile = File(...),
    skip_duplicates: bool = Form(default=True),
    preview: bool = Form(default=False),
    user: dict = Depends(require_roles("admin")),
):
    if not backup_file or not backup_file.filename:
        raise HTTPException(status_code=400, detail="Choose a Faculty Document Vault backup ZIP first.")
    content = await backup_file.read(500 * 1024 * 1024 + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Backup file is empty.")
    if len(content) > 500 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Backup is too large. Keep imports within 500 MB.")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="Invalid backup ZIP file.") from exc
    if "manifest.json" not in archive.namelist():
        raise HTTPException(status_code=400, detail="manifest.json not found in backup ZIP.")
    if archive.getinfo("manifest.json").file_size > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Backup manifest exceeds 5 MB.")
    try:
        manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Unable to read manifest.json.") from exc
    if not isinstance(manifest, dict) or manifest.get("format") != "faculty-document-vault-backup":
        raise HTTPException(status_code=400, detail="This is not a Faculty Document Vault backup.")
    documents = manifest.get("documents") or []
    if not isinstance(documents, list) or any(not isinstance(item, dict) for item in documents):
        raise HTTPException(status_code=400, detail="Backup documents must be a list of objects.")
    if any(info.file_size > 25 * 1024 * 1024 for info in archive.infolist()) or sum(info.file_size for info in archive.infolist()) > 500 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Uncompressed backup exceeds size limits.")
    if len(documents) > 2000:
        raise HTTPException(status_code=400, detail="Backup contains too many documents. Limit is 2000.")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    imported = 0
    skipped_duplicates = 0
    skipped_missing_faculty = 0
    skipped_invalid = 0
    errors: list[str] = []
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        archive_names = set(archive.namelist())
        for item in documents:
            faculty_id = str(item.get("faculty_id") or "").strip()
            backup_path = str(item.get("backup_path") or "").strip().replace("\\", "/")
            file_name = str(item.get("file_name") or Path(backup_path).name or "certificate-file").strip()
            document_type = str(item.get("document_type") or "Other").strip()
            if document_type not in DOCUMENT_TYPES:
                document_type = "Other"
            if not faculty_id or not backup_path or backup_path not in archive_names or backup_path.startswith("/") or ":" in backup_path or ".." in backup_path.split("/"):
                skipped_invalid += 1
                continue
            cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s LIMIT 1", (faculty_id,))
            if not cursor.fetchone():
                skipped_missing_faculty += 1
                continue
            file_bytes = archive.read(backup_path)
            if not file_bytes:
                skipped_invalid += 1
                continue
            if len(file_bytes) > 25 * 1024 * 1024:
                skipped_invalid += 1
                errors.append(f"Skipped {file_name}: file is larger than 25 MB.")
                continue
            if skip_duplicates:
                cursor.execute(
                    """
                    SELECT id FROM faculty_document_vault
                    WHERE FacultyID = %s AND DocumentType = %s AND FileName = %s AND FileSize = %s
                        AND SHA2(ActualFile,256) = %s
                    LIMIT 1
                    """,
                    (faculty_id, document_type, file_name, len(file_bytes), hashlib.sha256(file_bytes).hexdigest()),
                )
                if cursor.fetchone():
                    skipped_duplicates += 1
                    continue
            try:
                validate_faculty_document_dates(str(item.get("issue_date") or ""), str(item.get("expiry_date") or ""), str(item.get("renewal_reminder_date") or ""))
            except HTTPException as exc:
                skipped_invalid += 1
                errors.append(f"Skipped {file_name}: {exc.detail}")
                continue
            versions = item.get("versions") or []
            history = item.get("history") or []
            if (not isinstance(versions, list) or len(versions) > 1000 or not isinstance(history, list)
                    or any(not isinstance(event, dict) for event in history)):
                skipped_invalid += 1
                errors.append(f"Skipped {file_name}: invalid version history.")
                continue
            version_files = []
            invalid_version = False
            for version in versions:
                if not isinstance(version, dict):
                    invalid_version = True
                    break
                path = str(version.get("backup_path") or "").replace("\\", "/")
                if not path or path not in archive_names or path.startswith("/") or ":" in path or ".." in path.split("/"):
                    invalid_version = True
                    break
                data = archive.read(path)
                if not data:
                    invalid_version = True
                    break
                version_files.append((version, data))
            if invalid_version:
                skipped_invalid += 1
                errors.append(f"Skipped {file_name}: invalid original version file.")
                continue
            verification = item.get("verification_status") or "Pending"
            if not isinstance(verification, str) or verification not in {"Pending", "Verified", "Rejected", "Requires correction"}:
                skipped_invalid += 1
                errors.append(f"Skipped {file_name}: invalid verification status.")
                continue
            if verification != "Pending" and not item.get("verified_by"):
                verification = "Pending"
            if preview:
                imported += 1
                continue
            cursor.execute(
                """
                INSERT INTO faculty_document_vault
                    (FacultyID, DocumentType, Title, FileName, MimeType, FileSize,
                     IssueDate, ExpiryDate, RenewalReminderDate, Remarks, UploadedBy, UploadedOn, ActualFile)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, COALESCE(%s, CURRENT_TIMESTAMP), %s)
                """,
                (
                    faculty_id,
                    document_type,
                    str(item.get("title") or "")[:180] or None,
                    file_name[:255],
                    str(item.get("mime_type") or "application/octet-stream")[:120],
                    len(file_bytes),
                    str(item.get("issue_date") or "")[:20] or None,
                    str(item.get("expiry_date") or "")[:20] or None,
                    str(item.get("renewal_reminder_date") or "")[:20] or None,
                    str(item.get("remarks") or "")[:300] or None,
                    str(item.get("uploaded_by") or user.get("username") or "admin")[:60],
                    str(item.get("uploaded_on") or "") or None,
                    file_bytes,
                ),
            )
            new_document_id = cursor.lastrowid
            version_ids = {}
            for version, data in version_files:
                cursor.execute("""INSERT INTO faculty_document_versions(DocumentID,FileName,MimeType,ActualFile,ReplacedBy,ReplacedOn)
                    VALUES(%s,%s,%s,%s,%s,COALESCE(%s,CURRENT_TIMESTAMP))""",
                    (new_document_id, str(version.get("file_name") or "original")[:255],
                     str(version.get("mime_type") or "application/octet-stream")[:120], data,
                     str(version.get("replaced_by") or "")[:60], str(version.get("replaced_on") or "") or None))
                version_ids[str(version.get("original_version_id"))] = cursor.lastrowid
            for event in history:
                if "version_id" in event:
                    previous_id = event.pop("version_id")
                    if str(previous_id) in version_ids:
                        event["version_id"] = version_ids[str(previous_id)]
                    else:
                        event["source_version_id"] = previous_id
            history.append({"at": datetime.now().isoformat(), "by": user.get("username"), "action": "Restored certificate backup",
                            "source_certificate_id": item.get("certificate_id"), "source_document_id": item.get("original_db_id")})
            cursor.execute("UPDATE faculty_document_vault SET VerificationStatus=%s,VerifiedBy=%s,UpdatedOn=%s,HistoryJSON=%s WHERE id=%s",
                (verification, str(item.get("verified_by") or "")[:60] or None, str(item.get("updated_on") or "")[:30] or None,
                 json.dumps(history), new_document_id))
            imported += 1
        conn.commit()
        return {
            "status": "success",
            "message": f"{'Ready to import' if preview else 'Imported'} {imported} document(s).",
            "preview": preview,
            "imported": imported,
            "skipped_duplicates": skipped_duplicates,
            "skipped_missing_faculty": skipped_missing_faculty,
            "skipped_invalid": skipped_invalid,
            "errors": errors[:20],
        }
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=f"Import failed: {exc}") from exc
    finally:
        try:
            archive.close()
        except Exception:
            pass
        conn.close()


@router.get("/documents/{document_id}/download")
def download_faculty_document(
    document_id: int,
    inline: bool = Query(default=False),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT FileName, MimeType, ActualFile
            FROM faculty_document_vault
            WHERE id = %s
            LIMIT 1
            """,
            (document_id,),
        )
        row = cursor.fetchone()
        if not row or row.get("ActualFile") is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        safe_name = _safe_backup_name(row.get("FileName"), f"document-{document_id}")
        mime = row.get("MimeType") or "application/octet-stream"
        disposition = "inline" if inline and mime in {"application/pdf", "image/png", "image/jpeg"} else "attachment"
        headers = {"Content-Disposition": f'{disposition}; filename="{safe_name}"', "X-Content-Type-Options": "nosniff",
                   "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
                   "Content-Security-Policy": "sandbox; default-src 'none'", "X-Frame-Options": "SAMEORIGIN"}
        return Response(content=row.get("ActualFile"), media_type=mime, headers=headers)
    finally:
        conn.close()


@router.delete("/documents/{document_id}")
def delete_faculty_document(
    document_id: int,
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM faculty_document_vault WHERE id = %s LIMIT 1", (document_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Document not found.")
        cursor.execute("DELETE FROM faculty_document_vault WHERE id = %s", (document_id,))
        conn.commit()
        return {"status": "success", "message": "Document deleted."}
    finally:
        conn.close()


@router.get("/attendance/day")
def get_faculty_attendance_day(
    on_date: str = Query(...),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.day(on_date, user)


@router.post("/attendance/save")
def save_faculty_attendance(
    payload: SaveAttendancePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.save_day(payload, user)


@router.post("/attendance/face/apply")
def apply_faculty_face_attendance(
    payload: ApplyFaceAttendancePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.save_day(payload, user, face_only=True)


@router.get("/attendance/periods")
def get_faculty_period_attendance(
    on_date: str = Query(...),
    period_count: int = Query(default=8, ge=1, le=12),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.periods(on_date, period_count, user)


@router.post("/attendance/periods/save")
def save_faculty_period_attendance(
    payload: SaveFacultyPeriodAttendancePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.save_periods(payload, user)


@router.get("/attendance/monthly")
def get_faculty_monthly_attendance(
    academic_year: Optional[str] = Query(default=None),
    start_month: int = Query(default=6, ge=1, le=12),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        target_year = (academic_year or get_current_academic_year(cursor) or "").strip()
        months = build_academic_months(target_year, start_month)
        if not target_year:
            target_year = f"{months[0]['year']}-{months[-1]['year']}"
        month_keys = [month["key"] for month in months]
        max_days = {month["key"]: int(month["max_days"] or 31) for month in months}
        import faculty_attendance_service as attendance
        faculty_rows = attendance.visible(cursor, user, get_faculty_list(cursor))

        placeholders = ", ".join(["%s"] * len(month_keys))
        cursor.execute(
            f"""
            SELECT FacultyID, MonthKey, WorkingDays, PresentDays
            FROM faculty_monthly_attendance
            WHERE AcademicYear = %s AND MonthKey IN ({placeholders})
            """,
            tuple([target_year, *month_keys]),
        )
        monthly_map: dict[str, dict[str, dict]] = {}
        working_days = {month_key: 0.0 for month_key in month_keys}
        for row in cursor.fetchall():
            faculty_id = row.get("FacultyID")
            month_key = row.get("MonthKey")
            if not faculty_id or month_key not in max_days:
                continue
            working = normalize_day_value(row.get("WorkingDays"), max_days[month_key])
            present = normalize_day_value(row.get("PresentDays"), max_days[month_key])
            monthly_map.setdefault(faculty_id, {})[month_key] = {"working": working, "present": min(present, working or present)}
            working_days[month_key] = max(float(working_days.get(month_key) or 0), working)

        manual_months = {(fid, key) for fid, values in monthly_map.items() for key in values}
        cursor.execute(
            """
            SELECT FacultyID, OnDate, `Leave`
            FROM facultyattendance
            WHERE OnDate >= %s AND OnDate <= %s
            """,
            (f"{month_keys[0]}-01", f"{month_keys[-1]}-31"),
        )
        daily_rows = cursor.fetchall()
        cursor.execute("SELECT a.FacultyID,a.FromDate,a.ToDate,a.SessionMode,a.LeaveType,s.DaysJSON FROM faculty_leave_applications a LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id WHERE a.Status='Approved' AND FromDate <= %s AND ToDate >= %s", (f"{month_keys[-1]}-{max_days[month_keys[-1]]}", f"{month_keys[0]}-01"))
        approved_rows = cursor.fetchall()
        for row in reconcile_rows(daily_rows, approved_rows, f"{month_keys[0]}-01", f"{month_keys[-1]}-{max_days[month_keys[-1]]}"):
            faculty_id = row.get("FacultyID")
            on_date = str(row.get("OnDate") or "")
            month_key = on_date[:7]
            if not faculty_id or month_key not in max_days or (faculty_id, month_key) in manual_months:
                continue
            bucket = monthly_map.setdefault(faculty_id, {}).setdefault(month_key, {"working": 0.0, "present": 0.0})
            bucket["working"] += 1
            bucket["present"] += status_present_equivalent(row.get("Leave") or "")
            working_days[month_key] = max(float(working_days.get(month_key) or 0), float(bucket["working"] or 0))

        rows = []
        for faculty in faculty_rows:
            faculty_id = faculty.get("Facultyid")
            month_values = {}
            for month_key in month_keys:
                saved = monthly_map.get(faculty_id, {}).get(month_key, {})
                month_values[month_key] = normalize_day_value(saved.get("present"), max_days[month_key])
            rows.append({**faculty, "months": month_values, "month_sources": {key: "manual" if (faculty_id,key) in manual_months else "daily" for key in month_keys}})

        return {
            "status": "success",
            "academic_year": target_year,
            "start_month": start_month,
            "revision": attendance.monthly_revision(cursor,target_year,start_month),
            "months": months,
            "working_days": working_days,
            "rows": rows,
        }
    finally:
        conn.close()


@router.post("/attendance/monthly/save")
def save_faculty_monthly_attendance(
    payload: SaveFacultyMonthlyAttendancePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.save_monthly(payload, user)


@router.get("/attendance/summary")
def get_faculty_attendance_summary(
    faculty_id: Optional[str] = Query(default=None),
    month: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    first,last=get_month_date_range(month or attendance.today().strftime("%Y-%m"))
    data=attendance.analytics(first.isoformat(),last.isoformat(),user)
    with attendance.read() as cursor:
        faculty={str(f['Facultyid']):f for f in attendance.visible(cursor,user,get_faculty_list(cursor))}
    items=[]
    for row in data['summary']:
        if faculty_id and row['faculty_id']!=faculty_id:continue
        f=faculty.get(str(row['faculty_id']),{})
        items.append(dict(faculty_id=row['faculty_id'],faculty_name=row['name'],department=f.get('department'),designation=f.get('Designation'),
            working_days=row['working_days'],present_days=row['present_days'],leave_days=row['counts']['On Leave']+.5*row['counts']['Half Day'],
            absent_days=row['counts']['Absent'],late_days=row['late_days'],status_counts=row['counts'],attendance_percentage=row['percentage'],calendar_unknown=row['calendar_unknown']))
    return dict(status='success',summary=items,calendar_note=data['calendar_note'])


@router.get("/attendance/late-register")
def get_faculty_late_register(
    month: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_attendance_service as attendance
    return attendance.late_register(month or attendance.today().strftime("%Y-%m"), user)


@router.get("/leaves/applications")
def get_leave_applications(
    faculty_id: Optional[str] = None, status: Optional[str] = None,
    search: str = Query('', max_length=200), department: str = '', designation: str = '',
    leave_type: str = '', from_date: Optional[str] = None, to_date: Optional[str] = None,
    academic_year: Optional[str] = None, page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200), sort: str = 'recent', queue: bool = False,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_leave_service as leaves
    return leaves.applications(user, faculty_id=faculty_id, status=status, search=search,
        department=department, designation=designation, leave_type=leave_type,
        from_date=from_date, to_date=to_date, academic_year=academic_year,
        page=page, page_size=page_size, sort=sort, queue=queue)


@router.post("/leaves/applications")
def create_leave_application(payload: LeaveApplicationPayload, user: dict = Depends(require_roles("admin", "faculty"))):
    import faculty_leave_service as leaves
    return leaves.create(payload, user)


@router.put("/leaves/applications/{application_id}")
def update_leave_application_status(application_id: int, payload: LeaveDecisionPayload,
    user: dict = Depends(require_roles("admin", "faculty"))):
    import faculty_leave_service as leaves
    return leaves.decide(application_id, payload, user)


@router.get("/leaves/balances")
def get_leave_balances(user: dict = Depends(require_roles("admin", "faculty")),
    academic_year: Optional[str] = None, faculty_id: Optional[str] = None,
    page: int = 1, page_size: int = 50, search: str = '', department: str = '',
    designation: str = '', leave_type: str = ''):
    import faculty_leave_service as leaves
    if page<1 or not 1<=page_size<=200:
        raise HTTPException(422,'Invalid balance pagination')
    with leaves.transaction() as cursor:
        if user.get('role') != 'admin':
            own=leaves.identity(cursor,user)
            if not own or (faculty_id and faculty_id!=own):
                raise HTTPException(403, 'Faculty identity is not configured or is outside your scope')
            faculty_id=own
        year=academic_year or get_current_academic_year(cursor)
        try:
            rows=leaves.balance_data(cursor,year,faculty_id)
        except ValueError as exc:
            raise HTTPException(400,str(exc)) from exc
        rows=[r for r in rows if (not search or search.casefold() in (r['faculty_name']+' '+r['faculty_id']).casefold())
            and (not department or r['department']==department) and (not designation or r['designation']==designation)]
        if leave_type:
            for row in rows:
                row['leave_balances']=[item for item in row['leave_balances'] if item['leave_type']==leave_type]
        by_type={}
        for row in rows:
            for item in row['leave_balances']:
                bucket=by_type.setdefault(item['leave_type'],dict(balance=0,allotted=0,count=0))
                bucket['balance']+=item['available'];bucket['allotted']+=item['allotted'];bucket['count']+=1
        average=sum(sum(b['available'] for b in r['leave_balances']) for r in rows)/len(rows) if rows else None
        return {"status":"success","academic_year":year,"total":len(rows),"page":page,"page_size":page_size,
            "summary":{"average":average,"by_type":by_type},"balances":rows[(page-1)*page_size:page*page_size]}


@router.get("/leaves/config")
def get_leave_config(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        academic_year = get_current_academic_year(cursor)
        cursor.execute(
            """
            SELECT
                a.id,
                a.FacultyID,
                CONCAT(COALESCE(f.Faculty_Name, ''), ' ', COALESCE(f.Last_Name, '')) AS FacultyName,
                a.LeaveType,
                a.AcademicYear,
                a.AllottedDays,
                a.ValidFrom,
                a.ValidTo,
                a.Reason,
                a.UpdatedOn
            FROM faculty_leave_allotments a
            LEFT JOIN faculty f ON f.Facultyid = a.FacultyID
            ORDER BY a.UpdatedOn DESC, a.id DESC
            """
        )
        special_allotments = cursor.fetchall()
        if user.get('role')!='admin':
            from faculty_leave_service import identity
            own=identity(cursor,user)
            special_allotments=[r for r in special_allotments if str(r['FacultyID'])==own]
        return {
            "status": "success",
            "academic_year": academic_year,
            "leave_types": get_leave_type_configs(cursor),
            "special_allotments": special_allotments,
        }
    finally:
        conn.close()


@router.post("/leaves/config/types")
def save_leave_type_config(
    payload: LeaveTypeConfigPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_leave_service as leaves
    leaves.admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        if not payload.leave_type.strip():
            raise HTTPException(400,'Leave type name is required')
        cursor.execute('SELECT * FROM faculty_leave_types WHERE LeaveType=%s FOR UPDATE',(payload.leave_type.strip(),))
        previous=cursor.fetchone()
        leaves.freeze_legacy_type(cursor,payload.leave_type.strip(),previous,user)
        cursor.execute(
            """
            INSERT INTO faculty_leave_types
                (LeaveType, DefaultDays, IsPaid, CarryForward, RequiresApproval, Active, Description)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                DefaultDays = VALUES(DefaultDays),
                IsPaid = VALUES(IsPaid),
                CarryForward = VALUES(CarryForward),
                RequiresApproval = VALUES(RequiresApproval),
                Active = VALUES(Active),
                Description = VALUES(Description)
            """,
            (
                payload.leave_type.strip(),
                payload.default_days,
                1 if payload.is_paid else 0,
                1 if payload.carry_forward else 0,
                1 if payload.requires_approval else 0,
                1 if payload.active else 0,
                payload.description,
            ),
        )
        leaves.audit(cursor,user,'leave_type_saved',payload.description or payload.leave_type,previous=previous,updated=payload.model_dump())
        conn.commit()
        return {"status": "success", "message": "Leave type configuration saved."}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/leaves/config/allotments")
def save_faculty_leave_allotment(
    payload: FacultyLeaveAllotmentPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_leave_service as leaves
    leaves.admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid = %s FOR UPDATE", (payload.faculty_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Faculty not found.")
        leave_type = normalize_status(payload.leave_type, get_active_leave_type_names(cursor), "leave type")
        academic_year = payload.academic_year or get_current_academic_year(cursor) or ""
        if not (payload.reason or '').strip():
            raise HTTPException(400,'A special-allotment reason is required')
        if payload.valid_from and payload.valid_to and leaves.iso(payload.valid_from)>leaves.iso(payload.valid_to):
            raise HTTPException(400,'Allotment validity dates are reversed')
        cursor.execute('SELECT * FROM faculty_leave_allotments WHERE FacultyID=%s AND LeaveType=%s AND AcademicYear=%s FOR UPDATE',(payload.faculty_id,leave_type,academic_year))
        previous=cursor.fetchone()
        cursor.execute(
            """
            INSERT INTO faculty_leave_allotments
                (FacultyID, LeaveType, AcademicYear, AllottedDays, ValidFrom, ValidTo, Reason)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                AllottedDays = VALUES(AllottedDays),
                ValidFrom = VALUES(ValidFrom),
                ValidTo = VALUES(ValidTo),
                Reason = VALUES(Reason)
            """,
            (
                payload.faculty_id,
                leave_type,
                academic_year,
                payload.allotted_days,
                payload.valid_from,
                payload.valid_to,
                payload.reason,
            ),
        )
        leaves.audit(cursor,user,'special_allotment_saved',payload.reason,payload.faculty_id,previous=previous,updated=payload.model_dump())
        conn.commit()
        return {"status": "success", "message": "Faculty leave allotment saved."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/holidays")
def get_faculty_holidays(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, HolidayDate, Title, HolidayType, AppliesTo, Remarks
            FROM faculty_holidays
            ORDER BY HolidayDate DESC, id DESC
            """
        )
        return {"status": "success", "holidays": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/holidays")
def create_faculty_holiday(
    payload: HolidayPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    import faculty_leave_service as leaves
    leaves.admin(user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        try:
            leaves.iso(payload.holiday_date)
        except ValueError:
            raise HTTPException(400,'Holiday date must be YYYY-MM-DD')
        if not payload.title.strip():
            raise HTTPException(400,'Holiday title is required')
        cursor.execute(
            """
            INSERT INTO faculty_holidays (HolidayDate, Title, HolidayType, AppliesTo, Remarks)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (payload.holiday_date, payload.title, payload.holiday_type, payload.applies_to, payload.remarks),
        )
        leaves.audit(cursor,user,'holiday_created',payload.title,updated=dict(id=cursor.lastrowid,**payload.model_dump()))
        conn.commit()
        return {"status": "success", "message": "Holiday saved."}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/payroll/{faculty_id}")
def get_faculty_payroll_snapshot(
    faculty_id: str,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                Facultyid,
                CONCAT(COALESCE(Faculty_Name, ''), ' ', COALESCE(Last_Name, '')) AS FacultyName,
                Designation,
                department,
                MobileNo,
                email,
                Employment_Type
            FROM faculty
            WHERE Facultyid = %s
            LIMIT 1
            """,
            (faculty_id,),
        )
        faculty_row = cursor.fetchone()
        if not faculty_row:
            raise HTTPException(status_code=404, detail="Faculty not found.")

        cursor.execute("SELECT id, AdditionsID, Amount FROM payroll_faculty_additions WHERE Faculty_ID = %s ORDER BY id DESC", (faculty_id,))
        additions = cursor.fetchall()

        cursor.execute("SELECT id, DeductionID, Amount FROM payroll_faculty_deductions WHERE Faculty_ID = %s ORDER BY id DESC", (faculty_id,))
        deductions = cursor.fetchall()

        cursor.execute("SELECT id, On_Date, Amount FROM facultyincrements WHERE Faculty_Id = %s ORDER BY On_Date DESC, id DESC", (faculty_id,))
        increments = cursor.fetchall()

        cursor.execute("SELECT id, Reason, Memo, OnDate FROM faculty_memos WHERE Faculty_ID = %s ORDER BY OnDate DESC, id DESC", (faculty_id,))
        memos = cursor.fetchall()

        cursor.execute("SELECT id, Reason, Complaint, OnDate FROM faculty_complaints WHERE Faculty_ID = %s ORDER BY OnDate DESC, id DESC", (faculty_id,))
        complaints = cursor.fetchall()

        cursor.execute(
            "SELECT Qualify_Exam, Year_Of_Passing, Board_Institute, Class_Division, Percentage FROM facultyacademicdetails WHERE Faculty_ID = %s ORDER BY Year_Of_Passing DESC, ID DESC",
            (faculty_id,),
        )
        academics = cursor.fetchall()

        cursor.execute("SELECT * FROM facultyappraisalreports WHERE FacultyID = %s LIMIT 1", (faculty_id,))
        appraisal = cursor.fetchone() or {}

        addition_total = round(sum(float(row.get("Amount") or 0) for row in additions), 2)
        deduction_total = round(sum(float(row.get("Amount") or 0) for row in deductions), 2)
        increment_total = round(sum(float(row.get("Amount") or 0) for row in increments), 2)
        leave_payroll = build_leave_payroll_summary(cursor, faculty_id, date.today().strftime("%Y-%m"), 0)

        return {
            "status": "success",
            "faculty": faculty_row,
            "totals": {
                "additions": addition_total,
                "deductions": deduction_total,
                "net_adjustment": round(addition_total - deduction_total, 2),
                "increments": increment_total,
            },
            "additions": additions,
            "deductions": deductions,
            "increments": increments,
            "memos": memos,
            "complaints": complaints,
            "academics": academics,
            "appraisal": appraisal,
            "leave_payroll": leave_payroll,
        }
    finally:
        conn.close()


@router.get("/payroll-preview/monthly")
def get_faculty_payroll_preview(
    month: Optional[str] = Query(default=None),
    faculty_id: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    target_month = month or date.today().strftime("%Y-%m")
    hr_summary = get_monthly_hr_summary(target_month, faculty_id, user)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        faculty_ids = [row.get("faculty_id") for row in (hr_summary.get("rows") or []) if row.get("faculty_id")]
        addition_map: dict[str, float] = {}
        deduction_map: dict[str, float] = {}
        increment_map: dict[str, float] = {}
        paid_map: dict[str, dict] = {}
        if faculty_ids:
            placeholders = ", ".join(["%s"] * len(faculty_ids))
            cursor.execute(
                f"SELECT Faculty_ID, COALESCE(SUM(Amount), 0) AS total FROM payroll_faculty_additions WHERE Faculty_ID IN ({placeholders}) GROUP BY Faculty_ID",
                tuple(faculty_ids),
            )
            addition_map = {row.get("Faculty_ID"): float(row.get("total") or 0) for row in cursor.fetchall() or []}
            cursor.execute(
                f"SELECT Faculty_ID, COALESCE(SUM(Amount), 0) AS total FROM payroll_faculty_deductions WHERE Faculty_ID IN ({placeholders}) GROUP BY Faculty_ID",
                tuple(faculty_ids),
            )
            deduction_map = {row.get("Faculty_ID"): float(row.get("total") or 0) for row in cursor.fetchall() or []}
            cursor.execute(
                f"SELECT Faculty_Id, COALESCE(SUM(Amount), 0) AS total FROM facultyincrements WHERE Faculty_Id IN ({placeholders}) AND On_Date <= %s GROUP BY Faculty_Id",
                tuple([*faculty_ids, f"{target_month}-31"]),
            )
            increment_map = {row.get("Faculty_Id"): float(row.get("total") or 0) for row in cursor.fetchall() or []}
            cursor.execute(
                f"""
                SELECT FacultyID, SalaryMonth, BasicPay, GrossPay, NetPay,
                       PayrollStatus, PaymentMode, PaymentReference, PaidOn, HoldReason, IsLocked,
                       ApprovedBy, ApprovedOn, PaidBy, UpdatedBy, UpdatedOn, GeneratedOn
                FROM faculty_salary_slips
                WHERE SalaryMonth = %s AND FacultyID IN ({placeholders})
                """,
                tuple([target_month, *faculty_ids]),
            )
            paid_map = {row.get("FacultyID"): row for row in cursor.fetchall() or []}

        rows = []
        totals = {
            "faculty": 0,
            "gross": 0.0,
            "manual_additions": 0.0,
            "increments": 0.0,
            "deductions": 0.0,
            "net_pay": 0.0,
            "ready": 0,
            "issues": 0,
            "generated": 0,
        }
        for row in hr_summary.get("rows") or []:
            fid = row.get("faculty_id")
            manual_additions = round(float(addition_map.get(fid) or 0), 2)
            manual_deductions = round(float(deduction_map.get(fid) or 0), 2)
            increments = round(float(increment_map.get(fid) or 0), 2)
            attendance_deduction = round(float(row.get("estimated_deduction") or 0), 2)
            gross_pay = round(float(row.get("gross_pay") or 0) + manual_additions + increments, 2)
            total_deductions = round(manual_deductions + attendance_deduction, 2)
            net_pay = round(gross_pay - total_deductions, 2)
            issues = list(row.get("issues") or [])
            if gross_pay <= 0:
                issues.append("Salary setup missing")
            slip = paid_map.get(fid)
            preview_row = {
                **row,
                "salary_month": target_month,
                "manual_additions": manual_additions,
                "manual_deductions": manual_deductions,
                "increments": increments,
                "attendance_deduction": attendance_deduction,
                "total_deductions": total_deductions,
                "payroll_gross": gross_pay,
                "net_pay": net_pay,
                "payroll_status": "Generated" if slip else ("Needs Review" if issues else "Ready"),
                "operation_status": slip.get("PayrollStatus") if slip else "Draft",
                "payment_mode": slip.get("PaymentMode") if slip else "",
                "payment_reference": slip.get("PaymentReference") if slip else "",
                "paid_on": slip.get("PaidOn") if slip else "",
                "hold_reason": slip.get("HoldReason") if slip else "",
                "is_locked": bool(slip.get("IsLocked")) if slip else False,
                "approved_by": slip.get("ApprovedBy") if slip else "",
                "approved_on": slip.get("ApprovedOn") if slip else "",
                "paid_by": slip.get("PaidBy") if slip else "",
                "updated_by": slip.get("UpdatedBy") if slip else "",
                "updated_on": slip.get("UpdatedOn") if slip else "",
                "generated_slip": slip,
                "issues": issues,
            }
            rows.append(preview_row)
            totals["faculty"] += 1
            totals["gross"] += gross_pay
            totals["manual_additions"] += manual_additions
            totals["increments"] += increments
            totals["deductions"] += total_deductions
            totals["net_pay"] += net_pay
            totals["ready"] += 1 if preview_row["payroll_status"] == "Ready" else 0
            totals["issues"] += 1 if issues else 0
            totals["generated"] += 1 if slip else 0

        for key in ("gross", "manual_additions", "increments", "deductions", "net_pay"):
            totals[key] = round(totals[key], 2)
        rows.sort(key=lambda item: (item.get("payroll_status") == "Ready", item.get("faculty_name") or ""))
        return {"status": "success", "month": target_month, "summary": totals, "rows": rows}
    finally:
        conn.close()


@router.get("/payroll/slips/history")
def get_faculty_salary_slip_history(
    faculty_id: str = Query(...),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, FacultyID, SalaryMonth, BasicPay, TotalAdditions, TotalDeductions, TotalIncrements, GrossPay, NetPay,
                   Remarks, PayrollStatus, PaymentMode, PaymentReference, PaidOn, HoldReason, IsLocked,
                   ApprovedBy, ApprovedOn, PaidBy, UpdatedBy, UpdatedOn, GeneratedBy, GeneratedOn
            FROM faculty_salary_slips
            WHERE FacultyID = %s
            ORDER BY SalaryMonth DESC, id DESC
            """,
            (faculty_id,),
        )
        return {"status": "success", "history": cursor.fetchall()}
    finally:
        conn.close()


@router.get("/payroll/slips/detail")
def get_faculty_salary_slip_detail(
    faculty_id: str = Query(...),
    salary_month: str = Query(...),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT *
            FROM faculty_salary_slips
            WHERE FacultyID = %s AND SalaryMonth = %s
            LIMIT 1
            """,
            (faculty_id, salary_month),
        )
        slip = cursor.fetchone()
        if not slip:
            raise HTTPException(status_code=404, detail="Salary slip not found")
        try:
            slip["breakdown"] = json.loads(slip.get("BreakdownJSON") or "{}")
        except Exception:
            slip["breakdown"] = {}
        return {"status": "success", "slip": slip}
    finally:
        conn.close()


@router.put("/payroll/slips/operation")
def update_faculty_salary_slip_operation(
    payload: PayrollOperationPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    allowed_statuses = {"Draft", "Reviewed", "Approved", "Paid", "On Hold"}
    status = (payload.status or "Draft").strip()
    if status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid payroll status.")
    if status == "On Hold" and not (payload.hold_reason or "").strip():
        raise HTTPException(status_code=400, detail="Hold reason is required when marking payroll On Hold.")
    if status == "Paid" and (not payload.payment_mode or not payload.paid_on):
        raise HTTPException(status_code=400, detail="Payment mode and paid date are required when marking payroll as Paid.")
    if payload.paid_on:
        try:
            datetime.strptime(payload.paid_on, "%Y-%m-%d")
        except ValueError:
            raise HTTPException(status_code=400, detail="Paid on must be in YYYY-MM-DD format.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        from faculty_leave_service import lock_faculty
        lock_faculty(cursor,payload.faculty_id)
        cursor.execute(
            "SELECT id FROM faculty_salary_slips WHERE FacultyID = %s AND SalaryMonth = %s FOR UPDATE",
            (payload.faculty_id, payload.salary_month),
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Generate the salary slip before updating payment or approval.")
        username = user.get("username")
        should_approve = status in {"Approved", "Paid"}
        should_pay = status == "Paid"
        cursor.execute(
            """
            UPDATE faculty_salary_slips
            SET PayrollStatus = %s,
                PaymentMode = %s,
                PaymentReference = %s,
                PaidOn = %s,
                HoldReason = %s,
                IsLocked = %s,
                ApprovedBy = CASE WHEN %s = 1 THEN COALESCE(ApprovedBy, %s) ELSE ApprovedBy END,
                ApprovedOn = CASE WHEN %s = 1 THEN COALESCE(ApprovedOn, CURRENT_TIMESTAMP) ELSE ApprovedOn END,
                PaidBy = CASE WHEN %s = 1 THEN COALESCE(PaidBy, %s) ELSE PaidBy END,
                UpdatedBy = %s
            WHERE FacultyID = %s AND SalaryMonth = %s
            """,
            (
                status,
                payload.payment_mode,
                payload.payment_reference,
                payload.paid_on,
                payload.hold_reason,
                1 if payload.locked else 0,
                1 if should_approve else 0,
                username,
                1 if should_approve else 0,
                1 if should_pay else 0,
                username,
                username,
                payload.faculty_id,
                payload.salary_month,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Payroll operation updated."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/payroll/slips/generate")
def generate_faculty_salary_slip(
    payload: SalarySlipGeneratePayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        from faculty_leave_service import lock_faculty
        lock_faculty(cursor,payload.faculty_id)
        cursor.execute(
            "SELECT IsLocked, PayrollStatus FROM faculty_salary_slips WHERE FacultyID = %s AND SalaryMonth = %s LIMIT 1 FOR UPDATE",
            (payload.faculty_id, payload.salary_month),
        )
        existing_slip = cursor.fetchone()
        if existing_slip:
            existing_status = str(existing_slip.get("PayrollStatus") or "Draft")
            if int(existing_slip.get("IsLocked") or 0) == 1:
                raise HTTPException(status_code=409, detail="This payroll month is locked. Unlock it before regenerating the salary slip.")
            if existing_status in {"Approved", "Paid"}:
                raise HTTPException(status_code=409, detail="Approved or paid payroll cannot be regenerated. Move it back to Draft or Reviewed first.")
        from faculty_attendance_service import assert_payroll_ready
        assert_payroll_ready(cursor,payload.faculty_id,payload.salary_month)
        snapshot = get_faculty_payroll_snapshot(payload.faculty_id, {"role": "admin"})
        preview = get_faculty_payroll_preview(payload.salary_month, payload.faculty_id, user)
        preview_row = (preview.get("rows") or [{}])[0]
        additions = snapshot.get("additions") or []
        deductions = snapshot.get("deductions") or []
        increments = snapshot.get("increments") or []
        policy_basic = float(preview_row.get("basic_pay") or 0)
        basic_pay = float(payload.basic_pay or policy_basic or 0)
        total_additions = round(float(preview_row.get("manual_additions") or sum(float(row.get("Amount") or 0) for row in additions)), 2)
        manual_deductions = round(float(preview_row.get("manual_deductions") or sum(float(row.get("Amount") or 0) for row in deductions)), 2)
        total_increments = round(float(preview_row.get("increments") or sum(float(row.get("Amount") or 0) for row in increments)), 2)
        attendance_deductions = round(float(preview_row.get("attendance_deduction") or 0), 2)
        total_deductions = round(float(preview_row.get("total_deductions") or (manual_deductions + attendance_deductions)), 2)
        gross_pay = round(float(preview_row.get("payroll_gross") or (basic_pay + total_additions + total_increments)), 2)
        net_pay = round(float(preview_row.get("net_pay") or (gross_pay - total_deductions)), 2)
        leave_payroll = {
            "salary_month": payload.salary_month,
            "lop_days": preview_row.get("lop_days", 0),
            "paid_leave_days": preview_row.get("leave_days", 0),
            "lop_deduction": attendance_deductions,
            "monthly_leaves": preview_row.get("monthly_leaves") or {},
        }
        breakdown = json.dumps({
            "faculty": snapshot.get("faculty") or {},
            "hr_policy": {
                "policy_mode": preview_row.get("policy_mode"),
                "basic_pay": preview_row.get("basic_pay"),
                "hra": preview_row.get("hra"),
                "ta": preview_row.get("ta"),
                "da": preview_row.get("da"),
                "other_allowance": preview_row.get("other_allowance"),
            },
            "payroll_preview": preview_row,
            "additions": additions,
            "deductions": deductions,
            "increments": increments,
            "leave_payroll": leave_payroll,
            "manual_deductions": manual_deductions,
            "attendance_deductions": attendance_deductions,
        })
        cursor.execute(
            """
            INSERT INTO faculty_salary_slips
                (FacultyID, SalaryMonth, BasicPay, TotalAdditions, TotalDeductions, TotalIncrements, GrossPay, NetPay, Remarks, BreakdownJSON, GeneratedBy)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                BasicPay = VALUES(BasicPay),
                TotalAdditions = VALUES(TotalAdditions),
                TotalDeductions = VALUES(TotalDeductions),
                TotalIncrements = VALUES(TotalIncrements),
                GrossPay = VALUES(GrossPay),
                NetPay = VALUES(NetPay),
                Remarks = VALUES(Remarks),
                BreakdownJSON = VALUES(BreakdownJSON),
                GeneratedBy = VALUES(GeneratedBy),
                GeneratedOn = CURRENT_TIMESTAMP
            """,
            (
                payload.faculty_id,
                payload.salary_month,
                basic_pay,
                total_additions,
                total_deductions,
                total_increments,
                gross_pay,
                net_pay,
                payload.remarks,
                breakdown,
                user.get("username"),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Salary slip generated.", "slip": {
            "faculty_id": payload.faculty_id,
            "salary_month": payload.salary_month,
            "basic_pay": basic_pay,
            "total_additions": total_additions,
            "total_deductions": total_deductions,
            "manual_deductions": manual_deductions,
            "attendance_deductions": attendance_deductions,
            "total_increments": total_increments,
            "gross_pay": gross_pay,
            "net_pay": net_pay,
            "leave_payroll": leave_payroll,
        }}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/payroll/adjustment")
def add_payroll_adjustment(
    payload: PayrollAdjustmentPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        if payload.adjustment_type == "addition":
            try:
                cursor.execute("INSERT INTO payroll_additions (id) VALUES (%s)", (payload.head_name,))
            except Exception:
                pass
            next_id = get_next_id(cursor, "payroll_faculty_additions")
            cursor.execute(
                "INSERT INTO payroll_faculty_additions (id, Faculty_ID, AdditionsID, Amount) VALUES (%s, %s, %s, %s)",
                (next_id, payload.faculty_id, payload.head_name, payload.amount),
            )
        else:
            try:
                cursor.execute("INSERT INTO payroll_deductions (id) VALUES (%s)", (payload.head_name,))
            except Exception:
                pass
            next_id = get_next_id(cursor, "payroll_faculty_deductions")
            cursor.execute(
                "INSERT INTO payroll_faculty_deductions (id, Faculty_ID, DeductionID, Amount) VALUES (%s, %s, %s, %s)",
                (next_id, payload.faculty_id, payload.head_name, payload.amount),
            )
        conn.commit()
        return {"status": "success", "message": f"{payload.adjustment_type.title()} saved."}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/increments")
def add_faculty_increment(
    payload: IncrementPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        next_id = get_next_id(cursor, "facultyincrements")
        cursor.execute(
            "INSERT INTO facultyincrements (id, Faculty_Id, On_Date, Amount) VALUES (%s, %s, %s, %s)",
            (next_id, payload.faculty_id, payload.on_date, payload.amount),
        )
        conn.commit()
        return {"status": "success", "message": "Increment added."}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/records/memo")
def add_faculty_memo(
    payload: RecordPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        next_id = get_next_id(cursor, "faculty_memos", "id")
        cursor.execute(
            "INSERT INTO faculty_memos (id, Faculty_ID, Reason, Memo, OnDate) VALUES (%s, %s, %s, %s, %s)",
            (next_id, payload.faculty_id, payload.reason, payload.note, payload.on_date),
        )
        conn.commit()
        return {"status": "success", "message": "Memo recorded."}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/records/complaint")
def add_faculty_complaint(
    payload: RecordPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_faculty_hrm_tables(conn)
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        next_id = get_next_id(cursor, "faculty_complaints", "id")
        cursor.execute(
            "INSERT INTO faculty_complaints (id, Faculty_ID, Reason, Complaint, OnDate) VALUES (%s, %s, %s, %s, %s)",
            (next_id, payload.faculty_id, payload.reason, payload.note, payload.on_date),
        )
        conn.commit()
        return {"status": "success", "message": "Complaint record saved."}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/documents/{document_id}/metadata")
def update_vault_metadata(
    document_id: int,
    payload: dict,
    user: dict = Depends(require_roles("admin")),
):
    allowed_statuses = {"Pending", "Verified", "Rejected", "Requires correction"}
    status = payload.get("verification_status", "Pending")
    if status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid verification status.")
    issue, expiry, reminder = (str(payload.get(k) or "") for k in ("issue_date", "expiry_date", "reminder_date"))
    validate_faculty_document_dates(issue, expiry, reminder)
    title, remarks = str(payload.get("title") or ""), str(payload.get("remarks") or "")
    if len(title) > 180 or len(remarks) > 300:
        raise HTTPException(status_code=400, detail="Title or remarks exceed the maximum length.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM faculty_document_vault WHERE id = %s FOR UPDATE", (document_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Document not found.")
        if "expected_updated_on" in payload and str(payload["expected_updated_on"] or "") != str(row.get("UpdatedOn") or ""):
            raise HTTPException(status_code=409, detail="This document changed. Close and reopen its details before saving.")
        history = json.loads(row.get("HistoryJSON") or "[]")
        history.append({"at": datetime.now().isoformat(), "by": user.get("username"), "action": "Metadata / verification updated", "previous": {k: str(row.get(k) or "") for k in ("Title", "Remarks", "IssueDate", "ExpiryDate", "RenewalReminderDate", "VerificationStatus", "VerifiedBy")}})
        cursor.execute("""UPDATE faculty_document_vault SET Title=%s, Remarks=%s, IssueDate=%s,
            ExpiryDate=%s, RenewalReminderDate=%s, VerificationStatus=%s, VerifiedBy=%s,
            UpdatedOn=%s, HistoryJSON=%s WHERE id=%s""", (title, remarks, issue or None, expiry or None,
            reminder or None, status, user.get("username") if status != "Pending" else None,
            datetime.now().isoformat(), json.dumps(history), document_id))
        conn.commit()
        return {"status": "success"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/document-policy")
def get_document_policy(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT RulesJSON FROM faculty_document_policy WHERE id=1")
        row = cursor.fetchone()
        return json.loads(row["RulesJSON"]) if row else {"mandatory": ["10th Certificate", "Intermediate Certificate", "Degree Certificate", "Qualification Certificate", "ID Proof"], "rules": [], "reminder_days": 30}
    finally:
        conn.close()


@router.post("/document-policy")
def save_document_policy(payload: dict, user: dict = Depends(require_roles("admin"))):
    mandatory, rules = payload.get("mandatory"), payload.get("rules", [])
    if not isinstance(mandatory, list) or any(t not in DOCUMENT_TYPES for t in mandatory):
        raise HTTPException(status_code=400, detail="Invalid mandatory document types.")
    if not isinstance(rules, list) or len(rules) > 100:
        raise HTTPException(status_code=400, detail="Invalid department/designation rules.")
    for rule in rules:
        if not isinstance(rule, dict) or not isinstance(rule.get("mandatory"), list) or any(t not in DOCUMENT_TYPES for t in rule["mandatory"]):
            raise HTTPException(status_code=400, detail="Invalid requirement rule.")
        if any(not isinstance(rule.get(k, ""), str) or len(rule.get(k, "")) > 100 for k in ("department", "designation")):
            raise HTTPException(status_code=400, detail="Invalid rule scope.")
    days = payload.get("reminder_days", 30)
    if not isinstance(days, int) or not 1 <= days <= 365:
        raise HTTPException(status_code=400, detail="Reminder period must be 1–365 days.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor()
        cursor.execute("INSERT INTO faculty_document_policy (id, RulesJSON) VALUES (1,%s) ON DUPLICATE KEY UPDATE RulesJSON=VALUES(RulesJSON)", (json.dumps({"mandatory": mandatory, "rules": rules, "reminder_days": days}),))
        conn.commit()
        return {"status": "success"}
    finally:
        conn.close()


@router.post("/documents/{document_id}/replace")
async def replace_vault_document(document_id: int, file: UploadFile = File(...), user: dict = Depends(require_roles("admin"))):
    content = await file.read(10 * 1024 * 1024 + 1)
    valid = (file.content_type == "application/pdf" and content.startswith(b"%PDF-")
             or file.content_type == "image/png" and content.startswith(b"\x89PNG\r\n\x1a\n")
             or file.content_type == "image/jpeg" and content.startswith(b"\xff\xd8\xff"))
    if not valid or len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Choose a valid PDF, PNG or JPEG up to 10 MB.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id, HistoryJSON FROM faculty_document_vault WHERE id=%s FOR UPDATE", (document_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Document not found.")
        cursor.execute("""INSERT INTO faculty_document_versions (DocumentID,FileName,MimeType,ActualFile,ReplacedBy)
            SELECT id,FileName,MimeType,ActualFile,%s FROM faculty_document_vault WHERE id=%s""", (user.get("username"), document_id))
        history = json.loads(row.get("HistoryJSON") or "[]")
        history.append({"at": datetime.now().isoformat(), "by": user.get("username"), "action": "File replaced; original retained in version history", "version_id": cursor.lastrowid})
        cursor.execute("""UPDATE faculty_document_vault SET FileName=%s,MimeType=%s,FileSize=%s,ActualFile=%s,
            VerificationStatus='Pending',VerifiedBy=NULL,UpdatedOn=%s,HistoryJSON=%s WHERE id=%s""",
            (_safe_backup_name(file.filename),file.content_type,len(content),content,datetime.now().isoformat(),json.dumps(history),document_id))
        conn.commit()
        return {"status": "success"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/documents/{document_id}/versions/{version_id}")
def download_vault_version(document_id: int, version_id: int, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT FileName,MimeType,ActualFile FROM faculty_document_versions WHERE id=%s AND DocumentID=%s", (version_id,document_id))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Version not found.")
        return Response(content=row["ActualFile"],media_type=row["MimeType"],headers={"Content-Disposition": f'attachment; filename="{_safe_backup_name(row["FileName"])}"', "X-Content-Type-Options": "nosniff"})
    finally:
        conn.close()


@router.get("/documents/library")
def query_vault_library(
    page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100),
    faculty_id: str = "", search: str = "", type: str = "", department: str = "", designation: str = "",
    verification: str = "", status: str = "", tab: str = "all", insight: str = "", sort: str = "uploaded_desc",
    from_date: str = "", to_date: str = "", issue_from: str = "", expiry_to: str = "",
    user: dict = Depends(require_roles("admin", "faculty")),
):
    filters = {"page":page,"page_size":page_size,"search":search,"type":type,"department":department,
               "designation":designation,"verification":verification,"status":status,"tab":tab,"insight":insight,
               "sort":sort,"from_date":from_date,"to_date":to_date,"issue_from":issue_from,"expiry_to":expiry_to}
    for value in (from_date,to_date,issue_from,expiry_to):
        validate_faculty_document_dates(value,"","")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        rows = build_faculty_document_rows(cursor,faculty_id or None,filters)
        return {"documents": rows,"total":int(rows[0]["FilteredTotal"]) if rows else 0,"page":page}
    finally:
        conn.close()


@router.get("/documents/{document_id}/details")
def get_vault_document_details(document_id: int, user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_faculty_hrm_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT VerificationStatus,VerifiedBy,UpdatedOn,HistoryJSON FROM faculty_document_vault WHERE id=%s", (document_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Document not found.")
        return row
    finally:
        conn.close()

from FacultyLeaveWorkflowRouter import router as leave_workflow_router
router.include_router(leave_workflow_router)


# Additive attendance workflows share the existing HRM authorization/mount.
from FacultyAttendanceWorkflowRouter import router as attendance_workflow_router
router.include_router(attendance_workflow_router)
