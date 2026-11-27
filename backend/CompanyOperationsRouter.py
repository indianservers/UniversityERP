"""Company onboarding and subscription overview; no student-level data."""
from datetime import datetime, timedelta, timezone
import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import CollegeSignupRouter as signup
import CoreAdminRouter as company
import company_access
import usage_meter
from school_billing import student_count, resolve_plan, charges
from tenant_config import list_tenants, get_tenant_by_id

router = APIRouter(prefix='/api/company-admin/operations', tags=['Company operations'],
                   dependencies=[Depends(company._require_company_admin)])


def subscription_state(tenant):
    if tenant.settings.get('subscription_status') == 'paused':
        return 'paused'
    if tenant.status.lower() != 'active':
        return 'inactive'
    if tenant.settings.get('activation_pending'):
        return 'awaiting_activation'
    if tenant.settings.get('subscription') == 'trial':
        return 'trial' if tenant.is_active else 'expired'
    return 'active'


@router.get('')
def overview():
    actor = company_access.session_actor(company.COMPANY_ADMIN_PASSWORD)
    now = datetime.now(timezone.utc)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    monday = today - timedelta(days=today.weekday())
    month = today.replace(day=1)
    usage = {}
    with usage_meter.connection() as db:
        plans = {r['school']: dict(r) for r in db.execute('SELECT * FROM usage_plans')}
        for row in db.execute('''SELECT school, SUM(CASE WHEN hour>=? THEN requests ELSE 0 END) today,
            SUM(CASE WHEN hour>=? THEN requests ELSE 0 END) week,
            SUM(CASE WHEN hour>=? THEN requests ELSE 0 END) month,
            SUM(CASE WHEN hour>=? THEN billable ELSE 0 END) billable,
            SUM(CASE WHEN hour>=? THEN errors ELSE 0 END) errors,
            SUM(CASE WHEN hour>=? THEN outbound ELSE 0 END) outbound,
            SUM(CASE WHEN hour>=? THEN duration_ms ELSE 0 END) duration_ms,
            MAX(hour) last_api_at FROM usage_hourly GROUP BY school''',
            tuple(d.isoformat()[:19] for d in (today, monday, month, month, month, month, month))):
            usage[row['school']] = dict(row)
    conn = signup._store()
    try:
        applications = [dict(row) for row in conn.execute('SELECT id,college,contact,email,phone,city,notes,status,created_at,tenant_id,reviewed_at FROM applications ORDER BY created_at DESC LIMIT 500')]
        pending_count = conn.execute("SELECT COUNT(*) FROM applications WHERE status='pending'").fetchone()[0]
    finally:
        conn.close()
    contacts = {row['tenant_id']: row for row in applications if row['tenant_id']}
    schools = []
    for tenant in list_tenants():
        plan = resolve_plan(student_count(tenant.tenant_id), plans.get(tenant.tenant_id))
        school_usage = usage.get(tenant.tenant_id, dict(today=0, week=0, month=0, billable=0, errors=0, outbound=0, duration_ms=0, last_api_at=None))
        schools.append(dict(id=tenant.tenant_id, name=tenant.display_name, hostnames=tenant.hostnames,
            status=subscription_state(tenant), access_enabled=tenant.is_active,
            subscription=tenant.settings.get('subscription', 'active'),
            trial_expires_at=tenant.settings.get('trial_expires_at'),
            paused_at=tenant.settings.get('paused_at'), pause_reason=tenant.settings.get('pause_reason', ''),
            created_at=tenant.created_at, pack=plan['pack'], quota=plan['quota'],
            contact=contacts.get(tenant.tenant_id), usage=school_usage,
            student_count=plan['student_count'], billing=charges(plan, school_usage['month']),
            health='Not checked'))
    with company_access.store() as db:
        history = [dict(row) for row in db.execute('SELECT * FROM operations ORDER BY id DESC LIMIT 30')]
    return dict(owner_email=actor['email'] if actor else company_access.OWNER_EMAIL, timezone='UTC', updated_at=now.isoformat(),
        multi_tenant_mode=company.is_multi_tenant_mode(), schools=schools, applications=applications,
        summary=dict(schools=len(schools), pending=pending_count,
                     active=sum(s['access_enabled'] for s in schools),
                     paused=sum(s['status'] == 'paused' for s in schools),
                     expired=sum(s['status'] == 'expired' for s in schools),
                     monthly_requests=sum(s['usage']['month'] for s in schools)), history=history)


class SubscriptionChange(BaseModel):
    action: Literal['pause', 'resume', 'extend_trial', 'activate']
    reason: str = Field(min_length=3, max_length=500)
    trial_days: int = Field(default=14, ge=1, le=90)


@router.post('/schools/{tenant_id}/subscription')
def change_subscription(tenant_id: str, payload: SubscriptionChange):
    if len(payload.reason.strip()) < 3:
        raise HTTPException(422, 'Enter a reason for this change')
    actor = company_access.session_actor(company.COMPANY_ADMIN_PASSWORD)
    now = datetime.now(timezone.utc)
    # Serialize company subscription changes across workers, including their audit entries.
    with company_access.store() as db:
        db.execute('BEGIN IMMEDIATE')
        registry = company._read_tenant_registry_payload()
        row = next((r for r in registry['tenants'] if r.get('tenant_id') == tenant_id), None)
        if not row:
            raise HTTPException(404, 'School not found')
        settings = row.setdefault('settings', {})
        lifecycle_keys = ('subscription', 'subscription_status', 'trial_expires_at', 'paused_at', 'pause_reason', 'resumed_at', 'activated_at')
        before = {key: settings[key] for key in lifecycle_keys if key in settings}
        paused = settings.get('subscription_status') == 'paused'
        if payload.action == 'pause':
            if paused:
                raise HTTPException(409, 'Subscription is already paused')
            settings.update(subscription_status='paused', paused_at=now.isoformat(), pause_reason=payload.reason.strip())
        elif payload.action == 'resume':
            if not paused:
                raise HTTPException(409, 'Subscription is not paused')
            settings.update(subscription_status='active', resumed_at=now.isoformat())
            settings.pop('pause_reason', None)
        elif payload.action == 'extend_trial':
            if settings.get('subscription') != 'trial':
                raise HTTPException(409, 'Only trial subscriptions can be extended')
            try:
                expiry = datetime.fromisoformat(str(settings.get('trial_expires_at', '')).replace('Z', '+00:00'))
                if expiry.tzinfo is None:
                    expiry = expiry.replace(tzinfo=timezone.utc)
            except ValueError:
                expiry = now
            settings['trial_expires_at'] = (max(now, expiry) + timedelta(days=payload.trial_days)).isoformat()
        else:
            # A manual lifecycle change; this does not record or collect a payment.
            settings.update(subscription='active', activated_at=now.isoformat())
        row['updated_at'] = now.isoformat()
        db.execute('INSERT INTO operations(at,actor,school,action,details) VALUES (?,?,?,?,?)',
            (now.timestamp(), actor['email'] if actor else 'legacy-company-admin', tenant_id, payload.action,
             json.dumps(dict(reason=payload.reason.strip(), before=before, after={key: settings[key] for key in lifecycle_keys if key in settings}))))
        company._write_tenant_registry_payload(registry)
    tenant = get_tenant_by_id(tenant_id)
    return dict(message='Subscription updated. No payment collected.',
                status=subscription_state(tenant), access_enabled=tenant.is_active)
