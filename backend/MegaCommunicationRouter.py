from typing import Optional
import json
import hashlib
import hmac
import os
from datetime import date, datetime, timezone

from FeeTerms import active_concession_sql
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

import database
from AuthRouter import get_current_user, require_roles
from college_communication import CAMPAIGNS as COLLEGE_CAMPAIGNS, campaign_rows, college_mode

router = APIRouter(prefix="/api/mega-communication", tags=["Mega Communication"])

QUEUE_STATUSES = {"draft", "waiting", "queued", "sent", "failed"}
SUPPORTED_CHANNELS = {"portal", "sms", "whatsapp", "parent_app", "email", "all"}
SUPPORTED_AUDIENCES = {"student", "parent", "faculty"}


@router.get("/contacts/faculty")
def faculty_communication_contacts(user: dict = Depends(require_roles("admin", "faculty", "cashier", "examsmanager", "staff"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""SELECT Facultyid AS faculty_id,
            TRIM(CONCAT(COALESCE(Faculty_Name,''), ' ', COALESCE(Last_Name,''))) AS name,
            MobileNo AS mobile, email, department, Designation AS designation
            FROM faculty WHERE COALESCE(CAST(Active AS UNSIGNED),1)=1
            ORDER BY Faculty_Name, Last_Name, Facultyid""")
        return {"contacts": cursor.fetchall()}
    finally:
        conn.close()


def _has_column(cursor, table_name: str, column_name: str) -> bool:
    cursor.execute(f"SHOW COLUMNS FROM `{table_name}` LIKE %s", (column_name,))
    return _fetchone_and_drain(cursor) is not None


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


class QueueRecipientPayload(BaseModel):
    faculty_id: str = ""
    stud_id: str = ""
    stud_name: str = ""
    course: str = ""
    section: str = ""
    exam_name: str = ""
    recipient_name: str = ""
    recipient_role: str = ""
    parent_username: str = ""
    mobile_number: str = ""
    email: str = ""
    subject: str = ""
    message: str = ""
    info_note: str = ""
    attachment_json: str = ""


class QueueCreatePayload(BaseModel):
    confirmed: bool = False
    academic_year: str = ""
    campaign_type: str = ""
    audience: str
    channel: str
    delivery_channels: list[str] = []
    subject: str = ""
    message: str
    status: str = "waiting"
    workspace_mode: str = ""
    source_type: str = ""
    source_ref: str = ""
    attachment_json: str = ""
    scheduled_at: Optional[datetime] = None
    recipients: list[QueueRecipientPayload] = []


class QueueUpdatePayload(BaseModel):
    mobile_number: str = ""
    status: str = ""


class QueueProcessPayload(BaseModel):
    queue_ids: list[int] = []


class QueueDeletePayload(BaseModel):
    queue_ids: list[int] = []


class ProviderDeliveryEvent(BaseModel):
    """Normalized callback accepted from configured email/SMS/WhatsApp providers."""
    queue_id: int
    channel: str
    status: str
    provider_message_id: str = ""
    detail: str = ""


def _provider_webhook_secret() -> str:
    return str(os.getenv("ERP_COMMUNICATION_WEBHOOK_SECRET", "")).strip()


def _verify_provider_signature(request: Request, raw_body: bytes) -> None:
    secret = _provider_webhook_secret()
    if len(secret) < 32:
        raise HTTPException(status_code=503, detail="Provider webhook reconciliation is not configured")
    supplied = str(request.headers.get("x-erp-signature", "")).strip().lower()
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid provider webhook signature")


@router.post("/provider/webhook")
async def provider_delivery_webhook(request: Request):
    """Reconcile provider outcomes into the existing queue receipt ledger.

    Providers should POST the normalized ProviderDeliveryEvent JSON and sign the
    exact request body with HMAC-SHA256 in X-ERP-Signature. The endpoint is
    tenant-resolved by the existing request middleware and never publishes or
    edits academic/application data.
    """
    raw_body = await request.body()
    _verify_provider_signature(request, raw_body)
    try:
        payload = ProviderDeliveryEvent.model_validate_json(raw_body)
    except Exception as exc:
        raise HTTPException(status_code=422, detail="Invalid provider delivery event") from exc
    channel = _normalize_text(payload.channel).lower()
    status = _normalize_text(payload.status).lower()
    if channel not in {"email", "sms", "whatsapp", "portal", "parent_app"}:
        raise HTTPException(status_code=422, detail="Unsupported delivery channel")
    if status not in {"accepted", "delivered", "failed", "bounced", "rejected", "read"}:
        raise HTTPException(status_code=422, detail="Unsupported delivery status")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM mega_communication_queue WHERE id=%s LIMIT 1", (payload.queue_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Communication queue item not found")
        _record_delivery_receipt(cursor, payload.queue_id, channel, status,
                                 _normalize_text(payload.detail)[:1000],
                                 _normalize_text(payload.provider_message_id)[:255])
        conn.commit()
        return {"status": "success", "queue_id": payload.queue_id, "channel": channel, "receipt_status": status}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail="Provider delivery reconciliation failed") from exc
    finally:
        conn.close()


class SendCampaignPayload(BaseModel):
    academic_year: str = ""
    campaign_type: str = ""
    audience: str
    channel: str
    delivery_channels: list[str] = []
    subject: str = ""
    message: str
    recipient_ids: list[str] = []
    workspace_mode: str = ""
    source_type: str = ""
    source_ref: str = ""
    attachment_json: str = ""
    recipients: list[dict] = []


def ensure_mega_communication_tables(connection) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS mega_communication_queue (
                id INT AUTO_INCREMENT PRIMARY KEY,
                batch_id VARCHAR(64) NOT NULL,
                campaign_type VARCHAR(50) NOT NULL,
                audience VARCHAR(20) NOT NULL,
                channel VARCHAR(20) NOT NULL,
                delivery_channels_json TEXT NULL,
                subject VARCHAR(255) NULL,
                template_message TEXT NULL,
                rendered_message TEXT NOT NULL,
                workspace_mode VARCHAR(40) NULL,
                source_type VARCHAR(40) NULL,
                source_ref VARCHAR(100) NULL,
                attachment_json LONGTEXT NULL,
                stud_id VARCHAR(50) NULL,
                stud_name VARCHAR(255) NULL,
                course VARCHAR(100) NULL,
                section VARCHAR(50) NULL,
                exam_name VARCHAR(150) NULL,
                recipient_name VARCHAR(255) NULL,
                recipient_role VARCHAR(50) NULL,
                parent_username VARCHAR(100) NULL,
                mobile_number VARCHAR(30) NULL,
                email VARCHAR(255) NULL,
                info_note TEXT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'draft',
                error_message TEXT NULL,
                created_by VARCHAR(100) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                sent_at DATETIME NULL,
                INDEX idx_mega_queue_status (status),
                INDEX idx_mega_queue_stud (stud_id),
                INDEX idx_mega_queue_batch (batch_id),
                INDEX idx_mega_queue_audience (audience)
            )
            """
        )
        cursor.execute("""CREATE TABLE IF NOT EXISTS mega_communication_delivery_receipts (
            id BIGINT PRIMARY KEY AUTO_INCREMENT, queue_id INT NOT NULL,
            channel VARCHAR(20) NOT NULL, status VARCHAR(20) NOT NULL,
            provider_message_id VARCHAR(255) NULL, detail TEXT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_mega_delivery(queue_id, channel),
            INDEX idx_mega_delivery_status(status, updated_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        extra_columns = {
            "scheduled_at": "ALTER TABLE mega_communication_queue ADD COLUMN scheduled_at DATETIME NULL",
            "delivery_channels_json": "ALTER TABLE mega_communication_queue ADD COLUMN delivery_channels_json TEXT NULL AFTER channel",
            "workspace_mode": "ALTER TABLE mega_communication_queue ADD COLUMN workspace_mode VARCHAR(40) NULL AFTER rendered_message",
            "source_type": "ALTER TABLE mega_communication_queue ADD COLUMN source_type VARCHAR(40) NULL AFTER workspace_mode",
            "source_ref": "ALTER TABLE mega_communication_queue ADD COLUMN source_ref VARCHAR(100) NULL AFTER source_type",
            "attachment_json": "ALTER TABLE mega_communication_queue ADD COLUMN attachment_json LONGTEXT NULL AFTER source_ref",
        }
        for column_name, sql in extra_columns.items():
            if not _has_column(cursor, "mega_communication_queue", column_name):
                cursor.execute(sql)
        connection.commit()
    finally:
        cursor.close()

    from WhatsAppInboxRouter import ensure_tables
    ensure_tables(connection)


def ensure_student_deactive_column(connection) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
        if _fetchone_and_drain(cursor) is None:
            cursor.execute("ALTER TABLE studfulldetails ADD COLUMN Deactive TINYINT(1) NOT NULL DEFAULT 0")
            connection.commit()
    finally:
        cursor.close()


def _comm_server_error(message: str = "Communication operation failed") -> HTTPException:
    return HTTPException(status_code=500, detail=message)


def _record_delivery_receipt(cursor, queue_id, channel, status, detail="", provider_message_id=""):
    cursor.execute("""INSERT INTO mega_communication_delivery_receipts
        (queue_id,channel,status,provider_message_id,detail) VALUES (%s,%s,%s,%s,%s)
        ON DUPLICATE KEY UPDATE status=VALUES(status),
        detail=VALUES(detail), provider_message_id=COALESCE(VALUES(provider_message_id), provider_message_id), updated_at=CURRENT_TIMESTAMP""",
        (queue_id, channel, status, provider_message_id or None, detail or None))


def _fetch_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone()
        return row["AcademicYear"] if row and row.get("AcademicYear") else ""
    except Exception:
        return ""


def _attendance_date_candidates(raw_date: str) -> list[str]:
    value = _normalize_text(raw_date)
    if not value:
        return []
    parts = value.split("-")
    if len(parts) == 3 and len(parts[0]) == 4:
        yyyy, mm, dd = parts
        return list(dict.fromkeys([value, f"{dd}-{mm}-{yyyy}", f"{dd}/{mm}/{yyyy}"]))
    if len(parts) == 3 and len(parts[2]) == 4:
        dd, mm, yyyy = parts
        return list(dict.fromkeys([f"{yyyy}-{mm}-{dd}", value, f"{dd}/{mm}/{yyyy}"]))
    parts = value.split("/")
    if len(parts) == 3 and len(parts[2]) == 4:
        dd, mm, yyyy = parts
        return list(dict.fromkeys([f"{yyyy}-{mm}-{dd}", value, f"{dd}-{mm}-{yyyy}"]))
    return [value]


def _sanitize_status(value: str, default: str = "waiting") -> str:
    normalized = str(value or "").strip().lower()
    return normalized if normalized in QUEUE_STATUSES else default


def _normalize_text(value) -> str:
    return str(value or "").strip()


def _normalize_channel(value: str) -> str:
    normalized = _normalize_text(value).lower()
    return normalized if normalized in SUPPORTED_CHANNELS else "whatsapp"


def _normalize_channel_list(values) -> list[str]:
    if not values:
        return []
    normalized: list[str] = []
    seen: set[str] = set()
    for value in values:
        channel = _normalize_channel(value)
        if channel not in seen:
            seen.add(channel)
            normalized.append(channel)
    return normalized


def _serialize_json_value(value) -> str:
    if value in (None, "", [], {}):
        return ""
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return ""
        try:
            json.loads(text)
            return text
        except Exception:
            return json.dumps({"value": text})
    return json.dumps(value, ensure_ascii=False)


def _parse_json_list(value) -> list:
    text = _normalize_text(value)
    if not text:
        return []
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _fetch_parent_usernames(cursor, stud_id: str) -> list[str]:
    cursor.execute("SELECT DISTINCT parent_username FROM Parent_Student_Map WHERE stud_id = %s", (stud_id,))
    return [row["parent_username"] for row in cursor.fetchall() if row.get("parent_username")]


def _fetch_parent_contacts(cursor, stud_id: str, father_name: str = "", mother_name: str = "") -> list[dict]:
    parent_usernames = _fetch_parent_usernames(cursor, stud_id)
    contacts: list[dict] = []
    used_labels: set[str] = set()

    for idx, username in enumerate(parent_usernames):
        cursor.execute(
            """
            SELECT username, COALESCE(first_name, '') AS first_name, COALESCE(last_name, '') AS last_name,
                   COALESCE(mobile1, '') AS mobile1, COALESCE(mobile2, '') AS mobile2,
                   COALESCE(email, '') AS email
            FROM Parent_Details
            WHERE username = %s
            """,
            (username,),
        )
        parent_row = cursor.fetchone() or {}
        mobile1 = _normalize_text(parent_row.get("mobile1"))
        mobile2 = _normalize_text(parent_row.get("mobile2"))
        full_name = " ".join(part for part in [parent_row.get("first_name"), parent_row.get("last_name")] if part).strip()

        parent_options = [
            ("father", father_name or full_name or "Father", mobile1),
            ("mother", mother_name or full_name or "Mother", mobile2),
        ]
        if not mobile1 and not mobile2 and username:
            parent_options = [("parent", full_name or username, username)]

        for role, display_name, mobile_number in parent_options:
            if not mobile_number:
                continue
            label = role
            if label in used_labels:
                label = f"parent_{idx + 1}_{role}"
            used_labels.add(label)
            contacts.append(
                {
                    "label": role.title() if role in {"father", "mother"} else "Parent",
                    "recipient_role": role,
                    "recipient_name": display_name,
                    "parent_username": username,
                    "mobile_number": mobile_number,
                    "email": parent_row.get("email") or "",
                    "selected": True,
                }
            )

    return contacts


def _attach_parent_contacts(cursor, rows: list[dict], audience: str) -> list[dict]:
    for row in rows:
        row["audience"] = audience
        if audience == "parent":
            row["parent_contacts"] = _fetch_parent_contacts(
                cursor,
                row["Stud_ID"],
                row.get("Father_Name") or "",
                row.get("Mother_Name") or "",
            )
            row["parent_usernames"] = _fetch_parent_usernames(cursor, row["Stud_ID"])
        else:
            row["parent_usernames"] = []
            row["parent_contacts"] = []
    return rows


def _build_queue_response_row(row: dict) -> dict:
    return {
        "id": row.get("id"),
        "batch_id": row.get("batch_id") or "",
        "campaign_type": row.get("campaign_type") or "",
        "audience": row.get("audience") or "",
        "channel": row.get("channel") or "",
        "delivery_channels": _parse_json_list(row.get("delivery_channels_json")),
        "subject": row.get("subject") or "",
        "template_message": row.get("template_message") or "",
        "rendered_message": row.get("rendered_message") or "",
        "workspace_mode": row.get("workspace_mode") or "",
        "source_type": row.get("source_type") or "",
        "source_ref": row.get("source_ref") or "",
        "attachment_json": row.get("attachment_json") or "",
        "stud_id": row.get("stud_id") or "",
        "stud_name": row.get("stud_name") or "",
        "course": row.get("course") or "",
        "section": row.get("section") or "",
        "exam_name": row.get("exam_name") or "",
        "recipient_name": row.get("recipient_name") or "",
        "recipient_role": row.get("recipient_role") or "",
        "parent_username": row.get("parent_username") or "",
        "mobile_number": row.get("mobile_number") or "",
        "email": row.get("email") or "",
        "info_note": row.get("info_note") or "",
        "status": row.get("status") or "draft",
        "error_message": row.get("error_message") or "",
        "created_by": row.get("created_by") or "",
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
        "sent_at": row.get("sent_at"),
        "scheduled_at": row.get("scheduled_at"),
    }


def _validate_common_payload(channel: str, audience: str, message: str) -> None:
    if not _normalize_text(message):
        raise HTTPException(status_code=400, detail="Message is required")
    if _normalize_channel(channel) not in SUPPORTED_CHANNELS:
        raise HTTPException(status_code=400, detail="Unsupported channel selected")
    if audience not in SUPPORTED_AUDIENCES:
        raise HTTPException(status_code=400, detail="Unsupported audience selected")


def _require_queue_create_role(user: dict, payload: QueueCreatePayload) -> None:
    role = user.get("role")
    if role == "admin":
        return
    is_fee_receipt = (
        role == "cashier"
        and _normalize_text(payload.workspace_mode) == "fee_payment"
        and _normalize_text(payload.campaign_type) == "fee_receipt"
        and _normalize_text(payload.source_type) == "fee_receipt"
    )
    if is_fee_receipt:
        return
    raise HTTPException(status_code=403, detail="Forbidden: admin role required")


def _college_contacts(cursor, student_id, campaign, channel):
    alert = "exam_alerts" if campaign == "college_marks" else "attendance_alerts"
    permission = "can_view_exams" if campaign == "college_marks" else "can_view_attendance"
    preference = {"email": "email_enabled", "sms": "sms_enabled", "whatsapp": "whatsapp_enabled"}.get(channel)
    cursor.execute(f"""SELECT DISTINCT p.username, p.first_name, p.last_name, p.mobile1, p.mobile2, p.email
        FROM Parent_Student_Map m JOIN Parent_Details p ON p.username=m.parent_username
        LEFT JOIN Parent_Preferences pref ON pref.parent_username=p.username
        WHERE m.stud_id=%s AND COALESCE(p.is_active,1)=1
          AND COALESCE(m.{permission},1)=1 AND COALESCE(pref.{alert},1)=1
          AND NOT EXISTS (SELECT 1 FROM Parent_Consents consent
              WHERE consent.parent_username=p.username AND consent.stud_id=m.stud_id
                AND LOWER(consent.consent_type) IN (%s,%s,%s,'communication')
                AND consent.consent_status <> 'accepted')
        {f"AND COALESCE(pref.{preference},1)=1" if preference else ""}
        ORDER BY p.username""", (student_id, "exam" if campaign == "college_marks" else "attendance", alert, channel))
    contacts = []
    for parent in cursor.fetchall():
        name = " ".join(filter(None, (parent["first_name"], parent["last_name"]))) or "Parent"
        if channel == "email" and not parent["email"]:
            continue
        mobiles = [""]
        if channel in {"sms", "whatsapp"}:
            from WhatsAppFees import normalize_phone

            mobiles = []
            for raw in (parent["mobile1"], parent["mobile2"]):
                try:
                    mobile = normalize_phone(raw, "91")
                except ValueError:
                    continue
                if mobile not in mobiles:
                    mobiles.append(mobile)
        for mobile in mobiles:
            contacts.append({"label": "Parent", "recipient_name": name, "recipient_role": "parent",
                             "parent_username": parent["username"], "mobile_number": mobile,
                             "email": parent["email"] or "", "selected": False})
    return contacts


@router.get("/preview/college")
def preview_college_campaign(campaign: str, academic_year: str, channel: str, on_date: date | None = None,
                             exam: str = "", course: str = "", section: str = "",
                             from_date: date | None = None, student_id: str = "",
                             user: dict = Depends(require_roles("admin"))):
    if channel not in {"portal", "email", "sms", "whatsapp"}:
        raise HTTPException(422, "Choose a parent delivery channel.")
    from CollegeAcademicsRouter import workspace

    with workspace() as cursor:
        rows = campaign_rows(cursor, campaign, academic_year, on_date, exam.strip(), course, section,
                             student_ids=(student_id,) if student_id else (), from_date=from_date)
        for student_id, row in rows.items():
            row["parent_contacts"] = _college_contacts(cursor, student_id, campaign, channel)
        return {"rows": list(rows.values())}


def _validate_college_target(cursor, campaign, channel, recipient):
    if not any(
        contact["parent_username"] == recipient["parent_username"]
        and (channel != "email" or contact["email"] == recipient["email"])
        and (channel not in {"sms", "whatsapp"} or contact["mobile_number"] == recipient["mobile_number"])
        for contact in _college_contacts(cursor, recipient["stud_id"], campaign, channel)
    ):
        raise HTTPException(400, "Select a linked parent with an enabled destination for this channel.")


def _college_source_date(campaign, reference):
    if campaign == "college_marks":
        return None
    try:
        return date.fromisoformat(reference.rsplit("/", 1)[-1] if campaign == "college_subject_attendance" else reference)
    except ValueError as exc:
        raise HTTPException(422, "Select a valid attendance date.") from exc


def _college_start_date(campaign, reference):
    if campaign != "college_subject_attendance" or "/" not in reference:
        return None
    return _college_source_date("college_daily_absence", reference.split("/", 1)[0])


@router.get("/meta")
def get_meta(user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        current_year = _fetch_current_academic_year(cursor)
        cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]
        return {
            "status": "success",
            "current_academic_year": current_year,
            "college_mode": college_mode(cursor),
            "courses": courses,
            "campaign_types": [
                {"id": "absentees", "label": "Absentees Alert"},
                {"id": "fee_reminders", "label": "Fee Reminder"},
                {"id": "exam_results", "label": "Exam Result"},
                {"id": "greetings", "label": "Greetings / Birthday"},
            ],
            "channels": ["portal", "sms", "whatsapp", "parent_app", "email", "all"],
            "audiences": ["student", "parent"],
        }
    finally:
        conn.close()


@router.get("/exams")
def list_exam_names(
    course: str = Query(...),
    academic_year: str = Query(""),
    section: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    course = _normalize_text(course)
    if not course:
        raise HTTPException(status_code=400, detail="Course is required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        resolved_year = academic_year or _fetch_current_academic_year(cursor)
        sql = """
            SELECT DISTINCT Exam
            FROM Exams_Marks
            WHERE Course = %s AND AcademicYear = %s
        """
        params: list[str] = [course, resolved_year]
        if section:
            sql += " AND Section = %s"
            params.append(section)
        sql += " ORDER BY Exam"
        cursor.execute(sql, tuple(params))
        exams = [row["Exam"] for row in cursor.fetchall() if row.get("Exam")]
        return {"status": "success", "course": course, "academic_year": resolved_year, "exams": exams}
    finally:
        conn.close()


@router.get("/preview/absentees")
def preview_absentees(
    on_date: str = Query(...),
    course: str = Query(""),
    section: str = Query(""),
    audience: str = Query("parent"),
    user: dict = Depends(require_roles("admin")),
):
    date_candidates = _attendance_date_candidates(on_date)
    if not date_candidates:
        raise HTTPException(status_code=400, detail="Date is required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_student_deactive_column(conn)
        date_placeholders = ", ".join(["%s"] * len(date_candidates))
        sql = f"""
            SELECT DISTINCT
                s.Stud_ID, s.Stud_Name, s.Course, s.Section, s.MobileNumber, s.Father_Name, s.Mother_Name,
                a.On_Date
            FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_Id
            INNER JOIN stud_attendance_course c
               ON c.Course = s.Course
               AND c.Section = s.Section
               AND c.On_Date = a.On_Date
            WHERE a.On_Date IN ({date_placeholders})
              AND COALESCE(s.Deactive, 0) = 0
        """
        params: list[str] = list(date_candidates)
        if course:
            sql += " AND s.Course = %s"
            params.append(course)
        if section:
            sql += " AND s.Section = %s"
            params.append(section)
        sql += """
            AND (
                COALESCE(a.I, 0) + COALESCE(a.II, 0) + COALESCE(a.III, 0) + COALESCE(a.IV, 0) +
                COALESCE(a.V, 0) + COALESCE(a.VI, 0) + COALESCE(a.VII, 0) + COALESCE(a.VIII, 0) +
                COALESCE(a.IX, 0) + COALESCE(a.X, 0) + COALESCE(a.XI, 0) + COALESCE(a.XII, 0)
            ) > 0
            ORDER BY s.Course, s.Section, s.Stud_Name
        """
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall()
        return {"status": "success", "rows": _attach_parent_contacts(cursor, rows, audience)}
    finally:
        conn.close()


@router.get("/preview/fee-reminders")
def preview_fee_reminders(
    academic_year: str = Query(""),
    course: str = Query(""),
    section: str = Query(""),
    audience: str = Query("parent"),
    fee_heads: list[str] = Query(default=[]),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or _fetch_current_academic_year(cursor)
        sql = f"""
            SELECT
                s.Stud_ID, s.Stud_Name, s.Course, s.Section, s.MobileNumber, s.Father_Name, s.Mother_Name,
                COALESCE(f.TotalFee, 0) AS total_fee,
                COALESCE(p.total_paid, 0) AS total_paid,
                COALESCE(c.total_concession, 0) AS total_concession,
                COALESCE(f.fee_heads, '') AS fee_heads,
                (COALESCE(f.TotalFee, 0) - COALESCE(p.total_paid, 0) - COALESCE(c.total_concession, 0)) AS balance
            FROM studfulldetails s
            INNER JOIN (
                SELECT sf.Stud_ID, SUM(sf.Amount) AS TotalFee, GROUP_CONCAT(DISTINCT sf.Type ORDER BY sf.Type SEPARATOR ', ') AS fee_heads
                FROM fees_studentfeesstructure sf
                INNER JOIN studfulldetails sd ON sd.Stud_ID = sf.Stud_ID
                WHERE sf.AcademicYear = %s
                  AND EXISTS (
                      SELECT 1
                      FROM fees_feestructure fs
                      WHERE fs.Course = sf.Course
                        AND fs.Type = sf.Type
                        AND fs.AcademicYear = sf.AcademicYear
                        AND COALESCE(fs.AddToDue, 0) = 1
                        AND (
                            COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                            OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND COALESCE(sd.Hostler, 0) = 1)
                            OR TRIM(fs.StudSeatType) = COALESCE(sd.Seattype, '')
                        )
                  )
                GROUP BY sf.Stud_ID
            ) f ON f.Stud_ID = s.Stud_ID
            LEFT JOIN (
                SELECT t.Stud_ID, SUM(t.Amount_Paid) AS total_paid
                FROM fees_feestransactions t
                INNER JOIN studfulldetails sd ON sd.Stud_ID = t.Stud_ID
                WHERE t.AcademicYear = %s
                  AND EXISTS (
                      SELECT 1
                      FROM fees_feestructure fs
                      WHERE fs.Course = sd.Course
                        AND fs.Type = t.Type
                        AND fs.AcademicYear = t.AcademicYear
                        AND COALESCE(fs.AddToDue, 0) = 1
                        AND (
                            COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                            OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND COALESCE(sd.Hostler, 0) = 1)
                            OR TRIM(fs.StudSeatType) = COALESCE(sd.Seattype, '')
                        )
                  )
                GROUP BY t.Stud_ID
            ) p ON p.Stud_ID = s.Stud_ID
            LEFT JOIN (
                SELECT cc.Stud_ID, SUM(cc.Amount) AS total_concession
                FROM fee_consessions cc
                INNER JOIN studfulldetails sd ON sd.Stud_ID = cc.Stud_ID
                WHERE cc.AcademicYear = %s AND {active_concession_sql("cc")}
                  AND EXISTS (
                      SELECT 1
                      FROM fees_feestructure fs
                      WHERE fs.Course = sd.Course
                        AND fs.Type = cc.Feetype
                        AND fs.AcademicYear = cc.AcademicYear
                        AND COALESCE(fs.AddToDue, 0) = 1
                        AND (
                            COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                            OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND COALESCE(sd.Hostler, 0) = 1)
                            OR TRIM(fs.StudSeatType) = COALESCE(sd.Seattype, '')
                        )
                  )
                GROUP BY cc.Stud_ID
            ) c ON c.Stud_ID = s.Stud_ID
            WHERE (COALESCE(f.TotalFee, 0) - COALESCE(p.total_paid, 0) - COALESCE(c.total_concession, 0)) > 0
              AND COALESCE(s.Deactive, 0) = 0
        """
        selected_heads = list(dict.fromkeys(head.strip() for head in fee_heads if head.strip()))
        params: list[str] = []
        for alias, column in (("sf", "Type"), ("t", "Type"), ("cc", "Feetype")):
            marker = f"WHERE {alias}.AcademicYear = %s"
            params.append(resolved_year)
            if selected_heads:
                sql = sql.replace(marker, marker + f" AND {alias}.{column} IN (" + ",".join(["%s"] * len(selected_heads)) + ")", 1)
                params.extend(selected_heads)
        if course:
            sql += " AND s.Course = %s"
            params.append(course)
        if section:
            sql += " AND s.Section = %s"
            params.append(section)
        sql += " ORDER BY balance DESC, s.Course, s.Section, s.Stud_Name"
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall()
        rows = _attach_parent_contacts(cursor, rows, audience)
        for row in rows:
            row["academic_year"] = resolved_year
        return {"status": "success", "rows": rows, "academic_year": resolved_year, "selected_fee_heads": selected_heads}
    finally:
        conn.close()


@router.get("/preview/exam-results")
def preview_exam_results(
    course: str = Query(...),
    exam: str = Query(...),
    academic_year: str = Query(""),
    section: str = Query(""),
    audience: str = Query("parent"),
    stud_id: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    course = _normalize_text(course)
    exam = _normalize_text(exam)
    if not course:
        raise HTTPException(status_code=400, detail="Course is required")
    if not exam:
        raise HTTPException(status_code=400, detail="Exam name is required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or _fetch_current_academic_year(cursor)
        sql = """
            SELECT
                e.Stud_ID, e.Stud_Name, e.Course, e.Section, s.MobileNumber, s.Father_Name, s.Mother_Name, e.Exam,
                e.`Paper-1`, e.`Paper-2`, e.`Paper-3`, e.`Paper-4`, e.`Paper-5`, e.`Paper-6`,
                e.`Paper-7`, e.`Paper-8`, e.`Paper-9`, e.`Paper-10`, e.`Paper-11`, e.`Paper-12`
            FROM Exams_Marks e
            INNER JOIN studfulldetails s ON s.Stud_ID = e.Stud_ID
            WHERE e.Course = %s AND e.Exam = %s AND e.AcademicYear = %s
              AND COALESCE(s.Deactive, 0) = 0
        """
        params: list[str] = [course, exam, resolved_year]
        if section:
            sql += " AND e.Section = %s"
            params.append(section)
        if stud_id:
            sql += " AND e.Stud_ID = %s"
            params.append(stud_id)
        sql += " ORDER BY e.Section, e.Stud_Name"
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall()
        rows = _attach_parent_contacts(cursor, rows, audience)
        if stud_id:
            for row in rows:
                for contact in row.get("parent_contacts", []):
                    if contact.get("parent_username"):
                        cursor.execute("SELECT email FROM Parent_Details WHERE username=%s", (contact["parent_username"],))
                        details = cursor.fetchone() or {}
                        contact["email"] = details.get("email") or ""
        for row in rows:
            paper_total = 0.0
            for idx in range(1, 13):
                value = row.get(f"Paper-{idx}")
                try:
                    paper_total += float(value or 0)
                except Exception:
                    pass
            row["total_marks"] = round(paper_total, 2)
            row["Percentage"] = ""
            row["Grade"] = ""
            row["academic_year"] = resolved_year
        return {"status": "success", "rows": rows, "academic_year": resolved_year}
    finally:
        conn.close()


@router.get("/preview/greetings")
def preview_greetings(
    kind: str = Query("birthday"),
    on_date: str = Query(""),
    course: str = Query(""),
    section: str = Query(""),
    audience: str = Query("parent"),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_student_deactive_column(conn)
        rows = []
        if kind == "birthday" and on_date:
            day_month = on_date[8:10] + "-" + on_date[5:7]
            sql = """
                SELECT Stud_ID, Stud_Name, Course, Section, MobileNumber, DOB, Father_Name, Mother_Name
                FROM studfulldetails
                WHERE (TRIM(CAST(DOB AS CHAR)) LIKE %s OR TRIM(CAST(DOB AS CHAR)) LIKE %s) AND COALESCE(Deactive, 0) = 0
            """
            # Legacy records use DD-MM-YYYY; native/web date inputs use YYYY-MM-DD.
            params: list[str] = [f"{day_month}%", f"____-{on_date[5:10]}%"]
            if course:
                sql += " AND Course = %s"
                params.append(course)
            if section:
                sql += " AND Section = %s"
                params.append(section)
            sql += " ORDER BY Course, Section, Stud_Name"
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall()
        else:
            sql = """
                SELECT Stud_ID, Stud_Name, Course, Section, MobileNumber, Father_Name, Mother_Name
                FROM studfulldetails
                WHERE 1=1 AND COALESCE(Deactive, 0) = 0
            """
            params: list[str] = []
            if course:
                sql += " AND Course = %s"
                params.append(course)
            if section:
                sql += " AND Section = %s"
                params.append(section)
            sql += " ORDER BY Course, Section, Stud_Name LIMIT 250"
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall()
        return {"status": "success", "rows": _attach_parent_contacts(cursor, rows, audience)}
    finally:
        conn.close()


@router.get("/queue")
def list_queue(
    status: str = Query(""),
    campaign_type: str = Query(""),
    limit: int = Query(200, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor(dictionary=True)
        sql = "SELECT * FROM mega_communication_queue WHERE 1=1"
        params: list[object] = []
        if status:
            sql += " AND status = %s"
            params.append(_sanitize_status(status, "draft"))
        if campaign_type:
            sql += " AND campaign_type = %s"
            params.append(_normalize_text(campaign_type))
        sql += " ORDER BY id DESC LIMIT %s"
        params.append(limit)
        cursor.execute(sql, tuple(params))
        rows = [_build_queue_response_row(row) for row in cursor.fetchall()]
        return {"status": "success", "rows": rows}
    finally:
        conn.close()


@router.get("/queue/{queue_id}/receipts")
def delivery_receipts(queue_id: int, user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""SELECT channel,status,provider_message_id,detail,created_at,updated_at
            FROM mega_communication_delivery_receipts WHERE queue_id=%s ORDER BY channel""", (queue_id,))
        return {"status": "success", "queue_id": queue_id, "receipts": cursor.fetchall()}
    finally:
        conn.close()


