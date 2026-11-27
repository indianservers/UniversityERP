"""Streaming single-school backups and restores into a NEW database only.

Production delivery is S3-compatible off-server object storage. Local archives
are staging files, not a substitute for offsite delivery. No school data enters
the company database. Restore drills must use a separate, disposable DB server.
"""
import base64
import gzip
import hashlib
import json
import secrets
import shutil
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path

import database


def encode(value):
    if isinstance(value, (bytes, bytearray)):
        return {'$bytes': base64.b64encode(value).decode()}
    if isinstance(value, (datetime, date, time, Decimal)):
        return str(value)
    if isinstance(value, timedelta):
        return str(value)
    raise TypeError(type(value).__name__)


def decode(value):
    return base64.b64decode(value['$bytes']) if isinstance(value, dict) and '$bytes' in value else value


def quote(name):
    return '`' + name.replace('`', '``') + '`'


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def row_fingerprint(row):
    canonical = json.dumps(row, default=encode, separators=(',', ':')).encode('utf-8')
    return int.from_bytes(hashlib.sha256(canonical).digest(), 'big')


def backup(connection, destination, *, free_reserve_bytes=0):
    """Consistent InnoDB snapshot; refuse unsupported objects rather than omit them."""
    path = Path(destination)
    path.parent.mkdir(parents=True, exist_ok=True)
    counts, fingerprints = {}, {}
    cur = connection.cursor(buffered=True)
    try:
        connection.rollback()
        cur.execute('SELECT GET_LOCK(%s,5)', ('school-schema:' + connection.database,))
        if cur.fetchone()[0] != 1:
            raise RuntimeError('School schema maintenance is running; retry backup later')
        cur.execute("SELECT TABLE_NAME,ENGINE,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME")
        tables = cur.fetchall()
        if any(engine != 'InnoDB' or kind != 'BASE TABLE' for _, engine, kind in tables):
            raise RuntimeError('Backup requires InnoDB base tables; migrate unsupported tables/views first')
        for catalog, field in [('TRIGGERS', 'TRIGGER_SCHEMA'), ('ROUTINES', 'ROUTINE_SCHEMA'), ('EVENTS', 'EVENT_SCHEMA')]:
            cur.execute(f'SELECT COUNT(*) FROM information_schema.{catalog} WHERE {field}=DATABASE()')
            if cur.fetchone()[0]:
                raise RuntimeError('Use a native MySQL backup for stored routines, events or triggers')
        connection.rollback()
        cur.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
        cur.execute('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY')
        with gzip.open(path, 'wt', encoding='utf-8', newline='\n') as out:
            records = 0
            def write(record):
                nonlocal records
                if free_reserve_bytes and records % 25 == 0 and shutil.disk_usage(path.parent).free < free_reserve_bytes:
                    raise RuntimeError('Backup staging space is low; export stopped safely')
                out.write(json.dumps(record, default=encode, separators=(',', ':')) + '\n')
                records += 1
            write(dict(format='school-backup-v2', database=connection.database))
            for table, _, _ in tables:
                cur.execute('SHOW CREATE TABLE ' + quote(table))
                ddl = cur.fetchone()[1]
                cur.execute('SHOW COLUMNS FROM ' + quote(table))
                columns = [r[0] for r in cur.fetchall() if 'GENERATED' not in r[5]]
                write(dict(table=table, ddl=ddl, columns=columns))
                data = connection.cursor()
                try:
                    data.execute('SELECT ' + ','.join(map(quote, columns)) + ' FROM ' + quote(table))
                    count = 0
                    fingerprint = 0
                    while True:
                        # Photo BLOBs can be several MB; keep small-server memory bounded.
                        rows = data.fetchmany(1)
                        if not rows:
                            break
                        for row in rows:
                            write(dict(row=row))
                            count += 1
                            fingerprint = (fingerprint + row_fingerprint(row)) % (1 << 256)
                    counts[table] = count
                    fingerprints[table] = format(fingerprint, '064x')
                finally:
                    data.close()
            write(dict(counts=counts, fingerprints=fingerprints))
        return dict(path=str(path.resolve()), sha256=sha256(path), tables=len(counts), rows=sum(counts.values()), counts=counts)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    finally:
        connection.rollback()
        try:
            cur.execute('SELECT RELEASE_LOCK(%s)', ('school-schema:' + connection.database,)); cur.fetchone()
        finally:
            cur.close()


