import base64
import os
import tempfile
import json
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

os.environ.setdefault('ERP_AUTH_SECRET', 'platform-branding-tests-only-secret')
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import AuthRouter
import AdminRouter
import platform_login_branding as branding


class BrandingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'branding.json'
        self.image = 'data:image/png;base64,' + base64.b64encode(b'\x89PNG\r\n\x1a\nplatform').decode()
        self.path.write_text(json.dumps({key: self.image for key in branding.IMAGE_KEYS}))
        self.env = patch.dict(os.environ, {'ERP_PLATFORM_LOGIN_BRANDING_FILE': str(self.path)}); self.env.start(); self.addCleanup(self.env.stop)

    def test_missing_configuration_keeps_school_host_behavior(self):
        with patch.dict(os.environ, {'ERP_PLATFORM_LOGIN_BRANDING_FILE': ''}):
            self.assertIsNone(branding.images())
            self.assertTrue(AdminRouter._serialize_school_profile({})['login_images_editable'])

    def test_broken_operator_file_never_falls_back_to_school_images(self):
        self.path.unlink()
        with patch.object(AuthRouter, '_tenant_connection_for_request') as school, self.assertRaises(HTTPException):
            AuthRouter.get_public_school_login_info(Mock(), 'SCHOOL')
        school.assert_not_called()

    def test_public_images_constant_across_schools_and_logo_changes(self):
        for school_name, logo in [('School A', b'A'), ('School B', b'B'), ('School A', b'changed-internal-logo')]:
            conn = Mock(); cursor = conn.cursor.return_value
            cursor.fetchone.side_effect = [{'school_name': school_name, 'logo': logo, 'login_header_image': logo}, None]
            with patch.object(AuthRouter, '_tenant_connection_for_request', return_value=(conn, {})), patch.object(AuthRouter, 'is_production_safe_mode', return_value=True):
                info = AuthRouter.get_public_school_login_info(Mock(), school_name)
            for key in branding.IMAGE_KEYS: self.assertEqual(info[key], self.image)
        internal = AdminRouter._serialize_school_profile({'logo': b'changed-internal-logo'})
        self.assertEqual(base64.b64decode(internal['logo_base64']), b'changed-internal-logo')
        self.assertFalse(internal['login_images_editable'])

    def test_internal_profile_endpoint_keeps_school_logo(self):
        conn = Mock(); conn.cursor.return_value.fetchone.side_effect = [{'logo': b'internal-school-logo'}, None]
        with patch.object(AuthRouter, '_tenant_connection_for_request', return_value=(conn, {})), patch.object(AuthRouter, 'is_production_safe_mode', return_value=True):
            info = AuthRouter.get_public_school_info(Mock(), 'SCHOOL')
        self.assertEqual(base64.b64decode(info['logo_url'].split(',', 1)[1]), b'internal-school-logo')

    def test_direct_public_image_uses_operator_file_without_school_db(self):
        with patch.object(AuthRouter, '_tenant_connection_for_request') as school:
            response = AuthRouter.get_public_school_login_image('header', Mock(), 'OTHER')
        self.assertEqual(response.body, b'\x89PNG\r\n\x1a\nplatform'); school.assert_not_called()

    def client(self):
        app = FastAPI(); app.include_router(AdminRouter.router)
        app.dependency_overrides[AuthRouter.get_current_user] = lambda: {'role': 'admin', 'username': 'school-admin'}
        return TestClient(app)

    def test_school_cannot_upload_or_remove_login_images(self):
        with self.client() as client, patch.object(AdminRouter.database, 'get_db_connection') as db:
            for slot in ['header', 'left', 'footer']:
                response = client.post('/api/admin/school-profile', files={'login_'+slot+'_image': ('image.png', b'new-image', 'image/png')})
                self.assertEqual(response.status_code, 403)
                response = client.post('/api/admin/school-profile', data={'clear_login_'+slot+'_image': 'true'})
                self.assertEqual(response.status_code, 403)
            db.assert_not_called()

    def test_school_can_still_update_internal_logo(self):
        conn = Mock(); cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {'school_name': 'School A', 'logo': b'new-internal-logo'}
        before = self.path.read_bytes()
        with self.client() as client, patch.object(AdminRouter.database, 'get_db_connection', return_value=conn), patch.object(AdminRouter.database, 'ensure_school_profile_table'):
            response = client.post('/api/admin/school-profile', files={'logo': ('logo.png', b'new-internal-logo', 'image/png')})
        self.assertEqual(response.status_code, 200, response.text)
        updates = [call for call in cursor.execute.call_args_list if call.args[0].startswith('UPDATE school_profile SET logo')]
        self.assertEqual(updates[0].args[1], (b'new-internal-logo',))
        self.assertEqual(self.path.read_bytes(), before)

    def test_institution_profile_save_is_optional_for_legacy_clients(self):
        conn = Mock()
        cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {"institution_profile": "autonomous_engineering"}
        with self.client() as client, patch.object(AdminRouter.database, "get_db_connection", return_value=conn), patch.object(AdminRouter.database, "ensure_school_profile_table"):
            endpoint = "/api/admin/school-profile"
            response = client.post(endpoint, data={"school_name": "Existing College"})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertFalse(any("SET institution_profile" in call.args[0] for call in cursor.execute.call_args_list))

            response = client.post(endpoint, data={
                "institution_profile": "autonomous_engineering",
                "affiliated_university": "Example University",
                "academic_calendar_type": "semester",
            })
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["data"]["academic_authority"], "autonomous")
            updates = [call for call in cursor.execute.call_args_list if "SET institution_profile" in call.args[0]]
            self.assertEqual(updates[0].args[1], ("autonomous_engineering", "Example University", None, "semester"))

            cursor.reset_mock()
            response = client.post(endpoint, data={"institution_profile": "unknown"})
            self.assertEqual(response.status_code, 422)
            cursor.execute.assert_not_called()

        self.assertEqual(AdminRouter._serialize_school_profile({})["institution_type"], "school")

    def test_college_label_change_with_existing_curricula(self):
        conn = Mock()
        cursor = conn.cursor.return_value
        cursor.fetchone.side_effect = [
            {"institution_profile": "affiliated_engineering"},
            {"institution_profile": "autonomous_engineering"},
        ]
        with (
            self.client() as client,
            patch.object(AdminRouter.database, "get_db_connection", return_value=conn),
            patch.object(AdminRouter.database, "ensure_school_profile_table"),
            patch.object(AdminRouter, "ensure_college_academic_tables"),
            patch.object(AdminRouter.database, "_table_exists", return_value=True),
        ):
            response = client.post("/api/admin/school-profile", data={"institution_profile": "autonomous_engineering"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["data"]["academic_authority"], "autonomous")
        self.assertFalse(any("college_curricula" in call.args[0] for call in cursor.execute.call_args_list))

    def test_unlocked_school_host_can_still_upload_login_image(self):
        conn = Mock(); conn.cursor.return_value.fetchone.return_value = {}
        with patch.dict(os.environ, {'ERP_PLATFORM_LOGIN_BRANDING_FILE': ''}), self.client() as client, patch.object(AdminRouter.database, 'get_db_connection', return_value=conn), patch.object(AdminRouter.database, 'ensure_school_profile_table'):
            response = client.post('/api/admin/school-profile', files={'login_header_image': ('header.png', b'header', 'image/png')})
        self.assertEqual(response.status_code, 200, response.text)


if __name__ == '__main__': unittest.main()
