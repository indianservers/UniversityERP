from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field

import database
from college_communication import campaign_rows

from AuthRouter import get_current_user, require_roles
from CollegeAcademicsRouter import (
    AcademicInput, ExamRegistration, OVERSIGHT_SOURCE, ReceiptLink, ShortCode, TeachingSession,
    academic_results, approved_completion, eligibility_rows, fee_receipt_amount, insert, json_object,
    link_exam_receipt_in_workspace, oversight_scope, register_exam_attempt_in_workspace,
    schedule_session_in_workspace, teaching_audit, workspace,
)

router = APIRouter(prefix="/api/college-operations")
admin = require_roles("admin")
student = require_roles("college_student")
exam_office = require_roles("admin", "coe")


def attendance_alert(row, margin):
    if row["percent"] is None or row["minimum_percent"] is None:
        return None
    if row["eligibility"] in ("shortage", "detained"):
        return row["eligibility"]
    if row["eligibility"] == "eligible" and row["percent"] <= row["minimum_percent"] + margin:
        return "approaching"
    return None


@router.get("/attendance-alerts")
def attendance_alerts(academic_year: ShortCode, curriculum_id: int,
                      margin: int = 5, user: dict = Depends(get_current_user)):
    if not 0 <= margin <= 25:
        raise HTTPException(422, "Enter a warning margin between 0 and 25 percentage points.")
    with workspace(oversight=True) as cursor:
        scope, params = oversight_scope(user)
        rows = eligibility_rows(cursor, f"e.academic_year=%s AND e.curriculum_id=%s AND {scope}",
                                (academic_year, curriculum_id, *params))
        alerts = [{**row, "alert": flag} for row in rows if (flag := attendance_alert(row, margin))]
        if not alerts:
            return {"rows": []}
        enrolments = sorted({row["enrolment_id"] for row in alerts})
        placeholders = ",".join(["%s"] * len(enrolments))
        cursor.execute(f"""SELECT audit.target_id, audit.details FROM college_teaching_audit audit
            JOIN (SELECT MAX(id) AS id FROM college_teaching_audit
                WHERE event='mentor_follow_up' AND target_id IN ({placeholders})
                GROUP BY target_id, JSON_UNQUOTE(JSON_EXTRACT(details,'$.subject_id'))) latest
            ON latest.id=audit.id""", enrolments)
        notes = {}
        for note in cursor.fetchall():
            details = json_object(note["details"])
            notes[note["target_id"], details["subject_id"]] = details
        for row in alerts:
            detail = notes.get((row["enrolment_id"], row["subject_id"])) or {}
            row["follow_up_state"] = detail.get("state")
            row["follow_up_date"] = detail.get("follow_up")
        return {"rows": alerts}


class MentorNote(AcademicInput):
    enrolment_id: int = Field(gt=0)
    subject_id: int = Field(gt=0)
    note: str = Field(min_length=1, max_length=255)
    follow_up: date | None = None
    state: Literal["open", "resolved"]


def require_mentor_case(cursor, user, enrolment_id, subject_id):
    scope, params = oversight_scope(user)
    cursor.execute(f"""SELECT 1 {OVERSIGHT_SOURCE}
        JOIN college_registrations r ON r.enrolment_id=e.id
        WHERE e.id=%s AND r.subject_id=%s AND {scope} LIMIT 1""", (enrolment_id, subject_id, *params))
    if not cursor.fetchone():
        raise HTTPException(403, "You do not have access to this attendance case.")


@router.get("/mentor-notes")
def mentor_notes(enrolment_id: int, subject_id: int, user: dict = Depends(get_current_user)):
    with workspace(oversight=True) as cursor:
        require_mentor_case(cursor, user, enrolment_id, subject_id)
        cursor.execute("""SELECT actor, reason, details, created_at FROM college_teaching_audit
            WHERE event='mentor_follow_up' AND target_id=%s
              AND JSON_UNQUOTE(JSON_EXTRACT(details,'$.subject_id'))=%s ORDER BY id DESC LIMIT 50""",
            (enrolment_id, str(subject_id)))
        return {"rows": [{**row, **json_object(row["details"])} for row in cursor.fetchall()]}


