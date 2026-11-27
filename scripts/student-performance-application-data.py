"""User-authorized local application verification; no QA-tenant redirection or marks edits."""
import hashlib, json, os, re, secrets, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))
os.environ['ERP_AUTH_SECRET']=(ROOT/'backend/.erp_auth_secret').read_text().strip()
import database
from security import hash_password
cfg=database.refresh_db_config()
assert cfg['host'] in {'localhost','127.0.0.1'} and cfg['database']=='management_software'
out=ROOT/'artifacts/student-performance-application';out.mkdir(parents=True,exist_ok=True)
mode,tag=sys.argv[1:3]
assert re.fullmatch(r'sp_verify_\d{13}',tag)
conn=database.get_db_connection();cursor=conn.cursor(dictionary=True)
cursor.execute('SELECT DATABASE() AS db');assert cursor.fetchone()['db']=='management_software'
tables=['studfulldetails','Exams_Marks','Exams_Absents','marks_entry_state','Parent_Student_Map','mega_communication_queue','faculty_hrm_tasks','ERP_Users']
def fingerprints():
    result={}
    for table in tables:
        cursor.execute(f'SELECT * FROM `{table}`')
        rows=sorted(json.dumps(r,sort_keys=True,default=lambda v:hashlib.sha256(v).hexdigest() if isinstance(v,bytes) else str(v)) for r in cursor.fetchall())
        result[table]={'count':len(rows),'sha256':hashlib.sha256('\n'.join(rows).encode()).hexdigest()}
    return result
try:
    if mode=='begin':
        before=fingerprints();password=secrets.token_urlsafe(30)
        cursor.execute('INSERT INTO ERP_Users(username,password,role,is_active) VALUES (%s,%s,%s,1)',(tag,hash_password(password),'admin'));conn.commit()
        (out/(tag+'-guard.json')).write_text(json.dumps({'before':before,'user_id':cursor.lastrowid},indent=2),encoding='utf-8')
        # Consumed only by the child-process caller; never logged or persisted as plaintext.
        print(json.dumps({'username':tag,'password':password,'school_code':'LOCAL'}))
    elif mode=='verify-tasks':
        ids=json.loads(sys.argv[3]);assert ids and all(isinstance(i,int) for i in ids)
        cursor.execute('SELECT id,Source,Status,CreatedBy,PerformancePlanJSON FROM faculty_hrm_tasks WHERE id IN ('+','.join(['%s']*len(ids))+')',tuple(ids));rows=cursor.fetchall();assert len(rows)==len(ids)
        for row in rows:
            assert row['CreatedBy']==tag
            plan=json.loads(row.pop('PerformancePlanJSON'));assert plan['student_id'] and plan['academic_year'];row['plan']=plan
        (out/'persisted-plans.json').write_text(json.dumps(rows,indent=2,default=str),encoding='utf-8')
        print('Structured goals and intervention evidence verified in management_software.')
    elif mode=='finish':
        guard=json.loads((out/(tag+'-guard.json')).read_text())
        # Only records created by this uniquely identified verification account are removable.
        cursor.execute('DELETE FROM faculty_hrm_tasks WHERE CreatedBy=%s',(tag,))
        cursor.execute('DELETE FROM ERP_Sessions WHERE username=%s',(tag,))
        cursor.execute('DELETE FROM ERP_Users WHERE id=%s AND username=%s',(guard['user_id'],tag));conn.commit()
        after=fingerprints();assert after==guard['before'],'Application records changed outside temporary verification records.'
        report={'database':cfg['database'],'verification_account_removed':True,'temporary_tasks_removed':True,'sessions_removed':True,'application_rows_unchanged':True,'tables':after}
        (out/'integrity.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print('Application records preserved; temporary account, tasks and sessions removed.')
finally:conn.close()
