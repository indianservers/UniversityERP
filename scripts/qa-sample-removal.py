"""Browser-removal fixture and verification, restricted to the isolated sample QA school."""
import importlib.util,json,os,sys,secrets,hashlib
from pathlib import Path
from collections import Counter
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'artifacts/sample-removal-qa';OUT.mkdir(exist_ok=True)
spec=importlib.util.spec_from_file_location('removal_qa',ROOT/'scripts/qa-ten-schools.py');qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa);config=qa.configure();os.environ['ERP_COMPANY_STORE']='sqlite'
import database
from sample_data_pack import build_pack
from sample_data_cleanup import prepare_cleanup,encoded,identity,key_values,predicate,quoted

def connect():
    registry=json.loads((ROOT/'artifacts/sample-data-tenants.json').read_text());tenant=registry['tenants'][0]
    expected=json.loads((ROOT/'artifacts/sample-post-import-qa.json').read_text())['database']
    assert tenant['settings']['test_only'] and tenant['database_name']==expected and expected.startswith('qa_sample_')
    assert config['host'] in ('localhost','127.0.0.1')
    return database.mysql.connector.connect(**{k:config[k] for k in ('host','port','user','password')},database=expected)

def insert(cur,table,data):
    cur.execute(f'SHOW COLUMNS FROM {quoted(table)}');columns=cur.fetchall();mapping={c['Field'].lower():c['Field'] for c in columns};data={mapping[k.lower()]:v for k,v in data.items()};pks=[c for c in columns if c['Key']=='PRI'];assert len(pks)==1;pk=pks[0]['Field']
    if pk not in data and 'auto_increment' not in pks[0]['Extra']:
        cur.execute(f'SELECT COALESCE(MAX({quoted(pk)}),0)+1 AS n FROM {quoted(table)}');data[pk]=cur.fetchone()['n']
    names=list(data);cur.execute(f'INSERT INTO {quoted(table)} ('+','.join(quoted(n) for n in names)+') VALUES ('+','.join(['%s']*len(names))+')',tuple(data[n] for n in names));record_id=data.get(pk,cur.lastrowid)
    cur.execute(f'SELECT * FROM {quoted(table)} WHERE {quoted(pk)}=%s',(record_id,));row=cur.fetchone()
    return {'table':table,'pk':pk,'id':record_id,'snapshot':encoded(row)}

def stored():return json.loads((OUT/'before.json').read_text())

def composite():
    saved=stored()
    if saved.get('composite_test'):print('Composite fixture already prepared');return
    conn=connect();cur=conn.cursor(dictionary=True)
    try:
        cur.execute('CREATE TABLE IF NOT EXISTS qa_sample_related (stud_id VARCHAR(45),kind VARCHAR(30),notes TEXT,PRIMARY KEY(stud_id,kind)) ENGINE=InnoDB')
        sample=next(r for r in saved['plan'] if r['table'].lower()=='studfulldetails')['id']
        cur.execute('INSERT INTO qa_sample_related VALUES(%s,%s,%s)',(sample,'activity','Sample-only linked metadata'))
        cur.execute('INSERT INTO qa_sample_related VALUES(%s,%s,%s)',(saved['real_student'],'preserved','Preserved linked metadata'))
        cur.execute('SELECT * FROM qa_sample_related WHERE stud_id=%s',(saved['real_student'],));row=cur.fetchone()
        saved['sentinels'].append({'table':'qa_sample_related','key':{'stud_id':saved['real_student'],'kind':'preserved'},'snapshot':encoded(row)})
        conn.commit();saved['composite_test']=True;(OUT/'before.json').write_text(json.dumps(saved,indent=2));print('Added sample and non-sample composite-key metadata')
    finally:conn.close()

def reuse_key():
    saved=stored()
    if saved.get('reused_key_test'):print('Reused-key fixture already prepared');return
    conn=connect();cur=conn.cursor(dictionary=True)
    try:
        target=next(r for r in saved['plan'] if r['table'].lower()=='primarydata_courses')
        cur.execute('DELETE FROM primarydata_courses WHERE ID=%s',(target['id'],))
        cur.execute('INSERT INTO primarydata_courses(ID,Course,`Show`) VALUES(%s,%s,1)',(target['id'],saved['real_prefix']+' Reused Class'))
        cur.execute('SELECT * FROM primarydata_courses WHERE ID=%s',(target['id'],));saved['sentinels'].append({'table':'primarydata_courses','pk':'ID','id':target['id'],'snapshot':encoded(cur.fetchone())})
        saved['sentinels'].append(insert(cur,'primarydata_sections',{'Course':saved['real_prefix']+' Reused Class','Section':'A'}))
        conn.commit();saved['reused_key_test']=True;(OUT/'before.json').write_text(json.dumps(saved,indent=2));print('Replaced a deleted sample class key with a non-sample class and section')
    finally:conn.close()

