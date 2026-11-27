"""Platform onboarding ledger; never uses a school identity or school database for authorization."""
import csv
import hashlib
import io
import json
import re
import secrets
import statistics
from contextlib import nullcontext
from datetime import datetime, timedelta, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator
import CollegeSignupRouter as signup
import CoreAdminRouter as company
import company_access
import database
from security import hash_password
from tenant_config import get_tenant_by_id, list_tenants

MODULES = {'students': 'Students', 'admissions': 'Admissions', 'attendance': 'Attendance',
           'exams': 'Exams & academics', 'fees': 'Fees', 'transport': 'Transport',
           'library': 'Library', 'staff': 'Staff', 'parents': 'Parent portal', 'hostel': 'Hostel',
           'inventory': 'Inventory', 'communications': 'Communications',
           'campus': 'Campus events & visitors', 'documents': 'School documents'}
PLANS = ['trial', 'demo', 'standard', 'custom']
TRANSITIONS = {'pending': {'under_review', 'withdrawn'}, 'under_review': {'awaiting_information', 'approved', 'rejected', 'withdrawn'},
               'awaiting_information': {'under_review', 'withdrawn'}}
PERMISSIONS = {'owner': {'read', 'review', 'export', 'lifecycle', 'settings', 'team'},
               'reviewer': {'read', 'review'}, 'support': {'read', 'lifecycle'}, 'analyst': {'read'}}
router = APIRouter(prefix='/api/company-admin/onboarding', tags=['Platform onboarding'])
public = APIRouter(prefix='/api/public/college-signups', tags=['Private applicant access'])


def now():
    return datetime.now(timezone.utc).isoformat()


def store():
    import company_store
    if company_store.enabled():
        return company_store.Store()
    db = signup._store()
    db.execute('BEGIN IMMEDIATE')
    columns = {r[1] for r in db.execute('PRAGMA table_info(applications)')}
    additions = {'profile': "TEXT NOT NULL DEFAULT '{}'", 'version': 'INTEGER NOT NULL DEFAULT 1',
                 'assigned': "TEXT NOT NULL DEFAULT ''", 'priority': "TEXT NOT NULL DEFAULT 'normal'",
                 'tags': "TEXT NOT NULL DEFAULT ''", 'follow_up': "TEXT NOT NULL DEFAULT ''", 'archived': 'INTEGER NOT NULL DEFAULT 0',
                 'configuration': "TEXT NOT NULL DEFAULT '{}'", 'provisioning': "TEXT NOT NULL DEFAULT ''",
                 'provisioning_error': "TEXT NOT NULL DEFAULT ''", 'activated_at': "TEXT NOT NULL DEFAULT ''"}
    for name, definition in additions.items():
        if name not in columns:
            db.execute(f'ALTER TABLE applications ADD COLUMN {name} {definition}')
    db.executescript('''
    CREATE INDEX IF NOT EXISTS signup_status_created ON applications(status,created_at);
    CREATE INDEX IF NOT EXISTS signup_reviewer ON applications(assigned,archived);
    CREATE TABLE IF NOT EXISTS platform_history(id INTEGER PRIMARY KEY, application TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, at TEXT NOT NULL, reason TEXT NOT NULL, details TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS signup_history_target ON platform_history(application,id);
    CREATE TABLE IF NOT EXISTS applicant_links(digest TEXT PRIMARY KEY, application TEXT NOT NULL,
      purpose TEXT NOT NULL, expires TEXT NOT NULL, consumed INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS platform_outbox(id INTEGER PRIMARY KEY, application TEXT NOT NULL, recipient TEXT NOT NULL,
      kind TEXT NOT NULL, message TEXT NOT NULL, private_link TEXT NOT NULL DEFAULT '', at TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'development_preview');
    CREATE TABLE IF NOT EXISTS platform_settings(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS signup_attempts(peer TEXT NOT NULL, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS signup_attempt_peer ON signup_attempts(peer,at);
    ''')
    db.commit()
    return db


def settings(db):
    row = db.execute('SELECT data FROM platform_settings WHERE id=1').fetchone()
    return json.loads(row[0]) if row else {'trial_days': 14, 'review_sla_days': 3, 'signup_enabled': True}


def permission(name):
    def require():
        actor = company_access.session_actor(company.COMPANY_ADMIN_PASSWORD)
        if not actor:
            raise HTTPException(401, 'Platform sign-in required')
        if name not in PERMISSIONS.get(actor['role'], set()):
            raise HTTPException(403, 'This platform role cannot perform this action')
        return actor
    return require


def history(db, target, actor, action, reason='', details=None):
    db.execute('INSERT INTO platform_history(application,actor,action,at,reason,details) VALUES (?,?,?,?,?,?)',
               (target, actor, action, now(), reason, json.dumps(details or {})))


