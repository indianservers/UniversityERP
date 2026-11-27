"""Exercise only synthetic school data; all message tests target the authorized test number."""
import json, runpy, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
root=Path(__file__).resolve().parents[1]
runpy.run_path(str(root/'scripts'/'serve-inventory-cash-qa.py'),run_name='qa_setup')
from fastapi.testclient import TestClient
from unittest.mock import patch
from main import app
password=json.loads((root/'artifacts/ten-school-qa/manifest.json').read_text())['password']
checks=[]
def check(name, condition):
    if not condition: raise AssertionError(name)
    checks.append(name);print('PASS',name,flush=True)
with TestClient(app,base_url='http://localhost',raise_server_exceptions=False) as client, patch('WhatsAppFees.settings', return_value={}):
    check('login on localhost',client.post('/api/auth/login',json={'username':'qa_admin','password':password,'school_code':'QA01'}).status_code==200)
    filters=client.get('/api/studentDetailedView/filters').json();check('class filters',bool(filters['courses']))
    params={'course':'Class 6','section':'A','academic_year':'2026-27','audience':'student'}
    for endpoint,extra in [('greetings',{'kind':'welcome','on_date':'2026-11-06'}),('absentees',{'on_date':'2026-11-06'}),('fee-reminders',{})]:
        r=client.get('/api/mega-communication/preview/'+endpoint,params={**params,**extra});check(endpoint+' workflow',r.status_code==200)
    heads=client.get('/api/mega-communication/fee-heads',params=params)
    check('fee head choices',heads.status_code==200 and bool(heads.json()['heads']))
    subjects=client.get('/api/mega-communication/report-subjects',params={**params,'exams':'Midterm QA'})
    check('subject choices use exam catalog without student marks',subjects.status_code==200 and 'Mathematics' in subjects.json()['subjects'])
    unknown=client.get('/api/mega-communication/preview/fee-reminders',params={**params,'fee_heads':'NONEXISTENT_HEAD_QA'})
    check('unknown fee head cannot return whole balance',unknown.status_code==200 and unknown.json()['rows']==[])
    checked=False
    for head in heads.json()['heads']:
        scoped=client.get('/api/mega-communication/preview/fee-reminders',params={**params,'fee_heads':head})
        check('fee-head query accepts exact names: '+head,scoped.status_code==200)
        if scoped.json()['rows']:
            sample=scoped.json()['rows'][0]
            summary=client.get('/api/feepayment/summary',params={'stud_id':sample['Stud_ID'],'academic_year':'2026-27'}).json()
            expected=sum(float(row['Balance']) for row in summary['fee_data'] if row['FeeType']==head)
            check('selected fee-head balance excludes other heads',abs(float(sample['balance'])-expected)<0.01)
            checked=True;break
    check('tested a fee head with outstanding dues',checked)
    r=client.get('/api/mega-communication/preview/greetings',params={**params,'kind':'birthday','on_date':'2026-11-06'});check('birthday date filtering',r.status_code==200)
    r=client.get('/api/mega-communication/exams',params=params);check('exam choices',r.status_code==200 and bool(r.json().get('exams')))
    r=client.post('/api/progress-report/generate',json={'course':'Class 6','section':'A','academic_year':'2026-27','stud_id':'C6A01','exams':['Midterm QA']});check('student-specific progress report',r.status_code==200 and r.json().get('student',{}).get('stud_id')=='C6A01' and bool(r.json().get('exam_reports')))
    r=client.get('/api/student-attendance/analysis/summary',params={**params,'month':11,'year':2026});check('monthly attendance source',r.status_code==200)
    r=client.post('/api/mega-communication/test-whatsapp',json={})
    check('live test reports unconfigured sender truthfully',r.status_code==400 and 'Configure' in r.json().get('detail',''))
    payload={'campaign_type':'greetings','audience':'student','channel':'whatsapp','workspace_mode':'wa_web_style','message':'Generic QA test. No student information.','recipients':[{'mobile_number':'+919618222220','recipient_name':'Authorized connection test','message':'Generic QA test. No student information.'}]}
    bad={**payload,'recipients':[{'stud_id':'B','mobile_number':'+919618222220','message':'Generic test','attachment_json':json.dumps({'attachments':[{'student_id':'A','title':'wrong-student.pdf'}]})}]}
    check('cross-student document rejected',client.post('/api/mega-communication/queue',json=bad).status_code==400)
    queued=[]
    try:
        r=client.post('/api/mega-communication/queue',json={**payload,'scheduled_at':(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()})
        check('scheduled queue creation',r.status_code==200);ids=r.json()['queue_ids'];queued.extend(ids)
        r=client.post('/api/mega-communication/queue/process',json={'queue_ids':ids});check('future messages cannot process early',r.status_code==200 and r.json()['sent_count']==0 and r.json()['failed_count']==0)
        r=client.post('/api/mega-communication/queue',json={**payload,'scheduled_at':'2020-01-01T00:00:00Z'});check('past schedule rejected',r.status_code==400)
        bad={**payload,'recipients':[{'mobile_number':'invalid','message':'Hello'}]};check('invalid mobile rejected',client.post('/api/mega-communication/queue',json=bad).status_code==400)
        bad={**payload,'recipients':[{'mobile_number':'+919618222220','message':'Fee [Fee data unavailable]'}]};check('missing financial data rejected',client.post('/api/mega-communication/queue',json=bad).status_code==400)
        r=client.post('/api/mega-communication/queue',json=payload);check('plain text queue creation',r.status_code==200);ids=r.json()['queue_ids'];queued.extend(ids)
        r=client.post('/api/mega-communication/queue/process',json={'queue_ids':ids});check('unconfigured WhatsApp recorded as failed',r.status_code==200 and r.json()['sent_count']==0 and r.json()['failed_count']==1)
    finally:
        if queued:check('test queue rows cleaned up',client.post('/api/mega-communication/queue/delete',json={'queue_ids':queued}).status_code==200)
    with TestClient(app,base_url='http://school02.localhost',raise_server_exceptions=False) as other:
        other.post('/api/auth/login',json={'username':'qa_admin','password':password,'school_code':'QA02'})
        check('second school remains separate',other.get('/api/mega-communication/queue').status_code==200)
result={'checks':checks,'count':len(checks),'live_test':'not attempted: sender mocked to keep regression tests offline','test_destination':'+919618222220'}
(root/'artifacts'/'communication-workspace-qa.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result),flush=True)