def prepare():
    if (OUT/'before.json').exists():print('Removal fixture already prepared');return
    conn=connect();cur=conn.cursor(dictionary=True)
    try:
        cur.execute('SELECT * FROM school_sample_data WHERE id=1');state=cur.fetchone();assert state['state']=='imported';manifest=json.loads(state['manifest'])
        prefix='KEEP-'+secrets.token_hex(3).upper();keys={};sentinels=[]
        for record in build_pack(prefix):
            data={}
            for k,v in record['data'].items():
                if isinstance(v,dict):v=keys[v['$ref']]
                elif isinstance(v,str):v=v.replace('SAMPLE DATA','PRESERVED QA').replace('SAMPLE ONLY','PRESERVED QA').replace('Sample','Preserved').replace('sample','preserved')
                data[k]=v
            saved=insert(cur,record['table'],data);sentinels.append(saved)
            if record.get('key'):keys[record['key']]=saved['id']
        real_title=next(r for r in sentinels if r['table']=='library_v2_titles')
        cur.execute('UPDATE library_v2_titles SET title=%s WHERE id=%s',('SAMPLE is a word in this real sentinel title - keep',real_title['id']))
        cur.execute('SELECT * FROM library_v2_titles WHERE id=%s',(real_title['id'],));real_title['snapshot']=encoded(cur.fetchone())
        # New activity after import must belong to the sample closure.
        sample_item=next(r for r in manifest if r['table'].lower()=='inventory_items')
        insert(cur,'inventory_movements',{'item_id':sample_item['id'],'movement_date':'2026-11-07','kind':'opening','quantity':2,'reason':'Cleanup QA sample-only movement'})
        sample_event=next(r for r in manifest if r['table'].lower()=='school_event_planner')
        insert(cur,'school_event_tasks',{'event_id':sample_event['id'],'task_title':'Cleanup QA sample-only task'})
        sample_student=next(r for r in manifest if r['table'].lower()=='studfulldetails')
        cur.execute('UPDATE studfulldetails SET Stud_Name=%s WHERE Stud_ID=%s',('Edited demonstration student',sample_student['id']))
        conn.commit()
        plan=prepare_cleanup(cur,manifest,state['batch']);conn.rollback()
        real=next(r for r in sentinels if r['table']=='studfulldetails')
        payload={'database':conn.database,'batch':state['batch'],'real_prefix':prefix,'sentinels':sentinels,'plan':plan,'real_student':real['id'],'real_student_course':json.loads(real['snapshot'])['Course'],'sample_course':json.loads(sample_student['snapshot'])['Course']}
        (OUT/'before.json').write_text(json.dumps(payload,indent=2));print(json.dumps({'sample_records':len(plan),'sample_related':sum(r.get('derived',False) for r in plan),'real_sentinels':len(sentinels),'real_student':real['id'],'real_prefix':prefix,'tables':dict(Counter(r['table'] for r in plan))}))
    finally:conn.close()

def conflict(enabled):
    saved=stored();conn=connect();cur=conn.cursor(dictionary=True)
    try:
        cur.execute('SELECT Stud_ID,Course FROM studfulldetails WHERE Stud_ID=%s',(saved['real_student'],));row=cur.fetchone();assert row and row['Course'] in (saved['sample_course'],saved['real_student_course'])
        cur.execute('UPDATE studfulldetails SET Course=%s WHERE Stud_ID=%s',(saved['sample_course'] if enabled else saved['real_student_course'],saved['real_student']));conn.commit()
        print('Synthetic real-to-sample link '+('enabled' if enabled else 'resolved'))
    finally:conn.close()

def verify():
    saved=stored();conn=connect();cur=conn.cursor(dictionary=True);checks=[]
    try:
        cur.execute('SELECT * FROM school_sample_data WHERE id=1');state=cur.fetchone();assert state['state']=='removed';checks.append('Browser removed the active sample batch')
        missing=changed=0
        for r in saved['sentinels']:
            where,params=predicate(key_values(r));cur.execute(f'SELECT * FROM {quoted(r["table"])} WHERE {where}',params);current=cur.fetchone()
            missing+=current is None;changed+=bool(current and encoded(current)!=r['snapshot'])
        assert not missing and not changed,(missing,changed);checks.append(f"All {len(saved['sentinels'])} non-sample business records preserved byte-for-byte")
        archive=json.loads(state['manifest']);left=[]
        for r in archive:
            where,params=predicate(key_values(r));cur.execute(f'SELECT COUNT(*) AS n FROM {quoted(r["table"])} WHERE {where}',params)
            if cur.fetchone()['n']:left.append(r['table'])
        assert not left,left;checks.append(f'All {len(archive)} archived root/dependent keys absent from live tables')
        cur.execute('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND DATA_TYPE IN (\'char\',\'varchar\',\'text\',\'mediumtext\',\'longtext\',\'json\')');columns={}
        for r in cur.fetchall():columns.setdefault(r['TABLE_NAME'],[]).append(r['COLUMN_NAME'])
        leftovers=[]
        for table,fields in columns.items():
            if table.lower()=='school_sample_data':continue
            cur.execute(f'SELECT COUNT(*) AS n FROM {quoted(table)} WHERE '+' OR '.join(f'CAST({quoted(f)} AS CHAR) LIKE %s' for f in fields),tuple('%'+saved['batch']+'%' for _ in fields))
            if cur.fetchone()['n']:leftovers.append(table)
        assert not leftovers,leftovers;checks.append('No batch marker remains in any operational text or JSON column')
        cur.execute("SELECT Stud_ID FROM studfulldetails WHERE Stud_ID='REAL-QA-STUDENT'");assert cur.fetchone();checks.append('Pre-existing non-sample student retained')
        cur.execute('SELECT COUNT(*) AS n FROM certificate_templates');assert cur.fetchone()['n']>=12;checks.append('Built-in certificate templates retained')
        output={'passed':True,'checks':checks,'removed_records':len(archive),'real_sentinels':len(saved['sentinels']),'operational_tables_scanned':len(columns)-1,'sample_tables':len(set(r['table'] for r in archive)),'database':conn.database,'batch':saved['batch']}
        (OUT/'results.json').write_text(json.dumps(output,indent=2));print(json.dumps(output))
    finally:conn.close()

