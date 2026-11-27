"""Real HTTP/MySQL acceptance checks, guarded to the local synthetic QA school."""
import json
import os
from pathlib import Path
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor

import httpx

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text())
tenant = manifest['schools'][0]['tenant']
assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
base = os.getenv('REGRESSION_BACKEND', 'http://127.0.0.1:8013')
assert base.startswith('http://127.0.0.1:')
client = httpx.Client(base_url=base + '/api', headers={'Host': 'inventory-qa.localhost'}, timeout=90)
checks = []


def call(method, path, data=None, expected=200):
    response = client.request(method, path, json=data)
    checks.append(dict(method=method, path=path, status=response.status_code, expected=expected))
    assert response.status_code == expected, (path, response.status_code, response.text[:400])
    return response.json()


def lead(id):
    return call('GET', f'/admissions-pipeline/leads/{id}')['lead']


call('POST', '/auth/login', dict(username='qa_admin', password=manifest['password']))
cfg = call('GET', '/addStudent/config')['data']
tag = 'QA-ADMIT-' + uuid.uuid4().hex[:8]
payload = dict(student_name=tag, parent_name='Synthetic Parent', primary_phone='9876543210',
               class_interest=cfg['courses'][0], academic_year=cfg['academicYear'],
               stage='new', priority='warm', status='open', follow_up_date='2026-11-10')
id = call('POST', '/admissions-pipeline/leads', payload)['lead_id']
path = f'/admissions-pipeline/leads/{id}'
assert lead(id)['student_name'] == tag
call('PUT', path, {**payload, 'notes': 'Updated enquiry'})
call('PUT', path, {**payload, 'notes': 'Updated enquiry'})  # unchanged update remains successful
assert lead(id)['notes'] == 'Updated enquiry'
call('POST', '/admissions-pipeline/leads', {**payload, 'primary_phone': '+91 98765 43210'}, 409)
sibling = call('POST', '/admissions-pipeline/leads', {**payload, 'student_name': tag + ' Sibling'})['lead_id']
call('POST', path + '/archive', {'reason': 'Test'})
call('POST', '/admissions-pipeline/leads', payload, 409)
call('POST', path + '/restore', {})
assert lead(id)['status'] == 'open'
for invalid in ({'status': 'won'}, {'stage': 'invalid'}, {'student_name': '  '}, {'primary_phone': 'abc'}):
    call('POST', '/admissions-pipeline/leads', {**payload, **invalid}, 400)
call('PUT', path, {**payload, 'status': 'won'}, 400)
assert any(row['id'] == id for row in call('GET', '/admissions-pipeline/leads?q=' + tag)['leads'])

fp = path + '/followups'
first = dict(follow_up_date='2026-11-09', interaction_mode='Call', outcome='Interested',
             next_stage='contacted', next_follow_up_date='2026-11-11', remarks='First call')
call('POST', fp, first)
f1 = call('GET', fp)['followups'][0]['id']
second = {**first, 'next_stage': 'visit_scheduled', 'next_follow_up_date': '2026-11-12'}
call('POST', fp, second)
f2 = call('GET', fp)['followups'][0]['id']
call('PUT', f'/admissions-pipeline/followups/{f1}', {**first, 'next_follow_up_date': '2026-11-13'})
assert lead(id)['follow_up_date'] == '2026-11-12' and lead(id)['stage'] == 'visit_scheduled'
call('PUT', f'/admissions-pipeline/followups/{f2}', {**second, 'next_follow_up_date': '2026-11-14'})
assert lead(id)['follow_up_date'] == '2026-11-14'
call('PUT', f'/admissions-pipeline/followups/{f2}', {**second, 'outcome': 'Not Interested', 'next_follow_up_date': ''})
assert lead(id)['follow_up_date'] is None
call('DELETE', f'/admissions-pipeline/followups/{f2}')
assert lead(id)['follow_up_date'] == '2026-11-13' and lead(id)['stage'] == 'contacted'
call('DELETE', f'/admissions-pipeline/followups/{f1}')
assert lead(id)['follow_up_date'] == '2026-11-10' and lead(id)['stage'] == 'new'
assert call('GET', fp)['followups'] == []
for invalid in ({'next_follow_up_date': ''}, {'next_stage': 'bad'}, {'outcome': ''}, {'follow_up_date': 'bad'}, {'next_follow_up_date': '2026-11-01'}):
    call('POST', fp, {**first, **invalid}, 400)
call('POST', fp, first)
f1 = call('GET', fp)['followups'][0]['id']
closing = dict(close_status='won', admission_number=tag, class_interest=payload['class_interest'],
               joining_date='2026-11-09', application_fee_status='Paid',
               document_checklist=['Birth Certificate', 'Photos', 'Aadhaar / ID Proof'])
