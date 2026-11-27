"""Guard live vault tests; writes are limited to this run in the local synthetic tenant."""
import hashlib,json,re,runpy,sys,uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT/'scripts/serve-inventory-cash-qa.py'),run_name='vault_live_setup')
from request_context import set_request_context,clear_request_context
import database
from FacultyHRMRouter import ensure_faculty_hrm_tables,_delete_faculty_related_rows
from drive_document_migration import ensure_drive_document_tables
from drive_documents.policy import scope_key
from security import hash_password
manifest=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
school=manifest['schools'][0]
assert school['tenant_id'].startswith('qa_') and school['tenant']['settings']['test_only']
assert school['tenant']['db_host'] in {'127.0.0.1','localhost'}
set_request_context(tenant_id=school['tenant_id'])
mode,tag=sys.argv[1:3]
assert re.fullmatch(r'QA-VAULT-\d{13}',tag)
folder=ROOT/'artifacts/faculty-vault/live';folder.mkdir(parents=True,exist_ok=True)
statefile=folder/(tag+'-guard.json')
def migrate():
    clear_request_context()
    try:
        with database.schema_maintenance():
            maintenance=database.get_provisioning_connection(school['tenant']['database_name'],host=school['tenant']['db_host'],port=int(school['tenant'].get('db_port',3306)))
            assert maintenance
            try:
                ensure_faculty_hrm_tables(maintenance);ensure_drive_document_tables(maintenance)
            finally:maintenance.close()
    finally:set_request_context(tenant_id=school['tenant_id'])
if mode=='migrate':
    migrate();print('Applied additive vault migration through the local QA maintenance connection.');sys.exit(0)
conn=database.get_db_connection();assert conn
c=conn.cursor(dictionary=True)
tables={'faculty_document_vault':['id'],'faculty_document_versions':['id'],'drive_document_records':['id'],'drive_document_versions':['document_id','version'],'drive_document_connections':['scope'],'faculty_document_policy':['id']}
def snapshot(table,keys,columns=None):
    c.execute('SELECT COLUMN_NAME,DATA_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=%s ORDER BY ORDINAL_POSITION',(table,))
    schema=c.fetchall()
    if not schema:return {'columns':[],'rows':{}}
    selected=columns or [r['COLUMN_NAME'] for r in schema]
    binary={r['COLUMN_NAME'] for r in schema if r['DATA_TYPE'] in {'blob','longblob','mediumblob','tinyblob','binary','varbinary'}}
    expressions=[f'SHA2(`{name}`,256) AS `{name}`' if name in binary else f'`{name}`' for name in selected]
    c.execute('SELECT '+','.join(expressions)+f' FROM `{table}`')
    rows={json.dumps([row[k] for k in keys],default=str):hashlib.sha256(json.dumps(row,sort_keys=True,default=str).encode()).hexdigest() for row in c.fetchall()}
    return {'columns':selected,'rows':rows}
def external_snapshots(prior=None):
    global c
    local_cursor=c
    config=database.refresh_db_config()
    assert config['host'] in {'127.0.0.1','localhost'}
    names=list(dict.fromkeys([config['database']]+[row['tenant']['database_name'] for row in manifest['schools'] if row['tenant_id']!=school['tenant_id']]))
    result={}
    server=database.mysql.connector.connect(**{key:config[key] for key in ('host','port','user','password')})
    try:
        for name in names:
            assert re.fullmatch(r'[A-Za-z0-9_]+',name)
            cursor=server.cursor(dictionary=True)
            cursor.execute('SELECT SCHEMA_NAME FROM information_schema.schemata WHERE SCHEMA_NAME=%s',(name,))
            if not cursor.fetchone():cursor.close();continue
            cursor.execute('USE `'+name+'`');c=cursor
            result[name]={table:snapshot(table,keys,(prior or {}).get(name,{}).get(table,{}).get('columns')) for table,keys in tables.items() if table in {'faculty_document_vault','faculty_document_versions','drive_document_records','drive_document_versions'}}
            cursor.close()
    finally:c=local_cursor;server.close()
    return result

def compare(state,exact=False):
    if not exact and state.get('canary'):
        current=snapshot('faculty_document_vault',['id'],state['canary']['columns'])
        assert all(current['rows'].get(k)==v for k,v in state['canary']['rows'].items()),'Protected test canary was changed'
    if state.get('external_baseline'):
        current_external=external_snapshots(state['external_baseline'])
        for name,saved in state['external_baseline'].items():
            for table,prior in saved.items():
                assert all(current_external[name][table]['rows'].get(key)==value for key,value in prior['rows'].items()),f'Existing documents changed in {name}.{table}'
    for table,prior in state['baseline'].items():
        current=snapshot(table,tables[table],prior['columns'])
        assert all(current['rows'].get(k)==v for k,v in prior['rows'].items()),f'Existing records changed in {table}'
        if exact:assert current['rows']==prior['rows'],f'Test rows remain in {table}'
