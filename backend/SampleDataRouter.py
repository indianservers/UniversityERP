"""Explicit, tenant-local sample imports for company-approved new signups."""
import json
import secrets
from contextlib import contextmanager
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
import database
from AuthRouter import require_roles
from request_context import get_tenant_id
from tenant_config import get_tenant_by_id
from sample_data_pack import VERSION, MODULES, build_pack
from sample_data_cleanup import prepare_cleanup,delete_record,key_values,predicate,restore_cell

router=APIRouter(prefix='/api/sample-data',tags=['Optional sample data'])
DDL="""CREATE TABLE IF NOT EXISTS school_sample_data (
 id INT PRIMARY KEY, state VARCHAR(20) NOT NULL DEFAULT 'offered',
 batch VARCHAR(40) NOT NULL DEFAULT '', version VARCHAR(40) NOT NULL DEFAULT '',
 manifest LONGTEXT, actor VARCHAR(180) NOT NULL DEFAULT '',
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"""

def ensure_sample_data_tables(conn):
    cur=conn.cursor()
    try:
        cur.execute(DDL);cur.execute('INSERT IGNORE INTO school_sample_data(id) VALUES(1)');conn.commit()
    finally:cur.close()

def eligible_tenant():
    tenant=get_tenant_by_id(get_tenant_id())
    if not tenant or not tenant.is_active or tenant.settings.get('sample_data_eligible') is not True:
        raise HTTPException(403,'Sample data is available only after company approval and administrator activation for a new signup.')
    return tenant

def encode(value):
    return json.dumps(value,default=lambda x:x.hex() if isinstance(x,(bytes,bytearray)) else str(x),sort_keys=True,separators=(',',':'))

@contextmanager
def session(*, invalidate_setup=False):
    conn=database.get_db_connection()
    if not conn:raise HTTPException(503,'Database unavailable')
    try:
        cur=conn.cursor(dictionary=True)
        cur.execute('SELECT * FROM school_sample_data WHERE id=1 FOR UPDATE');state=cur.fetchone()
        if not state:raise HTTPException(409,'Sample data migration is required.')
        yield conn,cur,state
        conn.commit()
        if invalidate_setup:
            database.clear_setup_cache(f'tenant:{get_tenant_id()}')
    except Exception as error:
        conn.rollback()
        if getattr(error,'errno',None)==1146:raise HTTPException(409,'Install the optional sample data migration and current module schema first.') from error
        if getattr(error,'errno',None) in (1451,1452,1062):raise HTTPException(409,'Sample data conflicts with records now in use. No changes were saved.') from error
        if getattr(error,'errno',None) in (1205,1213):raise HTTPException(409,'Sample data is busy with another update. No changes were saved; please retry.') from error
        raise
    finally:conn.close()

def enabled_modules(tenant):
    modules=set(tenant.enabled_modules or MODULES)
    # Student identity/setup is a dependency, not another student register.
    return modules|{'students'}

@router.get('')
def status(user=Depends(require_roles('admin'))):
    try:tenant=eligible_tenant()
    except HTTPException as error:
        if error.status_code==403:return {'eligible':False}
        raise
    with session() as (_,cur,state):
        manifest=json.loads(state['manifest'] or '[]'); counts={}
        for row in manifest:counts[row['module']]=counts.get(row['module'],0)+1
        preview=build_pack('SAMPLE-PREVIEW',enabled_modules(tenant))
        available={}
        for row in preview:available[row['module']]=available.get(row['module'],0)+1
        return {'eligible':True,'state':state['state'],'version':VERSION,'records':len(manifest) if state['state']=='imported' else 0,'counts':counts if state['state']=='imported' else {} if state['state']=='removed' else available,'recoverable_records':len(manifest) if state['state']=='removed' else 0,'preview_records':len(preview),'batch':state['batch']}

class Confirmation(BaseModel):
    confirmation:str=Field(max_length=40)

def table_metadata(cur):
    cur.execute('SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()')
    tables={r['TABLE_NAME'].lower():(r['TABLE_NAME'],r['ENGINE']) for r in cur.fetchall()}
    return tables

def schema(cur,table):
    cur.execute(f'SHOW COLUMNS FROM `{table}`');return cur.fetchall()

def check_limits(cur,tenant,rows):
    for module,table in [('students','studfulldetails'),('staff','faculty')]:
        limit=tenant.settings.get('limits',{}).get(module)
        if limit:
            cur.execute(f'SELECT COUNT(*) AS total FROM `{table}`')
            if cur.fetchone()['total']+sum(r['table'].lower()==table for r in rows)>int(limit):raise HTTPException(409,f'The sample pack exceeds the approved {module} limit. Ask the company to review the limit.')

