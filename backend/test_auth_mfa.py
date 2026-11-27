import os
import unittest

os.environ.setdefault("ERP_AUTH_SECRET", "mfa-regression-secret-only")
import AuthRouter as auth


class MFATests(unittest.TestCase):
    def test_totp_accepts_current_window_and_rejects_wrong_code(self):
        secret = "JBSWY3DPEHPK3PXP"
        counter = 60000000
        code = auth._totp_code(secret, counter)
        valid, matched = auth._valid_totp(secret, code, counter * 30)
        self.assertTrue(valid)
        self.assertEqual(matched, counter)
        self.assertFalse(auth._valid_totp(secret, "000000", counter * 30)[0])

    def test_disabled_users_do_not_require_mfa(self):
        request = auth.LoginRequest(username="u", password="p")
        self.assertTrue(auth._mfa_credentials_valid(request, {"mfa_enabled": 0}))
        self.assertFalse(auth._mfa_credentials_valid(request, {"mfa_enabled": 1, "mfa_secret": "JBSWY3DPEHPK3PXP"}))

    def test_remembered_parent_device_payload_can_carry_mfa_code(self):
        request = auth.ParentDeviceLoginRequest(school_code="C1", device_token="device", mfa_code="123456")
        self.assertEqual(request.mfa_code, "123456")


if __name__ == "__main__":
    unittest.main()
