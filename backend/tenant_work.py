"""Cross-process per-school request rate, concurrency and background-job leases."""
import os
import math
import secrets
import threading
from contextlib import contextmanager

import anyio
from fastapi import HTTPException
from starlette.responses import JSONResponse

from company_store import session

TTL = 120


def acquire(tenant_id, kind='request'):
    token = secrets.token_hex(24)
    limit = int(os.getenv('ERP_SCHOOL_REQUEST_CONCURRENCY' if kind == 'request' else 'ERP_SCHOOL_JOB_CONCURRENCY', '12' if kind == 'request' else '1'))
    rate = int(os.getenv('ERP_SCHOOL_REQUESTS_PER_MINUTE', '600'))
    with session() as db:
        cur = db.conn.cursor(buffered=True)
        try:
            cur.execute('SELECT UNIX_TIMESTAMP()'); now = float(cur.fetchone()[0]); window = int(now // 60)
            # Take an exclusive lock immediately. INSERT IGNORE takes a shared
            # duplicate-key lock which concurrent requests then try to upgrade,
            # deadlocking before SELECT FOR UPDATE can serialize the counter.
            cur.execute('INSERT INTO company_limit_state VALUES(%s,%s,0) ON DUPLICATE KEY UPDATE tenant_id=VALUES(tenant_id)', (tenant_id, window))
            cur.execute('SELECT rate_window,requests FROM company_limit_state WHERE tenant_id=%s FOR UPDATE', (tenant_id,))
            previous, requests = cur.fetchone()
            requests = requests if previous == window else 0
            cur.execute('DELETE FROM company_work_leases WHERE tenant_id=%s AND expires<=%s', (tenant_id, now))
            cur.execute('SELECT COUNT(*) FROM company_work_leases WHERE tenant_id=%s AND kind=%s', (tenant_id, kind))
            active = cur.fetchone()[0]
            if kind == 'request' and requests >= rate:
                raise HTTPException(429, 'School request rate limit reached; retry later', headers={
                    'Retry-After': str(max(1, math.ceil((window + 1) * 60 - now))),
                    'X-School-Limit': 'rate',
                })
            if active >= limit:
                raise HTTPException(429, 'School workload limit reached; retry later', headers={
                    'Retry-After': '1', 'X-School-Limit': 'concurrency',
                })
            cur.execute('INSERT INTO company_work_leases VALUES(%s,%s,%s,%s)', (token, tenant_id, kind, now + TTL))
            if kind == 'request':
                cur.execute('UPDATE company_limit_state SET rate_window=%s,requests=%s WHERE tenant_id=%s', (window, requests + 1, tenant_id))
        finally:
            cur.close()
    return token


def renew(token):
    with session() as db:
        cur = db.conn.cursor()
        try:
            cur.execute('UPDATE company_work_leases SET expires=UNIX_TIMESTAMP()+%s WHERE token=%s', (TTL, token))
            if cur.rowcount != 1:
                raise RuntimeError('Work lease was lost')
        finally:
            cur.close()


def release(token):
    with session() as db:
        cur = db.conn.cursor()
        try:
            cur.execute('DELETE FROM company_work_leases WHERE token=%s', (token,))
        finally:
            cur.close()


@contextmanager
def school_job(tenant_id):
    import company_store
    if not company_store.enabled():
        yield  # Explicit offline/test store has no distributed workers.
        return
    token = acquire(tenant_id, 'job')
    stop = threading.Event()
    errors = []

    def heartbeat():
        while not stop.wait(TTL / 3):
            try:
                renew(token)
            except Exception as exc:
                errors.append(exc)
                return

    worker = threading.Thread(target=heartbeat, daemon=True)
    worker.start()
    try:
        yield
        if errors:
            raise RuntimeError('Background job lease renewal failed') from errors[0]
    finally:
        stop.set(); worker.join(timeout=6)
        release(token)


async def acquire_request(tenant_id):
    # Wait outside the transaction and worker thread so completed requests can
    # release their slots. Never retry a full minute's rate budget here.
    deadline = anyio.current_time() + max(0, float(os.getenv('ERP_SCHOOL_REQUEST_WAIT_SECONDS', '5')))
    while True:
        try:
            return await anyio.to_thread.run_sync(acquire, tenant_id)
        except HTTPException as exc:
            remaining = deadline - anyio.current_time()
            if (exc.status_code != 429 or
                    (exc.headers or {}).get('X-School-Limit') != 'concurrency' or remaining <= 0):
                raise
            await anyio.sleep(min(0.1, remaining))


class SchoolWorkloadLimits:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        import company_store
        if not company_store.enabled():
            return await self.app(scope, receive, send)
        from tenant_config import is_multi_tenant_mode, resolve_tenant_from_host, TenantResolutionError
        path = scope.get('path', '')
        if scope['type'] != 'http' or not is_multi_tenant_mode() or not path.startswith('/api/') or path.startswith(('/api/company-admin/', '/api/public/')):
            return await self.app(scope, receive, send)
        host = dict(scope.get('headers', [])).get(b'host', b'').decode()
        try:
            tenant = await anyio.to_thread.run_sync(resolve_tenant_from_host, host)
        except TenantResolutionError:
            return await self.app(scope, receive, send)
        try:
            token = await acquire_request(tenant.tenant_id)
        except HTTPException as exc:
            return await JSONResponse({'detail': exc.detail}, status_code=exc.status_code, headers=exc.headers)(scope, receive, send)

        async def heartbeat():
            while True:
                await anyio.sleep(TTL / 3)
                await anyio.to_thread.run_sync(renew, token)

        try:
            async with anyio.create_task_group() as group:
                group.start_soon(heartbeat)
                try:
                    await self.app(scope, receive, send)
                finally:
                    group.cancel_scope.cancel()
        finally:
            with anyio.CancelScope(shield=True):
                await anyio.to_thread.run_sync(release, token)
