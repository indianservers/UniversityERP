from __future__ import annotations

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import tempfile
import uuid
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlencode
from urllib.request import Request as UrlRequest, urlopen
from urllib.error import HTTPError, URLError

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

import database
from AdminRouter import (
    FULL_BACKUP_DIR,
    _create_complete_database_backup,
    _full_backup_manifest_path,
    _list_full_database_backups,
    _safe_bundle_segment,
)
from AuthRouter import require_roles
from request_context import get_tenant_id
from tenant_config import get_tenant_by_id, is_multi_tenant_mode


def legacy_backup_guard():
    if os.getenv('GOOGLE_DRIVE_SCHOOL_BACKUPS_ONLY', '').lower() == 'true':
        raise HTTPException(410, 'Use School Google Drive in Administration for school-scoped backups and documents.')


router = APIRouter(prefix="/api/integrations/google-drive", tags=["GoogleDriveBackup"], dependencies=[Depends(legacy_backup_guard)])

DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"
GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files"
GOOGLE_DRIVE_UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"
DRIVE_IMPORT_DIR = FULL_BACKUP_DIR / "google-drive-imports"


class ConnectUrlPayload(BaseModel):
    return_url: str = ""


class UploadDriveBackupPayload(BaseModel):
    create_new_backup: bool = False
    backup_file_name: str = ""


class DownloadDriveBackupPayload(BaseModel):
    file_id: str
    file_name: str = ""


