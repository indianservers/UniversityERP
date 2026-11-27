"""Faculty notifications and exam desk handover."""
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException

from CollegeAcademicsRouter import ShortCode, workspace
from COEEvaluationRouter import evaluator_script
from COERouter import audit
from COEScansRouter import check_paper, require_controller, require_evaluator, require_intake

router = APIRouter(prefix="/api/coe", tags=["COE follow-up"])
EXAM_ZONE = ZoneInfo("Asia/Kolkata")


@router.get("/evaluation/inbox")
def inbox(user: dict = Depends(require_evaluator)):
    with workspace(coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT n.id,n.script_id,n.event,n.created_at,n.read_at,s.opened_at,o.name,p.code
            FROM coe_faculty_inbox n JOIN coe_scripts s ON s.id=n.script_id
            JOIN coe_scan_batches b ON b.id=s.batch_id
            JOIN college_exam_offerings o ON o.id=n.offering_id JOIN college_subjects p ON p.id=o.subject_id
            JOIN coe_paper_duties d ON d.offering_id=o.id AND d.user_id=n.evaluator_id AND d.role='coe_evaluator'
            WHERE n.evaluator_id=%s AND s.evaluator_id=n.evaluator_id AND b.status='approved' AND s.withdrawn=0
            ORDER BY n.read_at IS NULL DESC,n.id DESC LIMIT 30""", (user["id"],))
        return cursor.fetchall()


@router.post("/evaluation/scripts/{script_id}/opened")
def opened(script_id: int, user: dict = Depends(require_evaluator)):
    with workspace(write=True, coe=True, coe_scans=True, coe_evaluation=True) as cursor:
        evaluator_script(cursor, user, script_id)
        cursor.execute("UPDATE coe_scripts SET opened_at=COALESCE(opened_at,CURRENT_TIMESTAMP) WHERE id=%s", (script_id,))
        cursor.execute("""UPDATE coe_faculty_inbox SET read_at=CURRENT_TIMESTAMP
            WHERE script_id=%s AND evaluator_id=%s AND read_at IS NULL""", (script_id,user["id"]))
        return {"opened": True}


@router.get("/scans/papers/{offering_id}/reported-issues")
def scan_issues(offering_id: int, user: dict = Depends(require_intake)):
    with workspace(coe=True, coe_scans=True, coe_issues=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("""SELECT i.id,i.script_id,i.page,i.kind,i.note,s.batch_id,b.status,
            r.username,r.acknowledged_at
            FROM coe_scan_issues i JOIN coe_scripts s ON s.id=i.script_id JOIN coe_scan_batches b ON b.id=s.batch_id
            LEFT JOIN coe_scan_issue_receipts r ON r.issue_id=i.id
            WHERE i.offering_id=%s AND i.resolved_at IS NULL AND i.kind<>'marks_correction'
            AND s.withdrawn=0 ORDER BY r.acknowledged_at IS NULL DESC,i.id DESC LIMIT 50""", (offering_id,))
        return cursor.fetchall()


@router.post("/scans/papers/{offering_id}/reported-issues/{issue_id}/acknowledge")
def acknowledge_issue(offering_id: int, issue_id: int, user: dict = Depends(require_intake)):
    with workspace(write=True, coe=True, coe_scans=True, coe_issues=True) as cursor:
        check_paper(cursor, offering_id, user)
        cursor.execute("""SELECT script_id FROM coe_scan_issues WHERE id=%s AND offering_id=%s
            AND resolved_at IS NULL AND kind<>'marks_correction'""", (issue_id,offering_id))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, "Open scan issue not found.")
        cursor.execute("INSERT IGNORE INTO coe_scan_issue_receipts (issue_id,username) VALUES (%s,%s)", (issue_id,user["username"]))
        if cursor.rowcount:
            audit(cursor, offering_id, user, "Scan issue acknowledged", {"script_id":row["script_id"],"issue_id":issue_id})
        return {"acknowledged": True}


@router.get("/follow-up/{year}")
def follow_up(year: ShortCode, user: dict = Depends(require_controller)):
    today = datetime.now(EXAM_ZONE).date()
    with workspace(coe=True, coe_scans=True, coe_evaluation=True, coe_issues=True) as cursor:
        cursor.execute("""SELECT o.id,o.name,p.code,p.title,
            (SELECT COUNT(*) FROM coe_scan_batches b WHERE b.offering_id=o.id AND b.status='returned') AS returned,
            (SELECT COUNT(*) FROM coe_scan_exceptions x WHERE x.offering_id=o.id AND x.status='missing') AS missing,
            (SELECT COUNT(*) FROM coe_scan_issues i WHERE i.offering_id=o.id AND i.resolved_at IS NULL
                AND i.kind<>'marks_correction') AS issues,
            (SELECT COUNT(*) FROM coe_scripts s WHERE s.offering_id=o.id AND s.withdrawn=0) AS scanned,
            (SELECT COUNT(*) FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
                WHERE s.offering_id=o.id AND s.withdrawn=0 AND s.evaluator_id IS NOT NULL
                AND b.status='approved') AS assigned,
            (SELECT COUNT(*) FROM coe_evaluations e WHERE e.offering_id=o.id AND e.state='approved') AS evaluated,
            (SELECT COUNT(*) FROM coe_scripts s JOIN coe_scan_batches b ON b.id=s.batch_id
                LEFT JOIN coe_evaluations e ON e.script_id=s.id WHERE s.offering_id=o.id AND s.withdrawn=0
                AND s.evaluator_id IS NOT NULL AND b.status='approved' AND s.due_date<%s
                AND COALESCE(e.state,'') NOT IN ('approved','submitted','escalated')) AS overdue
            FROM college_exam_offerings o JOIN college_subjects p ON p.id=o.subject_id
            WHERE o.academic_year=%s AND (o.exam_authority IS NULL OR o.exam_authority<>'affiliated')
            ORDER BY o.name,p.code,o.id""",(today,year))
        papers = cursor.fetchall()
        cursor.execute("SELECT after_id,started_at FROM coe_shift_checkpoints WHERE user_id=%s AND academic_year=%s",(user["id"],year))
        shift = cursor.fetchone()
        cursor.execute("""SELECT a.id,a.actor,a.action,a.created_at,o.id AS offering_id,o.name,p.code
            FROM coe_audit a JOIN college_exam_offerings o ON o.id=a.offering_id
            JOIN college_subjects p ON p.id=o.subject_id WHERE o.academic_year=%s
            AND (o.exam_authority IS NULL OR o.exam_authority<>'affiliated')
            AND (CASE WHEN %s IS NULL THEN a.created_at >= %s ELSE a.id > %s END)
            ORDER BY a.id DESC LIMIT 40""",(year,shift and shift["after_id"],today,shift and shift["after_id"]))
        return {"date":today,"papers":papers,"activity":cursor.fetchall(),"shift":shift and shift["started_at"]}


@router.post("/follow-up/{year}/start-shift")
def start_shift(year: ShortCode, user: dict = Depends(require_controller)):
    with workspace(write=True, coe=True, coe_scans=True) as cursor:
        cursor.execute("""SELECT COALESCE(MAX(a.id),0) AS latest FROM coe_audit a
            JOIN college_exam_offerings o ON o.id=a.offering_id WHERE o.academic_year=%s
            AND (o.exam_authority IS NULL OR o.exam_authority<>'affiliated')""", (year,))
        latest = cursor.fetchone()["latest"]
        cursor.execute("""INSERT INTO coe_shift_checkpoints (user_id,academic_year,after_id) VALUES (%s,%s,%s)
            ON DUPLICATE KEY UPDATE after_id=%s,started_at=CURRENT_TIMESTAMP""", (user["id"],year,latest,latest))
        return {"started": True}
