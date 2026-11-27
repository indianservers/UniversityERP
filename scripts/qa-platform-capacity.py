"""Real MySQL concurrency test against the dedicated synthetic platform registry only."""
import json
import os
from pathlib import Path
import re
import sys
from concurrent.futures import ThreadPoolExecutor
import httpx

ROOT=Path(__file__).resolve().parents[1]
STATE=ROOT/'artifacts'/'platform-onboarding-qa'
sys.path.insert(0,str(ROOT/'backend'))
os.environ['ERP_AUTH_SECRET']='isolated-platform-qa-auth-only'
os.environ['TENANT_REGISTRY_PATH']=str(STATE/'tenants.json')
os.environ['MULTI_TENANT_MODE']='true'
import database
import tenant_config
import request_context
from fastapi import HTTPException
from subscription_policy import require_capacity


def run():
    registry=json.loads((STATE/'tenants.json').read_text())
    row=next(t for t in registry['tenants'] if t['hostnames']==['platform-qa-1.example.test'])
    target=row['tenant_id']
    assert re.fullmatch(r'college_[a-f0-9]{24}',target)
    local=database.refresh_db_config()
    assert local['host'] in {'127.0.0.1','localhost'}
    config={k:local[k] for k in ('host','port','user','password')};config['database']=target
    with httpx.Client(base_url='http://127.0.0.1:8016',trust_env=False,timeout=30) as owner:
        assert owner.post('/api/company-admin/login',json={'email':'saisatish@indianservers.com','password':'Local-QA-Platform-Only-2026!'}).status_code==200
        url='/api/company-admin/onboarding/schools/'+target+'/configuration'
        body=dict(plan='trial',modules=['students','fees'],students=1,staff=15,campuses=1,reason='Synthetic concurrent capacity test')
        result=owner.put(url,json=body);assert result.status_code==200,result.text
        tenant_config.clear_tenant_registry_cache()
        def create(index):
            request_context.set_request_context(tenant_id=target)
            conn=database.mysql.connector.connect(**config);conn.autocommit=False
            cursor=conn.cursor()
            try:
                cursor.execute('SELECT application FROM platform_provisioning_owner');assert cursor.fetchone()[0]
                cursor.execute('SELECT COUNT(*) FROM studfulldetails');assert cursor.fetchone()[0] <= 1
                require_capacity(cursor,'students')
                cursor.execute('INSERT INTO studfulldetails (Stud_ID,Stud_Name) VALUES (%s,%s)',('PLATFORM-CAP-QA-'+str(index),'Synthetic capacity test'))
                conn.commit();return 200
            except HTTPException as error:
                conn.rollback();return error.status_code
            finally:cursor.close();conn.close();request_context.clear_request_context()
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:statuses=list(pool.map(create,[1,2]))
            assert sorted(statuses)==[200,409],statuses
            print('PASS: concurrent student capacity: one insert, one HTTP 409 policy denial')
        finally:
            conn=database.mysql.connector.connect(**config);cursor=conn.cursor()
            cursor.execute("DELETE FROM studfulldetails WHERE Stud_ID IN ('PLATFORM-CAP-QA-1','PLATFORM-CAP-QA-2') AND Stud_Name='Synthetic capacity test'")
            conn.commit();cursor.close();conn.close()
            body['students']=100;body['reason']='Restore synthetic QA capacity'
            assert owner.put(url,json=body).status_code==200


if __name__=='__main__':run()
