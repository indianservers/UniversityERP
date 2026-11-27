import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import local_school_credentials as vault


class LocalSchoolCredentialsTests(unittest.TestCase):
    def test_legacy_database_url_cannot_bypass_restricted_runtime_credentials(self):
        from tenant_config import TenantConfig
        tenant = TenantConfig(tenant_id='school_a', school_code='A', branch_code='MAIN',
            display_name='School A', hostnames=(), database_url='mysql://root:old@localhost/school_a')
        with patch.object(TenantConfig, 'mysql_config', return_value=dict(
                user='restricted_a', password='new', host='localhost', port=3306, database='school_a')):
            url = tenant.sqlalchemy_url()
        self.assertIn('restricted_a:new@', url)
        self.assertNotIn('root', url)

    def test_encrypted_roundtrip_and_database_isolation(self):
        with tempfile.TemporaryDirectory() as folder, \
             patch.object(vault, 'VAULT', Path(folder) / 'vault.json'), \
             patch.object(vault, 'KEY', Path(folder) / 'vault.key'):
            school = dict(host='127.0.0.1', port=3306, database='school_a')
            account = dict(user='restricted_a', password='private-test-password')
            vault.save(school, account)
            self.assertEqual(vault.lookup(school), account)
            self.assertNotIn(account['password'], vault.VAULT.read_text())
            self.assertIsNone(vault.lookup({**school, 'database': 'school_b'}))
            self.assertIsNone(vault.lookup({**school, 'port': 3307}))
            self.assertEqual(vault.lookup({**school, 'host': 'localhost'}), account)

    def test_remote_hosts_cannot_read_or_write_local_credentials(self):
        remote = dict(host='production.example.com', port=3306, database='school_a')
        self.assertIsNone(vault.lookup(remote))
        with self.assertRaises(ValueError):
            vault.save(remote, dict(user='school', password='secret'))
