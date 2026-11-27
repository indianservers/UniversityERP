import unittest
from unittest.mock import MagicMock, patch
from message_text_unicode import ensure_message_text_unicode


class MessageTextUnicodeTests(unittest.TestCase):
    def test_legacy_message_storage_is_upgraded(self):
        connection = MagicMock()
        connection.cursor.return_value.fetchall.return_value = [("latin1",)]
        with patch('database.is_production_safe_mode', return_value=False):
            ensure_message_text_unicode(connection, 'message_templates')
        self.assertIn('CONVERT TO CHARACTER SET utf8mb4', connection.cursor.return_value.execute.call_args.args[0])

    def test_safe_mode_requires_explicit_migration(self):
        connection = MagicMock()
        connection.cursor.return_value.fetchall.return_value = [("latin1",)]
        with patch('database.is_production_safe_mode', return_value=True):
            with self.assertRaises(RuntimeError): ensure_message_text_unicode(connection, 'sms_bridge_messages')
            ensure_message_text_unicode(connection, 'sms_bridge_messages', allow_schema_change=True)

    def test_utf8_storage_is_not_rebuilt_and_other_tables_are_rejected(self):
        connection = MagicMock()
        connection.cursor.return_value.fetchall.return_value = [("utf8mb4",)]
        ensure_message_text_unicode(connection, 'message_templates')
        self.assertEqual(connection.cursor.return_value.execute.call_count, 1)
        with self.assertRaises(ValueError): ensure_message_text_unicode(connection, 'studfulldetails')
