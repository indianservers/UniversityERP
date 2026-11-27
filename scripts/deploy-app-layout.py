"""Roll out shared page navigation without replacing individual workflow bundles.
Requires existing, verified SSH access. No application or database data is changed.
"""
import argparse,hashlib,json,os,re,time
from pathlib import Path
import paramiko
ROOT=Path(__file__).resolve().parents[1]
REMOTE='/var/www/bestschool.app/app/frontend'
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--publish',action='store_true');args=parser.parse_args()
 dist=ROOT/'frontend/dist';html=(dist/'FeePayment.html').read_text(encoding='utf-8')
 entry=re.search(r'src="(/assets/FeePayment-[^"]+\.js)"',html).group(1)
 javascript=(dist/entry.lstrip('/')).read_text(encoding='utf-8')
 layout_js=re.search(r'["`]\./(page-layout-[^"`]+\.js)["`]',javascript).group(1)
 layout_css=re.search(r'href="/assets/(page-layout-[^"]+\.css)"',html).group(1)
 assets=['assets/'+layout_js,'assets/'+layout_css]
 assert not re.search(r'\bimport\s*[({"\']',(dist/assets[0]).read_text()),'Layout bundle must be self-contained'
 audit=json.loads((ROOT/'output/app-layout/layout-audit.json').read_text())
 if audit['failures']:raise RuntimeError('Layout audit has unresolved failures')
 pages=[r['page'] for r in audit['pages']]
 excluded={'login.html','parentlogin.html','install.html','reinstall.html','collegesignup.html','collegeapprovals.html','signupstatus.html','signupterms.html','certificateverify.html'}
 pages+=['parent/'+p.name for p in (ROOT/'frontend/parent').glob('*.html') if p.name.lower() not in excluded]
 pages=sorted(set(pages))
 ssh=paramiko.SSHClient();ssh.load_system_host_keys();ssh.set_missing_host_key_policy(paramiko.RejectPolicy());ssh.connect(os.environ['BESTSCHOOL_DEPLOY_HOST'],username=os.environ.get('BESTSCHOOL_DEPLOY_USER','root'),password=os.environ['BESTSCHOOL_DEPLOY_PASSWORD'],timeout=20)
 sftp=ssh.open_sftp()
 def read(path):
  try:
   with sftp.open(path,'rb') as f:return f.read()
  except FileNotFoundError:return None
 def write(path,data):
  with sftp.open(path,'wb') as f:f.write(data)
  sftp.chmod(path,0o644)
 originals={};replacements={};missing=[]
 tags=f'<link rel="stylesheet" href="/assets/{layout_css}" data-bestschool-layout="1">\n<script type="module" src="/assets/{layout_js}" data-bestschool-layout="1"></script>'
 for page in pages:
  previous=read(REMOTE+'/'+page)
  if previous is None:missing.append(page);continue
  text=previous.decode('utf-8-sig')
  text=re.sub(r'<script\b[^>]*data-bestschool-layout[^>]*>\s*</script>\s*','',text,flags=re.I)
  text=re.sub(r'<link\b[^>]*data-bestschool-layout[^>]*>\s*','',text,flags=re.I)
  updated,count=re.subn(r'<head\b[^>]*>',lambda m:m.group(0)+'\n'+tags,text,count=1,flags=re.I)
  if count!=1:raise RuntimeError('No standard HTML head: '+page)
  originals[page]=previous;replacements[page]=updated.encode('utf-8')
 print('Prepared',len(replacements),'existing live pages; new layout assets:',', '.join(assets))
 if missing:print('Not present on server (left untouched):',', '.join(missing))
 if not args.publish:ssh.close();return
 stamp=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime());backup='/var/www/bestschool.app/app/backups/page-layout-'+stamp
 sftp.mkdir(backup,mode=0o700);sftp.mkdir(backup+'/parent',mode=0o700)
 for page,data in originals.items():write(backup+'/'+page,data)
 record={'published_utc':stamp,'backup':backup,'assets':assets,'pages':list(replacements),'preserved_workflow_bundles':True,'previous_sha256':{p:sha(v) for p,v in originals.items()}}
 write(backup+'/manifest.json',json.dumps(record,indent=2).encode())
 for relative in assets:
  data=(dist/relative).read_bytes();existing=read(REMOTE+'/'+relative)
  if existing is not None:
   if sha(existing)!=sha(data):raise RuntimeError('Shared hashed asset conflict: '+relative)
   continue
  stage=REMOTE+'/'+relative+'.stage-'+stamp;write(stage,data)
  if sha(read(stage))!=sha(data):raise RuntimeError('Asset verification failed')
  sftp.rename(stage,REMOTE+'/'+relative)
 staged={};published=[]
 try:
  for page,data in replacements.items():
   stage=REMOTE+'/'+page+'.layout-stage-'+stamp;write(stage,data)
   if sha(read(stage))!=sha(data):raise RuntimeError('Staged HTML mismatch: '+page)
   staged[page]=stage
  for page,stage in staged.items():sftp.posix_rename(stage,REMOTE+'/'+page);published.append(page)
  for page,data in replacements.items():
   if sha(read(REMOTE+'/'+page))!=sha(data):raise RuntimeError('Live HTML verification mismatch: '+page)
 except Exception:
  for page in published:
   stage=REMOTE+'/'+page+'.layout-rollback-'+stamp;write(stage,originals[page]);sftp.posix_rename(stage,REMOTE+'/'+page)
  raise
 record['published_sha256']={p:sha(v) for p,v in replacements.items()}
 (ROOT/'output/app-layout/production-deployment.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
 print('Published and verified',len(published),'pages. Rollback copy:',backup)
 ssh.close()
if __name__=='__main__':main()