def upload_offsite(report, bucket, prefix='school-backups', endpoint_url=None):
    if not bucket:
        raise RuntimeError('An off-server object-storage bucket is required')
    import boto3
    client = boto3.client('s3', endpoint_url=endpoint_url)
    path = Path(report['path'])
    key = prefix.strip('/') + '/' + path.name
    client.upload_file(str(path), bucket, key, ExtraArgs={
        'ServerSideEncryption': 'AES256', 'Metadata': {'sha256': report['sha256']}})
    # Verify the uploaded bytes, not just provider-reported metadata.
    response = client.get_object(Bucket=bucket, Key=key)
    digest = hashlib.sha256()
    try:
        for chunk in response['Body'].iter_chunks(chunk_size=1024 * 1024):
            digest.update(chunk)
    finally:
        response['Body'].close()
    if digest.hexdigest() != report['sha256']:
        raise RuntimeError('Offsite backup checksum mismatch')
    return dict(bucket=bucket, key=key, sha256=report['sha256'], verified=True)


def restore_new(path, server_config, expected_sha256):
    """Never accepts an existing database name; never overwrites a school."""
    if sha256(path) != expected_sha256:
        raise RuntimeError('Backup checksum mismatch')
    target = 'restore_drill_' + secrets.token_hex(12)
    config = {k: server_config[k] for k in ('host', 'port', 'user', 'password')}
    conn = database.mysql.connector.connect(**config, connection_timeout=5)
    cur = conn.cursor(buffered=True)
    try:
        cur.execute(f'CREATE DATABASE {quote(target)} CHARACTER SET utf8mb4')
        cur.execute('USE ' + quote(target))
        cur.execute('SET FOREIGN_KEY_CHECKS=0')
        table = columns = expected = expected_fingerprints = None
        restored_columns = {}
        with gzip.open(path, 'rt', encoding='utf-8') as source:
            header = json.loads(next(source))
            if header.get('format') != 'school-backup-v2':
                raise RuntimeError('Unsupported backup format')
            for line in source:
                item = json.loads(line)
                if 'ddl' in item:
                    table, columns = item['table'], item['columns']
                    restored_columns[table] = columns
                    # Only restore archives generated by this tool and authenticated by SHA256.
                    if not item['ddl'].startswith('CREATE TABLE ' + quote(table)):
                        raise RuntimeError('Invalid table definition')
                    cur.execute(item['ddl'])
                elif 'row' in item:
                    cur.execute('INSERT INTO ' + quote(table) + ' (' + ','.join(map(quote, columns)) + ') VALUES (' + ','.join(['%s'] * len(columns)) + ')', tuple(decode(v) for v in item['row']))
                elif 'counts' in item:
                    expected = item['counts']
                    expected_fingerprints = item.get('fingerprints')
        if expected is None or expected_fingerprints is None:
            raise RuntimeError('Incomplete backup: missing final manifest')
        for table, count in expected.items():
            cur.execute('SELECT COUNT(*) FROM ' + quote(table))
            if cur.fetchone()[0] != count:
                raise RuntimeError('Restored row count mismatch: ' + table)
            cur.execute('SELECT ' + ','.join(map(quote, restored_columns[table])) + ' FROM ' + quote(table))
            fingerprint = sum(row_fingerprint(row) for row in cur.fetchall()) % (1 << 256)
            if format(fingerprint, '064x') != expected_fingerprints[table]:
                raise RuntimeError('Restored record content mismatch: ' + table)
        conn.commit()
        return dict(database=target, verified=True, content_verified=True, tables=len(expected), rows=sum(expected.values()))
    finally:
        cur.close(); conn.close()