def notify(db, target, recipient, kind, message, purpose=''):
    message = settings(db).get('templates', {}).get(kind, message)
    link = ''
    if purpose:
        token = secrets.token_urlsafe(40)
        db.execute('UPDATE applicant_links SET consumed=1 WHERE application=? AND purpose=?', (target, purpose))
        db.execute('INSERT INTO applicant_links VALUES (?,?,?,?,0)',
                   (hashlib.sha256(token.encode()).hexdigest(), target, purpose, (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()))
        link = '/SignupStatus.html#' + purpose + ':' + token
    db.execute('INSERT INTO platform_outbox(application,recipient,kind,message,private_link,at) VALUES (?,?,?,?,?,?)',
               (target, recipient, kind, message, link, now()))
    history(db, target, 'system', 'notification_preview', details={'kind': kind, 'state': 'development_preview'})
    return link


class Application(signup.CollegeApplication):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    institution_type: Literal['school', 'college', 'university', 'other']
    curriculum: str = Field(min_length=2, max_length=120)
    designation: str = Field(min_length=2, max_length=120)
    country: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    address: str = Field(min_length=5, max_length=500)
    postal_code: str = Field(min_length=2, max_length=20)
    students: int = Field(ge=0, le=1000000)
    staff: int = Field(ge=0, le=100000)
    campuses: int = Field(ge=1, le=1000)
    plan: Literal['trial', 'demo', 'standard', 'custom']
    modules: list[str] = Field(min_length=1, max_length=len(MODULES))
    website: str = Field(default='', max_length=250)
    source: str = Field(default='', max_length=120)
    terms: bool
    consent: bool
    website_confirm: str = Field(default='', max_length=0)

    @field_validator('modules')
    @classmethod
    def real_modules(cls, value):
        if not set(value) <= MODULES.keys():
            raise ValueError('Choose modules from the product catalogue')
        return sorted(set(value))

    @model_validator(mode='after')
    def valid(self):
        if not self.authorized or not self.terms or not self.consent:
            raise ValueError('Authorization, terms/privacy acceptance and contact consent are required')
        if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', self.email):
            raise ValueError('Enter a valid work email')
        if not re.fullmatch(r'\+[1-9][0-9 ()-]{6,28}', self.phone):
            raise ValueError('Include the phone country code, for example +91')
        if self.website and not re.fullmatch(r'https?://[^\s/]+(?:/[^\s]*)?', self.website):
            raise ValueError('Website must start with https:// or http://')
        return self


def submit(payload, request):
    ip = hashlib.sha256((request.client.host if request.client else 'unknown').encode()).hexdigest()
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        if not settings(db)['signup_enabled']:
            raise HTTPException(503, 'Applications are temporarily closed. Please try again later.')
        since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        db.execute('DELETE FROM signup_attempts WHERE at<?', (since,))
        if db.execute('SELECT COUNT(*) FROM signup_attempts WHERE peer=?', (ip,)).fetchone()[0] >= 5:
            raise HTTPException(429, 'Too many requests. Please try again in an hour.')
        db.execute('INSERT INTO signup_attempts VALUES (?,?)', (ip, now()))
        target = secrets.token_hex(16)
        result = db.execute('''INSERT OR IGNORE INTO applications
            (id,college,contact,email,phone,city,notes,status,created_at,source_ip,profile)
            VALUES (?,?,?,?,?,?,?,'pending',?,?,?)''',
            (target, payload.college, payload.contact, payload.email.lower(), payload.phone, payload.city, payload.notes, now(), ip, json.dumps(payload.model_dump())))
        if result.rowcount:
            history(db, target, 'applicant', 'submitted')
            notify(db, target, payload.email.lower(), 'acknowledgment', 'Request received. No school access is granted.', 'status')
            notify(db, target, company_access.OWNER_EMAIL, 'new_signup', 'New institution application awaits review.')
        db.commit()
    finally:
        db.close()
    return {'message': 'Thank you. If this address can receive an application update, our team will contact it with a private status link. Submission grants no school access.'}


@public.get('/catalogue')
def catalogue():
    return {'modules': MODULES, 'plans': PLANS}


@router.get('/session')
def session(actor=Depends(permission('read'))):
    db = store()
    try:
        return {**actor, 'permissions': sorted(PERMISSIONS[actor['role']]), 'trial_days': settings(db)['trial_days']}
    finally: db.close()


def record(db, target):
    row = db.execute('SELECT * FROM applications WHERE id=?', (target,)).fetchone()
    if not row:
        raise HTTPException(404, 'Application not found')
    return dict(row)


def safe(row):
    row = dict(row)
    row.pop('source_ip', None)
    row['profile'] = application_profile(row)
    row['configuration'] = json.loads(row['configuration'])
    return row


def application_profile(row):
    base = {k: row[k] for k in ('college','contact','email','phone','city','notes')}
    base.update(institution_type='other', curriculum='', designation='', country='', state='', address='', postal_code='',
                students=0, staff=0, campuses=1, plan='trial', modules=[], website='', source='', authorized=True,
                terms=False, consent=False, website_confirm='')
    base.update(json.loads(row['profile']))
    return base


def selected(db, q='', status='', start='', end='', location='', institution_type='', plan='', module='', source='', assigned='', archived=False):
    mysql = getattr(db, 'dialect', '') == 'mysql'
    clauses = ['archived=?']
    args = [int(archived)]
    for date_value in (start, end):
        if date_value:
            try: datetime.strptime(date_value, '%Y-%m-%d')
            except ValueError: raise HTTPException(422, 'Submission dates must be YYYY-MM-DD')
    if start and end and start > end: raise HTTPException(422, 'Start must precede end')
    if status:
        if status not in {'pending','under_review','awaiting_information','approved','rejected','withdrawn'}:
            raise HTTPException(422, 'Unknown request status')
        clauses.append('status=?'); args.append(status)
    if q:
        text = "CONCAT_WS(' ',college,email,contact,id)" if mysql else "college || ' ' || email || ' ' || contact || ' ' || id"
        clauses.append(f"instr(lower({text}),lower(?))>0"); args.append(q[:500])
    if start: clauses.append('created_at>=?'); args.append(start)
    if end: clauses.append('created_at<?'); args.append((datetime.strptime(end, '%Y-%m-%d')+timedelta(days=1)).date().isoformat())
    if assigned: clauses.append('assigned=?'); args.append(assigned)
    if location:
        text = ("CONCAT_WS(' ',city,JSON_UNQUOTE(JSON_EXTRACT(profile,'$.state')),JSON_UNQUOTE(JSON_EXTRACT(profile,'$.country')))"
                if mysql else "city || ' ' || coalesce(json_extract(profile,'$.state'),'') || ' ' || coalesce(json_extract(profile,'$.country'),'')")
        clauses.append(f"instr(lower({text}),lower(?))>0");args.append(location[:500])
    for key, value in (('institution_type',institution_type),('plan',plan),('source',source)):
        if value: clauses.append(f"json_extract(profile,'$.{key}')=?");args.append(value)
    if module:
        if module not in MODULES: raise HTTPException(422, 'Unknown product module')
        clauses.append("JSON_CONTAINS(profile,JSON_QUOTE(?),'$.modules')" if mysql else "EXISTS (SELECT 1 FROM json_each(applications.profile,'$.modules') WHERE value=?)");args.append(module)
    query = 'SELECT * FROM applications WHERE ' + ' AND '.join(clauses) + ' ORDER BY created_at DESC'
    return [safe(row) for row in db.execute(query, args)]


@router.get('/applications')
def applications(q='', status='', start='', end='', location='', institution_type='', plan='', module='', source='', assigned='', archived: bool=False,
                 page: int=Query(1, ge=1), size: int=Query(20, ge=1, le=100), sort: Literal['newest', 'oldest', 'school']='newest', actor=Depends(permission('read'))):
    db = store()
    try:
        rows = selected(db, q, status, start, end, location, institution_type, plan, module, source, assigned, archived)
        if sort == 'oldest': rows.reverse()
        if sort == 'school': rows.sort(key=lambda r: r['college'].lower())
        return {'total': len(rows), 'items': rows[(page-1)*size:page*size], 'page': page, 'size': size}
    finally: db.close()


@router.get('/export')
def export(q='', status='', start='', end='', location='', institution_type='', plan='', module='', source='', assigned='', archived: bool=False, actor=Depends(permission('export'))):
    db = store()
    try:
        rows = selected(db, q, status, start, end, location, institution_type, plan, module, source, assigned, archived)
        buffer = io.StringIO(newline='')
        writer = csv.writer(buffer)
        fields = ['id', 'college', 'contact', 'email', 'phone', 'city', 'status', 'created_at', 'assigned']
        writer.writerow(fields)
        for row in rows:
            writer.writerow([("'" + str(row[k])) if str(row[k]).lstrip().startswith(('=', '+', '-', '@', '\t', '\r')) else row[k] for k in fields])
        history(db, 'export', actor['email'], 'csv_export', details={'records': len(rows)})
        db.commit()
        return Response(buffer.getvalue(), media_type='text/csv', headers={'Content-Disposition': 'attachment; filename="signup-requests.csv"'})
    finally: db.close()


@router.get('/applications/{target}')
def detail(target: str, actor=Depends(permission('read'))):
    db = store()
    try:
        row = safe(record(db, target))
        row['history'] = [dict(r) for r in db.execute('SELECT * FROM platform_history WHERE application=? ORDER BY id', (target,))]
        row['notifications'] = [dict(r) for r in db.execute('SELECT id,kind,state,at FROM platform_outbox WHERE application=?', (target,))]
        row['duplicates'] = [dict(r) for r in db.execute('SELECT id,college,status FROM applications WHERE id<>? AND (lower(college)=lower(?) OR phone=?)', (target, row['college'], row['phone']))]
        return row
    finally: db.close()


class Review(BaseModel):
    version: int = Field(ge=1)
    action: Literal['under_review', 'awaiting_information', 'rejected', 'withdrawn', 'metadata', 'note', 'archive', 'restore']
    reason: str = Field(default='', max_length=2000)
    assigned: str = Field(default='', max_length=254)
    priority: Literal['normal', 'high', 'urgent']='normal'
    tags: str = Field(default='', max_length=500)
    follow_up: str = Field(default='', max_length=10)


def check_version(row, version):
    if row['version'] != version:
        raise HTTPException(409, 'This request changed. Refresh before saving.')


def review_in(db, target, payload, actor):
    row = record(db, target)
    check_version(row, payload.version)
    if row['provisioning'] == 'running':
        raise HTTPException(409, 'Wait for provisioning to finish before editing or reviewing')
    if row['tenant_id'] and row['provisioning'] != 'ready' and payload.action not in {'note','metadata','archive','restore'}:
        raise HTTPException(409, 'A reserved tenant must be recovered and retried with its original configuration')
    if payload.action in ('rejected', 'withdrawn', 'awaiting_information', 'note', 'archive', 'restore') and len(payload.reason.strip()) < 3:
        raise HTTPException(422, 'A reason or message of at least 3 characters is required')
    if row['archived'] and payload.action != 'restore':
        raise HTTPException(409, 'Restore this archived request first')
    if payload.action == 'metadata':
        if payload.follow_up:
            try: datetime.strptime(payload.follow_up, '%Y-%m-%d')
            except ValueError: raise HTTPException(422, 'Follow-up date must be YYYY-MM-DD')
        if payload.assigned:
            with company_access.store() as staff_db:
                exists = payload.assigned == company_access.OWNER_EMAIL or staff_db.execute("SELECT 1 FROM platform_staff WHERE email=? AND active=1 AND role IN ('owner','reviewer')", (payload.assigned,)).fetchone()
            if not exists: raise HTTPException(422, 'Assign an active owner or reviewer')
        db.execute('UPDATE applications SET assigned=?,priority=?,tags=?,follow_up=? WHERE id=?', (payload.assigned, payload.priority, payload.tags, payload.follow_up, target))
    elif payload.action in ('archive', 'restore'):
        db.execute('UPDATE applications SET archived=? WHERE id=?', (payload.action == 'archive', target))
    elif payload.action != 'note':
        if payload.action not in TRANSITIONS.get(row['status'], set()):
            raise HTTPException(409, 'This status transition is not permitted')
        db.execute('UPDATE applications SET status=?,reviewed_at=? WHERE id=?', (payload.action, now(), target))
        if payload.action in ('awaiting_information', 'rejected'):
            notify(db, target, row['email'], payload.action, payload.reason, 'correction' if payload.action == 'awaiting_information' else '')
    db.execute('UPDATE applications SET version=version+1 WHERE id=?', (target,))
    keys = ('status','assigned','priority','tags','follow_up','archived')
    updated = record(db, target)
    history(db, target, actor['email'], payload.action, payload.reason,
            {'before': {k: row[k] for k in keys}, 'after': {k: updated[k] for k in keys}})
    return {'message': 'Request updated', 'version': row['version']+1}


@router.post('/applications/{target}/review')
def review(target: str, payload: Review, actor=Depends(permission('review'))):
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        result = review_in(db, target, payload, actor)
        db.commit()
        return result
    finally: db.close()


class Edit(BaseModel):
    version: int
    application: Application


@router.put('/applications/{target}')
def edit(target: str, payload: Edit, actor=Depends(permission('review'))):
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        row = record(db, target)
        check_version(row, payload.version)
        if row['status'] not in TRANSITIONS or row['archived'] or row['tenant_id']:
            raise HTTPException(409, 'Only open requests can be edited')
        value = payload.application
        if value.email.lower() != row['email']:
            raise HTTPException(422, 'Contact email cannot be changed through request editing')
        db.execute('UPDATE applications SET college=?,contact=?,phone=?,city=?,notes=?,profile=?,version=version+1 WHERE id=?',
                   (value.college, value.contact, value.phone, value.city, value.notes, json.dumps(value.model_dump()), target))
        history(db, target, actor['email'], 'edited', details={'before': json.loads(row['profile']), 'after': value.model_dump()})
        db.commit()
        return {'message': 'Details saved'}
    finally: db.close()


class Bulk(BaseModel):
    items: list[dict] = Field(min_length=1, max_length=100)
    action: Literal['metadata', 'under_review', 'archive', 'restore']
    assigned: str = ''
    reason: str = Field(min_length=3, max_length=500)
    preview: bool = True


@router.post('/bulk')
def bulk(payload: Bulk, actor=Depends(permission('review'))):
    db = store()
    results = []
    try:
        db.execute('BEGIN IMMEDIATE')
        for item in payload.items:
            db.execute('SAVEPOINT item')
            try:
                existing = record(db, item['id'])
                value = Review(version=item['version'], action=payload.action, assigned=payload.assigned, reason=payload.reason, priority=existing['priority'], tags=existing['tags'], follow_up=existing['follow_up'])
                review_in(db, item['id'], value, actor)
                results.append({'id': item['id'], 'ok': True})
                if payload.preview: db.execute('ROLLBACK TO item')
            except (HTTPException, ValueError, KeyError) as error:
                db.execute('ROLLBACK TO item')
                results.append({'id': item.get('id'), 'ok': False, 'error': getattr(error, 'detail', str(error))})
            db.execute('RELEASE item')
        db.commit()
        return {'preview': payload.preview, 'results': results}
    finally: db.close()


class Approval(BaseModel):
    version: int = Field(ge=1)
    hostname: str = Field(min_length=4, max_length=253)
    plan: Literal['trial', 'standard', 'custom']='trial'
    trial_days: int = Field(default=14, ge=1, le=90)
    modules: list[str] = Field(min_length=1, max_length=len(MODULES))
    students: int = Field(ge=1, le=1000000)
    staff: int = Field(ge=1, le=100000)
    campuses: int = Field(ge=1, le=1)
    identity_checked: bool
    duplicates_checked: bool
    modules_checked: bool
    plan_checked: bool

    @model_validator(mode='after')
    def checked(self):
        if not all((self.identity_checked, self.duplicates_checked, self.modules_checked, self.plan_checked)):
            raise ValueError('Complete all four approval checks')
        if not set(self.modules) <= MODULES.keys(): raise ValueError('Unknown module')
        if not re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}', self.hostname):
            raise ValueError('Enter a dedicated hostname without a path')
        return self


