"""Revocable owner sessions for the company control plane."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager, closing
from contextvars import ContextVar
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import HTTPException
from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse

OWNER_EMAIL = 'saisatish@indianservers.com'
COOKIE = 'erp_company_session'
SESSION_SECONDS = 8 * 60 * 60
DB_PATH = Path(os.getenv('ERP_COMPANY_ACCESS_DB', Path(__file__).with_name('company_access.sqlite3')))
_token = ContextVar('company_session_token', default='')


def company_host_allowed(hostname, school_hostnames):
    """Allow an explicitly selected company host, including a temporary school host.

    This selects routing only; company authentication and origin checks still apply.
    An unset allowlist retains the separate-company-host deployment policy.
    """
    from tenant_config import normalize_hostname
    hostname = normalize_hostname(hostname)
    configured = os.getenv('ERP_COMPANY_ADMIN_HOSTS', '').strip()
    if configured:
        allowed = {normalize_hostname(value.strip()) for value in configured.split(',') if value.strip()}
        return bool(hostname) and hostname in allowed
    return bool(hostname) and hostname not in school_hostnames


@contextmanager
def store():
    import company_store
    if company_store.enabled():
        with company_store.session() as db:
            yield db
        return
    with closing(sqlite3.connect(DB_PATH, timeout=15)) as db, db:
        db.row_factory = sqlite3.Row
        db.executescript('''
        CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, email TEXT NOT NULL, expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS login_attempts (peer TEXT NOT NULL, at REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS platform_staff (
          email TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
        CREATE INDEX IF NOT EXISTS attempts_peer_time ON login_attempts(peer,at);
        CREATE TABLE IF NOT EXISTS operations (
          id INTEGER PRIMARY KEY AUTOINCREMENT, at REAL NOT NULL,
          actor TEXT NOT NULL, school TEXT NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL);
        ''')
        yield db


def digest(token, secret):
    return hmac.new(secret.encode(), token.encode(), hashlib.sha256).hexdigest()


def create_session(email, secret):
    token = secrets.token_urlsafe(40)
    with store() as db:
        db.execute('DELETE FROM sessions WHERE expires<=?', (time.time(),))
        db.execute('INSERT INTO sessions VALUES (?,?,?)', (digest(token, secret), email, time.time() + SESSION_SECONDS))
    return token


def session_actor(secret):
    token = _token.get()
    if not token or not secret:
        return None
    with store() as db:
        row = db.execute('SELECT email FROM sessions WHERE digest=? AND expires>?', (digest(token, secret), time.time())).fetchone()
    if row:
        if row['email'] == OWNER_EMAIL:
            return {'email': row['email'], 'role': 'owner'}
        with store() as db:
            staff = db.execute('SELECT email,role FROM platform_staff WHERE email=? AND active=1', (row['email'],)).fetchone()
        if staff:
            return dict(staff)
    return None


def authenticate(email, password, secret):
    from security import verify_password
    email = email.strip().lower()
    if email == OWNER_EMAIL and secret and hmac.compare_digest(password, secret):
        return {'email': email, 'role': 'owner'}
    with store() as db:
        row = db.execute('SELECT * FROM platform_staff WHERE email=? AND active=1', (email,)).fetchone()
    if row and verify_password(password, row['password']):
        return {'email': email, 'role': row['role']}
    return None


def revoke_session(secret):
    with store() as db:
        db.execute('DELETE FROM sessions WHERE digest=?', (digest(_token.get(), secret),))


def check_login_rate(peer):
    now = time.time()
    peer = hashlib.sha256(peer.encode()).hexdigest()
    with store() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM login_attempts WHERE at<?', (now - 900,))
        if db.execute('SELECT COUNT(*) FROM login_attempts WHERE peer=?', (peer,)).fetchone()[0] >= 10:
            raise HTTPException(429, 'Too many company login attempts. Try again in 15 minutes.')
        db.execute('INSERT INTO login_attempts VALUES (?,?)', (peer, now))


def audit(actor, school, action, details):
    with store() as db:
        db.execute('INSERT INTO operations(at,actor,school,action,details) VALUES (?,?,?,?,?)',
                   (time.time(), actor, school, action, json.dumps(details)))


class CompanySessionContext:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        connection = HTTPConnection(scope)
        token = connection.cookies.get(COOKIE, '') if scope.get('path', '').startswith('/api/company-admin/') else ''
        origin = connection.headers.get('origin', '')
        allowed_origins = {value.strip().rstrip('/') for value in os.getenv('ERP_COMPANY_ADMIN_ORIGINS', '').split(',') if value.strip()}
        if token and origin:
            parsed = urlsplit(origin)
            same_origin_host = parsed.scheme in {'http', 'https'} and parsed.netloc.lower() == connection.headers.get('host', '').lower()
            if not same_origin_host and origin.rstrip('/') not in allowed_origins:
                return await JSONResponse({'detail': 'Company session requests must originate from the company admin site'}, status_code=403)(scope, receive, send)
        reset = _token.set(token)
        try:
            await self.app(scope, receive, send)
        finally:
            _token.reset(reset)
