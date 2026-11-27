"""Local-only existing-school account migration. Default is a read-only inventory.

No school tables are rewritten or renamed. Ambiguous shared databases stop the
migration instead of guessing ownership. Backups and evidence stay in artifacts.
"""
import argparse
import gzip
import json
import secrets
import sys
from collections import deque
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
import database
import local_school_credentials as vault
from school_database_access import provision_access
from school_backup import backup


def local(config):
    vault.identity({**config, 'database': config.get('database', '')})
    return config


def connect(config):
    local(config)  # Guard before opening ANY connection.
    return database.mysql.connector.connect(**database._strip_connection_metadata(config), connection_timeout=5)


def inventory(admin):
    cur = admin.cursor()
    cur.execute('SHOW DATABASES')
    names = [r[0] for r in cur.fetchall()]
    schools, ownership = [], {}
    try:
        for name in names:
            if name in {'mysql', 'sys', 'information_schema', 'performance_schema'}:
                continue
            database.validate_database_name(name)
            cur.execute(f'SHOW TABLES FROM `{name}`')
            tables = {r[0].lower() for r in cur.fetchall()}
            if 'erp_schools' in tables:
                cur.execute(f'SELECT db_host,db_port,db_name,COUNT(*) FROM `{name}`.erp_schools GROUP BY db_host,db_port,db_name HAVING COUNT(*)>1')
                if cur.fetchall():
                    raise RuntimeError('Legacy directory has multiple schools sharing a database: ' + name)
            if 'company_tenants' in tables:
                cur.execute(f'SELECT tenant_id,db_host,db_port,db_name FROM `{name}`.company_tenants')
                for tenant, host, port, db in cur.fetchall():
                    local(dict(host=host, port=port, database=db))
                    ownership.setdefault((int(port), db), set()).add(tenant)
            if 'erp_users' in tables and 'company_tenants' not in tables and not name.startswith('restore_drill_'):
                schools.append(name)
        conflicts = {str(k): sorted(v) for k, v in ownership.items() if len(v) > 1}
        if conflicts:
            raise RuntimeError('Shared database ownership needs an explicit data split: ' + json.dumps(conflicts))
        return schools, names
    finally:
        cur.close()


def snapshot(config, path):
    conn = connect(config)
    try:
        receipt = backup(conn, path)
    finally:
        conn.close()
    with gzip.open(path, 'rt', encoding='utf-8') as source:
        trailer = json.loads(deque(source, maxlen=1)[0])
    return receipt, trailer


@contextmanager
def stable_school(config):
    """Prevent concurrent local writers from invalidating the before/after check."""
    conn = connect(config)
    cur = conn.cursor()
    try:
        cur.execute('SET SESSION lock_wait_timeout=15')
        cur.execute('SHOW TABLES')
        names = [r[0] for r in cur.fetchall()]
        if names:
            cur.execute('LOCK TABLES ' + ','.join('`' + n.replace('`', '``') + '` READ' for n in names))
        yield
    finally:
        try:
            cur.execute('UNLOCK TABLES')
        finally:
            cur.close()
            conn.close()


def verify(config, other_databases):
    conn = connect(config)
    try:
        cur = conn.cursor()
        cur.execute('SELECT DATABASE()')
        assert cur.fetchone()[0] == config['database']
        cur.execute('SHOW DATABASES')
        visible = {r[0] for r in cur.fetchall()}
        allowed = {config['database'], 'information_schema', 'performance_schema'}
        if visible - allowed:
            raise RuntimeError('School can list unrelated databases: ' + str(visible - allowed))
        denied = 0
        for other in other_databases:
            if other in allowed:
                continue
            try:
                cur.execute('USE `' + other.replace('`', '``') + '`')
            except database.mysql.connector.Error as exc:
                if exc.errno != 1044:
                    raise
                denied += 1
            else:
                raise RuntimeError('Cross-database access permitted: ' + other)
        cur.close()
        return denied
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--resume', type=Path, help='Resume an existing local evidence directory')
    args = parser.parse_args()
    master = local(database.refresh_master_db_config())
    school_server = local(database.refresh_db_config())
    # This command is deliberately incapable of migrating a remote server.
    for field in ('host', 'port', 'user', 'password'):
        import os
        override = os.getenv('ERP_PROVISION_DB_' + field.upper())
        if override is not None:
            school_server[field] = int(override) if field == 'port' else override
    local(school_server)
    config = {k: school_server[k] for k in ('host', 'port', 'user', 'password')}
    admin = connect(config)
    try:
        schools, all_databases = inventory(admin)
        print(json.dumps(dict(local_only=True, school_databases=schools, apply=args.apply)), flush=True)
        if not args.apply:
            return
        output = args.resume.resolve() if args.resume else ROOT / 'artifacts' / ('local-school-isolation-' + datetime.now().strftime('%Y%m%d-%H%M%S'))
        if not output.resolve().is_relative_to((ROOT / 'artifacts').resolve()):
            raise RuntimeError('Resume directory must stay inside local artifacts')
        output.mkdir(parents=True, exist_ok=True)
        report_path = output / 'report.json'
        report = json.loads(report_path.read_text()) if args.resume else dict(local_only=True, schools=[], old_accounts_locked=[])
        completed = {entry['database'] for entry in report['schools']}
        for name in schools:
            school = {**config, 'database': name}
            credentials = vault.lookup(school)
            if name in completed:
                if not credentials:
                    raise RuntimeError('Completed school is missing its local credential record: ' + name)
                verify({**school, **credentials}, all_databases)
                continue
            if not credentials:
                credentials = provision_access(name, school, publish=False)
            restricted = {**school, **credentials}
            attempt = name + '-' + secrets.token_hex(3)
            with stable_school(school):
                before, fingerprint_before = snapshot(school, output / (attempt + '-before.jsonl.gz'))
                denied = verify(restricted, all_databases)
                after, fingerprint_after = snapshot(school, output / (attempt + '-after.jsonl.gz'))
                if fingerprint_before != fingerprint_after:
                    raise RuntimeError('School data changed during migration; credentials not switched: ' + name)
                vault.save(school, credentials)
            report['schools'].append(dict(database=name, user=credentials['user'],
                tables=before['tables'], rows=before['rows'], content_unchanged=True,
                denied_database_accesses=denied, backup=before))
            (output / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
            print(f"Verified {name}: {before['rows']} rows unchanged, {denied} other databases denied", flush=True)
        # Retire former dedicated school identities, including existing sessions.
        # Never revoke or lock company/root accounts or an unrecognized identity.
        cur = admin.cursor()
        cur.execute('SELECT User,Host,Db FROM mysql.db')
        old = {(user, host) for user, host, db in cur.fetchall()
               if user.startswith('school_') and db.replace('\\_', '_') in schools}
        current = {s['user'] for s in report['schools']}
        for user, host in sorted(old):
            if user in current or user == master['user']:
                continue
            cur.execute('ALTER USER %s@%s ACCOUNT LOCK', (user, host))
            cur.execute('SELECT ID FROM information_schema.PROCESSLIST WHERE USER=%s', (user,))
            for (session,) in cur.fetchall():
                cur.execute('KILL CONNECTION ' + str(int(session)))
            report['old_accounts_locked'].append(dict(user=user, host=host))
        cur.close()
        database.clear_tenant_connection_pools()
        database.clear_school_db_config_cache()
        (output / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        print('Evidence: ' + str(output / 'report.json'), flush=True)
    finally:
        admin.close()


if __name__ == '__main__':
    main()
