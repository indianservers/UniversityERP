"""Apply additive faculty profile and archive schema to the guarded QA school."""
import json
import runpy
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
runpy.run_path(str(ROOT / 'scripts/serve-inventory-cash-qa.py'), run_name='faculty_qa_setup')
import database
from FacultyHRMRouter import ensure_deleted_faculty_archive_table, ensure_faculty_status_history_table
from request_context import clear_request_context
manifest = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text(encoding='utf-8'))
school = manifest['schools'][0]
assert school['tenant_id'].startswith('qa_') and school['tenant']['settings']['test_only']
assert school['tenant']['db_host'] in ('127.0.0.1', 'localhost')
clear_request_context()
with database.schema_maintenance():
    conn = database.get_provisioning_connection(school['tenant']['database_name'], host=school['tenant']['db_host'], port=int(school['tenant'].get('db_port', 3306)))
    try:
        cursor = conn.cursor()
        database._ensure_columns(cursor, 'faculty_profile_extended', {'AcademicData': 'AcademicData LONGTEXT CHARACTER SET utf8mb4 NULL'})
        ensure_deleted_faculty_archive_table(cursor)
        ensure_faculty_status_history_table(cursor)
        conn.commit()
        cursor.close()
        print('Applied additive faculty profile and archive schema to synthetic QA school.')
    finally:
        conn.close()
