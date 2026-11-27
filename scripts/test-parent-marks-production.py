"""Run real production parent marks checks with disposable, isolated fixtures.
SSH credentials stay in environment; generated login passwords stay in process memory.
"""
import json,os,pathlib,runpy,secrets,subprocess,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
API=runpy.run_path(str(ROOT/'scripts/deploy-homework-workspace.py'))
OUT=ROOT/'output/parent-marks-fix/retest';OUT.mkdir(parents=True,exist_ok=True)
REMOTE_PY='/var/www/bestschool.app/venv/bin/python -'
TAG='MPQA'+time.strftime('%Y%m%d%H%M%S',time.gmtime())
FIXTURE={'run':TAG,'teacher':'mpqa_t_'+TAG[4:],'parent':'000'+str(int(time.time()))[-7:], 'student':TAG,'school_code':'BESTSCHOOL','subject':'Mathematics','password':secrets.token_urlsafe(24)}
BOOT=API['BOOTSTRAP']+'\nfixture='+repr(FIXTURE)+'\n'
SNAPSHOT=r'''
import database,hashlib
conn=database.get_db_connection();assert conn
c=conn.cursor(dictionary=True)
assert database.refresh_db_config()['database']=='bestschool_school'
protected=['studfulldetails','ERP_Users','ERP_User_Page_Access','Parent_Student_Map','Parent_Details','assignment_tracker_master','assignment_tracker_students','homework_teacher_scopes','homework_submission_history','homework_reminder_settings','homework_reminder_deliveries','Exams_Marks','Parent_Access_Audit']
def fingerprint():
 result={}
 for table in protected:
  c.execute('SELECT '+('id,enabled,send_time,timezone_name' if table=='homework_reminder_settings' else '*')+' FROM `'+table+'`')
  rows=sorted(json.dumps(r,sort_keys=True,default=str) for r in c.fetchall())
  result[table]={'count':len(rows),'sha256':hashlib.sha256(json.dumps(rows).encode()).hexdigest()}
 return result
'''
SETUP=BOOT+SNAPSHOT+r'''
import subprocess
backup=pathlib.Path('/var/www/bestschool.app/app/backups')/('parent-marks-test-'+fixture['run'])
backup.mkdir(mode=0o700)
file=backup/'before.sql'
fd=os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'wb') as stream:
 result=subprocess.run(['mysqldump','--single-transaction','--quick','--skip-lock-tables','bestschool_school'],stdout=stream,stderr=subprocess.PIPE,timeout=120)
assert result.returncode==0 and file.stat().st_size>100,'Backup failed'
baseline=fingerprint()
(backup/'baseline.json').write_text(json.dumps(baseline));os.chmod(backup/'baseline.json',0o600)
c.execute('SELECT username FROM ERP_Users WHERE username IN (%s,%s)',(fixture['teacher'],fixture['parent']))
assert not c.fetchall(),'Test account name collision'
c.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s',(fixture['student'],));assert not c.fetchall()
c.execute('SELECT Stud_ID,Course,Section FROM studfulldetails WHERE COALESCE(Deactive,0)=0 AND Course IS NOT NULL AND Section IS NOT NULL LIMIT 1')
cls=c.fetchone();assert cls
from AssignmentTrackerRouter import get_current_academic_year
year=get_current_academic_year(c)
from security import hash_password
hashed=hash_password(fixture['password'])
for username,role in [(fixture['parent'],'parent')]:
 c.execute('INSERT INTO ERP_Users(username,password,role,is_active) VALUES(%s,%s,%s,1)',(username,hashed,role))
c.execute('INSERT INTO studfulldetails(Stud_ID,AdmnNo,Stud_Name,Course,Section,Father_Name,MobileNumber,EmailId,Deactive,Hostler,Sex,Medium,DOB,Doj,Seattype) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,0,0,%s,%s,%s,%s,%s)',(fixture['student'],fixture['student'],'QA Marks Test - Temporary',cls['Course'],cls['Section'],'QA Parent','','','Male','English','2017-06-01','2026-06-01','Regular'))
c.execute('INSERT INTO Parent_Student_Map(parent_username,stud_id) VALUES(%s,%s)',(fixture['parent'],fixture['student']))
c.execute('INSERT INTO Parent_Details(username,first_name,last_name,mobile1,email,relationship_type,is_active) VALUES(%s,%s,%s,%s,%s,%s,1)',(fixture['parent'],'QA','Homework Parent','','','Guardian'))
# Publish scores only for the disposable student, using existing exam definitions.
c.execute('SELECT DISTINCT Exam FROM Exams_Marks WHERE Course=%s AND Section=%s AND AcademicYear=%s ORDER BY Exam LIMIT 2',(cls['Course'],cls['Section'],year))
exams=[r['Exam'] for r in c.fetchall()];assert exams,'No published exam fixture available'
base_id=-1000000000-int(__import__('time').time())%100000000
for index,exam in enumerate(exams):
 c.execute('SELECT * FROM Exams_Marks WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Exam=%s LIMIT 1',(cls['Course'],cls['Section'],year,exam))
 sample=c.fetchone();assert sample
 row={key:value for key,value in sample.items() if key.startswith('Paper-')}
 row.update(ID=base_id-index,Stud_ID=fixture['student'],Stud_Name='QA Marks Test - Temporary',Course=cls['Course'],Section=cls['Section'],AcademicYear=year,Exam=exam)
 c.execute('SELECT ID FROM Exams_Marks WHERE ID=%s',(row['ID'],));assert not c.fetchall()
 columns=list(row)
 c.execute('INSERT INTO Exams_Marks ('+','.join('`'+key+'`' for key in columns)+') VALUES ('+','.join(['%s']*len(columns))+')',tuple(row[key] for key in columns))
from ParentRouter import _build_exam_reports
reports=_build_exam_reports(c,cls['Course'],cls['Section'],fixture['student'],year)
assert reports,'Synthetic exam results were not published'
expected=[{'exam':r['exam'],'total':r['student_total'],'maximum':r['total_max'],'percentage':r['student_percentage']} for r in reports]
conn.commit();c.close();conn.close()
print(json.dumps({'run':fixture['run'],'teacher':fixture['teacher'],'parent':fixture['parent'],'student':fixture['student'],'course':cls['Course'],'section':cls['Section'],'unrelated_student':cls['Stud_ID'],'academic_year':year,'school_code':fixture['school_code'],'subject':fixture['subject'],'backup':str(backup),'expected':expected},default=str))
'''
CLEANUP=BOOT+SNAPSHOT+r'''
backup=pathlib.Path('/var/www/bestschool.app/app/backups')/('parent-marks-test-'+fixture['run'])
# Only this run's exact teacher identity and uniquely tagged assignment titles may match.
c.execute('SELECT id,title FROM assignment_tracker_master WHERE assigned_by=%s',(fixture['teacher'],))
assignments=c.fetchall();assert all(r['title'].startswith(fixture['run']) for r in assignments)
for row in assignments:
 c.execute('SELECT id FROM assignment_tracker_students WHERE assignment_id=%s',(row['id'],))
 for tracker in c.fetchall():
  c.execute('DELETE FROM homework_submission_history WHERE tracker_id=%s',(tracker['id'],))
 c.execute('DELETE FROM assignment_tracker_students WHERE assignment_id=%s',(row['id'],))
 c.execute('DELETE FROM assignment_tracker_master WHERE id=%s AND assigned_by=%s',(row['id'],fixture['teacher']))
c.execute('DELETE FROM homework_teacher_scopes WHERE username=%s',(fixture['teacher'],))
c.execute('DELETE FROM ERP_User_Page_Access WHERE username=%s',(fixture['teacher'],))
c.execute('DELETE FROM Parent_Student_Map WHERE parent_username=%s AND stud_id=%s',(fixture['parent'],fixture['student']))
c.execute('DELETE FROM Parent_Details WHERE username=%s',(fixture['parent'],))
c.execute('DELETE FROM ERP_Sessions WHERE username IN (%s,%s)',(fixture['teacher'],fixture['parent']))
c.execute('DELETE FROM ERP_Users WHERE username IN (%s,%s)',(fixture['teacher'],fixture['parent']))
c.execute('DELETE FROM Exams_Marks WHERE Stud_ID=%s',(fixture['student'],))
c.execute('DELETE FROM Parent_Access_Audit WHERE parent_username=%s AND stud_id=%s',(fixture['parent'],fixture['student']))
c.execute('DELETE FROM studfulldetails WHERE Stud_ID=%s AND Stud_Name=%s',(fixture['student'],'QA Marks Test - Temporary'))
conn.commit()
current=fingerprint();baseline=json.loads((backup/'baseline.json').read_text())
changed={table:{'before':baseline[table],'after':current[table]} for table in protected if baseline[table]!=current[table]}
result={'run':fixture['run'],'test_assignments_removed':len(assignments),'existing_records_unchanged':not bool(changed),'changed_tables':changed,'protected_tables':len(protected)}
(backup/'cleanup-result.json').write_text(json.dumps(result));os.chmod(backup/'cleanup-result.json',0o600)
c.close();conn.close();print(json.dumps(result))
'''

