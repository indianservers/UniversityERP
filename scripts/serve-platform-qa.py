"""Isolated local platform QA server. No production registries, ledgers, emails, or schedulers."""
import json
import os
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[1]
STATE=ROOT/'artifacts'/'platform-onboarding-qa'
STATE.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(ROOT/'backend'))
os.environ.update(MULTI_TENANT_MODE='true',PRODUCTION_SAFE_MODE='false',
    ERP_AUTH_SECRET='isolated-platform-qa-auth-only',ERP_COMPANY_ADMIN_PASSWORD='Local-QA-Platform-Only-2026!',
    ERP_COMPANY_ACCESS_DB=str(STATE/'access.sqlite3'),ERP_SIGNUP_DB=str(STATE/'signup.sqlite3'),
    ERP_USAGE_DB=str(STATE/'usage.sqlite3'),TENANT_REGISTRY_PATH=str(STATE/'tenants.json'),
    ERP_BACKUP_SCHEDULER_DISABLED='true',ERP_HOMEWORK_REMINDERS_DISABLED='true')
if not (STATE/'tenants.json').exists(): (STATE/'tenants.json').write_text('{"tenants": []}')
import database
config=database.refresh_db_config()
if config['host'] not in {'localhost','127.0.0.1'}: raise RuntimeError('QA only permits local MySQL')
for key in ('host','port','user','password'):os.environ['ERP_DB_'+key.upper()]=str(config[key])
if __name__=='__main__':
    import uvicorn
    uvicorn.run('main:app',host='127.0.0.1',port=8016,access_log=False)
