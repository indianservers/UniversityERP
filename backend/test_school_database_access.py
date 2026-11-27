import unittest
from unittest.mock import Mock, patch

import school_database_access as access


class SchoolDatabaseAccessTests(unittest.TestCase):
    def test_database_grant_escapes_wildcards(self):
        cursor = Mock()
        for setting in (None, ('partial_revokes', 'OFF')):
            cursor.fetchone.return_value = setting
            self.assertEqual(access.grant_database_name(cursor, 'college_abc'), r'college\_abc')
        cursor.fetchone.return_value = ('partial_revokes', 'ON')
        self.assertEqual(access.grant_database_name(cursor, 'college_abc'), 'college_abc')

    def test_fresh_account_has_only_school_grant_and_company_gets_access(self):
        admin = Mock()
        admin.cursor.return_value.fetchone.return_value = ('partial_revokes', 'OFF')
        with patch.object(access.database, 'get_provisioning_connection', return_value=admin), \
             patch.object(access.database, 'refresh_master_db_config', return_value={'user': 'company'}), \
             patch('company_store.save_credentials') as save:
            access.provision_access('college_abc', {'host': 'localhost', 'port': 3306})
        calls = admin.cursor.return_value.execute.call_args_list
        create = next(c for c in calls if c.args[0].startswith('CREATE USER'))
        self.assertNotIn('IF NOT EXISTS', create.args[0])
        grants = [c for c in calls if c.args[0].startswith('GRANT')]
        self.assertEqual(len(grants), 2)
        self.assertTrue(all(r'`college\_abc`.*' in c.args[0] for c in grants))
        self.assertEqual(grants[0].args[1][0], create.args[1][0])
        self.assertEqual(grants[1].args[1][0], 'company')
        save.assert_called_once()
        admin.close.assert_called_once()

    def test_failed_grant_never_publishes_credentials(self):
        admin = Mock()
        admin.cursor.return_value.execute.side_effect = RuntimeError('grant failed')
        with patch.object(access.database, 'get_provisioning_connection', return_value=admin), \
             patch('company_store.save_credentials') as save:
            with self.assertRaises(RuntimeError):
                access.provision_access('college_abc', {'host': 'localhost', 'port': 3306})
        save.assert_not_called()
        admin.close.assert_called_once()
