"""Synthetic, local-only face event API checks; no camera or real biometrics."""
import importlib.util
import json
import os
from pathlib import Path
import secrets
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('qa_setup', Path(__file__).with_name('qa-ten-schools.py'))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
setup.configure()
from fastapi.testclient import TestClient
from main import app
from AddStudent import StudentPayload
from FaceAttendanceRouter import _token_env_suffix


def run(number):
    manifest = json.loads((setup.STATE / 'manifest.json').read_text())
    tenant = manifest['schools'][number - 1]['tenant']
    assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_' + manifest['run'] + '_')
    tag = f'FACE{number}-{time.time_ns()}'
    token = secrets.token_urlsafe(24)
    env_key = 'FACIAL_ATTENDANCE_SYNC_TOKEN_' + _token_env_suffix(tenant['tenant_id'])
    old_token = os.environ.get(env_key)
    os.environ[env_key] = token
    results = []
    client = TestClient(app, base_url=f'http://school{number:02d}.localhost', raise_server_exceptions=False)

    def check(name, passed):
        results.append({'check': name, 'passed': bool(passed)})

    def rows():
        response = client.get('/api/face-attendance/records', params={'student_id': tag})
        check('admin record read authorized', response.status_code == 200)
        return response.json().get('records', [])

    def sync(item, supplied=token):
        headers = {'X-Branch-Website-Url': f'http://school{number:02d}.localhost'}
        if supplied is not None:
            headers['X-Facial-Attendance-Token'] = supplied
        return client.post('/api/face-attendance/sync', headers=headers, json={'records': [item]})

    try:
        response = client.post('/api/auth/login', json={'username': 'qa_admin', 'password': manifest['password']})
        check('admin login', response.status_code == 200)
        payload = {k: '' for k, f in StudentPayload.model_fields.items() if f.is_required()}
        payload.update(StudId=tag, StudAdmno=tag, StudName=tag, StudCourse='Class 6', StudSection='A',
                       StudSex='Male', Studdobst='2014-06-01', Studdojst='2026-06-01', StudAnnIncome=0,
                       Studprivate=0, StudHostler=0, Studrating=3, StudMobile='', Studemail='',
                       StudSeatType='Regular', Batch='2026-27', AcademicDetails=[])
        check('synthetic student created', client.post('/api/addStudent/save', json=payload).status_code == 200)
        event = {'student_id': tag, 'attendance_time': '2026-11-06T09:00:00', 'device_name': tag + '-device-A',
                 'event_id': tag + '-event-1', 'remarks': 'Synthetic local QA event; no biometric data'}
        check('missing device token rejected', sync(event, None).status_code == 401)
        check('invalid device token rejected', sync(event, 'invalid-test-token').status_code == 401)
        check('recognized event accepted', sync(event).status_code == 200)
        records = rows()
        check('recognized event linked to student', len(records) == 1 and bool(records[0]['student_exists']))
        check('same event retry accepted', sync(event).status_code == 200)
        records = rows()
        check('event replay stored once', len(records) == 1)
        check('event replay does not inflate daily scan count', len(records) == 1 and records[0]['daily_scan_count'] == 1)
        second = {**event, 'device_name': tag + '-device-B', 'event_id': tag + '-event-2', 'attendance_time': '2026-11-06T09:15:00'}
        check('second device event accepted', sync(second).status_code == 200)
        check('second device keeps two distinct events', len(rows()) == 2)
        earlier = {**event, 'event_id': tag + '-event-3', 'attendance_time': '2026-11-06T08:00:00'}
        check('delayed offline event accepted', sync(earlier).status_code == 200)
        records = rows()
        check('delayed event original timestamp retained', any(str(r['attendance_time']).startswith('2026-11-06T08:00:00') for r in records))
        check('daily count reconciles to three unique events', len(records) == 3 and all(r['daily_scan_count'] == 3 for r in records))
        check('out of order events retain earliest and latest times', bool(records) and
              all(str(r['first_seen_at']).startswith('2026-11-06T08:00:00') and str(r['last_seen_at']).startswith('2026-11-06T09:15:00') for r in records))
        concurrent = {**event, 'event_id': tag + '-event-4', 'attendance_time': '2026-11-06T09:30:00'}
        with ThreadPoolExecutor(max_workers=4) as pool:
            responses = list(pool.map(lambda _: sync(concurrent), range(4)))
        check('concurrent replay requests succeed', all(r.status_code == 200 for r in responses))
        records = rows()
        check('concurrent replay contributes exactly one event and scan', len(records) == 4 and all(r['daily_scan_count'] == 4 for r in records))
    finally:
        client.close()
        if old_token is None:
            os.environ.pop(env_key, None)
        else:
            os.environ[env_key] = old_token
        result = {'school': number, 'fixture': tag, 'layer': 'authenticated API and MySQL; no browser or physical device',
                  'results': results, 'passed': sum(r['passed'] for r in results), 'failed': sum(not r['passed'] for r in results)}
        setup.save(ROOT / 'artifacts/checklist-180' / f'face-school{number}-{tag}.json', result)
        print(json.dumps({'school': number, 'passed': result['passed'], 'failed_checks': [r['check'] for r in results if not r['passed']]}), flush=True)
    return not result['failed']


if __name__ == '__main__':
    outcomes = [run(number) for number in (1, 2, 3)]
    sys.exit(0 if all(outcomes) else 1)