def _utc_now() -> str:
    return datetime.utcnow().isoformat() + "Z"


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _unb64url(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _secret_bytes() -> bytes:
    secret = os.getenv("GOOGLE_DRIVE_TOKEN_SECRET") or os.getenv("ERP_AUTH_SECRET") or "change-me-in-production"
    return hashlib.sha256(secret.encode("utf-8")).digest()


def _encrypt_text(value: str) -> str:
    key = _secret_bytes()
    nonce = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(nonce, value.encode("utf-8"), b"erp-google-drive-token-v1")
    return _b64url(nonce + ciphertext)


def _decrypt_text(value: str) -> str:
    raw = _unb64url(value)
    nonce, ciphertext = raw[:12], raw[12:]
    return AESGCM(_secret_bytes()).decrypt(nonce, ciphertext, b"erp-google-drive-token-v1").decode("utf-8")


def _oauth_client_config() -> Dict[str, str]:
    client_id = os.getenv("GOOGLE_DRIVE_CLIENT_ID", "").strip()
    client_secret = os.getenv("GOOGLE_DRIVE_CLIENT_SECRET", "").strip()
    redirect_uri = os.getenv("GOOGLE_DRIVE_REDIRECT_URI", "").strip()

    default_secret_file = Path(__file__).with_name("google_drive_client_secret.json")
    secret_file = os.getenv("GOOGLE_DRIVE_CLIENT_SECRET_FILE", "").strip() or str(default_secret_file)
    if secret_file and Path(secret_file).exists():
        payload = json.loads(Path(secret_file).read_text(encoding="utf-8"))
        web = payload.get("web") or payload.get("installed") or {}
        client_id = client_id or str(web.get("client_id") or "").strip()
        client_secret = client_secret or str(web.get("client_secret") or "").strip()
        redirect_uri = redirect_uri or (web.get("redirect_uris") or [""])[0]

    if not client_id or not client_secret or not redirect_uri:
        raise HTTPException(
            status_code=500,
            detail="Google Drive OAuth is not configured. Set GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, and GOOGLE_DRIVE_REDIRECT_URI.",
        )
    return {"client_id": client_id, "client_secret": client_secret, "redirect_uri": redirect_uri}


def _sign_state(payload: Dict[str, Any]) -> str:
    body = _b64url(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = hmac.new(_secret_bytes(), body.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def _verify_state(state: str) -> Dict[str, Any]:
    try:
        body, sig = state.split(".", 1)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid OAuth state.") from exc
    expected = hmac.new(_secret_bytes(), body.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        raise HTTPException(status_code=400, detail="Invalid OAuth state signature.")
    payload = json.loads(_unb64url(body).decode("utf-8"))
    expires_at = datetime.fromisoformat(str(payload.get("expires_at", "")).replace("Z", "+00:00")).replace(tzinfo=None)
    if expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="OAuth state expired.")
    return payload


def _request_tenant_key(request: Request) -> Dict[str, str]:
    tenant = getattr(request.state, "tenant", None)
    tenant_id = str(getattr(tenant, "tenant_id", "") or get_tenant_id() or "LOCAL").strip() or "LOCAL"
    school_name = str(getattr(tenant, "display_name", "") or "Local School").strip()
    branch_name = str(getattr(tenant, "branch_code", "") or "").strip()
    if not is_multi_tenant_mode():
        tenant_id = "LOCAL"
    return {"tenant_id": tenant_id, "school_name": school_name, "branch_name": branch_name}


def _tenant_connection_from_id(tenant_id: str):
    if is_multi_tenant_mode() and tenant_id and tenant_id != "LOCAL":
        tenant = get_tenant_by_id(tenant_id)
        if not tenant:
            raise HTTPException(status_code=404, detail="Tenant not found for Google Drive callback.")
        return database.get_db_connection(overrides=tenant.mysql_config())
    return database.get_db_connection()


def _ensure_tables(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS erp_google_drive_backup_config (
                id INT AUTO_INCREMENT PRIMARY KEY,
                tenant_id VARCHAR(120) NOT NULL UNIQUE,
                google_email VARCHAR(255) DEFAULT '',
                refresh_token_encrypted LONGTEXT NOT NULL,
                drive_root_folder_id VARCHAR(255) DEFAULT '',
                drive_school_folder_id VARCHAR(255) DEFAULT '',
                enabled TINYINT(1) NOT NULL DEFAULT 1,
                connected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS erp_google_drive_backup_uploads (
                id INT AUTO_INCREMENT PRIMARY KEY,
                tenant_id VARCHAR(120) NOT NULL,
                local_zip_path TEXT,
                drive_file_id VARCHAR(255) DEFAULT '',
                drive_file_name VARCHAR(255) DEFAULT '',
                status VARCHAR(40) NOT NULL DEFAULT 'pending',
                error_message TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_google_drive_uploads_tenant (tenant_id, created_at)
            )
            """
        )
        conn.commit()
    finally:
        cursor.close()


def _http_json(url: str, *, method: str = "GET", headers: Optional[Dict[str, str]] = None, data: Any = None) -> Dict[str, Any]:
    body = None
    req_headers = dict(headers or {})
    if data is not None:
        if isinstance(data, dict):
            body = urlencode(data).encode("utf-8")
            req_headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
        elif isinstance(data, bytes):
            body = data
        else:
            body = str(data).encode("utf-8")
    request = UrlRequest(url, data=body, headers=req_headers, method=method)
    try:
        with urlopen(request, timeout=30) as response:
            raw = response.read()
            return json.loads(raw.decode("utf-8")) if raw else {}
    except HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise HTTPException(status_code=502, detail=f"Google API error: {detail}") from exc
    except URLError as exc:
        raise HTTPException(status_code=503, detail=f"Unable to reach Google Drive: {exc}") from exc


def _exchange_code_for_tokens(code: str) -> Dict[str, Any]:
    cfg = _oauth_client_config()
    return _http_json(
        GOOGLE_TOKEN_URL,
        method="POST",
        data={
            "code": code,
            "client_id": cfg["client_id"],
            "client_secret": cfg["client_secret"],
            "redirect_uri": cfg["redirect_uri"],
            "grant_type": "authorization_code",
        },
    )


def _refresh_access_token(refresh_token: str) -> str:
    cfg = _oauth_client_config()
    payload = _http_json(
        GOOGLE_TOKEN_URL,
        method="POST",
        data={
            "client_id": cfg["client_id"],
            "client_secret": cfg["client_secret"],
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
    )
    token = payload.get("access_token")
    if not token:
        raise HTTPException(status_code=502, detail="Google did not return an access token.")
    return str(token)


def _drive_get_user_email(access_token: str) -> str:
    try:
        data = _http_json(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        return str(data.get("email") or "")
    except HTTPException:
        return ""


def _drive_find_folder(access_token: str, name: str, parent_id: str = "") -> str:
    escaped_name = name.replace("'", "\\'")
    q = f"mimeType='application/vnd.google-apps.folder' and name='{escaped_name}' and trashed=false"
    if parent_id:
        q += f" and '{parent_id}' in parents"
    url = f"{GOOGLE_DRIVE_FILES_URL}?{urlencode({'q': q, 'fields': 'files(id,name)', 'spaces': 'drive'})}"
    data = _http_json(url, headers={"Authorization": f"Bearer {access_token}"})
    files = data.get("files") if isinstance(data.get("files"), list) else []
    return str(files[0].get("id") or "") if files else ""


def _drive_create_folder(access_token: str, name: str, parent_id: str = "") -> str:
    metadata = {"name": name, "mimeType": "application/vnd.google-apps.folder"}
    if parent_id:
        metadata["parents"] = [parent_id]
    data = _http_json(
        GOOGLE_DRIVE_FILES_URL,
        method="POST",
        headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
        data=json.dumps(metadata),
    )
    return str(data.get("id") or "")


def _drive_ensure_folder(access_token: str, name: str, parent_id: str = "") -> str:
    return _drive_find_folder(access_token, name, parent_id) or _drive_create_folder(access_token, name, parent_id)


def _drive_upload_file(access_token: str, path: Path, parent_id: str) -> Dict[str, Any]:
    boundary = f"erp_boundary_{uuid.uuid4().hex}"
    mime_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    metadata = {"name": path.name, "parents": [parent_id]}
    body = b"".join([
        f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode("utf-8"),
        json.dumps(metadata).encode("utf-8"),
        f"\r\n--{boundary}\r\nContent-Type: {mime_type}\r\n\r\n".encode("utf-8"),
        path.read_bytes(),
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ])
    url = f"{GOOGLE_DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,webViewLink,size,createdTime"
    return _http_json(
        url,
        method="POST",
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": f"multipart/related; boundary={boundary}",
        },
        data=body,
    )


def _drive_download_file(access_token: str, file_id: str) -> bytes:
    request = UrlRequest(
        f"{GOOGLE_DRIVE_FILES_URL}/{file_id}?alt=media",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    try:
        with urlopen(request, timeout=120) as response:
            return response.read()
    except HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise HTTPException(status_code=502, detail=f"Google download failed: {detail}") from exc
    except URLError as exc:
        raise HTTPException(status_code=503, detail=f"Unable to download from Google Drive: {exc}") from exc


def _load_config(conn, tenant_id: str) -> Dict[str, Any]:
    _ensure_tables(conn)
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT * FROM erp_google_drive_backup_config WHERE tenant_id=%s LIMIT 1", (tenant_id,))
        return cursor.fetchone() or {}
    finally:
        cursor.close()


def _save_config(conn, tenant_id: str, google_email: str, refresh_token: str, root_id: str = "", school_id: str = "") -> None:
    _ensure_tables(conn)
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            INSERT INTO erp_google_drive_backup_config
                (tenant_id, google_email, refresh_token_encrypted, drive_root_folder_id, drive_school_folder_id, enabled)
            VALUES (%s,%s,%s,%s,%s,1)
            ON DUPLICATE KEY UPDATE
                google_email=VALUES(google_email),
                refresh_token_encrypted=VALUES(refresh_token_encrypted),
                drive_root_folder_id=COALESCE(NULLIF(VALUES(drive_root_folder_id), ''), drive_root_folder_id),
                drive_school_folder_id=COALESCE(NULLIF(VALUES(drive_school_folder_id), ''), drive_school_folder_id),
                enabled=1
            """,
            (tenant_id, google_email, _encrypt_text(refresh_token), root_id, school_id),
        )
        conn.commit()
    finally:
        cursor.close()


def _connected_access_token(conn, tenant_id: str) -> tuple[str, Dict[str, Any]]:
    config = _load_config(conn, tenant_id)
    if not config or not int(config.get("enabled") or 0):
        raise HTTPException(status_code=409, detail="Google Drive backup is not connected for this school.")
    refresh_token = _decrypt_text(str(config.get("refresh_token_encrypted") or ""))
    return _refresh_access_token(refresh_token), config


def _school_folder_name(tenant_info: Dict[str, str]) -> str:
    parts = [tenant_info.get("school_name") or "School", tenant_info.get("branch_name") or ""]
    return _safe_bundle_segment(" ".join(part for part in parts if part), "School")


def _zip_backup(backup: Dict[str, Any], tenant_info: Dict[str, str]) -> Path:
    sql_path = Path(str(backup.get("path") or ""))
    if not sql_path.exists():
        raise HTTPException(status_code=404, detail="Local backup file was not found.")

    school = _safe_bundle_segment(tenant_info.get("school_name") or "School", "School")
    branch = _safe_bundle_segment(tenant_info.get("branch_name") or "", "")
    stamp = datetime.utcnow().strftime("%Y-%m-%d_%H-%M")
    name_parts = [school, branch, "ERP_Backup", stamp]
    zip_name = "_".join(part for part in name_parts if part) + ".zip"
    zip_path = FULL_BACKUP_DIR / zip_name

    manifest_path = _full_backup_manifest_path(sql_path)
    snapshot_file = backup.get("status_snapshot_file") if isinstance(backup.get("status_snapshot_file"), dict) else {}
    snapshot_path = Path(str(snapshot_file.get("path") or ""))
    backup_info = {
        "format": "erp-google-drive-backup-zip-v1",
        "created_at": _utc_now(),
        "tenant_id": tenant_info.get("tenant_id"),
        "school_name": tenant_info.get("school_name"),
        "branch_name": tenant_info.get("branch_name"),
        "backup_file_name": sql_path.name,
        "manifest_file_name": manifest_path.name if manifest_path.exists() else "",
        "status_snapshot_file_name": snapshot_path.name if snapshot_path.exists() else "",
    }

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.write(sql_path, sql_path.name)
        if manifest_path.exists():
            archive.write(manifest_path, manifest_path.name)
        if snapshot_path.exists():
            archive.write(snapshot_path, snapshot_path.name)
        archive.writestr("backup-info.json", json.dumps(backup_info, indent=2, default=str))
    return zip_path


@router.post("/connect-url")
def create_google_drive_connect_url(payload: ConnectUrlPayload, request: Request, user: dict = Depends(require_roles("admin"))):
    cfg = _oauth_client_config()
    tenant_info = _request_tenant_key(request)
    return_url = payload.return_url or str(request.headers.get("referer") or "")
    state = _sign_state({
        "tenant_id": tenant_info["tenant_id"],
        "school_name": tenant_info["school_name"],
        "branch_name": tenant_info["branch_name"],
        "return_url": return_url,
        "nonce": uuid.uuid4().hex,
        "expires_at": (datetime.utcnow() + timedelta(minutes=15)).isoformat() + "Z",
    })
    params = {
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "response_type": "code",
        "scope": DRIVE_SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return {"status": "success", "auth_url": f"{GOOGLE_AUTH_URL}?{urlencode(params)}"}


@router.get("/callback")
def google_drive_oauth_callback(code: str = "", state: str = "", error: str = ""):
    if error:
        return HTMLResponse(f"Google Drive connection failed: {error}", status_code=400)
    payload = _verify_state(state)
    tokens = _exchange_code_for_tokens(code)
    refresh_token = str(tokens.get("refresh_token") or "")
    access_token = str(tokens.get("access_token") or "")
    if not refresh_token:
        return HTMLResponse("Google did not return a refresh token. Reconnect and approve offline access.", status_code=400)
    tenant_id = str(payload.get("tenant_id") or "LOCAL")
    conn = _tenant_connection_from_id(tenant_id)
    if not conn:
        return HTMLResponse("Unable to connect to tenant database.", status_code=500)
    try:
        email = _drive_get_user_email(access_token) if access_token else ""
        _save_config(conn, tenant_id, email, refresh_token)
    finally:
        conn.close()

    return_url = str(payload.get("return_url") or "")
    if return_url.startswith("http://") or return_url.startswith("https://"):
        separator = "&" if "?" in return_url else "?"
        return RedirectResponse(f"{return_url}{separator}google_drive=connected")
    return HTMLResponse("Google Drive connected. You can close this tab.")


@router.get("/status")
def google_drive_backup_status(request: Request, user: dict = Depends(require_roles("admin"))):
    tenant_info = _request_tenant_key(request)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        config = _load_config(conn, tenant_info["tenant_id"])
        return {
            "status": "success",
            "connected": bool(config and int(config.get("enabled") or 0)),
            "tenant_id": tenant_info["tenant_id"],
            "google_email": config.get("google_email") if config else "",
            "drive_school_folder_id": config.get("drive_school_folder_id") if config else "",
            "connected_at": config.get("connected_at") if config else "",
        }
    finally:
        conn.close()


@router.post("/disconnect")
def disconnect_google_drive_backup(request: Request, user: dict = Depends(require_roles("admin"))):
    tenant_info = _request_tenant_key(request)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        _ensure_tables(conn)
        cursor = conn.cursor()
        try:
            cursor.execute("UPDATE erp_google_drive_backup_config SET enabled=0 WHERE tenant_id=%s", (tenant_info["tenant_id"],))
            conn.commit()
        finally:
            cursor.close()
        return {"status": "success", "message": "Google Drive backup disconnected."}
    finally:
        conn.close()


@router.post("/upload")
def upload_backup_to_google_drive(payload: UploadDriveBackupPayload, request: Request, user: dict = Depends(require_roles("admin"))):
    tenant_info = _request_tenant_key(request)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        access_token, config = _connected_access_token(conn, tenant_info["tenant_id"])
        if payload.create_new_backup:
            backup = _create_complete_database_backup(conn, reason="google-drive-upload")
        else:
            backups = _list_full_database_backups()
            if payload.backup_file_name:
                backups = [item for item in backups if item.get("file_name") == payload.backup_file_name]
            if not backups:
                backup = _create_complete_database_backup(conn, reason="google-drive-upload")
            else:
                latest = backups[0]
                backup_path = FULL_BACKUP_DIR / latest["file_name"]
                manifest = json.loads(_full_backup_manifest_path(backup_path).read_text(encoding="utf-8")) if _full_backup_manifest_path(backup_path).exists() else {}
                backup = {"path": str(backup_path), **latest, "status_snapshot_file": manifest.get("status_snapshot_file") or {}}

        root_id = str(config.get("drive_root_folder_id") or "") or _drive_ensure_folder(access_token, "Indian Servers ERP Backups")
        school_folder_id = str(config.get("drive_school_folder_id") or "") or _drive_ensure_folder(access_token, _school_folder_name(tenant_info), root_id)
        if root_id != config.get("drive_root_folder_id") or school_folder_id != config.get("drive_school_folder_id"):
            _save_config(conn, tenant_info["tenant_id"], str(config.get("google_email") or ""), _decrypt_text(str(config.get("refresh_token_encrypted") or "")), root_id, school_folder_id)

        zip_path = _zip_backup(backup, tenant_info)
        drive_file = _drive_upload_file(access_token, zip_path, school_folder_id)
        cursor = conn.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO erp_google_drive_backup_uploads
                    (tenant_id, local_zip_path, drive_file_id, drive_file_name, status)
                VALUES (%s,%s,%s,%s,'uploaded')
                """,
                (tenant_info["tenant_id"], str(zip_path), drive_file.get("id") or "", drive_file.get("name") or zip_path.name),
            )
            conn.commit()
        finally:
            cursor.close()
        return {"status": "success", "zip_file": zip_path.name, "drive_file": drive_file}
    finally:
        conn.close()


@router.get("/files")
def list_google_drive_backup_files(request: Request, user: dict = Depends(require_roles("admin"))):
    tenant_info = _request_tenant_key(request)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        access_token, config = _connected_access_token(conn, tenant_info["tenant_id"])
        folder_id = str(config.get("drive_school_folder_id") or "")
        if not folder_id:
            return {"status": "success", "files": []}
        q = f"'{folder_id}' in parents and trashed=false and name contains '.zip'"
        data = _http_json(
            f"{GOOGLE_DRIVE_FILES_URL}?{urlencode({'q': q, 'fields': 'files(id,name,size,createdTime,webViewLink)', 'orderBy': 'createdTime desc'})}",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        return {"status": "success", "files": data.get("files") or []}
    finally:
        conn.close()


@router.post("/download")
def download_google_drive_backup(payload: DownloadDriveBackupPayload, request: Request, user: dict = Depends(require_roles("admin"))):
    tenant_info = _request_tenant_key(request)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        access_token, _config = _connected_access_token(conn, tenant_info["tenant_id"])
        content = _drive_download_file(access_token, payload.file_id)
        DRIVE_IMPORT_DIR.mkdir(parents=True, exist_ok=True)
        safe_name = Path(payload.file_name or f"google-drive-backup-{payload.file_id}.zip").name
        if not safe_name.lower().endswith(".zip"):
            safe_name += ".zip"
        out_path = DRIVE_IMPORT_DIR / safe_name
        out_path.write_bytes(content)
        return {
            "status": "success",
            "message": "Google Drive backup downloaded. Import it through the existing restore workflow.",
            "file_name": out_path.name,
            "path": str(out_path),
            "size_bytes": out_path.stat().st_size,
        }
    finally:
        conn.close()
