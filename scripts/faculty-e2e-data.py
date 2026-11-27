"""Guard and clean the live Faculty E2E run in the existing local QA tenant."""
import json
import re
import runpy
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT / 'scripts/serve-inventory-cash-qa.py'), run_name='faculty_e2e_setup')
from request_context import set_request_context
from database import get_db_connection
from FacultyHRMRouter import ensure_faculty_hrm_tables, _delete_faculty_related_rows
school = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text())['schools'][0]
assert school['tenant_id'].startswith('qa_') and school['tenant']['settings']['test_only']
assert school['tenant']['db_host'] in ('127.0.0.1', 'localhost')
set_request_context(tenant_id=school['tenant_id'])
mode, fid = sys.argv[1:3]
assert re.fullmatch(r'QA-WIZ-\d{13}', fid)
state_path = ROOT / 'artifacts/faculty-live-e2e' / (fid + '-guard.json')
conn = get_db_connection()
try:
    ensure_faculty_hrm_tables(conn)
    cursor = conn.cursor(dictionary=True)
    tables = ('facultyattendance', 'faculty_attendance_periods')
    dates = ('2112-11-15', '2112-11-16')
    if mode == 'begin':
        assert not state_path.exists(), 'Run guard already exists'
        cursor.execute('SELECT Facultyid FROM faculty WHERE Facultyid=%s', (fid,))
        assert not cursor.fetchone(), 'Test ID already exists'
        for table in tables:
            cursor.execute(f'SELECT COUNT(*) AS n FROM `{table}` WHERE OnDate IN (%s,%s)', dates)
            assert cursor.fetchone()['n'] == 0, 'Reserved dates already have records; refusing writes'
        cursor.execute('SELECT Facultyid FROM faculty')
        ids = [r['Facultyid'] for r in cursor.fetchall()] + [fid]
        state_path.parent.mkdir(parents=True, exist_ok=True)
        state_path.write_text(json.dumps({'faculty_id':fid, 'allowed_ids':ids, 'dates':dates, 'database':school['tenant_id']}))
        print('Guarded local QA tenant; reserved dates are empty.')
    elif mode == 'verify':
        cursor.execute('SELECT COUNT(*) AS n FROM facultyattendance WHERE FacultyID=%s AND OnDate=%s AND `Leave`=%s', (fid, dates[0], 'Absent'))
        assert cursor.fetchone()['n'] == 1
        cursor.execute('SELECT COUNT(*) AS n FROM faculty_attendance_periods WHERE FacultyID=%s AND OnDate=%s AND Status=%s', (fid, dates[1], 'Absent'))
        assert cursor.fetchone()['n'] == 1
        cursor.execute('SELECT Status,ApproverNote FROM faculty_leave_applications WHERE FacultyID=%s', (fid,))
        rows = cursor.fetchall(); assert len(rows) == 1 and rows[0]['Status'] == 'Cancelled'
        print('Independent SQL verified daily absence, one absent period and cancelled leave.')
    elif mode == 'end':
        guard = json.loads(state_path.read_text())
        assert guard['faculty_id'] == fid and guard['database'] == school['tenant_id']
        conn.autocommit = False
        cursor.execute('SELECT Faculty_Name,Last_Name FROM faculty WHERE Facultyid=%s FOR UPDATE', (fid,))
        row = cursor.fetchone()
        if row:
            assert row['Faculty_Name'] == 'Wizard ' + fid and row['Last_Name'] == 'Acceptance'
            _delete_faculty_related_rows(cursor, fid)
        for table in tables:
            for allowed_id in guard['allowed_ids']:
                cursor.execute(f'DELETE FROM `{table}` WHERE FacultyID=%s AND OnDate IN (%s,%s)', (allowed_id, *guard['dates']))
        cursor.execute("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='deleted_faculty_archive'")
        if cursor.fetchone()['n']:
            cursor.execute('DELETE FROM deleted_faculty_archive WHERE FacultyID=%s AND FacultyName=%s', (fid, 'Wizard ' + fid + ' Acceptance'))
        conn.commit()
        cursor.execute('SELECT COUNT(*) AS n FROM faculty WHERE Facultyid=%s', (fid,))
        assert cursor.fetchone()['n'] == 0
        for table in tables:
            cursor.execute(f'SELECT COUNT(*) AS n FROM `{table}` WHERE OnDate IN (%s,%s)', dates)
            assert cursor.fetchone()['n'] == 0
        state_path.unlink()
        print('Removed only this run\'s tagged faculty records and guarded reserved-date attendance.')
    else:
        raise ValueError('Unknown mode')
finally:
    conn.close()
