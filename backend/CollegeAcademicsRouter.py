from contextlib import contextmanager
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from hashlib import sha256
import json
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator

import database
from AuthRouter import get_current_user, require_college_exam_access, require_roles
from institution_profiles import INSTITUTION_PROFILES, institution_profile

router = APIRouter(prefix="/api/college-academics", dependencies=[Depends(require_college_exam_access)])

portal_router = APIRouter(prefix="/api/college-academics")

DDL = (
    """CREATE TABLE IF NOT EXISTS college_university_subject_mappings (
        university_subject_code VARCHAR(45) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin PRIMARY KEY,
        erp_subject_code VARCHAR(32) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_curricula (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        department VARCHAR(80) NOT NULL,
        programme VARCHAR(100) NOT NULL,
        batch VARCHAR(20) NOT NULL,
        regulation VARCHAR(45) NOT NULL,
        UNIQUE KEY (department, programme, batch, regulation)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_subjects (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        curriculum_id BIGINT NOT NULL,
        semester SMALLINT NOT NULL,
        code VARCHAR(32) NOT NULL,
        title VARCHAR(120) NOT NULL,
        credits DECIMAL(5,2) NOT NULL,
        component VARCHAR(12) NOT NULL,
        elective_group VARCHAR(45) NOT NULL,
        UNIQUE KEY (curriculum_id, semester, code),
        FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_enrolments (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        student_id VARCHAR(45) NOT NULL,
        curriculum_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        semester SMALLINT NOT NULL,
        entry_type VARCHAR(16) NOT NULL,
        university_number VARCHAR(60) NOT NULL,
        UNIQUE KEY (student_id, academic_year, semester),
        FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_registrations (
        enrolment_id BIGINT NOT NULL,
        subject_id BIGINT NOT NULL,
        PRIMARY KEY (enrolment_id, subject_id),
        FOREIGN KEY (enrolment_id) REFERENCES college_enrolments(id),
        FOREIGN KEY (subject_id) REFERENCES college_subjects(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_portal_access (
        user_id INT PRIMARY KEY,
        role VARCHAR(20) NOT NULL,
        scope VARCHAR(80) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_lab_batches (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        subject_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        name VARCHAR(60) NOT NULL,
        UNIQUE KEY (subject_id, academic_year, name),
        FOREIGN KEY (subject_id) REFERENCES college_subjects(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_teaching_sessions (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        subject_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        lab_batch_id BIGINT NULL,
        group_key BIGINT NOT NULL,
        faculty_id VARCHAR(45) NOT NULL,
        session_date DATE NOT NULL,
        period SMALLINT NOT NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'scheduled',
        UNIQUE KEY (subject_id, academic_year, group_key, session_date, period),
        FOREIGN KEY (subject_id) REFERENCES college_subjects(id),
        FOREIGN KEY (lab_batch_id) REFERENCES college_lab_batches(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_session_attendance (
        session_id BIGINT NOT NULL,
        enrolment_id BIGINT NOT NULL,
        status VARCHAR(12) NOT NULL,
        PRIMARY KEY (session_id, enrolment_id),
        FOREIGN KEY (session_id) REFERENCES college_teaching_sessions(id),
        FOREIGN KEY (enrolment_id) REFERENCES college_enrolments(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_faculty_attendance_access (
        user_id BIGINT NOT NULL,
        subject_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        section VARCHAR(45) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        PRIMARY KEY (user_id, subject_id, academic_year, section),
        FOREIGN KEY (subject_id) REFERENCES college_subjects(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_attendance_oversight (
        user_id BIGINT NOT NULL,
        scope_type VARCHAR(20) NOT NULL,
        curriculum_id BIGINT NOT NULL DEFAULT 0,
        academic_year VARCHAR(45) NOT NULL DEFAULT '',
        target VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT '',
        PRIMARY KEY (user_id, scope_type, curriculum_id, academic_year, target)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_attendance_policies (
        curriculum_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        minimum_percent DECIMAL(5,2) NOT NULL,
        duty_leave_counts BOOLEAN NOT NULL,
        calculation_scope VARCHAR(12) NOT NULL DEFAULT 'subject',
        PRIMARY KEY (curriculum_id, academic_year),
        FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_attendance_decisions (
        enrolment_id BIGINT NOT NULL,
        subject_id BIGINT NOT NULL,
        decision VARCHAR(12) NOT NULL,
        reason VARCHAR(255) NOT NULL,
        PRIMARY KEY (enrolment_id, subject_id),
        FOREIGN KEY (enrolment_id, subject_id) REFERENCES college_registrations(enrolment_id, subject_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_teaching_audit (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        event VARCHAR(24) NOT NULL,
        target_id BIGINT NOT NULL,
        actor VARCHAR(50) NOT NULL,
        reason VARCHAR(255) NOT NULL,
        details JSON NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_exam_offerings (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        subject_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        name VARCHAR(100) NOT NULL,
        attempt_type VARCHAR(16) NOT NULL,
        registration_opens DATE NOT NULL,
        registration_closes DATE NOT NULL,
        attendance_required BOOLEAN NOT NULL,
        UNIQUE KEY (subject_id, academic_year, name, attempt_type),
        FOREIGN KEY (subject_id) REFERENCES college_subjects(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_exam_attempts (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        offering_id BIGINT NOT NULL,
        enrolment_id BIGINT NOT NULL,
        eligibility_at_registration VARCHAR(16) NOT NULL,
        registered_by VARCHAR(50) NOT NULL,
        registered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY (offering_id, enrolment_id),
        FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id),
        FOREIGN KEY (enrolment_id) REFERENCES college_enrolments(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_exam_result_versions (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        attempt_id BIGINT NOT NULL,
        revision INT NOT NULL,
        status VARCHAR(16) NOT NULL,
        source VARCHAR(16) NOT NULL,
        source_reference VARCHAR(120) NOT NULL,
        result_data JSON NOT NULL,
        entered_by VARCHAR(50) NOT NULL,
        reviewed_by VARCHAR(50) NULL,
        approved_by VARCHAR(50) NULL,
        published_by VARCHAR(50) NULL,
        published_at TIMESTAMP NULL,
        revision_reason VARCHAR(255) NOT NULL,
        UNIQUE KEY (attempt_id, revision),
        FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_exam_receipts (
        attempt_id BIGINT PRIMARY KEY,
        academic_year VARCHAR(45) NOT NULL,
        receipt_no BIGINT NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        UNIQUE KEY (academic_year, receipt_no),
        FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_exam_internal_marks (
        attempt_id BIGINT PRIMARY KEY,
        marks JSON NOT NULL,
        recorded_by VARCHAR(50) NOT NULL,
        FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_promotion_rules (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        curriculum_id BIGINT NOT NULL,
        source_term SMALLINT NOT NULL,
        target_term SMALLINT NOT NULL,
        version INT NOT NULL,
        rules JSON NOT NULL,
        created_by VARCHAR(50) NOT NULL,
        UNIQUE KEY (curriculum_id, source_term, target_term, version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_promotion_batches (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        rule_id BIGINT NOT NULL,
        source_year VARCHAR(45) NOT NULL,
        target_year VARCHAR(45) NOT NULL,
        status VARCHAR(15) NOT NULL,
        decisions JSON NOT NULL,
        created_by VARCHAR(50) NOT NULL,
        reviewed_by VARCHAR(50) DEFAULT NULL,
        applied_by VARCHAR(50) DEFAULT NULL,
        reviewed_at DATETIME DEFAULT NULL,
        applied_at DATETIME DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (rule_id) REFERENCES college_promotion_rules(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_promotion_outcomes (
        source_enrolment_id BIGINT PRIMARY KEY,
        batch_id BIGINT NOT NULL,
        target_enrolment_id BIGINT DEFAULT NULL,
        decision VARCHAR(20) NOT NULL,
        reason VARCHAR(255) NOT NULL,
        FOREIGN KEY (source_enrolment_id) REFERENCES college_enrolments(id),
        FOREIGN KEY (target_enrolment_id) REFERENCES college_enrolments(id),
        FOREIGN KEY (batch_id) REFERENCES college_promotion_batches(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_promotion_registration (
        enrolment_id BIGINT PRIMARY KEY,
        source_enrolment_id BIGINT NOT NULL,
        rule_id BIGINT NOT NULL,
        status VARCHAR(15) NOT NULL,
        elective_ids JSON NOT NULL,
        approved_by VARCHAR(50) DEFAULT NULL,
        approved_at DATETIME DEFAULT NULL,
        FOREIGN KEY (enrolment_id) REFERENCES college_enrolments(id),
        FOREIGN KEY (source_enrolment_id) REFERENCES college_enrolments(id),
        FOREIGN KEY (rule_id) REFERENCES college_promotion_rules(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_revaluation_policies (
        offering_id BIGINT PRIMARY KEY,
        opens_on DATE NOT NULL,
        closes_on DATE NOT NULL,
        fee_type VARCHAR(60) NOT NULL DEFAULT '',
        fee_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
        FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_exam_applications (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        enrolment_id BIGINT NOT NULL,
        offering_id BIGINT NOT NULL,
        kind VARCHAR(20) NOT NULL,
        attempt_id BIGINT NULL,
        baseline_revision INT NOT NULL DEFAULT 0,
        revaluation_fee_type VARCHAR(60) NOT NULL DEFAULT '',
        revaluation_fee_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
        reason VARCHAR(500) NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'submitted',
        review_note VARCHAR(500) NULL,
        receipt_no BIGINT NULL,
        reviewed_by VARCHAR(120) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_college_application (enrolment_id, offering_id, kind, baseline_revision),
        FOREIGN KEY (enrolment_id) REFERENCES college_enrolments(id),
        FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id),
        FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_cohort_placements (
        curriculum_id BIGINT NOT NULL,
        academic_year VARCHAR(45) NOT NULL,
        eligible INT UNSIGNED NOT NULL,
        placed INT UNSIGNED NOT NULL,
        evidence VARCHAR(255) NOT NULL,
        recorded_by VARCHAR(120) NOT NULL,
        PRIMARY KEY (curriculum_id, academic_year),
        FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_progression_policies (
        curriculum_id BIGINT PRIMARY KEY,
        minimum_credits DECIMAL(7,2) NOT NULL,
        max_backlogs SMALLINT NOT NULL,
        FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_completion_policies (
        curriculum_id BIGINT PRIMARY KEY,
        final_term SMALLINT NOT NULL,
        minimum_credits DECIMAL(7,2) NOT NULL,
        FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS college_document_issues (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        student_id VARCHAR(45) NOT NULL,
        kind VARCHAR(20) NOT NULL,
        fingerprint CHAR(64) NOT NULL UNIQUE,
        snapshot JSON NOT NULL,
        issued_by VARCHAR(120) NOT NULL,
        issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (student_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
)


def ensure_tables(conn):
    cursor = conn.cursor()
    try:
        for statement in DDL:
            table = statement.split()[5]
            if not database._table_exists(cursor, table):
                cursor.execute(statement)
        database._ensure_columns(cursor, "college_curricula", {
            "term_type": "term_type VARCHAR(12) NOT NULL DEFAULT 'semester'",
        })
        database._ensure_columns(cursor, "college_subjects", {
            "prerequisite_code": "prerequisite_code VARCHAR(32) NOT NULL DEFAULT ''",
            "subject_category": "subject_category VARCHAR(20) NOT NULL DEFAULT 'core'",
        })
        database._ensure_columns(cursor, "college_registrations", {
            "lab_batch_id": "lab_batch_id BIGINT DEFAULT NULL",
            "prerequisite_verified_by": "prerequisite_verified_by VARCHAR(50) DEFAULT NULL",
        })
        database._ensure_columns(cursor, "college_teaching_sessions", {
            "timetable_slot_id": "timetable_slot_id INT DEFAULT NULL",
            "room_name": "room_name VARCHAR(120) DEFAULT NULL",
            "target_section": "target_section VARCHAR(45) DEFAULT NULL",
            "lesson_plan_id": "lesson_plan_id INT DEFAULT NULL",
            "assignment_id": "assignment_id INT DEFAULT NULL",
        })
        database._ensure_columns(cursor, "college_exam_offerings", {
            "exam_authority": "exam_authority VARCHAR(16) DEFAULT NULL",
            "assessment_rules": "assessment_rules JSON DEFAULT NULL",
            "fee_type": "fee_type VARCHAR(100) DEFAULT NULL",
            "fee_amount": "fee_amount DECIMAL(12,2) NOT NULL DEFAULT 0",
            "exam_date": "exam_date DATE DEFAULT NULL",
            "venue": "venue VARCHAR(120) DEFAULT NULL",
            "invigilator_id": "invigilator_id VARCHAR(45) DEFAULT NULL",
        })
        database._ensure_columns(cursor, "college_exam_attempts", {
            "seat_number": "seat_number VARCHAR(30) DEFAULT NULL",
        })
        database._ensure_index(cursor, "college_exam_attempts", "uq_college_exam_seat", "offering_id, seat_number", unique=True)
        conn.commit()
    finally:
        cursor.close()


@contextmanager
def workspace(write=False, faculty_attendance=False, oversight=False, documents=False, promotion=False, applications=False, placements=False, coe=False, coe_scans=False, coe_evaluation=False, coe_marks=False, coe_release=False, coe_issues=False, coe_quality=False, subject_mappings=False):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "Database unavailable.")
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT institution_profile FROM school_profile WHERE id = 1")
        row = cursor.fetchone()
        if not row or institution_profile(row["institution_profile"]) == "school":
            raise HTTPException(403, "Select a college profile in Institute Setup.")
        if (not database._table_exists(cursor, "college_progression_policies")
                or not database._column_exists(cursor, "college_exam_attempts", "seat_number")
                or not database._column_exists(cursor, "college_exam_offerings", "exam_authority")
                or (subject_mappings and not database._table_exists(cursor, "college_university_subject_mappings"))
                or not database._table_exists(cursor, "college_portal_access")
                or (faculty_attendance and not database._table_exists(cursor, "college_faculty_attendance_access"))
                or (oversight and not database._table_exists(cursor, "college_attendance_oversight"))
                or (placements and not database._table_exists(cursor, "college_cohort_placements"))
                or (applications and (not database._table_exists(cursor, "college_exam_applications")
                                      or not database._table_exists(cursor, "college_revaluation_policies")))
                or (promotion and not database._table_exists(cursor, "college_promotion_registration"))
                or (documents and (not database._table_exists(cursor, "college_document_issues")
                                   or not database._table_exists(cursor, "college_completion_policies")))
                or not database._column_exists(cursor, "college_teaching_sessions", "assignment_id")
                or not database._column_exists(cursor, "college_teaching_sessions", "target_section")):
            if database.is_production_safe_mode():
                raise HTTPException(503, "College Academics requires a database upgrade.")
            ensure_tables(conn)
        if coe and any(not database._table_exists(cursor, table) for table in
                       ("coe_paper_setups", "coe_paper_duties", "coe_audit")):
            if database.is_production_safe_mode():
                raise HTTPException(503, "The COE workspace requires a database upgrade.")
            from COERouter import ensure_tables as ensure_coe_tables

            ensure_coe_tables(conn)
        if coe_scans:
            from COEScansRouter import TABLES, ensure_tables as ensure_scan_tables

            if (any(not database._table_exists(cursor, table) for table in TABLES)
                    or not database._column_exists(cursor, "coe_scripts", "opened_at")):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "Answer script scanning requires a database upgrade.")
                ensure_scan_tables(conn)
        if coe_evaluation:
            from COEEvaluationRouter import AI_TABLE, TABLE, ensure_tables as ensure_evaluation_tables

            if not database._table_exists(cursor, TABLE) or not database._table_exists(cursor, AI_TABLE):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "Manual evaluation requires a database upgrade.")
                ensure_evaluation_tables(conn)
        if coe_issues:
            from COEEvaluationRouter import ISSUE_TABLE, ensure_issue_tables

            if not database._table_exists(cursor, ISSUE_TABLE):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "Scan issue reporting requires a database upgrade.")
                ensure_issue_tables(conn)
        if coe_quality:
            from COEEvaluationOps import TABLE as QUALITY_TABLE, ensure_tables as ensure_quality_tables

            if not database._table_exists(cursor, QUALITY_TABLE):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "Evaluation quality review requires a database upgrade.")
                ensure_quality_tables(conn)
        if coe_marks:
            from COEMarksRouter import TABLES as MARKS_TABLES, ensure_tables as ensure_marks_tables

            if any(not database._table_exists(cursor, table) for table in MARKS_TABLES):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "COE marks management requires a database upgrade.")
                ensure_marks_tables(conn)
        if coe_release:
            from COEReleaseRouter import TABLE as RELEASE_TABLE, ensure_tables as ensure_release_tables

            if not database._table_exists(cursor, RELEASE_TABLE):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "COE result release requires a database upgrade.")
                ensure_release_tables(conn)
        if write:
            # Discard the read-only schema probe snapshot before waiting on the
            # tenant write lock. The next consistent read must see the last writer.
            if conn.in_transaction is True:
                conn.rollback()
            cursor.execute("SELECT institution_profile FROM school_profile WHERE id = 1 FOR UPDATE")
            row = cursor.fetchone()
            if not row or institution_profile(row["institution_profile"]) == "school":
                raise HTTPException(403, "Select a college profile in Institute Setup.")
        yield cursor
        if write:
            conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()
        conn.close()


class AcademicInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


Name = Annotated[str, StringConstraints(min_length=1, max_length=80)]
ShortCode = Annotated[str, StringConstraints(min_length=1, max_length=45)]
Semester = Annotated[int, Field(ge=1, le=20)]


class Curriculum(AcademicInput):
    department: Name
    programme: str = Field(min_length=1, max_length=100)
    batch: str = Field(min_length=1, max_length=20)
    regulation: ShortCode
    term_type: Literal["annual", "semester"] = "semester"


class Subject(AcademicInput):
    curriculum_id: int = Field(gt=0)
    semester: Semester
    code: str = Field(min_length=1, max_length=32)
    title: str = Field(min_length=1, max_length=120)
    credits: Decimal = Field(ge=0, le=Decimal("99.99"), max_digits=4, decimal_places=2)
    component: Literal["theory", "practical", "project", "viva"]
    elective_group: str = Field(default="", max_length=45)
    prerequisite_code: str = Field(default="", max_length=32)
    subject_category: Literal["core", "major", "minor", "multidisciplinary", "skill", "elective"] = "core"


class Enrolment(AcademicInput):
    student_id: ShortCode
    curriculum_id: int = Field(gt=0)
    academic_year: ShortCode
    semester: Semester
    entry_type: Literal["regular", "lateral", "transfer", "readmission", "continuing"]
    university_number: str = Field(default="", max_length=60)


class Registration(AcademicInput):
    enrolment_id: int = Field(gt=0)
    subject_id: int = Field(gt=0)
    lab_batch_id: int | None = Field(default=None, gt=0)
    prerequisite_verified: bool = False


class LabBatch(AcademicInput):
    subject_id: int = Field(gt=0)
    academic_year: ShortCode
    name: str = Field(min_length=1, max_length=60)


class EnrolmentImport(AcademicInput):
    rows: list[dict] = Field(min_length=1, max_length=250)
    preview: bool = True


@router.get("")
def overview(student_id: ShortCode | None = None):
    with workspace() as cursor:
        cursor.execute("SELECT * FROM college_curricula ORDER BY department, programme, batch, regulation")
        curricula = cursor.fetchall()
        cursor.execute("SELECT * FROM college_subjects ORDER BY curriculum_id, semester, code")
        subjects = cursor.fetchall()
        cursor.execute("SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC")
        academic_years = [row["AcademicYears"] for row in cursor.fetchall() if row["AcademicYears"]]
        cursor.execute("SELECT * FROM college_lab_batches ORDER BY name")
        lab_batches = cursor.fetchall()
        enrolments, registrations = [], []
        if student_id is not None:
            cursor.execute("SELECT Stud_ID, Stud_Name FROM studfulldetails WHERE Stud_ID = %s", (student_id,))
            student = cursor.fetchone()
            if not student:
                raise HTTPException(404, "Student ID was not found in Student Records.")
            student_id = student["Stud_ID"]
            cursor.execute("SELECT * FROM college_enrolments WHERE student_id = %s ORDER BY academic_year DESC, semester DESC", (student_id,))
            enrolments = cursor.fetchall()
            cursor.execute("""SELECT r.enrolment_id, r.subject_id, r.lab_batch_id FROM college_registrations r
                JOIN college_enrolments e ON e.id = r.enrolment_id WHERE e.student_id = %s""", (student_id,))
            registrations = cursor.fetchall()
        else:
            student = None
        return dict(curricula=curricula, subjects=subjects, enrolments=enrolments,
                    registrations=registrations, student=student, academic_years=academic_years, lab_batches=lab_batches)


def insert(cursor, statement, values):
    from mysql.connector.errors import IntegrityError
    try:
        cursor.execute(statement, values)
    except IntegrityError as error:
        if error.errno == 1062:
            raise HTTPException(409, "This record already exists.") from error
        raise
    return {"id": cursor.lastrowid}


@router.post("/curricula", status_code=201)
def add_curriculum(data: Curriculum):
    with workspace(write=True) as cursor:
        return insert(cursor, """INSERT INTO college_curricula (department, programme, batch, regulation, term_type)
            VALUES (%s, %s, %s, %s, %s)""", (data.department, data.programme, data.batch, data.regulation, data.term_type))


def check_curriculum(cursor, curriculum_id):
    cursor.execute("SELECT id FROM college_curricula WHERE id = %s", (curriculum_id,))
    if not cursor.fetchone():
        raise HTTPException(404, "Curriculum not found.")


@router.post("/subjects", status_code=201)
def add_subject(data: Subject):
    with workspace(write=True) as cursor:
        return add_subject_in_workspace(cursor, data)


def add_subject_in_workspace(cursor, data):
    check_curriculum(cursor, data.curriculum_id)
    if data.prerequisite_code:
        cursor.execute("""SELECT id FROM college_subjects
            WHERE curriculum_id = %s AND semester < %s AND code = %s LIMIT 1""",
            (data.curriculum_id, data.semester, data.prerequisite_code))
        if not cursor.fetchone():
            raise HTTPException(422, "Prerequisite must be a subject in an earlier term of this curriculum.")
    return insert(cursor, """INSERT INTO college_subjects
        (curriculum_id, semester, code, title, credits, component, elective_group, prerequisite_code, subject_category)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (data.curriculum_id, data.semester, data.code, data.title, data.credits, data.component, data.elective_group, data.prerequisite_code, data.subject_category))