call('POST', path + '/close', {**closing, 'document_checklist': []}, 400)
call('POST', path + '/close', {**closing, 'document_checklist': ['Photos'] * 3}, 400)
call('POST', path + '/close', {**closing, 'admission_number': ''}, 400)
call('POST', path + '/close', {**closing, 'converted_student_id': 'FAKE'}, 400)
call('POST', path + '/close', closing)
call('POST', fp, first, 409)
call('POST', path + '/archive', {'reason': 'Won lead retention'})
call('POST', path + '/restore', {})
assert lead(id)['status'] == 'won'
lostpath = f'/admissions-pipeline/leads/{sibling}'
call('POST', lostpath + '/close', {'close_status': 'lost'}, 400)
call('POST', lostpath + '/close', {'close_status': 'lost', 'lost_reason': 'No Response'})
call('POST', lostpath + '/archive', {})
call('POST', lostpath + '/restore', {})
assert lead(sibling)['status'] == 'lost'

# Use the actual student schema; the API executes real student + fee inserts.
sys.path.insert(0, str(ROOT / 'backend'))
os.environ.setdefault('ERP_AUTH_SECRET', (ROOT / 'backend/.erp_auth_secret').read_text().strip())
from AddStudent import StudentPayload
student = {}
for name, field in StudentPayload.model_fields.items():
    if field.is_required():
        student[name] = 0 if field.annotation in (int, float) else ''
student.update(StudId=tag, StudAdmno=tag, StudName=tag, StudCourse=payload['class_interest'],
               StudSection=cfg['sections'][0], StudSex='Male', Studdobst='2015-01-01',
               Studdojst='2026-11-09', StudMobile=payload['primary_phone'])
call('POST', path + '/convert', {**student, 'StudAdmno': 'MISMATCH'}, 409)
assert not lead(id)['converted_student_id']
call('POST', path + '/convert', {**student, 'StudSection': 'INVALID'}, 400)
call('POST', lostpath + '/convert', student, 409)
with ThreadPoolExecutor(max_workers=2) as pool:
    conversions = list(pool.map(lambda _: client.post(path + '/convert', json=student), range(2)))
assert all(r.status_code == 200 for r in conversions), [(r.status_code, r.text[:200]) for r in conversions]
assert sum(bool(r.json().get('already_converted')) for r in conversions) == 1
assert lead(id)['converted_student_id'] == tag
checks.append(dict(check='concurrent conversion creates one student and one fee assignment', result='PASS'))
assert call('POST', path + '/convert', student)['already_converted']
call('POST', path + '/convert', {**student, 'StudId': tag + '2'}, 409)
call('POST', path + '/close', closing, 409)
conflict_id = call('POST', '/admissions-pipeline/leads', {**payload, 'student_name': tag + ' identity conflict'})['lead_id']
conflict_path = f'/admissions-pipeline/leads/{conflict_id}'
call('POST', conflict_path + '/close', {**closing, 'admission_number': tag + '-2'})
call('POST', conflict_path + '/convert', {**student, 'StudAdmno': tag + '-2'}, 409)
assert not lead(conflict_id)['converted_student_id']
call('DELETE', conflict_path)
students = call('POST', '/search/students', {'Stud_ID': tag})
assert len(students['data']) == 1 and students['data'][0]['Stud_ID'] == tag
profile = call('GET', '/studentDetailedView/profile/' + tag)
assert profile['data']['personal']['AdmnNo'] == tag
fees = profile['data']['fee_structures']
assert len({row['ID'] for row in fees}) == len(fees)
call('GET', '/admissions-pipeline/meta')
call('DELETE', lostpath)
call('GET', lostpath, expected=404)
call('DELETE', lostpath, expected=404)
call('DELETE', path)
call('GET', fp)  # cascaded history must be empty
assert call('GET', fp)['followups'] == []

race_payload = {**payload, 'student_name': tag + ' concurrent'}
with ThreadPoolExecutor(max_workers=2) as pool:
    responses = list(pool.map(lambda _: client.post('/admissions-pipeline/leads', json=race_payload), range(2)))
assert sorted(r.status_code for r in responses) == [200, 409]
race_id = next(r.json()['lead_id'] for r in responses if r.status_code == 200)
call('DELETE', f'/admissions-pipeline/leads/{race_id}')
checks.append(dict(check='concurrent duplicate prevention', result='PASS'))
other = httpx.Client(base_url=base + '/api', headers={'Host': 'school02.localhost'}, timeout=90)
assert other.post('/auth/login', json=dict(username='qa_admin', password=manifest['password'])).status_code == 200
assert other.get(f'/admissions-pipeline/leads/{id}').status_code == 404
checks.append(dict(check='cross-school lead isolation', result='PASS'))
assert httpx.get(base + '/api/admissions-pipeline/leads', headers={'Host':'inventory-qa.localhost'}).status_code == 401
checks.append(dict(check='unauthenticated access denied', result='PASS'))

result = dict(result='PASS', tag=tag, checks=len(checks), requests=checks,
              converted_student_id=tag, synthetic_database=tenant['database_name'])
(ROOT / 'artifacts/admissions-workflow-api-evidence.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps({k: v for k, v in result.items() if k != 'requests'}))
