"""Serve an existing six-school synthetic QA master on loopback port 8037."""
import os
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'backend'))
run = sys.argv[1]
assert len(run) == 8 and all(c in '0123456789abcdef' for c in run)
os.environ.update(MULTI_TENANT_MODE='true', ERP_COMPANY_STORE='mysql', PRODUCTION_SAFE_MODE='true',
                  ERP_AUTH_SECRET='isolated-six-school-qa-only', ERP_COMPANY_ADMIN_PASSWORD='Isolated-QA-Owner-Only!',
                  ERP_BACKUP_SCHEDULER_DISABLED='true', ERP_HOMEWORK_REMINDERS_DISABLED='true')
import database
config = database.refresh_db_config()
assert config['host'] in ('localhost', '127.0.0.1'), 'Local QA only'
for key in ('host','port','user','password'):
    os.environ['ERP_MASTER_DB_' + key.upper()] = str(config[key])
os.environ['ERP_MASTER_DB_NAME'] = 'qa_company_' + run
import uvicorn
uvicorn.run('main:app', host='127.0.0.1', port=8037, access_log=False)
