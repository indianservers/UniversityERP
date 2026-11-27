import asyncio
import json
import os
import unittest
from contextlib import ExitStack
from unittest.mock import MagicMock, patch

os.environ.setdefault("ERP_AUTH_SECRET", "test-only-audit-fixes-secret")

from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request

import AuthRouter as auth
import FeePaymentRouter as fees
from main import app, require_completed_school_setup


async def request_app(method, path, payload=None, headers=()):
    """Exercise HTTP routing and dependencies without startup or a live database."""
    body = json.dumps(payload).encode() if payload is not None else b""
    messages = []
    received = False

    async def receive():
        nonlocal received
        if not received:
            received = True
            return {"type": "http.request", "body": body, "more_body": False}
        await asyncio.Event().wait()

    async def send(message):
        messages.append(message)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
        "method": method, "scheme": "http", "path": path, "raw_path": path.encode(),
        "query_string": b"", "root_path": "", "server": ("localhost", 80),
        "client": ("127.0.0.1", 12345),
        "headers": [(b"host", b"localhost"), (b"content-type", b"application/json"), *headers],
    }
    await asyncio.wait_for(app(scope, receive, send), timeout=10)
    status = next(m["status"] for m in messages if m["type"] == "http.response.start")
    return status


class AuthorizationRegressionTests(unittest.IsolatedAsyncioTestCase):
    async def test_allowed_page_referer_cannot_grant_admin_access(self):
        check = auth.require_roles("admin")
        user = {"username": "teacher", "role": "faculty", "allowed_pages": ["index.html"]}
        for referer in ["", "https://school.example/index.html", "https://other.example/index.html"]:
            with self.subTest(referer=referer):
                request = Request({"type": "http", "headers": [(b"referer", referer.encode())]})
                with self.assertRaises(HTTPException) as raised:
                    await check(request=request, user=user)
                self.assertEqual(raised.exception.status_code, 403)

    async def test_explicit_role_and_admin_still_have_access(self):
        check = auth.require_roles("cashier")
        request = Request({"type": "http", "headers": []})
        for role in ["cashier", "admin"]:
            user = {"role": role}
            self.assertIs(await check(request=request, user=user), user)

    async def test_destructive_routes_reject_non_admin_and_anonymous_requests(self):
        routes = [
            ("DELETE", "/api/editStudent/delete/AUDIT", None),
            ("POST", "/api/editStudent/restore/1", None),
            ("POST", "/api/admin/settings/course", {"data": {}}),
            ("DELETE", "/api/admin/settings/course/1", None),
            ("POST", "/api/admin/currentAcademicYear", {"data": {}}),
            ("POST", "/api/admin/danger/deleteCourseStudents", {"data": {"Course": "AUDIT"}}),
            ("POST", "/api/admin/school-profile", None),
        ]
        previous = dict(app.dependency_overrides)
        try:
            with patch.dict(os.environ, {"MULTI_TENANT_MODE": "false"}), \
                 patch("database.get_db_connection", side_effect=AssertionError("Unexpected database access")):
                for role in [None, "faculty", "cashier"]:
                    if role is None:
                        app.dependency_overrides.pop(auth.get_current_user, None)
                    else:
                        async def current_user():
                            return {"role": role, "username": "audit", "allowed_pages": ["index.html"]}
                        app.dependency_overrides[auth.get_current_user] = current_user
                    for method, path, payload in routes:
                        with self.subTest(role=role, path=path):
                            status = await request_app(method, path, payload, [(b"referer", b"http://localhost/index.html")])
                            self.assertEqual(status, 401 if role is None else 403)
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)


