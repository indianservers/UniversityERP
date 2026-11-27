from datetime import datetime
import json
import hashlib
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
from AuthRouter import require_roles
from CertificateRecordsRouter import ensure_student_certificate_log_table
from tc_workflow import validate_certificate, changed_fields

router = APIRouter(prefix="/api/transfer-certificate", tags=["Transfer Certificate"])


class TransferCertificatePayload(BaseModel):
    stud_id: str = Field(..., min_length=1, max_length=45)
    father_name: Optional[str] = Field(None, max_length=180)
    mother_name: Optional[str] = Field(None, max_length=180)
    guardian_name: str = Field("", max_length=180)
    dob_words: str = Field("", max_length=255)
    date_admission: str = ""
    nationality_religion: str = Field("", max_length=255)
    caste_category: str = Field("", max_length=120)
    academic_year: str = Field("", max_length=45)
    class_joined: str = Field("", max_length=80)
    class_left: str = Field("", max_length=80)
    date_of_leaving: str = ""
    tc_application_date: str = ""
    issue_date: str = ""
    reason_for_leaving: str = Field("", max_length=255)
    qualified_for_promotion: str = "YES"
    fees_paid: str = "YES"
    conduct: str = Field("Satisfactory", max_length=120)
    subjects: str = Field("", max_length=255)
    attendance: str = Field("", max_length=120)
    abilities: str = Field("", max_length=255)
    is_duplicate: bool = False
    original_certificate_id: str = Field("", max_length=80)
    college_name_place: str = Field("", max_length=255)
    parent_guardian_mother_name: str = Field("", max_length=255)
    mother_tongue: str = Field("", max_length=120)
    medium_instruction: str = Field("", max_length=120)
    languages_part1: str = Field("", max_length=255)
    languages_part2: str = Field("", max_length=255)
    optional_part3: str = Field("", max_length=255)
    first_admitted_class_year: str = Field("", max_length=255)
    qualified_study_next_class: str = Field("", max_length=255)
    eligible_university_course: str = Field("", max_length=255)
    scholarship: str = Field("", max_length=80)
    scholarship_details: str = Field("", max_length=255)
    concession: str = Field("", max_length=80)
    concession_details: str = Field("", max_length=255)
    identification_mark_1: str = Field("", max_length=255)
    identification_mark_2: str = Field("", max_length=255)
    checked_by: str = Field("", max_length=120)
    principal_label: str = Field("Signature and seal of Principal", max_length=180)
    note_text: str = ""
    print_options: dict[str, bool] = Field(default_factory=dict)
    remarks: str = ""
    status: str = "issued"
    duplicate_reason: str = Field("", max_length=255)
    correction_note: str = ""
    collected_by: str = Field("", max_length=180)
    collected_mobile: str = Field("", max_length=45)
    collected_relation: str = Field("", max_length=80)
    attachment_name: str = Field("", max_length=255)
    attachment_note: str = ""
    deactivate_student: bool = False
    allow_fee_due: bool = False


class BulkTransferCertificatePayload(BaseModel):
    request_id: str = Field("", max_length=80)
    course: str = Field(..., min_length=1, max_length=80)
    section: str = ""
    academic_year: str = Field("", max_length=45)
    class_joined: str = Field("", max_length=80)
    class_left: str = Field("", max_length=80)
    date_of_leaving: str = ""
    tc_application_date: str = ""
    issue_date: str = ""
    reason_for_leaving: str = Field("", max_length=255)
    qualified_for_promotion: str = "YES"
    fees_paid: str = "YES"
    conduct: str = Field("Satisfactory", max_length=120)
    subjects: str = Field("", max_length=255)
    attendance: str = Field("", max_length=120)
    abilities: str = Field("", max_length=255)
    included_student_ids: Optional[list[str]] = Field(default=None, max_length=5000)
    excluded_student_ids: list[str] = Field(default_factory=list, max_length=5000)
    allow_duplicates: bool = False
    college_name_place: str = Field("", max_length=255)
    mother_tongue: str = Field("", max_length=120)
    medium_instruction: str = Field("", max_length=120)
    languages_part1: str = Field("", max_length=255)
    languages_part2: str = Field("", max_length=255)
    optional_part3: str = Field("", max_length=255)
    first_admitted_class_year: str = Field("", max_length=255)
    qualified_study_next_class: str = Field("", max_length=255)
    eligible_university_course: str = Field("", max_length=255)
    scholarship: str = Field("", max_length=80)
    scholarship_details: str = Field("", max_length=255)
    concession: str = Field("", max_length=80)
    concession_details: str = Field("", max_length=255)
    checked_by: str = Field("", max_length=120)
    principal_label: str = Field("Signature and seal of Principal", max_length=180)
    note_text: str = ""
    print_options: dict[str, bool] = Field(default_factory=dict)
    remarks: str = ""
    status: str = "issued"
    duplicate_reason: str = Field("", max_length=255)
    correction_note: str = ""
    deactivate_student: bool = False
    allow_fee_due: bool = False


class TransferCertificateCancelPayload(BaseModel):
    restore_student: bool = False
    course: str = ""
    section: str = ""
    reason: str = Field(..., min_length=1, max_length=255)


class BulkRestorePayload(BaseModel):
    certificate_ids: list[str] = Field(..., min_length=1, max_length=5000)
    reason: str = Field(..., min_length=1, max_length=255)
    course: str = Field(..., min_length=1, max_length=80)
    section: str = Field(..., min_length=1, max_length=30)


class TransferCertificatePrintPayload(BaseModel):
    copy_type: str = "auto"
    reason: str = ""


class TransferCertificateSettingsPayload(BaseModel):
    id_format: str = "TC-{year}-{seq:05d}"
    block_fee_dues: bool = False
    auto_deactivate_student: bool = False
    defaults: dict[str, str] = Field(default_factory=dict)