@router.post("/enrolments", status_code=201)
def add_enrolment(data: Enrolment):
    with workspace(write=True) as cursor:
        return save_enrolment(cursor, data)


def save_enrolment(cursor, data):
    check_curriculum(cursor, data.curriculum_id)
    cursor.execute("SELECT 1 FROM academicyears WHERE AcademicYears = %s LIMIT 1", (data.academic_year,))
    if not cursor.fetchone():
        raise HTTPException(422, "Add this academic year in Administration first.")
    cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE Stud_ID = %s FOR UPDATE", (data.student_id,))
    student = cursor.fetchone()
    if not student:
        raise HTTPException(404, "Student ID was not found in Student Records.")
    return insert(cursor, """INSERT INTO college_enrolments
        (student_id, curriculum_id, academic_year, semester, entry_type, university_number)
        VALUES (%s, %s, %s, %s, %s, %s)""",
        (student["Stud_ID"], data.curriculum_id, data.academic_year, data.semester, data.entry_type, data.university_number))


@router.post("/enrolment-import")
def import_enrolments(data: EnrolmentImport):
    with workspace(write=True) as cursor:
        cursor.execute("SAVEPOINT enrolment_import")
        errors = []
        for index, row in enumerate(data.rows, 1):
            try:
                save_enrolment(cursor, Enrolment.model_validate(row))
            except ValidationError as error:
                message = "; ".join(f"{'.'.join(map(str, item['loc']))}: {item['msg']}" for item in error.errors())
                errors.append({"row": index, "message": message})
            except HTTPException as error:
                errors.append({"row": index, "message": error.detail})
        if data.preview or errors:
            cursor.execute("ROLLBACK TO SAVEPOINT enrolment_import")
        return {"total": len(data.rows), "errors": errors,
                "imported": 0 if data.preview or errors else len(data.rows)}


@router.post("/lab-batches", status_code=201)
def add_lab_batch(data: LabBatch):
    with workspace(write=True) as cursor:
        cursor.execute("SELECT id FROM college_subjects WHERE id = %s AND component = 'practical'", (data.subject_id,))
        if not cursor.fetchone():
            raise HTTPException(422, "Select a practical subject.")
        cursor.execute("SELECT 1 FROM academicyears WHERE AcademicYears = %s LIMIT 1", (data.academic_year,))
        if not cursor.fetchone():
            raise HTTPException(422, "Add this academic year in Administration first.")
        return insert(cursor, "INSERT INTO college_lab_batches (subject_id, academic_year, name) VALUES (%s, %s, %s)",
                      (data.subject_id, data.academic_year, data.name))


