"""Real MySQL isolation, portal permissions and cross-process lease limit checks.

Requires a completed isolated six-school QA run ID; never targets erp_master.
"""
import json
import secrets
import os
import sys
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
run = sys.argv[1]
assert len(run) == 8 and all(c in '0123456789abcdef' for c in run)
os.environ.update(MULTI_TENANT_MODE='true', ERP_COMPANY_STORE='mysql', ERP_AUTH_SECRET='isolated-six-school-qa-only',
                  ERP_COMPANY_ADMIN_PASSWORD='Isolated-QA-Owner-Only!', ERP_BACKUP_SCHEDULER_DISABLED='true',
                  ERP_HOMEWORK_REMINDERS_DISABLED='true')
import database
config = database.refresh_db_config()
assert config['host'] in ('localhost', '127.0.0.1')
for key in ('host','port','user','password'):
    os.environ['ERP_MASTER_DB_' + key.upper()] = str(config[key])
os.environ['ERP_MASTER_DB_NAME'] = 'qa_company_' + run
import company_store
company_store.initialize()
from tenant_config import list_tenants, get_tenant_by_id
from request_context import set_request_context, clear_request_context
from tenant_work import acquire, release
from connection_budget import connections, ConnectionLimit
from fastapi import HTTPException
from fastapi.testclient import TestClient
from main import app

checks = []
tenants = list_tenants()
assert len(tenants) == 6
tenant = tenants[0]


def denied(action, status):
    try:
        action()
    except HTTPException as exc:
        assert exc.status_code == status, exc
    else:
        raise AssertionError('Expected denial ' + str(status))


original = company_store.read_registry()
duplicate = {**original['tenants'][0], 'tenant_id': 'duplicate_test', 'hostnames': ['duplicate.example.test']}
denied(lambda: company_store.write_registry({**original, 'tenants': original['tenants'] + [duplicate]}), 409)
checks.append('A second school cannot map to the same database')
duplicate = {**duplicate, 'database_name': os.environ['ERP_MASTER_DB_NAME']}
denied(lambda: company_store.write_registry({**original, 'tenants': original['tenants'] + [duplicate]}), 409)
checks.append('School database cannot be the company master')
try:
    company_store.write_registry({**original, 'tenants': original['tenants'][1:]})
    removed_state = company_store.read_registry()
    reassigned = {**original['tenants'][0], 'tenant_id': 'reassigned_school', 'hostnames': ['reassigned.example.test']}
    denied(lambda: company_store.write_registry({**removed_state, 'tenants': removed_state['tenants']+[reassigned]}), 409)
    checks.append('Removing a school directory entry never allows its retained database to be reassigned')
finally:
    state = company_store.read_registry()
    company_store.write_registry(dict(tenants=original['tenants'], revision=state['revision']))
original = company_store.read_registry()
before = connections.snapshot()
registered = original['tenants'] + [dict(tenant_id=f'capacity_{i}', school_code=f'CAP{i}', branch_code='MAIN',
    display_name=f'Capacity fixture {i}', database_name=f'capacity_{run}_{i}', hostnames=[f'capacity-{run}-{i}.example.test'], status='inactive') for i in range(994)]
try:
    company_store.write_registry(dict(tenants=registered, revision=original['revision']))
    assert len(list_tenants()) == 1000
    after = connections.snapshot()
    assert after['open'] <= before['open'] + 1
    denied(lambda: company_store.write_registry(original), 409)
    checks.append('1000 registered schools allocate no school connections; stale directory updates rejected')
finally:
    current = company_store.read_registry()
    company_store.write_registry(dict(tenants=original['tenants'], revision=current['revision']))

clear_request_context()
assert database.get_db_connection() is None
assert database.get_db_connection(overrides={'database': 'management_software'}) is None
set_request_context(tenant_id=tenant.tenant_id)
try:
    try:
        database.get_db_connection(overrides={'tenant_id': tenants[1].tenant_id})
    except ValueError:
        pass
    else:
        raise AssertionError('Tenant override bypass')
finally:
    clear_request_context()
checks.append('Missing context and cross-school connection overrides fail closed')

