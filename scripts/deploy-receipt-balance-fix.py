"""Publish the receipt/ledger balance fix without replacing unrelated modules."""
import argparse,hashlib,json,os,pathlib,runpy,shlex,subprocess,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
API=runpy.run_path(str(ROOT/'scripts/deploy-homework-workspace.py'))
OUT=ROOT/'output/receipt-balance-fix';OUT.mkdir(parents=True,exist_ok=True)
REMOTE='/var/www/bestschool.app/app/backend/FeePaymentRouter.py'
PY='/var/www/bestschool.app/venv/bin/python'
def sha(data):return hashlib.sha256(data).hexdigest()
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--publish',action='store_true');args=parser.parse_args()
 ssh=API['connect']();sftp=ssh.open_sftp()
 def read(path):
  with sftp.open(path,'rb') as stream:return stream.read()
 def write(path,data,mode=0o644):
  with sftp.open(path,'wb') as stream:stream.write(data)
  sftp.chmod(path,mode)
 try:
  current=read(REMOTE);local=(ROOT/'backend/FeePaymentRouter.py').read_bytes()
  baseline=subprocess.check_output(['git','show','HEAD:backend/FeePaymentRouter.py'],cwd=ROOT)
  (OUT/'remote-before.py').write_bytes(current)
  (OUT/'repository-base.py').write_bytes(baseline.replace(b'\r\n',b'\n'))
  (OUT/'remote-merge-base.py').write_bytes(current.replace(b'\r\n',b'\n'))
  (OUT/'local-updated.py').write_bytes(local.replace(b'\r\n',b'\n'))
  # Preserve production-only differences instead of publishing unrelated local work.
  merged=subprocess.run(['git','merge-file','-p',str(OUT/'local-updated.py'),str(OUT/'repository-base.py'),str(OUT/'remote-merge-base.py')],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
  if merged.returncode:raise RuntimeError('Production merge needs review; no live files were changed')
  local=merged.stdout
  (OUT/'deployment-target.py').write_bytes(local)
  print('Reviewed production differences preserved; targeted deployment and rollback copy prepared.',flush=True)
  if not args.publish:return
  stamp=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())
  backup='/var/www/bestschool.app/app/backups/receipt-balances-'+stamp
  sftp.mkdir(backup,mode=0o700);write(backup+'/FeePaymentRouter.py',current,0o600)
  backup_code=API['BOOTSTRAP']+'\nbackup='+repr(backup)+'\n'+r'''
import subprocess,database,hashlib
assert database.refresh_db_config()['database']=='bestschool_school'
file=pathlib.Path(backup)/'before.sql'
fd=os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'wb') as stream:
 result=subprocess.run(['mysqldump','--single-transaction','--quick','--skip-lock-tables','bestschool_school'],stdout=stream,stderr=subprocess.PIPE,timeout=120)
assert result.returncode==0 and file.stat().st_size>100,'Database backup failed'
print(json.dumps({'path':str(file),'bytes':file.stat().st_size,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}))
'''
  db_backup=json.loads(API['run'](ssh,PY+' -',backup_code));print('Database backup verified.',flush=True)
  stage=REMOTE+'.receipt-stage-'+stamp;write(stage,local)
  assert read(stage)==local,'Staged source checksum mismatch'
  API['run'](ssh,PY+' -m py_compile '+shlex.quote(stage))
  assert read(REMOTE)==current,'Production source changed during preparation'
  published=False
  try:
   sftp.posix_rename(stage,REMOTE);published=True
   API['run'](ssh,'systemctl restart bestschool-erp')
   health=r'''
import urllib.request,urllib.error,time
for attempt in range(30):
 try:
  urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8020/api/feepayment/receipt/0',headers={'Host':'bestschool.app'}),timeout=3)
 except urllib.error.HTTPError as error:
  if error.code==401:print('Fee API is healthy and requires authentication');break
 except (urllib.error.URLError,TimeoutError):pass
 time.sleep(1)
else:raise RuntimeError('Fee API did not become healthy after restart')
'''
   print(API['run'](ssh,PY+' -',health).strip(),flush=True)
   assert read(REMOTE)==local,'Published source checksum mismatch'
   assert API['run'](ssh,'systemctl is-active bestschool-erp').strip()=='active'
  except Exception:
   if published:
    restore=REMOTE+'.rollback-'+stamp;write(restore,current);sftp.posix_rename(restore,REMOTE);API['run'](ssh,'systemctl restart bestschool-erp')
   raise
  record={'published_utc':stamp,'file':REMOTE,'before_sha256':sha(current),'published_sha256':sha(local),'backup':backup,'database_backup':db_backup,'service_active':True}
  (OUT/'production-deployment.json').write_text(json.dumps(record,indent=2),encoding='utf-8');write(backup+'/deployment.json',json.dumps(record,indent=2).encode(),0o600)
  print('Published receipt balance fix; production API is healthy.',flush=True)
 finally:sftp.close();ssh.close()
if __name__=='__main__':main()
