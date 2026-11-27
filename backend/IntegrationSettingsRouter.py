from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Depends
from AuthRouter import require_roles
import json
from pydantic import BaseModel

import database

router = APIRouter(prefix="/api/admin/integrations", tags=["Integration Settings"])


class WhatsAppSettingsPayload(BaseModel):
    fee_options: Dict[str, Any] = {}
    provider_name: str = ""
    api_base_url: str = ""
    instance_id: str = ""
    business_account_id: str = ""
    sender_phone: str = ""
    access_token: str = ""
    webhook_url: str = ""
    status_callback_url: str = ""
    default_country_code: str = ""
    template_namespace: str = ""
    allow_text: bool = True
    allow_image: bool = True
    allow_pdf: bool = True
    media_notes: str = ""


class PaymentGatewaySettingsPayload(BaseModel):
    provider_name: str = ""
    merchant_id: str = ""
    gateway_key: str = ""
    secret_key: str = ""
    salt_key: str = ""
    webhook_secret: str = ""
    webhook_url: str = ""
    success_url: str = ""
    cancel_url: str = ""
    collect_fee_online: bool = True
    test_mode: bool = True
    currency_code: str = "INR"
    convenience_fee_mode: str = "none"
    convenience_fee_value: float = 0
    gateway_notes: str = ""


class SmsSettingsPayload(BaseModel):
    provider_name: str = ""
    api_base_url: str = ""
    sender_id: str = ""
    route_name: str = ""
    username: str = ""
    api_key: str = ""
    entity_id: str = ""
    template_base_url: str = ""
    supports_unicode: bool = True
    supports_flash: bool = False
    supports_bulk: bool = True
    notes: str = ""


