"""Resolve WebSocket tenants too: HTTP middleware does not run for sockets."""
from starlette.requests import HTTPConnection
from urllib.parse import urlsplit
import os
from starlette.concurrency import run_in_threadpool
from request_context import set_request_context, clear_request_context
from shared_tenant_host import is_shared_tenant_host, tenant_for_session
from play_review_scope import play_review_scope
from tenant_config import is_multi_tenant_mode, resolve_tenant_from_host, TenantResolutionError


class WebSocketTenantContext:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'websocket':
            return await self.app(scope, receive, send)
        connection = HTTPConnection(scope)
        origin = connection.headers.get('origin', '')
        allowed_origins = {item.strip() for item in os.getenv('ERP_CORS_ORIGINS', '').split(',') if item.strip()}
        if origin and origin not in allowed_origins:
            parsed = urlsplit(origin)
            if parsed.scheme not in {'http', 'https'} or parsed.netloc.lower() != connection.headers.get('host', '').lower():
                await send({'type': 'websocket.close', 'code': 4403})
                return
        tenant_id = ''
        school_id = ''
        if is_multi_tenant_mode():
            try:
                host = connection.headers.get('host', '')
                if is_shared_tenant_host(host):
                    from AuthRouter import peek_auth_claims

                    claims = peek_auth_claims(connection.cookies.get('erp_token', ''))
                    tenant = await run_in_threadpool(tenant_for_session, host, claims)
                    if not tenant:
                        await send({'type': 'websocket.close', 'code': 4401})
                        return
                else:
                    tenant = await run_in_threadpool(resolve_tenant_from_host, host)
                tenant_id = tenant.tenant_id
                scope.setdefault('state', {})['tenant'] = tenant
            except TenantResolutionError:
                await send({'type': 'websocket.close', 'code': 4404})
                return
        else:
            from AuthRouter import peek_auth_claims

            claims = peek_auth_claims(connection.cookies.get('erp_token', ''))
            candidate = str((claims or {}).get('school_id') or '')
            review_scope = play_review_scope(candidate)
            if review_scope:
                if scope['path'] not in {'/api/sms-bridge/ws/admin', '/api/sms-bridge/ws/mobile'}:
                    await send({'type': 'websocket.close', 'code': 4403})
                    return
                tenant_id = review_scope
                school_id = candidate
        set_request_context(
            request_ip=connection.client.host if connection.client else '',
            school_id=school_id,
            tenant_id=tenant_id,
        )
        try:
            await self.app(scope, receive, send)
        finally:
            clear_request_context()
