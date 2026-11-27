"""Local QA-only cash ledger races and precision; no real payments or messages."""
import importlib.util
import json
from pathlib import Path
import secrets
import sys
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('qa_setup', Path(__file__).with_name('qa-ten-schools.py'))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
setup.configure()
from fastapi.testclient import TestClient
from main import app
from AddStudent import StudentPayload


def run(school):
    manifest = json.loads((setup.STATE / 'manifest.json').read_text())
    tenant = manifest['schools'][school-1]['tenant']
    assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_' + manifest['run'] + '_')
    tag = f'PAY{school}-' + secrets.token_hex(4)
    client = TestClient(app, base_url=f'http://school{school:02d}.localhost', raise_server_exceptions=False)
    results = []
    def check(name, condition):
        results.append({'check': name, 'passed': bool(condition)})
    def summary(sid):
        return client.get('/api/feepayment/summary', params={'stud_id': sid, 'academic_year': '2026-27'}).json()
    def transactions(sid):
        return client.get('/api/feepayment/transactions-list', params={'stud_id': sid, 'academic_year': '2026-27'}).json()['transactions']
    def pay(sid, amount):
        return client.post('/api/feepayment/process-payment', json={
            'stud_id': sid, 'course': 'Class 6', 'section': 'A', 'academic_year': '2026-27',
            'date': '2026-11-06', 'time': '10:00:00', 'paid_by': 'Synthetic QA', 'payment_mode': 'Cash',
            'details': 'TEST RECEIPT; no real funds', 'fine_amount': 0, 'fine_type': '',
            'payments': [{'fee_type': 'Term 1', 'amount': amount}]})
    try:
        check('admin login', client.post('/api/auth/login', json={'username': 'qa_admin', 'password': manifest['password']}).status_code == 200)
        for suffix in ('A', 'B'):
            sid = tag + suffix
            payload = {k: '' for k, f in StudentPayload.model_fields.items() if f.is_required()}
            payload.update(StudId=sid, StudAdmno=sid, StudName=sid, StudCourse='Class 6', StudSection='A',
                           StudSex='Male', Studdobst='2014-06-01', Studdojst='2026-06-01', StudAnnIncome=0,
                           Studprivate=0, StudHostler=0, Studrating=3, StudMobile='', Studemail='',
                           StudSeatType='Regular', Batch='2026-27', AcademicDetails=[])
            check('create synthetic student ' + suffix, client.post('/api/addStudent/save', json=payload).status_code == 200)
        a, b = tag + 'A', tag + 'B'
        with patch('WhatsAppFees.enqueue_fee', return_value=None), patch('WhatsAppFees.dispatch_fee', return_value='excluded'):
            check('decimal payment 0.10 accepted', pay(a, .1).status_code == 200)
            check('decimal payment 0.20 accepted', pay(a, .2).status_code == 200)
            head = next(r for r in summary(a)['fee_data'] if r['FeeType'] == 'Term 1')
            check('decimal ledger reconciles', round(float(head['Balance']), 2) == 8999.70)
            with ThreadPoolExecutor(max_workers=12) as pool:
                responses = list(pool.map(lambda _: pay(b, 1000), range(12)))
            check('race has nine accepted and three rejected payments', sum(r.status_code == 200 for r in responses) == 9 and sum(r.status_code == 400 for r in responses) == 3)
            head = next(r for r in summary(b)['fee_data'] if r['FeeType'] == 'Term 1')
            check('race final balance zero', float(head['Balance']) == 0)
            rows = transactions(b)
            check('race ledger has exactly nine payments', len(rows) == 9)
            check('race receipts unique', len({r['Fee_Reciept_No'] for r in rows}) == 9)
            all_rows = rows + transactions(a)
            check('receipts unique across students', len({r['Fee_Reciept_No'] for r in all_rows}) == len(all_rows))
    finally:
        client.close()
        data = {'school': school, 'fixture': tag, 'layer': 'authenticated API + MySQL; not browser', 'results': results,
                'passed': sum(r['passed'] for r in results), 'failed': sum(not r['passed'] for r in results)}
        setup.save(ROOT / 'artifacts/checklist-180' / f'fees-school{school}-{tag}.json', data)
        print(json.dumps({'school': school, 'passed': data['passed'], 'failed': [r['check'] for r in results if not r['passed']]}), flush=True)
    return not data['failed']


if __name__ == '__main__':
    outcomes = [run(number) for number in (1, 2, 3)]
    sys.exit(0 if all(outcomes) else 1)
