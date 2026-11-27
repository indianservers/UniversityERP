import threading
import unittest
import os
from unittest.mock import Mock, patch

from connection_budget import LazyConnections, ConnectionLimit


class Socket:
    def __init__(self, **config):
        self.config, self.closed, self.resets = config, False, 0

    def close(self): self.closed = True
    def rollback(self): pass
    def reset_session(self): self.resets += 1
    def is_connected(self): return not self.closed


class ConnectionBudgetTests(unittest.TestCase):
    def test_shared_query_failure_does_not_log_school_data_or_passwords(self):
        import database
        native = Mock()
        native.execute.side_effect = ValueError('private school data')
        with patch.dict(os.environ, {'MULTI_TENANT_MODE': 'true'}), patch.object(database, 'log_db_event') as log:
            with self.assertRaises(ValueError):
                database.LoggedCursor(native).execute('UPDATE ERP_Users SET password=%s', ('private password',))
        event = log.call_args.kwargs
        self.assertEqual(event['params'], '[redacted]')
        self.assertNotIn('private', event['error'])

    def test_registration_of_1000_tenants_opens_nothing_and_sequential_use_stays_bounded(self):
        opened = []
        def connect(**config):
            item = Socket(**config); opened.append(item); return item
        pool = LazyConnections(budget=8, per_tenant=2, connector=connect)
        self.assertEqual(opened, [])
        for i in range(1000):
            with pool.acquire(dict(database=f'school_{i}', user=f'user_{i}'), str(i)) as lease:
                self.assertEqual(lease.config['database'], f'school_{i}')
                self.assertLessEqual(pool.snapshot()['open'], 8)
        self.assertLessEqual(sum(not c.closed for c in opened), 8)
        pool.clear()
        self.assertTrue(all(c.closed for c in opened))

    def test_school_limit_does_not_consume_company_reserve(self):
        pool = LazyConnections(budget=4, per_tenant=4, connector=Socket)
        schools = [pool.acquire(dict(database='a'), 'a') for _ in range(3)]
        with self.assertRaises(ConnectionLimit): pool.acquire(dict(database='a'), 'a', timeout=0)
        company = pool.acquire(dict(database='master'), '__company__', timeout=0)
        self.assertEqual(pool.snapshot()['open'], 4)
        for conn in schools + [company]: conn.close()
        pool.clear()

    def test_same_tenant_new_credentials_do_not_bypass_concurrency_limit(self):
        pool = LazyConnections(budget=8, per_tenant=1, connector=Socket)
        conn = pool.acquire(dict(database='a', password='old'), 'a')
        with self.assertRaises(ConnectionLimit): pool.acquire(dict(database='a', password='new'), 'a', timeout=0)
        conn.close()
        with pool.acquire(dict(database='a', password='new'), 'a') as rotated:
            self.assertEqual(rotated.config['password'], 'new')
        pool.clear()

    def test_failed_connection_releases_reserved_slot(self):
        def fail(**config): raise OSError('offline')
        pool = LazyConnections(budget=2, connector=fail)
        with self.assertRaises(OSError): pool.acquire(dict(database='a'), 'a')
        self.assertEqual(pool.snapshot()['open'], 0)
        self.assertEqual(pool.snapshot()['active'], 0)

    def test_session_reset_and_double_close(self):
        pool = LazyConnections(budget=2, connector=Socket)
        conn = pool.acquire(dict(database='a'), 'a'); underlying = conn.connection
        conn.close(); conn.close()
        self.assertEqual(underlying.resets, 1)
        self.assertEqual(pool.snapshot()['active'], 0)
        pool.clear()

    def test_waiter_acquires_after_release(self):
        pool = LazyConnections(budget=2, per_tenant=1, connector=Socket)
        first = pool.acquire(dict(database='a'), 'a')
        entered = threading.Event(); done = threading.Event()
        def waiter():
            entered.set()
            with pool.acquire(dict(database='a'), 'a', timeout=1): done.set()
        thread = threading.Thread(target=waiter); thread.start()
        entered.wait(1); first.close(); thread.join(2)
        self.assertTrue(done.is_set()); pool.clear()


if __name__ == '__main__': unittest.main()
