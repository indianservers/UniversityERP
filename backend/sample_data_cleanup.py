"""Find the tenant-local closure of a tracked sample batch, without name-based deletion."""
import hashlib
import json
from fastapi import HTTPException

def encoded(value):
    return json.dumps(value,default=lambda x:x.hex() if isinstance(x,(bytes,bytearray)) else str(x),sort_keys=True,separators=(',',':'))

def quoted(name):return '`'+name.replace('`','``')+'`'

def key_values(record):return record.get('key') or {record['pk']:record['id']}

def identity(table,keys):return table.lower(),tuple(sorted((k.lower(),str(v)) for k,v in keys.items()))

def predicate(keys):return ' AND '.join(quoted(k)+'=%s' for k in keys),tuple(keys.values())

def restore_cell(column,value):
    kind=column['Type'].lower().split('(')[0]
    if isinstance(value,str) and kind=='bit':return int(value,16)
    if isinstance(value,str) and kind in ('blob','tinyblob','mediumblob','longblob','binary','varbinary'):return bytes.fromhex(value)
    return value

# These are independent identities/master resources. A newly entered real record
# must never become sample-owned merely because it points at a sample master.
PROTECTED={
 'studfulldetails','faculty','erp_users','parent_details','primarydata_courses',
 'coursedetails','primarydata_sections','academicyear','academicyears',
 'library_v2_titles','library_v2_racks','library_v2_copies','hostel_rooms',
 'inventory_items','inventory_goods_types','inventory_parties',
 'inventory_purchase_headers','inventory_sale_headers','cashbook_entries',
 'transport_routeno','transport_vehicledetails','transportdrivers',
 'admissions_pipeline_leads','school_event_planner','school_visitors','message_templates',
 'drive_document_records','faculty_document_vault',
}
ACTORS={'created_by','updated_by','issued_by','returned_by','recorded_by','actor','actor_id','user_id','assigned_to','owner_name'}
RESOURCE_FIELDS={
 'item_id':('inventory_items','id'),'goods_type_id':('inventory_goods_types','id'),
 'title_id':('library_v2_titles','id'),'rack_id':('library_v2_racks','id'),
 'copy_id':('library_v2_copies','id'),'active_copy_id':('library_v2_copies','id'),
 'lead_id':('admissions_pipeline_leads','id'),'event_id':('school_event_planner','id'),
 'marks_id':('exams_marks','id'),
 'purchase_id':('inventory_purchase_headers','id'),'sale_id':('inventory_sale_headers','id'),
}
IDENTITY_FIELDS={
 'stud_id':('studfulldetails','stud_id'),'student_id':('studfulldetails','stud_id'),
 'facultyid':('faculty','facultyid'),'faculty_id':('faculty','facultyid'),'staff_id':('faculty','facultyid'),
 'parent_username':('erp_users','username'),
}
CONTEXT_FIELDS={
 'course':('primarydata_courses','course'),'routeno':('transport_routeno','route'),
 'route':('transport_routeno','route'),'hostel_name':('hostel_rooms','hostel_name'),
}

def same_record(table,original,current):
    before={k.lower():v for k,v in original.items()};after={k.lower():v for k,v in current.items()}
    if before.get('created_at') is not None and str(before['created_at'])!=str(after.get('created_at')):return False
    fields=[k for k in IDENTITY_FIELDS if k in before]
    if table.lower() in ('erp_users','parent_details'):fields.append('username')
    if not fields:
        fields=[k for k in ('copy_id','item_id','event_id','lead_id','marks_id','course','section','routeno','route') if k in before]
    return all(str(before.get(k))==str(after.get(k)) for k in fields)

def payload_ownership(value,domains):
    found=mixed=False
    if isinstance(value,list):
        for item in value:
            yes,other=payload_ownership(item,domains);found|=yes;mixed|=other
    elif isinstance(value,dict):
        for key,item in value.items():
            target={**IDENTITY_FIELDS,**RESOURCE_FIELDS}.get(key.lower())
            if target and item is not None and str(item) not in ('','0'):
                if str(item) in domains.get(target,set()):found=True
                else:mixed=True
            elif isinstance(item,(dict,list)):
                yes,other=payload_ownership(item,domains);found|=yes;mixed|=other
    return found,mixed