def ensure_transfer_certificate_tables(conn, force: bool = False) -> None:
    if database.is_production_safe_mode() and not force:
        return
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transfer_certificate_records (
                certificate_id VARCHAR(80) NOT NULL,
                stud_id VARCHAR(45) NOT NULL,
                stud_name VARCHAR(180) DEFAULT NULL,
                admn_no VARCHAR(60) DEFAULT NULL,
                course VARCHAR(60) DEFAULT NULL,
                section VARCHAR(30) DEFAULT NULL,
                gender VARCHAR(30) DEFAULT NULL,
                father_name VARCHAR(180) DEFAULT NULL,
                mother_name VARCHAR(180) DEFAULT NULL,
                nationality VARCHAR(80) DEFAULT NULL,
                religion VARCHAR(80) DEFAULT NULL,
                caste_category VARCHAR(120) DEFAULT NULL,
                dob VARCHAR(45) DEFAULT NULL,
                doj VARCHAR(45) DEFAULT NULL,
                academic_year VARCHAR(45) DEFAULT NULL,
                class_joined VARCHAR(80) DEFAULT NULL,
                class_left VARCHAR(80) DEFAULT NULL,
                date_of_leaving VARCHAR(45) DEFAULT NULL,
                tc_application_date VARCHAR(45) DEFAULT NULL,
                issue_date VARCHAR(45) DEFAULT NULL,
                reason_for_leaving VARCHAR(255) DEFAULT NULL,
                qualified_for_promotion VARCHAR(80) DEFAULT 'YES',
                fees_paid VARCHAR(80) DEFAULT 'YES',
                conduct VARCHAR(120) DEFAULT 'Satisfactory',
                subjects VARCHAR(255) DEFAULT NULL,
                attendance VARCHAR(120) DEFAULT NULL,
                abilities VARCHAR(255) DEFAULT NULL,
                is_duplicate TINYINT(1) DEFAULT 0,
                original_certificate_id VARCHAR(80) DEFAULT NULL,
                college_name_place VARCHAR(255) DEFAULT NULL,
                parent_guardian_mother_name VARCHAR(255) DEFAULT NULL,
                mother_tongue VARCHAR(120) DEFAULT NULL,
                medium_instruction VARCHAR(120) DEFAULT NULL,
                languages_part1 VARCHAR(255) DEFAULT NULL,
                languages_part2 VARCHAR(255) DEFAULT NULL,
                optional_part3 VARCHAR(255) DEFAULT NULL,
                first_admitted_class_year VARCHAR(255) DEFAULT NULL,
                qualified_study_next_class VARCHAR(255) DEFAULT NULL,
                eligible_university_course VARCHAR(255) DEFAULT NULL,
                scholarship VARCHAR(80) DEFAULT NULL,
                scholarship_details VARCHAR(255) DEFAULT NULL,
                concession VARCHAR(80) DEFAULT NULL,
                concession_details VARCHAR(255) DEFAULT NULL,
                identification_mark_1 VARCHAR(255) DEFAULT NULL,
                identification_mark_2 VARCHAR(255) DEFAULT NULL,
                checked_by VARCHAR(120) DEFAULT NULL,
                principal_label VARCHAR(180) DEFAULT NULL,
                note_text TEXT,
                print_options_json LONGTEXT,
                remarks TEXT,
                status VARCHAR(30) DEFAULT 'issued',
                duplicate_reason VARCHAR(255) DEFAULT NULL,
                correction_note TEXT,
                collected_by VARCHAR(180) DEFAULT NULL,
                collected_mobile VARCHAR(45) DEFAULT NULL,
                collected_relation VARCHAR(80) DEFAULT NULL,
                attachment_name VARCHAR(255) DEFAULT NULL,
                attachment_note TEXT,
                cancelled_by VARCHAR(120) DEFAULT NULL,
                cancelled_at DATETIME DEFAULT NULL,
                cancel_reason VARCHAR(255) DEFAULT NULL,
                print_count INT DEFAULT 0,
                last_printed_at DATETIME DEFAULT NULL,
                issued_by VARCHAR(120) DEFAULT NULL,
                issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (certificate_id),
                KEY idx_tc_student (stud_id),
                KEY idx_tc_status (status),
                KEY idx_tc_issue_date (issue_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        columns = {
            "batch_id": "batch_id VARCHAR(80) DEFAULT NULL",
            "guardian_name": "guardian_name VARCHAR(180) DEFAULT NULL",
            "dob_words": "dob_words VARCHAR(255) DEFAULT NULL",
            "nationality_religion": "nationality_religion VARCHAR(255) DEFAULT NULL",

            "original_certificate_id": "original_certificate_id VARCHAR(80) DEFAULT NULL",
            "college_name_place": "college_name_place VARCHAR(255) DEFAULT NULL",
            "parent_guardian_mother_name": "parent_guardian_mother_name VARCHAR(255) DEFAULT NULL",
            "mother_tongue": "mother_tongue VARCHAR(120) DEFAULT NULL",
            "medium_instruction": "medium_instruction VARCHAR(120) DEFAULT NULL",
            "languages_part1": "languages_part1 VARCHAR(255) DEFAULT NULL",
            "languages_part2": "languages_part2 VARCHAR(255) DEFAULT NULL",
            "optional_part3": "optional_part3 VARCHAR(255) DEFAULT NULL",
            "first_admitted_class_year": "first_admitted_class_year VARCHAR(255) DEFAULT NULL",
            "qualified_study_next_class": "qualified_study_next_class VARCHAR(255) DEFAULT NULL",
            "eligible_university_course": "eligible_university_course VARCHAR(255) DEFAULT NULL",
            "scholarship": "scholarship VARCHAR(80) DEFAULT NULL",
            "scholarship_details": "scholarship_details VARCHAR(255) DEFAULT NULL",
            "concession": "concession VARCHAR(80) DEFAULT NULL",
            "concession_details": "concession_details VARCHAR(255) DEFAULT NULL",
            "identification_mark_1": "identification_mark_1 VARCHAR(255) DEFAULT NULL",
            "identification_mark_2": "identification_mark_2 VARCHAR(255) DEFAULT NULL",
            "checked_by": "checked_by VARCHAR(120) DEFAULT NULL",
            "principal_label": "principal_label VARCHAR(180) DEFAULT NULL",
            "note_text": "note_text TEXT",
            "print_options_json": "print_options_json LONGTEXT",
            "duplicate_reason": "duplicate_reason VARCHAR(255) DEFAULT NULL",
            "correction_note": "correction_note TEXT",
            "collected_by": "collected_by VARCHAR(180) DEFAULT NULL",
            "collected_mobile": "collected_mobile VARCHAR(45) DEFAULT NULL",
            "collected_relation": "collected_relation VARCHAR(80) DEFAULT NULL",
            "attachment_name": "attachment_name VARCHAR(255) DEFAULT NULL",
            "attachment_note": "attachment_note TEXT",
            "cancelled_by": "cancelled_by VARCHAR(120) DEFAULT NULL",
            "cancelled_at": "cancelled_at DATETIME DEFAULT NULL",
            "cancel_reason": "cancel_reason VARCHAR(255) DEFAULT NULL",
            "print_count": "print_count INT DEFAULT 0",
            "last_printed_at": "last_printed_at DATETIME DEFAULT NULL",
        }
        cursor.execute("SHOW COLUMNS FROM transfer_certificate_records")
        existing = {str(row[0]).lower() for row in cursor.fetchall()}
        for name, definition in columns.items():
            if name.lower() not in existing:
                cursor.execute(f"ALTER TABLE transfer_certificate_records ADD COLUMN {definition}")
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transfer_certificate_print_log (
                id INT AUTO_INCREMENT PRIMARY KEY,
                certificate_id VARCHAR(80) NOT NULL,
                stud_id VARCHAR(45) DEFAULT NULL,
                copy_type VARCHAR(40) DEFAULT NULL,
                reason VARCHAR(255) DEFAULT NULL,
                printed_by VARCHAR(120) DEFAULT NULL,
                printed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                KEY idx_tc_print_cert (certificate_id),
                KEY idx_tc_print_student (stud_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS transfer_certificate_settings (
                id INT PRIMARY KEY DEFAULT 1,
                id_format VARCHAR(120) NOT NULL DEFAULT 'TC-{year}-{seq:05d}',
                block_fee_dues TINYINT(1) DEFAULT 0,
                auto_deactivate_student TINYINT(1) DEFAULT 0,
                updated_by VARCHAR(120) DEFAULT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            INSERT IGNORE INTO transfer_certificate_settings
                (id, id_format, block_fee_dues, auto_deactivate_student)
            VALUES (1, 'TC-{year}-{seq:05d}', 0, 0)
            """
        )
        cursor.execute("SHOW COLUMNS FROM transfer_certificate_settings LIKE 'defaults_json'")
        if not cursor.fetchone():
            cursor.execute("ALTER TABLE transfer_certificate_settings ADD COLUMN defaults_json LONGTEXT")
        cursor.execute("""CREATE TABLE IF NOT EXISTS transfer_certificate_history (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, certificate_id VARCHAR(80) NOT NULL,
            action VARCHAR(30) NOT NULL, reason TEXT, changed_by VARCHAR(120),
            changes_json LONGTEXT, snapshot_json LONGTEXT,
            changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_tc_history (certificate_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS transfer_certificate_batches (
            batch_id VARCHAR(80) PRIMARY KEY, payload_hash VARCHAR(64) NOT NULL,
            result_json LONGTEXT, created_by VARCHAR(120),
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        if not _has_column(cursor, "studfulldetails", "Deactive"):
            cursor.execute("ALTER TABLE studfulldetails ADD COLUMN Deactive TINYINT(1) NOT NULL DEFAULT 0")
        conn.commit()
    finally:
        cursor.close()


def _today() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _get_tc_settings(cursor, lock: bool = False) -> dict:
    cursor.execute("SELECT * FROM transfer_certificate_settings WHERE id = 1 LIMIT 1" + (" FOR UPDATE" if lock else ""))
    settings = cursor.fetchone() or {"id_format": "TC-{year}-{seq:05d}", "block_fee_dues": 0, "auto_deactivate_student": 0}
    try:
        settings["defaults"] = json.loads(settings.get("defaults_json") or "{}")
    except (ValueError, TypeError):
        settings["defaults"] = {}
    settings.pop("defaults_json", None)
    return settings


def _format_tc_id(format_text: str, year: str, academic_year: str, seq: int) -> str:
    token = (format_text or "TC-{year}-{seq:05d}").strip() or "TC-{year}-{seq:05d}"
    safe_academic = academic_year or year
    try:
        return token.format(year=year, academic_year=safe_academic, seq=seq)
    except Exception:
        return f"TC-{year}-{seq:05d}"


def _next_tc_id(cursor, academic_year: str = "") -> str:
    year = datetime.now().strftime("%Y")
    settings = _get_tc_settings(cursor)
    id_format = settings.get("id_format") or "TC-{year}-{seq:05d}"
    cursor.execute(
        "SELECT COUNT(*) AS total FROM transfer_certificate_records WHERE COALESCE(is_duplicate, 0) = 0 AND YEAR(issued_at) = %s",
        (year,),
    )
    total = int((cursor.fetchone() or {}).get("total") or 0) + 1
    candidate = _format_tc_id(id_format, year, academic_year, total)
    while True:
        cursor.execute("SELECT certificate_id FROM transfer_certificate_records WHERE certificate_id=%s LIMIT 1", (candidate,))
        if not cursor.fetchone():
            return candidate
        total += 1
        candidate = _format_tc_id(id_format, year, academic_year, total)


def _next_duplicate_tc_id(cursor, original_certificate_id: str) -> str:
    cursor.execute(
        "SELECT COUNT(*) AS total FROM transfer_certificate_records WHERE original_certificate_id = %s AND is_duplicate = 1",
        (original_certificate_id,),
    )
    total = int((cursor.fetchone() or {}).get("total") or 0) + 1
    return f"{original_certificate_id}-DUP-{total}"


def _existing_issued_tc(cursor, stud_id: str) -> dict | None:
    cursor.execute(
        """
        SELECT certificate_id, issue_date, issued_at, is_duplicate
        FROM transfer_certificate_records
        WHERE stud_id = %s AND status = 'issued' AND COALESCE(is_duplicate, 0) = 0
        ORDER BY issued_at ASC
        LIMIT 1
        """,
        (stud_id,),
    )
    return cursor.fetchone()


def _fetch_student(cursor, stud_id: str) -> dict:
    cursor.execute(
        """
        SELECT Stud_ID, Stud_Name, AdmnNo, Course, Section, Sex, Father_Name, Mother_Name,
               Nationality, Religion, Caste, Category, SubCategory, DOB, Doj, Date_Of_Leaving
        FROM studfulldetails
        WHERE Stud_ID = %s LIMIT 1
        """,
        (stud_id,),
    )
    student = cursor.fetchone()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return student


def _fetch_students_for_scope(cursor, course: str, section: str = "") -> list[dict]:
    sql = """
        SELECT Stud_ID, Stud_Name, AdmnNo, Course, Section, Sex, Father_Name, Mother_Name,
               Nationality, Religion, Caste, Category, SubCategory, DOB, Doj, Date_Of_Leaving
        FROM studfulldetails
        WHERE Course = %s
    """
    params: list[object] = [course]
    if _has_column(cursor, "studfulldetails", "Deactive"):
        sql += " AND COALESCE(Deactive, 0) = 0"
    if section.strip():
        sql += " AND Section = %s"
        params.append(section.strip())
    sql += " ORDER BY Section, Stud_Name, Stud_ID"
    cursor.execute(sql, tuple(params))
    return cursor.fetchall() or []


def _bulk_payload_for_student(payload: BulkTransferCertificatePayload, student: dict, duplicate_of: str = "") -> TransferCertificatePayload:
    parent_names = " and ".join(
        [str(student.get("Father_Name") or "").strip(), str(student.get("Mother_Name") or "").strip()]
    ).strip(" and")
    caste_category = " / ".join(
        [str(student.get("Caste") or ""), str(student.get("Category") or ""), str(student.get("SubCategory") or "")]
    ).strip(" /")
    return TransferCertificatePayload(
        stud_id=str(student.get("Stud_ID") or ""),
        academic_year=payload.academic_year,
        class_joined=payload.class_joined,
        class_left=payload.class_left or str(student.get("Course") or ""),
        date_of_leaving=payload.date_of_leaving or str(student.get("Date_Of_Leaving") or ""),
        tc_application_date=payload.tc_application_date,
        issue_date=payload.issue_date,
        reason_for_leaving=payload.reason_for_leaving,
        qualified_for_promotion=payload.qualified_for_promotion,
        fees_paid=payload.fees_paid,
        conduct=payload.conduct,
        subjects=payload.subjects,
        attendance=payload.attendance,
        abilities=payload.abilities,
        is_duplicate=bool(duplicate_of),
        original_certificate_id=duplicate_of,
        college_name_place=payload.college_name_place,
        parent_guardian_mother_name=parent_names,
        mother_tongue=payload.mother_tongue,
        medium_instruction=payload.medium_instruction,
        languages_part1=payload.languages_part1,
        languages_part2=payload.languages_part2,
        optional_part3=payload.optional_part3,
        first_admitted_class_year=payload.first_admitted_class_year,
        qualified_study_next_class=payload.qualified_study_next_class,
        eligible_university_course=payload.eligible_university_course,
        scholarship=payload.scholarship,
        scholarship_details=payload.scholarship_details,
        concession=payload.concession,
        concession_details=payload.concession_details,
        identification_mark_1="",
        identification_mark_2="",
        checked_by=payload.checked_by,
        principal_label=payload.principal_label,
        note_text=payload.note_text,
        print_options=payload.print_options,
        remarks=payload.remarks or caste_category,
        status=payload.status,
        duplicate_reason=payload.duplicate_reason,
        correction_note=payload.correction_note,
        deactivate_student=payload.deactivate_student,
        allow_fee_due=payload.allow_fee_due,
    )


def _has_column(cursor, table_name: str, column_name: str) -> bool:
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


def _student_fee_due(cursor, stud_id: str, academic_year: str = "") -> dict:
    try:
        if not academic_year:
            cursor.execute("SELECT AcademicYear FROM fees_studentfeesstructure WHERE Stud_ID=%s ORDER BY AcademicYear DESC LIMIT 1", (stud_id,))
            academic_year = str((cursor.fetchone() or {}).get("AcademicYear") or "")
        expected = 0.0
        paid = 0.0
        if academic_year:
            cursor.execute(
                "SELECT COALESCE(SUM(Amount), 0) AS total FROM fees_studentfeesstructure WHERE Stud_ID=%s AND AcademicYear=%s",
                (stud_id, academic_year),
            )
            expected = float((cursor.fetchone() or {}).get("total") or 0)
            cursor.execute(
                "SELECT COALESCE(SUM(Amount_Paid), 0) AS total FROM fees_feestransactions WHERE Stud_ID=%s AND AcademicYear=%s",
                (stud_id, academic_year),
            )
            paid = float((cursor.fetchone() or {}).get("total") or 0)
        return {"academic_year": academic_year, "expected": expected, "paid": paid, "pending": max(0.0, expected - paid)}
    except Exception:
        return {"academic_year": academic_year, "expected": 0, "paid": 0, "pending": 0}


def _attendance_summary(cursor, stud_id: str, course: str, section: str) -> dict:
    try:
        try:
            cursor.execute("SELECT attendance_mode FROM school_profile WHERE id = 1 LIMIT 1")
            mode_row = cursor.fetchone() or {}
            attendance_mode = mode_row.get("attendance_mode") if isinstance(mode_row, dict) else mode_row[0]
        except Exception:
            attendance_mode = "period_wise"

        if attendance_mode == "month_wise":
            cursor.execute(
                """
                SELECT AcademicYear
                FROM attendance_monthlyattendance_student
                WHERE Course=%s AND Section=%s AND Stud_ID=%s
                ORDER BY AcademicYear DESC
                LIMIT 1
                """,
                (course, section, stud_id),
            )
            year = str((cursor.fetchone() or {}).get("AcademicYear") or "")
            cursor.execute(
                """
                SELECT *
                FROM attendance_monthlyattendance_course
                WHERE Course=%s AND Section=%s AND AcademicYear=%s
                LIMIT 1
                """,
                (course, section, year),
            )
            course_row = cursor.fetchone() or {}
            cursor.execute(
                """
                SELECT *
                FROM attendance_monthlyattendance_student
                WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Stud_ID=%s
                LIMIT 1
                """,
                (course, section, year, stud_id),
            )
            student_row = cursor.fetchone() or {}
            months = [
                "January", "February", "March", "April", "May", "June",
                "July", "August", "September", "October", "November", "December",
            ]
            working = round(sum(float(course_row.get(month) or 0) for month in months), 2)
            present = round(sum(float(student_row.get(month) or 0) for month in months), 2)
            absent = round(max(0, working - present), 2)
            percentage = round((present / working) * 100, 1) if working else 0
            return {"working_days": working, "present_days": present, "absent_days": absent, "percentage": percentage}

        cursor.execute(
            """
            SELECT COUNT(DISTINCT On_Date) AS working_days
            FROM stud_attendance_course
            WHERE Course=%s AND Section=%s
            """,
            (course, section),
        )
        working = int((cursor.fetchone() or {}).get("working_days") or 0)
        cursor.execute(
            """
            SELECT COUNT(DISTINCT On_Date) AS absent_days
            FROM stud_attendance_abscents
            WHERE Stud_Id=%s
            """,
            (stud_id,),
        )
        absent = int((cursor.fetchone() or {}).get("absent_days") or 0)
        present = max(0, working - absent)
        percentage = round((present / working) * 100, 1) if working else 0
        return {"working_days": working, "present_days": present, "absent_days": absent, "percentage": percentage}
    except Exception:
        return {"working_days": 0, "present_days": 0, "absent_days": 0, "percentage": 0}


def _mark_student_inactive(cursor, stud_id: str, date_of_leaving: str = "") -> None:
    if date_of_leaving and _has_column(cursor, "studfulldetails", "Date_Of_Leaving"):
        cursor.execute("UPDATE studfulldetails SET Deactive=1, Date_Of_Leaving=%s WHERE Stud_ID=%s", (date_of_leaving, stud_id))
    else:
        cursor.execute("UPDATE studfulldetails SET Deactive=1 WHERE Stud_ID=%s", (stud_id,))


def _write_certificate_log(cursor, payload: TransferCertificatePayload, student: dict, certificate_id: str, username: str) -> None:
    cursor.execute(
        """
        INSERT INTO student_certificate_log
            (certificate_id, stud_id, stud_name, course, section, admn_no, father_name, certificate_type,
             academic_year, reason, conduct, remarks, issued_to, issued_by, status)
        VALUES (%s, %s, %s, %s, %s, %s, %s, 'transfer_certificate', %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            academic_year = VALUES(academic_year),
            reason = VALUES(reason),
            conduct = VALUES(conduct),
            remarks = VALUES(remarks),
            status = VALUES(status)
        """,
        (
            certificate_id,
            student.get("Stud_ID"),
            student.get("Stud_Name"),
            student.get("Course"),
            student.get("Section"),
            student.get("AdmnNo"),
            student.get("Father_Name"),
            payload.academic_year.strip(),
            payload.reason_for_leaving.strip(),
            payload.conduct.strip(),
            payload.remarks.strip(),
            student.get("Stud_Name") or "",
            username,
            payload.status.strip() or "issued",
        ),
    )


def _write_legacy_tc_copy(cursor, payload: TransferCertificatePayload, student: dict, certificate_id: str) -> None:
    """Populate the legacy table too so old reports can still find TC rows."""
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS tcreport_copy1 (
                ID VARCHAR(45) NOT NULL,
                Stud_Name VARCHAR(45) DEFAULT NULL,
                AdmnNo VARCHAR(45) DEFAULT NULL,
                Branch VARCHAR(45) DEFAULT NULL,
                Sex VARCHAR(10) DEFAULT NULL,
                Fname VARCHAR(45) DEFAULT NULL,
                Nation_Religion VARCHAR(50) DEFAULT NULL,
                CasteSubCat VARCHAR(50) DEFAULT NULL,
                DOB VARCHAR(45) DEFAULT NULL,
                DOAdm VARCHAR(45) DEFAULT NULL,
                Class_Joined VARCHAR(45) DEFAULT NULL,
                Class_Leaved_Reason VARCHAR(45) DEFAULT NULL,
                Promote VARCHAR(45) DEFAULT 'YES',
                FeeDue VARCHAR(45) DEFAULT 'NO',
                DOL VARCHAR(45) DEFAULT NULL,
                DOTCApp VARCHAR(45) DEFAULT NULL,
                DOTransCert VARCHAR(45) DEFAULT NULL,
                Conduct VARCHAR(45) DEFAULT 'Satisfactory',
                IsDuplicate VARCHAR(45) DEFAULT NULL,
                CertificateID VARCHAR(45) NOT NULL,
                PRIMARY KEY (CertificateID)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            INSERT INTO tcreport_copy1
                (ID, Stud_Name, AdmnNo, Branch, Sex, Fname, Nation_Religion, CasteSubCat, DOB, DOAdm,
                 Class_Joined, Class_Leaved_Reason, Promote, FeeDue, DOL, DOTCApp, DOTransCert,
                 Conduct, IsDuplicate, CertificateID)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                DOL = VALUES(DOL),
                DOTCApp = VALUES(DOTCApp),
                DOTransCert = VALUES(DOTransCert),
                Class_Leaved_Reason = VALUES(Class_Leaved_Reason),
                Conduct = VALUES(Conduct),
                IsDuplicate = VALUES(IsDuplicate)
            """,
            (
                student.get("Stud_ID"),
                student.get("Stud_Name"),
                student.get("AdmnNo"),
                student.get("Course"),
                student.get("Sex"),
                student.get("Father_Name"),
                " / ".join([str(student.get("Nationality") or ""), str(student.get("Religion") or "")]).strip(" /"),
                " / ".join([str(student.get("Caste") or ""), str(student.get("Category") or ""), str(student.get("SubCategory") or "")]).strip(" /"),
                student.get("DOB"),
                student.get("Doj"),
                payload.class_joined.strip(),
                payload.reason_for_leaving.strip(),
                payload.qualified_for_promotion.strip(),
                "NO" if payload.fees_paid.strip().upper() in {"YES", "PAID"} else "YES",
                payload.date_of_leaving.strip(),
                payload.tc_application_date.strip(),
                payload.issue_date.strip(),
                payload.conduct.strip(),
                "YES" if payload.is_duplicate else "NO",
                certificate_id,
            ),
        )
    except Exception:
        # Legacy compatibility must not break the new TC record.
        pass


@router.get("/students")
def search_students(
    q: str = Query(""),
    course: str = Query(""),
    section: str = Query(""),
    limit: int = Query(40, ge=1, le=5000),
    offset: int = Query(0, ge=0),
    include_tc_details: bool = Query(True),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT Stud_ID, Stud_Name, AdmnNo, Course, Section, Sex, Father_Name, Mother_Name,
                   Nationality, Religion, Caste, Category, SubCategory, DOB, Doj, Date_Of_Leaving
            FROM studfulldetails
            WHERE 1=1
        """
        for roll_column in ("RollNo", "Roll_No", "Roll_Number", "RollNumber"):
            if _has_column(cursor, "studfulldetails", roll_column):
                sql = sql.replace("Date_Of_Leaving\n", f"Date_Of_Leaving, `{roll_column}` AS RollNo\n")
                break
        params: list[object] = []
        if _has_column(cursor, "studfulldetails", "Deactive"):
            sql += " AND COALESCE(Deactive, 0) = 0"
        if q.strip():
            like = f"%{q.strip()}%"
            sql += " AND (Stud_ID LIKE %s OR Stud_Name LIKE %s OR AdmnNo LIKE %s OR Father_Name LIKE %s)"
            params.extend([like, like, like, like])
        if course.strip():
            sql += " AND Course = %s"
            params.append(course.strip())
        if section.strip():
            sql += " AND Section = %s"
            params.append(section.strip())
        where_clause = sql[sql.index("WHERE 1=1"):]
        cursor.execute("SELECT COUNT(*) AS total FROM studfulldetails " + where_clause, tuple(params))
        total = int((cursor.fetchone() or {}).get("total") or 0)
        sql += " ORDER BY Course, Section, Stud_Name, Stud_ID LIMIT %s OFFSET %s"
        params.extend([limit, offset])
        cursor.execute(sql, tuple(params))
        students = cursor.fetchall()
        if include_tc_details:
            ensure_transfer_certificate_tables(conn)
            for student in students:
                existing = _existing_issued_tc(cursor, str(student.get("Stud_ID") or ""))
                due = _student_fee_due(cursor, str(student.get("Stud_ID") or ""), "")
                attendance = _attendance_summary(cursor, str(student.get("Stud_ID") or ""), str(student.get("Course") or ""), str(student.get("Section") or ""))
                student["tc_issued"] = bool(existing)
                student["tc_certificate_id"] = existing.get("certificate_id") if existing else ""
                student["tc_issue_date"] = existing.get("issue_date") if existing else ""
                student["tc_issued_at"] = existing.get("issued_at") if existing else ""
                student["fee_due"] = due
                student["attendance_summary"] = attendance
        return {"status": "success", "students": students, "total": total,
                "offset": offset, "limit": limit, "has_more": offset + len(students) < total}
    finally:
        conn.close()


@router.get("/meta")
def get_transfer_certificate_meta(include_counts: bool = Query(False), user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]
        cursor.execute("SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section")
        sections: dict[str, list[str]] = {}
        for row in cursor.fetchall() or []:
            course = row.get("Course") or ""
            section = row.get("Section") or ""
            if not section:
                continue
            sections.setdefault(course, [])
            if section not in sections[course]:
                sections[course].append(section)
        ensure_transfer_certificate_tables(conn)
        settings = _get_tc_settings(cursor)
        response = {"status": "success", "courses": courses, "sections": sections, "settings": settings}
        if include_counts:
            active = " WHERE COALESCE(Deactive, 0) = 0" if _has_column(cursor, "studfulldetails", "Deactive") else ""
            cursor.execute("SELECT Course, Section, COUNT(*) AS student_count FROM studfulldetails" + active + " GROUP BY Course, Section")
            course_counts, section_counts = {}, {}
            for row in cursor.fetchall():
                course = str(row.get("Course") or "")
                section = str(row.get("Section") or "")
                count = int(row.get("student_count") or 0)
                course_counts[course] = course_counts.get(course, 0) + count
                section_counts.setdefault(course, {})[section] = count
            response.update({"course_counts": course_counts, "section_counts": section_counts, "student_count": sum(course_counts.values())})
        return response
    finally:
        conn.close()


@router.put("/settings")
def update_transfer_certificate_settings(payload: TransferCertificateSettingsPayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO transfer_certificate_settings
                (id, id_format, block_fee_dues, auto_deactivate_student, updated_by)
            VALUES (1, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                id_format = VALUES(id_format),
                block_fee_dues = VALUES(block_fee_dues),
                auto_deactivate_student = VALUES(auto_deactivate_student),
                updated_by = VALUES(updated_by)
            """,
            (
                payload.id_format.strip() or "TC-{year}-{seq:05d}",
                int(payload.block_fee_dues),
                int(payload.auto_deactivate_student),
                user.get("username") or "",
            ),
        )
        allowed_defaults = {"conduct", "mother_tongue", "medium_instruction", "languages_part1", "languages_part2", "optional_part3", "checked_by", "principal_label", "note_text", "college_name_place"}
        default_limits = {"conduct":120,"mother_tongue":120,"medium_instruction":120,"checked_by":120,"principal_label":180,"note_text":1000}
        defaults = {key: str(text)[:default_limits.get(key,255)] for key, text in payload.defaults.items() if key in allowed_defaults}
        cursor.execute("UPDATE transfer_certificate_settings SET defaults_json=%s WHERE id=1", (json.dumps(defaults),))
        conn.commit()
        return {"status": "success", "message": "TC settings saved", "settings": payload.model_dump()}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/student/{stud_id}/issue-status")
def get_student_tc_issue_status(stud_id: str, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        student = _fetch_student(cursor, stud_id)
        existing = _existing_issued_tc(cursor, stud_id)
        due = _student_fee_due(cursor, stud_id, "")
        attendance = _attendance_summary(cursor, stud_id, str(student.get("Course") or ""), str(student.get("Section") or ""))
        cursor.execute(
            """
            SELECT certificate_id, issue_date, issued_at, is_duplicate, original_certificate_id, status
            FROM transfer_certificate_records
            WHERE stud_id = %s
            ORDER BY issued_at DESC
            """,
            (stud_id,),
        )
        return {
            "status": "success",
            "already_issued": bool(existing),
            "original": existing,
            "records": cursor.fetchall(),
            "fee_due": due,
            "attendance_summary": attendance,
        }
    finally:
        conn.close()


@router.get("")
def list_transfer_certificates(
    q: str = Query(""),
    status: str = Query(""),
    course: str = Query(""),
    section: str = Query(""),
    date_from: str = Query(""),
    date_to: str = Query(""),
    copy_type: str = Query(""),
    issued_by: str = Query(""),
    academic_year: str = Query(""),
    batch_id: str = Query(""),
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        sql = "SELECT * FROM transfer_certificate_records WHERE 1=1"
        params: list[object] = []
        if q.strip():
            like = f"%{q.strip()}%"
            sql += " AND (certificate_id LIKE %s OR stud_id LIKE %s OR stud_name LIKE %s OR admn_no LIKE %s)"
            params.extend([like, like, like, like])
        if status.strip():
            sql += " AND status = %s"
            params.append(status.strip())
        if course.strip():
            sql += " AND course = %s"
            params.append(course.strip())
        if section.strip():
            sql += " AND section = %s"
            params.append(section.strip())
        if date_from.strip():
            sql += " AND DATE(COALESCE(issue_date, issued_at)) >= %s"
            params.append(date_from.strip())
        if date_to.strip():
            sql += " AND DATE(COALESCE(issue_date, issued_at)) <= %s"
            params.append(date_to.strip())
        if copy_type.strip() == "original":
            sql += " AND COALESCE(is_duplicate, 0) = 0"
        elif copy_type.strip() == "duplicate":
            sql += " AND COALESCE(is_duplicate, 0) = 1"
        if issued_by.strip():
            sql += " AND issued_by = %s"
            params.append(issued_by.strip())
        if academic_year.strip():
            sql += " AND academic_year = %s"
            params.append(academic_year.strip())
        if batch_id.strip():
            sql += " AND batch_id = %s"
            params.append(batch_id.strip())
        sql += " ORDER BY issued_at DESC, certificate_id DESC LIMIT %s OFFSET %s"
        params.extend([limit, offset])
        cursor.execute(sql, tuple(params))
        return {"status": "success", "records": cursor.fetchall()}
    finally:
        conn.close()


def _audit_tc(cursor, certificate_id, action, username, reason="", before=None):
    cursor.execute("SELECT * FROM transfer_certificate_records WHERE certificate_id=%s", (certificate_id,))
    after = cursor.fetchone() or {}
    cursor.execute("""INSERT INTO transfer_certificate_history
        (certificate_id, action, reason, changed_by, changes_json, snapshot_json)
        VALUES (%s,%s,%s,%s,%s,%s)""", (certificate_id, action, reason, username,
        json.dumps(changed_fields(before or {}, after), default=str), json.dumps(after, default=str)))


@router.get("/{certificate_id}/history")
def get_tc_history(certificate_id: str, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id, action, reason, changed_by, changed_at, changes_json FROM transfer_certificate_history WHERE certificate_id=%s ORDER BY id DESC", (certificate_id,))
        rows = cursor.fetchall()
        for row in rows:
            row["changes"] = json.loads(row.pop("changes_json") or "{}")
        return {"history": rows}
    finally:
        conn.close()


@router.get("/{certificate_id}")
def get_transfer_certificate(certificate_id: str, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM transfer_certificate_records WHERE certificate_id=%s LIMIT 1", (certificate_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Transfer certificate not found")
        try:
            row["print_options"] = json.loads(row.get("print_options_json") or "{}")
        except Exception:
            row["print_options"] = {}
        return {"status": "success", "record": row}
    finally:
        conn.close()


@router.post("")
def create_transfer_certificate(payload: TransferCertificatePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        ensure_student_certificate_log_table(conn)
        cursor = conn.cursor(dictionary=True)
        settings = _get_tc_settings(cursor, lock=True)
        student = _fetch_student(cursor, payload.stud_id.strip())
        existing = _existing_issued_tc(cursor, payload.stud_id.strip())
        fee_due = _student_fee_due(cursor, payload.stud_id.strip(), payload.academic_year.strip())
        if fee_due.get("pending", 0) > 0 and (settings.get("block_fee_dues") or 0) and not payload.allow_fee_due:
            raise HTTPException(status_code=400, detail=f"Pending fee due exists: {fee_due.get('pending')}")
        if existing and not payload.is_duplicate:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "TC already issued for this student",
                    "certificate_id": existing.get("certificate_id"),
                    "issue_date": existing.get("issue_date"),
                    "issued_at": str(existing.get("issued_at") or ""),
                },
            )
        if payload.is_duplicate and not existing:
            raise HTTPException(status_code=400, detail="Original TC is not available. Duplicate TC can be issued only after an original TC exists.")
        if payload.is_duplicate and existing:
            if payload.original_certificate_id and payload.original_certificate_id != existing.get("certificate_id"):
                raise HTTPException(status_code=400, detail="Original certificate does not belong to this student")
            payload.original_certificate_id = existing.get("certificate_id") or ""
            certificate_id = _next_duplicate_tc_id(cursor, payload.original_certificate_id)
        else:
            certificate_id = _next_tc_id(cursor, payload.academic_year.strip())
        _upsert_transfer_certificate(cursor, payload, student, certificate_id, user.get("username") or "")
        if payload.status.strip() == "issued" and not payload.is_duplicate:
            _mark_student_inactive(cursor, payload.stud_id.strip(), payload.date_of_leaving.strip())
        conn.commit()
        return {"status": "success", "certificate_id": certificate_id, "message": "Transfer Certificate duplicate created" if payload.is_duplicate else "Transfer Certificate created"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/bulk-generate")
def bulk_generate_transfer_certificates(payload: BulkTransferCertificatePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        ensure_student_certificate_log_table(conn)
        cursor = conn.cursor(dictionary=True)
        settings = _get_tc_settings(cursor, lock=True)
        batch_id = payload.request_id.strip() or str(uuid.uuid4())
        digest = hashlib.sha256(json.dumps(payload.model_dump(exclude={"request_id"}), sort_keys=True).encode()).hexdigest()
        cursor.execute("SELECT * FROM transfer_certificate_batches WHERE batch_id=%s FOR UPDATE", (batch_id,))
        previous_batch = cursor.fetchone()
        if previous_batch:
            if previous_batch["payload_hash"] != digest:
                raise HTTPException(status_code=409, detail="Batch request was changed. Review students again.")
            return json.loads(previous_batch["result_json"])
        students = _fetch_students_for_scope(cursor, payload.course.strip(), payload.section.strip())
        if not students:
            raise HTTPException(status_code=404, detail="No students found for selected class/section")
        settings = _get_tc_settings(cursor, lock=True)

        created: list[dict] = []
        skipped: list[dict] = []
        for student in students:
            stud_id = str(student.get("Stud_ID") or "")
            if payload.included_student_ids is not None and stud_id not in payload.included_student_ids:
                skipped.append({"stud_id": stud_id, "stud_name": student.get("Stud_Name"), "reason": "not_reviewed"})
                continue
            if stud_id in payload.excluded_student_ids:
                skipped.append({"stud_id": stud_id, "stud_name": student.get("Stud_Name"), "reason": "excluded"})
                continue
            existing = _existing_issued_tc(cursor, stud_id)
            due = _student_fee_due(cursor, stud_id, payload.academic_year.strip())
            if due.get("pending", 0) > 0 and (settings.get("block_fee_dues") or 0) and not payload.allow_fee_due:
                skipped.append({
                    "stud_id": stud_id,
                    "stud_name": student.get("Stud_Name"),
                    "certificate_id": "",
                    "issue_date": "",
                    "reason": "fee_due",
                    "pending": due.get("pending"),
                })
                continue
            if existing and not payload.allow_duplicates:
                skipped.append({
                    "stud_id": stud_id,
                    "stud_name": student.get("Stud_Name"),
                    "certificate_id": existing.get("certificate_id"),
                    "issue_date": existing.get("issue_date"),
                    "reason": "already_issued",
                })
                continue

            duplicate_of = str(existing.get("certificate_id") or "") if existing and payload.allow_duplicates else ""
            student_payload = _bulk_payload_for_student(payload, student, duplicate_of)
            validation = validate_certificate(student_payload, student)
            if validation:
                skipped.append({"stud_id": stud_id, "stud_name": student.get("Stud_Name"), "reason": "missing_or_invalid_details", "fields": validation})
                continue
            certificate_id = _next_duplicate_tc_id(cursor, duplicate_of) if duplicate_of else _next_tc_id(cursor, payload.academic_year.strip())
            _upsert_transfer_certificate(cursor, student_payload, student, certificate_id, user.get("username") or "")
            if student_payload.status.strip() == "issued" and not student_payload.is_duplicate:
                _mark_student_inactive(cursor, stud_id, student_payload.date_of_leaving.strip())
            cursor.execute("SELECT * FROM transfer_certificate_records WHERE certificate_id=%s LIMIT 1", (certificate_id,))
            record = cursor.fetchone() or {"certificate_id": certificate_id, "stud_id": stud_id}
            cursor.execute("UPDATE transfer_certificate_records SET batch_id=%s WHERE certificate_id=%s", (batch_id, certificate_id))
            record["batch_id"] = batch_id
            created.append(record)

        result = {
            "status": "success", "batch_id": batch_id,
            "message": f"Generated {len(created)} transfer certificate(s).",
            "created": created, "skipped": skipped, "total_students": len(students),
        }
        cursor.execute("INSERT INTO transfer_certificate_batches (batch_id,payload_hash,result_json,created_by) VALUES (%s,%s,%s,%s)",
                       (batch_id, digest, json.dumps(result, default=str), user.get("username") or ""))
        conn.commit()
        return result

    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


def _cancel_and_restore(cursor, certificate_id, payload, user):
    if not payload.reason.strip():
        raise HTTPException(status_code=422, detail="A reason is required")
    # Use the same lock order as issuance to avoid deadlocks.
    _get_tc_settings(cursor, lock=True)
    cursor.execute("SELECT * FROM transfer_certificate_records WHERE certificate_id=%s FOR UPDATE", (certificate_id,))
    previous = cursor.fetchone()
    if not previous:
        raise HTTPException(status_code=404, detail="Transfer certificate not found")
    if payload.restore_student:
        if previous.get("is_duplicate"):
            raise HTTPException(status_code=409, detail="Restore using the original TC")
        if not payload.course.strip() or not payload.section.strip():
            raise HTTPException(status_code=422, detail="Review the restoration class and section")
        cursor.execute("SELECT certificate_id FROM transfer_certificate_records WHERE stud_id=%s AND status='issued' AND COALESCE(is_duplicate,0)=0 AND certificate_id<>%s FOR UPDATE", (previous["stud_id"], certificate_id))
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="Another original TC is issued for this student")
        cursor.execute("SELECT Stud_ID, Course, Section, Deactive, Date_Of_Leaving FROM studfulldetails WHERE Stud_ID=%s FOR UPDATE", (previous["stud_id"],))
        student_before = cursor.fetchone()
        if not student_before:
            raise HTTPException(status_code=404, detail="Student record no longer exists")
        payload.reason = payload.reason.strip()
        restore_note = json.dumps(student_before, default=str)
        if previous.get("status") == "cancelled":
            cursor.execute("SELECT id FROM transfer_certificate_history WHERE certificate_id=%s AND action='restored' LIMIT 1", (certificate_id,))
            if cursor.fetchone():
                raise HTTPException(status_code=409, detail="This TC has already been restored")
        cursor.execute("UPDATE studfulldetails SET Deactive=0, Course=%s, Section=%s, Date_Of_Leaving=NULL WHERE Stud_ID=%s", (payload.course.strip(), payload.section.strip(), previous["stud_id"]))
    cursor.execute("SELECT * FROM transfer_certificate_records WHERE original_certificate_id=%s AND status='issued' FOR UPDATE", (certificate_id,))
    affected = [previous] + (cursor.fetchall() or [])
    for record in affected:
        cid = record["certificate_id"]
        cursor.execute("UPDATE transfer_certificate_records SET status='cancelled', cancel_reason=%s, cancelled_by=%s, cancelled_at=NOW() WHERE certificate_id=%s", (payload.reason.strip(), user.get("username") or "", cid))
        cursor.execute("UPDATE student_certificate_log SET status='cancelled' WHERE certificate_id=%s", (cid,))
        _audit_tc(cursor, cid, "restored" if payload.restore_student and cid == certificate_id else "cancelled", user.get("username") or "", payload.reason.strip() + (f" | Restore to {payload.course.strip()} / {payload.section.strip()} | Previous student: {restore_note}" if payload.restore_student else ""), record)


@router.post("/bulk-restore")
def bulk_restore_students(payload: BulkRestorePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        for cid in sorted(set(payload.certificate_ids)):
            _cancel_and_restore(cursor, cid, TransferCertificateCancelPayload(reason=payload.reason, restore_student=True, course=payload.course, section=payload.section), user)
        conn.commit()
        return {"status": "success", "message": f"Restored {len(set(payload.certificate_ids))} students"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/{certificate_id}/cancel")
def cancel_transfer_certificate(certificate_id: str, payload: TransferCertificateCancelPayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        _cancel_and_restore(cursor, certificate_id, payload, user)
        conn.commit()
        return {"status": "success", "message": "TC cancelled and student restored" if payload.restore_student else "Transfer Certificate cancelled"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/{certificate_id}/print-log")
def log_transfer_certificate_print(certificate_id: str, payload: TransferCertificatePrintPayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT certificate_id, stud_id FROM transfer_certificate_records WHERE certificate_id=%s LIMIT 1", (certificate_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Transfer certificate not found")
        cursor.execute(
            """
            INSERT INTO transfer_certificate_print_log
                (certificate_id, stud_id, copy_type, reason, printed_by)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (certificate_id, row.get("stud_id"), payload.copy_type.strip(), payload.reason.strip(), user.get("username") or ""),
        )
        cursor.execute(
            """
            UPDATE transfer_certificate_records
            SET print_count = COALESCE(print_count, 0) + 1,
                last_printed_at = NOW()
            WHERE certificate_id=%s
            """,
            (certificate_id,),
        )
        conn.commit()
        return {"status": "success", "message": "Print logged"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/{certificate_id}/print-log")
def get_transfer_certificate_print_log(certificate_id: str, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            "SELECT * FROM transfer_certificate_print_log WHERE certificate_id=%s ORDER BY printed_at DESC, id DESC",
            (certificate_id,),
        )
        return {"status": "success", "logs": cursor.fetchall()}
    finally:
        conn.close()


@router.put("/{certificate_id}")
def update_transfer_certificate(certificate_id: str, payload: TransferCertificatePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_transfer_certificate_tables(conn)
        ensure_student_certificate_log_table(conn)
        cursor = conn.cursor(dictionary=True)
        settings = _get_tc_settings(cursor, lock=True)
        cursor.execute("SELECT * FROM transfer_certificate_records WHERE certificate_id=%s LIMIT 1 FOR UPDATE", (certificate_id,))
        previous = cursor.fetchone()
        if not previous:
            raise HTTPException(status_code=404, detail="Transfer certificate not found")
        if previous.get("status") == "cancelled":
            raise HTTPException(status_code=409, detail="Cancelled certificates cannot be edited")
        if str(previous["stud_id"]) != payload.stud_id.strip() or bool(previous.get("is_duplicate")) != payload.is_duplicate or (previous.get("original_certificate_id") or "") != payload.original_certificate_id:
            raise HTTPException(status_code=409, detail="Student and original/duplicate identity cannot be changed")
        if previous.get("status") == "issued" and (payload.status != "issued" or not payload.correction_note.strip()):
            raise HTTPException(status_code=422, detail={"fields": {"correction_note": "Issued certificates require a correction reason and must stay issued."}})
        if payload.status == "issued" and not payload.is_duplicate:
            original = _existing_issued_tc(cursor, payload.stud_id.strip())
            if original and original["certificate_id"] != certificate_id:
                raise HTTPException(status_code=409, detail="Another original TC is already issued")
        if payload.is_duplicate:
            original = _existing_issued_tc(cursor, payload.stud_id.strip())
            if not original or original["certificate_id"] != payload.original_certificate_id:
                raise HTTPException(status_code=409, detail="The referenced original is no longer issued")
        cursor.execute("SELECT id FROM transfer_certificate_history WHERE certificate_id=%s LIMIT 1", (certificate_id,))
        if not cursor.fetchone():
            _audit_tc(cursor, certificate_id, "baseline", user.get("username") or "")
        fee_due = _student_fee_due(cursor, payload.stud_id.strip(), payload.academic_year.strip())
        if fee_due.get("pending", 0) > 0 and (settings.get("block_fee_dues") or 0) and not payload.allow_fee_due:
            raise HTTPException(status_code=400, detail=f"Pending fee due exists: {fee_due.get('pending')}")
        student = _fetch_student(cursor, payload.stud_id.strip())
        for source, stored in [("Stud_Name","stud_name"),("AdmnNo","admn_no"),("Course","course"),("Section","section"),("DOB","dob"),("Doj","doj")]:
            if previous.get("status") == "issued":
                student[source] = previous.get(stored)
        _upsert_transfer_certificate(cursor, payload, student, certificate_id, user.get("username") or "")
        if payload.status.strip() == "issued" and not payload.is_duplicate:
            _mark_student_inactive(cursor, payload.stud_id.strip(), payload.date_of_leaving.strip())
        conn.commit()
        return {"status": "success", "certificate_id": certificate_id, "message": "Transfer Certificate updated"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


def _upsert_transfer_certificate(cursor, payload: TransferCertificatePayload, student: dict, certificate_id: str, username: str) -> None:
    errors = validate_certificate(payload, student)
    if errors:
        raise HTTPException(status_code=422, detail={"message": "Review certificate details", "fields": errors})
    cursor.execute("SELECT * FROM transfer_certificate_records WHERE certificate_id=%s", (certificate_id,))
    before = cursor.fetchone()
    student = dict(student)
    if payload.father_name is not None:
        student["Father_Name"] = payload.father_name.strip()
    if payload.mother_name is not None:
        student["Mother_Name"] = payload.mother_name.strip()
    if payload.date_admission:
        student["Doj"] = payload.date_admission
    issue_date = payload.issue_date.strip() or _today()
    tc_application_date = payload.tc_application_date.strip() or issue_date
    date_of_leaving = payload.date_of_leaving.strip() or student.get("Date_Of_Leaving") or ""
    caste_category = " / ".join(
        [str(student.get("Caste") or ""), str(student.get("Category") or ""), str(student.get("SubCategory") or "")]
    ).strip(" /")

    cursor.execute(
        """
        INSERT INTO transfer_certificate_records (
            certificate_id, stud_id, stud_name, admn_no, course, section, gender, father_name, mother_name,
            nationality, religion, caste_category, dob, doj, academic_year, class_joined, class_left,
            date_of_leaving, tc_application_date, issue_date, reason_for_leaving, qualified_for_promotion,
            fees_paid, conduct, subjects, attendance, abilities, is_duplicate, original_certificate_id,
            college_name_place, parent_guardian_mother_name, mother_tongue, medium_instruction,
            languages_part1, languages_part2, optional_part3, first_admitted_class_year,
            qualified_study_next_class, eligible_university_course, scholarship, scholarship_details,
            concession, concession_details, identification_mark_1, identification_mark_2,
            checked_by, principal_label, note_text, print_options_json, remarks, status, issued_by,
            duplicate_reason, correction_note, collected_by, collected_mobile, collected_relation,
            attachment_name, attachment_note
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            academic_year = VALUES(academic_year),
            class_joined = VALUES(class_joined),
            class_left = VALUES(class_left),
            date_of_leaving = VALUES(date_of_leaving),
            tc_application_date = VALUES(tc_application_date),
            issue_date = VALUES(issue_date),
            reason_for_leaving = VALUES(reason_for_leaving),
            qualified_for_promotion = VALUES(qualified_for_promotion),
            fees_paid = VALUES(fees_paid),
            conduct = VALUES(conduct),
            subjects = VALUES(subjects),
            attendance = VALUES(attendance),
            abilities = VALUES(abilities),
            is_duplicate = VALUES(is_duplicate),
            original_certificate_id = VALUES(original_certificate_id),
            college_name_place = VALUES(college_name_place),
            parent_guardian_mother_name = VALUES(parent_guardian_mother_name),
            mother_tongue = VALUES(mother_tongue),
            medium_instruction = VALUES(medium_instruction),
            languages_part1 = VALUES(languages_part1),
            languages_part2 = VALUES(languages_part2),
            optional_part3 = VALUES(optional_part3),
            first_admitted_class_year = VALUES(first_admitted_class_year),
            qualified_study_next_class = VALUES(qualified_study_next_class),
            eligible_university_course = VALUES(eligible_university_course),
            scholarship = VALUES(scholarship),
            scholarship_details = VALUES(scholarship_details),
            concession = VALUES(concession),
            concession_details = VALUES(concession_details),
            identification_mark_1 = VALUES(identification_mark_1),
            identification_mark_2 = VALUES(identification_mark_2),
            checked_by = VALUES(checked_by),
            principal_label = VALUES(principal_label),
            note_text = VALUES(note_text),
            print_options_json = VALUES(print_options_json),
            remarks = VALUES(remarks),
            status = VALUES(status),
            duplicate_reason = VALUES(duplicate_reason),
            correction_note = VALUES(correction_note),
            collected_by = VALUES(collected_by),
            collected_mobile = VALUES(collected_mobile),
            collected_relation = VALUES(collected_relation),
            attachment_name = VALUES(attachment_name),
            attachment_note = VALUES(attachment_note)
        """,
        (
            certificate_id,
            student.get("Stud_ID"),
            student.get("Stud_Name"),
            student.get("AdmnNo"),
            student.get("Course"),
            student.get("Section"),
            student.get("Sex"),
            student.get("Father_Name"),
            student.get("Mother_Name"),
            student.get("Nationality"),
            student.get("Religion"),
            caste_category,
            student.get("DOB"),
            student.get("Doj"),
            payload.academic_year.strip(),
            payload.class_joined.strip(),
            payload.class_left.strip() or student.get("Course") or "",
            date_of_leaving,
            tc_application_date,
            issue_date,
            payload.reason_for_leaving.strip(),
            payload.qualified_for_promotion.strip(),
            payload.fees_paid.strip(),
            payload.conduct.strip(),
            payload.subjects.strip(),
            payload.attendance.strip(),
            payload.abilities.strip(),
            int(payload.is_duplicate),
            payload.original_certificate_id.strip(),
            payload.college_name_place.strip(),
            payload.parent_guardian_mother_name.strip(),
            payload.mother_tongue.strip(),
            payload.medium_instruction.strip(),
            payload.languages_part1.strip(),
            payload.languages_part2.strip(),
            payload.optional_part3.strip(),
            payload.first_admitted_class_year.strip(),
            payload.qualified_study_next_class.strip(),
            payload.eligible_university_course.strip(),
            payload.scholarship.strip(),
            payload.scholarship_details.strip(),
            payload.concession.strip(),
            payload.concession_details.strip(),
            payload.identification_mark_1.strip(),
            payload.identification_mark_2.strip(),
            payload.checked_by.strip(),
            payload.principal_label.strip() or "Signature and seal of Principal",
            payload.note_text.strip(),
            json.dumps(payload.print_options or {}),
            payload.remarks.strip(),
            payload.status.strip() or "issued",
            username,
            payload.duplicate_reason.strip(),
            payload.correction_note.strip(),
            payload.collected_by.strip(),
            payload.collected_mobile.strip(),
            payload.collected_relation.strip(),
            payload.attachment_name.strip(),
            payload.attachment_note.strip(),
        ),
    )
    cursor.execute("""UPDATE transfer_certificate_records SET guardian_name=%s, dob_words=%s,
        nationality_religion=%s, caste_category=%s, father_name=%s, mother_name=%s, doj=%s WHERE certificate_id=%s""",
        (payload.guardian_name, payload.dob_words, payload.nationality_religion,
         payload.caste_category or caste_category, student.get("Father_Name"), student.get("Mother_Name"),
         student.get("Doj"), certificate_id))
    _audit_tc(cursor, certificate_id, "corrected" if before and before.get("status") == "issued" else "updated" if before else "created", username, payload.correction_note, before)
    _write_certificate_log(cursor, payload, student, certificate_id, username)
    _write_legacy_tc_copy(cursor, payload, student, certificate_id)
