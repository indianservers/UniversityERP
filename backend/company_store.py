"""Company control-plane repository backed exclusively by the master MySQL DB.

Legacy SQLite is allowed only for an explicitly selected offline/test deployment.
The small query adapter preserves the existing portal's parameterized repository
interface; schema DDL is explicit MySQL and runs only through initialize().
"""
import json
import os
import re
import threading
from contextlib import contextmanager
from decimal import Decimal

from fastapi import HTTPException
import database


def enabled():
    mode = os.getenv('ERP_COMPANY_STORE', 'mysql').lower()
    if mode not in {'mysql', 'sqlite'}:
        raise RuntimeError('ERP_COMPANY_STORE must explicitly be mysql or sqlite')
    return mode == 'mysql'


TABLES = ('sessions', 'login_attempts', 'platform_staff', 'operations', 'applications',
          'platform_history', 'applicant_links', 'platform_outbox', 'platform_settings',
          'signup_attempts', 'usage_hourly', 'usage_plans', 'usage_meta')

# All keys are bounded and indexes fit utf8mb4; school operational tables are absent.
SCHEMA = {
 'sessions': 'digest VARCHAR(64) PRIMARY KEY, email VARCHAR(254) NOT NULL, expires DOUBLE NOT NULL',
 'login_attempts': 'peer VARCHAR(64) NOT NULL, at DOUBLE NOT NULL, INDEX attempts_peer_time(peer,at)',
 'platform_staff': 'email VARCHAR(254) PRIMARY KEY, password VARCHAR(255) NOT NULL, role VARCHAR(30) NOT NULL, active INT NOT NULL DEFAULT 1',
 'operations': 'id BIGINT AUTO_INCREMENT PRIMARY KEY, at DOUBLE NOT NULL, actor VARCHAR(254) NOT NULL, school VARCHAR(100) NOT NULL, action VARCHAR(100) NOT NULL, details LONGTEXT NOT NULL',
 'applications': '''id VARCHAR(64) PRIMARY KEY, college VARCHAR(255) NOT NULL, contact VARCHAR(120) NOT NULL,
 email VARCHAR(254) NOT NULL UNIQUE, phone VARCHAR(30) NOT NULL, city VARCHAR(150) NOT NULL,
 notes TEXT NOT NULL, status VARCHAR(30) NOT NULL, created_at VARCHAR(40) NOT NULL,
 source_ip VARCHAR(128) NOT NULL, tenant_id VARCHAR(100) NOT NULL DEFAULT '', reviewed_at VARCHAR(40) NOT NULL DEFAULT '',
 profile LONGTEXT NOT NULL DEFAULT ('{}'), version INT NOT NULL DEFAULT 1, assigned VARCHAR(254) NOT NULL DEFAULT '',
 priority VARCHAR(30) NOT NULL DEFAULT 'normal', tags TEXT NOT NULL DEFAULT (''), follow_up VARCHAR(40) NOT NULL DEFAULT '',
 archived INT NOT NULL DEFAULT 0, configuration LONGTEXT NOT NULL DEFAULT ('{}'), provisioning VARCHAR(30) NOT NULL DEFAULT '',
 provisioning_error TEXT NOT NULL DEFAULT (''), activated_at VARCHAR(40) NOT NULL DEFAULT '',
 INDEX signup_status_created(status,created_at), INDEX signup_reviewer(assigned,archived)''',
 'platform_history': 'id BIGINT AUTO_INCREMENT PRIMARY KEY, application VARCHAR(64) NOT NULL, actor VARCHAR(254) NOT NULL, action VARCHAR(100) NOT NULL, at VARCHAR(40) NOT NULL, reason TEXT NOT NULL, details LONGTEXT NOT NULL, INDEX history_target(application,id)',
 'applicant_links': 'digest VARCHAR(64) PRIMARY KEY, application VARCHAR(64) NOT NULL, purpose VARCHAR(60) NOT NULL, expires VARCHAR(40) NOT NULL, consumed INT NOT NULL DEFAULT 0',
 'platform_outbox': "id BIGINT AUTO_INCREMENT PRIMARY KEY, application VARCHAR(64) NOT NULL, recipient VARCHAR(254) NOT NULL, kind VARCHAR(60) NOT NULL, message TEXT NOT NULL, private_link TEXT NOT NULL, at VARCHAR(40) NOT NULL, state VARCHAR(40) NOT NULL DEFAULT 'development_preview'",
 'platform_settings': 'id INT PRIMARY KEY, data LONGTEXT NOT NULL',
 'signup_attempts': 'peer VARCHAR(128) NOT NULL, at VARCHAR(40) NOT NULL, INDEX signup_attempt_peer(peer,at)',
 'usage_hourly': '''school VARCHAR(100) NOT NULL, hour VARCHAR(40) NOT NULL, module VARCHAR(100) NOT NULL,
 requests BIGINT NOT NULL DEFAULT 0, billable BIGINT NOT NULL DEFAULT 0, errors BIGINT NOT NULL DEFAULT 0,
 rejected BIGINT NOT NULL DEFAULT 0, duration_ms DOUBLE NOT NULL DEFAULT 0, inbound BIGINT NOT NULL DEFAULT 0,
 outbound BIGINT NOT NULL DEFAULT 0, slow BIGINT NOT NULL DEFAULT 0, PRIMARY KEY(school,hour,module), INDEX usage_time(hour,school)''',
 'usage_plans': 'school VARCHAR(100) PRIMARY KEY, pack VARCHAR(100) NOT NULL, quota BIGINT, base_price DOUBLE, per_thousand DOUBLE, updated_at VARCHAR(40) NOT NULL',
 'usage_meta': '`key` VARCHAR(100) PRIMARY KEY, value TEXT NOT NULL',
}


