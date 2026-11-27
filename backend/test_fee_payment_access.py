import os
os.environ.setdefault('ERP_AUTH_SECRET', 'fee-page-tests-only')
import unittest
from unittest.mock import MagicMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from AuthRouter import get_current_user
from FeePaymentAccess import require_fee_payment_access
import FeePaymentRouter as fees


class FeePaymentAccessTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(fees.router)
        self.user = dict(username='Accounts_bvs', role='staff', allowed_pages=['feepayment.html'])
        self.app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(self.app)

    def test_granted_staff_and_existing_roles_reach_handlers(self):
        for role in ['staff', 'Staff', 'faculty', 'examsmanager', 'librarian', 'warden', 'admin', 'cashier']:
            self.user['role'] = role
            self.user['allowed_pages'] = [] if role in {'admin', 'cashier'} else ['feepayment.html']
            with patch.object(fees, 'get_db_connection', return_value=None) as db:
                response = self.client.get('/api/feepayment/students?course=6&section=A')
            self.assertEqual(response.status_code, 500)  # Authorized; simulated DB outage.
            db.assert_called_once()
            self.assertEqual(self.user['role'], role)

    def test_missing_wrong_and_revoked_grants_are_denied(self):
        for pages in [[], ['feereports.html'], ['fakefeepayment.html']]:
            self.user['allowed_pages'] = pages
            with patch.object(fees, 'get_db_connection') as db:
                self.assertEqual(self.client.get('/api/feepayment/summary?stud_id=QA').status_code, 403)
            db.assert_not_called()
        self.user['allowed_pages'] = ['FeePayment.html']
        with patch.object(fees, 'get_db_connection', return_value=None):
            self.assertEqual(self.client.get('/api/feemaster/meta').status_code, 500)
        self.user['allowed_pages'] = []
        self.assertEqual(self.client.get('/api/feemaster/meta').status_code, 403)

    def test_parent_unknown_and_anonymous_are_denied(self):
        for role in ['parent', 'unknown']:
            self.user['role'] = role
            self.assertEqual(self.client.get('/api/feemaster/meta').status_code, 403)
        self.app.dependency_overrides.clear()
        self.assertEqual(self.client.get('/api/feemaster/meta').status_code, 401)

    def test_payment_submission_requires_page_grant(self):
        payload = dict(stud_id='QA', course='6', section='A', date='2026-11-07', time='12:00', paid_by='QA', details='Test', fine_amount=0, fine_type='', payments=[dict(fee_type='Tuition', amount=1)])
        with patch.object(fees, 'get_db_connection', return_value=None) as db:
            self.assertEqual(self.client.post('/api/feepayment/process-payment', json=payload).status_code, 500)
        db.assert_called_once()
        self.user['allowed_pages'] = []
        with patch.object(fees, 'get_db_connection') as db:
            self.assertEqual(self.client.post('/api/feepayment/process-payment', json=payload).status_code, 403)
        db.assert_not_called()

    def test_fee_type_delete_commits_with_audited_academic_year(self):
        self.user['role'] = 'admin'
        connection = MagicMock()
        cursor = connection.cursor.return_value
        cursor.fetchone.return_value = {'total': 1}
        cursor.fetchall.return_value = [{
            'ID': 9, 'Stud_ID': 'QA', 'Course': '6', 'Section': 'A', 'AcademicYear': '2026-2027',
            'Type': 'Tuition', 'Amount_Paid': 15, 'Fee_Reciept_No': 100,
        }]
        with patch.object(fees, 'get_db_connection', return_value=connection), \
                patch.object(fees, 'ensure_fee_audit_table'), patch.object(fees, 'log_fee_audit') as audit:
            response = self.client.delete('/api/feepayment/delete-structure-item', params={
                'course': '6', 'fee_type': 'Tuition', 'academic_year': '2026-2027',
            })

        self.assertEqual(response.status_code, 200, response.text)
        connection.commit.assert_called_once()
        connection.rollback.assert_not_called()
        self.assertEqual([call.kwargs['action'] for call in audit.call_args_list],
                         ['DELETE_TRANSACTION', 'DELETE_FEE_TYPE'])
        summary = audit.call_args.kwargs
        self.assertEqual(summary['academic_year'], '2026-2027')
        self.assertEqual(summary['payload']['academic_year'], '2026-2027')
        self.assertEqual(summary['payload']['deleted_transaction_count'], 1)

    def test_fee_page_shared_filter_endpoints_use_page_permission(self):
        import ast
        from pathlib import Path
        tree = ast.parse(Path(__file__).with_name('main.py').read_text(encoding='utf-8'))
        for name in ['get_initial_filters', 'get_dependent_filters']:
            function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == name)
            self.assertTrue(any(ast.unparse(default) == 'Depends(require_fee_filter_access)' for default in function.args.defaults))

    def test_receipt_sms_status_for_cashier_is_limited_to_their_send(self):
        self.user.update(role='cashier', id=7)
        connection = MagicMock()
        cursor = connection.cursor.return_value.__enter__.return_value
        cursor.fetchone.return_value = {'status': 'accepted', 'ack_message': ''}
        with patch.object(fees, 'get_db_connection', return_value=connection), patch('SmsBridgeRouter._ensure_bridge_tables'):
            response = self.client.get('/api/feepayment/receipt/123/sms-status')
        self.assertEqual(response.json(), {'status': 'accepted', 'ack_message': ''})
        query, args = cursor.execute.call_args.args
        self.assertIn('AND sender_id=%s', query)
        self.assertEqual(args, ('123', 'Fee Receipt 123', 7))

    def test_only_collection_routes_use_page_grant(self):
        expected = {'get_students', 'get_fee_summary', 'get_fee_receipt', 'process_payment', 'get_fee_master_meta', 'whatsapp_fee_reminder', 'send_fee_receipt_sms', 'fee_receipt_sms_status'}
        actual = {r.endpoint.__name__ for r in fees.router.routes if any(d.call is require_fee_payment_access for d in r.dependant.dependencies)}
        self.assertEqual(actual, expected)
        for method, path in [('delete', '/api/feepayment/delete-transaction/1'), ('get', '/api/feepayment/audit-logs'), ('get', '/api/feepayment/structure?course=6')]:
            with patch.object(fees, 'get_db_connection') as db:
                self.assertEqual(getattr(self.client, method)(path).status_code, 403)
            db.assert_not_called()


