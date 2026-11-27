import importlib.util
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('local_migration', Path(__file__).resolve().parents[1] / 'scripts' / 'isolate-local-schools.py')
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


class LocalMigrationTests(unittest.TestCase):
    def test_school_read_locks_release_when_verification_fails(self):
        conn = Mock()
        conn.cursor.return_value.fetchall.return_value = [('erp_users',), ('fees',)]
        with patch.object(migration, 'connect', return_value=conn):
            with self.assertRaisesRegex(RuntimeError, 'verification failed'):
                with migration.stable_school(dict(host='localhost', database='school_a')):
                    raise RuntimeError('verification failed')
        statements = [c.args[0] for c in conn.cursor.return_value.execute.call_args_list]
        self.assertIn('LOCK TABLES `erp_users` READ,`fees` READ', statements)
        self.assertEqual(statements[-1], 'UNLOCK TABLES')
        conn.close.assert_called_once()

    def test_remote_connection_rejected_before_connector_is_called(self):
        with patch.object(migration.database.mysql.connector, 'connect') as connect:
            with self.assertRaises(ValueError):
                migration.connect(dict(host='production.example.com', database='school_a'))
        connect.assert_not_called()

    def test_visible_other_school_fails_verification(self):
        conn = Mock()
        conn.cursor.return_value.fetchone.return_value = ('school_a',)
        conn.cursor.return_value.fetchall.return_value = [('school_a',), ('school_b',)]
        with patch.object(migration, 'connect', return_value=conn):
            with self.assertRaisesRegex(RuntimeError, 'list unrelated'):
                migration.verify(dict(database='school_a'), ['school_a', 'school_b'])
        conn.close.assert_called_once()

    def test_cross_school_access_fails_even_when_hidden_from_listing(self):
        conn = Mock()
        conn.cursor.return_value.fetchone.return_value = ('school_a',)
        conn.cursor.return_value.fetchall.return_value = [('school_a',)]
        with patch.object(migration, 'connect', return_value=conn):
            with self.assertRaisesRegex(RuntimeError, 'Cross-database access'):
                migration.verify(dict(database='school_a'), ['school_a', 'school_b'])
        conn.close.assert_called_once()

    def test_shared_directory_database_refuses_automatic_migration(self):
        conn = Mock()
        conn.cursor.return_value.fetchall.side_effect = [
            [('master',)], [('erp_schools',)], [('localhost', 3306, 'shared', 2)]]
        with self.assertRaisesRegex(RuntimeError, 'multiple schools sharing'):
            migration.inventory(conn)
