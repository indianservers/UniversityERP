"""Real MySQL integration tests; inherit the existing disposable tenant fixture."""
from datetime import date
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from uuid import uuid4
import threading
import unittest
from fastapi import HTTPException
from test_faculty_leave_workflows import LeaveDatabase, ADMIN, TEACHER, OTHER
import FacultyHRMRouter as hr
import FacultyAttendanceWorkflowRouter as api
import faculty_attendance_service as service
from faculty_attendance_domain import lateness, derive_periods

REVIEWER={'username':'reviewer','role':'admin'}
DAY='2026-11-10'


class AttendanceIntegration(LeaveDatabase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        import FaceAttendanceRouter as face
        import TimetableBuilderV2Router as timetable
        with cls.connect() as conn:
            face.ensure_face_attendance_tables(conn)
            timetable.ensure_timetable_v2_tables(conn)

    def setUp(self):
        super().setUp()
        for table in ['faculty_attendance_corrections','faculty_attendance_schedule_overrides','faculty_attendance_periods','faculty_monthly_attendance','biofacultyattendance','faculty_hr_policies','faculty_status_history','face_attendance_records','face_attendance_users','face_attendance_devices','timetable2_saved_slots','timetable2_teachers']:
            self.execute('DELETE FROM '+table)
        self.today=patch.object(service,'today',return_value=date(2026,11,10));self.today.start();self.addCleanup(self.today.stop)

    def load(self):
        result=hr.get_faculty_attendance_day(DAY,ADMIN);result['rows'].sort(key=lambda r:r['Facultyid']);return result

    def save(self,marks,revision=None,reason='Reviewed attendance'):
        return hr.save_faculty_attendance(hr.SaveAttendancePayload(on_date=DAY,rows=[dict(faculty_id=fid,status=s) for fid,s in marks.items()],expected_revision=revision or self.load()['revision'],reason=reason),ADMIN)

    def correction(self,**changes):
        data=dict(faculty_id='F1',on_date=DAY,status='Absent',reason='Correct recorded status',client_key=uuid4().hex,expected_revision=self.load()['revision'])
        data.update(changes)
        return api.request_correction(api.Correction(**data),ADMIN)

    def decision(self,cid,status='Approved',user=REVIEWER,revision=1):
        return api.decide(cid,api.Decision(status=status,expected_revision=revision,reason='Reviewed against register'),user)

    def test_unmarked_not_present(self):
        self.assertTrue(all(r['attendance_status']=='Unmarked' for r in self.load()['rows']))

    def test_present_persistence(self):
        self.save({'F1':'Present'});self.assertEqual(self.load()['rows'][0]['attendance_status'],'Present')

    def test_absent_persistence(self):
        self.save({'F1':'Absent'});self.assertEqual(self.load()['rows'][0]['attendance_status'],'Absent')

    def test_mixed_and_unmarked(self):
        self.save({'F1':'Present','F2':'Absent'});self.assertEqual({r['attendance_status'] for r in self.load()['rows']},{'Present','Absent','Unmarked'})

    def test_partial_save_preserves_hidden_faculty(self):
        self.save({'F1':'Present'});self.save({'F2':'Absent'});self.assertEqual(self.load()['rows'][0]['attendance_status'],'Present')

    def test_missing_revision_rejected(self):
        self.error(428,hr.save_faculty_attendance,hr.SaveAttendancePayload(on_date=DAY,rows=[]),ADMIN)

    def test_stale_revision_rejected(self):
        rev=self.load()['revision'];self.save({'F1':'Present'});self.error(409,self.save,{'F2':'Absent'},rev)

    def test_concurrent_writers_one_wins(self):
        rev=self.load()['revision'];barrier=threading.Barrier(2)
        def worker(fid):
            barrier.wait()
            try:self.save({fid:'Present'},rev);return 200
            except HTTPException as e:return e.status_code
        with ThreadPoolExecutor(2) as pool:self.assertEqual(sorted(pool.map(worker,['F1','F2'])),[200,409])

    def test_saved_edit_queues_not_overwrites(self):
        self.save({'F1':'Present'});result=self.save({'F1':'Absent'});self.assertEqual(len(result['correction_ids']),1);self.assertEqual(self.load()['rows'][0]['attendance_status'],'Present')

    def test_correction_approval(self):
        self.save({'F1':'Present'});cid=self.correction()['id'];self.decision(cid);self.assertEqual(self.load()['rows'][0]['attendance_status'],'Absent')

    def test_correction_rejection(self):
        self.save({'F1':'Present'});cid=self.correction()['id'];self.decision(cid,'Rejected');self.assertEqual(self.load()['rows'][0]['attendance_status'],'Present')

    def test_self_approval_denied(self):
        self.error(403,self.decision,self.correction()['id'],user=ADMIN)

    def test_duplicate_decision_rejected(self):
        cid=self.correction()['id'];self.decision(cid);self.error(409,self.decision,cid)

    def test_unauthorized_mark_denied(self):
        self.error(403,hr.save_faculty_attendance,hr.SaveAttendancePayload(on_date=DAY,rows=[],expected_revision=self.load()['revision']),TEACHER)

    def test_teacher_reads_only_own_record(self):
        self.assertEqual([r['Facultyid'] for r in hr.get_faculty_attendance_day(DAY,TEACHER)['rows']],['F1'])

    def test_teacher_cannot_request_for_other(self):
        payload=api.Correction(faculty_id='F2',on_date=DAY,status='Present',reason='Wrong faculty',client_key=uuid4().hex,expected_revision=self.load()['revision'])
        self.error(403,api.request_correction,payload,TEACHER)

    def test_reason_required_for_correction(self):
        self.save({'F1':'Present'});self.error(422,self.save,{'F1':'Absent'},reason='')

    def test_invalid_status_atomic(self):
        self.error(422,self.save,{'F1':'Present','F2':'Fake'});self.assertTrue(all(r['attendance_status']=='Unmarked' for r in self.load()['rows']))

    def test_unknown_faculty_denied(self):self.error(422,self.save,{'UNKNOWN':'Present'})

    def test_duplicate_faculty_denied(self):
        p=hr.SaveAttendancePayload(on_date=DAY,rows=[dict(faculty_id='F1',status='Present')]*2,expected_revision=self.load()['revision'])
        self.error(422,hr.save_faculty_attendance,p,ADMIN)

    def test_backdated_requires_reason(self):
        p=hr.SaveAttendancePayload(on_date='2026-11-09',rows=[dict(faculty_id='F1',status='Present')],expected_revision=service.day('2026-11-09',ADMIN)['revision'])
        self.error(422,hr.save_faculty_attendance,p,ADMIN)

    def test_approved_leave_reflected(self):
        result=self.create(from_date=DAY,to_date=DAY);self.decide(result['id']);self.assertEqual(self.load()['rows'][0]['attendance_status'],'On Leave')

    def test_pending_leave_stays_unmarked(self):
        self.create(from_date=DAY,to_date=DAY);self.assertEqual(self.load()['rows'][0]['attendance_status'],'Unmarked')

    def test_cancelled_leave_stays_unmarked(self):
        self.decide(self.create(from_date=DAY,to_date=DAY)['id'],'Cancelled');self.assertEqual(self.load()['rows'][0]['attendance_status'],'Unmarked')

    def test_half_day_leave(self):
        self.decide(self.create(from_date=DAY,to_date=DAY,session_mode='Half Day')['id']);self.assertEqual(self.load()['rows'][0]['attendance_status'],'Half Day')

    def test_leave_overlap_flags_conflict(self):
        self.save({'F1':'Present'});self.decide(self.create(from_date=DAY,to_date=DAY)['id']);self.assertTrue(self.load()['rows'][0]['leave_conflict'])

    def test_holiday_not_absence(self):
        self.execute("INSERT INTO faculty_holidays(HolidayDate,Title) VALUES(%s,'Holiday')",(DAY,));self.assertEqual(self.load()['rows'][0]['attendance_status'],'Holiday')

    def test_calendar_unknown_not_all_workdays(self):
        data=service.analytics(DAY,DAY,ADMIN);self.assertIsNone(data['trend'][0]['percentage'])

    def test_configured_sunday_excluded(self):
        self.policy(weekly_off=[6]);data=service.analytics('2026-11-15','2026-11-15',ADMIN);self.assertEqual(data['trend'][0]['eligible'],0)

    def test_department_filter(self):
        data=service.analytics(DAY,DAY,ADMIN,department='Arts');self.assertEqual([c['faculty_id'] for c in data['cells']],['F2'])

    def test_status_filter(self):
        self.save({'F1':'Present'});data=service.analytics(DAY,DAY,ADMIN,status='Present');self.assertEqual(len(data['cells']),1)

    def test_source_filter(self):
        self.save({'F1':'Present'});self.assertEqual(len(service.analytics(DAY,DAY,ADMIN,source='manual')['cells']),1)

    def test_audit_contains_original_and_revised(self):
        self.save({'F1':'Present'});cid=self.correction()['id'];self.decision(cid)
        logs=self.execute("SELECT Action,PreviousJSON,UpdatedJSON FROM faculty_leave_audit WHERE LEFT(Action,11)='attendance_'",fetch=True)
        self.assertIn('attendance_correction_approved',[r['Action'] for r in logs]);self.assertGreaterEqual(len(logs),3)

    def test_effective_time_correction_preserves_raw_punches(self):
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'09:40'),(2,'F1',%s,'16:00')",(DAY,DAY))
        cid=self.correction(status='Present',in_time='09:00',out_time='16:00')['id'];self.decision(cid)
        self.assertEqual(self.load()['rows'][0]['late_minutes'],0)
        self.assertEqual(len(self.execute('SELECT * FROM biofacultyattendance',fetch=True)),2)

    def test_missing_checkin_not_absent(self):self.assertTrue(self.load()['rows'][0]['missing_checkin'])

    def test_duplicate_punch_review(self):
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'09:00'),(2,'F1',%s,'09:00')",(DAY,DAY))
        row=self.load()['rows'][0];self.assertEqual(row['duplicate_punches'],1);self.assertTrue(row['missing_checkout'])

    def test_policy_grace_from_hr_setup(self):
        self.execute("INSERT INTO faculty_hr_policies(FacultyID,ShiftStart,ShiftEnd,GraceMinutes) VALUES('F1','10:00','17:00',5)")
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'10:08')",(DAY,))
        self.assertEqual(self.load()['rows'][0]['late_minutes'],3)

    def test_schedule_exception_audited(self):
        api.save_schedule(api.Schedule(faculty_id='F1',on_date=DAY,shift_start='11:00',shift_end='18:00',grace_minutes=0,late_exempt=True,reason='Approved late permission',expected_revision=self.load()['revision']),ADMIN)
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'12:00')",(DAY,));self.assertEqual(self.load()['rows'][0]['late_minutes'],0)

    def test_period_unmarked_not_present(self):self.assertEqual(hr.get_faculty_period_attendance(DAY,8,ADMIN)['rows'][0]['periods']['1'],'Unmarked')

    def test_partial_periods_do_not_imply_day(self):
        p=hr.SaveFacultyPeriodAttendancePayload(on_date=DAY,period_count=2,rows=[dict(faculty_id='F1',periods={'1':'Present','2':'Unmarked'})],expected_revision=self.load()['revision'])
        hr.save_faculty_period_attendance(p,ADMIN);self.assertEqual(self.load()['rows'][0]['attendance_status'],'Unmarked')

    def test_monthly_revision_and_validation(self):
        with service.read() as c:rev=service.monthly_revision(c,'2026-27',6)
        p=hr.SaveFacultyMonthlyAttendancePayload(academic_year='2026-27',faculty_months={'F1':{'2026-11':21}},working_days={'2026-11':20},expected_revision=rev)
        self.error(422,hr.save_faculty_monthly_attendance,p,ADMIN)

    def test_revision_changes_on_pending_correction(self):
        before=self.load()['revision'];self.correction();self.assertNotEqual(before,self.load()['revision'])

    def paid_slip(self):
        self.execute("INSERT INTO faculty_salary_slips(FacultyID,SalaryMonth,BasicPay,NetPay,IsLocked,PayrollStatus) VALUES('F1','2026-11',30000,30000,1,'Paid')")

    def test_finalized_payroll_correction_flags_review_without_mutating_salary(self):
        self.save({'F1':'Present'});self.paid_slip();cid=self.correction()['id'];result=self.decision(cid)
        self.assertTrue(result['payroll_review'])
        row=self.execute("SELECT NetPay,PayrollStatus,IsLocked FROM faculty_salary_slips WHERE FacultyID='F1'",fetch=True)[0]
        self.assertEqual((row['NetPay'],row['PayrollStatus'],row['IsLocked']),(30000,'Paid',1))

    def test_finalized_between_request_and_approval_is_flagged(self):
        cid=self.correction()['id'];self.paid_slip();self.assertTrue(self.decision(cid)['payroll_review'])

    def test_controlled_payroll_resolution_is_audited(self):
        self.paid_slip();cid=self.correction()['id'];self.decision(cid)
        api.resolve(cid,api.Resolution(expected_revision=2,reason='Adjustment reference PAY-2026-11-01 checked by finance'),REVIEWER)
        row=api.list_corrections(user=ADMIN)['rows'][0];self.assertIsNotNone(row['PayrollResolvedOn'])
        self.error(409,api.resolve,cid,api.Resolution(expected_revision=2,reason='Duplicate resolution'),REVIEWER)

    def test_finalized_monthly_aggregate_cannot_bypass_review(self):
        self.paid_slip()
        with service.read() as c:rev=service.monthly_revision(c,'2026-27',6)
        self.error(409,hr.save_faculty_monthly_attendance,hr.SaveFacultyMonthlyAttendancePayload(academic_year='2026-27',faculty_months={'F1':{'2026-11':20}},working_days={'2026-11':20},expected_revision=rev),ADMIN)

    def test_finalized_schedule_change_cannot_bypass_review(self):
        self.paid_slip();p=api.Schedule(faculty_id='F1',on_date=DAY,shift_start='10:00',shift_end='17:00',grace_minutes=5,reason='Changed schedule',expected_revision=self.load()['revision'])
        self.error(409,api.save_schedule,p,ADMIN)

    def test_audit_failure_rolls_back_attendance(self):
        with patch.object(service,'audit',side_effect=RuntimeError('Audit unavailable')):
            with self.assertRaises(RuntimeError):self.save({'F1':'Present'})
        self.assertEqual(self.load()['rows'][0]['attendance_status'],'Unmarked')

    def test_same_request_key_is_idempotent(self):
        payload=api.Correction(faculty_id='F1',on_date=DAY,status='Present',reason='Retry same request',client_key=uuid4().hex,expected_revision=self.load()['revision'])
        first=api.request_correction(payload,ADMIN);second=api.request_correction(payload,ADMIN);self.assertEqual(first['id'],second['id'])

    def test_retry_key_cannot_change_request(self):
        payload=api.Correction(faculty_id='F1',on_date=DAY,status='Present',reason='Retry same request',client_key=uuid4().hex,expected_revision=self.load()['revision'])
        api.request_correction(payload,ADMIN);self.error(409,api.request_correction,payload.model_copy(update={'status':'Absent'}),ADMIN)

    def test_status_correction_does_not_freeze_future_device_scans(self):
        cid=self.correction(status='Present')['id'];self.decision(cid)
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'09:05')",(DAY,))
        self.assertEqual(self.load()['rows'][0]['first_punch'],'09:05:00')

    def test_failed_face_scan_never_marks_present(self):
        self.execute("INSERT INTO face_attendance_records(event_key,student_id,attendance_time,attendance_date,sync_status) VALUES('failed','F1','2026-11-10 09:00','2026-11-10','failed')")
        result=hr.apply_faculty_face_attendance(hr.ApplyFaceAttendancePayload(on_date=DAY,expected_revision=self.load()['revision']),ADMIN)
        self.assertEqual(result['written'],0);self.assertEqual(self.load()['rows'][0]['face_scan_count'],0)

    def test_synced_face_applies_once(self):
        self.execute("INSERT INTO face_attendance_records(event_key,student_id,attendance_time,attendance_date,sync_status) VALUES('valid','F1','2026-11-10 09:00','2026-11-10','synced')")
        def apply():return hr.apply_faculty_face_attendance(hr.ApplyFaceAttendancePayload(on_date=DAY,expected_revision=self.load()['revision']),ADMIN)
        self.assertEqual(apply()['written'],1);self.assertEqual(apply()['written'],0)
        self.assertEqual(len(self.execute("SELECT * FROM facultyattendance WHERE FacultyID='F1'",fetch=True)),1)

    def test_face_manual_conflict_goes_to_review(self):
        self.save({'F1':'Absent'})
        self.execute("INSERT INTO face_attendance_records(event_key,student_id,attendance_time,attendance_date,sync_status) VALUES('conflict','F1','2026-11-10 09:00','2026-11-10','synced')")
        result=hr.apply_faculty_face_attendance(hr.ApplyFaceAttendancePayload(on_date=DAY,expected_revision=self.load()['revision']),ADMIN)
        self.assertEqual(len(result['correction_ids']),1);self.assertEqual(self.load()['rows'][0]['attendance_status'],'Absent')

    def test_face_enrollment_summary_does_not_expose_templates(self):
        data=api.face_health(ADMIN);self.assertEqual(data['enrolled'],0)
        self.assertNotIn('embedding',str(data).lower());self.assertNotIn('face_hash',str(data))

    def test_timetable_links_real_subject_and_class(self):
        self.execute("INSERT INTO timetable2_teachers(client_id,faculty_ref_id,teacher_name) VALUES('T1','F1','Teacher One')")
        self.execute("INSERT INTO timetable2_saved_slots(class_client_id,day_label,period_index,subject_name,teacher_id) VALUES('X-A','Tuesday',0,'Physics','T1')")
        data=hr.get_faculty_period_attendance(DAY,2,ADMIN);row=next(r for r in data['rows'] if r['Facultyid']=='F1')
        self.assertEqual(row['schedule']['1'][0]['subject_name'],'Physics');self.assertEqual(row['periods']['2'],'Unmarked')

    def test_period_edit_preserves_periods_beyond_visible_count(self):
        self.execute("INSERT INTO faculty_attendance_periods(FacultyID,OnDate,PeriodNo,Status) VALUES('F1',%s,8,'Present')",(DAY,))
        p=hr.SaveFacultyPeriodAttendancePayload(on_date=DAY,period_count=2,rows=[dict(faculty_id='F1',periods={'1':'Absent','2':'Absent'})],expected_revision=self.load()['revision'],reason='Review individual session evidence')
        result=hr.save_faculty_period_attendance(p,ADMIN);self.decision(result['correction_ids'][0]);self.assertEqual(self.execute("SELECT Status FROM faculty_attendance_periods WHERE FacultyID='F1' AND PeriodNo=8",fetch=True)[0]['Status'],'Present')

    def test_periods_do_not_silently_overwrite_approved_leave(self):
        self.decide(self.create(from_date=DAY,to_date=DAY)['id'])
        p=hr.SaveFacultyPeriodAttendancePayload(on_date=DAY,period_count=1,rows=[dict(faculty_id='F1',periods={'1':'Present'})],expected_revision=self.load()['revision'],reason='Presence overlaps approved leave')
        result=hr.save_faculty_period_attendance(p,ADMIN);self.assertEqual(len(result['correction_ids']),1);self.assertEqual(self.load()['rows'][0]['attendance_status'],'On Leave')

    def test_biometric_sync_changes_revision(self):
        old=self.load()['revision'];self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'09:00')",(DAY,));self.error(409,self.save,{'F2':'Present'},old)

    def test_inactive_faculty_not_eligible_for_today(self):
        self.execute("UPDATE faculty SET Active=0 WHERE Facultyid='F1'");self.assertNotIn('F1',[r['Facultyid'] for r in self.load()['rows']])

    def test_repeated_lateness_has_evidence_dates(self):
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1','2026-11-09','09:30'),(2,'F1','2026-11-10','09:30')")
        data=service.analytics('2026-11-09',DAY,ADMIN)
        item=next(i for i in data['insights'] if i['kind']=='Repeated lateness');self.assertEqual(item['dates'],['2026-11-09',DAY])

    def test_revision_is_bound_to_attendance_date(self):
        token=self.load()['revision']
        payload=hr.SaveAttendancePayload(on_date='2026-11-11',rows=[dict(faculty_id='F1',status='Present')],expected_revision=token)
        self.error(409,hr.save_faculty_attendance,payload,ADMIN)

    def test_independent_dates_allocate_unique_legacy_ids(self):
        barrier=threading.Barrier(2)
        def worker(on_date):
            token=service.day(on_date,ADMIN)['revision'];barrier.wait()
            return hr.save_faculty_attendance(hr.SaveAttendancePayload(on_date=on_date,rows=[dict(faculty_id='F1',status='Present')],expected_revision=token),ADMIN)['written']
        with ThreadPoolExecutor(2) as pool:self.assertEqual(list(pool.map(worker,[DAY,'2026-11-11'])),[1,1])
        ids=[r['ID'] for r in self.execute('SELECT ID FROM facultyattendance',fetch=True)];self.assertEqual(len(set(ids)),2)

    def test_rejected_correction_does_not_require_payroll_reconciliation(self):
        self.paid_slip();cid=self.correction()['id'];self.assertFalse(self.decision(cid,'Rejected')['payroll_review'])

    def test_migration_is_additive_and_idempotent(self):
        self.save({'F1':'Present'});self.paid_slip()
        from faculty_attendance_migrations import provision_attendance
        with self.connect() as conn:
            cursor=conn.cursor();provision_attendance(cursor);provision_attendance(cursor);conn.commit();cursor.close()
        self.assertEqual(self.load()['rows'][0]['attendance_status'],'Present')
        self.assertEqual(self.execute("SELECT NetPay FROM faculty_salary_slips WHERE FacultyID='F1'",fetch=True)[0]['NetPay'],30000)

    def test_month_end_and_academic_year_revision(self):
        with service.read() as c:
            old=service.monthly_revision(c,'2025-26',6);current=service.monthly_revision(c,'2026-27',6)
        self.assertNotEqual(old,current)
        self.error(422,service.day,'2026-11-31',ADMIN)

    def test_half_day_with_unknown_session_does_not_invent_lateness(self):
        self.decide(self.create(from_date=DAY,to_date=DAY,session_mode='Half Day')['id'])
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'13:00')",(DAY,))
        row=self.load()['rows'][0];self.assertIsNone(row['late_minutes']);self.assertTrue(row['needs_schedule_review'])

    def test_dated_half_day_schedule_supplies_valid_late_threshold(self):
        self.decide(self.create(from_date=DAY,to_date=DAY,session_mode='Half Day')['id'])
        api.save_schedule(api.Schedule(faculty_id='F1',on_date=DAY,shift_start='13:00',shift_end='16:00',grace_minutes=5,reason='Approved morning half-day leave',expected_revision=self.load()['revision']),ADMIN)
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1',%s,'13:08')",(DAY,))
        self.assertEqual(self.load()['rows'][0]['late_minutes'],3)

    def test_pending_attendance_correction_blocks_salary_generation(self):
        self.correction()
        self.error(409,hr.generate_faculty_salary_slip,hr.SalarySlipGeneratePayload(faculty_id='F1',salary_month='2026-11',basic_pay=30000),ADMIN)

    def test_payroll_readiness_after_controlled_reconciliation(self):
        self.paid_slip();cid=self.correction()['id'];self.decision(cid)
        with service.read() as cursor:self.error(409,service.assert_payroll_ready,cursor,'F1','2026-11')
        api.resolve(cid,api.Resolution(expected_revision=2,reason='Verified finance reconciliation PAY-10'),REVIEWER)
        with service.read() as cursor:service.assert_payroll_ready(cursor,'F1','2026-11')

    def test_overnight_checkout_on_next_calendar_date(self):
        self.execute("INSERT INTO faculty_hr_policies(FacultyID,ShiftStart,ShiftEnd,GraceMinutes) VALUES('F1','22:00','06:00',5)")
        self.execute("INSERT INTO biofacultyattendance(ID,FacultyID,OnDate,OnTime) VALUES(1,'F1','2026-11-10','22:08'),(2,'F1','2026-11-11','06:00')")
        row=self.load()['rows'][0];self.assertEqual(row['late_minutes'],3);self.assertEqual(row['last_punch'],'06:00:00');self.assertFalse(row['missing_checkout'])
        next_day=service.day('2026-11-11',ADMIN)
        row=next(r for r in next_day['rows'] if r['Facultyid']=='F1');self.assertIsNone(row['first_punch'])


