import unittest

from subscription_policy import denied_module
from tenant_config import TenantConfig


class CalendarEntitlementTests(unittest.TestCase):
    def tenant(self, *modules):
        return TenantConfig('school_a', 'A', 'MAIN', 'School A', (),
            enabled_modules=modules, settings={'entitlements_enforced': True})

    def test_attendance_subscription_includes_school_calendar(self):
        tenant = self.tenant('attendance')
        for path in ('/api/institute-working-days', '/api/institute-working-days/workspace',
                     '/api/institute-working-days/workspace/days'):
            self.assertIsNone(denied_module(tenant, path))

    def test_calendar_requires_attendance_entitlement(self):
        self.assertEqual(denied_module(self.tenant('students'), '/api/institute-working-days'), 'attendance')

    def test_similar_unknown_prefix_stays_denied(self):
        self.assertEqual(denied_module(self.tenant('attendance'), '/api/institute-working-days-extra'), 'unclassified module')
