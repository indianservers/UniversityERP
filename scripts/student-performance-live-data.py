"""Read-only marks reconciliation and additive migration in an existing synthetic QA tenant."""
import json, runpy, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT/'scripts/serve-inventory-cash-qa.py'),run_name='performance_qa_setup')
from request_context import set_request_context, clear_request_context
import database
from ProgressReportRouter import hydrate_report_marks
from student_performance_plan import decode_plan
manifest=json.loads((ROOT/'artifacts/ten-school-qa/manifest.json').read_text())
tenant=manifest['schools'][0]
assert tenant['tenant']['settings']['test_only'] and tenant['tenant']['db_host'] in {'localhost','127.0.0.1'}
assert tenant['tenant']['database_name'].startswith('qa_'+manifest['run']+'_')
set_request_context(tenant_id=tenant['tenant_id'])
conn=database.get_db_connection();assert conn
c=conn.cursor(dictionary=True)
out=ROOT/'artifacts/student-performance-live';out.mkdir(parents=True,exist_ok=True)
mode=sys.argv[1] if len(sys.argv)>1 else 'fixture'
try:
    if mode=='migrate':
        clear_request_context()
        with database.schema_maintenance():
            maintenance=database.get_provisioning_connection(tenant['tenant']['database_name'],host=tenant['tenant']['db_host'],port=int(tenant['tenant'].get('db_port',3306)))
            try:
                cursor=maintenance.cursor()
                database._ensure_columns(cursor,'faculty_hrm_tasks',{'PerformancePlanJSON':'`PerformancePlanJSON` MEDIUMTEXT CHARACTER SET utf8mb4 NULL'})
                maintenance.commit()
            finally:maintenance.close()
        print('Applied additive plan column to existing QA workflow table.');sys.exit(0)
    if mode=='fixture':
        c.execute("SELECT Course, Section, AcademicYear, Stud_ID, COUNT(DISTINCT Exam) AS exam_count FROM Exams_Marks WHERE `Paper-1` > 0 AND Stud_ID IN (SELECT Stud_ID FROM studfulldetails WHERE COALESCE(Deactive,0)=0) GROUP BY Course,Section,AcademicYear,Stud_ID ORDER BY exam_count DESC LIMIT 1")
        context=c.fetchone();assert context and context['exam_count']>=3
        c.execute('SELECT * FROM Exams_Marks WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Stud_ID=%s ORDER BY Exam',(context['Course'],context['Section'],context['AcademicYear'],context['Stud_ID']))
        rows=c.fetchall();reconciled=[]
        for row in rows:
            hydrate_report_marks(c,[row],context['Course'],context['Section'],row['Exam'],context['AcademicYear'])
            c.execute('SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s',(context['Course'],context['AcademicYear'],row['Exam']))
            meta=c.fetchone() or {};papers=[]
            for i in range(1,13):
                maximum=float(meta.get(f'MaxMark{i}') or 0);value=row.get(f'Paper-{i}')
                if maximum<=0:continue
                try:mark=float(value) if value not in (None,'','AB','EX') else None
                except (ValueError,TypeError):mark=None
                papers.append({'name':meta.get(f'Paper{i}') or f'Paper {i}','mark':mark,'max':maximum})
            eligible=[p for p in papers if p['mark'] is not None and p['mark']>=0]
            total=sum(p['mark'] for p in eligible);maximum=sum(p['max'] for p in eligible)
            reconciled.append({'exam':row['Exam'],'total':total,'maximum':maximum,'percentage':round(total/maximum*100,1) if maximum else None,'papers':papers})
        c.execute('SELECT username,role FROM ERP_Users WHERE username LIKE %s',('qa_%',))
        users=c.fetchall()
        fixture={'tenant':tenant['tenant_id'],'course':context['Course'],'section':context['Section'],'academic_year':context['AcademicYear'],'student_id':context['Stud_ID'],'exams':reconciled,'qa_users':users}
        (out/'fixture.json').write_text(json.dumps(fixture,indent=2,default=str),encoding='utf-8')
        print(f'Reconciled {len(reconciled)} stored assessments in the guarded local QA tenant.')
    elif mode=='verify-queue':
        ids=json.loads(sys.argv[2]);assert ids and all(isinstance(i,int) for i in ids)
        c.execute('SELECT id, status, source_type, source_ref FROM mega_communication_queue WHERE id IN ('+','.join(['%s']*len(ids))+')',tuple(ids));rows=c.fetchall();assert len(rows)==len(ids)
        assert all(row['status']=='draft' and row['source_type']=='student_performance' for row in rows)
        (out/'persisted-draft-queue.json').write_text(json.dumps(rows,indent=2),encoding='utf-8');print('Verified parent messages remain draft; no dispatch.')
    elif mode=='verify-goals':
        ids=json.loads(sys.argv[2]);assert all(isinstance(i,int) for i in ids)
        c.execute('SELECT id, Source, Status, PerformancePlanJSON FROM faculty_hrm_tasks WHERE id IN ('+','.join(['%s']*len(ids))+')',tuple(ids));rows=c.fetchall();assert len(rows)==len(ids)
        for row in rows:
            row['plan']=decode_plan(row.pop('PerformancePlanJSON'));assert row['plan']
        (out/'persisted-plans.json').write_text(json.dumps(rows,indent=2,default=str),encoding='utf-8');print('Verified structured plans directly in MySQL.')
    elif mode=='cleanup':
        ids=json.loads(sys.argv[2]);assert all(isinstance(i,int) for i in ids)
        for id in ids:c.execute("DELETE FROM faculty_hrm_tasks WHERE id=%s AND TaskTitle LIKE 'QA-SP-%%'",(id,))
        conn.commit();print('Removed only uniquely tagged tasks created by this acceptance run.')
finally:conn.close()