@router.get("/mentor-summary")
def mentor_summary(enrolment_id: int, subject_id: int, through: date,
                   user: dict = Depends(get_current_user)):
    with workspace(oversight=True) as cursor:
        require_mentor_case(cursor, user, enrolment_id, subject_id)
        cursor.execute("SELECT student_id, academic_year FROM college_enrolments WHERE id=%s", (enrolment_id,))
        enrolment = cursor.fetchone()
        start = through - timedelta(days=6)
        row = campaign_rows(cursor, "college_subject_attendance", enrolment["academic_year"], through,
                            student_ids=(enrolment["student_id"],), from_date=start, enrolment_id=enrolment_id).get(enrolment["student_id"])
        return {"from_date": start, "through": through, "summary": row["college_summary"] if row else None}


@router.post("/mentor-notes", status_code=201)
def record_mentor_note(data: MentorNote, user: dict = Depends(get_current_user)):
    with workspace(write=True, oversight=True) as cursor:
        require_mentor_case(cursor, user, data.enrolment_id, data.subject_id)
        teaching_audit(cursor, user, "mentor_follow_up", data.enrolment_id, data.note,
                       {"subject_id": data.subject_id, "state": data.state, "follow_up": data.follow_up})
        return {"status": "saved"}


class TimetableMapping(AcademicInput):
    timetable_slot_id: int = Field(gt=0)
    subject_id: int = Field(gt=0)
    faculty_id: ShortCode
    lab_batch_id: int | None = Field(default=None, gt=0)
    target_section: ShortCode | None = None


class TimetableImport(AcademicInput):
    academic_year: ShortCode
    start_date: date
    end_date: date
    mappings: list[TimetableMapping] = Field(min_length=1, max_length=50)


