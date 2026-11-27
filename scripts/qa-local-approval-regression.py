"""Approve one new local school and check existing schools with real restricted accounts.

Uses in-process HTTP requests and loopback MySQL only. No production connection,
external notification, or deployment. Retains synthetic school and local evidence.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import secrets
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))

# Representative authenticated reads for every product module, including its
# main data views. An HTTP 4xx/5xx is a failure, not accepted as smoke coverage.
VIEWS = {
    'students': ['/api/admin/school-profile', '/api/users/admin/list', '/api/student-support/records', '/api/wellbeing/grievances/meta'],
    'admissions': ['/api/admissions-pipeline/meta', '/api/admissions-pipeline/leads'],
    'attendance': ['/api/student-attendance/meta', '/api/student-attendance/defaults', '/api/institute-working-days?year=2026', '/api/face-attendance/status'],
    'exams': ['/api/exams/courses', '/api/lesson-plan/meta', '/api/assignment-tracker/meta', '/api/timetable-builder-v2/state'],
    'fees': ['/api/feemaster/meta', '/api/feepayment/misc-groups'],
    'transport': ['/api/transport/meta', '/api/transport/routes', '/api/transport/buses'],
    'library': ['/api/library/summary', '/api/library/titles', '/api/library/loans', '/api/library/policy'],
    'staff': ['/api/faculty-hrm/meta', '/api/faculty-hrm/manage/list', '/api/faculty-hrm/dashboard', '/api/faculty-hrm/hr-config'],
    'parents': ['/api/parent/admin/overview', '/api/parent/admin/parents'],
    'hostel': ['/api/hostel-management/meta', '/api/hostel-management/rooms', '/api/hostel-management/report-totals'],
    'inventory': ['/api/inventory/bootstrap', '/api/inventory/purchases', '/api/inventory/sales'],
    'communications': ['/api/mega-communication/meta', '/api/mega-communication/queue'],
    'campus': ['/api/event-planner/meta', '/api/event-planner/events', '/api/visitor-management/meta', '/api/visitor-management/visitors'],
    'documents': ['/api/drive-documents/capabilities', '/api/drive-documents/settings', '/api/drive-documents/access', '/api/drive-documents/documents'],
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--resume', type=Path)
    parser.add_argument('--workflows', action='store_true', help='Also run student/fees/attendance/marks CRUD on three existing synthetic schools')
    parser.add_argument('--upgrade-existing', action='store_true', help='Back up and explicitly upgrade the ten existing local QA schemas')
    args = parser.parse_args()
    output = args.resume.resolve() if args.resume else ROOT / 'artifacts' / ('local-approval-regression-' + secrets.token_hex(4))
    if not output.resolve().is_relative_to((ROOT / 'artifacts').resolve()):
        raise RuntimeError('Evidence must stay inside local artifacts')
    output.mkdir(parents=True, exist_ok=True)
    state_path = output / 'private-state.json'
    if state_path.exists():
        state = json.loads(state_path.read_text())
    else:
        state = dict(run=secrets.token_hex(4), school_password=secrets.token_urlsafe(24),
                     auth_secret=secrets.token_urlsafe(32), credential_key=secrets.token_urlsafe(32),
                     owner_password=secrets.token_urlsafe(24))
        state_path.write_text(json.dumps(state), encoding='utf-8')
    os.environ.update(MULTI_TENANT_MODE='true', ERP_COMPANY_STORE='mysql', PRODUCTION_SAFE_MODE='true',
        ERP_AUTH_SECRET=state['auth_secret'], ERP_TENANT_CREDENTIAL_KEY=state['credential_key'],
        ERP_COMPANY_ADMIN_PASSWORD=state['owner_password'], ERP_BACKUP_SCHEDULER_DISABLED='true',
        ERP_HOMEWORK_REMINDERS_DISABLED='true', ERP_WHATSAPP_LOCAL_TEST_MODE='true')
    import database
    import local_school_credentials as vault
    config = database.refresh_db_config()
    vault.identity(config)  # Raises before any database connection for non-loopback hosts.
    for key in ('host', 'port', 'user', 'password'):
        os.environ['ERP_MASTER_DB_' + key.upper()] = str(config[key])
        os.environ['ERP_PROVISION_DB_' + key.upper()] = str(config[key])
    os.environ['ERP_MASTER_DB_NAME'] = 'qa_approval_' + state['run']
    import company_store
    company_store.initialize()
    from fastapi.testclient import TestClient
    from main import app
    import PlatformOnboarding as platform
    if set(VIEWS) != set(platform.MODULES):
        raise RuntimeError('The local module test catalogue must cover every product module')
    import tenant_config
    from test_platform_onboarding import PAYLOAD
    from connection_budget import connections

    existing = json.loads((ROOT / 'artifacts/ten-school-qa/tenants.json').read_text())['tenants']
    manifest = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text())
    current = company_store.read_registry()
    if not current['tenants']:
        for tenant in existing:
            cfg = tenant_config._tenant_from_dict(tenant).mysql_config(require_credentials=False)
            vault.identity(cfg)
            if not vault.lookup(cfg):
                raise RuntimeError('Existing school has not been migrated to a restricted account')
            tenant['enabled_modules'] = list(platform.MODULES)
            tenant['settings'] = {**tenant.get('settings', {}), 'entitlements_enforced': True}
        company_store.write_registry(dict(tenants=existing, revision=current['revision']))
    result = dict(local_only=True, master=os.environ['ERP_MASTER_DB_NAME'], checks=[], workflows=[],
                  coverage='Authenticated API module reads on all ten existing QA schools and new school; no browser coverage')
    prior_results = output / 'results.json'
    if prior_results.exists():
        previous = json.loads(prior_results.read_text())
        if previous.get('schema_upgrades'):
            result['schema_upgrades'] = previous['schema_upgrades']
        (output / ('results-before-' + secrets.token_hex(3) + '.json')).write_bytes(prior_results.read_bytes())
    def save():
        (output / 'results.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    def call(client, label, method, path, data=None, expected=200, module=None, school=None, headers=None):
        response = client.request(method, path, json=data, headers=headers)
        try: body = response.json()
        except ValueError: body = dict(raw=response.text[:1000])
        ok = response.status_code == expected
        if ok and isinstance(body, dict) and expected == 200:
            ok = body.get('success') is not False and body.get('status') != 'error'
        result['checks'].append(dict(label=label, school=school, module=module, method=method,
            path=path, status=response.status_code, passed=ok, **({} if ok else {'response': body})))
        save()
        if not ok: print(f'FAIL {school or label}: {path}: {response.status_code} {str(body)[:180]}', flush=True)
        return body, ok
    def required(client, label, method, path, data=None, expected=200):
        body, ok = call(client, label, method, path, data, expected)
        if not ok: raise RuntimeError('Required onboarding step failed: ' + label)
        return body

    try:
        if args.upgrade_existing:
            from school_backup import backup
            from school_migrations import apply
            result['schema_upgrades'] = []
            for item in existing:
                cfg = tenant_config._tenant_from_dict(item).mysql_config(require_credentials=False)
                vault.identity(cfg)
                conn = database.get_provisioning_connection(cfg['database'], host=cfg['host'], port=cfg['port'])
                try:
                    archive = backup(conn, output / (item['tenant_id'] + '-pre-schema-upgrade.jsonl.gz'))
                    upgrade = apply(conn)
                    result['schema_upgrades'].append(dict(tenant_id=item['tenant_id'], backup=archive, migration=upgrade))
                    save()
                    print('Upgraded local schema ' + item['tenant_id'], flush=True)
                finally:
                    conn.close()
        owner = TestClient(app, base_url='http://platform.example.test', raise_server_exceptions=False)
        required(owner, 'owner login', 'POST', '/api/company-admin/login',
            dict(email='saisatish@indianservers.com', password=state['owner_password']))
        applicant = TestClient(app, base_url='http://platform.example.test', raise_server_exceptions=False)
        base = '/api/company-admin/onboarding/applications'
        if 'application' not in state:
            required(applicant, 'public signup', 'POST', '/api/public/college-signups',
                {**PAYLOAD, 'college': 'Local Approval Regression Academy', 'email': 'approval-' + state['run'] + '@example.test', 'modules': list(platform.MODULES), 'students': 200, 'staff': 40}, 202)
            rows = required(owner, 'application list', 'GET', base + '?size=100')['items']
            state['application'] = next(r['id'] for r in rows if r['email'] == 'approval-' + state['run'] + '@example.test')
            state_path.write_text(json.dumps(state), encoding='utf-8')
        url = base + '/' + state['application']
        row = required(owner, 'application detail', 'GET', url)
        if row['status'] == 'pending':
            required(owner, 'company review', 'POST', url + '/review', dict(version=row['version'], action='under_review', reason='Local synthetic school verification'))
            row = required(owner, 'reviewed application', 'GET', url)
        host = 'approval-' + state['run'] + '.example.test'
        approved = required(owner, 'approve new school', 'POST', url + '/approve', dict(version=row['version'], hostname=host,
            plan='trial', trial_days=14, modules=list(platform.MODULES), students=200, staff=40, campuses=1,
            identity_checked=True, duplicates_checked=True, modules_checked=True, plan_checked=True))
        tenant = tenant_config.get_tenant_by_id(approved['tenant_id'])
        row = required(owner, 'approved application', 'GET', url)
        if not row['activated_at']:
            outbox = required(owner, 'private activation invitation', 'GET', '/api/company-admin/onboarding/outbox')['items']
            token = next(r['private_link'].split(':')[-1] for r in outbox if r['application'] == state['application'] and r['kind'] == 'invitation')
            required(applicant, 'activate school administrator', 'POST', '/api/public/college-signups/activate', dict(token=token, password=state['school_password']))
        new_school = TestClient(app, base_url='http://' + host, raise_server_exceptions=False)
        required(new_school, 'new school login', 'POST', '/api/auth/login', dict(username='admin', password=state['school_password']))
        years = required(new_school, 'read academic years', 'GET', '/api/admin/settings/academicyears')
        if '2026-27' not in json.dumps(years):
            required(new_school, 'add academic year', 'POST', '/api/admin/settings/academicyears', dict(data={'AcademicYears': '2026-27'}))
        required(new_school, 'select current academic year', 'POST', '/api/admin/currentAcademicYear', dict(data={'AcademicYear': '2026-27'}))
        if not state.get('sample_imported'):
            required(new_school, 'import new school synthetic records', 'POST', '/api/sample-data/import', dict(confirmation='IMPORT'))
            state['sample_imported'] = True
            state_path.write_text(json.dumps(state), encoding='utf-8')
        tenant = tenant_config.get_tenant_by_id(approved['tenant_id'])
        cfg = tenant.mysql_config()
        assert cfg['user'].startswith('school_') and cfg['user'] != config['user']
        conn = database._pooled_connection(cfg, tenant.tenant_id)
        cur = conn.cursor(); cur.execute('SHOW GRANTS'); grants = [r[0] for r in cur.fetchall()]
        assert len(grants) == 2
        assert any(g.startswith('GRANT USAGE ON *.* TO ') for g in grants)
        assert any(g.startswith('GRANT SELECT, INSERT, UPDATE, DELETE ON ') for g in grants)
        cur.execute('SELECT DATABASE()'); assert cur.fetchone()[0] == tenant.database_name
        cur.execute("SELECT state FROM school_schema_versions ORDER BY applied_at DESC LIMIT 1")
        assert cur.fetchone()[0] == 'applied'
        cur.execute('SELECT COUNT(*) FROM studfulldetails'); assert cur.fetchone()[0] > 0
        cur.execute('SHOW DATABASES'); visible = {r[0] for r in cur.fetchall()}
        assert visible <= {tenant.database_name, 'information_schema', 'performance_schema'}
        denied = 0
        for other in [t['database_name'] for t in existing] + [os.environ['ERP_MASTER_DB_NAME']]:
            try: cur.execute('USE `' + other + '`')
            except database.mysql.connector.Error as error:
                assert error.errno == 1044
                denied += 1
            else: raise AssertionError('New school can access another database')
        cur.close(); conn.close()
        result['new_school'] = dict(tenant_id=tenant.tenant_id, database=tenant.database_name,
            user=cfg['user'], grants=grants, other_databases_denied=denied, hostname=host)
        for item in existing:
            old_cfg = tenant_config._tenant_from_dict(item).mysql_config()
            old = database._pooled_connection(old_cfg, item['tenant_id']); c = old.cursor()
            try:
                try: c.execute('USE `' + tenant.database_name + '`')
                except database.mysql.connector.Error as error: assert error.errno == 1044
                else: raise AssertionError('Existing school accessed newly approved database')
            finally: c.close(); old.close()

        def check_modules(client, name, username, password):
            login, ok = call(client, 'existing school login', 'POST', '/api/auth/login', dict(username=username, password=password), school=name)
            if not ok: return
            call(client, 'verify signed session', 'GET', '/api/auth/verify', school=name)
            for module, views in VIEWS.items():
                for path in views:
                    call(client, 'module data view', 'GET', path, module=module, school=name)
            call(client, 'student search', 'POST', '/api/search/students', {'Query': 'C6A01'}, module='students', school=name)
            for module, path in [('attendance', '/api/student-attendance/day?course=Class%206&section=A&academic_year=2026-27&on_date=2026-11-05'),
                                 ('exams', '/api/marks/list?course=Class%206&section=A&academic_year=2026-27&exam=Midterm%20QA'),
                                 ('fees', '/api/feepayment/structure?course=Class%206&academic_year=2026-27')]:
                call(client, 'module records', 'GET', path, module=module, school=name)
            other_host = host if name != tenant.tenant_id else existing[0]['hostnames'][0]
            call(client, 'session cross-school denied', 'GET', '/api/auth/verify', expected=403,
                 school=name, headers={'host': other_host})
        for item in existing:
            with TestClient(app, base_url='http://' + item['hostnames'][0], raise_server_exceptions=False) as client:
                check_modules(client, item['tenant_id'], 'qa_admin', manifest['password'])
            print('Checked existing school ' + item['tenant_id'], flush=True)
        check_modules(new_school, tenant.tenant_id, 'admin', state['school_password'])
        if args.workflows:
            spec = importlib.util.spec_from_file_location('workflow_qa', ROOT / 'scripts/qa-three-school-regression.py')
            workflow = importlib.util.module_from_spec(spec); spec.loader.exec_module(workflow)
            for number in (1, 2, 3):
                result['workflows'].append(dict(school=number, passed=workflow.run(number, 1)))
                save()
        new_school.close(); applicant.close(); owner.close()
        result['passed'] = all(c['passed'] for c in result['checks']) and all(w['passed'] for w in result['workflows'])
        result['connection_budget'] = connections.snapshot()
    except Exception as error:
        result['passed'] = False
        result['runner_error'] = repr(error)
        import traceback; traceback.print_exc()
    finally:
        save()
    print(json.dumps(dict(passed=result['passed'], checks=len(result['checks']),
        failed=sum(not c['passed'] for c in result['checks']), evidence=str(output / 'results.json'))), flush=True)
    return 0 if result['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
