"""Private, bounded-memory exports using the same school-scoped OAuth connection.

One export per server at a time; no global backup directory is listed or exposed.
The read-only consistent snapshot contains only the authenticated school DB.
"""
import hashlib
import os
from pathlib import Path
import shutil
import tempfile
from urllib.parse import urlparse

from fastapi import HTTPException
import database
from request_context import set_request_context, clear_request_context
from school_backup import backup
from . import google
from .store import Store


def upload(drive, path, scope, job, parent, expected_sha):
    """1 MB resumable chunks; verify remote bytes with Drive's MD5 and size."""
    total = path.stat().st_size
    md5 = hashlib.md5()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            md5.update(chunk)
    file_id = drive.generate_id()
    meta = {'id': file_id, 'name': 'school-database-' + job + '.jsonl.gz', 'parents': [parent],
            'appProperties': {'school_scope': scope, 'backup_job': job, 'sha256': expected_sha}}
    _, headers, _ = drive.call(google.UPLOAD + '?uploadType=resumable', 'POST', meta,
                              headers={'X-Upload-Content-Type': 'application/gzip', 'X-Upload-Content-Length': str(total)})
    session = headers.get('Location') or headers.get('location')
    parsed = urlparse(session or '')
    if parsed.scheme != 'https' or parsed.netloc != 'www.googleapis.com' or not parsed.path.startswith('/upload/drive/'):
        raise HTTPException(502, 'Google returned an unexpected upload endpoint.')
    with path.open('rb') as stream:
        offset = 0
        while offset < total:
            chunk = stream.read(1024 * 1024)
            end = offset + len(chunk) - 1
            status, response, _ = drive.call(session, 'PUT', chunk, headers={'Content-Type': 'application/gzip',
                'Content-Length': str(len(chunk)), 'Content-Range': f'bytes {offset}-{end}/{total}'}, accepted=(200, 201, 308))
            if status in (200, 201):
                if end + 1 != total:
                    raise HTTPException(502, 'Google completed an incomplete backup upload.')
                offset = total
            else:
                committed = response.get('Range') or response.get('range') or ''
                new_offset = int(committed.rsplit('-', 1)[-1]) + 1 if committed else 0
                if new_offset <= offset or new_offset > end + 1:
                    raise HTTPException(503, 'Drive did not advance the backup upload. Please retry.')
                offset = new_offset
                stream.seek(offset)
    remote = drive.verify_private(file_id, scope)
    if int(remote.get('size', -1)) != total or remote.get('md5Checksum') != md5.hexdigest() or remote.get('appProperties', {}).get('backup_job') != job:
        raise HTTPException(502, 'Uploaded backup checksum verification failed.')
    return file_id, total


def acquire_worker_lock(handle):
    """Non-blocking process lock on Linux and standalone Windows servers."""
    try:
        if os.name == 'nt':
            import msvcrt
            handle.seek(0, os.SEEK_END)
            if not handle.tell():
                handle.write(b'0')
                handle.flush()
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except (BlockingIOError, PermissionError):
        raise HTTPException(503, 'Another school backup is using this server. Please retry shortly.') from None


def run(tenant, school, scope, job):
    conn = lock = None
    work = None
    set_request_context(tenant_id=tenant, school_id=school)
    try:
        conn = database.get_db_connection(overrides={'school_id': school})
        if not conn: raise RuntimeError('School database unavailable')
        store = Store(conn, scope)
        default_staging = str(Path(os.environ.get('LOCALAPPDATA', tempfile.gettempdir())) / 'SchoolERP' / 'drive-backups') if os.name == 'nt' else '/var/lib/school-drive-backups'
        base = Path(os.environ.get('GOOGLE_DRIVE_BACKUP_STAGING_DIR', default_staging))
        base.mkdir(mode=0o700, parents=True, exist_ok=True)
        lock = (base / 'worker.lock').open('a+b')
        acquire_worker_lock(lock)
        if shutil.disk_usage(base).free < 2 * 1024**3:
            raise HTTPException(503, 'Server backup staging space is low. Contact support.')
        with store.lock():
            cfg = store.config() or {}
            if not cfg.get('enabled') or not cfg.get('refresh_token'):
                raise HTTPException(409, 'School Drive was disconnected. Connect again before backing up.')
            # Serialize disconnect/account changes through completion, including upload.
            store.execute("UPDATE drive_school_backups SET status='running' WHERE id=%s AND scope=%s", (job, scope)); store.commit()
            drive = google.Drive(google.decrypt(cfg['refresh_token'], scope))
            if drive.about()['user']['permissionId'] != cfg['account_id']:
                raise HTTPException(409, 'School Drive account does not match the saved connection.')
            folder = store.folder(drive, ['School database backups'], '')
            drive.verify_private(folder, scope, folder=True)
            work = Path(tempfile.mkdtemp(prefix='backup-', dir=base))
            report = backup(conn, work / 'database.jsonl.gz', free_reserve_bytes=512 * 1024**2)
            file_id, size = upload(drive, Path(report['path']), scope, job, folder, report['sha256'])
            store.execute("UPDATE drive_school_backups SET status='completed',message='Uploaded and checksum verified.',drive_file_id=%s,sha256=%s,size_bytes=%s,table_count=%s,row_count=%s WHERE id=%s AND scope=%s",
                          (file_id, report['sha256'], size, report['tables'], report['rows'], job, scope))
            store.execute("INSERT INTO drive_document_audit(scope,actor,action,details) SELECT scope,actor,'backup_completed',%s FROM drive_school_backups WHERE id=%s AND scope=%s", ('{"checksum_verified":true}', job, scope))
            store.commit()
    except Exception as exc:
        # Errors must not disclose SQL, customer records, tokens, or remote session URLs.
        if conn:
            conn.rollback()
            message = exc.detail if isinstance(exc, HTTPException) and isinstance(exc.detail, str) else 'Backup did not complete. Contact support or retry; production data was not changed.'
            try:
                Store(conn, scope).execute("UPDATE drive_school_backups SET status='failed',message=%s WHERE id=%s AND scope=%s", (message[:240], job, scope))
                conn.commit()
            except Exception: conn.rollback()
    finally:
        if work: shutil.rmtree(work)
        if lock: lock.close()
        if conn: conn.close()
        clear_request_context()
