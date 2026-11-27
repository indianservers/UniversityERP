import os
import sys
import unittest

os.environ.setdefault("ERP_AUTH_SECRET", "university-api-contract-test-secret")
sys.path.insert(0, os.path.dirname(__file__))

import main


class UniversityApiContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.routes = {(path, method.upper()) for path, operations in main.app.openapi()["paths"].items() for method in operations}

    def assert_route(self, method, path):
        self.assertIn((path, method), self.routes, f"Missing canonical API contract: {method} {path}")

    def test_core_university_and_mobile_contracts_are_registered(self):
        for method, path in (
            ("POST", "/api/auth/login"),
            ("GET", "/api/university-organization/tree"),
            ("GET", "/api/university-communication/threads"),
            ("GET", "/api/coe/papers/{offering_id}/analytics"),
            ("GET", "/api/coe/storage-health"),
            ("GET", "/api/alumni/profiles"),
            ("GET", "/api/faculty-hrm/manage/{faculty_id}"),
            ("POST", "/api/mega-communication/provider/webhook"),
            ("GET", "/api/mobile/sms/bootstrap"),
            ("POST", "/api/mobile/sms/students"),
            ("GET", "/api/mobile/sms/groups"),
            ("POST", "/api/mobile/sms/recipients"),
            ("PATCH", "/api/mobile/sms/students/{stud_id}/contact"),
            ("GET", "/api/mobile/sms/dashboard"),
            ("GET", "/api/mobile/sms/channels"),
            ("GET", "/api/mobile/sms/sync/{resource}"),
        ):
            self.assert_route(method, path)


if __name__ == "__main__":
    unittest.main()
