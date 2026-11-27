import base64
import anyio
from functools import partial
import hashlib
import hmac
import json
import os
import secrets
import time
import traceback
from typing import Optional
from urllib.parse import quote, urlparse

from fastapi import APIRouter, HTTPException, Depends, Request, Response, status, Cookie
from pydantic import BaseModel

from app_logging import log_backend_event
from coe_access import COE_ROLES, coe_applications_access, coe_assessment_write, coe_reference_read, coe_roster_read
from database import (
    get_db_connection,
    get_master_db_connection,
    ensure_master_tables,
    ensure_school_profile_table,
    is_production_safe_mode,
)
from security import hash_password, is_password_hashed, verify_password
from tenant_config import is_multi_tenant_mode

router = APIRouter()

# ─────────────────────────────────────────────
#  SECURITY CONSTANTS
# ─────────────────────────────────────────────
SESSION_TIMEOUT = 3600 * 4 # 4 Hours
login_attempts = {} # Simple in-memory rate limiter
AUTH_TOKEN_SECRET = os.getenv("ERP_AUTH_SECRET", "").strip()
if not AUTH_TOKEN_SECRET:
    raise RuntimeError("ERP_AUTH_SECRET must be set before starting the backend")
AUTH_TOKEN_TTL = SESSION_TIMEOUT
BOOTSTRAP_ADMIN_USERNAME = os.getenv("ERP_BOOTSTRAP_ADMIN_USERNAME", "admin").strip() or "admin"
BOOTSTRAP_ADMIN_PASSWORD = os.getenv("ERP_BOOTSTRAP_ADMIN_PASSWORD", "Admin@12345")
MAIN_AUTH_COOKIE = "erp_token"
PARENT_AUTH_COOKIE = "erp_parent_token"
MAIN_AUTH_AUDIENCE = "main"
PARENT_AUTH_AUDIENCE = "parent"

# ─────────────────────────────────────────────
#  MODELS
# ─────────────────────────────────────────────
class LoginRequest(BaseModel):
    username: str
    password: str
    school_code: Optional[str] = None
    remember_device: Optional[bool] = False
    mfa_code: Optional[str] = None

class ParentLoginRequest(LoginRequest):
    pass


class COELoginRequest(LoginRequest):
    pass


class ParentDeviceLoginRequest(BaseModel):
    school_code: str
    device_token: str
    mfa_code: Optional[str] = None

class ParentForgotPasswordRequest(BaseModel):
    identifier: str
    school_code: Optional[str] = None

class ParentResetPasswordRequest(BaseModel):
    token: str
    school_code: Optional[str] = None
    new_password: str


class MFAEnableRequest(BaseModel):
    secret: str
    code: str


class MFADisableRequest(BaseModel):
    code: str

class ParentRegisterRequest(BaseModel):
    username: str
    password: str
    first_name: str
    middle_name: Optional[str] = None
    last_name: str
    email: Optional[str] = None
    mobile1: str
    mobile2: Optional[str] = None
    address: Optional[str] = None
    relationship_type: Optional[str] = "Guardian"

# ─────────────────────────────────────────────
#  HELPERS
# ─────────────────────────────────────────────
def generate_session_id():
    return secrets.token_hex(32)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _client_ip(request: Request) -> str:
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "")


def _b64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode((value + padding).encode("ascii"))


def _sign_payload(payload: dict[str, object]) -> str:
    payload_json = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signature = hmac.new(AUTH_TOKEN_SECRET.encode("utf-8"), payload_json, hashlib.sha256).digest()
    return f"{_b64url_encode(payload_json)}.{_b64url_encode(signature)}"


def _verify_signed_payload(token: str) -> dict[str, object] | None:
    if not token or "." not in token:
        return None

    try:
        payload_b64, signature_b64 = token.split(".", 1)
        payload_bytes = _b64url_decode(payload_b64)
        expected_signature = hmac.new(AUTH_TOKEN_SECRET.encode("utf-8"), payload_bytes, hashlib.sha256).digest()
        if not hmac.compare_digest(expected_signature, _b64url_decode(signature_b64)):
            return None
        payload = json.loads(payload_bytes.decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        exp = int(payload.get("exp") or 0)
        if exp and exp < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _legacy_audience_for_claims(claims: dict[str, object]) -> str:
    role = str(claims.get("role") or "").lower()
    return PARENT_AUTH_AUDIENCE if role == "parent" else MAIN_AUTH_AUDIENCE


def _claims_audience(claims: dict[str, object]) -> str:
    return str(claims.get("aud") or _legacy_audience_for_claims(claims))


def build_auth_token(*, session_id: str, school_id: int | str, username: str, role: str, audience: str) -> str:
    return _sign_payload(
        {
            "session_id": session_id,
            "school_id": str(school_id),
            "username": username,
            "role": role,
            "aud": audience,
            "exp": int(time.time()) + AUTH_TOKEN_TTL,
        }
    )


def peek_auth_claims(token: str) -> dict[str, object] | None:
    return _verify_signed_payload(token)

def ensure_parent_profile_tables(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Details (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) UNIQUE,
            first_name VARCHAR(150),
            middle_name VARCHAR(150),
            last_name VARCHAR(150),
            email VARCHAR(255),
            mobile1 VARCHAR(20),
            mobile2 VARCHAR(20),
            address TEXT,
            relationship_type VARCHAR(40) DEFAULT 'Guardian',
            is_active TINYINT(1) DEFAULT 1
        )
        """
    )
    cursor.execute("SHOW COLUMNS FROM Parent_Details")
    existing_columns = {
        (row["Field"] if isinstance(row, dict) else row[0])
        for row in (cursor.fetchall() or [])
    }
    for column_name, sql in {
        "relationship_type": "ALTER TABLE Parent_Details ADD COLUMN relationship_type VARCHAR(40) DEFAULT 'Guardian' AFTER address",
        "is_active": "ALTER TABLE Parent_Details ADD COLUMN is_active TINYINT(1) DEFAULT 1 AFTER relationship_type",
    }.items():
        if column_name not in existing_columns:
            cursor.execute(sql)


def ensure_user_page_access_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS ERP_User_Page_Access (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) NOT NULL,
            page VARCHAR(150) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_user_page_access (username, page),
            INDEX idx_user_page_access_username (username)
        )
        """
    )