@router.post('/applications/{target}/approve')
def approve(target: str, payload: Approval, actor=Depends(permission('review'))):
    if not signup.is_multi_tenant_mode():
        raise HTTPException(409, 'Provisioning requires multi-tenant mode')
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        row = record(db, target)
        if row['status'] == 'approved' and row['provisioning'] == 'ready':
            return {'message': 'Already provisioned', 'tenant_id': row['tenant_id']}
        check_version(row, payload.version)
        if row['status'] != 'under_review' or row['archived']:
            raise HTTPException(409, 'Start review before approving this request')
        try:
            Application.model_validate(application_profile(row))
        except ValueError:
            raise HTTPException(409, 'Application details or consent are incomplete. Request information through a private correction link first.')
        if row['provisioning'] == 'running': raise HTTPException(409, 'Provisioning is in progress')
        registry = company._read_tenant_registry_payload()
        if any(payload.hostname in t.get('hostnames', []) and t.get('tenant_id') != row['tenant_id'] for t in registry['tenants']):
            raise HTTPException(409, 'Hostname already belongs to another school; choose an unused hostname')
        for reserved in db.execute("SELECT id,configuration FROM applications WHERE tenant_id<>'' AND id<>?", (target,)):
            if json.loads(reserved['configuration'] or '{}').get('hostname') == payload.hostname:
                raise HTTPException(409, 'Hostname is reserved by another school application')
        config = payload.model_dump()
        if row['tenant_id']:
            prior = json.loads(row['configuration'])
            if any(prior.get(k) != v for k, v in config.items() if k != 'version'):
                raise HTTPException(409, 'Retry must use the original provisioning configuration')
        tenant_id = row['tenant_id'] or 'college_' + secrets.token_hex(12)
        db.execute("UPDATE applications SET tenant_id=?,configuration=?,provisioning='running',provisioning_error='' WHERE id=?", (tenant_id, json.dumps(config), target))
        history(db, target, actor['email'], 'provisioning_started')
        db.commit()
        row = record(db, target)
        try:
            from tenant_work import school_job
            import company_store
            # Schema creation may take minutes. Do not hold the shared company
            # writer lock while doing it: logins and unrelated reviews need it.
            with school_job(tenant_id), (nullcontext(None) if company_store.enabled() else company_access.store()) as registry_lock:
                if registry_lock is not None:
                    registry_lock.execute('BEGIN IMMEDIATE')
                tenant, _ = signup._provision(row, signup.Approval(hostname=payload.hostname, trial_days=payload.trial_days))
        except Exception as error:
            import logging
            logging.getLogger(__name__).exception('School provisioning failed for %s', tenant_id)
            message = error.detail if isinstance(error, HTTPException) else f'Provisioning failed ({type(error).__name__}); check the database service and schema permissions. Retry retains the reserved tenant.'
            db.execute("UPDATE applications SET provisioning='failed',provisioning_error=? WHERE id=?", (message, target))
            history(db, target, actor['email'], 'provisioning_failed', details={'error_type': type(error).__name__})
            db.commit()
            raise HTTPException(503, 'Provisioning failed; the reserved tenant is retained for safe retry')
        db.execute('BEGIN IMMEDIATE')
        db.execute("UPDATE applications SET status='approved',provisioning='ready',reviewed_at=?,version=version+1 WHERE id=?", (now(), target))
        notify(db, target, row['email'], 'approved', 'Your request is approved. Activate the administrator using the separate invitation.')
        notify(db, target, row['email'], 'invitation', 'Set your school administrator password. This link expires in 3 days and works once.', 'invitation')
        history(db, target, actor['email'], 'approved', details={'tenant_id': tenant.tenant_id, 'configuration': config})
        db.commit()
        return {'message': 'Approved. Invitation is in the development outbox; no email has been sent.', 'tenant_id': tenant_id}
    finally: db.close()


