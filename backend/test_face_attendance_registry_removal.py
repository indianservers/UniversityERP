import os
import unittest
from datetime import datetime
from unittest.mock import patch


os.environ.setdefault("ERP_AUTH_SECRET", "test-only-face-attendance-secret")

from FaceAttendanceRouter import delete_face_attendance_user


class FakeCursor:
    def __init__(self):
        self.statements = []

    def execute(self, sql, params=None):
        self.statements.append((sql, params))

    def fetchone(self):
        return {
            "student_id": "FAC-001",
            "student_name": "Test Teacher",
            "embedding_length": 192,
            "face_hash": "face-hash",
            "source_device_id": "FACE-01",
            "source_device_name": "Front Gate",
            "last_synced_at": datetime(2026, 8, 1, 8, 30),
        }

    def close(self):
        return None


class FakeConnection:
    def __init__(self):
        self.cursor_instance = FakeCursor()
        self.committed = False
        self.rolled_back = False

    def cursor(self, dictionary=False):
        return self.cursor_instance

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        return None


class FaceAttendanceRegistryRemovalTests(unittest.TestCase):
    def test_removal_deletes_only_registry_row_and_writes_audit(self):
        connection = FakeConnection()
        with (
            patch("FaceAttendanceRouter.database.get_db_connection", return_value=connection),
            patch("FaceAttendanceRouter.ensure_face_attendance_tables"),
        ):
            result = delete_face_attendance_user(
                student_id="FAC-001",
                user={"username": "admin"},
            )

        sql = "\n".join(statement for statement, _ in connection.cursor_instance.statements)
        self.assertIn("DELETE FROM face_attendance_users", sql)
        self.assertNotIn("DELETE FROM face_attendance_records", sql)
        self.assertIn("INSERT INTO face_attendance_audit_log", sql)
        self.assertTrue(connection.committed)
        self.assertFalse(connection.rolled_back)
        self.assertTrue(result["attendance_history_retained"])


if __name__ == "__main__":
    unittest.main()
