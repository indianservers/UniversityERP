"""Integration checks against explicitly synthetic local tenants. Never targets production."""
import json
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timedelta,date
from pathlib import Path
import httpx

ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
for school in manifest['schools'][:2]:
    tenant=school['tenant']
    assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
tag='HLQA-'+uuid.uuid4().hex[:8]
client=httpx.Client(base_url=os.getenv('REGRESSION_BACKEND','http://127.0.0.1:8013')+'/api',headers={'Host':'inventory-qa.localhost'},timeout=45)
checks=[]

def call(method,path,payload=None,expected=200,c=client):
    response=c.request(method,path,json=payload)
    checks.append({'method':method,'path':path,'status':response.status_code,'expected':expected})
    assert response.status_code==expected,(path,response.status_code,response.text[:800])
    return response.json()

call('POST','/auth/login',{'username':'qa_admin','password':manifest['password']})
students=call('GET','/hostel-management/students')['students']
selected=[s for s in students if not s.get('hostel_status') and not s.get('Hostler')][:2]
assert len(selected)==2,'Two unused synthetic day scholars are required'
ids=[s['Stud_ID'] for s in selected]
room=dict(hostel_name=tag,block_name='Test block',room_number='101',bed_labels=['A','B','C'],blocked_beds=['C'])
call('POST','/hostel-management/rooms',room)
allocation=dict(hostel_status='active',hostel_name=tag,block_name='Test block',room_number='101',bed_number='A')
def allocate(stud_id):
    return client.post('/hostel-management/students',json={**allocation,'stud_id':stud_id})
with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(allocate,ids))
assert sorted(r.status_code for r in results)==[200,409],[(r.status_code,r.text) for r in results]
checks.append({'scenario':'concurrent bed allocation','statuses':sorted(r.status_code for r in results)})
winner=ids[next(i for i,r in enumerate(results) if r.status_code==200)]
loser=next(x for x in ids if x!=winner)
call('POST','/hostel-management/students',{**allocation,'stud_id':loser,'bed_number':'C'},409)
call('POST','/hostel-management/students',{**allocation,'stud_id':loser,'bed_number':'B'})
configured=next(r for r in call('GET','/hostel-management/rooms')['rooms'] if r['hostel_name']==tag)
assert configured['vacant_beds']==[] and len(configured['students'])==2
call('POST','/hostel-management/rooms',{**room,'blocked_beds':['A']},409)
call('DELETE',f"/hostel-management/rooms/{configured['id']}",expected=409)
attendance=dict(stud_id=winner,attendance_date=date.today().isoformat(),session_name='Night Roll Call',status='Present')
first=call('POST','/hostel-management/attendance',attendance)
second=call('POST','/hostel-management/attendance',{**attendance,'status':'Late'})
assert first['id']==second['id']
call('POST','/hostel-management/attendance',{**attendance,'status':'Invalid'},400)
call('POST','/hostel-management/attendance/bulk',dict(attendance_date=date.today().isoformat(),session_name='Morning',marks=[{'stud_id':winner,'status':'Present'},{'stud_id':loser,'status':'Leave'}]))
call('POST','/hostel-management/attendance/bulk',dict(attendance_date=date.today().isoformat(),session_name='Morning',marks=[{'stud_id':winner,'status':'Present'},{'stud_id':winner,'status':'Leave'}]),400)
# Exercise the complete register beyond the former 300-record cap.
for days_ago in range(1,152):
    call('POST','/hostel-management/attendance/bulk',dict(attendance_date=(date.today()-timedelta(days=days_ago)).isoformat(),session_name='Morning',marks=[{'stud_id':winner,'status':'Present'},{'stud_id':loser,'status':'Leave'}]))
history=call('GET','/hostel-management/registers/attendance?limit=100&offset=300')
assert history['total']>300 and history['items']
call('GET','/hostel-management/report-totals?from_date=2026-11-07&to_date=2026-11-01',expected=400)
assert call('GET','/hostel-management/audit')['items']

now=datetime.now();start=(now+timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M');end=(now+timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M')
outpass=dict(stud_id=winner,from_time=start,expected_return=end,reason='Synthetic QA leave')
call('POST','/hostel-management/outpasses',{**outpass,'expected_return':start},400)
oid=call('POST','/hostel-management/outpasses',outpass)['id']
call('POST','/hostel-management/outpasses',outpass,409)
call('POST','/hostel-management/students',{'stud_id':winner,'hostel_status':'inactive'},409)
call('PUT',f'/hostel-management/outpasses/{oid}/status',{'status':'Returned'},409)
for status in ['Approved','Departed','Returned','Returned']:
    call('PUT',f'/hostel-management/outpasses/{oid}/status',{'status':status})
