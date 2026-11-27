"""Manual scoring and review for approved, assigned college answer scripts."""
import json
import os
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field, StringConstraints

import database
from COERouter import audit, check_offering
from COEScansRouter import FACULTY_SCOPE, decrypt_document, document_content, eligible_evaluator, notify_faculty, pdf_response, record_document_access, require_controller, require_evaluator
from AuthRouter import get_current_user
from CollegeAcademicsRouter import AcademicInput, json_object, workspace

router = APIRouter(prefix="/api/coe", tags=["COE manual evaluation"])
TABLE = "coe_evaluations"
ISSUE_TABLE = "coe_scan_issues"
AI_TABLE = "coe_ai_evaluations"
MAX_SCORE = 10000
Mark = Annotated[Decimal, Field(ge=0, le=MAX_SCORE, decimal_places=2)]


def ai_review_routing(confidence):
    """Return the persisted review state and threshold decision for an AI result."""
    try:
        threshold = min(1.0, max(0.0, float(os.getenv("OPENAI_EVALUATION_CONFIDENCE_THRESHOLD", "0.70"))))
    except (TypeError, ValueError):
        threshold = 0.70
    try:
        score = float(confidence) if confidence is not None else None
    except (TypeError, ValueError):
        score = None
    required = score is None or score < threshold
    return ("manual_review" if required else "awaiting_human"), threshold, required


def ai_daily_request_limit():
    try:
        return max(0, min(100000, int(os.getenv("OPENAI_EVALUATION_DAILY_REQUEST_LIMIT", "0"))))
    except (TypeError, ValueError):
        return 0


def ensure_tables(conn):
    with conn.cursor() as cursor:
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_evaluations (
            script_id BIGINT PRIMARY KEY, offering_id BIGINT NOT NULL, evaluator_id INT NOT NULL,
            state VARCHAR(16) NOT NULL, revision INT NOT NULL,
            paper_setup JSON NOT NULL, response JSON NOT NULL, total DECIMAL(8,2),
            last_submission JSON,
            note VARCHAR(1000) NOT NULL DEFAULT '', reviewer_id INT,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX (offering_id, state, script_id), INDEX (evaluator_id, state),
            FOREIGN KEY (script_id) REFERENCES coe_scripts(id) ON DELETE CASCADE,
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_ai_evaluations (
            id BIGINT PRIMARY KEY AUTO_INCREMENT,
            script_id BIGINT NOT NULL, offering_id BIGINT NOT NULL,
            status VARCHAR(24) NOT NULL DEFAULT 'queued',
            provider VARCHAR(40) NOT NULL DEFAULT 'openai', model VARCHAR(120) DEFAULT NULL,
            prompt_version VARCHAR(60) DEFAULT NULL, rubric_version VARCHAR(60) DEFAULT NULL,
            input_hash CHAR(64) DEFAULT NULL, extracted_text LONGTEXT DEFAULT NULL,
            response JSON DEFAULT NULL, suggested_scores JSON DEFAULT NULL,
            usage_json JSON DEFAULT NULL,
            confidence DECIMAL(6,3) DEFAULT NULL, confidence_threshold DECIMAL(6,3) DEFAULT NULL,
            review_required BOOLEAN NOT NULL DEFAULT FALSE, human_approved BOOLEAN NOT NULL DEFAULT FALSE,
            human_decision VARCHAR(20) DEFAULT NULL, human_note VARCHAR(1000) DEFAULT NULL,
            final_evaluation_id BIGINT DEFAULT NULL, error_message VARCHAR(1000) DEFAULT NULL,
            created_by VARCHAR(120) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            completed_at DATETIME DEFAULT NULL,
            INDEX idx_coe_ai_script(script_id, created_at), INDEX idx_coe_ai_status(offering_id, status),
            FOREIGN KEY (script_id) REFERENCES coe_scripts(id) ON DELETE CASCADE,
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        database._ensure_columns(cursor, "coe_ai_evaluations", {
            "usage_json": "usage_json JSON DEFAULT NULL",
            "human_decision": "human_decision VARCHAR(20) DEFAULT NULL",
            "human_note": "human_note VARCHAR(1000) DEFAULT NULL",
            "confidence_threshold": "confidence_threshold DECIMAL(6,3) DEFAULT NULL",
            "review_required": "review_required BOOLEAN NOT NULL DEFAULT FALSE",
        })
    conn.commit()


def ensure_issue_tables(conn):
    with conn.cursor() as cursor:
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_scan_issues (
            id BIGINT PRIMARY KEY AUTO_INCREMENT,
            script_id BIGINT NOT NULL, offering_id BIGINT NOT NULL, reporter_id INT NOT NULL,
            page INT NOT NULL, kind VARCHAR(24) NOT NULL, note VARCHAR(500) NOT NULL,
            reported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            resolution VARCHAR(500), resolved_at DATETIME,
            INDEX (offering_id, resolved_at, id), INDEX (script_id, resolved_at),
            FOREIGN KEY (script_id) REFERENCES coe_scripts(id) ON DELETE CASCADE,
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
    conn.commit()


def guard_scan_changes(cursor, batch_id, script_ids=(), *, moving_to=None):
    if not database._table_exists(cursor, TABLE):
        return
    stmt = """SELECT 1 FROM coe_evaluations e JOIN coe_scripts s ON s.id=e.script_id
        WHERE s.batch_id=%s AND e.state<>'reset'"""
    params = (batch_id,)
    if script_ids:
        stmt += " AND s.id IN (" + ",".join(["%s"] * len(script_ids)) + ")"
        params += tuple(script_ids)
    if moving_to is not None:
        stmt += " AND e.evaluator_id<>%s"
        params += (moving_to,)
    cursor.execute(stmt + " LIMIT 1", params)
    if cursor.fetchone():
        raise HTTPException(409, "These scans have evaluation records. Resolve them in Evaluation Monitor first.")


PageNumber = Annotated[int, Field(ge=1, le=10000)]
QuestionLabel = Annotated[str, StringConstraints(min_length=1, max_length=45)]
IssueText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class PageAnnotation(AcademicInput):
    page: PageNumber
    question: QuestionLabel
    text: IssueText


class ScanIssue(AcademicInput):
    page: PageNumber
    kind: Literal["unreadable", "missing", "wrong_booklet", "identifier_visible", "other", "marks_correction"]
    note: IssueText


class ResolveIssue(AcademicInput):
    note: IssueText
    return_to_evaluator: bool = False


class ScoreInput(AcademicInput):
    revision: int = Field(ge=0)
    scores: dict[str, Mark] = Field(default_factory=dict, max_length=200)
    comments: str = Field(default="", max_length=4000)
    annotations: list[PageAnnotation] | None = Field(default=None, max_length=100)
    not_attempted: list[QuestionLabel] | None = Field(default=None, max_length=200)


class AIRequest(AcademicInput):
    provider: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40, pattern=r"^[a-zA-Z0-9._-]+$")] = "openai"
    model: str = Field(default="", max_length=120)
    prompt_version: str = Field(default="v1", max_length=60)
    rubric_version: str = Field(default="v1", max_length=60)
    extracted_text: str = Field(default="", max_length=200000)


class AIDecision(AcademicInput):
    decision: Literal["accepted", "overridden", "rejected"]
    note: str = Field(default="", max_length=1000)
    final_evaluation_id: int | None = Field(default=None, gt=0)


class Decision(AcademicInput):
    revision: int = Field(ge=1)
    action: Literal["approve", "return", "escalate"]
    note: str = Field(default="", max_length=1000)
    question_feedback: dict[str, Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]] = Field(
        default_factory=dict, max_length=200,
    )