class LinkRequest(BaseModel):
    token: str = Field(min_length=40, max_length=150)


def link_record(db, token, purpose=None):
    link = db.execute('SELECT * FROM applicant_links WHERE digest=? AND expires>? AND consumed=0',
                      (hashlib.sha256(token.encode()).hexdigest(), now())).fetchone()
    if not link or (purpose and link['purpose'] != purpose):
        raise HTTPException(404, 'Private link is invalid, expired, or already used')
    return link, record(db, link['application'])


@public.post('/status')
def applicant_status(payload: LinkRequest):
    db = store()
    try:
        link, row = link_record(db, payload.token)
        return {'college': row['college'], 'status': row['status'], 'purpose': link['purpose'], 'version': row['version'],
                'application': application_profile(row) if link['purpose'] == 'correction' else None,
                'messages': [dict(r) for r in db.execute("SELECT kind,message,at,state FROM platform_outbox WHERE application=? AND kind IN ('awaiting_information','approved','rejected')", (row['id'],))]}
    finally: db.close()


class Correction(LinkRequest):
    application: Application
    version: int


@public.post('/correct')
def correct(payload: Correction):
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        link, row = link_record(db, payload.token, 'correction')
        if row['status'] != 'awaiting_information': raise HTTPException(409, 'Corrections are not currently requested')
        check_version(row, payload.version)
        value = payload.application
        if value.email.lower() != row['email']: raise HTTPException(422, 'Keep the original contact email')
        db.execute("UPDATE applications SET college=?,contact=?,phone=?,city=?,notes=?,profile=?,status='under_review',version=version+1 WHERE id=?",
                   (value.college, value.contact, value.phone, value.city, value.notes, json.dumps(value.model_dump()), row['id']))
        db.execute('UPDATE applicant_links SET consumed=1 WHERE digest=?', (link['digest'],))
        history(db, row['id'], 'applicant', 'corrected', details={'before': json.loads(row['profile']), 'after': value.model_dump()})
        db.commit()
        return {'message': 'Correction received. Your request is under review.'}
    finally: db.close()


