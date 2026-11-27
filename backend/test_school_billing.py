import unittest
from unittest.mock import patch, MagicMock
from school_billing import resolve_plan, charges, student_count


class SchoolBillingTests(unittest.TestCase):
    def test_all_tier_boundaries(self):
        for count, price in [(0, 0), (100, 0), (101, 499), (200, 499), (201, 899), (400, 899),
                             (401, 1499), (700, 1499), (701, 2499), (1500, 2499)]:
            with self.subTest(count=count):
                plan = resolve_plan(count)
                self.assertEqual(plan['base_price'], price)
                self.assertEqual(plan['quota'], 5000)
                self.assertEqual(plan['per_thousand'], 20)

    def test_unknown_count_and_custom_quote_never_become_free(self):
        for count, pack in [(None, 'Unavailable'), (1501, 'Campus+')]:
            plan = resolve_plan(count)
            self.assertEqual(plan['pack'], pack)
            self.assertIsNone(charges(plan, 6000)['estimated_monthly_inr'])

    def test_zero_allowance_proportional_money_and_override(self):
        plan = resolve_plan(100, dict(pack='Mega', quota=0, base_price=100, per_thousand=5))
        bill = charges(plan, 1)
        self.assertEqual(bill['extra_usage_inr'], .01)
        self.assertEqual(bill['estimated_monthly_inr'], 100.01)
        self.assertEqual(bill['free_requests_remaining'], 0)
        self.assertEqual(plan['source'], 'override')
        self.assertIsNone(charges(dict(plan, quota=None), 100)['estimated_monthly_inr'])
        self.assertEqual(charges(resolve_plan(100), 5001)['extra_usage_inr'], .02)

    def test_student_query_uses_explicit_school_database_and_closes(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = (201,)
        with patch('database.get_db_connection', return_value=conn) as connect, patch('tenant_config.is_multi_tenant_mode', return_value=True):
            self.assertEqual(student_count('alpha'), 201)
        connect.assert_called_once_with(overrides={'tenant_id': 'alpha'})
        conn.cursor.return_value.execute.assert_called_once_with('SELECT COUNT(*) FROM studfulldetails')
        conn.cursor.return_value.close.assert_called_once()
        conn.close.assert_called_once()

    def test_student_database_failure_is_not_a_zero_count(self):
        with patch('database.get_db_connection', return_value=None), patch('tenant_config.is_multi_tenant_mode', return_value=True):
            self.assertIsNone(student_count('missing'))


if __name__ == '__main__':
    unittest.main()
