import json
import os
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import tempfile
from datetime import datetime
from typing import Any, Optional
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from fastapi import APIRouter, Header, HTTPException, Query, Request, Response, Depends, File, Form, UploadFile
import company_access
from pydantic import BaseModel, Field

import database
import SetupRouter
import EmergencyBackup
from app_logging import log_backend_event
from security import hash_password
from tenant_config import (
    TENANT_REGISTRY_PATH,
    TenantConfig,
    clear_tenant_registry_cache,
    get_tenant_by_id,
    is_multi_tenant_mode,
    list_tenants,
    normalize_hostname,
)


router = APIRouter(prefix="/api/company-admin", tags=["Company Admin"])

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FRONTEND_ROOT = PROJECT_ROOT / "frontend"
BACKEND_ROOT = PROJECT_ROOT / "backend"
COMPANY_ADMIN_SECRET_PATH = BACKEND_ROOT / ".company_admin_secret"
DEPLOY_SKIP_NAMES = {
    ".git",
    ".venv",
    ".vs",
    ".claude",
    "__pycache__",
    ".pytest_cache",
    ".pw-downloads",
    "node_modules",
    "logs",
    "backups",
    "release",
    "version_2_backup_2026-04-14",
    "version_2_1_backup_2026-04-15",
}
BACKEND_SECRET_FILES = {"db_config.json", "master_db_config.json", ".erp_auth_secret", ".company_admin_secret",
                        "college_signups.sqlite3", "college_signups.sqlite3-wal", "college_signups.sqlite3-shm",
                        "usage.sqlite3", "usage.sqlite3-wal", "usage.sqlite3-shm",
                        "company_access.sqlite3", "company_access.sqlite3-wal", "company_access.sqlite3-shm"}
DEFAULT_LINUX_DEPLOY_ROOT = "/var/www/erp-schools"
DEFAULT_ENV_ROOT = "/etc/erp-schools"
SYSTEMD_ROOT = Path("/etc/systemd/system")
APACHE_SITE_ROOT = Path("/etc/apache2/sites-available")
NGINX_SITE_ROOT = Path("/etc/nginx/sites-available")
APP_VERSION_RE = re.compile(r"ERP_SOFTWARE_VERSION\s*=\s*['\"]([^'\"]+)['\"]")


def _load_company_admin_password() -> str:
    env_password = os.getenv("ERP_COMPANY_ADMIN_PASSWORD", "").strip()
    if env_password:
        return env_password

    try:
        if COMPANY_ADMIN_SECRET_PATH.exists():
            stored = COMPANY_ADMIN_SECRET_PATH.read_text(encoding="utf-8").strip()
            if stored:
                return stored
        generated = secrets.token_urlsafe(32)
        COMPANY_ADMIN_SECRET_PATH.write_text(generated, encoding="utf-8")
        try:
            os.chmod(COMPANY_ADMIN_SECRET_PATH, 0o600)
        except Exception:
            pass
        return generated
    except Exception:
        return ""


COMPANY_ADMIN_PASSWORD = _load_company_admin_password()


class CompanyLoginRequest(BaseModel):
    password: str = Field(default="")
    email: str = Field(default=company_access.OWNER_EMAIL, max_length=254)


class MasterDbConfigPayload(BaseModel):
    host: str = Field(default="127.0.0.1", min_length=1, max_length=255)
    port: int = Field(default=3306, ge=1, le=65535)
    database: str = Field(default="erp_master", min_length=1, max_length=80)
    user: str = Field(default="root", min_length=1, max_length=255)
    password: str = Field(default="")


class SchoolDeploymentPayload(BaseModel):
    school_code: str = Field(min_length=2, max_length=80)
    school_name: str = Field(min_length=2, max_length=255)
    db_name: str = Field(min_length=1, max_length=80)
    db_host: Optional[str] = Field(default=None, max_length=255)
    db_port: Optional[int] = Field(default=None, ge=1, le=65535)
    is_active: bool = True
    deploy_folder: str = Field(default="", max_length=500)
    frontend_url: str = Field(default="", max_length=500)
    backend_url: str = Field(default="", max_length=500)
    backend_port: Optional[int] = Field(default=None, ge=1, le=65535)
    service_name: str = Field(default="", max_length=120)
    proxy_type: str = Field(default="apache", max_length=20)
    url_mode: str = Field(default="subfolder", max_length=20)
    deployment_mode: str = Field(default="linux", max_length=20)
    proxy_config_path: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=2000)


class SchoolProvisionPayload(SchoolDeploymentPayload):
    admin_username: str = Field(default="admin", min_length=3, max_length=50)
    admin_password: str = Field(default="Admin@12345", min_length=8, max_length=255)


class SchoolClonePayload(SchoolProvisionPayload):
    source_school_id: int = Field(ge=1)


class ExistingDeploymentPayload(SchoolDeploymentPayload):
    verify_existing: bool = True


class TenantRegistryPayload(BaseModel):
    tenant_id: str = Field(min_length=2, max_length=120)
    school_code: str = Field(min_length=2, max_length=80)
    branch_code: str = Field(default="MAIN", min_length=1, max_length=80)
    display_name: str = Field(min_length=2, max_length=255)
    hostnames: list[str] = Field(default_factory=list)
    database_name: str = Field(default="", max_length=120)
    database_url: str = Field(default="", max_length=1000)
    master_database_name: str = Field(default="", max_length=120)
    db_host: str = Field(default="127.0.0.1", max_length=255)
    db_port: int = Field(default=3306, ge=1, le=65535)
    db_user_env: str = Field(default="ERP_DB_USER", min_length=1, max_length=120)
    db_password_env: str = Field(default="ERP_DB_PASSWORD", min_length=1, max_length=120)
    enabled_modules: list[str] = Field(default_factory=lambda: ["fees", "students", "attendance", "exams"])
    status: str = Field(default="active", max_length=20)
    frontend_url: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=2000)


class DangerActionPayload(BaseModel):
    confirmation: str = Field(default="")
    drop_database: bool = False
    delete_folder: bool = False


def _require_company_admin(x_company_admin_password: str = Header(default="")) -> None:
    if (company_access.session_actor(COMPANY_ADMIN_PASSWORD) or {}).get('role') == 'owner':
        return
    if not COMPANY_ADMIN_PASSWORD or not secrets.compare_digest((x_company_admin_password or "").strip(), COMPANY_ADMIN_PASSWORD):
        raise HTTPException(status_code=401, detail="Company admin password required")


@router.get('/login-branding', dependencies=[Depends(_require_company_admin)])
def company_login_branding():
    from platform_login_branding import settings
    return settings()


@router.post('/login-branding/{slot}', dependencies=[Depends(_require_company_admin)])
def update_company_login_branding(
    slot: str, request: Request, expected_revision: str = Form(..., min_length=64, max_length=64),
    remove: bool = Form(False), image: Optional[UploadFile] = File(None),
):
    from urllib.parse import urlsplit
    from platform_login_branding import save_image, MAX_IMAGE_BYTES
    origin = request.headers.get('origin', '')
    if (request.headers.get('X-ERP-Company-Branding') != '1'
        or request.headers.get('sec-fetch-site') == 'cross-site'
        or (origin and (urlsplit(origin).scheme not in {'http', 'https'}
                       or urlsplit(origin).netloc.lower() != request.headers.get('host', '').lower()))):
        raise HTTPException(403, 'Use the company admin page to change login images.')
    if remove and image and image.filename:
        raise HTTPException(422, 'Choose either an upload or a reset.')
    content = image.file.read(MAX_IMAGE_BYTES + 1) if image and image.filename else b''
    actor = company_access.session_actor(COMPANY_ADMIN_PASSWORD) or {'email': company_access.OWNER_EMAIL}
    return save_image(slot, expected_revision, content, image.filename if image else '', remove,
                      lambda details: company_access.audit(actor['email'], 'platform', 'login_image_changed', details))


def _tenant_registry_path() -> Path:
    return Path(TENANT_REGISTRY_PATH)


def _read_tenant_registry_payload() -> dict[str, Any]:
    import company_store
    if company_store.enabled():
        return company_store.read_registry()
    path = _tenant_registry_path()
    if not path.exists():
        return {"tenants": []}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"Tenant registry JSON is invalid: {exc}") from exc
    if isinstance(payload, list):
        payload = {"tenants": payload}
    if not isinstance(payload, dict) or not isinstance(payload.get("tenants"), list):
        raise HTTPException(status_code=500, detail="Tenant registry must be an object with a tenants list")
    return payload


def _write_tenant_registry_payload(payload: dict[str, Any]) -> None:
    import company_store
    if company_store.enabled():
        company_store.write_registry(payload)
        clear_tenant_registry_cache()
        return
    path = _tenant_registry_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as temporary:
            temp_path = Path(temporary.name)
            temporary.write(json.dumps(payload, indent=2, ensure_ascii=True) + '\n')
        try:
            os.replace(temp_path, path)
        finally:
            temp_path.unlink(missing_ok=True)
        clear_tenant_registry_cache()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Unable to write tenant registry: {exc}") from exc


def _normalize_tenant_id(value: str) -> str:
    tenant_id = re.sub(r"[^A-Za-z0-9_]+", "_", str(value or "").strip().lower())
    tenant_id = re.sub(r"_+", "_", tenant_id).strip("_")
    if not tenant_id:
        raise HTTPException(status_code=400, detail="tenant_id is required")
    return tenant_id


def _normalize_env_name(value: str, fallback: str) -> str:
    env_name = str(value or fallback).strip().upper()
    if not re.fullmatch(r"[A-Z_][A-Z0-9_]*", env_name):
        raise HTTPException(status_code=400, detail=f"Invalid environment variable name: {value}")
    return env_name


