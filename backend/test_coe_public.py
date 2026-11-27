import io
import os
import secrets
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi.testclient import TestClient

from COEPublic import app
from coe_release_format import Release, ReleaseResult, code_digest, pack_release
from security import hash_password


class COEPublicReleaseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.key = Ed25519PrivateKey.generate()
        key_path = root / "results.pem"
        key_path.write_bytes(self.key.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo))
        self.token = secrets.token_urlsafe(32)
        self.password = secrets.token_urlsafe(24)
        self.code = secrets.token_urlsafe(20)
        self.headers = {"Authorization": "Bearer " + self.token}
        config = patch.dict(os.environ, {
            "COE_PUBLIC_DB": str(root / "results.sqlite"),
            "COE_PUBLIC_KEY": str(key_path),
            "COE_PUBLIC_ISSUER": "test-college",
            "COE_PUBLIC_IMPORT_TOKEN": self.token,
            "COE_PUBLIC_ADMIN_USERNAME": "release-admin",
            "COE_PUBLIC_ADMIN_PASSWORD_HASH": hash_password(self.password),
        })
        config.start()
        self.addCleanup(config.stop)
        self.client = TestClient(app, base_url="https://testserver")
        self.addCleanup(self.client.close)

    def package(self, sequence=1, mark="80", issuer="test-college"):
        return pack_release(Release(
            issuer=issuer, paper_id=1, sequence=sequence, exam="Final", subject_code="M1", subject="Mathematics",
            academic_year="2026-27", results=[ReleaseResult(
                code_hash=code_digest(self.code), status="graded", grade="A", percent=mark, passed=True,
                marks={"THEORY": mark},
            )],
        ), self.key)

    def test_public_app_accepts_corrections_and_rejects_rollbacks(self):
        first = self.package()
        second = self.package(2, "85")
        upload = "/api/releases/import"
        self.assertEqual(self.client.post(upload, content=first).status_code, 401)
        self.assertEqual(self.client.post(upload, content=first, headers=self.headers).json()["status"], "imported")
        self.assertEqual(self.client.post(upload, content=first, headers=self.headers).json()["status"], "already_imported")
        self.assertEqual(self.client.post(upload, content=second, headers=self.headers).json()["sequence"], 2)
        self.assertEqual(self.client.post(upload, content=first, headers=self.headers).status_code, 409)
        result = self.client.post("/api/results/lookup", json={"code": self.code})
        self.assertEqual(result.json()["marks"], {"THEORY": "85"})
        self.assertEqual(result.headers["cache-control"], "no-store")
        self.assertNotIn("code_hash", result.json())
        self.assertEqual(self.client.get("/api/coe/home").status_code, 404)

    def test_tampered_signature_and_wrong_issuer_are_rejected(self):
        with zipfile.ZipFile(io.BytesIO(self.package())) as source:
            raw = source.read("results.json").replace(b'"80"', b'"90"')
            signature = source.read("signature.ed25519")
        altered = io.BytesIO()
        with zipfile.ZipFile(altered, "w") as archive:
            archive.writestr("results.json", raw)
            archive.writestr("signature.ed25519", signature)
        upload = "/api/releases/import"
        self.assertEqual(self.client.post(upload, content=altered.getvalue(), headers=self.headers).status_code, 422)
        self.assertEqual(self.client.post(upload, content=self.package(issuer="other"), headers=self.headers).status_code, 422)
        self.assertEqual(self.client.post("/api/results/lookup", json={"code": self.code}).status_code, 404)

    def test_admin_upload_requires_credentials_and_browser_header(self):
        upload = "/admin/import"
        headers = {"Content-Type": "application/zip", "X-COE-Admin-Request": "1"}
        self.assertEqual(self.client.get("/admin/", follow_redirects=False).status_code, 303)
        self.assertEqual(self.client.post(upload, content=self.package(), headers=headers).status_code, 401)
        login_headers = {"X-COE-Admin-Request": "1"}
        login = {"username": "release-admin", "password": self.password}
        self.assertEqual(self.client.post("/admin/login", json=login).status_code, 403)
        self.assertEqual(self.client.post("/admin/login", json={**login, "password": self.token},
                                          headers=login_headers).status_code, 401)
        self.assertEqual(self.client.post("/admin/login", json=login, headers=login_headers).status_code, 200)
        session = self.client.cookies.get("coe_public_admin")
        self.assertEqual(self.client.get("/admin/").status_code, 200)
        self.assertEqual(self.client.post(upload, content=self.package()).status_code, 403)
        self.assertEqual(self.client.post(upload, content=b"invalid", headers=headers).status_code, 422)
        self.assertEqual(self.client.post(upload, content=self.package(), headers=headers).json()["status"], "imported")
        self.assertEqual(self.client.post("/admin/logout", headers=login_headers).status_code, 200)
        self.assertEqual(self.client.post(upload, content=self.package(),
                                          headers={**headers, "Cookie": f"coe_public_admin={session}"}).status_code, 401)
        self.assertEqual(self.client.post("/api/results/lookup", json={"code": self.code}).json()["marks"], {"THEORY": "80"})
