import tempfile
import os
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import usage_meter as meter
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.responses import StreamingResponse


class UsageTests(unittest.TestCase):
    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)
        self.directory = tempfile.TemporaryDirectory()
        self.patch = patch.object(meter, 'DB_PATH', Path(self.directory.name) / 'usage.sqlite3')
        self.patch.start()
        counts = patch.object(meter, 'student_count', return_value=0)
        counts.start(); self.addCleanup(counts.stop)
        self.now = datetime(2026, 1, 5, 12, tzinfo=timezone.utc)

    def tearDown(self):
        self.patch.stop()
        self.directory.cleanup()

    def test_tenant_isolation_billable_status_and_zero_filled_days(self):
        for status in [200, 302, 404, 500]:
            meter.record('alpha', 'fees', status, 1200, 10, 20, self.now)
        meter.record('beta', 'fees', 200, 50, 0, 5, self.now)
        result = meter.report('alpha', now=self.now)
        self.assertEqual(result['totals']['requests'], 4)
        self.assertEqual(result['totals']['billable'], 2)
        self.assertEqual(result['totals']['errors'], 1)
        self.assertEqual(result['totals']['rejected'], 1)
        self.assertEqual(result['totals']['slow'], 4)
        self.assertEqual(result['totals']['outbound'], 80)
        self.assertEqual(len(result['series']), 30)
        self.assertEqual(result['series'][-1]['requests'], 4)
        self.assertEqual(result['estimated_monthly_inr'], 0)

    def test_week_year_boundary_and_calendar_month_reset(self):
        meter.record('alpha', 'fees', 200, 50, 0, 0, datetime(2025, 12, 31, tzinfo=timezone.utc))
        meter.record('alpha', 'fees', 200, 50, 0, 0, self.now)
        result = meter.report('alpha', 'weekly', self.now)
        self.assertEqual(result['totals']['billable'], 2)
        self.assertEqual(result['monthly']['billable'], 1)
        self.assertEqual(result['series'][-2]['start'], '2025-12-29')
        months = meter.report('alpha', 'monthly', self.now)['series']
        self.assertEqual(len(months), 12)
        self.assertEqual(months[-2]['billable'], 1)
        self.assertEqual(months[-1]['billable'], 1)

    def test_overage_estimate_is_unconfigured_until_rate_set(self):
        with meter.connection() as db:
            db.execute('INSERT INTO usage_plans VALUES (?,?,?,?,?,?)', ('alpha', 'Premier', 1, 100, None, 'now'))
        for _ in range(2):
            meter.record('alpha', 'fees', 200, 10, 0, 0, self.now)
        self.assertIsNone(meter.report('alpha', now=self.now)['estimated_monthly_inr'])
        with meter.connection() as db:
            db.execute('UPDATE usage_plans SET per_thousand=20 WHERE school=?', ('alpha',))
        self.assertEqual(meter.report('alpha', now=self.now)['estimated_monthly_inr'], 100.02)

    def test_streamed_bytes_and_usage_requests_count(self):
        app = FastAPI()
        @app.middleware('http')
        async def school(request, call_next):
            request.state.usage_school = 'alpha'
            return await call_next(request)
        @app.get('/api/files/{private_id}')
        async def stream(private_id: str):
            async def chunks():
                yield b'hello'
                yield b' world'
            return StreamingResponse(chunks())
        @app.get('/api/usage')
        def usage():
            return {}
        app.add_middleware(meter.UsageMiddleware)
        with TestClient(app) as client:
            self.assertEqual(client.get('/api/files/secret-id?token=secret').content, b'hello world')
            client.get('/api/usage')
        result = meter.report('alpha')
        self.assertEqual(result['totals']['requests'], 2)
        self.assertEqual(result['totals']['outbound'], 13)
        self.assertEqual(result['modules'][0]['module'], 'files')
        with meter.connection() as db:
            self.assertNotIn('secret', str([tuple(r) for r in db.execute('SELECT * FROM usage_hourly')]))

    def test_company_endpoints_require_company_auth(self):
        os.environ.setdefault('ERP_AUTH_SECRET', 'usage-tests-only-not-a-production-secret')
        import UsageRouter
        app = FastAPI()
        app.include_router(UsageRouter.router)
        with TestClient(app) as client:
            self.assertEqual(client.get('/api/company-admin/usage?school=alpha').status_code, 401)
            self.assertEqual(client.put('/api/company-admin/usage/plan?school=alpha', json={'pack': 'Mega'}).status_code, 401)
            self.assertEqual(client.get('/api/usage').status_code, 401)

    def test_authorized_plan_validation_and_school_scope(self):
        os.environ.setdefault('ERP_AUTH_SECRET', 'usage-tests-only-not-a-production-secret')
        import UsageRouter
        app = FastAPI()
        app.include_router(UsageRouter.router)
        app.dependency_overrides[UsageRouter._require_company_admin] = lambda: None
        with TestClient(app) as client:
            self.assertEqual(client.put('/api/company-admin/usage/plan?school=alpha', json={'pack': 'Free', 'quota': 10, 'base_price': 0}).status_code, 422)
            self.assertEqual(client.put('/api/company-admin/usage/plan?school=alpha', json={'pack': 'Mega', 'quota': 10000, 'base_price': 500, 'per_thousand': 10}).status_code, 200)
            self.assertEqual(client.get('/api/company-admin/usage?school=alpha&period=monthly').json()['plan']['quota'], 10000)
            self.assertEqual(client.get('/api/company-admin/usage?school=beta').json()['plan']['pack'], 'Free')
            self.assertEqual(client.get('/api/company-admin/usage?school=alpha&period=bogus').status_code, 422)

    def test_school_endpoint_ignores_requested_other_school(self):
        os.environ.setdefault('ERP_AUTH_SECRET', 'usage-tests-only-not-a-production-secret')
        import UsageRouter
        from AuthRouter import get_current_user
        app = FastAPI()
        app.include_router(UsageRouter.router)
        app.dependency_overrides[get_current_user] = lambda: {'role': 'admin'}
        meter.record('beta', 'fees', 200, 10, 0, 100)
        with patch.object(UsageRouter, 'get_tenant_id', return_value='alpha'):
            with TestClient(app) as client:
                result = client.get('/api/usage?school=beta').json()
                self.assertEqual(result['school'], 'alpha')
                self.assertEqual(result['totals']['requests'], 0)
        app.dependency_overrides[get_current_user] = lambda: {'role': 'teacher'}
        with TestClient(app) as client:
            self.assertEqual(client.get('/api/usage').status_code, 403)

    def test_live_student_tier_and_errors_contribute_to_bill(self):
        with meter.connection() as db:
            db.execute('INSERT INTO usage_hourly VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                ('alpha', '2026-01-05T12:00:00', 'fees', 5500, 4000, 500, 1000, 0, 0, 0, 0))
        with patch.object(meter, 'student_count', return_value=201):
            result = meter.report('alpha', now=self.now)
        self.assertEqual(result['plan']['pack'], 'Grow')
        self.assertEqual(result['plan']['student_count'], 201)
        self.assertEqual(result['billing']['free_requests_remaining'], 0)
        self.assertEqual(result['billing']['extra_requests'], 500)
        self.assertEqual(result['billing']['extra_usage_inr'], 10)
        self.assertEqual(result['billing']['estimated_monthly_inr'], 909)
        with patch.object(meter, 'student_count', return_value=100):
            free = meter.report('beta', now=self.now)
        self.assertEqual(free['plan']['pack'], 'Free')
        self.assertEqual(free['billing']['free_requests_remaining'], 5000)
        self.assertEqual(free['billing']['estimated_monthly_inr'], 0)

    def test_every_school_api_method_and_status_but_not_assets_or_unattributed(self):
        app = FastAPI()
        @app.middleware('http')
        async def school(request, call_next):
            if not request.url.path.startswith('/api/company-admin/'):
                request.state.usage_school = 'alpha'
            return await call_next(request)
        @app.get('/api/health')
        def health():
            return {}
        app.add_middleware(meter.UsageMiddleware)
        with TestClient(app) as client:
            client.get('/api/health')
            client.get('/api/usage')  # 404
            client.options('/api/fees')  # 404
            client.post('/api/health')  # 405
            client.get('/api/setup/status')  # formerly excluded
            client.post('/api/system/logs/frontend')
            client.get('/api/company-admin/usage')  # no school identity
            client.get('/Pricing.html')
        result = meter.report('alpha')
        self.assertEqual(result['monthly']['requests'], 6)
        self.assertEqual(result['monthly']['rejected'], 5)

    def test_override_can_be_removed_to_resume_live_tier(self):
        import UsageRouter
        app = FastAPI()
        app.include_router(UsageRouter.router)
        app.dependency_overrides[UsageRouter._require_company_admin] = lambda: None
        with TestClient(app) as client, patch.object(meter, 'student_count', return_value=701):
            client.put('/api/company-admin/usage/plan?school=alpha', json={'pack': 'Mega', 'quota': 10000, 'base_price': 100, 'per_thousand': 5})
            self.assertEqual(client.get('/api/company-admin/usage?school=alpha').json()['plan']['source'], 'override')
            self.assertEqual(client.put('/api/company-admin/usage/plan?school=alpha', json={'pack': 'Automatic'}).status_code, 200)
            result = client.get('/api/company-admin/usage?school=alpha').json()
        self.assertEqual(result['plan']['source'], 'automatic')
        self.assertEqual(result['plan']['base_price'], 2499)


if __name__ == '__main__':
    unittest.main()