def _tenant_payload_to_row(payload: TenantRegistryPayload, existing: dict[str, Any] | None = None) -> dict[str, Any]:
    tenant_id = _normalize_tenant_id(payload.tenant_id)
    school_code = re.sub(r"[^A-Za-z0-9_]+", "_", payload.school_code.strip().upper()).strip("_")
    branch_code = re.sub(r"[^A-Za-z0-9_]+", "_", payload.branch_code.strip().upper()).strip("_") or "MAIN"
    hosts = [normalize_hostname(host) for host in payload.hostnames]
    hosts = sorted({host for host in hosts if host})
    if not hosts:
        raise HTTPException(status_code=400, detail="At least one tenant hostname is required")
    database_name = payload.database_name.strip()
    database_url = payload.database_url.strip()
    if not database_name and not database_url:
        raise HTTPException(status_code=400, detail="Provide database_name or database_url")
    if database_name:
        database.validate_database_name(database_name)
    status = payload.status.strip().lower() or "active"
    if status not in {"active", "inactive"}:
        raise HTTPException(status_code=400, detail="Tenant status must be active or inactive")

    now = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    settings = dict(existing.get("settings") or {}) if isinstance(existing, dict) else {}
    if payload.frontend_url.strip():
        settings["frontend_url"] = payload.frontend_url.strip()
    if payload.notes.strip():
        settings["notes"] = payload.notes.strip()
    if not settings.get("managed_by"):
        settings["managed_by"] = "company_admin"

    return {
        "tenant_id": tenant_id,
        "school_code": school_code,
        "branch_code": branch_code,
        "display_name": payload.display_name.strip(),
        "hostnames": hosts,
        "database_name": database_name,
        "database_url": database_url,
        "master_database_name": payload.master_database_name.strip(),
        "db_host": payload.db_host.strip() or "127.0.0.1",
        "db_port": int(payload.db_port or 3306),
        "db_user_env": _normalize_env_name(payload.db_user_env, "ERP_DB_USER"),
        "db_password_env": _normalize_env_name(payload.db_password_env, "ERP_DB_PASSWORD"),
        "branding": (existing or {}).get("branding") or {"company_footer": "Indian Servers Pvt Ltd"},
        "enabled_modules": [str(item).strip() for item in payload.enabled_modules if str(item or "").strip()],
        "status": status,
        "created_at": str((existing or {}).get("created_at") or now),
        "updated_at": now,
        "settings": settings,
    }


def _assert_unique_tenant_hosts(payload: dict[str, Any]) -> None:
    seen: dict[str, str] = {}
    for row in payload.get("tenants") or []:
        current_id = str(row.get("tenant_id") or "").strip()
        for host in row.get("hostnames") or []:
            host = normalize_hostname(host)
            if not host:
                continue
            if host in seen and seen[host] != current_id:
                raise HTTPException(status_code=400, detail=f"Hostname {host} is already assigned to {seen[host]}")
            seen[host] = current_id


def _tenant_health_from_config(tenant: TenantConfig) -> dict[str, Any]:
    connection = None
    try:
        # Company health checks inspect the DB even while access is suspended
        # or awaiting activation; this does not grant school request access.
        connection = database.LoggedConnection(database._pooled_connection(tenant.mysql_config(), tenant.tenant_id))
        cursor = connection.cursor()
        try:
            cursor.execute("SELECT DATABASE()")
            selected = (cursor.fetchone() or [""])[0]
            cursor.execute("SHOW TABLES")
            tables = [row[0] for row in cursor.fetchall()]
            return {
                "reachable": True,
                "selected_database": selected,
                "matches": selected == (tenant.database_name or tenant.mysql_config().get("database")),
                "table_count": len(tables),
                "sample_tables": tables[:20],
            }
        finally:
            cursor.close()
    except Exception as exc:
        return {"reachable": False, "error": str(exc), "table_count": 0, "sample_tables": []}
    finally:
        if connection:
            connection.close()


