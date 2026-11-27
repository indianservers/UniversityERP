"""Targeted homework deployment inspection. Reads SSH credentials from environment."""
import hashlib, json, os, pathlib, shlex
import paramiko
ROOT = pathlib.Path(__file__).resolve().parents[1]
REMOTE = '/var/www/bestschool.app/app'
OUT = ROOT / 'output/homework-deployment'
OUT.mkdir(parents=True, exist_ok=True)

def connect():
    ssh = paramiko.SSHClient()
    ssh.load_system_host_keys()
    ssh.set_missing_host_key_policy(paramiko.RejectPolicy())
    ssh.connect(os.environ['BESTSCHOOL_DEPLOY_HOST'], username=os.environ.get('BESTSCHOOL_DEPLOY_USER','root'), password=os.environ['BESTSCHOOL_DEPLOY_PASSWORD'], look_for_keys=False, allow_agent=False, timeout=20)
    return ssh

def run(ssh, command, source=None):
    stdin, stdout, stderr = ssh.exec_command(command, timeout=90)
    if source is not None:
        stdin.write(source); stdin.flush(); stdin.channel.shutdown_write()
    out, err = stdout.read().decode(), stderr.read().decode()
    if stdout.channel.recv_exit_status():
        raise RuntimeError('Remote check failed: '+err[:1000])
    return out

def inspect(ssh):
    print(run(ssh, 'systemctl show bestschool-erp -p MainPID -p FragmentPath -p WorkingDirectory -p ExecStart -p EnvironmentFiles'))
    sftp = ssh.open_sftp()
    paths = ['backend/AssignmentTrackerRouter.py','backend/StudentSupportRouter.py','frontend/StudentDetailedView.html','frontend/AssignmentTracker.html','frontend/parent/ParentDashboard.html']
    for path in paths:
        data = sftp.open(REMOTE+'/'+path,'rb').read()
        dest = OUT / 'remote-before' / path
        dest.parent.mkdir(parents=True, exist_ok=True); dest.write_bytes(data)
        print(path, len(data), hashlib.sha256(data).hexdigest())
    source = '''import os,json,pathlib
pid=int(os.popen('systemctl show bestschool-erp -p MainPID --value').read())
env=dict(item.split('=',1) for item in pathlib.Path(f'/proc/{pid}/environ').read_text().split('\\0') if '=' in item)
os.environ.update(env)
import sys
sys.path.insert(0,'/var/www/bestschool.app/app/backend')
import database
print(json.dumps({'multi_tenant':os.getenv('MULTI_TENANT_MODE'),'production_safe':os.getenv('PRODUCTION_SAFE_MODE'),'database':database.refresh_db_config().get('database')}))
if os.getenv('MULTI_TENANT_MODE','').lower()=='true':
 from tenant_config import list_tenants
 print(json.dumps([{'tenant':t.tenant_id,'database':t.database_name,'hosts':list(t.hostnames)} for t in list_tenants()]))
'''
    source += """
conn=database.get_master_db_connection()
cursor=conn.cursor(dictionary=True)
cursor.execute('SHOW TABLES LIKE %s',('erp_schools',))
has_schools=cursor.fetchone();cursor.fetchall()
if has_schools:
 cursor.execute('SELECT id,school_code,db_name,db_host,db_port,is_active FROM erp_schools')
 print(json.dumps({'registered_schools':cursor.fetchall()}))
cursor.close();conn.close()
conn=database.get_db_connection()
cursor=conn.cursor(dictionary=True)
cursor.execute("SHOW COLUMNS FROM assignment_tracker_master LIKE 'teaching_plan'")
print(json.dumps({'teaching_plan_column':cursor.fetchall()},default=str))
cursor.execute('SELECT COUNT(*) AS homework_count FROM assignment_tracker_master')
print(json.dumps(cursor.fetchone()))
cursor.close();conn.close()
"""
    print(run(ssh, '/var/www/bestschool.app/venv/bin/python -', source))
    sftp.close()

def sha(data):
    return hashlib.sha256(data).hexdigest()


