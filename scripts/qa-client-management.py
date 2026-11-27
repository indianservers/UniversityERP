"""Authenticated live-HTTP regression of local company/client management.

Run against serve-client-management-qa.py only. It creates synthetic companies,
school databases and staff, and never dispatches messages or touches production.
"""
import json
import os
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'backend'))
RUN = sys.argv[1]
assert len(RUN)==8 and all(c in '0123456789abcdef' for c in RUN)
STATE = ROOT/'artifacts'/('client-management-'+RUN)
assert json.loads((STATE/'server.json').read_text())['master']=='qa_clients_'+RUN
BASE = '/api/company-admin/onboarding'
URL = 'http://127.0.0.1:8041'
from test_platform_onboarding import PAYLOAD

checks=[]
tag=secrets.token_hex(3)


def client(peer=20,host=None):
    return httpx.Client(base_url=URL, transport=httpx.HTTPTransport(local_address=f'127.0.0.{peer}'),
                        trust_env=False, timeout=180, headers={'Host':host} if host else None)


owner=client()


def call(method,path,body=None,status=200,c=owner,**kwargs):
    response=c.request(method,path,json=body,**kwargs)
    checks.append(dict(method=method,path=path,status=response.status_code,expected=status))
    if response.status_code != status:
        raise AssertionError(f'{method} {path}: expected {status}, got {response.status_code}: {response.text[:800]}')
    if 'json' in response.headers.get('content-type',''):return response.json()
    return response.text


def row(target):return call('GET',BASE+'/applications/'+target)


def review(target,action,**fields):
    return call('POST',BASE+'/applications/'+target+'/review',{'version':row(target)['version'],'action':action,'reason':'Local synthetic management verification',**fields})


def token(target,kind):
    rows=call('GET',BASE+'/outbox')['items']
    return next(r['private_link'].split(':')[-1] for r in rows if r['application']==target and r['kind']==kind)


