import tempfile
import threading
import time
import unittest
from pathlib import Path
from backup_jobs import BackupJobs


class BackupJobTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.jobs = BackupJobs(Path(self.temp.name) / 'jobs.sqlite3')

    def tearDown(self):
        self.temp.cleanup()

    def wait_finished(self, job_id):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            result = self.jobs.get(job_id)
            if result['status'] != 'running':
                return result
            time.sleep(.01)
        self.fail('Background job did not finish')

    def test_start_returns_before_work_finishes_and_deduplicates_across_instances(self):
        release = threading.Event()
        def runner(progress):
            release.wait(3)
            return {'file_name': 'verified.sql'}
        job = self.jobs.start(runner)
        try:
            self.assertEqual(job['status'], 'running')
            other = BackupJobs(self.jobs.path)
            self.assertEqual(other.start(runner)['id'], job['id'])
        finally:
            release.set()
        result = self.wait_finished(job['id'])
        self.assertEqual(result['backup']['file_name'], 'verified.sql')
        self.assertEqual(BackupJobs(self.jobs.path).get(job['id'])['status'], 'completed')

    def test_failure_has_no_download(self):
        def runner(progress):
            raise RuntimeError('test failure')
        with self.assertLogs('backup_jobs', level='ERROR'):
            job = self.jobs.start(runner)
            result = self.wait_finished(job['id'])
        self.assertEqual(result['status'], 'failed')
        self.assertNotIn('backup', result)

    def test_interrupted_job_can_be_retried(self):
        with self.jobs.connect() as conn:
            conn.execute('INSERT INTO jobs VALUES (?, ?, ?, ?)', ('old', 'running', time.time() - 180, '{}'))
        self.assertEqual(self.jobs.get('old')['status'], 'failed')
        job = self.jobs.start(lambda progress: {'file_name': 'new.sql'})
        self.assertEqual(self.wait_finished(job['id'])['status'], 'completed')


if __name__ == '__main__':
    unittest.main()
