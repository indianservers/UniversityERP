"""Disk-backed backup jobs shared by API workers, with bounded concurrency."""
from contextlib import contextmanager
import json
import sqlite3
import threading
import time
import uuid


class BackupJobs:
    def __init__(self, path):
        self.path = path

    @contextmanager
    def connect(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.path), timeout=10)
        conn.execute('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, status TEXT, updated REAL, payload TEXT)')
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def expire(self, conn):
        conn.execute("UPDATE jobs SET status='failed', payload=? WHERE status='running' AND updated < ?",
                     (json.dumps({'message': 'Backup worker stopped. Start a new backup.'}), time.time() - 120))

    def start(self, runner):
        with self.connect() as conn:
            conn.execute('BEGIN IMMEDIATE')
            self.expire(conn)
            row = conn.execute("SELECT id FROM jobs WHERE status='running' LIMIT 1").fetchone()
            if row:
                job_id = row[0]
            else:
                job_id = uuid.uuid4().hex
                conn.execute('INSERT INTO jobs VALUES (?, ?, ?, ?)',
                             (job_id, 'running', time.time(), '{}'))
        if not row:
            try:
                threading.Thread(target=self.run, args=(job_id, runner), daemon=True, name='manual-db-backup').start()
            except Exception:
                self.update(job_id, 'failed', {'message': 'Could not start backup worker.'})
                raise
        return self.get(job_id)

    def update(self, job_id, status, payload):
        with self.connect() as conn:
            conn.execute('UPDATE jobs SET status=?, updated=?, payload=? WHERE id=?',
                         (status, time.time(), json.dumps(payload), job_id))

    def run(self, job_id, runner):
        stopped = threading.Event()
        progress_state = {}
        lock = threading.Lock()

        def progress(**values):
            with lock:
                progress_state.update(values)

        def heartbeat():
            while not stopped.wait(10):
                with lock:
                    self.update(job_id, 'running', dict(progress_state))

        pulse = threading.Thread(target=heartbeat, daemon=True)
        pulse.start()
        try:
            result = runner(progress)
            status, payload = 'completed', {'backup': result, 'message': 'Backup verified and ready to download.'}
        except Exception:
            import logging
            logging.getLogger(__name__).exception('Background backup failed: %s', job_id)
            status, payload = 'failed', {'message': 'Backup failed. Check server logs and available disk space, then retry.'}
        finally:
            stopped.set()
            pulse.join()
        self.update(job_id, status, payload)

    def get(self, job_id):
        with self.connect() as conn:
            self.expire(conn)
            row = conn.execute('SELECT status, payload FROM jobs WHERE id=?', (job_id,)).fetchone()
        return {'id': job_id, 'status': row[0], **json.loads(row[1])} if row else None