class PaymentValidationRegressionTests(unittest.TestCase):
    def payload(self, payments, fine_amount=0):
        return dict(
            stud_id="AUDIT", course="1", section="A", academic_year="2026-2027",
            date="2026-10-20", time="10:00", paid_by="audit", details="",
            fine_amount=fine_amount, fine_type="Late Fee", payments=payments,
        )

    def test_negative_and_nonfinite_amounts_are_rejected(self):
        for amount in [-90, float("nan"), float("inf"), float("-inf")]:
            with self.subTest(amount=amount):
                with self.assertRaises(ValidationError):
                    fees.PaymentPayload(**self.payload([
                        {"fee_type": "Tuition", "amount": 100},
                        {"fee_type": "Tuition", "amount": amount},
                    ]))
                with self.assertRaises(ValidationError):
                    fees.PaymentPayload(**self.payload([{"fee_type": "Tuition", "amount": 100}], amount))

    def test_empty_and_zero_payments_are_rejected(self):
        for payments in [[], [{"fee_type": "Tuition", "amount": 0}]]:
            with self.subTest(payments=payments), self.assertRaises(ValidationError):
                fees.PaymentPayload(**self.payload(payments))

    def test_audit_matches_inserted_fee_and_fine_totals(self):
        for payments, fine in [
            ([{"fee_type": "Tuition", "amount": 100}, {"fee_type": "Transport", "amount": 50}], 10),
            ([{"fee_type": "Tuition", "amount": 0}, {"fee_type": "Transport", "amount": 50}], 0),
            ([], 25),
        ]:
            with self.subTest(payments=payments, fine=fine), ExitStack() as stack:
                conn = MagicMock()
                cursor = conn.cursor.return_value
                cursor.fetchone.side_effect = [{"Stud_Name": "Audit student"}, {"Stud_ID": "AUDIT"}]
                stack.enter_context(patch.object(fees, "get_db_connection", return_value=conn))
                for helper in ["ensure_fee_audit_table", "ensure_fee_counters_table", "ensure_fee_transaction_extensions"]:
                    stack.enter_context(patch.object(fees, helper))
                stack.enter_context(patch.object(fees, "_next_fee_counter", side_effect=range(1, 20)))
                stack.enter_context(patch.object(fees, "_get_student_fee_position", return_value={"expected": 1000, "balance": 1000}))
                audit = stack.enter_context(patch.object(fees, "log_fee_audit"))
                result = fees.process_payment(fees.PaymentPayload(**self.payload(payments, fine)), {"role": "cashier"})
                amounts = [c.args[1][5] for c in cursor.execute.call_args_list if "INSERT INTO fees_feestransactions" in c.args[0]]
                self.assertEqual(result["status"], "success")
                self.assertTrue(amounts)
                self.assertEqual(audit.call_args.kwargs["amount"], sum(amounts))
                conn.start_transaction.assert_called_once_with(isolation_level="READ COMMITTED")
                self.assertEqual(conn.commit.call_count, 2)  # setup boundary, then payment

    def test_overpayment_still_rolls_back_without_receipt(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.side_effect = [{"Stud_Name": "Audit student"}, {"Stud_ID": "AUDIT"}]
        with ExitStack() as stack:
            stack.enter_context(patch.object(fees, "get_db_connection", return_value=conn))
            for helper in ["ensure_fee_audit_table", "ensure_fee_counters_table", "ensure_fee_transaction_extensions"]:
                stack.enter_context(patch.object(fees, helper))
            counter = stack.enter_context(patch.object(fees, "_next_fee_counter"))
            stack.enter_context(patch.object(fees, "_get_student_fee_position", return_value={"expected": 100, "balance": 50}))
            with self.assertRaises(HTTPException) as raised:
                fees.process_payment(fees.PaymentPayload(**self.payload([{"fee_type": "Tuition", "amount": 100}])), {"role": "cashier"})
            self.assertEqual(raised.exception.status_code, 400)
            counter.assert_not_called()
            conn.start_transaction.assert_called_once_with(isolation_level="READ COMMITTED")
            conn.commit.assert_called_once()  # only the pre-payment setup boundary
            conn.rollback.assert_called_once()


class PaymentHttpRegressionTests(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_payments_return_422_before_database_access(self):
        async def cashier():
            return {"username": "audit", "role": "cashier"}

        previous = dict(app.dependency_overrides)
        app.dependency_overrides[auth.get_current_user] = cashier
        # This case tests payload validation after a school has completed setup.
        # Keep the setup dependency from reading the developer's default DB.
        app.dependency_overrides[require_completed_school_setup] = lambda: None
        try:
            with patch.dict(os.environ, {"MULTI_TENANT_MODE": "false"}), \
                 patch.object(fees, "get_db_connection") as database:
                for payments, fine in [
                    ([], 0),
                    ([{"fee_type": "Tuition", "amount": 0}], 0),
                    ([{"fee_type": "Tuition", "amount": 100}, {"fee_type": "Tuition", "amount": -90}], 0),
                    ([{"fee_type": "Tuition", "amount": 100}], -10),
                ]:
                    with self.subTest(payments=payments, fine=fine):
                        payload = PaymentValidationRegressionTests().payload(payments, fine)
                        self.assertEqual(await request_app("POST", "/api/feepayment/process-payment", payload), 422)
                database.assert_not_called()
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)


if __name__ == "__main__":
    unittest.main()
