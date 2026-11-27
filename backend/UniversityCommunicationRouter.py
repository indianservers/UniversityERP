import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import database
from AuthRouter import get_current_user
from UniversityOrganizationRouter import user_has_node_access

router = APIRouter(prefix="/api/university-communication", tags=["University Communication"])


def ensure_university_communication_tables(conn):
    """Create only university workflow tables; delivery remains in Mega Communication."""
    # MegaCommunicationRouter is the canonical delivery/queue/channel implementation.
    # Keep this module limited to university threads and request/approval state so the
    # portal does not grow a second SMS/WhatsApp/email queue or notification pipeline.
    import MegaCommunicationRouter
    MegaCommunicationRouter.ensure_mega_communication_tables(conn)
    cursor = conn.cursor()
    try:
        _ensure_tables(conn, cursor=cursor)
    finally:
        cursor.close()


class MessagePayload(BaseModel):
    subject: str = Field(min_length=2, max_length=240)
    body: str = Field(min_length=2, max_length=12000)
    target_type: str = Field(default="university", max_length=40)
    target_code: Optional[str] = Field(default=None, max_length=120)
    thread_id: Optional[int] = None
    priority: str = Field(default="normal", max_length=20)
    recipient_username: Optional[str] = Field(default=None, max_length=120)
    attachment_json: Optional[str] = Field(default=None, max_length=20000)
    organization_node_id: Optional[int] = None


class RequestPayload(MessagePayload):
    request_type: str = Field(default="general", max_length=60)


class RequestDecision(BaseModel):
    status: str = Field(pattern="^(approved|rejected|in_review|closed)$")
    note: Optional[str] = Field(default=None, max_length=4000)


class ThreadReply(BaseModel):
    body: str = Field(min_length=1, max_length=12000)
    attachment_json: Optional[str] = Field(default=None, max_length=20000)


