import json
import logging
import re
import secrets
import hashlib
import socket
import urllib.request
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

import database
from AuthRouter import MAIN_AUTH_AUDIENCE, require_roles, verify_session
from FeePaymentAccess import require_fee_payment_access
from request_context import get_tenant_id

class RedactMobilePairing(logging.Filter):
    def filter(self, record):
        if isinstance(record.args, tuple):
            record.args = tuple(value.split('?')[0] if isinstance(value, str) and '/sms-bridge/ws/mobile?' in value else value for value in record.args)
        return True


logging.getLogger('uvicorn.error').addFilter(RedactMobilePairing())
logging.getLogger('uvicorn.access').addFilter(RedactMobilePairing())


router = APIRouter(prefix="/api/sms-bridge", tags=["SMS Bridge"])

FINAL_STATUSES = {
    "delivered",
    "rejected",
    "failed",
    "invalid_number",
    "no_mobile_number",
    "no_device",
}

PENDING_STATUSES = {"queued", "waiting_device", "dispatched"}
RECENT_PHONE = "connection_status = 'connected' AND last_seen_at >= CURRENT_TIMESTAMP - INTERVAL 65 SECOND"


class SmsRecipientPayload(BaseModel):
    recipient_name: str = ""
    mobile_number: str = ""
    message_body: str
    reference_id: str = ""
    metadata: dict = Field(default_factory=dict)


class QueueSmsPayload(BaseModel):
    device_key: str = ""
    require_live: bool = False
    batch_label: str = ""
    client_request_id: str = Field(default="", max_length=80, pattern=r"^[A-Za-z0-9_./-]*$")
    recipients: list[SmsRecipientPayload] = Field(default_factory=list)


class ProvisionDevicePayload(BaseModel):
    device_name: str = ""
    platform: str = "android"
    app_version: str = ""
    notes: str = ""
    session_only: bool = False


class RetryMessagePayload(BaseModel):
    device_key: str = ""


class SmsBridgeManager:
    def __init__(self):
        self.admin_connections: set[WebSocket] = set()
        self.mobile_connections: dict[tuple[str, str], WebSocket] = {}
        self.admin_tenants: dict[WebSocket, str] = {}

    def device_scope(self, device_key):
        return (get_tenant_id(), device_key)

    async def connect_admin(self, websocket: WebSocket):
        await websocket.accept()
        self.admin_connections.add(websocket)
        self.admin_tenants[websocket] = get_tenant_id()

    async def connect_mobile(self, device_key: str, websocket: WebSocket):
        await websocket.accept()
        key = self.device_scope(device_key)
        existing = self.mobile_connections.get(key)
        if existing and existing is not websocket:
            try:
                await existing.close(code=4002, reason="Superseded by newer device connection")
            except Exception:
                pass
        self.mobile_connections[key] = websocket

    def disconnect_admin(self, websocket: WebSocket):
        self.admin_connections.discard(websocket)
        self.admin_tenants.pop(websocket, None)

    def disconnect_mobile(self, device_key: str, websocket: WebSocket):
        key = self.device_scope(device_key)
        if self.mobile_connections.get(key) is websocket:
            self.mobile_connections.pop(key, None)

    async def force_disconnect_mobile(self, device_key: str, reason: str = "Device removed"):
        websocket = self.mobile_connections.pop(self.device_scope(device_key), None)
        if not websocket:
            return
        try:
            await websocket.close(code=4004, reason=reason)
        except Exception:
            pass

    def is_device_online(self, device_key: str) -> bool:
        return bool(device_key and self.device_scope(device_key) in self.mobile_connections)

    def is_live_sender(self, device_key: str) -> bool:
        socket = self.mobile_connections.get(self.device_scope(device_key))
        return bool(socket is not None and socket.query_params.get("live_send") == "1")

    async def broadcast_admin(self, event: dict):
        stale: list[WebSocket] = []
        for websocket in list(self.admin_connections):
            if self.admin_tenants.get(websocket) != get_tenant_id():
                continue
            try:
                await websocket.send_json(event)
            except Exception:
                stale.append(websocket)
        for websocket in stale:
            self.disconnect_admin(websocket)

    async def send_to_device(self, device_key: str, payload: dict) -> bool:
        key = self.device_scope(device_key)
        websocket = self.mobile_connections.get(key)
        if not websocket:
            return False
        try:
            await websocket.send_json(payload)
            return True
        except Exception:
            self.mobile_connections.pop(key, None)
            return False


bridge_manager = SmsBridgeManager()


