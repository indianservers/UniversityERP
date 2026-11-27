"""Six real MySQL school signups via the full API; isolated local master only.

Keeps synthetic databases for inspection. No email/SMS/payment delivery occurs.
Run using the repository venv. Evidence is written under ignored artifacts/.
"""
import json
import os
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
os.environ.update(MULTI_TENANT_MODE='true', PRODUCTION_SAFE_MODE='true', ERP_COMPANY_STORE='mysql',
                  ERP_AUTH_SECRET='isolated-six-school-qa-only', ERP_COMPANY_ADMIN_PASSWORD='Isolated-QA-Owner-Only!',
                  ERP_BACKUP_SCHEDULER_DISABLED='true', ERP_HOMEWORK_REMINDERS_DISABLED='true')
import database

config = database.refresh_db_config()
assert config['host'] in ('localhost', '127.0.0.1'), 'QA permits loopback MySQL only'
for key in ('host', 'port', 'user', 'password'):
    os.environ['ERP_MASTER_DB_' + key.upper()] = str(config[key])
    os.environ['ERP_DB_' + key.upper()] = str(config[key])
run_id = sys.argv[sys.argv.index('--resume')+1] if '--resume' in sys.argv else secrets.token_hex(4)
os.environ['ERP_MASTER_DB_NAME'] = 'qa_company_' + run_id
import company_store
company_store.initialize()
from fastapi.testclient import TestClient
from main import app
from test_platform_onboarding import PAYLOAD
import PlatformOnboarding as platform
import tenant_config
from connection_budget import connections
from school_backup import backup, restore_new

OUT = ROOT / 'artifacts' / ('school-isolation-' + run_id)
OUT.mkdir(parents=True, exist_ok=True)
checks = []
schools = []
BASE = '/api/company-admin/onboarding'


def call(client, method, path, data=None, status=200, **kwargs):
    result = client.request(method, path, json=data, **kwargs)
    checks.append(dict(method=method, path=path, status=result.status_code, expected=status))
    if result.status_code != status:
        raise AssertionError(f'{method} {path}: {result.status_code}: {result.text[:1000]}')
    return result.json()


