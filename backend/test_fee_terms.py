import sqlite3
import unittest
from decimal import Decimal

from fastapi import HTTPException
from pydantic import ValidationError

from FeeTerms import (
    ConcessionTerms, active_concession_sql, approval_decision, concession_amount, installment_position,
)


class FeeTermsTests(unittest.TestCase):
    def test_installments_split_cents_and_track_partial_payment(self):
        self.assertEqual(installment_position(100, 0, 0, 3), (3, 1, 33.34))
        self.assertEqual(installment_position(100, 20, 0, 3), (3, 1, 13.34))
        self.assertEqual(installment_position(100, 33.34, 0, 3), (3, 2, 33.33))
        self.assertEqual(installment_position(100, 70, 30, 3), (3, None, 0))

    def test_percentage_and_date_validation(self):
        self.assertEqual(concession_amount(25, "percentage", 100.02), Decimal("25.01"))
        for terms in (
            dict(amount=101, mode="percentage"),
            dict(amount=10, valid_from="2026-12-01", valid_to="2026-11-30"),
        ):
            with self.subTest(terms=terms), self.assertRaises(ValidationError):
                ConcessionTerms(**terms)

    def test_approval_cannot_be_bypassed_or_attributed_to_another_user(self):
        existing = {"ApprovalRequired": True}
        cashier = {"role": "cashier", "username": "cashier"}
        admin = {"role": "admin", "username": "admin"}
        pending = ConcessionTerms(amount=10, approval_required=False)
        self.assertEqual(approval_decision(pending, existing, cashier), (True, "pending", None))
        decision = ConcessionTerms(amount=10, approval_status="approved", approved_by="someone-else")
        with self.assertRaises(HTTPException) as caught:
            approval_decision(decision, existing, cashier)
        self.assertEqual(caught.exception.status_code, 403)
        self.assertEqual(approval_decision(decision, existing, admin), (True, "approved", "admin"))

    def test_only_approved_concessions_in_inclusive_date_range_are_active(self):
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE concessions (ID, ApprovalStatus, ValidFrom, ValidTo)")
            db.executescript("""
                INSERT INTO concessions VALUES
                (1, 'approved', NULL, NULL),
                (2, 'approved', CURRENT_DATE, CURRENT_DATE),
                (3, 'approved', DATE(CURRENT_DATE, '+1 day'), NULL),
                (4, 'approved', NULL, DATE(CURRENT_DATE, '-1 day')),
                (5, 'pending', NULL, NULL),
                (6, 'rejected', NULL, NULL);
            """)
            rows = db.execute(f"SELECT ID FROM concessions c WHERE {active_concession_sql('c')} ORDER BY ID").fetchall()
        self.assertEqual(rows, [(1,), (2,)])
