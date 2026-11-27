"""Real fee UI test with a disposable student; retain monotonic receipt counters."""
import json,os,pathlib,runpy,secrets,subprocess,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
API=runpy.run_path(str(ROOT/'scripts/deploy-homework-workspace.py'))
OUT=ROOT/'output/fee-payment-live-e2e';OUT.mkdir(parents=True,exist_ok=True)
TAG='FPQA'+time.strftime('%Y%m%d%H%M%S',time.gmtime())
FIXTURE={'run':TAG,'student':TAG,'admin':'fpqa_a_'+TAG[4:],'school_code':'BESTSCHOOL','password':secrets.token_urlsafe(24)}
REMOTE_PY='/var/www/bestschool.app/venv/bin/python -'
BOOT=API['BOOTSTRAP']+'\nfixture='+repr(FIXTURE)+'\n'
COMMON=r'''
import database,hashlib,collections
conn=database.get_db_connection();assert conn
c=conn.cursor(dictionary=True)
assert database.refresh_db_config()['database']=='bestschool_school'
protected=['studfulldetails','ERP_Users','fees_feestransactions','fees_feestructure','fees_studentfeesstructure','fee_consessions','fees_audit_log']
def exists(table):
 c.execute('SHOW TABLES LIKE %s',(table,));return bool(c.fetchall())
def fingerprint():
 result={}
 for table in protected:
  if not exists(table):result[table]={};continue
  c.execute('SELECT * FROM `'+table+'`')
  hashes=[hashlib.sha256(json.dumps(row,sort_keys=True,default=str).encode()).hexdigest() for row in c.fetchall()]
  result[table]=dict(collections.Counter(hashes))
 return result
def counters():
 if not exists('fee_counters'):return {}
 c.execute('SELECT name,value FROM fee_counters');return {r['name']:int(r['value']) for r in c.fetchall()}
backup=pathlib.Path('/var/www/bestschool.app/app/backups')/('fee-payment-test-'+fixture['run'])
'''
SETUP=BOOT+COMMON+r'''
backup.mkdir(mode=0o700)
file=backup/'before.sql';fd=os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'wb') as stream:
 result=__import__('subprocess').run(['mysqldump','--single-transaction','--quick','--skip-lock-tables','bestschool_school'],stdout=stream,stderr=__import__('subprocess').PIPE,timeout=120)
assert result.returncode==0 and file.stat().st_size>100,'Backup failed'
before=fingerprint();prior_counters=counters()
c.execute('SELECT COALESCE(MAX(Fee_Reciept_No),0) AS receipt_no,COALESCE(MAX(ID),0) AS transaction_id FROM fees_feestransactions')
maxima=c.fetchone()
assert all(prior_counters.get(key,int(value))>=int(value) for key,value in maxima.items()),'Fee counters are behind existing records; refusing to create a test payment'
(backup/'baseline.json').write_text(json.dumps({'protected':before,'counters':prior_counters}));os.chmod(backup/'baseline.json',0o600)
c.execute('SELECT username FROM ERP_Users WHERE username=%s',(fixture['admin'],));assert not c.fetchall()
c.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s',(fixture['student'],));assert not c.fetchall()
c.execute("SELECT Course,Section FROM studfulldetails WHERE COALESCE(Deactive,0)=0 AND Course IS NOT NULL AND Section IS NOT NULL LIMIT 1")
cls=c.fetchone();assert cls
from AssignmentTrackerRouter import get_current_academic_year
from security import hash_password
year=get_current_academic_year(c)
c.execute('INSERT INTO ERP_Users(username,password,role,is_active) VALUES(%s,%s,%s,1)',(fixture['admin'],hash_password(fixture['password']),'admin'))
c.execute('INSERT INTO studfulldetails(Stud_ID,AdmnNo,Stud_Name,Course,Section,Father_Name,MobileNumber,EmailId,Deactive,Hostler,Sex,Medium,DOB,Doj,Seattype) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,0,0,%s,%s,%s,%s,%s)',(fixture['student'],fixture['student'],'QA Fee Test - Temporary',cls['Course'],cls['Section'],'QA Parent','','','Male','English','2017-06-01','2026-06-01','Regular'))
conn.commit();c.close();conn.close()
print(json.dumps({'run':fixture['run'],'student':fixture['student'],'admin':fixture['admin'],'school_code':fixture['school_code'],'course':cls['Course'],'section':cls['Section'],'academic_year':year,'counters_before':prior_counters,'backup':str(backup)}))
'''
VERIFY=BOOT+COMMON+r'''
c.execute('SELECT ID,Stud_ID,Type,Amount_Paid,Fee_Reciept_No,On_Date,Time,PaidBy,Payment_Mode,Ack_Number,Details,AcademicYear FROM fees_feestransactions WHERE Stud_ID=%s ORDER BY ID',(fixture['student'],))
rows=c.fetchall();assert len(rows)==2
assert len({r['Fee_Reciept_No'] for r in rows})==1
assert all(r['Payment_Mode']=='UPI' and r['Details']==fixture['run']+' TEST PAYMENT' for r in rows)
c.execute('SELECT action,stud_id,amount,receipt_no,actor_username FROM fees_audit_log WHERE stud_id=%s',(fixture['student'],));audit=c.fetchall();assert audit
queue=[]
if exists('mega_communication_queue'):
 c.execute('SELECT id,mobile_number,status FROM mega_communication_queue WHERE stud_id=%s',(fixture['student'],));queue=c.fetchall()
 assert all(not r['mobile_number'] and r['status']!='sent' for r in queue)
print(json.dumps({'transactions':rows,'audit':audit,'counters_after_payment':counters(),'test_notification_rows':queue},default=str))
c.close();conn.close()
'''
CLEANUP=BOOT+COMMON+r'''
baseline=json.loads((backup/'baseline.json').read_text())
c.execute('SELECT ID,Details,Fee_Reciept_No FROM fees_feestransactions WHERE Stud_ID=%s',(fixture['student'],));rows=c.fetchall()
assert all(r['Details']==fixture['run']+' TEST PAYMENT' for r in rows)
receipt_numbers=sorted({r['Fee_Reciept_No'] for r in rows})
c.execute('DELETE FROM fees_feestransactions WHERE Stud_ID=%s',(fixture['student'],))
if exists('fees_audit_log'):c.execute('DELETE FROM fees_audit_log WHERE stud_id=%s',(fixture['student'],))
if exists('mega_communication_queue'):c.execute('DELETE FROM mega_communication_queue WHERE stud_id=%s AND created_by=%s',(fixture['student'],fixture['admin']))
c.execute('DELETE FROM fees_studentfeesstructure WHERE Stud_ID=%s',(fixture['student'],))
c.execute('DELETE FROM ERP_Sessions WHERE username=%s',(fixture['admin'],))
c.execute('DELETE FROM ERP_Users WHERE username=%s AND role=%s',(fixture['admin'],'admin'))
c.execute('DELETE FROM studfulldetails WHERE Stud_ID=%s AND Stud_Name=%s',(fixture['student'],'QA Fee Test - Temporary'))
conn.commit()
after=fingerprint();changed={table:len([h for h,count in baseline['protected'][table].items() if after[table].get(h,0)<count]) for table in protected}
changed={table:count for table,count in changed.items() if count}
current_counters=counters();monotonic=all(current_counters.get(key,-1)>=value for key,value in baseline['counters'].items())
c.execute('SELECT COUNT(*) AS n FROM fees_feestransactions WHERE Stud_ID=%s',(fixture['student'],));assert c.fetchone()['n']==0
c.execute('SELECT COUNT(*) AS n FROM studfulldetails WHERE Stud_ID=%s',(fixture['student'],));assert c.fetchone()['n']==0
result={'run':fixture['run'],'test_transactions_removed':len(rows),'test_receipts_removed':receipt_numbers,'test_student_removed':True,'test_account_removed':True,'existing_records_unchanged':not bool(changed),'changed_existing_records':changed,'protected_tables':len(protected),'receipt_and_transaction_counters_not_rewound':monotonic,'counters_after_cleanup':current_counters}
(backup/'cleanup-result.json').write_text(json.dumps(result));os.chmod(backup/'cleanup-result.json',0o600)
c.close();conn.close();print(json.dumps(result))
'''

