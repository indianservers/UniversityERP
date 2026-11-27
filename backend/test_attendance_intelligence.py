"""Real-MySQL workflow and API tests; only disposable erp_ai_test_<random> databases are used."""
import os
os.environ.setdefault('ERP_AUTH_SECRET', 'isolated-attendance-tests')
import json
import re
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import mysql.connector
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import database
import AuthRouter
import AttendanceIntelligenceRouter as api
import StudentAttendanceRouter as legacy
from attendance_intelligence_domain import coverage, strict_snapshot

ADMIN = {'role': 'admin', 'username': 'admin'}
REVIEWER = {'role': 'admin', 'username': 'reviewer'}
TEACHER = {'role': 'faculty', 'username': 'teacher'}
OTHER = {'role': 'faculty', 'username': 'other'}
SCOPE = {'academic_year': '2026-27', 'course': 'X', 'section': 'A'}


class AttendanceDatabase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dbname = 'erp_ai_test_' + uuid4().hex[:16]
        cls.config = {k: v for k, v in database.load_db_config().items() if k in ('host', 'port', 'user', 'password')}
        cls.root = mysql.connector.connect(**cls.config)
        c = cls.root.cursor(); c.execute('CREATE DATABASE `' + cls.dbname + '` CHARACTER SET utf8mb4'); c.close()
        cls.connect = staticmethod(lambda: mysql.connector.connect(**cls.config, database=cls.dbname))
        conn = cls.connect(); cursor = conn.cursor()
        source = Path(__file__).with_name('management_software_schema.sql').read_text(encoding='utf-8')
        for table in ['studfulldetails', 'stud_attendance_course', 'stud_attendance_abscents',
                      'attendance_monthlyattendance_course', 'attendance_monthlyattendance_student', 'erp_users']:
            cursor.execute(re.search(r'CREATE TABLE `' + table + r'` \(.*?;(?=\s|$)', source, re.S)[0])
        cursor.execute('CREATE TABLE academicyear(AcademicYear VARCHAR(45))')
        cursor.execute("INSERT INTO academicyear VALUES('2026-27')")
        cursor.execute('CREATE TABLE totalperiods(id INT)'); cursor.execute('INSERT INTO totalperiods VALUES(6)')
        conn.commit(); cursor.close()
        with patch.object(database, 'is_production_safe_mode', return_value=False):
            api.provision(conn); legacy.ensure_attendance_audit_table(conn)
        conn.close()
        cls.dbpatch = patch.object(database, 'get_db_connection', side_effect=cls.connect); cls.dbpatch.start()
        # Prevent any read-time DDL while testing normal request paths.
        cls.safepatch = patch.object(database, 'is_production_safe_mode', return_value=True); cls.safepatch.start()

    @classmethod
    def tearDownClass(cls):
        cls.dbpatch.stop(); cls.safepatch.stop()
        assert re.fullmatch(r'erp_ai_test_[a-f0-9]{16}', cls.dbname)
        c = cls.root.cursor(); c.execute('DROP DATABASE `' + cls.dbname + '`'); c.close(); cls.root.close()

    def setUp(self):
        with self.connect() as conn:
            c = conn.cursor()
            for table in ['attendance_intelligence_events', 'attendance_intelligence_followups', 'attendance_intelligence_scopes',
                          'attendance_intelligence_calendar', 'attendance_intelligence_corrections', 'attendance_audit_log',
                          'stud_attendance_abscents', 'stud_attendance_course', 'attendance_monthlyattendance_student',
                          'attendance_monthlyattendance_course', 'studfulldetails', 'erp_users']:
                c.execute('DELETE FROM ' + table)
            c.execute('UPDATE attendance_intelligence_settings SET regular=95,watch=90,critical=75,version=1 WHERE id=1')
            for user in [ADMIN, REVIEWER, TEACHER, OTHER]:
                c.execute('INSERT INTO erp_users(username,role) VALUES(%s,%s)', (user['username'], user['role']))
            for sid, course, section, joined, left in [('a', 'X', 'A', '2026-06-01', ''), ('b', 'X', 'A', '2026-11-02', ''),
                                                     ('c', 'IX', 'B', '2026-06-01', '')]:
                c.execute('INSERT INTO studfulldetails(Stud_ID,Stud_Name,Course,Section,Doj,Date_Of_Leaving) VALUES(%s,%s,%s,%s,%s,%s)',
                          (sid, 'Student ' + sid, course, section, joined, left))
            conn.commit(); c.close()
        api.grant(api.Grant(**SCOPE, username='teacher'), ADMIN)
        self.save('2026-11-01', {'a': ['III', 'V']})
        self.save('2026-11-02', {'a': ['V'], 'b': list(api.PERIODS[:6])})

    def save(self, day, marks):
        return legacy.save_attendance_day(legacy.AttendanceSavePayload(**SCOPE, on_date=day, hours=6,
                                             is_working_day=True, student_periods=marks), ADMIN)

    def request(self, **changes):
        args = dict(**SCOPE, on_date='2026-11-01', student_id='a', absent_periods=['V'], reason='Verified medical note')
        args.update(changes)
        return api.request_correction(api.Correction(**args), TEACHER)

    def snapshot(self, user=ADMIN, **changes):
        return api.snapshot(**{**SCOPE, 'analysis_mode': 'period_wise', 'month': None,
                              'from_date': None, 'to_date': None, 'user': user, **changes})

    def test_partial_periods_late_admission_and_roster_scope(self):
        data = self.snapshot(TEACHER)
        self.assertEqual({r['Stud_Id'] for r in data['student_rows']}, {'a', 'b'})
        by_id = {r['Stud_Id']: r for r in data['student_rows']}
        self.assertEqual(by_id['a']['months']['2026-11']['working_periods'], 12)
        self.assertEqual(by_id['b']['months']['2026-11']['working_periods'], 6)
        self.assertEqual(next(d for d in by_id['a']['absence_details'] if d['date'] == '2026-11-01')['absent_periods'], ['III', 'V'])
        self.assertEqual(sum(d['students'] for d in data['daily_rows']), 3)

    def test_unassigned_faculty_cannot_read_or_request(self):
        self.assertEqual(self.snapshot(OTHER, course='', section='')['student_rows'], [])
        with self.assertRaises(HTTPException) as caught:
            self.snapshot(OTHER)
        self.assertEqual(caught.exception.status_code, 403)
        with self.assertRaises(HTTPException):
            api.add_followup(api.Followup(**SCOPE, student_id='a', note='Follow up please'), OTHER)

    def test_followup_history_is_append_only_and_scoped(self):
        api.add_followup(api.Followup(**SCOPE, student_id='a', note='Parent meeting scheduled', assigned_to='teacher'), TEACHER)
        api.add_followup(api.Followup(**SCOPE, student_id='a', note='Meeting completed', status='completed'), TEACHER)
        rows = api.followups(**SCOPE, student_id='a', user=TEACHER)['data']
        self.assertEqual([r['status'] for r in rows], ['completed', 'pending'])
        self.assertEqual(self.snapshot(TEACHER)['student_rows'][0]['intervention']['status'], 'completed')
        self.assertEqual(api.followups(**SCOPE, student_id='a', user=OTHER)['data'], [])

    def test_followup_cursor_preserves_older_history(self):
        for index in range(3):api.add_followup(api.Followup(**SCOPE,student_id='a',note=f'Follow-up {index}'),TEACHER)
        first=api.followups(**SCOPE,student_id='a',limit=2,user=TEACHER)
        second=api.followups(**SCOPE,student_id='a',limit=2,before_id=first['next_before_id'],user=TEACHER)
        self.assertEqual(len(first['data']),2)
        self.assertEqual(len(second['data']),1)
        self.assertEqual({r['id'] for r in first['data']}&{r['id'] for r in second['data']},set())
        self.assertIsNone(second['next_before_id'])

    def test_tenant_connection_isolation(self):
        other_name='erp_ai_test_'+uuid4().hex[:16]
        cursor=self.root.cursor();cursor.execute('CREATE DATABASE `'+other_name+'` CHARACTER SET utf8mb4');cursor.close()
        try:
            def other_connection():return mysql.connector.connect(**self.config,database=other_name)
            conn=other_connection();cursor=conn.cursor()
            source=Path(__file__).with_name('management_software_schema.sql').read_text(encoding='utf-8')
            for table in ['stud_attendance_course','stud_attendance_abscents']:
                cursor.execute(re.search(r'CREATE TABLE `'+table+r'` \(.*?;(?=\s|$)',source,re.S)[0])
            cursor.close()
            with patch.object(database,'is_production_safe_mode',return_value=False):api.provision(conn)
            conn.close()
            api.add_followup(api.Followup(**SCOPE,student_id='a',note='Private institution note'),TEACHER)
            with patch.object(database,'get_db_connection',side_effect=other_connection):
                self.assertEqual(api.followups(**SCOPE,student_id='a',user=ADMIN)['data'],[])
                api.save_settings(api.Settings(regular=96,watch=85,critical=70,version=1),ADMIN)
            self.assertEqual(float(self.snapshot()['thresholds']['watch']),90)
        finally:
            assert re.fullmatch(r'erp_ai_test_[a-f0-9]{16}',other_name)
            cursor=self.root.cursor();cursor.execute('DROP DATABASE `'+other_name+'`');cursor.close()

    def test_approve_reuses_register_and_reconciles_monthly_totals(self):
        request = self.request()
        api.review_correction(request['id'], api.Review(decision='approved', note='Evidence checked'), ADMIN)
        data = self.snapshot()
        student = next(r for r in data['student_rows'] if r['Stud_Id'] == 'a')
        self.assertEqual(student['months']['2026-11']['absent_period_marks'], 2)
        with self.connect() as conn:
            c = conn.cursor(dictionary=True)
            c.execute("SELECT November FROM attendance_monthlyattendance_student WHERE Stud_ID='a'")
            self.assertAlmostEqual(float(c.fetchone()['November']), 1.67, places=2)
            c.execute('SELECT action FROM attendance_intelligence_events WHERE reference_id=%s', (request['id'],))
            self.assertIn('correction_approved', [r['action'] for r in c.fetchall()]); c.close()
        # Other student's absences survive the full-class legacy save.
        self.assertEqual(next(r for r in data['student_rows'] if r['Stud_Id'] == 'b')['months']['2026-11']['absent_period_marks'], 6)

    def test_rejection_preserves_marks_and_duplicate_review_conflicts(self):
        request = self.request()
        api.review_correction(request['id'], api.Review(decision='rejected', note='Insufficient evidence'), ADMIN)
        self.assertEqual(self.snapshot()['student_rows'][0]['months']['2026-11']['absent_period_marks'], 3)
        with self.assertRaises(HTTPException) as caught:
            api.review_correction(request['id'], api.Review(decision='approved', note='Try again'), ADMIN)
        self.assertEqual(caught.exception.status_code, 409)

    def test_stale_correction_is_not_applied(self):
        request = self.request()
        self.save('2026-11-01', {'a': ['I']})
        with self.assertRaises(HTTPException) as caught:
            api.review_correction(request['id'], api.Review(decision='approved', note='Evidence checked'), ADMIN)
        self.assertEqual(caught.exception.status_code, 409)

    def test_audit_failure_rolls_back_attendance_review_and_monthly_totals(self):
        request = self.request()
        original = api.event
        def failing(*args, **kwargs):
            if args[3] == 'correction_approved':
                raise RuntimeError('Simulated history storage failure')
            return original(*args, **kwargs)
        with patch.object(api, 'event', side_effect=failing):
            with self.assertRaises(RuntimeError):
                api.review_correction(request['id'], api.Review(decision='approved', note='Evidence checked'), ADMIN)
        self.assertEqual(self.snapshot()['student_rows'][0]['months']['2026-11']['absent_period_marks'], 3)
        with self.connect() as conn:
            c = conn.cursor(); c.execute('SELECT status FROM attendance_intelligence_corrections WHERE id=%s', (request['id'],))
            self.assertEqual(c.fetchone()[0], 'pending'); c.close()

    def test_self_approval_and_non_admin_http_review_forbidden(self):
        args = api.Correction(**SCOPE, on_date='2026-11-01', student_id='a', absent_periods=[], reason='Verify attendance')
        request = api.request_correction(args, ADMIN)
        with self.assertRaises(HTTPException) as caught:
            api.review_correction(request['id'], api.Review(decision='approved', note='Evidence checked'), ADMIN)
        self.assertEqual(caught.exception.status_code, 403)
        app = FastAPI(); app.include_router(api.router)
        app.dependency_overrides[AuthRouter.get_current_user] = lambda: TEACHER
        response = TestClient(app).post('/intelligence/corrections/1/review', json={'decision': 'approved', 'note': 'Evidence checked'})
        self.assertEqual(response.status_code, 403)

    def test_parent_http_access_forbidden_and_invalid_payloads_rejected(self):
        app=FastAPI();app.include_router(api.router)
        app.dependency_overrides[AuthRouter.get_current_user]=lambda:{'role':'parent','username':'parent'}
        client=TestClient(app)
        self.assertEqual(client.get('/intelligence/snapshot?academic_year=2026-27').status_code,403)
        app.dependency_overrides[AuthRouter.get_current_user]=lambda:ADMIN
        invalid={**SCOPE,'on_date':'2025-11-01','student_id':'a','absent_periods':[],'reason':'Evidence checked'}
        self.assertEqual(client.post('/intelligence/corrections',json=invalid).status_code,422)
        self.assertEqual(client.post('/intelligence/followups',json={**SCOPE,'student_id':'a','note':'    '}).status_code,422)
        self.assertEqual(client.put('/intelligence/settings',json={'regular':80,'watch':90,'critical':75,'version':1}).status_code,422)
        self.assertEqual(client.get('/intelligence/snapshot?academic_year=').status_code,422)
        self.assertEqual(client.get('/intelligence/audit?academic_year=0000-01').status_code,422)

    def test_scope_grant_uses_existing_page_permissions(self):
        with self.connect() as conn:
            cursor=conn.cursor(dictionary=True)
            self.assertIn('AttendanceIntelligence.html',AuthRouter.get_allowed_pages_for_user(cursor,'teacher'))
            cursor.close()
        api.grant(api.Grant(**SCOPE,username='teacher',enabled=False),ADMIN)
        self.assertEqual(self.snapshot(TEACHER,course='',section='')['student_rows'],[])

    def test_legacy_ambiguous_year_and_invalid_periods_are_not_silently_overwritten(self):
        with self.connect() as conn:
            cursor=conn.cursor()
            cursor.execute("UPDATE stud_attendance_abscents SET AcademicYear=NULL WHERE Stud_Id='a' AND On_Date='2026-11-01'")
            conn.commit();cursor.close()
        with self.assertRaises(HTTPException) as caught:self.request()
        self.assertEqual(caught.exception.status_code,409)
        with self.connect() as conn:
            cursor=conn.cursor();cursor.execute("UPDATE stud_attendance_abscents SET AcademicYear='2026-27',XII=1 WHERE Stud_Id='a' AND On_Date='2026-11-01'")
            conn.commit();cursor.close()
        with self.assertRaises(HTTPException) as caught:self.request()
        self.assertEqual(caught.exception.status_code,409)

    def test_missing_or_duplicate_saved_class_dates_block_corrections(self):
        with self.assertRaises(HTTPException):self.request(on_date='2026-11-03')
        with self.connect() as conn:
            cursor=conn.cursor();cursor.execute("INSERT INTO stud_attendance_course(ID,Course,Section,AcademicYear,On_Date,Hours) VALUES(99,'X','A','2026-27','2026-11-01',6)")
            conn.commit();cursor.close()
        with self.assertRaises(HTTPException) as caught:self.request()
        self.assertEqual(caught.exception.status_code,409)

    def test_withdrawal_and_date_range_boundaries(self):
        from datetime import date
        with self.connect() as conn:
            cursor=conn.cursor();cursor.execute("UPDATE studfulldetails SET Date_Of_Leaving='2026-11-01' WHERE Stud_ID='a'")
            conn.commit();cursor.close()
        data=self.snapshot(from_date=date(2026,11,2),to_date=date(2026,11,2))
        by_id={row['Stud_Id']:row for row in data['student_rows']}
        self.assertEqual(by_id['a']['months']['2026-11']['working_periods'],0)
        self.assertEqual(by_id['b']['months']['2026-11']['working_periods'],6)

    def test_zero_and_missing_source_hours_are_not_inferred_as_conducted(self):
        with self.connect() as conn:
            cursor=conn.cursor()
            cursor.execute("INSERT INTO stud_attendance_course(ID,Course,Section,AcademicYear,On_Date,Hours) VALUES(99,'X','A','2026-27','2026-11-03',0),(100,'X','A','2026-27','2026-11-04',NULL)")
            conn.commit();cursor.close()
        data=self.snapshot()
        self.assertEqual({day['On_Date'] for day in data['daily_rows']},{'2026-11-01','2026-11-02'})

    def test_inactive_historical_student_can_receive_audited_correction(self):
        with self.connect() as conn:
            cursor=conn.cursor()
            cursor.execute('SHOW COLUMNS FROM studfulldetails LIKE %s',('Deactive',))
            if not cursor.fetchall():cursor.execute('ALTER TABLE studfulldetails ADD COLUMN Deactive INT DEFAULT 0')
            cursor.execute("UPDATE studfulldetails SET Deactive=1,Date_Of_Leaving='2026-11-02' WHERE Stud_ID='a'")
            conn.commit();cursor.close()
        request=self.request()
        api.review_correction(request['id'],api.Review(decision='approved',note='Historic record checked'),ADMIN)
        student=next(row for row in self.snapshot()['student_rows'] if row['Stud_Id']=='a')
        self.assertEqual(student['months']['2026-11']['absent_period_marks'],2)

    def test_monthly_unrecorded_cells_and_academic_year_change(self):
        with self.connect() as conn:
            cursor=conn.cursor()
            cursor.execute("UPDATE attendance_monthlyattendance_student SET November=NULL WHERE Stud_ID='b'")
            conn.commit();cursor.close()
        data=self.snapshot(analysis_mode='month_wise')
        self.assertFalse(next(r for r in data['student_rows'] if r['Stud_Id']=='b')['months']['2026-11']['recorded'])
        self.assertEqual(self.snapshot(TEACHER,academic_year='2025-26',course='',section='')['student_rows'],[])

    def test_register_save_audits_prior_marks_and_history_failure_is_atomic(self):
        self.save('2026-11-01',{'a':['I']})
        with self.connect() as conn:
            cursor=conn.cursor(dictionary=True)
            cursor.execute("SELECT before_json FROM attendance_intelligence_events WHERE action='register_saved' ORDER BY id DESC LIMIT 1")
            self.assertEqual(json.loads(cursor.fetchone()['before_json'])['student_periods']['a'],['III','V'])
            cursor.close()
        with patch.object(api,'event',side_effect=RuntimeError('Unavailable event store')):
            with self.assertRaises(HTTPException):self.save('2026-11-01',{'a':['VI']})
        student=next(row for row in self.snapshot()['student_rows'] if row['Stud_Id']=='a')
        self.assertEqual(next(row for row in student['absence_details'] if row['date']=='2026-11-01')['absent_periods'],['I'])

    def test_staff_cannot_assign_followup_to_an_unscoped_account(self):
        with self.assertRaises(HTTPException) as caught:
            api.add_followup(api.Followup(**SCOPE,student_id='a',note='Needs support',assigned_to='other'),TEACHER)
        self.assertEqual(caught.exception.status_code,403)

    def test_holidays_cancelled_periods_and_submission_coverage(self):
        api.save_calendar(api.CalendarDay(**SCOPE, on_date='2026-11-01', periods=[], reason='School holiday'), ADMIN)
        api.save_calendar(api.CalendarDay(**SCOPE, on_date='2026-11-02', periods=['I', 'III'], reason='Short day with cancelled periods'), ADMIN)
        api.save_calendar(api.CalendarDay(**SCOPE, on_date='2026-11-03', periods=['I', 'II'], reason='Expected timetable'), ADMIN)
        data = self.snapshot()
        self.assertEqual(data['student_rows'][0]['months']['2026-11']['working_periods'], 2)
        self.assertEqual(data['coverage']['expected'], 4)
        self.assertEqual(data['coverage']['submitted'], 2)
        self.assertEqual(data['coverage']['missing'][0]['date'], '2026-11-03')

    def test_persistent_thresholds_and_optimistic_version(self):
        result = api.save_settings(api.Settings(regular=96, watch=88, critical=70, version=1), ADMIN)
        self.assertEqual(result['version'], 2)
        self.assertEqual(float(self.snapshot()['thresholds']['watch']), 88)
        with self.assertRaises(HTTPException):
            api.save_settings(api.Settings(version=1), ADMIN)

    def test_concurrent_reviews_apply_once(self):
        request = self.request()
        def review(_):
            try:
                return api.review_correction(request['id'], api.Review(decision='approved', note='Checked once'), ADMIN)['status']
            except HTTPException as exc:
                return exc.status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(review, range(2)))
        self.assertEqual(sorted(map(str, results)), ['409', 'approved'])

    def test_audit_scope_date_bounds_and_read_only_storage(self):
        audit = api.audit(**SCOPE, from_date=None, to_date=None, status='', page=1, limit=50, user=TEACHER)
        self.assertTrue(audit['data'])
        denied = api.audit(academic_year='2026-27', course='', section='', from_date=None, to_date=None, status='', page=1, limit=50, user=OTHER)
        self.assertEqual(denied['data'], [])
        self.assertEqual(denied['legacy_activity'], [])

    def test_monthly_partial_date_rejected(self):
        from datetime import date
        with self.assertRaises(HTTPException) as caught:
            self.snapshot(analysis_mode='month_wise', from_date=date(2026, 11, 2))
        self.assertEqual(caught.exception.status_code, 422)


if __name__ == '__main__':
    unittest.main()
