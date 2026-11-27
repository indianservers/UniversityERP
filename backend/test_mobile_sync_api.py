import os
import unittest
from unittest.mock import patch
os.environ.setdefault("ERP_AUTH_SECRET", "mobile-sync-tests-only")
from fastapi import FastAPI
from fastapi.testclient import TestClient
import MobileSmsRouter as mobile
from AuthRouter import get_current_user
from mobile_sync_cache import SnapshotCache


class MobileSyncTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(mobile.router)
        self.client = TestClient(self.app)
        self.patch_cache = patch.object(mobile, "snapshots", SnapshotCache())
        self.patch_cache.start()
        self.addCleanup(self.patch_cache.stop)

    def admin(self):
        async def user():
            return {"role": "admin", "username": "admin"}
        self.app.dependency_overrides[get_current_user] = user

    def test_unauthorized_even_when_snapshot_is_cached(self):
        self.admin()
        with patch.object(mobile, "_sync_resource", return_value={"data": []}):
            first = self.client.get("/api/mobile/sms/sync/students")
        self.app.dependency_overrides.clear()
        self.assertEqual(self.client.get("/api/mobile/sms/sync/students", headers={"If-None-Match": first.headers["etag"]}).status_code, 401)

    def test_unchanged_data_returns_304_without_downloading_again(self):
        self.admin()
        with patch.object(mobile, "_sync_resource", return_value={"data": []}) as load:
            first = self.client.get("/api/mobile/sms/sync/students")
            second = self.client.get("/api/mobile/sms/sync/students", headers={"If-None-Match": first.headers["etag"]})
        self.assertEqual(second.status_code, 304)
        self.assertEqual(second.content, b"")
        self.assertEqual(load.call_count, 1)
        self.assertEqual(second.headers["vary"], "Cookie")

    def test_manual_refresh_checks_the_source_immediately(self):
        self.admin()
        with patch.object(mobile, "_sync_resource", side_effect=[{"data": [1]}, {"data": [2]}]):
            first = self.client.get("/api/mobile/sms/sync/students")
            second = self.client.get("/api/mobile/sms/sync/students", headers={"If-None-Match": first.headers["etag"], "Cache-Control": "no-cache"})
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.json()["data"], [2])

    def test_etag_from_another_school_cannot_select_its_snapshot(self):
        self.admin()
        with patch.object(mobile, "_sync_tenant", return_value="a"), patch.object(mobile, "_sync_resource", return_value={"name": "School A"}):
            first = self.client.get("/api/mobile/sms/sync/profile")
        with patch.object(mobile, "_sync_tenant", return_value="b"), patch.object(mobile, "_sync_resource", return_value={"name": "School B"}):
            second = self.client.get("/api/mobile/sms/sync/profile", headers={"If-None-Match": first.headers["etag"]})
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.json()["name"], "School B")

    def test_only_explicit_reference_datasets_can_be_synced(self):
        self.admin()
        self.assertEqual(self.client.get("/api/mobile/sms/sync/secrets").status_code, 422)


if __name__ == "__main__":
    unittest.main()
