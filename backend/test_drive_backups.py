import hashlib
import gzip
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

os.environ.setdefault('ERP_AUTH_SECRET', 'drive-backup-test-only-secret')
from fastapi import BackgroundTasks, HTTPException
from drive_documents.backups import upload, run
import DriveDocumentsRouter as routes


class BackupTests(unittest.TestCase):
    def test_legacy_global_backup_routes_disabled_for_school_rollout(self):
        from GoogleDriveBackupRouter import legacy_backup_guard
        with patch.dict(os.environ, {'GOOGLE_DRIVE_SCHOOL_BACKUPS_ONLY': 'true'}), self.assertRaises(HTTPException) as error:
            legacy_backup_guard()
        self.assertEqual(error.exception.status_code, 410)

    def test_streams_multiple_chunks_and_verifies_remote(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'backup.gz'; data = b'x' * (2 * 1024 * 1024 + 17); path.write_bytes(data)
            drive = Mock(); drive.generate_id.return_value = 'file'
            endpoint = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'
            drive.call.side_effect = [(200, {'Location': endpoint}, b''), (308, {'Range': 'bytes=0-1048575'}, b''), (308, {'Range': 'bytes=0-2097151'}, b''), (200, {}, b'')]
            drive.verify_private.return_value = {'size': str(len(data)), 'md5Checksum': hashlib.md5(data).hexdigest(), 'appProperties': {'backup_job': 'job'}}
            self.assertEqual(upload(drive, path, 'school', 'job', 'folder', 'sha'), ('file', len(data)))
            self.assertTrue(all(len(call.args[2]) <= 1024 * 1024 for call in drive.call.call_args_list[1:]))
            self.assertEqual(drive.call.call_args_list[0].args[2]['appProperties']['school_scope'], 'school')

    def test_rejects_untrusted_upload_endpoint_before_sending_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'a'; path.write_bytes(b'private')
            for endpoint in ['https://attacker.example/upload/drive/v3/files', 'https://www.googleapis.com@attacker.example/upload/drive/', 'http://www.googleapis.com/upload/drive/']:
                drive = Mock(); drive.call.return_value = (200, {'Location': endpoint}, b'')
                with self.assertRaises(HTTPException): upload(drive, path, 'school', 'job', 'folder', 'sha')
                self.assertEqual(drive.call.call_count, 1)

    def test_bad_checksum_never_reports_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'a'; path.write_bytes(b'private')
            drive = Mock(); drive.call.side_effect = [(200, {'Location': 'https://www.googleapis.com/upload/drive/v3/files'}, b''), (200, {}, b'')]
            drive.verify_private.return_value = {'size': '7', 'md5Checksum': 'incorrect', 'appProperties': {'backup_job': 'job'}}
            with self.assertRaisesRegex(HTTPException, 'checksum'): upload(drive, path, 'school', 'job', 'folder', 'sha')

    def test_non_admin_cannot_list_or_create_backups(self):
        svc = Mock(); svc.user = {'role': 'teacher'}
        with self.assertRaises(HTTPException): routes.backups(svc)
        with self.assertRaises(HTTPException): routes.start_backup(BackgroundTasks(), svc)
        svc.store.rows.assert_not_called()

    def test_disconnected_school_cannot_queue_backup(self):
        svc = Mock(); svc.user = {'role': 'admin'}; svc.store.config.return_value = {'enabled': False}
        with self.assertRaises(HTTPException): routes.start_backup(BackgroundTasks(), svc)
        svc.store.execute.assert_not_called()

    def test_worker_lock_rejects_another_process_and_releases_on_close(self):
        import subprocess
        import sys
        from drive_documents.backups import acquire_worker_lock
        child = """from pathlib import Path
import sys
from drive_documents.backups import acquire_worker_lock
from fastapi import HTTPException
with Path(sys.argv[1]).open('a+b') as handle:
    try: acquire_worker_lock(handle)
    except HTTPException: sys.exit(3)
"""
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'worker.lock'
            with path.open('a+b') as handle:
                acquire_worker_lock(handle)
                self.assertEqual(subprocess.run([sys.executable,'-c',child,str(path)],capture_output=True,cwd=Path(__file__).parent).returncode,3)
            self.assertEqual(subprocess.run([sys.executable,'-c',child,str(path)],capture_output=True,cwd=Path(__file__).parent).returncode,0)

    def test_worker_captures_verified_routing_and_clears_context(self):
        # No host/database/path can be supplied by the caller: worker uses captured school identity.
        from request_context import get_school_id, get_tenant_id
        with patch.dict('sys.modules', {'fcntl': Mock()}), patch('drive_documents.backups.database.get_db_connection', return_value=None) as db:
            run('school-a', 'school-a', 'scope', 'job')
            db.assert_called_once_with(overrides={'school_id': 'school-a'})
        self.assertEqual(get_school_id(), ''); self.assertEqual(get_tenant_id(), '')


@unittest.skipUnless(os.getenv('ERP_DRIVE_MYSQL_TESTS') == '1', 'Isolated MySQL tests require opt-in.')
class MySQLBackupTests(unittest.TestCase):
    def test_school_snapshot_upload_and_restore_leave_source_unchanged(self):
        import uuid
        import database
        from drive_document_migration import ensure_drive_document_tables
        from drive_documents.policy import scope_key
        from drive_documents import google
        from drive_documents.store import Store
        from school_backup import restore_new
        name = 'erp_drive_backup_test_' + uuid.uuid4().hex[:12]
        base = database.get_provisioning_connection()
        conn = None
        restored = None
        cursor = base.cursor()
        try:
            cursor.execute('CREATE DATABASE `' + name + '` CHARACTER SET utf8mb4')
            conn = database.get_provisioning_connection(name)
            ensure_drive_document_tables(conn)
            cur = conn.cursor(); cur.execute('CREATE TABLE private_school_fixture(id INT PRIMARY KEY,photo LONGBLOB) ENGINE=InnoDB')
            cur.execute('INSERT INTO private_school_fixture VALUES(1,%s)', (b'private-school-photo',)); conn.commit(); cur.close()
            scope = scope_key('test-school', 'test-school')
            with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'GOOGLE_DRIVE_DOCUMENT_TOKEN_KEY': 'test-only-key-' + 'x'*40, 'GOOGLE_DRIVE_BACKUP_STAGING_DIR': tmp}):
                store = Store(conn, scope)
                store.execute('INSERT INTO drive_document_connections(scope,account_id,refresh_token,enabled) VALUES(%s,%s,%s,TRUE)', (scope, 'account', google.encrypt('fake-refresh', scope)))
                store.execute("INSERT INTO drive_school_backups(id,scope,actor,status) VALUES('job',%s,'admin','queued')", (scope,)); store.commit()
                saved = Path(tmp) / 'verified.gz'
                def capture(drive, path, school_scope, job, parent, sha):
                    self.assertEqual(school_scope, scope)
                    saved.write_bytes(path.read_bytes())
                    self.assertEqual(hashlib.sha256(saved.read_bytes()).hexdigest(), sha)
                    return 'fake-private-drive-file', saved.stat().st_size
                drive = Mock(); drive.about.return_value = {'user': {'permissionId': 'account'}}
                with patch('drive_documents.backups.database.get_db_connection', side_effect=lambda **kw: database.get_provisioning_connection(name)), patch('drive_documents.backups.google.Drive', return_value=drive), patch.object(Store, 'folder', return_value='private-folder'), patch('drive_documents.backups.upload', side_effect=capture):
                    run('test-school', 'test-school', scope, 'job')
                result = store.one("SELECT * FROM drive_school_backups WHERE id='job'")
                self.assertEqual(result['status'], 'completed', result['message'])
                self.assertEqual(store.one('SELECT photo FROM private_school_fixture WHERE id=1')['photo'], b'private-school-photo')
                with gzip.open(saved, 'rt') as stream:
                    self.assertEqual(json.loads(next(stream))['database'], name)
                config = database.refresh_db_config()
                self.assertIn(config['host'], {'localhost', '127.0.0.1', '::1'})
                # Restore creates its own fresh database on the same isolated local test server.
                server_config = {key:config[key] for key in ('host','port','user','password')}
                report = restore_new(saved, server_config, result['sha256'])
                restored = report['database']
                self.assertTrue(report['content_verified'])
                self.assertEqual(store.rows('SELECT id FROM drive_school_backups WHERE scope=%s', ('other-school',)), [])
        finally:
            if conn: conn.close()
            if restored:
                self.assertTrue(restored.startswith('restore_drill_'))
                cursor.execute('DROP DATABASE `' + restored + '`')
            cursor.execute('DROP DATABASE IF EXISTS `' + name + '`')
            cursor.close(); base.close()


if __name__ == '__main__': unittest.main()
