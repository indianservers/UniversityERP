"""Shared school ERP launcher with a declared, bounded worker count."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))


if __name__ == '__main__':
    workers = int(os.getenv('ERP_BACKEND_PROCESSES', '4'))
    if not 1 <= workers <= 32:
        raise RuntimeError('ERP_BACKEND_PROCESSES must be between 1 and 32')
    os.environ.update(MULTI_TENANT_MODE='true', ERP_COMPANY_STORE='mysql',
                      ERP_BACKEND_PROCESSES=str(workers), PRODUCTION_SAFE_MODE='true')
    if not os.getenv('ERP_AUTH_SECRET') or not os.getenv('ERP_TENANT_CREDENTIAL_KEY'):
        raise RuntimeError('Set persistent ERP_AUTH_SECRET and ERP_TENANT_CREDENTIAL_KEY before startup')
    if not os.getenv('ERP_PROVISION_DB_USER') or not os.getenv('ERP_PROVISION_DB_PASSWORD'):
        raise RuntimeError('Set the separate ERP_PROVISION_DB_USER and ERP_PROVISION_DB_PASSWORD maintenance account')
    import uvicorn
    uvicorn.run('main:app', host=os.getenv('ERP_BIND_HOST', '127.0.0.1'),
                port=int(os.getenv('ERP_BIND_PORT', '8000')), workers=workers)
