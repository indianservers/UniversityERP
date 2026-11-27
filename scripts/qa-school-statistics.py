"""Read-only statistics acceptance checks on the explicitly isolated local QA backend."""
import json
from pathlib import Path
import httpx

ROOT=Path(__file__).resolve().parents[1]
STATE=ROOT/'artifacts'/'platform-onboarding-qa'
BASE='/api/company-admin/onboarding'


def run():
    registry=json.loads((STATE/'tenants.json').read_text())
    allowed={t['tenant_id'] for t in registry['tenants']}
    assert allowed and all(t['hostnames'][0].endswith('.example.test') for t in registry['tenants'])
    checks=[]
    with httpx.Client(base_url='http://127.0.0.1:8016',timeout=30,trust_env=False) as owner:
        assert owner.get(BASE+'/statistics').status_code==401
        checks.append('Unauthenticated fleet statistics denied')
        assert owner.post('/api/company-admin/login',json={'email':'saisatish@indianservers.com','password':'Local-QA-Platform-Only-2026!'}).status_code==200
        fleet=owner.get(BASE+'/statistics');assert fleet.status_code==200;fleet=fleet.json()
        assert {r['school']['id'] for r in fleet['items']}==allowed
        checks.append('Every registered QA school has a statistics card')
        selected=[]
        for item in fleet['items']:
            target=item['school']['id']
            response=owner.get(BASE+'/schools/'+target+'/statistics',params={'start':fleet['start'],'end':fleet['end']})
            assert response.status_code==200;data=response.json()
            assert data['school']['id']==target
            assert data['totals']==item['totals']
            assert sum(r['requests'] for r in data['series'])==data['totals']['requests']
            assert sum(r['requests'] for r in data['modules'])==data['totals']['requests']
            assert data['resources']['storage'] is None
            if not data['totals']['requests']:assert data['totals']['average_ms'] is None
            selected.append(data)
        checks.append('Individual totals, module totals and series agree with fleet cards')
        assert sum(r['totals']['requests'] for r in selected)==fleet['totals']['requests']
        checks.append('Fleet totals equal the sum of registered school totals')
        assert owner.get(BASE+'/schools/other-unregistered-school/statistics').status_code==404
        assert owner.get(BASE+'/statistics',params={'start':'bad'}).status_code==422
        assert owner.get(BASE+'/statistics',params={'end':'2999-01-01'}).status_code==422
        checks.append('Unknown school and invalid/future ranges rejected')
        with httpx.Client(base_url='http://127.0.0.1:8016',timeout=30,trust_env=False) as analyst:
            assert analyst.post('/api/company-admin/login',json={'email':'analyst@platform-qa.test','password':'Synthetic-Staff-QA-Only!'}).status_code==200
            assert analyst.get(BASE+'/statistics').status_code==200
            assert analyst.get(BASE+'/export').status_code==403
            analyst.post('/api/company-admin/logout')
        checks.append('Platform analyst can read statistics without export permission')
        tenant=next(t for t in registry['tenants'] if t['hostnames']==['platform-qa-1.example.test'])
        with httpx.Client(base_url='http://127.0.0.1:8016',timeout=30,trust_env=False) as school:
            assert school.post('/api/auth/login',headers={'Host':tenant['hostnames'][0]},json={'username':'admin','password':'Synthetic-Admin-QA-Only!'}).status_code==200
            assert school.get(BASE+'/statistics').status_code==401
            other=next(t for t in allowed if t!=tenant['tenant_id'])
            assert school.get(BASE+'/schools/'+other+'/statistics').status_code==401
            assert school.get(BASE+'/statistics',headers={'Host':tenant['hostnames'][0]}).status_code==403
        checks.append('Real school-admin session denied fleet, other-school statistics and school-host platform APIs')
        owner.post('/api/company-admin/logout')
    (STATE/'school-statistics-results.json').write_text(json.dumps({'checks':checks,'passed':True,'school_count':len(allowed)},indent=2))
    print('\n'.join('PASS: '+check for check in checks))


if __name__=='__main__':run()
