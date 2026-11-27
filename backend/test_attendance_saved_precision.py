import unittest
import os
os.environ.setdefault('ERP_AUTH_SECRET', 'saved-attendance-precision-tests-only')
from fastapi import HTTPException
from StudentAttendanceRouter import validate_month_number


class SavedAttendancePrecisionTests(unittest.TestCase):
    month = {'label': 'November 2026', 'max_days': 30}

    def test_unchanged_period_derived_value_is_preserved(self):
        self.assertEqual(validate_month_number(5.66, self.month, 'Present days', 5.66), 5.66)

    def test_new_fraction_still_requires_half_days(self):
        for saved in (None, 5.66):
            with self.assertRaises(HTTPException):
                validate_month_number(5.67, self.month, 'Present days', saved)
        self.assertEqual(validate_month_number(5.5, self.month, 'Present days', 5.66), 5.5)

    def test_saved_value_does_not_bypass_range_checks(self):
        for value in (-0.16, 30.16):
            with self.assertRaises(HTTPException):
                validate_month_number(value, self.month, 'Present days', value)
