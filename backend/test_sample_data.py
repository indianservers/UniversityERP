import os
os.environ.setdefault('ERP_AUTH_SECRET','sample-data-unit-tests-only')
import unittest
from types import SimpleNamespace
from unittest.mock import patch,MagicMock
from fastapi import FastAPI
from fastapi.testclient import TestClient
from AuthRouter import get_current_user
import SampleDataRouter as samples
from sample_data_pack import build_pack,MODULES

class SampleDataTests(unittest.TestCase):
    def test_other_worker_observes_sample_ledger_change(self):
        db=samples.database; connection=MagicMock()
        connection.cursor.return_value.fetchone.side_effect=[('imported','SAMPLE-A','now'),('removed','SAMPLE-A','later'),('removed','SAMPLE-A','later')]
        tenant=SimpleNamespace(settings={'sample_data_eligible':True})
        with patch.dict(db._SETUP_CACHE,{},clear=True),patch.object(db,'get_tenant_id',return_value='school-a'),patch.object(db,'get_tenant_by_id',return_value=tenant),patch.object(db,'_fetch_setup_cache_payload',side_effect=[{'courses':['Sample class']},{'courses':['Real class']}]) as load:
            self.assertEqual(db.get_cached_setup_data(connection)['courses'],['Sample class'])
            self.assertEqual(db.get_cached_setup_data(connection)['courses'],['Real class'])
            self.assertEqual(db.get_cached_setup_data(connection)['courses'],['Real class'])
            self.assertEqual(load.call_count,2)

    def test_setup_cache_is_invalidated_after_commit_only(self):
        connection=MagicMock()
        with patch.object(samples.database,'get_db_connection',return_value=connection),patch.object(samples.database,'clear_setup_cache') as clear,patch.object(samples,'get_tenant_id',return_value='school-a'):
            with samples.session(invalidate_setup=True):
                clear.assert_not_called()
            connection.commit.assert_called_once()
            clear.assert_called_once_with('tenant:school-a')

    def test_failed_sample_change_keeps_setup_cache(self):
        connection=MagicMock()
        with patch.object(samples.database,'get_db_connection',return_value=connection),patch.object(samples.database,'clear_setup_cache') as clear:
            with self.assertRaises(ValueError):
                with samples.session(invalidate_setup=True):raise ValueError('conflict')
            clear.assert_not_called()
            connection.rollback.assert_called_once()

    def test_sample_values_fit_the_actual_module_forms(self):
        import re
        from pathlib import Path
        frontend=Path(__file__).resolve().parents[1]/'frontend'
        pack=build_pack('SAMPLE-TEST',academic_year='2025-26')
        for table,field,file,select_id in [
            ('admissions_pipeline_leads','stage','AdmissionsPipeline.html','lead-stage'),
            ('admissions_pipeline_leads','priority','AdmissionsPipeline.html','lead-priority'),
            ('school_visitors','status','VisitorManagement.html','visitor-status'),
            ('school_event_planner','status','SchoolEventPlannerManage.html','event-status')]:
            html=(frontend/file).read_text(encoding='utf-8')
            control=re.search(r'<select[^>]*id="'+select_id+r'"[^>]*>(.*?)</select>',html,re.S).group(1)
            allowed=set(re.findall(r'<option[^>]*value="([^"]*)"',control))
            self.assertTrue(all(r['data'][field] in allowed for r in pack if r['table']==table),(table,field))
        self.assertTrue(all(r['data']['condition_name'] in {'Good','Worn','Damaged','Lost'} for r in pack if r['table']=='library_v2_copies'))
        self.assertTrue(all(r['data']['Seattype']=='Regular' for r in pack if r['table']=='studfulldetails'))
        self.assertTrue(all(r['data']['AcademicYear']=='2025-26' for r in pack if r['table']=='exams_marks'))

    def test_full_pack_covers_all_signup_modules_and_300_records(self):
        pack=build_pack('SAMPLE-TEST')
        self.assertGreaterEqual(len(pack),300)
        self.assertEqual({r['module'] for r in pack},set(MODULES))
        self.assertEqual(len([r for r in pack if r['table']=='studfulldetails']),60)

    def test_pack_has_no_credentials_or_external_delivery_jobs(self):
        pack=build_pack('SAMPLE-TEST')
        self.assertFalse({r['table'] for r in pack}&{'parent_login','school_notifications','whatsapp_outbox','sms_outbox'})
        self.assertTrue(all(r['data']['is_active']==0 and r['data']['password'] is None and r['data']['role']=='parent' for r in pack if r['table']=='erp_users'))
        self.assertTrue(all(r['data']['is_active']==0 for r in pack if r['module']=='communications'))

    def test_module_subset_uses_same_student_identities(self):
        pack=build_pack('SAMPLE-TEST',{'students','library'})
        self.assertEqual({r['module'] for r in pack},{'students','library'})
        ids={r['data']['Stud_ID'] for r in pack if r['table']=='studfulldetails'}
        self.assertTrue(all(r['data']['stud_id'] in ids for r in pack if r['table']=='library_v2_loans'))

    def test_company_approval_and_activation_required(self):
        for tenant in (None,SimpleNamespace(is_active=False,settings={'sample_data_eligible':True}),SimpleNamespace(is_active=True,settings={})):
            with patch.object(samples,'get_tenant_by_id',return_value=tenant):
                with self.assertRaises(samples.HTTPException):samples.eligible_tenant()

    def test_exact_opt_in_before_database_access(self):
        with patch.object(samples,'eligible_tenant'),patch.object(samples,'session') as connection:
            with self.assertRaises(samples.HTTPException):samples.import_samples(samples.Confirmation(confirmation='yes'),{'role':'admin'})
            connection.assert_not_called()

    def test_non_admin_cannot_import_remove_or_restore(self):
        app=FastAPI();app.include_router(samples.router)
        app.dependency_overrides[get_current_user]=lambda:{'role':'teacher','username':'teacher'}
        client=TestClient(app)
        for action in ('import','remove','restore'):
            self.assertEqual(client.post('/api/sample-data/'+action,json={'confirmation':'IMPORT'}).status_code,403)

    def test_failed_mutation_rolls_back(self):
        conn=MagicMock();conn.cursor.return_value.fetchone.return_value={'state':'offered'}
        with patch.object(samples.database,'get_db_connection',return_value=conn):
            with self.assertRaises(RuntimeError):
                with samples.session():raise RuntimeError('mid-import failure')
        conn.rollback.assert_called_once();conn.commit.assert_not_called();conn.close.assert_called_once()

if __name__=='__main__':unittest.main()