@public.post('/withdraw')
def withdraw(payload: LinkRequest):
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        link, row = link_record(db, payload.token, 'status')
        if row['status'] not in TRANSITIONS: raise HTTPException(409, 'A final decision has already been made')
        db.execute("UPDATE applications SET status='withdrawn',version=version+1 WHERE id=?", (row['id'],))
        history(db, row['id'], 'applicant', 'withdrawn')
        db.commit()
        return {'message': 'Request withdrawn. No school access granted.'}
    finally: db.close()


class Activation(LinkRequest):
    password: str = Field(min_length=12, max_length=128)


@public.post('/activate')
def activate(payload: Activation):
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        link, row = link_record(db, payload.token, 'invitation')
        if row['status'] != 'approved' or row['activated_at']: raise HTTPException(409, 'Invitation cannot be used')
        tenant = get_tenant_by_id(row['tenant_id'])
        if not tenant: raise HTTPException(409, 'School is not provisioned')
        config = tenant.mysql_config()
        connection = database._pooled_connection(config, tenant.tenant_id)
        try:
            cursor = connection.cursor()
            try:
                cursor.execute("UPDATE ERP_Users SET password=%s,role='admin' WHERE username='admin'", (hash_password(payload.password),))
                if cursor.rowcount != 1:
                    raise HTTPException(409, 'Provisioned administrator is missing')
                connection.commit()
            finally: cursor.close()
        finally: connection.close()
        registry = company._read_tenant_registry_payload()
        target = next(t for t in registry['tenants'] if t['tenant_id'] == row['tenant_id'])
        target.setdefault('settings', {})['activation_pending'] = False
        target['settings']['activated_at'] = now()
        company._write_tenant_registry_payload(registry)
        db.execute('UPDATE applications SET activated_at=?,version=version+1 WHERE id=?', (now(), row['id']))
        db.execute('UPDATE applicant_links SET consumed=1 WHERE application=? AND purpose=?', (row['id'], 'invitation'))
        history(db, row['id'], 'applicant', 'activated')
        db.commit()
        return {'message': 'School administrator activated. Sign in as admin at your dedicated school address.', 'login_url': 'https://' + tenant.hostnames[0] + '/Login.html'}
    finally: db.close()


class InviteAction(BaseModel):
    action: Literal['resend', 'revoke']
    reason: str = Field(min_length=3, max_length=500)


@router.post('/applications/{target}/invitation')
def invitation(target: str, payload: InviteAction, actor=Depends(permission('lifecycle'))):
    if len(payload.reason.strip()) < 3: raise HTTPException(422, 'Enter an invitation action reason')
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        row = record(db, target)
        if row['status'] != 'approved' or row['activated_at']: raise HTTPException(409, 'No pending activation invitation')
        db.execute("UPDATE applicant_links SET consumed=1 WHERE application=? AND purpose='invitation'", (target,))
        if payload.action == 'resend': notify(db, target, row['email'], 'invitation', 'Set your administrator password within 3 days.', 'invitation')
        history(db, target, actor['email'], 'invitation_' + payload.action, payload.reason)
        db.commit()
        return {'message': 'Invitation ' + ('preview created; no email sent' if payload.action == 'resend' else 'revoked')}
    finally: db.close()