@router.post("/timetable/generate")
def generate_timetable(data: TimetableImport, user: dict = Depends(admin)):
    if not 0 <= (data.end_date - data.start_date).days <= 90:
        raise HTTPException(422, "Choose a date range of up to 91 days.")
    scheduled = skipped = 0
    weekdays = {name: number for number, name in enumerate(
        ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"))}
    with workspace(write=True) as cursor:
        if not database._table_exists(cursor, "timetable2_saved_slots"):
            raise HTTPException(422, "Save a timetable in Timetable Builder 2.0 first.")
        for mapping in data.mappings:
            cursor.execute("""SELECT day_label, period_index+1 AS period FROM timetable2_saved_slots
                WHERE id=%s AND subject_name IS NOT NULL""", (mapping.timetable_slot_id,))
            slot = cursor.fetchone()
            weekday = weekdays.get(slot["day_label"].strip().lower()) if slot else None
            if weekday is None:
                raise HTTPException(422, "Select a current teaching slot from the saved timetable.")
            first = data.start_date + timedelta(days=(weekday - data.start_date.weekday()) % 7)
            if first > data.end_date:
                continue
            result = schedule_session_in_workspace(cursor, TeachingSession(
                **mapping.model_dump(), academic_year=data.academic_year, session_date=first,
                repeat_until=data.end_date, period=slot["period"]), skip_imported=True)
            scheduled += result["scheduled"]
            skipped += result["skipped"]
        return {"scheduled": scheduled, "skipped": skipped}


def student_scope(cursor, user):
    cursor.execute("SELECT scope FROM college_portal_access WHERE user_id=%s AND role='college_student'", (user["id"],))
    grant = cursor.fetchone()
    if not grant:
        raise HTTPException(403, "Ask the college administrator to assign your portal access.")
    return grant["scope"]


LATEST_RESULT = """SELECT x.id FROM college_exam_result_versions x WHERE x.attempt_id=a.id
    AND x.status='published' ORDER BY x.revision DESC LIMIT 1"""

APPLICATION_OPTIONS = f"""SELECT e.id AS enrolment_id, o.id AS offering_id, o.name, o.academic_year,
    o.fee_amount, o.fee_type, s.code, s.title, a.id AS attempt_id, v.revision, v.result_data,
    COALESCE(policy.fee_amount,0) AS revaluation_fee_amount, COALESCE(policy.fee_type,'') AS revaluation_fee_type
    FROM college_enrolments e JOIN college_registrations r ON r.enrolment_id=e.id
    JOIN college_subjects s ON s.id=r.subject_id JOIN college_exam_offerings o ON o.subject_id=s.id
    LEFT JOIN college_exam_attempts a ON a.offering_id=o.id AND a.enrolment_id=e.id
    LEFT JOIN college_exam_result_versions v ON v.id=({LATEST_RESULT})
    LEFT JOIN college_revaluation_policies policy ON policy.offering_id=o.id
    WHERE CAST(e.student_id AS BINARY)=CAST(%s AS BINARY)"""

REVALUATION_AVAILABLE = """v.id IS NOT NULL AND
    ((policy.offering_id IS NULL AND COALESCE(v.source_reference,'') NOT LIKE 'COE:%%')
     OR CURRENT_DATE BETWEEN policy.opens_on AND policy.closes_on)"""

SUPPLEMENTARY_AVAILABLE = f"""a.id IS NULL AND o.attempt_type='supplementary'
    AND CURRENT_DATE BETWEEN o.registration_opens AND o.registration_closes
    AND EXISTS (SELECT 1 FROM college_exam_attempts prior
        JOIN college_exam_offerings prior_offering ON prior_offering.id=prior.offering_id
        JOIN college_exam_result_versions published ON published.attempt_id=prior.id
            AND published.status='published'
        WHERE prior.enrolment_id=e.id AND prior_offering.subject_id=s.id)
    AND NOT EXISTS (SELECT 1 FROM college_exam_attempts a
        JOIN college_exam_offerings passed_offering ON passed_offering.id=a.offering_id
        JOIN college_exam_result_versions passed ON passed.id=({LATEST_RESULT})
        WHERE a.enrolment_id=e.id AND passed_offering.subject_id=s.id
            AND JSON_UNQUOTE(JSON_EXTRACT(passed.result_data,'$.passed'))='true')"""

APPLICATION_LIST = f"""SELECT req.*, e.student_id, o.name, o.academic_year, s.code, s.title,
    CASE WHEN req.kind='revaluation' THEN req.revaluation_fee_amount ELSE o.fee_amount END AS fee_amount,
    CASE WHEN req.kind='revaluation' THEN req.revaluation_fee_type ELSE o.fee_type END AS fee_type,
    v.revision AS published_revision, v.result_data AS published_result
    FROM college_exam_applications req JOIN college_enrolments e ON e.id=req.enrolment_id
    JOIN college_exam_offerings o ON o.id=req.offering_id JOIN college_subjects s ON s.id=o.subject_id
    LEFT JOIN college_exam_attempts a ON a.id=req.attempt_id
    LEFT JOIN college_exam_result_versions v ON v.id=({LATEST_RESULT})"""


@router.get("/exam-applications")
def list_exam_applications(academic_year: ShortCode | None = None, user: dict = Depends(get_current_user)):
    role = user.get("role")
    if role not in {"admin", "coe", "college_student"}:
        raise HTTPException(403, "Exam applications require student or exam office access.")
    with workspace(applications=True) as cursor:
        options = []
        filters = ["1=1"]
        parameters = []
        if role == "college_student":
            scope = student_scope(cursor, user)
            filters.append("CAST(e.student_id AS BINARY)=CAST(%s AS BINARY)")
            parameters.append(scope)
            cursor.execute(APPLICATION_OPTIONS + f" AND (({REVALUATION_AVAILABLE}) OR ({SUPPLEMENTARY_AVAILABLE}))"
                           " ORDER BY o.academic_year DESC, o.name, s.code", (scope,))
            for row in cursor.fetchall():
                if row["revision"] and json_object(row.pop("result_data")).get("result_status") == "absent":
                    continue
                row.pop("result_data", None)
                row["kind"] = "revaluation" if row["revision"] else "supplementary"
                if row["kind"] == "revaluation":
                    row["fee_amount"], row["fee_type"] = row["revaluation_fee_amount"], row["revaluation_fee_type"]
                options.append(row)
        if role == "coe":
            filters.append("req.kind='revaluation' AND COALESCE(o.exam_authority,'autonomous')='autonomous'")
        if academic_year:
            filters.append("o.academic_year=%s")
            parameters.append(academic_year)
        cursor.execute(APPLICATION_LIST + f" WHERE {' AND '.join(filters)} ORDER BY req.id DESC LIMIT 500", parameters)
        rows = cursor.fetchall()
        for row in rows:
            row.pop("published_result", None)
        existing = {(row["enrolment_id"], row["offering_id"], row["baseline_revision"]) for row in rows}
        return {"rows": rows, "options": [option for option in options if
            (option["enrolment_id"], option["offering_id"], option["revision"] or 0) not in existing]}


class ExamApplication(AcademicInput):
    enrolment_id: int = Field(gt=0)
    offering_id: int = Field(gt=0)
    kind: Literal["revaluation", "supplementary"]
    reason: str = Field(min_length=1, max_length=500)
    receipt_no: int | None = Field(default=None, gt=0)


@router.post("/exam-applications", status_code=201)
def submit_exam_application(data: ExamApplication, user: dict = Depends(student)):
    with workspace(write=True, applications=True) as cursor:
        scope = student_scope(cursor, user)
        condition = REVALUATION_AVAILABLE if data.kind == "revaluation" else SUPPLEMENTARY_AVAILABLE
        cursor.execute(APPLICATION_OPTIONS + f" AND e.id=%s AND o.id=%s AND ({condition})",
                       (scope, data.enrolment_id, data.offering_id))
        option = cursor.fetchone()
        if not option or (data.kind == "revaluation" and json_object(option["result_data"]).get("result_status") == "absent"):
            raise HTTPException(409, "This result or supplementary offering is unavailable for your application.")
        fee_amount = option["revaluation_fee_amount"] if data.kind == "revaluation" else option["fee_amount"]
        fee_type = option["revaluation_fee_type"] if data.kind == "revaluation" else option["fee_type"]
        if data.receipt_no and (not fee_amount or fee_receipt_amount(
            cursor, {**option, "student_id": scope, "fee_type": fee_type}, data.receipt_no
        ) < fee_amount):
            raise HTTPException(422, "Receipt does not cover this application's fee.")
        return insert(cursor, """INSERT INTO college_exam_applications
            (enrolment_id, offering_id, kind, attempt_id, baseline_revision, reason, receipt_no,
             revaluation_fee_type, revaluation_fee_amount)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""", (data.enrolment_id, data.offering_id, data.kind,
            option["attempt_id"], option["revision"] or 0, data.reason, data.receipt_no,
            fee_type if data.kind == "revaluation" else "", fee_amount if data.kind == "revaluation" else 0))


class ApplicationReview(AcademicInput):
    action: Literal["approve", "reject", "complete"]
    note: str = Field(min_length=1, max_length=500)
    receipt_no: int | None = Field(default=None, gt=0)


@router.post("/exam-applications/{application_id}/review")
def review_exam_application(application_id: int, data: ApplicationReview, user: dict = Depends(exam_office)):
    with workspace(write=True, applications=True) as cursor:
        scope = (" AND req.kind='revaluation' AND COALESCE(o.exam_authority,'autonomous')='autonomous'"
                 if user.get("role") == "coe" else "")
        cursor.execute(APPLICATION_LIST + " WHERE req.id=%s" + scope, (application_id,))
        request = cursor.fetchone()
        if not request:
            raise HTTPException(404, "Application not found.")
        status = {"approve": "approved", "reject": "rejected", "complete": "completed"}[data.action]
        attempt_id = request["attempt_id"]
        if data.action == "complete":
            if request["status"] != "approved" or request["kind"] != "revaluation" or (
                request["published_revision"] or 0) <= request["baseline_revision"]:
                raise HTTPException(409, "Publish the revised result before completing an approved revaluation.")
            if user.get("role") == "coe":
                cursor.execute("""SELECT ev.total, ev.state, ev.paper_setup, mb.evaluation_component
                    FROM coe_scripts s JOIN coe_marks_batches mb ON mb.offering_id=s.offering_id
                    JOIN coe_scan_batches b ON b.id=s.batch_id AND b.status='approved'
                    LEFT JOIN coe_evaluations ev ON ev.script_id=s.id
                    WHERE s.attempt_id=%s AND s.offering_id=%s AND s.withdrawn=0 AND s.verified=1
                    AND mb.evaluation_component IS NOT NULL""", (attempt_id, request["offering_id"]))
                evaluation = cursor.fetchone()
                if evaluation:
                    marks = json_object(request["published_result"]).get("marks", {})
                    observed = marks.get(evaluation["evaluation_component"])
                    setup = json_object(evaluation["paper_setup"])
                    if (setup.get("revaluation_application") != application_id or evaluation["state"] != "approved"
                            or observed is None or Decimal(observed) != evaluation["total"]):
                        raise HTTPException(409, "Publish the approved revaluation score before completing this request.")
        elif request["status"] != "submitted":
            raise HTTPException(409, "This application has already been reviewed.")
        receipt = None
        if data.action == "approve":
            if request["fee_amount"]:
                receipt = data.receipt_no or request.get("receipt_no")
                if not receipt:
                    raise HTTPException(422, "Enter the recorded fee receipt number before approving.")
                cursor.execute("""SELECT req.id FROM college_exam_applications req
                    JOIN college_exam_offerings o ON o.id=req.offering_id
                    WHERE o.academic_year=%s AND req.receipt_no=%s AND req.id<>%s
                        AND req.status IN ('approved','completed') LIMIT 1""",
                    (request.get("academic_year"), receipt, application_id))
                if cursor.fetchone():
                    raise HTTPException(409, "This receipt has already been applied to an exam application.")
            if request["kind"] == "supplementary":
                attempt_id = register_exam_attempt_in_workspace(cursor, ExamRegistration(
                    enrolment_id=request["enrolment_id"], offering_id=request["offering_id"]), user,
                    applied_at=request.get("created_at"))["id"]
                if receipt:
                    link_exam_receipt_in_workspace(cursor, attempt_id, ReceiptLink(receipt_no=receipt), user)
            elif receipt:
                cursor.execute("SELECT 1 FROM college_exam_receipts WHERE academic_year=%s AND receipt_no=%s LIMIT 1",
                               (request["academic_year"], receipt))
                if cursor.fetchone():
                    raise HTTPException(409, "This receipt has already been applied to an exam attempt.")
                if fee_receipt_amount(cursor, request, receipt) < request["fee_amount"]:
                    raise HTTPException(422, "Receipt does not cover this revaluation fee.")
        cursor.execute("""UPDATE college_exam_applications SET status=%s, attempt_id=%s,
            review_note=%s, reviewed_by=%s, receipt_no=COALESCE(%s,receipt_no) WHERE id=%s""",
            (status, attempt_id, data.note, user["username"], receipt, application_id))
        teaching_audit(cursor, user, "exam_application_review", application_id, data.note,
                       {"status": status, "attempt_id": attempt_id})
        return {"status": status, "attempt_id": attempt_id}


class RevaluationPolicy(AcademicInput):
    offering_id: int = Field(gt=0)
    opens_on: date
    closes_on: date
    fee_type: str = Field(default="", max_length=60)
    fee_amount: Decimal = Field(default=Decimal("0"), ge=0, max_digits=12, decimal_places=2)


@router.get("/revaluation-policies")
def revaluation_policies(academic_year: ShortCode, user: dict = Depends(exam_office)):
    with workspace(applications=True) as cursor:
        scope = (" AND COALESCE(o.exam_authority,'autonomous')='autonomous'" if user.get("role") == "coe" else "")
        cursor.execute("""SELECT o.id, o.name, s.code, s.title, p.opens_on, p.closes_on, p.fee_type, p.fee_amount
            FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id
            LEFT JOIN college_revaluation_policies p ON p.offering_id=o.id
            WHERE o.academic_year=%s""" + scope + " ORDER BY o.name,s.code", (academic_year,))
        return {"rows": cursor.fetchall()}


@router.put("/revaluation-policies")
def save_revaluation_policy(data: RevaluationPolicy, user: dict = Depends(exam_office)):
    if data.opens_on > data.closes_on or (data.fee_amount and not data.fee_type):
        raise HTTPException(422, "Enter a valid application window and a fee head for any charge.")
    with workspace(write=True, applications=True) as cursor:
        scope = (" AND COALESCE(exam_authority,'autonomous')='autonomous'" if user.get("role") == "coe" else "")
        cursor.execute("SELECT id FROM college_exam_offerings WHERE id=%s" + scope, (data.offering_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "Exam offering not found.")
        values = (data.opens_on, data.closes_on, data.fee_type, data.fee_amount)
        cursor.execute("""INSERT INTO college_revaluation_policies (offering_id,opens_on,closes_on,fee_type,fee_amount)
            VALUES (%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE opens_on=%s,closes_on=%s,fee_type=%s,fee_amount=%s""",
            (data.offering_id, *values, *values))
        teaching_audit(cursor, user, "revaluation_policy", data.offering_id, "Updated application window and fee",
                       data.model_dump())
        return {"status": "saved"}


@router.get("/department-report")
def department_report(academic_year: ShortCode, curriculum_id: int | None = None,
                      user: dict = Depends(get_current_user)):
    if user.get("role") not in {"admin", "college_hod"}:
        raise HTTPException(403, "Department reporting requires administrator or HOD access.")
    scope, parameters = oversight_scope(user)
    filters = ["e.academic_year=%s", scope]
    values = [academic_year, *parameters]
    if curriculum_id is not None:
        filters.append("c.id=%s")
        values.append(curriculum_id)
    with workspace(oversight=True, documents=True, placements=True) as cursor:
        cursor.execute(f"""SELECT DISTINCT c.id, c.department, c.programme, c.batch, c.regulation,
            e.student_id, p.final_term, p.minimum_credits {OVERSIGHT_SOURCE}
            LEFT JOIN college_completion_policies p ON p.curriculum_id=c.id
            WHERE {' AND '.join(filters)} ORDER BY c.department,c.programme,c.batch,e.student_id""", values)
        students = cursor.fetchall()
        cohorts = {}
        core = defaultdict(list)
        cursor.execute("SELECT id, semester, curriculum_id FROM college_subjects WHERE subject_category='core' AND elective_group=''")
        for subject in cursor.fetchall():
            core[subject["curriculum_id"]].append(subject)
        for student_row in students:
            cid = student_row["id"]
            cohort = cohorts.setdefault(cid, {key: student_row[key] for key in
                ("id", "department", "programme", "batch", "regulation")})
            for key in ("students", "term_enrolments", "progression_eligible", "passed", "published",
                        "pending", "backlogs", "completed"):
                cohort.setdefault(key, 0)
            cohort["completion_policy"] = student_row["final_term"] is not None
            cohort["students"] += 1
            statement = academic_results(cursor, student_row["student_id"], cid)
            terms = [term for term in statement["terms"] if term["academic_year"] == academic_year]
            for term in terms:
                cohort["term_enrolments"] += 1
                cohort["progression_eligible"] += term["progression"] == "eligible"
                for subject in term["subjects"]:
                    cohort["pending"] += subject["standing"] == "pending"
                    cohort["published"] += subject["standing"] != "pending"
                    cohort["passed"] += subject["standing"] == "passed"
                    cohort["backlogs"] += subject["standing"] in ("backlog", "absent")
            if cohort["completion_policy"] and any(term["semester"] == student_row["final_term"] for term in terms):
                try:
                    approved_completion(statement, student_row, core[cid])
                except HTTPException as error:
                    if error.status_code != 409:
                        raise
                else:
                    cohort["completed"] += 1
        cursor.execute("""SELECT curriculum_id, eligible, placed, evidence FROM college_cohort_placements
            WHERE academic_year=%s""", (academic_year,))
        placements = {row["curriculum_id"]: row for row in cursor.fetchall()}
        for cohort in cohorts.values():
            cohort["placement"] = placements.get(cohort["id"])
            cohort["pass_rate"] = round(100 * cohort["passed"] / cohort["published"], 2) if cohort["published"] else None
        return {"rows": list(cohorts.values())}


class PlacementSummary(AcademicInput):
    academic_year: ShortCode
    curriculum_id: int = Field(gt=0)
    eligible: int = Field(ge=0, le=100000)
    placed: int = Field(ge=0, le=100000)
    evidence: str = Field(min_length=1, max_length=255)


@router.put("/department-report/placements")
def save_placement_summary(data: PlacementSummary, user: dict = Depends(admin)):
    if data.placed > data.eligible:
        raise HTTPException(422, "Placed students cannot exceed eligible students.")
    with workspace(write=True, placements=True) as cursor:
        cursor.execute("""SELECT COUNT(DISTINCT student_id) AS students FROM college_enrolments
            WHERE curriculum_id=%s AND academic_year=%s""", (data.curriculum_id, data.academic_year))
        count = cursor.fetchone()["students"]
        if not count or data.eligible > count:
            raise HTTPException(422, "Placement eligibility cannot exceed the selected cohort's enrolment.")
        cursor.execute("""INSERT INTO college_cohort_placements
            (curriculum_id,academic_year,eligible,placed,evidence,recorded_by)
            VALUES (%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE
            eligible=%s, placed=%s, evidence=%s, recorded_by=%s""",
            (data.curriculum_id, data.academic_year, data.eligible, data.placed, data.evidence, user["username"],
             data.eligible, data.placed, data.evidence, user["username"]))
        teaching_audit(cursor, user, "cohort_placements", data.curriculum_id, data.evidence,
                       {"academic_year": data.academic_year, "eligible": data.eligible, "placed": data.placed})
        return {"status": "saved"}
