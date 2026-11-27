import os
os.environ.setdefault('ERP_AUTH_SECRET', 'parent-attendance-tests-only')
import unittest
from ParentRouter import _build_period_attendance

class AttendanceCursor:
    def execute(self, query, params):
        self.query = query
    def fetchall(self):
        if 'Stud_Attendance_Course' in self.query:
            return [{'On_Date': f'2026-11-{day:02}', 'Hours': 8} for day in (2, 3, 4, 6)]
        return []

class ParentAttendanceDatesTests(unittest.TestCase):
    def test_nonconsecutive_working_dates_are_preserved(self):
        result = _build_period_attendance(AttendanceCursor(), 'Class 6', 'A', 'QA', '2026-27')
        self.assertEqual(result['working_dates'], ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-06'])
        self.assertEqual(result['total_working_days'], 4)
        self.assertEqual(result['total_present_days'], 4)
        self.assertEqual(result['percentage'], 100)