@router.get('/dashboard')
def dashboard(start: str='', end: str='', actor=Depends(permission('read'))):
    db = store()
    try:
        today = datetime.now(timezone.utc).date()
        try:
            first = datetime.strptime(start, '%Y-%m-%d').date() if start else today.replace(day=1)
            last = datetime.strptime(end, '%Y-%m-%d').date() if end else today
        except ValueError: raise HTTPException(422, 'Dates must be YYYY-MM-DD')
        if first > last: raise HTTPException(422, 'Start must precede end')
        all_rows = [safe(r) for r in db.execute('SELECT * FROM applications')]
        rows = [r for r in all_rows if first.isoformat() <= r['created_at'][:10] <= last.isoformat()]
        span = (last-first).days+1
        previous = [r for r in all_rows if (first-timedelta(days=span)).isoformat() <= r['created_at'][:10] < first.isoformat()]
        counts = {s: sum(r['status'] == s for r in rows) for s in ('pending','under_review','awaiting_information','approved','rejected','withdrawn')}
        durations = [(datetime.fromisoformat(r['reviewed_at'])-datetime.fromisoformat(r['created_at'])).total_seconds()/3600 for r in rows if r['status'] in ('approved','rejected') and r['reviewed_at']]
        cutoff = (datetime.now(timezone.utc)-timedelta(days=settings(db)['review_sla_days'])).isoformat()
        tenants = list_tenants()
        decisions = counts['approved']+counts['rejected']
        def breakdown(key):
            out = {}
            for r in rows:
                values = r['profile'].get(key, 'Unknown') or 'Unknown'
                for value in values if isinstance(values, list) else [values]: out[value] = out.get(value, 0)+1
            return out
        return {'start': first.isoformat(), 'end': last.isoformat(), 'timezone': 'UTC', 'total': len(rows), 'previous_total': len(previous),
                'counts': counts, 'new_today': sum(r['created_at'][:10] == today.isoformat() for r in all_rows),
                'new_week': sum(r['created_at'][:10] >= (today-timedelta(days=today.weekday())).isoformat() for r in all_rows),
                'new_month': sum(r['created_at'][:10] >= today.replace(day=1).isoformat() for r in all_rows),
                'overdue': sum(r['status'] in TRANSITIONS and r['created_at'] < cutoff for r in all_rows),
                'activated': sum(bool(r['activated_at']) for r in rows), 'provisioning_failures': sum(r['provisioning'] == 'failed' for r in all_rows),
                'pending_invitations': db.execute("SELECT COUNT(*) FROM applicant_links WHERE purpose='invitation' AND consumed=0 AND expires>?", (now(),)).fetchone()[0],
                'active_trials': sum(t.settings.get('subscription') == 'trial' and t.is_active for t in tenants),
                'expiring_trials': sum(t.settings.get('subscription') == 'trial' and t.is_active and str(t.settings.get('trial_expires_at','')) < (datetime.now(timezone.utc)+timedelta(days=7)).isoformat() for t in tenants),
                'suspended': sum(t.settings.get('subscription_status') == 'paused' for t in tenants),
                'approval_rate': counts['approved']/decisions if decisions else None, 'rejection_rate': counts['rejected']/decisions if decisions else None,
                'average_review_hours': statistics.mean(durations) if durations else None, 'median_review_hours': statistics.median(durations) if durations else None,
                'breakdowns': {k: breakdown(k) for k in ('modules','plan','country','institution_type','source')},
                'trend': {d: sum(r['created_at'][:10] == d for r in rows) for d in sorted({r['created_at'][:10] for r in rows})},
                'definitions': 'Request and funnel metrics use submission date, include archived requests, and show current status. Decisions use final review time. Overdue: open requests older than review SLA. Trial, invitation and failure counts are current fleet totals. No decisions means rates and review times are unavailable.'}
    finally: db.close()


@router.get('/schools')
def schools(q='', page: int=Query(default=1, ge=1), size: int=Query(default=20, ge=1, le=50), actor=Depends(permission('read'))):
    db = store()
    try:
        contacts = {r['tenant_id']: dict(r) for r in db.execute("SELECT id,tenant_id,contact,email,activated_at FROM applications WHERE tenant_id<>''")}
        matching = [t for t in list_tenants() if q.lower() in (t.display_name+' '+t.tenant_id+' '+str(contacts.get(t.tenant_id,{}))).lower()]
        selected = matching[(page-1)*size:page*size]
        return {'total': len(matching), 'page': page, 'size': size, 'items': [{'id': t.tenant_id, 'name': t.display_name, 'hostnames': t.hostnames, 'status': t.status,
                          'access_enabled': t.is_active, 'settings': {k: t.settings.get(k) for k in ('subscription','subscription_status','trial_expires_at','activation_pending','activated_at','limits')},
                          'modules': t.enabled_modules, 'contact': contacts.get(t.tenant_id),
                          'usage': aggregate_usage(t)}
                         for t in selected]}
    finally: db.close()


class Lifecycle(BaseModel):
    action: Literal['pause','resume','extend_trial','activate']
    reason: str = Field(min_length=3, max_length=500)
    trial_days: int = Field(default=14, ge=1, le=90)


@router.post('/schools/{target}/lifecycle')
def lifecycle(target: str, payload: Lifecycle, actor=Depends(permission('lifecycle'))):
    if len(payload.reason.strip()) < 3: raise HTTPException(422, 'Enter a reason')
    from CompanyOperationsRouter import change_subscription, SubscriptionChange
    return change_subscription(target, SubscriptionChange(**payload.model_dump()))