class Reset(AcademicInput):
    revision: int = Field(ge=1)
    note: str = Field(min_length=1, max_length=1000)


class SecondEvaluation(Reset):
    evaluator_id: int = Field(gt=0)


class ReviewAssignment(AcademicInput):
    revision: int = Field(ge=1)
    reviewer_id: Annotated[int, Field(gt=0)] | None


class ReviewClaim(AcademicInput):
    revision: int = Field(ge=1)


class Moderation(Decision):
    method: Literal["first", "second", "adjusted"] = "second"
    scores: dict[str, Mark] = Field(default_factory=dict, max_length=200)
    not_attempted: list[QuestionLabel] = Field(default_factory=list, max_length=200)


def require_reviewer(user: dict = Depends(get_current_user)):
    if user["role"] != "coe_reviewer":
        raise HTTPException(403, "Examination reviewer access required.")
    return user


@router.post("/ai/scripts/{script_id}/request")
def request_ai_evaluation(script_id: int, payload: AIRequest, user: dict = Depends(get_current_user)):
    """Queue an AI suggestion; only the existing human evaluation can publish marks."""
    if user.get("role") not in ("coe", "coe_evaluator", "coe_reviewer"):
        raise HTTPException(403, "COE evaluation access required.")
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("SELECT id, offering_id, verified, withdrawn FROM coe_scripts WHERE id=%s", (script_id,))
        script = cursor.fetchone()
        if not script or script["withdrawn"] or not script["verified"]:
            raise HTTPException(409, "Only a verified active answer script can be sent for AI assistance.")
        cursor.execute("""SELECT id FROM coe_ai_evaluations
            WHERE script_id=%s AND status IN ('queued','processing','awaiting_human','manual_review') ORDER BY id DESC LIMIT 1""", (script_id,))
        if cursor.fetchone():
            raise HTTPException(409, "An AI evaluation is already in progress for this script.")
        cursor.execute("""INSERT INTO coe_ai_evaluations
            (script_id,offering_id,status,provider,model,prompt_version,rubric_version,extracted_text,created_by)
            VALUES(%s,%s,'queued',%s,%s,%s,%s,%s,%s)""",
                       (script_id, script["offering_id"], payload.provider, payload.model or None,
                        payload.prompt_version, payload.rubric_version, payload.extracted_text or None,
                        user.get("username") or "unknown"))
        request_id = cursor.lastrowid
        audit(cursor, script["offering_id"], user, "AI evaluation queued", {"script_id": script_id, "request_id": request_id})
        return {"status": "queued", "request_id": request_id, "human_approval_required": True}


@router.get("/ai/scripts/{script_id}")
def list_ai_evaluations(script_id: int, user: dict = Depends(get_current_user)):
    if user.get("role") not in ("coe", "coe_evaluator", "coe_reviewer"):
        raise HTTPException(403, "COE evaluation access required.")
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("SELECT * FROM coe_ai_evaluations WHERE script_id=%s ORDER BY id DESC", (script_id,))
        rows = cursor.fetchall()
        for row in rows:
            row["extracted_text"] = None
        return {"rows": rows, "human_approval_required": True}


