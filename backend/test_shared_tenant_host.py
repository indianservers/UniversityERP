import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch

os.environ.setdefault("ERP_AUTH_SECRET", "shared-tenant-host-regressions-only")

from fastapi import FastAPI, Request, WebSocket
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from AuthRouter import build_auth_token
from main import request_logging_middleware
from request_context import get_tenant_id
from websocket_security import WebSocketTenantContext


class SharedTenantHostTests(unittest.TestCase):
    schools = tuple(f"school{number}" for number in range(1, 11))

    def setUp(self):
        tenants = {
            key: SimpleNamespace(tenant_id=key, school_code=key.upper(), is_active=True)
            for key in self.schools
        }
        for context in (
            patch.dict(os.environ, {"MULTI_TENANT_MODE": "true", "ERP_SHARED_TENANT_HOSTS": "erp.example.test"}),
            patch("shared_tenant_host.list_tenants", return_value=list(tenants.values())),
            patch("shared_tenant_host.get_tenant_by_id", side_effect=tenants.get),
            patch("subscription_policy.denied_module", return_value=None),
        ):
            context.start()
            self.addCleanup(context.stop)

        app = FastAPI()
        app.middleware("http")(request_logging_middleware)
        app.add_middleware(WebSocketTenantContext)

        @app.post("/api/auth/login")
        async def login(request: Request):
            return {"school": get_tenant_id(), "username": (await request.json())["username"]}

        @app.get("/api/sms-bridge/live-status")
        async def live_status():
            return {"school": get_tenant_id()}

        @app.websocket("/api/sms-bridge/ws/mobile")
        async def phone(socket: WebSocket):
            await socket.accept()
            await socket.send_json({"school": get_tenant_id()})
            await socket.close()

        self.client = TestClient(app, base_url="https://erp.example.test")
        self.addCleanup(self.client.close)

    def session(self, school):
        token = build_auth_token(session_id="test", school_id=school, username="staff", role="admin", audience="main")
        return {"Cookie": f"erp_token={token}"}

    def test_same_hostname_selects_school_by_code_at_login(self):
        for school in self.schools:
            response = self.client.post("/api/auth/login", json={"school_code": school, "username": "staff"})
            self.assertEqual(response.json(), {"school": school, "username": "staff"})
        self.assertEqual(self.client.post("/api/auth/login", json={"school_code": "other", "username": "staff"}).status_code, 404)

    def test_sms_http_requests_follow_signed_school_and_ignore_code_override(self):
        for school in self.schools:
            response = self.client.get("/api/sms-bridge/live-status?code=other", headers=self.session(school))
            self.assertEqual(response.json(), {"school": school})
        self.assertEqual(self.client.get("/api/sms-bridge/live-status?code=school1").status_code, 401)

    def test_phone_sockets_follow_signed_school(self):
        url = "wss://erp.example.test/api/sms-bridge/ws/mobile"
        for school in self.schools:
            with self.client.websocket_connect(url + "?school_code=other", headers=self.session(school)) as socket:
                self.assertEqual(socket.receive_json(), {"school": school})
        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect(url + "?school_code=school1"):
                pass