class Row(dict):
    def __getitem__(self, key):
        return list(self.values())[key] if isinstance(key, int) else super().__getitem__(key)


class Result:
    def __init__(self, rows=(), rowcount=0, lastrowid=None):
        self.rows = iter(rows)
        self.rowcount, self.lastrowid = rowcount, lastrowid

    def fetchone(self):
        return next(self.rows, None)

    def fetchall(self):
        return list(self.rows)

    def __iter__(self):
        return self.rows


def translate(sql):
    # Rewrite identifiers/placeholders only outside SQL literals.
    pieces = re.split(r"('(?:''|[^'])*')", sql)
    for i in range(0, len(pieces), 2):
        text = pieces[i].replace('?', '%s')
        for table in TABLES:
            text = re.sub(r'\b' + table + r'\b', 'company_' + table, text, flags=re.I)
        text = re.sub(r'(?<!`)\bkey\b(?!`)', '`key`', text)
        pieces[i] = text
    sql = ''.join(pieces)
    sql = re.sub(r'INSERT OR IGNORE', 'INSERT IGNORE', sql, flags=re.I)
    sql = re.sub(r'INSERT OR REPLACE', 'REPLACE', sql, flags=re.I)
    sql = re.sub(r'ON CONFLICT\s*\([^)]*\)\s*DO UPDATE SET', 'ON DUPLICATE KEY UPDATE', sql, flags=re.I)
    sql = re.sub(r'excluded\.(\w+)', r'VALUES(\1)', sql, flags=re.I)
    if sql.startswith('ROLLBACK TO '):
        sql = sql.replace('ROLLBACK TO ', 'ROLLBACK TO SAVEPOINT ', 1)
    if sql.startswith('RELEASE '):
        sql = sql.replace('RELEASE ', 'RELEASE SAVEPOINT ', 1)
    return sql


