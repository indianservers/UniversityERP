import os
import unittest
from contextlib import ExitStack
from unittest.mock import MagicMock, patch
os.environ.setdefault('ERP_AUTH_SECRET', 'ses-reset-tests-only')
from fastapi import FastAPI
from fastapi.testclient import TestClient
import AuthRouter as auth


class ParentResetEmailTests(unittest.TestCase):
    def setUp(self):
        self.stack = self.enterContext(ExitStack())
        self.conn = MagicMock()
        self.cursor = self.conn.cursor.return_value.__enter__.return_value
        self.cursor.fetchone.side_effect = [{'attempts': 0}, {'username':'parent-one', 'email':'registered@example.com'}, {'exists':1}]
        self.stack.enter_context(patch.object(auth, '_tenant_connection_for_request', return_value=(self.conn, {'school_code':'TENANT-A'})))
        self.stack.enter_context(patch.object(auth, 'is_production_safe_mode', return_value=True))
        self.stack.enter_context(patch.object(auth, 'log_backend_event'))
        self.stack.enter_context(patch.dict(os.environ, {'ERP_EMAIL_ENABLED':'true'}))
        self.send = self.stack.enter_context(patch('email_service.send_email', return_value='accepted'))
        app = FastAPI(); app.include_router(auth.router)
        self.client = self.enterContext(TestClient(app, base_url='https://untrusted-host.test'))

    def request(self):
        return self.client.post('/auth/parent/forgot-password', json={'identifier':'registered@example.com', 'school_code':'TENANT-A', 'from':'info@besterp.app'})

    def test_only_registered_recipient_canonical_url_and_committed_token(self):
        def accepted(*args, **kwargs):
            self.conn.commit.assert_called_once()
            self.assertEqual(args[0], 'registered@example.com')
            self.assertTrue(kwargs['relative_link'].startswith('/parent/ParentLogin.html?reset_token='))
            self.assertIn('school_code=TENANT-A', kwargs['relative_link'])
            return 'accepted'
        self.send.side_effect = accepted
        self.assertEqual(self.request().status_code, 200)
        statements = [c.args[0] for c in self.cursor.execute.call_args_list]
        self.assertTrue(any('INSERT INTO Parent_Password_Reset_Tokens' in q for q in statements))
        self.assertFalse(any('INSERT INTO mega_communication_queue' in q for q in statements))

    def test_rejection_returns_failure(self):
        self.send.side_effect = RuntimeError('Provider rejected')
        self.assertEqual(self.request().status_code, 500)

    def test_tenant_lookup_miss_never_sends(self):
        self.cursor.fetchone.side_effect = [{'attempts':0}, None]
        self.assertEqual(self.request().status_code, 200)
        self.send.assert_not_called()

    def test_rate_limit_prevents_provider_io(self):
        self.cursor.fetchone.side_effect = [{'attempts':5}]
        self.assertEqual(self.request().status_code, 429)
        self.send.assert_not_called()
