"""Guarded temporary exam for end-to-end browser writes using the QA school's real roster."""
import hashlib
import json
import runpy
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT / 'scripts/serve-inventory-cash-qa.py'), run_name='marks_browser_setup')
from request_context import set_request_context
from database import get_db_connection
import ExamsMarksRouter as routes

manifest = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text())
school = manifest['schools'][0]
assert school['tenant_id'].startswith('qa_') and school['tenant']['settings']['test_only']
assert school['tenant']['db_host'] in ('127.0.0.1', 'localhost')
set_request_context(tenant_id=school['tenant_id'])
output = ROOT / 'artifacts/mastering-marks-live-browser'
output.mkdir(parents=True, exist_ok=True)
fixture_path = output / 'fixture.json'
admin = {'username': 'marks-browser-test', 'role': 'admin'}


def fingerprint(cursor, course, year, excluded):
    values = {}
    for table in ('Exams_Marks', 'Exams_Absents'):
        cursor.execute(f'SELECT * FROM {table} WHERE Course=%s AND AcademicYear=%s AND Exam<>%s ORDER BY ID', (course, year, excluded))
        values[table] = cursor.fetchall()
    return hashlib.sha256(json.dumps(values, sort_keys=True, default=str).encode()).hexdigest()


if sys.argv[1] == 'prepare':
    if fixture_path.exists() and not json.loads(fixture_path.read_text()).get('cleaned'):
        raise RuntimeError('Clean the previous browser fixture before creating another.')
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        year = routes.get_current_academic_year(cursor)
        course, section = 'Class 1', 'A'
        exam = 'Browser QA ' + uuid.uuid4().hex[:10]
        before = fingerprint(cursor, course, year, exam)
        cursor.execute('SELECT * FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s ORDER BY ID LIMIT 1', (course, year))
        source = cursor.fetchone()
        assert source, 'An existing class/exam is required.'
        source_exam = source['Exam']
        cursor.execute('SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s', (course, year, source_exam))
        papers = cursor.fetchone()
        assert papers
        cursor.execute('SELECT * FROM Exams_Grades WHERE Course=%s AND AcademicYear=%s AND Exam=%s ORDER BY ID', (course, year, source_exam))
        grades = cursor.fetchall()
        assert grades, 'Use a configured exam for acceptance testing.'
        for table, rows in [('Exams_PD_Exams_List', [source]), ('Exams_PD_PaperNamesAndMaxPassMarks', [papers]), ('Exams_Grades', grades)]:
            cursor.execute(f'SELECT COALESCE(MAX(ID),0)+1 AS next_id FROM {table}')
            next_id = cursor.fetchone()['next_id']
            for offset, original in enumerate(rows):
                row = {**original, 'ID': next_id + offset, 'Exam': exam}
                columns = list(row)
                cursor.execute(f"INSERT INTO {table} ({','.join('`'+key+'`' for key in columns)}) VALUES ({','.join(['%s']*len(columns))})", tuple(row.values()))
        conn.commit()
        fixture = {'tenant': school['tenant_id'], 'course': course, 'section': section, 'academic_year': year, 'exam': exam, 'before': before, 'cleaned': False}
        fixture_path.write_text(json.dumps(fixture, indent=2))
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    data = routes.get_marks_list(course, section, exam, year, admin)
    routes.save_marks(routes.SaveMarksPayload(entries=[routes.MarkEntry(id=row['id'], version=row['version'], marks={f"mark{paper['index']}": paper['max'] for paper in data['papers']}) for row in data['marks']]), admin)
    print('Prepared a temporary exam using the existing QA-school roster.')
elif sys.argv[1] == 'cleanup':
    fixture = json.loads(fixture_path.read_text())
    assert fixture['tenant'] == school['tenant_id'] and fixture['exam'].startswith('Browser QA ')
    if not fixture['cleaned']:
        routes.delete_exam(fixture['course'], fixture['exam'], fixture['academic_year'], admin)
        conn = get_db_connection()
        try:
            cursor = conn.cursor(dictionary=True)
            fixture['existing_marks_unchanged'] = fingerprint(cursor, fixture['course'], fixture['academic_year'], fixture['exam']) == fixture['before']
            cursor.execute('SELECT COUNT(*) AS remaining FROM Exams_Marks WHERE Course=%s AND AcademicYear=%s AND Exam=%s', (fixture['course'], fixture['academic_year'], fixture['exam']))
            assert cursor.fetchone()['remaining'] == 0
        finally:
            conn.close()
        fixture['cleaned'] = True
        fixture_path.write_text(json.dumps(fixture, indent=2))
        assert fixture['existing_marks_unchanged'], 'Existing exam marks changed during the browser run.'
    print('Removed the temporary exam; existing exam marks are unchanged.')
else:
    raise SystemExit('Use prepare or cleanup.')
