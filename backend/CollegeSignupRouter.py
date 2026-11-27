"""Public institute applications. Only the company owner can provision access."""
import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field

import CoreAdminRouter as company
import database
from tenant_config import TenantConfig, is_multi_tenant_mode

router = APIRouter(prefix="/api", tags=["College onboarding"])
APPLICATION_DB = Path(os.getenv("ERP_SIGNUP_DB", Path(__file__).with_name("college_signups.sqlite3")))


def _store():
    import company_store
    if company_store.enabled():
        return company_store.Store()
    conn = sqlite3.connect(APPLICATION_DB, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("""CREATE TABLE IF NOT EXISTS applications (
        id TEXT PRIMARY KEY, college TEXT NOT NULL, contact TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, city TEXT NOT NULL,
        notes TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
        source_ip TEXT NOT NULL, tenant_id TEXT NOT NULL DEFAULT '', reviewed_at TEXT NOT NULL DEFAULT '')""")
    return conn


class CollegeApplication(BaseModel):
    college: str = Field(min_length=2, max_length=255)
    contact: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254)
    phone: str = Field(min_length=7, max_length=30)
    city: str = Field(min_length=2, max_length=150)
    notes: str = Field(default="", max_length=1500)
    authorized: bool


class Approval(BaseModel):
    hostname: str = Field(min_length=4, max_length=253)
    trial_days: int = Field(default=14, ge=1, le=90)


def _now():
    return datetime.now(timezone.utc).isoformat()


def apply(payload, request):
    from PlatformOnboarding import Application, submit
    return submit(Application.model_validate(payload.model_dump()), request)


# The original public route is registered with the enhanced model in PlatformOnboarding.


@router.get("/company-admin/college-signups")
def list_applications(x_company_admin_password: str = Header(default="")):
    company._require_company_admin(x_company_admin_password)
    conn = _store()
    try:
        rows = conn.execute("SELECT id,college,contact,email,phone,city,notes,status,created_at,tenant_id,reviewed_at FROM applications ORDER BY created_at DESC LIMIT 500").fetchall()
        return {"applications": [dict(row) for row in rows]}
    finally:
        conn.close()


@database.schema_maintenance()
def _provision(row, payload):
    """Never accept a database or institute ID from an applicant or reuse a DB."""
    hostname = payload.hostname.strip().lower()
    if not re.fullmatch(r"(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", hostname):
        raise HTTPException(400, "Enter the college's dedicated hostname without a scheme or path")
    registry = company._read_tenant_registry_payload()
    if any(hostname in item.get("hostnames", []) and not (row.get("tenant_id") and item.get("tenant_id") == row.get("tenant_id")) for item in registry["tenants"]):
        raise HTTPException(409, "Hostname already belongs to an institute")
    tenant_id = row.get('tenant_id') or 'college_' + secrets.token_hex(12)
    if not re.fullmatch(r'college_[a-f0-9]{24}', tenant_id):
        raise HTTPException(409, 'Invalid reserved tenant identity')
    approved = __import__('json').loads(row.get('configuration', '{}'))
    existing = next((t for t in registry['tenants'] if t.get('tenant_id') == tenant_id), None)
    if existing:
        from tenant_config import get_tenant_by_id
        return get_tenant_by_id(tenant_id), None
    tenant = TenantConfig(tenant_id=tenant_id, school_code=tenant_id.upper(), branch_code='MAIN',
        display_name=row['college'], hostnames=(hostname,), database_name=tenant_id,
        enabled_modules=tuple(approved.get('modules', [])), created_at=_now(),
        settings={'subscription': approved.get('plan', 'trial'), 'activation_pending': True, 'entitlements_enforced': True, 'sample_data_eligible': True,
          'limits': {k: approved[k] for k in ('students','staff','campuses') if k in approved},
          'trial_expires_at': (datetime.now(timezone.utc)+timedelta(days=payload.trial_days)).isoformat()})
    config = tenant.mysql_config(require_credentials=False)
    server = database.get_provisioning_connection(host=config['host'], port=config['port'])
    try:
        cursor = server.cursor()
        try:
            cursor.execute('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=%s', (tenant_id,))
            exists = cursor.fetchone()
            if not exists:
                cursor.execute(f'CREATE DATABASE `{tenant_id}` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci')
                cursor.execute(f'CREATE TABLE `{tenant_id}`.platform_provisioning_owner (application VARCHAR(64) PRIMARY KEY)')
                cursor.execute(f'INSERT INTO `{tenant_id}`.platform_provisioning_owner VALUES (%s)', (row['id'],))
                server.commit()
            else:
                # Fail closed if a database lacks our exact application ownership marker.
                cursor.execute(f'SELECT application FROM `{tenant_id}`.platform_provisioning_owner')
                marker = cursor.fetchone()
                if not marker or marker[0] != row['id']:
                    raise HTTPException(409, 'Reserved database ownership does not match')
        finally: cursor.close()
    finally: server.close()
    conn = database.get_provisioning_connection(tenant_id, host=config['host'], port=config['port'])
    try:
        from school_migrations import apply
        apply(conn)
        # Only a new, owned, unactivated database reaches this path.
        cursor = conn.cursor()
        try:
            cursor.execute('DELETE FROM ERP_Sessions')
            cursor.execute('DELETE FROM ERP_Users')
        finally: cursor.close()
        company._ensure_school_admin(conn, 'admin', secrets.token_urlsafe(48))
    finally: conn.close()
    import company_store
    if company_store.enabled() and not company_store.credentials(tenant_id):
        from school_database_access import provision_access
        provision_access(tenant_id, config)
    if company_store.enabled():
        import company_access
        # Refresh after schema creation so concurrent client edits are retained.
        # Only this short directory write needs the shared company writer lock.
        with company_access.store() as lock:
            lock.execute('BEGIN IMMEDIATE')
            registry = company._read_tenant_registry_payload()
            registry['tenants'].append(tenant.public_dict())
            company._assert_unique_tenant_hosts(registry)
            company._write_tenant_registry_payload(registry)
    else:
        registry['tenants'].append(tenant.public_dict())
        company._assert_unique_tenant_hosts(registry)
        company._write_tenant_registry_payload(registry)
    return tenant, None


@router.post('/company-admin/college-signups/{application_id}/approve')
def approve(application_id: str, payload: Approval, x_company_admin_password: str = Header(default='')):
    company._require_company_admin(x_company_admin_password)
    raise HTTPException(410, 'Use the platform onboarding review workspace with an approval checklist')


@router.post('/company-admin/college-signups/{application_id}/reject')
def reject(application_id: str, x_company_admin_password: str = Header(default='')):
    company._require_company_admin(x_company_admin_password)
    raise HTTPException(410, 'Use the platform review workspace and supply a rejection reason')


@router.post('/company-admin/college-signups/{application_id}/purchase')
def purchase(application_id: str, x_company_admin_password: str = Header(default='')):
    company._require_company_admin(x_company_admin_password)
    raise HTTPException(410, 'Use the reasoned subscription lifecycle action in the platform workspace')
