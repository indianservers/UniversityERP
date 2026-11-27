"""Deterministic leave policy rules shared by APIs and reconciliation.

Amounts are days; salary remains the responsibility of the payroll service.
"""
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal
import re

from pydantic import BaseModel, ConfigDict, Field, model_validator


def iso(value):
    return date.fromisoformat(str(value)[:10])


def year_bounds(year, start_month=6):
    match = re.fullmatch(r"(\d{4})-(\d{2}|\d{4})", year or "")
    if not match:
        raise ValueError("Academic year must be YYYY-YY or YYYY-YYYY")
    start = int(match[1])
    if int(match[2]) != ((start + 1) % 100 if len(match[2]) == 2 else start + 1):
        raise ValueError("Academic year must contain consecutive years")
    return date(start, start_month, 1), date(start + 1, start_month, 1) - timedelta(days=1)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False, str_strip_whitespace=True)


class ApprovalLevel(StrictModel):
    name: str = Field(min_length=1, max_length=80)
    approvers: list[str] = Field(default_factory=list, max_length=30)
    admin: bool = False
    escalate_after_hours: int | None = Field(default=None, ge=1, le=8760)
    escalate_to: list[str] = Field(default_factory=list, max_length=30)

    @model_validator(mode='after')
    def check_route(self):
        if not self.admin and not self.approvers:
            raise ValueError('Each approval level needs an approver')
        if any(not name.strip() or len(name) > 50 for name in self.approvers + self.escalate_to):
            raise ValueError('Invalid approver username')
        return self


class LeavePolicy(StrictModel):
    name: str = Field(default='Institution default', min_length=1, max_length=100)
    leave_type: str = Field(default='*', min_length=1, max_length=50)
    department: str = Field(default='', max_length=100)
    designation: str = Field(default='', max_length=100)
    effective_from: date
    effective_to: date | None = None
    academic_start_month: int = Field(default=6, ge=1, le=12)
    annual_entitlement: float | None = Field(default=None, ge=0, le=366)
    accrual: Literal['annual', 'monthly'] = 'annual'
    exclude_holidays: bool = False
    weekly_off: list[int] = Field(default_factory=list, max_length=7)
    min_days: float = Field(default=.5, ge=.5, le=366)
    max_days: float = Field(default=366, ge=.5, le=366)
    half_day: bool = True
    advance_days: int = Field(default=0, ge=0, le=365)
    minimum_service_days: int = Field(default=0, ge=0, le=3650)
    eligible_employment_types: list[str] = Field(default_factory=list,max_length=20)
    allow_backdated: bool = True
    reserve_pending: bool = False
    allow_negative: bool = False
    enforce_balance: bool = True
    classification: Literal['paid', 'unpaid', 'attendance'] | None = None
    allow_self_approval: bool = False
    allow_admin_override: bool = False
    allow_bulk: bool = False
    allow_cancel_approved: bool = True
    carry_forward_limit: float = Field(default=0, ge=0, le=366)
    carry_expiry_months: int | None = Field(default=None, ge=1, le=12)
    sla_hours: int | None = Field(default=None, ge=1, le=8760)
    levels: list[ApprovalLevel] = Field(default_factory=lambda: [ApprovalLevel(name='Administration', admin=True)], min_length=1, max_length=8)
    notifications: dict[Literal['submitted', 'decision', 'clarification', 'overdue', 'balance_low', 'starting', 'ending'], bool] = Field(default_factory=dict)

    @model_validator(mode='after')
    def valid(self):
        if self.effective_to and self.effective_to < self.effective_from:
            raise ValueError('Policy end precedes its start')
        if self.max_days < self.min_days or any(day not in range(7) for day in self.weekly_off):
            raise ValueError('Invalid duration or weekly off day')
        return self


def calendar_days(start, end, session, policy, holidays=(), working_days=()):
    start, end = iso(start), iso(end)
    if end < start or (end-start).days > 730:
        raise ValueError('Choose an ordered date range of at most two years')
    if session not in ('Full Day', 'Half Day'):
        raise ValueError('Session mode must be Full Day or Half Day')
    if session == 'Half Day' and not policy.half_day:
        raise ValueError('This policy does not permit half days')
    holidays, working_days = set(map(iso, holidays)), set(map(iso, working_days))
    result, day = {}, start
    while day <= end:
        excluded = day not in working_days and (day.weekday() in policy.weekly_off or (policy.exclude_holidays and day in holidays))
        if not excluded:
            result[day.isoformat()] = .5 if session == 'Half Day' and day == end else 1.0
        day += timedelta(days=1)
    total = float(sum(Decimal(str(n)) for n in result.values()))
    if not policy.min_days <= total <= policy.max_days:
        raise ValueError(f'Requested duration must be {policy.min_days:g}–{policy.max_days:g} working days')
    return result


def accrued(entitlement, policy, year, as_of):
    first, last = year_bounds(year, policy.academic_start_month)
    as_of = iso(as_of)
    if as_of < first:
        return 0.0
    if policy.accrual == 'annual' or as_of > last:
        return float(entitlement)
    months = (as_of.year-first.year)*12 + as_of.month-first.month + 1
    return round(float(entitlement)*min(12, months)/12, 2)


def slice_days(row, first, last, snapshot=None):
    """Policy snapshots preserve exactly which dates were charged historically."""
    first, last = str(first)[:10], str(last)[:10]
    if snapshot is not None:
        return sum(float(n) for day, n in snapshot.items() if first <= day <= last)
    from faculty_leave_reconciliation import leave_days_in_range
    return leave_days_in_range(row, first, last)


def approval_actor(level, user, owner, allow_self=False, delegates=(), escalated=False):
    username = user.get('username', '')
    if owner and username == owner and not allow_self:
        return False
    return bool((level.admin and user.get('role') == 'admin') or username in level.approvers or
                username in delegates or (escalated and username in level.escalate_to))


def expiring_credits(credits,usage,as_of):
    """Expire unused credit only; past consumption stays reconciled with the ledger.

    The earliest expiring eligible grant is consumed first. Base annual quota is
    consumed after these finite grants. No balance transaction is rewritten.
    """
    as_of=iso(as_of)
    buckets=[{**c,'remaining':float(c['amount'])} for c in credits if iso(c['start'])<=as_of and c['amount']>0]
    buckets.sort(key=lambda c:(str(c['end'] or '9999-12-31'),str(c['start'])))
    for day,amount in sorted(usage.items()):
        amount=float(amount)
        for bucket in buckets:
            if iso(bucket['start'])<=iso(day) and (not bucket['end'] or iso(day)<=iso(bucket['end'])):
                consumed=min(amount,bucket['remaining']);bucket['remaining']-=consumed;amount-=consumed
            if amount<=0:
                break
    totals={'special':0.0,'manual':0.0,'expired':0.0}
    for bucket in buckets:
        expired=bucket['end'] and iso(bucket['end'])<as_of
        totals[bucket['category']]+=bucket['amount']-bucket['remaining'] if expired else bucket['amount']
        if expired:
            totals['expired']+=bucket['remaining']
    return totals