class Store:
    dialect = 'mysql'

    def __init__(self):
        import database
        self.conn = database.get_master_db_connection()
        if not self.conn:
            raise HTTPException(503, 'Company master database unavailable')
        self.locks = []
        cur = self.conn.cursor()
        try:
            # Work leases lock an explicit tenant row. READ COMMITTED avoids
            # unrelated tenants contending on InnoDB empty-range gap locks.
            cur.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
        finally:
            cur.close()

    def execute(self, sql, params=()):
        if sql.strip().upper() == 'BEGIN IMMEDIATE':
            # Preserve SQLite's serialized writer semantics across backend workers.
            # Release GET_LOCK explicitly at commit/rollback, like SQLite's writer lock.
            if not self.locks:
                name = 'company-writer:' + str(self.conn.database)
                cur = self.conn.cursor(buffered=True)
                try:
                    cur.execute('SELECT GET_LOCK(%s, 5)', (name[:64],))
                    if cur.fetchone()[0] != 1:
                        raise HTTPException(503, 'Company update busy; retry later')
                    self.locks.append(name[:64])
                finally:
                    cur.close()
            self.conn.commit()
            return Result()
        cur = self.conn.cursor(dictionary=True, buffered=True)
        try:
            cur.execute(translate(sql), tuple(params))
            # MySQL SUM(integer) returns Decimal; preserve integer counts while
            # keeping the portal's duration/rate calculations compatible.
            rows = [Row({k: (int(v) if v == v.to_integral_value() else float(v))
                         if isinstance(v, Decimal) else v for k, v in r.items()})
                    for r in cur.fetchall()] if cur.with_rows else []
            return Result(rows, cur.rowcount, cur.lastrowid)
        finally:
            cur.close()

    def commit(self):
        self.conn.commit()
        self._release_locks()

    def rollback(self):
        self.conn.rollback()
        self._release_locks()

    def _release_locks(self):
        for name in self.locks:
            cur = self.conn.cursor(buffered=True)
            try:
                cur.execute('SELECT RELEASE_LOCK(%s)', (name,)); cur.fetchone()
            finally:
                cur.close()
        self.locks.clear()

    def close(self):
        try:
            self.rollback()
        finally:
            self.conn.close()


@contextmanager
def session():
    db = Store()
    try:
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()


@database.schema_maintenance()
def initialize():
    """Explicit maintenance command; never invoked by a normal HTTP request."""
    import database
    with database.schema_maintenance():
        database.ensure_master_database_exists()
    with session() as db:
        cur = db.conn.cursor()
        try:
            for table, columns in SCHEMA.items():
                cur.execute(f'CREATE TABLE IF NOT EXISTS company_{table} ({columns}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4')
            for ddl in (
                'company_registry_state(id INT PRIMARY KEY, revision BIGINT NOT NULL)',
                'company_tenants(tenant_id VARCHAR(100) PRIMARY KEY, db_host VARCHAR(255) NOT NULL, db_port INT NOT NULL, db_name VARCHAR(100) NOT NULL, payload LONGTEXT NOT NULL, UNIQUE KEY unique_school_db(db_host,db_port,db_name), UNIQUE KEY unique_school_name(db_name))',
                'company_tenant_hosts(hostname VARCHAR(253) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL, INDEX tenant_hosts(tenant_id))',
                'company_database_owners(db_name VARCHAR(100) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL UNIQUE)',
                'company_school_credentials(tenant_id VARCHAR(100) PRIMARY KEY, username VARCHAR(100) NOT NULL, encrypted_password TEXT NOT NULL)',
                'company_limit_state(tenant_id VARCHAR(100) PRIMARY KEY, rate_window BIGINT NOT NULL, requests INT NOT NULL)',
                'company_work_leases(token VARCHAR(64) PRIMARY KEY, tenant_id VARCHAR(100) NOT NULL, kind VARCHAR(20) NOT NULL, expires DOUBLE NOT NULL, INDEX work_limits(tenant_id,kind,expires))',
            ):
                cur.execute(f'CREATE TABLE IF NOT EXISTS {ddl} ENGINE=InnoDB DEFAULT CHARSET=utf8mb4')
            cur.execute('SHOW INDEX FROM company_tenants')
            if not any(row[2] == 'unique_school_name' for row in cur.fetchall()):
                cur.execute('ALTER TABLE company_tenants ADD UNIQUE KEY unique_school_name(db_name)')
            cur.execute('INSERT IGNORE INTO company_registry_state VALUES(1,0)')
            cur.execute('INSERT IGNORE INTO company_database_owners SELECT db_name,tenant_id FROM company_tenants')
            cur.execute("INSERT IGNORE INTO company_usage_meta VALUES('started_at', UTC_TIMESTAMP())")
        finally:
            cur.close()


def credential_cipher():
    import base64
    import hashlib
    from cryptography.fernet import Fernet
    secret = os.getenv('ERP_TENANT_CREDENTIAL_KEY') or os.getenv('ERP_AUTH_SECRET')
    if not secret:
        raise RuntimeError('ERP_TENANT_CREDENTIAL_KEY is required to protect school credentials')
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(('school-db-v1:' + secret).encode()).digest()))


