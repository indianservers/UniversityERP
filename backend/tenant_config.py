import json
import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus, unquote, urlparse


TENANT_REGISTRY_PATH = Path(os.getenv("TENANT_REGISTRY_PATH", Path(__file__).with_name("tenant_registry.json")))
MULTI_TENANT_ENV = "MULTI_TENANT_MODE"


class TenantResolutionError(Exception):
    pass


@dataclass(frozen=True)
class TenantConfig:
    tenant_id: str
    school_code: str
    branch_code: str
    display_name: str
    hostnames: tuple[str, ...]
    database_name: str = ""
    database_url: str = ""
    master_database_name: str = ""
    db_host: str = ""
    db_port: int = 3306
    db_user_env: str = "ERP_DB_USER"
    db_password_env: str = "ERP_DB_PASSWORD"
    branding: dict[str, Any] = field(default_factory=dict)
    enabled_modules: tuple[str, ...] = field(default_factory=tuple)
    status: str = "active"
    created_at: str = ""
    updated_at: str = ""
    settings: dict[str, Any] = field(default_factory=dict)

    @property
    def school_name(self) -> str:
        return self.display_name

    @property
    def branch_name(self) -> str:
        return self.branch_code

    @property
    def database(self) -> str:
        return self.database_name

    @property
    def is_active(self) -> bool:
        if self.settings.get("activation_pending"):
            return False
        if self.status.lower() != "active":
            return False
        if self.settings.get('subscription_status') == 'paused':
            return False
        if self.settings.get("subscription") == "trial":
            try:
                expires = datetime.fromisoformat(str(self.settings["trial_expires_at"]).replace("Z", "+00:00"))
                return expires > datetime.now(timezone.utc)
            except (KeyError, ValueError, TypeError):
                return False
        return True

    def mysql_config(self, *, require_credentials=True) -> dict[str, Any]:
        parsed_url = _mysql_config_from_url(self.database_url) if self.database_url else {}
        config = {
            "database": self.database_name or parsed_url.get("database", ""),
            "host": self.db_host or parsed_url.get("host") or os.getenv("ERP_DB_HOST", "127.0.0.1"),
            "port": int(self.db_port or parsed_url.get("port") or os.getenv("ERP_DB_PORT", "3306")),
            "user": os.getenv(self.db_user_env, parsed_url.get("user") or os.getenv("ERP_DB_USER", "root")),
            "password": os.getenv(self.db_password_env, parsed_url.get("password") or os.getenv("ERP_DB_PASSWORD", "")),
            "tenant_id": self.tenant_id,
            "school_name": self.display_name,
            "school_code": self.school_code,
            "branch_code": self.branch_code,
        }
        from local_school_credentials import lookup
        local_credentials = lookup(config) if require_credentials else None
        if local_credentials:
            config.update(local_credentials)
            return config
        import company_store
        if company_store.enabled() and require_credentials:
            stored = company_store.credentials(self.tenant_id)
            if stored:
                config.update(stored)
            elif is_multi_tenant_mode():
                raise RuntimeError('School runtime credentials are missing; privileged fallback refused')
        return config

    def sqlalchemy_url(self) -> str:
        config = self.mysql_config()
        user = quote_plus(str(config.get("user") or ""))
        password = quote_plus(str(config.get("password") or ""))
        host = config.get("host") or "127.0.0.1"
        port = int(config.get("port") or 3306)
        database = config.get("database") or ""
        return f"mysql+mysqlconnector://{user}:{password}@{host}:{port}/{database}"

    def public_dict(self) -> dict[str, Any]:
        return {
            "tenant_id": self.tenant_id,
            "school_code": self.school_code,
            "branch_code": self.branch_code,
            "display_name": self.display_name,
            "hostnames": list(self.hostnames),
            "database_name": self.database_name,
            "database_url": self.database_url,
            "master_database_name": self.master_database_name,
            "db_host": self.db_host,
            "db_port": self.db_port,
            "db_user_env": self.db_user_env,
            "db_password_env": self.db_password_env,
            "branding": self.branding,
            "enabled_modules": list(self.enabled_modules),
            "status": self.status,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "settings": self.settings,
        }


def is_multi_tenant_mode() -> bool:
    return str(os.getenv(MULTI_TENANT_ENV, "false")).strip().lower() in {"1", "true", "yes", "on"}


def normalize_hostname(host: str) -> str:
    host = (host or "").strip().lower()
    if not host:
        return ""
    if host.startswith("["):
        end = host.find("]")
        return host[1:end] if end > 0 else host.strip("[]")
    return host.split(":", 1)[0].rstrip(".")


def _clean_list(values: Any) -> tuple[str, ...]:
    if not isinstance(values, list):
        return ()
    return tuple(str(value).strip() for value in values if str(value or "").strip())


