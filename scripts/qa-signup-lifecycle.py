"""Evidence for browser-created signup 7bd916ae; loopback QA master only."""
import importlib.util
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/signup-lifecycle-7bd916ae'
OUT.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(ROOT / 'backend'))
os.environ['ERP_MASTER_DB_NAME'] = 'qa_clients_7bd916ae'
import database
config = database.refresh_db_config()
assert config['host'] in ('localhost', '127.0.0.1')
for field in ('host', 'port', 'user', 'password'):
    os.environ['ERP_MASTER_DB_' + field.upper()] = str(config[field])
master = database.mysql.connector.connect(**{k: config[k] for k in ('host', 'port', 'user', 'password')}, database='qa_clients_7bd916ae')
cur = master.cursor(dictionary=True)
cur.execute('SELECT * FROM company_applications WHERE email=%s', ('lifecycle-7bd916ae@example.test',))
application = cur.fetchone()
assert application and application['status'] == 'approved' and application['activated_at']
name = application['tenant_id']
assert name.startswith('college_') and len(name) == 32
master.close()

def connect():
    conn = database.mysql.connector.connect(**{k: config[k] for k in ('host', 'port', 'user', 'password')}, database=name)
    cursor = conn.cursor()
    cursor.execute('SELECT application FROM platform_provisioning_owner')
    assert cursor.fetchone()[0] == application['id']
    cursor.close()
    return conn

def module(file):
    spec = importlib.util.spec_from_file_location(file.replace('-', '_'), ROOT / 'scripts' / (file + '.py'))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value

action = sys.argv[1]
connect().close()  # Enforce provisioning ownership for read/API-only actions too.
if action == 'api-verify':
    import httpx
    saved = json.loads((OUT / 'before.json').read_text())
    client = httpx.Client(base_url='http://127.0.0.1:8041/api', headers={'Host': 'lifecycle-7bd916ae.localhost'}, timeout=30)
    client.post('/auth/login', json={'username': 'admin', 'password': 'Synthetic-Lifecycle-QA-Only-2026!'}).raise_for_status()
    feeds = ['/classwise/filters', '/studentDetailedView/filters', '/admissions-pipeline/leads', '/student-attendance/meta', '/exams/courses', '/feepayment/students?course='+saved['real_student_course']+'&section=A', '/transport/routes', '/library/titles', '/library/loans', '/library/audit', '/faculty-hrm/manage/list', '/parent/admin/parents', '/hostel-management/students', '/hostel-management/audit', '/inventory/bootstrap', '/admin/templates/messages', '/event-planner/events', '/visitor-management/visitors', '/student-certificates']
    for feed in feeds:
        response = client.get(feed)
        assert response.status_code == 200, (feed, response.status_code)
        assert saved['batch'] not in response.text, feed
    status = client.get('/sample-data').json()
    assert status['state'] == 'removed' and status['records'] == 0 and status['counts'] == {}
    assert client.get('/admin/currentAcademicYear').json()['data']['AcademicYear'] == '2026-27'
    notes = client.get('/wellbeing/health/'+saved['real_student']+'/notes').json()
    assert any(row['notes'] == 'Browser lifecycle non-sample note 7bd916ae - preserve after sample removal.' for row in notes['items'])
    assert client.post('/sample-data/remove', json={'confirmation': 'REMOVE SAMPLE DATA'}).json()['removed'] == 0
    result = {'passed': True, 'feeds': feeds, 'current_year_retained': True, 'real_health_note_retained': True, 'repeat_removal_noop': True}
    (OUT / 'api-after.json').write_text(json.dumps(result, indent=2)); print(json.dumps({'passed': True, 'module_feeds': len(feeds)}))
    raise SystemExit(0)
if action == 'workflows':
    runner = module('qa-sample-post-import')
    result = runner.run(tenant={'settings': {'test_only': True}, 'database_name': name, 'hostnames': ['lifecycle-7bd916ae.localhost']},
        password='Synthetic-Lifecycle-QA-Only-2026!', username='admin', base_url='http://127.0.0.1:8041/api', output_path=OUT / 'workflows.json')
    raise SystemExit(not result['passed'])
runner = module('qa-sample-removal')
runner.OUT = OUT
runner.connect = connect
if action == 'prepare':
    runner.prepare()
elif action == 'capture-note':
    saved = runner.stored(); conn = connect(); cur = conn.cursor(dictionary=True)
    cur.execute('SELECT * FROM student_health_notes WHERE stud_id=%s AND notes=%s', (saved['real_student'], 'Browser lifecycle non-sample note 7bd916ae - preserve after sample removal.'))
    note = cur.fetchone(); assert note
    if not any(r['table'] == 'student_health_notes' and r.get('id') == note['id'] for r in saved['sentinels']):
        saved['sentinels'].append({'table': 'student_health_notes', 'pk': 'id', 'id': note['id'], 'snapshot': runner.encoded(note)})
        (OUT / 'before.json').write_text(json.dumps(saved, indent=2))
    conn.close(); print('Browser-created non-sample note added to preservation assertions')
elif action in ('conflict-on', 'conflict-off'):
    runner.conflict(action == 'conflict-on')
elif action == 'verify':
    # Fresh signups have no legacy REAL-QA-STUDENT fixture; verify all actual
    # preserved keys and every archived key instead, plus a full marker scan.
    saved = runner.stored()
    conn = connect(); cur = conn.cursor(dictionary=True)
    cur.execute('SELECT * FROM school_sample_data WHERE id=1'); state = cur.fetchone()
    assert state['state'] == 'removed'
    for record in saved['sentinels']:
        where, params = runner.predicate(runner.key_values(record))
        cur.execute(f'SELECT * FROM {runner.quoted(record["table"])} WHERE {where}', params)
        assert runner.encoded(cur.fetchone()) == record['snapshot'], record['table']
    archive = json.loads(state['manifest'])
    for record in archive:
        where, params = runner.predicate(runner.key_values(record))
        cur.execute(f'SELECT 1 FROM {runner.quoted(record["table"])} WHERE {where}', params)
        assert not cur.fetchone(), record['table']
    cur.execute("SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND DATA_TYPE IN ('char','varchar','text','mediumtext','longtext','json')")
    tables = {}
    for row in cur.fetchall(): tables.setdefault(row['TABLE_NAME'], []).append(row['COLUMN_NAME'])
    for table, fields in tables.items():
        if table == 'school_sample_data': continue
        cur.execute(f'SELECT COUNT(*) AS n FROM {runner.quoted(table)} WHERE ' + ' OR '.join(f'CAST({runner.quoted(f)} AS CHAR) LIKE %s' for f in fields), tuple('%' + saved['batch'] + '%' for _ in fields))
        assert cur.fetchone()['n'] == 0, table
    result = {'passed': True, 'removed': len(archive), 'non_sample_unchanged': len(saved['sentinels']), 'tables_scanned': len(tables)-1, 'application': application['id'], 'database': name}
    (OUT / 'results.json').write_text(json.dumps(result, indent=2)); print(json.dumps(result))
    conn.close()
else:
    {'verify-blocked': runner.verify_blocked, 'verify-restored': runner.verify_restored}[action]()
    if action == 'verify-restored':
        result = json.loads((OUT / 'restored.json').read_text())
        result.pop('composite_keys_restored', None)
        result.pop('reused_real_class_preserved', None)
        (OUT / 'restored.json').write_text(json.dumps(result, indent=2))
