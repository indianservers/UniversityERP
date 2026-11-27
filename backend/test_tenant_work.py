import os
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import Mock, patch

import anyio
from fastapi import HTTPException

import tenant_work as work


class SchoolWorkloadTests(unittest.TestCase):
    def test_explicit_offline_store_never_opens_mysql_workload_tables(self):
        calls = []
        async def app(scope, receive, send):
            calls.append(scope['path'])
        async def run():
            await work.SchoolWorkloadLimits(app)({'type': 'http', 'path': '/api/auth/login'}, None, None)
        with patch('company_store.enabled', return_value=False), patch.object(work, 'acquire') as acquire:
            anyio.run(run)
            acquire.assert_not_called()
        self.assertEqual(calls, ['/api/auth/login'])

    def test_brief_burst_waits_for_released_slot(self):
        busy = HTTPException(429, headers={'X-School-Limit': 'concurrency'})
        with patch.object(work, 'acquire', side_effect=[busy, 'lease']) as acquire:
            self.assertEqual(anyio.run(work.acquire_request, 'school-a'), 'lease')
        self.assertEqual(acquire.call_count, 2)
        acquire.assert_called_with('school-a')

    def test_rate_and_other_errors_are_not_retried(self):
        for error in [HTTPException(429, headers={'X-School-Limit': 'rate'}), HTTPException(503)]:
            with self.subTest(status=error.status_code), patch.object(work, 'acquire', side_effect=error) as acquire:
                with self.assertRaises(HTTPException) as caught:
                    anyio.run(work.acquire_request, 'school-a')
                self.assertIs(caught.exception, error)
                acquire.assert_called_once()

    def test_sustained_saturation_has_bounded_wait(self):
        busy = HTTPException(429, headers={'X-School-Limit': 'concurrency'})
        with patch.dict(os.environ, {'ERP_SCHOOL_REQUEST_WAIT_SECONDS': '0.02'}), patch.object(work, 'acquire', side_effect=busy) as acquire:
            with self.assertRaises(HTTPException):
                anyio.run(work.acquire_request, 'school-a')
            self.assertGreaterEqual(acquire.call_count, 2)

    def test_limit_reason_and_retry_time(self):
        for requests, active, reason, retry in [(600, 12, 'rate', '43'), (0, 12, 'concurrency', '1')]:
            cursor = Mock()
            cursor.fetchone.side_effect = [(137,), (2, requests), (active,)]

            @contextmanager
            def session():
                yield SimpleNamespace(conn=SimpleNamespace(cursor=lambda **kwargs: cursor))

            with self.subTest(reason=reason), patch.object(work, 'session', session), patch.dict(os.environ, {
                'ERP_SCHOOL_REQUEST_CONCURRENCY': '12', 'ERP_SCHOOL_REQUESTS_PER_MINUTE': '600',
            }):
                with self.assertRaises(HTTPException) as caught:
                    work.acquire('school-a')
                self.assertEqual(caught.exception.headers['X-School-Limit'], reason)
                self.assertEqual(caught.exception.headers['Retry-After'], retry)
                self.assertFalse(any('INSERT INTO company_work_leases' in call.args[0] for call in cursor.execute.call_args_list))
                cursor.close.assert_called_once()


if __name__ == '__main__':
    unittest.main()
