import unittest
import os
os.environ.setdefault('ERP_AUTH_SECRET', 'approved-leave-reconciliation-tests-only')
from unittest.mock import MagicMock, patch
from faculty_leave_reconciliation import reconcile_rows, leave_days_in_range, approved_status

class ApprovedLeaveReconciliationTests(unittest.TestCase):
    leave={'FacultyID':'QA','FromDate':'2026-11-10','ToDate':'2026-11-12','SessionMode':'Half Day','Status':'Approved'}
    def test_multi_date_half_day_matches_application_duration(self):
        rows=reconcile_rows([], [self.leave])
        self.assertEqual([r['Leave'] for r in rows],['On Leave','On Leave','Half Day'])
        self.assertEqual(leave_days_in_range(self.leave,'2026-06-01','2027-05-31'),2.5)
    def test_manual_attendance_is_preserved(self):
        rows=reconcile_rows([{'FacultyID':'QA','OnDate':'2026-11-10','Leave':'Present'}],[self.leave])
        self.assertEqual(rows[0]['Leave'],'Present')
    def test_pending_and_cancelled_do_not_create_attendance(self):
        for status in ('Pending','Rejected','Cancelled'):
            self.assertEqual(reconcile_rows([],[{**self.leave,'Status':status}]),[])
    def test_year_clipping_and_half_day_at_range_end(self):
        self.assertEqual(leave_days_in_range(self.leave,'2027-06-01','2028-05-31'),0)
        self.assertEqual(leave_days_in_range(self.leave,'2026-11-10','2026-11-11'),2)
        self.assertEqual(leave_days_in_range(self.leave,'2026-11-12','2026-11-12'),.5)

    def test_approved_duty_and_wfh_remain_present_statuses(self):
        for kind, expected in [('On Duty','On Duty'),('Work From Home','Work From Home')]:
            self.assertEqual(approved_status({**self.leave,'LeaveType':kind,'SessionMode':'Full Day'},'2026-11-10'),expected)

    def test_summary_binds_iso_strings_for_legacy_varchar_dates(self):
        import FacultyHRMRouter as hr
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchall.side_effect = [[], [{**self.leave, 'FromDate': '2027-05-10', 'ToDate': '2027-05-12'}]]
        with patch.object(hr.database, 'get_db_connection', return_value=conn), patch.object(hr, 'ensure_faculty_hrm_tables'), patch.object(hr, 'get_faculty_list', return_value=[{'Facultyid': 'QA'}]):
            result = hr.get_faculty_attendance_summary(None, '2027-05', {'role': 'admin'})
        self.assertEqual(result['summary'][0]['leave_days'], 2.5)
        args = cursor.execute.call_args_list[1].args
        self.assertEqual(args[1], ('2027-05-31', '2027-05-01'))