def _ensure_company_deployment_table(connection) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS company_school_deployments (
                school_id INT PRIMARY KEY,
                deploy_folder VARCHAR(500) DEFAULT '',
                frontend_url VARCHAR(500) DEFAULT '',
                backend_url VARCHAR(500) DEFAULT '',
                backend_port INT DEFAULT NULL,
                service_name VARCHAR(120) DEFAULT '',
                proxy_type VARCHAR(20) DEFAULT 'apache',
                url_mode VARCHAR(20) DEFAULT 'subfolder',
                deployment_mode VARCHAR(20) DEFAULT 'linux',
                proxy_config_path VARCHAR(500) DEFAULT '',
                env_file_path VARCHAR(500) DEFAULT '',
                systemd_service_path VARCHAR(500) DEFAULT '',
                installed_version VARCHAR(80) DEFAULT '',
                installed_at TIMESTAMP NULL DEFAULT NULL,
                last_updated_at TIMESTAMP NULL DEFAULT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """
        )
        columns = {
            "backend_port": "backend_port INT DEFAULT NULL",
            "service_name": "service_name VARCHAR(120) DEFAULT ''",
            "proxy_type": "proxy_type VARCHAR(20) DEFAULT 'apache'",
            "url_mode": "url_mode VARCHAR(20) DEFAULT 'subfolder'",
            "deployment_mode": "deployment_mode VARCHAR(20) DEFAULT 'linux'",
            "proxy_config_path": "proxy_config_path VARCHAR(500) DEFAULT ''",
            "env_file_path": "env_file_path VARCHAR(500) DEFAULT ''",
            "systemd_service_path": "systemd_service_path VARCHAR(500) DEFAULT ''",
            "installed_version": "installed_version VARCHAR(80) DEFAULT ''",
            "installed_at": "installed_at TIMESTAMP NULL DEFAULT NULL",
            "last_updated_at": "last_updated_at TIMESTAMP NULL DEFAULT NULL",
        }
        cursor.execute("SHOW COLUMNS FROM company_school_deployments")
        existing = {str(row[0]).lower() for row in cursor.fetchall()}
        for name, definition in columns.items():
            if name.lower() not in existing:
                cursor.execute(f"ALTER TABLE company_school_deployments ADD COLUMN {definition}")
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS company_admin_audit_log (
                id INT AUTO_INCREMENT PRIMARY KEY,
                action VARCHAR(120) NOT NULL,
                school_id INT NULL,
                school_code VARCHAR(80) DEFAULT '',
                status VARCHAR(30) DEFAULT 'success',
                message TEXT,
                metadata_json LONGTEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        connection.commit()
    finally:
        cursor.close()


def _master_connection():
    if is_multi_tenant_mode():
        connection = database.get_master_db_connection()
        if not connection:
            raise HTTPException(503, 'Company master database unavailable')
        return connection
    connection = database.get_master_db_connection()
    if not connection:
        try:
            database.ensure_master_database_exists(database.refresh_master_db_config())
            connection = database.get_master_db_connection()
        except Exception:
            connection = None
    if not connection:
        try:
            tenant_config = database.refresh_db_config().copy()
            master_config = database.refresh_master_db_config().copy()
            fallback_master_config = {
                "host": tenant_config.get("host") or master_config.get("host") or "127.0.0.1",
                "port": int(tenant_config.get("port") or master_config.get("port") or 3306),
                "database": master_config.get("database") or "erp_master",
                "user": tenant_config.get("user") or master_config.get("user") or "root",
                "password": tenant_config.get("password") if tenant_config.get("password") is not None else master_config.get("password", ""),
            }
            database.ensure_master_database_exists(fallback_master_config)
            connection = database.get_master_db_connection(overrides=fallback_master_config)
            if connection:
                database.save_master_db_config(fallback_master_config)
        except Exception:
            connection = None
    if not connection:
        raise HTTPException(status_code=503, detail="Master database is not reachable")
    database.ensure_master_tables(connection)
    _ensure_company_deployment_table(connection)
    return connection


def _sanitize_master_config(config: dict[str, object]) -> dict[str, object]:
    return {
        "host": str(config.get("host") or "127.0.0.1"),
        "port": int(config.get("port") or 3306),
        "database": str(config.get("database") or "erp_master"),
        "user": str(config.get("user") or "root"),
        "password_set": bool(str(config.get("password") or "")),
    }


def _build_master_config(payload: MasterDbConfigPayload, keep_existing_password: bool = False) -> dict[str, object]:
    existing = database.refresh_master_db_config()
    password = payload.password
    if keep_existing_password and password == "":
        password = str(existing.get("password") or "")
    config = {
        "host": payload.host.strip() or "127.0.0.1",
        "port": int(payload.port or 3306),
        "database": database.validate_database_name(payload.database.strip() or "erp_master"),
        "user": payload.user.strip() or "root",
        "password": password,
    }
    return config


def _connect_and_prepare_master(config: dict[str, object]) -> None:
    database.ensure_master_database_exists(config)
    connection = database.get_master_db_connection(overrides=config)
    if not connection:
        raise RuntimeError("Unable to connect to master database with supplied credentials")
    try:
        database.ensure_master_tables(connection)
        _ensure_company_deployment_table(connection)
    finally:
        connection.close()


def _configured_school_row() -> dict[str, object] | None:
    configured = database.refresh_db_config().copy()
    db_name = str(configured.get("database") or "").strip()
    if not db_name:
        return None
    try:
        database.validate_database_name(db_name)
    except ValueError:
        return None
    health = {"reachable": False, "table_count": 0, "sample_tables": []}
    connection = database.get_db_connection(overrides=configured)
    if connection:
        try:
            tables = database.get_existing_tables(connection)
            health = {"reachable": True, "table_count": len(tables), "sample_tables": tables[:12]}
        finally:
            connection.close()
    return {
        "id": 0,
        "school_code": "CURRENT",
        "school_name": "Configured Current ERP",
        "db_name": db_name,
        "db_host": str(configured.get("host") or ""),
        "db_port": int(configured.get("port") or 3306),
        "is_active": 1,
        "created_at": None,
        "updated_at": None,
        "deploy_folder": "",
        "frontend_url": "",
        "backend_url": "",
        "backend_port": None,
        "service_name": "",
        "proxy_type": "apache",
        "url_mode": "subfolder",
        "deployment_mode": "linux",
        "proxy_config_path": "",
        "env_file_path": "",
        "systemd_service_path": "",
        "installed_version": _source_version(),
        "installed_at": None,
        "last_updated_at": None,
        "notes": "Discovered from backend/db_config.json because master registry is unavailable or empty.",
        "health": health,
        "source": "db_config",
    }


def _looks_like_school_database(config: dict[str, object]) -> bool:
    connection = database.get_db_connection(overrides=config)
    if not connection:
        return False
    try:
        tables = {table.lower() for table in database.get_existing_tables(connection)}
        return bool(tables.intersection({
            "studfulldetails",
            "academicyear",
            "primarydata_courses",
            "erp_users",
            "fees_feestransactions",
        }))
    finally:
        connection.close()


def _ensure_configured_school_registered(connection) -> dict[str, object] | None:
    configured = database.refresh_db_config().copy()
    db_name = str(configured.get("database") or "").strip()
    if not db_name:
        return None
    try:
        database.validate_database_name(db_name)
    except ValueError:
        return None
    if not _looks_like_school_database(configured):
        return None

    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute(
            "SELECT * FROM erp_schools WHERE db_name = %s OR school_code = %s LIMIT 1",
            (db_name, "LOCAL"),
        )
        row = cursor.fetchone()
        if row:
            return row

        cursor.execute(
            """
            INSERT INTO erp_schools (school_code, school_name, db_name, db_host, db_port, is_active)
            VALUES (%s, %s, %s, %s, %s, 1)
            """,
            (
                "LOCAL",
                "Configured Local School",
                db_name,
                str(configured.get("host") or "127.0.0.1"),
                int(configured.get("port") or 3306),
            ),
        )
        connection.commit()
        database.clear_school_db_config_cache()
        cursor.execute("SELECT * FROM erp_schools WHERE db_name = %s LIMIT 1", (db_name,))
        return cursor.fetchone()
    finally:
        cursor.close()


def _normalize_school_payload(payload: SchoolDeploymentPayload) -> dict[str, Any]:
    data = {
        "school_code": payload.school_code.strip().upper(),
        "school_name": payload.school_name.strip(),
        "db_name": database.validate_database_name(payload.db_name.strip()),
        "db_host": (payload.db_host or "").strip() or None,
        "db_port": int(payload.db_port) if payload.db_port else None,
        "is_active": 1 if payload.is_active else 0,
        "deploy_folder": payload.deploy_folder.strip(),
        "frontend_url": payload.frontend_url.strip(),
        "backend_url": payload.backend_url.strip(),
        "backend_port": int(payload.backend_port) if payload.backend_port else None,
        "service_name": payload.service_name.strip(),
        "proxy_type": payload.proxy_type.strip().lower(),
        "url_mode": payload.url_mode.strip().lower(),
        "deployment_mode": payload.deployment_mode.strip().lower(),
        "proxy_config_path": payload.proxy_config_path.strip(),
        "notes": payload.notes.strip(),
    }
    return _normalize_deployment_data(data)


def _tenant_config_for_school(school_id: int) -> dict[str, object]:
    if int(school_id) == 0:
        return database.refresh_db_config().copy()
    config = database.get_school_db_config(str(school_id))
    if not config:
        raise HTTPException(status_code=404, detail="School database routing was not found or is inactive")
    return config


def _connect_tenant_direct(school_id: int):
    raw_config = _tenant_config_for_school(school_id).copy()
    config = {
        key: raw_config[key]
        for key in ("host", "port", "database", "user", "password")
        if key in raw_config and raw_config[key] is not None
    }
    connection = database.get_db_connection(overrides=config)
    if not connection:
        raise HTTPException(status_code=503, detail="School database is not reachable")
    return connection


def _tenant_health(school_id: int) -> dict[str, Any]:
    connection = _connect_tenant_direct(school_id)
    try:
        tables = database.get_existing_tables(connection)
        return {
            "reachable": True,
            "table_count": len(tables),
            "sample_tables": tables[:12],
        }
    except Exception as exc:
        return {
            "reachable": False,
            "table_count": 0,
            "sample_tables": [],
            "error": str(exc),
        }
    finally:
        connection.close()


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(value or "").strip().lower()).strip("-")
    return slug or "school"


def _safe_service_name(value: str, code: str) -> str:
    raw = str(value or "").strip() or f"erp-{_slugify(code)}.service"
    raw = raw[:-8] if raw.endswith(".service") else raw
    safe = re.sub(r"[^A-Za-z0-9_.@-]+", "-", raw).strip(".-")
    return f"{safe or f'erp-{_slugify(code)}'}.service"


def _source_version() -> str:
    common_js = FRONTEND_ROOT / "common" / "common.js"
    try:
        match = APP_VERSION_RE.search(common_js.read_text(encoding="utf-8", errors="ignore"))
        return match.group(1) if match else ""
    except Exception:
        return ""


def _normalize_url_segment(code: str) -> str:
    return _slugify(code).replace("_", "-")


def _normalize_deployment_data(data: dict[str, Any]) -> dict[str, Any]:
    code = str(data.get("school_code") or "").strip().upper()
    slug = _normalize_url_segment(code)
    deploy_folder = str(data.get("deploy_folder") or "").strip()
    if not deploy_folder:
        deploy_folder = str(Path(DEFAULT_LINUX_DEPLOY_ROOT) / slug)
    backend_port = data.get("backend_port")
    if backend_port in ("", None):
        backend_port = None
    else:
        backend_port = int(backend_port)
    service_name = _safe_service_name(str(data.get("service_name") or ""), code)
    proxy_type = str(data.get("proxy_type") or "apache").strip().lower()
    if proxy_type not in {"apache", "nginx"}:
        proxy_type = "apache"
    url_mode = str(data.get("url_mode") or "subfolder").strip().lower()
    if url_mode not in {"subfolder", "subdomain"}:
        url_mode = "subfolder"
    deployment_mode = str(data.get("deployment_mode") or "linux").strip().lower()
    if deployment_mode not in {"linux", "windows"}:
        deployment_mode = "linux" if os.name == "posix" else "windows"
    data.update({
        "deploy_folder": deploy_folder,
        "backend_port": backend_port,
        "service_name": service_name,
        "proxy_type": proxy_type,
        "url_mode": url_mode,
        "deployment_mode": deployment_mode,
        "proxy_config_path": str(data.get("proxy_config_path") or "").strip(),
    })
    return data


def _audit(action: str, school_id: int | None = None, school_code: str = "", status: str = "success", message: str = "", metadata: dict[str, object] | None = None) -> None:
    try:
        connection = _master_connection()
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO company_admin_audit_log (action, school_id, school_code, status, message, metadata_json)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (action, school_id, school_code, status, message, json.dumps(metadata or {}, default=str)),
            )
            connection.commit()
        finally:
            cursor.close()
            connection.close()
    except Exception:
        pass


def _port_available(port: object, host: str = "127.0.0.1") -> dict[str, object]:
    if not port:
        return {"checked": False, "available": False, "port": None, "error": "Port not supplied"}
    try:
        port_int = int(port)
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(1)
            result = sock.connect_ex((host, port_int))
        return {"checked": True, "available": result != 0, "host": host, "port": port_int, "error": ""}
    except Exception as exc:
        return {"checked": True, "available": False, "host": host, "port": port, "error": str(exc)}


def _path_permission(path: str) -> dict[str, object]:
    target = Path(path).expanduser()
    existing = target if target.exists() else target.parent
    return {
        "path": str(target),
        "exists": target.exists(),
        "parent_exists": existing.exists(),
        "readable": os.access(existing, os.R_OK) if existing.exists() else False,
        "writable": os.access(existing, os.W_OK) if existing.exists() else False,
    }


def _command_version(command: str, args: list[str] | None = None) -> dict[str, object]:
    found = shutil.which(command)
    if not found:
        return {"name": command, "found": False, "path": "", "version": ""}
    result = _run_command([found, *(args or ["--version"])], timeout=8)
    version = (result.get("stdout") or result.get("stderr") or "").splitlines()
    return {"name": command, "found": True, "path": found, "version": version[0] if version else ""}


def _run_command(args: list[str], timeout: int = 20) -> dict[str, object]:
    if os.name != "posix":
        return {"ok": False, "returncode": None, "stdout": "", "stderr": "Linux command unavailable on this OS"}
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)
        return {
            "ok": result.returncode == 0,
            "returncode": result.returncode,
            "stdout": result.stdout.strip(),
            "stderr": result.stderr.strip(),
        }
    except Exception as exc:
        return {"ok": False, "returncode": None, "stdout": "", "stderr": str(exc)}


def _service_status(service_name: str) -> dict[str, object]:
    service_name = _safe_service_name(service_name, service_name)
    active = _run_command(["systemctl", "is-active", service_name], timeout=8)
    enabled = _run_command(["systemctl", "is-enabled", service_name], timeout=8)
    return {
        "service_name": service_name,
        "active": active["stdout"] or ("unknown" if active["returncode"] is None else "inactive"),
        "enabled": enabled["stdout"] or "unknown",
        "ok": active["stdout"] == "active",
        "error": active["stderr"] or enabled["stderr"],
    }


def _public_health(url: str) -> dict[str, object]:
    if not url:
        return {"checked": False, "ok": False, "status": None, "error": "URL not set"}
    target = url.rstrip("/")
    try:
        request = Request(target, headers={"User-Agent": "ERP-CompanyAdmin/1.0"})
        with urlopen(request, timeout=5) as response:
            return {"checked": True, "ok": 200 <= response.status < 500, "status": response.status, "error": ""}
    except Exception as exc:
        return {"checked": True, "ok": False, "status": None, "error": str(exc)}


def _backend_process_health(port: object) -> dict[str, object]:
    if not port:
        return {"checked": False, "ok": False, "status": None, "url": "", "error": "Backend port not set"}
    url = f"http://127.0.0.1:{int(port)}/api/setup/status"
    try:
        request = Request(url, headers={"User-Agent": "ERP-CompanyAdmin/1.0"})
        with urlopen(request, timeout=4) as response:
            return {"checked": True, "ok": 200 <= response.status < 500, "status": response.status, "url": url, "error": ""}
    except Exception as exc:
        return {"checked": True, "ok": False, "status": None, "url": url, "error": str(exc)}


def _deployment_info_path(deploy_folder: str) -> Path:
    return Path(deploy_folder).expanduser() / "deployment_info.json"


def _read_deployment_info(deploy_folder: str) -> dict[str, object]:
    path = _deployment_info_path(deploy_folder)
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        return {"read_error": str(exc)}


def _write_with_fallback(primary: Path, fallback: Path, content: str) -> Path:
    for target in (primary, fallback):
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
            return target
        except PermissionError:
            continue
    fallback.parent.mkdir(parents=True, exist_ok=True)
    fallback.write_text(content, encoding="utf-8")
    return fallback


def _read_env_value(paths: list[Path], key: str) -> str:
    prefix = f"{key}="
    for path in paths:
        try:
            if not path.exists():
                continue
            for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.startswith(prefix):
                    return line[len(prefix):].strip()
        except Exception:
            continue
    return ""


def _build_env_content(data: dict[str, Any], auth_secret: str = "") -> str:
    auth_secret = auth_secret or secrets.token_hex(32)
    return "\n".join([
        f"ERP_DB_HOST={data.get('db_host') or '127.0.0.1'}",
        f"ERP_DB_PORT={int(data.get('db_port') or 3306)}",
        f"ERP_DB_NAME={data['db_name']}",
        f"ERP_DB_USER={database.refresh_master_db_config().get('user') or 'root'}",
        f"ERP_DB_PASSWORD={database.refresh_master_db_config().get('password') or ''}",
        f"ERP_AUTH_SECRET={auth_secret}",
        "PYTHONUNBUFFERED=1",
        "",
    ])


def _build_start_script_content(data: dict[str, Any], backend_target: Path) -> str:
    port = int(data.get("backend_port") or 8000)
    root = backend_target.parent
    return f"""#!/usr/bin/env bash
set -euo pipefail
cd "{root}"
if [ ! -x ".venv/bin/python" ]; then
    python3 -m venv .venv
fi
".venv/bin/python" -m pip install -r "backend/requirements.txt"
cd "backend"
exec "{root}/.venv/bin/python" -m uvicorn main:app --host 127.0.0.1 --port {port} --proxy-headers --forwarded-allow-ips=127.0.0.1
"""


def _build_windows_start_script_content(data: dict[str, Any], backend_target: Path) -> str:
    port = int(data.get("backend_port") or 8000)
    root = backend_target.parent
    return f"""@echo off
setlocal
cd /d "{root}"
if not exist ".venv\\Scripts\\python.exe" (
    python -m venv .venv
)
".venv\\Scripts\\python.exe" -m pip install -r "backend\\requirements.txt"
cd /d "{backend_target}"
"{root}\\.venv\\Scripts\\python.exe" -m uvicorn main:app --host 127.0.0.1 --port {port}
pause
"""


def _build_service_content(data: dict[str, Any], backend_target: Path, env_path: Path, start_script: Path) -> str:
    port = int(data.get("backend_port") or 8000)
    return f"""[Unit]
Description=School ERP Backend - {data['school_code']}
After=network.target mysql.service

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory={backend_target}
EnvironmentFile={env_path}
ExecStart=/usr/bin/env bash {start_script}
Restart=always
RestartSec=5
StandardOutput=append:/var/log/erp-schools/{_slugify(data['school_code'])}-backend.log
StandardError=append:/var/log/erp-schools/{_slugify(data['school_code'])}-backend-error.log

[Install]
WantedBy=multi-user.target
"""


def _build_proxy_content(data: dict[str, Any]) -> str:
    slug = _normalize_url_segment(data["school_code"])
    folder = Path(data["deploy_folder"]).expanduser()
    frontend = folder / "frontend"
    port = int(data.get("backend_port") or 8000)
    url_mode = str(data.get("url_mode") or "subfolder").strip().lower()
    server_name = data.get("frontend_url") or "_"
    server_name = re.sub(r"^https?://", "", str(server_name)).split("/")[0] or "_"
    if data.get("proxy_type") == "nginx":
        if url_mode == "subdomain":
            return f"""server {{
    listen 80;
    server_name {server_name};

    root {frontend};
    index index.html;

    location /api/ {{
        proxy_pass http://127.0.0.1:{port}/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }}

    location / {{
        try_files $uri $uri/ /index.html;
    }}
}}
"""
        return f"""server {{
    listen 80;
    server_name {server_name};

    location /{slug}/ {{
        alias {frontend}/;
        try_files $uri $uri/ /{slug}/index.html;
    }}

    location /{slug}/api/ {{
        proxy_pass http://127.0.0.1:{port}/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }}
}}
"""
    if url_mode == "subdomain":
        return f"""<VirtualHost *:80>
    ServerName {server_name}
    DocumentRoot "{frontend}"
    DirectoryIndex index.html

    <Directory "{frontend}">
        Options -Indexes +FollowSymLinks
        AllowOverride None
        Require all granted

        RewriteEngine On
        RewriteRule ^install\\.html$ Install.html [R=302,L]
        RewriteRule ^reinstall\\.html$ Reinstall.html [R=302,L]
        RewriteRule ^login\\.html$ Login.html [R=302,L]
    </Directory>

    ProxyPreserveHost On
    ProxyRequests Off
    RequestHeader set X-Forwarded-Proto "http"

    ProxyPass /api/ http://127.0.0.1:{port}/api/ retry=0
    ProxyPassReverse /api/ http://127.0.0.1:{port}/api/

    ErrorLog ${{APACHE_LOG_DIR}}/{slug}-error.log
    CustomLog ${{APACHE_LOG_DIR}}/{slug}-access.log combined
</VirtualHost>
"""
    return f"""Alias /{slug}/ "{frontend}/"
<Directory "{frontend}/">
    Options FollowSymLinks
    AllowOverride All
    Require all granted
    DirectoryIndex index.html
</Directory>

ProxyPass /{slug}/api/ http://127.0.0.1:{port}/api/
ProxyPassReverse /{slug}/api/ http://127.0.0.1:{port}/api/
"""


def _install_preview(data: dict[str, Any]) -> dict[str, object]:
    data = _normalize_deployment_data(data.copy())
    slug = _normalize_url_segment(data["school_code"])
    root = Path(data["deploy_folder"]).expanduser()
    return {
        "mode": data.get("deployment_mode") or "linux",
        "school_code": data["school_code"],
        "db_name": data["db_name"],
        "backend_port": data.get("backend_port") or "auto",
        "port_available": _port_available(data.get("backend_port")) if data.get("backend_port") else {"checked": False},
        "service_name": data.get("service_name"),
        "deploy_folder": str(root),
        "frontend_folder": str(root / "frontend"),
        "backend_folder": str(root / "backend"),
        "env_file": str(Path(DEFAULT_ENV_ROOT) / f"{slug}.env"),
        "systemd_service": str(SYSTEMD_ROOT / str(data.get("service_name") or "")),
        "windows_start_script": str(root / f"start_backend_{data.get('backend_port') or 8000}.bat"),
        "proxy_config_path": data.get("proxy_config_path") or str((APACHE_SITE_ROOT if data.get("proxy_type") == "apache" else NGINX_SITE_ROOT) / f"{slug}.conf"),
        "frontend_url": data.get("frontend_url") or "",
        "backend_url": data.get("backend_url") or "",
        "permissions": [
            _path_permission(str(root)),
            _path_permission(DEFAULT_ENV_ROOT),
            _path_permission(str(SYSTEMD_ROOT)),
            _path_permission(str(APACHE_SITE_ROOT if data.get("proxy_type") == "apache" else NGINX_SITE_ROOT)),
        ],
        "steps": [
            "create_school_database",
            "register_school",
            "repair_schema",
            "create_admin_user",
            "copy_frontend_backend",
            "write_config_files",
            "write_service_or_windows_script",
            "write_proxy_config",
            "health_check",
        ],
    }


def _save_deployment_metadata(connection, school_id: int, data: dict[str, Any]) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute(
            """
            INSERT INTO company_school_deployments (
                school_id, deploy_folder, frontend_url, backend_url, backend_port, service_name,
                proxy_type, url_mode, deployment_mode, proxy_config_path, env_file_path, systemd_service_path,
                installed_version, installed_at, last_updated_at, notes
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW(), %s)
            ON DUPLICATE KEY UPDATE
                deploy_folder = VALUES(deploy_folder),
                frontend_url = VALUES(frontend_url),
                backend_url = VALUES(backend_url),
                backend_port = VALUES(backend_port),
                service_name = VALUES(service_name),
                proxy_type = VALUES(proxy_type),
                url_mode = VALUES(url_mode),
                deployment_mode = VALUES(deployment_mode),
                proxy_config_path = VALUES(proxy_config_path),
                env_file_path = VALUES(env_file_path),
                systemd_service_path = VALUES(systemd_service_path),
                installed_version = VALUES(installed_version),
                last_updated_at = NOW(),
                notes = VALUES(notes)
            """,
            (
                school_id,
                data["deploy_folder"],
                data["frontend_url"],
                data["backend_url"],
                data.get("backend_port"),
                data.get("service_name") or "",
                data.get("proxy_type") or "apache",
                data.get("url_mode") or "subfolder",
                data.get("deployment_mode") or "linux",
                data.get("proxy_config_path") or "",
                data.get("env_file_path") or "",
                data.get("systemd_service_path") or "",
                data.get("installed_version") or _source_version(),
                data["notes"],
            ),
        )
        connection.commit()
    finally:
        cursor.close()


def _ensure_school_admin(connection, username: str, password: str) -> None:
    cursor = connection.cursor()
    try:
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS ERP_Users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) UNIQUE, password VARCHAR(255), role VARCHAR(20) DEFAULT 'admin')"
        )
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS ERP_Sessions (username VARCHAR(50), session_id VARCHAR(100), expires BIGINT)"
        )
        cursor.execute(
            """
            INSERT INTO ERP_Users (username, password, role)
            VALUES (%s, %s, 'admin')
            ON DUPLICATE KEY UPDATE password = VALUES(password), role = 'admin'
            """,
            (username.strip(), hash_password(password)),
        )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()


def _ignore_deploy_names(directory: str, names: list[str]) -> set[str]:
    ignored = {name for name in names if name in DEPLOY_SKIP_NAMES}
    if Path(directory).name.lower() == "backend":
        ignored.update(name for name in names if name in BACKEND_SECRET_FILES)
    return ignored


def _copy_deploy_tree(source: Path, destination: Path) -> None:
    if not source.exists():
        raise RuntimeError(f"Source folder does not exist: {source}")
    if destination.exists() and not destination.is_dir():
        raise RuntimeError(f"Deployment target exists and is not a folder: {destination}")
    shutil.copytree(source, destination, dirs_exist_ok=True, ignore=_ignore_deploy_names)


def _write_json_file(path: Path, payload: dict[str, object]) -> None:
    import json

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")


def _prepare_school_deployment(school_id: int, data: dict[str, Any]) -> dict[str, object]:
    data = _normalize_deployment_data(data)
    deploy_folder = str(data.get("deploy_folder") or "").strip()
    if not deploy_folder:
        return {"created": False, "message": "No deployment folder supplied"}

    target_root = Path(deploy_folder).expanduser()
    frontend_target = target_root / "frontend"
    backend_target = target_root / "backend"
    target_root.mkdir(parents=True, exist_ok=True)
    try:
        Path("/var/log/erp-schools").mkdir(parents=True, exist_ok=True)
    except Exception:
        pass
    _copy_deploy_tree(FRONTEND_ROOT, frontend_target)
    _copy_deploy_tree(BACKEND_ROOT, backend_target)

    if not data.get("backend_port"):
        data["backend_port"] = 8000 + int(school_id)

    tenant_config = database.refresh_master_db_config().copy()
    tenant_config.update({
        "host": data.get("db_host") or tenant_config.get("host") or "127.0.0.1",
        "port": int(data.get("db_port") or tenant_config.get("port") or 3306),
        "database": data["db_name"],
    })
    _write_json_file(backend_target / "db_config.json", {
        "host": tenant_config["host"],
        "port": int(tenant_config["port"]),
        "database": tenant_config["database"],
        "user": tenant_config.get("user") or "root",
        "password": tenant_config.get("password") or "",
    })
    _write_json_file(backend_target / "master_db_config.json", database.refresh_master_db_config())
    slug = _normalize_url_segment(data["school_code"])
    local_deploy_root = target_root / "deployment"
    primary_env_path = Path(DEFAULT_ENV_ROOT) / f"{slug}.env"
    fallback_env_path = local_deploy_root / f"{slug}.env"
    existing_auth_secret = _read_env_value([primary_env_path, fallback_env_path], "ERP_AUTH_SECRET")
    env_path = _write_with_fallback(
        primary_env_path,
        fallback_env_path,
        _build_env_content(data, existing_auth_secret),
    )
    start_script = target_root / "start_backend.sh"
    start_script.write_text(_build_start_script_content(data, backend_target), encoding="utf-8")
    try:
        start_script.chmod(0o755)
    except Exception:
        pass
    service_name = _safe_service_name(str(data.get("service_name") or ""), data["school_code"])
    data["service_name"] = service_name
    windows_script = target_root / f"start_backend_{int(data.get('backend_port') or 8000)}.bat"
    windows_script.write_text(_build_windows_start_script_content(data, backend_target), encoding="utf-8")
    if data.get("deployment_mode") == "windows":
        service_path = local_deploy_root / service_name
        service_path.write_text(_build_service_content(data, backend_target, env_path, start_script), encoding="utf-8")
    else:
        service_path = _write_with_fallback(
            SYSTEMD_ROOT / service_name,
            local_deploy_root / service_name,
            _build_service_content(data, backend_target, env_path, start_script),
        )
    proxy_type = data.get("proxy_type") or "apache"
    proxy_default = (APACHE_SITE_ROOT if proxy_type == "apache" else NGINX_SITE_ROOT) / f"{slug}.conf"
    proxy_fallback = local_deploy_root / f"{proxy_type}-{slug}.conf"
    proxy_path = Path(data.get("proxy_config_path") or proxy_default).expanduser()
    proxy_path = _write_with_fallback(proxy_path, proxy_fallback, _build_proxy_content(data))
    version = _source_version()
    _write_json_file(target_root / "deployment_info.json", {
        "school_id": school_id,
        "school_code": data["school_code"],
        "school_name": data["school_name"],
        "db_name": data["db_name"],
        "frontend_url": data.get("frontend_url") or "",
        "backend_url": data.get("backend_url") or "",
        "backend_port": int(data.get("backend_port") or 8000),
        "service_name": service_name,
        "proxy_type": proxy_type,
        "url_mode": data.get("url_mode") or "subfolder",
        "deployment_mode": data.get("deployment_mode") or "linux",
        "proxy_config_path": str(proxy_path),
        "env_file_path": str(env_path),
        "systemd_service_path": str(service_path),
        "start_script": str(start_script),
        "windows_start_script": str(windows_script),
        "installed_version": version,
        "installed_at": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "last_updated_at": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "frontend_folder": str(frontend_target),
        "backend_folder": str(backend_target),
    })
    data.update({
        "env_file_path": str(env_path),
        "systemd_service_path": str(service_path),
        "start_script": str(start_script),
        "windows_start_script": str(windows_script),
        "proxy_config_path": str(proxy_path),
        "installed_version": version,
    })
    if service_path.parent == SYSTEMD_ROOT:
        _run_command(["systemctl", "daemon-reload"], timeout=12)
    return {
        "created": True,
        "root": str(target_root),
        "frontend_folder": str(frontend_target),
        "backend_folder": str(backend_target),
        "env_file_path": str(env_path),
        "systemd_service_path": str(service_path),
        "proxy_config_path": str(proxy_path),
        "backend_port": int(data.get("backend_port") or 8000),
        "service_name": service_name,
        "installed_version": version,
    }


@router.post("/login")
def company_admin_login(payload: CompanyLoginRequest, request: Request, response: Response):
    company_access.check_login_rate(request.client.host if request.client else 'unknown')
    actor = company_access.authenticate(payload.email, payload.password, COMPANY_ADMIN_PASSWORD)
    if not actor:
        log_backend_event("company_admin_login_failed", level="WARNING")
        raise HTTPException(status_code=401, detail="Invalid company email or password")
    token = company_access.create_session(actor['email'], COMPANY_ADMIN_PASSWORD)
    response.set_cookie(company_access.COOKIE, token, httponly=True, secure=request.url.scheme == 'https' or os.getenv('ERP_COMPANY_COOKIE_SECURE', '').lower() == 'true',
                        samesite='strict', max_age=company_access.SESSION_SECONDS, path='/api/company-admin')
    response.headers['Cache-Control'] = 'no-store'
    log_backend_event("company_admin_login_success")
    return {"status": "success", "message": "Platform access granted", **actor}


@router.get('/session')
def company_admin_session(x_company_admin_password: str = Header(default='')):
    _require_company_admin(x_company_admin_password)
    actor = company_access.session_actor(COMPANY_ADMIN_PASSWORD)
    return actor or {'email': company_access.OWNER_EMAIL, 'role': 'owner'}


@router.post('/logout')
def company_admin_logout(response: Response):
    company_access.revoke_session(COMPANY_ADMIN_PASSWORD)
    response.delete_cookie(company_access.COOKIE, path='/api/company-admin')
    return {'status': 'success'}


@router.get("/emergency-backups")
def list_company_emergency_backups(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    key = EmergencyBackup.emergency_key_info()
    return {
        "status": "success",
        "backups": EmergencyBackup.list_emergency_backups(),
        "key": {
            "algorithm": key["algorithm"],
            "key_sha256": key["key_sha256"],
            "key_file": key["key_file"],
        },
    }


@router.get("/emergency-backups/key")
def get_company_emergency_backup_key(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    return {"status": "success", "key": EmergencyBackup.emergency_key_info()}


@router.get("/master-db")
def get_master_db_config(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    config = database.refresh_master_db_config()
    return {"status": "success", "config": _sanitize_master_config(config)}


@router.post("/master-db/test")
def test_master_db_config(payload: MasterDbConfigPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    config = _build_master_config(payload, keep_existing_password=True)
    try:
        _connect_and_prepare_master(config)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Master database is not reachable: {exc}") from exc
    return {"status": "success", "message": "Master database connection verified", "config": _sanitize_master_config(config)}


@router.post("/master-db/save")
def save_master_db_config(payload: MasterDbConfigPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    config = _build_master_config(payload, keep_existing_password=True)
    try:
        _connect_and_prepare_master(config)
        database.save_master_db_config(config)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Master database could not be saved/connected: {exc}") from exc
    log_backend_event("company_admin_master_db_saved", host=config["host"], database=config["database"], user=config["user"])
    return {"status": "success", "message": "Master database saved and connected", "config": _sanitize_master_config(config)}


@router.get("/readiness")
def server_readiness(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    mode = "linux" if os.name == "posix" else "windows"
    checks = [
        _command_version("python3" if mode == "linux" else "python", ["--version"]),
        _command_version("pip3" if mode == "linux" else "pip", ["--version"]),
        _command_version("git", ["--version"]),
        _command_version("mysql", ["--version"]),
        _command_version("mysqldump", ["--version"]),
        _command_version("systemctl", ["--version"]) if mode == "linux" else {"name": "systemctl", "found": False, "path": "", "version": "Windows mode"},
        _command_version("apache2", ["-v"]) if mode == "linux" else {"name": "apache2", "found": False, "path": "", "version": "Windows mode"},
        _command_version("nginx", ["-v"]) if mode == "linux" else {"name": "nginx", "found": False, "path": "", "version": "Windows mode"},
    ]
    paths = [
        _path_permission(DEFAULT_LINUX_DEPLOY_ROOT if mode == "linux" else str(PROJECT_ROOT / "deployments")),
        _path_permission(DEFAULT_ENV_ROOT if mode == "linux" else str(PROJECT_ROOT / "deployments" / "env")),
        _path_permission(str(SYSTEMD_ROOT)) if mode == "linux" else {"path": "systemd", "exists": False, "writable": False, "readable": False},
        _path_permission(str(APACHE_SITE_ROOT)) if mode == "linux" else {"path": "apache", "exists": False, "writable": False, "readable": False},
    ]
    return {"status": "success", "mode": mode, "commands": checks, "paths": paths, "disk": _disk_usage_dict(str(PROJECT_ROOT))}


@router.get("/tenants")
def list_company_tenants(
    include_health: bool = Query(default=False),
    x_company_admin_password: str = Header(default=""),
):
    _require_company_admin(x_company_admin_password)
    path = _tenant_registry_path()
    try:
        tenants = list_tenants()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Unable to load tenant registry: {exc}") from exc
    rows = []
    for tenant in tenants:
        row = tenant.public_dict()
        row["frontend_url"] = str(tenant.settings.get("frontend_url") or "")
        row["notes"] = str(tenant.settings.get("notes") or "")
        row["is_active"] = 1 if tenant.is_active else 0
        import company_store
        row["source"] = "company_master_db" if company_store.enabled() else "tenant_registry"
        row["id"] = tenant.tenant_id
        if include_health:
            row["health"] = _tenant_health_from_config(tenant)
        rows.append(row)
    return {
        "status": "success",
        "tenants": rows,
        "registry_path": "company_master_db" if __import__('company_store').enabled() else str(path),
        "registry_exists": True if __import__('company_store').enabled() else path.exists(),
        "registry_writable": True if __import__('company_store').enabled() else ((path.exists() and os.access(path, os.W_OK)) or os.access(path.parent, os.W_OK)),
        "multi_tenant_mode": is_multi_tenant_mode(),
        "source_version": _source_version(),
    }


@router.post("/tenants")
def save_company_tenant(payload: TenantRegistryPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    registry = _read_tenant_registry_payload()
    tenant_id = _normalize_tenant_id(payload.tenant_id)
    existing = next((row for row in registry["tenants"] if str(row.get("tenant_id") or "").strip() == tenant_id), None)
    row = _tenant_payload_to_row(payload, existing)
    tenants = [tenant for tenant in registry["tenants"] if str(tenant.get("tenant_id") or "").strip() != tenant_id]
    tenants.append(row)
    registry["tenants"] = sorted(tenants, key=lambda item: str(item.get("tenant_id") or ""))
    _assert_unique_tenant_hosts(registry)
    _write_tenant_registry_payload(registry)
    log_backend_event("company_admin_tenant_saved", tenant_id=tenant_id, school_code=row["school_code"], hostnames=row["hostnames"])
    return {
        "status": "success",
        "tenant_id": tenant_id,
        "message": "Tenant registry entry saved",
        "tenant": row,
        "registry_path": str(_tenant_registry_path()),
    }


@router.post("/tenants/{tenant_id}/active")
def set_company_tenant_active(tenant_id: str, is_active: bool = Query(...), x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    normalized = _normalize_tenant_id(tenant_id)
    registry = _read_tenant_registry_payload()
    changed = False
    for row in registry["tenants"]:
        if str(row.get("tenant_id") or "").strip() == normalized:
            row["status"] = "active" if is_active else "inactive"
            row["updated_at"] = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
            changed = True
            break
    if not changed:
        raise HTTPException(status_code=404, detail="Tenant registry entry not found")
    _write_tenant_registry_payload(registry)
    log_backend_event("company_admin_tenant_status_changed", tenant_id=normalized, is_active=is_active)
    return {"status": "success", "tenant_id": normalized, "is_active": is_active}


@router.delete("/tenants/{tenant_id}")
def delete_company_tenant(tenant_id: str, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    normalized = _normalize_tenant_id(tenant_id)
    registry = _read_tenant_registry_payload()
    before = len(registry["tenants"])
    registry["tenants"] = [row for row in registry["tenants"] if str(row.get("tenant_id") or "").strip() != normalized]
    if len(registry["tenants"]) == before:
        raise HTTPException(status_code=404, detail="Tenant registry entry not found")
    _write_tenant_registry_payload(registry)
    log_backend_event("company_admin_tenant_deleted", tenant_id=normalized)
    return {"status": "success", "tenant_id": normalized, "message": "Tenant removed from registry. The physical database was not dropped."}


@router.post("/tenants/{tenant_id}/verify")
def verify_company_tenant(tenant_id: str, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    normalized = _normalize_tenant_id(tenant_id)
    tenant = get_tenant_by_id(normalized)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant registry entry not found")
    health = _tenant_health_from_config(tenant)
    return {
        "status": "success",
        "tenant_id": normalized,
        "message": "Tenant database verification completed",
        "health": health,
        "verification_passed": bool(health.get("reachable") and health.get("matches", True)),
        "logs": [
            {"stage": "tenant", "message": f"{tenant.display_name} ({tenant.tenant_id})"},
            {"stage": "hostnames", "message": ", ".join(tenant.hostnames)},
            {"stage": "database", "message": str(health.get("selected_database") or health.get("error") or tenant.database_name)},
        ],
    }


@router.post("/schools/dry-run")
def dry_run_school(payload: SchoolProvisionPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    data = _normalize_school_payload(payload)
    return {"status": "success", "preview": _install_preview(data)}


@router.get("/ports/{port}/check")
def check_port(port: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    return {"status": "success", **_port_available(port)}


@router.get("/schools")
def list_schools(
    include_health: bool = Query(default=False),
    x_company_admin_password: str = Header(default=""),
):
    _require_company_admin(x_company_admin_password)
    try:
        connection = _master_connection()
    except HTTPException as exc:
        fallback = _configured_school_row()
        return {
            "status": "success",
            "schools": [fallback] if fallback else [],
            "discovered_current_database": bool(fallback),
            "master_reachable": False,
            "master_error": exc.detail,
        }
    try:
        discovered = _ensure_configured_school_registered(connection)
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT
                    s.id, s.school_code, s.school_name, s.db_name, s.db_host, s.db_port,
                    s.is_active, s.created_at, s.updated_at,
                    COALESCE(d.deploy_folder, '') AS deploy_folder,
                    COALESCE(d.frontend_url, '') AS frontend_url,
                    COALESCE(d.backend_url, '') AS backend_url,
                    d.backend_port,
                    COALESCE(d.service_name, '') AS service_name,
                    COALESCE(d.proxy_type, 'apache') AS proxy_type,
                    COALESCE(d.url_mode, 'subfolder') AS url_mode,
                    COALESCE(d.deployment_mode, 'linux') AS deployment_mode,
                    COALESCE(d.proxy_config_path, '') AS proxy_config_path,
                    COALESCE(d.env_file_path, '') AS env_file_path,
                    COALESCE(d.systemd_service_path, '') AS systemd_service_path,
                    COALESCE(d.installed_version, '') AS installed_version,
                    d.installed_at,
                    d.last_updated_at,
                    COALESCE(d.notes, '') AS notes
                FROM erp_schools s
                LEFT JOIN company_school_deployments d ON d.school_id = s.id
                ORDER BY s.id DESC
                """
            )
            rows = cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()

    if not rows:
        fallback = _configured_school_row()
        if fallback:
            rows = [fallback]
            discovered = fallback

    if include_health:
        for row in rows:
            if int(row.get("id") or 0) == 0:
                continue
            try:
                deploy_folder = str(row.get("deploy_folder") or "")
                info = _read_deployment_info(deploy_folder)
                if deploy_folder:
                    row["frontend_folder"] = str(Path(deploy_folder).expanduser() / "frontend")
                    row["backend_folder"] = str(Path(deploy_folder).expanduser() / "backend")
                if info:
                    row["deployment_info"] = info
                    row["frontend_folder"] = info.get("frontend_folder") or row.get("frontend_folder") or ""
                    row["backend_folder"] = info.get("backend_folder") or row.get("backend_folder") or ""
                    row["installed_version"] = row.get("installed_version") or info.get("installed_version") or ""
                row["health"] = _tenant_health(int(row["id"]))
                row["service"] = _service_status(str(row.get("service_name") or f"erp-{row.get('school_code')}.service"))
                row["backend_process_health"] = _backend_process_health(row.get("backend_port"))
                row["frontend_health"] = _public_health(str(row.get("frontend_url") or ""))
            except Exception as exc:
                row["health"] = {"reachable": False, "error": str(exc), "table_count": 0, "sample_tables": []}
    else:
        for row in rows:
            deploy_folder = str(row.get("deploy_folder") or "")
            if deploy_folder:
                row["frontend_folder"] = str(Path(deploy_folder).expanduser() / "frontend")
                row["backend_folder"] = str(Path(deploy_folder).expanduser() / "backend")
            info = _read_deployment_info(deploy_folder)
            if info:
                row["deployment_info"] = info
                row["frontend_folder"] = info.get("frontend_folder") or row.get("frontend_folder") or ""
                row["backend_folder"] = info.get("backend_folder") or row.get("backend_folder") or ""
                row["installed_version"] = row.get("installed_version") or info.get("installed_version") or ""

    return {
        "status": "success",
        "schools": rows,
        "source_version": _source_version(),
        "discovered_current_database": bool(discovered),
        "master_reachable": True,
    }


@router.post("/schools")
def save_school(payload: SchoolDeploymentPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    data = _normalize_school_payload(payload)
    connection = _master_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                INSERT INTO erp_schools (school_code, school_name, db_name, db_host, db_port, is_active)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    school_name = VALUES(school_name),
                    db_name = VALUES(db_name),
                    db_host = VALUES(db_host),
                    db_port = VALUES(db_port),
                    is_active = VALUES(is_active)
                """,
                (
                    data["school_code"],
                    data["school_name"],
                    data["db_name"],
                    data["db_host"],
                    data["db_port"],
                    data["is_active"],
                ),
            )
            connection.commit()
            cursor.execute("SELECT id FROM erp_schools WHERE school_code = %s LIMIT 1", (data["school_code"],))
            row = cursor.fetchone() or {}
            school_id = int(row.get("id") or 0)
            if not school_id:
                raise HTTPException(status_code=500, detail="School registry save did not return an id")

            cursor.execute(
                """
                INSERT INTO company_school_deployments (
                    school_id, deploy_folder, frontend_url, backend_url, backend_port, service_name,
                    proxy_type, url_mode, deployment_mode, proxy_config_path, notes
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    deploy_folder = VALUES(deploy_folder),
                    frontend_url = VALUES(frontend_url),
                    backend_url = VALUES(backend_url),
                    backend_port = VALUES(backend_port),
                    service_name = VALUES(service_name),
                    proxy_type = VALUES(proxy_type),
                    url_mode = VALUES(url_mode),
                    deployment_mode = VALUES(deployment_mode),
                    proxy_config_path = VALUES(proxy_config_path),
                    notes = VALUES(notes)
                """,
                (
                    school_id,
                    data["deploy_folder"],
                    data["frontend_url"],
                    data["backend_url"],
                    data.get("backend_port"),
                    data.get("service_name") or "",
                    data.get("proxy_type") or "apache",
                    data.get("url_mode") or "subfolder",
                    data.get("deployment_mode") or "linux",
                    data.get("proxy_config_path") or "",
                    data["notes"],
                ),
            )
            connection.commit()
            deployment = _prepare_school_deployment(school_id, data) if data["deploy_folder"] else {"created": False, "message": "No deployment folder supplied"}
            if deployment.get("created"):
                _save_deployment_metadata(connection, school_id, data)
            database.clear_school_db_config_cache()
            log_backend_event("company_admin_school_saved", school_id=school_id, school_code=data["school_code"])
            return {"status": "success", "school_id": school_id, "message": "School registry saved", "deployment": deployment}
        except HTTPException:
            raise
        except Exception as exc:
            connection.rollback()
            raise HTTPException(status_code=500, detail=str(exc)) from exc
        finally:
            cursor.close()
    finally:
        connection.close()


@router.post("/schools/provision")
def provision_school(payload: SchoolProvisionPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    from tenant_config import is_multi_tenant_mode
    if is_multi_tenant_mode():
        raise HTTPException(410, 'Approve schools through the onboarding review workspace to create isolated school credentials')
    data = _normalize_school_payload(payload)
    steps: list[dict[str, object]] = []
    def step(name: str, ok: bool = True, message: str = "") -> None:
        steps.append({"stage": name, "ok": ok, "message": message})

    master_config = database.refresh_master_db_config().copy()
    try:
        database.create_school_database(
            data["db_name"],
            host=data["db_host"] or str(master_config.get("host") or "127.0.0.1"),
            port=data["db_port"] or int(master_config.get("port") or 3306),
            user=str(master_config.get("user") or "root"),
            password=str(master_config.get("password") or ""),
        )
        step("create_school_database", True, data["db_name"])
    except Exception as exc:
        step("create_school_database", False, str(exc))
        _audit("provision_school", None, data.get("school_code", ""), "error", str(exc), {"steps": steps})
        raise HTTPException(status_code=500, detail=f"Could not create school database: {exc}") from exc

    school_row = database.register_school(
        school_code=data["school_code"],
        school_name=data["school_name"],
        db_name=data["db_name"],
        db_host=data["db_host"] or str(master_config.get("host") or "127.0.0.1"),
        db_port=data["db_port"] or int(master_config.get("port") or 3306),
    )
    school_id = int(school_row.get("id") or 0)
    if not school_id:
        raise HTTPException(status_code=500, detail="School was registered but no school id was returned")
    step("register_school", True, f"School ID {school_id}")

    master_conn = _master_connection()
    try:
        _save_deployment_metadata(master_conn, school_id, data)
        step("save_deployment_metadata", True)
    finally:
        master_conn.close()

    tenant_conn = _connect_tenant_direct(school_id)
    try:
        repair_report = SetupRouter._run_database_repair(tenant_conn, verify_only=False)
        step("repair_schema", bool(repair_report.get("verification_passed")), "Schema repair completed")
        _ensure_school_admin(tenant_conn, payload.admin_username, payload.admin_password)
        step("create_admin_user", True, payload.admin_username)
        deployment = _prepare_school_deployment(school_id, data)
        step("prepare_deployment_files", bool(deployment.get("created")), str(deployment.get("root") or ""))
        master_conn = _master_connection()
        try:
            _save_deployment_metadata(master_conn, school_id, data)
        finally:
            master_conn.close()
        step("finalize_metadata", True)
        log_backend_event("company_admin_school_provisioned", school_id=school_id, school_code=data["school_code"], db_name=data["db_name"])
        _audit("provision_school", school_id, data["school_code"], "success", "School provisioned", {"steps": steps})
        return {
            "status": "success",
            "school_id": school_id,
            "message": "School ERP database created, schema repaired, admin account prepared, and deployment folders created",
            "deployment": deployment,
            "steps": steps,
            **repair_report,
        }
    finally:
        tenant_conn.close()


@router.post("/schools/{school_id}/verify")
def verify_school_database(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    connection = _connect_tenant_direct(school_id)
    try:
        report = SetupRouter._run_database_repair(connection, verify_only=True)
        health = _tenant_health(school_id)
        return {
            "status": "success",
            "school_id": school_id,
            "health": health,
            **report,
        }
    finally:
        connection.close()


@router.delete("/schools/{school_id}")
def delete_school_registry(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    connection = _master_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT id, school_code, school_name, db_name FROM erp_schools WHERE id = %s LIMIT 1", (school_id,))
            school = cursor.fetchone()
            if not school:
                raise HTTPException(status_code=404, detail="School registry entry not found")
            cursor.execute("DELETE FROM company_school_deployments WHERE school_id = %s", (school_id,))
            cursor.execute("DELETE FROM erp_schools WHERE id = %s", (school_id,))
            connection.commit()
            database.clear_school_db_config_cache()
            log_backend_event("company_admin_school_registry_deleted", school_id=school_id, school_code=school.get("school_code"), db_name=school.get("db_name"))
            return {
                "status": "success",
                "message": "School ERP registry entry deleted. The physical database was not dropped.",
                "school": school,
            }
        except HTTPException:
            raise
        except Exception as exc:
            connection.rollback()
            raise HTTPException(status_code=500, detail=str(exc)) from exc
        finally:
            cursor.close()
    finally:
        connection.close()


@router.post("/schools/{school_id}/repair")
def repair_school_database(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    connection = _connect_tenant_direct(school_id)
    try:
        report = SetupRouter._run_database_repair(connection, verify_only=False)
        health = _tenant_health(school_id)
        log_backend_event("company_admin_school_repaired", school_id=school_id, verification_passed=report.get("verification_passed"))
        return {
            "status": "success",
            "school_id": school_id,
            "message": "School database repair completed" if report.get("verification_passed") else "Repair completed, but verification still needs attention",
            "health": health,
            **report,
        }
    finally:
        connection.close()


@router.post("/schools/{school_id}/active")
def set_school_active(school_id: int, is_active: bool = Query(...), x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    connection = _master_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute("UPDATE erp_schools SET is_active = %s WHERE id = %s", (1 if is_active else 0, school_id))
            connection.commit()
            database.clear_school_db_config_cache()
            return {"status": "success", "school_id": school_id, "is_active": is_active}
        finally:
            cursor.close()
    finally:
        connection.close()


def _get_school_record(school_id: int) -> dict[str, Any]:
    connection = _master_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT
                    s.id, s.school_code, s.school_name, s.db_name, s.db_host, s.db_port, s.is_active,
                    COALESCE(d.deploy_folder, '') AS deploy_folder,
                    COALESCE(d.frontend_url, '') AS frontend_url,
                    COALESCE(d.backend_url, '') AS backend_url,
                    d.backend_port,
                    COALESCE(d.service_name, '') AS service_name,
                    COALESCE(d.proxy_type, 'apache') AS proxy_type,
                    COALESCE(d.url_mode, 'subfolder') AS url_mode,
                    COALESCE(d.deployment_mode, 'linux') AS deployment_mode,
                    COALESCE(d.proxy_config_path, '') AS proxy_config_path,
                    COALESCE(d.env_file_path, '') AS env_file_path,
                    COALESCE(d.systemd_service_path, '') AS systemd_service_path,
                    COALESCE(d.installed_version, '') AS installed_version,
                    d.installed_at,
                    d.last_updated_at,
                    COALESCE(d.notes, '') AS notes
                FROM erp_schools s
                LEFT JOIN company_school_deployments d ON d.school_id = s.id
                WHERE s.id = %s
                LIMIT 1
                """,
                (school_id,),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="School registry entry not found")
            return _normalize_deployment_data(row)
        finally:
            cursor.close()
    finally:
        connection.close()


def _update_deployment_version_metadata(school_id: int, data: dict[str, Any]) -> None:
    connection = _master_connection()
    try:
        _save_deployment_metadata(connection, school_id, data)
    finally:
        connection.close()


@router.get("/schools/{school_id}/deployment-info")
def get_school_deployment_info(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    info = _read_deployment_info(str(school.get("deploy_folder") or ""))
    return {
        "status": "success",
        "school_id": school_id,
        "source_version": _source_version(),
        "deployment": info,
        "service": _service_status(str(school.get("service_name") or "")),
        "backend_process_health": _backend_process_health(school.get("backend_port")),
        "frontend_health": _public_health(str(school.get("frontend_url") or "")),
    }


@router.post("/schools/{school_id}/service/{action}")
def control_school_service(school_id: int, action: str, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    if action not in {"start", "stop", "restart", "enable", "disable", "status"}:
        raise HTTPException(status_code=400, detail="Unsupported service action")
    school = _get_school_record(school_id)
    service_name = _safe_service_name(str(school.get("service_name") or ""), str(school.get("school_code") or ""))
    result = {"ok": True, "stdout": "", "stderr": ""}
    if action != "status":
        result = _run_command(["systemctl", action, service_name], timeout=30)
    status = _service_status(service_name)
    log_backend_event("company_admin_service_action", school_id=school_id, service_name=service_name, action=action, ok=result.get("ok"))
    return {"status": "success" if result.get("ok") or action == "status" else "error", "action": action, "result": result, "service": status}


@router.get("/schools/{school_id}/service/logs")
def get_school_service_logs(school_id: int, lines: int = Query(default=120, ge=10, le=500), x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    service_name = _safe_service_name(str(school.get("service_name") or ""), str(school.get("school_code") or ""))
    result = _run_command(["journalctl", "-u", service_name, "-n", str(lines), "--no-pager"], timeout=20)
    return {"status": "success" if result.get("ok") else "error", "service_name": service_name, "logs": result.get("stdout") or result.get("stderr") or ""}


def _backup_deployment_folder(root: Path) -> str:
    if not root.exists():
        return ""
    timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    backup_root = root.parent / "_erp_backups"
    backup_root.mkdir(parents=True, exist_ok=True)
    backup_path = backup_root / f"{root.name}_{timestamp}"
    shutil.copytree(root, backup_path, ignore=_ignore_deploy_names)
    return str(backup_path)


def _backup_root_for_school(school: dict[str, Any]) -> Path:
    deploy_folder = Path(str(school.get("deploy_folder") or "")).expanduser()
    return deploy_folder.parent / "_erp_backups"


def _db_backup_root(school: dict[str, Any]) -> Path:
    deploy_folder = Path(str(school.get("deploy_folder") or PROJECT_ROOT)).expanduser()
    return deploy_folder.parent / "_erp_db_backups"


def _mysql_base_args(config: dict[str, object]) -> list[str]:
    args = [
        f"--host={config.get('host') or '127.0.0.1'}",
        f"--port={int(config.get('port') or 3306)}",
        f"--user={config.get('user') or 'root'}",
    ]
    password = str(config.get("password") or "")
    if password:
        args.append(f"--password={password}")
    return args


def _school_config_from_record(school: dict[str, Any]) -> dict[str, object]:
    master = database.refresh_master_db_config().copy()
    return {
        "host": school.get("db_host") or master.get("host") or "127.0.0.1",
        "port": int(school.get("db_port") or master.get("port") or 3306),
        "database": school["db_name"],
        "user": master.get("user") or "root",
        "password": master.get("password") or "",
    }


def _db_backup(school: dict[str, Any]) -> dict[str, object]:
    backup_dir = _db_backup_root(school)
    backup_dir.mkdir(parents=True, exist_ok=True)
    file_path = backup_dir / f"{school['school_code']}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.sql"
    mysqldump = shutil.which("mysqldump")
    if not mysqldump:
        return {"ok": False, "path": str(file_path), "error": "mysqldump not found"}
    config = _school_config_from_record(school)
    args = [mysqldump, *_mysql_base_args(config), str(config["database"])]
    try:
        with file_path.open("w", encoding="utf-8") as output:
            result = subprocess.run(args, stdout=output, stderr=subprocess.PIPE, text=True, timeout=300, check=False)
        return {"ok": result.returncode == 0, "path": str(file_path), "error": result.stderr.strip()}
    except Exception as exc:
        return {"ok": False, "path": str(file_path), "error": str(exc)}


def _ssl_status(url: str) -> dict[str, object]:
    parsed = urlparse(url if re.match(r"^https?://", url or "", re.I) else f"https://{url or ''}")
    host = parsed.hostname
    if not host:
        return {"checked": False, "ok": False, "host": "", "error": "URL host not set"}
    try:
        context = ssl.create_default_context()
        with socket.create_connection((host, 443), timeout=5) as sock:
            with context.wrap_socket(sock, server_hostname=host) as ssock:
                cert = ssock.getpeercert()
        return {"checked": True, "ok": True, "host": host, "not_after": cert.get("notAfter", ""), "issuer": cert.get("issuer", [])}
    except Exception as exc:
        return {"checked": True, "ok": False, "host": host, "error": str(exc)}


def _certbot_command(url: str, proxy_type: str = "apache") -> str:
    parsed = urlparse(url if re.match(r"^https?://", url or "", re.I) else f"https://{url or ''}")
    host = parsed.hostname or "school.example.com"
    plugin = "--nginx" if proxy_type == "nginx" else "--apache"
    return f"sudo certbot {plugin} -d {host}"


def _disk_usage_dict(path: str) -> dict[str, int]:
    usage = shutil.disk_usage(path)
    return {"total": usage.total, "used": usage.used, "free": usage.free}


@router.post("/schools/{school_id}/update-app")
def update_school_app(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    deploy_folder = str(school.get("deploy_folder") or "").strip()
    if not deploy_folder:
        raise HTTPException(status_code=400, detail="Deployment folder is not configured")
    root = Path(deploy_folder).expanduser()
    backup_path = _backup_deployment_folder(root)
    deployment = _prepare_school_deployment(school_id, school)
    _update_deployment_version_metadata(school_id, school)
    log_backend_event("company_admin_school_app_updated", school_id=school_id, backup_path=backup_path, version=_source_version())
    _audit("update_app", school_id, str(school.get("school_code") or ""), "success", "School app updated", {"backup_path": backup_path})
    return {
        "status": "success",
        "message": "School app updated from current source files",
        "backup_path": backup_path,
        "deployment": deployment,
        "source_version": _source_version(),
    }


@router.get("/schools/{school_id}/backups")
def list_school_backups(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    backup_root = _backup_root_for_school(school)
    db_root = _db_backup_root(school)
    folder_backups = []
    if backup_root.exists():
        folder_backups = [{"name": path.name, "path": str(path), "modified": path.stat().st_mtime} for path in sorted(backup_root.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True)]
    db_backups = []
    if db_root.exists():
        db_backups = [{"name": path.name, "path": str(path), "modified": path.stat().st_mtime} for path in sorted(db_root.glob("*.sql"), key=lambda p: p.stat().st_mtime, reverse=True)]
    return {"status": "success", "folder_backups": folder_backups, "db_backups": db_backups}


@router.post("/schools/{school_id}/backups/{backup_name}/restore")
def restore_school_backup(school_id: int, backup_name: str, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    root = Path(str(school.get("deploy_folder") or "")).expanduser()
    backup_path = (_backup_root_for_school(school) / backup_name).resolve()
    allowed = _backup_root_for_school(school).resolve()
    if not str(backup_path).startswith(str(allowed)) or not backup_path.is_dir():
        raise HTTPException(status_code=404, detail="Backup folder not found")
    current_backup = _backup_deployment_folder(root)
    if root.exists():
        shutil.rmtree(root)
    shutil.copytree(backup_path, root)
    _audit("restore_backup", school_id, str(school.get("school_code") or ""), "success", "Folder backup restored", {"backup": str(backup_path), "pre_restore_backup": current_backup})
    return {"status": "success", "message": "Deployment folder restored", "backup_path": str(backup_path), "pre_restore_backup": current_backup}


@router.delete("/schools/{school_id}/backups/{backup_name}")
def delete_school_backup(school_id: int, backup_name: str, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    backup_path = (_backup_root_for_school(school) / backup_name).resolve()
    allowed = _backup_root_for_school(school).resolve()
    if not str(backup_path).startswith(str(allowed)) or not backup_path.exists():
        raise HTTPException(status_code=404, detail="Backup not found")
    if backup_path.is_dir():
        shutil.rmtree(backup_path)
    else:
        backup_path.unlink()
    _audit("delete_backup", school_id, str(school.get("school_code") or ""), "success", "Backup deleted", {"backup": str(backup_path)})
    return {"status": "success", "message": "Backup deleted"}


@router.post("/schools/{school_id}/db-backup")
def backup_school_database(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    result = _db_backup(school)
    _audit("db_backup", school_id, str(school.get("school_code") or ""), "success" if result.get("ok") else "error", str(result.get("error") or "Database backup completed"), result)
    return {"status": "success" if result.get("ok") else "error", **result}


@router.post("/schools/{school_id}/db-restore")
def restore_school_database(school_id: int, backup_name: str = Query(...), confirmation: str = Query(default=""), x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    expected = f"RESTORE {school['school_code']}"
    if confirmation != expected:
        raise HTTPException(status_code=400, detail=f"Type {expected} to restore database")
    backup_path = (_db_backup_root(school) / backup_name).resolve()
    allowed = _db_backup_root(school).resolve()
    if not str(backup_path).startswith(str(allowed)) or not backup_path.exists():
        raise HTTPException(status_code=404, detail="Database backup not found")
    mysql = shutil.which("mysql")
    if not mysql:
        raise HTTPException(status_code=500, detail="mysql command not found")
    config = _school_config_from_record(school)
    _db_backup(school)
    args = [mysql, *_mysql_base_args(config), str(config["database"])]
    with backup_path.open("r", encoding="utf-8", errors="ignore") as input_file:
        result = subprocess.run(args, stdin=input_file, stderr=subprocess.PIPE, text=True, timeout=300, check=False)
    ok = result.returncode == 0
    _audit("db_restore", school_id, str(school.get("school_code") or ""), "success" if ok else "error", result.stderr.strip(), {"backup": str(backup_path)})
    return {"status": "success" if ok else "error", "backup": str(backup_path), "error": result.stderr.strip()}


@router.post("/schools/bulk-update")
def bulk_update_schools(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    rows = list_schools(False, x_company_admin_password).get("schools", [])
    results = []
    for row in rows:
        if int(row.get("id") or 0) == 0 or not row.get("deploy_folder"):
            continue
        try:
            results.append({"school_id": row["id"], **update_school_app(int(row["id"]), x_company_admin_password)})
        except Exception as exc:
            results.append({"school_id": row.get("id"), "status": "error", "message": str(exc)})
    return {"status": "success", "updated": len([r for r in results if r.get("status") == "success"]), "results": results}


@router.post("/schools/bulk-repair")
def bulk_repair_schools(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    rows = list_schools(False, x_company_admin_password).get("schools", [])
    results = []
    for row in rows:
        if int(row.get("id") or 0) == 0:
            continue
        try:
            results.append({"school_id": row["id"], **repair_school_database(int(row["id"]), x_company_admin_password)})
        except Exception as exc:
            results.append({"school_id": row.get("id"), "status": "error", "message": str(exc)})
    return {"status": "success", "repaired": len([r for r in results if r.get("status") == "success"]), "results": results}


@router.post("/schools/bulk-health")
def bulk_health_schools(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    data = list_schools(True, x_company_admin_password)
    rows = data.get("schools", [])
    summary = {
        "schools": len(rows),
        "db_ok": len([row for row in rows if row.get("health", {}).get("reachable")]),
        "backend_service_ok": len([row for row in rows if row.get("service", {}).get("active") == "active"]),
        "backend_process_ok": len([row for row in rows if row.get("backend_process_health", {}).get("ok")]),
        "frontend_ok": len([row for row in rows if row.get("frontend_health", {}).get("ok")]),
        "version_current": len([
            row for row in rows
            if row.get("installed_version") and row.get("installed_version") == data.get("source_version")
        ]),
    }
    return {"status": "success", "summary": summary, **data}


@router.post("/schools/bulk-update-outdated")
def bulk_update_outdated_schools(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    data = list_schools(True, x_company_admin_password)
    source_version = data.get("source_version")
    results = []
    for row in data.get("schools", []):
        if int(row.get("id") or 0) == 0 or not row.get("deploy_folder"):
            continue
        if row.get("installed_version") == source_version:
            continue
        try:
            results.append({"school_id": row["id"], **update_school_app(int(row["id"]), x_company_admin_password)})
        except Exception as exc:
            results.append({"school_id": row.get("id"), "status": "error", "message": str(exc)})
    return {"status": "success", "updated": len([r for r in results if r.get("status") == "success"]), "results": results}


@router.post("/schools/bulk-restart-stopped")
def bulk_restart_stopped_schools(x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    data = list_schools(True, x_company_admin_password)
    results = []
    for row in data.get("schools", []):
        if int(row.get("id") or 0) == 0:
            continue
        if row.get("service", {}).get("active") == "active":
            continue
        try:
            results.append({"school_id": row["id"], **control_school_service(int(row["id"]), "restart", x_company_admin_password)})
        except Exception as exc:
            results.append({"school_id": row.get("id"), "status": "error", "message": str(exc)})
    return {"status": "success", "restarted": len([r for r in results if r.get("status") == "success"]), "results": results}


@router.get("/schools/{school_id}/url-test")
def test_school_urls(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    return {
        "status": "success",
        "frontend": _public_health(str(school.get("frontend_url") or "")),
        "backend": _public_health(str(school.get("backend_url") or "")),
        "backend_process": _backend_process_health(school.get("backend_port")),
        "ssl": _ssl_status(str(school.get("frontend_url") or "")),
        "certbot_command": _certbot_command(str(school.get("frontend_url") or ""), str(school.get("proxy_type") or "apache")),
    }


@router.get("/schools/{school_id}/resources")
def school_resources(school_id: int, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    root = Path(str(school.get("deploy_folder") or PROJECT_ROOT)).expanduser()
    disk = _disk_usage_dict(str(root if root.exists() else PROJECT_ROOT))
    service_name = _safe_service_name(str(school.get("service_name") or ""), str(school.get("school_code") or ""))
    status = _run_command(["systemctl", "show", service_name, "--property=MainPID,MemoryCurrent,CPUUsageNSec", "--no-pager"], timeout=8)
    return {"status": "success", "disk": disk, "service_resources": status.get("stdout") or status.get("stderr")}


@router.post("/schools/{school_id}/clone")
def clone_school_deployment(school_id: int, payload: SchoolProvisionPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    source = _get_school_record(school_id)
    data = _normalize_school_payload(payload)
    if not data.get("deploy_folder"):
        data["deploy_folder"] = str(Path(source.get("deploy_folder") or DEFAULT_LINUX_DEPLOY_ROOT).expanduser().parent / _normalize_url_segment(data["school_code"]))
    return provision_school(SchoolProvisionPayload(**{**payload.model_dump(), "deploy_folder": data["deploy_folder"]}), x_company_admin_password)


@router.post("/schools/import-existing")
def import_existing_school(payload: ExistingDeploymentPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    data = _normalize_school_payload(payload)
    if payload.verify_existing:
        root = Path(data["deploy_folder"]).expanduser()
        if not root.exists():
            raise HTTPException(status_code=400, detail="Deployment folder does not exist")
    return save_school(payload, x_company_admin_password)


@router.post("/schools/{school_id}/danger")
def danger_school_action(school_id: int, payload: DangerActionPayload, x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    school = _get_school_record(school_id)
    expected = f"DELETE {school['school_code']}"
    if payload.confirmation != expected:
        raise HTTPException(status_code=400, detail=f"Type {expected} to run danger action")
    results = []
    if payload.drop_database:
        config = _school_config_from_record(school)
        _db_backup(school)
        connection = database.get_master_db_connection(overrides=config)
        if connection:
            cursor = connection.cursor()
            try:
                cursor.execute(f"DROP DATABASE `{database.validate_database_name(str(config['database']))}`")
                connection.commit()
                results.append("Database dropped")
            finally:
                cursor.close()
                connection.close()
    if payload.delete_folder and school.get("deploy_folder"):
        root = Path(str(school["deploy_folder"])).expanduser()
        if root.exists():
            _backup_deployment_folder(root)
            shutil.rmtree(root)
            results.append("Deployment folder deleted")
    _audit("danger_action", school_id, str(school.get("school_code") or ""), "success", ", ".join(results), payload.model_dump())
    return {"status": "success", "results": results}


@router.get("/audit")
def get_audit_log(limit: int = Query(default=100, ge=1, le=500), x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    connection = _master_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute("SELECT * FROM company_admin_audit_log ORDER BY id DESC LIMIT %s", (limit,))
            return {"status": "success", "logs": cursor.fetchall()}
        finally:
            cursor.close()
    finally:
        connection.close()


@router.post("/proxy/reload")
def reload_proxy(proxy_type: str = Query(default="apache"), x_company_admin_password: str = Header(default="")):
    _require_company_admin(x_company_admin_password)
    proxy_type = proxy_type.strip().lower()
    if proxy_type not in {"apache", "nginx"}:
        raise HTTPException(status_code=400, detail="proxy_type must be apache or nginx")
    service = "apache2" if proxy_type == "apache" else "nginx"
    result = _run_command(["systemctl", "reload", service], timeout=20)
    log_backend_event("company_admin_proxy_reload", proxy_type=proxy_type, ok=result.get("ok"))
    return {"status": "success" if result.get("ok") else "error", "proxy_type": proxy_type, "result": result}