def main():
 ssh=API['connect']();seeded=False
 try:
  fixture=json.loads(API['run'](ssh,REMOTE_PY,SETUP));seeded=True
  (OUT/'fixture.json').write_text(json.dumps(fixture,indent=2))
  print('Prepared temporary parent and test student with published marks; production backup created.',flush=True)
  env=os.environ.copy();env['HOMEWORK_E2E_PASSWORD']=FIXTURE['password']
  result=subprocess.run(['node',str(ROOT/'scripts/test-parent-marks-production.cjs')],cwd=ROOT,env=env)
  if result.returncode: raise RuntimeError('Parent marks browser check failed; see output/parent-marks-fix/retest/results.json')
 finally:
  if seeded:
   cleanup=json.loads(API['run'](ssh,REMOTE_PY,CLEANUP))
   (OUT/'cleanup.json').write_text(json.dumps(cleanup,indent=2))
   print('Cleanup:',json.dumps(cleanup),flush=True)
   assert cleanup['existing_records_unchanged'],'Existing records changed; inspect cleanup report'
  ssh.close()
def clear_test_marks():
 fixture=json.loads((OUT/'fixture.json').read_text())
 assert fixture['student'].startswith('MPQA')
 ssh=API['connect']()
 source=API['BOOTSTRAP']+'\nfixture='+repr(fixture)+'\n'+r'''
import database
conn=database.get_db_connection();c=conn.cursor(dictionary=True)
c.execute('SELECT Stud_Name FROM studfulldetails WHERE Stud_ID=%s',(fixture['student'],))
assert c.fetchone()['Stud_Name']=='QA Marks Test - Temporary'
c.execute('SELECT action,stud_id,details FROM Parent_Access_Audit WHERE parent_username=%s AND action=%s',(fixture['parent'],'view_marks_analysis'))
audit=c.fetchall();assert audit,'Successful marks analysis was not audited'
c.execute('DELETE FROM Exams_Marks WHERE Stud_ID=%s',(fixture['student'],));count=c.rowcount
conn.commit();c.close();conn.close()
print(json.dumps({'test_marks_removed':count,'audit_entries':audit},default=str))
'''
 try:print(API['run'](ssh,REMOTE_PY,source))
 finally:ssh.close()
if __name__=='__main__':
 import sys
 if '--clear-marks' in sys.argv:clear_test_marks()
 else:main()

