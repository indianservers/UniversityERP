"""Pure reminder policy tests; no database or background worker."""
from datetime import datetime, date, timezone
import unittest
from zoneinfo import ZoneInfo
from homework_reminders import reminder_kind, in_quiet_hours, validate_settings


class HomeworkReminderPolicyTests(unittest.TestCase):
    def test_due_windows(self):
        day=date(2026,11,6)
        self.assertEqual(reminder_kind('2026-11-07','assigned',day),'due_tomorrow')
        self.assertEqual(reminder_kind('2026-11-06','needs_correction',day),'due_today')
        self.assertEqual(reminder_kind('2026-11-05','processing',day),'overdue')
        self.assertIsNone(reminder_kind('2026-11-08','assigned',day))
        self.assertIsNone(reminder_kind('bad','assigned',day))

    def test_completed_and_paused_work_excluded(self):
        for status in ['completed','reviewed','submitted','on_hold']:
            self.assertIsNone(reminder_kind('2026-11-01',status,date(2026,11,6)))

    def test_quiet_hours_cross_midnight_and_boundary(self):
        for hours in ['21:00-07:00','9 PM - 7 AM','9PM – 7AM']:
            self.assertTrue(in_quiet_hours(hours,datetime(2026,11,6,23)))
            self.assertTrue(in_quiet_hours(hours,datetime(2026,11,6,6,59)))
            self.assertFalse(in_quiet_hours(hours,datetime(2026,11,6,7)))
            self.assertFalse(in_quiet_hours(hours,datetime(2026,11,6,12)))

    def test_quiet_hours_same_day_and_invalid(self):
        self.assertTrue(in_quiet_hours('10:00-12:00',datetime(2026,11,6,11)))
        self.assertFalse(in_quiet_hours('',datetime(2026,11,6,11)))
        self.assertTrue(in_quiet_hours('unrecognized',datetime(2026,11,6,11)))
        self.assertTrue(in_quiet_hours('08:00-08:00',datetime(2026,11,6,11)))

    def test_school_day_uses_timezone(self):
        local=datetime(2026,11,5,20,tzinfo=timezone.utc).astimezone(ZoneInfo('Asia/Kolkata'))
        self.assertEqual(local.date(),date(2026,11,6))
        self.assertEqual(reminder_kind('2026-11-06','pending',local.date()),'due_today')

    def test_settings_validation(self):
        validate_settings('08:00','Asia/Kolkata')
        for time,zone in [('8:00','Asia/Kolkata'),('24:00','Asia/Kolkata'),('08:00','No/SuchZone')]:
            with self.assertRaises(ValueError):validate_settings(time,zone)


if __name__=='__main__':unittest.main()