def run():
    anonymous=client(21)
    endpoints=['/session','/dashboard','/applications','/export','/schools','/outbox','/team','/settings','/audit','/statistics','/applications/missing','/schools/missing/history','/schools/missing/statistics']
    for endpoint in endpoints:call('GET',BASE+endpoint,status=401,c=anonymous)
    call('POST','/api/company-admin/login',dict(email='saisatish@indianservers.com',password='incorrect-local-only'),401,c=anonymous)
    call('POST','/api/company-admin/login',dict(email='saisatish@indianservers.com',password='Local-Client-QA-Owner-Only!'))
    session=call('GET',BASE+'/session');assert session['role']=='owner'
    cookie=next(k for k in owner.cookies.jar if k.name=='erp_company_session')
    assert cookie.path=='/api/company-admin' and cookie.has_nonstandard_attr('HttpOnly')
    # Invalid settings must leave the valid configuration usable.
    original=call('GET',BASE+'/settings')
    valid=dict(trial_days=21,review_sla_days=2,signup_enabled=True,templates={'acknowledgment':'Local test application received'})
    call('PUT',BASE+'/settings',{**valid,'trial_days':0},422)
    call('PUT',BASE+'/settings',{**valid,'templates':{'rejected':'Cannot override review reason'}},422)
    call('PUT',BASE+'/settings',valid)
    assert call('GET',BASE+'/session')['trial_days']==21
    call('PUT',BASE+'/settings',{**valid,'signup_enabled':False})
    call('POST','/api/public/college-signups',PAYLOAD,503,c=anonymous)
    call('PUT',BASE+'/settings',valid)
    # Create all roles through owner-authorized APIs, not secret headers.
    staff={}
    for i,role in enumerate(('owner','reviewer','support','analyst')):
        email=f'{role}-{tag}@local-qa.test'
        value=dict(email=email,role=role,password='Local-Test-Staff-Only!',active=True,reason='Synthetic role authorization verification')
        call('PUT',BASE+'/team',value)
        account=client(30+i)
        call('POST','/api/company-admin/login',dict(email=email,password=value['password']),c=account)
        identity=call('GET',BASE+'/session',c=account);assert identity['role']==role and identity['email']==email
        call('GET',BASE+'/dashboard',c=account)
        for endpoint,allowed in [('/outbox',role in ('owner','reviewer')),('/export',role=='owner'),('/team',role=='owner'),('/settings',role=='owner'),('/audit',role=='owner')]:
            call('GET',BASE+endpoint,c=account,status=200 if allowed else 403)
        if role=='owner':
            legacy=call('GET','/api/company-admin/session',c=account)
            assert legacy['email']==email, 'Legacy owner session reports the wrong signed-in identity'
        else:call('GET','/api/company-admin/tenants',c=account,status=401)
        staff[role]=dict(email=email,password=value['password'],client=account)
    call('PUT',BASE+'/team',dict(email='saisatish@indianservers.com',role='analyst',active=False,reason='Reject owner demotion'),409)
    # Public submissions use distinct genuine loopback peers, keeping production throttles intact.
    requests=[]
    for i,name in enumerate(('API Ready School','Browser Review School','API Reject School','Bulk School A','Bulk School B')):
        applicant=client(50+i)
        payload={**PAYLOAD,'college':name+' '+tag,'email':f'client-{tag}-{i}@example.test','source':'Client QA','modules':['students','attendance','exams','fees','parents','staff'],'students':200,'staff':40}
        call('POST','/api/public/college-signups',payload,202,c=applicant)
        record=next(r for r in call('GET',BASE+'/applications?size=100')['items'] if r['email']==payload['email'])
        requests.append(dict(id=record['id'],payload=payload,name=payload['college']))
        applicant.close()
    target=requests[0]['id']; correction=requests[1]['id']; rejected=requests[2]['id']
    # Every application filter and filtered CSV must work on MySQL.
    filters={'q':tag,'location':'Telangana','plan':'trial','module':'fees','source':'Client QA','institution_type':'school'}
    for key,value in filters.items():
        from urllib.parse import urlencode
        data=call('GET',BASE+'/applications?'+urlencode({key:value,'size':100}));assert data['total']>=5,(key,data)
        exported=call('GET',BASE+'/export?'+urlencode({key:value}));assert requests[0]['name'] in exported,key
    assert call('GET',BASE+'/applications?q=no-such-school-abc')['total']==0
    call('GET',BASE+'/applications?module=invalid',status=422)
    call('GET',BASE+'/applications?status=invalid',status=422)
    call('GET',BASE+'/applications?page=0',status=422)
    call('GET',BASE+'/applications?start=bad',status=422)
    call('GET',BASE+'/applications?start=2099-01-02&end=2099-01-01',status=422)
    a=call('GET',BASE+'/applications?size=1&page=1');b=call('GET',BASE+'/applications?size=1&page=2');assert a['items'][0]['id']!=b['items'][0]['id']
    # Review, private notes, assignment, editing, correction, stale-write handling.
    review(correction,'under_review')
    review(correction,'metadata',assigned=staff['reviewer']['email'],priority='urgent',tags='local,verified',follow_up='2026-12-01')
    review(correction,'note',reason='PRIVATE INTERNAL TEST NOTE')
    old=row(correction)
    call('POST',BASE+'/applications/'+correction+'/review',dict(version=1,action='note',reason='Stale write must fail'),409)
    call('PUT',BASE+'/applications/'+correction,dict(version=old['version'],application={**old['profile'],'city':'Secunderabad'}))
    review(correction,'awaiting_information',reason='Please confirm your synthetic address')
    private=token(correction,'awaiting_information')
    status=call('POST','/api/public/college-signups/status',dict(token=private),c=anonymous)
    assert 'PRIVATE INTERNAL TEST NOTE' not in json.dumps(status)
    call('POST','/api/public/college-signups/correct',dict(token=private,version=status['version'],application={**status['application'],'address':'456 Corrected Synthetic Street'}),c=anonymous)
    call('POST','/api/public/college-signups/status',dict(token=private),404,c=anonymous)
    # Bulk preview must not write; per-item stale failures must not erase successes.
    items=[dict(id=r['id'],version=row(r['id'])['version']) for r in requests[3:]]
    body=dict(items=items,action='under_review',reason='Local bulk review',preview=True)
    assert all(r['ok'] for r in call('POST',BASE+'/bulk',body)['results'])
    assert row(items[0]['id'])['status']=='pending'
    body['preview']=False;assert all(r['ok'] for r in call('POST',BASE+'/bulk',body)['results'])
    body=dict(items=[{'id':items[0]['id'],'version':1},{'id':items[1]['id'],'version':row(items[1]['id'])['version']}],action='archive',reason='Local bulk archive',preview=False)
    results=call('POST',BASE+'/bulk',body)['results'];assert not results[0]['ok'] and results[1]['ok']
    review(items[1]['id'],'restore')
    # Rejection, archive, restoration, public status reissue and forbidden transitions.
    review(rejected,'under_review');review(rejected,'rejected',reason='Unable to verify this synthetic institution')
    call('POST',BASE+'/applications/'+rejected+'/review',dict(version=row(rejected)['version'],action='under_review'),409)
    review(rejected,'archive');assert call('GET',BASE+'/applications?archived=true')['total']>=1
    review(rejected,'restore')
    old_link=token(rejected,'acknowledgment')
    call('POST',BASE+'/applications/'+rejected+'/status-link',dict(reason='Local status link reissue'))
    call('POST','/api/public/college-signups/status',dict(token=old_link),404,c=anonymous)
    call('POST','/api/public/college-signups/status',dict(token=token(rejected,'status_update')),c=anonymous)
    # Approval checklist, repeated approval, blocked login, invitation revoke/resend/activation.
    review(target,'under_review')
    approve=dict(version=row(target)['version'],hostname=f'client-{RUN}-{tag}.example.test',plan='trial',trial_days=14,modules=requests[0]['payload']['modules'],students=200,staff=40,campuses=1,identity_checked=True,duplicates_checked=True,modules_checked=True,plan_checked=True)
    call('POST',BASE+'/applications/'+target+'/approve',{**approve,'identity_checked':False},422)
    approved=call('POST',BASE+'/applications/'+target+'/approve',approve)
    assert call('POST',BASE+'/applications/'+target+'/approve',approve)['tenant_id']==approved['tenant_id']
    school=client(80,approve['hostname'])
    call('POST','/api/auth/login',dict(username='admin',password='Local-QA-School-Only!'),status=404,c=school)
    invite=token(target,'invitation')
    call('POST',BASE+'/applications/'+target+'/invitation',dict(action='revoke',reason='Local invitation revocation test'))
    call('POST','/api/public/college-signups/activate',dict(token=invite,password='Local-QA-School-Only!'),404,c=anonymous)
    call('POST',BASE+'/applications/'+target+'/invitation',dict(action='resend',reason='Local invitation resend test'))
    invite=token(target,'invitation')
    call('POST','/api/public/college-signups/activate',dict(token=invite,password='short'),422,c=anonymous)
    call('POST','/api/public/college-signups/activate',dict(token=invite,password='Local-QA-School-Only!'),c=anonymous)
    call('POST','/api/public/college-signups/activate',dict(token=invite,password='Local-QA-School-Only!'),404,c=anonymous)
    call('POST','/api/auth/login',dict(username='admin',password='Local-QA-School-Only!'),c=school)
    call('GET','/api/auth/verify',c=school)
    call('GET',BASE+'/dashboard',status=403,c=school)
    tenant=approved['tenant_id']
    life=BASE+'/schools/'+tenant+'/lifecycle'
    call('POST',life,dict(action='pause',reason='Local client suspension test'))
    call('GET','/api/auth/verify',status=404,c=school)
    call('POST',life,dict(action='pause',reason='Reject duplicate suspension'),409)
    call('POST',life,dict(action='resume',reason='Local client resumption test'))
    call('GET','/api/auth/verify',c=school)
    call('POST',life,dict(action='extend_trial',trial_days=5,reason='Local trial extension test'))
    config=dict(plan='standard',modules=['students','fees'],students=250,staff=50,campuses=1,reason='Local entitlement update test')
    call('PUT',BASE+'/schools/'+tenant+'/configuration',config)
    call('GET','/api/exams/exams',status=403,c=school)
    call('PUT',BASE+'/schools/'+tenant+'/configuration',{**config,'plan':'trial'},409)
    call('POST',life,dict(action='extend_trial',reason='Standard plans cannot extend trial'),409)
    call('GET',BASE+'/schools/'+tenant+'/history')
    call('GET',BASE+'/schools/'+tenant+'/statistics')
    call('GET',BASE+'/statistics')
    call('GET',BASE+'/statistics?start=bad',status=422)
    call('GET',BASE+'/schools/missing/history',status=404)
    call('GET',BASE+'/schools/missing/statistics',status=404)
    call('GET',BASE+'/dashboard?start=2000-01-01&end=2000-01-02')
    call('GET',BASE+'/dashboard?start=bad',status=422)
    call('POST',BASE+'/reminders',{})
    call('GET',BASE+'/outbox')
    call('GET',BASE+'/audit')
    call('POST',BASE+'/applications/missing/recover',dict(reason='Missing recovery target must return 404'),404)
    call('POST',BASE+'/applications/'+correction+'/recover',dict(reason='An idle ordinary request is not a stuck job'),409)
    # Legacy company operations and billing remain authenticated.
    call('GET','/api/company-admin/operations')
    call('GET','/api/company-admin/usage/schools')
    plan=dict(pack='Premier',quota=10000,base_price=500,per_thousand=5)
    call('PUT','/api/company-admin/usage/plan?school='+tenant,plan)
    for period in ('daily','weekly','monthly'):call('GET','/api/company-admin/usage?school='+tenant+'&period='+period)
    call('GET','/api/company-admin/usage?school='+tenant+'&period=invalid',status=422)
    # Session revocation when a staff account is disabled.
    analyst=staff['analyst']
    call('PUT',BASE+'/team',dict(email=analyst['email'],role='analyst',active=False,reason='Local staff revocation verification'))
    call('GET',BASE+'/session',status=401,c=analyst['client'])
    call('POST','/api/company-admin/login',dict(email=analyst['email'],password=analyst['password']),status=401,c=analyst['client'])
    call('PUT',BASE+'/team',dict(email=analyst['email'],role='analyst',active=True,reason='Restore synthetic analyst for browser checks'))
    call('POST','/api/company-admin/login',dict(email=analyst['email'],password=analyst['password']),c=analyst['client'])
    call('POST','/api/company-admin/logout',c=analyst['client']);call('GET',BASE+'/session',status=401,c=analyst['client'])
    call('GET',BASE+'/session',status=403,headers={'Origin':'https://untrusted.example.test'})
    # Leave stable fixtures for browser testing; all secrets are synthetic and local.
    fixture=dict(run=RUN,tag=tag,requests=requests,approved_tenant=tenant,school_hostname=approve['hostname'],
                 school_password='Local-QA-School-Only!',staff={r:{k:v for k,v in value.items() if k!='client'} for r,value in staff.items()})
    (STATE/('api-final-fixtures.json' if '--final' in sys.argv else 'fixtures.json')).write_text(json.dumps(fixture,indent=2),encoding='utf-8')
    (STATE/('api-final-results.json' if '--final' in sys.argv else 'api-results.json')).write_text(json.dumps(dict(passed=True,checks=checks,count=len(checks)),indent=2),encoding='utf-8')
    print(json.dumps(dict(passed=True,http_checks=len(checks),fixtures=str(STATE/'fixtures.json'))),flush=True)


if __name__=='__main__':
    try:run()
    except BaseException:
        (STATE/'api-failure.json').write_text(json.dumps(dict(checks=checks),indent=2))
        raise
