"""Dedicated local-only company/client management QA server, port 8041.

Uses a new isolated master selected by an eight-character run ID. The existing
company master and six-school QA master are never modified by this server.
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
run = sys.argv[1]
if len(run) != 8 or any(c not in '0123456789abcdef' for c in run):
    raise RuntimeError('Supply an eight-character hex QA run ID')
os.environ.update(MULTI_TENANT_MODE='true', ERP_COMPANY_STORE='mysql', PRODUCTION_SAFE_MODE='true',
                  ERP_AUTH_SECRET='local-client-management-qa-only',
                  ERP_COMPANY_ADMIN_PASSWORD='Local-Client-QA-Owner-Only!',
                  ERP_BACKUP_SCHEDULER_DISABLED='true', ERP_HOMEWORK_REMINDERS_DISABLED='true')
import database
config = database.refresh_db_config()
if config['host'] not in ('localhost', '127.0.0.1'):
    raise RuntimeError('Client-management QA permits loopback MySQL only')
for key in ('host','port','user','password'):
    os.environ['ERP_MASTER_DB_' + key.upper()] = str(config[key])
    os.environ['ERP_DB_' + key.upper()] = str(config[key])
os.environ['ERP_MASTER_DB_NAME'] = 'qa_clients_' + run
import company_store
company_store.initialize()
state = ROOT/'artifacts'/('client-management-'+run)
state.mkdir(parents=True, exist_ok=True)
(state/'server.json').write_text(__import__('json').dumps(dict(master=os.environ['ERP_MASTER_DB_NAME'], url='http://127.0.0.1:8041'),indent=2))
if __name__ == '__main__':
    import uvicorn
    uvicorn.run('main:app', host='127.0.0.1', port=8041, access_log=False)
