import os
import sys
import unittest
from unittest.mock import MagicMock
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("ERP_AUTH_SECRET", "test-secret-for-router-import")

import database
import FeePaymentRouter as fee_payment


class MissingAuditCursor:
    def __init__(self):
        self.executed = []

    def execute(self, sql, params=None):
        self.executed.append((sql, params))

    def fetchone(self):
        return None


class MultiRowMetadataCursor:
    def __init__(self):
        self.rows = []
        self.drained = False

    def execute(self, sql, params=None):
        self.rows = [{"Seq_in_index": 1}, {"Seq_in_index": 2}]
        self.drained = False

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None

    def fetchall(self):
        remaining = list(self.rows)
        self.rows.clear()
        self.drained = True
        return remaining


class ProductionSafeModeTests(unittest.TestCase):
    def test_inventory_and_cashbook_bootstrap_do_not_write_during_requests(self):
        from InventoryRouter import ensure_inventory_tables
        from CashbookRouter import ensure_cashbook_table
        from inventory_cash import ensure
        os.environ['PRODUCTION_SAFE_MODE'] = 'true'
        for bootstrap in (ensure_inventory_tables, ensure_cashbook_table, ensure):
            with self.subTest(bootstrap=bootstrap.__module__):
                connection = MagicMock()
                bootstrap(connection)
                connection.cursor.assert_not_called()
                connection.commit.assert_not_called()

    def setUp(self):
        self.previous = os.environ.get("PRODUCTION_SAFE_MODE")

    def tearDown(self):
        if self.previous is None:
            os.environ.pop("PRODUCTION_SAFE_MODE", None)
        else:
            os.environ["PRODUCTION_SAFE_MODE"] = self.previous

    def test_schema_write_detection_blocks_ddl_when_enabled(self):
        os.environ["PRODUCTION_SAFE_MODE"] = "true"

        blocked = [
            "CREATE DATABASE IF NOT EXISTS tenant_a",
            "CREATE TABLE ERP_Users (id int)",
            "ALTER TABLE ERP_Users ADD COLUMN role varchar(20)",
            "DROP TABLE ERP_Users",
            "TRUNCATE TABLE ERP_Sessions",
        ]
        for sql in blocked:
            with self.subTest(sql=sql):
                with self.assertRaises(RuntimeError):
                    database.assert_schema_writes_allowed(sql)

    def test_read_queries_are_allowed_when_enabled(self):
        os.environ["PRODUCTION_SAFE_MODE"] = "true"
        database.assert_schema_writes_allowed("SELECT DATABASE()")
        database.assert_schema_writes_allowed("SHOW TABLES")

    def test_schema_writes_allowed_when_disabled(self):
        os.environ["PRODUCTION_SAFE_MODE"] = "false"
        database.assert_schema_writes_allowed("CREATE TABLE ERP_Users (id int)")

    def test_fee_audit_skips_missing_table_when_production_safe(self):
        os.environ["PRODUCTION_SAFE_MODE"] = "true"
        cursor = MissingAuditCursor()

        fee_payment.log_fee_audit(
            cursor,
            {"username": "admin", "role": "admin"},
            action="ADD_FEE_TYPE",
            entity_type="fee_structure",
        )

        self.assertEqual(len(cursor.executed), 1)
        self.assertIn("SHOW TABLES LIKE", cursor.executed[0][0])

    def test_fee_audit_missing_table_fails_when_schema_writes_allowed(self):
        os.environ["PRODUCTION_SAFE_MODE"] = "false"

        with self.assertRaises(RuntimeError):
            fee_payment.log_fee_audit(
                MissingAuditCursor(),
                {"username": "admin", "role": "admin"},
                action="ADD_FEE_TYPE",
                entity_type="fee_structure",
            )

    def test_fee_metadata_checks_drain_multi_row_index_results(self):
        cursor = MultiRowMetadataCursor()

        self.assertTrue(fee_payment._has_index(cursor, "fees_audit_log", "idx_fees_audit_log_entity"))
        self.assertTrue(cursor.drained)
        self.assertEqual(cursor.rows, [])


if __name__ == "__main__":
    unittest.main()
