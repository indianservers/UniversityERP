import os
os.environ.setdefault('ERP_AUTH_SECRET', 'faculty-lifecycle-unit-test-secret')
import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
from pydantic import ValidationError
import FacultyHRMRouter as hr


class FacultyLifecycleTests(unittest.TestCase):
    def change(self, revision=None, active=False, exists=True):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {'Facultyid': 'QA'} if exists else None
        profile = {'faculty_id': 'QA', 'active': True, 'academic_data': {'skills': [{'name': 'Science'}]}}
        payload = hr.FacultyStatusPayload(active=active, reason='  End of appointment  ', expected_revision=revision or hr.faculty_profile_revision(profile))
        with patch.object(hr.database, 'get_db_connection', return_value=conn), patch.object(hr, 'get_faculty_profile', return_value=profile):
            try:
                result = hr.update_faculty_status('QA', payload, {'username': 'reviewer'})
            except HTTPException as error:
                result = error
        return conn, cursor, result

    def test_status_change_only_writes_status_and_its_audit_in_one_transaction(self):
        conn, cursor, result = self.change()
        self.assertEqual(result['status'], 'success')
        writes = [(call.args[0], call.args[1]) for call in cursor.execute.call_args_list if call.args[0].strip().startswith(('UPDATE', 'INSERT'))]
        self.assertEqual(len(writes), 2)
        self.assertIn('UPDATE faculty SET Active=', writes[0][0])
        self.assertEqual(writes[0][1], (0, 'QA'))
        self.assertEqual(writes[1][1], ('QA', 1, 0, 'End of appointment', 'reviewer'))
        conn.commit.assert_called_once()
        conn.rollback.assert_not_called()
        conn.close.assert_called_once()

    def test_stale_or_redundant_status_changes_never_write(self):
        for options in ({'revision': 'stale'}, {'active': True}, {'exists': False}):
            with self.subTest(options=options):
                conn, cursor, error = self.change(**options)
                self.assertEqual(error.status_code, 404 if options.get('exists') is False else 409)
                self.assertFalse(any(call.args[0].strip().startswith(('UPDATE', 'INSERT')) for call in cursor.execute.call_args_list))
                conn.commit.assert_not_called()
                conn.rollback.assert_called_once()

    def test_blank_reasons_cannot_bypass_validation(self):
        with self.assertRaises(ValidationError):
            hr.FacultyStatusPayload(active=False, reason='   ', expected_revision='revision')

    def test_audit_failure_rolls_back_the_status_change(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = {'Facultyid': 'QA'}
        profile = {'faculty_id': 'QA', 'active': True}
        with patch.object(hr.database, 'get_db_connection', return_value=conn), patch.object(hr, 'get_faculty_profile', return_value=profile), patch.object(hr, 'record_faculty_status_change', side_effect=RuntimeError('Audit unavailable')):
            with self.assertRaises(RuntimeError):
                hr.update_faculty_status('QA', hr.FacultyStatusPayload(active=False, reason='Appointment ended', expected_revision=hr.faculty_profile_revision(profile)), {'username': 'admin'})
        conn.commit.assert_not_called()
        conn.rollback.assert_called_once()

    def test_archive_search_is_paginated_and_returns_no_snapshot_payload(self):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {'total': 21}
        cursor.fetchall.return_value = [{'Archive_ID': 1, 'FacultyID': 'QA'}]
        with patch.object(hr.database, 'get_db_connection', return_value=conn):
            result = hr.list_faculty_archives(search=' QA ', limit=20, offset=20, user={'role': 'admin'})
        self.assertEqual(result['total'], 21)
        self.assertEqual(cursor.execute.call_args.args[1], ('%QA%', '%QA%', 20, 20))
        self.assertNotIn('Payload_JSON', cursor.execute.call_args.args[0])
        conn.close.assert_called_once()

    def test_status_changes_from_profile_editor_also_record_history(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = {'Facultyid': 'QA'}
        current = {'faculty_id': 'QA', 'first_name': 'Teacher', 'active': True, 'academic_data': {'skills': [{'name': 'Science'}]}}
        with patch.object(hr.database, 'get_db_connection', return_value=conn), patch.object(hr, 'ensure_faculty_hrm_tables'), patch.object(hr, 'get_faculty_profile', return_value=current), patch.object(hr, 'save_faculty_profile') as save, patch.object(hr, 'record_faculty_status_change') as record:
            hr.update_faculty_profile('QA', hr.FacultyProfilePayload(faculty_id='QA', first_name='Teacher', active=False), {'username': 'editor'})
        record.assert_called_once_with(conn.cursor.return_value, 'QA', True, False, 'Status changed in profile editor', {'username': 'editor'})
        self.assertEqual(save.call_args.args[1].academic_data, current['academic_data'])
        conn.commit.assert_called_once()


if __name__ == '__main__':
    unittest.main()
