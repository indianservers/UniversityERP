"""School selection on explicitly configured shared ERP hostnames."""
import os

from tenant_config import get_tenant_by_id, list_tenants, normalize_hostname


LOGIN_PATHS = {
    "/api/auth/login",
    "/api/auth/coe/login",
    "/api/auth/parent/login",
    "/api/auth/parent/device-login",
    "/api/auth/parent/forgot-password",
    "/api/auth/parent/reset-password",
}


def is_shared_tenant_host(host: str) -> bool:
    hostname = normalize_hostname(host)
    return bool(hostname and any(
        hostname == normalize_hostname(value)
        for value in os.getenv("ERP_SHARED_TENANT_HOSTS", "").split(",")
        if value.strip()
    ))


def _school_on_host(tenant, host: str) -> bool:
    return bool(tenant and tenant.is_active and is_shared_tenant_host(host))


def tenant_for_code(host: str, code):
    school_code = code.strip().upper() if isinstance(code, str) else ""
    if not school_code:
        return None
    matches = [
        tenant for tenant in list_tenants()
        if _school_on_host(tenant, host) and tenant.school_code.strip().upper() == school_code
    ]
    return matches[0] if len(matches) == 1 else None


def tenant_for_session(host: str, claims):
    tenant_id = str((claims or {}).get("school_id") or "")
    tenant = get_tenant_by_id(tenant_id) if tenant_id else None
    return tenant if _school_on_host(tenant, host) else None
