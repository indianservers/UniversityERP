"""Safe-mode login must use existing directory tables without issuing DDL."""
import os
import unittest
from contextlib import ExitStack
from unittest.mock import MagicMock, patch

os.environ.setdefault('ERP_AUTH_SECRET', 'safe-mode-auth-test-only')
from fastapi import FastAPI
from fastapi.testclient import TestClient
import AuthRouter as auth
from security import hash_password


class SafeModeAuthReads(unittest.TestCase):
    def setUp(self):
        self.stack = self.enterContext(ExitStack())
        self.master, self.tenant = MagicMock(), MagicMock()
        self.directory = self.master.cursor.return_value.__enter__.return_value
        self.users = self.tenant.cursor.return_value.__enter__.return_value
        self.directory.fetchone.return_value = dict(id=1, school_code='LOCAL', school_name='Local School', db_name='local_test', db_host='127.0.0.1', db_port=3306, is_active=1)
        self.users.fetchone.return_value = dict(username='admin', role='admin', password=hash_password('test-password'), is_active=1)
        self.stack.enter_context(patch.object(auth, 'is_production_safe_mode', return_value=True))
        self.stack.enter_context(patch.object(auth, 'is_multi_tenant_mode', return_value=False))
        self.stack.enter_context(patch.object(auth, 'get_master_db_connection', return_value=self.master))
        self.stack.enter_context(patch.object(auth, 'get_db_connection', return_value=self.tenant))
        self.ddl = self.stack.enter_context(patch.object(auth, 'ensure_master_tables', side_effect=AssertionError('DDL attempted in safe mode')))
        self.stack.enter_context(patch.object(auth, 'log_backend_event'))
        self.session = self.stack.enter_context(patch.object(auth, '_create_session'))
        app = FastAPI(); app.include_router(auth.router, prefix='/api')
        self.client = self.enterContext(TestClient(app))

    def test_school_directory_lookup_skips_bootstrap(self):
        conn, school = auth._get_tenant_connection_for_school_code('LOCAL')
        self.assertIs(conn, self.tenant)
        self.assertEqual(school['school_code'], 'LOCAL')
        self.ddl.assert_not_called()
        self.assertTrue(all(call.args[0].lstrip().startswith('SELECT') for call in self.directory.execute.call_args_list))

    def test_valid_login_reads_existing_schema_and_keeps_session_flow(self):
        response = self.client.post('/api/auth/login', json=dict(username='admin', password='test-password', school_code='LOCAL'))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['role'], 'admin')
        self.ddl.assert_not_called()
        self.session.assert_called_once()
        self.assertTrue(all(call.args[0].lstrip().startswith('SELECT') for call in self.users.execute.call_args_list))

    def test_parent_sign_in_rejects_staff_credentials_before_session_creation(self):
        response = self.client.post(
            '/api/auth/parent/login',
            json=dict(username='admin', password='test-password', school_code='LOCAL'),
        )
        self.assertEqual(response.status_code, 401)
        self.session.assert_not_called()

    def test_parent_sign_in_uses_the_parent_session_flow(self):
        self.users.fetchone.return_value.update(username='5551234567', role='parent')
        response = self.client.post(
            '/api/auth/parent/login',
            json=dict(username='5551234567', password='test-password', school_code='LOCAL'),
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['role'], 'parent')
        self.session.assert_called_once()
        self.assertEqual(self.session.call_args.args[-1], 'parent')

    def test_invalid_password_still_denied(self):
        response = self.client.post('/api/auth/login', json=dict(username='admin', password='wrong-password', school_code='LOCAL'))
        self.assertEqual(response.status_code, 401)
        self.session.assert_not_called()
        self.ddl.assert_not_called()


if __name__ == '__main__':
    unittest.main()
