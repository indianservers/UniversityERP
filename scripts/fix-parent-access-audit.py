"""Back up production, then apply only the parent access-audit migration."""
import hashlib,json,os,pathlib,runpy,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
API=runpy.run_path(str(ROOT/'scripts/deploy-homework-workspace.py'))
OUT=ROOT/'output/parent-marks-fix';OUT.mkdir(parents=True,exist_ok=True)
SQL=(ROOT/'backend/migrations/20261114_parent_access_audit.sql').read_text()
STAMP=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())
BACKUP='/var/www/bestschool.app/app/backups/parent-access-audit-'+STAMP
source=API['BOOTSTRAP']+'\nbackup_path='+repr(BACKUP)+'\nsql='+repr(SQL)+'\n'+r'''
import subprocess,hashlib,database
assert database.refresh_db_config()['database']=='bestschool_school'
assert database.refresh_db_config()['host'] in ('localhost','127.0.0.1')
backup=pathlib.Path(backup_path);backup.mkdir(mode=0o700)
file=backup/'before.sql'
fd=os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'wb') as stream:
 result=subprocess.run(['mysqldump','--single-transaction','--quick','--skip-lock-tables','bestschool_school'],stdout=stream,stderr=subprocess.PIPE,timeout=120)
assert result.returncode==0 and file.stat().st_size>100,'Production backup failed'
with database.schema_maintenance():
 conn=database.get_provisioning_connection('bestschool_school');c=conn.cursor(dictionary=True)
 c.execute("SHOW TABLES LIKE 'Parent_Access_Audit'");existed=bool(c.fetchall())
 c.execute(sql);conn.commit()
 c.execute('SHOW COLUMNS FROM Parent_Access_Audit');columns=c.fetchall()
 assert {r['Field'] for r in columns}=={'id','parent_username','action','stud_id','details','ip_address','created_at'}
 c.execute('SHOW INDEX FROM Parent_Access_Audit');indexes=c.fetchall()
 assert [r['Column_name'] for r in sorted(indexes,key=lambda r:r['Seq_in_index']) if r['Key_name']=='idx_parent_access_audit']==['parent_username','created_at']
 c.execute('SELECT COUNT(*) AS audit_rows FROM Parent_Access_Audit');count=c.fetchone()['audit_rows']
 # Verify idempotency without altering existing rows.
 c.execute(sql);conn.commit()
 c.execute('SELECT COUNT(*) AS audit_rows FROM Parent_Access_Audit');assert c.fetchone()['audit_rows']==count
 c.execute('SHOW CREATE TABLE Parent_Access_Audit');schema=c.fetchone()
 c.execute('SHOW COLUMNS FROM Exams_Marks');marks_columns=c.fetchall()
 c.close();conn.close()
record={'database':'bestschool_school','migration':'20261114_parent_access_audit.sql','created':not existed,'backup':str(file),'backup_bytes':file.stat().st_size,'backup_sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'columns':[r['Field'] for r in columns],'composite_index_verified':True,'idempotency_verified':True,'schema':schema,'marks_columns':marks_columns}
(backup/'migration-result.json').write_text(json.dumps(record,indent=2,default=str));os.chmod(backup/'migration-result.json',0o600)
print(json.dumps(record,default=str))
'''
ssh=API['connect']()
try:
 record=json.loads(API['run'](ssh,'/var/www/bestschool.app/venv/bin/python -',source))
 sftp=ssh.open_sftp();path='/var/www/bestschool.app/app/backend/migrations/20261114_parent_access_audit.sql'
 with sftp.open(path,'wb') as stream:stream.write(SQL.encode())
 sftp.chmod(path,0o644);sftp.close()
 (OUT/'migration.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
 print(json.dumps({k:record[k] for k in ['database','created','backup','backup_bytes','columns','composite_index_verified','idempotency_verified']}))
finally:ssh.close()
