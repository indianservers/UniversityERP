"""Versioned, auditable college term progression and registration."""
from decimal import Decimal
from typing import Literal
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field

from AuthRouter import get_current_user, require_roles
from CollegeAcademicsRouter import (
    AcademicInput, Enrolment, ShortCode, academic_results, check_curriculum, insert,
    json_object, oversight_scope, save_enrolment, workspace,
)

router = APIRouter(prefix="/api/college-academics/promotion")
admin = require_roles("admin")


class Rule(AcademicInput):
    curriculum_id: int = Field(gt=0)
    source_term: int = Field(ge=1, le=20)
    target_term: int = Field(ge=0, le=20)
    minimum_credits: Decimal = Field(default=0, ge=0, le=9999, decimal_places=2)
    max_backlogs: int = Field(default=0, ge=0, le=200)
    mandatory_passes: list[int] = Field(default_factory=list, max_length=100)
    min_registration_credits: Decimal = Field(default=0, ge=0, le=9999, decimal_places=2)
    max_registration_credits: Decimal = Field(default=30, ge=0, le=9999, decimal_places=2)


class Cohort(AcademicInput):
    rule_id: int = Field(gt=0)
    source_year: ShortCode
    target_year: ShortCode
    section: str = Field(default="", max_length=45)


class Decision(AcademicInput):
    source_enrolment_id: int = Field(gt=0)
    decision: Literal["advance", "repeat", "hold", "discontinue", "complete"]
    reason: str = Field(default="", max_length=255)


class Batch(Cohort):
    decisions: list[Decision] = Field(min_length=1, max_length=500)


class RegistrationChoices(AcademicInput):
    elective_ids: list[int] = Field(default_factory=list, max_length=100)
    lab_batches: dict[int, int] = Field(default_factory=dict, max_length=100)


def dumps(value):
    return json.dumps(value, default=str)