def verify_blocked():
    saved=stored();conn=connect();cur=conn.cursor(dictionary=True)
    try:
        cur.execute('SELECT state FROM school_sample_data WHERE id=1');assert cur.fetchone()['state']=='imported'
        for r in saved['sentinels']:
            where,params=predicate(key_values(r));cur.execute(f'SELECT * FROM {quoted(r["table"])} WHERE {where}',params);row=cur.fetchone();expected=json.loads(r['snapshot'])
            if r['table']=='studfulldetails' and r['id']==saved['real_student']:expected['Course']=saved['sample_course']
            assert row and encoded(row)==encoded(expected),r['table']
        for r in saved['plan']:
            where,params=predicate(key_values(r));cur.execute(f'SELECT 1 FROM {quoted(r["table"])} WHERE {where}',params);assert cur.fetchone(),r['table']
        result={'passed':True,'non_sample_records_unchanged':len(saved['sentinels']),'existing_record_keys_retained':len(saved['plan'])}
        (OUT/'blocked.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
    finally:conn.close()

def verify_restored():
    saved=stored();conn=connect();cur=conn.cursor(dictionary=True)
    try:
        cur.execute('SELECT * FROM school_sample_data WHERE id=1');state=cur.fetchone();assert state['state']=='imported';archive=json.loads(state['manifest'])
        for r in archive+saved['sentinels']:
            where,params=predicate(key_values(r));cur.execute(f'SELECT * FROM {quoted(r["table"])} WHERE {where}',params);row=cur.fetchone();assert row and encoded(row)==r['snapshot'],r['table']
        result={'passed':True,'restored_records':len(archive),'non_sample_records_unchanged':len(saved['sentinels']),'composite_keys_restored':True,'reused_real_class_preserved':True}
        (OUT/'restored.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
    finally:conn.close()

def verify_api():
    import httpx
    saved=stored();password=json.loads((qa.STATE/'manifest.json').read_text())['password']
    client=httpx.Client(base_url='http://127.0.0.1:8048/api',headers={'Host':'samples-qa.localhost'},timeout=30)
    client.post('/auth/login',json={'username':'qa_admin','password':password}).raise_for_status();checks=[]
    endpoints={
        'students':'/studentDetailedView/filters','admissions':'/admissions-pipeline/leads',
        'attendance':'/student-attendance/meta','exams':'/exams/courses',
        'fees':'/feepayment/students?course='+saved['real_student_course']+'&section=A',
        'transport':'/transport/routes','library':'/library/titles','staff':'/faculty-hrm/manage/list',
        'parents':'/parent/admin/parents','hostel':'/hostel-management/students',
        'inventory':'/inventory/bootstrap','communications':'/admin/templates/messages',
        'events':'/event-planner/events','visitors':'/visitor-management/visitors','documents':'/student-certificates',
        'library_loans':'/library/loans','library_audit':'/library/audit','hostel_audit':'/hostel-management/audit',
    }
    for module,url in endpoints.items():
        response=client.get(url);assert response.status_code==200,(module,response.status_code,response.text[:120]);assert saved['batch'] not in response.text,module;checks.append(module)
    status=client.get('/sample-data').json();assert status['records']==0 and status['counts']=={}
    profile=client.get('/studentDetailedView/profile/'+saved['batch']+'-S001');assert profile.status_code==404 or (profile.status_code==200 and profile.json().get('status')=='error' and not profile.json().get('data'))
    assert client.get('/wellbeing/health/'+saved['batch']+'-S001'+'/notes').status_code==404
    assert client.post('/sample-data/remove',json={'confirmation':'REMOVE SAMPLE DATA'}).json()['removed']==0
    result={'passed':True,'module_feeds_checked':checks,'removed_student_is_not_found':True,'removed_notes_return_404':True,'repeat_removal_is_noop':True,'live_sample_count':0}
    (OUT/'api-results.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))

if __name__=='__main__':
    action=sys.argv[1]
    {'prepare':prepare,'reuse':reuse_key,'composite':composite,'conflict-on':lambda:conflict(True),'conflict-off':lambda:conflict(False),'verify':verify,'verify-blocked':verify_blocked,'verify-restored':verify_restored,'api-verify':verify_api}[action]()
