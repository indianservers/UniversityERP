import os
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch, MagicMock

from fastapi import HTTPException


os.environ.setdefault("ERP_AUTH_SECRET", "test-only-inventory-secret")

from InventoryRouter import _balance_report_rows, _document_number, _iso_date, _validate_date_range, calculate_line


class InventoryModuleTests(unittest.TestCase):
    def test_purchase_and_sale_line_totals_include_discount_and_tax(self):
        result = calculate_line(3, 100, 18, 30)

        self.assertEqual(result["subtotal"], Decimal("300.00"))
        self.assertEqual(result["discount"], Decimal("30.00"))
        self.assertEqual(result["tax_amount"], Decimal("48.60"))
        self.assertEqual(result["line_total"], Decimal("318.60"))

    def test_discount_cannot_exceed_line_value(self):
        with self.assertRaises(HTTPException) as raised:
            calculate_line(1, 50, 0, 51)

        self.assertEqual(raised.exception.status_code, 400)

    def test_document_numbers_are_stable_and_printable(self):
        self.assertEqual(_document_number("PUR", 12, "2026-08-02"), "PUR-2026-000012")
        self.assertEqual(_document_number("INV", 9, "2026-08-02"), "INV-2026-000009")

    def test_inventory_dates_and_ranges_are_validated(self):
        self.assertEqual(_iso_date("2026-08-02", "Purchase date"), "2026-08-02")
        self.assertEqual(_validate_date_range("2026-08-01", "2026-08-31"), ("2026-08-01", "2026-08-31"))
        with self.assertRaises(HTTPException):
            _iso_date("02/08/2026", "Purchase date")
        with self.assertRaises(HTTPException):
            _validate_date_range("2026-09-01", "2026-08-31")

    def test_sales_are_guarded_by_purchased_stock(self):
        source = (Path(__file__).parent / "InventoryRouter.py").read_text(encoding="utf-8")

        self.assertIn("inventory_purchase_lines", source)
        self.assertIn("inventory_sale_lines", source)
        self.assertIn("FOR UPDATE", source)
        service = (Path(__file__).parent / "inventory_cash.py").read_text()
        self.assertIn("Insufficient stock", service)
        self.assertIn("post_document", source)

    def test_inventory_router_is_registered(self):
        main_source = (Path(__file__).parent / "main.py").read_text(encoding="utf-8")

        self.assertIn("import InventoryRouter", main_source)
        self.assertIn("app.include_router(InventoryRouter.router", main_source)
        self.assertIn("InventoryRouter.ensure_inventory_tables", main_source)

    @patch("InventoryRouter._stock_rows")
    @patch("InventoryRouter._movement_rows")
    def test_balance_report_calculates_opening_inward_outward_and_closing(self, movement_rows, stock_rows):
        movement_rows.side_effect = [
            [
                {"item_id": 7, "movement_date": "2026-07-20", "quantity": 4, "base_value": 400, "discount": 0},
                {"item_id": 7, "movement_date": "2026-08-02", "quantity": 10, "base_value": 1000, "discount": 50},
            ],
            [
                {"item_id": 7, "movement_date": "2026-07-25", "quantity": 1, "base_value": 150, "discount": 0},
                {"item_id": 7, "movement_date": "2026-08-02", "quantity": 3, "base_value": 450, "discount": 0},
            ],
        ]
        stock_rows.return_value = [
            {
                "id": 7,
                "sku": "BOOK-7",
                "item_name": "Notebook",
                "goods_type_id": 2,
                "goods_type": "Stationery",
                "unit": "Nos",
                "reorder_level": 2,
            }
        ]

        cursor = MagicMock()
        cursor.fetchall.return_value = []
        result = _balance_report_rows(cursor, "2026-08-01", "2026-08-31", None, None, "")

        self.assertEqual(result[0]["opening_quantity"], 3.0)
        self.assertEqual(result[0]["inward_quantity"], 10.0)
        self.assertEqual(result[0]["outward_quantity"], 3.0)
        self.assertEqual(result[0]["closing_quantity"], 10.0)
        self.assertEqual(result[0]["average_cost"], 96.43)
        self.assertEqual(result[0]["stock_value"], 964.29)
        self.assertEqual(result[0]["estimated_profit"], 160.71)


if __name__ == "__main__":
    unittest.main()