call('PUT',f'/hostel-management/outpasses/{oid}/status',{'status':'Approved'},409)
visitor=call('POST','/hostel-management/visitors',{'stud_id':winner,'visitor_name':tag,'in_time':now.strftime('%H:%M'),'status':'Inside'})['id']
for _ in range(2):call('POST',f'/hostel-management/visitors/{visitor}/checkout',{})
incident=call('POST','/hostel-management/incidents',{'stud_id':winner,'incident_type':'QA','notes':tag})['id']
call('POST',f'/hostel-management/incidents/{incident}/close',{})
item=call('POST','/hostel-management/inventory',{'stud_id':winner,'item_name':tag})['id']
call('POST','/hostel-management/students',{'stud_id':winner,'hostel_status':'inactive'},409)
for _ in range(2):call('POST',f'/hostel-management/inventory/{item}/return',{})

call('POST','/hostel-management/maintenance',dict(area='',complaint=''),400)
maintenance=call('POST','/hostel-management/maintenance',dict(area=tag,complaint='QA maintenance lifecycle'))['id']
for status in ['In Progress','In Progress','Resolved','Resolved']:
    call('PUT',f'/hostel-management/maintenance/{maintenance}/status',dict(status=status))
call('PUT',f'/hostel-management/maintenance/{maintenance}/status',dict(status='In Progress'),409)
for status in ['Open','In Progress','Resolved']:
    call('PUT',f'/hostel-management/maintenance/{maintenance}/status',dict(status=status))
expected_visitor=call('POST','/hostel-management/visitors',dict(visitor_name=tag+' expected',status='Expected'))['id']
call('POST',f'/hostel-management/visitors/{expected_visitor}/checkout',{},409)
for _ in range(2):call('POST',f'/hostel-management/visitors/{expected_visitor}/checkin',{})
call('POST',f'/hostel-management/visitors/{expected_visitor}/checkout',{})
call('POST',f'/hostel-management/visitors/{expected_visitor}/checkin',{},409)
call('POST','/hostel-management/inspections',dict(area=''),400)
call('POST','/hostel-management/inventory',dict(item_name='QA',quantity=0),400)
call('POST','/hostel-management/inventory',dict(item_name='QA',condition_status='Returned'),400)
# Browser initialization requests run together. Exercise the same fan-out repeatedly.
paths=['/hostel-management/'+name for name in ['rooms','meta','students','filters','operations','report-totals']]
for _ in range(4):
    with ThreadPoolExecutor(max_workers=6) as pool:responses=list(pool.map(lambda path:client.get(path),paths))
    assert all(response.status_code==200 for response in responses),[(path,response.status_code) for path,response in zip(paths,responses)]
    checks.extend({'method':'GET','path':path,'status':response.status_code,'expected':200,'scenario':'parallel initialization'} for path,response in zip(paths,responses))
assert call('GET','/hostel-management/report-totals')['totals']['Attendance']['Late']>=1
for stud_id in ids:call('POST','/hostel-management/students',{'stud_id':stud_id,'hostel_status':'day_scholar'})
call('DELETE',f"/hostel-management/rooms/{configured['id']}")

# Library CRUD, race, limits, retries and state integrity.
original_policy=call('GET','/library/policy')
call('PUT','/library/policy',dict(loan_days=14,max_loans=1,max_renewals=1))
rack=call('POST','/library/racks',dict(code=tag,name='QA Science Rack',location='Main library'))['id']
call('PUT',f'/library/racks/{rack}',dict(code=tag,name='QA Science Rack updated',location='First floor'))
call('POST','/library/racks',dict(code=tag,name='Duplicate'),409)
title=call('POST','/library/titles',dict(title=tag+' Science',authors='QA Author',category='Science'))['id']
call('PUT',f'/library/titles/{title}',dict(title=tag+' Science — revised',authors='QA Author',isbn='TEST-ISBN',category='Science'))
call('POST','/library/titles',{'title':'   '},422)
copy_payload=dict(title_id=title,accession=tag+'-001',rack_id=rack,price='125.50')
copy=call('POST','/library/copies',copy_payload)['id']
copy2=call('POST','/library/copies',{**copy_payload,'accession':tag+'-002'})['id']
call('POST','/library/copies',copy_payload,409)
call('DELETE',f'/library/racks/{rack}',expected=409)
call('DELETE',f'/library/titles/{title}',expected=409)
call('POST','/library/loans',dict(copy_id=copy,stud_id='MISSING-QA-STUDENT',request_key=str(uuid.uuid4())),400)
def issue(stud_id):
    payload=dict(copy_id=copy,stud_id=stud_id,request_key=str(uuid.uuid4()))
    return payload,client.post('/library/loans',json=payload)