class FeeReportAccessTests(unittest.TestCase):
    def setUp(self):
        import main
        self.main = main
        self.app = FastAPI()
        for route in main.app.routes:
            if getattr(route, 'path', '').startswith('/api/frmFeesReport/'):
                self.app.add_api_route(route.path, route.endpoint, methods=route.methods, dependencies=route.dependencies)
        self.app.include_router(fees.router)
        self.user = dict(username='Accounts_bvs', role='staff', allowed_pages=['FeeReports.html'])
        self.app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(self.app)
        self.addCleanup(self.client.close)
        self.paths = ['/api/frmFeesReport/filters/initial', '/api/frmFeesReport/filters/dependent?course=ALL',
                      '/api/frmFeesReport/reports', '/api/frmFeesReport/summary']

    def test_report_only_grant_reaches_all_report_handlers_without_role_change(self):
        for role in ['staff', 'faculty', 'examsmanager', 'librarian', 'warden', 'admin', 'cashier']:
            self.user.update(role=role, allowed_pages=[] if role in {'admin', 'cashier'} else ['FeeReports.html'])
            for path in self.paths:
                with self.subTest(role=role, path=path), patch.object(self.main, 'get_db_connection', return_value=None) as db:
                    self.assertEqual(self.client.get(path).status_code, 200)
                    db.assert_called_once()  # Authorization passed, simulated database outage.
                self.assertEqual(self.user['role'], role)

    def test_absent_wrong_and_revoked_grants_cannot_read_reports(self):
        for pages in [[], ['FeePayment.html'], ['FakeFeeReports.html']]:
            self.user['allowed_pages'] = pages
            for path in self.paths[2:]:
                with patch.object(self.main, 'get_db_connection') as db:
                    self.assertEqual(self.client.get(path).status_code, 403)
                    db.assert_not_called()
        self.user['allowed_pages'] = ['FeeReports.html']
        with patch.object(self.main, 'get_db_connection', return_value=None):
            self.assertEqual(self.client.get(self.paths[2]).status_code, 200)
        self.user['allowed_pages'] = []
        self.assertEqual(self.client.get(self.paths[2]).status_code, 403)

    def test_report_grant_never_authorizes_payment_or_parent_and_anonymous_access(self):
        with patch.object(fees, 'get_db_connection') as db:
            self.assertEqual(self.client.get('/api/feepayment/summary?stud_id=QA').status_code, 403)
            db.assert_not_called()
        for role in ['parent', 'unknown']:
            self.user['role'] = role
            for path in self.paths:
                self.assertEqual(self.client.get(path).status_code, 403)
        self.app.dependency_overrides.clear()
        for path in self.paths:
            self.assertEqual(self.client.get(path).status_code, 401)


if __name__ == '__main__':
    unittest.main()