@router.get("/queue/receipts/summary")
def delivery_receipt_summary(user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""SELECT channel,status,COUNT(*) AS total
            FROM mega_communication_delivery_receipts GROUP BY channel,status
            ORDER BY channel,status""")
        counts = cursor.fetchall()
        cursor.execute("""SELECT queue_id,channel,status,provider_message_id,detail,updated_at
            FROM mega_communication_delivery_receipts
            WHERE status IN ('failed','rejected') ORDER BY updated_at DESC LIMIT 50""")
        failures = cursor.fetchall()
        return {"status": "success", "counts": counts, "recent_failures": failures}
    finally:
        conn.close()


def _validate_attendance_target(cursor, payload, recipient):
    """Recheck destinations in the active tenant database before queue insertion."""
    import re
    from WhatsAppFees import normalize_phone
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", payload.source_ref):
        raise HTTPException(400, "Attendance date is required")
    try:
        datetime.strptime(payload.source_ref, "%Y-%m-%d")
    except ValueError as exc:
        raise HTTPException(400, "Invalid attendance date") from exc
    if payload.scheduled_at:
        raise HTTPException(400, "Attendance must be refreshed at send time; snapshot scheduling is unsupported")
    if not 1 <= len(recipient.message.strip()) <= 4096:
        raise HTTPException(400, "Attendance messages must contain 1 to 4096 characters")
    if re.search(r"{{|}}", recipient.message):
        raise HTTPException(400, "Resolve all attendance template placeholders")
    try:
        mobile = normalize_phone(recipient.mobile_number, "91")
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    if payload.audience == "faculty":
        cursor.execute("SELECT MobileNo FROM faculty WHERE Facultyid=%s AND COALESCE(CAST(Active AS UNSIGNED),1)=1", (recipient.faculty_id,))
        staff = cursor.fetchone()
        if not staff or normalize_phone(staff.get("MobileNo"), "91") != mobile:
            raise HTTPException(400, "Recipient must match an active staff contact")
        return
    if not recipient.stud_id:
        raise HTTPException(400, "Personalized attendance requires a student")
    cursor.execute("SELECT MobileNumber FROM studfulldetails WHERE Stud_ID=%s AND COALESCE(Deactive,0)=0", (recipient.stud_id,))
    student = cursor.fetchone()
    if not student:
        raise HTTPException(400, "Student is unavailable")
    cursor.execute("""SELECT a.Stud_Id FROM stud_attendance_abscents a
        INNER JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
        INNER JOIN stud_attendance_course c ON c.Course=s.Course AND c.Section=s.Section AND c.On_Date=a.On_Date
        WHERE a.Stud_Id=%s AND a.On_Date=%s AND (COALESCE(a.`I`,0) + COALESCE(a.`II`,0) + COALESCE(a.`III`,0) + COALESCE(a.`IV`,0) + COALESCE(a.`V`,0) + COALESCE(a.`VI`,0) + COALESCE(a.`VII`,0) + COALESCE(a.`VIII`,0) + COALESCE(a.`IX`,0) + COALESCE(a.`X`,0) + COALESCE(a.`XI`,0) + COALESCE(a.`XII`,0)) > 0 LIMIT 1""", (recipient.stud_id, payload.source_ref))
    if not cursor.fetchone():
        raise HTTPException(400, "Refresh saved attendance before sending")
    if recipient.recipient_role == "student":
        if normalize_phone(student.get("MobileNumber"), "91") != mobile:
            raise HTTPException(400, "Student mobile does not match the student record")
        return
    cursor.execute("""SELECT d.mobile1, d.mobile2, COALESCE(d.is_active,1) AS is_active
        FROM Parent_Student_Map m INNER JOIN Parent_Details d ON d.username=m.parent_username
        WHERE m.stud_id=%s AND m.parent_username=%s""", (recipient.stud_id, recipient.parent_username))
    parent = cursor.fetchone()
    if not parent or not parent["is_active"]:
        raise HTTPException(400, "Parent is not an active contact for this student")
    numbers = []
    for raw in (parent.get("mobile1"), parent.get("mobile2")):
        try:
            numbers.append(normalize_phone(raw, "91"))
        except ValueError:
            pass
    if mobile not in numbers:
        raise HTTPException(400, "Parent mobile does not match the linked contact")
    cursor.execute("SHOW TABLES LIKE 'Parent_Preferences'")
    if cursor.fetchone():
        preference = "sms_enabled" if payload.channel == "sms" else "whatsapp_enabled"
        cursor.execute(f"SELECT {preference} AS channel_enabled, attendance_alerts, quiet_hours FROM Parent_Preferences WHERE parent_username=%s", (recipient.parent_username,))
        preferences = cursor.fetchone()
        if preferences and (not preferences["channel_enabled"] or not preferences["attendance_alerts"]):
            raise HTTPException(400, "This parent has opted out of attendance alerts for this channel")
        if preferences and preferences.get("quiet_hours"):
            raise HTTPException(400, "Parent quiet hours require review in the parent communication workspace")
    cursor.execute("SHOW TABLES LIKE 'Parent_Consents'")
    if cursor.fetchone():
        cursor.execute("""SELECT consent_status FROM Parent_Consents WHERE parent_username=%s
            AND stud_id=%s AND LOWER(consent_type) IN ('attendance','attendance_alerts',%s,'communication')""", (recipient.parent_username, recipient.stud_id, payload.channel))
        if any(row["consent_status"] != "accepted" for row in cursor.fetchall()):
            raise HTTPException(400, "Attendance communication consent is not accepted")


@router.post("/queue")
def add_to_queue(payload: QueueCreatePayload, user: dict = Depends(get_current_user)):
    _require_queue_create_role(user, payload)
    college_campaign = payload.campaign_type in COLLEGE_CAMPAIGNS or payload.source_type == "college_academics"
    if college_campaign and (
        user.get("role") != "admin" or payload.campaign_type not in COLLEGE_CAMPAIGNS
        or payload.source_type != "college_academics" or payload.audience != "parent"
        or (payload.delivery_channels or [payload.channel]) != [payload.channel]
        or payload.channel not in {"portal", "email", "sms", "whatsapp"}
        or payload.status not in {"waiting", "queued", "draft"}
    ):
        raise HTTPException(422, "Choose one supported parent channel for the college campaign.")
    if payload.source_type == "student_performance":
        if not payload.confirmed:
            raise HTTPException(422, "Explicit confirmation is required before queuing a parent performance message.")
        channels = payload.delivery_channels or [payload.channel]
        if len(channels) != 1 or channels[0] not in {"portal", "parent_app", "sms", "whatsapp", "email"}:
            raise HTTPException(422, "Choose one supported parent delivery channel.")
        if payload.audience != "parent" or len(payload.recipients) != 1:
            raise HTTPException(422, "Select exactly one verified parent contact.")
    _validate_common_payload(payload.channel, payload.audience, payload.message)
    if payload.audience == "faculty":
        if (payload.delivery_channels or [payload.channel]) != ["whatsapp"]:
            raise HTTPException(status_code=400, detail="Faculty messages currently support WhatsApp only")
        if payload.campaign_type not in {"greetings", "monthly", "attendance"}:
            raise HTTPException(status_code=400, detail="Choose greetings, monthly update or attendance for faculty")
        if any(row.stud_id or row.parent_username for row in payload.recipients):
            raise HTTPException(status_code=400, detail="Faculty recipients cannot contain student or parent identifiers")
    if not payload.recipients:
        raise HTTPException(status_code=400, detail="Select at least one recipient")
    scheduled_at = validate_scheduled_at(payload.scheduled_at)
    if len(payload.recipients) > 500:
        raise HTTPException(status_code=400, detail="Review no more than 500 recipients at once")
    if payload.workspace_mode == 'wa_web_style':
        import re
        from WhatsAppFees import normalize_phone
        for recipient in payload.recipients:
            try:
                normalize_phone(recipient.mobile_number, '91')
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            if re.search(r'\{\{[^}]+\}\}|\[[^\]]*(missing|unavailable|not selected)[^\]]*\]', recipient.subject + '\n' + recipient.message, re.I):
                raise HTTPException(status_code=400, detail="Resolve missing personalization before queuing")
            if recipient.attachment_json:
                try:
                    metadata = json.loads(recipient.attachment_json)
                    if not isinstance(metadata, dict):
                        raise ValueError('Attachment metadata must be an object')
                    for attachment in metadata.get('attachments', []):
                        if attachment.get('student_id') and attachment['student_id'] != recipient.stud_id:
                            raise ValueError('A student document belongs to another recipient')
                except (ValueError, TypeError, AttributeError) as exc:
                    raise HTTPException(status_code=400, detail=str(exc)) from exc


    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    attendance_lock = None
    try:
        # Immediate receipt notifications use existing queue columns only.
        if not (database.is_production_safe_mode() and payload.source_type == "fee_receipt" and not scheduled_at):
            ensure_mega_communication_tables(conn)
        cursor = conn.cursor(dictionary=True)
        if college_campaign:
            college_rows = campaign_rows(
                cursor, payload.campaign_type, payload.academic_year,
                _college_source_date(payload.campaign_type, payload.source_ref), payload.source_ref,
                student_ids=tuple({recipient.stud_id for recipient in payload.recipients}),
                from_date=_college_start_date(payload.campaign_type, payload.source_ref),
            )
        if payload.source_type == "attendance" or payload.campaign_type == "college_daily_absence":
            import hashlib
            cursor.execute("SELECT DATABASE() AS tenant_db")
            tenant_db = cursor.fetchone()["tenant_db"]
            attendance_lock = "attendance:" + hashlib.sha256((tenant_db + payload.source_ref).encode()).hexdigest()[:48]
            cursor.execute("SELECT GET_LOCK(%s, 10) AS acquired", (attendance_lock,))
            if not cursor.fetchone()["acquired"]:
                raise HTTPException(409, "Another attendance batch is being submitted; review history before retrying")
        batch_id = f"MQ{user.get('id', 1)}{len(payload.recipients)}"
        queue_status = _sanitize_status(payload.status, "waiting")
        channel = _normalize_channel(payload.channel)
        delivery_channels = _normalize_channel_list(payload.delivery_channels)
        if not delivery_channels:
            delivery_channels = [channel] if channel != "all" else ["whatsapp", "sms", "parent_app", "email"]
        created_by = _normalize_text(user.get("username") or user.get("id") or "admin")
        created_count = 0
        created_ids = []

        for recipient in payload.recipients:
            if college_campaign:
                academic_row = college_rows.get(recipient.stud_id)
                if not academic_row or academic_row["college_summary"] not in recipient.message:
                    raise HTTPException(409, "Reload the current college records before adding messages to the queue.")
                _validate_college_target(cursor, payload.campaign_type, channel, recipient.model_dump())
                recipient.info_note = academic_row["college_summary"]
                recipient.stud_name = academic_row["Stud_Name"] or ""
                recipient.course = academic_row["Course"] or ""
                recipient.section = academic_row["Section"] or ""
                recipient.exam_name = academic_row["Exam"]
                if payload.campaign_type == "college_daily_absence":
                    cursor.execute("""SELECT id FROM mega_communication_queue
                        WHERE source_type='college_academics' AND campaign_type=%s AND source_ref=%s
                        AND stud_id=%s AND channel=%s AND parent_username=%s
                        AND (status NOT IN ('draft','failed') OR (status='failed' AND info_note=%s))
                        AND (%s NOT IN ('sms','whatsapp') OR mobile_number=%s) LIMIT 1""",
                        (payload.campaign_type, payload.source_ref, recipient.stud_id, channel,
                         recipient.parent_username, recipient.info_note, channel, recipient.mobile_number))
                    if cursor.fetchone():
                        raise HTTPException(409, "An absence alert already exists for this destination. Check Message Queue.")
            if payload.source_type == "attendance":
                _validate_attendance_target(cursor, payload, recipient)
                cursor.execute("""SELECT id FROM mega_communication_queue WHERE source_type='attendance'
                    AND source_ref=%s AND COALESCE(stud_id,'')=%s AND mobile_number=%s
                    AND status NOT IN ('draft','failed') AND (audience <> 'faculty' OR rendered_message=%s) LIMIT 1""", (payload.source_ref, recipient.stud_id, recipient.mobile_number, recipient.message))
                if cursor.fetchone():
                    continue
            if payload.source_type == "student_performance":
                preview = preview_exam_results(course=recipient.course, exam=recipient.exam_name,
                    academic_year=payload.academic_year, section=recipient.section, audience="parent",
                    stud_id=recipient.stud_id, user=user)
                contacts = [contact for row in preview["rows"] for contact in row.get("parent_contacts", [])]
                channels = payload.delivery_channels or [payload.channel]
                if not any(
                    ("whatsapp" not in channels and "sms" not in channels or c.get("mobile_number") and c.get("mobile_number") == recipient.mobile_number)
                    and ("email" not in channels or c.get("email") and c.get("email") == recipient.email)
                    and (not set(channels).intersection({"portal", "parent_app"}) or c.get("parent_username") and c.get("parent_username") == recipient.parent_username)
                    for c in contacts
                ):
                    raise HTTPException(422, "Recipient must match the student's registered parent contact for this channel.")
            rendered_message = _normalize_text(recipient.message or payload.message)
            if payload.audience == "faculty":
                cursor.execute("SELECT Facultyid FROM faculty WHERE Facultyid=%s AND COALESCE(CAST(Active AS UNSIGNED),1)=1", (recipient.faculty_id,))
                if not cursor.fetchone():
                    raise HTTPException(status_code=400, detail="Select an active faculty recipient")
            rendered_subject = _normalize_text(recipient.subject or payload.subject)
            recipient_attachment_json = _serialize_json_value(recipient.attachment_json) or _serialize_json_value(payload.attachment_json)
            if college_campaign:
                recipient_attachment_json = json.dumps({
                    "academic_year": payload.academic_year,
                    "college_parameters": [recipient.stud_name, payload.source_ref, recipient.info_note],
                })
            if payload.source_type == "attendance" and payload.audience == "faculty":
                attendance_metadata = json.loads(recipient_attachment_json or "{}")
                attendance_metadata["attendance_staff_id"] = recipient.faculty_id
                recipient_attachment_json = json.dumps(attendance_metadata)
            if not rendered_message:
                continue
            if payload.campaign_type == "fee_reminders" and "whatsapp" in delivery_channels:
                from FeePaymentRouter import get_fee_summary
                summary = get_fee_summary(recipient.stud_id, payload.academic_year, user)
                balance = sum(max(0, item["Balance"]) for item in summary["fee_data"])
                if balance <= 0:
                    continue
                recipient_attachment_json = json.dumps({"fee_event": "pending", "parameters": [summary["student"]["name"], f"{balance:.2f}"]})
            cursor.execute(
                """
                INSERT INTO mega_communication_queue (
                    batch_id, campaign_type, audience, channel, delivery_channels_json, subject, template_message, rendered_message,
                    workspace_mode, source_type, source_ref, attachment_json,
                    stud_id, stud_name, course, section, exam_name, recipient_name, recipient_role,
                    parent_username, mobile_number, email, info_note, status, created_by
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    batch_id,
                    _normalize_text(payload.campaign_type),
                    payload.audience,
                    channel,
                    _serialize_json_value(delivery_channels),
                    rendered_subject,
                    _normalize_text(payload.message),
                    rendered_message,
                    _normalize_text(payload.workspace_mode),
                    _normalize_text(payload.source_type),
                    "faculty-" + recipient.faculty_id if payload.audience == "faculty" and payload.source_type != "attendance" else _normalize_text(payload.source_ref),
                    recipient_attachment_json,
                    _normalize_text(recipient.stud_id),
                    _normalize_text(recipient.stud_name),
                    _normalize_text(recipient.course),
                    _normalize_text(recipient.section),
                    _normalize_text(recipient.exam_name),
                    _normalize_text(recipient.recipient_name),
                    _normalize_text(recipient.recipient_role),
                    _normalize_text(recipient.parent_username),
                    _normalize_text(recipient.mobile_number),
                    _normalize_text(recipient.email),
                    _normalize_text(recipient.info_note),
                    queue_status,
                    created_by,
                ),
            )
            created_count += 1
            created_ids.append(cursor.lastrowid)

        if scheduled_at:
            # Scope the schedule to the exact rows inserted by this request.
            for queue_id in created_ids:
                cursor.execute("UPDATE mega_communication_queue SET scheduled_at=%s WHERE id=%s", (scheduled_at, queue_id))
        conn.commit()
        return {
            "status": "success",
            "queue_ids": created_ids,
            "message": f"Added {created_count} recipient target(s) to queue.",
            "created_count": created_count,
            "batch_id": batch_id,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _comm_server_error("Unable to add messages to queue right now") from exc
    finally:
        if attendance_lock:
            try:
                release_cursor = conn.cursor()
                release_cursor.execute("SELECT RELEASE_LOCK(%s)", (attendance_lock,))
                release_cursor.fetchall()
                release_cursor.close()
            except Exception:
                pass
        conn.close()


@router.put("/queue/{queue_id}")
def update_queue_item(queue_id: int, payload: QueueUpdatePayload, user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")

    updates = []
    params: list[object] = []
    if payload.mobile_number != "":
        updates.append("mobile_number = %s")
        params.append(_normalize_text(payload.mobile_number))
    if payload.status != "":
        updates.append("status = %s")
        params.append(_sanitize_status(payload.status, "draft"))
        updates.append("error_message = CASE WHEN %s = 'failed' THEN error_message ELSE NULL END")
        params.append(_sanitize_status(payload.status, "draft"))
    if not updates:
        raise HTTPException(status_code=400, detail="No queue changes were provided")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor()
        params.append(queue_id)
        cursor.execute(
            f"UPDATE mega_communication_queue SET {', '.join(updates)}, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
            tuple(params),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Queue item not found")
        conn.commit()
        return {"status": "success", "message": "Queue item updated"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _comm_server_error("Unable to update queue item right now") from exc
    finally:
        conn.close()


@router.post("/queue/process")
def process_queue(payload: QueueProcessPayload, user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    if not payload.queue_ids:
        raise HTTPException(status_code=400, detail="Select queue rows first")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        admin_id = user.get("id", 1)

        placeholders = ", ".join(["%s"] * len(payload.queue_ids))
        cursor.execute(
            f"""
            SELECT * FROM mega_communication_queue
            WHERE id IN ({placeholders})
              AND status IN ('draft', 'waiting', 'queued', 'failed')
              AND (scheduled_at IS NULL OR scheduled_at <= UTC_TIMESTAMP())
            ORDER BY id
            """,
            tuple(payload.queue_ids),
        )
        queue_rows = cursor.fetchall()
        sent_count = 0
        failed_count = 0

        for row in queue_rows:
            full_message = _normalize_text(
                f"{_normalize_text(row.get('subject'))}\n{_normalize_text(row.get('rendered_message'))}".strip()
            )
            try:
                if row.get("source_type") == "college_academics":
                    cursor.execute("SELECT * FROM mega_communication_queue WHERE id=%s FOR UPDATE", (row["id"],))
                    row = cursor.fetchone()
                    if not row or row["status"] == "sent":
                        conn.commit()
                        continue
                    campaign, reference, channel = row["campaign_type"], row["source_ref"], row["channel"]
                    academic_year = json.loads(row["attachment_json"])["academic_year"]
                    latest = campaign_rows(cursor, campaign, academic_year,
                                           _college_source_date(campaign, reference), reference,
                                           student_ids=(row["stud_id"],), from_date=_college_start_date(campaign, reference)).get(row["stud_id"])
                    if not latest or latest["college_summary"] != row["info_note"]:
                        raise ValueError("College records changed. Preview and queue an updated message.")
                    _validate_college_target(cursor, campaign, channel, row)
                    if channel == "email":
                        from email_service import enabled, send_email

                        if not enabled():
                            raise ValueError("Email delivery is disabled. Enable the SMTP integration first.")
                        email_message_id = send_email(row["email"], row["subject"] or "College update", row["rendered_message"])
                        _record_delivery_receipt(cursor, row["id"], "email", "accepted", "SMTP accepted", email_message_id)
                    elif channel == "sms":
                        from anyio import from_thread
                        from SmsBridgeRouter import QueueSmsPayload, SmsRecipientPayload, queue_messages
                        result = from_thread.run(queue_messages, QueueSmsPayload(
                            require_live=True, client_request_id=f'college-{row["id"]}', batch_label=row["subject"] or "College update",
                            recipients=[SmsRecipientPayload(recipient_name=row["recipient_name"],
                                mobile_number="+" + row["mobile_number"], message_body=row["rendered_message"],
                                reference_id=row["stud_id"], metadata={"mega_queue_id": row["id"]})],
                        ), user)
                        sms = result["messages"][0]
                        cursor.execute("UPDATE mega_communication_queue SET info_note=%s WHERE id=%s",
                                       ("Handed to SMS Bridge. Track " + sms["message_uuid"], row["id"]))
                    if channel in {"email", "sms"}:
                        cursor.execute("""UPDATE mega_communication_queue
                            SET status='sent', error_message=NULL, sent_at=NOW() WHERE id=%s""", (row["id"],))
                        _record_delivery_receipt(cursor, row["id"], channel, "accepted", row.get("info_note", ""))
                        conn.commit()
                        sent_count += 1
                        continue
                if row.get("source_type") == "attendance":
                    attendance_metadata = json.loads(row.get("attachment_json") or "{}")
                    target = QueueRecipientPayload(
                        faculty_id=attendance_metadata.get("attendance_staff_id", ""),
                        stud_id=row.get("stud_id") or "",
                        parent_username=row.get("parent_username") or "",
                        recipient_role=row.get("recipient_role") or "",
                        mobile_number=row.get("mobile_number") or "",
                        message=row.get("rendered_message") or "",
                    )
                    attendance_context = QueueCreatePayload(
                        audience=row["audience"], channel=row["channel"], message=target.message,
                        source_ref=row.get("source_ref") or "", source_type="attendance",
                    )
                    _validate_attendance_target(cursor, attendance_context, target)
                channels = _parse_json_list(row.get("delivery_channels_json")) or [row.get("channel")]
                if any(channel not in {'sms', 'whatsapp', 'portal', 'parent_app'} for channel in channels):
                    raise ValueError('Choose SMS, WhatsApp or the school portal for delivery.')
                if "sms" in channels:
                    from anyio import from_thread
                    from SmsBridgeRouter import QueueSmsPayload, SmsRecipientPayload, _queue_messages

                    cursor.execute("SELECT status FROM mega_communication_queue WHERE id=%s FOR UPDATE", (row["id"],))
                    current = cursor.fetchone()
                    if not current or current["status"] == "sent":
                        continue
                    mobile = row["mobile_number"] or ""
                    if row.get("source_type") == "attendance":
                        from WhatsAppFees import normalize_phone

                        mobile = "+" + normalize_phone(mobile, "91")
                    result = from_thread.run(lambda: _queue_messages(QueueSmsPayload(
                        require_live=True, client_request_id=f'communication-{row["id"]}',
                        batch_label=row["subject"] or "Communication Center",
                        recipients=[SmsRecipientPayload(
                            recipient_name=row["recipient_name"] or "",
                            mobile_number=mobile,
                            message_body=row["rendered_message"],
                            reference_id=row["stud_id"] or "",
                            metadata={"mega_queue_id": row["id"]},
                        )],
                    ), user, request_owner="communication"))
                    sms = result["messages"][0]
                    if sms["status"] in {"invalid_number", "no_mobile_number", "no_device"}:
                        raise ValueError("SMS Bridge could not queue this recipient. Check the mobile number.")
                    cursor.execute("UPDATE mega_communication_queue SET info_note=%s WHERE id=%s",
                                   ("Handed to SMS Bridge. Track " + sms["message_uuid"], row["id"]))
                if "whatsapp" in channels:
                    from WhatsAppFees import send_whatsapp
                    # Hold the row lock through provider acceptance to prevent concurrent sends.
                    cursor.execute("SELECT status FROM mega_communication_queue WHERE id=%s FOR UPDATE", (row["id"],))
                    current = cursor.fetchone()
                    if current and current["status"] == "sent":
                        continue
                    message_id = send_whatsapp(cursor, row)
                    cursor.execute("UPDATE mega_communication_queue SET info_note=%s WHERE id=%s", ("Meta accepted: " + message_id, row["id"]))
                if not set(channels).intersection({"portal", "parent_app"}):
                    cursor.execute("UPDATE mega_communication_queue SET status='sent', error_message=NULL, sent_at=NOW() WHERE id=%s", (row["id"],))
                    for channel in channels:
                        _record_delivery_receipt(cursor, row["id"], channel, "accepted", row.get("info_note", ""))
                    conn.commit()
                    sent_count += 1
                    continue
                if row.get("audience") == "parent":
                    parent_username = _normalize_text(row.get("parent_username"))
                    recipient_type = "by_username" if parent_username else "by_student"
                    recipient_value = parent_username or _normalize_text(row.get("stud_id"))
                    cursor.execute(
                        """
                        INSERT INTO Parent_Notifications (sender_id, message, recipient_type, recipient_value, is_active)
                        VALUES (%s, %s, %s, %s, 1)
                        """,
                        (admin_id, full_message, recipient_type, recipient_value),
                    )
                    notification_id = cursor.lastrowid
                    if parent_username:
                        target_usernames = [parent_username]
                    else:
                        target_usernames = _fetch_parent_usernames(cursor, _normalize_text(row.get("stud_id")))
                    for username in target_usernames:
                        cursor.execute(
                            """
                            INSERT IGNORE INTO Parent_Notification_Read_Status (notification_id, parent_username, is_read)
                            VALUES (%s, %s, 0)
                            """,
                            (notification_id, username),
                        )
                else:
                    stud_id = _normalize_text(row.get("stud_id"))
                    cursor.execute(
                        """
                        INSERT INTO School_Notifications (sender_id, message, target_type, target_value, is_active)
                        VALUES (%s, %s, 'student', %s, 1)
                        """,
                        (admin_id, full_message, stud_id),
                    )
                    notification_id = cursor.lastrowid
                    cursor.execute(
                        """
                        INSERT IGNORE INTO Notification_Read_Status (notification_id, stud_id, is_read)
                        VALUES (%s, %s, 0)
                        """,
                        (notification_id, stud_id),
                    )

                cursor.execute(
                    """
                    UPDATE mega_communication_queue
                    SET status = 'sent', error_message = NULL, sent_at = NOW(), updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                    """,
                    (row["id"],),
                )
                for channel in channels:
                    _record_delivery_receipt(cursor, row["id"], channel, "accepted", row.get("info_note", ""))
                sent_count += 1
                if row.get("source_type") == "college_academics":
                    conn.commit()
            except Exception as row_exc:
                cursor.execute(
                    """
                    UPDATE mega_communication_queue
                    SET status = 'failed', error_message = %s, updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                    """,
                    (_normalize_text(str(row_exc))[:1000], row["id"]),
                )
                receipt_channel = row.get("channel") or "unknown"
                _record_delivery_receipt(cursor, row["id"], receipt_channel, "failed", _normalize_text(str(row_exc))[:1000])
                failed_count += 1
                if row.get("source_type") == "college_academics":
                    conn.commit()

        conn.commit()
        return {
            "status": "success",
            "message": f"Processed {sent_count} queue message(s).",
            "sent_count": sent_count,
            "failed_count": failed_count,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _comm_server_error("Unable to process message queue right now") from exc
    finally:
        conn.close()


@router.post("/queue/delete")
def delete_queue_items(payload: QueueDeletePayload, user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    if not payload.queue_ids:
        raise HTTPException(status_code=400, detail="Select queue rows first")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor()
        placeholders = ", ".join(["%s"] * len(payload.queue_ids))
        cursor.execute(
            f"DELETE FROM mega_communication_queue WHERE id IN ({placeholders})",
            tuple(payload.queue_ids),
        )
        deleted_count = cursor.rowcount
        conn.commit()
        return {
            "status": "success",
            "message": f"Deleted {deleted_count} queue row(s).",
            "deleted_count": deleted_count,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _comm_server_error("Unable to delete queue rows right now") from exc
    finally:
        conn.close()


@router.post("/send")
def send_campaign(payload: SendCampaignPayload, user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    _validate_common_payload(payload.channel, payload.audience, payload.message)

    recipient_items = payload.recipients or [
        QueueRecipientPayload(stud_id=stud_id, message=payload.message.strip()) for stud_id in payload.recipient_ids
    ]
    queue_payload = QueueCreatePayload(
        academic_year=payload.academic_year,
        campaign_type=payload.campaign_type,
        audience=payload.audience,
        channel=payload.channel,
        delivery_channels=payload.delivery_channels,
        subject=payload.subject,
        message=payload.message,
        status="waiting",
        workspace_mode=payload.workspace_mode,
        source_type=payload.source_type,
        source_ref=payload.source_ref,
        attachment_json=payload.attachment_json,
        recipients=[
            item if isinstance(item, QueueRecipientPayload) else QueueRecipientPayload(**item)
            for item in recipient_items
        ],
    )
    queue_result = add_to_queue(queue_payload, user)
    return {
        "status": "success",
        "message": queue_result["message"],
        "created_count": queue_result["created_count"],
        "batch_id": queue_result["batch_id"],
    }


def validate_scheduled_at(value):
    if value is None:
        return None
    if value.tzinfo is None:
        raise HTTPException(status_code=400, detail="Scheduled time must include its timezone")
    value = value.astimezone(timezone.utc)
    if value <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Scheduled time must be in the future")
    return value.replace(tzinfo=None)


@router.post('/test-whatsapp')
def test_whatsapp_connection(user: dict = Depends(require_roles('admin'))):
    """One authorized generic test destination; never accepts student content."""
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail='Database connection unavailable')
    try:
        from WhatsAppFees import send_whatsapp
        database.ensure_whatsapp_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            message_id = send_whatsapp(cursor, {
                'mobile_number': '+919618222220',
                'rendered_message': 'School communication connection test. This is a test message; no student data is included.',
                'attachment_json': '',
            })
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {'status':'accepted', 'message':'WhatsApp API accepted the test for +919618222220. Delivery is not yet confirmed.', 'provider_message_id':message_id}
    finally:
        conn.close()


@router.get('/fee-heads')
def communication_fee_heads(course: str = Query(''), academic_year: str = Query(''), user: dict = Depends(require_roles('admin'))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail='Database connection unavailable')
    try:
        cursor = conn.cursor(dictionary=True)
        year = academic_year or _fetch_current_academic_year(cursor)
        sql = "SELECT DISTINCT Type FROM fees_studentfeesstructure WHERE AcademicYear=%s"
        params = [year]
        if course:
            sql += " AND Course=%s"
            params.append(course)
        sql += " ORDER BY Type"
        cursor.execute(sql, tuple(params))
        return {'heads': [row['Type'] for row in cursor.fetchall() if row.get('Type')], 'academic_year': year}
    finally:
        conn.close()


@router.get('/report-subjects')
def communication_report_subjects(course: str, academic_year: str = Query(''), exams: list[str] = Query(default=[]), user: dict = Depends(require_roles('admin'))):
    from ProgressReportRouter import build_subject_catalog
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail='Database connection unavailable')
    try:
        cursor = conn.cursor(dictionary=True)
        year = academic_year or _fetch_current_academic_year(cursor)
        names = set()
        for exam in list(dict.fromkeys(exams))[:50]:
            names.update(row['name'] for row in build_subject_catalog(cursor, course, [exam], year))
        return {'subjects': sorted(names), 'academic_year': year}
    finally:
        conn.close()
