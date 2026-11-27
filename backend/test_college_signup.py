import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("ERP_AUTH_SECRET", "college-signup-tests-only")

from fastapi import HTTPException
from starlette.requests import Request
import CollegeSignupRouter as signup
import AuthRouter as auth
import database
from tenant_config import TenantConfig


class CollegeSignupTests(unittest.TestCase):
    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = patch.object(signup, "APPLICATION_DB", Path(self.tmp.name) / "applications.sqlite3")
        self.db.start()
        self.addCleanup(self.db.stop)
        self.request = Request({"type": "http", "client": ("127.0.0.1", 1234), "headers": []})
        from PlatformOnboarding import Application
        from test_platform_onboarding import PAYLOAD
        self.payload = Application(**PAYLOAD)

    def test_public_application_does_not_provision_and_deduplicates(self):
        with patch.object(signup, "_provision") as provision:
            signup.apply(self.payload, self.request)
            signup.apply(self.payload, self.request)
            provision.assert_not_called()
        conn = signup._store()
        try:
            rows = conn.execute("SELECT * FROM applications").fetchall()
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["status"], "pending")
            self.assertEqual(rows[0]["tenant_id"], "")
        finally:
            conn.close()

    def test_school_admin_cannot_review_without_company_secret(self):
        with patch.object(signup.company, "COMPANY_ADMIN_PASSWORD", "owner-secret"):
            for action in (lambda: signup.list_applications(""), lambda: signup.approve("missing", signup.Approval(hostname="a.example.com"), ""), lambda: signup.reject("missing", ""), lambda: signup.purchase("missing", "")):
                with self.assertRaises(HTTPException) as error:
                    action()
                self.assertEqual(error.exception.status_code, 401)

    def test_legacy_approval_cannot_bypass_review_checklist(self):
        with patch.object(signup.company, '_require_company_admin'):
            with self.assertRaises(HTTPException) as error:
                signup.approve('missing', signup.Approval(hostname='test.example.com'), 'owner')
            self.assertEqual(error.exception.status_code, 410)

    def test_trial_expiry_and_purchase(self):
        for expiry, active in [(datetime.now(timezone.utc) - timedelta(seconds=1), False), (datetime.now(timezone.utc) + timedelta(days=1), True)]:
            tenant = TenantConfig("a", "A", "MAIN", "A", (), database_name="a", settings={"subscription": "trial", "trial_expires_at": expiry.isoformat()})
            self.assertEqual(tenant.is_active, active)
            tenant.settings["subscription"] = "paid"
            self.assertTrue(tenant.is_active)

    def test_session_for_another_institute_is_rejected_before_database(self):
        token = auth.build_auth_token(session_id="session", school_id="college_a", username="admin", role="admin", audience="main")
        tenant = TenantConfig("college_b", "B", "MAIN", "B", (), database_name="b")
        with patch.dict(os.environ, {"MULTI_TENANT_MODE": "true"}), patch("request_context.get_tenant_id", return_value="college_b"), patch("tenant_config.get_tenant_by_id", return_value=tenant), patch.object(auth, "get_db_connection") as connect:
            self.assertIsNone(auth.verify_session(token, expected_audience="main"))
            connect.assert_not_called()

    def test_missing_tenant_never_falls_back_to_local_database(self):
        with patch.dict(os.environ, {"MULTI_TENANT_MODE": "true"}), patch.object(database, "get_tenant_id", return_value=""), patch.object(database, "get_school_id", return_value=""), patch.object(database.mysql.connector, "connect") as connect:
            self.assertIsNone(database.get_db_connection())
            connect.assert_not_called()

    def test_existing_hostname_cannot_be_reassigned(self):
        with patch.object(signup.company, "_read_tenant_registry_payload", return_value={"tenants": [{"hostnames": ["existing.example.com"]}]}), patch.object(database.mysql.connector, "connect") as connect:
            with self.assertRaises(HTTPException) as error:
                signup._provision({"college": "New College"}, signup.Approval(hostname="existing.example.com"))
            self.assertEqual(error.exception.status_code, 409)
            connect.assert_not_called()

    def test_rate_limit(self):
        for index in range(5):
            signup.apply(self.payload.model_copy(update={"email": f"contact{index}@college.edu"}), self.request)
        with self.assertRaises(HTTPException) as error:
            signup.apply(self.payload.model_copy(update={"email": "sixth@college.edu"}), self.request)
        self.assertEqual(error.exception.status_code, 429)


class SignupRoutingTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)

    async def test_shared_server_files_and_installer_are_not_available_to_colleges(self):
        from test_audit_fixes import request_app
        with patch.dict(os.environ, {"MULTI_TENANT_MODE": "true"}), patch(
            "main.resolve_tenant_from_host", return_value=TenantConfig(tenant_id="college", school_code="COLLEGE",
                                                                     branch_code="", display_name="Test College",
                                                                     hostnames=("localhost",), database_name="college")
        ):
            for method, path in [("POST", "/api/setup/install"), ("GET", "/api/setup/diagnostics"), ("GET", "/api/system/logs/entries"), ("GET", "/api/admin/data-transfer/full-backups"), ("GET", "/api/admin/data-transfer/full-backups/other-college.sql/download"), ("POST", "/api/integrations/google-drive/upload")]:
                self.assertEqual(await request_app(method, path), 403, path)

    async def test_central_application_does_not_need_an_existing_tenant(self):
        from test_audit_fixes import request_app
        with tempfile.TemporaryDirectory() as directory, patch.object(signup, "APPLICATION_DB", Path(directory) / "signup.db"), patch.dict(os.environ, {"MULTI_TENANT_MODE": "true"}):
            status = await request_app("POST", "/api/public/college-signups", __import__('test_platform_onboarding').PAYLOAD)
            self.assertEqual(status, 202)
            self.assertEqual(await request_app("GET", "/api/company-admin/college-signups"), 401)
            self.assertEqual(await request_app("GET", "/api/auth/verify"), 404)

    async def test_cross_institute_cookie_rejected_at_request_boundary(self):
        from test_audit_fixes import request_app
        tenant = TenantConfig("college_b", "B", "MAIN", "College B", ("localhost",), database_name="b")
        token = auth.build_auth_token(session_id="session", school_id="college_a", username="admin", role="admin", audience="main")
        with patch.dict(os.environ, {"MULTI_TENANT_MODE": "true"}), patch("main.resolve_tenant_from_host", return_value=tenant), patch.object(database.mysql.connector, "connect") as connect:
            self.assertEqual(await request_app("GET", "/api/auth/verify", headers=[(b"cookie", f"erp_token={token}".encode())]), 403)
            connect.assert_not_called()


if __name__ == "__main__":
    unittest.main()
