"""COE evaluation operations and paper closeout checks."""
import json
from collections import defaultdict
from datetime import date, datetime
from random import SystemRandom
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field

import database
from COERouter import audit, check_offering
from COEScansRouter import notify_faculty, require_controller
from CollegeAcademicsRouter import AcademicInput, ShortCode, json_object, workspace

router = APIRouter(prefix="/api/coe", tags=["COE evaluation operations"])
TABLE = "coe_quality_samples"
CURRENT_STATES = ("assigned", "draft", "returned", "second_pending")


def ensure_tables(conn):
    with conn.cursor() as cursor:
        cursor.execute("""CREATE TABLE IF NOT EXISTS coe_quality_samples (
            id BIGINT PRIMARY KEY AUTO_INCREMENT, offering_id BIGINT NOT NULL, script_id BIGINT NOT NULL,
            evaluation_revision INT NOT NULL, state VARCHAR(16) NOT NULL DEFAULT 'open',
            strategy VARCHAR(16) NOT NULL, note VARCHAR(500) NOT NULL DEFAULT '',
            created_by VARCHAR(50) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY (script_id,evaluation_revision), INDEX (offering_id,state,id),
            FOREIGN KEY (script_id) REFERENCES coe_scripts(id),
            FOREIGN KEY (offering_id) REFERENCES college_exam_offerings(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
    conn.commit()


def ops_workspace(write=False):
    return workspace(write=write, coe=True, coe_scans=True, coe_evaluation=True, coe_issues=True, coe_quality=True)


def local_day():
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()


APPROVED_SCRIPTS = """FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
    LEFT JOIN coe_evaluations e ON e.script_id=s.id AND e.state<>'reset'
    LEFT JOIN ERP_Users u ON u.id=s.evaluator_id
    LEFT JOIN coe_paper_duties d ON d.offering_id=s.offering_id AND d.user_id=u.id AND d.role='coe_evaluator'
        AND u.role='coe_evaluator' AND u.is_active=1
    WHERE b.status='approved' AND s.verified=1 AND s.withdrawn=0 AND s.attempt_id IS NOT NULL"""


def script_rows(cursor, offering_id):
    cursor.execute("""SELECT s.id,s.evaluator_id,s.due_date,CASE WHEN d.user_id IS NULL THEN NULL ELSE u.username END AS evaluator,
        COALESCE(u.username,CONCAT('Evaluator #',s.evaluator_id)) AS historical_evaluator,e.state,e.revision """
                   + APPROVED_SCRIPTS + " AND s.offering_id=%s ORDER BY s.due_date IS NULL,s.due_date,s.id",
                   (offering_id,))
    return cursor.fetchall()


def summarize(rows, today):
    def group():
        return dict(scripts=0, unassigned=0, assigned=0, started=0, submitted=0, returned=0, approved=0, moderation=0, overdue=0)

    totals = group()
    evaluators = defaultdict(group)
    for row in rows:
        status = row["state"]
        evaluator = row["evaluator"]
        if not evaluator and status in ("submitted", "approved", "escalated"):
            evaluator = row.get("historical_evaluator")
        owner = evaluator or "Unassigned"
        counts = ("scripts", "assigned" if evaluator else "unassigned")
        if status in ("draft", "returned", "submitted", "escalated", "approved"):
            counts += ("started",)
        if status in ("submitted", "returned", "approved"):
            counts += (status,)
        elif status == "escalated":
            counts += ("moderation",)
        if row["due_date"] and row["due_date"] < today and status not in ("submitted", "approved", "escalated"):
            counts += ("overdue",)
        for key in counts:
            totals[key] += 1
            evaluators[owner][key] += 1
    return totals, [{"evaluator": key, **value} for key, value in sorted(evaluators.items())]


@router.get("/evaluation-operations")
def year_progress(academic_year: ShortCode, user: dict = Depends(require_controller)):
    with ops_workspace() as cursor:
        cursor.execute("""SELECT o.id,o.name,sub.code,sub.title FROM college_exam_offerings o
            JOIN college_subjects sub ON sub.id=o.subject_id WHERE o.academic_year=%s ORDER BY o.name,sub.code,o.id""",
                       (academic_year,))
        papers = cursor.fetchall()
        cursor.execute("""SELECT s.offering_id,s.due_date,e.state,
            CASE WHEN d.user_id IS NULL THEN NULL ELSE u.username END AS evaluator,
            COALESCE(u.username,CONCAT('Evaluator #',s.evaluator_id)) AS historical_evaluator """ + APPROVED_SCRIPTS +
            """ AND EXISTS (SELECT 1 FROM college_exam_offerings o WHERE o.id=s.offering_id AND o.academic_year=%s)""",
                       (academic_year,))
        grouped = defaultdict(list)
        for row in cursor.fetchall():
            grouped[row["offering_id"]].append(row)
        today = local_day()
        return [{**paper, **summarize(grouped[paper["id"]], today)[0]} for paper in papers]


@router.get("/papers/{offering_id}/evaluation-operations")
def evaluation_operations(offering_id: int, user: dict = Depends(require_controller)):
    with ops_workspace() as cursor:
        check_offering(cursor, offering_id)
        rows = script_rows(cursor, offering_id)
        today = local_day()
        totals, evaluators = summarize(rows, today)
        return {"totals": totals, "evaluators": evaluators, "closeout": paper_closeout(cursor, offering_id, rows, today)}


def paper_closeout(cursor, offering_id, scripts=None, today=None):
    if scripts is None:
        scripts = script_rows(cursor, offering_id)
    today = today or local_day()
    checks = [
        {"key": "unassigned", "label": "Unassigned or inactive evaluator", "items": [
            row["id"] for row in scripts if not row["evaluator"]
            and row["state"] not in ("submitted", "approved", "escalated")
        ]},
        {"key": "scoring", "label": "Scoring incomplete", "items": [
            row["id"] for row in scripts if row["state"] in (None, "draft", "returned", "second_pending") and row["evaluator"]
        ]},
        {"key": "overdue", "label": "Overdue evaluations", "items": [
            row["id"] for row in scripts if row["due_date"] and row["due_date"] < today
            and row["state"] not in ("submitted", "approved", "escalated")
        ]},
        {"key": "review", "label": "Reviews pending", "items": [row["id"] for row in scripts if row["state"] == "submitted"]},
        {"key": "moderation", "label": "Moderation pending", "items": [row["id"] for row in scripts if row["state"] == "escalated"]},
    ]
    cursor.execute("SELECT id FROM coe_scan_batches WHERE offering_id=%s AND status='submitted'", (offering_id,))
    checks.append({"key": "scan_approval", "label": "Scan batches awaiting approval", "items": [row["id"] for row in cursor.fetchall()]})
    cursor.execute("""SELECT id FROM coe_scan_batches b WHERE b.offering_id=%s AND b.status IN ('draft','returned')
        AND EXISTS (SELECT 1 FROM coe_scripts s WHERE s.batch_id=b.id AND s.withdrawn=0)""", (offering_id,))
    checks.append({"key": "scan_drafts", "label": "Scan batches awaiting submission", "items": [row["id"] for row in cursor.fetchall()]})
    cursor.execute("""SELECT x.attempt_id,e.student_id FROM coe_scan_exceptions x
        JOIN college_exam_attempts a ON a.id=x.attempt_id JOIN college_enrolments e ON e.id=a.enrolment_id
        WHERE x.offering_id=%s AND x.status='missing'""", (offering_id,))
    missing = cursor.fetchall()
    checks.append({"key": "missing", "label": "Missing booklets", "items": [row["attempt_id"] for row in missing],
                   "students": {row["attempt_id"]: row["student_id"] for row in missing[:50]}})
    alternative = ""
    if database._table_exists(cursor, "coe_marks_rows"):
        alternative = """AND NOT EXISTS (SELECT 1 FROM coe_marks_rows m JOIN coe_marks_batches mb
          ON mb.offering_id=m.offering_id WHERE m.attempt_id=a.id AND (m.absent=1
          OR (mb.evaluation_component REGEXP '^[A-Za-z0-9_-]{1,24}$'
              AND JSON_CONTAINS_PATH(m.marks,'one',CONCAT('$."',mb.evaluation_component,'"'))=1)))"""
    cursor.execute("""SELECT a.id,e.student_id FROM college_exam_attempts a
        JOIN college_enrolments e ON e.id=a.enrolment_id WHERE a.offering_id=%s
        AND NOT EXISTS (SELECT 1 FROM coe_scan_exceptions x WHERE x.attempt_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
            WHERE s.attempt_id=a.id AND b.status='approved' AND s.verified=1 AND s.withdrawn=0)
        """ + alternative, (offering_id,))
    no_scan = cursor.fetchall()
    checks.append({"key": "no_scan", "label": "Registered students without an approved scan",
                   "items": [row["id"] for row in no_scan], "students": {row["id"]: row["student_id"] for row in no_scan[:50]}})
    if database._table_exists(cursor, "coe_scan_issues"):
        cursor.execute("SELECT DISTINCT script_id FROM coe_scan_issues WHERE offering_id=%s AND resolved_at IS NULL", (offering_id,))
        checks.append({"key": "scan_issues", "label": "Open scan reports", "items": [row["script_id"] for row in cursor.fetchall()]})
    if database._table_exists(cursor, TABLE):
        cursor.execute("SELECT DISTINCT script_id FROM coe_quality_samples WHERE offering_id=%s AND state IN ('open','flagged')",
                       (offering_id,))
        checks.append({"key": "quality", "label": "Quality checks pending", "items": [row["script_id"] for row in cursor.fetchall()]})
    for item in checks:
        item["count"] = len(item["items"])
        item["items"] = item["items"][:50]
    return checks


def active_evaluators(cursor, offering_id):
    cursor.execute("""SELECT u.id,u.username,COUNT(s.id) AS workload FROM coe_paper_duties d
        JOIN ERP_Users u ON u.id=d.user_id AND u.role='coe_evaluator' AND u.is_active=1
        LEFT JOIN coe_unavailable_faculty unavailable ON unavailable.offering_id=d.offering_id AND unavailable.evaluator_id=u.id
        LEFT JOIN coe_scripts s ON s.evaluator_id=u.id AND s.withdrawn=0 AND s.verified=1
            AND EXISTS (SELECT 1 FROM coe_scan_batches b WHERE b.id=s.batch_id AND b.status='approved')
            AND NOT EXISTS (SELECT 1 FROM coe_evaluations e WHERE e.script_id=s.id AND e.state IN ('submitted','escalated','approved'))
            AND EXISTS (SELECT 1 FROM coe_paper_duties active WHERE active.offering_id=s.offering_id
                AND active.user_id=u.id AND active.role='coe_evaluator')
        WHERE d.offering_id=%s AND d.role='coe_evaluator' AND unavailable.evaluator_id IS NULL
        GROUP BY u.id,u.username ORDER BY u.username,u.id""",
                   (offering_id,))
    return cursor.fetchall()


def balance(rows, evaluators, limit):
    jobs = [row for row in rows if row["evaluator_id"] is None][:limit]
    assigned = {person["id"]: person["workload"] for person in evaluators}
    suggestions = []
    if not evaluators:
        return suggestions
    for row in jobs:
        person = min(evaluators, key=lambda item: (assigned[item["id"]], item["username"].casefold(), item["id"]))
        assigned[person["id"]] += 1
        suggestions.append({"script_id": row["id"], "evaluator_id": person["id"],
                            "evaluator": person["username"], "workload_after": assigned[person["id"]],
                            "due_date": row["due_date"]})
    return suggestions


class BalanceInput(AcademicInput):
    count: int = Field(default=50, ge=1, le=100)
    due_date: date | None = None


class SuggestedAssignment(AcademicInput):
    script_id: int = Field(gt=0)
    evaluator_id: int = Field(gt=0)
    workload_after: int = Field(ge=1)
    due_date: date | None
    previous_due_date: date | None


class ApplyBalance(BalanceInput):
    assignments: list[SuggestedAssignment] = Field(min_length=1, max_length=100)


def assignment_preview(cursor, offering_id, payload):
    cursor.execute("SELECT default_due_date FROM coe_assignment_settings WHERE offering_id=%s", (offering_id,))
    default = (cursor.fetchone() or {}).get("default_due_date")
    result = balance(script_rows(cursor, offering_id), active_evaluators(cursor, offering_id), payload.count)
    for row in result:
        row["previous_due_date"] = row["due_date"]
        row["due_date"] = payload.due_date or row["due_date"] or default
    return result


@router.post("/papers/{offering_id}/evaluation-operations/balance")
def preview_balance(offering_id: int, payload: BalanceInput, user: dict = Depends(require_controller)):
    with ops_workspace() as cursor:
        check_offering(cursor, offering_id)
        return assignment_preview(cursor, offering_id, payload)


@router.post("/papers/{offering_id}/evaluation-operations/balance/apply")
def apply_balance(offering_id: int, payload: ApplyBalance, user: dict = Depends(require_controller)):
    with ops_workspace(write=True) as cursor:
        check_offering(cursor, offering_id)
        suggestions = assignment_preview(cursor, offering_id, payload)
        shown = [{"script_id": row["script_id"], "evaluator_id": row["evaluator_id"],
                  "workload_after": row["workload_after"], "due_date": row["due_date"],
                  "previous_due_date": row["previous_due_date"]} for row in suggestions]
        if shown != [row.model_dump() for row in payload.assignments]:
            raise HTTPException(409, "The available scripts, deadlines, or evaluator workloads changed. Preview again.")
        proposed = [(row.script_id, row.evaluator_id) for row in payload.assignments]
        cursor.executemany("UPDATE coe_scripts SET evaluator_id=%s,due_date=%s,opened_at=NULL WHERE id=%s",
                           [(row.evaluator_id, row.due_date, row.script_id) for row in payload.assignments])
        for script, evaluator in proposed:
            notify_faculty(cursor,evaluator,offering_id,script,"Assigned")
        audit(cursor, offering_id, user, "Balanced assignments applied",
              {"script_ids": [script for script, _ in proposed], "assignments": proposed,
               "due_date": str(payload.due_date) if payload.due_date else None})
        return {"assigned": len(proposed)}


class Reassignment(AcademicInput):
    evaluator_id: int = Field(gt=0)
    old_evaluator_id: int = Field(gt=0)
    revision: int = Field(ge=0)
    old_due_date: date | None
    opened_at: datetime | None
    due_date: date | None = None
    reason: Annotated[str, Field(min_length=1, max_length=500)]


def reassignment_row(cursor, offering_id, script_id):
    cursor.execute("""SELECT s.id AS script_id,s.offering_id,s.evaluator_id,s.due_date,s.opened_at,e.revision,e.state,e.response,e.total,
        e.paper_setup,u.username AS evaluator
        FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
        LEFT JOIN coe_evaluations e ON e.script_id=s.id
        LEFT JOIN ERP_Users u ON u.id=s.evaluator_id
        WHERE s.offering_id=%s AND s.id=%s AND b.status='approved' AND s.verified=1
        AND s.withdrawn=0 AND s.evaluator_id IS NOT NULL""", (offering_id, script_id))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(404, "Assigned script not found.")
    if row["state"] not in (None, "reset", "draft", "returned", "second_pending"):
        raise HTTPException(409, "This script is locked for review or already approved.")
    row["second"] = bool((json_object(row["paper_setup"]) or {}).get("second_evaluation"))
    return row


def replacement_evaluators(cursor, row):
    excluded = {row["evaluator_id"]}
    if row["second"]:
        from COEEvaluationRouter import first_evaluation

        first = first_evaluation(cursor, row) or {}
        excluded.update((first.get("evaluator_id"), first.get("first_reviewer_id")))
        if first and "first_reviewer_id" not in first:
            cursor.execute("""SELECT u.id FROM coe_audit a JOIN ERP_Users u ON u.username=a.actor
                WHERE a.offering_id=%s AND a.action='Evaluation escalated'
                AND JSON_UNQUOTE(JSON_EXTRACT(a.detail,'$.script_id'))=%s
                AND CAST(JSON_UNQUOTE(JSON_EXTRACT(a.detail,'$.revision')) AS UNSIGNED)<=%s
                ORDER BY a.id DESC LIMIT 1""", (row["offering_id"], str(row["script_id"]), first["revision"]))
            reviewer = cursor.fetchone()
            if reviewer:
                excluded.add(reviewer["id"])
    return [person for person in active_evaluators(cursor, row["offering_id"]) if person["id"] not in excluded]


@router.get("/papers/{offering_id}/evaluation-operations/scripts/{script_id}/reassign")
def preview_reassignment(offering_id: int, script_id: int, user: dict = Depends(require_controller)):
    with ops_workspace() as cursor:
        row = reassignment_row(cursor, offering_id, script_id)
        response = json_object(row["response"]) or {}
        return {"evaluator_id": row["evaluator_id"], "evaluator": row["evaluator"], "due_date": row["due_date"],
                "revision": row["revision"] or 0, "state": row["state"] or "assigned",
                "opened_at": row["opened_at"],
                "scored": len(response.get("scores", {})), "annotations": len(response.get("annotations", [])),
                "candidates": replacement_evaluators(cursor, row)}


@router.post("/papers/{offering_id}/evaluation-operations/scripts/{script_id}/reassign")
def reassign(offering_id: int, script_id: int, payload: Reassignment, user: dict = Depends(require_controller)):
    with ops_workspace(write=True) as cursor:
        row = reassignment_row(cursor, offering_id, script_id)
        if (row["evaluator_id"] != payload.old_evaluator_id or (row["revision"] or 0) != payload.revision
                or row["due_date"] != payload.old_due_date or row["opened_at"] != payload.opened_at):
            raise HTTPException(409, "The assignment or draft changed. Preview again.")
        if not any(
            person["id"] == payload.evaluator_id for person in replacement_evaluators(cursor, row)
        ):
            raise HTTPException(422, "Choose a different active evaluator for this paper.")
        due = payload.due_date if "due_date" in payload.model_fields_set else row["due_date"]
        cursor.execute("UPDATE coe_scripts SET evaluator_id=%s,due_date=%s,opened_at=NULL WHERE id=%s",
                       (payload.evaluator_id, due, script_id))
        if row["revision"] is not None:
            cursor.execute("""UPDATE coe_evaluations SET state=%s,evaluator_id=%s,revision=revision+1,response='{}',total=NULL,
                note='',reviewer_id=NULL,last_submission=NULL WHERE script_id=%s""",
                           ("second_pending" if row["second"] else "reset", payload.evaluator_id, script_id))
        notify_faculty(cursor,payload.evaluator_id,offering_id,script_id,"Reassigned")
        audit(cursor, offering_id, user, "Evaluation reassigned", {
            "script_id": script_id, "previous_evaluator_id": row["evaluator_id"], "evaluator_id": payload.evaluator_id,
            "note": payload.reason, "due_date": str(due) if due else None, "revision": row["revision"],
            "previous_opened_at": row["opened_at"].isoformat() if row["opened_at"] else None,
            "previous_draft": json_object(row["response"]), "total": str(row["total"]) if row["total"] is not None else None,
        })
        return {"script_id": script_id}


class SampleInput(AcademicInput):
    strategy: Literal["random", "high", "low", "disputed"] = "random"
    count: int = Field(default=3, ge=1, le=25)
    evaluator_id: Annotated[int, Field(gt=0)] | None = None


class QualityDecision(AcademicInput):
    action: Literal["clear", "flag", "return"]
    note: Annotated[str, Field(min_length=1, max_length=500)]


@router.get("/papers/{offering_id}/evaluation-operations/quality")
def quality_queue(offering_id: int, user: dict = Depends(require_controller)):
    with ops_workspace() as cursor:
        check_offering(cursor, offering_id)
        cursor.execute("""SELECT q.id,q.script_id,q.evaluation_revision,q.state,q.strategy,q.note,u.username AS evaluator,
            e.revision AS current_revision
            FROM coe_quality_samples q JOIN coe_evaluations e ON e.script_id=q.script_id
            LEFT JOIN ERP_Users u ON u.id=e.evaluator_id WHERE q.offering_id=%s
            ORDER BY (q.state IN ('open','flagged')) DESC,q.id DESC LIMIT 100""", (offering_id,))
        rows = cursor.fetchall()
        cursor.execute("""SELECT DISTINCT e.evaluator_id AS id,COALESCE(u.username,CONCAT('Evaluator #',e.evaluator_id)) AS username
            FROM coe_evaluations e LEFT JOIN ERP_Users u ON u.id=e.evaluator_id
            WHERE e.offering_id=%s AND e.state='approved' ORDER BY username,id""", (offering_id,))
        return {"rows": rows, "evaluators": cursor.fetchall()}


@router.post("/papers/{offering_id}/evaluation-operations/quality", status_code=201)
def add_samples(offering_id: int, payload: SampleInput, user: dict = Depends(require_controller)):
    with ops_workspace(write=True) as cursor:
        check_offering(cursor, offering_id)
        sql = """SELECT e.script_id,e.revision,e.evaluator_id,e.total
            FROM coe_evaluations e JOIN coe_scripts s ON s.id=e.script_id
            JOIN coe_scan_batches b ON b.id=s.batch_id AND b.status='approved'
            LEFT JOIN coe_quality_samples q ON q.script_id=e.script_id AND q.evaluation_revision=e.revision
            WHERE e.offering_id=%s AND e.state='approved' AND s.verified=1 AND s.withdrawn=0
            AND q.id IS NULL AND (%s IS NULL OR e.evaluator_id=%s)"""
        if payload.strategy == "disputed":
            sql += """ AND EXISTS (SELECT 1 FROM coe_audit a WHERE a.offering_id=e.offering_id
                AND a.action IN ('Evaluation returned','Evaluation escalated','Second evaluation assigned')
                AND JSON_UNQUOTE(JSON_EXTRACT(a.detail,'$.script_id'))=CAST(e.script_id AS CHAR))"""
        cursor.execute(sql, (offering_id, payload.evaluator_id, payload.evaluator_id))
        rows = cursor.fetchall()
        if payload.strategy == "random":
            by_evaluator = defaultdict(list)
            for row in rows:
                by_evaluator[row["evaluator_id"]].append(row)
            chooser = SystemRandom()
            rows = [row for group in by_evaluator.values() for row in chooser.sample(group, min(payload.count, len(group)))]
            if len(rows) > 100:
                raise HTTPException(422, "Choose an evaluator or a smaller sample. Each action can create up to 100 checks.")
        else:
            rows = sorted(rows, key=lambda row: ((-1 if payload.strategy == "high" else 1) * row["total"], row["script_id"]))[:payload.count]
        if not rows:
            raise HTTPException(409, "No eligible approved evaluations match this sample.")
        cursor.executemany("""INSERT INTO coe_quality_samples (offering_id,script_id,evaluation_revision,strategy,created_by)
            VALUES (%s,%s,%s,%s,%s)""", [(offering_id,row["script_id"],row["revision"],payload.strategy,user["username"]) for row in rows])
        audit(cursor, offering_id, user, "Quality sample created",
              {"script_ids": [row["script_id"] for row in rows], "strategy": payload.strategy})
        return {"sampled": len(rows)}


@router.post("/papers/{offering_id}/evaluation-operations/quality/{sample_id}")
def quality_decision(offering_id: int, sample_id: int, payload: QualityDecision, user: dict = Depends(require_controller)):
    with ops_workspace(write=True) as cursor:
        cursor.execute("""SELECT q.script_id,q.state,q.evaluation_revision,e.state AS eval_state,e.revision,e.last_submission
            FROM coe_quality_samples q JOIN coe_evaluations e ON e.script_id=q.script_id
            WHERE q.id=%s AND q.offering_id=%s""", (sample_id, offering_id))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Quality check not found.")
        if row["state"] not in ("open", "flagged"):
            raise HTTPException(409, "This quality check is closed.")
        if payload.action == "return":
            if row["eval_state"] != "approved" or row["revision"] != row["evaluation_revision"]:
                raise HTTPException(409, "The sampled evaluation has changed.")
            if database._table_exists(cursor, "coe_marks_batches"):
                cursor.execute("SELECT state FROM coe_marks_batches WHERE offering_id=%s", (offering_id,))
                batch = cursor.fetchone()
                if batch and batch["state"] != "draft":
                    raise HTTPException(409, "Reopen the marks batch before returning this evaluation.")
            submission = json_object(row["last_submission"]) or {}
            submission.pop("moderation", None)
            cursor.execute("""UPDATE coe_evaluations SET state='returned',revision=revision+1,note=%s,total=%s,last_submission=%s
                WHERE script_id=%s""", (payload.note, submission.get("total"), json.dumps(submission),row["script_id"]))
        state = {"clear": "cleared", "flag": "flagged", "return": "returned"}[payload.action]
        cursor.execute("UPDATE coe_quality_samples SET state=%s,note=%s WHERE id=%s", (state,payload.note,sample_id))
        audit(cursor, offering_id, user, "Quality check " + state,
              {"script_id": row["script_id"], "sample_id": sample_id, "note": payload.note})
        return {"state": state}