class Entitlements(BaseModel):
    plan: Literal['trial', 'standard', 'custom']
    modules: list[str] = Field(min_length=1, max_length=len(MODULES))
    students: int = Field(ge=1, le=1000000)
    staff: int = Field(ge=1, le=100000)
    campuses: int = Field(ge=1, le=1)
    reason: str = Field(min_length=3, max_length=500)


@router.put('/schools/{target}/configuration')
def configuration(target: str, payload: Entitlements, actor=Depends(permission('lifecycle'))):
    if not set(payload.modules) <= MODULES.keys() or len(payload.reason.strip()) < 3:
        raise HTTPException(422, 'Choose real modules and enter a reason')
    with company_access.store() as lock:
        lock.execute('BEGIN IMMEDIATE')
        registry = company._read_tenant_registry_payload()
        row = next((t for t in registry['tenants'] if t['tenant_id'] == target), None)
        if not row: raise HTTPException(404, 'School not found')
        if not row.get('settings', {}).get('entitlements_enforced'):
            raise HTTPException(409, 'Legacy school: migrate entitlement policy before changing limits')
        state = row['settings']
        if payload.plan == 'trial' and state.get('subscription') != 'trial':
            raise HTTPException(409, 'Cannot convert an ongoing subscription back to a trial')
        before = {'plan': state.get('subscription'), 'modules': row.get('enabled_modules'), 'limits': state.get('limits')}
        state['subscription'] = payload.plan
        state['limits'] = {k: getattr(payload, k) for k in ('students','staff','campuses')}
        row['enabled_modules'] = sorted(set(payload.modules))
        row['updated_at'] = now()
        company._write_tenant_registry_payload(registry)
    db = store()
    try:
        history(db, target, actor['email'], 'entitlements_updated', payload.reason,
                {'before': before, 'after': {'plan': payload.plan, 'modules': row['enabled_modules'], 'limits': state['limits']}})
        db.commit()
    finally: db.close()
    return {'message': 'Subscription configuration updated. Existing school records are preserved.'}


