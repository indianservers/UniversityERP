"""Read and exercise the normal modules after import, on the isolated sample QA server."""
import json,sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch
import httpx
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))

def run(tenant=None, password=None, base_url='http://127.0.0.1:8048/api', username='qa_admin', output_path=None):
    if tenant is None:
        registry=json.loads((ROOT/'artifacts/sample-data-tenants.json').read_text());tenant=registry['tenants'][0]
    assert tenant['settings']['test_only'] and tenant['database_name'].startswith(('qa_sample_', 'college_'))
    assert base_url.startswith('http://127.0.0.1:')
    password=password or json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())['password']
    c=httpx.Client(base_url=base_url,headers={'Host':tenant['hostnames'][0]},timeout=45)
    c.post('/auth/login',json={'username':username,'password':password}).raise_for_status()
    results=[]
    def check(name,ok,detail=''):
        results.append({'name':name,'passed':bool(ok),'detail':detail})
        if not ok:print('FAIL',name,detail,flush=True)
    def get(path,params=None):
        r=c.get(path,params=params);check('GET '+path,r.status_code==200,r.text[:160] if r.status_code!=200 else '')
        return r.json() if r.status_code==200 else {}
    state=get('/sample-data')
    if state['state']!='imported':
        r=c.post('/sample-data/import',json={'confirmation':'IMPORT'});r.raise_for_status()
    state=get('/sample-data');check('Full pack imported',state['records']>=605)
    # Configure a real academic year using the same administrator endpoints as Settings.
    # The import deliberately leaves this school-wide choice to the administrator.
    import datetime
    today=datetime.date.today();start=today.year if today.month>=4 else today.year-1;year=f'{start}-{str(start+1)[-2:]}'
    existing=get('/admin/settings/academicyears').get('data',[])
    if not any(r['AcademicYears']==year for r in existing):c.post('/admin/settings/academicyears',json={'data':{'AcademicYears':year}}).raise_for_status()
    current=get('/admin/currentAcademicYear')
    if not current.get('data'):c.post('/admin/currentAcademicYear',json={'data':{'AcademicYear':year}}).raise_for_status()
    ready=get('/admin/setup-readiness');check('Mandatory setup complete after choosing academic year',ready.get('data',{}).get('ready'))
    courses=get('/admin/settings/courses').get('data',[]);check('Three sample classes visible',len(courses)==3)
    sections=get('/admin/settings/sections').get('data',[]);check('Six linked sections visible',len(sections)==6)
    prefix=state['batch'];hosteller=prefix+'-S001';day_scholar=prefix+'-S020'
    get('/studentDetailedView/filters')
    selected=get('/studentDetailedView/students',{'course':courses[0]['Course'],'section':'A'});check('Student selector loads ten shared identities',len(selected.get('data',[]))==10)
    for sid in (hosteller,day_scholar):
        profile=get('/studentDetailedView/profile/'+sid);check('Student profile populated '+sid,bool(profile.get('data') or profile.get('student')))
        notes=get('/wellbeing/health/'+sid+'/notes');check('Dated health notes present '+sid,notes.get('total',0)>0)
        get('/wellbeing/health/'+sid)
        fee=get('/feepayment/summary',{'stud_id':sid,'academic_year':year});check('Fee balances and sample payments visible '+sid,len(fee.get('fee_data',[]))==1 and fee['fee_data'][0]['TotalFee']==12000 and fee['fee_data'][0]['Paid']>0)
        note=f'POST-IMPORT QA: saved a fictional health follow-up for {sid}.'
        if not any(r['notes']==note for r in notes.get('items',[])):
            saved=c.post('/wellbeing/health/'+sid+'/notes',json={'recorded_on':str(today),'category':'Follow-up','notes':note});check('New health note saves '+sid,saved.status_code==200)
        loaded=get('/wellbeing/health/'+sid+'/notes');check('Saved health note persists '+sid,any(r['notes']==note for r in loaded.get('items',[])))
    titles=get('/library/titles');check('24 catalogue titles',titles.get('total')==24)
    copies=get('/library/copies');check('24 physical copies',copies.get('total')==24)
    check('18 available copies',sum(r['status']=='Available' for r in copies.get('items',[]))==18)
    loans=get('/library/loans',{'status':'active'});check('Six seeded current loans',loans.get('total')==6)
    overdue=get('/library/loans',{'status':'overdue'});check('Three seeded overdue loans',overdue.get('total')==3)
    import secrets
    available=next(r for r in copies.get('items',[]) if r['status']=='Available' and r['condition_name']=='Good')
    key=prefix+'-POST-'+secrets.token_hex(4)
    issued=c.post('/library/loans',json={'copy_id':available['id'],'stud_id':day_scholar,'request_key':key,'notes':'POST-IMPORT QA synthetic circulation test'});check('Lend imported copy to canonical day scholar',issued.status_code==200)
    if issued.status_code==200:
        loan_id=issued.json()['id'];repeat=c.post('/library/loans',json={'copy_id':available['id'],'stud_id':day_scholar,'request_key':key});check('Repeated issue does not duplicate loan',repeat.status_code==200 and repeat.json()['id']==loan_id)
        renewed=c.post(f'/library/loans/{loan_id}/renew',json={'request_key':key+'-renew'});check('Renew imported book loan',renewed.status_code==200)
        returned=c.post(f'/library/loans/{loan_id}/return',json={'condition_name':'Good'});check('Return imported book loan',returned.status_code==200)
        updated=get('/library/copies',{'q':available['accession']});check('Returned sample copy available again',updated.get('items',[{}])[0].get('status')=='Available')
    members=get('/library/members');check('Members include existing identities',members.get('total',0)>=60)
    get('/library/summary');get('/library/analytics');get('/library/racks')
    rooms=get('/hostel-management/rooms');check('Four configured rooms',len(rooms.get('rooms',[]))==4)
    hostel=get('/hostel-management/students');students=hostel.get('students',[]);check('12 hosteller profiles',sum(r.get('hostel_status')=='active' for r in students)==12)
    get('/hostel-management/operations');get('/hostel-management/meta')
    leads=get('/admissions-pipeline/leads');check('15 leads with current form stages',len(leads.get('leads',[]))==15 and all(r['stage'] in ('new','contacted','visit_scheduled','visit_done','application_started','closing') for r in leads.get('leads',[])));get('/admissions-pipeline/meta')
    stock=get('/inventory/bootstrap');check('20 stock items',len(stock.get('items',[]))==20);check('Four goods types',len(stock.get('goods_types',[]))==4)
    check('Opening stock visible, including low stock',len([r for r in stock.get('items',[]) if r['available_quantity']==2])==5)
    get('/inventory/reports');routes=get('/transport/routes');check('Three transport routes',len(routes.get('routes',[]))==3);get('/transport/stops');get('/transport/meta')
    staff=get('/faculty-hrm/manage/list');check('Eight faculty profiles',len(staff.get('faculty',[]))==8);get('/faculty-hrm/meta')
    parents=get('/parent/admin/parents');check('20 visible disabled parents',len(parents.get('parents',[]))==20 and all(not r['is_active'] for r in parents.get('parents',[])))
    assignments=get('/parent/admin/assignments');check('Parent assignments available',bool(assignments))
    denied=c.post('/auth/login',json={'username':prefix+'-P000','password':'not-a-real-password'});check('Sample parent cannot sign in',denied.status_code==401)
    get('/event-planner/events');get('/visitor-management/visitors');templates=get('/admin/templates/messages');check('12 inactive message drafts',len([r for r in templates.get('data',[]) if r['template_name'].startswith(prefix)])==12)
    certificates=get('/student-certificates');check('12 clearly marked sample certificates',len(certificates.get('certificates',[]))==12 and all(r['status']=='sample' for r in certificates.get('certificates',[])))
    designs=get('/admin/templates/certificates');check('Certificate Studio can load its editable designs',len(designs.get('data',[]))>=12)
    if certificates.get('certificates'):
        snapshot=get('/student-certificates/'+certificates['certificates'][0]['certificate_id']+'/snapshot');check('Sample certificate design opens',snapshot.get('certificate',{}).get('design_document',{}).get('schema')=='certificate-studio')
    for row in courses:
        course=row['Course'];monthly=get('/student-attendance/monthly',{'course':course,'academic_year':year});check('Working days support sample attendance '+course,monthly.get('working_days',{}).get('June',0)>=22)
        get('/exams/list',{'course':course,'academic_year':year})
        get('/exams/papers',{'course':course,'academic_year':year,'exam':prefix+' Unit Test'})
        grades=get('/grades/rules',{'course':course,'academic_year':year,'exam':prefix+' Unit Test'});check('Five usable grade rules '+course,len(grades.get('rules',[]))==5)
    # Burst normal reads to reproduce the workload lock upgrade deadlock.
    cookies=dict(c.cookies)
    def read(_):
        with httpx.Client(base_url=c.base_url,headers=c.headers,cookies=cookies,timeout=45) as reader:return reader.get('/library/summary').status_code
    with ThreadPoolExecutor(max_workers=8) as pool:statuses=list(pool.map(read,range(32)))
    check('32 parallel module reads without server errors',all(s in (200,429) for s in statuses),str({s:statuses.count(s) for s in set(statuses)}))
    output={'passed':all(r['passed'] for r in results),'checks':results,'database':tenant['database_name'],'batch':prefix,'hosteller':hosteller,'day_scholar':day_scholar,'academic_year':year}
    (output_path or ROOT/'artifacts/sample-post-import-qa.json').write_text(json.dumps(output,indent=2))
    print(json.dumps({'checks':len(results),'passed':sum(r['passed'] for r in results),'batch':prefix}),flush=True)
    return output

if __name__=='__main__':raise SystemExit(not run()['passed'])
