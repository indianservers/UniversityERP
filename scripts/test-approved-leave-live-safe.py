"""Exercise a uniquely tagged future leave in local demo DB, then remove only that row."""
import json, runpy, uuid, sys, os
from pathlib import Path
from urllib.request import Request, build_opener, HTTPCookieProcessor
from http.cookiejar import CookieJar
ROOT=Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT/'scripts/serve-inventory-cash-qa.py'),run_name='leave_reconcile_qa')
import database
school=json.loads((ROOT/'artifacts/inventory-cash-tenants.json').read_text())['tenants'][0]
assert school['tenant_id'].startswith('qa_') and school['db_host'] in ('127.0.0.1','localhost')
conn=database.get_provisioning_connection(school['tenant_id']);cur=conn.cursor(dictionary=True)
opener=build_opener(HTTPCookieProcessor(CookieJar()))
def api(path,data=None,method=None):
    body=json.dumps(data).encode() if data is not None else None
    path=path+('&' if '?' in path else '?')+'_qa='+uuid.uuid4().hex if body is None else path
    request=Request(os.getenv('REGRESSION_FRONTEND','http://127.0.0.1:5218')+'/api'+path,data=body,headers={'Content-Type':'application/json'},method=method or ('POST' if body else 'GET'))
    with opener.open(request,timeout=30) as response:return json.load(response)
manifest=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
api('/auth/login',{'username':'qa_admin','password':manifest['password']})
meta=api('/faculty-hrm/meta');fid=meta['faculty'][0]['Facultyid'];kind=meta['leave_types'][0]
marker='QA six-page reconciliation '+uuid.uuid4().hex
current='--current-year' in sys.argv
academic_year=meta['academic_year'] if current else '2112-13'
year=int(academic_year[:4])+1 if current else 2112
month_key=f'{year}-05' if current else '2112-11'
start,end=month_key+'-10',month_key+'-12'
cur.execute("SELECT COUNT(*) AS n FROM faculty_leave_applications WHERE FacultyID=%s AND FromDate<=%s AND ToDate>=%s",(fid,end,start));assert cur.fetchone()['n']==0,'Reserved test dates already contain leave; refusing changes'
cur.execute("SELECT COUNT(*) AS n FROM facultyattendance WHERE FacultyID=%s AND OnDate BETWEEN %s AND %s",(fid,start,end));assert cur.fetchone()['n']==0,'Reserved test dates already contain attendance'
cur.execute("SELECT COUNT(*) AS n FROM faculty_monthly_attendance WHERE FacultyID=%s AND MonthKey=%s",(fid,month_key));assert cur.fetchone()['n']==0,'Reserved test month contains manual overrides'
conn.commit();before=api('/faculty-hrm/leaves/balances');checks=[]
try:
    api('/faculty-hrm/leaves/applications',{'faculty_id':fid,'leave_type':kind,'from_date':start,'to_date':end,'session_mode':'Half Day','reason':marker})
    pending=api('/faculty-hrm/leaves/applications')['applications'];row=next(row for row in pending if row['Reason']==marker)
    assert row['TotalDays']==2.5
    api('/faculty-hrm/leaves/applications/'+str(row['id']),{'status':'Approved','approver_note':'Local QA only; will be removed'},method='PUT')
    for day,status in [(month_key+'-10','On Leave'),(month_key+'-11','On Leave'),(month_key+'-12','Half Day')]:
        record=next(r for r in api('/faculty-hrm/attendance/day?on_date='+day)['rows'] if r['Facultyid']==fid)
        assert record['attendance_status']==status,(day,record['attendance_status'])
        periods=next(r for r in api('/faculty-hrm/attendance/periods?on_date='+day+'&period_count=8')['rows'] if r['Facultyid']==fid)
        assert set(periods['periods'].values())=={status}
        assert set(periods['period_sources'].values())=={'approved_leave'}
    checks.append('Live approved half-day range reconciles daily and unsaved period defaults: two leave days and one half day')
    summary_response=api('/faculty-hrm/attendance/summary?month='+month_key)
    record=next(r for r in summary_response['summary'] if r['faculty_id']==fid)
    assert record['working_days']==3 and record['leave_days']==2.5 and record['present_days']==.5,record
    month=api('/faculty-hrm/attendance/monthly?academic_year='+academic_year+'&start_month=6')
    record=next(r for r in month['rows'] if r['Facultyid']==fid)
    assert record['months'][month_key]==.5 and month['working_days'][month_key]==3
    checks.append('Daily summary and derived monthly totals agree on 2.5 leave / 0.5 present across 3 dates')
    after=api('/faculty-hrm/leaves/balances')
    if current:
        prior=next(r for r in before['balances'] if r['faculty_id']==fid)
        actual=next(r for r in after['balances'] if r['faculty_id']==fid)
        old=next(r for r in prior['leave_balances'] if r['leave_type']==kind)
        new=next(r for r in actual['leave_balances'] if r['leave_type']==kind)
        assert new['used']==old['used']+2.5 and new['balance']==old['balance']-2.5
        checks.append('Current-year approval consumes exactly 2.5 days from the matching leave balance')
    else:
        assert after['balances']==before['balances'],'Future leave affected current academic-year balances'
        checks.append('Out-of-year approved leave does not consume current-year balances')
    api('/faculty-hrm/leaves/applications/'+str(row['id']),{'status':'Cancelled','approver_note':'End local reconciliation test'},method='PUT')
    record=next(r for r in api('/faculty-hrm/attendance/day?on_date='+start)['rows'] if r['Facultyid']==fid)
    assert record['attendance_status']=='Present' and record['approved_leave_status'] is None
    assert api('/faculty-hrm/leaves/balances')['balances']==before['balances'],'Cancellation did not restore balances'
    checks.append('Cancellation restores original balances and removes derived attendance defaults')
finally:
    cur.execute('DELETE FROM faculty_leave_applications WHERE FacultyID=%s AND Reason=%s',(fid,marker));conn.commit()
    cur.execute('SELECT COUNT(*) AS n FROM faculty_leave_applications WHERE Reason=%s',(marker,));assert cur.fetchone()['n']==0
    cur.execute('SELECT COUNT(*) AS n FROM facultyattendance WHERE FacultyID=%s AND OnDate BETWEEN %s AND %s',(fid,start,end));assert cur.fetchone()['n']==0,'Reconciliation unexpectedly wrote attendance rows'
    cur.close();conn.close();print('Removed only the tagged QA leave; no attendance rows were created.')
out=ROOT/'artifacts/attendance-six-pages';out.mkdir(parents=True,exist_ok=True);(out/('approved-leave-current-year-results.json' if current else 'approved-leave-results.json')).write_text(json.dumps({'checks':checks,'realMessagesSent':0},indent=2),encoding='utf-8');print(json.dumps(checks,indent=2))
