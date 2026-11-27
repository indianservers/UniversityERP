"""Meta Embedded Signup. School isolation uses the existing database-per-school router.

Install migrations/whatsapp_onboarding.sql explicitly in each school database first.
No schema changes run on requests. One-use signup state is bound to actor, host,
school and database, including across multiple backend workers.
"""
import hashlib
import base64
import hmac
import json
import os
import re
import secrets
import time
from contextlib import contextmanager
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request as UrlRequest, urlopen

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
import database
from AuthRouter import require_roles
from request_context import get_school_id, get_tenant_id
from WhatsAppSecrets import cipher, decrypt, encrypt

router = APIRouter(prefix="/api/admin/integrations/whatsapp", tags=["WhatsApp onboarding"])
webhook_router = APIRouter(prefix="/api/integrations/whatsapp", tags=["WhatsApp webhook"])
admin = require_roles("admin")


def config():
    values = {name: os.getenv("ERP_WHATSAPP_" + name, "").strip() for name in
              ("APP_ID", "APP_SECRET", "CONFIG_ID", "PUBLIC_ORIGIN", "VERIFY_TOKEN")}
    values["API_VERSION"] = os.getenv("ERP_WHATSAPP_API_VERSION", "v26.0")
    if not all(values.values()) or not re.fullmatch(r"v\d+\.\d+", values["API_VERSION"]):
        raise HTTPException(503, "WhatsApp onboarding must be configured by the platform administrator")
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::\d+)?", values["PUBLIC_ORIGIN"]):
        raise HTTPException(503, "A public HTTPS WhatsApp origin is required")
    try:
        cipher()
    except ValueError:
        raise HTTPException(503, "WhatsApp credential encryption must be configured") from None
    values["SHARED_WABA_ID"] = os.getenv("ERP_WHATSAPP_SHARED_WABA_ID", "").strip()
    values["SHARED_CALLBACK_URL"] = os.getenv("ERP_WHATSAPP_SHARED_CALLBACK_URL", "").strip()
    values["ONBOARDING_ORIGIN"] = os.getenv("ERP_WHATSAPP_ONBOARDING_ORIGIN", "").strip()
    if values["ONBOARDING_ORIGIN"] and not re.fullmatch(r"https://[A-Za-z0-9.-]+", values["ONBOARDING_ORIGIN"]):
        raise HTTPException(503, "A valid central onboarding origin is required")
    return values


def launch_ticket(cfg, state, origin):
    body = base64.urlsafe_b64encode(json.dumps({"state": state, "origin": origin, "expires": int(time.time()) + 600}, separators=(",", ":")).encode()).decode().rstrip('=')
    signature = hmac.new(cfg['APP_SECRET'].encode(), ('school-signup:' + body).encode(), hashlib.sha256).hexdigest()
    return body + '.' + signature


class Bootstrap(BaseModel):
    ticket: str = Field(min_length=64, max_length=2048)