def _detect_private_ipv4s() -> list[str]:
    addresses: set[str] = set()
    try:
        hostname = socket.gethostname()
        for family, _, _, _, sockaddr in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = sockaddr[0]
            if ip.startswith(("10.", "172.", "192.168.")) and ip != "127.0.0.1":
                addresses.add(ip)
    except Exception:
        pass
    try:
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        probe.connect(("8.8.8.8", 80))
        ip = probe.getsockname()[0]
        if ip and ip != "127.0.0.1":
            addresses.add(ip)
        probe.close()
    except Exception:
        pass
    return sorted(addresses)


def _detect_public_ip() -> str:
    try:
        with urllib.request.urlopen("https://api.ipify.org", timeout=3) as response:
            return response.read().decode("utf-8").strip()
    except Exception:
        return ""


def _json_dumps(value) -> str:
    return json.dumps(value or {}, ensure_ascii=True)


def _json_loads(value):
    if not value:
        return {}
    try:
        return json.loads(value)
    except Exception:
        return {}


def _utc_iso_now() -> str:
    return datetime.utcnow().replace(microsecond=0).isoformat() + "Z"


def _generate_device_key() -> str:
    return f"smsdev_{secrets.token_hex(8)}"


def _derive_device_key(device_name: str, platform: str = "android") -> str:
    source = f"{platform or 'android'}:{device_name or 'mobile'}".strip().lower()
    digest = hashlib.sha1(source.encode("utf-8"), usedforsecurity=False).hexdigest()[:16]
    return f"smsdev_auto_{digest}"


def _generate_pairing_code() -> str:
    return "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))


def _normalize_mobile(value: str) -> str:
    raw = str(value or "").strip()
    if not raw:
        return ""
    if raw.startswith("+"):
        return "+" + re.sub(r"\D", "", raw)
    return re.sub(r"\D", "", raw)


def _mobile_status(mobile_number: str) -> str:
    if not mobile_number:
        return "no_mobile_number"
    digits = re.sub(r"\D", "", mobile_number)
    return "queued" if 10 <= len(digits) <= 15 else "invalid_number"


def _serialize_message_row(row: dict) -> dict:
    return {
        "message_uuid": row.get("message_uuid"),
        "batch_id": row.get("batch_id"),
        "batch_label": row.get("batch_label") or "",
        "device_key": row.get("device_key") or "",
        "sender_username": row.get("sender_username") or "",
        "recipient_name": row.get("recipient_name") or "",
        "mobile_number": row.get("mobile_number") or "",
        "message_body": row.get("message_body") or "",
        "reference_id": row.get("reference_id") or "",
        "status": row.get("status") or "",
        "ack_code": row.get("ack_code") or "",
        "ack_message": row.get("ack_message") or "",
        "device_message_id": row.get("device_message_id") or "",
        "retry_count": int(row.get("retry_count") or 0),
        "metadata": _json_loads(row.get("metadata_json")),
        "payload": _json_loads(row.get("payload_json")),
        "queued_at": str(row.get("queued_at") or ""),
        "accepted_at": str(row.get("accepted_at") or ""),
        "sent_at": str(row.get("sent_at") or ""),
        "delivered_at": str(row.get("delivered_at") or ""),
        "failed_at": str(row.get("failed_at") or ""),
        "updated_at": str(row.get("updated_at") or ""),
    }


def _serialize_device_row(row: dict) -> dict:
    online = bool(row.get("bridge_online")) or bridge_manager.is_device_online(row.get("device_key") or "")
    capabilities = _json_loads(row.get("capabilities_json"))
    return {
        "device_key": row.get("device_key") or "",
        "pairing_code": row.get("pairing_code") or "",
        "device_name": row.get("device_name") or "",
        "platform": row.get("platform") or "",
        "app_version": row.get("app_version") or "",
        "connection_status": "connected" if online else ("disconnected" if row.get("last_connected_at") else "provisioned"),
        "live_send": online and capabilities.get("live_send") is True,
        "last_seen_at": str(row.get("last_seen_at") or ""),
        "last_connected_at": str(row.get("last_connected_at") or ""),
        "last_disconnected_at": str(row.get("last_disconnected_at") or ""),
        "last_error": row.get("last_error") or "",
        "capabilities": capabilities,
        "metadata": _json_loads(row.get("metadata_json")),
        "created_at": str(row.get("created_at") or ""),
        "updated_at": str(row.get("updated_at") or ""),
    }


def _ensure_bridge_tables(conn):
    database.ensure_sms_bridge_tables(conn)