try:
    if mode=='begin':
        assert not statefile.exists()
        c.execute('SELECT Facultyid FROM faculty WHERE Facultyid IN (%s,%s)',(tag,tag+'-B'));assert not c.fetchall()
        baseline={table:snapshot(table,keys) for table,keys in tables.items()}
        migrate()
        users={role:(tag+'-'+role).lower() for role in ['admin','faculty','cashier']}
        scope=scope_key(school['tenant_id'],school['tenant_id'])
        state={'tag':tag,'tenant':school['tenant_id'],'faculty':[tag,tag+'-B'],'users':users,'scope':scope,'drive_ids':[uuid.uuid4().hex,uuid.uuid4().hex],'baseline':baseline,'external_baseline':external_snapshots()}
        # Persist the guard before inserting any tagged records.
        statefile.write_text(json.dumps(state,indent=2))
        for role,username in users.items():
            c.execute('SELECT username FROM ERP_Users WHERE username=%s',(username,));assert not c.fetchone()
            c.execute('INSERT INTO ERP_Users(username,password,role) VALUES(%s,%s,%s)',(username,hash_password(manifest['password']),role))
        conn.commit()
        print(json.dumps({'guarded':True,'tag':tag,'tenant':school['tenant_id'],'baseline_counts':{t:len(v['rows']) for t,v in baseline.items()},'protected_external_documents':sum(len(table['rows']) for db in state['external_baseline'].values() for table in db.values())}))
    else:
        state=json.loads(statefile.read_text());assert state['tag']==tag and state['tenant']==school['tenant_id']
        if mode=='seal-canary':
            snap=snapshot('faculty_document_vault',['id'])
            c.execute('SELECT id FROM faculty_document_vault WHERE FacultyID=%s',(tag+'-B',));ids={json.dumps([row['id']]) for row in c.fetchall()};assert len(ids)==1
            state['canary']={'columns':snap['columns'],'rows':{k:v for k,v in snap['rows'].items() if k in ids}};statefile.write_text(json.dumps(state,indent=2));print('Sealed a disposable canary: its bytes and metadata must remain unchanged throughout the run.')
        elif mode=='seed-drive':
            for docid,fid in zip(state['drive_ids'],state['faculty']):
                c.execute('SELECT Facultyid FROM faculty WHERE Facultyid=%s',(fid,));assert c.fetchone()
                c.execute('INSERT INTO drive_document_records(id,scope,logical_key,category,classification,record_type,record_id,current_version,created_by,source_ref) VALUES(%s,%s,%s,%s,%s,%s,%s,1,%s,%s)',(docid,state['scope'],hashlib.sha256(docid.encode()).hexdigest(),'employment','employment','staff',fid,state['users']['admin'],tag))
                c.execute('INSERT INTO drive_document_versions(document_id,version,drive_file_id,filename,mime_type,size_bytes,sha256,md5,status,uploaded_by) VALUES(%s,1,%s,%s,%s,8,%s,%s,%s,%s)',(docid,'qa-no-google-content-'+docid,tag+'.pdf','application/pdf','0'*64,'0'*32,'ready',state['users']['admin']))
            c.execute('INSERT INTO drive_document_identities(scope,username,staff_id) VALUES(%s,%s,%s)',(state['scope'],state['users']['faculty'],tag))
            conn.commit();print('Seeded tagged private metadata only; no Google files or existing records changed.')
        elif mode=='verify':
            compare(state)
            c.execute('SELECT id,Title,VerificationStatus,FileName,SHA2(ActualFile,256) AS sha,HistoryJSON FROM faculty_document_vault WHERE FacultyID=%s',(tag,))
            rows=c.fetchall();c.execute('SELECT v.id,v.DocumentID,SHA2(v.ActualFile,256) AS sha FROM faculty_document_versions v JOIN faculty_document_vault d ON d.id=v.DocumentID WHERE d.FacultyID=%s',(tag,))
            versions=c.fetchall();print(json.dumps({'existing_documents_unchanged':True,'test_documents':rows,'test_versions':versions},default=str))
        elif mode=='cleanup':
            compare(state)
            # Remove only rows with both this run's recorded identity and ownership.
            for docid in state['drive_ids']:
                c.execute('SELECT source_ref FROM drive_document_records WHERE id=%s',(docid,));row=c.fetchone();assert not row or row['source_ref']==tag
                for table in ('drive_document_audit','drive_document_grants','drive_document_releases','drive_document_operations','drive_document_versions'):
                    c.execute(f'DELETE FROM `{table}` WHERE document_id=%s',(docid,))
                c.execute('DELETE FROM drive_document_records WHERE id=%s AND source_ref=%s',(docid,tag))
            for fid in state['faculty']:
                c.execute('DELETE v FROM faculty_document_versions v JOIN faculty_document_vault d ON d.id=v.DocumentID WHERE d.FacultyID=%s',(fid,))
                # A previous test deletion may have retained an original version.
                c.execute('DELETE FROM faculty_document_versions WHERE ReplacedBy=%s',(state['users']['admin'],))
                c.execute('SELECT Faculty_Name FROM faculty WHERE Facultyid=%s',(fid,));row=c.fetchone()
                if row:
                    assert row['Faculty_Name']=='Vault '+tag
                    _delete_faculty_related_rows(c,fid)
            for username in state['users'].values():
                c.execute('DELETE FROM drive_document_identities WHERE scope=%s AND username=%s',(state['scope'],username))
                c.execute('DELETE FROM drive_document_audit WHERE scope=%s AND actor=%s',(state['scope'],username))
                c.execute('DELETE FROM ERP_Sessions WHERE username=%s',(username,))
                c.execute('DELETE FROM ERP_Users WHERE username=%s',(username,))
            conn.commit();compare(state,exact=True)
            state['cleaned']=True;statefile.write_text(json.dumps(state,indent=2));print('PASS: tagged test rows removed; all baseline document metadata and content hashes unchanged.')
        else:raise ValueError(mode)
finally:conn.close()