def main():
 ssh=API['connect']();seeded=False
 try:
  fixture=json.loads(API['run'](ssh,REMOTE_PY,SETUP));seeded=True
  (OUT/'fixture.json').write_text(json.dumps(fixture,indent=2))
  print('Production backup created; temporary student and fee-counter administrator prepared.',flush=True)
  env=os.environ.copy();env['FEE_E2E_PASSWORD']=FIXTURE['password']
  result=subprocess.run(['node',str(ROOT/'scripts/test-fee-payment-production.cjs')],cwd=ROOT,env=env)
  if result.returncode:raise RuntimeError('Live fee workflow failed; inspect output/fee-payment-live-e2e/results.json')
  stored=json.loads(API['run'](ssh,REMOTE_PY,VERIFY));(OUT/'database-verification.json').write_text(json.dumps(stored,indent=2))
  print('Verified both fee lines, shared receipt and payment metadata directly in production MySQL.',flush=True)
 finally:
  if seeded:
   cleanup=json.loads(API['run'](ssh,REMOTE_PY,CLEANUP));(OUT/'cleanup.json').write_text(json.dumps(cleanup,indent=2))
   print('Cleanup:',json.dumps(cleanup),flush=True)
   assert cleanup['existing_records_unchanged'] and cleanup['receipt_and_transaction_counters_not_rewound']
  ssh.close()
if __name__=='__main__':main()
