import os
import unittest
from unittest.mock import patch
from types import SimpleNamespace

os.environ.setdefault('ERP_AUTH_SECRET', 'company-host-policy-tests-only')
from company_access import company_host_allowed


class CompanyHostPolicyTests(unittest.TestCase):
    hosts = {'b1.school.example', 'b2.school.example'}

    def test_default_separates_school_and_company_hosts(self):
        with patch.dict(os.environ, {'ERP_COMPANY_ADMIN_HOSTS': ''}):
            self.assertFalse(company_host_allowed('b1.school.example', self.hosts))
            self.assertTrue(company_host_allowed('company.example', self.hosts))

    def test_explicit_temporary_host_does_not_allow_other_schools_or_unknown_hosts(self):
        with patch.dict(os.environ, {'ERP_COMPANY_ADMIN_HOSTS': 'b1.school.example'}):
            self.assertTrue(company_host_allowed('B1.SCHOOL.EXAMPLE:443', self.hosts))
            for host in ['b2.school.example', 'unknown.example', 'b1.school.example.evil.example', '']:
                self.assertFalse(company_host_allowed(host, self.hosts))

    def test_new_company_host_can_replace_temporary_school_host(self):
        with patch.dict(os.environ, {'ERP_COMPANY_ADMIN_HOSTS': 'company.example'}):
            self.assertFalse(company_host_allowed('b1.school.example', self.hosts))
            self.assertTrue(company_host_allowed('company.example', self.hosts))

    def test_temporary_host_still_requires_company_authentication(self):
        from fastapi.testclient import TestClient
        import main
        client = TestClient(main.app)
        self.addCleanup(client.close)
        with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'true', 'ERP_COMPANY_ADMIN_HOSTS': 'b1.school.example'}), \
                patch('tenant_config.list_tenants', return_value=[SimpleNamespace(hostnames=tuple(self.hosts))]):
            # A school cookie must never become a company session.
            response = client.get('/api/company-admin/session', headers={
                'Host': 'b1.school.example', 'Cookie': 'erp_token=school-session-only'})
            self.assertEqual(response.status_code, 401)
            for host in ['b2.school.example', 'unknown.example']:
                response = client.get('/api/company-admin/session', headers={'Host': host})
                self.assertEqual(response.status_code, 403)


if __name__ == '__main__':
    unittest.main()
