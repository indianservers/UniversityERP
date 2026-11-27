import os
os.environ.setdefault('ERP_AUTH_SECRET','leave-overlap-tests-only')
import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
import FacultyHRMRouter as hr
import faculty_leave_service as service
import faculty_attendance_service as attendance
from faculty_leave_domain import LeavePolicy
from datetime import date
from contextlib import ExitStack

class LeaveOverlapTests(unittest.TestCase):
    def metadata(self,conn):
        stack=ExitStack()
        stack.enter_context(patch.object(hr.database,'get_db_connection',return_value=conn))
        stack.enter_context(patch.object(hr,'get_leave_type_configs',return_value=[{'LeaveType':'QA Leave','RequiresApproval':1}]))
        stack.enter_context(patch.object(hr,'get_current_academic_year',return_value='2026-27'))
        stack.enter_context(patch.object(service,'resolve_policy',return_value=(None,LeavePolicy(effective_from=date(1900,1,1),enforce_balance=False))))
        stack.enter_context(patch.object(service,'calendar',return_value=([],[])))
        stack.enter_context(patch.object(service,'notify'))
        return stack
    def test_overlap_rejected_before_insert(self):
        conn=MagicMock(); cursor=conn.cursor.return_value
        cursor.fetchone.side_effect=[{'Facultyid':'QA'}, {'id':12}]
        payload=hr.LeaveApplicationPayload(faculty_id='QA',leave_type='QA Leave',from_date='2026-11-09',to_date='2026-11-10')
        with self.metadata(conn):
            with self.assertRaises(HTTPException) as caught:
                hr.create_leave_application(payload,{'role':'admin','username':'qa_admin'})
        self.assertEqual(caught.exception.status_code,409)
        self.assertFalse(any('INSERT INTO faculty_leave_applications' in call.args[0] for call in cursor.execute.call_args_list))
        conn.commit.assert_not_called()
        conn.close.assert_called_once()

    def test_nonoverlap_can_be_submitted(self):
        conn=MagicMock(); cursor=conn.cursor.return_value
        cursor.fetchone.side_effect=[{'Facultyid':'QA'},None,None]
        payload=hr.LeaveApplicationPayload(faculty_id='QA',leave_type='QA Leave',from_date='2026-11-11',to_date='2026-11-11')
        with self.metadata(conn):
            result=hr.create_leave_application(payload,{'role':'admin','username':'qa_admin'})
        self.assertEqual(result['status'],'success')
        conn.commit.assert_called_once()

    def test_approved_leave_is_default_attendance_without_overwriting_manual_status(self):
        conn=MagicMock();cursor=conn.cursor.return_value
        cursor.fetchall.side_effect=[[],[{'FacultyID':'QA','SessionMode':'Full Day'}],[]]
        with patch.object(hr.database,'get_db_connection',return_value=conn),patch.object(hr,'ensure_faculty_hrm_tables'),patch.object(hr,'get_faculty_list',return_value=[{'Facultyid':'QA'}]),patch.object(hr,'get_faculty_face_attendance_map',return_value={}),patch.object(attendance,'punches',return_value={}),patch.object(attendance,'policy_data',return_value={}),patch.object(attendance,'overrides',return_value={}),patch.object(attendance,'calendar_data',return_value=([],[])),patch.object(attendance,'effective_times',return_value={}),patch.object(attendance,'roster',return_value={}),patch.object(attendance,'sources',return_value={}),patch.object(attendance,'snapshot',return_value='revision'):
            result=hr.get_faculty_attendance_day('2026-11-09',{'role':'admin'})
        self.assertEqual(result['rows'][0]['attendance_status'],'On Leave')
        cursor.fetchall.side_effect=[[{'FacultyID':'QA','Leave':'On Duty'}],[{'FacultyID':'QA','SessionMode':'Full Day'}],[]]
        with patch.object(hr.database,'get_db_connection',return_value=conn),patch.object(hr,'ensure_faculty_hrm_tables'),patch.object(hr,'get_faculty_list',return_value=[{'Facultyid':'QA'}]),patch.object(hr,'get_faculty_face_attendance_map',return_value={}),patch.object(attendance,'punches',return_value={}),patch.object(attendance,'policy_data',return_value={}),patch.object(attendance,'overrides',return_value={}),patch.object(attendance,'calendar_data',return_value=([],[])),patch.object(attendance,'effective_times',return_value={}),patch.object(attendance,'roster',return_value={}),patch.object(attendance,'sources',return_value={}),patch.object(attendance,'snapshot',return_value='revision'):
            result=hr.get_faculty_attendance_day('2026-11-09',{'role':'admin'})
        self.assertEqual(result['rows'][0]['attendance_status'],'On Duty')
