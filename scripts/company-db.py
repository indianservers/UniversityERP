"""Explicit control-plane initialization/import, school migrations and offsite backups.

Examples (configure ERP_MASTER_DB_* first):
  company-db.py init
  company-db.py import-legacy --registry /path/tenants.json --signups /path/signup.sqlite3
  company-db.py migrate-schools --batch-size 10 --concurrency 2
  company-db.py backup-school TENANT_ID --bucket OFFSITE_BUCKET
"""
import argparse
import json
import os
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import company_store
import database
from tenant_config import list_tenants, get_tenant_by_id


def import_sqlite(path, permitted):
    if not path:
        return {}
    # URI read-only mode never creates or changes a legacy store.
    source = sqlite3.connect(Path(path).resolve().as_uri() + '?mode=ro', uri=True)
    source.row_factory = sqlite3.Row
    counts = {}
    try:
        present = {r[0] for r in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        with company_store.session() as target:
            for table in permitted:
                if table not in present:
                    continue
                rows = source.execute('SELECT * FROM "' + table + '"').fetchall()
                for row in rows:
                    if table == 'usage_meta' and row['key'] == 'started_at':
                        # This migration preserves the legacy metering coverage boundary.
                        target.execute("UPDATE usage_meta SET value=? WHERE key='started_at'", (row['value'],))
                    names = list(row.keys())
                    fields = ','.join('`' + n + '`' for n in names)
                    placeholders = ','.join(['?'] * len(names))
                    # Conflict-safe retry: skip only rows whose complete values match.
                    where = ' AND '.join('`' + n + '` <=> ?' for n in names)
                    if target.execute(f'SELECT COUNT(*) FROM {table} WHERE {where}', tuple(row)).fetchone()[0]:
                        continue
                    target.execute(f'INSERT INTO {table} ({fields}) VALUES ({placeholders})', tuple(row))
                for row in rows:
                    where = ' AND '.join('`' + n + '` <=> ?' for n in row.keys())
                    if not target.execute(f'SELECT COUNT(*) FROM {table} WHERE {where}', tuple(row)).fetchone()[0]:
                        raise RuntimeError('Import verification failed: ' + table)
                counts[table] = len(rows)
    finally:
        source.close()
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('init')
    retire = commands.add_parser('retire-empty-legacy')
    retire.add_argument('--schema-backup', required=True)
    legacy = commands.add_parser('import-legacy')
    for name in ('registry', 'signups', 'access', 'usage'):
        legacy.add_argument('--' + name)
    migrate = commands.add_parser('migrate-schools')
    migrate.add_argument('--batch-size', type=int, default=10)
    migrate.add_argument('--concurrency', type=int, default=2)
    migrate.add_argument('--tenant', action='append')
    backup = commands.add_parser('backup-school')
    backup.add_argument('tenant')
    location = backup.add_mutually_exclusive_group(required=True)
    location.add_argument('--bucket')
    location.add_argument('--local-dir')
    backup.add_argument('--endpoint-url')
    backup.add_argument('--prefix', default='school-backups')
    fleet_backup = commands.add_parser('backup-schools')
    fleet_backup.add_argument('--local-dir', required=True)
    fleet_backup.add_argument('--concurrency', type=int, choices=(1, 2), default=1)
    args = parser.parse_args()
    if args.command == 'init':
        company_store.initialize()
        print('Company master schema initialized; no school records copied')
    elif args.command == 'retire-empty-legacy':
        names = {'erp_users','erp_sessions','parent_details','parent_student_map','school_notifications','parent_notification_read_status'}
        conn = database.get_master_db_connection()
        cur = conn.cursor(buffered=True)
        try:
            cur.execute('SHOW TABLES'); tables = [r[0] for r in cur.fetchall() if r[0].lower() in names]
            if tables:
                cur.execute('LOCK TABLES ' + ','.join('`'+t+'` WRITE' for t in tables))
            definitions = {}
            for table in tables:
                cur.execute('SELECT COUNT(*) FROM `'+table+'`')
                if cur.fetchone()[0]:
                    raise RuntimeError('Legacy master contains school records; move and verify them in their school DB before retiring: '+table)
                cur.execute('SHOW CREATE TABLE `'+table+'`'); definitions[table] = cur.fetchone()[1]
            path = Path(args.schema_backup); path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(definitions, indent=2), encoding='utf-8')
            with database.schema_maintenance():
                for table in tables:
                    cur.execute('DROP TABLE `'+table+'`')
            print(json.dumps(dict(retired_empty_tables=tables, schema_backup=str(path.resolve()))))
        finally:
            cur.execute('UNLOCK TABLES'); cur.close(); conn.close()
    elif args.command == 'import-legacy':
        result = {}
        if args.registry:
            payload = json.loads(Path(args.registry).read_text(encoding='utf-8'))
            if isinstance(payload, list): payload = dict(tenants=payload)
            current = company_store.read_registry()
            rows = {r['tenant_id']: r for r in current['tenants']}
            for row in payload['tenants']:
                if row['tenant_id'] in rows and rows[row['tenant_id']] != row:
                    raise RuntimeError('Master entry differs from legacy registry: ' + row['tenant_id'])
                rows[row['tenant_id']] = row
            company_store.write_registry(dict(tenants=list(rows.values()), revision=current['revision']))
            result['tenants'] = len(payload['tenants'])
        result['signups'] = import_sqlite(args.signups, ('applications','platform_history','applicant_links','platform_outbox','platform_settings','signup_attempts'))
        result['access'] = import_sqlite(args.access, ('sessions','login_attempts','platform_staff','operations'))
        result['usage'] = import_sqlite(args.usage, ('usage_hourly','usage_plans','usage_meta'))
        print(json.dumps(result))
    elif args.command == 'migrate-schools':
        from school_migrations import batch
        tenants = list_tenants()
        if args.tenant:
            tenants = [t for t in tenants if t.tenant_id in args.tenant]
        results = batch(tenants, args.batch_size, args.concurrency)
        print(json.dumps(results, indent=2))
        if any(r['state'] == 'failed' for r in results):
            raise SystemExit(1)
    elif args.command in ('backup-school', 'backup-schools'):
        from school_backup import backup, upload_offsite
        from tenant_work import school_job
        def run_backup(tenant):
            import secrets
            import company_access
            with school_job(tenant.tenant_id), tempfile.TemporaryDirectory(prefix='school-backup-') as temp:
                local = Path(args.local_dir).resolve() if args.local_dir else None
                folder = local / tenant.tenant_id if local else Path(temp)
                name = tenant.tenant_id + '-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + secrets.token_hex(3) + '.jsonl.gz'
                conn = database._pooled_connection(tenant.mysql_config(), tenant.tenant_id)
                try:
                    report = backup(conn, folder / name)
                finally:
                    conn.close()
                if local:
                    receipt = dict(path=report['path'], sha256=report['sha256'], verified=True, tables=report['tables'], rows=report['rows'])
                    Path(report['path'] + '.manifest.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
                    action = 'local_backup_verified'
                else:
                    receipt = upload_offsite(report, args.bucket, args.prefix, args.endpoint_url)
                    action = 'offsite_backup_verified'
                company_access.audit('backup-worker', tenant.tenant_id, action, receipt)
                return receipt
        if args.command == 'backup-school':
            tenant = get_tenant_by_id(args.tenant)
            if not tenant:
                raise RuntimeError('Unknown school')
            print(json.dumps(run_backup(tenant)))
        else:
            from concurrent.futures import ThreadPoolExecutor
            def attempt(tenant):
                try:
                    return dict(tenant_id=tenant.tenant_id, state='backed_up', **run_backup(tenant))
                except Exception as exc:
                    return dict(tenant_id=tenant.tenant_id,
                                state='busy' if getattr(exc, 'status_code', None) == 429 else 'failed',
                                error=str(exc))
            # Include suspended schools: subscription state must not cancel backups.
            failed = False
            with ThreadPoolExecutor(max_workers=args.concurrency) as workers:
                for receipt in workers.map(attempt, list_tenants()):
                    print(json.dumps(receipt), flush=True)
                    failed |= receipt['state'] != 'backed_up'
            if failed:
                raise SystemExit(1)


if __name__ == '__main__':
    main()