@router.post('/import')
def import_samples(payload:Confirmation,user=Depends(require_roles('admin'))):
    tenant=eligible_tenant()
    if payload.confirmation!='IMPORT':raise HTTPException(400,'Type IMPORT to request sample data.')
    with session(invalidate_setup=True) as (_,cur,state):
        if state['state']=='imported':return {'message':'Sample data already imported','batch':state['batch'],'records':len(json.loads(state['manifest']))}
        if state['state']=='removed':raise HTTPException(409,'Restore the removed sample batch instead of importing duplicate samples.')
        cur.execute('SELECT AcademicYear FROM academicyear LIMIT 1');current_year=cur.fetchone()
        prefix='SAMPLE-'+secrets.token_hex(3).upper();pack=build_pack(prefix,enabled_modules(tenant),academic_year=current_year['AcademicYear'] if current_year else None);tables=table_metadata(cur)
        schemas={}
        for row in pack:
            name=row['table'];actual,engine=tables.get(name,('',None))
            if not actual or engine!='InnoDB':raise HTTPException(409,f'Install the current transactional schema for {name} before importing samples.')
            if name not in schemas:schemas[name]=(actual,schema(cur,actual))
            fields={c['Field'].lower() for c in schemas[name][1]}
            missing=set(k.lower() for k in row['data'])-fields
            if missing:raise HTTPException(409,f'Update {name} schema before importing sample data.')
        # Respect the company-approved student/staff limits, including existing records.
        check_limits(cur,tenant,pack)
        manifest=[];keys={}
        for row in pack:
            table,columns=schemas[row['table']];mapping={c['Field'].lower():c['Field'] for c in columns};data={mapping[k.lower()]:(keys[v['$ref']] if isinstance(v,dict) else v) for k,v in row['data'].items()}
            primary=[c for c in columns if c['Key']=='PRI']
            if len(primary)!=1:raise HTTPException(409,f'{table} requires a single record key for safe sample cleanup.')
            pk=primary[0]['Field']
            if pk not in data and 'auto_increment' not in primary[0]['Extra']:
                cur.execute(f'SELECT COALESCE(MAX(`{pk}`),0)+1 AS next_id FROM `{table}`');data[pk]=cur.fetchone()['next_id']
            names=list(data);cur.execute(f'INSERT INTO `{table}` ('+','.join(f'`{n}`' for n in names)+') VALUES ('+','.join(['%s']*len(names))+')',tuple(data[n] for n in names))
            record_id=data.get(pk,cur.lastrowid)
            if row.get('key'):keys[row['key']]=record_id
            cur.execute(f'SELECT * FROM `{table}` WHERE `{pk}`=%s',(record_id,));saved=cur.fetchone()
            manifest.append({'module':row['module'],'table':table,'pk':pk,'id':record_id,'snapshot':encode(saved)})
        cur.execute("UPDATE school_sample_data SET state='imported',batch=%s,version=%s,manifest=%s,actor=%s WHERE id=1",(prefix,VERSION,encode(manifest),user.get('username','admin')))
        return {'message':'Sample data imported. These are fictional records.','batch':prefix,'records':len(manifest)}

@router.post('/dismiss')
def dismiss(user=Depends(require_roles('admin'))):
    eligible_tenant()
    with session() as (_,cur,state):
        if state['state'] in ('offered','dismissed'):cur.execute("UPDATE school_sample_data SET state='dismissed' WHERE id=1")
    return {'message':'No sample data imported. You can import it later from Settings.'}

@router.post('/remove')
def remove_samples(payload:Confirmation,user=Depends(require_roles('admin'))):
    eligible_tenant()
    if payload.confirmation!='REMOVE SAMPLE DATA':raise HTTPException(400,'Type REMOVE SAMPLE DATA to remove the imported sample batch.')
    with session(invalidate_setup=True) as (_,cur,state):
        if state['state']!='imported':return {'message':'No active sample data to remove','removed':0}
        original=json.loads(state['manifest']);manifest=prepare_cleanup(cur,original,state['batch'])
        for row in reversed(manifest):delete_record(cur,row)
        cur.execute("UPDATE school_sample_data SET state='removed',manifest=%s,actor=%s WHERE id=1",(encode(manifest),user.get('username','admin')))
        return {'message':'Sample data and its sample-only activity removed from all modules. Your other records were retained.','removed':len(manifest),'related_removed':sum(r.get('derived',False) for r in manifest)}

@router.get('/removal-preview')
def removal_preview(user=Depends(require_roles('admin'))):
    eligible_tenant()
    with session() as (_,cur,state):
        if state['state']!='imported':return {'records':0,'related_records':0,'counts':{}}
        plan=prepare_cleanup(cur,json.loads(state['manifest']),state['batch']);counts={}
        for row in plan:counts[row['module']]=counts.get(row['module'],0)+1
        return {'records':len(plan),'related_records':sum(r.get('derived',False) for r in plan),'counts':counts}

@router.post('/restore')
def restore_samples(payload:Confirmation,user=Depends(require_roles('admin'))):
    tenant=eligible_tenant()
    if payload.confirmation!='RESTORE SAMPLE DATA':raise HTTPException(400,'Type RESTORE SAMPLE DATA to restore the removed batch.')
    with session(invalidate_setup=True) as (_,cur,state):
        if state['state']!='removed':raise HTTPException(409,'There is no removed sample batch to restore.')
        manifest=json.loads(state['manifest'])
        if {r['module'] for r in manifest}-enabled_modules(tenant):raise HTTPException(409,'Some sample modules are no longer approved for this school. Ask the company to review access before restoring.')
        check_limits(cur,tenant,manifest)
        for row in manifest:
            data=json.loads(row['snapshot']);columns=schema(cur,row['table'])
            for column in columns:
                field=column['Field']
                if field in data:data[field]=restore_cell(column,data[field])
            where,params=predicate(key_values(row));cur.execute(f"SELECT 1 FROM `{row['table']}` WHERE {where}",params)
            if cur.fetchone():raise HTTPException(409,'A record key is now in use. Restore stopped without overwriting records.')
            names=list(data);cur.execute(f"INSERT INTO `{row['table']}` ("+','.join(f'`{n}`' for n in names)+') VALUES ('+','.join(['%s']*len(names))+')',tuple(data[n] for n in names))
        cur.execute("UPDATE school_sample_data SET state='imported',actor=%s WHERE id=1",(user.get('username','admin'),))
        return {'message':'Removed sample data restored.','records':len(manifest)}
