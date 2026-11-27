"""Real MySQL workflow tests, isolated from all institution databases.

Run from backend with ../.venv/Scripts/python -m unittest test_faculty_leave_workflows.
Only databases named erp_leave_test_<random> are created and dropped.
"""
import os
os.environ.setdefault('ERP_AUTH_SECRET','isolated-leave-workflow-tests')
import json
import re
import unittest
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4
import mysql.connector
from fastapi import HTTPException
from fastapi.testclient import TestClient
from fastapi import FastAPI

import database
import FacultyHRMRouter as hr
import FacultyLeaveWorkflowRouter as api
import faculty_leave_service as service
from faculty_leave_domain import LeavePolicy, ApprovalLevel, calendar_days, accrued, year_bounds
from faculty_leave_reconciliation import leave_days_in_range, payroll_attendance_rows

ADMIN={'role':'admin','username':'admin'}
TEACHER={'role':'faculty','username':'teacher'}
HEAD={'role':'faculty','username':'head'}
OTHER={'role':'faculty','username':'other'}
NOW=date(2026,11,10)


class LeaveDatabase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dbname='erp_leave_test_'+uuid4().hex[:16]
        cls.config=database.load_db_config() if hasattr(database,'load_db_config') else dict(database.DEFAULT_DB_CONFIG)
        cls.config={k:v for k,v in cls.config.items() if k in ('host','port','user','password')}
        cls.root=mysql.connector.connect(**cls.config)
        c=cls.root.cursor();c.execute('CREATE DATABASE `'+cls.dbname+'` CHARACTER SET utf8mb4');c.close()
        def connection():
            return mysql.connector.connect(**cls.config,database=cls.dbname)
        cls.connect=staticmethod(connection)
        conn=connection();c=conn.cursor()
        schema=Path(__file__).with_name('management_software_schema.sql').read_text(encoding='utf-8')
        for table in ['faculty','erp_users','facultyattendance','biofacultyattendance']:
            match=re.search(r'CREATE TABLE `'+table+r'` \(.*?;(?=\s|$)',schema,re.S)
            c.execute(match[0])
        c.execute('CREATE TABLE academicyear (AcademicYear VARCHAR(20))');c.execute("INSERT INTO academicyear VALUES('2026-27')")
        c.close();hr.ensure_faculty_hrm_tables(conn);conn.close()
        cls.patch_connection=patch.object(database,'get_db_connection',side_effect=connection)
        cls.patch_connection.start();cls.patch_today=patch.object(service,'today',return_value=NOW);cls.patch_today.start()

    @classmethod
    def tearDownClass(cls):
        cls.patch_today.stop();cls.patch_connection.stop()
        assert re.fullmatch('erp_leave_test_[a-f0-9]{16}',cls.dbname)
        c=cls.root.cursor();c.execute('DROP DATABASE `'+cls.dbname+'`');c.close();cls.root.close()

    def setUp(self):
        with self.connect() as conn:
            c=conn.cursor()
            for table in ['faculty_leave_notifications','faculty_leave_payroll_reviews','faculty_leave_audit','faculty_leave_adjustments','faculty_leave_delegations','faculty_leave_request_state','faculty_leave_applications','faculty_leave_policies','faculty_leave_identity','faculty_leave_allotments','faculty_leave_settings','faculty_salary_slips','faculty_holidays','facultyattendance','faculty','ERP_Users']:
                c.execute('DELETE FROM '+table)
            for username,role in [('admin','admin'),('teacher','faculty'),('head','faculty'),('other','faculty')]:
                c.execute('INSERT INTO ERP_Users(username,role) VALUES(%s,%s)',(username,role))
            for fid,name,dept in [('F1','Teacher One','Science'),('F2','Teacher Two','Arts'),('F3','Head','Science')]:
                c.execute('INSERT INTO faculty(Facultyid,Faculty_Name,department,Designation) VALUES(%s,%s,%s,%s)',(fid,name,dept,'Teacher'))
            c.execute("INSERT INTO faculty_leave_identity VALUES('teacher','F1'),('other','F2'),('head','F3')")
            conn.commit();c.close()

    def policy(self,**changes):
        policy=LeavePolicy(effective_from=NOW,**changes)
        return api.save_policy(policy,ADMIN)

    def create(self,**changes):
        payload=dict(faculty_id='F1',leave_type='Casual Leave',from_date='2026-11-12',to_date='2026-11-12',reason='Family appointment',academic_year='2026-27',client_key=uuid4().hex)
        payload.update(changes)
        return hr.create_leave_application(hr.LeaveApplicationPayload(**payload),ADMIN)

    def decide(self,application,status='Approved',revision=1,user=ADMIN,note='Reviewed'):
        return hr.update_leave_application_status(application,hr.LeaveDecisionPayload(status=status,expected_revision=revision,approver_note=note),user)

    def execute(self,sql,args=(),fetch=False):
        with self.connect() as conn:
            c=conn.cursor(dictionary=True);c.execute("SET time_zone = '+00:00'");c.execute(sql,args)
            result=c.fetchall() if fetch else c.lastrowid;conn.commit();c.close();return result

    def error(self,code,call,*args,**kwargs):
        with self.assertRaises(HTTPException) as caught:
            call(*args,**kwargs)
        self.assertEqual(caught.exception.status_code,code,caught.exception.detail)


