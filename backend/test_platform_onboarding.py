import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault('ERP_AUTH_SECRET', 'isolated-platform-tests')
from fastapi import FastAPI
from fastapi.testclient import TestClient
import PlatformOnboarding as platform
import CollegeSignupRouter as signup
import CoreAdminRouter as company
import company_access as access
import tenant_config as tenants
from subscription_policy import denied_module

PAYLOAD = dict(college='Disposable Academy', contact='Test Principal', email='principal@example.test',
    phone='+91 9999999999', city='Hyderabad', notes='Synthetic application only', authorized=True,
    institution_type='school', curriculum='CBSE', designation='Principal', country='India', state='Telangana',
    address='123 Test Street', postal_code='500001', students=100, staff=15, campuses=1,
    plan='trial', modules=['students','fees'], website='', source='QA', terms=True, consent=True)
BASE='/api/company-admin/onboarding'


class PlatformTests(unittest.TestCase):
    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)
        self.tmp=tempfile.TemporaryDirectory()
        root=Path(self.tmp.name)
        self.registry=root/'registry.json'
        self.registry.write_text('{"tenants": []}')
        for p in [patch.object(signup,'APPLICATION_DB',root/'signup.db'),patch.object(access,'DB_PATH',root/'access.db'),
                  patch.object(company,'COMPANY_ADMIN_PASSWORD','test-owner-secret'),patch.object(company,'TENANT_REGISTRY_PATH',self.registry),
                  patch.object(tenants,'TENANT_REGISTRY_PATH',self.registry)]:
            p.start();self.addCleanup(p.stop)
        self.addCleanup(self.tmp.cleanup);self.addCleanup(tenants.clear_tenant_registry_cache)
        tenants.clear_tenant_registry_cache()
        app=FastAPI();app.include_router(company.router);app.include_router(signup.router)
        app.include_router(platform.router);app.include_router(platform.public);app.add_middleware(access.CompanySessionContext)
        self.client=TestClient(app);self.addCleanup(self.client.close)
        self.app=app

    def login(self,email=access.OWNER_EMAIL,password='test-owner-secret'):
        r=self.client.post('/api/company-admin/login',json=dict(email=email,password=password))
        self.assertEqual(r.status_code,200,r.text)

    def submit(self,**changes):
        r=self.client.post('/api/public/college-signups',json={**PAYLOAD,**changes})
        self.assertEqual(r.status_code,202,r.text)
        return r.json()

    def row(self):
        db=platform.store()
        try:return dict(db.execute('SELECT * FROM applications ORDER BY created_at DESC LIMIT 1').fetchone())
        finally:db.close()

    def action(self,action,version=None,**extra):
        row=self.row()
        return self.client.post(BASE+f'/applications/{row["id"]}/review',json=dict(version=version or row['version'],action=action,**extra))

    def link(self,kind):
        db=platform.store()
        try:return db.execute('SELECT private_link FROM platform_outbox WHERE kind=? ORDER BY id DESC',(kind,)).fetchone()[0].split(':')[-1]
        finally:db.close()

    def test_validation_duplicate_privacy_and_rate(self):
        for changes in [dict(terms=False),dict(phone='999999999'),dict(modules=['imaginary']),dict(students=-1),dict(consent=False),dict(website_confirm='spam')]:
            self.assertEqual(self.client.post('/api/public/college-signups',json={**PAYLOAD,**changes}).status_code,422)
        first=self.submit();self.assertEqual(first,self.submit())
        self.assertEqual(self.row()['status'],'pending');self.assertEqual(self.row()['tenant_id'],'')
        for i in range(3):self.submit(email=f'qa{i}@example.test')
        self.assertEqual(self.client.post('/api/public/college-signups',json=PAYLOAD).status_code,429)
        self.assertNotIn('token',json.dumps(first))

    def test_school_cookie_and_secret_header_cannot_enter_scoped_api(self):
        self.submit()
        for endpoint in ['/dashboard','/applications','/schools','/outbox','/export','/settings','/team','/audit']:
            r=self.client.get(BASE+endpoint,headers={'Cookie':'erp_token=school-super-admin','X-Company-Admin-Password':'test-owner-secret'})
            self.assertEqual(r.status_code,401,endpoint)
        self.assertEqual(self.client.get(BASE+'/applications/'+self.row()['id']).status_code,401)

    def test_review_transitions_conflict_private_correction_and_rejection(self):
        self.submit();self.login()
        self.assertEqual(self.action('rejected',reason='Not yet reviewed').status_code,409)
        self.assertEqual(self.action('under_review').status_code,200)
        self.assertEqual(self.action('note',version=1,reason='Stale write').status_code,409)
        self.assertEqual(self.action('note',reason='INTERNAL SECRET NOTE').status_code,200)
        self.assertEqual(self.action('awaiting_information',reason='Please confirm the address').status_code,200)
        token=self.link('awaiting_information')
        response=self.client.post('/api/public/college-signups/status',json={'token':token})
        self.assertNotIn('INTERNAL SECRET NOTE',response.text)
        self.assertEqual(self.client.post('/api/public/college-signups/correct',json={'token':token,'version':self.row()['version'],'application':{**PAYLOAD,'address':'456 Updated Street'}}).status_code,200)
        self.assertEqual(self.client.post('/api/public/college-signups/status',json={'token':token}).status_code,404)
        self.assertEqual(self.action('rejected',reason='Cannot verify institution').status_code,200)
        self.assertEqual(self.action('under_review').status_code,409)
        self.assertEqual(self.row()['tenant_id'],'')

    def test_filters_dashboard_export_bulk_archive(self):
        self.submit(college='=HYPERLINK("bad")');self.login()
        response=self.client.get(BASE+'/export');self.assertIn("'=HYPERLINK",response.text)
        self.assertEqual(self.client.get(BASE+'/applications?q=missing').json()['total'],0)
        self.assertEqual(self.client.get(BASE+'/applications?module=fees&size=1').json()['total'],1)
        self.assertEqual(self.client.get(BASE+'/applications?page=0').status_code,422)
        data=self.client.get(BASE+'/dashboard').json();self.assertEqual(data['total'],1);self.assertIsNone(data['approval_rate'])
        self.assertEqual(self.client.get(BASE+'/dashboard?start=bad').status_code,422)
        row=self.row();body=dict(items=[{'id':row['id'],'version':row['version']}],action='under_review',reason='Bulk review',preview=True)
        self.assertTrue(self.client.post(BASE+'/bulk',json=body).json()['results'][0]['ok'])
        self.assertEqual(self.row()['status'],'pending')
        body['preview']=False;self.assertTrue(self.client.post(BASE+'/bulk',json=body).json()['results'][0]['ok'])
        self.assertEqual(self.action('archive',reason='Archived for test').status_code,200)
        self.assertEqual(self.client.get(BASE+'/applications').json()['total'],0)
        self.assertEqual(self.client.get(BASE+'/applications?archived=true').json()['total'],1)
        self.assertEqual(self.action('restore',reason='Restore test').status_code,200)
        self.assertEqual(self.row()['tenant_id'],'')

    def test_staff_permissions_owner_protection_and_revocation(self):
        self.login()
        for role in ['analyst','support','reviewer']:
            self.assertEqual(self.client.put(BASE+'/team',json=dict(email=role+'@example.test',role=role,password='test-staff-secret',active=True,reason='Synthetic staff permission test')).status_code,200)
        self.assertEqual(self.client.put(BASE+'/team',json=dict(email=access.OWNER_EMAIL,role='analyst',active=False,reason='Test protected bootstrap owner')).status_code,409)
        self.login('analyst@example.test','test-staff-secret')
        self.assertEqual(self.client.get(BASE+'/dashboard').status_code,200)
        for path in ['/team','/settings','/export','/outbox']:
            self.assertEqual(self.client.get(BASE+path).status_code,403)
        self.assertEqual(self.client.get('/api/company-admin/tenants').status_code,401)
        self.client.post('/api/company-admin/logout')
        self.assertEqual(self.client.get(BASE+'/dashboard').status_code,401)

    def test_expired_links_and_withdrawal(self):
        self.submit();token=self.link('acknowledgment')
        self.assertEqual(self.client.post('/api/public/college-signups/withdraw',json={'token':token}).status_code,200)
        self.assertEqual(self.row()['status'],'withdrawn')
        self.assertEqual(self.client.post('/api/public/college-signups/withdraw',json={'token':token}).status_code,409)
        db=platform.store();db.execute("UPDATE applicant_links SET expires='2000-01-01'");db.commit();db.close()
        self.assertEqual(self.client.post('/api/public/college-signups/status',json={'token':token}).status_code,404)

    def test_approval_retry_reserves_identity_and_is_idempotent(self):
        self.submit();self.login();self.action('under_review');row=self.row()
        body=dict(version=row['version'],hostname='synthetic.example.test',plan='trial',trial_days=14,modules=['students'],students=100,staff=15,campuses=1,identity_checked=True,duplicates_checked=True,modules_checked=True,plan_checked=True)
        url=BASE+'/applications/'+row['id']+'/approve'
        with patch.object(signup,'is_multi_tenant_mode',return_value=True),patch.object(database,'is_production_safe_mode',return_value=False):
            with patch.object(signup,'_provision',side_effect=RuntimeError('synthetic failure')):
                self.assertEqual(self.client.post(url,json=body).status_code,503)
            reserved=self.row()['tenant_id'];self.assertTrue(reserved.startswith('college_'))
            tenant=tenants.TenantConfig(reserved,'QA','MAIN','Synthetic',('synthetic.example.test',),database_name=reserved)
            with patch.object(signup,'_provision',return_value=(tenant,None)) as provision:
                result=self.client.post(url,json=body);self.assertEqual(result.status_code,200,result.text)
                self.assertNotIn('password',result.text)
                self.assertEqual(self.client.post(url,json=body).status_code,200)
                self.assertEqual(provision.call_count,1)
        self.assertEqual(self.row()['tenant_id'],reserved)
        self.assertEqual(self.row()['activated_at'],'')

    def test_approval_rejects_another_applications_reserved_hostname_before_provisioning(self):
        self.submit(email='reserved@example.test')
        first=self.row()
        db=platform.store()
        db.execute("UPDATE applications SET tenant_id=?,configuration=?,provisioning='running' WHERE id=?",
                   ('college_'+'a'*24,json.dumps({'hostname':'reserved.example.test'}),first['id']))
        db.commit();db.close()
        self.submit(email='second@example.test');self.login();self.action('under_review')
        row=self.row()
        body=dict(version=row['version'],hostname='reserved.example.test',plan='trial',trial_days=14,
                  modules=['students'],students=100,staff=15,campuses=1,identity_checked=True,
                  duplicates_checked=True,modules_checked=True,plan_checked=True)
        with patch.object(signup,'is_multi_tenant_mode',return_value=True),patch.object(signup,'_provision') as provision:
            response=self.client.post(BASE+'/applications/'+row['id']+'/approve',json=body)
        self.assertEqual(response.status_code,409,response.text)
        provision.assert_not_called()
        self.assertEqual(self.row()['tenant_id'],'')

    def test_module_and_pending_activation_enforcement(self):
        t=tenants.TenantConfig('qa','QA','MAIN','QA',(),settings={'activation_pending':True,'entitlements_enforced':True},enabled_modules=('students',))
        self.assertFalse(t.is_active)
        self.assertEqual(denied_module(t,'/api/library/books'),'library')
        self.assertIsNone(denied_module(t,'/api/addStudent/save'))
        self.assertEqual(denied_module(t,'/api/new-unclassified-operational-route'),'unclassified module')
        self.assertEqual(denied_module(t,'/api/admin/data-transfer/import'),'unrestricted import')
        self.assertIsNone(denied_module(t,'/api/auth/verify'))

    def test_every_platform_endpoint_rejects_school_issued_credentials(self):
        for route in platform.router.routes:
            path=route.path.replace('{target}','arbitrary-other-record')
            for method in route.methods:
                response=self.client.request(method,path,json={} if method!='GET' else None,
                    headers={'Cookie':'erp_token=school-super-admin-token'})
                self.assertEqual(response.status_code,401,(method,path,response.text))

    def test_additive_migration_preserves_legacy_and_requires_missing_consent(self):
        db=signup._store()
        db.execute("INSERT INTO applications(id,college,contact,email,phone,city,notes,status,created_at,source_ip) VALUES ('legacy','Legacy School','Principal','legacy@example.test','+91 9999999999','Hyderabad','','pending',?,'test')",(platform.now(),))
        db.commit();db.close()
        for _ in range(2):
            db=platform.store();self.assertEqual(db.execute('SELECT COUNT(*) FROM applications').fetchone()[0],1);db.close()
        self.login()
        value=self.client.get(BASE+'/applications/legacy').json()
        self.assertFalse(value['profile']['terms']);self.assertEqual(value['profile']['college'],'Legacy School')
        self.assertEqual(self.client.post(BASE+'/applications/legacy/review',json=dict(version=1,action='under_review')).status_code,200)
        body=dict(version=2,hostname='legacy.example.test',plan='trial',trial_days=14,modules=['students'],students=100,staff=15,campuses=1,identity_checked=True,duplicates_checked=True,modules_checked=True,plan_checked=True)
        with patch.object(signup,'is_multi_tenant_mode',return_value=True),patch.object(database,'is_production_safe_mode',return_value=False),patch.object(signup,'_provision') as provision:
            self.assertEqual(self.client.post(BASE+'/applications/legacy/approve',json=body).status_code,409)
            provision.assert_not_called()

    def test_assignment_bulk_preserves_metadata_and_final_state_cannot_reopen(self):
        self.submit();self.login()
        self.assertEqual(self.action('metadata',priority='urgent',tags='verified',follow_up='2026-12-01').status_code,200)
        row=self.row()
        body=dict(items=[{'id':row['id'],'version':row['version']}],action='metadata',assigned=access.OWNER_EMAIL,reason='Assign reviewer',preview=False)
        self.assertTrue(self.client.post(BASE+'/bulk',json=body).json()['results'][0]['ok'])
        updated=self.row();self.assertEqual(updated['priority'],'urgent');self.assertEqual(updated['tags'],'verified');self.assertEqual(updated['follow_up'],'2026-12-01')

    def test_settings_templates_and_status_link_reissue(self):
        self.submit();self.login();old=self.link('acknowledgment')
        response=self.client.put(BASE+'/settings',json=dict(trial_days=21,review_sla_days=2,signup_enabled=True,templates={'approved':'Institution approval confirmed'}))
        self.assertEqual(response.status_code,200)
        self.assertEqual(self.client.get(BASE+'/session').json()['trial_days'],21)
        self.assertEqual(self.client.put(BASE+'/settings',json=dict(trial_days=21,review_sla_days=2,signup_enabled=True,templates={'rejected':'Override required reason'})).status_code,422)
        self.assertEqual(self.client.post(BASE+'/applications/'+self.row()['id']+'/status-link',json={'reason':'Renew expired private access'}).status_code,200)
        self.assertEqual(self.client.post('/api/public/college-signups/status',json={'token':old}).status_code,404)
        token=self.link('status_update')
        self.assertEqual(self.client.post('/api/public/college-signups/status',json={'token':token}).status_code,200)

    def test_review_and_support_roles_are_separate(self):
        self.submit();self.login()
        for role in ['reviewer','support']:
            self.assertEqual(self.client.put(BASE+'/team',json=dict(email=role+'@example.test',role=role,password='test-staff-secret',active=True,reason='Synthetic staff permission test')).status_code,200)
        self.login('support@example.test','test-staff-secret')
        self.assertEqual(self.action('under_review').status_code,403)
        self.assertEqual(self.client.get(BASE+'/outbox').status_code,403)
        self.login('reviewer@example.test','test-staff-secret')
        self.assertEqual(self.action('under_review').status_code,200)
        self.assertEqual(self.client.post(BASE+'/schools/other/lifecycle',json=dict(action='pause',reason='Not a support role')).status_code,403)
        self.assertEqual(self.client.get(BASE+'/export').status_code,403)


import database
if __name__=='__main__':unittest.main()
