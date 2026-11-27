import inspect
import os
import unittest
from unittest.mock import MagicMock, patch
os.environ.setdefault('ERP_AUTH_SECRET', 'academic-year-tests-only')
from fastapi import HTTPException
import AdminRouter as admin


class CurrentAcademicYearTests(unittest.TestCase):
    def test_database_lookup_runs_outside_async_event_loop(self):
        self.assertFalse(inspect.iscoroutinefunction(admin.get_current_academic_year))

    def test_returns_only_the_configured_year_and_releases_connection(self):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {'AcademicYear': '2026-27'}
        with patch.object(admin.database, 'get_db_connection', return_value=conn):
            self.assertEqual(admin.get_current_academic_year()['data']['AcademicYear'], '2026-27')
        cursor.execute.assert_called_once_with('SELECT AcademicYear FROM academicyear LIMIT 1')
        cursor.close.assert_called_once()
        conn.close.assert_called_once()

    def test_unavailable_database_returns_clear_error(self):
        with patch.object(admin.database, 'get_db_connection', return_value=None):
            with self.assertRaises(HTTPException) as error:
                admin.get_current_academic_year()
        self.assertEqual(error.exception.status_code, 503)

    def test_query_failure_still_releases_connection(self):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.execute.side_effect = RuntimeError('database unavailable')
        with patch.object(admin.database, 'get_db_connection', return_value=conn):
            with self.assertRaises(RuntimeError):
                admin.get_current_academic_year()
        cursor.close.assert_called_once()
        conn.close.assert_called_once()
