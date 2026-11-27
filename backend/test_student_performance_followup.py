import os
os.environ.setdefault('ERP_AUTH_SECRET', 'student-performance-followup-tests-only')
import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
from pydantic import ValidationError
from student_performance_plan import PerformancePlan, decode_plan, performance_scope
from FacultyHRMRouter import FacultyWorkflowTaskPayload, create_faculty_workflow_task, get_faculty_workflow_board
import MegaCommunicationRouter as comm


class PerformanceFollowupTests(unittest.TestCase):
    def plan(self, **changes):
        values=dict(kind='goal',student_id='S1',academic_year='2026-27',course='X',section='A',overall_target=90,
                    subject_targets={'Maths':95},baseline_exam='FA-I',target_exam='SA-I',baseline_score=80,
                    start_date='2026-11-10',review_date='2026-11-20',target_date='2026-12-01')
        return PerformancePlan(**{**values,**changes})

    def test_structured_roundtrip_and_non_latin_evidence(self):
        plan=self.plan(evidence='తెలుగు practice completed',review_frequency='Fortnightly')
        restored=decode_plan(plan.model_dump_json())
        self.assertEqual(restored['subject_targets'],{'Maths':95})
        self.assertEqual(restored['review_frequency'],'Fortnightly')
        self.assertEqual(restored['evidence'],plan.evidence)

    def test_dates_targets_and_nonfinite_values_rejected(self):
        for changes in [dict(review_date='2027-01-01'),dict(overall_target=101),dict(subject_targets={'Maths':-2}),dict(overall_target=float('nan'))]:
            with self.subTest(changes=changes),self.assertRaises(ValidationError):self.plan(**changes)

    def test_legacy_scope_preserved_and_long_ids_fit_column(self):
        self.assertEqual(performance_scope('S1','2026-27'),'StudentPerformance:S1:2026-27')
        self.assertLessEqual(len(performance_scope('S'*45,'2026-2027')),60)
        self.assertNotEqual(performance_scope('S1','2026-27'),performance_scope('S1','2025-26'))

    def test_exam_manager_cannot_read_hr_board_or_create_general_task(self):
        with self.assertRaises(HTTPException) as error:get_faculty_workflow_board(source='',user={'role':'examsmanager'})
        self.assertEqual(error.exception.status_code,403)
        with self.assertRaises(HTTPException) as error:create_faculty_workflow_task(FacultyWorkflowTaskPayload(task_title='Other HR task'),{'role':'examsmanager'})
        self.assertEqual(error.exception.status_code,403)

    def message(self, **changes):
        values=dict(academic_year='2026-27',audience='parent',channel='portal',message='Performance review',source_type='student_performance',recipients=[comm.QueueRecipientPayload(stud_id='S1',course='X',section='A',exam_name='FA-I',parent_username='linked_parent')])
        return comm.QueueCreatePayload(**{**values,**changes})

    def test_parent_delivery_requires_explicit_confirmation(self):
        with patch.object(comm.database,'get_db_connection') as database, self.assertRaises(HTTPException) as error:
            comm.add_to_queue(self.message(),{'role':'admin'})
        self.assertEqual(error.exception.status_code,422);database.assert_not_called()

    def test_wrong_contact_rejected_before_inserting_queue(self):
        conn=MagicMock()
        with patch.object(comm.database,'get_db_connection',return_value=conn),patch.object(comm,'ensure_mega_communication_tables'),patch.object(comm,'preview_exam_results',return_value={'rows':[{'parent_contacts':[{'parent_username':'different_parent'}]}]}),self.assertRaises(HTTPException) as error:
            comm.add_to_queue(self.message(confirmed=True),{'role':'admin','username':'qa'})
        self.assertEqual(error.exception.status_code,422)
        self.assertFalse(any('INSERT INTO mega_communication_queue' in str(call) for call in conn.cursor.return_value.execute.call_args_list))

    def test_confirmed_draft_uses_existing_queue_without_dispatch(self):
        conn=MagicMock();conn.cursor.return_value.lastrowid=123
        with patch.object(comm.database,'get_db_connection',return_value=conn),patch.object(comm,'ensure_mega_communication_tables'),patch.object(comm,'preview_exam_results',return_value={'rows':[{'parent_contacts':[{'parent_username':'linked_parent'}]}]}):
            result=comm.add_to_queue(self.message(confirmed=True,status='draft'),{'role':'admin','username':'qa'})
        self.assertEqual(result['queue_ids'],[123]);conn.commit.assert_called_once()


if __name__=='__main__':unittest.main()
