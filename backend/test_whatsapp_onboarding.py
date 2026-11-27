import asyncio
import hashlib
import hmac
import json
import os
import unittest
from unittest.mock import Mock, patch
from cryptography.fernet import Fernet
from fastapi import HTTPException
from starlette.requests import Request

os.environ.setdefault('ERP_AUTH_SECRET', 'test-only-school-auth-secret')
import WhatsAppOnboardingRouter as wa
from WhatsAppSecrets import encrypt, decrypt


def request(origin='https://school.example', body=b'', signature=''):
    async def receive():
        return {'type': 'http.request', 'body': body}
    return Request({'type': 'http', 'method': 'POST', 'scheme': 'https', 'path': '/',
                    'headers': [(b'host', b'school.example'), (b'origin', origin.encode()),
                                (b'x-hub-signature-256', signature.encode())]}, receive)


class OnboardingTests(unittest.TestCase):
    def setUp(self):
        self.cfg = {'APP_ID': '12345', 'APP_SECRET': 'private', 'CONFIG_ID': '54321',
                    'PUBLIC_ORIGIN': 'https://school.example', 'VERIFY_TOKEN': 'verify', 'API_VERSION': 'v26.0'}
        self.env = patch.dict(os.environ, {'ERP_WHATSAPP_TOKEN_KEY': Fernet.generate_key().decode()})
        self.env.start()
        self.conn = Mock()
        self.cursor = self.conn.cursor.return_value
        self.cursor.rowcount = 1
        self.db = patch.object(wa.database, 'get_db_connection', return_value=self.conn)
        self.db.start()
        self.school = patch.object(wa, 'get_school_id', return_value='school-1'); self.school.start()
        self.tenant = patch.object(wa, 'get_tenant_id', return_value=''); self.tenant.start()
        self.mapping = patch.object(wa.database, 'get_school_db_config', return_value={'database': 'school_1'})
        self.mapping.start()
        self.config = patch.object(wa, 'config', return_value=self.cfg); self.config.start()
        self.data = wa.Completion(state='a' * 43, code='private-code', wabaId='12345', phoneNumberId='67890')

    def tearDown(self):
        patch.stopall()

    def test_secrets_roundtrip_and_legacy_compatibility(self):
        encrypted = encrypt('secret-token')
        self.assertNotIn('secret-token', encrypted)
        self.assertEqual(decrypt(encrypted), 'secret-token')
        self.assertEqual(decrypt('legacy-token'), 'legacy-token')

    def test_cross_origin_start_is_rejected_before_database(self):
        with self.assertRaises(HTTPException) as error:
            wa.start(request('https://evil.example'), {'username': 'admin'})
        self.assertEqual(error.exception.status_code, 403)
        wa.database.get_db_connection.assert_not_called()

    def test_missing_school_mapping_never_falls_back(self):
        wa.database.get_school_db_config.return_value = None
        with self.assertRaises(HTTPException) as error:
            wa.start(request(), {'username': 'admin'})
        self.assertEqual(error.exception.status_code, 409)
        wa.database.get_db_connection.assert_not_called()

    def test_state_scope_binds_actor_school_host(self):
        original = wa.scope(request(), {'username': 'admin'})
        self.assertNotEqual(original, wa.scope(request(), {'username': 'other'}))
        with patch.object(wa, 'get_school_id', return_value='school-2'):
            self.assertNotEqual(original, wa.scope(request(), {'username': 'admin'}))

    def test_replayed_or_foreign_state_never_exchanges_code(self):
        self.cursor.rowcount = 0
        with patch.object(wa, 'graph') as graph:
            with self.assertRaises(HTTPException) as error:
                wa.complete(self.data, request(), {'username': 'admin'})
            self.assertEqual(error.exception.status_code, 409)
            graph.assert_not_called()

    def test_complete_validates_assets_encrypts_token_and_subscribes(self):
        token = 'private-token-' * 5
        with patch.object(wa, 'graph', side_effect=[{'access_token': token}, {'data': []}, {'success': True}, {'success': True}]) as graph, \
             patch.object(wa, 'validate_assets', return_value={'display_phone_number': '+919000000000'}):
            result = wa.complete(self.data, request(), {'username': 'admin'})
        self.assertTrue(result['connected'])
        saved = self.cursor.execute.call_args.args[1]
        self.assertEqual(decrypt(saved[4]), token)
        self.assertNotIn(token, str(self.cursor.execute.call_args_list))
        self.assertEqual(graph.call_args.args[2], '12345/subscribed_apps')
        self.assertLessEqual(len(graph.call_args.args[4]['override_callback_uri']), 200)
        self.assertTrue(self.conn.commit.called)

    def test_wrong_waba_membership_rejected(self):
        with patch.object(wa, 'graph', side_effect=[{'id': '67890'}, {'data': [{'id': '99999'}]}]):
            with self.assertRaises(HTTPException) as error:
                wa.validate_assets(self.cfg, 'token', '12345', '67890')
        self.assertEqual(error.exception.status_code, 403)

    def test_subscription_failure_does_not_replace_saved_connection(self):
        with patch.object(wa, 'graph', side_effect=[{'access_token': 'x' * 50}, HTTPException(502, 'provider failed')]), \
             patch.object(wa, 'validate_assets', return_value={}):
            with self.assertRaises(HTTPException):
                wa.complete(self.data, request(), {'username': 'admin'})
        self.assertFalse(any('UPDATE whatsapp_api_settings' in call.args[0] for call in self.cursor.execute.call_args_list))

    def test_invalid_webhook_signature_never_opens_database(self):
        with self.assertRaises(HTTPException) as error:
            asyncio.run(wa.webhook('route', request(body=b'{}')))
        self.assertEqual(error.exception.status_code, 403)
        wa.database.get_db_connection.assert_not_called()

    def test_webhook_ignores_other_schools_accounts(self):
        body = json.dumps({'entry': [{'id': 'foreign', 'changes': [{'value': {'metadata': {'phone_number_id': 'foreign'}, 'statuses': [{'id': 'msg', 'status': 'read'}]}}]}]}).encode()
        signature = 'sha256=' + hmac.new(b'private', body, hashlib.sha256).hexdigest()
        self.cursor.fetchone.return_value = {'business_account_id': '12345', 'sender_phone': '67890'}
        with patch.object(wa, 'callback_route', return_value={'database': 'school_1'}):
            self.assertTrue(asyncio.run(wa.webhook('route', request(body=body, signature=signature)))['received'])
        self.assertFalse(any('INSERT' in call.args[0] for call in self.cursor.execute.call_args_list))

    def test_tampered_callback_route_rejected(self):
        with self.assertRaises(HTTPException) as error:
            wa.callback_route('invalid')
        self.assertEqual(error.exception.status_code, 404)

    def test_shared_demo_sender_keeps_business_suite_subscription(self):
        cfg = dict(self.cfg, SHARED_WABA_ID='12345', SHARED_CALLBACK_URL='https://suite.example/webhook')
        with patch.object(wa, 'graph', return_value={'data': [{'whatsapp_business_api_data': {'id': '12345'}}]}) as graph:
            self.assertEqual(wa.subscribe(cfg, 'token', '12345', 'https://school.example/callback'), 'https://suite.example/webhook')
        self.assertEqual(graph.call_count, 1)
        self.assertEqual(graph.call_args.args[1], 'GET')

    def test_central_ticket_binds_return_school_and_expires(self):
        self.cfg['ONBOARDING_ORIGIN'] = 'https://school.example'
        ticket = wa.launch_ticket(self.cfg, 's' * 43, 'https://unique-school.example')
        result = wa.bootstrap(wa.Bootstrap(ticket=ticket), request())
        self.assertEqual(result['returnOrigin'], 'https://unique-school.example')
        self.assertEqual(result['state'], 's' * 43)
        wa.database.get_db_connection.assert_not_called()
        with patch.object(wa.time, 'time', return_value=wa.time.time() + 601):
            with self.assertRaises(HTTPException):
                wa.bootstrap(wa.Bootstrap(ticket=ticket), request())
        with self.assertRaises(HTTPException):
            wa.bootstrap(wa.Bootstrap(ticket=ticket[:-1] + ('0' if ticket[-1] != '0' else '1')), request())
        self.cfg['ONBOARDING_ORIGIN'] = 'https://central.example'
        with self.assertRaises(HTTPException):
            wa.bootstrap(wa.Bootstrap(ticket=ticket), request())


if __name__ == '__main__':
    unittest.main()