class WorkflowIntegration(LeaveDatabase):
    def test_single_level_approval_and_audit(self):
        result=self.create();decision=self.decide(result['id'])
        self.assertEqual(decision['application_status'],'Approved')
        history=api.history(result['id'],ADMIN)
        self.assertEqual([r['Action'] for r in history['events']],['submitted','approved'])
        self.assertEqual(service.decode(history['application']['DaysJSON']),{'2026-11-12':1})

    def test_multilevel_advances_only_after_each_authorized_decision(self):
        self.policy(levels=[ApprovalLevel(name='Head',approvers=['head']),ApprovalLevel(name='Principal',admin=True)])
        result=self.create();self.error(403,self.decide,result['id'])
        self.assertEqual(self.decide(result['id'],user=HEAD)['application_status'],'Pending')
        self.error(403,self.decide,result['id'],revision=2,user=HEAD)
        self.assertEqual(self.decide(result['id'],revision=2)['application_status'],'Approved')

    def test_self_approval_denied_even_for_explicit_route(self):
        self.policy(levels=[ApprovalLevel(name='Head',approvers=['teacher'])])
        result=self.create();self.error(403,self.decide,result['id'],user=TEACHER)

    def test_configured_self_approval_allowed(self):
        self.policy(allow_self_approval=True,levels=[ApprovalLevel(name='Owner',approvers=['teacher'])])
        self.assertEqual(self.decide(self.create()['id'],user=TEACHER)['application_status'],'Approved')

    def test_unrelated_teacher_cannot_apply_for_other_faculty(self):
        payload=hr.LeaveApplicationPayload(faculty_id='F1',leave_type='Casual Leave',from_date='2026-11-12',to_date='2026-11-12')
        self.error(403,hr.create_leave_application,payload,OTHER)

    def test_owner_withdrawal_and_balance_release(self):
        result=self.create();self.decide(result['id'],status='Cancelled',user=TEACHER)
        item=hr.get_leave_balances(ADMIN,'2026-27','F1')['balances'][0]['leave_balances'][0]
        self.assertEqual(item['pending'],0)

    def test_rejected_and_cancelled_are_terminal(self):
        for terminal in ['Rejected','Cancelled']:
            result=self.create();self.decide(result['id'],status=terminal)
            self.error(409,self.decide,result['id'],revision=2)

    def test_reject_requires_reason(self):
        result=self.create();self.error(400,self.decide,result['id'],status='Rejected',note='  ')

    def test_revision_required(self):
        result=self.create();payload=hr.LeaveDecisionPayload(status='Approved')
        self.error(409,hr.update_leave_application_status,result['id'],payload,ADMIN)

    def test_clarification_response_and_resume(self):
        result=self.create();self.decide(result['id'],status='Clarification')
        self.error(409,self.decide,result['id'],revision=2)
        response=api.respond(result['id'],api.Explanation(reason='Supporting explanation'),TEACHER)
        self.assertEqual(response['revision'],3)
        self.assertEqual(self.decide(result['id'],revision=3)['application_status'],'Approved')

    def test_delegation_scope_and_revocation(self):
        self.policy(levels=[ApprovalLevel(name='Head',approvers=['head'])])
        delegation=api.delegate(api.Delegation(approver='head',delegate='other',valid_from=NOW,valid_to=NOW+timedelta(days=3),department='Science',reason='Head absent'),ADMIN)
        self.assertEqual(self.decide(self.create()['id'],user=OTHER)['application_status'],'Approved')
        api.revoke(delegation['id'],api.Explanation(reason='Returned'),ADMIN)
        result=self.create(from_date='2026-11-13',to_date='2026-11-13');self.error(403,self.decide,result['id'],user=OTHER)

    def test_escalation_uses_actual_level_timestamp(self):
        self.policy(levels=[ApprovalLevel(name='Head',approvers=['head'],escalate_after_hours=1,escalate_to=['other'])])
        result=self.create();self.error(403,self.decide,result['id'],user=OTHER)
        self.execute('UPDATE faculty_leave_request_state SET LevelStarted=UTC_TIMESTAMP()-INTERVAL 2 HOUR WHERE ApplicationID=%s',(result['id'],))
        self.assertEqual(self.decide(result['id'],user=OTHER)['application_status'],'Approved')

    def test_simultaneous_decisions_exactly_one_commits(self):
        result=self.create()
        def run(status):
            try:
                return self.decide(result['id'],status=status)['application_status']
            except HTTPException as exc:
                return exc.status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(run,['Approved','Rejected']))
        self.assertEqual(sum(isinstance(r,str) for r in results),1)
        self.assertIn(409,results)
        self.assertEqual(len(api.history(result['id'],ADMIN)['events']),2)

    def test_concurrent_duplicate_requests(self):
        def run(_):
            try:return self.create()['status']
            except HTTPException as exc:return exc.status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(run,range(2)))
        self.assertCountEqual(results,['success',409])

    def test_retry_is_idempotent(self):
        key=uuid4().hex;a=self.create(client_key=key);b=self.create(client_key=key)
        self.assertEqual(a['id'],b['id']);self.assertTrue(b['replayed'])

    def test_insufficient_balance_rejected(self):
        self.error(409,self.create,to_date='2026-11-30')

    def test_unpaid_duty_and_wfh_do_not_require_entitlement(self):
        for i,kind in enumerate(['Loss Of Pay','On Duty','Work From Home']):
            result=self.create(leave_type=kind,from_date=f'2026-11-{12+i}',to_date=f'2026-11-{12+i}')
            self.assertEqual(self.decide(result['id'])['application_status'],'Approved')

    def test_negative_policy_and_half_day(self):
        self.policy(allow_negative=True)
        result=self.create(to_date='2026-11-30',session_mode='Half Day')
        self.assertEqual(result['total_days'],18.5)

    def test_holidays_weekends_and_special_working_day_are_snapshotted(self):
        self.policy(exclude_holidays=True,weekly_off=[5,6])
        self.execute("INSERT INTO faculty_holidays(HolidayDate,Title,HolidayType,AppliesTo) VALUES('2026-11-13','Holiday','Holiday','Science'),('2026-11-14','Working','Working Day','Science')")
        result=self.create(to_date='2026-11-16')
        self.assertEqual(result['calculation'],{'2026-11-12':1,'2026-11-14':1,'2026-11-16':1})
        self.execute('DELETE FROM faculty_holidays')
        history=api.history(result['id'],ADMIN)
        self.assertEqual(sum(service.decode(history['application']['DaysJSON']).values()),3)

    def test_policy_does_not_rewrite_existing_request(self):
        result=self.create();self.policy(max_days=1,allow_negative=True)
        old=api.history(result['id'],ADMIN)['application']
        self.assertEqual(service.decode(old['PolicyJSON'])['max_days'],366)

    def test_backdated_and_notice_rules(self):
        self.policy(allow_backdated=False,advance_days=5)
        self.error(400,self.create)

    def test_year_boundary_requires_split(self):
        self.error(400,self.create,from_date='2027-05-31',to_date='2027-06-01')

    def test_paginated_search_summary_and_injection(self):
        for day in range(12,17):self.create(from_date=f'2026-11-{day}',to_date=f'2026-11-{day}')
        result=service.applications(ADMIN,page=2,page_size=2,department='Science')
        self.assertEqual((result['total'],len(result['applications'])),(5,2))
        self.assertEqual(result['summary']['pending'],5)
        self.assertEqual(service.applications(ADMIN,search="' OR 1=1 --")['total'],0)
        self.assertEqual(service.applications(ADMIN,department='Arts')['total'],0)

    def test_queue_excludes_unrelated_requests_before_pagination(self):
        self.policy(department='Science',levels=[ApprovalLevel(name='Head',approvers=['head'])])
        self.create();self.create(faculty_id='F2')
        result=service.applications(HEAD,queue=True,page_size=1)
        self.assertEqual(result['total'],1);self.assertTrue(result['applications'][0]['CanDecide'])
        self.assertEqual(service.applications(OTHER)['total'],1)

    def test_forbidden_history(self):
        result=self.create();self.error(403,api.history,result['id'],OTHER)

    def test_teacher_balance_scope(self):
        self.error(403,hr.get_leave_balances,TEACHER,'2026-27','F2')
        self.assertEqual(len(hr.get_leave_balances(TEACHER,'2026-27')['balances']),1)

    def test_adjustment_and_reversal_reconcile(self):
        payload=api.Adjustment(faculty_id='F1',leave_type='Casual Leave',academic_year='2026-27',days=2,kind='grant',effective_on=NOW,reason='Exam duty compensation',client_key=uuid4().hex)
        original=api.adjust(payload,ADMIN)
        self.assertEqual(api.adjust(payload,ADMIN)['id'],original['id'])
        reversal=payload.model_copy(update=dict(days=-2,kind='reversal',reverses_id=original['id'],client_key=uuid4().hex))
        api.adjust(reversal,ADMIN)
        self.error(409,api.adjust,reversal.model_copy(update=dict(client_key=uuid4().hex)),ADMIN)
        item=next(b for b in hr.get_leave_balances(ADMIN,'2026-27','F1')['balances'][0]['leave_balances'] if b['leave_type']=='Casual Leave')
        self.assertEqual(item['adjustments'],0);self.assertEqual(item['balance'],12)

    def test_adjustments_require_admin(self):
        payload=api.Adjustment(faculty_id='F1',leave_type='Casual Leave',academic_year='2026-27',days=2,effective_on=NOW,reason='Correction',client_key=uuid4().hex)
        self.error(403,api.adjust,payload,TEACHER)

    def test_adjustment_prevents_negative(self):
        payload=api.Adjustment(faculty_id='F1',leave_type='Casual Leave',academic_year='2026-27',days=-20,effective_on=NOW,reason='Correction',client_key=uuid4().hex)
        self.error(409,api.adjust,payload,ADMIN)

    def test_expired_adjustment_is_not_available(self):
        api.adjust(api.Adjustment(faculty_id='F1',leave_type='Casual Leave',academic_year='2026-27',days=2,effective_on='2026-10-01',expires_on='2026-10-31',reason='Temporary entitlement',client_key=uuid4().hex),ADMIN)
        item=next(b for b in hr.get_leave_balances(ADMIN,'2026-27','F1')['balances'][0]['leave_balances'] if b['leave_type']=='Casual Leave')
        self.assertEqual(item['adjustments'],0)

    def test_audit_failure_rolls_back_application(self):
        with patch.object(service,'audit',side_effect=RuntimeError('audit failed')):
            with self.assertRaises(RuntimeError):self.create()
        self.assertEqual(service.applications(ADMIN)['total'],0)

    def test_notifications_are_recipient_scoped(self):
        self.create();self.assertEqual(len(api.notifications(1,50,TEACHER)['notifications']),1)
        self.assertEqual(api.notifications(1,50,OTHER)['notifications'],[])

    def test_locked_payroll_is_unchanged_and_review_created(self):
        self.execute("INSERT INTO faculty_salary_slips(FacultyID,SalaryMonth,BasicPay,NetPay,IsLocked,PayrollStatus) VALUES('F1','2026-11',30000,30000,1,'Paid')")
        result=self.create(leave_type='Loss Of Pay');decision=self.decide(result['id'])
        self.assertEqual(decision['payroll_reviews'],1)
        row=self.execute("SELECT NetPay,IsLocked FROM faculty_salary_slips WHERE FacultyID='F1'",fetch=True)[0]
        self.assertEqual((row['NetPay'],row['IsLocked']),(30000,1))
        self.assertEqual(len(api.payroll_reviews(1,50,ADMIN)['reviews']),1)

    def test_cross_month_half_day_is_assigned_to_end_date(self):
        result=self.create(from_date='2026-11-30',to_date='2026-12-01',session_mode='Half Day',leave_type='Loss Of Pay');self.decide(result['id'])
        with service.transaction() as c:
            self.assertEqual(hr.get_approved_leave_days_for_month(c,'F1','2026-11')['Loss Of Pay'],1)
            self.assertEqual(hr.get_approved_leave_days_for_month(c,'F1','2026-12')['Loss Of Pay'],.5)

    def test_cancel_restores_balance_and_payroll_usage(self):
        result=self.create();self.decide(result['id']);self.decide(result['id'],status='Cancelled',revision=2)
        with service.transaction() as c:
            self.assertEqual(hr.get_approved_leave_days_for_month(c,'F1','2026-11'),{})
            item=next(b for b in service.balance_data(c,'2026-27','F1')[0]['leave_balances'] if b['leave_type']=='Casual Leave')
            self.assertEqual(item['balance'],12)

    def test_http_schema_security_and_pagination_validation(self):
        app=FastAPI();app.include_router(hr.router)
        from AuthRouter import get_current_user
        app.dependency_overrides[get_current_user]=lambda:TEACHER
        client=TestClient(app)
        self.assertEqual(client.get('/api/faculty-hrm/leaves/applications?page_size=201').status_code,422)
        self.assertEqual(client.post('/api/faculty-hrm/leaves/policies',json=LeavePolicy(effective_from=NOW).model_dump(mode='json')).status_code,403)
        self.assertEqual(client.get('/api/faculty-hrm/leaves/applications').status_code,200)

    def test_reserved_pending_prevents_oversubscription(self):
        self.policy(reserve_pending=True,annual_entitlement=1)
        self.create()
        self.error(409,self.create,from_date='2026-11-13',to_date='2026-11-13')
        self.assertEqual(self.decide(service.applications(ADMIN)['applications'][0]['id'])['application_status'],'Approved')

    def test_unreserved_requests_revalidate_at_final_approval(self):
        self.policy(annual_entitlement=1)
        first=self.create();second=self.create(from_date='2026-11-13',to_date='2026-11-13')
        self.decide(first['id']);self.error(409,self.decide,second['id'])

    def test_bulk_requires_policy_and_validates_individually(self):
        self.policy(allow_bulk=True)
        first=self.create();second=self.create(from_date='2026-11-13',to_date='2026-11-13')
        result=api.bulk_decide(api.BulkDecision(applications=[api.BulkItem(application_id=first['id'],expected_revision=1),api.BulkItem(application_id=second['id'],expected_revision=0)],status='Approved',reason='Reviewed separately'),ADMIN)
        self.assertEqual([r['ok'] for r in result['results']],[True,False])

    def test_carry_forward_cannot_exceed_prior_balance_or_be_repeated(self):
        self.policy(leave_type='Earned Leave',carry_forward_limit=3)
        p=api.Adjustment(faculty_id='F1',leave_type='Earned Leave',academic_year='2026-27',days=3,kind='carry_forward',effective_on=NOW,reason='Approved rollover',client_key=uuid4().hex)
        api.adjust(p,ADMIN)
        self.error(409,api.adjust,p.model_copy(update={'client_key':uuid4().hex}),ADMIN)

    def test_new_policy_cannot_retroactively_recalculate_history(self):
        self.error(400,api.save_policy,LeavePolicy(effective_from=NOW-timedelta(days=1)),ADMIN)

    def test_read_scope_retains_prior_approver_after_advancing(self):
        self.policy(levels=[ApprovalLevel(name='Head',approvers=['head']),ApprovalLevel(name='Admin',admin=True)])
        result=self.create();self.decide(result['id'],user=HEAD)
        self.assertEqual(api.history(result['id'],HEAD)['application']['Status'],'Pending')
        self.decide(result['id'],revision=2)
        self.assertEqual(service.applications(HEAD,queue=True,status='Approved')['total'],1)

    def test_custom_unpaid_type_uses_payroll_classification(self):
        hr.save_leave_type_config(hr.LeaveTypeConfigPayload(leave_type='Unpaid Sabbatical',is_paid=False),ADMIN)
        result=self.create(leave_type='Unpaid Sabbatical',session_mode='Half Day');self.decide(result['id'])
        with service.transaction() as c:
            self.assertEqual(service.month_classification(c,'F1','2026-11')['unpaid'],.5)
            summary=hr.build_leave_payroll_summary(c,'F1','2026-11',30000)
            self.assertEqual((summary['lop_days'],summary['lop_deduction']),(.5,500))

    def test_payroll_does_not_deduct_paid_leave_or_double_count_lop_absence(self):
        # Use the actual HR payroll calculation; only schema setup and late sync are
        # bypassed because this isolated fixture has no biometric device setup.
        self.execute("INSERT INTO facultyattendance(ID,FacultyID,OnDate,`Leave`) VALUES(1,'F1','2026-11-12','Absent')")
        result=self.create();self.decide(result['id'])
        with patch.object(hr,'ensure_faculty_hrm_tables'),patch.object(hr,'sync_late_register'),patch.object(hr,'get_hr_policy_map',return_value={'F1':{**hr.HR_SETUP_DEFAULTS,'basic_pay':30000}}):
            summary=hr.get_monthly_hr_summary('2026-11','F1',ADMIN)['rows'][0]
        self.assertEqual((summary['absent_days'],summary['lop_days']),(0,0))
        self.assertEqual(self.execute("SELECT `Leave` FROM facultyattendance WHERE FacultyID='F1'",fetch=True)[0]['Leave'],'Absent')

    def test_server_estimate_matches_saved_snapshot(self):
        self.policy(exclude_holidays=True,weekly_off=[5,6])
        p=api.Estimate(faculty_id='F1',leave_type='Casual Leave',from_date='2026-11-12',to_date='2026-11-16',session_mode='Half Day')
        estimate=api.estimate(p,ADMIN)
        created=self.create(to_date='2026-11-16',session_mode='Half Day')
        self.assertEqual(estimate['calculation'],created['calculation'])

    def test_sla_uses_configured_target_and_actual_timestamps(self):
        self.policy(sla_hours=24)
        result=self.create();self.decide(result['id'])
        self.execute("UPDATE faculty_leave_applications SET AppliedOn='2026-11-10 10:00:00',DecisionOn='2026-11-10 12:00:00' WHERE id=%s",(result['id'],))
        summary=service.applications(ADMIN)['summary']
        self.assertEqual((summary['sla_eligible'],summary['sla_met'],summary['hours']),(1,1,2))

    def test_expiry_removes_unused_credit_without_deducting_past_consumption_twice(self):
        api.adjust(api.Adjustment(faculty_id='F1',leave_type='Casual Leave',academic_year='2026-27',days=3,effective_on='2026-09-01',expires_on='2026-10-31',reason='Temporary grant',client_key=uuid4().hex),ADMIN)
        result=self.create(from_date='2026-10-10',to_date='2026-10-11');self.decide(result['id'])
        item=next(b for b in hr.get_leave_balances(ADMIN,'2026-27','F1')['balances'][0]['leave_balances'] if b['leave_type']=='Casual Leave')
        self.assertEqual((item['used'],item['expired'],item['balance']),(2,1,12))

    def test_reused_retry_key_cannot_change_application(self):
        key=uuid4().hex;self.create(client_key=key)
        self.error(409,self.create,client_key=key,from_date='2026-11-13',to_date='2026-11-13')

    def test_unconfigured_identity_fails_closed(self):
        self.execute("DELETE FROM faculty_leave_identity WHERE Username='teacher'")
        self.error(403,hr.get_leave_balances,TEACHER,'2026-27')
        self.assertEqual(service.applications(TEACHER)['total'],0)

    def test_policy_service_period_is_enforced(self):
        self.policy(minimum_service_days=90)
        self.execute("UPDATE faculty SET doj='2026-11-01' WHERE Facultyid='F1'")
        self.error(400,self.create)

    def test_duplicate_reminder_dispatch_is_idempotent(self):
        self.policy(sla_hours=1)
        result=self.create()
        self.execute('UPDATE faculty_leave_request_state SET LevelStarted=UTC_TIMESTAMP()-INTERVAL 2 HOUR WHERE ApplicationID=%s',(result['id'],))
        api.reminders(ADMIN);api.reminders(ADMIN)
        notifications=api.notifications(1,50,ADMIN)['notifications']
        self.assertEqual(sum(n['Event']=='overdue' for n in notifications),1)

    def test_locked_slip_regeneration_is_rejected(self):
        self.execute("INSERT INTO faculty_salary_slips(FacultyID,SalaryMonth,BasicPay,NetPay,IsLocked,PayrollStatus) VALUES('F1','2026-11',30000,30000,1,'Paid')")
        with patch.object(hr,'ensure_faculty_hrm_tables'):
            self.error(409,hr.generate_faculty_salary_slip,hr.SalarySlipGeneratePayload(faculty_id='F1',salary_month='2026-11',basic_pay=30000),ADMIN)

    def test_two_tenant_databases_never_share_application_or_adjustment_rows(self):
        # Route the same identities to two independent tenant-local connections.
        other_db='erp_leave_test_'+uuid4().hex[:16]
        c=self.root.cursor();c.execute('CREATE DATABASE `'+other_db+'` CHARACTER SET utf8mb4')
        try:
            c.execute('SHOW TABLES FROM `'+self.dbname+'`')
            tables=[r[0] for r in c.fetchall()]
            for table in tables:
                c.execute(f'CREATE TABLE `{other_db}`.`{table}` LIKE `{self.dbname}`.`{table}`')
                if table in ('faculty','faculty_leave_types','faculty_leave_identity','ERP_Users','academicyear'):
                    c.execute(f'INSERT INTO `{other_db}`.`{table}` SELECT * FROM `{self.dbname}`.`{table}`')
            self.root.commit()
            from request_context import get_tenant_id,set_request_context,clear_request_context
            def tenant_connection():
                return mysql.connector.connect(**self.config,database=other_db if get_tenant_id()=='second' else self.dbname)
            with patch.object(database,'get_db_connection',side_effect=tenant_connection):
                set_request_context(tenant_id='first');self.create()
                set_request_context(tenant_id='second');self.assertEqual(service.applications(ADMIN)['total'],0)
                self.create();self.assertEqual(service.applications(ADMIN)['total'],1)
                set_request_context(tenant_id='first');self.assertEqual(service.applications(ADMIN)['total'],1)
                self.assertEqual(api.balance_history('F1','2026-27',1,50,ADMIN)['adjustments'],[])
        finally:
            clear_request_context()
            assert re.fullmatch('erp_leave_test_[a-f0-9]{16}',other_db)
            c.execute('DROP DATABASE `'+other_db+'`');c.close()

    def test_non_june_policy_preserves_assigned_year_and_long_year_alias(self):
        self.policy(academic_start_month=4)
        result=self.create(from_date='2027-04-12',to_date='2027-04-12',academic_year='2027-2028')
        self.decide(result['id'])
        self.assertEqual(service.applications(ADMIN,academic_year='2027-28')['total'],1)
        api.adjust(api.Adjustment(faculty_id='F1',leave_type='Casual Leave',academic_year='2027-2028',days=2,effective_on='2027-04-12',reason='April opening grant',client_key=uuid4().hex),ADMIN)
        with service.transaction() as c:
            item=next(b for b in service.balance_data(c,'2027-2028','F1','2027-04-12')[0]['leave_balances'] if b['leave_type']=='Casual Leave')
            self.assertEqual((item['used'],item['balance']),(1,13))

    def test_schema_migration_is_idempotent_and_preserves_records(self):
        from faculty_leave_migrations import provision_leave_workflows
        result=self.create()
        self.execute("INSERT INTO faculty_leave_types(LeaveType,DefaultDays,Active) VALUES('Preserve existing metadata',7,0)")
        conn=self.connect();c=conn.cursor()
        try:
            with database.schema_maintenance():
                provision_leave_workflows(c);provision_leave_workflows(c);conn.commit()
        finally:
            c.close();conn.close()
        self.assertEqual(api.history(result['id'],ADMIN)['application']['Status'],'Pending')
        row=self.execute("SELECT DefaultDays,Active FROM faculty_leave_types WHERE LeaveType='Preserve existing metadata'",fetch=True)[0]
        self.assertEqual((row['DefaultDays'],row['Active']),(7,0))

    def test_paid_classification_is_preserved_when_type_metadata_changes(self):
        result=self.create();self.decide(result['id'])
        self.execute("INSERT INTO faculty_leave_applications(FacultyID,LeaveType,FromDate,ToDate,TotalDays,Status) VALUES('F1','Casual Leave','2026-11-13','2026-11-13',1,'Approved')")
        try:
            hr.save_leave_type_config(hr.LeaveTypeConfigPayload(leave_type='Casual Leave',default_days=12,is_paid=False),ADMIN)
            item=next(b for b in hr.get_leave_balances(ADMIN,'2026-27','F1')['balances'][0]['leave_balances'] if b['leave_type']=='Casual Leave')
            self.assertEqual((item['used'],item['entitlement_used'],item['balance']),(2,2,10))
            with service.transaction() as c:
                self.assertEqual(service.month_classification(c,'F1','2026-11')['unpaid'],0)
            legacy=self.execute("SELECT SubmittedBy,PolicyJSON FROM faculty_leave_request_state WHERE Revision=0",fetch=True)[0]
            self.assertEqual(legacy['SubmittedBy'],'')
            self.assertEqual(service.decode(legacy['PolicyJSON'])['classification'],'paid')
        finally:
            self.execute("UPDATE faculty_leave_types SET IsPaid=1 WHERE LeaveType='Casual Leave'")

    def test_full_length_unicode_erp_approver_is_recorded_without_truncation(self):
        username='审批'+'x'*45
        self.execute('INSERT INTO ERP_Users(username,role) VALUES(%s,%s)',(username,'faculty'))
        self.policy(levels=[ApprovalLevel(name='Principal',approvers=[username])])
        result=self.create();self.decide(result['id'],user=dict(username=username,role='faculty'))
        self.assertEqual(api.history(result['id'],ADMIN)['application']['ApproverID'],username)

    def test_competing_requests_revalidate_balance_after_waiting_for_faculty_lock(self):
        self.policy(annual_entitlement=1)
        requests=[self.create()['id'],self.create(from_date='2026-11-13',to_date='2026-11-13')['id']]
        barrier=threading.Barrier(2);original=service.lock_faculty
        def lock(cursor,faculty):
            barrier.wait(timeout=5)
            return original(cursor,faculty)
        def decide(application):
            try:return self.decide(application)['application_status']
            except HTTPException as exc:return exc.status_code
        with patch.object(service,'lock_faculty',side_effect=lock),ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(decide,requests))
        self.assertCountEqual(results,['Approved',409])

    def test_owner_duplicate_requests_see_commits_after_identity_read(self):
        barrier=threading.Barrier(2);original=service.lock_faculty
        def lock(cursor,faculty):
            barrier.wait(timeout=5)
            return original(cursor,faculty)
        def create(_):
            payload=hr.LeaveApplicationPayload(faculty_id='F1',leave_type='Casual Leave',from_date='2026-11-12',to_date='2026-11-12',client_key=uuid4().hex)
            try:return hr.create_leave_application(payload,TEACHER)['status']
            except HTTPException as exc:return exc.status_code
        with patch.object(service,'lock_faculty',side_effect=lock),ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(create,range(2)))
        self.assertCountEqual(results,['success',409])

    def test_reminder_worker_reuses_resolved_connection(self):
        self.policy(sla_hours=1)
        result=self.create();self.execute('UPDATE faculty_leave_request_state SET LevelStarted=UTC_TIMESTAMP()-INTERVAL 2 HOUR WHERE ApplicationID=%s',(result['id'],))
        conn=self.connect()
        try:
            with patch.object(database,'get_db_connection',side_effect=AssertionError('Must not open fallback database')):
                self.assertEqual(service.run_school_reminders(conn)['processed'],1)
        finally:
            conn.close()