def ensure_sessions_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS ERP_Sessions (
            username VARCHAR(50),
            session_id VARCHAR(100),
            expires BIGINT,
            created_at BIGINT,
            last_seen BIGINT,
            ip_address VARCHAR(80),
            user_agent VARCHAR(255),
            INDEX idx_erp_sessions_user (username),
            INDEX idx_erp_sessions_session (session_id),
            INDEX idx_erp_sessions_expires (expires)
        )
        """
    )
    cursor.execute("SHOW COLUMNS FROM ERP_Sessions")
    existing_columns = {
        (row["Field"] if isinstance(row, dict) else row[0])
        for row in (cursor.fetchall() or [])
    }
    column_sql = {
        "created_at": "ALTER TABLE ERP_Sessions ADD COLUMN created_at BIGINT AFTER expires",
        "last_seen": "ALTER TABLE ERP_Sessions ADD COLUMN last_seen BIGINT AFTER created_at",
        "ip_address": "ALTER TABLE ERP_Sessions ADD COLUMN ip_address VARCHAR(80) AFTER last_seen",
        "user_agent": "ALTER TABLE ERP_Sessions ADD COLUMN user_agent VARCHAR(255) AFTER ip_address",
    }
    for column_name, sql in column_sql.items():
        if column_name not in existing_columns:
            cursor.execute(sql)


def ensure_parent_auth_tables(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Device_Tokens (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) NOT NULL,
            token_hash CHAR(64) NOT NULL UNIQUE,
            created_at BIGINT NOT NULL,
            expires BIGINT NOT NULL,
            last_used_at BIGINT,
            ip_address VARCHAR(80),
            user_agent VARCHAR(255),
            INDEX idx_parent_device_user (username),
            INDEX idx_parent_device_expires (expires)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Login_Activity (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) NOT NULL,
            login_at BIGINT NOT NULL,
            ip_address VARCHAR(80),
            user_agent VARCHAR(255),
            method VARCHAR(40) DEFAULT 'password',
            INDEX idx_parent_login_activity_user (username, login_at)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS Parent_Password_Reset_Tokens (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) NOT NULL,
            token_hash CHAR(64) NOT NULL UNIQUE,
            created_at BIGINT NOT NULL,
            expires BIGINT NOT NULL,
            used_at BIGINT NULL,
            requested_ip VARCHAR(80),
            delivery_target VARCHAR(255),
            INDEX idx_parent_reset_user (username),
            INDEX idx_parent_reset_expires (expires)
        )
        """
    )


def _record_parent_login(cursor, username: str, request: Request, method: str = "password") -> None:
    cursor.execute(
        """
        INSERT INTO Parent_Login_Activity (username, login_at, ip_address, user_agent, method)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (username, int(time.time()), _client_ip(request), (request.headers.get("user-agent") or "")[:255], method),
    )


def _create_session(cursor, username: str, request: Request, response: Response, school_id: int | str, role: str):
    session_id = generate_session_id()
    expires = int(time.time()) + SESSION_TIMEOUT
    now_ts = int(time.time())
    is_parent_session = str(role or "").lower() == "parent"
    if is_parent_session:
        cursor.execute("SELECT COALESCE(is_active, 1) AS is_active FROM Parent_Details WHERE username=%s", (username,))
        parent_profile = cursor.fetchone()
        if parent_profile and int(parent_profile.get("is_active") or 0) != 1:
            raise HTTPException(status_code=401, detail="Invalid username or password")
    cookie_name = PARENT_AUTH_COOKIE if is_parent_session else MAIN_AUTH_COOKIE
    audience = PARENT_AUTH_AUDIENCE if is_parent_session else MAIN_AUTH_AUDIENCE
    cursor.execute(
        "INSERT INTO ERP_Sessions (username, session_id, expires, created_at, last_seen, ip_address, user_agent) VALUES (%s, %s, %s, %s, %s, %s, %s)",
        (username, session_id, expires, now_ts, now_ts, _client_ip(request), (request.headers.get("user-agent") or "")[:255]),
    )
    auth_token = build_auth_token(
        session_id=session_id,
        school_id=school_id,
        username=username,
        role=role,
        audience=audience,
    )
    response.delete_cookie(PARENT_AUTH_COOKIE if not is_parent_session else MAIN_AUTH_COOKIE, path="/")
    response.set_cookie(
        key=cookie_name,
        value=auth_token,
        httponly=True,
        max_age=SESSION_TIMEOUT,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )
    return session_id, expires


def _maybe_issue_parent_device_token(cursor, user: dict, request: Request, remember_device: bool) -> Optional[dict]:
    if user.get("role") != "parent" or not remember_device:
        return None
    raw_token = secrets.token_urlsafe(48)
    now_ts = int(time.time())
    expires = now_ts + (60 * 24 * 3600)
    cursor.execute(
        """
        INSERT INTO Parent_Device_Tokens (username, token_hash, created_at, expires, last_used_at, ip_address, user_agent)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (user["username"], _hash_token(raw_token), now_ts, expires, now_ts, _client_ip(request), (request.headers.get("user-agent") or "")[:255]),
    )
    return {"token": raw_token, "expires_at": expires}


def _get_tenant_connection_for_school_code(school_code: str):
    normalized = (school_code or "").strip().upper()
    if not normalized:
        raise HTTPException(status_code=400, detail="school_code is required")
    master_conn = get_master_db_connection()
    if not master_conn:
        raise HTTPException(503, "Company directory unavailable; school routing refused")
    try:
        with master_conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                ensure_master_tables(master_conn)
            cursor.execute(
                "SELECT id, school_code, school_name, db_name, db_host, db_port, is_active FROM erp_schools WHERE school_code = %s LIMIT 1",
                (normalized,),
            )
            school = cursor.fetchone()
            if not school or not school.get("is_active", 1):
                raise HTTPException(status_code=404, detail="School not found or inactive")
        tenant_overrides = {
            "host": school.get("db_host") or None,
            "port": int(school.get("db_port") or 3306),
            "database": school["db_name"],
        }
        tenant_overrides = {key: value for key, value in tenant_overrides.items() if value not in (None, "")}
        return get_db_connection(overrides=tenant_overrides), school
    finally:
        master_conn.close()


def _request_tenant(request: Request):
    return getattr(request.state, "tenant", None)


def _tenant_school_code(tenant) -> str:
    return str(getattr(tenant, "school_code", "") or getattr(tenant, "tenant_id", "") or "LOCAL").strip().upper()


def _reject_conflicting_school_code(submitted_code: str | None, tenant) -> None:
    submitted = (submitted_code or "").strip().upper()
    if not submitted:
        return
    allowed = {
        _tenant_school_code(tenant),
        str(getattr(tenant, "tenant_id", "") or "").strip().upper(),
    }
    if submitted not in {value for value in allowed if value}:
        raise HTTPException(status_code=403, detail="School code does not match this hostname")
        log_backend_event(
            "tenant_school_code_ignored",
            submitted_school_code=submitted,
            tenant_id=getattr(tenant, "tenant_id", ""),
            tenant_school_code=getattr(tenant, "school_code", ""),
            reason="host_resolved_tenant_takes_precedence",
        )
        return


def _host_tenant_connection(request: Request, submitted_school_code: str | None = None):
    tenant = _request_tenant(request)
    if not tenant:
        raise HTTPException(status_code=404, detail="Unknown tenant host")
    _reject_conflicting_school_code(submitted_school_code, tenant)
    school = {
        "id": getattr(tenant, "tenant_id", "tenant"),
        "school_code": _tenant_school_code(tenant),
        "school_name": getattr(tenant, "display_name", "") or getattr(tenant, "tenant_id", "Tenant"),
        "tenant_id": getattr(tenant, "tenant_id", ""),
    }
    return get_db_connection(), school


