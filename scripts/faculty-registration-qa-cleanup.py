"""Clean only records created by the guarded faculty registration browser test."""
import json
import re
import runpy
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT / 'scripts/serve-inventory-cash-qa.py'), run_name='faculty_cleanup_setup')
from request_context import set_request_context
from database import get_db_connection
school = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text(encoding='utf-8'))['schools'][0]
assert school['tenant_id'].startswith('qa_') and school['tenant']['settings']['test_only']
assert school['tenant']['db_host'] in ('127.0.0.1', 'localhost')
set_request_context(tenant_id=school['tenant_id'])

def cleanup(identifier):
    if not re.fullmatch(r'QA-WIZ-\d{13}', identifier):
        raise ValueError('Not a browser-test faculty ID')
    conn = get_db_connection()
    try:
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT Faculty_Name,Last_Name FROM faculty WHERE Facultyid=%s FOR UPDATE', (identifier,))
        row = cursor.fetchone()
        if not row:
            return
        if row['Faculty_Name'] != 'Wizard ' + identifier or row['Last_Name'] != 'Acceptance':
            raise ValueError('Faculty does not match the test fixture identity')
        for table, owner in [('faculty_document_vault','FacultyID'),('faculty_publications','FacultyID'),
                             ('facultyacademicdetails','Faculty_ID'),('faculty_profile_extended','FacultyID'),('faculty','Facultyid')]:
            cursor.execute(f'DELETE FROM `{table}` WHERE `{owner}`=%s', (identifier,))
        conn.commit()
        cursor.close()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

if __name__ == '__main__':
    cleanup(sys.argv[1])
    print('Temporary faculty test record cleaned.')
