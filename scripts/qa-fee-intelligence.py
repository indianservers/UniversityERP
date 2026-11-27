"""Read-only real-database reconciliation for the isolated QA school."""
import asyncio
import importlib.util
import json
import os
from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP
import sys

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('fee_qa', ROOT / 'scripts/qa-ten-schools.py')
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
setup.configure()
os.environ.update(ERP_COMPANY_STORE='sqlite', ERP_BACKUP_SCHEDULER_DISABLED='true', ERP_HOMEWORK_REMINDERS_DISABLED='true')
from fastapi.testclient import TestClient
from fastapi import HTTPException
from main import app
import database
from FeePaymentAccess import require_fee_intelligence_access


def cents(value):
    return int((Decimal(str(value or 0)) * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def run():
    manifest = json.loads((setup.STATE / 'manifest.json').read_text())
    tenant = manifest['schools'][0]['tenant']
    assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
    config = database.refresh_db_config()
    assert config['host'] in {'127.0.0.1', 'localhost'}
    checks = []
    def check(name, result):
        checks.append({'name': name, 'passed': bool(result)})
        assert result, name
    with TestClient(app, base_url='http://school01.localhost', raise_server_exceptions=False) as client:
        check('unauthenticated snapshot denied', client.get('/api/fee-intelligence/snapshot').status_code == 401)
        check('authenticate QA administrator', client.post('/api/auth/login', json={'username':'qa_admin','password':manifest['password']}).status_code == 200)
        response = client.get('/api/fee-intelligence/snapshot')
        check('authenticated read-only snapshot loads', response.status_code == 200)
        snapshot = response.json()
        out = ROOT / 'artifacts/fee-intelligence-qa'
        out.mkdir(parents=True, exist_ok=True)
        (out / 'snapshot.json').write_text(json.dumps(snapshot), encoding='utf8')
        conn = database.mysql.connector.connect(**{**{k: config[k] for k in ('host','port','user','password')}, 'database':tenant['database_name']})
        try:
            cursor = conn.cursor(dictionary=True)
            year = snapshot['academic_year']
            cursor.execute('SELECT * FROM fees_feestransactions WHERE AcademicYear=%s', (year,))
            payments = cursor.fetchall()
            cursor.execute('SELECT * FROM fees_refunds WHERE Academic_Year=%s', (year,))
            refunds = cursor.fetchall()
            cursor.execute('SELECT * FROM fee_consessions WHERE AcademicYear=%s', (year,))
            concessions = cursor.fetchall()
            cursor.execute('SELECT * FROM fees_studentfeesstructure WHERE AcademicYear=%s', (year,))
            structures = cursor.fetchall()
            count_before = (len(payments), len(refunds), len(concessions), len(structures))
            check('one transaction line per source payment or refund', len(snapshot['transactions']) == len(payments) + len(refunds))
            check('all payment IDs represented exactly once', {row['id'] for row in snapshot['transactions'] if row['kind']=='Payment'} == {'P-'+str(row['ID']) for row in payments})
            check('cash receipts reconcile directly to stored source lines', sum(row['received'] for row in snapshot['accounts']) == sum(cents(row['Amount_Paid']) for row in payments))
            check('refund cash outflows reconcile directly to stored source lines', sum(row['refunds'] for row in snapshot['accounts']) == sum(cents(row['Amount']) for row in refunds))
            check('concessions reconcile directly to stored source lines', sum(row['concession'] for row in snapshot['accounts']) == sum(cents(row['Amount']) for row in concessions))
            for index, account in enumerate(snapshot['accounts']):
                check(f'account {index} demand identity', account['gross'] - account['concession'] == account['net'])
                check(f'account {index} net cash identity', account['received'] - account['refunds'] == account['paid'])
                check(f'account {index} balance identity', account['net'] - account['paid'] == account['outstanding'] - account['advance'])
                check(f'account {index} cannot owe and hold credit simultaneously', not (account['outstanding'] and account['advance']))
            # Cross-check the first 20 live assigned accounts against the existing
            # cashier summary rather than recomputing its fee applicability here.
            sampled = []
            for account in snapshot['accounts']:
                if account['assigned'] and account['active'] and account['id'] not in sampled:
                    sampled.append(account['id'])
                if len(sampled) == 20: break
            for sid in sampled:
                summary = client.get('/api/feepayment/summary', params={'stud_id':sid,'academic_year':year})
                check('cashier summary available '+sid, summary.status_code == 200)
                by_head = {row['FeeType']:row for row in summary.json()['fee_data']}
                for account in [row for row in snapshot['accounts'] if row['id']==sid and row['head'] in by_head]:
                    source = by_head[account['head']]
                    check('cashier gross agrees '+account['key'], account['gross'] == cents(source['TotalFee']))
            repeated = client.get('/api/fee-intelligence/snapshot').json()
            check('refresh does not duplicate balances or receipts', repeated['accounts'] == snapshot['accounts'] and repeated['transactions'] == snapshot['transactions'])
            for table, field, expected in [('fees_feestransactions','AcademicYear',count_before[0]),('fees_refunds','Academic_Year',count_before[1]),('fee_consessions','AcademicYear',count_before[2]),('fees_studentfeesstructure','AcademicYear',count_before[3])]:
                cursor.execute(f'SELECT COUNT(*) AS count FROM {table} WHERE {field}=%s', (year,))
                check('analytics does not write '+table, cursor.fetchone()['count']==expected)
        finally:
            conn.close()
        # Permission dependency used by the real endpoint: no page grant never
        # inherits access merely because the person can sign in.
        for role in ('staff','faculty','examsmanager','librarian','warden','parent'):
            try: asyncio.run(require_fee_intelligence_access({'role':role,'allowed_pages':[]}))
            except HTTPException as exc: check(role+' without grant denied', exc.status_code==403)
            else: check(role+' without grant denied', False)
        for role in ('admin','cashier','staff','faculty','librarian'):
            allowed=[] if role in ('admin','cashier') else ['FeeIntelligence.html']
            check(role+' explicit report access accepted', bool(asyncio.run(require_fee_intelligence_access({'role':role,'allowed_pages':allowed}))))
        with TestClient(app, base_url='http://school02.localhost', raise_server_exceptions=False) as other:
            check('school1 session cannot read school2 ledger', other.get('/api/fee-intelligence/snapshot', cookies=client.cookies).status_code in (401,403))
    report={'layer':'authenticated API + independent MySQL reads; existing synthetic QA records; no financial writes', 'checks':checks, 'passed':sum(row['passed'] for row in checks), 'failed':sum(not row['passed'] for row in checks),
            'rows':{'accounts':len(snapshot['accounts']),'transactions':len(snapshot['transactions'])}, 'totals_paise':{field:sum(row[field] for row in snapshot['accounts']) for field in ('gross','concession','net','received','refunds','paid','outstanding','advance')}}
    (out/'reconciliation.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    print(json.dumps({key:report[key] for key in ('passed','failed','rows','totals_paise')}))

if __name__ == '__main__': run()