class PolicyDomainTests(unittest.TestCase):
    def test_invalid_years(self):
        for value in ['2026','2026-28','2026-2028',"2026'--",'']:
            with self.subTest(value=value),self.assertRaises(ValueError):year_bounds(value)

    def test_unknown_policy_fields_fail_closed(self):
        with self.assertRaises(ValueError):LeavePolicy(effective_from=NOW,arbitrary_permission=True)

    def test_paid_leave_overrides_absence_for_payroll_without_source_mutation(self):
        source=[dict(FacultyID='F1',OnDate='2026-11-12',Leave='Absent')]
        leave=dict(FacultyID='F1',FromDate='2026-11-12',ToDate='2026-11-12',SessionMode='Half Day')
        derived=payroll_attendance_rows(source,[leave],'2026-11-01','2026-11-30')[0]
        self.assertEqual((source[0]['Leave'],derived['Leave'],derived['uncovered_absence']),('Absent','Half Day',.5))


# Calendar and accrual matrices cover leap years, month boundaries, excluded days,
# half-day eligibility and annual rollover, in addition to transaction scenarios.
def duration_case(length,half):
    def run(self):
        start=date(2028,2,10);end=start+timedelta(days=length-1)
        policy=LeavePolicy(effective_from=NOW)
        days=calendar_days(start,end,'Half Day' if half else 'Full Day',policy)
        self.assertEqual(sum(days.values()),length-(.5 if half else 0))
        row=dict(FromDate=str(start),ToDate=str(end),SessionMode='Half Day' if half else 'Full Day',DaysJSON=json.dumps(days))
        self.assertEqual(leave_days_in_range(row,start,end),sum(days.values()))
    return run

for length in range(1,25):
    for half in [False,True]:
        setattr(PolicyDomainTests,f'test_duration_{length}_{"half" if half else "full"}',duration_case(length,half))

def accrual_case(month):
    def run(self):
        on=date(2026+(5+month)//12,(5+month)%12+1,1)
        self.assertEqual(accrued(12,LeavePolicy(effective_from=NOW,accrual='monthly'),'2026-27',on),month+1)
    return run

for month in range(12):setattr(PolicyDomainTests,f'test_accrual_month_{month+1}',accrual_case(month))


if __name__=='__main__':unittest.main()
