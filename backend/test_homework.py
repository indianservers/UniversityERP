"""Homework planning and attachment boundary regression tests (no database writes)."""
import base64
import os
import unittest
os.environ.setdefault('ERP_AUTH_SECRET', 'homework-unit-tests-only')
from fastapi import HTTPException
from AssignmentTrackerRouter import CreateAssignmentPayload, occurrence_dates, normalize_attachments, staff_scope


class HomeworkPlanningTests(unittest.TestCase):
    def payload(self, **changes):
        return CreateAssignmentPayload(**dict(course='Class 6', section='A', assignment_date='2026-11-06', due_date='2026-11-08', **changes))

    def test_daily_repeats_keep_due_offset(self):
        dates = occurrence_dates(self.payload(repeat='daily', repeat_until='2026-11-08'))
        self.assertEqual(dates, [('2026-11-06','2026-11-08'),('2026-11-07','2026-11-09'),('2026-11-08','2026-11-10')])

    def test_weekly_repeats_stop_at_end(self):
        self.assertEqual(len(occurrence_dates(self.payload(repeat='weekly', repeat_until='2026-11-20'))), 3)

    def test_monthly_preserves_anchor_day(self):
        p = CreateAssignmentPayload(course='6',section='A',assignment_date='2028-01-31',due_date='2028-01-31',repeat='monthly',repeat_until='2028-03-31')
        self.assertEqual([d[0] for d in occurrence_dates(p)], ['2028-01-31','2028-02-29','2028-03-31'])

    def test_invalid_repeat_and_year_goal_recurrence(self):
        for changes in [dict(repeat='daily',repeat_until='2028-11-06'),dict(period='year_goal',repeat='weekly',repeat_until='2026-12-01'),dict(repeat='daily'),dict(period='unknown')]:
            with self.subTest(changes=changes), self.assertRaises(HTTPException):
                occurrence_dates(self.payload(**changes))

    def test_attachment_size_uses_decoded_content(self):
        file = dict(name='answer.txt',size=0,data_url='data:text/plain;base64,'+base64.b64encode(b'answers').decode())
        self.assertEqual(normalize_attachments([file])[0]['size'], 7)

    def test_active_content_and_forged_sizes_rejected(self):
        for url in ['javascript:alert(1)','data:image/svg+xml;base64,PHN2Zz4=','data:text/plain;base64,!!!','data:text/plain;base64,'+base64.b64encode(b'x'*2_500_001).decode()]:
            with self.subTest(url=url[:50]), self.assertRaises(HTTPException):
                normalize_attachments([dict(name='file.png',size=1,data_url=url)])
        with self.assertRaises(HTTPException):
            normalize_attachments([{}]*6)

    def test_unknown_staff_role_is_scoped_and_never_admin(self):
        clause, params = staff_scope({'role':'unknown','username':'test'})
        self.assertIn('EXISTS', clause)
        self.assertIn('academic_year', clause)
        self.assertEqual(params,['test'])
        self.assertEqual(staff_scope({'role':'admin'}), ('1=1',[]))


class HomeworkReadSafetyTests(unittest.TestCase):
    def test_safe_mode_does_not_backfill_notes_during_reads(self):
        from unittest.mock import MagicMock, patch
        import AssignmentTrackerRouter as homework
        connection = MagicMock()
        with patch.object(homework.database, 'is_production_safe_mode', return_value=True):
            homework.ensure_assignment_tracker_tables(connection)
        connection.cursor.assert_not_called()
        connection.commit.assert_not_called()


if __name__ == '__main__':
    unittest.main()
