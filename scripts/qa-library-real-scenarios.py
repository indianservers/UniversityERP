"""Named Library scenarios, guarded synthetic tenants only. Browser evidence is separate."""
import json,uuid,os
from pathlib import Path
from datetime import date,timedelta
from concurrent.futures import ThreadPoolExecutor
import httpx
ROOT=Path(__file__).resolve().parents[1]
m=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
assert all(x['tenant']['settings']['test_only'] and x['tenant']['database_name'].startswith('qa_') for x in m['schools'][:2])
c=httpx.Client(base_url=os.getenv('REGRESSION_BACKEND','http://127.0.0.1:8013')+'/api/library',headers={'Host':'inventory-qa.localhost'},timeout=40)
r=c.post('../auth/login',json={'username':'qa_admin','password':m['password']});r.raise_for_status()
checks=[]
def call(name,method,path,payload=None,status=200,verify=None):
 r=c.request(method,path,json=payload)
 ok=r.status_code==status
 if ok and verify:ok=bool(verify(r.json()))
 checks.append({'name':name,'status':r.status_code,'expected':status,'passed':ok})
 if not ok:raise AssertionError((name,r.status_code,r.text[:500]))
 return r.json()
tag='LIBREAL-'+uuid.uuid4().hex[:7]
old=call('Read borrowing policy','GET','/policy')
policy={k:old[k] for k in ['loan_days','max_loans','max_renewals']}
try:
 for k,vals in [('loan_days',[0,-1,366,1.5]),('max_loans',[0,-1,101,1.5]),('max_renewals',[-1,21,1.5])]:
  for v in vals:call(f'Reject policy {k}={v}','PUT','/policy',{**policy,k:v},422)
 call('Set controlled circulation policy','PUT','/policy',dict(loan_days=7,max_loans=2,max_renewals=1))
 for field,vals in {'title':['','  ','x'*256],'authors':['x'*256],'isbn':['x'*33],'publisher':['x'*181],'category':['x'*101],'edition':['x'*81],'volume':['x'*81],'language':['x'*81],'description':['x'*10001],'publication_year':[0,-1,10000,2024.5,'abc'],'pages':[0,-1,100001,1.5,'abc']}.items():
  for i,v in enumerate(vals):call(f'Reject invalid title {field} case {i+1}','POST','/titles',{'title':tag,field:v},422)
 title=dict(title=tag+' Astronomy',authors='Ada Lovelace; C. V. Raman',isbn='978-0-306-40615-7',publisher=tag+' Press',category=tag+' Science',edition='Edition Three',publication_year=2024,volume=tag+' II',language=tag+' Telugu',pages=384,description='School reference')
 tid=call('Create full bibliographic record','POST','/titles',title)['id']
 for field,value in title.items():
  call('Persist metadata '+field,'GET',f'/titles?q={tag}',verify=lambda d,f=field,v=value:any(x['id']==tid and x[f]==v for x in d['items']))
 for field in ['title','authors','isbn','publisher','category','edition','publication_year','volume','language']:
  call('Catalog search by '+field,'GET','/titles?q='+httpx.QueryParams({'q':str(title[field])})['q'].replace(';','%3B'),verify=lambda d:any(x['id']==tid for x in d['items']))
 title.update(publication_year=2025,pages=400,edition='Edition Four')
 call('Update full bibliographic record','PUT',f'/titles/{tid}',title)
 call('Updated year persists','GET',f'/titles?q={tag}',verify=lambda d:d['items'][0]['publication_year']==2025)
 empty=call('Optional publication numbers may be blank','POST','/titles',{'title':tag+' Empty','pages':'','publication_year':''})['id']
 call('Delete unused title','DELETE',f'/titles/{empty}')
 call('Deleted title is missing','PUT',f'/titles/{empty}',{'title':'Missing'},404)
 for payload in [{'code':'','name':'R'},{'code':'R','name':' '},{'code':'x'*51,'name':'R'},{'code':'R','name':'x'*181}]:call('Reject invalid rack '+str(len(checks)),'POST','/racks',payload,422)
 rack=dict(code=tag,name='Reference shelf',location='Floor 1')
 rid=call('Create rack','POST','/racks',rack)['id']
 call('Duplicate rack rejected','POST','/racks',rack,409)
 rack['location']='Floor 2';call('Update rack location','PUT',f'/racks/{rid}',rack)
 for q in [tag,'Reference shelf','Floor 2']:call('Rack search '+q,'GET','/racks?q='+q,verify=lambda d:any(x['id']==rid for x in d['items']))
 base=dict(title_id=tid,accession=tag+'-A',rack_id=rid,price='450.50',condition_name='Good',status='Available')
 for field,v,status in [('accession','',422),('accession','x'*81,422),('price','-1',422),('price','1.001',422),('rack_id',None,400),('title_id',99999999,404),('rack_id',99999999,404),('condition_name','Invalid',400),('status','Invalid',400),('condition_name','Damaged',400),('condition_name','Lost',400)]:call('Reject invalid copy '+field+' '+str(v),'POST','/copies',{**base,field:v},status)
 copies=[]
 for label in 'ABCDE':copies.append(call('Register distinct physical copy '+label,'POST','/copies',{**base,'accession':tag+'-'+label})['id'])
 call('Duplicate accession rejected','POST','/copies',base,409)
 call('Referenced rack deletion blocked','DELETE',f'/racks/{rid}',status=409)
 call('Title with copies deletion blocked','DELETE',f'/titles/{tid}',status=409)
 for field in ['title','authors','isbn','publisher','category','edition','volume','language','publication_year']:
  call('Physical copy search by '+field,'GET','/copies?q='+str(title[field]),verify=lambda d:len([x for x in d['items'] if x['title_id']==tid])==5)
 for endpoint in ['titles','copies']:
  call('Normalized ISBN search '+endpoint,'GET','/'+endpoint+'?q=9780306406157',verify=lambda d:any(x.get('title_id',x['id'])==tid for x in d['items']))
 call('Physical copy search by accession','GET','/copies?q='+tag+'-A',verify=lambda d:len(d['items'])==1)
 call('Physical copy search by rack','GET','/copies?q='+tag,verify=lambda d:len(d['items'])==5)
 call('Title pagination first page','GET','/titles?limit=1',verify=lambda d:len(d['items'])==1)
 call('Title pagination second page','GET','/titles?limit=1&offset=1',verify=lambda d:len(d['items'])==1)
 call('Out of range page empty','GET','/titles?offset=999999',verify=lambda d:not d['items'])
 for endpoint in ['titles','copies','racks','loans','audit']:
  for qs in ['limit=0','limit=201','offset=-1']:call('Reject '+endpoint+' '+qs,'GET','/'+endpoint+'?'+qs,status=422)
 students=call('Borrowers from existing student master','GET','/students?limit=100')['items']
 active=call('Current loan list','GET','/loans?status=active&limit=200')['items']
 sid=next(x['Stud_ID'] for x in students if not any(y['stud_id']==x['Stud_ID'] for y in active))
 def issue(copy,s=sid):return dict(copy_id=copy,stud_id=s,request_key=str(uuid.uuid4()))
 call('Reject missing student','POST','/loans',issue(copies[0],'MISSING-STUDENT'),400)
 call('Reject unknown physical copy','POST','/loans',issue(99999999),404)
 for days in [-1,366]:call('Reject due date offset '+str(days),'POST','/loans',{**issue(copies[0]),'due_on':str(date.today()+timedelta(days=days))},400)
 p=issue(copies[0]);loan=call('Issue available copy','POST','/loans',p)['id']
 call('Retry issue returns same loan','POST','/loans',p,verify=lambda d:d['id']==loan)
 call('Reject conflicting retry key','POST','/loans',{**p,'copy_id':copies[1]},409)
 call('Reject simultaneous duplicate loan','POST','/loans',issue(copies[0]),409)
 call('On loan availability shown','GET','/copies?q='+tag+'-A',verify=lambda d:d['items'][0]['availability']=='On loan')
 call('On loan copy not available','GET','/copies?status=Available&q='+tag+'-A',verify=lambda d:not d['items'])
 call('On loan edit blocked','PUT',f'/copies/{copies[0]}',base,409)
 call('On loan archive blocked','DELETE',f'/copies/{copies[0]}',status=409)
 second=call('Second loan within limit','POST','/loans',issue(copies[1]))['id']
 call('Borrowing limit enforced','POST','/loans',issue(copies[2]),409)
 key={'request_key':str(uuid.uuid4())}
 call('Renew loan','POST',f'/loans/{loan}/renew',key)
 call('Retry renewal is idempotent','POST',f'/loans/{loan}/renew',key)
 call('Renewal count remains one','GET',f'/loans/{loan}',verify=lambda d:d['renewals']==1)
 call('Renewal limit enforced','POST',f'/loans/{loan}/renew',{'request_key':str(uuid.uuid4())},409)
 call('Invalid return condition blocked','POST',f'/loans/{loan}/return',{'condition_name':'Invalid'},400)
 call('Return in good condition','POST',f'/loans/{loan}/return',{'condition_name':'Good'})
 returned=call('Receipt has return actor and timestamp','GET',f'/loans/{loan}',verify=lambda d:d['returned_by'] and d['returned_on'])
 call('Return retry succeeds','POST',f'/loans/{loan}/return',{'condition_name':'Lost'})
 call('Retry preserves original return timestamp and condition','GET',f'/loans/{loan}',verify=lambda d:d['returned_on']==returned['returned_on'] and d['return_condition']=='Good')
 call('Returned loan cannot renew','POST',f'/loans/{loan}/renew',{'request_key':str(uuid.uuid4())},409)
 call('Return worn copy','POST',f'/loans/{second}/return',{'condition_name':'Worn'})
 call('Worn copy remains available','GET','/copies?q='+tag+'-B',verify=lambda d:d['items'][0]['availability']=='Available')
 for i,condition in [(2,'Damaged'),(3,'Lost')]:
  lid=call('Issue before '+condition+' return','POST','/loans',issue(copies[i]))['id']
  call('Return '+condition+' copy','POST',f'/loans/{lid}/return',{'condition_name':condition})
  call(condition+' status filter','GET','/copies?status='+condition+'&q='+tag,verify=lambda d:any(x['id']==copies[i] for x in d['items']))
  call(condition+' cannot be lent','POST','/loans',issue(copies[i]),409)
 call('Repair damaged copy','PUT',f'/copies/{copies[2]}',{**base,'accession':tag+'-C'})
 call('Repaired copy available','GET','/copies?q='+tag+'-C',verify=lambda d:d['items'][0]['availability']=='Available')
 call('Archive unused copy','DELETE',f'/copies/{copies[4]}')
 call('Archived hidden by default','GET','/copies?q='+tag+'-E',verify=lambda d:not d['items'])
 call('Archived visible in archive filter','GET','/copies?status=Archived&q='+tag+'-E',verify=lambda d:len(d['items'])==1)
 call('Archived cannot be lent','POST','/loans',issue(copies[4]),409)
 call('Restore archived copy','PUT',f'/copies/{copies[4]}',{**base,'accession':tag+'-E'})
 other=next(x['Stud_ID'] for x in students if x['Stud_ID']!=sid and not any(y['stud_id']==x['Stud_ID'] for y in active))
 with ThreadPoolExecutor(max_workers=2) as pool:rr=list(pool.map(lambda student:c.post('/loans',json=issue(copies[4],student)),[sid,other]))
 assert sorted(x.status_code for x in rr)==[200,409]
 checks.append({'name':'Concurrent issue permits exactly one borrower','passed':True})
 winner=next(x.json()['id'] for x in rr if x.status_code==200)
 call('Return concurrent-test loan','POST',f'/loans/{winner}/return',{'condition_name':'Good'})
 call('Issue date range reversed blocked','GET','/loans?from_date=2026-11-07&to_date=2026-11-01',status=400)
 call('Audit contains mutation actors','GET','/audit',verify=lambda d:bool(d['items']) and all(x['actor'] for x in d['items']))
 call('Summary contains availability totals','GET','/summary',verify=lambda d:all(k in d for k in ['available','on_loan','damaged','lost','overdue']))
finally:
 call('Restore original policy','PUT','/policy',policy)
 (ROOT/'artifacts/library-real-scenarios-api.json').write_text(json.dumps({'tag':tag,'passed':sum(x['passed'] for x in checks),'checks':checks},indent=2))
print(json.dumps({'passed':len(checks),'fixture':tag}))
