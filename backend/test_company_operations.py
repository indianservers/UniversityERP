import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

os.environ.setdefault('ERP_AUTH_SECRET', 'company-operations-tests-only')
from fastapi import FastAPI
from fastapi.testclient import TestClient
import company_access as access
import CoreAdminRouter as company
import CompanyOperationsRouter as operations
import CollegeSignupRouter as signup
import tenant_config as tenants
import usage_meter


class CompanyOperationsTests(unittest.TestCase):
    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.registry = root / 'tenants.json'
        self.registry.write_text(json.dumps({'tenants': [dict(tenant_id='school_a', school_code='A', branch_code='MAIN',
            display_name='School A', database_name='school_a', hostnames=['a.example.com'], status='active',
            settings={'subscription': 'trial', 'trial_expires_at': (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()})]}))
        patches = [patch.object(access, 'DB_PATH', root / 'access.db'), patch.object(signup, 'APPLICATION_DB', root / 'signup.db'),
            patch.object(usage_meter, 'DB_PATH', root / 'usage.db'), patch.object(company, 'TENANT_REGISTRY_PATH', self.registry),
            patch.object(tenants, 'TENANT_REGISTRY_PATH', self.registry), patch.object(company, 'COMPANY_ADMIN_PASSWORD', 'owner-test-secret')]
        for p in patches:
            p.start(); self.addCleanup(p.stop)
        count_patch = patch.object(operations, 'student_count', return_value=0)
        count_patch.start(); self.addCleanup(count_patch.stop)
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(tenants.clear_tenant_registry_cache)
        tenants.clear_tenant_registry_cache()
        app = FastAPI()
        app.include_router(company.router)
        app.include_router(operations.router)
        app.include_router(signup.router)
        import PlatformOnboarding
        app.include_router(PlatformOnboarding.public)
        app.add_middleware(access.CompanySessionContext)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def login(self):
        response = self.client.post('/api/company-admin/login', json={'email': access.OWNER_EMAIL, 'password': 'owner-test-secret'})
        self.assertEqual(response.status_code, 200)
        return response

    def change(self, action, **extra):
        return self.client.post('/api/company-admin/operations/schools/school_a/subscription',
            json=dict(action=action, reason='Verified by company owner', **extra))

    def test_default_owner_cookie_logout_and_no_email_only_access(self):
        self.assertEqual(self.client.get('/api/company-admin/operations').status_code, 401)
        self.assertEqual(self.client.post('/api/company-admin/login', json={'email': access.OWNER_EMAIL, 'password': ''}).status_code, 401)
        self.assertEqual(self.client.post('/api/company-admin/login', json={'email': 'other@example.com', 'password': 'owner-test-secret'}).status_code, 401)
        response = self.login()
        cookie = response.headers['set-cookie']
        self.assertIn('HttpOnly', cookie)
        self.assertIn('SameSite=strict', cookie)
        self.assertEqual(self.client.get('/api/company-admin/session').json()['email'], 'saisatish@indianservers.com')
        token = self.client.cookies.get(access.COOKIE)
        self.assertEqual(self.client.get('/api/company-admin/college-signups').status_code, 200)
        self.assertEqual(self.client.get('/api/company-admin/session', headers={'Origin': 'https://school.example.com'}).status_code, 403)
        self.assertEqual(self.client.post('/api/company-admin/logout').status_code, 200)
        self.assertEqual(self.client.get('/api/company-admin/session', headers={'cookie': f'{access.COOKIE}={token}'}).status_code, 401)


    def test_waiting_for_activation_is_not_an_expired_trial(self):
        payload = json.loads(self.registry.read_text())
        payload['tenants'][0]['settings']['activation_pending'] = True
        self.registry.write_text(json.dumps(payload))
        tenants.clear_tenant_registry_cache()
        self.login()
        overview = self.client.get('/api/company-admin/operations').json()
        self.assertEqual(overview['schools'][0]['status'], 'awaiting_activation')
        self.assertEqual(overview['summary']['expired'], 0)
        self.assertFalse(overview['schools'][0]['access_enabled'])
        self.assertEqual(self.change('pause').status_code, 200)
        resumed = self.change('resume').json()
        self.assertEqual(resumed['status'], 'awaiting_activation')
        self.assertFalse(resumed['access_enabled'])

    def test_delegated_owner_session_keeps_its_own_identity(self):
        self.login()
        from security import hash_password
        email = 'delegated-owner@example.test'
        with access.store() as db:
            db.execute('INSERT INTO platform_staff VALUES (?,?,?,?)',
                       (email, hash_password('local-delegated-owner'), 'owner', 1))
        response = self.client.post('/api/company-admin/login', json=dict(email=email, password='local-delegated-owner'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/api/company-admin/session').json(), dict(email=email, role='owner'))
        self.assertEqual(self.client.get('/api/company-admin/operations').json()['owner_email'], email)

    def test_missing_school_credentials_are_reported_as_unreachable_without_privileged_fallback(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        tenant = SimpleNamespace(tenant_id='missing', mysql_config=Mock(side_effect=RuntimeError('Missing school credentials')))
        with patch.object(company.database, '_pooled_connection') as connect:
            health = company._tenant_health_from_config(tenant)
        self.assertFalse(health['reachable'])
        self.assertIn('Missing school credentials', health['error'])
        connect.assert_not_called()

    def test_pause_resume_preserves_data_and_enforces_tenant_routing(self):
        self.login()
        self.assertEqual(tenants.resolve_tenant_from_host('a.example.com').tenant_id, 'school_a')
        response = self.change('pause')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()['access_enabled'])
        with self.assertRaises(tenants.TenantResolutionError):
            tenants.resolve_tenant_from_host('a.example.com')
        self.assertEqual(self.change('pause').status_code, 409)
        self.assertTrue(self.change('resume').json()['access_enabled'])
        self.assertEqual(tenants.get_tenant_by_id('school_a').database_name, 'school_a')
        history = self.client.get('/api/company-admin/operations').json()['history']
        self.assertEqual(len(history), 2)
        self.assertEqual(history[0]['actor'], access.OWNER_EMAIL)

    def test_resume_does_not_bypass_expiry_and_extending_keeps_pause(self):
        self.login()
        data = json.loads(self.registry.read_text())
        data['tenants'][0]['settings']['trial_expires_at'] = (datetime.now(timezone.utc) - timedelta(days=3)).isoformat()
        company._write_tenant_registry_payload(data)
        self.change('pause')
        self.assertEqual(self.change('resume').json()['status'], 'expired')
        self.change('pause')
        extended = self.change('extend_trial', trial_days=7)
        self.assertEqual(extended.status_code, 200)
        self.assertFalse(extended.json()['access_enabled'])
        self.assertTrue(self.change('resume').json()['access_enabled'])

    def test_ongoing_activation_preserves_pause_and_registry_disable(self):
        self.login()
        self.change('pause')
        self.assertFalse(self.change('activate').json()['access_enabled'])
        self.assertEqual(tenants.get_tenant_by_id('school_a').settings['subscription'], 'active')
        self.assertEqual(self.change('extend_trial').status_code, 409)
        self.assertTrue(self.change('resume').json()['access_enabled'])
        data = json.loads(self.registry.read_text()); data['tenants'][0]['status'] = 'inactive'
        company._write_tenant_registry_payload(data)
        self.change('pause')
        self.assertFalse(self.change('resume').json()['access_enabled'])

    def test_overview_usage_pending_applications_and_validation(self):
        self.login()
        usage_meter.record('school_a', 'fees', 200, 25, 0, 300)
        usage_meter.record('another_school', 'fees', 200, 25, 0, 900)
        response = self.client.post('/api/public/college-signups', json={**__import__('test_platform_onboarding').PAYLOAD, 'college':'New School', 'email':'p@example.com'})
        self.assertEqual(response.status_code, 202)
        result = self.client.get('/api/company-admin/operations').json()
        self.assertEqual(result['summary']['pending'], 1)
        self.assertEqual(result['schools'][0]['usage']['month'], 1)
        self.assertEqual(result['schools'][0]['usage']['outbound'], 300)
        self.assertEqual(self.client.post('/api/company-admin/operations/schools/school_a/subscription', json={'action': 'pause', 'reason': '   '}).status_code, 422)
        self.assertEqual(self.client.post('/api/company-admin/operations/schools/missing/subscription', json={'action': 'pause', 'reason': 'Owner request'}).status_code, 404)

    def test_registry_updates_seen_without_local_cache_clear(self):
        self.assertTrue(tenants.get_tenant_by_id('school_a').is_active)
        data = json.loads(self.registry.read_text())
        data['tenants'][0]['settings']['subscription_status'] = 'paused'
        self.registry.write_text(json.dumps(data))
        self.assertFalse(tenants.get_tenant_by_id('school_a').is_active)

    def test_expired_session_and_login_rate_limit(self):
        self.login()
        with access.store() as db:
            db.execute('UPDATE sessions SET expires=?', (time.time() - 1,))
        self.assertEqual(self.client.get('/api/company-admin/session').status_code, 401)
        with access.store() as db:
            db.execute('DELETE FROM login_attempts')
        for _ in range(10):
            self.assertEqual(self.client.post('/api/company-admin/login', json={'password': 'wrong'}).status_code, 401)
        self.assertEqual(self.client.post('/api/company-admin/login', json={'password': 'wrong'}).status_code, 429)

    def test_cookie_session_through_main_middleware(self):
        import main
        client = TestClient(main.app)
        try:
            response = client.post('/api/company-admin/login', json={'email': access.OWNER_EMAIL, 'password': 'owner-test-secret'})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(client.get('/api/company-admin/operations').status_code, 200)
            self.assertEqual(client.post('/api/company-admin/logout').status_code, 200)
            self.assertEqual(client.get('/api/company-admin/operations').status_code, 401)
        finally:
            client.close()


if __name__ == '__main__':
    unittest.main()
