"""Shared Administration/module master checks in explicitly synthetic local schools."""
import json
import uuid
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import httpx

ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
for school in manifest['schools'][:2]:
    assert school['tenant']['settings']['test_only'] and school['tenant']['database_name'].startswith('qa_')
client=httpx.Client(base_url='http://127.0.0.1:8013/api',headers={'Host':'inventory-qa.localhost'},timeout=40)
checks=[]
def call(method,path,data=None,expected=200):
    response=client.request(method,path,json=data)
    checks.append({'method':method,'path':path,'status':response.status_code,'expected':expected})
    assert response.status_code==expected,(path,response.status_code,response.text[:500])
    return response.json()
call('POST','/auth/login',{'username':'qa_admin','password':manifest['password']})
before=call('GET','/hostel-management/meta')['data']['counts']['students']
tag='MASTERS-'+uuid.uuid4().hex[:8]
room=dict(hostel_name=tag,block_name='',room_number='1',bed_labels=['A'],blocked_beds=[])
call('POST','/hostel-management/rooms',room)
row=next(r for r in call('GET','/hostel-management/rooms')['rooms'] if r['hostel_name']==tag)
rid=row['id']
def add(label):return client.post(f'/hostel-management/rooms/{rid}/beds',json={'label':label})
with ThreadPoolExecutor(max_workers=2) as pool:responses=list(pool.map(add,['B','C']))
assert all(response.status_code==200 for response in responses)
row=next(r for r in call('GET','/hostel-management/rooms')['rooms'] if r['id']==rid)
assert set(row['bed_labels'])=={'A','B','C'}
call('POST',f'/hostel-management/rooms/{rid}/beds',dict(label='b'),409)
call('PUT',f'/hostel-management/rooms/{rid}/beds/C',dict(blocked=True))
row=next(r for r in call('GET','/hostel-management/rooms')['rooms'] if r['id']==rid)
assert row['blocked_beds']==['C'] and set(row['vacant_beds'])=={'A','B'}
students=call('GET','/hostel-management/students')['students']
student=next(s for s in students if not s.get('hostel_status') and not s.get('Hostler'))
sid=student['Stud_ID']
call('POST','/hostel-management/students',dict(stud_id=sid,hostel_status='active',hostel_name=tag,room_number='1',bed_number='A'))
saved=call('GET','/hostel-management/students?q='+sid)['students']
assert len(saved)==1 and saved[0]['Stud_ID']==sid and saved[0]['Hostler']==1
call('PUT',f'/hostel-management/rooms/{rid}/beds/A',dict(blocked=True),409)
call('DELETE',f'/hostel-management/rooms/{rid}/beds/A',expected=409)
call('DELETE',f'/hostel-management/rooms/{rid}/beds/B')
call('DELETE',f'/hostel-management/rooms/{rid}/beds/C')
call('POST','/hostel-management/students',dict(stud_id=sid,hostel_status='day_scholar'))
call('DELETE',f'/hostel-management/rooms/{rid}/beds/A',expected=409)
call('DELETE',f'/hostel-management/rooms/{rid}')
assert call('GET','/hostel-management/students?q='+sid)['students'][0]['Hostler']==0
assert call('GET','/hostel-management/meta')['data']['counts']['students']==before

rack=call('POST','/library/racks',dict(code=tag,name=tag))['id']
title=call('POST','/library/titles',dict(title=tag))['id']
call('POST','/library/copies',dict(title_id=title,accession=tag),400)
copy=call('POST','/library/copies',dict(title_id=title,accession=tag,rack_id=rack))['id']
saved_copy=call('GET','/library/copies?q='+tag)['items'][0]
assert saved_copy['rack_id']==rack and saved_copy['title_id']==title and saved_copy['rack_code']==tag
call('POST','/library/copies',dict(title_id=title,accession=tag,rack_id=rack),409)
call('DELETE',f'/library/racks/{rack}',expected=409)
call('DELETE',f'/library/copies/{copy}')
assert call('GET','/hostel-management/meta')['data']['counts']['students']==before

browser_student=next(s for s in call('GET','/hostel-management/students?q=C6A03')['students'] if s['Stud_ID']=='C6A03')
result={'result':'PASS','checks':len(checks),'requests':checks,'student_count_before':before,'student_count_after':before,'existing_student_id_reused':sid,'browser_existing_student_hostler_flag':browser_student['Hostler'],'concurrent_bed_additions':'both preserved'}
(ROOT/'artifacts/campus-masters-api-evidence.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in result.items() if k!='requests'}))
