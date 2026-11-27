"""Serve only the existing, synthetic local QA school; never production data."""
import importlib.util
import json
import os
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('fee_qa_setup', root / 'scripts/qa-ten-schools.py')
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
setup.configure()
registry = json.loads((setup.STATE / 'tenants.json').read_text())
for tenant in registry['tenants']:
    assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
registry['tenants'][0]['hostnames'] += ['fee-intelligence-qa.localhost', '127.0.0.1']
out = root / 'artifacts/fee-intelligence-qa'
out.mkdir(parents=True, exist_ok=True)
registry_path = out / 'tenants.json'
registry_path.write_text(json.dumps(registry))
os.environ.update(ERP_COMPANY_STORE='sqlite', TENANT_REGISTRY_PATH=str(registry_path),
                  ERP_WHATSAPP_LOCAL_TEST_MODE='true', ERP_BACKUP_SCHEDULER_DISABLED='true',
                  ERP_HOMEWORK_REMINDERS_DISABLED='true')
import tenant_config
tenant_config.TENANT_REGISTRY_PATH = registry_path
tenant_config.clear_tenant_registry_cache()

if __name__ == '__main__':
    import uvicorn
    uvicorn.run('main:app', host='127.0.0.1', port=8048, access_log=False)