@router.post("/registrations", status_code=201)
def register_subject(data: Registration, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        return register_subject_in_workspace(cursor, data, user)


def register_subject_in_workspace(cursor, data, user):
    cursor.execute("""SELECT s.elective_group, s.prerequisite_code, e.academic_year FROM college_enrolments e
        JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
        JOIN college_subjects s ON s.curriculum_id = e.curriculum_id AND s.semester = e.semester
        WHERE e.id = %s AND s.id = %s""", (data.enrolment_id, data.subject_id))
    subject = cursor.fetchone()
    if not subject:
        raise HTTPException(422, "Select a subject from the student's curriculum and semester.")
    if database._table_exists(cursor, "college_promotion_registration"):
        cursor.execute("SELECT 1 FROM college_promotion_registration WHERE enrolment_id=%s", (data.enrolment_id,))
        if cursor.fetchone():
            raise HTTPException(409, "Use College Term Registration to register subjects for this promoted enrolment.")
    prerequisite_code = subject.get("prerequisite_code")
    if prerequisite_code and not data.prerequisite_verified:
        raise HTTPException(422, f"Verify completed prerequisite {prerequisite_code} before registering.")
    if subject["elective_group"]:
        cursor.execute("""SELECT 1 FROM college_registrations r JOIN college_subjects s ON s.id = r.subject_id
            WHERE r.enrolment_id = %s AND s.elective_group = %s LIMIT 1""",
            (data.enrolment_id, subject["elective_group"]))
        if cursor.fetchone():
            raise HTTPException(409, "A subject in this elective group is already registered.")
    if data.lab_batch_id is not None:
        cursor.execute("SELECT id FROM college_lab_batches WHERE id = %s AND subject_id = %s AND academic_year = %s",
                       (data.lab_batch_id, data.subject_id, subject["academic_year"]))
        if not cursor.fetchone():
            raise HTTPException(422, "The lab batch must match the subject and academic year.")
    insert(cursor, """INSERT INTO college_registrations (enrolment_id, subject_id, lab_batch_id, prerequisite_verified_by)
        VALUES (%s, %s, %s, %s)""",
        (data.enrolment_id, data.subject_id, data.lab_batch_id, user["username"] if prerequisite_code else None))
    return {"status": "success"}


class PortalAccess(AcademicInput):
    username: str = Field(min_length=1, max_length=50)
    scope: str = Field(min_length=1, max_length=80)


@router.post("/portal-access")
def grant_portal_access(data: PortalAccess):
    with workspace(write=True) as cursor:
        cursor.execute("""SELECT id, role FROM ERP_Users
            WHERE username = %s AND role IN ('college_student', 'college_hod')""", (data.username,))
        account = cursor.fetchone()
        if not account:
            raise HTTPException(404, "Create a College Student or College HOD account in User Management first.")
        if account["role"] == "college_student":
            cursor.execute("SELECT Stud_ID AS scope FROM studfulldetails WHERE Stud_ID = %s", (data.scope,))
        else:
            cursor.execute("SELECT department AS scope FROM college_curricula WHERE department = %s LIMIT 1", (data.scope,))
        target = cursor.fetchone()
        if not target:
            raise HTTPException(422, "Enter an existing student ID or curriculum department for this account type.")
        cursor.execute("""INSERT INTO college_portal_access (user_id, role, scope) VALUES (%s, %s, %s)
            ON DUPLICATE KEY UPDATE role = %s, scope = %s""",
            (account["id"], account["role"], target["scope"], account["role"], target["scope"]))
        return {"status": "success"}


@portal_router.get("/portal")
def portal(user: dict = Depends(get_current_user)):
    role = user.get("role")
    if role not in ("college_student", "college_hod"):
        raise HTTPException(403, "A College Student or College HOD account is required.")
    with workspace() as cursor:
        cursor.execute("SELECT scope FROM college_portal_access WHERE user_id = %s AND role = %s", (user["id"], role))
        grant = cursor.fetchone()
        if not grant:
            raise HTTPException(403, "Ask the college administrator to assign your portal access.")
        scope_filter = "CAST(e.student_id AS BINARY) = CAST(%s AS BINARY)" if role == "college_student" else "c.department = %s"
        cursor.execute(f"""SELECT e.student_id, student.Stud_Name AS student_name, c.programme, c.department,
            c.term_type, e.academic_year, e.semester, s.code, s.title, b.name AS lab_batch
            FROM college_enrolments e
            JOIN college_curricula c ON c.id = e.curriculum_id
            JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
            LEFT JOIN college_registrations r ON r.enrolment_id = e.id
            LEFT JOIN college_subjects s ON s.id = r.subject_id
            LEFT JOIN college_lab_batches b ON b.id = r.lab_batch_id
            WHERE {scope_filter} ORDER BY e.academic_year DESC, e.semester DESC, e.student_id, s.code""", (grant["scope"],))
        rows = cursor.fetchall()
        notices = [row for row in eligibility_rows(cursor, scope_filter, (grant["scope"],))
                   if row["eligibility"] in ("shortage", "detained", "condoned")]
        results = academic_results(cursor, grant["scope"]) if role == "college_student" and rows else None
        return {"rows": rows, "attendance_notices": notices, "exam_results": results}


class TeachingSession(AcademicInput):
    subject_id: int = Field(gt=0)
    academic_year: ShortCode
    lab_batch_id: int | None = Field(default=None, gt=0)
    faculty_id: ShortCode
    session_date: date
    period: int = Field(ge=1, le=30)
    repeat_until: date | None = None
    timetable_slot_id: int | None = Field(default=None, gt=0)
    target_section: ShortCode | None = None


class AttendanceUpdate(AcademicInput):
    status: Literal["held", "cancelled"]
    marks: dict[int, Literal["present", "absent", "duty_leave"]] = Field(default_factory=dict)


class FacultyAttendanceAccess(AcademicInput):
    user_id: int = Field(gt=0)
    subject_id: int = Field(gt=0)
    academic_year: ShortCode
    section: ShortCode
    enabled: bool = True


@router.get("/faculty-attendance-access")
def faculty_attendance_access():
    with workspace(faculty_attendance=True) as cursor:
        cursor.execute("SELECT id, username FROM ERP_Users WHERE role = 'faculty' ORDER BY username")
        faculty = cursor.fetchall()
        cursor.execute("""SELECT DISTINCT Section AS section FROM primarydata_sections
            WHERE Section IS NOT NULL AND Section <> '' ORDER BY section""")
        sections = [row["section"] for row in cursor.fetchall()]
        cursor.execute("""SELECT g.*, u.username, s.code, s.title, c.department
            FROM college_faculty_attendance_access g
            JOIN ERP_Users u ON u.id = g.user_id AND u.role = 'faculty'
            JOIN college_subjects s ON s.id = g.subject_id
            JOIN college_curricula c ON c.id = s.curriculum_id
            ORDER BY u.username, c.department, g.academic_year, g.section, s.code""")
        return {"faculty": faculty, "sections": sections, "assignments": cursor.fetchall()}


@router.put("/faculty-attendance-access")
def set_faculty_attendance_access(data: FacultyAttendanceAccess):
    with workspace(write=True, faculty_attendance=True) as cursor:
        key = (data.user_id, data.subject_id, data.academic_year, data.section)
        if data.enabled:
            cursor.execute("""SELECT u.id FROM ERP_Users u
                JOIN college_subjects s ON s.id = %s
                JOIN academicyears y ON y.AcademicYears = %s
                JOIN primarydata_sections p ON CAST(p.Section AS BINARY) = CAST(%s AS BINARY)
                WHERE u.id = %s AND u.role = 'faculty' LIMIT 1""",
                (data.subject_id, data.academic_year, data.section, data.user_id))
            if not cursor.fetchone():
                raise HTTPException(422, "Select a valid faculty account, subject, academic year, and section.")
            cursor.execute("""INSERT INTO college_faculty_attendance_access
                (user_id, subject_id, academic_year, section) VALUES (%s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE user_id = user_id""", key)
        else:
            cursor.execute("""DELETE FROM college_faculty_attendance_access
                WHERE user_id = %s AND subject_id = %s AND academic_year = %s AND section = %s""", key)
        return {"status": "success"}


@router.get("/teaching")
def teaching_overview(academic_year: ShortCode, session_date: date | None = None):
    with workspace() as cursor:
        date_filter = " AND t.session_date = %s" if session_date else ""
        limit = "" if session_date else " LIMIT 500"
        params = (academic_year, session_date) if session_date else (academic_year,)
        cursor.execute("""SELECT t.*, s.code, s.title, b.name AS batch_name,
            f.Faculty_Name AS faculty_name FROM college_teaching_sessions t
            JOIN college_subjects s ON s.id = t.subject_id
            LEFT JOIN college_lab_batches b ON b.id = t.lab_batch_id
            LEFT JOIN faculty f ON CAST(CONVERT(f.Facultyid USING utf8mb4) AS BINARY) = CAST(t.faculty_id AS BINARY)
            WHERE t.academic_year = %s""" + date_filter
            + " ORDER BY t.session_date DESC, t.period" + limit, params)
        sessions = cursor.fetchall()
        cursor.execute("SELECT Facultyid AS id, Faculty_Name AS name FROM faculty ORDER BY Faculty_Name")
        faculty = cursor.fetchall()
        slots = []
        if database._table_exists(cursor, "timetable2_saved_slots"):
            cursor.execute("""SELECT s.id, s.day_label, s.period_index + 1 AS period, s.subject_name,
                s.teacher_name, s.room_name, m.class_label FROM timetable2_saved_slots s
                JOIN timetable2_saved_master m ON m.class_client_id = s.class_client_id
                WHERE s.subject_name IS NOT NULL ORDER BY m.class_label, s.day_label, s.period_index""")
            slots = cursor.fetchall()
        return {"sessions": sessions, "faculty": faculty, "timetable_slots": slots}


@router.post("/teaching", status_code=201)
def schedule_session(data: TeachingSession):
    with workspace(write=True) as cursor:
        return schedule_session_in_workspace(cursor, data)


def schedule_session_in_workspace(cursor, data, *, skip_imported=False):
    cursor.execute("SELECT id FROM college_subjects WHERE id = %s", (data.subject_id,))
    if not cursor.fetchone():
        raise HTTPException(404, "Subject not found.")
    cursor.execute("SELECT AcademicYears AS year FROM academicyears WHERE AcademicYears = %s LIMIT 1", (data.academic_year,))
    year = cursor.fetchone()
    if not year:
        raise HTTPException(422, "Select an existing academic year.")
    cursor.execute("SELECT Facultyid AS id FROM faculty WHERE Facultyid = %s", (data.faculty_id,))
    faculty = cursor.fetchone()
    if not faculty:
        raise HTTPException(422, "Select an existing faculty member.")
    if data.lab_batch_id is not None:
        cursor.execute("""SELECT id FROM college_lab_batches
            WHERE id = %s AND subject_id = %s AND academic_year = %s""",
            (data.lab_batch_id, data.subject_id, year["year"]))
        if not cursor.fetchone():
            raise HTTPException(422, "Select a lab batch for this subject and academic year.")
    group_key = data.lab_batch_id or 0
    if data.target_section:
        cursor.execute("""SELECT 1 FROM college_registrations r
            JOIN college_enrolments e ON e.id=r.enrolment_id
            JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
            WHERE r.subject_id=%s AND e.academic_year=%s AND CAST(student.Section AS BINARY)=CAST(%s AS BINARY)
                AND (%s IS NULL OR r.lab_batch_id=%s) LIMIT 1""",
            (data.subject_id, year["year"], data.target_section, data.lab_batch_id, data.lab_batch_id))
        if not cursor.fetchone():
            raise HTTPException(422, "The selected section has no students registered for this subject and lab batch.")
        # Existing groups are zero or positive lab IDs. Section-specific groups use the negative range.
        identity = json.dumps([data.target_section, group_key], ensure_ascii=False)
        group_key = -1 - (int.from_bytes(sha256(identity.encode()).digest()[:8], "big") >> 1)
    room_name = None
    if data.timetable_slot_id is not None:
        if not database._table_exists(cursor, "timetable2_saved_slots"):
            raise HTTPException(422, "Save a timetable in Timetable Builder 2.0 first.")
        cursor.execute("""SELECT day_label, period_index + 1 AS period, room_name
            FROM timetable2_saved_slots WHERE id = %s""", (data.timetable_slot_id,))
        slot = cursor.fetchone()
        weekdays = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
        if not slot or slot["day_label"].strip().casefold() != weekdays[data.session_date.weekday()].casefold() or slot["period"] != data.period:
            raise HTTPException(422, "The selected date and period must match the saved timetable slot.")
        room_name = slot["room_name"]
    final_date = data.repeat_until or data.session_date
    if not 0 <= (final_date - data.session_date).days <= 364:
        raise HTTPException(422, "Repeat through a date within 52 weeks of the first session.")
    ids = []
    skipped = 0
    for offset in range(0, (final_date - data.session_date).days + 1, 7):
        session_date = data.session_date + timedelta(days=offset)
        if skip_imported:
            cursor.execute("""SELECT id FROM college_teaching_sessions
                WHERE academic_year=%s AND timetable_slot_id=%s AND session_date=%s
                    AND subject_id=%s AND group_key=%s LIMIT 1""",
                (year["year"], data.timetable_slot_id, session_date, data.subject_id, group_key))
            if cursor.fetchone():
                skipped += 1
                continue
            cursor.execute("""SELECT id FROM college_teaching_sessions
                WHERE academic_year=%s AND subject_id=%s AND session_date=%s AND period=%s
                    AND status<>'cancelled'
                    AND (%s IS NULL OR lab_batch_id IS NULL OR lab_batch_id=%s)
                    AND (%s IS NULL OR target_section IS NULL OR CAST(target_section AS BINARY)=CAST(%s AS BINARY))
                LIMIT 1""", (year["year"], data.subject_id, session_date, data.period,
                             data.lab_batch_id, data.lab_batch_id, data.target_section, data.target_section))
            if cursor.fetchone():
                raise HTTPException(409, "This subject already has an attendance session for an overlapping roster.")
        check_faculty_slot(cursor, faculty["id"], session_date, data.period)
        check_room_slot(cursor, room_name, session_date, data.period)
        result = insert(cursor, """INSERT INTO college_teaching_sessions
            (subject_id, academic_year, lab_batch_id, group_key, faculty_id, session_date, period, timetable_slot_id, room_name, target_section)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (data.subject_id, year["year"], data.lab_batch_id, group_key,
             faculty["id"], session_date, data.period, data.timetable_slot_id, room_name, data.target_section))
        ids.append(result["id"])
    result = {"id": ids[0] if ids else None, "scheduled": len(ids)}
    if skip_imported:
        result["skipped"] = skipped
    return result


def check_faculty_slot(cursor, faculty_id, session_date, period, exclude_id=0):
    cursor.execute("""SELECT id FROM college_teaching_sessions
        WHERE faculty_id = %s AND session_date = %s AND period = %s
          AND status <> 'cancelled' AND id <> %s LIMIT 1""",
        (faculty_id, session_date, period, exclude_id))
    if cursor.fetchone():
        raise HTTPException(409, "The faculty member already has a session in this period.")


def check_room_slot(cursor, room_name, session_date, period, exclude_id=0):
    if not room_name:
        return
    cursor.execute("""SELECT id FROM college_teaching_sessions
        WHERE room_name = %s AND session_date = %s AND period = %s
          AND status <> 'cancelled' AND id <> %s LIMIT 1""",
        (room_name, session_date, period, exclude_id))
    if cursor.fetchone():
        raise HTTPException(409, "The room already has a session in this period.")


def session_roster(cursor, session_id):
    cursor.execute("SELECT * FROM college_teaching_sessions WHERE id = %s", (session_id,))
    session = cursor.fetchone()
    if not session:
        raise HTTPException(404, "Teaching session not found.")
    if session["status"] == "held":
        cursor.execute("""SELECT e.id, e.student_id, student.Stud_Name AS student_name, student.Section AS section, a.status
            FROM college_session_attendance a
            JOIN college_enrolments e ON e.id = a.enrolment_id
            LEFT JOIN studfulldetails student
                ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
            WHERE a.session_id = %s ORDER BY e.student_id""", (session_id,))
    elif session["status"] == "scheduled":
        cursor.execute("""SELECT e.id, e.student_id, student.Stud_Name AS student_name, student.Section AS section,
            a.status FROM college_registrations r
            JOIN college_enrolments e ON e.id = r.enrolment_id
            JOIN studfulldetails student
                ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
            LEFT JOIN college_session_attendance a ON a.session_id = %s AND a.enrolment_id = e.id
            WHERE r.subject_id = %s AND e.academic_year = %s
                AND (%s IS NULL OR r.lab_batch_id = %s)
                AND (%s IS NULL OR CAST(student.Section AS BINARY)=CAST(%s AS BINARY)) ORDER BY e.student_id""",
            (session_id, session["subject_id"], session["academic_year"], session["lab_batch_id"], session["lab_batch_id"],
             session.get("target_section"), session.get("target_section")))
    else:
        return session, []
    return session, cursor.fetchall()


@router.get("/teaching/{session_id}")
def get_session(session_id: int):
    with workspace() as cursor:
        session, roster = session_roster(cursor, session_id)
        return {"session": session, "roster": roster}


@router.post("/teaching/{session_id}/attendance")
def record_attendance(session_id: int, data: AttendanceUpdate):
    with workspace(write=True) as cursor:
        session, roster = session_roster(cursor, session_id)
        if session["status"] != "scheduled":
            raise HTTPException(409, "Attendance can only be recorded for a scheduled session.")
        if data.status == "cancelled" and data.marks:
            raise HTTPException(422, "Cancelled sessions cannot have attendance marks.")
        if data.status == "held":
            expected = {row["id"] for row in roster}
            if not expected or expected != set(data.marks):
                raise HTTPException(422, "Mark every registered student in the session roster.")
            save_session_marks(cursor, session_id, data.marks)
        else:
            cursor.execute("DELETE FROM college_session_attendance WHERE session_id = %s", (session_id,))
        cursor.execute("UPDATE college_teaching_sessions SET status = %s WHERE id = %s", (data.status, session_id))
        return {"status": data.status, "marked": len(data.marks)}


def save_session_marks(cursor, session_id, marks):
    cursor.executemany("""INSERT INTO college_session_attendance
        (session_id, enrolment_id, status) VALUES (%s, %s, %s)
        ON DUPLICATE KEY UPDATE status = VALUES(status)""",
        [(session_id, enrolment_id, status) for enrolment_id, status in marks.items()])


def attendance_workspace_role(user):
    role = user.get("role")
    if role not in ("admin", "faculty"):
        raise HTTPException(403, "An administrator or faculty account is required.")
    return role


@portal_router.get("/attendance-workspace")
def attendance_workspace(user: dict = Depends(get_current_user)):
    role = attendance_workspace_role(user)
    if role == "admin":
        return {"faculty": False}
    with workspace(faculty_attendance=True) as cursor:
        cursor.execute("""SELECT DISTINCT g.academic_year, g.subject_id, g.section, s.code, s.title,
            s.semester, s.curriculum_id, c.department, c.programme, c.batch, c.regulation, c.term_type
            FROM college_faculty_attendance_access g
            JOIN college_subjects s ON s.id = g.subject_id
            JOIN college_curricula c ON c.id = s.curriculum_id
            WHERE g.user_id = %s ORDER BY g.academic_year DESC, s.code, g.section""", (user["id"],))
        rows = cursor.fetchall()
        return {
            "faculty": True,
            "academic_years": list(dict.fromkeys(row["academic_year"] for row in rows)),
            "subjects": list({row["subject_id"]: {**row, "id": row["subject_id"]} for row in rows}.values()),
            "curricula": list({row["curriculum_id"]: {**row, "id": row["curriculum_id"]} for row in rows}.values()),
        }


@portal_router.get("/attendance-workspace/sessions")
def faculty_attendance_sessions(academic_year: ShortCode, session_date: date | None = None,
                                user: dict = Depends(require_roles("faculty"))):
    with workspace(faculty_attendance=True) as cursor:
        cursor.execute("""SELECT t.id, t.subject_id, t.session_date, t.period, t.status, t.target_section, s.code
            FROM college_teaching_sessions t JOIN college_subjects s ON s.id = t.subject_id
            WHERE t.academic_year = %s AND (%s IS NULL OR t.session_date = %s)
              AND EXISTS (
                SELECT 1 FROM college_faculty_attendance_access g
                JOIN college_registrations r ON r.subject_id = g.subject_id
                JOIN college_enrolments e ON e.id = r.enrolment_id AND e.academic_year = g.academic_year
                JOIN studfulldetails st
                  ON CAST(CONVERT(st.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
                 AND CAST(st.Section AS BINARY) = CAST(g.section AS BINARY)
                WHERE g.user_id = %s AND g.subject_id = t.subject_id AND g.academic_year = t.academic_year
                  AND (t.lab_batch_id IS NULL OR r.lab_batch_id = t.lab_batch_id)
                  AND (t.target_section IS NULL OR CAST(g.section AS BINARY)=CAST(t.target_section AS BINARY)))
            ORDER BY t.session_date DESC, t.period LIMIT 500""", (academic_year, session_date, session_date, user["id"]))
        return {"sessions": cursor.fetchall()}


def faculty_session_roster(cursor, session_id, user_id):
    session, all_rows = session_roster(cursor, session_id)
    cursor.execute("""SELECT section FROM college_faculty_attendance_access
        WHERE user_id = %s AND subject_id = %s AND academic_year = %s""",
        (user_id, session["subject_id"], session["academic_year"]))
    sections = {row["section"] for row in cursor.fetchall()}
    rows = [row for row in all_rows if row["section"] in sections]
    if (not sections or (session.get("target_section") and session["target_section"] not in sections)
            or (session["status"] != "cancelled" and not rows)):
        raise HTTPException(403, "You do not have attendance permission for this session roster.")
    return session, rows, all_rows


@portal_router.get("/attendance-workspace/sessions/{session_id}")
def faculty_attendance_roster(session_id: int, user: dict = Depends(require_roles("faculty"))):
    with workspace(faculty_attendance=True) as cursor:
        session, rows, _ = faculty_session_roster(cursor, session_id, user["id"])
        return {"session": {"id": session_id, "status": session["status"]}, "roster": rows}


@portal_router.post("/attendance-workspace/sessions/{session_id}/attendance")
def faculty_record_attendance(session_id: int, data: AttendanceUpdate,
                              user: dict = Depends(require_roles("faculty"))):
    with workspace(write=True, faculty_attendance=True) as cursor:
        session, rows, all_rows = faculty_session_roster(cursor, session_id, user["id"])
        if session["status"] != "scheduled":
            raise HTTPException(409, "Attendance can only be recorded for a scheduled session.")
        allowed = {row["id"] for row in rows}
        if data.status != "held" or data.marks.keys() != allowed:
            raise HTTPException(422, "Submit marks for every student in your assigned sections only.")
        save_session_marks(cursor, session_id, data.marks)
        completed = all(row["status"] or row["id"] in allowed for row in all_rows)
        if completed:
            cursor.execute("UPDATE college_teaching_sessions SET status = 'held' WHERE id = %s", (session_id,))
        teaching_audit(cursor, user, "faculty_attendance", session_id, "", {"sections": sorted({row["section"] for row in rows})})
        return {"status": "held" if completed else "scheduled", "marked": len(data.marks)}

Reason = Annotated[str, StringConstraints(min_length=1, max_length=255)]


class SessionChange(AcademicInput):
    faculty_id: ShortCode
    session_date: date
    period: int = Field(ge=1, le=30)
    reason: Reason


class AttendanceCorrection(AcademicInput):
    marks: dict[int, Literal["present", "absent", "duty_leave"]]
    reason: Reason


class AttendancePolicy(AcademicInput):
    academic_year: ShortCode
    minimum_percent: Decimal = Field(ge=0, le=100, decimal_places=2)
    duty_leave_counts: bool = True
    calculation_scope: Literal["subject", "aggregate"] = "subject"
    reason: Reason


class EligibilityDecision(AcademicInput):
    enrolment_id: int = Field(gt=0)
    subject_id: int = Field(gt=0)
    decision: Literal["condoned", "detained", "clear"]
    reason: Reason


def teaching_audit(cursor, user, event, target_id, reason, details):
    cursor.execute("""INSERT INTO college_teaching_audit
        (event, target_id, actor, reason, details) VALUES (%s, %s, %s, %s, %s)""",
        (event, target_id, user["username"], reason, json.dumps(details, default=str)))


@router.post("/teaching/{session_id}/change")
def change_session(session_id: int, data: SessionChange, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        session, _ = session_roster(cursor, session_id)
        if session["status"] != "scheduled":
            raise HTTPException(409, "Only a scheduled session can be rescheduled or reassigned.")
        cursor.execute("SELECT Facultyid AS id FROM faculty WHERE Facultyid = %s", (data.faculty_id,))
        faculty = cursor.fetchone()
        if not faculty:
            raise HTTPException(422, "Select an existing faculty member.")
        check_faculty_slot(cursor, faculty["id"], data.session_date, data.period, session_id)
        check_room_slot(cursor, session.get("room_name"), data.session_date, data.period, session_id)
        before = {key: session[key] for key in ("faculty_id", "session_date", "period")}
        after = {"faculty_id": faculty["id"], "session_date": data.session_date, "period": data.period}
        try:
            cursor.execute("""UPDATE college_teaching_sessions SET faculty_id = %s, session_date = %s,
                period = %s WHERE id = %s""", (*after.values(), session_id))
        except database.Error as error:
            if error.errno == 1062:
                raise HTTPException(409, "That subject and group already has a session in this slot.") from error
            raise
        teaching_audit(cursor, user, "session_change", session_id, data.reason, {"before": before, "after": after})
        return {"status": "success"}


@router.post("/teaching/{session_id}/correction")
def correct_attendance(session_id: int, data: AttendanceCorrection, user: dict = Depends(get_current_user)):
    return correct_session_marks(session_id, data, user)


@portal_router.post("/attendance-workspace/sessions/{session_id}/correction")
def faculty_correct_attendance(session_id: int, data: AttendanceCorrection,
                               user: dict = Depends(require_roles("faculty"))):
    return correct_session_marks(session_id, data, user, faculty=True)


def correct_session_marks(session_id, data, user, faculty=False):
    with workspace(write=True, faculty_attendance=faculty) as cursor:
        if faculty:
            session, roster, _ = faculty_session_roster(cursor, session_id, user["id"])
        else:
            session, roster = session_roster(cursor, session_id)
        before = {row["id"]: row["status"] for row in roster}
        if session["status"] != "held" or not data.marks or not data.marks.keys() <= before.keys():
            raise HTTPException(422, "Correct attendance only for students in the saved roster of a held session.")
        changes = {key: value for key, value in data.marks.items() if before[key] != value}
        if changes:
            cursor.executemany("""UPDATE college_session_attendance SET status = %s
                WHERE session_id = %s AND enrolment_id = %s""",
                [(value, session_id, key) for key, value in changes.items()])
            teaching_audit(cursor, user, "attendance_correction", session_id, data.reason,
                           {"before": {key: before[key] for key in changes}, "after": changes})
        return {"corrected": len(changes)}


@router.get("/teaching/{session_id}/audit")
def session_audit(session_id: int):
    with workspace() as cursor:
        cursor.execute("""SELECT event, actor, reason, details, created_at
            FROM college_teaching_audit WHERE target_id = %s
            AND event IN ('session_change', 'attendance_correction', 'teaching_links', 'faculty_attendance')
            ORDER BY id DESC LIMIT 100""", (session_id,))
        return {"events": cursor.fetchall()}


@router.post("/attendance-policy/{curriculum_id}")
def save_attendance_policy(curriculum_id: int, data: AttendancePolicy, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        check_curriculum(cursor, curriculum_id)
        cursor.execute("SELECT 1 FROM academicyears WHERE AcademicYears = %s LIMIT 1", (data.academic_year,))
        if not cursor.fetchone():
            raise HTTPException(422, "Select an existing academic year.")
        cursor.execute("""INSERT INTO college_attendance_policies
            (curriculum_id, academic_year, minimum_percent, duty_leave_counts, calculation_scope)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE minimum_percent = %s, duty_leave_counts = %s, calculation_scope = %s""",
            (curriculum_id, data.academic_year, data.minimum_percent, data.duty_leave_counts, data.calculation_scope,
             data.minimum_percent, data.duty_leave_counts, data.calculation_scope))
        teaching_audit(cursor, user, "policy_change", curriculum_id, data.reason, data.model_dump())
        return {"status": "success"}


@router.post("/attendance-eligibility/decision")
def save_eligibility_decision(data: EligibilityDecision, user: dict = Depends(get_current_user)):
    return apply_eligibility_decision(data, user)


def apply_eligibility_decision(data, user, delegated=False):
    with workspace(write=True, oversight=delegated) as cursor:
        key = (data.enrolment_id, data.subject_id)
        if delegated:
            scope, args = oversight_scope(user, decision=True)
            cursor.execute(f"""SELECT 1 {OVERSIGHT_SOURCE} JOIN college_registrations r ON r.enrolment_id=e.id
                WHERE e.id=%s AND r.subject_id=%s AND {scope} LIMIT 1""", [*key, *args])
            if not cursor.fetchone():
                raise HTTPException(403, "You do not have permission to change this attendance decision.")
        cursor.execute("""SELECT decision, reason FROM college_attendance_decisions
            WHERE enrolment_id = %s AND subject_id = %s""", key)
        previous = cursor.fetchone()
        cursor.execute("SELECT 1 FROM college_registrations WHERE enrolment_id = %s AND subject_id = %s", key)
        if not cursor.fetchone():
            raise HTTPException(404, "Subject registration not found.")
        if data.decision == "clear":
            cursor.execute("DELETE FROM college_attendance_decisions WHERE enrolment_id = %s AND subject_id = %s", key)
        else:
            cursor.execute("""INSERT INTO college_attendance_decisions (enrolment_id, subject_id, decision, reason)
                VALUES (%s, %s, %s, %s) ON DUPLICATE KEY UPDATE decision = %s, reason = %s""",
                (*key, data.decision, data.reason, data.decision, data.reason))
        teaching_audit(cursor, user, "eligibility_decision", data.enrolment_id, data.reason,
                       {"subject_id": data.subject_id, "before": previous, "after": data.decision})
        return {"status": "success"}


def eligibility(row, totals=None):
    counts = row if totals is None else totals
    attended = counts["present"] + (counts["duty_leave"] if row["duty_leave_counts"] else 0)
    percent = Decimal(attended * 100) / counts["held"] if counts["held"] else None
    if row["decision"]:
        status = row["decision"]
    elif percent is None or row["minimum_percent"] is None:
        status = "pending"
    else:
        status = "eligible" if percent >= row["minimum_percent"] else "shortage"
    return {**row, "percent": round(percent, 2) if percent is not None else None, "eligibility": status}


@router.get("/attendance-eligibility")
def attendance_eligibility(academic_year: ShortCode, curriculum_id: int):
    with workspace() as cursor:
        check_curriculum(cursor, curriculum_id)
        cursor.execute("""SELECT minimum_percent, duty_leave_counts, calculation_scope
            FROM college_attendance_policies WHERE curriculum_id = %s AND academic_year = %s""", (curriculum_id, academic_year))
        policy = cursor.fetchone()
        rows = eligibility_rows(cursor, "e.academic_year = %s AND e.curriculum_id = %s", (academic_year, curriculum_id))
        return {"policy": policy, "rows": rows}


OVERSIGHT_ROLES = {
    "principal": ("staff", "faculty"),
    "hod": ("faculty", "college_hod"),
    "class_teacher": ("faculty",),
    "mentor": ("faculty",),
}


class AttendanceOversight(AcademicInput):
    user_id: int = Field(gt=0)
    scope_type: Literal["principal", "hod", "class_teacher", "mentor"]
    curriculum_id: int = Field(default=0, ge=0)
    academic_year: str = Field(default="", max_length=45)
    target: str = Field(default="", max_length=80)
    enabled: bool = True


@router.get("/attendance-oversight-mappings")
def list_attendance_oversight_mappings():
    with workspace(oversight=True) as cursor:
        cursor.execute("SELECT id, username, role FROM ERP_Users WHERE role IN ('staff','faculty','college_hod') ORDER BY username")
        accounts = cursor.fetchall()
        cursor.execute("SELECT DISTINCT Section AS section FROM primarydata_sections WHERE Section <> '' ORDER BY section")
        sections = [row["section"] for row in cursor.fetchall()]
        cursor.execute("""SELECT g.*, u.username, student.Stud_Name AS student_name FROM college_attendance_oversight g
            JOIN ERP_Users u ON u.id = g.user_id
            LEFT JOIN studfulldetails student ON g.scope_type = 'mentor'
                AND CAST(student.Stud_ID AS BINARY) = CAST(g.target AS BINARY)
            ORDER BY u.username, g.scope_type, g.academic_year, g.target""")
        mappings = cursor.fetchall()
        cursor.execute("""SELECT u.username, p.scope AS department FROM college_portal_access p
            JOIN ERP_Users u ON u.id = p.user_id AND u.role = 'college_hod'
            WHERE p.role = 'college_hod' ORDER BY u.username, p.scope""")
        return {"accounts": accounts, "sections": sections, "mappings": mappings, "portal_hods": cursor.fetchall()}


@router.put("/attendance-oversight-mappings")
def set_attendance_oversight_mapping(data: AttendanceOversight, user: dict = Depends(get_current_user)):
    with workspace(write=True, oversight=True) as cursor:
        kind = data.scope_type
        curriculum_id = data.curriculum_id if kind == "class_teacher" else 0
        year = data.academic_year if kind == "class_teacher" else ""
        target = "" if kind == "principal" else data.target.strip()
        key = (data.user_id, kind, curriculum_id, year, target)
        if data.enabled:
            cursor.execute("SELECT role FROM ERP_Users WHERE id = %s", (data.user_id,))
            account = cursor.fetchone()
            if not account or account["role"] not in OVERSIGHT_ROLES[kind]:
                raise HTTPException(422, "Select an account eligible for the chosen responsibility.")
            if kind == "hod":
                cursor.execute("SELECT department FROM college_curricula WHERE CAST(department AS BINARY) = CAST(%s AS BINARY) LIMIT 1", (target,))
                if not cursor.fetchone():
                    raise HTTPException(422, "Select an existing department.")
            if kind == "class_teacher":
                cursor.execute("""SELECT c.id FROM college_curricula c
                    JOIN academicyears y ON y.AcademicYears = %s
                    JOIN primarydata_sections s ON CAST(s.Section AS BINARY) = CAST(%s AS BINARY)
                    WHERE c.id = %s LIMIT 1""", (year, target, curriculum_id))
                if not cursor.fetchone():
                    raise HTTPException(422, "Select an existing curriculum, academic year, and section.")
            if kind == "mentor":
                cursor.execute("""SELECT Stud_ID FROM studfulldetails
                    WHERE CAST(Stud_ID AS BINARY) = CAST(%s AS BINARY) LIMIT 1""", (target,))
                if not cursor.fetchone():
                    raise HTTPException(422, "Enter an existing student ID.")
            cursor.execute("""INSERT INTO college_attendance_oversight
                (user_id, scope_type, curriculum_id, academic_year, target) VALUES (%s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE user_id = user_id""", key)
        else:
            cursor.execute("""DELETE FROM college_attendance_oversight
                WHERE user_id = %s AND scope_type = %s AND curriculum_id = %s AND academic_year = %s AND target = %s""", key)
        teaching_audit(cursor, user, "attendance_oversight", data.user_id, "",
                       {"enabled": data.enabled, "scope_type": kind, "curriculum_id": curriculum_id, "academic_year": year, "target": target})
        return {"status": "success"}


def oversight_scope(user, decision=False):
    role = user.get("role")
    if role == "admin":
        return "1=1", []
    grants = [kind for kind, roles in OVERSIGHT_ROLES.items()
              if role in roles and (not decision or kind in ("principal", "hod"))]
    if not grants:
        return "1=0", []
    allowed = ", ".join(["%s"] * len(grants))
    scope = f"""EXISTS (SELECT 1 FROM college_attendance_oversight g
        WHERE g.user_id = %s AND g.scope_type IN ({allowed}) AND (
          g.scope_type = 'principal'
          OR (g.scope_type = 'hod' AND CAST(g.target AS BINARY) = CAST(c.department AS BINARY))
          OR (g.scope_type = 'class_teacher' AND g.curriculum_id = e.curriculum_id
              AND g.academic_year = e.academic_year AND CAST(g.target AS BINARY) = CAST(student.Section AS BINARY))
          OR (g.scope_type = 'mentor' AND CAST(g.target AS BINARY) = CAST(e.student_id AS BINARY))))"""
    params = [user["id"], *grants]
    if role == "college_hod":
        scope += """ OR EXISTS (SELECT 1 FROM college_portal_access p
            WHERE p.user_id = %s AND p.role = 'college_hod' AND CAST(p.scope AS BINARY) = CAST(c.department AS BINARY))"""
        params.append(user["id"])
    return f"({scope})", params


OVERSIGHT_SOURCE = """FROM college_enrolments e JOIN college_curricula c ON c.id = e.curriculum_id
    JOIN studfulldetails student
      ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)"""


@portal_router.get("/attendance-oversight")
def attendance_oversight_context(user: dict = Depends(get_current_user)):
    with workspace(oversight=True) as cursor:
        scope, args = oversight_scope(user)
        cursor.execute(f"""SELECT DISTINCT c.id, c.department, c.programme, c.batch, c.regulation,
            c.term_type, e.academic_year {OVERSIGHT_SOURCE} WHERE {scope}
            ORDER BY e.academic_year DESC, c.department, c.id""", args)
        contexts = cursor.fetchall()
        cursor.execute(f"""SELECT DISTINCT s.id, s.curriculum_id, s.semester, s.code, s.title
            {OVERSIGHT_SOURCE} JOIN college_registrations r ON r.enrolment_id=e.id
            JOIN college_subjects s ON s.id=r.subject_id WHERE {scope} ORDER BY s.code""", args)
        return {"contexts": contexts, "subjects": cursor.fetchall()}


@portal_router.get("/attendance-oversight/report")
def attendance_oversight_report(academic_year: ShortCode, curriculum_id: int,
                                user: dict = Depends(get_current_user)):
    with workspace(oversight=True) as cursor:
        context = "e.academic_year = %s AND e.curriculum_id = %s"
        scope, args = oversight_scope(user)
        cursor.execute(f"SELECT 1 {OVERSIGHT_SOURCE} WHERE {context} AND {scope} LIMIT 1",
                       [academic_year, curriculum_id, *args])
        if not cursor.fetchone():
            raise HTTPException(403, "You do not have access to this attendance report.")
        decision_scope, decision_args = oversight_scope(user, decision=True)
        cursor.execute(f"SELECT e.id {OVERSIGHT_SOURCE} WHERE {context} AND {decision_scope}",
                       [academic_year, curriculum_id, *decision_args])
        allowed_decisions = [row["id"] for row in cursor.fetchall()]
        rows = eligibility_rows(cursor, f"{context} AND {scope}", (academic_year, curriculum_id, *args))
        return {"rows": rows, "decision_enrolments": allowed_decisions}


@portal_router.post("/attendance-oversight/decision")
def attendance_oversight_decision(data: EligibilityDecision, user: dict = Depends(get_current_user)):
    return apply_eligibility_decision(data, user, delegated=True)


def eligibility_rows(cursor, scope, parameters):
    cursor.execute(f"""SELECT e.id AS enrolment_id, e.student_id, student.Stud_Name AS student_name, student.Section AS section,
        r.lab_batch_id, batch.name AS lab_batch,
        e.academic_year, s.id AS subject_id, s.code, s.title,
        p.minimum_percent, p.duty_leave_counts, p.calculation_scope, d.decision, d.reason,
        COUNT(t.id) AS held,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN t.id IS NOT NULL AND a.status = 'duty_leave' THEN 1 ELSE 0 END) AS duty_leave
        FROM college_enrolments e JOIN college_registrations r ON r.enrolment_id = e.id
        LEFT JOIN studfulldetails student
            ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
        JOIN college_curricula c ON c.id = e.curriculum_id
        JOIN college_subjects s ON s.id = r.subject_id
        LEFT JOIN college_lab_batches batch ON batch.id = r.lab_batch_id
        LEFT JOIN college_session_attendance a ON a.enrolment_id = e.id
        LEFT JOIN college_teaching_sessions t ON t.id = a.session_id AND t.subject_id = s.id
            AND t.academic_year = e.academic_year AND t.status = 'held'
        LEFT JOIN college_attendance_policies p ON p.curriculum_id = e.curriculum_id AND p.academic_year = e.academic_year
        LEFT JOIN college_attendance_decisions d ON d.enrolment_id = e.id AND d.subject_id = s.id
        WHERE {scope}
        GROUP BY e.id, e.student_id, student.Stud_Name, student.Section, r.lab_batch_id, batch.name,
            e.academic_year, s.id, s.code, s.title, p.minimum_percent,
            p.duty_leave_counts, p.calculation_scope, d.decision, d.reason ORDER BY e.student_id, s.code""",
        parameters)
    rows = cursor.fetchall()
    aggregates = {}
    for row in rows:
        if row["calculation_scope"] != "aggregate":
            continue
        totals = aggregates.setdefault(row["enrolment_id"], {"held": 0, "present": 0, "duty_leave": 0})
        for key in totals:
            totals[key] += row[key]
    return [eligibility(row, aggregates.get(row["enrolment_id"])) for row in rows]


@portal_router.get("/attendance-report/sessions")
def attendance_report_sessions(academic_year: ShortCode, curriculum_id: int,
                               user: dict = Depends(get_current_user)):
    with workspace(oversight=True) as cursor:
        scope, args = oversight_scope(user)
        scoped_registrations = f"""{OVERSIGHT_SOURCE}
            JOIN college_registrations r ON r.enrolment_id = e.id
            WHERE e.academic_year = %s AND e.curriculum_id = %s AND {scope}
                AND r.subject_id = t.subject_id"""
        parameters = (academic_year, curriculum_id, *args)
        cursor.execute(f"""SELECT t.id, t.subject_id, t.lab_batch_id, b.name AS lab_batch,
            t.session_date, t.period, t.status, t.target_section
            FROM college_teaching_sessions t
            LEFT JOIN college_lab_batches b ON b.id = t.lab_batch_id
            WHERE t.academic_year = %s AND EXISTS (
                SELECT 1 {scoped_registrations}
                AND ((t.status <> 'held' AND (t.lab_batch_id IS NULL OR r.lab_batch_id = t.lab_batch_id)
                    AND (t.target_section IS NULL OR CAST(student.Section AS BINARY)=CAST(t.target_section AS BINARY)))
                    OR EXISTS (SELECT 1 FROM college_session_attendance history
                        WHERE history.session_id = t.id AND history.enrolment_id = e.id))
            ) ORDER BY t.session_date, t.period, t.id""", (academic_year, *parameters))
        sessions = cursor.fetchall()
        cursor.execute(f"""SELECT a.session_id, a.enrolment_id, a.status
            FROM college_session_attendance a
            JOIN college_teaching_sessions t ON t.id = a.session_id
            WHERE t.academic_year = %s AND t.status IN ('held', 'scheduled') AND EXISTS (
                SELECT 1 {scoped_registrations} AND e.id = a.enrolment_id
            )""", (academic_year, *parameters))
        return {"sessions": sessions, "marks": cursor.fetchall()}


class TeachingLinks(AcademicInput):
    lesson_plan_id: int | None = Field(default=None, gt=0)
    assignment_id: int | None = Field(default=None, gt=0)
    reason: Reason


@router.post("/teaching/{session_id}/links")
def link_teaching_material(session_id: int, data: TeachingLinks, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        cursor.execute("SELECT * FROM college_teaching_sessions WHERE id = %s", (session_id,))
        session = cursor.fetchone()
        if not session:
            raise HTTPException(404, "Teaching session not found.")
        if data.lesson_plan_id is not None:
            if not database._table_exists(cursor, "lesson_plan_master"):
                raise HTTPException(422, "Create the lesson plan in Lessons Plan first.")
            cursor.execute("SELECT id FROM lesson_plan_master WHERE id = %s AND AcademicYear = %s",
                           (data.lesson_plan_id, session["academic_year"]))
            if not cursor.fetchone():
                raise HTTPException(422, "Select a lesson plan from this academic year.")
        if data.assignment_id is not None:
            if not database._table_exists(cursor, "assignment_tracker_master"):
                raise HTTPException(422, "Create the assignment in Assignment Tracker first.")
            cursor.execute("SELECT id FROM assignment_tracker_master WHERE id = %s AND academic_year = %s",
                           (data.assignment_id, session["academic_year"]))
            if not cursor.fetchone():
                raise HTTPException(422, "Select an assignment from this academic year.")
        cursor.execute("""UPDATE college_teaching_sessions SET lesson_plan_id = %s, assignment_id = %s WHERE id = %s""",
                       (data.lesson_plan_id, data.assignment_id, session_id))
        teaching_audit(cursor, user, "teaching_links", session_id, data.reason, {
            "before": {key: session[key] for key in ("lesson_plan_id", "assignment_id")},
            "after": data.model_dump(exclude={"reason"}),
        })
        return {"status": "success"}

class AssessmentComponent(AcademicInput):
    code: Annotated[str, StringConstraints(min_length=1, max_length=24, pattern=r"^[A-Za-z0-9_-]+$")]
    label: Name
    kind: Literal["internal", "external", "theory", "practical", "viva", "project", "assignment"]
    maximum: Decimal = Field(gt=0, le=10000, decimal_places=2)
    minimum: Decimal = Field(ge=0, le=10000, decimal_places=2)
    weight: Decimal = Field(gt=0, le=100, decimal_places=2)


class GradeBand(AcademicInput):
    minimum_percent: Decimal = Field(ge=0, le=100, decimal_places=2)
    grade: Annotated[str, StringConstraints(min_length=1, max_length=12)]
    points: Decimal = Field(ge=0, le=100, decimal_places=2)


class AssessmentRules(AcademicInput):
    components: list[AssessmentComponent] = Field(min_length=1, max_length=20)
    overall_minimum: Decimal = Field(ge=0, le=100, decimal_places=2)
    grades: list[GradeBand] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def validate_rules(self):
        codes = {component.code.casefold() for component in self.components}
        if len(codes) != len(self.components):
            raise ValueError("Assessment component codes must be unique.")
        if sum(component.weight for component in self.components) != 100:
            raise ValueError("Assessment weights must add up to 100.")
        if any(component.minimum > component.maximum for component in self.components):
            raise ValueError("Component passing marks cannot exceed maximum marks.")
        thresholds = {band.minimum_percent for band in self.grades}
        if len(thresholds) != len(self.grades) or min(thresholds) > self.overall_minimum:
            raise ValueError("Grade thresholds must be unique and cover the overall passing minimum.")
        return self


class ExamOffering(AcademicInput):
    subject_id: int = Field(gt=0)
    academic_year: ShortCode
    name: str = Field(min_length=1, max_length=100)
    attempt_type: Literal["regular", "supplementary", "improvement"]
    registration_opens: date
    registration_closes: date
    attendance_required: bool = True
    fee_type: str = Field(default="", max_length=45)
    fee_amount: Decimal = Field(default=0, ge=0, le=99999999, decimal_places=2)
    exam_date: date | None = None
    venue: str = Field(default="", max_length=120)


class ExamRegistration(AcademicInput):
    offering_id: int = Field(gt=0)
    enrolment_id: int = Field(gt=0)


@router.get("/exam-offerings")
def exam_offerings(academic_year: ShortCode, student_id: ShortCode | None = None):
    with workspace() as cursor:
        cursor.execute("""SELECT o.*, s.code, s.title, s.curriculum_id, s.semester, c.department, c.programme, c.batch, c.regulation,
                (EXISTS (SELECT 1 FROM college_exam_attempts a
                    JOIN college_exam_result_versions v ON v.attempt_id = a.id WHERE a.offering_id = o.id)
                 OR EXISTS (SELECT 1 FROM college_exam_attempts a
                    JOIN college_exam_internal_marks m ON m.attempt_id = a.id WHERE a.offering_id = o.id))
                    AS assessment_locked
            FROM college_exam_offerings o
            JOIN college_subjects s ON s.id = o.subject_id
            JOIN college_curricula c ON c.id = s.curriculum_id
            WHERE o.academic_year = %s ORDER BY o.registration_closes DESC, s.code, o.id""", (academic_year,))
        offerings = cursor.fetchall()
        attempts = []
        registrations = []
        if student_id is not None:
            cursor.execute("""SELECT a.*, o.name, o.attempt_type, s.code FROM college_exam_attempts a
                JOIN college_exam_offerings o ON o.id = a.offering_id
                JOIN college_enrolments e ON e.id = a.enrolment_id
                JOIN college_subjects s ON s.id = o.subject_id
                WHERE o.academic_year = %s AND CAST(e.student_id AS BINARY) = CAST(%s AS BINARY)
                ORDER BY a.id DESC""", (academic_year, student_id))
            attempts = cursor.fetchall()
            cursor.execute("""SELECT r.enrolment_id, r.subject_id, e.academic_year FROM college_registrations r
                JOIN college_enrolments e ON e.id = r.enrolment_id
                WHERE CAST(e.student_id AS BINARY) = CAST(%s AS BINARY)""", (student_id,))
            registrations = cursor.fetchall()
        return {"offerings": offerings, "attempts": attempts, "registrations": registrations}


@router.post("/exam-offerings", status_code=201)
def create_exam_offering(data: ExamOffering):
    with workspace(write=True) as cursor:
        return create_offering_in_workspace(cursor, data)


def create_offering_in_workspace(cursor, data, rules=None, *, autonomous=False):
    if data.registration_closes < data.registration_opens:
        raise HTTPException(422, "Registration must close on or after its opening date.")
    if data.exam_date is not None and data.exam_date < data.registration_closes:
        raise HTTPException(422, "Examination date cannot precede registration close.")
    if data.fee_amount and not data.fee_type:
        raise HTTPException(422, "Enter the existing fee head for exam payment reconciliation.")
    cursor.execute("SELECT id FROM college_subjects WHERE id = %s", (data.subject_id,))
    if not cursor.fetchone():
        raise HTTPException(404, "Subject not found.")
    if autonomous:
        from ExamsMarksRouter import get_academic_years

        year = next((year for year in get_academic_years(cursor) if year == data.academic_year), None)
    else:
        cursor.execute("SELECT AcademicYears AS year FROM academicyears WHERE AcademicYears = %s LIMIT 1", (data.academic_year,))
        row = cursor.fetchone()
        year = row["year"] if row else None
    if not year:
        raise HTTPException(422, "Select an existing academic year.")
    cursor.execute("SELECT institution_profile FROM school_profile WHERE id=1")
    authority = INSTITUTION_PROFILES[institution_profile(cursor.fetchone()["institution_profile"])][2]
    if autonomous and authority != "autonomous":
        raise HTTPException(403, "Exam creation requires an autonomous college.")
    result = insert(cursor, """INSERT INTO college_exam_offerings
        (subject_id, academic_year, name, attempt_type, registration_opens, registration_closes, attendance_required,
         fee_type, fee_amount, exam_date, venue, exam_authority)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (data.subject_id, year, data.name, data.attempt_type, data.registration_opens,
         data.registration_closes, data.attempt_type == "regular" or data.attendance_required,
         data.fee_type, data.fee_amount, data.exam_date, data.venue, authority))
    if rules is not None:
        cursor.execute("UPDATE college_exam_offerings SET assessment_rules=%s WHERE id=%s",
                       (rules.model_dump_json(), result["id"]))
    return result


@router.post("/exam-attempts", status_code=201)
def register_exam_attempt(data: ExamRegistration, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        return register_exam_attempt_in_workspace(cursor, data, user)


def register_exam_attempt_in_workspace(cursor, data, user, *, applied_at=None):
    cursor.execute("""SELECT o.subject_id, o.academic_year, o.attempt_type, o.attendance_required,
            COALESCE(DATE(%s), CURRENT_DATE) BETWEEN o.registration_opens AND o.registration_closes AS registration_open,
            (o.exam_date IS NULL OR o.exam_date >= CURRENT_DATE) AS exam_pending,
            e.academic_year AS enrolment_year
        FROM college_exam_offerings o
        JOIN college_registrations r ON r.subject_id = o.subject_id AND r.enrolment_id = %s
        JOIN college_enrolments e ON e.id = r.enrolment_id
        JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
        WHERE o.id = %s""", (applied_at, data.enrolment_id, data.offering_id))
    offering = cursor.fetchone()
    if not offering:
        raise HTTPException(404, "Select an exam for a subject registered by this student.")
    if not offering["registration_open"]:
        raise HTTPException(409, "Exam registration is closed.")
    if applied_at and not offering["exam_pending"]:
        raise HTTPException(409, "This exam date has already passed.")
    if offering["attempt_type"] == "regular" and offering["enrolment_year"] != offering["academic_year"]:
        raise HTTPException(422, "Regular examinations require a subject registration in the exam academic year.")
    state = require_exam_attendance(cursor, offering, data.enrolment_id, "Exam registration")
    if offering["attempt_type"] != "regular":
        check_resit_eligibility(cursor, data.enrolment_id, offering["subject_id"], offering["attempt_type"])
    return insert(cursor, """INSERT INTO college_exam_attempts
        (offering_id, enrolment_id, eligibility_at_registration, registered_by) VALUES (%s, %s, %s, %s)""",
        (data.offering_id, data.enrolment_id, state, user["username"]))


def require_exam_attendance(cursor, offering, enrolment_id, action):
    rows = eligibility_rows(cursor, "e.id = %s", (enrolment_id,))
    state = next((row["eligibility"] for row in rows if row["subject_id"] == offering["subject_id"]), "pending")
    if state == "detained":
        raise HTTPException(409, f"{action} blocked by an attendance detention decision.")
    if offering["attendance_required"] or offering["attempt_type"] == "regular":
        if state not in ("eligible", "condoned"):
            raise HTTPException(409, f"{action} blocked by attendance eligibility ({state}).")
        return state
    return "not_required"

def json_object(value):
    return json.loads(value) if isinstance(value, (str, bytes)) else value


def published_attempts(cursor, enrolment_id, subject_id=None):
    condition = " AND o.subject_id = %s" if subject_id is not None else ""
    params = (enrolment_id, subject_id) if subject_id is not None else (enrolment_id,)
    cursor.execute(f"""SELECT v.attempt_id, v.revision, v.result_data, o.subject_id, o.attempt_type,
            v.source, v.source_reference, v.published_at, o.exam_date, o.name AS exam_name
        FROM college_exam_result_versions v
        JOIN college_exam_attempts a ON a.id = v.attempt_id
        JOIN college_exam_offerings o ON o.id = a.offering_id
        WHERE a.enrolment_id = %s AND v.status = 'published' {condition}
        ORDER BY v.revision DESC, a.id DESC""", params)
    latest = {}
    for row in cursor.fetchall():
        latest.setdefault(row["attempt_id"], {**row, "result_data": json_object(row["result_data"])})
    return list(latest.values())


def check_resit_eligibility(cursor, enrolment_id, subject_id, attempt_type):
    prior = published_attempts(cursor, enrolment_id, subject_id)
    passed = any(row["result_data"]["passed"] for row in prior)
    permitted = bool(prior) and ((attempt_type == "improvement" and passed) or
                                (attempt_type == "supplementary" and not passed))
    if not permitted:
        requirement = "a prior published pass" if attempt_type == "improvement" else "a prior published failure without a pass"
        raise HTTPException(409, f"This attempt requires {requirement}.")


@router.put("/exam-offerings/{offering_id}/assessment")
def configure_assessment(offering_id: int, rules: AssessmentRules, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        cursor.execute("SELECT id FROM college_exam_offerings WHERE id = %s", (offering_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "Exam offering not found.")
        if database._table_exists(cursor, "coe_marks_batches"):
            cursor.execute("SELECT state FROM coe_marks_batches WHERE offering_id=%s", (offering_id,))
            batch = cursor.fetchone()
            if batch and (user.get("role") != "coe" or batch["state"] != "draft"):
                raise HTTPException(409, "Manage assessment rules for this batch in the COE workspace.")
        cursor.execute("""SELECT 1 FROM college_exam_result_versions v JOIN college_exam_attempts a
            ON a.id = v.attempt_id WHERE a.offering_id = %s LIMIT 1""", (offering_id,))
        version = cursor.fetchone()
        cursor.execute("""SELECT 1 FROM college_exam_internal_marks m JOIN college_exam_attempts a
            ON a.id = m.attempt_id WHERE a.offering_id = %s LIMIT 1""", (offering_id,))
        internals = cursor.fetchone()
        if version or internals:
            raise HTTPException(409, "Assessment rules are locked once marks have been entered.")
        cursor.execute("UPDATE college_exam_offerings SET assessment_rules = %s WHERE id = %s",
                       (rules.model_dump_json(), offering_id))
        teaching_audit(cursor, user, "assessment_rules", offering_id, "Configured assessment", rules.model_dump())
        return {"status": "success"}


class OfficialGrade(AcademicInput):
    passed: bool
    grade: Annotated[str, StringConstraints(min_length=1, max_length=12)]
    points: Decimal = Field(ge=0, le=100, decimal_places=2)
    percent: Decimal = Field(ge=0, le=100, decimal_places=2)


class MarksEntry(AcademicInput):
    marks: dict[str, Decimal] = Field(default_factory=dict, max_length=20)
    result_status: Literal["graded", "absent"] = "graded"
    source: Literal["college", "university"] = "college"
    source_reference: str = Field(default="", max_length=120)
    revision_reason: str = Field(default="", max_length=255)
    official_grade: OfficialGrade | None = None


def assess_marks(rules, marks, credits):
    if set(marks) != {component.code for component in rules.components}:
        raise HTTPException(422, "Provide one mark for every configured component.")
    percentage = Decimal("0")
    component_pass = True
    for component in rules.components:
        mark = marks[component.code]
        if not mark.is_finite() or mark < 0 or mark > component.maximum or mark != mark.quantize(Decimal(".01")):
            raise HTTPException(422, f"Enter valid marks for {component.code} within its configured maximum.")
        percentage += mark * component.weight / component.maximum
        component_pass = component_pass and mark >= component.minimum
    passed = component_pass and percentage >= rules.overall_minimum
    band = max((band for band in rules.grades if percentage >= band.minimum_percent),
               key=lambda band: band.minimum_percent, default=None) if passed else None
    return {
        "marks": {code: str(mark) for code, mark in marks.items()},
        "percent": str(percentage.quantize(Decimal(".01"), rounding=ROUND_HALF_UP)),
        "passed": passed, "grade": band.grade if band else "F",
        "points": str(band.points if band else 0),
        "subject_credits": str(credits), "earned_credits": str(credits if passed else 0),
        "rules": rules.model_dump(mode="json"),
    }


def attempt_details(cursor, attempt_id):
    cursor.execute("""SELECT a.*, o.subject_id, o.name, o.academic_year, o.attempt_type, o.assessment_rules,
            o.fee_type, o.fee_amount, o.exam_date, o.venue, o.invigilator_id, o.exam_authority, s.code, s.title, s.credits,
            o.attendance_required, e.student_id, e.academic_year AS enrolment_year, e.semester AS enrolment_term,
            pupil.Stud_Name AS student_name,
            pupil.Section AS section, c.programme, c.department, c.regulation, c.batch,
            s.semester, c.term_type,
            p.institution_profile, p.school_name, receipt.receipt_no
        FROM college_exam_attempts a
        JOIN college_exam_offerings o ON o.id = a.offering_id
        JOIN college_subjects s ON s.id = o.subject_id
        JOIN college_enrolments e ON e.id = a.enrolment_id
        JOIN college_curricula c ON c.id = e.curriculum_id
        JOIN studfulldetails pupil ON CAST(CONVERT(pupil.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)
        JOIN school_profile p ON p.id = 1
        LEFT JOIN college_exam_receipts receipt ON receipt.attempt_id = a.id WHERE a.id = %s""", (attempt_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Exam attempt not found.")
    if row["assessment_rules"] is not None:
        row["assessment_rules"] = json_object(row["assessment_rules"])
    return row


@router.get("/exam-attempts/{attempt_id}")
def get_exam_attempt(attempt_id: int):
    with workspace() as cursor:
        attempt = attempt_details(cursor, attempt_id)
        cursor.execute("""SELECT * FROM college_exam_result_versions
            WHERE attempt_id = %s ORDER BY revision DESC""", (attempt_id,))
        versions = [{**row, "result_data": json_object(row["result_data"])} for row in cursor.fetchall()]
        cursor.execute("SELECT marks FROM college_exam_internal_marks WHERE attempt_id = %s", (attempt_id,))
        internal = cursor.fetchone()
        return {"attempt": attempt, "versions": versions,
                "internal_marks": json_object(internal["marks"]) if internal else {}}


def save_result(cursor, attempt_id, data, user, *, coe_transfer=False):
    attempt = attempt_details(cursor, attempt_id)
    if not coe_transfer:
        require_coe_marks_owner(cursor, attempt_id, user, attempt.get("exam_authority"))
    if data.source_reference.startswith(("COE:", "COE ")) and user.get("role") != "coe" and not coe_transfer:
        raise HTTPException(422, "This result reference is reserved for COE transfers.")
    if not attempt["assessment_rules"]:
        raise HTTPException(409, "Configure the offering's components and grading rules first.")
    if data.source == "university" and not data.source_reference:
        raise HTTPException(422, "Enter the university result reference.")
    cursor.execute("""SELECT id, revision, status, source_reference FROM college_exam_result_versions
        WHERE attempt_id = %s ORDER BY revision DESC LIMIT 1""", (attempt_id,))
    previous = cursor.fetchone()
    if previous and (previous.get("source_reference") or "").startswith(("COE:", "COE ")) and user.get("role") != "coe" and not coe_transfer:
        raise HTTPException(409, "Manage this result in the COE workspace.")
    if previous and previous["status"] not in ("draft", "published"):
        raise HTTPException(409, "Return the review or approval to draft before editing.")
    if previous and (previous["status"] == "published" or previous["revision"] > 1) and not data.revision_reason:
        raise HTTPException(422, "Enter a reason for revising the published result.")
    rules = AssessmentRules.model_validate(attempt["assessment_rules"])
    if data.result_status == "absent":
        if data.marks or data.official_grade:
            raise HTTPException(422, "An absent result cannot include marks or an official grade override.")
        result = {"result_status": "absent", "marks": {}, "percent": None, "passed": False, "grade": "AB",
                  "points": "0", "subject_credits": str(attempt["credits"]), "earned_credits": "0",
                  "rules": rules.model_dump(mode="json")}
    else:
        result = assess_marks(rules, data.marks, attempt["credits"])
    if data.official_grade:
        if data.source != "university" or (not data.official_grade.passed and data.official_grade.points):
            raise HTTPException(422, "Only a university result may specify official grades, and a failure must have zero grade points.")
        result["calculated_assessment"] = {key: result[key] for key in ("percent", "passed", "grade", "points")}
        result.update(data.official_grade.model_dump(mode="json"))
        result["earned_credits"] = str(attempt["credits"] if data.official_grade.passed else 0)
    values = (data.source, data.source_reference, json.dumps(result), user["username"], data.revision_reason)
    if previous and previous["status"] == "draft":
        cursor.execute("""UPDATE college_exam_result_versions SET source = %s, source_reference = %s,
            result_data = %s, entered_by = %s, revision_reason = %s WHERE id = %s""", (*values, previous["id"]))
        return {"id": previous["id"]}
    return insert(cursor, """INSERT INTO college_exam_result_versions
        (attempt_id, revision, status, source, source_reference, result_data, entered_by, revision_reason)
        VALUES (%s, %s, 'draft', %s, %s, %s, %s, %s)""",
        (attempt_id, previous["revision"] + 1 if previous else 1, *values))


@router.put("/exam-attempts/{attempt_id}/marks")
def enter_exam_marks(attempt_id: int, data: MarksEntry, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        return save_result(cursor, attempt_id, data, user)


class ResultTransition(AcademicInput):
    action: Literal["review", "approve", "publish", "return_to_draft"]
    reason: Reason


def require_coe_marks_owner(cursor, attempt_id, user, authority):
    if user.get("role") == "coe":
        return
    if authority == "autonomous":
        raise HTTPException(409, "Manage this paper's results in the COE workspace.")
    if not database._table_exists(cursor, "coe_marks_batches"):
        return
    cursor.execute("""SELECT 1 FROM college_exam_attempts a JOIN coe_marks_batches b
        ON b.offering_id=a.offering_id WHERE a.id=%s""", (attempt_id,))
    if cursor.fetchone():
        raise HTTPException(409, "Manage this paper's results in the COE workspace.")


@router.post("/exam-results/{version_id}/transition")
def transition_exam_result(version_id: int, data: ResultTransition, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        cursor.execute("""SELECT v.id, v.attempt_id, v.status, v.source_reference, o.exam_authority
            FROM college_exam_result_versions v JOIN college_exam_attempts a ON a.id=v.attempt_id
            JOIN college_exam_offerings o ON o.id=a.offering_id WHERE v.id = %s""", (version_id,))
        result = cursor.fetchone()
        if not result:
            raise HTTPException(404, "Result version not found.")
        require_coe_marks_owner(cursor, result["attempt_id"], user, result.get("exam_authority"))
        if (result.get("source_reference") or "").startswith(("COE:", "COE ")):
            raise HTTPException(409, "Manage this result in the COE workspace.")
        before = result["status"]
        after, field = {
            "review": ("reviewed", "reviewed_by"), "approve": ("approved", "approved_by"),
            "publish": ("published", "published_by"), "return_to_draft": ("draft", None),
        }[data.action]
        allowed = {"review": {"draft"}, "approve": {"reviewed"}, "publish": {"approved"},
                   "return_to_draft": {"reviewed", "approved"}}
        if before not in allowed[data.action]:
            raise HTTPException(409, "This action is unavailable for the current result status.")
        if data.action == "publish":
            attempt = attempt_details(cursor, result["attempt_id"])
            require_exam_receipt(cursor, attempt)
        if field:
            published_at = ", published_at = CURRENT_TIMESTAMP" if data.action == "publish" else ""
            cursor.execute(f"UPDATE college_exam_result_versions SET status = %s, {field} = %s{published_at} WHERE id = %s",
                           (after, user["username"], version_id))
        else:
            cursor.execute("""UPDATE college_exam_result_versions SET status = 'draft',
                reviewed_by = NULL, approved_by = NULL WHERE id = %s""", (version_id,))
        teaching_audit(cursor, user, "exam_result_transition", version_id, data.reason, {"before": before, "after": after})
        return {"status": after}

class ReceiptLink(AcademicInput):
    receipt_no: int = Field(gt=0)


def fee_receipt_amount(cursor, attempt, receipt_no):
    cursor.execute("""SELECT COALESCE(SUM(Amount_Paid), 0) AS amount FROM fees_feestransactions
        WHERE Fee_Reciept_No = %s AND Stud_ID = %s AND AcademicYear = %s AND Type = %s""",
        (receipt_no, attempt["student_id"], attempt["academic_year"], attempt["fee_type"]))
    return Decimal(str(cursor.fetchone()["amount"])).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)


@router.post("/exam-attempts/{attempt_id}/receipt")
def link_exam_receipt(attempt_id: int, data: ReceiptLink, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        return link_exam_receipt_in_workspace(cursor, attempt_id, data, user)


def link_exam_receipt_in_workspace(cursor, attempt_id, data, user):
    attempt = attempt_details(cursor, attempt_id)
    if not attempt["fee_amount"]:
        raise HTTPException(422, "This examination offering has no configured fee.")
    amount = fee_receipt_amount(cursor, attempt, data.receipt_no)
    if amount < attempt["fee_amount"]:
        raise HTTPException(422, "Receipt does not cover the fee for this student, academic year, and fee head.")
    if attempt["receipt_no"] == data.receipt_no:
        return {"status": "success"}
    if attempt["receipt_no"] is not None:
        raise HTTPException(409, "This attempt already has a linked receipt.")
    if database._table_exists(cursor, "college_exam_applications"):
        cursor.execute("""SELECT 1 FROM college_exam_applications req
            JOIN college_exam_offerings o ON o.id=req.offering_id
            WHERE o.academic_year=%s AND req.receipt_no=%s AND req.kind='revaluation'
                AND req.status IN ('approved','completed') LIMIT 1""", (attempt["academic_year"], data.receipt_no))
        if cursor.fetchone():
            raise HTTPException(409, "This receipt has already been applied to a revaluation.")
    insert(cursor, """INSERT INTO college_exam_receipts (attempt_id, academic_year, receipt_no, amount)
        VALUES (%s, %s, %s, %s)""", (attempt_id, attempt["academic_year"], data.receipt_no, amount))
    teaching_audit(cursor, user, "exam_receipt", attempt_id, "Reconciled existing fee receipt",
                   {"receipt_no": data.receipt_no, "amount": amount})
    return {"status": "success"}


@router.get("/exam-attempts/{attempt_id}/hall-ticket")
def college_hall_ticket(attempt_id: int):
    with workspace() as cursor:
        attempt = attempt_details(cursor, attempt_id)
        if not attempt["exam_date"] or not attempt["venue"]:
            raise HTTPException(409, "Set the examination date and venue before issuing a hall ticket.")
        require_exam_receipt(cursor, attempt)
        require_exam_attendance(cursor, attempt, attempt["enrolment_id"], "Hall ticket generation")
        fields = ("id", "student_id", "student_name", "programme", "code", "title",
                  "name", "academic_year", "exam_date", "venue", "school_name", "seat_number",
                  "attempt_type", "department", "section", "regulation", "batch", "semester", "term_type")
        return {"ticket": {key: attempt[key] for key in fields}}


def require_exam_receipt(cursor, attempt):
    if attempt["fee_amount"] and (attempt["receipt_no"] is None or
            fee_receipt_amount(cursor, attempt, attempt["receipt_no"]) < attempt["fee_amount"]):
        raise HTTPException(409, "Reconcile a valid exam fee receipt first.")


class ResultImportRow(MarksEntry):
    attempt_id: int | None = Field(default=None, gt=0)
    preview_attempt_id: int | None = Field(default=None, gt=0)
    university_number: str | None = Field(default=None, min_length=1, max_length=60)
    university_subject_code: ShortCode | None = None
    source: Literal["university"] = "university"


class ResultImport(AcademicInput):
    rows: list[ResultImportRow] = Field(min_length=1, max_length=250)
    preview: bool = True
    confirm_preview: bool = False
    academic_year: ShortCode | None = None
    exam_name: str | None = Field(default=None, min_length=1, max_length=100)
    subject_mapping: dict[ShortCode, ShortCode] = Field(default_factory=dict, max_length=250)


class UniversitySubjectMapping(AcademicInput):
    university_subject_code: ShortCode
    erp_subject_code: Annotated[str, StringConstraints(min_length=1, max_length=32)]


def require_affiliated_profile(cursor):
    cursor.execute("SELECT institution_profile FROM school_profile WHERE id=1")
    profile = institution_profile(cursor.fetchone()["institution_profile"])
    if INSTITUTION_PROFILES[profile][2] != "affiliated":
        raise HTTPException(403, "Subject mapping setup requires an affiliated college profile.")


@router.get("/university-subject-mappings")
def university_subject_mappings():
    with workspace(subject_mappings=True) as cursor:
        require_affiliated_profile(cursor)
        cursor.execute("""SELECT university_subject_code, erp_subject_code FROM college_university_subject_mappings
            ORDER BY university_subject_code""")
        mappings = cursor.fetchall()
        cursor.execute("SELECT code, MIN(title) AS title FROM college_subjects GROUP BY code ORDER BY code")
        return {"mappings": mappings, "subjects": cursor.fetchall()}


@router.put("/university-subject-mappings")
def save_university_subject_mapping(data: UniversitySubjectMapping):
    with workspace(write=True, subject_mappings=True) as cursor:
        require_affiliated_profile(cursor)
        cursor.execute("SELECT code FROM college_subjects WHERE code=%s ORDER BY id LIMIT 1", (data.erp_subject_code,))
        subject = cursor.fetchone()
        if not subject:
            raise HTTPException(422, "Select an existing ERP subject.")
        cursor.execute("""INSERT INTO college_university_subject_mappings (university_subject_code, erp_subject_code)
            VALUES (%s,%s) ON DUPLICATE KEY UPDATE erp_subject_code=%s""",
                       (data.university_subject_code, subject["code"], subject["code"]))
        return {"university_subject_code": data.university_subject_code, "erp_subject_code": subject["code"]}


@router.delete("/university-subject-mappings")
def delete_university_subject_mapping(university_subject_code: ShortCode):
    with workspace(write=True, subject_mappings=True) as cursor:
        require_affiliated_profile(cursor)
        cursor.execute("DELETE FROM college_university_subject_mappings WHERE university_subject_code=%s",
                       (university_subject_code,))
        return {"deleted": bool(cursor.rowcount)}


def resolve_university_attempt(cursor, data, row, saved_mappings):
    if row.attempt_id is not None:
        if row.university_number or row.university_subject_code:
            raise HTTPException(422, "Provide an attempt ID or a university student and subject pair.")
        return row.attempt_id
    if not (data.academic_year and data.exam_name and row.university_number and row.university_subject_code):
        raise HTTPException(422, "Mapped rows require the exam year, exam name, university number and university subject code.")
    local_code = data.subject_mapping.get(row.university_subject_code) or saved_mappings.get(row.university_subject_code)
    if not local_code:
        raise HTTPException(422, f"Map university subject {row.university_subject_code} to an ERP subject code.")
    cursor.execute("""SELECT a.id FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
        JOIN college_exam_offerings o ON o.id=a.offering_id JOIN college_subjects s ON s.id=o.subject_id
        JOIN school_profile p ON p.id=1
        WHERE CAST(e.university_number AS BINARY)=CAST(%s AS BINARY) AND o.academic_year=%s AND o.name=%s
          AND s.code=%s AND (o.exam_authority='affiliated' OR (o.exam_authority IS NULL AND
          p.institution_profile IN ('affiliated_degree','affiliated_engineering'))) LIMIT 2""",
                   (row.university_number, data.academic_year, data.exam_name, local_code))
    matches = cursor.fetchall()
    if len(matches) != 1:
        raise HTTPException(422, "No unique affiliated exam attempt matches this student and mapped subject. Check the registration and exam, or use the attempt ID.")
    return matches[0]["id"]


@router.post("/exam-results/import")
def import_university_results(data: ResultImport, user: dict = Depends(get_current_user)):
    missing_codes = sorted({row.university_subject_code for row in data.rows if row.attempt_id is None
                            and row.university_subject_code and row.university_subject_code not in data.subject_mapping})
    with workspace(write=True, subject_mappings=bool(missing_codes)) as cursor:
        saved_mappings = {}
        if missing_codes:
            placeholders = ", ".join(["%s"] * len(missing_codes))
            cursor.execute(f"""SELECT university_subject_code, erp_subject_code FROM college_university_subject_mappings
                WHERE university_subject_code IN ({placeholders})""", tuple(missing_codes))
            saved_mappings = {row["university_subject_code"]: row["erp_subject_code"] for row in cursor.fetchall()}
        cursor.execute("SAVEPOINT result_import")
        errors = []
        seen = set()
        resolved_attempts = []
        for number, row in enumerate(data.rows, 1):
            try:
                attempt_id = resolve_university_attempt(cursor, data, row, saved_mappings)
                if data.confirm_preview and not data.preview and row.preview_attempt_id != attempt_id:
                    raise HTTPException(409, "The matching exam attempt has changed since preview. Preview the workbook again.")
                if attempt_id in seen:
                    raise HTTPException(422, "Duplicate attempt ID.")
                seen.add(attempt_id)
                save_result(cursor, attempt_id, row, user)
                if data.confirm_preview and data.preview:
                    resolved_attempts.append(attempt_id)
            except HTTPException as error:
                errors.append({"row": number, "message": error.detail})
            except ValidationError:
                errors.append({"row": number, "message": "Check the assessment rules configured for this exam."})
        if errors or data.preview:
            cursor.execute("ROLLBACK TO SAVEPOINT result_import")
        result = {"errors": errors, "total": len(data.rows),
                  "imported": 0 if errors or data.preview else len(data.rows)}
        if data.confirm_preview and data.preview and not errors:
            result["resolved_attempts"] = resolved_attempts
        return result


def credit_totals(results):
    credits = sum((Decimal(row["result_data"]["subject_credits"]) for row in results), Decimal(0))
    earned = sum((Decimal(row["result_data"]["earned_credits"]) for row in results), Decimal(0))
    points = sum((Decimal(row["result_data"]["subject_credits"]) * Decimal(row["result_data"]["points"])
                  for row in results), Decimal(0))
    return {"earned_credits": earned, "graded_credits": credits,
            "gpa": (points / credits).quantize(Decimal(".01"), rounding=ROUND_HALF_UP) if credits else None}


def best_published_by_subject(attempts):
    best = {}
    for attempt in attempts:
        key = attempt["subject_id"]
        result = attempt["result_data"]
        ranking = (result["passed"], result.get("result_status") != "absent",
                   Decimal(result["points"]), Decimal(result["percent"] or 0))
        if key not in best or ranking > best[key][0]:
            best[key] = (ranking, attempt)
    return {key: value[1] for key, value in best.items()}


def academic_results(cursor, student_id, curriculum_id=None):
    curriculum_filter = " AND e.curriculum_id = %s" if curriculum_id is not None else ""
    parameters = (student_id, curriculum_id) if curriculum_id is not None else (student_id,)
    cursor.execute("""SELECT e.id, e.curriculum_id, e.entry_type, e.university_number,
            e.academic_year, e.semester, c.term_type, c.department, c.programme,
            c.batch, c.regulation, p.minimum_credits, p.max_backlogs
        FROM college_enrolments e JOIN college_curricula c ON c.id = e.curriculum_id
        LEFT JOIN college_progression_policies p ON p.curriculum_id = e.curriculum_id
        WHERE CAST(e.student_id AS BINARY) = CAST(%s AS BINARY)""" + curriculum_filter
        + " ORDER BY e.academic_year, e.semester", parameters)
    enrolments = cursor.fetchall()
    terms, all_results = [], []
    for enrolment in enrolments:
        attempts = published_attempts(cursor, enrolment["id"])
        best = best_published_by_subject(attempts)
        cursor.execute("""SELECT s.id, s.code, s.title, s.credits FROM college_registrations r
            JOIN college_subjects s ON s.id = r.subject_id WHERE r.enrolment_id = %s ORDER BY s.code""",
            (enrolment["id"],))
        subjects = []
        for subject in cursor.fetchall():
            result = best.get(subject["id"])
            standing = "pending"
            if result is not None:
                outcome = result["result_data"]
                standing = "passed" if outcome["passed"] else ("absent" if outcome.get("result_status") == "absent" else "backlog")
            subjects.append({**subject, "standing": standing, "result": result,
                             "attempts": [attempt for attempt in attempts if attempt["subject_id"] == subject["id"]]})
        all_results.extend(best.values())
        totals = credit_totals(best.values())
        pending = sum(subject["standing"] == "pending" for subject in subjects)
        backlogs = sum(subject["standing"] in ("backlog", "absent") for subject in subjects)
        progression = "pending"
        if subjects and not pending and enrolment["minimum_credits"] is not None:
            progression = "eligible" if (
                totals["earned_credits"] >= enrolment["minimum_credits"] and backlogs <= enrolment["max_backlogs"]
            ) else "not_eligible"
        terms.append({**enrolment, **totals, "subjects": subjects, "backlogs": backlogs, "progression": progression})
    return {"terms": terms, "cumulative": credit_totals(best_published_by_subject(all_results).values())}


@router.get("/exam-results/statement")
def exam_statement(student_id: ShortCode):
    with workspace() as cursor:
        cursor.execute("SELECT Stud_ID, Stud_Name FROM studfulldetails WHERE Stud_ID = %s", (student_id,))
        student = cursor.fetchone()
        if not student:
            raise HTTPException(404, "Student not found.")
        return {"student": student, **academic_results(cursor, student["Stud_ID"])}


class CompletionPolicy(AcademicInput):
    final_term: Semester
    minimum_credits: Decimal = Field(gt=0, le=9999, decimal_places=2)


class DocumentIssue(AcademicInput):
    student_id: ShortCode
    curriculum_id: int = Field(gt=0)
    enrolment_id: int | None = Field(default=None, gt=0)
    attempt_id: int | None = Field(default=None, gt=0)
    kind: Literal["regular", "attempt", "consolidated", "provisional"]
    show_marks: bool = False
    approval_reason: str = Field(default="", max_length=255)


@router.get("/completion-policy/{curriculum_id}")
def get_completion_policy(curriculum_id: int):
    with workspace(documents=True) as cursor:
        cursor.execute("SELECT final_term, minimum_credits FROM college_completion_policies WHERE curriculum_id = %s",
                       (curriculum_id,))
        return {"policy": cursor.fetchone()}


@router.put("/completion-policy/{curriculum_id}")
def save_completion_policy(curriculum_id: int, data: CompletionPolicy, user: dict = Depends(get_current_user)):
    with workspace(write=True, documents=True) as cursor:
        check_curriculum(cursor, curriculum_id)
        cursor.execute("""INSERT INTO college_completion_policies (curriculum_id, final_term, minimum_credits)
            VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE final_term = %s, minimum_credits = %s""",
            (curriculum_id, data.final_term, data.minimum_credits, data.final_term, data.minimum_credits))
        teaching_audit(cursor, user, "completion_policy", curriculum_id, "Saved programme completion policy",
                       data.model_dump())
        return {"policy": data}


def approved_completion(statement, policy, core_courses=()):
    if not policy:
        raise HTTPException(409, "Configure the programme completion requirements first.")
    terms = statement["terms"]
    first = min(terms, key=lambda term: term["semester"])
    final = policy["final_term"]
    start = first["semester"] if first["entry_type"] == "lateral" else 1
    by_term = {term["semester"]: term for term in terms}
    if not set(range(start, final + 1)) <= by_term.keys() or start > final:
        raise HTTPException(409, "The student's required terms are incomplete.")
    required = [by_term[number] for number in range(start, final + 1)]
    if any(not term["subjects"] or any(subject["standing"] != "passed" for subject in term["subjects"])
           for term in required):
        raise HTTPException(409, "Publish passing results for every registered course in the required terms.")
    passed = {subject["id"] for term in required for subject in term["subjects"]}
    if any(start <= course["semester"] <= final and course["id"] not in passed for course in core_courses):
        raise HTTPException(409, "The student is missing a required core course in this curriculum.")
    results = [subject["result"] for term in required for subject in term["subjects"]]
    totals = credit_totals(best_published_by_subject(results).values())
    if totals["earned_credits"] < Decimal(policy["minimum_credits"]):
        raise HTTPException(409, "The student has not earned the required programme credits.")
    return {**totals, "final_term": final, "completed_on": max(
        str(result["published_at"])[:10] for result in results
    ), "programme": required[-1]["programme"], "term_type": required[-1]["term_type"]}


@router.get("/exam-documents")
def exam_document_register(student_id: ShortCode):
    with workspace(documents=True) as cursor:
        cursor.execute("""SELECT id, kind, issued_by, issued_at FROM college_document_issues
            WHERE CAST(student_id AS BINARY) = CAST(%s AS BINARY) ORDER BY id DESC""", (student_id,))
        return {"documents": cursor.fetchall()}


def read_exam_document(cursor, issue_id):
    cursor.execute("SELECT id, kind, issued_by, issued_at, snapshot FROM college_document_issues WHERE id = %s",
                   (issue_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Issued document not found.")
    return {**row, "snapshot": json_object(row["snapshot"])}


@router.get("/exam-documents/{issue_id}")
def reprint_exam_document(issue_id: int):
    with workspace(documents=True) as cursor:
        return read_exam_document(cursor, issue_id)


@router.post("/exam-documents")
def issue_exam_document(data: DocumentIssue, user: dict = Depends(get_current_user)):
    with workspace(write=True, documents=True) as cursor:
        cursor.execute("""SELECT Stud_ID, Stud_Name FROM studfulldetails
            WHERE CAST(Stud_ID AS BINARY) = CAST(%s AS BINARY)""", (data.student_id,))
        student = cursor.fetchone()
        if not student:
            raise HTTPException(404, "Student not found.")
        statement = {"student": student, **academic_results(cursor, student["Stud_ID"], data.curriculum_id)}
        terms = statement["terms"]
        if not terms:
            raise HTTPException(409, "The student has no enrolment in this curriculum.")
        if not any(subject["result"] for term in terms for subject in term["subjects"]):
            raise HTTPException(409, "Publish results before issuing a document.")
        selected = next((term for term in terms if term["id"] == data.enrolment_id), None)
        if data.kind in ("regular", "attempt") and not selected:
            raise HTTPException(422, "Select the student's term for this document.")
        if data.kind == "regular":
            subjects = []
            for subject in selected["subjects"]:
                regular = next((a for a in subject["attempts"] if a["attempt_type"] == "regular"), None)
                subjects.append({key: subject[key] for key in ("id", "code", "title", "credits")} | {
                    "attempts": [regular] if regular else [], "result": regular,
                })
            if not any(subject["result"] for subject in subjects):
                raise HTTPException(409, "Publish regular results for this term before issuing its memorandum.")
            selected = {key: selected[key] for key in ("id", "academic_year", "semester", "term_type",
                        "programme", "batch", "regulation", "university_number")} | {"subjects": subjects}
        elif data.kind == "attempt":
            published = next((attempt for subject in selected["subjects"] for attempt in subject["attempts"]
                              if attempt["attempt_id"] == data.attempt_id), None)
            if not published:
                raise HTTPException(409, "Publish the selected examination attempt before issuing its memorandum.")
            subjects = [{key: subject[key] for key in ("id", "code", "title", "credits")} | {
                "attempts": [attempt for attempt in subject["attempts"]
                             if attempt["published_at"] <= published["published_at"]],
            } for subject in selected["subjects"]]
            selected = {key: selected[key] for key in ("id", "academic_year", "semester", "term_type",
                        "programme", "batch", "regulation", "university_number")} | {"subjects": subjects}
        if data.kind in ("regular", "attempt"):
            statement = {"student": student, "terms": [selected]}
        completion = None
        if data.kind == "provisional":
            if not data.approval_reason.strip():
                raise HTTPException(422, "Record the completion approval or reference before issuing.")
            cursor.execute("""SELECT final_term, minimum_credits FROM college_completion_policies
                WHERE curriculum_id = %s""", (data.curriculum_id,))
            policy = cursor.fetchone()
            cursor.execute("""SELECT id, semester FROM college_subjects
                WHERE curriculum_id = %s AND subject_category = 'core' AND elective_group = ''""",
                (data.curriculum_id,))
            completion = approved_completion(statement, policy, cursor.fetchall())
        cursor.execute("SELECT school_name FROM school_profile WHERE id = 1")
        institution = (cursor.fetchone() or {}).get("school_name") or "Institution"
        snapshot = {"statement": statement, "kind": data.kind, "institution": institution,
                    "enrolment_id": selected["id"] if data.kind in ("regular", "attempt") else None,
                    "attemptId": data.attempt_id if data.kind == "attempt" else None,
                    "showMarks": data.show_marks if data.kind != "provisional" else False, "completion": completion}
        canonical = json.dumps(snapshot, default=str, ensure_ascii=False, sort_keys=True)
        fingerprint = sha256(canonical.encode()).hexdigest()
        if data.kind == "provisional":
            snapshot["approval_reason"] = data.approval_reason.strip()
        cursor.execute("""INSERT INTO college_document_issues
            (student_id, kind, fingerprint, snapshot, issued_by) VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)""",
            (student["Stud_ID"], data.kind, fingerprint, json.dumps(snapshot, default=str, ensure_ascii=False),
             user["username"]))
        return read_exam_document(cursor, cursor.lastrowid)

class InternalMarks(AcademicInput):
    marks: dict[str, Decimal] = Field(min_length=1, max_length=20)


@router.put("/exam-attempts/{attempt_id}/internals")
def save_internal_marks(attempt_id: int, data: InternalMarks, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        attempt = attempt_details(cursor, attempt_id)
        if not attempt["assessment_rules"]:
            raise HTTPException(409, "Configure assessment rules first.")
        rules = AssessmentRules.model_validate(attempt["assessment_rules"])
        components = {part.code: part for part in rules.components if part.kind in ("internal", "assignment")}
        if not components or set(data.marks) != set(components):
            raise HTTPException(422, "Enter every configured internal and assignment component.")
        if any(mark < 0 or mark > components[code].maximum or mark != mark.quantize(Decimal(".01"))
               for code, mark in data.marks.items()):
            raise HTTPException(422, "An internal mark is outside its configured range or precision.")
        marks = json.dumps({code: str(mark) for code, mark in data.marks.items()})
        cursor.execute("""INSERT INTO college_exam_internal_marks (attempt_id, marks, recorded_by)
            VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE marks = %s, recorded_by = %s""",
            (attempt_id, marks, user["username"], marks, user["username"]))
        teaching_audit(cursor, user, "internal_marks", attempt_id, "Recorded internal assessment", data.model_dump())
        return {"status": "success"}


@router.get("/exam-offerings/{offering_id}/internal-export")
def export_internal_marks(offering_id: int):
    with workspace() as cursor:
        cursor.execute("""SELECT a.id AS attempt_id, e.student_id, e.university_number, s.code AS subject_code, m.marks
            FROM college_exam_internal_marks m JOIN college_exam_attempts a ON a.id = m.attempt_id
            JOIN college_enrolments e ON e.id = a.enrolment_id
            JOIN college_exam_offerings o ON o.id = a.offering_id JOIN college_subjects s ON s.id = o.subject_id
            WHERE a.offering_id = %s ORDER BY e.student_id""", (offering_id,))
        return {"rows": [{**row, "marks": json_object(row["marks"])} for row in cursor.fetchall()]}


class ExamSeating(AcademicInput):
    seat_number: Annotated[str, StringConstraints(min_length=1, max_length=30)]
    invigilator_id: ShortCode


@router.post("/exam-attempts/{attempt_id}/seating")
def assign_exam_seating(attempt_id: int, data: ExamSeating, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        attempt = attempt_details(cursor, attempt_id)
        cursor.execute("SELECT Facultyid AS id FROM faculty WHERE Facultyid = %s", (data.invigilator_id,))
        faculty = cursor.fetchone()
        if not faculty:
            raise HTTPException(422, "Select an existing faculty ID.")
        try:
            cursor.execute("UPDATE college_exam_attempts SET seat_number = %s WHERE id = %s",
                           (data.seat_number, attempt_id))
        except database.Error as error:
            if error.errno == 1062:
                raise HTTPException(409, "That seat already belongs to another attempt in this offering.") from error
            raise
        cursor.execute("UPDATE college_exam_offerings SET invigilator_id = %s WHERE id = %s",
                       (faculty["id"], attempt["offering_id"]))
        teaching_audit(cursor, user, "exam_seating", attempt_id, "Assigned examination seating",
                       data.model_dump())
        return {"status": "success"}


class ProgressionPolicy(AcademicInput):
    minimum_credits: Decimal = Field(ge=0, le=9999, decimal_places=2)
    max_backlogs: int = Field(ge=0, le=200)


@router.put("/progression-policy/{curriculum_id}")
def set_progression_policy(curriculum_id: int, data: ProgressionPolicy, user: dict = Depends(get_current_user)):
    with workspace(write=True) as cursor:
        check_curriculum(cursor, curriculum_id)
        cursor.execute("""INSERT INTO college_progression_policies (curriculum_id, minimum_credits, max_backlogs)
            VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE minimum_credits = %s, max_backlogs = %s""",
            (curriculum_id, data.minimum_credits, data.max_backlogs, data.minimum_credits, data.max_backlogs))
        teaching_audit(cursor, user, "progression_policy", curriculum_id, "Configured progression", data.model_dump())
        return {"status": "success"}
