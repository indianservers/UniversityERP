"""Publish only the built student workspace and its dependencies to BestSchool.
Uses existing SSH host verification. Credentials are read from the environment,
never written into the artifact. Existing shared vendor files are left intact.
"""
import argparse,hashlib,json,os,posixpath,time
from pathlib import Path
import paramiko

def digest(data):return hashlib.sha256(data).hexdigest()
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--publish',action='store_true');args=parser.parse_args()
 root=Path(__file__).resolve().parents[1];dist=root/'frontend/dist'
 manifest=json.loads((root/'output/student-workspace/production-manifest.json').read_text())
 ssh=paramiko.SSHClient();ssh.load_system_host_keys();ssh.set_missing_host_key_policy(paramiko.RejectPolicy())
 ssh.connect(os.environ['BESTSCHOOL_DEPLOY_HOST'],username=os.environ.get('BESTSCHOOL_DEPLOY_USER','root'),password=os.environ['BESTSCHOOL_DEPLOY_PASSWORD'],timeout=20)
 sftp=ssh.open_sftp();remote='/var/www/bestschool.app/app/frontend';uploads=[]
 def read(path):
  try:
   with sftp.open(path,'rb') as f:return f.read()
  except FileNotFoundError:return None
 def write(path,data):
  with sftp.open(path,'wb') as f:f.write(data)
  sftp.chmod(path,0o644)
 previous=read(remote+'/StudentDetailedView.html')
 if not previous:raise RuntimeError('Existing student page not found; refusing unknown deployment target')
 for relative in manifest['files']:
  if relative=='StudentDetailedView.html':continue
  local=(dist/relative).read_bytes();existing=read(remote+'/'+relative)
  if existing is not None:
   if relative.startswith('vendor/'):continue
   if digest(existing)!=digest(local):raise RuntimeError('Conflicting shared asset: '+relative)
  else:uploads.append((relative,local))
 print('Prepared',len(uploads),'new dependency assets; existing shared assets preserved')
 print('Student page SHA256',digest((dist/'StudentDetailedView.html').read_bytes()))
 if not args.publish:ssh.close();return
 stamp=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime());backup='/var/www/bestschool.app/app/backups/student-workspace-'+stamp
 sftp.mkdir(backup,mode=0o700);write(backup+'/StudentDetailedView.html',previous)
 write(backup+'/manifest.json',json.dumps(manifest,indent=2).encode())
 for relative,contents in uploads:
  dest=remote+'/'+relative;temporary=dest+'.student-stage-'+stamp
  write(temporary,contents)
  if digest(read(temporary))!=digest(contents):raise RuntimeError('Upload verification failed for '+relative)
  sftp.rename(temporary,dest)
 entry=(dist/'StudentDetailedView.html').read_bytes();staged=remote+'/StudentDetailedView.html.student-stage-'+stamp
 write(staged,entry)
 if digest(read(staged))!=digest(entry):raise RuntimeError('Staged student page failed verification')
 sftp.posix_rename(staged,remote+'/StudentDetailedView.html')
 if digest(read(remote+'/StudentDetailedView.html'))!=digest(entry):
  write(remote+'/StudentDetailedView.html',previous);raise RuntimeError('Entry verification failed; old page restored')
 record={'host':os.environ['BESTSCHOOL_DEPLOY_HOST'],'published_utc':stamp,'entry_sha256':digest(entry),'backup':backup,'new_assets':[p for p,_ in uploads]}
 (root/'output/student-workspace/production-deployment.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
 print('Published student workspace; rollback copy:',backup)
 ssh.close()
if __name__=='__main__':main()
