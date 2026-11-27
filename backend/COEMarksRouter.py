"""College COE marks intake, reconciliation and approval by paper."""
import json
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field

from AuthRouter import get_current_user
from COERouter import audit
from CollegeAcademicsRouter import AcademicInput, AssessmentRules, MarksEntry, assess_marks, json_object, save_result, workspace

router = APIRouter(prefix="/api/coe/marks", tags=["COE marks"])
TABLES = ("coe_marks_batches", "coe_marks_rows")
ENTRY_ROLES = ("coe", "coe_operator", "coe_faculty_marks")
HOLD_STATUSES = {"withheld", "malpractice"}
Code = Annotated[str, Field(max_length=24)]
Score = Annotated[Decimal, Field(ge=0, le=10000, decimal_places=2)]


def ensure_tables(conn):
    with conn.cursor() as cursor:
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_marks_batches (
            offering_id BIGINT PRIMARY KEY, state VARCHAR(16) NOT NULL, revision INT NOT NULL,
            evaluation_component VARCHAR(24), rules JSON, snapshot JSON, note VARCHAR(255) NOT NULL DEFAULT '',
            submitted_by INT, reviewed_by INT, reviewed_name VARCHAR(50), approved_by INT,
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_marks_rows (
            offering_id BIGINT NOT NULL, attempt_id BIGINT NOT NULL, marks JSON NOT NULL,
            absent BOOLEAN NOT NULL DEFAULT FALSE, resolution VARCHAR(12), entered_by INT NOT NULL,
            PRIMARY KEY (offering_id, attempt_id),
            FOREIGN KEY (offering_id) REFERENCES coe_marks_batches(offering_id),
            FOREIGN KEY (attempt_id) REFERENCES college_exam_attempts(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
    conn.commit()


class Setup(AcademicInput):
    revision: int = Field(ge=0)
    evaluation_component: Code | None = None


class MarkRow(AcademicInput):
    attempt_id: int = Field(gt=0)
    marks: dict[Code, Score] = Field(default_factory=dict, max_length=20)
    absent: bool = False
    resolution: Literal["direct", "evaluation"] | None = None


class MarkBatch(AcademicInput):
    revision: int = Field(ge=1)
    rows: list[MarkRow] = Field(min_length=1, max_length=100)


class Workflow(AcademicInput):
    revision: int = Field(ge=1)
    action: Literal["submit", "review", "approve", "reopen", "transfer"]
    note: str = Field(default="", max_length=255)


def check_access(cursor, offering_id, user):
    if user["role"] != "coe":
        cursor.execute("""SELECT 1 FROM coe_paper_duties WHERE offering_id=%s AND user_id=%s AND role=%s""",
                       (offering_id, user["id"], user["role"]))
        if not cursor.fetchone():
            raise HTTPException(404, "Paper not found.")
    cursor.execute("""SELECT o.id, o.name, o.academic_year, o.assessment_rules, s.code, s.title, s.credits
        FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id WHERE o.id=%s
        AND (o.exam_authority IS NULL OR o.exam_authority='autonomous')""", (offering_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Paper not found.")
    row["assessment_rules"] = json_object(row["assessment_rules"])
    return row


def batch_for(cursor, offering_id):
    cursor.execute("SELECT * FROM coe_marks_batches WHERE offering_id=%s", (offering_id,))
    return cursor.fetchone()


def marks_workspace(write=False, release=False):
    return workspace(write=write, coe=True, coe_scans=True, coe_evaluation=True, coe_marks=True,
                     coe_release=release)


def roster(cursor, offering_id, page=None, student=""):
    sql = """SELECT a.id AS attempt_id, en.student_id, st.Stud_Name AS student_name, st.Section AS section,
        d.marks, d.absent, d.resolution, d.entered_by,
        ev.total AS evaluation_total, ev.script_id, ev.paper_setup, ex.status AS exception
        FROM college_exam_attempts a JOIN college_enrolments en ON en.id=a.enrolment_id
        LEFT JOIN studfulldetails st ON CAST(CONVERT(st.Stud_ID USING utf8mb4) AS BINARY)=CAST(en.student_id AS BINARY)
        LEFT JOIN coe_marks_rows d ON d.attempt_id=a.id AND d.offering_id=a.offering_id
        LEFT JOIN coe_scan_exceptions ex ON ex.attempt_id=a.id AND ex.offering_id=a.offering_id
        LEFT JOIN coe_scripts scan ON scan.attempt_id=a.id AND scan.offering_id=a.offering_id AND scan.withdrawn=0
        LEFT JOIN coe_scan_batches scans ON scans.id=scan.batch_id AND scans.status='approved'
        LEFT JOIN coe_evaluations ev ON ev.script_id=scan.id AND ev.state='approved' AND scans.id IS NOT NULL
        WHERE a.offering_id=%s"""
    params = [offering_id]
    if student:
        sql += " AND (LOCATE(LOWER(%s), LOWER(en.student_id)) > 0 OR LOCATE(LOWER(%s), LOWER(st.Stud_Name)) > 0)"
        params.extend((student, student))
    sql += " ORDER BY a.id"
    if page is not None:
        sql += " LIMIT 51 OFFSET %s"
        params.append((page - 1) * 50)
    cursor.execute(sql, tuple(params))
    return cursor.fetchall()


def reconcile(row, rules, evaluation_component):
    marks = json_object(row["marks"])
    evaluated = row["evaluation_total"]
    if row["exception"] in HOLD_STATUSES:
        return {"status": row["exception"], "marks": {}, "source": "hold"}
    if row["exception"] == "missing":
        raise HTTPException(422, "Resolve the missing script first.")
    if row["absent"] or row["exception"] == "absent":
        if marks or evaluated is not None:
            raise HTTPException(422, "An absence conflicts with recorded marks.")
        return {"status": "absent", "marks": {}, "source": "absence"}
    if evaluated is not None:
        if not evaluation_component:
            raise HTTPException(422, "Map the approved evaluation to an assessment component.")
        limits = {component.code: component.maximum for component in rules.components}
        setup = json_object(row["paper_setup"])
        if limits.get(evaluation_component) != Decimal(setup["maximum"]):
            raise HTTPException(422, "Evaluation and assessment maximum marks must match.")
        if evaluation_component in marks and not row["resolution"]:
            raise HTTPException(422, "Choose between direct and evaluation marks for the overlapping component.")
        if evaluation_component not in marks or row["resolution"] != "direct":
            marks[evaluation_component] = str(evaluated)
            source = "evaluation"
        else:
            source = "direct"
    else:
        source = "direct"
    decimals = {code: Decimal(value) for code, value in marks.items()}
    assess_marks(rules, decimals, 0)
    return {"status": "graded", "marks": marks, "source": source,
            "script_id": row["script_id"] if source == "evaluation" else None}


def verified_revision(batch, revision):
    if not batch or batch["revision"] != revision:
        raise HTTPException(409, "This marks batch changed. Reload it and try again.")


@router.get("/papers")
def assigned_papers(user: dict = Depends(get_current_user)):
    if user["role"] not in (*ENTRY_ROLES, "coe_reviewer"):
        raise HTTPException(403, "Marks access required.")
    with marks_workspace() as cursor:
        cursor.execute("""SELECT o.id, o.name, o.academic_year, s.code, s.title
            FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id
            WHERE %s='coe' OR EXISTS (SELECT 1 FROM coe_paper_duties d
                WHERE d.offering_id=o.id AND d.user_id=%s AND d.role=%s)
            ORDER BY o.academic_year DESC,o.name,s.code""", (user["role"], user["id"], user["role"]))
        return cursor.fetchall()


@router.get("/papers/{offering_id}")
def marks_detail(offering_id: int, page: int = Query(1, ge=1), student: str = Query("", max_length=100),
                 user: dict = Depends(get_current_user)):
    if user["role"] not in (*ENTRY_ROLES, "coe_reviewer"):
        raise HTTPException(403, "Marks access required.")
    with marks_workspace() as cursor:
        paper = check_access(cursor, offering_id, user)
        batch = batch_for(cursor, offering_id)
        state = batch["state"] if batch else "not_started"
        if user["role"] == "coe_reviewer" and state not in ("submitted", "reviewed", "approved", "transferred", "published"):
            return {"state": state, "rows": [], "next": False, "components": []}
        rows = roster(cursor, offering_id, page, student.strip())
        frozen = json_object(batch["snapshot"]) if batch and batch["snapshot"] else {}
        rules = paper["assessment_rules"] if state in ("not_started", "draft") else json_object(batch["rules"])
        result = []
        for row in rows[:50]:
            item = {key: row[key] for key in ("attempt_id", "student_id", "student_name", "section", "exception", "evaluation_total", "absent", "resolution")}
            item["marks"] = json_object(row["marks"])
            item["final"] = frozen.get(str(row["attempt_id"]))
            result.append(item)
        return {"state": state, "revision": batch["revision"] if batch else 0,
                "note": batch["note"] if batch else "", "evaluation_component": batch["evaluation_component"] if batch else None,
                "rows": result, "next": len(rows) > 50, "components": rules.get("components", []),
                "assessment_rules": rules if user["role"] == "coe" else None}


@router.put("/papers/{offering_id}/setup")
def setup_batch(offering_id: int, payload: Setup, user: dict = Depends(get_current_user)):
    if user["role"] != "coe":
        raise HTTPException(403, "Controller access required.")
    with marks_workspace(write=True) as cursor:
        paper = check_access(cursor, offering_id, user)
        batch = batch_for(cursor, offering_id)
        if batch:
            verified_revision(batch, payload.revision)
            if batch["state"] != "draft":
                raise HTTPException(409, "Reopen the batch before changing its setup.")
        elif payload.revision != 0:
            raise HTTPException(409, "Reload marks setup.")
        if not paper["assessment_rules"]:
            raise HTTPException(409, "Configure the paper's assessment rules in College Academics first.")
        if payload.evaluation_component and payload.evaluation_component not in {
            item["code"] for item in paper["assessment_rules"]["components"]
        }:
            raise HTTPException(422, "Choose a configured assessment component.")
        revision = payload.revision + 1
        cursor.execute("""INSERT INTO coe_marks_batches (offering_id,state,revision,evaluation_component)
            VALUES (%s,'draft',%s,%s) ON DUPLICATE KEY UPDATE revision=%s,evaluation_component=%s""",
                       (offering_id, revision, payload.evaluation_component, revision, payload.evaluation_component))
        audit(cursor, offering_id, user, "Marks batch configured", {"revision": revision, "component": payload.evaluation_component})
        return {"state": "draft", "revision": revision}


@router.put("/papers/{offering_id}/entries")
def enter_marks(offering_id: int, payload: MarkBatch, user: dict = Depends(get_current_user)):
    if user["role"] not in ENTRY_ROLES:
        raise HTTPException(403, "Marks entry access required.")
    with marks_workspace(write=True) as cursor:
        paper = check_access(cursor, offering_id, user)
        batch = batch_for(cursor, offering_id)
        verified_revision(batch, payload.revision)
        if batch["state"] != "draft":
            raise HTTPException(409, "This marks batch is locked.")
        limits = {component["code"]: Decimal(component["maximum"]) for component in paper["assessment_rules"]["components"]}
        ids = tuple(row.attempt_id for row in payload.rows)
        if len(set(ids)) != len(ids):
            raise HTTPException(422, "A student attempt appears twice.")
        for row in payload.rows:
            cursor.execute("SELECT 1 FROM college_exam_attempts WHERE id=%s AND offering_id=%s", (row.attempt_id, offering_id))
            if not cursor.fetchone():
                raise HTTPException(422, "Choose attempts registered for this paper.")
            if row.absent and row.marks:
                raise HTTPException(422, "An absent student cannot have direct marks.")
            if any(code not in limits or score > limits[code] for code, score in row.marks.items()):
                raise HTTPException(422, f"Invalid component marks for attempt {row.attempt_id}.")
            stored = json.dumps({code: str(score) for code, score in row.marks.items()})
            cursor.execute("""INSERT INTO coe_marks_rows (offering_id,attempt_id,marks,absent,resolution,entered_by)
                VALUES (%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE marks=%s,absent=%s,resolution=%s,entered_by=%s""",
                           (offering_id, row.attempt_id, stored, row.absent, row.resolution, user["id"],
                            stored, row.absent, row.resolution, user["id"]))
        cursor.execute("UPDATE coe_marks_batches SET revision=revision+1 WHERE offering_id=%s", (offering_id,))
        audit(cursor, offering_id, user, "Direct marks saved", {
            "attempt_ids": ids, "revision": payload.revision + 1,
            "rows": [row.model_dump(mode="json") for row in payload.rows],
        })
        return {"revision": payload.revision + 1}


def submit_snapshot(cursor, paper, batch):
    result = {}
    if not paper["assessment_rules"]:
        raise HTTPException(409, "Configure assessment rules before submitting.")
    rules = AssessmentRules.model_validate(paper["assessment_rules"])
    if batch["evaluation_component"]:
        from COEEvaluationOps import paper_closeout

        pending = [item for item in paper_closeout(cursor, paper["id"]) if item["count"]]
        if pending:
            details = "; ".join(f'{item["label"]}: {item["count"]}' for item in pending)
            raise HTTPException(409, "Complete the evaluation closeout before handing off marks. " + details)
    rows = roster(cursor, paper["id"])
    if not rows:
        raise HTTPException(422, "No students are registered for this paper.")
    issues = []
    for row in rows:
        try:
            result[str(row["attempt_id"])] = reconcile(row, rules, batch["evaluation_component"])
        except HTTPException as error:
            issues.append(f'{row["student_id"]}: {error.detail}')
            if len(issues) == 10:
                break
    if issues:
        raise HTTPException(422, " ".join(issues))
    if all(item["status"] in HOLD_STATUSES for item in result.values()):
        raise HTTPException(422, "Resolve at least one hold before publishing this paper.")
    return rules.model_dump(mode="json"), result


def ensure_current_snapshot(cursor, paper, batch):
    snapshot = json_object(batch["snapshot"])
    approved = {attempt: {key: value for key, value in result.items() if key != "result_version_id"}
                for attempt, result in snapshot.items()}
    try:
        rules, current = submit_snapshot(cursor, paper, batch)
    except HTTPException as exc:
        raise HTTPException(409, "The roster or marks sources changed. Reopen and reapprove this batch.") from exc
    if rules != json_object(batch["rules"]) or current != approved:
        raise HTTPException(409, "The roster, assessment rules, or marks sources changed. Reopen and reapprove this batch.")
    return snapshot


def transfer_to_college(cursor, paper, batch, user):
    snapshot = ensure_current_snapshot(cursor, paper, batch)
    for attempt_id, result in snapshot.items():
        if result["status"] in HOLD_STATUSES:
            continue
        cursor.execute("""SELECT status FROM college_exam_result_versions WHERE attempt_id=%s ORDER BY revision DESC LIMIT 1""",
                       (int(attempt_id),))
        existing = cursor.fetchone()
        if existing and existing["status"] != "published":
            raise HTTPException(409, "Resolve existing unpublished marks in the college workspace before transferring.")
        reference = f'COE:{paper["id"]}:{result["source"]}'
        if result.get("script_id"):
            reference += f':{result["script_id"]}'
        version = save_result(cursor, int(attempt_id), MarksEntry(
            marks=result["marks"], result_status=result["status"], source_reference=reference,
            revision_reason=batch["note"] or "COE marks approval",
        ), user)
        cursor.execute("""UPDATE college_exam_result_versions SET status='approved', reviewed_by=%s, approved_by=%s
            WHERE id=%s""", (batch["reviewed_name"], user["username"], version["id"]))
        result["result_version_id"] = version["id"]
    cursor.execute("UPDATE coe_marks_batches SET snapshot=%s WHERE offering_id=%s", (json.dumps(snapshot), paper["id"]))


@router.post("/papers/{offering_id}/transition")
def transition(offering_id: int, payload: Workflow, user: dict = Depends(get_current_user)):
    allowed = {
        "submit": ENTRY_ROLES, "review": ("coe_reviewer",),
        "approve": ("coe",), "reopen": ("coe", "coe_reviewer"), "transfer": ("coe",),
    }
    if user["role"] not in allowed[payload.action]:
        raise HTTPException(403, "This role cannot perform that action.")
    with marks_workspace(write=True) as cursor:
        paper = check_access(cursor, offering_id, user)
        batch = batch_for(cursor, offering_id)
        if (batch and batch["state"] == "transferred" and payload.action == "transfer"
                and payload.revision in (batch["revision"], batch["revision"] - 1)):
            return {"state": "transferred", "revision": batch["revision"]}
        verified_revision(batch, payload.revision)
        before = batch["state"]
        action = payload.action
        states = {"submit": ("draft", "submitted"), "review": ("submitted", "reviewed"),
                  "approve": ("reviewed", "approved"), "transfer": ("approved", "transferred")}
        if action == "reopen":
            if (before not in ("submitted", "reviewed", "approved", "transferred", "published") or not payload.note
                    or (user["role"] == "coe_reviewer" and before != "submitted")):
                raise HTTPException(409, "A reason and an eligible locked batch are required to reopen.")
            after = "draft"
            if before == "transferred":
                for attempt_id, result in json_object(batch["snapshot"]).items():
                    if result["status"] in HOLD_STATUSES:
                        continue
                    version_id = result.get("result_version_id")
                    cursor.execute("""DELETE FROM college_exam_result_versions
                        WHERE id=%s AND attempt_id=%s AND status='approved' AND source_reference LIKE %s""",
                                   (version_id, int(attempt_id), f"COE:{offering_id}:%"))
                    if cursor.rowcount != 1:
                        raise HTTPException(409, "A transferred result has changed. The batch could not be reopened.")
            cursor.execute("""UPDATE coe_marks_batches SET rules=NULL, snapshot=NULL, submitted_by=NULL,
                reviewed_by=NULL, reviewed_name=NULL, approved_by=NULL WHERE offering_id=%s""", (offering_id,))
        else:
            required, after = states[action]
            if before != required:
                raise HTTPException(409, "This action is unavailable for the current batch.")
        if action == "submit":
            rules, snapshot = submit_snapshot(cursor, paper, batch)
            cursor.execute("UPDATE coe_marks_batches SET rules=%s,snapshot=%s,submitted_by=%s WHERE offering_id=%s",
                           (json.dumps(rules), json.dumps(snapshot), user["id"], offering_id))
        elif action == "review":
            ensure_current_snapshot(cursor, paper, batch)
            cursor.execute("SELECT 1 FROM coe_marks_rows WHERE offering_id=%s AND entered_by=%s LIMIT 1", (offering_id, user["id"]))
            if cursor.fetchone() or batch["submitted_by"] == user["id"]:
                raise HTTPException(403, "You cannot review a batch you entered or submitted.")
            cursor.execute("UPDATE coe_marks_batches SET reviewed_by=%s,reviewed_name=%s WHERE offering_id=%s",
                           (user["id"], user["username"], offering_id))
        elif action == "approve":
            ensure_current_snapshot(cursor, paper, batch)
            if user["id"] == batch["reviewed_by"]:
                raise HTTPException(403, "A different account must give final approval.")
            cursor.execute("UPDATE coe_marks_batches SET approved_by=%s WHERE offering_id=%s", (user["id"], offering_id))
        elif action == "transfer":
            transfer_to_college(cursor, paper, batch, user)
        note = payload.note or batch["note"]
        cursor.execute("UPDATE coe_marks_batches SET state=%s,revision=revision+1,note=%s WHERE offering_id=%s", (after, note, offering_id))
        detail = {"revision": payload.revision + 1, "note": payload.note}
        if action == "reopen" and batch["snapshot"]:
            detail["previous_snapshot"] = json_object(batch["snapshot"])
        audit(cursor, offering_id, user, "Marks batch " + after, detail)
        return {"state": after, "revision": payload.revision + 1}
