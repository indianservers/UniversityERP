"""Live HTTP + local MySQL acceptance check. Creates only disposable QA resources."""
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import time

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
OWNER = 'saisatish@indianservers.com'


def run():
    import database
    config = database.refresh_db_config()
    if config['host'] not in {'localhost', '127.0.0.1'}:
        raise RuntimeError('E2E provisioning requires a local MySQL server')
    run_id = time.strftime('%Y%m%d_%H%M%S') + '_' + secrets.token_hex(3)
    out = ROOT / 'artifacts' / 'company-admin-e2e' / run_id
    out.mkdir(parents=True)
    results = {'transport': 'Live HTTP on loopback + real local MySQL; no mocks', 'checks': [], 'cleanup': {}}
    secret = os.getenv('ERP_COMPANY_ADMIN_PASSWORD') or (ROOT / 'backend' / '.company_admin_secret').read_text().strip()

    def check(label, response, expected=200):
        expected = {expected} if isinstance(expected, int) else set(expected)
        passed = response.status_code in expected
        results['checks'].append({'check': label, 'status': response.status_code, 'passed': passed})
        print(f"{'PASS' if passed else 'FAIL'} {label}: HTTP {response.status_code}", flush=True)
        if not passed:
            # Never dump auth tokens, passwords, or application response bodies.
            raise AssertionError(f'{label}: expected {sorted(expected)}, received {response.status_code}')
        return response.json()

    # Verify the actual restarted development server, using its persistent company ledger.
    with httpx.Client(base_url='http://127.0.0.1:8000', timeout=30, trust_env=False) as live:
        for attempt in range(60):
            try:
                response = live.get('/api/system/version')
                if response.status_code == 200:
                    break
            except httpx.TransportError:
                pass
            time.sleep(.5)
        check('Restarted backend is responding', response)
        check('Main backend owner login', live.post('/api/company-admin/login', json={'email': OWNER, 'password': secret}))
        check('Main backend owner session', live.get('/api/company-admin/session'))
        check('Main backend school overview', live.get('/api/company-admin/operations'))
        token = live.cookies.get('erp_company_session')
        check('Main backend logout', live.post('/api/company-admin/logout'))
        check('Main backend revoked cookie rejected', live.get('/api/company-admin/session', headers={'Cookie': f'erp_company_session={token}'}), 401)

    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    env = os.environ.copy()
    env.update(MULTI_TENANT_MODE='true', PRODUCTION_SAFE_MODE='false',
        TENANT_REGISTRY_PATH=str(out / 'tenants.json'), ERP_SIGNUP_DB=str(out / 'applications.sqlite3'),
        ERP_USAGE_DB=str(out / 'usage.sqlite3'), ERP_COMPANY_ACCESS_DB=str(out / 'access.sqlite3'),
        ERP_COMPANY_ADMIN_PASSWORD=secret, ERP_COMPANY_COOKIE_SECURE='false',
        ERP_AUTH_SECRET=(ROOT / 'backend' / '.erp_auth_secret').read_text().strip(), PYTHONIOENCODING='utf-8')
    for field in ('host', 'port', 'user', 'password'):
        env['ERP_DB_' + field.upper()] = str(config[field])
    (out / 'tenants.json').write_text('{"tenants": []}')
    database_name = None
    application_id = None
    process = None
    try:
        with (out / 'backend.log').open('w', encoding='utf-8') as log:
            process = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', str(port), '--no-access-log'],
                cwd=ROOT / 'backend', env=env, stdout=log, stderr=log,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            with httpx.Client(base_url=f'http://127.0.0.1:{port}', timeout=180, trust_env=False) as owner:
                for attempt in range(80):
                    if process.poll() is not None:
                        raise RuntimeError('Isolated backend exited; see backend.log')
                    try:
                        if owner.get('/api/company-admin/session').status_code == 401:
                            break
                    except httpx.TransportError:
                        pass
                    time.sleep(.25)
                check('Unauthenticated approvals rejected', owner.get('/api/company-admin/college-signups'), 401)
                check('Email alone cannot grant access', owner.post('/api/company-admin/login', json={'email': OWNER, 'password': ''}), 401)
                check('Wrong owner email rejected', owner.post('/api/company-admin/login', json={'email': 'not-owner@example.test', 'password': secret}), 401)
                check('Owner email and password accepted', owner.post('/api/company-admin/login', json={'email': OWNER, 'password': secret}))
                check('Company session cookie works', owner.get('/api/company-admin/session'))
                school_name = 'QA Company Flow ' + run_id
                host = 'qa-' + secrets.token_hex(6) + '.example.test'
                application = dict(college=school_name, contact='QA Representative', email=f'qa-{run_id}@example.test', phone='9999999999', city='Local QA', notes='Disposable end-to-end acceptance school', authorized=True)
                check('Public new-school application', owner.post('/api/public/college-signups', json=application), 202)
                applications = check('Owner sees pending application', owner.get('/api/company-admin/college-signups'))['applications']
                pending = next(row for row in applications if row['college'] == school_name)
                assert pending['status'] == 'pending' and pending['tenant_id'] == ''
                application_id = pending['id']
                approved = check('Approve and provision real school database', owner.post(f'/api/company-admin/college-signups/{application_id}/approve', json={'hostname': host, 'trial_days': 14}))
                database_name = approved['tenant_id']
                assert re.fullmatch(r'college_[a-f0-9]{24}', database_name)
                check('Duplicate approval blocked', owner.post(f'/api/company-admin/college-signups/{application_id}/approve', json={'hostname': host, 'trial_days': 14}), 409)
                overview = check('Approved school appears in main overview', owner.get('/api/company-admin/operations'))
                assert len(overview['schools']) == 1 and overview['schools'][0]['status'] == 'trial'
                assert overview['schools'][0]['contact']['id'] == application_id
                health = check('Provisioned school database verified', owner.post(f'/api/company-admin/tenants/{database_name}/verify'))
                assert health['verification_passed']
                with httpx.Client(base_url=f'http://127.0.0.1:{port}', headers={'Host': host}, timeout=30, trust_env=False) as school:
                    check('New school admin logs in', school.post('/api/auth/login', json={'username': approved['username'], 'password': approved['password']}))
                    check('New school authenticated session works', school.get('/api/auth/verify'))
                    check('School account cannot access company controls', school.get('/api/company-admin/operations'), 401)
                    endpoint = f'/api/company-admin/operations/schools/{database_name}/subscription'
                    paused = check('Owner pauses trial', owner.post(endpoint, json={'action': 'pause', 'reason': 'QA pause enforcement check'}))
                    assert paused['status'] == 'paused' and not paused['access_enabled']
                    check('Existing school session blocked while paused', school.get('/api/auth/verify'), {403, 404})
                    check('New school login blocked while paused', school.post('/api/auth/login', json={'username': approved['username'], 'password': approved['password']}), {403, 404})
                    resumed = check('Owner resumes trial', owner.post(endpoint, json={'action': 'resume', 'reason': 'QA resume enforcement check'}))
                    assert resumed['status'] == 'trial' and resumed['access_enabled']
                    check('Existing school session works after resume', school.get('/api/auth/verify'))
                    check('School can log in again after resume', school.post('/api/auth/login', json={'username': approved['username'], 'password': approved['password']}))
                    stats = check('School-scoped usage statistics', school.get('/api/usage?period=daily'))
                    assert stats['school'] == database_name and stats['totals']['requests'] > 0
                    check('Company logout with school session active', owner.post('/api/company-admin/logout'))
                    check('Company logout preserves the school session', school.get('/api/auth/verify'))
                    check('Company login restored independently', owner.post('/api/company-admin/login', json={'email': OWNER, 'password': secret}))
                for period in ('daily', 'weekly', 'monthly'):
                    check(f'Owner reads {period} school usage', owner.get('/api/company-admin/usage', params={'school': database_name, 'period': period}))
                overview = check('Subscription audit history available', owner.get('/api/company-admin/operations'))
                assert {row['action'] for row in overview['history']} >= {'pause', 'resume'}
                assert all(row['actor'] == OWNER for row in overview['history'])
                token = owner.cookies.get('erp_company_session')
                check('Owner logout', owner.post('/api/company-admin/logout'))
                check('Revoked owner token rejected', owner.get('/api/company-admin/operations', headers={'Cookie': f'erp_company_session={token}'}), 401)
        results['passed'] = True
    except Exception as exc:
        results['passed'] = False
        results['error'] = f'{type(exc).__name__}: {exc}'
        raise
    finally:
        if process is not None:
            process.terminate()
            try:
                process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                process.kill(); process.wait(timeout=10)
            results['cleanup']['isolated_backend_stopped'] = True
        # Delete only a DB freshly created by this run, verified against the private QA registry.
        registry = json.loads((out / 'tenants.json').read_text())
        created = [row for row in registry['tenants'] if row['display_name'] == 'QA Company Flow ' + run_id]
        if len(created) == 1:
            candidate = created[0]['database_name']
            if not re.fullmatch(r'college_[a-f0-9]{24}', candidate) or candidate != created[0]['tenant_id']:
                raise RuntimeError('Refusing cleanup: unexpected QA database identity')
            if database_name is not None and candidate != database_name:
                raise RuntimeError('Refusing cleanup: approved DB does not match QA registry')
            conn = database.mysql.connector.connect(**{key: config[key] for key in ('host', 'port', 'user', 'password')})
            try:
                cursor = conn.cursor(); cursor.execute(f'DROP DATABASE `{candidate}`'); cursor.close()
            finally:
                conn.close()
            results['cleanup']['disposable_database_removed'] = True
            (out / 'tenants.json').write_text('{"tenants": []}')
        (out / 'summary.json').write_text(json.dumps(results, indent=2))
        print(f'Report: {out / "summary.json"}', flush=True)
    print(f'All {len(results["checks"])} live HTTP checks passed; disposable school removed.', flush=True)


if __name__ == '__main__':
    run()
