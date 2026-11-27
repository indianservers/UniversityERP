"""Run the local synthetic-tenant backend for browser verification."""
import importlib.util
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('ic_qa', root / 'scripts' / 'qa-ten-schools.py')
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
setup.configure()
import os, json
os.environ['ERP_COMPANY_STORE']='sqlite'  # This guarded synthetic runner uses its local tenant registry.
os.environ['ERP_WHATSAPP_LOCAL_TEST_MODE']='true'
registry=json.loads((setup.STATE/'tenants.json').read_text())
# Explicit loopback aliases for this synthetic local QA school only.
# Keep these in the generator so restarting QA cannot break localhost login.
for hostname in ('inventory-qa.localhost', 'localhost', '127.0.0.1', '::1'):
    if hostname not in registry['tenants'][0]['hostnames']:
        registry['tenants'][0]['hostnames'].append(hostname)
path=root/'artifacts'/'inventory-cash-tenants.json'
path.write_text(json.dumps(registry),encoding='utf-8')
os.environ['TENANT_REGISTRY_PATH']=str(path)
import tenant_config
tenant_config.TENANT_REGISTRY_PATH=path
tenant_config.clear_tenant_registry_cache()

if __name__ == '__main__':
    import uvicorn
    uvicorn.run('main:app', host='127.0.0.1', port=8012, access_log=False)