def run():
    owner = TestClient(app, base_url='http://platform.example.test', client=('127.0.0.1', 50000))
    call(owner, 'GET', BASE + '/dashboard', status=401)
    call(owner, 'POST', '/api/company-admin/login', dict(email='saisatish@indianservers.com', password='Isolated-QA-Owner-Only!'))
    for i in range(6):
        applicant = TestClient(app, base_url='http://platform.example.test', client=(f'127.0.0.{i+10}', 50000))
        email = f'school-{run_id}-{i}@example.test'
        host = f'school-{run_id}-{i}.example.test'
        call(applicant, 'POST', '/api/public/college-signups', {**PAYLOAD, 'college': f'Synthetic School {i+1}', 'email': email, 'modules': list(platform.MODULES), 'students': 200, 'staff': 40}, status=202)
        row = next(r for r in call(owner, 'GET', BASE + '/applications?size=100')['items'] if r['email'] == email)
        target = row['id']
        url = BASE + '/applications/' + target
        if row['status'] == 'pending':
            call(owner, 'POST', url + '/review', dict(version=row['version'], action='under_review', reason='Verified synthetic institution and contact'))
        row = call(owner, 'GET', url)
        approved = call(owner, 'POST', url + '/approve', dict(version=row['version'], hostname=host, plan='trial', trial_days=14, modules=list(platform.MODULES), students=200, staff=40, campuses=1, identity_checked=True, duplicates_checked=True, modules_checked=True, plan_checked=True))
        tenant_id = approved['tenant_id']
        school = TestClient(app, base_url='http://' + host)
        row = call(owner, 'GET', url)
        if not row['activated_at']:
            call(school, 'POST', '/api/auth/login', dict(username='admin', password='Synthetic-School-Admin-Only!'), status=404)
            outbox = call(owner, 'GET', BASE + '/outbox')['items']
            token = next(r['private_link'].split(':')[-1] for r in outbox if r['application'] == target and r['kind'] == 'invitation')
            call(applicant, 'POST', '/api/public/college-signups/activate', dict(token=token, password='Synthetic-School-Admin-Only!'))
        call(school, 'POST', '/api/auth/login', dict(username='admin', password='Synthetic-School-Admin-Only!'))
        call(school, 'GET', '/api/auth/verify')
        call(school, 'GET', BASE + '/applications', status=403)
        sample = call(school, 'POST', '/api/sample-data/import', dict(confirmation='IMPORT'))
        tenant = tenant_config.get_tenant_by_id(tenant_id)
        conn = database._pooled_connection(tenant.mysql_config(), tenant_id)
        counts = {}
        try:
            cur = conn.cursor(buffered=True)
            for table in ('studfulldetails', 'primarydata_courses', 'primarydata_sections', 'attendance_monthlyattendance_student', 'exams_marks', 'fees_feestransactions', 'parent_details', 'faculty'):
                cur.execute('SELECT COUNT(*) FROM `' + table + '`'); counts[table] = cur.fetchone()[0]
                assert counts[table] > 0, table
            cur.execute("SELECT state FROM school_schema_versions"); assert cur.fetchone()[0] == 'applied'
            other_db = schools[0]['database'] if schools else os.environ['ERP_MASTER_DB_NAME']
            try:
                cur.execute(f'SELECT * FROM `{other_db}`.company_tenants' if not schools else f'SELECT * FROM `{other_db}`.studfulldetails')
            except database.mysql.connector.Error as exc:
                assert exc.errno in (1142, 1044), exc
            else:
                raise AssertionError('School credential accessed another database')
            cur.close()
        finally:
            conn.close()
        schools.append(dict(tenant_id=tenant_id, application_id=target, hostname=host, database=tenant.database_name, records=sample['records'], counts=counts))
        if i:
            call(school, 'GET', '/api/auth/verify', status=403, headers={'host': schools[0]['hostname']})
        lifecycle = BASE + '/schools/' + tenant_id + '/lifecycle'
        call(owner, 'POST', lifecycle, dict(action='pause', reason='Synthetic platform-owner suspension test'))
        call(school, 'GET', '/api/auth/verify', status=404)
        call(owner, 'POST', lifecycle, dict(action='resume', reason='Synthetic platform-owner restoration test'))
        call(school, 'GET', '/api/auth/verify')
        call(owner, 'POST', lifecycle, dict(action='extend_trial', reason='Synthetic platform-owner extension test', trial_days=5))
        school.close(); applicant.close()
        print(f'PASS school {i+1}: {sample["records"]} records, owner lifecycle and isolation verified', flush=True)
    assert len({s['database'] for s in schools}) == 6
    dashboard = call(owner, 'GET', BASE + '/dashboard')
    assert dashboard['counts']['approved'] == 6 and dashboard['activated'] == 6
    call(owner, 'GET', BASE + '/schools')
    for school in schools:
        call(owner, 'GET', BASE + '/schools/' + school['tenant_id'] + '/statistics')
    # Real streaming backup and isolated restore for one school, including all records.
    tenant = tenant_config.get_tenant_by_id(schools[0]['tenant_id'])
    conn = database._pooled_connection(tenant.mysql_config(), tenant.tenant_id)
    try:
        archive = backup(conn, OUT / (tenant.tenant_id + '.jsonl.gz'))
    finally:
        conn.close()
    restored = restore_new(archive['path'], config, archive['sha256'])
    # The master contains no school operational tables.
    with company_store.session() as db:
        cur = db.conn.cursor(); cur.execute('SHOW TABLES'); tables = [r[0] for r in cur.fetchall()]; cur.close()
        assert not {'ERP_Users', 'ERP_Sessions', 'Parent_Details', 'studfulldetails'} & set(tables)
    result = dict(master=os.environ['ERP_MASTER_DB_NAME'], schools=schools, checks=checks, restore=restored,
                  backup={k:v for k,v in archive.items() if k != 'counts'}, connection_budget=connections.snapshot(),
                  offsite='Not configured; local backup/restore drill only', passed=True)
    (OUT / 'results.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(dict(passed=True, schools=6, http_checks=len(checks), restore=restored, evidence=str(OUT / 'results.json'))), flush=True)


if __name__ == '__main__':
    try:
        run()
    except BaseException:
        (OUT / 'failure.json').write_text(json.dumps(dict(master=os.environ['ERP_MASTER_DB_NAME'], schools=schools, checks=checks), indent=2))
        raise
