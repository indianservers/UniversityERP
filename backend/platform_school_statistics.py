"""Platform-only aggregate school statistics, sourced from the existing HTTP usage ledger."""
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from tenant_config import list_tenants, get_tenant_by_id
import usage_meter

KEYS = ('requests', 'billable', 'errors', 'rejected', 'duration_ms', 'inbound', 'outbound', 'slow')


def empty():
    return dict.fromkeys(KEYS, 0)


def measured(values):
    result = {k: values[k] for k in KEYS}
    count = result['requests']
    result.update(average_ms=result['duration_ms']/count if count else None,
                  error_rate=result['errors']/count if count else None,
                  success_rate=result['billable']/count if count else None)
    return result


def window(start='', end=''):
    current = datetime.now(timezone.utc)
    today = current.date()
    try:
        first = datetime.strptime(start, '%Y-%m-%d').replace(tzinfo=timezone.utc) if start else datetime.combine(today-timedelta(days=6), datetime.min.time(), timezone.utc)
        last = datetime.strptime(end, '%Y-%m-%d').replace(tzinfo=timezone.utc) if end else datetime.combine(today, datetime.min.time(), timezone.utc)
    except ValueError:
        raise HTTPException(422, 'Statistics dates must be YYYY-MM-DD')
    days = (last-first).days+1
    if first.year < 1970:
        raise HTTPException(422, 'Choose statistics dates from 1970 onwards')
    if days < 1 or days > 93 or last.date() > today:
        raise HTTPException(422, 'Choose an ordered date range of 1–93 days, ending today or earlier')
    until = last+timedelta(days=1)
    return first, until, first-timedelta(days=days), current


def identity(tenant):
    state = tenant.settings
    if state.get('subscription_status') == 'paused': status = 'suspended'
    elif tenant.status.lower() != 'active': status = 'inactive'
    elif state.get('activation_pending'): status = 'awaiting_activation'
    elif state.get('subscription') == 'trial' and not tenant.is_active: status = 'trial_expired'
    else: status = 'active' if tenant.is_active else 'blocked'
    return dict(id=tenant.tenant_id, name=tenant.display_name, school_code=tenant.school_code,
                branch=tenant.branch_code, hostnames=list(tenant.hostnames), status=status,
                access_enabled=tenant.is_active, subscription=state.get('subscription'),
                trial_expires_at=state.get('trial_expires_at'), modules=list(tenant.enabled_modules),
                limits=state.get('limits', {}))


def add(target, source):
    for key in KEYS: target[key] += source[key]


def changes(current, previous):
    result = {}
    for key in ('requests', 'errors', 'outbound', 'average_ms'):
        value, prior = current[key], previous[key]
        result[key] = dict(previous=prior,
            absolute=value-prior if value is not None and prior is not None else None,
            percent=(value-prior)/prior*100 if value is not None and prior else None)
    return result


def fleet(start='', end=''):
    first, until, previous_start, current = window(start, end)
    tenants = list_tenants()
    schools = {t.tenant_id: dict(school=identity(t), raw=empty(), previous_raw=empty(), daily={}, first_observed_at=None, last_observed_at=None) for t in tenants}
    with usage_meter.connection() as db:
        coverage = db.execute("SELECT value FROM usage_meta WHERE key='started_at'").fetchone()[0]
        bounds = db.execute('SELECT school,MIN(hour) first,MAX(hour) last FROM usage_hourly GROUP BY school').fetchall()
        fields = ','.join(f'SUM({k}) AS {k}' for k in KEYS)
        rows = db.execute(f'SELECT school,substr(hour,1,10) day,{fields} FROM usage_hourly WHERE hour>=? AND hour<? GROUP BY school,substr(hour,1,10)',
                          (previous_start.isoformat()[:19], until.isoformat()[:19])).fetchall()
    for row in bounds:
        if row['school'] in schools:
            schools[row['school']].update(first_observed_at=row['first'], last_observed_at=row['last'])
    for row in rows:
        item = schools.get(row['school'])
        if item is None: continue  # Orphan/foreign ledger IDs are never advertised as schools.
        if row['day'] < first.date().isoformat(): add(item['previous_raw'], row)
        else:
            add(item['raw'], row)
            item['daily'][row['day']] = row['requests']
    labels = [(first+timedelta(days=i)).date().isoformat() for i in range((until-first).days)]
    total, previous_total = empty(), empty()
    items = []
    for value in schools.values():
        add(total, value['raw']); add(previous_total, value['previous_raw'])
        totals, previous = measured(value['raw']), measured(value['previous_raw'])
        items.append(dict(school=value['school'], totals=totals, previous=previous, comparison=changes(totals, previous),
                          first_observed_at=value['first_observed_at'], last_observed_at=value['last_observed_at'],
                          series=[value['daily'].get(day, 0) for day in labels]))
    items.sort(key=lambda item: (-item['totals']['requests'], item['school']['name'].lower()))
    totals, previous = measured(total), measured(previous_total)
    return dict(start=first.date().isoformat(), end=(until-timedelta(days=1)).date().isoformat(),
                previous_start=previous_start.date().isoformat(), previous_end=(first-timedelta(days=1)).date().isoformat(),
                timezone='UTC', updated_at=current.isoformat(), metering_started_at=coverage, labels=labels,
                totals=totals, previous=previous, comparison=changes(totals, previous), items=items)


