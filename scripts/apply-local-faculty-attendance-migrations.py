"""Migrate registered loopback school databases; fingerprint existing business rows.

No credential, faculty identity, attendance detail or payroll value is printed.
Unregistered sample, restore and disposable test databases are not targets.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))
import database
from faculty_attendance_migrations import provision_attendance

BUSINESS=('faculty','facultyattendance','biofacultyattendance','faculty_attendance_periods',
          'faculty_monthly_attendance','faculty_leave_applications','faculty_leave_settings',
          'faculty_leave_allotments','faculty_leave_types','faculty_hr_policies','faculty_holidays','faculty_salary_slips')
METADATA=('faculty_leave_audit','faculty_leave_policies','faculty_leave_request_state',
          'faculty_leave_identity','faculty_status_history','faculty_attendance_write_lock',
          'faculty_attendance_corrections','faculty_attendance_schedule_overrides')


def discover():
    config=database.load_db_config()
    if config.get('host') not in ('127.0.0.1','localhost','::1'):
        raise RuntimeError('Only loopback MySQL is authorized by this script')
    conn=database.get_provisioning_connection(host=config['host'],port=config.get('port',3306))
    if not conn:raise RuntimeError('Local provisioning connection unavailable')
    try:
        cursor=conn.cursor(dictionary=True)
        cursor.execute("SELECT TABLE_SCHEMA,TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME IN ('company_tenants','erp_schools','faculty')")
        rows=cursor.fetchall();school_schemas={r['TABLE_SCHEMA'] for r in rows if r['TABLE_NAME']=='faculty'}
        candidates={str(config['database'])}
        for row in rows:
            master=database.validate_database_name(row['TABLE_SCHEMA'])
            if row['TABLE_NAME']=='company_tenants':
                cursor.execute(f'SELECT db_name,db_host,db_port FROM `{master}`.company_tenants')
            elif row['TABLE_NAME']=='erp_schools':
                cursor.execute(f'SELECT db_name,db_host,db_port FROM `{master}`.erp_schools')
            else:continue
            for target in cursor.fetchall():
                if target['db_host'] in ('localhost','127.0.0.1','::1') and int(target['db_port'] or 3306)==int(config.get('port',3306)):
                    candidates.add(target['db_name'])
        targets=sorted(candidates & school_schemas)
        return config,targets,sorted(school_schemas-set(targets))
    finally:conn.close()


def fingerprint(conn):
    result={};cursor=conn.cursor(dictionary=True)
    for table in BUSINESS:
        cursor.execute('SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s ORDER BY ORDINAL_POSITION',(table,))
        columns=[r['COLUMN_NAME'] for r in cursor.fetchall()]
        if not columns:continue
        names=','.join('`'+c.replace('`','``')+'`' for c in columns)
        cursor.execute(f'SELECT {names} FROM `{table}`')
        hashes=[]
        for row in cursor:
            hashes.append(hashlib.sha256(json.dumps(row,sort_keys=True,default=str,ensure_ascii=False,separators=(',',':')).encode()).digest())
        result[table]=dict(rows=len(hashes),sha256=hashlib.sha256(b''.join(sorted(hashes))).hexdigest())
    cursor.close();return result


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    config,targets,excluded=discover()
    report=dict(targets=targets,excluded_unregistered_schemas=excluded,applied=args.apply,databases=[])
    print(f'{len(targets)} registered local school databases; {len(excluded)} unregistered/sample/restore schemas excluded.',flush=True)
    for name in targets:
        database.validate_database_name(name)
        conn=database.get_provisioning_connection(name,host=config['host'],port=config.get('port',3306))
        if not conn:raise RuntimeError('Provisioning connection unavailable for '+name)
        try:
            before=fingerprint(conn);conn.rollback()
            if args.apply:
                with database.schema_maintenance():
                    cursor=conn.cursor();provision_attendance(cursor);conn.commit();cursor.close()
            after=fingerprint(conn);unchanged=before==after
            cursor=conn.cursor(dictionary=True)
            cursor.execute('SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE()')
            existing={r['TABLE_NAME'] for r in cursor.fetchall()};cursor.close()
            missing=[table for table in METADATA if table not in existing]
            report['databases'].append(dict(database=name,before=before,after=after,business_rows_unchanged=unchanged,missing_metadata=missing))
            print(name+': '+('migration applied; ' if args.apply else 'inspected; ')+f'business rows unchanged={unchanged}, missing metadata={len(missing)}',flush=True)
            if not unchanged or args.apply and missing:raise RuntimeError('Migration verification failed for '+name)
        finally:conn.close()
    output=ROOT/'artifacts'/'faculty-attendance'/'local-migration-results.json';output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2),encoding='utf-8')
    print('Evidence: artifacts/faculty-attendance/local-migration-results.json',flush=True)


if __name__=='__main__':main()
