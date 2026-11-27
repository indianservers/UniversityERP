import importlib
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


class TenantConfigTests(unittest.TestCase):
    def setUp(self):
        store_patch = patch.dict(os.environ, {'ERP_COMPANY_STORE': 'sqlite'})
        store_patch.start(); self.addCleanup(store_patch.stop)
        self._old_mode = os.environ.get("MULTI_TENANT_MODE")
        self._old_registry = os.environ.get("TENANT_REGISTRY_PATH")

    def tearDown(self):
        if self._old_mode is None:
            os.environ.pop("MULTI_TENANT_MODE", None)
        else:
            os.environ["MULTI_TENANT_MODE"] = self._old_mode
        if self._old_registry is None:
            os.environ.pop("TENANT_REGISTRY_PATH", None)
        else:
            os.environ["TENANT_REGISTRY_PATH"] = self._old_registry

    def load_module(self, payload):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        registry_path = Path(tmp.name) / "tenants.json"
        registry_path.write_text(json.dumps(payload), encoding="utf-8")
        os.environ["TENANT_REGISTRY_PATH"] = str(registry_path)
        import tenant_config

        module = importlib.reload(tenant_config)
        module.clear_tenant_registry_cache()
        return module

    def test_multi_tenant_mode_defaults_false(self):
        os.environ.pop("MULTI_TENANT_MODE", None)
        import tenant_config

        module = importlib.reload(tenant_config)
        self.assertFalse(module.is_multi_tenant_mode())

    def test_host_header_maps_to_tenant(self):
        module = self.load_module({
            "tenants": [
                {
                    "tenant_id": "tenant_a",
                    "school_code": "tenant",
                    "branch_code": "a",
                    "display_name": "Tenant A",
                    "hostnames": ["a.example.test"],
                    "database_name": "tenant_a_db",
                },
                {
                    "tenant_id": "tenant_b",
                    "school_code": "tenant",
                    "branch_code": "b",
                    "display_name": "Tenant B",
                    "hostnames": ["b.example.test"],
                    "database_name": "tenant_b_db",
                },
            ]
        })

        self.assertEqual(module.resolve_tenant_from_host("a.example.test:8000").tenant_id, "tenant_a")
        self.assertEqual(module.resolve_tenant_from_host("b.example.test").database, "tenant_b_db")

    def test_unknown_host_fails_closed(self):
        module = self.load_module({
            "tenants": [
                {
                    "tenant_id": "tenant_a",
                    "school_code": "tenant",
                    "branch_code": "a",
                    "display_name": "Tenant A",
                    "hostnames": ["a.example.test"],
                    "database_name": "tenant_a_db",
                }
            ]
        })

        with self.assertRaises(module.TenantResolutionError):
            module.resolve_tenant_from_host("unknown.example.test")

    def test_each_tenant_has_own_database_config(self):
        os.environ["TENANT_A_USER"] = "user_a"
        os.environ["TENANT_A_PASS"] = "pass_a"
        os.environ["TENANT_B_USER"] = "user_b"
        os.environ["TENANT_B_PASS"] = "pass_b"
        module = self.load_module({
            "tenants": [
                {
                    "tenant_id": "tenant_a",
                    "school_code": "tenant",
                    "branch_code": "a",
                    "display_name": "Tenant A",
                    "hostnames": ["a.example.test"],
                    "database_name": "tenant_a_db",
                    "db_user_env": "TENANT_A_USER",
                    "db_password_env": "TENANT_A_PASS",
                },
                {
                    "tenant_id": "tenant_b",
                    "school_code": "tenant",
                    "branch_code": "b",
                    "display_name": "Tenant B",
                    "hostnames": ["b.example.test"],
                    "database_name": "tenant_b_db",
                    "db_user_env": "TENANT_B_USER",
                    "db_password_env": "TENANT_B_PASS",
                },
            ]
        })

        config_a = module.get_tenant_by_id("tenant_a").mysql_config()
        config_b = module.get_tenant_by_id("tenant_b").mysql_config()
        self.assertEqual(config_a["database"], "tenant_a_db")
        self.assertEqual(config_b["database"], "tenant_b_db")
        self.assertEqual(config_a["user"], "user_a")
        self.assertEqual(config_b["user"], "user_b")

    def test_inactive_tenant_host_does_not_resolve(self):
        module = self.load_module({
            "tenants": [
                {
                    "tenant_id": "tenant_a",
                    "school_code": "tenant",
                    "branch_code": "a",
                    "display_name": "Tenant A",
                    "hostnames": ["a.example.test"],
                    "database_name": "tenant_a_db",
                    "status": "inactive",
                }
            ]
        })

        with self.assertRaises(module.TenantResolutionError):
            module.resolve_tenant_from_host("a.example.test")

    def test_legacy_aliases_still_load(self):
        module = self.load_module({
            "tenants": [
                {
                    "tenant_id": "tenant_a",
                    "school_name": "Tenant A",
                    "branch_name": "A",
                    "hostnames": ["a.example.test"],
                    "database": "tenant_a_db",
                }
            ]
        })

        tenant = module.resolve_tenant_from_host("a.example.test")
        self.assertEqual(tenant.display_name, "Tenant A")
        self.assertEqual(tenant.branch_code, "A")
        self.assertEqual(tenant.database_name, "tenant_a_db")

    def test_database_url_can_drive_mysql_config(self):
        module = self.load_module({
            "tenants": [
                {
                    "tenant_id": "tenant_url",
                    "school_code": "tenant",
                    "branch_code": "url",
                    "display_name": "Tenant URL",
                    "hostnames": ["url.example.test"],
                    "database_url": "mysql+mysqlconnector://url_user:url_pass@db.example.test:3307/url_db",
                }
            ]
        })

        config = module.get_tenant_by_id("tenant_url").mysql_config()
        self.assertEqual(config["host"], "db.example.test")
        self.assertEqual(config["port"], 3307)
        self.assertEqual(config["user"], "url_user")
        self.assertEqual(config["password"], "url_pass")
        self.assertEqual(config["database"], "url_db")

    def test_orm_connections_reject_inactive_school_before_opening_socket(self):
        import tenant_db
        with patch.object(tenant_db, 'get_tenant_by_id', return_value=None):
            with self.assertRaises(ValueError):
                tenant_db._active_connection('missing')



if __name__ == "__main__":
    unittest.main()
