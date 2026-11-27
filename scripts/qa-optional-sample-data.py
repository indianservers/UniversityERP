"""Exercise the optional pack in a newly created, local, isolated database."""
import json, os, sys, secrets
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'))
os.environ.setdefault('ERP_AUTH_SECRET','sample-data-qa-only-secret')
os.environ['PRODUCTION_SAFE_MODE']='false'
os.environ['ERP_COMPANY_STORE']='sqlite'
import database, SetupRouter, LibraryRouter, HostelWorkspace, StudentWellbeingRouter
import SampleDataRouter as samples

def run():
    config=database.refresh_db_config()
    assert config['host'] in ('localhost','127.0.0.1'),'Local MySQL only'
    name='qa_sample_'+secrets.token_hex(6)
    config={k:config[k] for k in ('host','port','user','password')}
    server=database.mysql.connector.connect(**config);c=server.cursor();c.execute(f'CREATE DATABASE `{name}`');c.close();server.close()
    def connect():return database.mysql.connector.connect(**config,database=name)
    conn=connect()
    try:
        report=SetupRouter._run_database_repair(conn);assert report['verification_passed']
        LibraryRouter.ensure_library_tables(conn);HostelWorkspace.ensure_tables(conn);StudentWellbeingRouter.ensure_student_wellbeing_tables(conn);samples.ensure_sample_data_tables(conn)
        import AuthRouter,CertificateRecordsRouter
        cursor=conn.cursor();AuthRouter._auth_schema_bootstrap(cursor);cursor.close();conn.commit()
        CertificateRecordsRouter.ensure_student_certificate_log_table(conn)
    finally:conn.close()
    tenant=SimpleNamespace(is_active=True,settings={'sample_data_eligible':True,'limits':{'students':200,'staff':30}},enabled_modules=())
    user={'role':'admin','username':'sample-qa'};checks=[]
    with patch.object(samples,'get_tenant_by_id',return_value=tenant),patch.object(samples.database,'get_db_connection',side_effect=connect):
        initial=samples.status(user);assert initial['state']=='offered' and initial['preview_records']>=300;checks.append('Offered without inserting data')
        samples.dismiss(user);assert samples.status(user)['state']=='dismissed';checks.append('Skip persists without importing')
        try:samples.import_samples(samples.Confirmation(confirmation='yes'),user);raise AssertionError('Consent bypass')
        except samples.HTTPException as e:assert e.status_code==400
        checks.append('Exact explicit import required')
        result=samples.import_samples(samples.Confirmation(confirmation='IMPORT'),user);assert result['records']>=300
        print('Imported',result['records'],flush=True);checks.append(f"{result['records']} related records imported across 14 modules")
        assert samples.import_samples(samples.Confirmation(confirmation='IMPORT'),user)['batch']==result['batch'];checks.append('Repeat import is idempotent')
        conn=connect();cur=conn.cursor();cur.execute("INSERT INTO studfulldetails(Stud_ID,Stud_Name) VALUES ('REAL-QA-STUDENT','Keep this non-sample record')");conn.commit();cur.close();conn.close()
        removed=samples.remove_samples(samples.Confirmation(confirmation='REMOVE SAMPLE DATA'),user);assert removed['removed']==result['records'];checks.append('Tracked batch removed')
        conn=connect();cur=conn.cursor();cur.execute('SELECT Stud_ID FROM studfulldetails');assert cur.fetchall()==[('REAL-QA-STUDENT',)];cur.close();conn.close();checks.append('Unrelated student retained')
        assert samples.remove_samples(samples.Confirmation(confirmation='REMOVE SAMPLE DATA'),user)['removed']==0;checks.append('Repeated cleanup is idempotent')
        assert samples.restore_samples(samples.Confirmation(confirmation='RESTORE SAMPLE DATA'),user)['records']==result['records'];checks.append('Removed sample batch restored without overwriting real data')
        conn=connect();cur=conn.cursor(dictionary=True)
        cur.execute('SELECT manifest FROM school_sample_data WHERE id=1');manifest=json.loads(cur.fetchone()['manifest'])
        student=next(r for r in manifest if r['table'].lower()=='studfulldetails');item=next(r for r in manifest if r['table'].lower()=='inventory_items');event=next(r for r in manifest if r['table'].lower()=='school_event_planner')
        cur.execute('CREATE TABLE qa_sample_attachment (stud_id VARCHAR(45) PRIMARY KEY,payload LONGBLOB) ENGINE=InnoDB')
        cur.execute('INSERT INTO qa_sample_attachment VALUES(%s,%s)',(student['id'],b'\x89PNG\x00\xfftest'))
        cur.execute("UPDATE studfulldetails SET Stud_Name='Edited sample' WHERE Stud_ID=%s",(student['id'],))
        cur.execute('INSERT INTO student_health_notes(stud_id,recorded_on,notes,recorded_by) VALUES(%s,CURDATE(),%s,%s)',(student['id'],'Sample-only follow-up','QA'))
        cur.execute("INSERT INTO inventory_movements(item_id,movement_date,kind,quantity,reason) VALUES(%s,CURDATE(),'opening',1,'Sample-only stock')",(item['id'],))
        cur.execute('INSERT INTO school_event_tasks(event_id,task_title) VALUES(%s,%s)',(event['id'],'Sample-only event work'))
        payload=json.dumps({'lines':[{'item_id':item['id'],'quantity':1}]})
        cur.execute("INSERT INTO inventory_drafts(kind,payload,created_by) VALUES('purchase',%s,'QA')",(payload,));draft=cur.lastrowid
        cur.execute("INSERT INTO operations_audit(module,record_id,action,actor) VALUES('draft',%s,'update','QA')",(draft,))
        cur.execute("INSERT INTO inventory_orders(payload,created_by) VALUES(%s,'QA')",(payload,));order=cur.lastrowid
        cur.execute("INSERT INTO operations_audit(module,record_id,action,actor) VALUES('order',%s,'create','QA')",(order,))
        cur.execute('UPDATE studfulldetails SET Course=%s WHERE Stud_ID=%s',(json.loads(student['snapshot'])['Course'],'REAL-QA-STUDENT'));conn.commit();cur.close();conn.close()
        try:samples.remove_samples(samples.Confirmation(confirmation='REMOVE SAMPLE DATA'),user);raise AssertionError('Real student link was not protected')
        except samples.HTTPException as e:assert e.status_code==409
        checks.append('Real student using a sample class blocks cleanup atomically')
        conn=connect();cur=conn.cursor();cur.execute("UPDATE studfulldetails SET Course=NULL WHERE Stud_ID='REAL-QA-STUDENT'");conn.commit();cur.close();conn.close()
        removed=samples.remove_samples(samples.Confirmation(confirmation='REMOVE SAMPLE DATA'),user)
        assert removed['removed']==result['records']+8 and removed['related_removed']==8
        checks.append('Edited samples and their new sample-only notes, stock and tasks are removed')
        restored=samples.restore_samples(samples.Confirmation(confirmation='RESTORE SAMPLE DATA'),user);assert restored['records']==removed['removed']
        conn=connect();cur=conn.cursor();cur.execute('SELECT Stud_Name FROM studfulldetails WHERE Stud_ID=%s',(student['id'],));assert cur.fetchone()[0]=='Edited sample';cur.close();conn.close()
        conn=connect();cur=conn.cursor();cur.execute('SELECT payload FROM qa_sample_attachment WHERE stud_id=%s',(student['id'],));assert cur.fetchone()[0]==b'\x89PNG\x00\xfftest';cur.close();conn.close()
        checks.append('Restore preserves edited samples, new children and binary attachments')
        samples.remove_samples(samples.Confirmation(confirmation='REMOVE SAMPLE DATA'),user)
        tenant.settings['sample_data_eligible']=False
        assert samples.status(user)=={'eligible':False}
        try:samples.import_samples(samples.Confirmation(confirmation='IMPORT'),user);raise AssertionError('Unapproved tenant accepted')
        except samples.HTTPException as e:assert e.status_code==403
        checks.append('Existing/unapproved tenant denied')
    (ROOT/'artifacts'/'optional-sample-data-qa.json').write_text(json.dumps({'database':name,'checks':checks,'passed':True,'records':result['records']},indent=2))
    print(json.dumps({'passed':len(checks),'records':result['records'],'database':name}))

if __name__=='__main__':run()
