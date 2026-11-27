from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from AuthRouter import require_roles
from CoreAdminRouter import _require_company_admin
from request_context import get_tenant_id, get_school_id
from tenant_config import list_tenants
from usage_meter import connection, report
from datetime import datetime, timezone
from typing import Literal

router = APIRouter(tags=['Usage'])


@router.get('/api/usage', dependencies=[Depends(require_roles('admin'))])
def school_usage(period: Literal['daily', 'weekly', 'monthly'] = 'daily'):
    return report(get_tenant_id() or get_school_id() or 'standalone', period)


@router.get('/api/company-admin/usage/schools', dependencies=[Depends(_require_company_admin)])
def usage_schools():
    schools = {t.tenant_id: t.display_name for t in list_tenants()}
    with connection() as db:
        for row in db.execute('SELECT DISTINCT school FROM usage_hourly UNION SELECT school FROM usage_plans'):
            schools.setdefault(row[0], row[0])
    if not schools:
        schools['standalone'] = 'This school'
    return [dict(id=key, name=value) for key, value in schools.items()]


@router.get('/api/company-admin/usage', dependencies=[Depends(_require_company_admin)])
def company_usage(school: str = Query(min_length=1, max_length=120), period: Literal['daily', 'weekly', 'monthly'] = 'daily'):
    return report(school, period)


class Plan(BaseModel):
    pack: Literal['Automatic', 'Free', 'Grow', 'Campus+', 'Premier', 'Mega']
    quota: int | None = Field(default=None, ge=0, le=1000000000)
    base_price: float | None = Field(default=None, ge=0, le=10000000, allow_inf_nan=False)
    per_thousand: float | None = Field(default=None, ge=0, le=10000000, allow_inf_nan=False)


@router.put('/api/company-admin/usage/plan', dependencies=[Depends(_require_company_admin)])
def save_plan(payload: Plan, school: str = Query(min_length=1, max_length=120)):
    if payload.pack == 'Automatic':
        with connection() as db:
            db.execute('DELETE FROM usage_plans WHERE school=?', (school,))
        return {'status': 'saved', 'source': 'automatic'}
    if payload.pack == 'Free' and (payload.quota != 5000 or payload.base_price != 0):
        raise HTTPException(422, 'Free includes 5,000 requests with zero base price')
    with connection() as db:
        db.execute('''INSERT INTO usage_plans VALUES (?,?,?,?,?,?) ON CONFLICT(school) DO UPDATE SET
          pack=excluded.pack, quota=excluded.quota, base_price=excluded.base_price,
          per_thousand=excluded.per_thousand, updated_at=excluded.updated_at''',
          (school, payload.pack, payload.quota, payload.base_price, payload.per_thousand, datetime.now(timezone.utc).isoformat()))
    return {'status': 'saved'}