def _touch_device(
    device_key: str,
    *,
    device_name: str = "",
    platform: str = "",
    app_version: str = "",
    connection_status: str = "",
    capabilities: dict | None = None,
    metadata: dict | None = None,
    last_error: str = "",
):
    conn = database.get_db_connection()
    if not conn:
        return False
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM sms_bridge_devices WHERE device_key = %s LIMIT 1", (device_key,))
        exists = cursor.fetchone() is not None
        if exists:
            update_fields = []
            params: list = []
            if device_name:
                update_fields.append("device_name = %s")
                params.append(device_name)
            if platform:
                update_fields.append("platform = %s")
                params.append(platform)
            if app_version:
                update_fields.append("app_version = %s")
                params.append(app_version)
            if connection_status:
                update_fields.append("connection_status = %s")
                params.append(connection_status)
            if capabilities is not None:
                update_fields.append("capabilities_json = %s")
                params.append(_json_dumps(capabilities))
            if metadata is not None:
                update_fields.append("metadata_json = %s")
                params.append(_json_dumps(metadata))
            if last_error:
                update_fields.append("last_error = %s")
                params.append(last_error)
            update_fields.append("last_seen_at = CURRENT_TIMESTAMP")
            if connection_status == "connected":
                update_fields.append("last_connected_at = CURRENT_TIMESTAMP")
            if connection_status == "disconnected":
                update_fields.append("last_disconnected_at = CURRENT_TIMESTAMP")
            params.append(device_key)
            cursor.execute(f"UPDATE sms_bridge_devices SET {', '.join(update_fields)} WHERE device_key = %s", tuple(params))
        conn.commit()
        return exists
    except Exception:
        conn.rollback()
    finally:
        conn.close()


def _get_default_device_key(cursor, *, require_live=False) -> str:
    return next((row["device_key"] for row in _connected_devices(cursor, require_live=require_live)), "")


def _connected_devices(cursor, *, require_live):
    cursor.execute(
        f"""
        SELECT device_key, device_name, last_seen_at, capabilities_json
        FROM sms_bridge_devices
        WHERE {RECENT_PHONE}
        ORDER BY last_seen_at DESC, updated_at DESC
        """
    )
    return [row for row in cursor.fetchall()
            if not require_live or _json_loads(row.get("capabilities_json")).get("live_send") is True]


def _status_counts(cursor) -> dict:
    counts = {
        "queued": 0,
        "waiting_device": 0,
        "dispatched": 0,
        "accepted": 0,
        "sent": 0,
        "delivered": 0,
        "failed": 0,
        "rejected": 0,
        "invalid_number": 0,
        "no_mobile_number": 0,
        "no_device": 0,
    }
    cursor.execute(
        """
        SELECT status, COUNT(*) AS total
        FROM sms_bridge_messages
        GROUP BY status
        """
    )
    for row in cursor.fetchall():
        status = row.get("status") or ""
        counts[status] = int(row.get("total") or 0)
    return counts


