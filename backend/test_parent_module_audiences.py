"""Parent subroutes must not require the separate main ERP cookie."""
import os
os.environ.setdefault('ERP_AUTH_SECRET', 'parent-audience-tests-only')
import unittest
from unittest.mock import patch
from AuthRouter import get_current_parent, get_current_user
from main import app, require_completed_school_setup
from test_audit_fixes import request_app


class ParentModuleAudienceTests(unittest.IsolatedAsyncioTestCase):
    async def test_parent_routes_require_parent_cookie_and_not_main_cookie(self):
        previous = dict(app.dependency_overrides)
        app.dependency_overrides[require_completed_school_setup] = lambda: None
        try:
            with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'false'}):
                for path in ['/api/assignment-tracker/parent/student/QA', '/api/transport/parent/students/QA/summary']:
                    for headers in [[], [(b'cookie', b'erp_token=unrelated-main-session')]]:
                        self.assertEqual(await request_app('GET', path, headers=headers), 401)
                    route = next(r for r in app.routes if getattr(r, 'path', '') == path.replace('/QA', '/{stud_id}'))
                    calls = [dependency.call for dependency in route.dependant.dependencies]
                    self.assertIn(get_current_parent, calls)
                    self.assertNotIn(get_current_user, calls)
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)

    async def test_staff_routes_still_reject_parent_only_requests(self):
        previous = dict(app.dependency_overrides)
        app.dependency_overrides[require_completed_school_setup] = lambda: None
        try:
            with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'false'}):
                for path in ['/api/assignment-tracker/meta', '/api/transport/routes']:
                    self.assertEqual(await request_app('GET', path, headers=[(b'cookie', b'erp_parent_token=parent-only')]), 401)
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)
