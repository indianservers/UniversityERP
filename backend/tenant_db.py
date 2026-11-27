from functools import lru_cache
from typing import Any

from tenant_config import TenantConfig, get_tenant_by_id, is_multi_tenant_mode


def _active_connection(tenant_id):
    tenant = get_tenant_by_id(tenant_id)
    if not tenant or not tenant.is_active:
        raise ValueError('School is missing or inactive')
    from database import _pooled_connection
    return _pooled_connection(tenant.mysql_config(), tenant_id)


def _load_sqlalchemy():
    try:
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
    except ImportError as exc:
        raise RuntimeError("SQLAlchemy is required for tenant ORM sessions. Install backend requirements first.") from exc
    return create_engine, sessionmaker


@lru_cache(maxsize=128)
def get_tenant_engine(tenant_id: str):
    tenant = get_tenant_by_id(tenant_id)
    if not tenant or not tenant.is_active:
        raise KeyError(f"Tenant not found: {tenant_id}")
    create_engine, _ = _load_sqlalchemy()
    from sqlalchemy.pool import NullPool
    from database import _pooled_connection
    return create_engine('mysql+mysqlconnector://', poolclass=NullPool,
                         creator=lambda: _active_connection(tenant_id))


@lru_cache(maxsize=128)
def get_tenant_sessionmaker(tenant_id: str):
    _, sessionmaker = _load_sqlalchemy()
    return sessionmaker(bind=get_tenant_engine(tenant_id), autoflush=False, autocommit=False)


def get_tenant_session(tenant: TenantConfig | str):
    tenant_id = tenant.tenant_id if isinstance(tenant, TenantConfig) else str(tenant or "").strip()
    if not tenant_id:
        raise ValueError("tenant_id is required")
    current = get_tenant_by_id(tenant_id)
    if not current or not current.is_active:
        raise ValueError('School is missing or inactive')
    return get_tenant_sessionmaker(tenant_id)()


def get_request_scoped_session(request: Any):
    tenant = getattr(getattr(request, "state", None), "tenant", None)
    if is_multi_tenant_mode():
        if not tenant:
            raise ValueError("Request has no resolved tenant")
        return get_tenant_session(tenant)
    raise ValueError("Tenant SQLAlchemy sessions are only available when MULTI_TENANT_MODE=true")


def clear_tenant_engine_cache() -> None:
    get_tenant_sessionmaker.cache_clear()
    get_tenant_engine.cache_clear()