async def _dispatch_pending_messages(device_key: str) -> int:
    if not device_key or not bridge_manager.is_device_online(device_key):
        return 0
    conn = database.get_db_connection()
    if not conn:
        return 0
    dispatched_rows: list[dict] = []
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT *
            FROM sms_bridge_messages
            WHERE device_key = %s
              AND (status IN ('queued', 'waiting_device')
                   OR (%s AND status = 'dispatched' AND updated_at < CURRENT_TIMESTAMP - INTERVAL 45 SECOND))
            ORDER BY (status = 'dispatched'), queued_at ASC
            LIMIT 100
            """,
            (device_key, bridge_manager.is_live_sender(device_key)),
        )
        rows = cursor.fetchall()
        for row in rows:
            metadata = _json_loads(row.get("metadata_json"))
            if metadata.get("live_web_send") and not bridge_manager.is_live_sender(device_key):
                continue
            payload = {
                "type": "send_sms",
                "message_uuid": row["message_uuid"],
                "retry_count": int(row.get("retry_count") or 0),
                "batch_id": row.get("batch_id") or "",
                "batch_label": row.get("batch_label") or "",
                "reference_id": row.get("reference_id") or "",
                "recipient_name": row.get("recipient_name") or "",
                "mobile_number": row.get("mobile_number") or "",
                "message_body": row.get("message_body") or "",
                "metadata": metadata,
                "queued_at": str(row.get("queued_at") or ""),
            }
            sent = await bridge_manager.send_to_device(device_key, payload)
            if not sent:
                break
            cursor.execute(
                """UPDATE sms_bridge_messages SET status = 'dispatched', payload_json = %s, updated_at = CURRENT_TIMESTAMP
                   WHERE message_uuid = %s AND device_key = %s AND retry_count = %s
                     AND status IN ('queued', 'waiting_device', 'dispatched')""",
                (_json_dumps(payload), row["message_uuid"], device_key, payload["retry_count"]),
            )
            row["status"] = "dispatched"
            row["payload_json"] = _json_dumps(payload)
            dispatched_rows.append(row)
        conn.commit()
    except Exception:
        conn.rollback()
        return 0
    finally:
        conn.close()

    for row in dispatched_rows:
        await bridge_manager.broadcast_admin({"type": "message_dispatched", "message": _serialize_message_row(row)})
    return len(dispatched_rows)


async def _handle_mobile_ack(device_key: str, payload: dict):
    message_uuid = str(payload.get("message_uuid") or "").strip()
    if not message_uuid:
        return
    status = str(payload.get("status") or "").strip().lower() or "failed"
    device_message_id = str(payload.get("device_message_id") or "").strip()
    ack_code = str(payload.get("ack_code") or "").strip()
    ack_message = str(payload.get("ack_message") or payload.get("reason") or "").strip()
    normalized_status = {
        "accepted": "accepted",
        "queued": "queued",
        "sent": "sent",
        "delivered": "delivered",
        "rejected": "rejected",
        "failed": "failed",
    }.get(status, "failed")

    conn = database.get_db_connection()
    if not conn:
        return
    updated_row = None
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        set_clauses = ["status = %s", "device_key = %s", "ack_code = %s", "ack_message = %s", "device_message_id = %s"]
        params: list = [normalized_status, device_key, ack_code, ack_message, device_message_id]
        if normalized_status == "accepted":
            set_clauses.append("accepted_at = CURRENT_TIMESTAMP")
        if normalized_status == "sent":
            set_clauses.append("sent_at = CURRENT_TIMESTAMP")
        if normalized_status == "delivered":
            set_clauses.append("delivered_at = CURRENT_TIMESTAMP")
        if normalized_status in {"failed", "rejected"}:
            set_clauses.append("failed_at = CURRENT_TIMESTAMP")
        params.extend([message_uuid, device_key])
        # A paired device may acknowledge only its own messages. Ignore callbacks
        # from an older retry attempt after an administrator has retried a message.
        attempt_clause = ""
        if "retry_count" in payload:
            try:
                attempt = int(payload["retry_count"])
            except (TypeError, ValueError):
                return
            attempt_clause = " AND retry_count = %s"
            params.append(attempt)
        transition_clause = {
            "accepted": " AND status IN ('queued', 'waiting_device', 'dispatched')",
            "sent": " AND status IN ('queued', 'waiting_device', 'dispatched', 'accepted')",
            "delivered": " AND status NOT IN ('delivered', 'failed', 'rejected')",
            "failed": " AND status NOT IN ('delivered', 'failed', 'rejected')",
            "rejected": " AND status NOT IN ('delivered', 'failed', 'rejected')",
            "queued": " AND status IN ('queued', 'waiting_device', 'dispatched')",
        }[normalized_status]
        cursor.execute(f"UPDATE sms_bridge_messages SET {', '.join(set_clauses)} WHERE message_uuid = %s AND device_key = %s" + attempt_clause + transition_clause, tuple(params))
        cursor.execute("SELECT * FROM sms_bridge_messages WHERE message_uuid = %s AND device_key = %s LIMIT 1", (message_uuid, device_key))
        updated_row = cursor.fetchone()
        if updated_row:
            try:
                metadata = json.loads(updated_row.get("metadata_json") or "{}")
                mega_queue_id = metadata.get("mega_queue_id")
                if mega_queue_id:
                    from MegaCommunicationRouter import _record_delivery_receipt
                    _record_delivery_receipt(cursor, int(mega_queue_id), "sms", normalized_status,
                                             ack_message, device_message_id or message_uuid)
            except (TypeError, ValueError, json.JSONDecodeError):
                pass
        conn.commit()
    except Exception:
        conn.rollback()
    finally:
        conn.close()

    if updated_row:
        await bridge_manager.broadcast_admin({"type": "message_status", "message": _serialize_message_row(updated_row)})


@router.get("/overview")
def get_overview(
    limit: int = Query(50, ge=1, le=250),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute(f"SELECT *, ({RECENT_PHONE}) AS bridge_online FROM sms_bridge_devices ORDER BY last_seen_at DESC, created_at DESC")
        devices = [_serialize_device_row(row) for row in cursor.fetchall()]
        cursor.execute(
            """
            SELECT *
            FROM sms_bridge_messages
            ORDER BY queued_at DESC, id DESC
            LIMIT %s
            """,
            (limit,),
        )
        messages = [_serialize_message_row(row) for row in cursor.fetchall()]
        summary = _status_counts(cursor)
        summary["connected_devices"] = sum(1 for item in devices if item["connection_status"] == "connected")
        summary["total_devices"] = len(devices)
        summary["recent_messages"] = len(messages)
        return {"status": "success", "summary": summary, "devices": devices, "messages": messages}
    finally:
        conn.close()


@router.get("/live-status")
def get_live_status(request: Request, user: dict = Depends(require_fee_payment_access)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="SMS Bridge status unavailable")
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        devices = [{"device_name": row["device_name"], "last_seen_at": str(row["last_seen_at"] or ""),
                    "sim_label": str(_json_loads(row.get("capabilities_json")).get("sim_label") or "")[:40]}
                   for row in _connected_devices(cursor, require_live=True)]
        return {"devices": devices, "server": str(request.base_url).rstrip("/")}
    finally:
        conn.close()


@router.get("/connection-info")
def get_connection_info(request: Request, user: dict = Depends(require_roles("admin"))):
    private_ips = _detect_private_ipv4s()
    public_ip = _detect_public_ip()
    host = request.url.hostname or "127.0.0.1"
    port = request.url.port or (443 if request.url.scheme == "https" else 80)
    ws_scheme = "wss" if request.url.scheme == "https" else "ws"
    api_path = "/api/sms-bridge"
    return {
        "status": "success",
        "server_host": host,
        "server_port": port,
        "private_ips": private_ips,
        "public_ip": public_ip,
        "private_ws_urls": [f"{ws_scheme}://{ip}:{port}{api_path}" for ip in private_ips],
        "public_ws_url": f"{ws_scheme}://{public_ip}:{port}{api_path}" if public_ip else "",
        "same_machine_ws_url": f"{ws_scheme}://{host}:{port}{api_path}",
        "notes": [
            "Use Private IP when phone and PC are on the same Wi-Fi.",
            "Use Public IP only if router/NAT forwards the backend port to this PC.",
            "In SMS app, enter the base URL only. The app adds /ws/mobile automatically.",
        ],
    }


@router.get("/history")
def get_history(
    limit: int = Query(100, ge=1, le=500),
    status: str = Query(""),
    device_key: str = Query(""),
    message_uuid: str = Query(""),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        sql = "SELECT * FROM sms_bridge_messages WHERE 1=1"
        params: list = []
        if status:
            sql += " AND status = %s"
            params.append(status)
        if device_key:
            sql += " AND device_key = %s"
            params.append(device_key)
        if message_uuid:
            sql += " AND message_uuid = %s"
            params.append(message_uuid)
        sql += " ORDER BY queued_at DESC, id DESC LIMIT %s"
        params.append(limit)
        cursor.execute(sql, tuple(params))
        messages = [_serialize_message_row(row) for row in cursor.fetchall()]
        return {"status": "success", "messages": messages}
    finally:
        conn.close()


@router.post("/devices/provision")
def provision_device(payload: ProvisionDevicePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        device_key = _generate_device_key()
        pairing_code = None if payload.session_only else _generate_pairing_code()
        metadata = {"notes": payload.notes, "provisioned_at": _utc_iso_now()}
        cursor.execute(
            """
            INSERT INTO sms_bridge_devices
                (device_key, pairing_code, device_name, platform, app_version, connection_status, metadata_json, created_by)
            VALUES
                (%s, %s, %s, %s, %s, 'provisioned', %s, %s)
            """,
            (
                device_key,
                pairing_code,
                (payload.device_name or "Mobile SMS Node").strip(),
                (payload.platform or "android").strip(),
                (payload.app_version or "").strip(),
                _json_dumps(metadata),
                user.get("id"),
            ),
        )
        conn.commit()
        return {
            "status": "success",
            "device": {
                "device_key": device_key,
                "pairing_code": pairing_code,
                "device_name": (payload.device_name or "Mobile SMS Node").strip(),
                "platform": (payload.platform or "android").strip(),
                "app_version": (payload.app_version or "").strip(),
            },
        }
    finally:
        conn.close()


@router.delete("/devices/{device_key}")
async def delete_device(device_key: str, user: dict = Depends(require_roles("admin"))):
    normalized_key = (device_key or "").strip()
    if not normalized_key:
        raise HTTPException(status_code=400, detail="Device key is required")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    deleted_device = None
    affected_messages = 0
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM sms_bridge_devices WHERE device_key = %s LIMIT 1", (normalized_key,))
        device_row = cursor.fetchone()
        if not device_row:
            raise HTTPException(status_code=404, detail="Device not found")

        cursor.execute(
            """
            UPDATE sms_bridge_messages
            SET status = 'no_device',
                ack_code = 'DEVICE_DELETED',
                ack_message = 'Assigned mobile device was deleted from SMS Bridge console',
                failed_at = CURRENT_TIMESTAMP
            WHERE device_key = %s AND status IN ('queued', 'waiting_device', 'dispatched')
            """,
            (normalized_key,),
        )
        affected_messages = int(cursor.rowcount or 0)
        cursor.execute("DELETE FROM sms_bridge_devices WHERE device_key = %s", (normalized_key,))
        conn.commit()
        deleted_device = _serialize_device_row(device_row)
    finally:
        conn.close()

    await bridge_manager.force_disconnect_mobile(normalized_key, reason="Device deleted from console")
    await bridge_manager.broadcast_admin({
        "type": "device_deleted",
        "device_key": normalized_key,
        "device": deleted_device,
        "affected_messages": affected_messages,
    })

    return {
        "status": "success",
        "device_key": normalized_key,
        "affected_messages": affected_messages,
    }


@router.post("/messages/queue")
async def queue_messages(payload: QueueSmsPayload, user: dict = Depends(require_roles("admin"))):
    return await _queue_messages(payload, user)


async def _queue_messages(payload: QueueSmsPayload, user: dict, *, request_owner: str | None = None):
    if not payload.recipients:
        raise HTTPException(status_code=400, detail="Add at least one SMS recipient")
    if payload.require_live and any(not recipient.message_body.strip() for recipient in payload.recipients):
        raise HTTPException(422, "Enter SMS text for every recipient.")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    created_rows: list[dict] = []
    target_device = ""
    request_lock = None
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        target_device = (payload.device_key or "").strip()
        batch_id = uuid.uuid4().hex
        request_data = payload.model_dump(exclude={"client_request_id", "batch_label", "require_live"})
        if payload.require_live:
            request_data["require_live"] = True
        request_hash = hashlib.sha256(json.dumps(request_data, sort_keys=True, ensure_ascii=True).encode()).hexdigest()
        if payload.client_request_id:
            cursor.execute("SELECT DATABASE() AS db")
            identity = str(cursor.fetchone()["db"]) + ":" + str(request_owner or user.get("username") or "") + ":" + payload.client_request_id
            digest = hashlib.sha256(identity.encode()).hexdigest()
            request_lock = "sms-idem:" + digest[:48]
            cursor.execute("SELECT GET_LOCK(%s, 10) AS acquired", (request_lock,))
            if not cursor.fetchone()["acquired"]:
                raise HTTPException(503, "This batch is still being queued. Resume it with the same request identifier.")
            batch_id = "mobile_" + digest[:48]
            cursor.execute("SELECT * FROM sms_bridge_messages WHERE batch_id=%s ORDER BY id", (batch_id,))
            previous = cursor.fetchall()
            if previous:
                if _json_loads(previous[0].get("metadata_json")).get("client_payload_hash") != request_hash:
                    raise HTTPException(409, "The request identifier belongs to a different message batch")
                return {"status": "success", "batch_id": batch_id, "queued_count": len(previous), "device_key": previous[0].get("device_key") or "",
                        "reused": True, "messages": [_serialize_message_row(row) for row in previous]}
        if payload.require_live:
            live_devices = [row["device_key"] for row in _connected_devices(cursor, require_live=True)]
            target_device = target_device or next(iter(live_devices), "")
            if target_device not in live_devices:
                raise HTTPException(409, "Connect an Android phone in Live SMS Bridge before sending.")
        elif not target_device:
            target_device = _get_default_device_key(cursor)
        batch_label = (payload.batch_label or "").strip() or f"SMS Batch {datetime.now().strftime('%d-%m %H:%M')}"
        for recipient in payload.recipients:
            mobile = _normalize_mobile(recipient.mobile_number)
            status = _mobile_status(mobile)
            if not target_device:
                status = "no_device" if status == "queued" else status
            elif status == "queued" and not payload.require_live and not bridge_manager.is_device_online(target_device):
                status = "waiting_device"
            message_uuid = uuid.uuid4().hex
            metadata = dict(recipient.metadata or {})
            metadata.pop("live_web_send", None)
            if payload.require_live:
                metadata["live_web_send"] = True
            if payload.client_request_id:
                metadata["client_payload_hash"] = request_hash
            queue_payload = {
                "recipient_name": recipient.recipient_name,
                "mobile_number": mobile,
                "message_body": recipient.message_body,
                "reference_id": recipient.reference_id,
                "metadata": metadata,
            }
            cursor.execute(
                """
                INSERT INTO sms_bridge_messages
                    (message_uuid, batch_id, batch_label, device_key, sender_id, sender_username, recipient_name, mobile_number, message_body, reference_id, status, metadata_json, payload_json)
                VALUES
                    (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    message_uuid,
                    batch_id,
                    batch_label,
                    target_device or None,
                    user.get("id"),
                    user.get("username"),
                    recipient.recipient_name.strip(),
                    mobile,
                    recipient.message_body.strip(),
                    recipient.reference_id.strip(),
                    status,
                    _json_dumps(metadata),
                    _json_dumps(queue_payload),
                ),
            )
            cursor.execute("SELECT * FROM sms_bridge_messages WHERE message_uuid = %s LIMIT 1", (message_uuid,))
            row = cursor.fetchone()
            if row:
                created_rows.append(row)
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail="Unable to queue SMS messages right now") from exc
    finally:
        if request_lock:
            try:
                release_cursor = conn.cursor()
                release_cursor.execute("SELECT RELEASE_LOCK(%s)", (request_lock,))
                release_cursor.fetchall()
                release_cursor.close()
            except Exception:
                pass
        conn.close()

    for row in created_rows:
        await bridge_manager.broadcast_admin({"type": "message_queued", "message": _serialize_message_row(row)})

    if target_device and bridge_manager.is_device_online(target_device):
        await _dispatch_pending_messages(target_device)

    summary = {}
    for row in created_rows:
        status = row.get("status") or "queued"
        summary[status] = summary.get(status, 0) + 1

    return {
        "status": "success",
        "batch_id": created_rows[0]["batch_id"] if created_rows else "",
        "queued_count": len(created_rows),
        "device_key": target_device,
        "status_breakdown": summary,
        "messages": [_serialize_message_row(row) for row in created_rows],
    }