held = [database._pooled_connection(tenant.mysql_config(), tenant.tenant_id) for _ in range(4)]
try:
    try:
        database._pooled_connection(tenant.mysql_config(), tenant.tenant_id)
    except ConnectionLimit:
        pass
    else:
        raise AssertionError('Unbounded school connections')
    company = database.get_master_db_connection(); assert company; company.close()
finally:
    for conn in held: conn.close()
checks.append('Four school connections maximum per process, company capacity remains available')

connections.clear()
raw_config = {k:v for k,v in tenant.mysql_config().items() if k in ('host','port','database','user','password')}
raw = []
try:
    for _ in range(12):
        raw.append(database.mysql.connector.connect(**raw_config, connection_timeout=3))
    try:
        overflow = database.mysql.connector.connect(**raw_config, connection_timeout=3)
    except database.mysql.connector.Error as exc:
        assert exc.errno == 1226, exc
    else:
        overflow.close()
        raise AssertionError('MySQL account exceeded MAX_USER_CONNECTIONS')
finally:
    for conn in raw: conn.close()
checks.append('MySQL independently rejects the school account 13th socket across application pools')

tokens = [acquire(tenant.tenant_id) for _ in range(12)]
try:
    denied(lambda: acquire(tenant.tenant_id), 429)
    other = acquire(tenants[1].tenant_id); release(other)
finally:
    for token in tokens: release(token)
checks.append('Distributed request concurrency rejects school 13th request and permits another school')
token = acquire(tenant.tenant_id, 'job')
try:
    denied(lambda: acquire(tenant.tenant_id, 'job'), 429)
finally:
    release(token)
checks.append('Distributed job limit permits only one job per school')
rate_identity = 'rate_check_' + secrets.token_hex(12)
with patch.dict(os.environ, {'ERP_SCHOOL_REQUESTS_PER_MINUTE': '1'}):
    token = acquire(rate_identity); release(token)
    denied(lambda: acquire(rate_identity), 429)
checks.append('Per-school request rate is enforced independently of released concurrency slots')

client_subnet = 1 + secrets.randbelow(250)
owner = TestClient(app, base_url='http://platform.example.test', client=(f'127.1.{client_subnet}.1',50000))
assert owner.post('/api/company-admin/login',json=dict(email='saisatish@indianservers.com',password='Isolated-QA-Owner-Only!')).status_code == 200
base = '/api/company-admin/onboarding'
for role in ('analyst','reviewer','support'):
    staff = dict(email=role+'-'+run+'@example.test', password='Synthetic-Staff-Only!', role=role, active=True, reason='Synthetic role verification')
    assert owner.put(base+'/team',json=staff).status_code == 200
    client = TestClient(app, base_url='http://platform.example.test', client=(f'127.1.{client_subnet}.{2+len(role)}',50000))
    assert client.post('/api/company-admin/login',json={k:staff[k] for k in ('email','password')}).status_code == 200
    assert client.get(base+'/dashboard').status_code == 200
    assert client.get(base+'/team').status_code == 403
    if role != 'support':
        assert client.post(base+'/schools/'+tenant.tenant_id+'/lifecycle',json=dict(action='pause',reason='Denied role action')).status_code == 403
    assert client.get('/api/company-admin/tenants').status_code == 401
    client.close()
checks.append('Owner/reviewer/support/analyst portal role boundaries enforced in MySQL')
assert owner.get(base+'/audit').status_code == 200
assert owner.get(base+'/statistics').status_code == 200
assert owner.get('/api/company-admin/operations').status_code == 200
owner.close()
checks.append('Company audit, fleet statistics and operations endpoints work on the consolidated master')

from school_migrations import batch
migration_results = batch(tenants,batch_size=2,concurrency=2)
assert all(r['state']=='already_applied' for r in migration_results), migration_results
checks.append('Six school schema migrations resume idempotently in batches of two')
result = dict(passed=True, checks=checks, connections=connections.snapshot())
path = ROOT/'artifacts'/('school-isolation-'+run)/'limits.json'
path.write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result,indent=2))
