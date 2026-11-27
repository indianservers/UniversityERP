"""Read existing registered school datasets through attendance services.

Uses maintenance connections scoped one database at a time. Does not modify
users, attendance, leave, punch, workflow or payroll rows.
"""
import json
import os
from pathlib import Path
import sys
import importlib.util
from datetime import date
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
os.environ['ERP_AUTH_SECRET']=(ROOT/'backend'/'.erp_auth_secret').read_text().strip()
os.environ['PRODUCTION_SAFE_MODE']='true'
sys.path.insert(0,str(ROOT/'backend'))
sys.path.insert(0,str(ROOT/'scripts'))
import database
import faculty_attendance_service as service
import FacultyHRMRouter as hr
import FacultyAttendanceWorkflowRouter as workflows


def main():
    spec=importlib.util.spec_from_file_location('local_attendance_migration',ROOT/'scripts'/'apply-local-faculty-attendance-migrations.py')
    migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)
    evidence=ROOT/'artifacts'/'faculty-attendance'
    applied=json.loads((evidence/'local-migration-results.json').read_text())
    user={'username':'local-maintenance-verification','role':'admin'}
    results=[]
    for item in applied['databases']:
        name=item['database']
        def connect():return database.get_provisioning_connection(name,host='127.0.0.1',port=3306)
        try:
            conn=connect();cursor=conn.cursor(dictionary=True)
            cursor.execute('SELECT FacultyID,OnDate,`Leave` FROM facultyattendance ORDER BY OnDate DESC')
            saved=cursor.fetchall();cursor.close();conn.close()
            valid=[]
            for row in saved:
                try:date.fromisoformat(str(row['OnDate']));valid.append(row)
                except (ValueError,TypeError):pass
            selected=str(valid[0]['OnDate']) if valid else '2026-11-10'
            with patch.object(database,'get_db_connection',side_effect=connect):
                meta=hr.get_faculty_hrm_meta(user,attendance_scope=True)
                day=service.day(selected,user)
                periods=service.periods(selected,8,user)
                month=hr.get_faculty_monthly_attendance('2026-27',6,user)
                trend=service.analytics(selected[:7]+'-01',selected,user)
                late=service.late_register(selected[:7],user)
                summary=hr.get_faculty_attendance_summary(None,selected[:7],user)
                corrections=service.corrections(user)
                face=workflows.face_health(user)
            by_id={str(r['Facultyid']):r for r in day['rows']}
            checked=[row for row in valid if str(row['OnDate'])==selected and str(row['FacultyID']) in by_id]
            reconciled=all(by_id[str(row['FacultyID'])]['attendance_status']==row['Leave'] for row in checked)
            conn=connect();after=migration.fingerprint(conn);conn.close()
            unchanged=after==item['before']
            if not reconciled or not unchanged:raise RuntimeError('Stored attendance reconciliation or business-row fingerprint mismatch')
            result=dict(database=name,ok=True,selected_date=selected,faculty=len(day['rows']),master_faculty=len(meta['faculty']),saved_rows_checked=len(checked),saved_statuses_reconcile=reconciled,business_rows_unchanged=unchanged,revision_length=len(day['revision']),period_faculty=len(periods['rows']),monthly_faculty=len(month['rows']),summary_faculty=len(summary['summary']),trend_days=len(trend['trend']),late_rows=len(late['rows']),correction_rows=len(corrections['rows']),face_enrollment_available=face['available'])
        except Exception as error:result=dict(database=name,ok=False,error=str(error))
        results.append(result)
        print(name+': '+('all existing-data views verified; business rows unchanged' if result['ok'] else result['error']),flush=True)
    (evidence/'local-existing-data-service-checks.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
    if not all(r['ok'] for r in results):raise RuntimeError('One or more school data checks failed; see evidence')
    print(f'Verified {len(results)} schools; {sum(r["faculty"]>0 for r in results)} have faculty; {sum(r["saved_rows_checked"] for r in results)} saved attendance rows reconciled.',flush=True)


if __name__=='__main__':main()
