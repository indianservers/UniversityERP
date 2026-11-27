from typing import Any, Dict, Optional
import hashlib
from uuid import uuid4
from html import escape

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

import database
from AuthRouter import require_roles
from certificate_design import validate_template_body
from certificate_builtin_seed import ensure_certificate_studio_builtins

router = APIRouter(prefix="/api/admin/templates", tags=["Template Management"])


class CertificateTemplatePayload(BaseModel):
    template_name: str
    certificate_type: str = ""
    page_size: str = "A4"
    orientation: str = "portrait"
    body_html: str = ""
    placeholders_text: str = ""
    header_note: str = ""
    footer_note: str = ""
    is_active: bool = True
    expected_revision: Optional[str] = None


class MessageTemplatePayload(BaseModel):
    template_name: str
    channel_type: str = "multichannel"
    subject_line: str = ""
    body_text: str = ""
    placeholders_text: str = ""
    notes: str = ""
    is_active: bool = True


def _template_server_error(message: str) -> HTTPException:
    return HTTPException(status_code=500, detail=message)


def _serialize_certificate(row: Dict[str, Any] | None) -> Dict[str, Any]:
    row = row or {}
    return {
        "id": row.get("id"),
        "builtin_key": row.get("builtin_key"),
        "builtin_version": row.get("builtin_version"),
        "is_builtin": bool(row.get("builtin_key")),
        "is_default": bool(row.get("is_default", 0)),
        "template_name": row.get("template_name") or row.get("CertificateName") or "",
        "certificate_type": row.get("certificate_type") or "",
        "page_size": row.get("page_size") or "A4",
        "orientation": row.get("orientation") or "portrait",
        "body_html": row.get("body_html") or ("<p>" + escape(row["Content1"]) + "</p>" if row.get("Content1") else ""),
        "revision": hashlib.sha256((row.get("body_html") or "").encode()).hexdigest(),
        "placeholders_text": row.get("placeholders_text") or "",
        "header_note": row.get("header_note") or row.get("Head1") or "",
        "footer_note": row.get("footer_note") or row.get("HEad2") or row.get("Head2") or "",
        "is_active": bool(row.get("is_active", 1)),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


def _serialize_message(row: Dict[str, Any] | None) -> Dict[str, Any]:
    row = row or {}
    return {
        "id": row.get("id"),
        "template_name": row.get("template_name") or "",
        "channel_type": row.get("channel_type") or "multichannel",
        "subject_line": row.get("subject_line") or "",
        "body_text": row.get("body_text") or "",
        "placeholders_text": row.get("placeholders_text") or "",
        "notes": row.get("notes") or "",
        "is_active": bool(row.get("is_active", 1)),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


def _get_table_columns(cursor, table_name: str) -> set[str]:
    cursor.execute(f"SHOW COLUMNS FROM {table_name}")
    return {str(row.get("Field") or "").lower() for row in cursor.fetchall()}


def _build_safe_order_clause(columns: set[str]) -> str:
    order_parts = []
    if "updated_at" in columns:
        order_parts.append("updated_at DESC")
    if "created_at" in columns:
        order_parts.append("created_at DESC")
    if "id" in columns:
        order_parts.append("id DESC")
    if "template_name" in columns:
        order_parts.append("template_name ASC")
    return ", ".join(order_parts) if order_parts else "1"


@router.get("/certificates")
async def list_certificate_templates():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    cursor = None
    try:
        database.ensure_certificate_templates_table(conn)
        ensure_certificate_studio_builtins(conn)
        cursor = conn.cursor(dictionary=True)
        columns = _get_table_columns(cursor, "certificate_templates")
        cursor.execute(f"SELECT * FROM certificate_templates ORDER BY {_build_safe_order_clause(columns)}")
        return {"status": "success", "data": [_serialize_certificate(row) for row in cursor.fetchall()]}
    finally:
        if cursor is not None:cursor.close()
        conn.close()


@router.post("/certificates")
async def create_certificate_template(payload: CertificateTemplatePayload, user: dict = Depends(require_roles("admin"))):
    if not payload.template_name.strip():
        raise HTTPException(status_code=400, detail="Template name is required")
    validate_template_body(payload.body_html)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_certificate_templates_table(conn)
        cursor = conn.cursor(dictionary=True)
        columns = _get_table_columns(cursor, "certificate_templates")
        legacy = "certificatename" in columns
        legacy_column = "CertificateName, " if legacy else ""
        legacy_placeholder = "%s, " if legacy else ""
        legacy_values = ("studio-" + uuid4().hex,) if legacy else ()
        cursor.execute(
            f"""
            INSERT INTO certificate_templates
            ({legacy_column}template_name, certificate_type, page_size, orientation, body_html, placeholders_text, header_note, footer_note, is_active)
            VALUES ({legacy_placeholder}%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            legacy_values + (
                payload.template_name.strip(),
                payload.certificate_type.strip(),
                payload.page_size.strip() or "A4",
                payload.orientation.strip() or "portrait",
                payload.body_html,
                payload.placeholders_text,
                payload.header_note.strip(),
                payload.footer_note.strip(),
                int(payload.is_active),
            ),
        )
        conn.commit()
        template_id = cursor.lastrowid
        cursor.execute("SELECT * FROM certificate_templates WHERE id = %s", (template_id,))
        return {"status": "success", "message": "Certificate template created.", "data": _serialize_certificate(cursor.fetchone())}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _template_server_error("Unable to create certificate template right now") from exc
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.put("/certificates/{template_id}")
async def update_certificate_template(template_id: int, payload: CertificateTemplatePayload, user: dict = Depends(require_roles("admin"))):
    validate_template_body(payload.body_html)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_certificate_templates_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM certificate_templates WHERE id=%s FOR UPDATE", (template_id,))
        current = cursor.fetchone()
        if not current:
            raise HTTPException(status_code=404, detail="Certificate template not found")
        if current.get("builtin_key"):
            raise HTTPException(status_code=409, detail="Built-in templates are preserved. Save a customized copy instead.")
        if payload.expected_revision is not None and hashlib.sha256((current.get("body_html") or "").encode()).hexdigest() != payload.expected_revision:
            raise HTTPException(status_code=409, detail="This template changed in another session. Export your edits and reload before saving.")
        cursor.execute(
            """
            UPDATE certificate_templates
            SET template_name = %s,
                certificate_type = %s,
                page_size = %s,
                orientation = %s,
                body_html = %s,
                placeholders_text = %s,
                header_note = %s,
                footer_note = %s,
                is_active = %s
            WHERE id = %s
            """,
            (
                payload.template_name.strip(),
                payload.certificate_type.strip(),
                payload.page_size.strip() or "A4",
                payload.orientation.strip() or "portrait",
                payload.body_html,
                payload.placeholders_text,
                payload.header_note.strip(),
                payload.footer_note.strip(),
                int(payload.is_active),
                template_id,
            ),
        )
        conn.commit()
        cursor.execute("SELECT * FROM certificate_templates WHERE id = %s", (template_id,))
        return {"status": "success", "message": "Certificate template updated.", "data": _serialize_certificate(cursor.fetchone())}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.delete("/certificates/{template_id}")
async def delete_certificate_template(template_id: int, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_certificate_templates_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM certificate_templates WHERE id=%s", (template_id,))
        row = cursor.fetchone()
        if row and row.get("builtin_key"):
            raise HTTPException(status_code=409, detail="Built-in templates cannot be deleted. Customize a copy instead.")
        cursor.execute("DELETE FROM certificate_templates WHERE id = %s", (template_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Certificate template not found")
        conn.commit()
        return {"status": "success", "message": "Certificate template deleted."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.get("/messages")
async def list_message_templates():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_message_templates_table(conn)
        cursor = conn.cursor(dictionary=True)
        columns = _get_table_columns(cursor, "message_templates")
        cursor.execute(f"SELECT * FROM message_templates ORDER BY {_build_safe_order_clause(columns)}")
        return {"status": "success", "data": [_serialize_message(row) for row in cursor.fetchall()]}
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.post("/messages")
async def create_message_template(payload: MessageTemplatePayload):
    if not payload.template_name.strip():
        raise HTTPException(status_code=400, detail="Template name is required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_message_templates_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO message_templates
            (template_name, channel_type, subject_line, body_text, placeholders_text, notes, is_active)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.template_name.strip(),
                payload.channel_type.strip() or "multichannel",
                payload.subject_line.strip(),
                payload.body_text,
                payload.placeholders_text,
                payload.notes.strip(),
                int(payload.is_active),
            ),
        )
        conn.commit()
        template_id = cursor.lastrowid
        cursor.execute("SELECT * FROM message_templates WHERE id = %s", (template_id,))
        return {"status": "success", "message": "Message template created.", "data": _serialize_message(cursor.fetchone())}
    except Exception as exc:
        conn.rollback()
        raise _template_server_error("Unable to create message template right now") from exc
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.put("/messages/{template_id}")
async def update_message_template(template_id: int, payload: MessageTemplatePayload):
    if not payload.template_name.strip():
        raise HTTPException(status_code=400, detail="Template name is required")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_message_templates_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE message_templates
            SET template_name = %s,
                channel_type = %s,
                subject_line = %s,
                body_text = %s,
                placeholders_text = %s,
                notes = %s,
                is_active = %s
            WHERE id = %s
            """,
            (
                payload.template_name.strip(),
                payload.channel_type.strip() or "multichannel",
                payload.subject_line.strip(),
                payload.body_text,
                payload.placeholders_text,
                payload.notes.strip(),
                int(payload.is_active),
                template_id,
            ),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Message template not found")
        conn.commit()
        cursor.execute("SELECT * FROM message_templates WHERE id = %s", (template_id,))
        return {"status": "success", "message": "Message template updated.", "data": _serialize_message(cursor.fetchone())}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise _template_server_error("Unable to update message template right now") from exc
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.delete("/messages/{template_id}")
async def delete_message_template(template_id: int):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_message_templates_table(conn)
        cursor = conn.cursor()
        cursor.execute("DELETE FROM message_templates WHERE id = %s", (template_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Message template not found")
        conn.commit()
        return {"status": "success", "message": "Message template deleted."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.post("/certificates/{template_id}/default")
async def set_default_certificate_template(template_id: int, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    cursor = None
    try:
        database.ensure_certificate_templates_table(conn)
        ensure_certificate_studio_builtins(conn)
        cursor = conn.cursor(dictionary=True)
        # Lock all template rows in a consistent order before changing a default.
        cursor.execute("SELECT id, certificate_type FROM certificate_templates ORDER BY id FOR UPDATE")
        rows = cursor.fetchall()
        target = next((row for row in rows if row["id"] == template_id), None)
        if not target:
            raise HTTPException(status_code=404, detail="Certificate template not found")
        cursor.execute("UPDATE certificate_templates SET is_default=0 WHERE certificate_type=%s", (target["certificate_type"],))
        cursor.execute("UPDATE certificate_templates SET is_default=1 WHERE id=%s", (template_id,))
        conn.commit()
        return {"status": "success", "template_id": template_id}
    except Exception:
        conn.rollback()
        raise
    finally:
        if cursor:
            cursor.close()
        conn.close()