def school(target, start='', end=''):
    tenant = get_tenant_by_id(target)
    if not tenant: raise HTTPException(404, 'School not found')
    first, until, previous_start, current = window(start, end)
    hourly = (until-first).days <= 2
    step = timedelta(hours=1) if hourly else timedelta(days=1)
    # Do not imply that future hours today have already been observed.
    last_bucket = min(until, current.replace(minute=0, second=0, microsecond=0)+timedelta(hours=1)) if hourly else until
    buckets = {}
    point = first
    while point < last_bucket:
        buckets[point.strftime('%Y-%m-%dT%H:00:00') if hourly else point.date().isoformat()] = empty()
        point += step
    totals, previous, modules, monthly = empty(), empty(), {}, empty()
    month_start = current.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    with usage_meter.connection() as db:
        rows = db.execute('SELECT * FROM usage_hourly WHERE school=? AND hour>=? AND hour<?',
                          (target, previous_start.isoformat()[:19], until.isoformat()[:19])).fetchall()
        month_rows = db.execute('SELECT * FROM usage_hourly WHERE school=? AND hour>=? AND hour<?',
                               (target, month_start.isoformat()[:19], (current.replace(minute=0, second=0, microsecond=0)+timedelta(hours=1)).isoformat()[:19])).fetchall()
        plan = db.execute('SELECT * FROM usage_plans WHERE school=?', (target,)).fetchone()
        bounds = db.execute('SELECT MIN(hour) first,MAX(hour) last FROM usage_hourly WHERE school=?', (target,)).fetchone()
        coverage = db.execute("SELECT value FROM usage_meta WHERE key='started_at'").fetchone()[0]
    for row in rows:
        if row['hour'] < first.isoformat()[:19]: add(previous, row); continue
        add(totals, row)
        add(modules.setdefault(row['module'], empty()), row)
        key = row['hour'] if hourly else row['hour'][:10]
        if key in buckets: add(buckets[key], row)
    for row in month_rows: add(monthly, row)
    # Aggregate counts only. No student, grade, attendance or fee-transaction records leave a tenant.
    from PlatformOnboarding import aggregate_usage
    current_totals, previous_totals = measured(totals), measured(previous)
    from school_billing import resolve_plan, charges
    resources = aggregate_usage(tenant)
    current_plan = resolve_plan(resources['students'], dict(plan) if plan else None)
    configured_plan = {k: current_plan[k] for k in ('pack', 'quota')}
    return dict(school=identity(tenant), start=first.date().isoformat(), end=(until-timedelta(days=1)).date().isoformat(),
                previous_start=previous_start.date().isoformat(), previous_end=(first-timedelta(days=1)).date().isoformat(),
                timezone='UTC', updated_at=current.isoformat(), granularity='hourly' if hourly else 'daily',
                metering_started_at=coverage, first_observed_at=bounds['first'], last_observed_at=bounds['last'],
                totals=current_totals, previous=previous_totals, comparison=changes(current_totals, previous_totals),
                series=[dict(at=key, **measured(value)) for key, value in buckets.items()],
                modules=sorted([dict(module=key, **measured(value)) for key, value in modules.items()], key=lambda item: -item['requests']),
                resources=resources, monthly=dict(start=month_start.date().isoformat(), **measured(monthly)),
                billing=charges(current_plan, monthly['requests']),
                usage_plan=configured_plan,
                unavailable=['CPU utilization', 'Memory utilization', 'Storage usage', 'Uptime', 'Unique visitors', 'Latency percentiles'],
                definitions='All school-attributed backend API requests count toward monthly usage, including successful requests, errors, usage checks and OPTIONS. Frontend/static/CDN traffic and platform calls with no school identity are excluded. Earlier excluded requests cannot be backfilled. Errors are HTTP 5xx; client rejections are HTTP 4xx; successful requests are HTTP 2xx/3xx (the legacy billable metric records successful responses only, not the billing basis). Average duration is server processing time weighted by request count, not a browser load time or percentile. Slow requests exceed 1,000 ms. Last activity is the last measured UTC hour, not a health check. Resource counts, plan and monthly request usage are current snapshots, independent of the selected date range. Empty periods have zero recorded requests and unavailable duration/rates.')