def _mysql_config_from_url(database_url: str) -> dict[str, Any]:
    parsed = urlparse(database_url)
    if not parsed.scheme.startswith("mysql"):
        return {}
    return {
        "host": parsed.hostname or "",
        "port": parsed.port or 3306,
        "user": unquote(parsed.username or ""),
        "password": unquote(parsed.password or ""),
        "database": unquote(parsed.path.lstrip("/") or ""),
    }


def _tenant_from_dict(row: dict[str, Any]) -> TenantConfig:
    tenant_id = str(row.get("tenant_id") or "").strip()
    database_name = str(row.get("database_name") or row.get("database") or row.get("db_name") or "").strip()
    database_url = str(row.get("database_url") or "").strip()
    if not tenant_id:
        raise ValueError("Tenant row is missing tenant_id")
    if not database_name and not database_url:
        raise ValueError(f"Tenant {tenant_id} is missing database_name or database_url")
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    school_code = str(row.get("school_code") or row.get("school") or tenant_id.split("_", 1)[0]).strip()
    branch_code = str(row.get("branch_code") or row.get("branch_name") or "").strip()
    display_name = str(row.get("display_name") or row.get("school_name") or tenant_id).strip()
    return TenantConfig(
        tenant_id=tenant_id,
        school_code=school_code,
        branch_code=branch_code,
        display_name=display_name,
        hostnames=tuple(normalize_hostname(host) for host in _clean_list(row.get("hostnames"))),
        database_name=database_name,
        database_url=database_url,
        master_database_name=str(row.get("master_database_name") or "").strip(),
        db_host=str(row.get("db_host") or row.get("host") or "").strip(),
        db_port=int(row.get("db_port") or row.get("port") or 0),
        db_user_env=str(row.get("db_user_env") or "ERP_DB_USER").strip(),
        db_password_env=str(row.get("db_password_env") or "ERP_DB_PASSWORD").strip(),
        branding=row.get("branding") if isinstance(row.get("branding"), dict) else {},
        enabled_modules=_clean_list(row.get("enabled_modules")),
        status=str(row.get("status") or "active").strip().lower(),
        created_at=str(row.get("created_at") or now).strip(),
        updated_at=str(row.get("updated_at") or now).strip(),
        settings=row.get("settings") if isinstance(row.get("settings"), dict) else {},
    )


def load_tenant_registry() -> dict[str, TenantConfig]:
    import company_store
    if company_store.enabled():
        return {t.tenant_id: t for t in (_tenant_from_dict(row) for row in company_store.read_registry()['tenants'])}
    try:
        stat = TENANT_REGISTRY_PATH.stat()
        version = (stat.st_mtime_ns, stat.st_size)
    except FileNotFoundError:
        version = (0, 0)
    return _load_tenant_registry_cached(str(TENANT_REGISTRY_PATH), version)


@lru_cache(maxsize=1)
def _load_tenant_registry_cached(path: str, version: tuple) -> dict[str, TenantConfig]:
    if not TENANT_REGISTRY_PATH.exists():
        return {}
    payload = json.loads(TENANT_REGISTRY_PATH.read_text(encoding="utf-8"))
    rows = payload.get("tenants", payload) if isinstance(payload, dict) else payload
    if not isinstance(rows, list):
        raise ValueError("Tenant registry must be a list or an object with a tenants list")
    registry: dict[str, TenantConfig] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        tenant = _tenant_from_dict(row)
        registry[tenant.tenant_id] = tenant
    return registry


def clear_tenant_registry_cache() -> None:
    _load_tenant_registry_cached.cache_clear()


def list_tenants() -> list[TenantConfig]:
    return sorted(load_tenant_registry().values(), key=lambda tenant: tenant.tenant_id)


def resolve_tenant_from_host(host: str) -> TenantConfig:
    hostname = normalize_hostname(host)
    if not hostname:
        raise TenantResolutionError("Missing Host header")
    import company_store
    if company_store.enabled():
        row = company_store.find_tenant(hostname=hostname)
        tenant = _tenant_from_dict(row) if row else None
        if tenant and tenant.is_active:
            return tenant
        raise TenantResolutionError(f"Unknown tenant host: {hostname}")
    for tenant in load_tenant_registry().values():
        if tenant.is_active and hostname in tenant.hostnames:
            return tenant
    raise TenantResolutionError(f"Unknown tenant host: {hostname}")


def get_tenant_by_id(tenant_id: str) -> TenantConfig | None:
    import company_store
    if company_store.enabled():
        row = company_store.find_tenant(tenant_id=str(tenant_id or '').strip())
        return _tenant_from_dict(row) if row else None
    return load_tenant_registry().get(str(tenant_id or "").strip())
