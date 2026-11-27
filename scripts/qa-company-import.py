"""Read-only legacy-source import and repeat-import verification on local MySQL."""
import importlib.util
import json
import os
import secrets
import sqlite3
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'backend'))
os.environ.setdefault('ERP_AUTH_SECRET', 'isolated-import-tests-only')
import database
import company_store
import company_access
import usage_meter
import CollegeSignupRouter as signup
import PlatformOnboarding as platform
from test_platform_onboarding import PAYLOAD
from starlette.requests import Request

cfg = database.refresh_db_config()
assert cfg['host'] in ('localhost','127.0.0.1')
for key in ('host','port','user','password'):
    os.environ['ERP_MASTER_DB_'+key.upper()] = str(cfg[key])
os.environ['ERP_MASTER_DB_NAME'] = 'qa_import_' + secrets.token_hex(6)

with tempfile.TemporaryDirectory() as temp:
    folder = Path(temp)
    with patch.dict(os.environ, {'ERP_COMPANY_STORE':'sqlite'}), patch.object(company_access,'DB_PATH',folder/'access.sqlite3'), patch.object(usage_meter,'DB_PATH',folder/'usage.sqlite3'), patch.object(signup,'APPLICATION_DB',folder/'signup.sqlite3'):
        platform.submit(platform.Application(**PAYLOAD), Request({'type':'http','client':('127.0.0.1',50000),'headers':[]}))
        company_access.create_session(company_access.OWNER_EMAIL, 'import-test-secret')
        company_access.audit('import-test','fixture_school','test','fixture')
        usage_meter.record('fixture_school','students',200,12,10,20)
    os.environ['ERP_COMPANY_STORE'] = 'mysql'
    company_store.initialize()
    spec = importlib.util.spec_from_file_location('company_import_cli',ROOT/'scripts/company-db.py')
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    results = {}
    for source,tables in [('signup',('applications','platform_history','applicant_links','platform_outbox','platform_settings','signup_attempts')),('access',('sessions','login_attempts','platform_staff','operations')),('usage',('usage_hourly','usage_plans','usage_meta'))]:
        path=folder/(source+'.sqlite3'); before=path.read_bytes()
        first=module.import_sqlite(path,tables); second=module.import_sqlite(path,tables)
        assert first==second
        assert path.read_bytes()==before, 'Legacy source changed'
        results[source]=first
    row=dict(tenant_id='fixture_school',school_code='FIXTURE',branch_code='MAIN',display_name='Imported fixture',database_name='fixture_import_school',hostnames=['fixture-import.example.test'],status='inactive')
    company_store.write_registry(dict(tenants=[row]))
    assert company_store.read_registry()['tenants']==[row]
    with company_store.session() as db:
        assert db.execute('SELECT COUNT(*) FROM applications').fetchone()[0]==1
        assert db.execute('SELECT COUNT(*) FROM sessions').fetchone()[0]==1
        assert db.execute('SELECT COUNT(*) FROM operations').fetchone()[0]==1
        assert db.execute('SELECT COUNT(*) FROM usage_hourly').fetchone()[0]==1
    results.update(passed=True,master=os.environ['ERP_MASTER_DB_NAME'],source_files_unchanged=True)
    (ROOT/'artifacts/company-import-qa.json').write_text(json.dumps(results,indent=2))
    print(json.dumps(results,indent=2))
