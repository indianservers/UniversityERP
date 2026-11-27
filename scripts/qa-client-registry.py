"""Owner-authenticated tenant CRUD against an isolated local QA server only."""
import json
import secrets
import sys
from pathlib import Path

import httpx

ROOT=Path(__file__).resolve().parents[1]
run=sys.argv[1]
state=ROOT/'artifacts'/('client-management-'+run)
assert json.loads((state/'server.json').read_text())['master']=='qa_clients_'+run
client=httpx.Client(base_url='http://127.0.0.1:8041',transport=httpx.HTTPTransport(local_address='127.0.0.96'),trust_env=False,timeout=30)
checks=[]


def call(method,path,body=None,status=200):
    r=client.request(method,path,json=body)
    checks.append(dict(method=method,path=path,status=r.status_code,expected=status))
    assert r.status_code==status,(path,r.status_code,r.text[:600])
    return r.json()


call('POST','/api/company-admin/login',dict(email='saisatish@indianservers.com',password='Local-Client-QA-Owner-Only!'))
tag=secrets.token_hex(5)
row=dict(tenant_id='metadata_'+tag,school_code='META_'+tag.upper(),branch_code='MAIN',display_name='Metadata-only synthetic client',
         hostnames=['metadata-'+tag+'.example.test'],database_name='qa_metadata_'+tag,db_host='127.0.0.1',db_port=3306,status='inactive',notes='No physical database exists for this fixture')
call('POST','/api/company-admin/tenants',row)
row['display_name']='Edited metadata-only client'
call('POST','/api/company-admin/tenants',row)
current=call('GET','/api/company-admin/tenants')['tenants']
assert next(t for t in current if t['tenant_id']==row['tenant_id'])['display_name']==row['display_name']
call('POST','/api/company-admin/tenants/'+row['tenant_id']+'/active?is_active=true')
call('POST','/api/company-admin/tenants/'+row['tenant_id']+'/active?is_active=false')
report=call('POST','/api/company-admin/tenants/'+row['tenant_id']+'/verify')
assert not report['verification_passed'] and not report['health']['reachable']
# One unconfigured client must not break the entire owner's health list.
health=call('GET','/api/company-admin/tenants?include_health=true')
assert any(t['tenant_id']==row['tenant_id'] for t in health['tenants'])
real=next(t for t in current if t['tenant_id']!=row['tenant_id'])
call('POST','/api/company-admin/tenants',{**row,'tenant_id':'duplicate_host_'+tag,'database_name':'qa_unused_'+tag,'hostnames':real['hostnames']},400)
call('POST','/api/company-admin/tenants',{**row,'tenant_id':'duplicate_db_'+tag,'hostnames':['duplicate-db-'+tag+'.example.test'],'database_name':real['database_name']},409)
call('POST','/api/company-admin/tenants',{**row,'tenant_id':'master_db_'+tag,'hostnames':['master-db-'+tag+'.example.test'],'database_name':'qa_clients_'+run},409)
call('DELETE','/api/company-admin/tenants/'+row['tenant_id'])
call('POST','/api/company-admin/tenants/'+row['tenant_id']+'/verify',status=404)
call('POST','/api/company-admin/tenants',{**row,'tenant_id':'reuse_'+tag},409)
call('DELETE','/api/company-admin/tenants/'+row['tenant_id'],status=404)
for path in ('/platform/index.html','/platform/platform.js','/company-operations.js'):
    response=client.get(path)
    assert response.status_code==200 and response.headers.get('cache-control')=='no-cache'
    checks.append(dict(method='GET',path=path,status=response.status_code,expected=200,cache='no-cache'))
call('POST','/api/company-admin/logout')
call('GET','/api/company-admin/tenants',status=401)
(state/'registry-results.json').write_text(json.dumps(dict(passed=True,count=len(checks),checks=checks),indent=2))
print(json.dumps(dict(passed=True,http_checks=len(checks),physical_database_created=False)))