def get_rule(cursor, rule_id):
    cursor.execute("""SELECT r.*, c.department, c.programme, c.batch, c.regulation, c.term_type
        FROM college_promotion_rules r JOIN college_curricula c ON c.id=r.curriculum_id WHERE r.id=%s""", (rule_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Progression rule not found.")
    return {**row, "rules": json_object(row["rules"])}


def validate_completion_policy(cursor, curriculum_id, source_term, minimum_credits):
    cursor.execute("SELECT final_term,minimum_credits FROM college_completion_policies WHERE curriculum_id=%s", (curriculum_id,))
    policy = cursor.fetchone()
    if not policy or policy["final_term"] != source_term or minimum_credits < policy["minimum_credits"]:
        raise HTTPException(422, "Set the programme completion policy first and use its final term and minimum credits.")


@router.post("/rules", status_code=201)
def create_rule(data: Rule, user: dict = Depends(admin)):
    if data.target_term not in (0, data.source_term + 1) or data.min_registration_credits > data.max_registration_credits:
        raise HTTPException(422, "Select the next term or programme completion and a valid registration credit range.")
    with workspace(write=True, promotion=True, documents=not data.target_term) as cursor:
        check_curriculum(cursor, data.curriculum_id)
        cursor.execute("SELECT id, semester FROM college_subjects WHERE curriculum_id=%s", (data.curriculum_id,))
        subjects = {row["id"]: row["semester"] for row in cursor.fetchall()}
        terms = set(subjects.values())
        if data.source_term not in terms or (data.target_term and data.target_term not in terms):
            raise HTTPException(422, "Configure subjects in the source and destination terms first.")
        if not data.target_term and any(term > data.source_term for term in terms):
            raise HTTPException(422, "Programme completion is available only after the final term.")
        if not data.target_term:
            validate_completion_policy(cursor, data.curriculum_id, data.source_term, data.minimum_credits)
        if any(subject not in subjects or subjects[subject] > data.source_term for subject in data.mandatory_passes):
            raise HTTPException(422, "Select mandatory passes from this curriculum at or before the source term.")
        key = (data.curriculum_id, data.source_term, data.target_term)
        cursor.execute("""SELECT COALESCE(MAX(version),0)+1 AS version FROM college_promotion_rules
            WHERE curriculum_id=%s AND source_term=%s AND target_term=%s""", key)
        version = cursor.fetchone()["version"]
        result = insert(cursor, """INSERT INTO college_promotion_rules
            (curriculum_id, source_term, target_term, version, rules, created_by) VALUES (%s,%s,%s,%s,%s,%s)""",
            (*key, version, data.model_dump_json(), user["username"]))
        return {**result, "version": version}


def review_scope(user):
    if user.get("role") not in ("admin", "faculty", "staff", "college_hod"):
        raise HTTPException(403, "Academic staff access is required.")
    return oversight_scope(user, decision=True)


def permitted_curricula(cursor, user):
    scope, args = review_scope(user)
    if user["role"] == "admin":
        cursor.execute("SELECT * FROM college_curricula ORDER BY department, programme, batch")
    else:
        cursor.execute(f"""SELECT DISTINCT c.* FROM college_curricula c JOIN college_enrolments e ON e.curriculum_id=c.id
            LEFT JOIN studfulldetails student ON CAST(student.Stud_ID AS BINARY)=CAST(e.student_id AS BINARY)
            WHERE {scope} ORDER BY c.department,c.programme,c.batch""", args)
    return cursor.fetchall()


@router.get("/options")
def promotion_options(user: dict = Depends(get_current_user)):
    with workspace(promotion=True, oversight=user["role"] != "admin") as cursor:
        curricula = permitted_curricula(cursor, user)
        ids = {row["id"] for row in curricula}
        cursor.execute("SELECT AcademicYears AS year FROM academicyears ORDER BY year DESC")
        years = [row["year"] for row in cursor.fetchall()]
        cursor.execute("SELECT id,curriculum_id,source_term,target_term,version,rules FROM college_promotion_rules ORDER BY version DESC")
        rules = [{**row, "rules": json_object(row["rules"])} for row in cursor.fetchall() if row["curriculum_id"] in ids]
        cursor.execute("SELECT id,curriculum_id,semester,code,title FROM college_subjects ORDER BY semester,code")
        subjects = [row for row in cursor.fetchall() if row["curriculum_id"] in ids]
        cursor.execute("SELECT DISTINCT Section AS section FROM primarydata_sections WHERE Section<>'' ORDER BY section")
        sections = [row["section"] for row in cursor.fetchall()]
        cursor.execute("""SELECT b.id,b.rule_id,b.source_year,b.target_year,b.status,b.created_by,b.reviewed_by,b.applied_by,
            r.curriculum_id,r.source_term,r.target_term,r.version
            FROM college_promotion_batches b JOIN college_promotion_rules r ON r.id=b.rule_id ORDER BY b.id DESC""")
        batches = [row for row in cursor.fetchall() if row["curriculum_id"] in ids]
        return {"curricula": curricula, "years": years, "rules": rules, "batches": batches,
                "subjects": subjects, "sections": sections, "admin": user["role"] == "admin"}


def validate_years(cursor, cohort, rule):
    cursor.execute("SELECT DISTINCT AcademicYears AS year FROM academicyears WHERE AcademicYears IN (%s,%s)",
                   (cohort.source_year, cohort.target_year))
    years = {row["year"] for row in cursor.fetchall()}
    if years != {cohort.source_year, cohort.target_year} or cohort.target_year < cohort.source_year:
        raise HTTPException(422, "Select valid academic years in chronological order.")
    if rule["term_type"] == "annual" and rule["target_term"] and cohort.source_year == cohort.target_year:
        raise HTTPException(422, "Annual programmes advance into a new academic year.")
    if not rule["target_term"]:
        validate_completion_policy(cursor, rule["curriculum_id"], rule["source_term"], Decimal(rule["rules"]["minimum_credits"]))


def candidate(cursor, source, rule):
    terms = academic_results(cursor, source["student_id"], rule["curriculum_id"])["terms"]
    terms = [term for term in terms if term["id"] == source["id"] or
             (term["semester"] < rule["source_term"] and term["academic_year"] <= source["academic_year"]) or
             (term["semester"] == rule["source_term"] and term["academic_year"] < source["academic_year"])]
    current = next((term for term in terms if term["id"] == source["id"]), None)
    subjects = [dict(subject, enrolment_id=term["id"]) for term in terms for subject in term["subjects"]]
    passed = {item["id"]: item for item in subjects if item["standing"] == "passed"}
    credits = sum((Decimal(item["result"]["result_data"]["earned_credits"]) for item in passed.values()), Decimal(0))
    backlogs = {}
    for item in subjects:
        if item["id"] not in passed and item["standing"] in ("backlog", "absent"):
            backlogs.setdefault(item["id"], {
                "subject_id": item["id"], "code": item["code"], "original_enrolment_id": item["enrolment_id"],
            })
    missing = set(rule["rules"]["mandatory_passes"]) - passed.keys()
    pending = not current or not current["subjects"] or any(
        item["standing"] == "pending" and item["id"] not in passed
        for item in subjects
    )
    if pending:
        decision, explanation = "hold", "Subject registration or published results are pending."
    elif not rule["target_term"] and backlogs:
        decision, explanation = "hold", "Clear outstanding subjects before programme completion."
    elif credits < Decimal(rule["rules"]["minimum_credits"]) or len(backlogs) > rule["rules"]["max_backlogs"] or missing:
        decision, explanation = "repeat", "Credit, backlog, or mandatory pass rules are unmet."
    elif not rule["target_term"]:
        decision, explanation = "complete", "The final term and progression requirements are complete."
    else:
        decision, explanation = "advance", "Eligible with backlogs." if backlogs else "Eligible to advance."
    return {"source_enrolment_id": source["id"], "student_id": source["student_id"], "student_name": source["student_name"],
            "section": source["section"], "university_number": source["university_number"], "earned_credits": str(credits),
            "backlogs": list(backlogs.values()), "pending": pending, "missing_passes": sorted(missing),
            "suggested": decision, "explanation": explanation}


SOURCE_SQL = """SELECT e.*, st.Stud_Name AS student_name,st.Section AS section
    FROM college_enrolments e JOIN studfulldetails st ON CAST(st.Stud_ID AS BINARY)=CAST(e.student_id AS BINARY)
    LEFT JOIN college_promotion_outcomes o ON o.source_enrolment_id=e.id
    WHERE e.curriculum_id=%s AND e.academic_year=%s AND e.semester=%s AND COALESCE(st.Deactive,0)=0
      AND o.source_enrolment_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM college_enrolments newer WHERE newer.student_id=e.student_id
        AND newer.curriculum_id=e.curriculum_id AND (newer.semester>e.semester
          OR (newer.semester=e.semester AND newer.academic_year>e.academic_year)))"""


def candidates(cursor, cohort, rule, source_ids=()):
    scope = " AND (%s='' OR CAST(st.Section AS BINARY)=CAST(%s AS BINARY))"
    if source_ids:
        scope += " AND e.id IN (" + ",".join(["%s"] * len(source_ids)) + ")"
    cursor.execute(SOURCE_SQL + scope + " ORDER BY e.student_id LIMIT 501",
                   (rule["curriculum_id"], cohort.source_year, rule["source_term"], cohort.section, cohort.section, *source_ids))
    roster = cursor.fetchall()
    if len(roster) > 500:
        raise HTTPException(422, "Select a section to preview up to 500 students.")
    return [candidate(cursor, row, rule) for row in roster]


@router.post("/preview")
def preview_batch(data: Cohort, user: dict = Depends(admin)):
    with workspace(promotion=True) as cursor:
        rule = get_rule(cursor, data.rule_id)
        validate_years(cursor, data, rule)
        return {"rows": candidates(cursor, data, rule)}


def validated_decision(row, decision, reason, rule, source_year, target_year):
    if decision != row["suggested"] and not reason:
        raise HTTPException(422, f"{row['student_id']}: an override needs a reason.")
    if decision == "advance" and (row["pending"] or not rule["target_term"]):
        raise HTTPException(422, f"{row['student_id']}: advancement requires published results and a destination term.")
    if decision == "complete" and row["suggested"] != "complete":
        raise HTTPException(422, f"{row['student_id']}: programme completion requirements are unmet.")
    if decision == "repeat" and source_year == target_year:
        raise HTTPException(422, f"{row['student_id']}: a repeat enrolment needs a later academic year. Use Hold for this run.")
    if decision == "discontinue" and not reason:
        raise HTTPException(422, f"{row['student_id']}: record a reason for discontinuation.")


@router.post("/batches", status_code=201)
def submit_batch(data: Batch, user: dict = Depends(admin)):
    with workspace(write=True, promotion=True) as cursor:
        rule = get_rule(cursor, data.rule_id)
        validate_years(cursor, data, rule)
        source_ids = tuple(item.source_enrolment_id for item in data.decisions)
        by_id = {row["source_enrolment_id"]: row for row in candidates(cursor, data, rule, source_ids)}
        seen = set()
        decisions = []
        for item in data.decisions:
            row = by_id.get(item.source_enrolment_id)
            if row is None or item.source_enrolment_id in seen:
                raise HTTPException(409, "The cohort changed. Preview it again before submitting.")
            seen.add(item.source_enrolment_id)
            reason = item.reason.strip()
            validated_decision(row, item.decision, reason, rule, data.source_year, data.target_year)
            decisions.append({**row, "decision": item.decision, "reason": reason})
        return insert(cursor, """INSERT INTO college_promotion_batches
            (rule_id, source_year, target_year, status, decisions, created_by)
            VALUES (%s,%s,%s,'submitted',%s,%s)""",
            (data.rule_id, data.source_year, data.target_year, dumps(decisions), user["username"]))


def read_batch(cursor, batch_id):
    cursor.execute("SELECT * FROM college_promotion_batches WHERE id=%s", (batch_id,))
    batch = cursor.fetchone()
    if not batch:
        raise HTTPException(404, "Promotion batch not found.")
    return {**batch, "decisions": json_object(batch["decisions"])}


def check_batch_access(cursor, batch, user):
    rule = get_rule(cursor, batch["rule_id"])
    if rule["curriculum_id"] not in {row["id"] for row in permitted_curricula(cursor, user)}:
        raise HTTPException(403, "This batch is outside your assigned department.")
    return rule


@router.get("/batches/{batch_id}")
def batch_details(batch_id: int, user: dict = Depends(get_current_user)):
    with workspace(promotion=True, oversight=user["role"] != "admin") as cursor:
        batch = read_batch(cursor, batch_id)
        rule = check_batch_access(cursor, batch, user)
        return {"batch": batch, "rule": rule}


@router.post("/batches/{batch_id}/review")
def review_batch(batch_id: int, user: dict = Depends(get_current_user)):
    with workspace(write=True, promotion=True, oversight=user["role"] != "admin") as cursor:
        batch = read_batch(cursor, batch_id)
        check_batch_access(cursor, batch, user)
        if batch["status"] != "submitted":
            raise HTTPException(409, "Only submitted batches can be reviewed.")
        cursor.execute("""UPDATE college_promotion_batches SET status='reviewed', reviewed_by=%s,
            reviewed_at=CURRENT_TIMESTAMP WHERE id=%s""", (user["username"], batch_id))
        return {"status": "reviewed"}


@router.post("/batches/{batch_id}/apply")
def apply_batch(batch_id: int, user: dict = Depends(admin)):
    with workspace(write=True, promotion=True) as cursor:
        batch = read_batch(cursor, batch_id)
        if batch["status"] != "reviewed":
            raise HTTPException(409, "The batch must be reviewed and can be applied only once.")
        rule = get_rule(cursor, batch["rule_id"])
        validate_years(cursor, Cohort(rule_id=rule["id"], source_year=batch["source_year"], target_year=batch["target_year"]), rule)
        result = {"advanced": 0, "repeated": 0, "held": 0, "discontinued": 0, "completed": 0}
        counts = dict(advance="advanced", repeat="repeated", hold="held", discontinue="discontinued", complete="completed")
        for row in batch["decisions"]:
            decision = row["decision"]
            result[counts[decision]] += 1
            if decision == "hold":
                continue
            cursor.execute(SOURCE_SQL + " AND e.id=%s",
                           (rule["curriculum_id"], batch["source_year"], rule["source_term"], row["source_enrolment_id"]))
            source = cursor.fetchone()
            if not source:
                raise HTTPException(409, f"{row['student_id']}: source enrolment changed. Create a fresh preview.")
            current = candidate(cursor, source, rule)
            if any(row[key] != current[key] for key in ("earned_credits", "backlogs", "pending", "missing_passes", "suggested", "section", "university_number")):
                raise HTTPException(409, f"{row['student_id']}: academic evidence or placement changed. Create a fresh preview.")
            validated_decision(current, decision, row["reason"], rule, batch["source_year"], batch["target_year"])
            target = None
            if decision in ("advance", "repeat"):
                term = rule["target_term"] if decision == "advance" else rule["source_term"]
                target = save_enrolment(cursor, Enrolment(
                    student_id=source["student_id"], curriculum_id=rule["curriculum_id"],
                    academic_year=batch["target_year"], semester=term, entry_type="continuing",
                    university_number=source["university_number"],
                ))["id"]
                cursor.execute("""INSERT INTO college_promotion_registration
                    (enrolment_id, source_enrolment_id, rule_id, status, elective_ids)
                    VALUES (%s,%s,%s,'open','[]')""", (target, source["id"], rule["id"]))
            cursor.execute("""INSERT INTO college_promotion_outcomes
                (source_enrolment_id,batch_id,target_enrolment_id,decision,reason) VALUES (%s,%s,%s,%s,%s)""",
                (source["id"], batch_id, target, decision, row["reason"]))
        cursor.execute("""UPDATE college_promotion_batches SET status='applied', applied_by=%s,
            applied_at=CURRENT_TIMESTAMP WHERE id=%s""", (user["username"], batch_id))
        return result

def registration_scope(cursor, user):
    if user["role"] == "admin":
        return None
    if user["role"] != "college_student":
        raise HTTPException(403, "Use a college student or academic administrator account.")
    cursor.execute("SELECT scope FROM college_portal_access WHERE user_id=%s AND role='college_student'", (user["id"],))
    access = cursor.fetchone()
    if not access:
        raise HTTPException(403, "Ask your college administrator to assign your portal access.")
    return access["scope"]


REGISTRATION_SQL = """SELECT p.*, e.student_id,e.academic_year,e.semester,e.curriculum_id,
    st.Stud_Name AS student_name,c.programme,c.department,c.batch,c.regulation,c.term_type
    FROM college_promotion_registration p JOIN college_enrolments e ON e.id=p.enrolment_id
    JOIN college_curricula c ON c.id=e.curriculum_id
    LEFT JOIN studfulldetails st ON CAST(st.Stud_ID AS BINARY)=CAST(e.student_id AS BINARY)"""


def registration_context(cursor, enrolment_id, user):
    student_id = registration_scope(cursor, user)
    cursor.execute(REGISTRATION_SQL + " WHERE p.enrolment_id=%s AND (%s IS NULL OR CAST(e.student_id AS BINARY)=CAST(%s AS BINARY))",
                   (enrolment_id, student_id, student_id))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Term registration not found.")
    return row


@router.get("/registration")
def registration_list(search: str = "", user: dict = Depends(get_current_user)):
    with workspace(promotion=True) as cursor:
        cashier = user["role"] == "cashier"
        student_id = None if cashier else registration_scope(cursor, user)
        cursor.execute(REGISTRATION_SQL + """ WHERE (%s IS NULL OR CAST(e.student_id AS BINARY)=CAST(%s AS BINARY))
            AND (%s=0 OR p.status='approved')
            AND (%s='' OR LOCATE(%s, CONCAT_WS(' ',e.student_id,st.Stud_Name,c.department,c.programme,e.academic_year))>0)
            ORDER BY (p.status='approved'), e.academic_year DESC,e.semester DESC, e.student_id LIMIT 500""",
            (student_id, student_id, cashier, search, search))
        rows = cursor.fetchall()
        if cashier:
            fields = ("student_id", "student_name", "department", "programme", "regulation", "academic_year", "semester", "status")
            rows = [{key: row[key] for key in fields} for row in rows]
        return {"rows": rows, "admin": user["role"] == "admin", "cashier": cashier}


def registration_evidence(cursor, row):
    rule = get_rule(cursor, row["rule_id"])
    if row["semester"] == rule["source_term"]:
        cursor.execute("""SELECT COALESCE(SUM(s.credits),0) AS credits FROM college_registrations r
            JOIN college_subjects s ON s.id=r.subject_id WHERE r.enrolment_id=%s""", (row["source_enrolment_id"],))
        credits = str(cursor.fetchone()["credits"])
        rule["rules"].update(min_registration_credits=credits, max_registration_credits=credits)
    terms = academic_results(cursor, row["student_id"], row["curriculum_id"])["terms"]
    passed = {subject["id"]: subject["code"] for term in terms if term["semester"] < row["semester"]
              for subject in term["subjects"] if subject["standing"] == "passed"}
    all_passes = {subject["id"] for term in terms for subject in term["subjects"] if subject["standing"] == "passed"}
    cursor.execute("""SELECT id,code,title,credits,elective_group,subject_category,prerequisite_code,component
        FROM college_subjects WHERE curriculum_id=%s AND semester=%s ORDER BY code""",
        (row["curriculum_id"], row["semester"]))
    codes = {code.casefold() for code in passed.values()}
    subjects = [{**subject, "elective": subject["subject_category"] == "elective" or bool(subject["elective_group"]),
                 "prerequisite_met": not subject["prerequisite_code"] or subject["prerequisite_code"].casefold() in codes}
                for subject in cursor.fetchall()]
    cursor.execute("""SELECT b.id,b.subject_id,b.name FROM college_lab_batches b JOIN college_subjects s ON s.id=b.subject_id
        WHERE b.academic_year=%s AND s.curriculum_id=%s AND s.semester=%s ORDER BY b.name""",
        (row["academic_year"], row["curriculum_id"], row["semester"]))
    labs = cursor.fetchall()
    cursor.execute("""SELECT b.decisions FROM college_promotion_outcomes o JOIN college_promotion_batches b ON b.id=o.batch_id
        WHERE o.source_enrolment_id=%s""", (row["source_enrolment_id"],))
    origin = cursor.fetchone()
    snapshot = json_object(origin["decisions"]) if origin else []
    source = next((item for item in snapshot if item["source_enrolment_id"] == row["source_enrolment_id"]), {})
    backlogs = [subject for subject in source.get("backlogs", []) if subject["subject_id"] not in all_passes]
    return rule, subjects, labs, backlogs


def choices_for(row):
    saved = json_object(row["elective_ids"])
    return RegistrationChoices.model_validate(saved if isinstance(saved, dict) else {"elective_ids": saved})


@router.get("/registration/{enrolment_id:int}")
def registration_details(enrolment_id: int, user: dict = Depends(get_current_user)):
    with workspace(promotion=True) as cursor:
        row = registration_context(cursor, enrolment_id, user)
        rule, subjects, labs, backlogs = registration_evidence(cursor, row)
        return {"registration": row, "subjects": subjects, "lab_batches": labs, "choices": choices_for(row),
                "minimum_credits": rule["rules"]["min_registration_credits"], "maximum_credits": rule["rules"]["max_registration_credits"],
                "backlogs": backlogs, "admin": user["role"] == "admin"}


def validate_choices(data, rule, subjects, labs, approve=False):
    electives = {row["id"]: row for row in subjects if row["elective"]}
    if len(set(data.elective_ids)) != len(data.elective_ids) or not set(data.elective_ids) <= electives.keys():
        raise HTTPException(422, "Select eligible elective subjects from this term.")
    selected = [row for row in subjects if not row["elective"] or row["id"] in data.elective_ids]
    groups = [str(row["elective_group"]).casefold() for row in selected if row["elective_group"]]
    if len(groups) != len(set(groups)):
        raise HTTPException(422, "Select only one subject from each elective group.")
    blocked = [row["code"] for row in selected if not row["prerequisite_met"]]
    if blocked:
        raise HTTPException(422, "Complete the prerequisites for " + ", ".join(blocked) + ".")
    credits = sum((Decimal(str(row["credits"])) for row in selected), Decimal(0))
    if not selected or not Decimal(rule["rules"]["min_registration_credits"]) <= credits <= Decimal(rule["rules"]["max_registration_credits"]):
        raise HTTPException(422, "The selected subjects must meet the configured registration credit range.")
    valid_labs = {(row["subject_id"], row["id"]) for row in labs}
    selected_ids = {row["id"] for row in selected}
    if not data.lab_batches.keys() <= selected_ids or not set(data.lab_batches.items()) <= valid_labs:
        raise HTTPException(422, "Each lab batch must match a selected subject and this academic year.")
    if approve and (selected_ids & {row["subject_id"] for row in labs}) - data.lab_batches.keys():
        raise HTTPException(422, "Assign a lab batch for every selected subject with configured lab batches.")
    return selected


@router.put("/registration/{enrolment_id:int}/choices")
def save_choices(enrolment_id: int, data: RegistrationChoices, user: dict = Depends(get_current_user)):
    with workspace(write=True, promotion=True) as cursor:
        row = registration_context(cursor, enrolment_id, user)
        if row["status"] == "approved":
            raise HTTPException(409, "This term registration is already approved.")
        rule, subjects, labs, _ = registration_evidence(cursor, row)
        selected = validate_choices(data, rule, subjects, labs)
        if user["role"] == "college_student":
            saved_labs = choices_for(row).lab_batches
            if any(saved_labs.get(subject) != batch for subject, batch in data.lab_batches.items()):
                raise HTTPException(403, "Lab batches are assigned by the academic office.")
            selected_ids = {subject["id"] for subject in selected}
            data.lab_batches = {subject: batch for subject, batch in saved_labs.items() if subject in selected_ids}
        cursor.execute("UPDATE college_promotion_registration SET elective_ids=%s,status='submitted' WHERE enrolment_id=%s",
                       (data.model_dump_json(), enrolment_id))
        return {"status": "submitted"}


@router.post("/registration/{enrolment_id:int}/approve")
def approve_registration(enrolment_id: int, user: dict = Depends(admin)):
    with workspace(write=True, promotion=True) as cursor:
        row = registration_context(cursor, enrolment_id, user)
        if row["status"] == "approved":
            raise HTTPException(409, "This term registration is already approved.")
        rule, subjects, labs, _ = registration_evidence(cursor, row)
        choices = choices_for(row)
        selected = validate_choices(choices, rule, subjects, labs, approve=True)
        cursor.executemany("""INSERT INTO college_registrations
            (enrolment_id,subject_id,lab_batch_id,prerequisite_verified_by) VALUES (%s,%s,%s,%s)""",
            [(enrolment_id, subject["id"], choices.lab_batches.get(subject["id"]),
              user["username"] if subject["prerequisite_code"] else None) for subject in selected])
        cursor.execute("""UPDATE college_promotion_registration SET status='approved',
            approved_by=%s,approved_at=CURRENT_TIMESTAMP WHERE enrolment_id=%s""", (user["username"], enrolment_id))
        return {"status": "approved", "registered": len(selected)}
