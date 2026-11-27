import io
import os
import unittest
import zipfile
import re
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault('ERP_AUTH_SECRET', 'security-regressions-only')

from fastapi import HTTPException, UploadFile
from defusedxml.common import DefusedXmlException
from AddStudent import _parse_xlsx_rows, preview_import, _column_ref_to_index
from request_context import set_request_context, clear_request_context
from security import verify_password
import SmsBridgeRouter as sms


class ImportSecurityTests(unittest.IsolatedAsyncioTestCase):
    def test_oversized_cell_column_cannot_allocate_unbounded_rows(self):
        self.assertEqual(_column_ref_to_index('XFD1'), 16383)
        with self.assertRaises(HTTPException):
            _column_ref_to_index('ZZZZZZZZZZ1')

    def workbook(self, entries):
        data = io.BytesIO()
        with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as archive:
            for name, value in entries.items():
                archive.writestr(name, value)
        return data.getvalue()

    def test_xml_entities_cannot_expand(self):
        payload = self.workbook({'xl/sharedStrings.xml': '<!DOCTYPE x [<!ENTITY a "secret">]><x>&a;</x>'})
        with self.assertRaises(DefusedXmlException):
            _parse_xlsx_rows(payload)

    def test_zip_bomb_rejected_before_xml_parsing(self):
        payload = self.workbook({'large': b'0' * (32 * 1024 * 1024 + 1)})
        with self.assertRaises(HTTPException) as error:
            _parse_xlsx_rows(payload)
        self.assertEqual(error.exception.status_code, 413)

    async def test_upload_size_is_bounded(self):
        upload = UploadFile(filename='test.xlsx', file=io.BytesIO(b'0' * (8 * 1024 * 1024 + 1)))
        with self.assertRaises(HTTPException) as error:
            await preview_import(upload)
        self.assertEqual(error.exception.status_code, 413)

    def test_legacy_unicode_passwords_do_not_crash(self):
        self.assertTrue(verify_password('విద్య', 'విద్య'))
        self.assertFalse(verify_password('wrong', 'విద్య'))


