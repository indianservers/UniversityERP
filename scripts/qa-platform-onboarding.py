"""Live loopback HTTP/MySQL checks against serve-platform-qa.py only; no delivery provider."""
import json
from pathlib import Path
import sys
import httpx

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))
from test_platform_onboarding import PAYLOAD
STATE=ROOT/'artifacts'/'platform-onboarding-qa'
BASE='/api/company-admin/onboarding'
checks=[]
client=httpx.Client(base_url='http://127.0.0.1:8016',timeout=240,trust_env=False)


def call(method,path,body=None,expected=200,c=client,headers=None):
    response=c.request(method,path,json=body,headers=headers)
    checks.append({'method':method,'path':path,'status':response.status_code,'expected':expected})
    print(('PASS' if response.status_code==expected else 'FAIL'),method,path,response.status_code,flush=True)
    if response.status_code!=expected:
        raise AssertionError(response.text[:700])
    return response.json() if 'json' in response.headers.get('content-type','') else response.text


def row(target):return call('GET',BASE+'/applications/'+target)


def review(target,action,reason='Verified synthetic QA workflow'):
    return call('POST',BASE+'/applications/'+target+'/review',dict(version=row(target)['version'],action=action,reason=reason))


def link(target,kind):
    data=call('GET',BASE+'/outbox')
    return next(r['private_link'].split(':')[-1] for r in data['items'] if r['application']==target and r['kind']==kind)


def run():
    assert STATE.exists() and (STATE/'tenants.json').exists()
    call('GET',BASE+'/dashboard',expected=401)
    call('POST','/api/company-admin/login',dict(email='saisatish@indianservers.com',password='Local-QA-Platform-Only-2026!'))
    # Idempotent runner reuses its synthetic applications if present.
    existing=call('GET',BASE+'/applications?size=100')['items']
    approved=[]
    for index in (1,2):
        email=f'live-platform-{index}@example.test'
        application=next((r for r in existing if r['email']==email),None)
        if not application:
            call('POST','/api/public/college-signups',{**PAYLOAD,'college':f'Live QA School {index}','email':email},202)
            application=next(r for r in call('GET',BASE+'/applications?size=100')['items'] if r['email']==email)
        target=application['id']
        if application['status']=='pending':review(target,'under_review')
        if index==1 and row(target)['status']=='under_review' and not row(target)['tenant_id']:
            review(target,'awaiting_information','Please verify synthetic address')
            token=link(target,'awaiting_information')
            value=call('POST','/api/public/college-signups/status',{'token':token})
            call('POST','/api/public/college-signups/correct',dict(token=token,version=value['version'],application={**PAYLOAD,'college':f'Live QA School {index}','email':email,'address':'456 Synthetic Corrected Street'}))
            call('POST','/api/public/college-signups/status',{'token':token},404)
        application=row(target)
        body=dict(version=application['version'],hostname=f'platform-qa-{index}.example.test',plan='trial',trial_days=14,modules=['students','fees'],students=100,staff=15,campuses=1,identity_checked=True,duplicates_checked=True,modules_checked=True,plan_checked=True)
        result=call('POST',BASE+f'/applications/{target}/approve',body)
        assert 'password' not in result
        tenant=result['tenant_id']
        repeated=call('POST',BASE+f'/applications/{target}/approve',body)
        assert repeated['tenant_id']==tenant
        host={'Host':body['hostname']}
        school=httpx.Client(base_url='http://127.0.0.1:8016',timeout=45,trust_env=False,headers=host)
        if not row(target)['activated_at']:
            call('POST','/api/auth/login',dict(username='admin',password='Synthetic-Admin-QA-Only!'),404,c=school)
            token=link(target,'invitation')
            call('POST','/api/public/college-signups/activate',dict(token=token,password='Synthetic-Admin-QA-Only!'))
            call('POST','/api/public/college-signups/activate',dict(token=token,password='Synthetic-Admin-QA-Only!'),404)
        call('POST','/api/auth/login',dict(username='admin',password='Synthetic-Admin-QA-Only!'),c=school)
        call('GET',BASE+'/applications',expected=403,c=school)
        call('GET','/api/library/books',expected=403,c=school)
        call('GET','/api/auth/verify',c=school)
        approved.append((tenant,target,school,host))
    a,b=approved
    call('GET','/api/auth/verify',expected=403,c=a[2],headers=b[3])
    call('POST',BASE+f'/schools/{a[0]}/lifecycle',dict(action='pause',reason='Synthetic QA suspension'))
    call('GET','/api/auth/verify',expected=404,c=a[2])
    call('POST',BASE+f'/schools/{a[0]}/lifecycle',dict(action='resume',reason='Synthetic QA resumption'))
    call('GET','/api/auth/verify',c=a[2])
    call('POST',BASE+f'/schools/{a[0]}/lifecycle',dict(action='extend_trial',reason='Synthetic trial extension',trial_days=5))
    before=call('GET',BASE+'/dashboard')
    assert before['counts']['approved']>=2 and before['activated']>=2
    data=call('GET',BASE+'/applications?status=approved&size=1&page=2')
    assert len(data['items'])==1 and data['total']>=2
    csv=call('GET',BASE+'/export?status=approved');assert 'Live QA School' in csv
    for role in ['analyst','support','reviewer']:
        call('PUT',BASE+'/team',dict(email=role+'@platform-qa.test',role=role,password='Synthetic-Staff-QA-Only!',active=True,reason='Synthetic staff permission verification'))
    staff=httpx.Client(base_url='http://127.0.0.1:8016',trust_env=False)
    call('POST','/api/company-admin/login',dict(email='analyst@platform-qa.test',password='Synthetic-Staff-QA-Only!'),c=staff)
    call('GET',BASE+'/dashboard',c=staff)
    call('GET',BASE+'/export',expected=403,c=staff)
    call('GET',BASE+'/team',expected=403,c=staff)
    call('GET','/api/company-admin/tenants',expected=401,c=staff)
    call('POST',BASE+'/reminders',{})
    call('GET',BASE+'/dashboard?start=2000-01-01&end=2000-01-02')
    call('GET',BASE+'/dashboard?start=bad',expected=422)
    call('POST','/api/company-admin/logout')
    call('GET',BASE+'/dashboard',expected=401)
    (STATE/'http-results.json').write_text(json.dumps({'checks':checks,'passed':len(checks),'transport':'Live loopback HTTP + two real isolated MySQL tenants; no email delivery'},indent=2))
    print(f'Passed {len(checks)} HTTP checks',flush=True)


if __name__=='__main__':run()
