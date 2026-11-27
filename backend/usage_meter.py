"""Tenant usage aggregates. No request bodies, query strings or identities are stored."""
import logging
import os
import sqlite3
import time
from contextlib import closing
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

import anyio
from school_billing import student_count, resolve_plan, charges

DB_PATH = Path(os.getenv('ERP_USAGE_DB', Path(__file__).with_name('usage.sqlite3')))


@contextmanager
def connection():
    import company_store
    if company_store.enabled():
        with company_store.session() as db:
            db.execute("INSERT OR IGNORE INTO usage_meta VALUES ('all_requests_started_at', ?)", (datetime.now(timezone.utc).isoformat(),))
            yield db
        return
    with closing(sqlite3.connect(DB_PATH, timeout=10)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA journal_mode=WAL')
        db.executescript('''
        CREATE TABLE IF NOT EXISTS usage_hourly (
          school TEXT NOT NULL, hour TEXT NOT NULL, module TEXT NOT NULL,
          requests INTEGER NOT NULL DEFAULT 0, billable INTEGER NOT NULL DEFAULT 0,
          errors INTEGER NOT NULL DEFAULT 0, rejected INTEGER NOT NULL DEFAULT 0,
          duration_ms REAL NOT NULL DEFAULT 0, inbound INTEGER NOT NULL DEFAULT 0,
          outbound INTEGER NOT NULL DEFAULT 0, slow INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY(school,hour,module));
        CREATE INDEX IF NOT EXISTS usage_hourly_time_school ON usage_hourly(hour,school);
        CREATE TABLE IF NOT EXISTS usage_plans (
          school TEXT PRIMARY KEY, pack TEXT NOT NULL, quota INTEGER,
          base_price REAL, per_thousand REAL, updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS usage_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        ''')
        db.execute("INSERT OR IGNORE INTO usage_meta VALUES ('started_at', ?)", (datetime.now(timezone.utc).isoformat(),))
        db.execute("INSERT OR IGNORE INTO usage_meta VALUES ('all_requests_started_at', ?)", (datetime.now(timezone.utc).isoformat(),))
        yield db


def record(school, module, status, duration, inbound, outbound, at=None):
    hour = (at or datetime.now(timezone.utc)).strftime('%Y-%m-%dT%H:00:00')
    with connection() as db:
        db.execute('''INSERT INTO usage_hourly VALUES (?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(school,hour,module) DO UPDATE SET
          requests=requests+1, billable=billable+excluded.billable,
          errors=errors+excluded.errors, rejected=rejected+excluded.rejected,
          duration_ms=duration_ms+excluded.duration_ms, inbound=inbound+excluded.inbound,
          outbound=outbound+excluded.outbound, slow=slow+excluded.slow''',
          (school, hour, module, 1, int(200 <= status < 400), int(status >= 500),
           int(400 <= status < 500), duration, inbound, outbound, int(duration > 1000)))


class UsageMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        path = scope.get('path', '')
        if scope['type'] != 'http' or not (path == '/api' or path.startswith('/api/')):
            return await self.app(scope, receive, send)
        inbound = outbound = 0
        status = 500
        started = time.perf_counter()

        async def measured_receive():
            nonlocal inbound
            message = await receive()
            inbound += len(message.get('body', b''))
            return message

        async def measured_send(message):
            nonlocal outbound, status
            if message['type'] == 'http.response.start':
                status = message['status']
            elif message['type'] == 'http.response.body':
                outbound += len(message.get('body', b''))
            await send(message)

        try:
            await self.app(scope, measured_receive, measured_send)
        except Exception:
            status = 500
            raise
        finally:
            school = scope.get('state', {}).get('usage_school')
            if school:
                # Use a fixed module label, never an ID-bearing URL or query string.
                route = scope.get('route')
                template = getattr(route, 'path', '/api/other')
                module = template.split('/')[2] if len(template.split('/')) > 2 else 'other'
                try:
                    # Client disconnects/cancellation must not drop completed request usage.
                    with anyio.CancelScope(shield=True):
                        await anyio.to_thread.run_sync(record, school, module, status,
                            (time.perf_counter() - started) * 1000, inbound, outbound)
                except Exception:
                    logging.getLogger(__name__).exception('Usage metering failed')


def report(school, period='daily', now=None):
    now = now or datetime.now(timezone.utc)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == 'daily':
        starts = [today - timedelta(days=i) for i in range(29, -1, -1)]
        end = today + timedelta(days=1)
    elif period == 'weekly':
        monday = today - timedelta(days=today.weekday())
        starts = [monday - timedelta(weeks=i) for i in range(11, -1, -1)]
        end = monday + timedelta(weeks=1)
    else:
        month_index = today.year * 12 + today.month - 1
        starts = [datetime(v // 12, v % 12 + 1, 1, tzinfo=timezone.utc) for v in range(month_index - 11, month_index + 1)]
        v = month_index + 1
        end = datetime(v // 12, v % 12 + 1, 1, tzinfo=timezone.utc)
    keys = ['requests', 'billable', 'errors', 'rejected', 'duration_ms', 'inbound', 'outbound', 'slow']
    def empty():
        return dict.fromkeys(keys, 0)
    buckets = [dict(start=s.date().isoformat(), **empty()) for s in starts]
    totals, month, modules = empty(), empty(), {}
    with connection() as db:
        plan_row = db.execute('SELECT * FROM usage_plans WHERE school=?', (school,)).fetchone()
        rows = db.execute('SELECT * FROM usage_hourly WHERE school=? AND hour>=? AND hour<?',
            (school, min(starts[0], today.replace(day=1)).isoformat()[:19], end.isoformat()[:19])).fetchall()
        started_at = db.execute("SELECT value FROM usage_meta WHERE key='started_at'").fetchone()[0]
        all_requests_started_at = db.execute("SELECT value FROM usage_meta WHERE key='all_requests_started_at'").fetchone()[0]
    for row in rows:
        at = datetime.fromisoformat(row['hour']).replace(tzinfo=timezone.utc)
        if at >= today.replace(day=1):
            for k in keys:
                month[k] += row[k]
        if at < starts[0]:
            continue
        index = max(i for i, start in enumerate(starts) if at >= start)
        module = modules.setdefault(row['module'], dict(module=row['module'], **empty()))
        for k in keys:
            buckets[index][k] += row[k]
            totals[k] += row[k]
            module[k] += row[k]
    plan = resolve_plan(student_count(school), dict(plan_row) if plan_row else None)
    billing = charges(plan, month['requests'])
    billing.update(period_start=today.replace(day=1).date().isoformat(),
                   resets_at=(today.replace(day=28) + timedelta(days=4)).replace(day=1).isoformat(),
                   basis='current_student_count_and_month_to_date_requests')
    return dict(school=school, period=period, timezone='UTC', updated_at=now.isoformat(),
        started_at=started_at, all_requests_started_at=all_requests_started_at,
        totals=totals, monthly=month, series=buckets,
        modules=sorted(modules.values(), key=lambda m: -m['requests']), plan=plan,
        billing=billing, overage=billing['extra_requests'],
        free_requests_remaining=billing['free_requests_remaining'],
        estimated_monthly_inr=billing['estimated_monthly_inr'])
