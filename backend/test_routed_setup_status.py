import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import SetupRouter


class RoutedSetupStatusTests(unittest.TestCase):
    def test_new_company_school_does_not_read_legacy_registry(self):
        tenant = SimpleNamespace(tenant_id='new-school', school_code='NEW',
                                 display_name='New School', branch_code='MAIN',
                                 database_name='new_school')
        connection = MagicMock()
        connection.cursor.return_value.fetchone.return_value = (1,)
        request = SimpleNamespace(state=SimpleNamespace(tenant=tenant))
        with patch.object(SetupRouter, 'get_setup_status', side_effect=AssertionError('Legacy registry read')), \
             patch.object(SetupRouter, 'get_db_connection', return_value=connection), \
             patch.object(SetupRouter, 'get_existing_tables', return_value=['studfulldetails', 'primarydata_courses', 'erp_users']), \
             patch.object(SetupRouter, '_append_setup_diagnostic'):
            result = SetupRouter.setup_status(request)
        self.assertTrue(result['installed'])
        self.assertFalse(result['needs_setup'])
        self.assertEqual(result['default_school_name'], 'New School')
        self.assertEqual(result['configured_database'], 'new_school')
        connection.close.assert_called_once()

    def test_unrouted_install_keeps_legacy_setup_flow(self):
        request = SimpleNamespace(state=SimpleNamespace())
        with patch.object(SetupRouter, 'get_setup_status', return_value={'needs_setup': True}) as legacy, \
             patch.object(SetupRouter, '_append_setup_diagnostic'):
            self.assertTrue(SetupRouter.setup_status(request)['needs_setup'])
        legacy.assert_called_once()
