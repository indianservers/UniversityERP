"""Native SMS app entry points; campaign, template and bridge APIs remain shared."""
from FeeTerms import active_concession_sql
from fastapi import APIRouter, Depends, Body, Query, HTTPException, Request, Response
from typing import Literal
import base64
from mobile_sync_cache import snapshots, matches_etag
import database
from AuthRouter import require_roles
from SearchStudentRouter import search_students
from MegaCommunicationRouter import get_meta
from MegaCommunicationRouter import preview_fee_reminders
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/mobile/sms", tags=["Android SMS"],
                   dependencies=[Depends(require_roles("admin"))])


def fee_head_balances(year):
    connection = database.get_db_connection()
    if not connection:
        raise HTTPException(503, "Database unavailable")
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(f"""SELECT ledger.Stud_ID, ledger.head, SUM(ledger.amount) AS balance
            FROM (
                SELECT Stud_ID, Type AS head, SUM(Amount) AS amount FROM fees_studentfeesstructure WHERE AcademicYear=%s GROUP BY Stud_ID, Type
                UNION ALL SELECT Stud_ID, Type AS head, -SUM(Amount_Paid) AS amount FROM fees_feestransactions WHERE AcademicYear=%s GROUP BY Stud_ID, Type
                UNION ALL SELECT Stud_ID, Feetype AS head, -SUM(Amount) AS amount FROM fee_consessions WHERE AcademicYear=%s AND {active_concession_sql()} GROUP BY Stud_ID, Feetype
            ) ledger INNER JOIN studfulldetails s ON s.Stud_ID=ledger.Stud_ID
            WHERE COALESCE(s.Deactive,0)=0 AND EXISTS (
                SELECT 1 FROM fees_feestructure fs WHERE fs.Course=s.Course AND fs.Type=ledger.head
                AND fs.AcademicYear=%s AND COALESCE(fs.AddToDue,0)=1 AND (
                    COALESCE(NULLIF(TRIM(fs.StudSeatType),''),'ALL')='ALL'
                    OR (LOWER(TRIM(fs.StudSeatType))='hostel' AND COALESCE(s.Hostler,0)=1)
                    OR TRIM(fs.StudSeatType)=COALESCE(s.Seattype,'')
                )
            ) GROUP BY ledger.Stud_ID, ledger.head""", (year, year, year, year))
        result = {}
        for row in cursor.fetchall():
            result.setdefault(str(row["Stud_ID"]), {})[row["head"]] = float(row.get("balance") or 0)
        return result
    finally:
        connection.close()


@router.get("/bootstrap")
def bootstrap(user: dict = Depends(require_roles("admin"))):
    return {**get_meta(user=user), "api_version": 1,
            "endpoints": {"students": "/api/mobile/sms/students",
                          "previews": "/api/mega-communication/preview/",
                          "templates": "/api/admin/templates/messages",
                          "bridge": "/api/sms-bridge"}}


@router.post("/students")
def students(filters: dict = Body(default={}), offset: int = Query(0, ge=0),
             limit: int = Query(100, ge=1, le=250)):
    result = search_students(filters)
    # Do not expose identity numbers, health data or home addresses to the SMS app.
    keys = ("Stud_ID", "AdmnNo", "Stud_Name", "Course", "Section", "MobileNumber")
    return {"status": "success", "total_count": result["total_count"],
            "offset": offset, "limit": limit,
            "data": [{key: row.get(key) for key in keys}
                     for row in result["data"][offset:offset + limit]]}


@router.get("/groups")
def groups():
    connection = database.get_db_connection()
    if not connection:
        raise HTTPException(503, "Database unavailable")
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT DISTINCT Course, Section FROM primarydata_sections ORDER BY Course, Section")
        result = {}
        for row in cursor.fetchall():
            if row.get("Course") and row.get("Section"):
                result.setdefault(row["Course"], []).append(row["Section"])
        return {"sections_by_course": result}
    finally:
        connection.close()


@router.post("/recipients")
def bulk_recipients(filters: dict = Body(default={}), include_fees: bool = Query(False),
                    user: dict = Depends(require_roles("admin"))):
    """One complete matching cohort; never silently limit bulk sending to a page."""
    result = search_students(filters)
    if result["total_count"] > 10000:
        raise HTTPException(413, "Select a class or section with no more than 10,000 students")
    keys = ("Stud_ID", "AdmnNo", "Stud_Name", "Course", "Section", "MobileNumber", "Father_Name", "Mother_Name")
    rows = [{key: row.get(key) for key in keys} for row in result["data"]]
    if include_fees:
        year = get_meta(user=user)["current_academic_year"]
        fees = preview_fee_reminders(academic_year=year, course=str(filters.get("Course") or ""),
            section=str(filters.get("Section") or ""), audience="student", fee_heads=[], user=user)["rows"]
        by_id = {str(row["Stud_ID"]): row for row in fees}
        heads = fee_head_balances(year)
        for row in rows:
            summary = by_id.get(str(row["Stud_ID"]), {})
            per_head = heads.get(str(row["Stud_ID"]), {})
            row.update(balance=summary.get("balance", 0), fee_heads=", ".join(head for head, amount in per_head.items() if amount > 0), academic_year=year, fee_balances=per_head)
    return {"status": "success", "total_count": result["total_count"],
            "data": rows}