class Reason(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


@router.post('/applications/{target}/status-link')
def status_link(target: str, payload: Reason, actor=Depends(permission('review'))):
    if len(payload.reason.strip()) < 3: raise HTTPException(422, 'Enter a reason')
    db = store()
    try:
        db.execute('BEGIN IMMEDIATE')
        row = record(db, target)
        notify(db, target, row['email'], 'status_update', 'Use your private status link within three days.', 'status')
        history(db, target, actor['email'], 'status_link_reissued', payload.reason)
        db.commit()
        return {'message': 'Private status link added to the development outbox; no email sent.'}
    finally: db.close()


@router.post('/applications/{target}/recover')
def recover(target: str, payload: Reason, actor=Depends(permission('settings'))):
    if len(payload.reason.strip()) < 3: raise HTTPException(422, 'Enter a recovery reason')
    # A live provisioner holds this same cross-worker lock. Recovery cannot race it.
    import company_store
    # MySQL access and onboarding share one master writer lock. Acquiring it
    # through two connections deadlocks against our own recovery transaction.
    with (nullcontext(None) if company_store.enabled() else company_access.store()) as lock:
        if lock is not None:
            lock.execute('BEGIN IMMEDIATE')
        db = store()
        try:
            db.execute('BEGIN IMMEDIATE')
            row = record(db, target)
            if company_store.enabled() and db.execute("SELECT 1 FROM company_work_leases WHERE tenant_id=? AND kind='job' AND expires>UNIX_TIMESTAMP()", (row['tenant_id'],)).fetchone():
                raise HTTPException(409, 'Provisioning is still running; recovery is unavailable')
            last = db.execute("SELECT at FROM platform_history WHERE application=? AND action='provisioning_started' ORDER BY id DESC LIMIT 1", (target,)).fetchone()
            cutoff = (datetime.now(timezone.utc)-timedelta(minutes=15)).isoformat()
            if row['provisioning'] != 'running' or not last or last[0] > cutoff:
                raise HTTPException(409, 'Only a provisioning job inactive for 15 minutes can be recovered')
            db.execute("UPDATE applications SET provisioning='failed',provisioning_error='Interrupted job recovered; retry original configuration' WHERE id=?", (target,))
            history(db, target, actor['email'], 'provisioning_recovered', payload.reason)
            db.commit()
        finally: db.close()
    return {'message': 'Interrupted job released for safe retry'}


@router.post('/reminders')
def reminders(actor=Depends(permission('review'))):
    db = store()
    created = 0
    try:
        db.execute('BEGIN IMMEDIATE')
        cutoff = (datetime.now(timezone.utc)-timedelta(days=settings(db)['review_sla_days'])).isoformat()
        day = now()[:10]
        def once(target, recipient, kind, message):
            nonlocal created
            if not db.execute('SELECT 1 FROM platform_outbox WHERE application=? AND kind=? AND at>=?', (target, kind, day)).fetchone():
                notify(db, target, recipient, kind, message)
                created += 1
        for row in db.execute('SELECT * FROM applications').fetchall():
            if row['status'] in TRANSITIONS and row['created_at'] < cutoff:
                once(row['id'], row['assigned'] or company_access.OWNER_EMAIL, 'overdue_review', 'Application review is overdue.')
            tenant = get_tenant_by_id(row['tenant_id']) if row['tenant_id'] else None
            if tenant and tenant.settings.get('subscription') == 'trial':
                expiry = str(tenant.settings.get('trial_expires_at', ''))
                if expiry and expiry < (datetime.now(timezone.utc)+timedelta(days=7)).isoformat():
                    once(row['id'], row['email'], 'trial_expired' if expiry < now() else 'trial_reminder', 'Trial end date: '+expiry)
        history(db, 'reminders', actor['email'], 'reminder_previews_created', details={'count': created})
        db.commit()
        return {'message': f'{created} development reminder previews created; no delivery attempted.'}
    finally: db.close()


@router.get('/outbox')
def outbox(actor=Depends(permission('review'))):
    db = store()
    try:
        return {'mode': 'Development previews only. No messages have been sent.', 'items': [dict(r) for r in db.execute('SELECT * FROM platform_outbox ORDER BY id DESC LIMIT 200')]}
    finally: db.close()


@router.get('/settings')
def get_settings(actor=Depends(permission('settings'))):
    db = store()
    try: return settings(db)
    finally: db.close()


class Settings(BaseModel):
    trial_days: int = Field(ge=1, le=90)
    review_sla_days: int = Field(ge=1, le=60)
    signup_enabled: bool
    templates: dict[str, str] = Field(default_factory=dict, max_length=8)

    @field_validator('templates')
    @classmethod
    def valid_templates(cls, value):
        allowed = {'acknowledgment','approved','invitation','new_signup','overdue_review','trial_expired','trial_reminder'}
        if not value.keys() <= allowed or any(not text.strip() or len(text) > 2000 for text in value.values()):
            raise ValueError('Use supported template names and 1–2000 characters of plain text')
        return value


@router.put('/settings')
def update_settings(payload: Settings, actor=Depends(permission('settings'))):
    db = store()
    try:
        before = settings(db)
        db.execute('INSERT OR REPLACE INTO platform_settings VALUES (1,?)', (json.dumps(payload.model_dump()),))
        history(db, 'settings', actor['email'], 'settings_updated', details={'before': before, 'after': payload.model_dump()})
        db.commit()
        return payload.model_dump()
    finally: db.close()


@router.get('/team')
def team(actor=Depends(permission('team'))):
    with company_access.store() as db:
        return {'items': [{'email': company_access.OWNER_EMAIL, 'role': 'owner', 'active': 1, 'bootstrap': True}] + [dict(r) for r in db.execute('SELECT email,role,active FROM platform_staff')]}


class Staff(BaseModel):
    email: str = Field(max_length=254, pattern=r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
    role: Literal['owner','reviewer','support','analyst']
    active: bool = True
    password: str = Field(default='', max_length=128)
    reason: str = Field(default='', max_length=500)


@router.put('/team')
def save_staff(payload: Staff, actor=Depends(permission('team'))):
    if len(payload.reason.strip()) < 3: raise HTTPException(422, 'Enter a reason for the platform access change')
    email = payload.email.lower()
    if email == company_access.OWNER_EMAIL:
        raise HTTPException(409, 'The bootstrap owner cannot be disabled or changed here')
    with company_access.store() as db:
        db.execute('BEGIN IMMEDIATE')
        old = db.execute('SELECT * FROM platform_staff WHERE email=?', (email,)).fetchone()
        if (not old or payload.password) and len(payload.password) < 12:
            raise HTTPException(422, 'A new staff password must have at least 12 characters')
        password = hash_password(payload.password) if payload.password else old['password']
        db.execute('INSERT OR REPLACE INTO platform_staff VALUES (?,?,?,?)', (email, password, payload.role, payload.active))
        db.execute('DELETE FROM sessions WHERE email=?', (email,))
    db = store()
    try:
        history(db, email, actor['email'], 'staff_updated', payload.reason,
                details={'before': {'role': old['role'], 'active': bool(old['active'])} if old else None,
                         'after': {'role': payload.role, 'active': payload.active}})
        db.commit()
    finally: db.close()
    return {'message': 'Platform staff updated; existing sessions revoked'}


@router.get('/audit')
def audit(actor=Depends(permission('settings'))):
    return {'items': event_history()[:200]}


def event_history(tenant_id=None):
    db = store()
    try:
        if tenant_id:
            application_ids = [r[0] for r in db.execute('SELECT id FROM applications WHERE tenant_id=?', (tenant_id,))]
            targets = [tenant_id] + application_ids
            placeholders = ','.join('?' for _ in targets)
            events = [dict(r) for r in db.execute(f'SELECT * FROM platform_history WHERE application IN ({placeholders}) ORDER BY id DESC LIMIT 200', targets)]
        else:
            events = [dict(r) for r in db.execute('SELECT * FROM platform_history ORDER BY id DESC LIMIT 200')]
    finally: db.close()
    with company_access.store() as db:
        query = 'SELECT * FROM operations' + (' WHERE school=?' if tenant_id else '') + ' ORDER BY id DESC LIMIT 200'
        for row in db.execute(query, (tenant_id,) if tenant_id else ()):
            details = json.loads(row['details'])
            events.append({'id': 'operation-'+str(row['id']), 'application': row['school'], 'actor': row['actor'],
                'action': row['action'], 'at': datetime.fromtimestamp(row['at'], timezone.utc).isoformat(),
                'reason': details.get('reason', ''), 'details': row['details']})
    return sorted(events, key=lambda r: r['at'], reverse=True)


@router.get('/schools/{target}/history')
def school_history(target: str, actor=Depends(permission('read'))):
    if not get_tenant_by_id(target): raise HTTPException(404, 'School not found')
    return {'items': event_history(target)}


@router.get('/statistics')
def fleet_statistics(start: str='', end: str='', actor=Depends(permission('read'))):
    from platform_school_statistics import fleet
    return fleet(start, end)


@router.get('/schools/{target}/statistics')
def school_statistics(target: str, start: str='', end: str='', actor=Depends(permission('read'))):
    from platform_school_statistics import school
    return school(target, start, end)


@public.post('', status_code=202)
def public_submit(payload: Application, request: Request):
    return submit(payload, request)


def aggregate_usage(tenant):
    usage = {'students': None, 'staff': None, 'campuses': 1, 'storage': None}
    connection = None
    try:
        config = tenant.mysql_config()
        connection = database._pooled_connection(config, tenant.tenant_id)
        cursor = connection.cursor()
        try:
            for resource, table in (('students', 'studfulldetails'), ('staff', 'faculty')):
                cursor.execute('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s AND TABLE_NAME=%s', (config['database'], table))
                if cursor.fetchone()[0]:
                    cursor.execute(f'SELECT COUNT(*) FROM `{table}`')
                    usage[resource] = cursor.fetchone()[0]
        finally: cursor.close()
    except database.mysql.connector.Error:
        pass
    finally:
        if connection: connection.close()
    return usage
