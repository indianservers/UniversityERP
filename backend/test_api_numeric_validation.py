import os
import unittest
from unittest.mock import patch

os.environ.setdefault("ERP_AUTH_SECRET", "test-only-api-numeric-secret")

from pydantic import ValidationError
from CashbookRouter import CashbookEntryPayload, _normalize_payload
from InventoryRouter import (
    ItemPayload, PurchaseLinePayload, SaleLinePayload, _iso_date,
    _validate_date_range, calculate_line,
)
from test_audit_fixes import request_app
from main import app, require_completed_school_setup
from AuthRouter import get_current_user


class NumericValidationTests(unittest.TestCase):
    def test_nonfinite_financial_values_are_rejected(self):
        cases = [
            (CashbookEntryPayload, dict(entry_type="income", entry_date="2026-11-06", amount=1), ["amount"]),
            (ItemPayload, dict(item_name="Book"), ["reorder_level"]),
            (PurchaseLinePayload, dict(item_id=1, quantity=1, unit_cost=1), ["quantity", "unit_cost", "tax_rate", "discount"]),
            (SaleLinePayload, dict(item_id=1, quantity=1, unit_price=1), ["quantity", "unit_price", "tax_rate", "discount"]),
        ]
        for model, payload, fields in cases:
            for field in fields:
                for value in [float("nan"), float("inf"), float("-inf")]:
                    with self.subTest(model=model.__name__, field=field, value=value):
                        with self.assertRaises(ValidationError):
                            model(**{**payload, field: value})

    def test_quantities_cannot_round_to_zero(self):
        for model, price in [(PurchaseLinePayload, "unit_cost"), (SaleLinePayload, "unit_price")]:
            with self.subTest(model=model.__name__):
                with self.assertRaises(ValidationError):
                    model(item_id=1, quantity=0.0001, **{price: 100})
                line = model(item_id=1, quantity=0.001, **{price: 100})
                self.assertGreater(calculate_line(line.quantity, 100, 0, 0)["quantity"], 0)

    def test_dates_are_canonical_before_storage_and_comparison(self):
        self.assertEqual(_iso_date("20261106", "Date"), "2026-11-06")
        self.assertEqual(_validate_date_range("20261101", "2026-11-06"), ("2026-11-01", "2026-11-06"))
        payload = CashbookEntryPayload(entry_type="income", entry_date="20261106", amount=1)
        self.assertEqual(_normalize_payload(payload)["entry_date"], "2026-11-06")


class NumericHttpTests(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_numbers_fail_before_database_access(self):
        async def admin():
            return {"username": "audit", "role": "admin"}

        previous = dict(app.dependency_overrides)
        app.dependency_overrides[get_current_user] = admin
        app.dependency_overrides[require_completed_school_setup] = lambda: None
        try:
            with patch.dict(os.environ, {"MULTI_TENANT_MODE": "false"}), patch("database.get_db_connection") as database:
                cases = [
                    ("/api/cashbook/entries", dict(entry_type="income", entry_date="2026-11-06", amount="Infinity")),
                    ("/api/inventory/items", dict(item_name="Book", reorder_level="Infinity")),
                    ("/api/inventory/purchases", dict(purchase_date="2026-11-06", supplier_name="Supplier", lines=[dict(item_id=1, quantity=0.0001, unit_cost=100)])),
                    ("/api/inventory/sales", dict(sale_date="2026-11-06", customer_name="Customer", lines=[dict(item_id=1, quantity=1, unit_price="Infinity")])),
                ]
                for path, payload in cases:
                    with self.subTest(path=path):
                        self.assertEqual(await request_app("POST", path, payload), 422)
                database.assert_not_called()
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)
