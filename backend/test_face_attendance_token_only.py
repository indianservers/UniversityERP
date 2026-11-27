import os
import unittest
from datetime import datetime


os.environ.setdefault("ERP_AUTH_SECRET", "test-only-face-attendance-secret")

from FaceAttendanceRouter import FaceAttendanceItem, _resolve_device_key, _resolve_event_key


class FaceAttendanceTokenOnlyContractTests(unittest.TestCase):
    def test_attendance_item_does_not_require_device_id(self):
        item = FaceAttendanceItem(
            student_id="STU-001",
            attendance_time=datetime(2026, 7, 24, 9, 15),
            device_name="Front Gate Tablet",
        )

        self.assertEqual(item.device_id, "")
        self.assertEqual(item.device_name, "Front Gate Tablet")

    def test_server_device_key_is_stable_for_same_name(self):
        first = _resolve_device_key(device_name=" Front   Gate Tablet ")
        second = _resolve_device_key(device_name="front gate tablet")

        self.assertEqual(first, second)
        self.assertTrue(first.startswith("AUTO-"))
        self.assertEqual(len(first), 29)

    def test_legacy_device_id_remains_supported(self):
        self.assertEqual(
            _resolve_device_key("FACE-LEGACY-01", "Front Gate Tablet"),
            "FACE-LEGACY-01",
        )

    def test_fallback_event_key_uses_server_device_key(self):
        item = FaceAttendanceItem(
            student_id="STU-001",
            attendance_time=datetime(2026, 7, 24, 9, 15),
            device_name="Front Gate Tablet",
        )
        device_key = _resolve_device_key(device_name=item.device_name)

        self.assertEqual(_resolve_event_key(item, device_key), _resolve_event_key(item))


if __name__ == "__main__":
    unittest.main()