def _auth_schema_bootstrap(cursor) -> None:
    if is_production_safe_mode():
        return
    ensure_parent_profile_tables(cursor)
    cursor.execute(
        "CREATE TABLE IF NOT EXISTS ERP_Users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) UNIQUE, password VARCHAR(255), role VARCHAR(20) DEFAULT 'admin')"
    )
    cursor.execute("SHOW COLUMNS FROM ERP_Users")
    existing_columns = {(row["Field"] if isinstance(row, dict) else row[0]) for row in (cursor.fetchall() or [])}
    for column_name, sql in {
        "mfa_enabled": "ALTER TABLE ERP_Users ADD COLUMN mfa_enabled TINYINT(1) NOT NULL DEFAULT 0",
        "mfa_secret": "ALTER TABLE ERP_Users ADD COLUMN mfa_secret VARCHAR(64) NULL",
        "mfa_last_counter": "ALTER TABLE ERP_Users ADD COLUMN mfa_last_counter BIGINT NULL",
    }.items():
        if column_name not in existing_columns:
            cursor.execute(sql)
    ensure_sessions_table(cursor)
    ensure_parent_auth_tables(cursor)
    ensure_bootstrap_admin(cursor)


def _totp_code(secret: str, counter: int) -> str:
    normalized = secret.upper().replace(" ", "")
    key = base64.b32decode(normalized + "=" * ((8 - len(normalized) % 8) % 8), casefold=True)
    digest = hmac.new(key, counter.to_bytes(8, "big"), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = int.from_bytes(digest[offset:offset + 4], "big") & 0x7FFFFFFF
    return str(value % 1000000).zfill(6)


def _valid_totp(secret: str | None, code: str | None, now: int | None = None) -> tuple[bool, int | None]:
    if not secret or not code or not str(code).isdigit() or len(str(code)) != 6:
        return False, None
    counter = int((now or int(time.time())) // 30)
    for candidate in (counter - 1, counter, counter + 1):
        if hmac.compare_digest(_totp_code(secret, candidate), str(code)):
            return True, candidate
    return False, None


def _mfa_credentials_valid(req: LoginRequest, user: dict) -> bool:
    if not int(user.get("mfa_enabled", 0) or 0):
        return True
    valid, _ = _valid_totp(user.get("mfa_secret"), req.mfa_code)
    return valid


def _tenant_connection_for_request(request: Request, school_code: str | None = None):
    if is_multi_tenant_mode():
        return _host_tenant_connection(request, school_code)
    return _get_tenant_connection_for_school_code(school_code or "LOCAL")


def _profile_image_media_type(value: bytes) -> str:
    if value.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if value.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if value.startswith(b"GIF87a") or value.startswith(b"GIF89a"):
        return "image/gif"
    if value.startswith(b"RIFF") and value[8:12] == b"WEBP":
        return "image/webp"
    if value.lstrip().startswith(b"<svg"):
        return "image/svg+xml"
    return "image/png"


def _profile_image_url(row: dict, key: str) -> str:
    value = row.get(key) if row else None
    if not value:
        return ""
    return f"data:{_profile_image_media_type(value)};base64,{base64.b64encode(value).decode('ascii')}"


@router.get("/school/login-image/{slot}")
def get_public_school_login_image(slot: str, request: Request, code: str = ""):
    column_map = {
        "header": "login_header_image",
        "left": "login_left_image",
        "footer": "login_footer_image",
    }
    column = column_map.get((slot or "").strip().lower())
    if not column:
        raise HTTPException(status_code=404, detail="Image not found")

    from platform_login_branding import images
    platform = images()
    if platform is not None:
        value = platform[column + '_url']
        if not value:
            raise HTTPException(404, 'Image not found')
        media, encoded = value.split(';base64,', 1)
        return Response(content=base64.b64decode(encoded), media_type=media.removeprefix('data:'), headers={'Cache-Control': 'no-store'})

    tenant_conn, _school = _tenant_connection_for_request(request, code or None)
    cursor = None
    try:
        if not is_production_safe_mode():
            ensure_school_profile_table(tenant_conn)
        cursor = tenant_conn.cursor(dictionary=True)
        cursor.execute(f"SELECT {column} AS image_blob FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
        value = row.get("image_blob")
        if not value:
            raise HTTPException(status_code=404, detail="Image not found")
        return Response(content=value, media_type=_profile_image_media_type(value))
    finally:
        if cursor:
            cursor.close()
        if tenant_conn and tenant_conn.is_connected():
            tenant_conn.close()


@router.get("/school/info")
def get_public_school_info(request: Request, code: str = ""):
    # Internal pages use the school-owned logo through this existing endpoint.
    return _public_school_info(request, code, None)


@router.get("/school/login-info")
def get_public_school_login_info(request: Request, code: str = ""):
    from platform_login_branding import images
    return _public_school_info(request, code, images())


def _public_school_info(request: Request, code: str, platform):
    from institution_profiles import institution_profile
    tenant_conn, school = _tenant_connection_for_request(request, code or None)
    cursor = None
    try:
        if not is_production_safe_mode():
            ensure_school_profile_table(tenant_conn)
        cursor = tenant_conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM school_profile WHERE id = 1 LIMIT 1")
        profile = cursor.fetchone() or {}
        cursor.execute("SHOW TABLES LIKE 'academicyear'")
        academic_year = ''
        if cursor.fetchone():
            cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
            academic_year = (cursor.fetchone() or {}).get('AcademicYear') or ''
        address = ", ".join(
            part
            for part in (
                profile.get("address_line1") or "",
                profile.get("address_line2") or "",
                profile.get("address_line3") or "",
            )
            if part
        )
        profile_type = institution_profile(profile.get("institution_profile"))
        return {
            "status": "success",
            "name": profile.get("school_name") or school.get("school_name") or school.get("school_code") or "Institute ERP",
            "institution_profile": profile_type,
            "motto": profile.get("sub_line") or (
                "Excellence in School Management" if profile_type == "school"
                else "Excellence in College Management"
            ),
            "address": address,
            "phone": profile.get("contact_info") or "",
            "academic_year": academic_year,
            "login_ticker_text": profile.get("login_ticker_text") or "",
            "show_login_news": str(profile.get("show_login_news", 1)).strip().lower() not in ("0", "false", "no", "off", ""),
            "show_parent_login_news": str(profile.get("show_parent_login_news", 1)).strip().lower() not in ("0", "false", "no", "off", ""),
            "show_parent_dashboard_news": str(profile.get("show_parent_dashboard_news", 0)).strip().lower() not in ("0", "false", "no", "off", ""),
            "logo_url": platform['logo_url'] if platform is not None else _profile_image_url(profile, "logo"),
            "login_header_image_url": platform['login_header_image_url'] if platform is not None else _profile_image_url(profile, "login_header_image"),
            "login_left_image_url": platform['login_left_image_url'] if platform is not None else _profile_image_url(profile, "login_left_image"),
            "login_footer_image_url": platform['login_footer_image_url'] if platform is not None else _profile_image_url(profile, "login_footer_image"),
        }
    finally:
        if cursor:
            cursor.close()
        if tenant_conn and tenant_conn.is_connected():
            tenant_conn.close()


def get_allowed_pages_for_user(cursor, username: str) -> list[str]:
    if not is_production_safe_mode():
        ensure_user_page_access_table(cursor)
    try:
        cursor.execute(
            "SELECT page FROM ERP_User_Page_Access WHERE username = %s ORDER BY page",
            (username,),
        )
        return [row["page"] if isinstance(row, dict) else row[0] for row in cursor.fetchall()]
    except Exception:
        if is_production_safe_mode():
            return []
        raise


def _normalize_access_page(value: str) -> str:
    path = urlparse(value or "").path.replace("\\", "/")
    page = path.rsplit("/", 1)[-1].strip().lower()
    return page


def ensure_bootstrap_admin(cursor):
    cursor.execute("SELECT 1 FROM ERP_Users WHERE role = 'admin' LIMIT 1")
    if cursor.fetchone() is None:
        cursor.execute(
            "INSERT INTO ERP_Users (username, password, role) VALUES (%s, %s, 'admin')",
            (BOOTSTRAP_ADMIN_USERNAME, hash_password(BOOTSTRAP_ADMIN_PASSWORD)),
        )

def verify_session(session_token: str, *, expected_audience: str | None = None):
    if not session_token:
        return None

    claims = _verify_signed_payload(session_token)
    if not claims:
        return None
    if expected_audience and _claims_audience(claims) != expected_audience:
        return None

    if is_multi_tenant_mode():
        from request_context import get_tenant_id
        from tenant_config import get_tenant_by_id
        tenant_id = get_tenant_id()
        tenant = get_tenant_by_id(tenant_id)
        if not tenant or not tenant.is_active or str(claims.get("school_id") or "") != tenant_id:
            return None

    conn = get_db_connection()
    if not conn:
        return None
    try:
        with conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                ensure_parent_profile_tables(cursor)
                ensure_user_page_access_table(cursor)
                ensure_sessions_table(cursor)
            cursor.execute(
                "SELECT u.*, COALESCE(d.first_name, '') AS first_name, COALESCE(d.middle_name, '') AS middle_name, COALESCE(d.last_name, '') AS last_name, COALESCE(d.email, '') AS email, COALESCE(d.mobile1, '') AS mobile1, COALESCE(d.mobile2, '') AS mobile2, COALESCE(d.address, '') AS address "
                "FROM ERP_Users u "
                "JOIN (SELECT username, session_id, expires FROM ERP_Sessions) s ON u.username = s.username "
                "LEFT JOIN Parent_Details d ON u.username = d.username "
                "WHERE s.session_id = %s AND s.expires > %s",
                (claims["session_id"], int(time.time()))
            )
            user = cursor.fetchone()
            if user:
                if not int(user.get("is_active", 1) or 0):
                    return None
                role = str(user.get("role") or "").lower()
                if expected_audience == MAIN_AUTH_AUDIENCE and role == "parent":
                    return None
                if expected_audience == PARENT_AUTH_AUDIENCE and role != "parent":
                    return None
                cursor.execute("UPDATE ERP_Sessions SET last_seen = %s WHERE session_id = %s", (int(time.time()), claims["session_id"]))
                conn.commit()
                claim_school_id = claims.get("school_id") or user.get("school_id") or 0
                try:
                    user["school_id"] = int(claim_school_id)
                except (TypeError, ValueError):
                    user["school_id"] = str(claim_school_id)
                user["session_id"] = claims.get("session_id")
                user["expires_at"] = int(user.get("expires") or claims.get("exp") or 0)
                user["allowed_pages"] = [] if user.get("role") == "admin" else get_allowed_pages_for_user(cursor, user["username"])
                if role == "faculty" and "teachermeetings.html" not in {p.lower() for p in user["allowed_pages"]}:
                    user["allowed_pages"].append("TeacherMeetings.html")
            return user
    except Exception as exc:
        print(f"[AuthRouter.verify_session] Session verification failed: {exc}")
        traceback.print_exc()
        return None
    finally:
        conn.close()


def _valid_login_credentials(req: LoginRequest, user: dict | None) -> bool:
    return bool(
        user
        and int(user.get("is_active", 1) or 0)
        and (not isinstance(req, ParentLoginRequest) or user.get("role") == "parent")
        and (not isinstance(req, COELoginRequest) or user.get("role") in COE_ROLES)
        and verify_password(req.password, user.get("password"))
        and _mfa_credentials_valid(req, user)
    )


def _login_against_local_database(req: LoginRequest, response: Response, request: Request):
    tenant_conn = get_db_connection()
    client_ip = request.client.host if request.client else ""
    if not tenant_conn:
        log_backend_event("login_failed", username=req.username, school_code=req.school_code, reason="tenant_db_unavailable_local_fallback", client_ip=client_ip)
        raise HTTPException(status_code=503, detail="Unable to connect to the school database")

    try:
        with tenant_conn.cursor(dictionary=True) as cursor:
            _auth_schema_bootstrap(cursor)
            tenant_conn.commit()

            cursor.execute("SELECT * FROM ERP_Users WHERE username = %s", (req.username,))
            user = cursor.fetchone()

            if not _valid_login_credentials(req, user):
                log_backend_event("login_failed", username=req.username, school_code=req.school_code, school_id=1, reason="invalid_credentials_local_fallback", client_ip=client_ip)
                raise HTTPException(status_code=401, detail="Invalid username or password")

            if not is_production_safe_mode() and not is_password_hashed(user.get('password')):
                cursor.execute(
                    "UPDATE ERP_Users SET password = %s WHERE username = %s",
                    (hash_password(req.password), user['username']),
                )
                tenant_conn.commit()

            _create_session(cursor, user["username"], request, response, 1, user["role"])
            _record_parent_login(cursor, user["username"], request, "password") if user.get("role") == "parent" else None
            device = _maybe_issue_parent_device_token(cursor, user, request, bool(req.remember_device))
            tenant_conn.commit()

            school_id = 1
            school_code = (req.school_code or "").strip().upper() or "LOCAL"

            log_backend_event("login_success", username=user["username"], role=user["role"], school_id=school_id, school_code=school_code, client_ip=client_ip, mode="local_fallback")
            response_payload = {"status": "success", "username": user['username'], "role": user['role'], "school_id": school_id, "school_code": school_code, "mode": "local_fallback"}
            if device:
                response_payload["device_token"] = device["token"]
                response_payload["device_token_expires_at"] = device["expires_at"]
            return response_payload
    finally:
        tenant_conn.close()


def _login_against_host_tenant(req: LoginRequest, response: Response, request: Request):
    tenant = _request_tenant(request)
    if not tenant:
        raise HTTPException(status_code=404, detail="Unknown tenant host")
    _reject_conflicting_school_code(req.school_code, tenant)

    tenant_conn = get_db_connection()
    client_ip = request.client.host if request.client else ""
    if not tenant_conn:
        log_backend_event(
            "login_failed",
            username=req.username,
            tenant_id=getattr(tenant, "tenant_id", ""),
            reason="tenant_db_unavailable",
            client_ip=client_ip,
        )
        raise HTTPException(status_code=503, detail="Unable to connect to the tenant database")

    try:
        with tenant_conn.cursor(dictionary=True) as cursor:
            _auth_schema_bootstrap(cursor)
            tenant_conn.commit()

            cursor.execute("SELECT * FROM ERP_Users WHERE username = %s", (req.username,))
            user = cursor.fetchone()

            if not _valid_login_credentials(req, user):
                log_backend_event(
                    "login_failed",
                    username=req.username,
                    tenant_id=getattr(tenant, "tenant_id", ""),
                    school_code=_tenant_school_code(tenant),
                    reason="invalid_credentials",
                    client_ip=client_ip,
                    mode="host_tenant",
                )
                raise HTTPException(status_code=401, detail="Invalid username or password")

            if not is_production_safe_mode() and not is_password_hashed(user.get("password")):
                cursor.execute(
                    "UPDATE ERP_Users SET password = %s WHERE username = %s",
                    (hash_password(req.password), user["username"]),
                )
                tenant_conn.commit()

            _create_session(cursor, user["username"], request, response, tenant.tenant_id, user["role"])
            if user.get("role") == "parent":
                _record_parent_login(cursor, user["username"], request, "password")
            device = _maybe_issue_parent_device_token(cursor, user, request, bool(req.remember_device))
            tenant_conn.commit()

            log_backend_event(
                "login_success",
                username=user["username"],
                role=user["role"],
                tenant_id=tenant.tenant_id,
                school_code=_tenant_school_code(tenant),
                client_ip=client_ip,
                mode="host_tenant",
            )
            response_payload = {
                "status": "success",
                "username": user["username"],
                "role": user["role"],
                "school_id": tenant.tenant_id,
                "tenant_id": tenant.tenant_id,
                "school_code": _tenant_school_code(tenant),
                "mode": "host_tenant",
            }
            if device:
                response_payload["device_token"] = device["token"]
                response_payload["device_token_expires_at"] = device["expires_at"]
            return response_payload
    finally:
        tenant_conn.close()

# ─────────────────────────────────────────────
#  MIDDLEWARE / DEPENDENCIES
# ─────────────────────────────────────────────
async def get_current_user(request: Request, erp_token: str = Cookie(None)):
    if not erp_token:
        raise HTTPException(status_code=401, detail="Unauthorized - Missing Token")
    
    user = await anyio.to_thread.run_sync(partial(verify_session, erp_token, expected_audience=MAIN_AUTH_AUDIENCE))
    if not user:
        raise HTTPException(status_code=401, detail="Unauthorized - Main ERP session required")
    if user.get("role") in COE_ROLES:
        path = request.url.path
        allowed = (
            (request.method, path) in {
                ("GET", "/api/auth/verify"),
                ("POST", "/api/auth/logout"),
                ("GET", "/api/coe/home"),
            }
            or (user["role"] == "coe" and (path.startswith("/api/coe/") or coe_reference_read(request)
                                          or coe_assessment_write(request) or coe_applications_access(request)))
            or (user["role"] == "coe_scanner" and (path.startswith("/api/coe/scans/") or coe_roster_read(request)))
            or (user["role"] == "coe_evaluator" and path.startswith("/api/coe/evaluation/"))
            or (user["role"] == "coe_reviewer" and path.startswith("/api/coe/review/"))
            or (user["role"] in ("coe_operator", "coe_faculty_marks", "coe_reviewer")
                and path.startswith("/api/coe/marks/"))
        )
        if not allowed:
            raise HTTPException(403, "This account has access to the COE workspace only.")
    if user.get("role") in ("college_student", "college_hod"):
        allowed_paths = {"/api/auth/verify", "/api/auth/logout", "/api/college-academics/portal"}
        promotion = "/api/college-academics/promotion"
        path = request.url.path
        suffix = path.removeprefix(promotion + "/").split("/")
        if user["role"] == "college_student":
            allowed_paths.add("/api/college-operations/exam-applications")
        if user["role"] == "college_student" and path.startswith(promotion + "/"):
            if suffix == ["registration"] or (len(suffix) in (2, 3) and suffix[0] == "registration"
                    and suffix[1].isdigit() and (len(suffix) == 2 or suffix[2] == "choices")):
                allowed_paths.add(path)
        if user["role"] == "college_hod":
            allowed_paths.update({
                "/api/college-academics/attendance-oversight",
                "/api/college-academics/attendance-oversight/report",
                "/api/college-academics/attendance-oversight/decision",
                promotion + "/options",
            })
            if (path.startswith(promotion + "/") and len(suffix) in (2, 3) and suffix[0] == "batches"
                    and suffix[1].isdigit() and (len(suffix) == 2 or suffix[2] == "review")):
                allowed_paths.add(path)
        if request.url.path not in allowed_paths:
            raise HTTPException(403, "This account has access to the College Portal only.")
    return user

async def get_current_parent(erp_parent_token: str = Cookie(None)):
    if not erp_parent_token:
        raise HTTPException(status_code=401, detail="Unauthorized - Missing Parent Token")

    user = await anyio.to_thread.run_sync(partial(verify_session, erp_parent_token, expected_audience=PARENT_AUTH_AUDIENCE))
    if not user:
        raise HTTPException(status_code=401, detail="Unauthorized - Invalid Parent Session")
    if user.get('role') != 'parent':
        raise HTTPException(status_code=403, detail="Forbidden: parent access only")
    conn = get_db_connection()
    if conn:
        try:
            cursor = conn.cursor(dictionary=True)
            if not is_production_safe_mode():
                ensure_parent_profile_tables(cursor)
            cursor.execute("SELECT COALESCE(is_active, 1) AS is_active FROM Parent_Details WHERE username=%s", (user.get("username"),))
            row = cursor.fetchone()
            if row and int(row.get("is_active") or 0) != 1:
                raise HTTPException(status_code=403, detail="Parent account is inactive")
        finally:
            conn.close()
    return user

def require_roles(*roles):
    """
    Dependency to enforce role-based access. Admin is always allowed.
    Usage: user: dict = Depends(require_roles('cashier', 'admin'))
    """
    async def wrapper(request: Request, user: dict = Depends(get_current_user)):
        role = user.get('role')
        if role == 'admin' or role in roles:
            return user
        raise HTTPException(status_code=403, detail="Forbidden: insufficient role")
    return wrapper


def require_college_exam_access(request: Request, user: dict = Depends(get_current_user)):
    if user["role"] == "admin" or (user["role"] == "coe" and (coe_reference_read(request) or coe_assessment_write(request) or coe_applications_access(request))):
        return user
    if user["role"] == "coe_scanner" and coe_roster_read(request):
        return user
    raise HTTPException(403, "Forbidden: insufficient role")

# ─────────────────────────────────────────────
#  ENDPOINTS
# ─────────────────────────────────────────────

@router.post("/auth/mfa/setup")
def mfa_setup(user: dict = Depends(get_current_user)):
    """Create an enrollment secret; MFA is enabled only after code confirmation."""
    secret = base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")
    issuer = os.getenv("ERP_MFA_ISSUER", "University ERP").strip() or "University ERP"
    label = f"{issuer}:{user.get('username', '')}"
    return {"status": "success", "secret": secret, "otpauth_uri": f"otpauth://totp/{quote(label)}?secret={secret}&issuer={quote(issuer)}"}


@router.get("/auth/mfa/status")
def mfa_status(user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(503, "Database connection failed")
    try:
        with conn.cursor(dictionary=True) as cursor:
            cursor.execute("SELECT COALESCE(mfa_enabled,0) AS mfa_enabled FROM ERP_Users WHERE username=%s", (user.get("username"),))
            row = cursor.fetchone() or {}
            return {"status": "success", "mfa_enabled": bool(int(row.get("mfa_enabled", 0) or 0))}
    finally:
        conn.close()


@router.post("/auth/mfa/enable")
def mfa_enable(payload: MFAEnableRequest, user: dict = Depends(get_current_user)):
    valid, counter = _valid_totp(payload.secret, payload.code)
    if not valid:
        raise HTTPException(422, "Invalid authenticator code")
    conn = get_db_connection()
    if not conn:
        raise HTTPException(503, "Database connection failed")
    try:
        with conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                _auth_schema_bootstrap(cursor)
            cursor.execute("UPDATE ERP_Users SET mfa_enabled=1,mfa_secret=%s,mfa_last_counter=%s WHERE username=%s", (payload.secret.upper().replace(" ", ""), counter, user.get("username")))
            conn.commit()
        return {"status": "success", "mfa_enabled": True}
    finally:
        conn.close()


@router.post("/auth/mfa/disable")
def mfa_disable(payload: MFADisableRequest, user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(503, "Database connection failed")
    try:
        with conn.cursor(dictionary=True) as cursor:
            cursor.execute("SELECT mfa_enabled,mfa_secret FROM ERP_Users WHERE username=%s", (user.get("username"),))
            row = cursor.fetchone() or {}
            valid, _ = _valid_totp(row.get("mfa_secret"), payload.code)
            if int(row.get("mfa_enabled", 0) or 0) and not valid:
                raise HTTPException(422, "Invalid authenticator code")
            cursor.execute("UPDATE ERP_Users SET mfa_enabled=0,mfa_secret=NULL,mfa_last_counter=NULL WHERE username=%s", (user.get("username"),))
            conn.commit()
        return {"status": "success", "mfa_enabled": False}
    finally:
        conn.close()

@router.post("/auth/login")
async def login(req: LoginRequest, response: Response, request: Request):
    client_ip = request.client.host if request.client else ""
    now = time.time()
    tenant = _request_tenant(request) if is_multi_tenant_mode() else None
    attempt_key = (getattr(tenant, "tenant_id", "") or (req.school_code or "LOCAL").upper(), client_ip, req.username.casefold())
    if attempt_key in login_attempts:
        last_attempt, attempts = login_attempts[attempt_key]
        if now - last_attempt < 60 and attempts >= 5:
            raise HTTPException(status_code=429, detail="Too many attempts. Lockout for 1 minute.")
        if now - last_attempt > 60:
            login_attempts[attempt_key] = (now, 1)
        else:
            login_attempts[attempt_key] = (now, attempts + 1)
    else:
        login_attempts[attempt_key] = (now, 1)

    if is_multi_tenant_mode():
        result = await anyio.to_thread.run_sync(_login_against_host_tenant, req, response, request)
        login_attempts.pop(attempt_key, None)
        return result

    conn = get_master_db_connection()
    if not conn:
        log_backend_event("login_master_unavailable", username=req.username, school_code=req.school_code, reason="master_db_unavailable", client_ip=request.client.host if request.client else "")
        result = _login_against_local_database(req, response, request)
        login_attempts.pop(attempt_key, None)
        return result

    try:
        school_code = (req.school_code or "").strip().upper()
        if not school_code:
            log_backend_event("login_failed", username=req.username, school_code=school_code, reason="missing_school_code", client_ip=client_ip)
            raise HTTPException(status_code=400, detail="school_code is required")

        with conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                ensure_master_tables(conn)
            cursor.execute(
                "SELECT id, school_code, school_name, db_name, db_host, db_port, is_active FROM erp_schools WHERE school_code = %s LIMIT 1",
                (school_code,),
            )
            school = cursor.fetchone()
            if not school or not school.get("is_active", 1):
                log_backend_event("login_failed", username=req.username, school_code=school_code, reason="school_not_found_or_inactive", client_ip=client_ip)
                raise HTTPException(status_code=404, detail="School not found or inactive")

        tenant_overrides = {
            "host": school.get("db_host") or None,
            "port": int(school.get("db_port") or 3306),
            "database": school["db_name"],
        }
        tenant_overrides = {key: value for key, value in tenant_overrides.items() if value not in (None, "")}
        tenant_conn = get_db_connection(overrides=tenant_overrides)
        if not tenant_conn:
            log_backend_event("login_failed", username=req.username, school_code=school_code, school_id=school["id"], reason="tenant_db_unavailable", client_ip=client_ip)
            raise HTTPException(status_code=503, detail="Unable to connect to the school database")

        try:
            with tenant_conn.cursor(dictionary=True) as cursor:
                _auth_schema_bootstrap(cursor)
                tenant_conn.commit()

                cursor.execute("SELECT * FROM ERP_Users WHERE username = %s", (req.username,))
                user = cursor.fetchone()

                if not _valid_login_credentials(req, user):
                    log_backend_event("login_failed", username=req.username, school_code=school_code, school_id=school["id"], reason="invalid_credentials", client_ip=client_ip)
                    raise HTTPException(status_code=401, detail="Invalid username or password")

                if not is_production_safe_mode() and not is_password_hashed(user.get('password')):
                    cursor.execute(
                        "UPDATE ERP_Users SET password = %s WHERE username = %s",
                        (hash_password(req.password), user['username']),
                    )
                    tenant_conn.commit()

                # 3. SESSION PERSISTENCE (Signed auth token)
                _create_session(cursor, user["username"], request, response, school["id"], user["role"])
                _record_parent_login(cursor, user["username"], request, "password") if user.get("role") == "parent" else None
                device = _maybe_issue_parent_device_token(cursor, user, request, bool(req.remember_device))
                tenant_conn.commit()

                log_backend_event("login_success", username=user["username"], role=user["role"], school_id=school["id"], school_code=school["school_code"], client_ip=client_ip)
                response_payload = {"status": "success", "username": user['username'], "role": user['role'], "school_id": school["id"], "school_code": school["school_code"]}
                if device:
                    response_payload["device_token"] = device["token"]
                    response_payload["device_token_expires_at"] = device["expires_at"]
                login_attempts.pop(attempt_key, None)
                return response_payload
        finally:
            tenant_conn.close()
    finally: conn.close()


@router.post("/auth/coe/login")
async def coe_login(req: COELoginRequest, response: Response, request: Request):
    return await login(req, response, request)


@router.post("/auth/parent/login")
async def parent_login(req: ParentLoginRequest, response: Response, request: Request):
    return await login(req, response, request)


@router.post("/auth/parent/device-login")
async def parent_device_login(req: ParentDeviceLoginRequest, response: Response, request: Request):
    tenant_conn, school = _tenant_connection_for_request(request, req.school_code)
    if not tenant_conn:
        raise HTTPException(status_code=503, detail="Unable to connect to the school database")
    try:
        with tenant_conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                ensure_parent_profile_tables(cursor)
                ensure_sessions_table(cursor)
                ensure_parent_auth_tables(cursor)
            now_ts = int(time.time())
            cursor.execute(
                """
                SELECT t.username, u.role, COALESCE(d.is_active, 1) AS is_active
                FROM Parent_Device_Tokens t
                JOIN ERP_Users u ON u.username = t.username
                LEFT JOIN Parent_Details d ON u.username = d.username
                WHERE t.token_hash = %s AND t.expires > %s AND u.role = 'parent'
                  AND COALESCE(d.is_active, 1) = 1
                LIMIT 1
                """,
                (_hash_token(req.device_token), now_ts),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=401, detail="Remembered device is no longer valid")
            cursor.execute("SELECT * FROM ERP_Users WHERE username=%s", (row['username'],))
            account = cursor.fetchone()
            if not account or not int(account.get('is_active', 1) or 0):
                raise HTTPException(status_code=401, detail="Remembered device is no longer valid")
            if int(account.get("mfa_enabled", 0) or 0):
                valid, _ = _valid_totp(account.get("mfa_secret"), req.mfa_code)
                if not valid:
                    raise HTTPException(status_code=401, detail="MFA code required")
            _create_session(cursor, row["username"], request, response, school.get("id", 1), "parent")
            cursor.execute(
                "UPDATE Parent_Device_Tokens SET last_used_at=%s, ip_address=%s, user_agent=%s WHERE token_hash=%s",
                (now_ts, _client_ip(request), (request.headers.get("user-agent") or "")[:255], _hash_token(req.device_token)),
            )
            _record_parent_login(cursor, row["username"], request, "remember_device")
            tenant_conn.commit()
            log_backend_event("parent_device_login_success", username=row["username"], school_id=school.get("id"), school_code=school.get("school_code"), client_ip=_client_ip(request))
            return {
                "status": "success",
                "username": row["username"],
                "role": "parent",
                "school_id": school.get("id", 1),
                "school_code": school.get("school_code", req.school_code),
            }
    except HTTPException:
        raise
    except Exception as exc:
        tenant_conn.rollback()
        raise HTTPException(status_code=500, detail="Unable to restore remembered device session") from exc
    finally:
        tenant_conn.close()


@router.post("/auth/parent/forgot-password")
async def parent_forgot_password(req: ParentForgotPasswordRequest, request: Request):
    import email_service
    from urllib.parse import urlencode
    from starlette.concurrency import run_in_threadpool
    email_delivery = None
    tenant_conn, school = _tenant_connection_for_request(request, req.school_code)
    if not tenant_conn:
        raise HTTPException(status_code=503, detail="Unable to connect to the school database")
    identifier = (req.identifier or "").strip()
    if not identifier:
        raise HTTPException(status_code=400, detail="Enter your registered mobile number or email")
    try:
        with tenant_conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                ensure_parent_profile_tables(cursor)
                ensure_parent_auth_tables(cursor)
            if email_service.enabled():
                cursor.execute('SELECT COUNT(*) AS attempts FROM Parent_Password_Reset_Tokens WHERE requested_ip=%s AND created_at>%s',
                               (_client_ip(request), int(time.time()) - 3600))
                if (cursor.fetchone() or {}).get('attempts', 0) >= 5:
                    raise HTTPException(429, 'Too many reset requests. Try again later.')
            cursor.execute(
                """
                SELECT u.username, COALESCE(d.first_name, '') AS first_name, COALESCE(d.last_name, '') AS last_name,
                       COALESCE(d.email, '') AS email, COALESCE(d.mobile1, '') AS mobile1, COALESCE(d.mobile2, '') AS mobile2
                FROM ERP_Users u
                LEFT JOIN Parent_Details d ON u.username = d.username
                WHERE u.role = 'parent'
                  AND (LOWER(COALESCE(d.email, '')) = LOWER(%s)
                       OR COALESCE(d.mobile1, '') = %s
                       OR COALESCE(d.mobile2, '') = %s
                       OR u.username = %s)
                LIMIT 1
                """,
                (identifier, identifier, identifier, identifier),
            )
            parent = cursor.fetchone()
            if parent:
                reset_token = secrets.token_urlsafe(40)
                now_ts = int(time.time())
                expires = now_ts + 30 * 60
                origin = 'https://bestschool.app' if email_service.enabled() else str(request.base_url).rstrip('/')
                relative_link = '/parent/ParentLogin.html?' + urlencode({'reset_token': reset_token, 'school_code': school.get('school_code', req.school_code or '')})
                reset_url = origin + relative_link
                if email_service.enabled() and parent.get('email'):
                    email_delivery = (parent['email'], 'BestSchool parent portal password reset',
                                      'Use this secure link to reset your parent portal password. This link expires in 30 minutes.', relative_link)
                delivery_targets = ", ".join([v for v in [parent.get("mobile1"), parent.get("email")] if v])
                cursor.execute(
                    """
                    INSERT INTO Parent_Password_Reset_Tokens
                        (username, token_hash, created_at, expires, requested_ip, delivery_target)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (parent["username"], _hash_token(reset_token), now_ts, expires, _client_ip(request), delivery_targets[:255]),
                )
                cursor.execute(
                    "SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'mega_communication_queue' LIMIT 1"
                )
                if cursor.fetchone() and email_delivery is None:
                    cursor.execute(
                        """
                        INSERT INTO mega_communication_queue (
                            batch_id, campaign_type, audience, channel, delivery_channels_json, subject, template_message,
                            rendered_message, workspace_mode, source_type, source_ref, recipient_name, recipient_role,
                            parent_username, mobile_number, email, info_note, status, created_by
                        ) VALUES (%s, 'password_reset', 'parent', 'sms', '["sms","email"]', 'Parent portal password reset', %s,
                                  %s, 'system', 'parent_password_reset', %s, %s, 'parent', %s, %s, %s, 'Password reset link', 'waiting', 'system')
                        """,
                        (
                            f"RESET{now_ts}",
                            "Use this secure link to reset your parent portal password: {{reset_link}}",
                            f"Use this secure link to reset your parent portal password: {reset_url}",
                            parent["username"],
                            f"{parent.get('first_name', '')} {parent.get('last_name', '')}".strip() or parent["username"],
                            parent["username"],
                            parent.get("mobile1") or "",
                            parent.get("email") or "",
                        ),
                    )
                log_backend_event("parent_password_reset_requested", username=parent["username"], school_id=school.get("id"), school_code=school.get("school_code"), client_ip=_client_ip(request))
            tenant_conn.commit()
            if email_delivery:
                recipient, subject, body, link = email_delivery
                await run_in_threadpool(email_service.send_email, recipient, subject, body, relative_link=link)
            return {"status": "success", "message": "If the account has a registered delivery address, a password reset has been requested. Contact your school if it does not arrive."}
    except HTTPException:
        tenant_conn.rollback()
        raise
    except Exception as exc:
        tenant_conn.rollback()
        raise HTTPException(status_code=500, detail="Unable to start password reset right now") from exc
    finally:
        tenant_conn.close()


@router.post("/auth/parent/reset-password")
async def parent_reset_password(req: ParentResetPasswordRequest, request: Request):
    if len(req.new_password or "") < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters")
    tenant_conn, _school = _tenant_connection_for_request(request, req.school_code)
    if not tenant_conn:
        raise HTTPException(status_code=503, detail="Unable to connect to the school database")
    try:
        with tenant_conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                ensure_sessions_table(cursor)
                ensure_parent_auth_tables(cursor)
            now_ts = int(time.time())
            cursor.execute(
                """
                SELECT username
                FROM Parent_Password_Reset_Tokens
                WHERE token_hash = %s AND expires > %s AND used_at IS NULL
                LIMIT 1
                """,
                (_hash_token(req.token), now_ts),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=400, detail="Reset link is invalid or expired")
            cursor.execute(
                "UPDATE ERP_Users SET password=%s WHERE username=%s AND role='parent'",
                (hash_password(req.new_password), row["username"]),
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Parent account not found")
            cursor.execute(
                "UPDATE Parent_Password_Reset_Tokens SET used_at=%s WHERE token_hash=%s",
                (now_ts, _hash_token(req.token)),
            )
            cursor.execute("DELETE FROM ERP_Sessions WHERE username=%s", (row["username"],))
            cursor.execute("DELETE FROM Parent_Device_Tokens WHERE username=%s", (row["username"],))
            tenant_conn.commit()
            log_backend_event("parent_password_reset_completed", username=row["username"])
            return {"status": "success", "message": "Password reset successfully. Please log in with the new password."}
    except HTTPException:
        tenant_conn.rollback()
        raise
    except Exception as exc:
        tenant_conn.rollback()
        raise HTTPException(status_code=500, detail="Unable to reset password right now") from exc
    finally:
        tenant_conn.close()

@router.post("/auth/parent/register")
async def register_parent(payload: ParentRegisterRequest, user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")

    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="Setup required. Complete installation first.")
    try:
        with conn.cursor(dictionary=True) as cursor:
            if not is_production_safe_mode():
                cursor.execute("CREATE TABLE IF NOT EXISTS ERP_Users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) UNIQUE, password VARCHAR(255), role VARCHAR(20) DEFAULT 'admin')")
                cursor.execute("CREATE TABLE IF NOT EXISTS Parent_Student_Map (id INT AUTO_INCREMENT PRIMARY KEY, parent_username VARCHAR(50), stud_id VARCHAR(50), UNIQUE(parent_username, stud_id))")
                cursor.execute("CREATE TABLE IF NOT EXISTS School_Notifications (id INT AUTO_INCREMENT PRIMARY KEY, parent_username VARCHAR(50), stud_id VARCHAR(50), message TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)")
                ensure_parent_profile_tables(cursor)
            cursor.execute("INSERT IGNORE INTO ERP_Users (username, password, role) VALUES (%s, %s, 'parent')", (payload.username, hash_password(payload.password)))
            conn.commit()

            # Store profile + additional parent info
            cursor.execute("INSERT INTO Parent_Details (username, first_name, middle_name, last_name, email, mobile1, mobile2, address, relationship_type, is_active) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,1) ON DUPLICATE KEY UPDATE first_name=VALUES(first_name), middle_name=VALUES(middle_name), last_name=VALUES(last_name), email=VALUES(email), mobile1=VALUES(mobile1), mobile2=VALUES(mobile2), address=VALUES(address), relationship_type=VALUES(relationship_type), is_active=1",
                           (payload.username, payload.first_name, payload.middle_name, payload.last_name, payload.email, payload.mobile1, payload.mobile2, payload.address, payload.relationship_type or "Guardian"))
            conn.commit()

            return {"status": "success", "message": "Parent registered successfully"}
    finally:
        conn.close()

@router.post("/auth/logout")
async def logout(response: Response, erp_token: str = Cookie(None), erp_parent_token: str = Cookie(None)):
    logout_tokens = [token for token in (erp_token, erp_parent_token) if token]
    for token in logout_tokens:
        claims = _verify_signed_payload(token)
        conn = get_db_connection()
        if conn:
            try:
                with conn.cursor() as cursor:
                    if claims:
                        cursor.execute("DELETE FROM ERP_Sessions WHERE session_id = %s", (claims.get("session_id"),))
                    conn.commit()
            finally: conn.close()
        if claims:
            log_backend_event("logout_success", username=claims.get("username"), school_id=claims.get("school_id"), session_id=claims.get("session_id"))
    
    response.delete_cookie(MAIN_AUTH_COOKIE, path="/")
    response.delete_cookie(PARENT_AUTH_COOKIE, path="/")
    return {"status": "success"}

@router.post("/auth/refresh")
async def refresh_session(response: Response, request: Request, erp_token: str = Cookie(None)):
    claims = _verify_signed_payload(erp_token or "")
    if not claims:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    user = verify_session(erp_token, expected_audience=MAIN_AUTH_AUDIENCE)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    expires = int(time.time()) + SESSION_TIMEOUT
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="Unable to connect to the school database")

    try:
        with conn.cursor() as cursor:
            if not is_production_safe_mode():
                ensure_sessions_table(cursor)
            cursor.execute(
                "UPDATE ERP_Sessions SET expires = %s WHERE session_id = %s",
                (expires, claims.get("session_id")),
            )
            conn.commit()
    finally:
        conn.close()

    token = build_auth_token(
        session_id=str(claims.get("session_id")),
        school_id=claims.get("school_id") or user.get("school_id") or 0,
        username=user["username"],
        role=user["role"],
        audience=MAIN_AUTH_AUDIENCE,
    )
    response.set_cookie(
        key=MAIN_AUTH_COOKIE,
        value=token,
        httponly=True,
        max_age=SESSION_TIMEOUT,
        samesite="lax",
        secure=request.url.scheme == "https",
    )
    return {"status": "refreshed", "expires_at": expires, "seconds_remaining": SESSION_TIMEOUT}

@router.get("/auth/verify")
async def verify(request: Request, user: dict = Depends(get_current_user)):
    expires_at = int(user.get("expires_at") or 0)
    tenant = _request_tenant(request)
    return {
        "status": "valid",
        "username": user['username'],
        "role": user['role'],
        "school_id": user.get("school_id"),
        "school_code": _tenant_school_code(tenant) if tenant else "",
        "expires_at": expires_at,
        "seconds_remaining": max(0, expires_at - int(time.time())) if expires_at else None,
        "allowed_pages": user.get("allowed_pages") or [],
    }

@router.get("/auth/parent/verify")
async def verify_parent(user: dict = Depends(get_current_parent)):
    expires_at = int(user.get("expires_at") or 0)
    return {
        "status": "valid",
        "username": user['username'],
        "role": user['role'],
        "school_id": user.get("school_id"),
        "expires_at": expires_at,
        "seconds_remaining": max(0, expires_at - int(time.time())) if expires_at else None,
        "first_name": user.get('first_name'),
        "middle_name": user.get('middle_name'),
        "last_name": user.get('last_name'),
        "email": user.get('email'),
        "mobile1": user.get('mobile1'),
        "mobile2": user.get('mobile2'),
        "address": user.get('address')
    }