with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(issue,ids))
assert sorted(r.status_code for _,r in results)==[200,409],[(r.status_code,r.text) for _,r in results]
checks.append({'scenario':'concurrent lending same accession','statuses':sorted(r.status_code for _,r in results)})
payload,response=next((p,r) for p,r in results if r.status_code==200);loan=response.json()['id']
assert call('POST','/library/loans',payload)['id']==loan
call('POST','/library/loans',dict(copy_id=copy2,stud_id=payload['stud_id'],request_key=str(uuid.uuid4())),409)
call('DELETE',f'/library/copies/{copy}',expected=409)
call('PUT',f'/library/copies/{copy}',copy_payload,409)
renew_key=str(uuid.uuid4())
call('POST',f'/library/loans/{loan}/renew',dict(request_key=renew_key))
call('POST',f'/library/loans/{loan}/renew',dict(request_key=renew_key))
assert call('GET',f'/library/loans/{loan}')['renewals']==1
call('POST',f'/library/loans/{loan}/renew',dict(request_key=str(uuid.uuid4())),409)
call('POST',f'/library/loans/{loan}/return',dict(condition_name='Damaged'))
returned=call('GET',f'/library/loans/{loan}')['returned_on']
call('POST',f'/library/loans/{loan}/return',dict(condition_name='Good'))
assert call('GET',f'/library/loans/{loan}')['returned_on']==returned
assert call('GET','/library/copies?status=Damaged&q='+tag)['items'][0]['id']==copy
call('POST','/library/loans',dict(copy_id=copy,stud_id=ids[0],request_key=str(uuid.uuid4())),409)
call('POST',f'/library/loans/{loan}/renew',dict(request_key=str(uuid.uuid4())),409)
call('PUT',f'/library/copies/{copy}',copy_payload)
call('DELETE',f'/library/copies/{copy}')
assert call('GET','/library/copies?status=Archived&q='+tag)['total']==1
scratch=call('POST','/library/titles',dict(title=tag+' disposable title'))['id'];call('DELETE',f'/library/titles/{scratch}')
scratch=call('POST','/library/racks',dict(code=tag+'-EMPTY',name='Disposable rack'))['id'];call('DELETE',f'/library/racks/{scratch}')
assert call('GET','/library/loans?limit=1&q='+tag)['total']==1
assert call('GET','/library/summary')['available']>=1
assert call('GET','/library/audit')['total']>=10
call('PUT','/library/policy',{k:original_policy[k] for k in ['loan_days','max_loans','max_renewals']})

# Role isolation and tenant boundaries. Create only test users in this guarded tenant.
for role,allowed,forbidden in [('librarian','/library/summary','/hostel-management/rooms'),('warden','/hostel-management/rooms','/library/summary'),('staff',None,'/library/summary')]:
    username=tag+'-'+role;password=uuid.uuid4().hex
    call('POST','/users/admin/create',dict(username=username,password=password,role=role))
    role_client=httpx.Client(base_url=os.getenv('REGRESSION_BACKEND','http://127.0.0.1:8013')+'/api',headers={'Host':'inventory-qa.localhost'},timeout=40)
    call('POST','/auth/login',dict(username=username,password=password),c=role_client)
    if allowed:call('GET',allowed,c=role_client)
    call('GET',forbidden,expected=403,c=role_client)
    if role=='librarian':call('PUT','/library/policy',dict(loan_days=14,max_loans=3,max_renewals=2),403,c=role_client)
    call('PUT',f'/users/admin/{username}',dict(is_active=False));role_client.close()
other=httpx.Client(base_url=os.getenv('REGRESSION_BACKEND','http://127.0.0.1:8013')+'/api',headers={'Host':'school02.localhost'},timeout=40)
call('POST','/auth/login',dict(username='qa_admin',password=manifest['password']),c=other)
assert call('GET','/library/titles?q='+tag,c=other)['total']==0
assert call('GET','/library/loans?q='+tag,c=other)['total']==0
assert not any(r['hostel_name']==tag for r in call('GET','/hostel-management/rooms',c=other)['rooms'])
call('GET',f'/library/loans/{loan}',expected=404,c=other)
output={'result':'PASS','tag':tag,'checks':len(checks),'requests':checks,'fixtures':{'title_id':title,'rack_id':rack,'available_copy_id':copy2,'loan_id':loan}}
(ROOT/'artifacts/hostel-library-api-evidence.json').write_text(json.dumps(output,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in output.items() if k!='requests'}))