def save_credentials(tenant_id, username, password):
    encrypted = credential_cipher().encrypt(password.encode()).decode()
    with session() as db:
        cur = db.conn.cursor()
        try:
            cur.execute('INSERT INTO company_school_credentials VALUES(%s,%s,%s) ON DUPLICATE KEY UPDATE username=VALUES(username),encrypted_password=VALUES(encrypted_password)', (tenant_id, username, encrypted))
        finally:
            cur.close()


def credentials(tenant_id):
    with session() as db:
        cur = db.conn.cursor(buffered=True)
        try:
            cur.execute('SELECT username,encrypted_password FROM company_school_credentials WHERE tenant_id=%s', (tenant_id,))
            row = cur.fetchone()
            return dict(user=row[0], password=credential_cipher().decrypt(row[1].encode()).decode()) if row else None
        finally:
            cur.close()


def find_tenant(*, tenant_id=None, hostname=None):
    with session() as db:
        cur = db.conn.cursor(buffered=True)
        try:
            if tenant_id is not None:
                cur.execute('SELECT payload FROM company_tenants WHERE tenant_id=%s', (tenant_id,))
            else:
                cur.execute('SELECT t.payload FROM company_tenants t JOIN company_tenant_hosts h ON h.tenant_id=t.tenant_id WHERE h.hostname=%s', (hostname,))
            row = cur.fetchone()
            return json.loads(row[0]) if row else None
        finally:
            cur.close()


_cache_lock = threading.Lock()
_cache = None


def read_registry():
    global _cache
    with session() as db:
        cur = db.conn.cursor(buffered=True)
        try:
            cur.execute('SELECT revision FROM company_registry_state WHERE id=1')
            revision = cur.fetchone()[0]
            with _cache_lock:
                if _cache and _cache[0] == (str(db.conn.database), revision):
                    return json.loads(_cache[1])
                cur.execute('SELECT payload FROM company_tenants ORDER BY tenant_id')
                payload = dict(tenants=[json.loads(r[0]) for r in cur.fetchall()], revision=revision)
                _cache = ((str(db.conn.database), revision), json.dumps(payload))
                return payload
        finally:
            cur.close()


def write_registry(payload):
    import database
    from tenant_config import _tenant_from_dict
    rows = payload.get('tenants', [])
    master = database.refresh_master_db_config()
    with session() as db:
        cur = db.conn.cursor(buffered=True)
        try:
            cur.execute('SELECT revision FROM company_registry_state WHERE id=1 FOR UPDATE')
            revision = cur.fetchone()[0]
            if 'revision' in payload and payload['revision'] != revision:
                raise HTTPException(409, 'Tenant directory changed; reload and retry')
            cur.execute('DELETE FROM company_tenant_hosts')
            cur.execute('DELETE FROM company_tenants')
            for row in rows:
                tenant = _tenant_from_dict(row)
                config = tenant.mysql_config(require_credentials=False)
                host = str(config['host']).lower()
                name = str(config['database']).lower()
                if name == str(master['database']).lower():
                    raise HTTPException(409, 'School database cannot be the company master database')
                # Retain ownership after directory removal. A retained school DB
                # must never be reassigned to a different school later.
                cur.execute('SELECT tenant_id FROM company_database_owners WHERE db_name=%s FOR UPDATE', (name,))
                owner = cur.fetchone()
                if owner and owner[0] != tenant.tenant_id:
                    raise HTTPException(409, 'Database is permanently owned by another school')
                cur.execute('INSERT IGNORE INTO company_database_owners VALUES(%s,%s)', (name, tenant.tenant_id))
                cur.execute('SELECT db_name FROM company_database_owners WHERE tenant_id=%s', (tenant.tenant_id,))
                if cur.fetchone()[0] != name:
                    raise HTTPException(409, 'A school must keep its unique database identity')
                cur.execute('INSERT INTO company_tenants VALUES(%s,%s,%s,%s,%s)',
                            (tenant.tenant_id, host, config['port'], name, json.dumps(row)))
                for hostname in tenant.hostnames:
                    cur.execute('INSERT INTO company_tenant_hosts VALUES(%s,%s)', (hostname, tenant.tenant_id))
            cur.execute('UPDATE company_registry_state SET revision=revision+1 WHERE id=1')
        except database.mysql.connector.IntegrityError as exc:
            raise HTTPException(409, 'Hostname or database already belongs to another school') from exc
        finally:
            cur.close()
