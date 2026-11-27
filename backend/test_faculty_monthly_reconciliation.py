import os
os.environ.setdefault('ERP_AUTH_SECRET', 'faculty-reconciliation-tests-only')
import unittest
from datetime import date
from unittest.mock import MagicMock, patch
import FacultyHRMRouter as hr


class FacultyMonthlyReconciliationTests(unittest.TestCase):
    def monthly(self, manual):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchall.side_effect = [manual, [
            {'FacultyID': 'QA', 'OnDate': date(2026, 11, 2), 'Leave': 'Present'},
            {'FacultyID': 'QA', 'OnDate': date(2026, 11, 3), 'Leave': 'Half Day'},
            {'FacultyID': 'QA', 'OnDate': date(2026, 11, 4), 'Leave': 'Absent'},
        ], []]
        with patch.object(hr.database, 'get_db_connection', return_value=conn), \
                patch.object(hr, 'ensure_faculty_hrm_tables'), \
                patch.object(hr, 'get_faculty_list', return_value=[{'Facultyid': 'QA'}]):
            return hr.get_faculty_monthly_attendance('2026-27', 6, {'role': 'admin'})

    def test_every_daily_entry_contributes_to_monthly_fallback(self):
        result = self.monthly([])
        self.assertEqual(result['working_days']['2026-11'], 3)
        self.assertEqual(result['rows'][0]['months']['2026-11'], 1.5)
        self.assertEqual(result['rows'][0]['month_sources']['2026-11'], 'daily')

    def test_manual_monthly_override_is_not_overwritten_by_daily_entries(self):
        result = self.monthly([{'FacultyID': 'QA', 'MonthKey': '2026-11', 'WorkingDays': 20, 'PresentDays': 18}])
        self.assertEqual(result['working_days']['2026-11'], 20)
        self.assertEqual(result['rows'][0]['months']['2026-11'], 18)
        self.assertEqual(result['rows'][0]['month_sources']['2026-11'], 'manual')
