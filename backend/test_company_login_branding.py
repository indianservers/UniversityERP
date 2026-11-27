import base64
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault('ERP_AUTH_SECRET', 'branding-auth-tests-only')
os.environ.setdefault('ERP_COMPANY_ADMIN_PASSWORD', 'branding-owner-tests-only')
from fastapi import FastAPI
from fastapi.testclient import TestClient
import CoreAdminRouter as company
import company_access as access
import platform_login_branding as branding

PNG = b'\x89PNG\r\n\x1a\n' + b'test-image-only'


class CompanyBrandingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name); self.baseline = root/'baseline.json'; self.output = root/'updates/images.json'
        self.baseline.write_text(json.dumps({key: '' for key in branding.IMAGE_KEYS}))
        for change in [patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite', 'ERP_PLATFORM_LOGIN_BRANDING_FILE': str(self.baseline), 'ERP_PLATFORM_LOGIN_BRANDING_OVERRIDES_FILE': str(self.output)}), patch.object(access, 'DB_PATH', root/'access.db'), patch.object(company, 'COMPANY_ADMIN_PASSWORD', 'test-company-owner')]:
            change.start(); self.addCleanup(change.stop)
        app = FastAPI(); app.include_router(company.router); app.add_middleware(access.CompanySessionContext)
        self.client = TestClient(app); self.addCleanup(self.client.close)

    def login(self):
        result = self.client.post('/api/company-admin/login', json={'email': access.OWNER_EMAIL, 'password': 'test-company-owner'})
        self.assertEqual(result.status_code, 200, result.text)

    def current(self): return self.client.get('/api/company-admin/login-branding').json()

    def upload(self, slot='header', revision=None, data=PNG, filename='image.png', headers=None, remove=False):
        return self.client.post('/api/company-admin/login-branding/'+slot,
            data={'expected_revision': revision or self.current()['revision'], 'remove': str(remove).lower()},
            files=None if remove else {'image': (filename, data, 'image/png')},
            headers={'X-ERP-Company-Branding': '1'} if headers is None else headers)

    def test_anonymous_and_school_cookie_cannot_access_company_images(self):
        self.assertEqual(self.client.get('/api/company-admin/login-branding').status_code, 401)
        self.client.cookies.set('erp_token', 'school-admin-session')
        self.assertEqual(self.client.get('/api/company-admin/login-branding').status_code, 401)
        self.assertEqual(self.upload(revision='0'*64).status_code, 401)
        self.assertFalse(self.output.exists())

    def test_delegated_company_staff_cannot_change_login_images(self):
        with access.store() as db:
            db.execute('INSERT INTO platform_staff VALUES (?,?,?,?)', ('staff@example.test', 'unused-password', 'settings', 1))
        token = access.create_session('staff@example.test', 'test-company-owner')
        self.client.cookies.set(access.COOKIE, token)
        self.assertEqual(self.client.get('/api/company-admin/login-branding').status_code, 401)
        self.assertEqual(self.upload(revision='0'*64).status_code, 401)

    def test_owner_upload_immediately_updates_public_images_and_audit(self):
        self.login(); before = self.baseline.read_bytes()
        response = self.upload(); self.assertEqual(response.status_code, 200, response.text)
        expected = 'data:image/png;base64,'+base64.b64encode(PNG).decode()
        self.assertEqual(branding.images()['login_header_image_url'], expected)
        self.assertEqual(self.baseline.read_bytes(), before)
        with access.store() as db:
            row = db.execute("SELECT * FROM operations WHERE action='login_image_changed'").fetchone()
        self.assertEqual(row['actor'], access.OWNER_EMAIL)
        self.assertEqual(json.loads(row['details'])['slot'], 'header')

    def test_owner_reset_preserves_baseline_and_other_slots(self):
        self.login(); self.assertEqual(self.upload().status_code, 200)
        self.assertEqual(self.upload(slot='footer').status_code, 200)
        response = self.upload(remove=True); self.assertEqual(response.status_code, 200)
        self.assertEqual(branding.images()['login_header_image_url'], '')
        self.assertTrue(branding.images()['login_footer_image_url'])
        self.assertTrue(self.output.with_suffix('.previous.json').exists())

    def test_old_revision_cannot_overwrite_another_company_change(self):
        self.login(); original = self.current()['revision']
        self.assertEqual(self.upload(revision=original).status_code, 200)
        before = self.output.read_bytes()
        self.assertEqual(self.upload(slot='footer', revision=original).status_code, 409)
        self.assertEqual(self.output.read_bytes(), before)

    def test_csrf_and_cross_origin_rejected(self):
        self.login()
        self.assertEqual(self.upload(headers={}).status_code, 403)
        self.assertEqual(self.upload(headers={'X-ERP-Company-Branding': '1', 'Origin': 'https://attacker.example'}).status_code, 403)
        self.assertFalse(self.output.exists())

    def test_invalid_or_oversized_images_cannot_change_settings(self):
        self.login()
        for filename, data, expected in [('image.svg', b'<svg/>', 415), ('image.png', b'not-an-image', 415), ('image.png', b'x'*(branding.MAX_IMAGE_BYTES+1), 413)]:
            response = self.upload(filename=filename, data=data)
            self.assertEqual(response.status_code, expected, response.text)
        self.assertFalse(self.output.exists())

    def test_failed_audit_rolls_back_the_file(self):
        self.login()
        with patch.object(access, 'audit', side_effect=RuntimeError('DB unavailable')):
            response = self.upload()
        self.assertEqual(response.status_code, 503)
        self.assertFalse(self.output.exists())

    def test_other_installations_do_not_enable_company_branding(self):
        self.login()
        with patch.dict(os.environ, {'ERP_PLATFORM_LOGIN_BRANDING_OVERRIDES_FILE': ''}):
            self.assertFalse(self.current()['enabled'])
            self.assertEqual(self.upload(revision='0'*64).status_code, 404)


if __name__ == '__main__': unittest.main()
