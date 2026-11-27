"""Focused homework workflow checks against the isolated local QA school."""
import json, os, sys, base64
from pathlib import Path
from datetime import date
import httpx
ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
tenant=manifest['schools'][0]['tenant']
assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
base='http://127.0.0.1:8011'; headers={'Host':'school01.localhost'}
admin=httpx.Client(base_url=base,headers=headers,timeout=60)
checks=[]
def call(c,method,path,data=None,expected=200):
    r=c.request(method,'/api'+path,json=data)
    assert r.status_code==expected, (method,path,r.status_code,r.text[:800])
    return r.json()
def ok(name):
    checks.append(name); print('PASS '+name,flush=True)
call(admin,'POST','/auth/login',{'username':'qa_admin','password':manifest['password']})
meta=call(admin,'GET','/assignment-tracker/meta');print('CLASSES',meta['courses'],meta['sections_by_course'])
# Synthetic fixtures are intentionally kept for live browser audit.
for username,role in [('qa_hw_teacher','faculty'),('9000000198','parent')]:
    r=admin.post('/api/users/admin/create',json={'username':username,'role':role,'password':manifest['password']})
    assert r.status_code in (200,400,409),r.text
# map parent using direct local QA database only, never a production tenant
sys.path.insert(0,str(ROOT/'backend'))
import database
config=database.refresh_db_config(); assert config['host'] in ('localhost','127.0.0.1')
conn=database.get_db_connection(overrides={'database':tenant['database_name']})
c=conn.cursor(dictionary=True)
c.execute('SELECT Stud_ID,Course,Section FROM studfulldetails WHERE COALESCE(Deactive,0)=0 ORDER BY Stud_ID LIMIT 1');child=c.fetchone()
c.execute('INSERT IGNORE INTO Parent_Student_Map(parent_username,stud_id) VALUES(%s,%s)',('9000000198',child['Stud_ID']));conn.commit();conn.close()
cls=child['Course'];section=child['Section'];today=date.today().isoformat()
call(admin,'POST','/assignment-tracker/teacher-scopes',{'username':'qa_hw_teacher','course':cls,'section':section,'subject_name':'Mathematics'})
teacher=httpx.Client(base_url=base,headers=headers,timeout=60);parent=httpx.Client(base_url=base,headers=headers,timeout=60)
for client,user in [(teacher,'qa_hw_teacher'),(parent,'9000000198')]:call(client,'POST','/auth/login',{'username':user,'password':manifest['password']})
payload={'course':cls,'section':section,'subject_name':'Mathematics','assignment_date':today,'due_date':today,'homework_text':'Solve five fraction problems.','title':'Homework audit fractions','description':'PRIVATE STAFF NOTE','period':'daily'}
created=call(teacher,'POST','/assignment-tracker',payload);aid=created['assignment_id'];ok('scoped teacher creates homework')
call(teacher,'POST','/assignment-tracker',{**payload,'subject_name':'Unauthorized subject'},403);ok('teacher cannot publish outside subject')
call(teacher,'POST','/assignment-tracker',{**payload,'targets':[{'course':'No such class','section':'Z'}]},403);ok('multi-class scope validated before writes')
call(admin,'POST','/assignment-tracker',{**payload,'due_date':'2020-01-01'},400);ok('reversed dates rejected')
rows=call(parent,'GET',f'/assignment-tracker/parent/student/{child["Stud_ID"]}')['assignments'];row=next(r for r in rows if r['assignment_id']==aid);tid=row['id']
assert 'description' not in row and 'remarks' not in row;ok('internal staff notes hidden from parents')
call(parent,'GET','/assignment-tracker/parent/student/NOT-MY-CHILD',expected=403);ok('unrelated child blocked')
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{tid}/seen');ok('parent acknowledgement')
attachment={'name':'fractions.txt','data_url':'data:text/plain;base64,'+base64.b64encode(b'Answers: 1/2, 3/4').decode(),'size':1}
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{tid}/submission',{'notes':'Completed with help','attachments':[attachment]});ok('parent submits file and note')
r=next(r for r in call(parent,'GET',f'/assignment-tracker/parent/student/{child["Stud_ID"]}')['assignments'] if r['id']==tid)
assert r['submission_attachments'][0]['name']=='fractions.txt';ok('parent can retrieve submitted attachment')
download=parent.get(r['submission_attachments'][0]['download_url'])
assert download.status_code==200 and download.content==b'Answers: 1/2, 3/4'
assert download.headers['x-content-type-options']=='nosniff' and 'no-store' in download.headers['cache-control']
outsider=httpx.Client(base_url=base,headers=headers,timeout=30)
assert outsider.get(r['submission_attachments'][0]['download_url']).status_code==401
ok('authenticated attachment download preserves bytes and rejects anonymous access')
rows=call(teacher,'GET',f'/assignment-tracker/studentwise?assignment_id={aid}')['trackers'];r=next(r for r in rows if r['id']==tid)
assert r['status']=='submitted' and r['submission_attachments'][0]['size']==17 and r['parent_seen_at'] and len(r['submission_history'])==1
assert teacher.get(r['submission_attachments'][0]['download_url']).content==b'Answers: 1/2, 3/4'
assert teacher.get(r['submission_history'][0]['attachments'][0]['download_url']).content==b'Answers: 1/2, 3/4'
ok('teacher sees file, actual size, seen status and history')
call(teacher,'PUT',f'/assignment-tracker/student-status/{tid}',{'status':'needs_correction','remarks':'Please show working'})
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{tid}/submission',{'notes':'Added working','attachments':[attachment]})
r=next(r for r in call(teacher,'GET',f'/assignment-tracker/studentwise?assignment_id={aid}')['trackers'] if r['id']==tid)
assert len(r['submission_history'])==2 and r['teacher_feedback']=='Please show working' and r['parent_notes']=='Added working';ok('resubmission preserves feedback and versions')
call(teacher,'PUT',f'/assignment-tracker/student-status/{tid}',{'status':'reviewed','remarks':'Good work'})
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{tid}/complete',{'status':'processing'},409);ok('reviewed homework locked against parent changes')
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{tid}/submission',{'attachments':[attachment]},409);ok('reviewed homework rejects replacement files')
goal=call(teacher,'POST','/assignment-tracker',{**payload,'title':'Year goal: master fractions','period':'year_goal','due_date':'2027-03-31'})
grow=next(r for r in call(teacher,'GET',f'/assignment-tracker/studentwise?assignment_id={goal["assignment_id"]}')['trackers'] if r['stud_id']==child['Stud_ID'])
call(teacher,'PUT',f'/assignment-tracker/student-status/{grow["id"]}',{'status':'processing','remarks':'First milestone complete','goal_progress':25})
call(teacher,'POST','/assignment-tracker',{**payload,'title':'Monthly fractions milestone','period':'monthly','goal_id':goal['assignment_id']});ok('year goal, progress and linked monthly milestone')
repeat=call(teacher,'POST','/assignment-tracker',{**payload,'assignment_date':'2027-01-31','due_date':'2027-02-01','period':'monthly','repeat':'monthly','repeat_until':'2027-03-31'})
assert repeat['task_count']==3
assigned=call(teacher,'GET','/assignment-tracker/classwise')['assignments']; dates=sorted(r['assignment_date'] for r in assigned if r['id'] in repeat['assignment_ids']);assert dates==['2027-01-31','2027-02-28','2027-03-31'];ok('monthly repeats clamp February and restore original day')
rows=call(parent,'GET',f'/assignment-tracker/parent/student/{child["Stud_ID"]}')['assignments'];assert not any(r['assignment_id'] in repeat['assignment_ids'] for r in rows);ok('future tasks hidden from parent until assigned date')
future=next(r for r in call(teacher,'GET',f'/assignment-tracker/studentwise?assignment_id={repeat["assignment_id"]}')['trackers'] if r['stud_id']==child['Stud_ID'])
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{future["id"]}/complete',{'status':'submitted'},403);ok('direct submission to future task blocked')
# atomic failure: second class has no students
before=len(call(admin,'GET','/assignment-tracker/classwise')['assignments'])
call(admin,'POST','/assignment-tracker',{**payload,'targets':[{'course':'Empty QA class','section':'Z'}]},404)
assert len(call(admin,'GET','/assignment-tracker/classwise')['assignments'])==before;ok('multi-class failure rolls back all tasks')
call(parent,'PUT',f'/assignment-tracker/parent/tracker/{tid}/submission',{'attachments':[{'name':'evil.svg','data_url':'data:image/svg+xml;base64,PHN2Zz4='}]},400);ok('active SVG attachment rejected')
# real multiple populated classes
other=next(({'course':c,'section':ss} for c,secs in meta['sections_by_course'].items() for ss in secs if (c,ss)!=(cls,section)),None)
if other:
    result=call(admin,'POST','/assignment-tracker',{**payload,'title':'Multi-class audit','targets':[other]});assert result['task_count']==2;ok('one publication creates work for two classes')
    other_id=result['assignment_ids'][1]
    assert not call(teacher,'GET',f'/assignment-tracker/studentwise?assignment_id={other_id}')['trackers']
    call(teacher,'DELETE',f'/assignment-tracker/{other_id}',expected=403);ok('teacher cannot read or delete another class task')
(ROOT/'artifacts/homework-qa').mkdir(exist_ok=True)
(ROOT/'artifacts/homework-qa/results.json').write_text(json.dumps({'checks':checks,'child':child,'assignment_id':aid,'tracker_id':tid,'goal_id':goal['assignment_id']},indent=2))
print(f'{len(checks)} checks passed')
