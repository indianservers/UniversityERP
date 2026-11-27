"""Verify browser writes, recovery edge cases and final local school activation."""
import json
import os
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))
run=sys.argv[1]
assert len(run)==8 and all(c in '0123456789abcdef' for c in run)
state=ROOT/'artifacts'/('client-management-'+run)
fixture=json.loads((state/'fixtures.json').read_text())
os.environ.update(MULTI_TENANT_MODE='true',ERP_COMPANY_STORE='mysql',
                  ERP_AUTH_SECRET='local-client-management-qa-only',ERP_MASTER_DB_NAME='qa_clients_'+run)
import database
config=database.refresh_db_config()
assert config['host'] in ('localhost','127.0.0.1')
for key in ('host','port','user','password'):os.environ['ERP_MASTER_DB_'+key.upper()]=str(config[key])
import company_store
from tenant_work import acquire,release

url='http://127.0.0.1:8041';base='/api/company-admin/onboarding';checks=[]
owner=httpx.Client(base_url=url,transport=httpx.HTTPTransport(local_address='127.0.0.92'),trust_env=False,timeout=30)


def call(method,path,data=None,status=200,c=owner):
    r=c.request(method,path,json=data)
    checks.append(dict(method=method,path=path,status=r.status_code,expected=status))
    assert r.status_code==status,(path,r.status_code,r.text[:600])
    return r.json()


call('POST','/api/company-admin/login',dict(email='saisatish@indianservers.com',password='Local-Client-QA-Owner-Only!'))
target=fixture['requests'][1]['id']
row=call('GET',base+'/applications/'+target)
assert row['status']=='approved' and row['profile']['city']=='Browser Verified Hyderabad'
assert row['tags']=='local,browser-verified'
tenant=row['tenant_id']
operations=call('GET','/api/company-admin/operations')
pending=next(s for s in operations['schools'] if s['id']==tenant)
assert pending['status']=='awaiting_activation' and operations['summary']['expired']==0
assert call('POST','/api/company-admin/tenants/'+tenant+'/verify')['verification_passed']
settings=call('GET',base+'/settings')
assert settings['trial_days']==28 and settings['review_sla_days']==3 and settings['signup_enabled']
assert settings['templates']['acknowledgment']=='BROWSER QA request received'
roster=call('GET',base+'/schools')['items']
updated=next(r for r in roster if r['id']==fixture['approved_tenant'])
assert updated['settings']['subscription']=='custom' and updated['settings']['limits']['students']==300
assert updated['settings']['limits']['staff']==60 and 'attendance' in updated['modules']
usage=call('GET','/api/company-admin/usage?school='+fixture['approved_tenant'])
assert usage['plan']['pack']=='Mega' and usage['plan']['quota']==20000 and usage['plan']['base_price']==750
# Disabled browser-edited staff cannot sign in; restore fixture for browser role checks.
analyst=fixture['staff']['analyst']
staff=httpx.Client(base_url=url,transport=httpx.HTTPTransport(local_address='127.0.0.93'),trust_env=False,timeout=10)
call('POST','/api/company-admin/login',dict(email=analyst['email'],password=analyst['password']),401,c=staff)
call('PUT',base+'/team',dict(email=analyst['email'],role='analyst',active=True,reason='Restore synthetic analyst for read-only browser verification'))
# Age a disposable, unprovisioned request. No school DB or real job is modified.
recovery=fixture['requests'][4]['id'];reserved='college_'+secrets.token_hex(12)
with company_store.session() as db:
    saved=dict(db.execute('SELECT tenant_id,configuration,provisioning,provisioning_error FROM applications WHERE id=?',(recovery,)).fetchone())
    db.execute("UPDATE applications SET tenant_id=?,configuration='{}',provisioning='running',provisioning_error='' WHERE id=?",(reserved,recovery))
    db.execute("INSERT INTO platform_history(application,actor,action,at,reason,details) VALUES(?,?,'provisioning_started',?,'Synthetic recovery fixture','{}')",(recovery,'local-qa',(datetime.now(timezone.utc)-timedelta(minutes=20)).isoformat()))
    event=db.execute('SELECT MAX(id) FROM platform_history WHERE application=?',(recovery,)).fetchone()[0]
try:
    token=acquire(reserved,'job')
    try:call('POST',base+'/applications/'+recovery+'/recover',dict(reason='Running job must not be recovered'),409)
    finally:release(token)
    with company_store.session() as db:db.execute('UPDATE platform_history SET at=? WHERE id=?',(datetime.now(timezone.utc).isoformat(),event))
    call('POST',base+'/applications/'+recovery+'/recover',dict(reason='Recent provisioning must not be recovered'),409)
    with company_store.session() as db:db.execute('UPDATE platform_history SET at=? WHERE id=?',((datetime.now(timezone.utc)-timedelta(minutes=20)).isoformat(),event))
    call('POST',base+'/applications/'+recovery+'/recover',dict(reason='Recover interrupted synthetic provisioning job'))
    assert call('GET',base+'/applications/'+recovery)['provisioning']=='failed'
finally:
    with company_store.session() as db:db.execute('UPDATE applications SET tenant_id=?,configuration=?,provisioning=?,provisioning_error=? WHERE id=?',(*saved.values(),recovery))
# Browser-created invitation is activated via the API using only synthetic credentials.
outbox=call('GET',base+'/outbox')['items']
invitation=next(r['private_link'].split(':')[-1] for r in outbox if r['application']==target and r['kind']=='invitation')
if not row['activated_at']:
    call('POST','/api/public/college-signups/activate',dict(token=invitation,password='Browser-QA-School-Only!'))
school=httpx.Client(base_url=url,transport=httpx.HTTPTransport(local_address='127.0.0.94'),trust_env=False,headers={'Host':'browser-client-'+run+'.example.test'},timeout=15)
call('POST','/api/auth/login',dict(username='admin',password='Browser-QA-School-Only!'),c=school)
assert call('GET','/api/auth/verify',c=school)['role']=='admin'
call('GET',base+'/applications',status=403,c=school)
assert call('GET',base+'/dashboard')['activated']>=2
withdrawn=call('GET',base+'/applications?q=Browser+Signup+School')['items']
assert len(withdrawn)==1 and withdrawn[0]['status']=='withdrawn'
call('POST','/api/company-admin/logout')
call('GET',base+'/session',status=401)
result=dict(passed=True,checks=checks,count=len(checks),recovery='live lease and recent jobs denied; interrupted old job recovered',browser_writes_verified=True)
(state/'followup-results.json').write_text(json.dumps(result,indent=2))
print(json.dumps(dict(passed=True,http_checks=len(checks),recovery=result['recovery'])))