def package():
    dist = OUT / 'dist'
    manifest = json.loads((dist/'.vite/manifest.json').read_text())
    entries = ['StudentDetailedView.html','AssignmentTracker.html','parent/ParentDashboard.html']
    visited, assets = set(), set()
    def visit(key):
        if key in visited: return
        visited.add(key)
        row = manifest[key]
        assets.add(row['file'])
        assets.update(row.get('css',[])); assets.update(row.get('assets',[]))
        for child in row.get('imports',[]) + row.get('dynamicImports',[]): visit(child)
    for entry in entries: visit(entry)
    for asset in assets:
        if not asset.startswith('assets/') or '..' in pathlib.PurePosixPath(asset).parts:
            raise RuntimeError('Unexpected build asset: '+asset)
        if not (dist/asset).is_file(): raise RuntimeError('Missing asset: '+asset)
    result = {'entries':entries,'assets':sorted(assets),'sha256':{p:sha((dist/p).read_bytes()) for p in entries+sorted(assets)}}
    (OUT/'manifest.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    return dist,result


BOOTSTRAP = r"""import os,json,pathlib,sys
pid=int(os.popen('systemctl show bestschool-erp -p MainPID --value').read())
assert pid>0
os.environ.update(dict(item.split('=',1) for item in pathlib.Path(f'/proc/{pid}/environ').read_text().split('\0') if '=' in item))
sys.path.insert(0,'/var/www/bestschool.app/app/backend')
"""


def deploy(ssh, publish=False):
    import time, posixpath
    dist, manifest = package()
    sftp=ssh.open_sftp()
    def read(path):
        try:
            with sftp.open(path,'rb') as f: return f.read()
        except FileNotFoundError: return None
    def mkdir(path):
        try: sftp.stat(path)
        except FileNotFoundError:
            mkdir(posixpath.dirname(path)); sftp.mkdir(path,mode=0o755)
    def write(path,data,mode=0o644):
        mkdir(posixpath.dirname(path))
        with sftp.open(path,'wb') as f: f.write(data)
        sftp.chmod(path,mode)
    backend='backend/AssignmentTrackerRouter.py'
    migration='backend/migrations/20261114_homework_teaching_plan.sql'
    originals={}
    for relative in [backend]+['frontend/'+e for e in manifest['entries']]:
        current=read(REMOTE+'/'+relative)
        expected=(OUT/'remote-before'/relative).read_bytes()
        if current!=expected: raise RuntimeError('Live file changed since inspection: '+relative)
        originals[relative]=current
    uploads={}
    for asset in manifest['assets']:
        data=(dist/asset).read_bytes(); existing=read(REMOTE+'/frontend/'+asset)
        if existing is not None and sha(existing)!=sha(data): raise RuntimeError('Hashed asset conflict: '+asset)
        if existing is None: uploads['frontend/'+asset]=data
    replacements={backend:(ROOT/backend).read_bytes(),migration:(ROOT/migration).read_bytes()}
    replacements.update({'frontend/'+entry:(dist/entry).read_bytes() for entry in manifest['entries']})
    print('Prepared',len(manifest['entries']),'pages, homework router, migration and',len(uploads),'new immutable assets; bytes',sum(map(len,uploads.values())))
    if not publish: sftp.close();return
    stamp=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())
    backup=REMOTE+'/backups/homework-workspace-'+stamp
    sftp.mkdir(backup,mode=0o700)
    for path,data in originals.items(): write(backup+'/'+path,data,0o600)
    write(backup+'/manifest.json',json.dumps(manifest,indent=2).encode(),0o600)
    source=BOOTSTRAP+"""
import subprocess,hashlib
import database
backup=pathlib.Path(BACKUP)
config=database.refresh_db_config()
assert config['database']=='bestschool_school'
assert config['host'] in ('localhost','127.0.0.1')
conn=database.get_master_db_connection();cur=conn.cursor(dictionary=True)
cur.execute('SELECT db_name FROM erp_schools WHERE is_active=1')
assert {r['db_name'] for r in cur.fetchall()}=={'bestschool_school'},'Registered school scope changed'
cur.close();conn.close()
file=backup/'bestschool_school-before.sql'
fd=os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'wb') as stream:
 result=subprocess.run(['mysqldump','--single-transaction','--quick','--skip-lock-tables','bestschool_school'],stdout=stream,stderr=subprocess.PIPE,timeout=120)
if result.returncode: raise RuntimeError('Database backup failed; no schema changes were made')
assert file.stat().st_size>100
with database.schema_maintenance():
 conn=database.get_provisioning_connection('bestschool_school')
 cur=conn.cursor(dictionary=True)
 cur.execute('SET SESSION lock_wait_timeout=10')
 cur.execute("SHOW COLUMNS FROM assignment_tracker_master LIKE 'teaching_plan'")
 before=cur.fetchall()
 if not before:
  cur.execute('ALTER TABLE assignment_tracker_master ADD COLUMN teaching_plan TEXT NULL')
  conn.commit()
 cur.execute("SHOW COLUMNS FROM assignment_tracker_master LIKE 'teaching_plan'")
 column=cur.fetchone();cur.fetchall()
 assert column and column['Type'].lower()=='text'
 cur.close();conn.close()
record={'database':'bestschool_school','column':'teaching_plan','applied':not bool(before),'backup':str(file),'backup_bytes':file.stat().st_size,'backup_sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
(backup/'migration-result.json').write_text(json.dumps(record,indent=2));os.chmod(backup/'migration-result.json',0o600)
print(json.dumps(record))
"""
    source=source.replace('BACKUP',repr(backup))
    migration_result=json.loads(run(ssh,'/var/www/bestschool.app/venv/bin/python -',source))
    print('Database backup verified; teaching_plan column ready')
    for path,data in uploads.items():
        temporary=REMOTE+'/'+path+'.stage-'+stamp
        write(temporary,data)
        if read(temporary)!=data: raise RuntimeError('Staged asset checksum mismatch: '+path)
        sftp.rename(temporary,REMOTE+'/'+path)
    staged={}
    for path,data in replacements.items():
        temporary=REMOTE+'/'+path+'.stage-'+stamp
        write(temporary,data)
        if read(temporary)!=data: raise RuntimeError('Staged checksum mismatch: '+path)
        staged[path]=temporary
    run(ssh,'/var/www/bestschool.app/venv/bin/python -m py_compile '+shlex.quote(staged[backend]))
    # Recheck before committing any page or backend entrypoint.
    for path,previous in originals.items():
        if read(REMOTE+'/'+path)!=previous: raise RuntimeError('Concurrent live change: '+path)
    published=[]
    try:
        sftp.posix_rename(staged[backend],REMOTE+'/'+backend);published.append(backend)
        sftp.posix_rename(staged[migration],REMOTE+'/'+migration)
        run(ssh,'systemctl restart bestschool-erp')
        check=BOOTSTRAP+"""
os.environ['PRODUCTION_SAFE_MODE']='true'
from AssignmentTrackerRouter import get_classwise_assignments,router
assert any(r.path.endswith('/feedback') for r in router.routes)
result=get_classwise_assignments(course=None,section=None,status=None,search=None,user={'role':'admin','username':'deployment-verification'})
assert result['status']=='success'
print('Updated homework router imported; live classwise SQL query passed')
"""
        print(run(ssh,'/var/www/bestschool.app/venv/bin/python -',check).strip())
        for path in replacements:
            if path.startswith('frontend/'):
                sftp.posix_rename(staged[path],REMOTE+'/'+path);published.append(path)
        for path,data in replacements.items():
            if read(REMOTE+'/'+path)!=data: raise RuntimeError('Published checksum mismatch: '+path)
        print(run(ssh,'systemctl is-active bestschool-erp').strip())
    except Exception:
        for path in published:
            temporary=REMOTE+'/'+path+'.rollback-'+stamp
            write(temporary,originals[path]);sftp.posix_rename(temporary,REMOTE+'/'+path)
        run(ssh,'systemctl restart bestschool-erp')
        print('Previous application files restored. Additive column and database backup retained.')
        raise
    record={'published_utc':stamp,'backup':backup,'database_migration':migration_result,'published_files':{p:sha(v) for p,v in replacements.items()},'new_assets':sorted(uploads),'manifest':manifest}
    (OUT/'production-deployment.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
    write(backup+'/deployment-result.json',json.dumps(record,indent=2).encode(),0o600)
    print('Published and verified homework release. Rollback files:',backup)
    sftp.close()


if __name__ == '__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('--inspect',action='store_true')
    parser.add_argument('--publish',action='store_true')
    args=parser.parse_args()
    ssh=connect()
    try:
        if args.inspect: inspect(ssh)
        else: deploy(ssh,args.publish)
    finally: ssh.close()
