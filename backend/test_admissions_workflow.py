import os
os.environ.setdefault('ERP_AUTH_SECRET', 'admissions-unit-tests-only')

import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

import AddStudent
import AdmissionsWorkflow as workflow


class AdmissionsTransactions(unittest.TestCase):
    def student(self):
        values = {name: (0 if field.annotation in (int, float) else '')
                  for name, field in AddStudent.StudentPayload.model_fields.items() if field.is_required()}
        values.update(StudId='NEW', StudAdmno='ADM', StudName='Child', StudCourse='Class 6',
                      StudSection='A', StudSex='Male')
        return AddStudent.StudentPayload(**values)

    def test_failure_after_student_insert_rolls_back_student_fees_and_lead(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = (1,)
        lead = dict(status='won', archived=0, converted_student_id=None,
                    admission_number='ADM', class_interest='Class 6', academic_year='2026-27')
        def fail_after_insert(cursor, payload):
            cursor.execute('INSERT INTO studfulldetails (Stud_ID) VALUES (%s)', (payload.StudId,))
            raise RuntimeError('fee insert failed')
        with patch.object(AddStudent.database, 'get_db_connection', return_value=conn), \
             patch.object(AddStudent, '_assert_student_setup_ready', return_value={'current_academic_year':'2026-27'}), \
             patch.object(AddStudent, 'ensure_fee_audit_table'), \
             patch('subscription_policy.require_capacity'), \
             patch.object(workflow, 'lock_lead', return_value=lead), \
             patch.object(AddStudent, '_raise_if_student_identity_exists'), \
             patch.object(AddStudent, '_insert_student_with_cursor', side_effect=fail_after_insert), \
             patch.object(AddStudent.traceback, 'print_exc'):
            with self.assertRaises(HTTPException):
                AddStudent._save_students([self.student()], admission_lead_id=1)
        conn.rollback.assert_called_once()
        conn.commit.assert_not_called()
        conn.close.assert_called_once()
        self.assertFalse(any('SET converted_student_id' in str(call) for call in conn.cursor.return_value.execute.call_args_list))

    def test_repeated_conversion_does_not_insert_or_assign_fees(self):
        conn = MagicMock()
        with patch.object(AddStudent.database, 'get_db_connection', return_value=conn), \
             patch.object(AddStudent, '_assert_student_setup_ready', return_value={}), \
             patch.object(AddStudent, 'ensure_fee_audit_table'), \
             patch.object(workflow, 'lock_lead', return_value=dict(status='won', archived=0, converted_student_id='NEW')), \
             patch.object(AddStudent, '_insert_student_with_cursor') as insert:
            result = AddStudent._save_students([self.student()], admission_lead_id=1)
        self.assertTrue(result['already_converted'])
        insert.assert_not_called()
        conn.commit.assert_not_called()
        conn.close.assert_called_once()

    def test_old_followup_edit_cannot_replace_newer_schedule(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchall.return_value = [dict(id=20, next_stage='closing', next_follow_up_date='2026-11-12')]
        workflow.sync_latest_followup(conn, 1, changed_id=10)
        self.assertFalse(any(call.args[0].lstrip().startswith('UPDATE ') for call in conn.cursor.return_value.execute.call_args_list))


if __name__ == '__main__':
    unittest.main()