class AttendanceRules(unittest.TestCase):
    def calc(self,punches,**settings):return lateness(DAY,punches,dict(shift_start='09:00',shift_end='16:00',grace_minutes=15,**settings))
    def test_within_grace(self):self.assertEqual(self.calc(['09:15'])['late_minutes'],0)
    def test_beyond_grace(self):self.assertEqual(self.calc(['09:16'])['late_minutes'],1)
    def test_seconds_beyond_grace_are_late(self):self.assertEqual(self.calc(['09:15:01'])['late_minutes'],1)
    def test_legacy_single_digit_hour_is_preserved(self):self.assertEqual(self.calc(['9:16'])['late_minutes'],1)
    def test_early_departure(self):self.assertEqual(self.calc(['09:00','15:40'])['early_minutes'],20)
    def test_missing_checkout(self):self.assertTrue(self.calc(['09:00'])['missing_checkout'])
    def test_invalid_timestamp(self):self.assertEqual(self.calc(['bad'])['invalid_punches'],1)
    def test_timezone_conversion(self):self.assertEqual(self.calc(['2026-11-10T03:30:00Z'])['late_minutes'],0)
    def test_overnight(self):self.assertEqual(lateness(DAY,['22:05','06:00'],dict(shift_start='22:00',shift_end='06:00',grace_minutes=0))['late_minutes'],5)
    def test_free_period_excluded(self):self.assertEqual(derive_periods(['Free','Present']),'Present')
    def test_unknown_sessions_not_absent(self):self.assertIsNone(derive_periods(['Unmarked','Present']))


if __name__=='__main__':unittest.main()
