"""Read-only API contract tests using an isolated in-memory SQL adapter, never a school DB."""
import csv
import io
import os
import re
import sqlite3
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

os.environ.setdefault('ERP_AUTH_SECRET', 'fee-audit-test-only-secret')
from fastapi import FastAPI
from fastapi.testclient import TestClient
from AuthRouter import get_current_user
import FeeAuditAnalytics as audit


class Cursor:
    def __init__(self, db):
        self.db = db
        self.rows = []

    def execute(self, sql, params=()):
        assert sql.lstrip().split()[0].upper() in ('SELECT', 'SHOW'), sql
        if sql.startswith('SHOW TABLES'):
            self.rows = [{'table': 'fees_audit_log'}]
            return
        sql = sql.replace('%s', '?').replace('<=>', 'IS')
        sql = sql.replace('DATE_SUB(DATE(a.created_at), INTERVAL WEEKDAY(a.created_at) DAY)', 'WEEK_START(a.created_at)')
        result = self.db.execute(sql, params)
        self.rows = [dict(row) for row in result.fetchall()]

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None

    def fetchall(self):
        rows, self.rows = self.rows, []
        return rows


class Connection:
    def __init__(self, db):
        self.db = db

    def cursor(self, **kwargs):
        return Cursor(self.db)

    def start_transaction(self, **kwargs):
        assert kwargs == {'consistent_snapshot': True, 'readonly': True}

    def rollback(self):
        pass

    def close(self):
        pass


class AuditTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:', check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.create_function('DATE_FORMAT', 2, lambda value, pattern: datetime.fromisoformat(value).strftime(pattern))
        self.db.create_function('HOUR', 1, lambda value: datetime.fromisoformat(value).hour)
        self.db.create_function('WEEK_START', 1, lambda value: (datetime.fromisoformat(value) - timedelta(days=datetime.fromisoformat(value).weekday())).date().isoformat())
        fields = ','.join(c + (' INTEGER PRIMARY KEY' if c == 'id' else ' REAL' if c == 'amount' else ' TEXT') for c in audit.COLUMNS + ['payload_json'])
        self.db.execute(f'CREATE TABLE fees_audit_log ({fields})')
        self.app = FastAPI()
        self.app.include_router(audit.router)
        self.user = {'username': 'tester', 'role': 'admin'}
        self.app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(self.app)
        self.mock = patch.object(audit, 'get_db_connection', side_effect=lambda: Connection(self.db))
        self.mock.start()
        self.addCleanup(self.mock.stop)
        self.addCleanup(self.db.close)
        self.addCleanup(self.client.close)

    def add(self, **changes):
        row = dict(action='PROCESS_PAYMENT', entity_type='transaction', entity_id='1', stud_id='S1',
                   academic_year='2026-2027', course='VII', section='A', fee_type='Tuition', amount=1000,
                   receipt_no='1409', remarks='Fee received', actor_username='Accounts', actor_role='cashier',
                   actor_ip='127.0.0.1', created_at='2026-11-09 12:26:33', payload_json=None)
        row.update(changes)
        self.db.execute(f"INSERT INTO fees_audit_log ({','.join(row)}) VALUES ({','.join('?' for _ in row)})", tuple(row.values()))
        self.db.commit()

    def get(self, query=''):
        response = self.client.get('/api/feepayment/audit-dashboard' + query)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers['cache-control'], 'no-store')
        return response.json()

    def test_empty_and_unavailable_history(self):
        data = self.get()
        self.assertEqual(data['total'], 0)
        self.assertEqual(data['logs'], [])
        with patch.object(audit, 'ready', return_value=False):
            self.assertTrue(self.get()['unavailable'])

    def test_large_history_paginated_with_reconciled_charts_and_export(self):
        for n in range(1050):
            self.add(entity_id=str(n), amount=n)
        for _ in range(3):
            self.add(action='PROCESS_REFUND', amount=50)
        d = self.get('?limit=25&offset=1000')
        self.assertEqual(len(d['logs']), 25)
        self.assertEqual(d['total'], 1053)
        self.assertEqual(sum(x['count'] for x in d['trend']), 1053)
        self.assertEqual(sum(x['count'] for x in d['categories']), 1053)
        response = self.client.get('/api/feepayment/audit-dashboard/export?category=refunds')
        self.assertEqual(response.status_code, 200)
        rows = list(csv.DictReader(io.StringIO(response.text.lstrip('\ufeff'))))
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]['action'], 'PROCESS_REFUND')

    def test_combined_filters_search_and_sql_injection(self):
        self.add(remarks='Search match <script>')
        self.add(course='VIII')
        self.add(academic_year='2025-2026')
        d = self.get('?course=VII&section=A&academic_year=2026-2027&amount_min=900&amount_max=1100&q=Search&actor_username=Accounts&receipt_no=1409&actor_ip=127.0.0.1')
        self.assertEqual(d['total'], 1)
        self.assertIn('<script>', d['logs'][0]['remarks'])  # Frontend must escape, never strip history.
        self.assertEqual(self.get("?stud_id=' OR 1=1 --")['total'], 0)
        self.assertEqual(self.client.get('/api/feepayment/audit-dashboard?sort=id;DROP TABLE fees_audit_log').status_code, 422)

    def test_inclusive_dates_previous_period_and_calendar_buckets(self):
        for timestamp in ['2026-11-08 23:59:59','2026-11-09 00:00:00','2026-11-09 23:59:59','2026-11-10 00:00:00']:
            self.add(created_at=timestamp)
        d = self.get('?start=2026-11-09&end=2026-11-09')
        self.assertEqual(d['total'], 2)
        self.assertEqual(sum(x['count'] for x in d['previous']), 1)
        self.assertEqual(self.get('?bucket=weekly')['trend'][0]['period'], '2026-11-02')
        self.assertEqual(self.get('?bucket=monthly')['trend'][0]['period'], '2026-11-01')
        # Offset suffixes cannot silently shift a database-session calendar boundary.
        self.assertEqual(self.get('?start=2026-11-09T00:00:00%2B05:30')['total'], 3)

    def test_risk_rules_missing_fields_and_repeated_edits(self):
        self.add(action='UPDATE_TRANSACTION', amount=6000)
        self.add(action='UPDATE_TRANSACTION', amount=200)
        self.add(action='DELETE_TRANSACTION', amount=100)
        self.add(actor_username=None, actor_ip=None, entity_id=None, stud_id=None)
        self.add(created_at='2026-11-09 23:00:00')
        d = self.get('?business_start=8&business_end=18')
        counts = {r['rule']: r['count'] for r in d['insights']}
        self.assertEqual(counts, dict(high_edit=1, repeat_edit=2, cancellation=1, missing=1, outside_hours=1))
        self.assertEqual(self.get('?risk=High')['total'], 2)
        self.assertEqual(self.get('?rule=repeat_edit')['total'], 2)
        self.assertEqual(self.get('?exceptions=true')['total'], 4)

    def test_receipt_reuse_across_years_and_students_does_not_link(self):
        self.add(id=1)
        self.add(id=2, entity_id='2')
        self.add(id=3, academic_year='2025-2026')
        self.add(id=4, stud_id='S2')
        response = self.client.get('/api/feepayment/audit-dashboard/1')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([r['id'] for r in response.json()['related']], [2])
        self.assertEqual(self.client.get('/api/feepayment/audit-dashboard/999').status_code, 404)

    def test_monetary_values_do_not_double_count_concession_edits(self):
        self.add(action='ADD_CONCESSION', amount=100)
        self.add(action='UPDATE_CONCESSION', amount=150)
        self.add(action='DELETE_CONCESSION', amount=150)
        self.add(amount=None)
        groups = {r['category']: r for r in self.get()['categories']}
        self.assertEqual(groups['concessions']['count'], 3)
        self.assertEqual(groups['concessions']['amount'], 100)
        self.assertEqual(groups['payments']['missing_amount'], 1)

    def test_export_cap_and_spreadsheet_formula_escaping(self):
        self.add(remarks='  =HYPERLINK("https://example.com")')
        response = self.client.get('/api/feepayment/audit-dashboard/export')
        rows = list(csv.DictReader(io.StringIO(response.text.lstrip('\ufeff'))))
        self.assertTrue(rows[0]['remarks'].startswith("'"))
        with patch.object(Cursor, 'fetchone', return_value={'count':10001}):
            with patch.object(audit, 'ready', return_value=True):
                self.assertEqual(self.client.get('/api/feepayment/audit-dashboard/export').status_code, 422)

    def test_validation_and_database_failure(self):
        for query in ['start=2026-11-10&end=2026-11-09','amount_min=100&amount_max=10','limit=201','offset=-1','business_start=8','business_start=18&business_end=8','risk=Critical']:
            self.assertEqual(self.client.get('/api/feepayment/audit-dashboard?' + query).status_code, 422, query)
        with patch.object(audit, 'get_db_connection', return_value=None):
            self.assertEqual(self.client.get('/api/feepayment/audit-dashboard').status_code, 503)

    def test_authorization_and_read_only_methods(self):
        for role in ['staff','faculty','student']:
            self.user['role'] = role
            for path in ['', '/export', '/1']:
                self.assertEqual(self.client.get('/api/feepayment/audit-dashboard' + path).status_code, 403)
        self.app.dependency_overrides.clear()
        self.assertEqual(self.client.get('/api/feepayment/audit-dashboard').status_code, 401)
        for method in ['post','put','patch','delete']:
            self.assertEqual(getattr(self.client, method)('/api/feepayment/audit-dashboard/1').status_code, 405)

    def test_only_admin_reset_center_can_reset_fee_audit(self):
        import AdminResetCenterRouter as reset
        from fastapi import HTTPException
        self.app.include_router(reset.router)
        action = reset.RESET_ACTIONS['fee_transactions']
        self.assertIn('fees_audit_log', [op.table for op in action.operations])
        path = '/api/admin-reset-center/actions/fee_transactions/execute'
        body = dict(typed_confirmation=action.confirmation, final_confirmation=True)
        for role in ['cashier', 'staff', 'faculty', 'student']:
            self.user['role'] = role
            with patch.object(reset, '_conn') as db:
                self.assertEqual(self.client.post(path, json=body).status_code, 403)
                db.assert_not_called()
        self.user['role'] = 'admin'
        with patch.object(reset, '_conn') as db:
            self.assertEqual(self.client.post(path, json={**body, 'final_confirmation':False}).status_code, 400)
            self.assertEqual(self.client.post(path, json={**body, 'typed_confirmation':'wrong'}).status_code, 400)
            db.assert_not_called()
        with patch.object(reset, '_conn', side_effect=HTTPException(503, 'Isolated test: no database')) as db:
            self.assertEqual(self.client.post(path, json=body).status_code, 503)
            db.assert_called_once()  # Authorized admin reaches existing backup/reset flow; never execute it in tests.


if __name__ == '__main__':
    unittest.main()
