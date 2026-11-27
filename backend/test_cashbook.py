import os
import unittest
from pathlib import Path

from fastapi import HTTPException


os.environ.setdefault("ERP_AUTH_SECRET", "test-only-cashbook-secret")

from CashbookRouter import CashbookEntryPayload, _normalize_payload, _summary_breakdown


class PettyCashBookTests(unittest.TestCase):
    def test_summary_balances_cash_in_and_cash_out(self):
        result = _summary_breakdown(
            [
                {"entry_type": "income", "entry_date": "2026-08-02", "category": "Opening", "payment_mode": "Cash", "amount": 1000},
                {"entry_type": "expense", "entry_date": "2026-08-02", "category": "Stationery", "payment_mode": "Cash", "amount": 275},
            ]
        )

        self.assertEqual(result["income"], 1000)
        self.assertEqual(result["expense"], 275)
        self.assertEqual(result["balance"], 725)
        self.assertEqual(result["by_date"]["2026-08-02"]["balance"], 725)

    def test_entry_requires_positive_amount(self):
        payload = CashbookEntryPayload(entry_type="expense", entry_date="2026-08-02", amount=0)

        with self.assertRaises(HTTPException) as raised:
            _normalize_payload(payload)

        self.assertEqual(raised.exception.status_code, 400)

    def test_entry_requires_iso_date_and_valid_time(self):
        with self.assertRaises(HTTPException):
            _normalize_payload(CashbookEntryPayload(
                entry_type="income", entry_date="02/08/2026", entry_time="09:30", amount=10
            ))
        with self.assertRaises(HTTPException):
            _normalize_payload(CashbookEntryPayload(
                entry_type="income", entry_date="2026-08-02", entry_time="25:00", amount=10
            ))


    def test_search_preserves_ledger_running_balance_and_period_totals(self):
        from decimal import Decimal
        from unittest.mock import MagicMock, patch
        from CashbookRouter import list_cashbook_entries
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchall.side_effect = [
            [dict(label='2026-08-02',income=Decimal('100'),expense=Decimal('25'))],
            [dict(label='Cash',income=Decimal('100'),expense=Decimal('25'))],
            [dict(label='Books',income=Decimal('0'),expense=Decimal('25'))],
            [dict(payment_mode='Cash',opening_balance=Decimal('50'),closing_balance=Decimal('125'))],
            [dict(id=2,running_balance=Decimal('125'))],
        ]
        cursor.fetchone.side_effect = [dict(balance=Decimal('50')),dict(income=Decimal('100'),expense=Decimal('25'),count=2),dict(count=0,amount=0),dict(income=0,expense=0,count=0),dict(total=1)]
        with patch('CashbookRouter.database.get_db_connection', return_value=conn), patch('CashbookRouter.ensure_cashbook_table'), patch('inventory_cash.ensure'):
            result = list_cashbook_entries(from_date='2026-08-02', to_date='2026-08-02',entry_type='expense',q='Books',page=1,page_size=20,user={'role':'admin'})
        self.assertEqual(result['pagination']['total'],1)
        self.assertIn('LIMIT %s OFFSET %s',cursor.execute.call_args.args[0])
        self.assertEqual(cursor.execute.call_args.args[1][-2:],(20,0))
        self.assertEqual(len(result['entries']),1)
        self.assertEqual(result['entries'][0]['running_balance'], Decimal('125'))
        self.assertEqual(result['summary']['opening_balance'], Decimal('50'))
        self.assertEqual(result['summary']['closing_balance'], Decimal('125'))
        self.assertEqual(result['summary']['income'], Decimal('100'))
        conn.close.assert_called_once()

    def test_realtime_and_print_controls_are_present(self):
        frontend = Path(__file__).parents[1] / "frontend"
        js = (frontend / "Cashbook.js").read_text(encoding="utf-8")
        html = (frontend / "Cashbook.html").read_text(encoding="utf-8")

        self.assertIn("window.setInterval", js)
        self.assertIn("printCashbook", js)
        self.assertIn('id="cb-updated"', html)
        self.assertIn('id="cb-print"', html)


if __name__ == "__main__":
    unittest.main()