@webhook_router.post("/onboarding/bootstrap")
def bootstrap(data: Bootstrap, request: Request):
    # Public, database-free endpoint. Only the configured central HTTPS host can
    # redeem a signed launch ticket; completion still requires the school login.
    cfg = config()
    same_origin(request)
    if not cfg.get('ONBOARDING_ORIGIN') or 'https://' + request.headers.get('host', '').lower() != cfg['ONBOARDING_ORIGIN']:
        raise HTTPException(403, "Use the central school onboarding site")
    try:
        body, signature = data.ticket.split('.')
        expected = hmac.new(cfg['APP_SECRET'].encode(), ('school-signup:' + body).encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            raise ValueError()
        value = json.loads(base64.urlsafe_b64decode(body + '=' * (-len(body) % 4)))
        if not 0 < value['expires'] - time.time() <= 600 or not re.fullmatch(r'https://[A-Za-z0-9.-]+(?::\d+)?', value['origin']) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', value['state']):
            raise ValueError()
    except (ValueError, KeyError, TypeError):
        raise HTTPException(403, "School signup link expired or is invalid; start again from your school") from None
    return {"state": value['state'], "returnOrigin": value['origin'], "appId": cfg['APP_ID'], "configId": cfg['CONFIG_ID'], "apiVersion": cfg['API_VERSION']}


@contextmanager
def connection(overrides=None):
    # Unlike legacy settings routes, onboarding must never silently fall back to
    # the default database after a school registry lookup fails.
    school = get_school_id()
    if overrides is None and school and not get_tenant_id() and not database.get_school_db_config(school):
        raise HTTPException(409, "School database routing could not be verified")
    conn = database.get_db_connection(overrides=overrides)
    if not conn:
        raise HTTPException(503, "School database is unavailable")
    try:
        yield conn
    finally:
        conn.close()


def scope(request, user):
    return json.dumps([get_tenant_id(), get_school_id(), request.headers.get("host", "").lower(),
                       user.get("username")], separators=(",", ":"))


def same_origin(request):
    origin = request.headers.get("origin", "")
    expected = "https://" + request.headers.get("host", "").lower()
    if origin != expected:
        raise HTTPException(403, "Start WhatsApp onboarding from this school's HTTPS dashboard")


def graph(cfg, method, path, token="", payload=None, params=None):
    url = "https://graph.facebook.com/" + cfg["API_VERSION"] + "/" + path
    if params:
        url += "?" + urlencode(params)
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = UrlRequest(url, data=json.dumps(payload).encode() if payload is not None else None,
                     headers=headers, method=method)
    try:
        with urlopen(req, timeout=20) as response:
            return json.load(response)
    except HTTPError as error:
        raise HTTPException(502, f"Meta rejected this operation (HTTP {error.code}); check account access in Meta") from None
    except (URLError, TimeoutError, ValueError):
        raise HTTPException(502, "Meta could not be reached; check account status before retrying") from None


def identifiers(waba, phone):
    if not re.fullmatch(r"\d{5,40}", waba) or not re.fullmatch(r"\d{5,40}", phone):
        raise HTTPException(422, "Valid WhatsApp account and phone number IDs are required")


def validate_assets(cfg, token, waba, phone):
    identifiers(waba, phone)
    result = graph(cfg, "GET", phone, token, params={"fields": "id,display_phone_number,verified_name"})
    # Check membership through the WABA edge, never trust the browser's IDs alone.
    after = None
    for _ in range(20):
        params = {"fields": "id", "limit": 100}
        if after:
            params["after"] = after
        numbers = graph(cfg, "GET", waba + "/phone_numbers", token, params=params)
        if any(str(item.get("id")) == phone for item in numbers.get("data", [])):
            return result
        after = numbers.get("paging", {}).get("cursors", {}).get("after") if numbers.get("paging", {}).get("next") else None
        if not after:
            break
    raise HTTPException(403, "The selected phone number does not belong to the authorized WhatsApp account")


def route_key(tenant, school):
    # Compact signed identifiers keep Meta's callback URL short. No credentials
    # or personal information are included in this routing identifier.
    body = base64.urlsafe_b64encode(json.dumps([tenant, school], separators=(",", ":")).encode()).decode().rstrip('=')
    signature = hmac.new(os.environ['ERP_WHATSAPP_TOKEN_KEY'].encode(), body.encode(), hashlib.sha256).digest()[:16]
    return body + '.' + base64.urlsafe_b64encode(signature).decode().rstrip('=')


def subscribe(cfg, token, waba, callback):
    subscriptions = graph(cfg, "GET", waba + "/subscribed_apps", token)
    existing = any(str(item.get('whatsapp_business_api_data', {}).get('id')) == cfg['APP_ID'] for item in subscriptions.get('data', []))
    if waba == cfg.get('SHARED_WABA_ID'):
        # Explicit platform demo exception: never reroute an existing live
        # Business Suite sender just to demonstrate a school connection.
        if not existing or not cfg.get('SHARED_CALLBACK_URL', '').startswith('https://'):
            raise HTTPException(409, "Shared demo account routing must be verified by the platform administrator")
        return cfg['SHARED_CALLBACK_URL']
    if not existing:
        graph(cfg, "POST", waba + "/subscribed_apps", token, {})
    graph(cfg, "POST", waba + "/subscribed_apps", token,
          {"override_callback_uri": callback, "verify_token": cfg["VERIFY_TOKEN"]})
    return callback


class Completion(BaseModel):
    state: str = Field(min_length=32, max_length=200)
    code: SecretStr
    wabaId: str = Field(max_length=40)
    phoneNumberId: str = Field(max_length=40)
    registrationPin: SecretStr | None = None


@router.get("/onboarding/status")
def status(user=Depends(admin)):
    try:
        config()
        configured = True
    except HTTPException:
        configured = False
    with connection() as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT provider_name, business_account_id, sender_phone, access_token FROM whatsapp_api_settings WHERE id=1")
            row = cursor.fetchone() or {}
            return {"configured": configured, "connected": bool(row.get("access_token") and row.get("sender_phone")),
                    "phoneNumberId": row.get("sender_phone") or "", "wabaId": row.get("business_account_id") or ""}
        finally:
            cursor.close()


@router.post("/onboarding/start")
def start(request: Request, user=Depends(admin)):
    same_origin(request)
    cfg = config()
    state = secrets.token_urlsafe(32)
    with connection() as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            # Lock the singleton row to serialize starts across workers.
            cursor.execute("SELECT id FROM whatsapp_api_settings WHERE id=1 FOR UPDATE")
            if not cursor.fetchone():
                raise HTTPException(409, "School WhatsApp settings have not been installed")
            cursor.execute("SELECT COUNT(*) AS total FROM whatsapp_onboarding WHERE scope_hash=%s AND expires_at>UNIX_TIMESTAMP()",
                           (hashlib.sha256(scope(request, user).encode()).hexdigest(),))
            if cursor.fetchone()["total"] >= 10:
                raise HTTPException(429, "Too many connection attempts; wait ten minutes")
            cursor.execute("INSERT INTO whatsapp_onboarding (state_hash,scope_hash,expires_at) VALUES (%s,%s,UNIX_TIMESTAMP()+600)",
                           (hashlib.sha256(state.encode()).hexdigest(), hashlib.sha256(scope(request, user).encode()).hexdigest()))
            conn.commit()
        finally:
            cursor.close()
    result = {"state": state, "appId": cfg["APP_ID"], "configId": cfg["CONFIG_ID"], "apiVersion": cfg["API_VERSION"]}
    if cfg.get('ONBOARDING_ORIGIN'):
        result.update(onboardingOrigin=cfg['ONBOARDING_ORIGIN'], launchTicket=launch_ticket(cfg, state, request.headers['origin']))
    return result


@router.post("/onboarding/complete")
def complete(data: Completion, request: Request, user=Depends(admin)):
    same_origin(request)
    cfg = config()
    identifiers(data.wabaId, data.phoneNumberId)
    pin = data.registrationPin.get_secret_value() if data.registrationPin else ""
    if pin and not re.fullmatch(r"\d{6}", pin):
        raise HTTPException(422, "Registration PIN must contain six digits")
    with connection() as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("UPDATE whatsapp_onboarding SET consumed=1 WHERE state_hash=%s AND scope_hash=%s AND consumed=0 AND expires_at>UNIX_TIMESTAMP()",
                           (hashlib.sha256(data.state.encode()).hexdigest(), hashlib.sha256(scope(request, user).encode()).hexdigest()))
            if cursor.rowcount != 1:
                raise HTTPException(409, "Signup expired or already used; start a new connection")
            conn.commit()  # Never replay a code after an uncertain provider response.
            result = graph(cfg, "GET", "oauth/access_token", params={"client_id": cfg["APP_ID"], "client_secret": cfg["APP_SECRET"], "code": data.code.get_secret_value()})
            token = result.get("access_token", "")
            if not isinstance(token, str) or len(token) < 40:
                raise HTTPException(502, "Meta did not return a usable account token")
            phone = validate_assets(cfg, token, data.wabaId, data.phoneNumberId)
            if pin:
                graph(cfg, "POST", data.phoneNumberId + "/register", token,
                      {"messaging_product": "whatsapp", "pin": pin})
            # Signed routing resolves only registered school databases.
            route = route_key(get_tenant_id(), get_school_id())
            callback = cfg["PUBLIC_ORIGIN"] + "/api/integrations/whatsapp/webhook/" + route
            callback = subscribe(cfg, token, data.wabaId, callback)
            cursor.execute("UPDATE whatsapp_api_settings SET provider_name='Meta Cloud API',api_base_url=%s,instance_id=%s,business_account_id=%s,sender_phone=%s,access_token=%s,webhook_url=%s,status_callback_url=%s WHERE id=1",
                           ("https://graph.facebook.com/" + cfg["API_VERSION"], cfg["APP_ID"], data.wabaId, data.phoneNumberId, encrypt(token), callback, callback))
            conn.commit()
            return {"connected": True, "displayNumber": phone.get("display_phone_number"), "businessName": phone.get("verified_name")}
        finally:
            cursor.close()


@router.post("/connection/check")
def check(request: Request, user=Depends(admin)):
    same_origin(request)
    cfg = config()
    with connection() as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM whatsapp_api_settings WHERE id=1")
            row = cursor.fetchone() or {}
        finally:
            cursor.close()
    if not row.get("access_token"):
        raise HTTPException(409, "Connect a WhatsApp account first")
    phone = validate_assets(cfg, decrypt(row["access_token"]), row["business_account_id"], row["sender_phone"])
    return {"connected": True, "displayNumber": phone.get("display_phone_number"), "businessName": phone.get("verified_name")}


def callback_route(route):
    try:
        body, signature = route.split('.')
        expected = hmac.new(os.environ['ERP_WHATSAPP_TOKEN_KEY'].encode(), body.encode(), hashlib.sha256).digest()[:16]
        actual = base64.urlsafe_b64decode(signature + '=' * (-len(signature) % 4))
        if not hmac.compare_digest(expected, actual):
            raise ValueError()
        tenant_id, school_id = json.loads(base64.urlsafe_b64decode(body + '=' * (-len(body) % 4)))
        if tenant_id:
            tenant = database.get_tenant_by_id(tenant_id)
            if not tenant or not tenant.is_active:
                raise ValueError()
            # Resolve database credentials through the existing tenant resolver.
            overrides = tenant.mysql_config()
        elif school_id:
            overrides = database.get_school_db_config(school_id)
            if not overrides:
                raise ValueError()
        else:
            raise ValueError()
        return overrides
    except Exception:
        raise HTTPException(404, "Unknown WhatsApp callback") from None


@webhook_router.get("/webhook/{route}")
def challenge(route: str, request: Request):
    cfg = config()
    callback_route(route)
    query = request.query_params
    if query.get("hub.mode") != "subscribe" or not hmac.compare_digest(query.get("hub.verify_token", ""), cfg["VERIFY_TOKEN"]):
        raise HTTPException(403, "Invalid verification")
    return Response(query.get("hub.challenge", ""), media_type="text/plain")


@webhook_router.post("/webhook/{route}")
async def webhook(route: str, request: Request):
    cfg = config()
    body = await request.body()
    if len(body) > 1024 * 1024:
        raise HTTPException(413, "Webhook too large")
    expected = "sha256=" + hmac.new(cfg["APP_SECRET"].encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(request.headers.get("x-hub-signature-256", ""), expected):
        raise HTTPException(403, "Invalid webhook signature")
    overrides = callback_route(route)
    try:
        payload = json.loads(body)
    except ValueError:
        raise HTTPException(400, "Invalid webhook JSON") from None
    if not isinstance(payload, dict):
        raise HTTPException(400, 'Webhook payload must be an object')
    with connection(overrides) as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT business_account_id,sender_phone FROM whatsapp_api_settings WHERE id=1")
            saved = cursor.fetchone() or {}
            for entry in payload.get("entry", []):
                if str(entry.get("id")) != saved.get("business_account_id"):
                    continue
                for change in entry.get("changes", []):
                    value = change.get("value", {})
                    if str(value.get("metadata", {}).get("phone_number_id")) != saved.get("sender_phone"):
                        continue
                    from WhatsAppInboxRouter import store_incoming
                    try:
                        store_incoming(cursor, value)
                    except ValueError:
                        raise HTTPException(400, 'Invalid WhatsApp message payload') from None
                    for status in value.get("statuses", []):
                        message = str(status.get("id", ""))[:255]
                        state = str(status.get("status", ""))[:30]
                        digest = hashlib.sha256(json.dumps(status, sort_keys=True).encode()).hexdigest()
                        cursor.execute("UPDATE wa_inbox_messages SET status=%s WHERE provider_message_id=%s AND direction='outbound'", (state,message))
                        cursor.execute("INSERT IGNORE INTO whatsapp_delivery_events (event_hash,message_id,status) VALUES (%s,%s,%s)", (digest, message, state))
                        # Reconcile the canonical MegaCommunication receipt when this is a queued ERP message.
                        try:
                            from MegaCommunicationRouter import ensure_mega_communication_tables
                            ensure_mega_communication_tables(conn)
                            cursor.execute("""UPDATE mega_communication_delivery_receipts
                                SET status=%s, detail=%s, updated_at=CURRENT_TIMESTAMP
                                WHERE channel='whatsapp' AND provider_message_id=%s""",
                                (state, json.dumps(status, separators=(',', ':'))[:2000], message))
                        except Exception:
                            # The WhatsApp inbox event remains authoritative if Mega receipts predate this upgrade.
                            pass
            conn.commit()
        finally:
            cursor.close()
    return {"received": True}
