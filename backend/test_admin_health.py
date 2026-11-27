import unittest
import os
from unittest.mock import patch

from AdminRouter import _build_system_health_alerts


class AdminHealthTests(unittest.TestCase):
    def test_health_alerts_cover_operational_failure_signals(self):
        with patch.dict(os.environ, {"ERP_AUTH_SECRET": "short"}, clear=False):
            alerts = _build_system_health_alerts(
                {"reachable": False},
                {"project": {"used_percent": 91}, "backups": {"used_percent": 10}},
                {"scheduler": {"state": {"last_status": "error"}}},
                {"error_count": 2},
            )
        codes = {alert["code"] for alert in alerts}
        self.assertEqual(codes, {"weak_auth_secret", "database_unreachable", "disk_capacity", "backup_scheduler_error", "recent_log_errors"})

    def test_healthy_inputs_have_no_alerts(self):
        with patch.dict(os.environ, {"ERP_AUTH_SECRET": "x" * 48}, clear=False):
            self.assertEqual(_build_system_health_alerts(
                {"reachable": True}, {"project": {"used_percent": 50}},
                {"scheduler": {"state": {"last_status": "success"}}}, {"error_count": 0}), [])


if __name__ == "__main__":
    unittest.main()
