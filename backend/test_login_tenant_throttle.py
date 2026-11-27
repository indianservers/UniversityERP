import os
os.environ.setdefault("ERP_AUTH_SECRET","tenant-throttle-tests-only")
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import HTTPException, Response
from starlette.requests import Request
import AuthRouter as auth


class TenantThrottleTests(unittest.IsolatedAsyncioTestCase):
    def request(self, tenant_id):
        request=Request({"type":"http","client":("127.0.0.1",1234),"headers":[]})
        request.state.tenant=SimpleNamespace(tenant_id=tenant_id)
        return request

    async def test_successful_logins_do_not_lock_out_next_school(self):
        with patch.dict(auth.login_attempts,{},clear=True),patch.object(auth,"is_multi_tenant_mode",return_value=True),patch.object(auth,"_login_against_host_tenant",return_value={"status":"success"}):
            for _ in range(10):
                await auth.login(auth.LoginRequest(username="admin",password="test"),Response(),self.request("a"))
            self.assertEqual(auth.login_attempts,{})

    async def test_failed_login_limit_is_isolated_by_tenant(self):
        payload=auth.LoginRequest(username="admin",password="wrong")
        with patch.dict(auth.login_attempts,{},clear=True),patch.object(auth,"is_multi_tenant_mode",return_value=True),patch.object(auth,"_login_against_host_tenant",side_effect=HTTPException(401,"Invalid credentials")):
            for _ in range(5):
                with self.assertRaises(HTTPException): await auth.login(payload,Response(),self.request("a"))
            with self.assertRaises(HTTPException) as error: await auth.login(payload,Response(),self.request("a"))
            self.assertEqual(error.exception.status_code,429)
            with self.assertRaises(HTTPException) as error: await auth.login(payload,Response(),self.request("b"))
            self.assertEqual(error.exception.status_code,401)

    async def test_successful_local_sign_ins_clear_the_failure_bucket(self):
        payload = auth.LoginRequest(username="admin", school_code="LOCAL", password="test")
        with (
            patch.dict(auth.login_attempts, {}, clear=True),
            patch.object(auth, "is_multi_tenant_mode", return_value=False),
            patch.object(auth, "get_master_db_connection", return_value=None),
            patch.object(auth, "_login_against_local_database", return_value={"status": "success"}),
        ):
            for _ in range(7):
                await auth.login(payload, Response(), self.request("local"))
            self.assertEqual(auth.login_attempts, {})