def _serialize_whatsapp_settings(row: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    row = row or {}
    return {
        "provider_name": row.get("provider_name") or "",
        "api_base_url": row.get("api_base_url") or "",
        "instance_id": row.get("instance_id") or "",
        "business_account_id": row.get("business_account_id") or "",
        "sender_phone": row.get("sender_phone") or "",
        "access_token": "",
        "access_token_configured": bool(row.get("access_token")),
        "fee_options": json.loads(row.get("fee_options_json") or "{}"),
        "webhook_url": row.get("webhook_url") or "",
        "status_callback_url": row.get("status_callback_url") or "",
        "default_country_code": row.get("default_country_code") or "",
        "template_namespace": row.get("template_namespace") or "",
        "allow_text": bool(row.get("allow_text", 1)),
        "allow_image": bool(row.get("allow_image", 1)),
        "allow_pdf": bool(row.get("allow_pdf", 1)),
        "media_notes": row.get("media_notes") or "",
        "updated_at": row.get("updated_at"),
    }


def _serialize_payment_settings(row: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    row = row or {}
    return {
        "provider_name": row.get("provider_name") or "",
        "merchant_id": row.get("merchant_id") or "",
        "gateway_key": row.get("gateway_key") or "",
        "secret_key": row.get("secret_key") or "",
        "salt_key": row.get("salt_key") or "",
        "webhook_secret": row.get("webhook_secret") or "",
        "webhook_url": row.get("webhook_url") or "",
        "success_url": row.get("success_url") or "",
        "cancel_url": row.get("cancel_url") or "",
        "collect_fee_online": bool(row.get("collect_fee_online", 1)),
        "test_mode": bool(row.get("test_mode", 1)),
        "currency_code": row.get("currency_code") or "INR",
        "convenience_fee_mode": row.get("convenience_fee_mode") or "none",
        "convenience_fee_value": float(row.get("convenience_fee_value") or 0),
        "gateway_notes": row.get("gateway_notes") or "",
        "updated_at": row.get("updated_at"),
    }


def _serialize_sms_settings(row: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    row = row or {}
    return {
        "provider_name": row.get("provider_name") or "",
        "api_base_url": row.get("api_base_url") or "",
        "sender_id": row.get("sender_id") or "",
        "route_name": row.get("route_name") or "",
        "username": row.get("username") or "",
        "api_key": row.get("api_key") or "",
        "entity_id": row.get("entity_id") or "",
        "template_base_url": row.get("template_base_url") or "",
        "supports_unicode": bool(row.get("supports_unicode", 1)),
        "supports_flash": bool(row.get("supports_flash", 0)),
        "supports_bulk": bool(row.get("supports_bulk", 1)),
        "notes": row.get("notes") or "",
        "updated_at": row.get("updated_at"),
    }


@router.get("/whatsapp", dependencies=[Depends(require_roles("admin"))])
async def get_whatsapp_settings():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_whatsapp_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM whatsapp_api_settings WHERE id = 1 LIMIT 1")
        return {"status": "success", "data": _serialize_whatsapp_settings(cursor.fetchone())}
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.post("/whatsapp", dependencies=[Depends(require_roles("admin"))])
async def save_whatsapp_settings(payload: WhatsAppSettingsPayload):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_whatsapp_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE whatsapp_api_settings
            SET provider_name = %s,
                api_base_url = %s,
                instance_id = %s,
                business_account_id = %s,
                sender_phone = %s,
                access_token = COALESCE(NULLIF(%s, ''), access_token),
                webhook_url = %s,
                status_callback_url = %s,
                default_country_code = %s,
                template_namespace = %s,
                allow_text = %s,
                allow_image = %s,
                allow_pdf = %s,
                media_notes = %s,
                fee_options_json = %s
            WHERE id = 1
            """,
            (
                payload.provider_name.strip(),
                payload.api_base_url.strip(),
                payload.instance_id.strip(),
                payload.business_account_id.strip(),
                payload.sender_phone.strip(),
                payload.access_token.strip(),
                payload.webhook_url.strip(),
                payload.status_callback_url.strip(),
                payload.default_country_code.strip(),
                payload.template_namespace.strip(),
                int(payload.allow_text),
                int(payload.allow_image),
                int(payload.allow_pdf),
                payload.media_notes.strip(),
                json.dumps(payload.fee_options),
            ),
        )
        conn.commit()
        cursor.execute("SELECT * FROM whatsapp_api_settings WHERE id = 1 LIMIT 1")
        return {"status": "success", "message": "WhatsApp API settings saved.", "data": _serialize_whatsapp_settings(cursor.fetchone())}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.get("/payment-gateway")
async def get_payment_gateway_settings():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_payment_gateway_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM payment_gateway_settings WHERE id = 1 LIMIT 1")
        return {"status": "success", "data": _serialize_payment_settings(cursor.fetchone())}
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.post("/payment-gateway")
async def save_payment_gateway_settings(payload: PaymentGatewaySettingsPayload):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_payment_gateway_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE payment_gateway_settings
            SET provider_name = %s,
                merchant_id = %s,
                gateway_key = %s,
                secret_key = %s,
                salt_key = %s,
                webhook_secret = %s,
                webhook_url = %s,
                success_url = %s,
                cancel_url = %s,
                collect_fee_online = %s,
                test_mode = %s,
                currency_code = %s,
                convenience_fee_mode = %s,
                convenience_fee_value = %s,
                gateway_notes = %s
            WHERE id = 1
            """,
            (
                payload.provider_name.strip(),
                payload.merchant_id.strip(),
                payload.gateway_key.strip(),
                payload.secret_key.strip(),
                payload.salt_key.strip(),
                payload.webhook_secret.strip(),
                payload.webhook_url.strip(),
                payload.success_url.strip(),
                payload.cancel_url.strip(),
                int(payload.collect_fee_online),
                int(payload.test_mode),
                payload.currency_code.strip() or "INR",
                payload.convenience_fee_mode.strip() or "none",
                float(payload.convenience_fee_value or 0),
                payload.gateway_notes.strip(),
            ),
        )
        conn.commit()
        cursor.execute("SELECT * FROM payment_gateway_settings WHERE id = 1 LIMIT 1")
        return {"status": "success", "message": "Payment gateway settings saved.", "data": _serialize_payment_settings(cursor.fetchone())}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.get("/sms")
async def get_sms_settings():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_sms_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM sms_api_settings WHERE id = 1 LIMIT 1")
        return {"status": "success", "data": _serialize_sms_settings(cursor.fetchone())}
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()


@router.post("/sms")
async def save_sms_settings(payload: SmsSettingsPayload):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        database.ensure_sms_settings_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE sms_api_settings
            SET provider_name = %s,
                api_base_url = %s,
                sender_id = %s,
                route_name = %s,
                username = %s,
                api_key = %s,
                entity_id = %s,
                template_base_url = %s,
                supports_unicode = %s,
                supports_flash = %s,
                supports_bulk = %s,
                notes = %s
            WHERE id = 1
            """,
            (
                payload.provider_name.strip(),
                payload.api_base_url.strip(),
                payload.sender_id.strip(),
                payload.route_name.strip(),
                payload.username.strip(),
                payload.api_key.strip(),
                payload.entity_id.strip(),
                payload.template_base_url.strip(),
                int(payload.supports_unicode),
                int(payload.supports_flash),
                int(payload.supports_bulk),
                payload.notes.strip(),
            ),
        )
        conn.commit()
        cursor.execute("SELECT * FROM sms_api_settings WHERE id = 1 LIMIT 1")
        return {"status": "success", "message": "SMS gateway settings saved.", "data": _serialize_sms_settings(cursor.fetchone())}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if conn.is_connected():
            cursor.close()
            conn.close()