def _ensure_tables(conn, cursor=None):
    owns_cursor = cursor is None
    cursor = cursor or conn.cursor()
    try:
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS university_message_threads (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                subject VARCHAR(240) NOT NULL,
                thread_type VARCHAR(30) NOT NULL DEFAULT 'message',
                request_type VARCHAR(60) DEFAULT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'open',
                priority VARCHAR(20) NOT NULL DEFAULT 'normal',
                created_by VARCHAR(120) NOT NULL,
                created_role VARCHAR(40) NOT NULL,
                source_scope VARCHAR(120) NOT NULL DEFAULT '',
                target_type VARCHAR(40) NOT NULL DEFAULT 'university',
                target_code VARCHAR(120) DEFAULT NULL,
                organization_node_id BIGINT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_uc_threads_target(target_type, target_code, status),
                INDEX idx_uc_threads_source(source_scope, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS university_messages (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                thread_id BIGINT NOT NULL,
                sender_username VARCHAR(120) NOT NULL,
                sender_role VARCHAR(40) NOT NULL,
                body TEXT NOT NULL,
                attachment_json TEXT DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_uc_messages_thread(thread_id, created_at),
                CONSTRAINT fk_uc_messages_thread FOREIGN KEY(thread_id) REFERENCES university_message_threads(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS university_message_recipients (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                thread_id BIGINT NOT NULL,
                recipient_type VARCHAR(40) NOT NULL,
                recipient_code VARCHAR(120) DEFAULT NULL,
                recipient_username VARCHAR(120) DEFAULT NULL,
                delivery_status VARCHAR(20) NOT NULL DEFAULT 'pending',
                read_at TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_uc_recipient(thread_id, recipient_type, recipient_code, recipient_username),
                INDEX idx_uc_recipient_inbox(recipient_type, recipient_code, recipient_username, delivery_status),
                CONSTRAINT fk_uc_recipients_thread FOREIGN KEY(thread_id) REFERENCES university_message_threads(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS university_communication_audit (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                thread_id BIGINT NOT NULL,
                actor_username VARCHAR(120) NOT NULL,
                actor_role VARCHAR(40) NOT NULL,
                action VARCHAR(40) NOT NULL,
                detail JSON DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_uc_audit_thread(thread_id, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """)
        database._ensure_columns(cursor, "university_messages", {
            "attachment_json": "attachment_json TEXT DEFAULT NULL",
        })
        database._ensure_columns(cursor, "university_message_threads", {
            "organization_node_id": "organization_node_id BIGINT NULL AFTER target_code",
        })
        conn.commit()
    finally:
        if owns_cursor:
            cursor.close()


def _scope(user: dict) -> str:
    return str(user.get("college_code") or user.get("school_code") or user.get("school_id") or "university").strip()


def _can_view(user: dict, row: dict, conn=None) -> bool:
    role = str(user.get("role") or "").lower()
    if role in {"admin", "university_admin", "university_member", "coe", "coe_operator", "coe_reviewer"}:
        return True
    if row.get("organization_node_id") is not None:
        if conn is None or not user_has_node_access(conn, str(user.get("username") or ""), int(row["organization_node_id"])):
            return False
    scope = _scope(user)
    if row.get("source_scope") == scope:
        return True
    if row.get("target_type") == "university":
        return True
    return row.get("target_code") == scope


def _is_recipient(cursor, thread_id: int, user: dict) -> bool:
    cursor.execute("""SELECT 1 FROM university_message_recipients
        WHERE thread_id=%s AND (recipient_username=%s OR recipient_code=%s) LIMIT 1""",
                   (thread_id, user.get("username"), _scope(user)))
    return cursor.fetchone() is not None


def _recipient_can_view(cursor, row: dict, user: dict, conn) -> bool:
    node_id = row.get("organization_node_id")
    if node_id is not None and not user_has_node_access(conn, str(user.get("username") or ""), int(node_id)):
        return False
    return _is_recipient(cursor, int(row["id"]), user)


@router.get("/threads")
def list_threads(user: dict = Depends(get_current_user), status: str = ""):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    try:
        _ensure_tables(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            sql = "SELECT * FROM university_message_threads"
            params = []
            if status:
                sql += " WHERE status = %s"
                params.append(status)
            sql += " ORDER BY updated_at DESC, id DESC LIMIT 200"
            cursor.execute(sql, params)
            rows = [row for row in cursor.fetchall()
                    if _can_view(user, row, conn) or _recipient_can_view(cursor, row, user, conn)]
            return {"threads": rows, "count": len(rows), "scope": _scope(user)}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.get("/threads/{thread_id}")
def get_thread(thread_id: int, user: dict = Depends(get_current_user)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    try:
        _ensure_tables(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM university_message_threads WHERE id=%s", (thread_id,))
            thread = cursor.fetchone()
            recipient = _recipient_can_view(cursor, thread, user, conn) if thread else False
            if not thread or (not _can_view(user, thread, conn) and not recipient):
                raise HTTPException(404, "Conversation not found")
            cursor.execute("SELECT * FROM university_messages WHERE thread_id=%s ORDER BY created_at, id", (thread_id,))
            messages = cursor.fetchall()
            for message in messages:
                try:
                    attachment = json.loads(message.get("attachment_json") or "{}")
                except (TypeError, ValueError, json.JSONDecodeError):
                    attachment = {}
                message["attachments"] = attachment.get("documents", []) if isinstance(attachment, dict) else []
            return {"thread": thread, "messages": messages}
        finally:
            cursor.close()
    finally:
        conn.close()


def _create_thread(payload: MessagePayload, user: dict, thread_type: str, request_type: Optional[str] = None):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    try:
        _ensure_tables(conn)
        role = str(user.get("role") or "member")
        source_scope = _scope(user)
        if payload.target_type not in {"university", "coe", "college", "college_group"}:
            raise HTTPException(400, "Unsupported communication target")
        if role in {"college_student", "college_hod"} and payload.target_type not in {"university", "coe", "college"}:
            raise HTTPException(403, "College accounts may only contact the university, COE, or their college")
        if payload.organization_node_id is not None and role not in {"admin", "university_admin"}:
            if not user_has_node_access(conn, str(user.get("username") or ""), payload.organization_node_id):
                raise HTTPException(403, "You do not have access to the selected organization scope")
        cursor = conn.cursor()
        try:
            cursor.execute(
                "INSERT INTO university_message_threads(subject,thread_type,request_type,status,priority,created_by,created_role,source_scope,target_type,target_code,organization_node_id) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (payload.subject.strip(), thread_type, request_type, "open" if thread_type == "request" else "sent", payload.priority, user.get("username") or "unknown", role, source_scope, payload.target_type, payload.target_code, payload.organization_node_id),
            )
            thread_id = cursor.lastrowid
            cursor.execute("INSERT INTO university_messages(thread_id,sender_username,sender_role,body,attachment_json) VALUES(%s,%s,%s,%s,%s)", (thread_id, user.get("username") or "unknown", role, payload.body.strip(), payload.attachment_json))
            cursor.execute("""INSERT INTO university_message_recipients
                (thread_id,recipient_type,recipient_code,recipient_username,delivery_status)
                VALUES(%s,%s,%s,%s,'delivered')""", (thread_id, payload.target_type, payload.target_code, payload.recipient_username))
            cursor.execute("""INSERT INTO university_communication_audit
                (thread_id,actor_username,actor_role,action,detail)
                VALUES(%s,%s,%s,'created',%s)""", (thread_id, user.get("username") or "unknown", role, '{"source":"university_workflow"}'))
            conn.commit()
            return {"status": "created", "thread_id": thread_id, "thread_type": thread_type}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/messages")
def send_message(payload: MessagePayload, user: dict = Depends(get_current_user)):
    return _create_thread(payload, user, "message")


@router.post("/requests")
def create_request(payload: RequestPayload, user: dict = Depends(get_current_user)):
    return _create_thread(payload, user, "request", payload.request_type)


@router.post("/threads/{thread_id}/read")
def mark_thread_read(thread_id: int, user: dict = Depends(get_current_user)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    try:
        _ensure_tables(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM university_message_threads WHERE id=%s", (thread_id,))
            thread = cursor.fetchone()
            if not thread or not _can_view(user, thread, conn):
                raise HTTPException(404, "Conversation not found")
            cursor.execute("""UPDATE university_message_recipients SET delivery_status='read', read_at=CURRENT_TIMESTAMP
                WHERE thread_id=%s AND (recipient_username=%s OR recipient_code=%s)""",
                           (thread_id, user.get("username"), _scope(user)))
            conn.commit()
            return {"status": "read", "thread_id": thread_id, "updated": cursor.rowcount}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.post("/threads/{thread_id}/messages")
def reply_to_thread(thread_id: int, payload: ThreadReply, user: dict = Depends(get_current_user)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    try:
        _ensure_tables(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM university_message_threads WHERE id=%s", (thread_id,))
            thread = cursor.fetchone()
            if not thread or not _can_view(user, thread, conn):
                raise HTTPException(404, "Conversation not found")
            role = str(user.get("role") or "member")
            username = user.get("username") or "unknown"
            cursor.execute("INSERT INTO university_messages(thread_id,sender_username,sender_role,body,attachment_json) VALUES(%s,%s,%s,%s,%s)",
                           (thread_id, username, role, payload.body.strip(), payload.attachment_json))
            message_id = cursor.lastrowid
            cursor.execute("UPDATE university_message_threads SET updated_at=CURRENT_TIMESTAMP WHERE id=%s", (thread_id,))
            cursor.execute("""INSERT INTO university_communication_audit
                (thread_id,actor_username,actor_role,action,detail)
                VALUES(%s,%s,%s,'reply',%s)""", (thread_id, username, role, '{"source":"university_workflow"}'))
            conn.commit()
            return {"status": "created", "thread_id": thread_id, "message_id": message_id}
        finally:
            cursor.close()
    finally:
        conn.close()


@router.put("/requests/{thread_id}")
def decide_request(thread_id: int, payload: RequestDecision, user: dict = Depends(get_current_user)):
    role = str(user.get("role") or "").lower()
    if role not in {"admin", "university_admin", "university_member", "coe", "coe_reviewer", "coe_operator"}:
        raise HTTPException(403, "Only university or COE members can decide requests")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "University database unavailable")
    try:
        _ensure_tables(conn)
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM university_message_threads WHERE id=%s AND thread_type='request'", (thread_id,))
            thread = cursor.fetchone()
            if not thread or (not _can_view(user, thread, conn) and not _recipient_can_view(cursor, thread, user, conn)):
                raise HTTPException(404, "Request not found")
            cursor.execute("UPDATE university_message_threads SET status=%s WHERE id=%s AND thread_type='request'", (payload.status, thread_id))
            if cursor.rowcount != 1:
                raise HTTPException(404, "Request not found")
            if payload.note:
                cursor.execute("INSERT INTO university_messages(thread_id,sender_username,sender_role,body) VALUES(%s,%s,%s,%s)", (thread_id, user.get("username") or "unknown", role, payload.note.strip()))
            cursor.execute("""INSERT INTO university_communication_audit
                (thread_id,actor_username,actor_role,action,detail)
                VALUES(%s,%s,%s,'decision',%s)""",
                           (thread_id, user.get("username") or "unknown", role,
                            json.dumps({"status": payload.status, "has_note": bool(payload.note)})))
            conn.commit()
            return {"status": payload.status, "thread_id": thread_id}
        finally:
            cursor.close()
    finally:
        conn.close()
