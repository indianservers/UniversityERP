import os
import unittest
from pathlib import Path
from unittest.mock import patch


os.environ.setdefault("ERP_AUTH_SECRET", "test-only-student-cleanup-secret")

from EditStudent import _delete_student_related_rows


class RecordingCursor:
    def __init__(self):
        self.statements = []
        self.rowcount = 1

    def execute(self, sql, params=None):
        self.statements.append((sql, params))


class DeletedStudentFeeCleanupTests(unittest.TestCase):
    def test_student_delete_removes_fee_dues_transactions_refunds_and_concessions(self):
        cursor = RecordingCursor()
        related_tables = [
            {"table_name": "fees_studentfeesstructure", "id_column": "Stud_ID"},
            {"table_name": "fees_feestransactions", "id_column": "Stud_ID"},
            {"table_name": "fees_refunds", "id_column": "Stud_ID"},
            {"table_name": "fee_consessions", "id_column": "Stud_ID"},
            {"table_name": "studfulldetails", "id_column": "Stud_ID"},
        ]

        with patch("EditStudent._get_related_student_tables", return_value=related_tables):
            deleted_tables = _delete_student_related_rows(cursor, "STU-001")

        sql = "\n".join(statement for statement, _ in cursor.statements)
        self.assertIn("DELETE FROM `fees_studentfeesstructure`", sql)
        self.assertIn("DELETE FROM `fees_feestransactions`", sql)
        self.assertIn("DELETE FROM `fees_refunds`", sql)
        self.assertIn("DELETE FROM `fee_consessions`", sql)
        self.assertNotIn("DELETE FROM `studfulldetails`", sql)
        self.assertEqual(
            deleted_tables,
            [
                "fee_consessions",
                "fees_feestransactions",
                "fees_refunds",
                "fees_studentfeesstructure",
            ],
        )
        self.assertTrue(all(params == ("STU-001",) for _, params in cursor.statements))

    def test_fee_reports_require_a_live_student_master_row(self):
        backend_dir = Path(__file__).resolve().parent
        main_source = (backend_dir / "main.py").read_text(encoding="utf-8")
        fee_payment_source = (backend_dir / "FeePaymentRouter.py").read_text(encoding="utf-8")

        live_student_guard = "WHERE live_student.Stud_ID = s.Stud_ID"
        active_student_guard = "AND COALESCE(live_student.Deactive, 0) = 0"
        self.assertGreaterEqual(main_source.count(live_student_guard), 3)
        self.assertGreaterEqual(main_source.count(active_student_guard), 3)
        self.assertIn(live_student_guard, fee_payment_source)
        self.assertIn("WHERE live_student.Stud_ID = t.Stud_ID", fee_payment_source)
        self.assertGreaterEqual(fee_payment_source.count(active_student_guard), 2)

    def test_delete_ui_does_not_immediately_offer_to_restore_student(self):
        frontend_source = (
            Path(__file__).resolve().parents[1] / "frontend" / "editStudent.js"
        ).read_text(encoding="utf-8")

        self.assertNotIn("/editStudent/restore/", frontend_source)
        self.assertNotIn("restore now", frontend_source.lower())
        self.assertIn("fee transactions", frontend_source)


if __name__ == "__main__":
    unittest.main()