@router.post("/messages/{message_uuid}/retry")
async def retry_message(message_uuid: str, payload: RetryMessagePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    device_key = (payload.device_key or "").strip()
    updated_row = None
    try:
        _ensure_bridge_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT status, metadata_json FROM sms_bridge_messages WHERE message_uuid=%s FOR UPDATE", (message_uuid,))
        message = cursor.fetchone()
        if not message:
            raise HTTPException(404, "Message not found")
        live = bool(_json_loads(message.get("metadata_json")).get("live_web_send"))
        if live and message["status"] not in {"failed", "rejected"}:
            raise HTTPException(409, "Only failed or rejected live SMS messages can be retried.")
        if not device_key:
            device_key = _get_default_device_key(cursor, require_live=live)
        if not device_key or (live and not any(row["device_key"] == device_key for row in _connected_devices(cursor, require_live=True))):
            raise HTTPException(status_code=400, detail="No connected mobile device available for retry")
        cursor.execute(
            """
            UPDATE sms_bridge_messages
            SET status = 'queued',
                device_key = %s,
                retry_count = retry_count + 1,
                ack_code = NULL,
                ack_message = NULL,
                failed_at = NULL
            WHERE message_uuid = %s
            """,
            (device_key, message_uuid),
        )
        cursor.execute("SELECT * FROM sms_bridge_messages WHERE message_uuid = %s LIMIT 1", (message_uuid,))
        updated_row = cursor.fetchone()
        conn.commit()
    finally:
        conn.close()

    if not updated_row:
        raise HTTPException(status_code=404, detail="Message not found")

    await bridge_manager.broadcast_admin({"type": "message_queued", "message": _serialize_message_row(updated_row)})
    await _dispatch_pending_messages(device_key)
    return {"status": "success", "message": _serialize_message_row(updated_row)}


@router.websocket("/ws/admin")
async def admin_ws(websocket: WebSocket):
    token = websocket.cookies.get("erp_token")
    user = verify_session(token, expected_audience=MAIN_AUTH_AUDIENCE) if token else None
    if not user or user.get("role") != "admin":
        await websocket.close(code=4401)
        return
    await bridge_manager.connect_admin(websocket)
    await websocket.send_json({"type": "admin_connected", "server_time": _utc_iso_now()})
    try:
        while True:
            data = await websocket.receive_json()
            if (data.get("type") or "").lower() == "ping":
                await websocket.send_json({"type": "pong", "server_time": _utc_iso_now()})
    except WebSocketDisconnect:
        bridge_manager.disconnect_admin(websocket)
    except Exception:
        bridge_manager.disconnect_admin(websocket)


@router.websocket("/ws/mobile")
async def mobile_ws(
    websocket: WebSocket,
    device_key: str = Query(""),
    device_name: str = Query(""),
    platform: str = Query("android"),
    app_version: str = Query(""),
    pairing_code: str = Query(""),
    live_send: str = Query(""),
):
    # Only devices provisioned by an administrator may connect or receive SMS.
    normalized_key = device_key.strip()
    supplied_code = websocket.headers.get('x-sms-pairing-code', '') or pairing_code
    session_cookie = websocket.cookies.get("erp_token") if live_send == "1" else None
    if not normalized_key or not (session_cookie if live_send == "1" else supplied_code):
        await websocket.close(code=4401)
        return
    conn = database.get_db_connection()
    if not conn:
        await websocket.close(code=4503)
        return
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT pairing_code, created_by FROM sms_bridge_devices WHERE device_key=%s LIMIT 1', (normalized_key,))
        device = cursor.fetchone()
    finally:
        conn.close()
    async def authorized():
        if not device:
            return False
        if live_send == "1":
            user = await run_in_threadpool(verify_session, session_cookie, expected_audience=MAIN_AUTH_AUDIENCE)
            return bool(user and user.get("role") == "admin" and str(user.get("id")) == str(device["created_by"]))
        return bool(device.get("pairing_code") and secrets.compare_digest(str(device["pairing_code"]).encode(), supplied_code.encode()))

    if not await authorized():
        await websocket.close(code=4401)
        return
    normalized_device_name = device_name.strip() or "Android SMS Bridge"
    normalized_platform = platform.strip() or "android"
    normalized_device_key = normalized_key

    await bridge_manager.connect_mobile(normalized_device_key, websocket)
    _touch_device(
        normalized_device_key,
        device_name=normalized_device_name,
        platform=normalized_platform,
        app_version=app_version.strip(),
        connection_status="connected",
        capabilities={"live_send": live_send == "1"},
    )
    await bridge_manager.broadcast_admin(
        {
            "type": "device_connected",
                "device": {
                    "device_key": normalized_device_key,
                    "device_name": normalized_device_name,
                    "platform": normalized_platform,
                    "app_version": app_version.strip(),
                    "connection_status": "connected",
                    "live_send": live_send == "1",
                    "last_seen_at": _utc_iso_now(),
            },
        }
    )
    await websocket.send_json(
        {
            "type": "mobile_connected",
            "device_key": normalized_device_key,
            "server_time": _utc_iso_now(),
            "message": "Device connected to SMS bridge",
        }
    )
    await _dispatch_pending_messages(normalized_device_key)

    try:
        while True:
            data = await websocket.receive_json()
            event_type = str(data.get("type") or "").strip().lower()
            if live_send == "1" and event_type == "heartbeat" and not await authorized():
                await websocket.close(code=4401)
                raise WebSocketDisconnect(code=4401)
            if event_type == "heartbeat":
                heartbeat_device_name = (data.get("device_name") or normalized_device_name).strip() or normalized_device_name
                heartbeat_platform = (data.get("platform") or normalized_platform).strip() or normalized_platform
                exists = _touch_device(
                    normalized_device_key,
                    device_name=heartbeat_device_name,
                    platform=heartbeat_platform,
                    app_version=(data.get("app_version") or app_version).strip(),
                    capabilities={**(data.get("capabilities") if isinstance(data.get("capabilities"), dict) else {}),
                                  "live_send": live_send == "1"},
                    metadata=data.get("metadata") if isinstance(data.get("metadata"), dict) else None,
                    connection_status="connected",
                )
                if live_send == "1" and not exists:
                    await websocket.close(code=4004)
                    raise WebSocketDisconnect(code=4004)
                await bridge_manager.broadcast_admin(
                    {
                        "type": "device_heartbeat",
                        "device": {
                            "device_key": normalized_device_key,
                            "device_name": heartbeat_device_name,
                            "platform": heartbeat_platform,
                            "app_version": (data.get("app_version") or app_version).strip(),
                            "battery_level": data.get("battery_level"),
                            "signal_strength": data.get("signal_strength"),
                            "last_seen_at": _utc_iso_now(),
                            "connection_status": "connected",
                            "live_send": live_send == "1",
                        },
                    }
                )
            elif event_type == "ack":
                await _handle_mobile_ack(normalized_device_key, data)
            elif event_type == "bulk_ack":
                for item in data.get("acks") or []:
                    if isinstance(item, dict):
                        await _handle_mobile_ack(normalized_device_key, item)
            elif event_type == "request_pending":
                await _dispatch_pending_messages(normalized_device_key)
            elif event_type == "ping":
                await websocket.send_json({"type": "pong", "server_time": _utc_iso_now()})
    except WebSocketDisconnect:
        bridge_manager.disconnect_mobile(normalized_device_key, websocket)
        _touch_device(normalized_device_key, connection_status="disconnected")
        await bridge_manager.broadcast_admin(
            {
                "type": "device_disconnected",
                "device": {
                    "device_key": normalized_device_key,
                    "connection_status": "disconnected",
                    "last_seen_at": _utc_iso_now(),
                },
            }
        )
    except Exception as exc:
        bridge_manager.disconnect_mobile(normalized_device_key, websocket)
        _touch_device(normalized_device_key, connection_status="disconnected", last_error=str(exc))
        await bridge_manager.broadcast_admin(
            {
                "type": "device_error",
                "device": {
                    "device_key": normalized_device_key,
                    "connection_status": "disconnected",
                    "last_error": str(exc),
                    "last_seen_at": _utc_iso_now(),
                },
            }
        )