class CleanupPlan:
    def __init__(self,cursor,manifest,batch):
        self.cursor=cursor;self.manifest=manifest;self.batch=batch
        cursor.execute('SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()')
        self.tables={r['TABLE_NAME'].lower():(r['TABLE_NAME'],r['ENGINE']) for r in cursor.fetchall()}
        cursor.execute('SELECT TABLE_NAME,COLUMN_NAME,COLUMN_KEY,DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION')
        self.columns={}
        for r in cursor.fetchall():self.columns.setdefault(r['TABLE_NAME'].lower(),[]).append(r)
        cursor.execute('SELECT TABLE_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA=DATABASE()')
        self.foreign=cursor.fetchall();self.records=[];self.owned={};self.domains={}
        current_rows=[]
        for r in manifest:
            keys=key_values(r);sql,params=predicate(keys)
            cursor.execute(f'SELECT * FROM {quoted(r["table"])} WHERE {sql} FOR UPDATE',params);current=cursor.fetchone()
            original=json.loads(r['snapshot'])
            if current and not same_record(r['table'],original,current):
                # A legacy MAX(id)+1 master can reuse a deleted sample's key.
                # Preserve the replacement and never adopt its numeric key.
                self.remember(r['table'],{k:v for k,v in original.items() if k not in keys})
                continue
            self.remember(r['table'],original)
            if current:current_rows.append((r,current))
        for r,current in current_rows:self.adopt(r['table'],current,r['module'],derived=r.get('derived',False),seeded=True)
        for r,current in current_rows:
            if r['table'].lower() not in PROTECTED:self.mixed(r['table'],current)

    def remember(self,table,data):
        table=table.lower()
        for column,value in data.items():
            if value is not None and str(value)!='':self.domains.setdefault((table,column.lower()),set()).add(str(value))
        if table=='exams_marks':
            lower={k.lower():v for k,v in data.items()}
            scope=hashlib.sha256(json.dumps([lower.get('course') or '',lower.get('section') or '',lower.get('academicyear') or '',lower.get('exam') or ''],ensure_ascii=False).encode()).hexdigest()
            self.domains.setdefault(('marks_workspace','scope'),set()).add(scope)

    def keys(self,table,data):
        primary=[r for r in self.columns[table.lower()] if r['COLUMN_KEY']=='PRI']
        if any(r['DATA_TYPE'] in ('binary','varbinary','blob') for r in primary):raise HTTPException(409,f'Binary-key records in {table} need explicit review before sample removal.')
        columns=[r['COLUMN_NAME'] for r in primary]
        if not columns:raise HTTPException(409,f'Cannot safely remove linked records in {table}: no primary key.')
        return {k:data[k] for k in columns}

    def adopt(self,table,data,module,derived=True,seeded=False):
        table=self.tables[table.lower()][0];keys=self.keys(table,data);key=identity(table,keys)
        if key in self.owned:return False
        if not seeded and table.lower() in PROTECTED:raise HTTPException(409,f'A non-sample record in {table} uses a sample resource. Reassign that link before removing samples; nothing was deleted.')
        if self.tables[table.lower()][1]!='InnoDB':raise HTTPException(409,f'Linked records in {table} need transactional storage before sample removal.')
        row={'module':module,'table':table,'key':keys,'snapshot':encoded(data),'derived':derived}
        if len(keys)==1:row.update(pk=next(iter(keys)),id=next(iter(keys.values())))
        self.records.append(row);self.owned[key]=row;self.remember(table,data)
        return True

    def references(self,table):
        table=table.lower();fields={r['COLUMN_NAME'].lower():r['COLUMN_NAME'] for r in self.columns[table]};refs={}
        for column,target in {**IDENTITY_FIELDS,**RESOURCE_FIELDS,**CONTEXT_FIELDS}.items():
            if column in fields:refs[fields[column]]=(target,column in CONTEXT_FIELDS)
        if 'username' in fields and (table.startswith(('parent_','erp_')) or table=='parent_details'):
            refs[fields['username']]=(('erp_users','username'),False)
        for fk in self.foreign:
            if fk['TABLE_NAME'].lower()==table and fk['COLUMN_NAME'].lower() not in ACTORS:
                refs[fk['COLUMN_NAME']]=((fk['REFERENCED_TABLE_NAME'].lower(),fk['REFERENCED_COLUMN_NAME'].lower()),False)
        if table in ('marks_workspace','marks_entry_history') and 'scope' in fields:refs[fields['scope']]=(('marks_workspace','scope'),False)
        return refs

    def mixed(self,table,data):
        # Context (such as a class name) may be real while the student is sample.
        # Strong identity/resource references, including undeclared legacy ones,
        # must all belong to the batch before a new dependent row can be removed.
        for column,(target,context) in self.references(table).items():
            value=data.get(column)
            if context or value is None or str(value) in ('','0'):continue
            if str(value) not in self.domains.get(target,set()):
                raise HTTPException(409,f'A linked record in {table} also uses non-sample data. Resolve that link first; nothing was deleted.')

    def select(self,table,column,values):
        if not values:return []
        rows=[];values=list(values)
        for start in range(0,len(values),200):
            part=values[start:start+200]
            self.cursor.execute(f'SELECT * FROM {quoted(table)} WHERE {quoted(column)} IN ('+','.join(['%s']*len(part))+') FOR UPDATE',tuple(part));rows.extend(self.cursor.fetchall())
        return rows

    def module(self,table):
        name=table.lower()
        for r in self.manifest:
            if r['table'].lower()==name:return r['module']
        for prefix,module in [('library_','library'),('hostel_','hostel'),('marks_','exams'),('exams_','exams'),('inventory_','inventory'),('parent_','parents'),('fees_','fees'),('fee_','fees'),('faculty','staff'),('transport','transport'),('admissions_','admissions'),('school_event','campus'),('school_visitor','campus'),('student_certificate','documents'),('attendance_','attendance')]:
            if name.startswith(prefix):return module
        return 'students'

    def special_rows(self):
        cur=self.cursor
        # Draft/order line references and inventory audit IDs are legacy JSON /
        # polymorphic links, not SQL foreign keys. Never infer ownership by name.
        for name in ('inventory_drafts','inventory_orders'):
            if name not in self.tables:continue
            table=self.tables[name][0];cur.execute(f'SELECT * FROM {quoted(table)} FOR UPDATE')
            for row in cur.fetchall():
                try:payload=json.loads(row.get('payload') or '{}')
                except (ValueError,TypeError):continue
                found,mixed=payload_ownership(payload,self.domains)
                if found:
                    if mixed:raise HTTPException(409,f'A draft in {table} mixes sample and non-sample resources. Resolve that link first; nothing was deleted.')
                    self.mixed(table,row);self.adopt(table,row,'inventory')
        if 'operations_audit' in self.tables:
            table=self.tables['operations_audit'][0]
            targets={'item':'inventory_items','movement':'inventory_movements','draft':'inventory_drafts','order':'inventory_orders'}
            for module,target in targets.items():
                for row in self.select(table,'record_id',self.domains.get((target,'id'),set())):
                    if row.get('module')==module:self.adopt(table,row,'inventory')
        if 'library_v2_audit' in self.tables:
            table=self.tables['library_v2_audit'][0]
            actions=[(('issued','renewed','returned'),'library_v2_loans'),(('title_created','title_updated','title_deleted'),'library_v2_titles'),(('copy_created','copy_updated','copy_archived'),'library_v2_copies'),(('rack_created','rack_updated','rack_deleted'),'library_v2_racks')]
            for names,target in actions:
                values=self.domains.get((target,'id'),set())
                for row in self.select(table,'record_key',values):
                    if row['action'] in names:self.adopt(table,row,'library')
        if 'campus_operation_audit' in self.tables:
            table=self.tables['campus_operation_audit'][0]
            cur.execute(f"SELECT * FROM {quoted(table)} WHERE module='hostel' FOR UPDATE")
            for row in cur.fetchall():
                action=row['action'];key=str(row['record_key']);target=None;value=key
                if action=='profile_saved':target=('studfulldetails','stud_id')
                elif action=='attendance_saved':target=('hostel_attendance','id')
                elif action.startswith('outpass_'):target=('hostel_outpasses','id')
                elif action.startswith('visitor_'):target=('hostel_visitors','id')
                elif action.startswith('bed_'):target=('hostel_rooms','id');value=key.split('/')[0]
                elif action=='room_deleted':target=('hostel_rooms','id')
                elif action=='maintenance_status':target=('hostel_maintenance','id')
                elif action in ('closed','record_deleted') and '/' in key:
                    name,value=key.split('/',1);target=(name.lower(),'id')
                elif action=='room_saved':
                    try:
                        data=json.loads(row.get('details') or '{}')
                        if str(data.get('hostel_name','')) in self.domains.get(('hostel_rooms','hostel_name'),set()):self.adopt(table,row,'hostel')
                    except (ValueError,TypeError):pass
                if target and value in self.domains.get(target,set()):self.adopt(table,row,'hostel')

    def build(self):
        for _ in range(30):
            before=len(self.records)
            domains={k:set(v) for k,v in self.domains.items()}
            for name,(table,engine) in self.tables.items():
                if name=='school_sample_data' or engine is None:continue
                for column,(target,_) in self.references(name).items():
                    values=domains.get(target,set())
                    for row in self.select(table,column,values):
                        key=identity(table,self.keys(table,row))
                        if key in self.owned:continue
                        self.mixed(table,row);self.adopt(table,row,self.module(table))
            self.special_rows()
            if len(self.records)==before:break
        else:raise HTTPException(409,'Sample relationships are too deep to remove safely; nothing was deleted.')
        self.check_unclassified()
        return self.records

    def check_unclassified(self):
        # A marker is a final leak detector, never permission to delete a row.
        for name,(table,engine) in self.tables.items():
            if name=='school_sample_data' or engine is None:continue
            columns=[r['COLUMN_NAME'] for r in self.columns[name] if r['DATA_TYPE'] in ('char','varchar','text','mediumtext','longtext','json')]
            if not columns:continue
            sql=' OR '.join(f'CAST({quoted(c)} AS CHAR) LIKE %s' for c in columns)
            self.cursor.execute(f'SELECT * FROM {quoted(table)} WHERE {sql} FOR UPDATE',tuple('%'+self.batch+'%' for _ in columns))
            for row in self.cursor.fetchall():
                key=identity(table,self.keys(table,row))
                if key not in self.owned:raise HTTPException(409,f'An untracked reference to this sample batch remains in {table}. Review it before removal; nothing was deleted.')

def prepare_cleanup(cursor,manifest,batch):return CleanupPlan(cursor,manifest,batch).build()

def delete_record(cursor,row):
    where,params=predicate(key_values(row));cursor.execute(f'DELETE FROM {quoted(row["table"])} WHERE {where}',params)