class SmsSecurityTests(unittest.IsolatedAsyncioTestCase):
    def tearDown(self):
        clear_request_context()

    async def test_mobile_without_credentials_never_connects(self):
        ws = MagicMock(headers={})
        ws.close = AsyncMock()
        with patch.object(sms.database, 'get_db_connection') as connect:
            await sms.mobile_ws(ws, device_key='', device_name='phone', platform='android', app_version='', pairing_code='')
        ws.close.assert_awaited_once_with(code=4401)
        connect.assert_not_called()

    async def test_unknown_or_invalid_pairing_cannot_connect(self):
        for device in [None, {'pairing_code': 'EXPECTED'}]:
            ws = MagicMock(headers={})
            ws.close = AsyncMock()
            conn = MagicMock()
            conn.cursor.return_value.fetchone.return_value = device
            with patch.object(sms.database, 'get_db_connection', return_value=conn), patch.object(sms.bridge_manager, 'connect_mobile', new_callable=AsyncMock) as connect:
                await sms.mobile_ws(ws, device_key='device', device_name='', platform='android', app_version='', pairing_code='wrong')
            ws.close.assert_awaited_once_with(code=4401)
            connect.assert_not_called()
            conn.close.assert_called_once()

    async def test_admin_events_are_tenant_scoped(self):
        manager = sms.SmsBridgeManager()
        first, second = AsyncMock(), AsyncMock()
        set_request_context(tenant_id='a')
        await manager.connect_admin(first)
        set_request_context(tenant_id='b')
        await manager.connect_admin(second)
        await manager.broadcast_admin({'private': 'b'})
        first.send_json.assert_not_awaited()
        second.send_json.assert_awaited_once_with({'private': 'b'})

    async def test_live_mobile_requires_the_device_owners_admin_session(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = {'pairing_code': None, 'created_by': 7}
        for account in (None, {'id': 7, 'role': 'cashier'}, {'id': 8, 'role': 'admin'}):
            ws = MagicMock(headers={}, cookies={'erp_token': 'existing-session'})
            ws.close = AsyncMock()
            with patch.object(sms.database, 'get_db_connection', return_value=conn), \
                 patch.object(sms, 'verify_session', return_value=account), \
                 patch.object(sms.bridge_manager, 'connect_mobile', new_callable=AsyncMock) as connect:
                await sms.mobile_ws(ws, device_key='phone', device_name='', platform='android',
                                    app_version='', pairing_code='', live_send='1')
            ws.close.assert_awaited_once_with(code=4401)
            connect.assert_not_awaited()

    async def test_live_sender_is_scoped_to_its_school_and_socket(self):
        manager = sms.SmsBridgeManager()
        phone = AsyncMock(query_params={'live_send': '1'})
        set_request_context(tenant_id='school-a')
        await manager.connect_mobile('phone', phone)
        self.assertTrue(manager.is_live_sender('phone'))
        set_request_context(tenant_id='school-b')
        self.assertFalse(manager.is_live_sender('phone'))
        set_request_context(tenant_id='school-a')
        manager.disconnect_mobile('phone', phone)
        self.assertFalse(manager.is_live_sender('phone'))

    async def test_live_mobile_connects_with_existing_session_and_disconnects_on_expiry(self):
        ws = MagicMock(headers={}, cookies={'erp_token': 'existing-session'}, query_params={'live_send': '1'})
        ws.accept = AsyncMock()
        ws.send_json = AsyncMock()
        ws.close = AsyncMock()
        ws.receive_json = AsyncMock(return_value={'type': 'heartbeat'})
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = {'pairing_code': None, 'created_by': 7}
        with patch.object(sms.database, 'get_db_connection', return_value=conn), \
             patch.object(sms, 'verify_session', side_effect=[{'id': 7, 'role': 'admin'}, None]), \
             patch.object(sms, '_touch_device'), patch.object(sms, '_dispatch_pending_messages', new_callable=AsyncMock):
            await sms.mobile_ws(ws, device_key='phone', device_name='', platform='android',
                                app_version='', pairing_code='', live_send='1')
        ws.accept.assert_awaited_once()
        self.assertEqual(ws.send_json.await_args.args[0]['type'], 'mobile_connected')
        ws.close.assert_awaited_once_with(code=4401)
        self.assertFalse(sms.bridge_manager.is_live_sender('phone'))

    async def test_identical_device_keys_are_isolated(self):
        manager = sms.SmsBridgeManager()
        first, second = AsyncMock(), AsyncMock()
        set_request_context(tenant_id='a')
        await manager.connect_mobile('same', first)
        set_request_context(tenant_id='b')
        self.assertFalse(manager.is_device_online('same'))
        await manager.connect_mobile('same', second)
        await manager.send_to_device('same', {'private': 'b'})
        first.close.assert_not_awaited()
        first.send_json.assert_not_awaited()
        second.send_json.assert_awaited_once_with({'private': 'b'})
        await manager.force_disconnect_mobile('same')
        set_request_context(tenant_id='a')
        self.assertTrue(manager.is_device_online('same'))


class ApiAuthenticationSweep(unittest.IsolatedAsyncioTestCase):
    async def test_every_cookie_protected_route_denies_anonymous_access(self):
        from main import app
        from AuthRouter import get_current_user, get_current_parent
        from DriveDocumentsRouter import document_user
        from test_audit_fixes import request_app
        from fastapi.routing import APIRoute

        def protected(dependency):
            return dependency.call in {get_current_user, get_current_parent, document_user} or any(protected(child) for child in dependency.dependencies)

        checked = 0
        with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'false'}), patch('database.get_db_connection', side_effect=AssertionError('Anonymous request reached database')):
            for route in app.routes:
                if not isinstance(route, APIRoute) or not protected(route.dependant):
                    continue
                path = re.sub(r'\{[^}]+\}', '1', route.path)
                for method in route.methods:
                    with self.subTest(method=method, path=route.path):
                        self.assertEqual(await request_app(method, path), 401)
                    checked += 1
        self.assertGreater(checked, 100)
        print(f'Anonymous authentication sweep: {checked} route/method combinations checked')

    async def test_company_routes_reject_missing_secret(self):
        # Login and idempotent logout are public session lifecycle endpoints.
        from main import app
        from fastapi.routing import APIRoute
        from test_audit_fixes import request_app
        checked = 0
        with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'false'}):
            for route in app.routes:
                if not isinstance(route, APIRoute) or not route.path.startswith('/api/company-admin/') or route.path.endswith(('/login', '/logout')):
                    continue
                # Validating body models may return 422 before endpoint auth;
                # body-free endpoints must reject credentials immediately.
                if route.dependant.body_params or any(field.field_info.is_required() for field in route.dependant.query_params):
                    continue
                for method in route.methods:
                    with self.subTest(method=method, path=route.path):
                        self.assertEqual(await request_app(method, re.sub(r'\{[^}]+\}', '1', route.path)), 401)
                    checked += 1
        self.assertGreater(checked, 20)

    async def test_remote_setup_operations_need_maintenance_key(self):
        import httpx
        from main import app
        with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'false'}):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, client=('203.0.113.10', 1234)), base_url='http://localhost') as client:
                for path in ['/validate', '/install', '/reinstall', '/diagnostics', '/diagnostics/log']:
                    response = await client.request('GET' if 'diagnostics' in path else 'POST', '/api/setup' + path, json={'db_name': 'qa_security', 'db_user': 'qa_security'})
                    self.assertEqual(response.status_code, 403, response.text)


