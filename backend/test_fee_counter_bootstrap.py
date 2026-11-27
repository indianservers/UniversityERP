import os
os.environ.setdefault("ERP_AUTH_SECRET","fee-counter-tests-only")
import unittest
from unittest.mock import MagicMock, patch
import FeePaymentRouter as fees


class FeeCounterBootstrapTests(unittest.TestCase):
    def test_existing_counters_do_not_scan_or_lock_transaction_rows(self):
        connection=MagicMock()
        cursor=connection.cursor.return_value
        cursor.fetchall.return_value=[{"name":"receipt_no"},{"name":"transaction_id"}]
        with patch.object(fees,"is_production_safe_mode",return_value=False):
            fees.ensure_fee_counters_table(connection)
        self.assertFalse(any("fees_feestransactions" in call.args[0] for call in cursor.execute.call_args_list))

    def test_missing_counter_uses_nonlocking_read_then_values_insert(self):
        connection=MagicMock()
        cursor=connection.cursor.return_value
        cursor.fetchall.return_value=[]
        cursor.fetchone.return_value={"receipt_no":12,"transaction_id":24}
        with patch.object(fees,"is_production_safe_mode",return_value=False):
            fees.ensure_fee_counters_table(connection)
        inserts=[call for call in cursor.execute.call_args_list if "INSERT" in call.args[0]]
        self.assertEqual([call.args[1] for call in inserts],[("receipt_no",12),("transaction_id",24)])
        self.assertTrue(all("SELECT" not in call.args[0] for call in inserts))