class ContactCorrection(BaseModel):
    mobile_number: str = Field(pattern=r"^\+?[0-9]{10,15}$", max_length=16)
    expected_mobile: str | None = Field(default=None, max_length=45)


@router.patch("/students/{stud_id}/contact")
def correct_contact(stud_id: str, payload: ContactCorrection, user: dict = Depends(require_roles("admin"))):
    connection = database.get_db_connection()
    if not connection:
        raise HTTPException(503, "Database unavailable")
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT MobileNumber FROM studfulldetails WHERE Stud_ID=%s FOR UPDATE", (stud_id,))
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(404, "Student not found")
        if payload.expected_mobile is not None and (row.get("MobileNumber") or "") != payload.expected_mobile:
            raise HTTPException(409, "This contact changed. Reload the student before editing.")
        cursor.execute("UPDATE studfulldetails SET MobileNumber=%s WHERE Stud_ID=%s", (payload.mobile_number, stud_id))
        connection.commit()
        snapshots.invalidate(_sync_tenant(), "students")
        from app_logging import log_backend_event
        log_backend_event("mobile_student_contact_corrected", stud_id=stud_id, actor=user.get("username", ""))
        return {"status": "success", "mobile_number": payload.mobile_number}
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@router.get("/dashboard")
def dashboard(user: dict = Depends(require_roles("admin"))):
    from SmsBridgeRouter import get_overview
    meta = get_meta(user=user)
    fees = preview_fee_reminders(academic_year=meta["current_academic_year"], course="", section="", audience="student", fee_heads=[], user=user)["rows"]
    bridge = get_overview(limit=12, user=user)
    return {"academic_year": meta["current_academic_year"], "pending_students": len(fees),
            "pending_amount": sum(float(row.get("balance") or 0) for row in fees),
            "summary": bridge["summary"], "recent_messages": bridge["messages"],
            "connected_device_keys": [row["device_key"] for row in bridge["devices"] if row["connection_status"] == "connected"]}


@router.get("/channels")
def channels():
    connection = database.get_db_connection()
    if not connection:
        raise HTTPException(503, "Database unavailable")
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT sender_phone, access_token FROM whatsapp_api_settings WHERE id=1 LIMIT 1")
        row = cursor.fetchone() or {}
        return {"sms": True, "whatsapp_phone": True,
                "whatsapp_business_configured": bool(row.get("sender_phone") and row.get("access_token"))}
    finally:
        connection.close()


def _sync_tenant():
    from request_context import get_tenant_id, get_school_id
    return str(get_tenant_id() or get_school_id() or "local")


def _sync_resource(resource, user):
    if resource == "bootstrap":
        return bootstrap(user=user)
    if resource == "groups":
        return groups()
    connection = database.get_db_connection()
    if not connection:
        raise HTTPException(503, "Database unavailable")
    try:
        cursor = connection.cursor(dictionary=True)
        if resource == "profile":
            cursor.execute("SELECT school_name, sub_line, logo FROM school_profile WHERE id=1 LIMIT 1")
            row = cursor.fetchone() or {}
            return {"status": "success", "data": {
                "school_name": row.get("school_name") or "",
                "sub_line": row.get("sub_line") or "",
                "logo_base64": base64.b64encode(row["logo"]).decode("ascii") if row.get("logo") else "",
            }}
        # A complete, minimal communication roster. Replacing it atomically on the
        # phone also removes deleted/deactivated students without retaining PII.
        cursor.execute("""SELECT Stud_ID, AdmnNo, Stud_Name, Course, Section,
            MobileNumber, Father_Name, Mother_Name FROM studfulldetails
            WHERE COALESCE(Deactive,0)=0 ORDER BY Stud_ID""")
        rows = cursor.fetchall()
        return {"status": "success", "total_count": len(rows), "data": rows}
    finally:
        connection.close()


@router.get("/sync/{resource}")
def sync_resource(resource: Literal["bootstrap", "groups", "profile", "students"], request: Request,
                  user: dict = Depends(require_roles("admin"))):
    payload, tag = snapshots.get(_sync_tenant(), resource, lambda: _sync_resource(resource, user),
                                 force="no-cache" in request.headers.get("cache-control", "").lower())
    headers = {"ETag": tag, "Cache-Control": "private, no-cache", "Vary": "Cookie"}
    if matches_etag(request.headers.get("if-none-match"), tag):
        return Response(status_code=304, headers=headers)
    return Response(content=payload, media_type="application/json", headers=headers)