@router.post("/ai/requests/{request_id}/run")
def run_ai_evaluation(request_id: int, user: dict = Depends(get_current_user)):
    """Run a queued provider request and store suggestions for human review only."""
    if user.get("role") not in ("coe", "coe_evaluator", "coe_reviewer"):
        raise HTTPException(403, "COE evaluation access required.")
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("SELECT * FROM coe_ai_evaluations WHERE id=%s FOR UPDATE", (request_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "AI evaluation request not found.")
        if row["status"] not in ("queued", "error"):
            raise HTTPException(409, "This AI evaluation request is not runnable in its current state.")
        daily_limit = ai_daily_request_limit()
        if daily_limit:
            cursor.execute("""SELECT COUNT(*) AS n FROM coe_ai_evaluations
                WHERE created_at >= CURRENT_DATE AND status IN ('processing','awaiting_human','manual_review','accepted','overridden','rejected')""")
            used_today = int((cursor.fetchone() or {}).get("n") or 0)
            if used_today >= daily_limit:
                cursor.execute("UPDATE coe_ai_evaluations SET status='error', error_message=%s WHERE id=%s",
                               ("Daily AI evaluation request limit reached; manual evaluation required.", request_id))
                raise HTTPException(429, "Daily AI evaluation request limit reached; manual evaluation is required.")
        cursor.execute("UPDATE coe_ai_evaluations SET status='processing', error_message=NULL WHERE id=%s", (request_id,))
        try:
            cursor.execute("SELECT setup FROM coe_paper_setups WHERE offering_id=%s", (row["offering_id"],))
            setup_row = cursor.fetchone()
            setup = json_object(setup_row["setup"]) if setup_row else {}
            from coe_ai_provider import evaluate_with_provider, extract_pdf_text
            extracted_text = row.get("extracted_text") or ""
            if not extracted_text:
                cursor.execute("SELECT pdf,storage_backend,storage_key,content_encrypted,content_purged_at FROM coe_scripts WHERE id=%s AND withdrawn=0", (row["script_id"],))
                script_pdf = cursor.fetchone()
                if not script_pdf or script_pdf.get("content_purged_at"):
                    raise RuntimeError("The answer script is unavailable for text extraction.")
                record_document_access(cursor, row["script_id"], None, user, "ai_text_extraction")
                extracted_text = extract_pdf_text(decrypt_document(document_content(script_pdf), bool(script_pdf.get("content_encrypted"))))
            result = evaluate_with_provider(provider=row.get("provider") or "openai", extracted_text=extracted_text,
                                            paper_setup=setup, model=row.get("model") or "")
            scores = result.get("scores") if isinstance(result, dict) else None
            confidence = result.get("confidence") if isinstance(result, dict) else None
            review_status, threshold, low_confidence = ai_review_routing(confidence)
            cursor.execute("""UPDATE coe_ai_evaluations SET status=%s, model=%s,
                input_hash=%s,response=%s,suggested_scores=%s,usage_json=%s,confidence=%s,completed_at=CURRENT_TIMESTAMP,
                confidence_threshold=%s,review_required=%s WHERE id=%s""", (review_status, result.get("model"), result.get("input_hash"), sql_json(result),
                                  sql_json(scores or {}), sql_json(result.get("usage") or {}), confidence, threshold, low_confidence, request_id))
            audit(cursor, row["offering_id"], user, "AI evaluation routed for human review", {"script_id": row["script_id"], "request_id": request_id, "human_approval_required": True, "review_required": low_confidence, "confidence": confidence, "threshold": threshold})
            return {"status": review_status, "request_id": request_id, "suggested_scores": scores or {}, "confidence": confidence, "confidence_threshold": threshold, "review_required": low_confidence, "human_approval_required": True}
        except Exception as exc:
            cursor.execute("UPDATE coe_ai_evaluations SET status='error', error_message=%s WHERE id=%s", (str(exc)[:1000], request_id))
            return {"status": "error", "request_id": request_id, "message": "AI provider failed; the request remains unpublished.", "human_approval_required": True}


@router.post("/ai/requests/{request_id}/decision")
def decide_ai_evaluation(request_id: int, payload: AIDecision, user: dict = Depends(get_current_user)):
    if user.get("role") not in ("coe", "coe_evaluator", "coe_reviewer"):
        raise HTTPException(403, "COE evaluation access required.")
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("SELECT id,offering_id,status,script_id FROM coe_ai_evaluations WHERE id=%s FOR UPDATE", (request_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "AI evaluation request not found.")
        if row["status"] not in ("awaiting_human", "manual_review"):
            raise HTTPException(409, "Only an AI suggestion awaiting human review can receive a decision.")
        cursor.execute("""UPDATE coe_ai_evaluations SET status=%s,human_decision=%s,human_note=%s,
            human_approved=%s,final_evaluation_id=%s WHERE id=%s""",
                       (payload.decision, payload.decision, payload.note.strip() or None,
                        payload.decision == "accepted", payload.final_evaluation_id, request_id))
        audit(cursor, row["offering_id"], user, "AI evaluation decision", {
            "script_id": row["script_id"], "request_id": request_id,
            "decision": payload.decision, "final_evaluation_id": payload.final_evaluation_id,
        })
        return {"status": payload.decision, "request_id": request_id, "human_approval_required": True}


def sql_json(value):
    return json.dumps(value)


def score_total(setup, scores, submit):
    questions = {question["label"]: question for question in setup["questions"]}
    groups = {group["label"]: 0 for group in setup["optional_groups"]}
    for label, score in scores.items():
        if label not in questions:
            raise HTTPException(422, f"Unknown question {label}.")
        question = questions[label]
        if score > Decimal(question["maximum"]):
            raise HTTPException(422, f"Question {label} exceeds its maximum marks.")
        if question["group"] is not None:
            groups[question["group"]] += 1
    for group in setup["optional_groups"]:
        count = groups[group["label"]]
        required = group["answer_count"]
        if count > required or (submit and count != required):
            raise HTTPException(422, f'Score exactly {required} answers in optional group {group["label"]}.')
    if submit and any(label not in scores and question["group"] is None for label, question in questions.items()):
        raise HTTPException(422, "Enter marks for every compulsory question.")
    return sum(scores.values(), Decimal(0))


def read_evaluation(cursor, script_id):
    cursor.execute("SELECT * FROM coe_evaluations WHERE script_id=%s", (script_id,))
    row = cursor.fetchone()
    if row:
        row["paper_setup"] = json_object(row["paper_setup"])
        row["response"] = json_object(row["response"])
        row["last_submission"] = json_object(row["last_submission"]) or {}
    return row


def evaluator_script(cursor, user, script_id):
    cursor.execute("SELECT s.id, s.offering_id " + FACULTY_SCOPE + " AND s.id=%s", (user["id"], script_id))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Script not found.")
    return row


def setup_for(cursor, offering_id):
    cursor.execute("SELECT setup FROM coe_paper_setups WHERE offering_id=%s", (offering_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(409, "The Controller must complete Paper Setup before scoring.")
    return json_object(row["setup"])


def public_evaluation(row):
    result = {key: row[key] for key in ("script_id", "state", "revision", "paper_setup", "response", "total", "note")}
    submission = row["last_submission"]
    result["question_feedback"] = submission.get("question_feedback", {})
    result["previous_scores"] = submission.get("previous_scores", {})
    result["previous_not_attempted"] = submission.get("previous_not_attempted", [])
    result["previous_response"] = submission.get("previous_response")
    result["moderation"] = submission.get("moderation")
    return result


def build_question_analytics(rows):
    """Aggregate persisted question scores and learning outcomes without changing marks."""
    questions = {}
    for row in rows:
        setup = row.get("paper_setup") or {}
        for question in setup.get("questions", ()):
            label = str(question.get("label", "")).strip()
            if not label:
                continue
            maximum = Decimal(str(question.get("maximum", 0)))
            item = questions.setdefault(label, {
                "label": label, "maximum": maximum, "attempts": 0,
                "total": Decimal(0), "learning_outcomes": set(),
            })
            item["learning_outcomes"].update(str(value).strip() for value in question.get("learning_outcomes", ()) if str(value).strip())
        response = row.get("response") or {}
        scores = response.get("scores") or {}
        for label, score in scores.items():
            if label not in questions:
                continue
            try:
                value = Decimal(str(score))
            except Exception:
                continue
            questions[label]["attempts"] += 1
            questions[label]["total"] += value
    result = []
    outcomes = {}
    for item in questions.values():
        attempts = item["attempts"]
        average = item["total"] / attempts if attempts else None
        row_result = {
            "label": item["label"], "maximum": item["maximum"], "attempts": attempts,
            "average": average, "percentage": (average * 100 / item["maximum"] if average is not None and item["maximum"] else None),
            "learning_outcomes": sorted(item["learning_outcomes"]),
        }
        result.append(row_result)
        for outcome in item["learning_outcomes"]:
            bucket = outcomes.setdefault(outcome, {"learning_outcome": outcome, "questions": 0, "attempts": 0, "total": Decimal(0), "maximum": Decimal(0)})
            bucket["questions"] += 1
            bucket["attempts"] += attempts
            bucket["total"] += item["total"]
            bucket["maximum"] += item["maximum"] * attempts
    outcome_result = []
    for item in outcomes.values():
        total = item.pop("total")
        item["average"] = total / item["attempts"] if item["attempts"] else None
        item["percentage"] = total * 100 / item["maximum"] if item["attempts"] and item["maximum"] else None
        item.pop("maximum", None)
        outcome_result.append(item)
    return {"scripts": len(rows), "questions": result, "learning_outcomes": outcome_result}


def _analytics_json(value):
    if isinstance(value, dict):
        return value
    return json_object(value) or {}


@router.get("/papers/{offering_id}/analytics")
def question_analytics(offering_id: int, user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("SELECT setup FROM coe_paper_setups WHERE offering_id=%s", (offering_id,))
        setup_row = cursor.fetchone()
        if not setup_row:
            raise HTTPException(409, "The Controller must complete Paper Setup before analytics are available.")
        cursor.execute("""SELECT e.paper_setup, e.response
            FROM coe_evaluations e JOIN coe_scripts s ON s.id=e.script_id
            JOIN coe_scan_batches b ON b.id=s.batch_id
            WHERE e.offering_id=%s AND e.state IN ('submitted','approved','escalated')
              AND b.status='approved' AND s.verified=1 AND s.withdrawn=0""", (offering_id,))
        rows = [{"paper_setup": _analytics_json(row["paper_setup"]), "response": _analytics_json(row["response"])} for row in cursor.fetchall()]
        result = build_question_analytics(rows)
        result["offering_id"] = offering_id
        return result


@router.get("/evaluation/scripts/{script_id}/work")
def get_work(script_id: int, user: dict = Depends(require_evaluator)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        script = evaluator_script(cursor, user, script_id)
        row = read_evaluation(cursor, script_id)
        if row and row["state"] not in ("reset", "second_pending"):
            result = public_evaluation(row)
            result.pop("moderation", None)
            return result
        return {"script_id": script_id, "state": "draft", "revision": row["revision"] if row else 0,
                "paper_setup": row["paper_setup"] if row and row["state"] == "second_pending"
                else setup_for(cursor, script["offering_id"]), "response": {"scores": {}, "comments": ""},
                "total": None, "note": ""}


def save_work(script_id, payload, user, *, submit):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        script = evaluator_script(cursor, user, script_id)
        current = read_evaluation(cursor, script_id)
        revision = current["revision"] if current else 0
        if payload.revision != revision:
            raise HTTPException(409, "This evaluation changed. Reload the script before saving.")
        active = current if current and current["state"] != "reset" else None
        if active and (active["evaluator_id"] != user["id"] or active["state"] not in ("draft", "returned", "second_pending")):
            raise HTTPException(409, "This evaluation is locked.")
        if submit and database._table_exists(cursor, ISSUE_TABLE):
            cursor.execute("SELECT 1 FROM coe_scan_issues WHERE script_id=%s AND resolved_at IS NULL LIMIT 1", (script_id,))
            if cursor.fetchone():
                raise HTTPException(409, "An open scan issue must be resolved by the Controller before submission.")
        setup = active["paper_setup"] if active else setup_for(cursor, script["offering_id"])
        old_response = active["response"] if active else {}
        previous_omissions = old_response.get("not_attempted", [])
        omitted = payload.not_attempted if payload.not_attempted is not None else [
            label for label in previous_omissions if label in payload.scores and payload.scores[label] == 0
        ]
        if len(set(omitted)) != len(omitted):
            raise HTTPException(422, "A question can only be marked not attempted once.")
        scores = payload.scores.copy()
        for label in omitted:
            if scores.get(label, 0) != 0:
                raise HTTPException(422, f"Question {label} is not attempted and must score zero.")
            scores[label] = Decimal(0)
        total = score_total(setup, scores, submit)
        response = payload.model_dump(mode="json", exclude={"revision"}, exclude_none=True)
        response["scores"] = {label: str(mark) for label, mark in scores.items()}
        if omitted or payload.not_attempted is not None or previous_omissions:
            response["not_attempted"] = omitted
        if payload.annotations is None and active and "annotations" in active.get("response", {}):
            response["annotations"] = active["response"]["annotations"]
        labels = {question["label"] for question in setup["questions"]}
        if any(annotation["question"] not in labels for annotation in response.get("annotations", ())):
            raise HTTPException(422, "Choose a question from this paper for each annotation.")
        if submit:
            state = "escalated" if setup.get("second_evaluation") else "submitted"
        else:
            state = "returned" if active and active["state"] == "returned" else "draft"
        note = "" if submit or not active else active["note"]
        stored_response = sql_json(response)
        prior = (active.get("last_submission") or {}) if active else {}
        submission = sql_json({
            "response": response, "total": str(total),
            "question_feedback": prior.get("question_feedback", {}),
            "previous_scores": (prior.get("response", {}).get("scores", {}) if active and active["state"] == "returned"
                                else prior.get("previous_scores", {})),
            "previous_not_attempted": (prior.get("response", {}).get("not_attempted", []) if active and active["state"] == "returned"
                                       else prior.get("previous_not_attempted", [])),
            "previous_response": (prior.get("response") if active and active["state"] == "returned"
                                  else prior.get("previous_response")),
        }) if submit else None
        if current:
            cursor.execute("""UPDATE coe_evaluations SET state=%s, revision=%s, response=%s, total=%s,
                note=%s, evaluator_id=%s, paper_setup=%s, last_submission=COALESCE(%s,last_submission)
                WHERE script_id=%s""",
                           (state, revision + 1, stored_response, total, note, user["id"], sql_json(setup), submission, script_id))
        else:
            cursor.execute("""INSERT INTO coe_evaluations
                (script_id, offering_id, evaluator_id, state, revision, paper_setup, response, total, last_submission)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                           (script_id, script["offering_id"], user["id"], state, 1, sql_json(setup), stored_response, total, submission))
        if submit:
            audit(cursor, script["offering_id"], user, "Evaluation submitted",
                  {"script_id": script_id, "revision": revision + 1, "total": str(total), **response})
        return {"script_id": script_id, "state": state, "revision": revision + 1, "paper_setup": setup,
                "response": response, "total": total, "note": note}


@router.put("/evaluation/scripts/{script_id}/work")
def save_draft(script_id: int, payload: ScoreInput, user: dict = Depends(require_evaluator)):
    return save_work(script_id, payload, user, submit=False)


@router.post("/evaluation/scripts/{script_id}/submit")
def submit_work(script_id: int, payload: ScoreInput, user: dict = Depends(require_evaluator)):
    return save_work(script_id, payload, user, submit=True)


ISSUE_FIELDS = "id, script_id, page, kind, note, reported_at, resolution, resolved_at"


@router.get("/evaluation/scripts/{script_id}/issues")
def faculty_issues(script_id: int, user: dict = Depends(require_evaluator)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True, coe_issues=True) as cursor:
        evaluator_script(cursor, user, script_id)
        cursor.execute(f"""SELECT {ISSUE_FIELDS} FROM coe_scan_issues
            WHERE script_id=%s AND reporter_id=%s ORDER BY id DESC LIMIT 50""", (script_id, user["id"]))
        return cursor.fetchall()


@router.post("/evaluation/scripts/{script_id}/issues", status_code=201)
def report_issue(script_id: int, payload: ScanIssue, user: dict = Depends(require_evaluator)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True, coe_issues=True) as cursor:
        script = evaluator_script(cursor, user, script_id)
        current = read_evaluation(cursor, script_id)
        if payload.kind == "marks_correction":
            if not current or current["state"] not in ("submitted", "escalated") or current["evaluator_id"] != user["id"]:
                raise HTTPException(409, "Request a correction while your submitted marks are awaiting approval.")
        elif current and current["state"] not in ("draft", "returned", "second_pending", "reset"):
            raise HTTPException(409, "Scan issues can be reported while the score sheet is open.")
        cursor.execute("""SELECT id FROM coe_scan_issues WHERE script_id=%s AND reporter_id=%s
            AND page=%s AND kind=%s AND resolved_at IS NULL""", (script_id, user["id"], payload.page, payload.kind))
        existing = cursor.fetchone()
        if existing:
            return {"id": existing["id"]}
        cursor.execute("""INSERT INTO coe_scan_issues (script_id,offering_id,reporter_id,page,kind,note)
            VALUES (%s,%s,%s,%s,%s,%s)""", (script_id, script["offering_id"], user["id"], payload.page, payload.kind, payload.note))
        issue = cursor.lastrowid
        audit(cursor, script["offering_id"], user, "Scan issue reported",
              {"script_id": script_id, "issue_id": issue, **payload.model_dump()})
        return {"id": issue}


@router.get("/papers/{offering_id}/scan-issues")
def controller_issues(offering_id: int, before: int = Query(default=0, ge=0),
                      script_id: int | None = Query(default=None, gt=0), user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True, coe_issues=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute(f"""SELECT {ISSUE_FIELDS} FROM coe_scan_issues WHERE offering_id=%s
            AND (%s=0 OR id<%s) AND (%s IS NULL OR script_id=%s) ORDER BY id DESC LIMIT 51""",
                       (offering_id, before, before, script_id, script_id))
        rows = cursor.fetchall()
        return {"rows": rows[:50], "next": rows[49]["id"] if len(rows) > 50 else None}


@router.post("/papers/{offering_id}/scan-issues/{issue_id}/resolve")
def resolve_issue(offering_id: int, issue_id: int, payload: ResolveIssue, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True, coe_issues=True) as cursor:
        cursor.execute("SELECT script_id,kind,resolved_at FROM coe_scan_issues WHERE id=%s AND offering_id=%s", (issue_id, offering_id))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Scan issue not found.")
        if row["resolved_at"] is not None:
            raise HTTPException(409, "This scan issue has already been resolved.")
        cursor.execute("UPDATE coe_scan_issues SET resolution=%s,resolved_at=CURRENT_TIMESTAMP WHERE id=%s",
                       (payload.note, issue_id))
        if payload.return_to_evaluator:
            if row["kind"] != "marks_correction":
                raise HTTPException(422, "Only a marks correction request can return a score sheet.")
            evaluation = controller_row(cursor, offering_id, row["script_id"])
            if evaluation["state"] not in ("submitted", "escalated"):
                raise HTTPException(409, "Only a submission awaiting approval can be returned.")
            decide(cursor, evaluation, Decision(revision=evaluation["revision"], action="return", note=payload.note),
                   user, evaluation["state"])
        audit(cursor, offering_id, user, "Scan issue resolved",
              {"script_id": row["script_id"], "issue_id": issue_id, "note": payload.note})
        return {"id": issue_id}


REVIEW_SCOPE = """FROM coe_evaluations e
    JOIN coe_scripts s ON s.id=e.script_id JOIN coe_scan_batches b ON b.id=s.batch_id
    JOIN coe_paper_duties d ON d.offering_id=e.offering_id AND d.role='coe_reviewer'
    WHERE d.user_id=%s AND e.evaluator_id<>%s AND e.state IN ('submitted','approved','returned','escalated')
    AND b.status='approved' AND s.verified=1 AND s.withdrawn=0
    AND (e.reviewer_id=d.user_id OR (e.reviewer_id IS NULL AND e.state='submitted'))"""


def reviewer_evaluation(cursor, user, script_id, claim=False):
    cursor.execute("SELECT e.script_id " + REVIEW_SCOPE + " AND e.script_id=%s",
                   (user["id"], user["id"], script_id))
    if not cursor.fetchone():
        raise HTTPException(404, "Evaluation not found.")
    row = read_evaluation(cursor, script_id)
    if row["reviewer_id"] is None and not claim:
        raise HTTPException(409, "Claim this script before opening its evaluation.")
    return row


@router.get("/review/scripts")
def review_queue(before: int = Query(default=0, ge=0), user: dict = Depends(require_reviewer)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("""SELECT e.script_id, e.state, e.offering_id, e.revision, e.reviewer_id,
            CASE WHEN e.state='returned' THEN JSON_UNQUOTE(JSON_EXTRACT(e.last_submission,'$.total'))
            ELSE CAST(e.total AS CHAR) END AS total """ + REVIEW_SCOPE +
                       " AND (%s=0 OR e.script_id<%s) ORDER BY e.script_id DESC LIMIT 51",
                       (user["id"], user["id"], before, before))
        rows = cursor.fetchall()
        return {"rows": rows[:50], "next": rows[49]["script_id"] if len(rows) > 50 else None}


@router.post("/review/scripts/{script_id}/claim")
def claim_review(script_id: int, payload: ReviewClaim, user: dict = Depends(require_reviewer)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = reviewer_evaluation(cursor, user, script_id, claim=True)
        if row["state"] != "submitted":
            raise HTTPException(409, "Only a submitted evaluation can be claimed.")
        if row["reviewer_id"] == user["id"]:
            return {"revision": row["revision"]}
        return assign_review(cursor, row, payload.revision, user["id"], user, "Review claimed")


@router.get("/review/scripts/{script_id}")
def review_work(script_id: int, user: dict = Depends(require_reviewer)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = reviewer_evaluation(cursor, user, script_id)
        if row["state"] == "returned":
            row.update({key: row["last_submission"][key] for key in ("response", "total") if key in row["last_submission"]})
        return public_evaluation(row)


@router.get("/review/scripts/{script_id}/file")
def review_pdf(script_id: int, download: bool = False, user: dict = Depends(require_reviewer)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("SELECT s.id,s.pdf,s.storage_backend,s.storage_key,s.content_encrypted,s.content_purged_at " + REVIEW_SCOPE + " AND e.script_id=%s AND e.reviewer_id=d.user_id",
                       (user["id"], user["id"], script_id))
        row = cursor.fetchone()
        if not row or row.get("content_purged_at"):
            raise HTTPException(404, "Evaluation not found.")
        record_document_access(cursor, row["id"], None, user, "download" if download else "view")
        return pdf_response(decrypt_document(document_content(row), bool(row.get("content_encrypted"))), script_id, download)


def decide(cursor, row, payload, user, expected_state, moderation=None):
    if row["state"] != expected_state or row["revision"] != payload.revision:
        raise HTTPException(409, "This evaluation changed. Reload it before deciding.")
    if row["evaluator_id"] == user["id"]:
        raise HTTPException(403, "You cannot review your own evaluation.")
    flags = payload.question_feedback
    if flags and (payload.action != "return" or any(
            label not in {question["label"] for question in row["paper_setup"]["questions"]} for label in flags)):
        raise HTTPException(422, "Question feedback is only available when returning questions on this paper.")
    if (payload.action != "approve" or expected_state == "escalated") and not (payload.note or flags):
        raise HTTPException(422, "Enter a reason for this decision.")
    if expected_state == "escalated" and payload.action == "escalate":
        raise HTTPException(422, "Choose approve or return for this moderation.")
    if payload.action == "approve" and database._table_exists(cursor, ISSUE_TABLE):
        cursor.execute("""SELECT 1 FROM coe_scan_issues WHERE script_id=%s
            AND kind='marks_correction' AND resolved_at IS NULL LIMIT 1""", (row["script_id"],))
        if cursor.fetchone():
            raise HTTPException(409, "Resolve the open marks correction request before approval.")
    state = {"approve": "approved", "return": "returned", "escalate": "escalated"}[payload.action]
    revision = row["revision"] + 1
    submission = row["last_submission"]
    if state == "returned":
        submission["question_feedback"] = flags
    total = row["total"]
    if moderation:
        submission["moderation"] = moderation
        total = Decimal(moderation["total"])
    reviewer_id = row.get("reviewer_id") if user.get("role") == "coe" else user["id"]
    cursor.execute("""UPDATE coe_evaluations SET state=%s, revision=%s, note=%s, reviewer_id=%s, last_submission=%s,total=%s
        WHERE script_id=%s""", (state, revision, payload.note, reviewer_id, sql_json(submission), total, row["script_id"]))
    if state == "returned":
        notify_faculty(cursor,row["evaluator_id"],row["offering_id"],row["script_id"],"Returned for correction")
    audit(cursor, row["offering_id"], user, "Evaluation " + state,
          {"script_id": row["script_id"], "revision": revision, "note": payload.note, "total": str(total),
           "question_feedback": flags, **({"moderation": moderation} if moderation else {})})
    return {"state": state, "revision": revision}


@router.post("/review/scripts/{script_id}/decision")
def review_decision(script_id: int, payload: Decision, user: dict = Depends(require_reviewer)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        return decide(cursor, reviewer_evaluation(cursor, user, script_id), payload, user, "submitted")


def assign_review(cursor, row, revision, reviewer_id, user, action):
    if row["revision"] != revision or row["state"] != "submitted":
        raise HTTPException(409, "Reload the submitted evaluation before changing its reviewer.")
    if reviewer_id == row["evaluator_id"]:
        raise HTTPException(422, "The evaluator cannot review their own work.")
    if reviewer_id == row["reviewer_id"]:
        return {"revision": revision}
    cursor.execute("UPDATE coe_evaluations SET reviewer_id=%s,revision=revision+1 WHERE script_id=%s",
                   (reviewer_id, row["script_id"]))
    audit(cursor, row["offering_id"], user, action, {
        "script_id": row["script_id"], "reviewer_id": reviewer_id, "previous_reviewer_id": row["reviewer_id"],
        "revision": revision + 1,
    })
    return {"revision": revision + 1}


@router.get("/papers/{offering_id}/evaluations/reviewers")
def paper_reviewers(offering_id: int, user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("""SELECT u.id,u.username FROM coe_paper_duties d JOIN ERP_Users u ON u.id=d.user_id
            WHERE d.offering_id=%s AND d.role='coe_reviewer' AND u.role='coe_reviewer' AND u.is_active=1
            ORDER BY u.username""", (offering_id,))
        return cursor.fetchall()


@router.put("/papers/{offering_id}/evaluations/{script_id}/reviewer")
def set_reviewer(offering_id: int, script_id: int, payload: ReviewAssignment, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = controller_row(cursor, offering_id, script_id)
        if payload.reviewer_id is not None:
            cursor.execute("""SELECT 1 FROM coe_paper_duties d JOIN ERP_Users u ON u.id=d.user_id
                WHERE d.offering_id=%s AND d.user_id=%s AND d.role='coe_reviewer' AND u.role='coe_reviewer' AND u.is_active=1""",
                           (offering_id, payload.reviewer_id))
            if cursor.fetchone() is None:
                raise HTTPException(422, "Choose a reviewer with an active duty for this paper.")
        return assign_review(cursor, row, payload.revision, payload.reviewer_id, user, "Reviewer assignment updated")


@router.get("/papers/{offering_id}/evaluations")
def monitor(offering_id: int, before: int = Query(default=0, ge=0), script_id: int | None = Query(default=None, gt=0),
            evaluator: str | None = Query(default=None, max_length=50), user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("""SELECT s.id AS script_id, CASE WHEN e.state IS NOT NULL THEN e.state
                WHEN s.evaluator_id IS NOT NULL THEN 'assigned' ELSE 'unassigned' END AS state,
                e.revision, e.total, CASE WHEN d.user_id IS NOT NULL OR e.state IN ('submitted','approved','escalated')
                    THEN COALESCE(u.username,CONCAT('Evaluator #',s.evaluator_id)) END AS evaluator, s.due_date,
                r.username AS reviewer,s.evaluator_id
            FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
            LEFT JOIN coe_evaluations e ON e.script_id=s.id AND e.state<>'reset'
            LEFT JOIN ERP_Users u ON u.id=s.evaluator_id
            LEFT JOIN ERP_Users r ON r.id=e.reviewer_id
            LEFT JOIN coe_paper_duties d ON d.offering_id=s.offering_id AND d.role='coe_evaluator' AND d.user_id=u.id
                AND u.role='coe_evaluator' AND u.is_active=1
            WHERE s.offering_id=%s AND b.status='approved' AND s.verified=1 AND s.withdrawn=0
            AND (%s=0 OR s.id<%s) AND (%s IS NULL OR s.id=%s)
            AND (%s IS NULL OR COALESCE(CASE WHEN d.user_id IS NOT NULL OR e.state IN ('submitted','approved','escalated')
                THEN COALESCE(u.username,CONCAT('Evaluator #',s.evaluator_id)) END,'Unassigned')=%s)
            ORDER BY s.id DESC LIMIT 51""", (offering_id, before, before, script_id, script_id, evaluator, evaluator))
        rows = cursor.fetchall()
        return {"rows": rows[:50], "next": rows[49]["script_id"] if len(rows) > 50 else None}


@router.get("/papers/{offering_id}/evaluations/{script_id}")
def monitor_work(offering_id: int, script_id: int, user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = controller_row(cursor, offering_id, script_id)
        result = public_evaluation(row)
        result.update(evaluator_id=row["evaluator_id"], reviewer_id=row["reviewer_id"])
        if row["paper_setup"].get("second_evaluation"):
            first = first_evaluation(cursor, row)
            if first:
                result["first_evaluation"] = first
                second = row["last_submission"].get("response")
                if second:
                    result["discrepancies"] = discrepancies(row["paper_setup"], first["scores"], second["scores"])
        return result


@router.get("/papers/{offering_id}/evaluations/{script_id}/file")
def monitor_pdf(offering_id: int, script_id: int, download: bool = False, user: dict = Depends(require_controller)):
    with workspace(coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        cursor.execute("""SELECT s.id,s.pdf,s.storage_backend,s.storage_key,s.content_encrypted,s.content_purged_at FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
            WHERE s.id=%s AND s.offering_id=%s AND b.status='approved' AND s.withdrawn=0""", (script_id, offering_id))
        row = cursor.fetchone()
        if not row or row.get("content_purged_at"):
            raise HTTPException(404, "Script not found.")
        record_document_access(cursor, row["id"], None, user, "download" if download else "view")
        return pdf_response(decrypt_document(document_content(row), bool(row.get("content_encrypted"))), script_id, download)


def controller_row(cursor, offering_id, script_id):
    row = read_evaluation(cursor, script_id)
    if not row or row["offering_id"] != offering_id:
        raise HTTPException(404, "Evaluation not found.")
    return row


def first_evaluation(cursor, row):
    cursor.execute("""SELECT detail FROM coe_audit WHERE offering_id=%s AND action='Second evaluation assigned'
        AND JSON_UNQUOTE(JSON_EXTRACT(detail,'$.script_id'))=%s ORDER BY id DESC LIMIT 1""",
                   (row["offering_id"], str(row["script_id"])))
    archived = cursor.fetchone()
    return json_object(archived["detail"]) if archived else None


def discrepancies(setup, first, second):
    first = {label: Decimal(value) for label, value in first.items()}
    second = {label: Decimal(value) for label, value in second.items()}
    question_limit = Decimal(setup.get("discrepancy_question", "2"))
    total_limit = Decimal(setup.get("discrepancy_total", "5"))
    questions = {}
    for question in setup["questions"]:
        label = question["label"]
        if label in first and label in second:
            difference = abs(first[label] - second[label])
            if difference >= question_limit:
                questions[label] = str(difference)
        elif label in first or label in second:
            questions[label] = "choice"
    difference = abs(sum(first.values(), Decimal(0)) - sum(second.values(), Decimal(0)))
    return {"questions": questions, "total": str(difference), "total_flagged": difference >= total_limit,
            "question_threshold": str(question_limit), "total_threshold": str(total_limit)}


@router.post("/papers/{offering_id}/evaluations/{script_id}/moderate")
def moderate(offering_id: int, script_id: int, payload: Moderation, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = controller_row(cursor, offering_id, script_id)
        if payload.action != "approve":
            return decide(cursor, row, payload, user, "escalated")
        if row["state"] != "escalated" or row["revision"] != payload.revision:
            raise HTTPException(409, "This evaluation changed. Reload it before deciding.")
        first = first_evaluation(cursor, row) if row["paper_setup"].get("second_evaluation") else None
        if first is None and payload.method != "second":
            raise HTTPException(422, "A second evaluation is required before selecting different marks.")
        if payload.method == "adjusted":
            scores = payload.scores.copy()
            omitted = payload.not_attempted
            if len(set(omitted)) != len(omitted):
                raise HTTPException(422, "A question can only be marked not attempted once.")
            for label in omitted:
                if scores.get(label, 0) != 0:
                    raise HTTPException(422, f"Question {label} is not attempted and must score zero.")
                scores[label] = Decimal(0)
        else:
            selected = first if payload.method == "first" else row["response"]
            scores = {label: Decimal(value) for label, value in selected["scores"].items()}
            omitted = selected.get("not_attempted", [])
        total = score_total(row["paper_setup"], scores, submit=True)
        moderation = {"method": payload.method if first else "current", "reason": payload.note, "total": str(total),
                      "scores": {label: str(value) for label, value in scores.items()}, "not_attempted": omitted,
                      "first_total": first["total"] if first else None, "current_total": str(row["total"])}
        return decide(cursor, row, payload, user, "escalated", moderation)


@router.post("/papers/{offering_id}/evaluations/{script_id}/second")
def second_evaluation(offering_id: int, script_id: int, payload: SecondEvaluation,
                      user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = controller_row(cursor, offering_id, script_id)
        if row["state"] != "escalated" or row["revision"] != payload.revision or row["paper_setup"].get("second_evaluation"):
            raise HTTPException(409, "An escalated first evaluation is required.")
        if payload.evaluator_id in (row["evaluator_id"], row["reviewer_id"]):
            raise HTTPException(422, "Choose an evaluator who did not score or review the first submission.")
        cursor.execute("""SELECT 1 FROM coe_paper_duties d JOIN ERP_Users u
            ON u.id=d.user_id AND u.role='coe_evaluator' AND u.is_active=1
            WHERE d.offering_id=%s AND d.role='coe_evaluator' AND u.id=%s""",
                       (offering_id, payload.evaluator_id))
        if not cursor.fetchone():
            raise HTTPException(422, "Choose an active evaluator assigned to this paper.")
        eligible_evaluator(cursor,offering_id,payload.evaluator_id)
        audit(cursor, offering_id, user, "Second evaluation assigned", {
            "script_id": script_id, "evaluator_id": row["evaluator_id"], "next_evaluator_id": payload.evaluator_id,
            "first_reviewer_id": row["reviewer_id"],
            "revision": row["revision"], "note": payload.note, "total": str(row["total"]), **row["response"],
        })
        setup = sql_json({**row["paper_setup"], "second_evaluation": True})
        cursor.execute("""UPDATE coe_scripts SET evaluator_id=%s, opened_at=NULL, due_date=
            (SELECT default_due_date FROM coe_assignment_settings WHERE offering_id=%s) WHERE id=%s""",
                       (payload.evaluator_id,offering_id,script_id))
        notify_faculty(cursor,payload.evaluator_id,offering_id,script_id,"Second evaluation")
        cursor.execute("""UPDATE coe_evaluations SET state='second_pending', revision=revision+1,
            evaluator_id=%s,paper_setup=%s,response='{}',total=NULL,note='',reviewer_id=NULL,last_submission=NULL
            WHERE script_id=%s""", (payload.evaluator_id, setup, script_id))
        return {"state": "second_pending", "revision": row["revision"] + 1}


@router.post("/papers/{offering_id}/evaluations/{script_id}/reset")
def reset(offering_id: int, script_id: int, payload: Reset, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        row = controller_row(cursor, offering_id, script_id)
        if (row["revision"] != payload.revision or row["state"] not in ("draft", "returned", "escalated")
                or row["paper_setup"].get("second_evaluation")):
            raise HTTPException(409, "Only current drafts, returned evaluations, or escalated evaluations can be reset.")
        audit(cursor, offering_id, user, "Evaluation reset",
              {"script_id": script_id, "revision": row["revision"], "note": payload.note,
               "total": str(row["total"]), **row["response"]})
        cursor.execute("""UPDATE coe_evaluations SET state='reset', revision=revision+1,
            response='{}', total=NULL, note='', reviewer_id=NULL, last_submission=NULL WHERE script_id=%s""", (script_id,))
        return {"state": "assigned"}


class RevaluationAssignment(AcademicInput):
    evaluator_id: int = Field(gt=0)


@router.post("/papers/{offering_id}/revaluations/{application_id}/assign")
def assign_revaluation(offering_id: int, application_id: int, payload: RevaluationAssignment,
                       user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True, coe_marks=True,
                   applications=True) as cursor:
        cursor.execute("""SELECT s.id, a.baseline_revision, mb.evaluation_component,
            (SELECT MAX(revision) FROM college_exam_result_versions
             WHERE attempt_id=a.attempt_id AND status='published') AS published_revision
            FROM college_exam_applications a JOIN coe_scripts s ON s.attempt_id=a.attempt_id
            JOIN coe_scan_batches b ON b.id=s.batch_id AND b.status='approved'
            JOIN coe_marks_batches mb ON mb.offering_id=a.offering_id
            WHERE a.id=%s AND a.kind='revaluation' AND a.status='approved' AND a.offering_id=%s
            AND s.offering_id=a.offering_id AND s.withdrawn=0 AND s.verified=1 AND mb.state='published'""",
                       (application_id, offering_id))
        script = cursor.fetchone()
        if not script or not script["evaluation_component"]:
            raise HTTPException(409, "An approved request with a published, evaluated answer script is required.")
        if script["baseline_revision"] != script["published_revision"]:
            raise HTTPException(409, "The published result changed after this request was submitted.")
        row = controller_row(cursor, offering_id, script["id"])
        if row["state"] != "approved" or row["paper_setup"].get("revaluation_application") == application_id:
            raise HTTPException(409, "This script already has a revaluation in progress or awaiting publication.")
        cursor.execute("""SELECT 1 FROM coe_paper_duties d JOIN ERP_Users u
            ON u.id=d.user_id AND u.role='coe_evaluator' AND u.is_active=1
            WHERE d.offering_id=%s AND d.role='coe_evaluator' AND u.id=%s""",
                       (offering_id, payload.evaluator_id))
        if not cursor.fetchone():
            raise HTTPException(422, "Choose an active evaluator assigned to this paper.")
        cursor.execute("""SELECT detail FROM coe_audit WHERE offering_id=%s
            AND action='Second evaluation assigned' AND JSON_UNQUOTE(JSON_EXTRACT(detail,'$.script_id'))=%s""",
                       (offering_id, str(row["script_id"])))
        previous = {row["evaluator_id"], row["reviewer_id"]}
        for entry in cursor.fetchall():
            detail = json_object(entry["detail"])
            previous.update((detail.get("evaluator_id"), detail.get("next_evaluator_id")))
        if payload.evaluator_id in previous:
            raise HTTPException(422, "Choose an evaluator who has not already worked on this script.")
        approved = row["last_submission"].get("moderation") or row["response"]
        audit(cursor, offering_id, user, "Second evaluation assigned", {
            **approved, "script_id":row["script_id"], "application_id":application_id,
            "evaluator_id":row["evaluator_id"], "next_evaluator_id":payload.evaluator_id,
            "revision":row["revision"], "note":"Student revaluation", "total":str(row["total"]),
        })
        setup = {**row["paper_setup"], "second_evaluation":True, "revaluation_application":application_id}
        cursor.execute("UPDATE coe_scripts SET evaluator_id=%s,due_date=NULL WHERE id=%s",
                       (payload.evaluator_id, row["script_id"]))
        cursor.execute("""UPDATE coe_evaluations SET state='second_pending', revision=revision+1,
            evaluator_id=%s,paper_setup=%s,response='{}',total=NULL,note='',reviewer_id=NULL,last_submission=NULL
            WHERE script_id=%s""", (payload.evaluator_id, sql_json(setup), row["script_id"]))
        return {"script_id":row["script_id"]}
