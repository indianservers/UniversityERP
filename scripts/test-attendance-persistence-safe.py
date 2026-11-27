"""Run live browser persistence checks and restore exact synthetic QA rows.

The API's daily-to-monthly calculation can produce fractional values which the
manual monthly-save endpoint cannot accept. Restore raw snapshots rather than
rounding those values or using that endpoint for cleanup.
"""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
import database


def main():
    registry = json.loads((ROOT / 'artifacts/inventory-cash-tenants.json').read_text())
    school = registry['tenants'][0]
    if not school['database_name'].startswith('qa_') or school['db_host'] not in {'127.0.0.1', 'localhost'}:
        raise RuntimeError('This test only supports the local synthetic QA school')
    config = database.refresh_db_config()
    if config['host'] not in {'127.0.0.1', 'localhost'}:
        raise RuntimeError('QA requires a local database connection')
    conn = database.mysql.connector.connect(
        **{key: config[key] for key in ('host', 'port', 'user', 'password')},
        database=school['database_name'],
    )
    scope = ('Class 1', 'A', '2026-27')
    tables = {
        'stud_attendance_course': ('Course=%s AND Section=%s AND AcademicYear=%s AND On_Date=%s', scope + ('2026-11-05',)),
        'stud_attendance_abscents': (
            'AcademicYear=%s AND On_Date=%s AND Stud_Id IN '
            '(SELECT Stud_ID FROM studfulldetails WHERE Course=%s AND Section=%s)',
            ('2026-27', '2026-11-05', 'Class 1', 'A'),
        ),
        'attendance_monthlyattendance_course': ('Course=%s AND Section=%s AND AcademicYear=%s', scope),
        'attendance_monthlyattendance_student': ('Course=%s AND Section=%s AND AcademicYear=%s', scope),
    }
    cursor = conn.cursor(dictionary=True)
    snapshots = {}
    for table, (where, params) in tables.items():
        cursor.execute(f'SELECT * FROM `{table}` WHERE {where}', params)
        snapshots[table] = cursor.fetchall()
    conn.commit()
    backup = ROOT / 'artifacts/attendance-browser-regression/persistence-backup.json'
    backup.parent.mkdir(parents=True, exist_ok=True)
    backup.write_text(json.dumps(snapshots, default=str, indent=2), encoding='utf-8')
    try:
        result = subprocess.run(
            ['node', 'scripts/test-attendance-persistence.cjs'], cwd=ROOT,
            env={**os.environ, 'ERP_QA_EXTERNAL_RESTORE': '1'}, check=False,
        )
    finally:
        conn.start_transaction()
        for table, (where, params) in tables.items():
            cursor.execute(f'DELETE FROM `{table}` WHERE {where}', params)
            rows = snapshots[table]
            if rows:
                columns = list(rows[0])
                names = ','.join(f'`{column}`' for column in columns)
                placeholders = ','.join(['%s'] * len(columns))
                cursor.executemany(f'INSERT INTO `{table}` ({names}) VALUES ({placeholders})',
                                   [tuple(row[column] for column in columns) for row in rows])
        conn.commit()
        for table, (where, params) in tables.items():
            cursor.execute(f'SELECT * FROM `{table}` WHERE {where}', params)
            restored = cursor.fetchall()
            canonical = lambda rows: sorted(json.dumps(row, default=str, sort_keys=True) for row in rows)
            if canonical(restored) != canonical(snapshots[table]):
                raise RuntimeError(f'QA snapshot verification failed for {table}')
        cursor.close()
        conn.close()
        print('Verified exact restoration of all four synthetic attendance table snapshots.')
    return result.returncode


if __name__ == '__main__':
    raise SystemExit(main())