class WebSocketMiddlewareTests(unittest.IsolatedAsyncioTestCase):
    async def test_unknown_host_is_rejected_before_handler(self):
        from websocket_security import WebSocketTenantContext
        from tenant_config import TenantResolutionError
        target, send = AsyncMock(), AsyncMock()
        middleware = WebSocketTenantContext(target)
        scope = {'type': 'websocket', 'headers': [(b'host', b'unknown.example')], 'client': ('127.0.0.1', 1)}
        with patch('websocket_security.is_multi_tenant_mode', return_value=True), patch('websocket_security.resolve_tenant_from_host', side_effect=TenantResolutionError('unknown')):
            await middleware(scope, AsyncMock(), send)
        target.assert_not_awaited()
        send.assert_awaited_once_with({'type': 'websocket.close', 'code': 4404})

    async def test_cross_origin_socket_is_rejected(self):
        from websocket_security import WebSocketTenantContext
        target, send = AsyncMock(), AsyncMock()
        scope = {'type': 'websocket', 'headers': [(b'host', b'school.example'), (b'origin', b'https://attacker.example')]}
        with patch.dict(os.environ, {'ERP_CORS_ORIGINS': ''}):
            await WebSocketTenantContext(target)(scope, AsyncMock(), send)
        target.assert_not_awaited()
        send.assert_awaited_once_with({'type': 'websocket.close', 'code': 4403})

    async def test_tenant_context_is_set_and_cleared(self):
        from websocket_security import WebSocketTenantContext
        from request_context import get_tenant_id
        from types import SimpleNamespace
        observed = []
        async def handler(scope, receive, send):
            observed.append(get_tenant_id())
        scope = {'type': 'websocket', 'headers': [(b'host', b'school.example')], 'client': ('127.0.0.1', 1)}
        with patch('websocket_security.is_multi_tenant_mode', return_value=True), patch('websocket_security.resolve_tenant_from_host', return_value=SimpleNamespace(tenant_id='school-a')):
            await WebSocketTenantContext(handler)(scope, AsyncMock(), AsyncMock())
        self.assertEqual(observed, ['school-a'])
        self.assertEqual(get_tenant_id(), '')
