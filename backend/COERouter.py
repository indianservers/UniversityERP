"""Phase-one COE paper preparation and examination duty assignments."""
import json
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import Field, StringConstraints, model_validator

import database
from AuthRouter import get_current_user
from CollegeAcademicsRouter import (
    AcademicInput, AssessmentRules, ExamOffering, Registration, ShortCode, Subject, add_subject_in_workspace,
    create_offering_in_workspace, insert, json_object, register_subject_in_workspace, workspace,
)
from ExamsMarksRouter import get_academic_years, get_current_academic_year
from coe_access import COE_ROLES, DUTY_ROLES

router = APIRouter(prefix="/api/coe", tags=["College COE"])
OfferingID = Annotated[int, Path(gt=0)]
Score = Annotated[Decimal, Field(gt=0, le=10000, decimal_places=2)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=45)]
DutyRole = Literal["coe_scanner", "coe_evaluator", "coe_operator", "coe_reviewer", "coe_faculty_marks"]

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS coe_paper_setups (
        offering_id BIGINT PRIMARY KEY,
        revision INT NOT NULL,
        setup JSON NOT NULL,
        FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS coe_paper_duties (
        offering_id BIGINT NOT NULL,
        role VARCHAR(20) NOT NULL,
        username VARCHAR(50) NOT NULL,
        user_id INT NOT NULL,
        PRIMARY KEY (offering_id, role, username),
        FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
    """CREATE TABLE IF NOT EXISTS coe_audit (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        offering_id BIGINT NOT NULL,
        actor VARCHAR(50) NOT NULL,
        action VARCHAR(32) NOT NULL,
        detail JSON NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX (offering_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""",
)


def ensure_tables(conn):
    with conn.cursor() as cursor:
        for statement in SCHEMA:
            cursor.execute(statement)
    conn.commit()


def is_college(conn):
    from institution_profiles import institution_profile

    with conn.cursor() as cursor:
        if not database._table_exists(cursor, "school_profile"):
            return False
        cursor.execute("SELECT institution_profile FROM school_profile WHERE id = 1")
        row = cursor.fetchone()
    return bool(row and institution_profile(row[0]) != "school")


def require_coe(user: dict = Depends(get_current_user)):
    if user["role"] != "coe":
        raise HTTPException(403, "Controller of Examinations access required.")
    return user


class Question(AcademicInput):
    label: Label
    maximum: Score
    group: Label | None = None
    rubric: str = Field(default="", max_length=2000)
    partial_credit: str = Field(default="", max_length=2000)
    sub_questions: list[dict] = Field(default_factory=list, max_length=50)
    choices: list[str] = Field(default_factory=list, max_length=50)
    learning_outcomes: list[str] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_blueprint(self):
        labels = set()
        sub_total = Decimal(0)
        for item in self.sub_questions:
            label = str(item.get("label", "")).strip()
            if not label or label.casefold() in labels:
                raise ValueError("Sub-question labels must be present and unique.")
            labels.add(label.casefold())
            try:
                maximum = Decimal(str(item.get("maximum", 0)))
            except Exception as exc:
                raise ValueError("Each sub-question needs a numeric maximum.") from exc
            if maximum <= 0:
                raise ValueError("Each sub-question maximum must be greater than zero.")
            sub_total += maximum
        if sub_total > self.maximum:
            raise ValueError("Sub-question marks cannot exceed the question maximum.")
        if any(not str(value).strip() for value in self.choices + self.learning_outcomes):
            raise ValueError("Choices and learning outcomes cannot be blank.")
        for values, label in ((self.choices, "Choices"), (self.learning_outcomes, "Learning outcomes")):
            normalized = [str(value).strip().casefold() for value in values]
            if len(normalized) != len(set(normalized)):
                raise ValueError(f"{label} must be unique within a question.")
        return self


class OptionalGroup(AcademicInput):
    label: Label
    answer_count: int = Field(gt=0, le=200)


class PaperSetup(AcademicInput):
    revision: int = Field(ge=0)
    maximum: Score
    questions: list[Question] = Field(min_length=1, max_length=200)
    optional_groups: list[OptionalGroup] = Field(default_factory=list, max_length=100)
    marking_scheme: str = Field(min_length=1, max_length=40000)
    discrepancy_question: Score = Decimal("2")
    discrepancy_total: Score = Decimal("5")

    @model_validator(mode="after")
    def validate_total(self):
        labels = {question.label.casefold() for question in self.questions}
        groups = {group.label: [] for group in self.optional_groups}
        if len(labels) != len(self.questions) or len(groups) != len(self.optional_groups):
            raise ValueError("Question and group labels must be unique.")
        total = Decimal(0)
        for question in self.questions:
            if question.group is None:
                total += question.maximum
            elif question.group in groups:
                groups[question.group].append(question.maximum)
            else:
                raise ValueError(f"Unknown optional group {question.group}.")
        for group in self.optional_groups:
            scores = groups[group.label]
            if group.answer_count >= len(scores) or len(set(scores)) != 1:
                raise ValueError(f"Group {group.label} needs more choices than answers, with equal marks per choice.")
            total += scores[0] * group.answer_count
        if total != self.maximum:
            raise ValueError(f"Question marks total {total}. Set the paper maximum to match.")
        return self


class Duty(AcademicInput):
    role: DutyRole
    username: Annotated[str, StringConstraints(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9_.@-]+$")]


def check_offering(cursor, offering_id):
    cursor.execute("""SELECT id FROM college_exam_offerings WHERE id = %s
        AND (exam_authority IS NULL OR exam_authority = 'autonomous')""", (offering_id,))
    if cursor.fetchone() is None:
        raise HTTPException(404, "Paper not found.")


def audit(cursor, offering_id, user, action, detail):
    cursor.execute(
        "INSERT INTO coe_audit (offering_id, actor, action, detail) VALUES (%s, %s, %s, %s)",
        (offering_id, user["username"], action, json.dumps(detail)),
    )


@router.get("/home")
def home(user: dict = Depends(get_current_user)):
    if user["role"] not in COE_ROLES:
        raise HTTPException(403, "COE workspace access required.")
    with workspace() as cursor:
        data = {"username": user["username"], "role": user["role"]}
        if user["role"] == "coe":
            data.update(years=get_academic_years(cursor), current_year=get_current_academic_year(cursor))
        return data


@router.get("/preparation")
def preparation(academic_year: ShortCode, user: dict = Depends(require_coe)):
    with workspace(coe=True) as cursor:
        cursor.execute(
            """SELECT o.id, p.revision, COUNT(u.username) AS assigned_staff
                FROM college_exam_offerings o
                LEFT JOIN coe_paper_setups p ON p.offering_id = o.id
                LEFT JOIN coe_paper_duties d ON d.offering_id = o.id
                LEFT JOIN ERP_Users u ON u.id = d.user_id
                    AND CAST(u.role AS BINARY) = CAST(d.role AS BINARY) AND u.is_active = 1
                WHERE o.academic_year = %s AND (o.exam_authority IS NULL OR o.exam_authority = 'autonomous')
                GROUP BY o.id, p.revision""",
            (academic_year,),
        )
        return cursor.fetchall()


@router.post("/papers/{offering_id}/roster-import")
def roster_import(offering_id: OfferingID, payload: dict, user: dict = Depends(require_coe)):
    from CollegeExamWorkspaceRouter import RosterTransfer, import_coe_roster
    from pydantic import ValidationError

    try:
        data = RosterTransfer.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(422, "Invalid COE roster transfer file.") from exc
    return import_coe_roster(offering_id, data, user)


@router.get("/papers/{offering_id}/setup")
def get_setup(offering_id: OfferingID, user: dict = Depends(require_coe)):
    with workspace(coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("SELECT revision, setup FROM coe_paper_setups WHERE offering_id = %s", (offering_id,))
        row = cursor.fetchone()
        return {"revision": row["revision"], **json_object(row["setup"])} if row else {"revision": 0}


@router.put("/papers/{offering_id}/setup")
def save_setup(offering_id: OfferingID, payload: PaperSetup, user: dict = Depends(require_coe)):
    with workspace(write=True, coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("SELECT revision FROM coe_paper_setups WHERE offering_id = %s FOR UPDATE", (offering_id,))
        current = cursor.fetchone()
        revision = current["revision"] if current else 0
        if payload.revision != revision:
            raise HTTPException(409, "This paper setup changed. Reopen it before saving.")
        setup = payload.model_dump(mode="json", exclude={"revision"})
        stored = json.dumps(setup)
        cursor.execute(
            """INSERT INTO coe_paper_setups (offering_id, revision, setup) VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE revision = %s, setup = %s""",
            (offering_id, revision + 1, stored, revision + 1, stored),
        )
        audit(cursor, offering_id, user, "Paper setup saved", {"revision": revision + 1, **setup})
        return {"revision": revision + 1, **setup}


@router.get("/papers/{offering_id}/duties")
def get_duties(offering_id: OfferingID, user: dict = Depends(require_coe)):
    with workspace(coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute(
            """SELECT username, role FROM ERP_Users WHERE is_active = 1
                AND role IN (%s, %s, %s, %s, %s) ORDER BY role, username""",
            DUTY_ROLES,
        )
        staff = cursor.fetchall()
        cursor.execute(
            """SELECT d.username, d.role, d.user_id, (u.username IS NOT NULL) AS active
                FROM coe_paper_duties d
                LEFT JOIN ERP_Users u ON u.id = d.user_id
                    AND CAST(u.role AS BINARY) = CAST(d.role AS BINARY) AND u.is_active = 1
                WHERE d.offering_id = %s ORDER BY d.role, d.username""",
            (offering_id,),
        )
        return {"staff": staff, "assigned": cursor.fetchall()}


@router.put("/papers/{offering_id}/duties")
def assign_duty(offering_id: OfferingID, payload: Duty, user: dict = Depends(require_coe)):
    with workspace(write=True, coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute(
            "SELECT id, username FROM ERP_Users WHERE username = %s AND role = %s AND is_active = 1 FOR UPDATE",
            (payload.username, payload.role),
        )
        account = cursor.fetchone()
        if not account:
            raise HTTPException(422, "Choose an active account with this examination role.")
        duty = (offering_id, payload.role, account["username"])
        cursor.execute("SELECT user_id FROM coe_paper_duties WHERE offering_id=%s AND role=%s AND username=%s", duty)
        existing = cursor.fetchone()
        if not existing or existing["user_id"] != account["id"]:
            cursor.execute(
                """INSERT INTO coe_paper_duties (offering_id, role, username, user_id) VALUES (%s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE user_id = %s""",
                (*duty, account["id"], account["id"]),
            )
            audit(cursor, offering_id, user, "Duty assigned", {"role": payload.role, "username": duty[2]})
        return {"status": "success"}


@router.delete("/papers/{offering_id}/duties/{role}/{username}")
def remove_duty(offering_id: OfferingID, role: DutyRole, username: str, user: dict = Depends(require_coe)):
    with workspace(write=True, coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute(
            "DELETE FROM coe_paper_duties WHERE offering_id=%s AND role=%s AND username=%s",
            (offering_id, role, username),
        )
        if cursor.rowcount:
            audit(cursor, offering_id, user, "Duty removed", {"role": role, "username": username})
        return {"status": "success"}


@router.get("/papers/{offering_id}/audit")
def history(offering_id: OfferingID, before: int = Query(default=0, ge=0), user: dict = Depends(require_coe)):
    with workspace(coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute(
            """SELECT id, actor, action, detail, created_at FROM coe_audit WHERE offering_id = %s
                AND (%s = 0 OR id < %s) ORDER BY id DESC LIMIT 51""",
            (offering_id, before, before),
        )
        rows = cursor.fetchall()
        return {"rows": rows[:50], "next": rows[49]["id"] if len(rows) > 50 else None}

class ExamSetupInput(ExamOffering):
    subject_id: int | None = Field(default=None, gt=0)


class OfferingSetup(AcademicInput):
    exam: ExamSetupInput
    subject: Subject | None = None
    assessment: AssessmentRules


class ExamAccount(AcademicInput):
    username: Annotated[str, StringConstraints(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9_.@-]+$")]
    password: Annotated[str, StringConstraints(strip_whitespace=False, min_length=8, max_length=255)]


class DutyAccount(ExamAccount):
    role: DutyRole


@router.get("/exam-setup")
def exam_setup_options(user: dict = Depends(require_coe)):
    with workspace() as cursor:
        cursor.execute("SELECT id, department, programme, batch, regulation FROM college_curricula ORDER BY id")
        curricula = cursor.fetchall()
        cursor.execute("SELECT id, curriculum_id, code, title, semester FROM college_subjects ORDER BY code")
        return {"curricula": curricula, "subjects": cursor.fetchall()}


@router.post("/exam-setup", status_code=201)
def setup_offering(data: OfferingSetup, user: dict = Depends(require_coe)):
    with workspace(write=True, coe=True) as cursor:
        exam = data.exam
        if data.subject:
            subject = add_subject_in_workspace(cursor, data.subject)
            exam = exam.model_copy(update={"subject_id": subject["id"]})
        if exam.subject_id is None:
            raise HTTPException(422, "Choose or create a subject.")
        result = create_offering_in_workspace(cursor, exam, data.assessment, autonomous=True)
        audit(cursor, result["id"], user, "Exam created", {"exam": exam.name, "subject_id": exam.subject_id})
        return result


@router.post("/papers/{offering_id}/duty-account", status_code=201)
def create_duty_account(offering_id: OfferingID, data: DutyAccount, user: dict = Depends(require_coe)):
    from security import hash_password

    with workspace(write=True, coe=True) as cursor:
        check_offering(cursor, offering_id)
        account = insert(cursor, "INSERT INTO ERP_Users (username,password,role) VALUES (%s,%s,%s)",
                         (data.username, hash_password(data.password), data.role))
        cursor.execute("INSERT INTO coe_paper_duties (offering_id,role,username,user_id) VALUES (%s,%s,%s,%s)",
                       (offering_id, data.role, data.username, account["id"]))
        audit(cursor, offering_id, user, "Duty account created", {"username": data.username, "role": data.role})
        return {"username": data.username}


class CandidateAccount(ExamAccount):
    student_id: ShortCode


@router.post("/papers/{offering_id}/candidate-account", status_code=201)
def create_candidate_account(offering_id: OfferingID, data: CandidateAccount, user: dict = Depends(require_coe)):
    from security import hash_password

    with workspace(write=True, coe=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("""SELECT e.student_id FROM college_exam_attempts a JOIN college_enrolments e
            ON e.id=a.enrolment_id WHERE a.offering_id=%s AND BINARY e.student_id=BINARY %s""",
                       (offering_id, data.student_id))
        candidate = cursor.fetchone()
        if not candidate:
            raise HTTPException(404, "Register the candidate for this exam first.")
        cursor.execute("SELECT 1 FROM college_portal_access WHERE role='college_student' AND scope=%s LIMIT 1",
                       (candidate["student_id"],))
        if cursor.fetchone():
            raise HTTPException(409, "This student already has a college portal account.")
        account = insert(cursor, "INSERT INTO ERP_Users (username,password,role) VALUES (%s,%s,'college_student')",
                         (data.username, hash_password(data.password)))
        cursor.execute("INSERT INTO college_portal_access (user_id,role,scope) VALUES (%s,'college_student',%s)",
                       (account["id"], candidate["student_id"]))
        audit(cursor, offering_id, user, "Candidate account created", {"username": data.username})
        return {"username": data.username}


class CandidateRegistration(AcademicInput):
    student_id: ShortCode
    enrolment_year: ShortCode
    enrolment_term: int = Field(gt=0)
    eligibility: Literal["eligible", "condoned", "not_required"]
    seat_number: str | None = Field(default=None, max_length=30)


@router.post("/papers/{offering_id}/candidate", status_code=201)
def add_candidate(offering_id: OfferingID, data: CandidateRegistration, user: dict = Depends(require_coe)):
    from CollegeExamWorkspaceRouter import _get_offering, import_roster_in_workspace

    with workspace(write=True, coe=True) as cursor:
        check_offering(cursor, offering_id)
        offering = _get_offering(cursor, offering_id)
        cursor.execute("""SELECT e.id, o.subject_id, r.enrolment_id AS registered
            FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id
            JOIN college_enrolments e ON e.curriculum_id=s.curriculum_id
            LEFT JOIN college_registrations r ON r.enrolment_id=e.id AND r.subject_id=s.id
            WHERE o.id=%s AND BINARY e.student_id=BINARY %s AND e.academic_year=%s AND e.semester=%s""",
                       (offering_id, data.student_id, data.enrolment_year, data.enrolment_term))
        enrolment = cursor.fetchone()
        if not enrolment:
            raise HTTPException(422, "No matching student enrolment was found for this paper.")
        if not enrolment["registered"]:
            if offering["attempt_type"] != "regular":
                raise HTTPException(409, "Register the student's original subject before adding an arrear attempt.")
            register_subject_in_workspace(cursor, Registration(enrolment_id=enrolment["id"],
                                                           subject_id=enrolment["subject_id"]), user)
        return import_roster_in_workspace(cursor, offering_id, [data], user)
