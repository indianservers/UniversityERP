from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import time
from urllib.parse import urlencode, quote

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field

import database
from AuthRouter import get_current_user, get_current_parent
from request_context import get_tenant_id
from tenant_config import is_multi_tenant_mode
from drive_documents import google
from drive_documents.policy import CATEGORIES, clean_id, digest, scope_key
from drive_documents.service import Documents
from drive_documents.store import Store

router = APIRouter(prefix='/api/drive-documents', tags=['Private school documents'])


class DocumentUploadLimit:
    """Bound incoming multipart bodies, including requests without Content-Length."""
    def __init__(self, app): self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or not scope.get('path','').startswith('/api/drive-documents') or scope.get('method') not in {'POST','PUT','PATCH'}:
            return await self.app(scope, receive, send)
        maximum = 52 * 1048576  # 50 MB administrator maximum plus multipart overhead.
        total = 0
        async def bounded_receive():
            nonlocal total
            message = await receive()
            if message['type'] == 'http.request':
                total += len(message.get('body',b''))
                if total > maximum: raise HTTPException(413,'Document request is too large.')
            return message
        for name,value in scope.get('headers',[]):
            if name.lower() == b'content-length':
                try: too_large = int(value) > maximum
                except ValueError: too_large = True
                if too_large:
                    from starlette.responses import JSONResponse
                    return await JSONResponse({'detail':'Document request is too large.'},status_code=413)(scope,receive,send)
        return await self.app(scope, bounded_receive, send)


async def document_user(request: Request):
    parent = request.headers.get('X-ERP-Audience') == 'parent' or request.query_params.get('audience') == 'parent'
    if parent:
        user = await get_current_parent(request.cookies.get('erp_parent_token'))
    else:
        user = await get_current_user(request, request.cookies.get('erp_token'))
    if request.method not in {'GET', 'HEAD'} and request.headers.get('X-ERP-Documents') != '1':
        raise HTTPException(403, 'A same-origin document request is required.')
    return user


def service(user=Depends(document_user)):
    school = str(user.get('school_id') or '')
    tenant = get_tenant_id()
    if is_multi_tenant_mode():
        if not tenant or school != tenant:
            raise HTTPException(403, 'Document access requires a session for this tenant host.')
    elif school != '1' and not database.get_school_db_config(school):
        raise HTTPException(403, 'School database routing could not be verified.')
    conn = database.get_db_connection(overrides={'school_id': school})
    if not conn: raise HTTPException(503, 'School database is unavailable.')
    try:
        yield Documents(Store(conn, scope_key(tenant, school)), user)
    finally:
        conn.rollback()
        conn.close()


def admin(svc):
    if svc.user.get('role') != 'admin': raise HTTPException(403, 'Administrator access required.')


class Settings(BaseModel):
    root_id: str = Field(default='', max_length=128)
    max_mb: int = Field(default=25, ge=1, le=50)


class Folder(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class Identity(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    student_id: str | None = Field(default=None, max_length=120)
    staff_id: str | None = Field(default=None, max_length=120)


class Assignment(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    academic_year: str = Field(min_length=1, max_length=120)
    course: str = Field(min_length=1, max_length=120)
    section: str = Field(min_length=1, max_length=120)
    subject: str = Field(min_length=1, max_length=120)


class Release(BaseModel):
    students: list[str] = Field(default_factory=list, max_length=2000)
    expected_version: int = Field(ge=1)


class Delete(BaseModel):
    confirmation: str
    expected_version: int = Field(ge=0)


class Grant(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    permissions: list[str] = Field(default_factory=list, max_length=3)


@router.get('/capabilities')
def capabilities(svc=Depends(service)):
    config = svc.store.config() or {}
    return {'enabled': bool(config.get('enabled') and config.get('root_id')), 'max_bytes': config.get('max_bytes', 26214400),
            'categories': list(CATEGORIES), 'role': svc.user['role']}


@router.get('/settings')
def settings(svc=Depends(service)):
    admin(svc)
    cfg = svc.store.config() or {}
    try:
        google.config(); google.secret(); configured = True
    except HTTPException:
        configured = False
    return {'configured': configured, 'connected': bool(cfg.get('enabled') and cfg.get('refresh_token')),
            'account_email': cfg.get('account_email', ''), 'root_id': cfg.get('root_id', ''),
            'max_mb': int(cfg.get('max_bytes') or 26214400) // 1048576}


@router.post('/oauth/connect')
def connect(svc=Depends(service)):
    admin(svc)
    cfg = google.config()
    google.secret()
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    svc.store.execute('INSERT INTO drive_document_oauth(state_hash,scope,username,session_hash,verifier,expires_at) VALUES(%s,%s,%s,%s,%s,%s)',
                      (digest(state), svc.store.scope, svc.user['username'], digest(svc.user['session_id']), google.encrypt(verifier, svc.store.scope), int(time.time()) + 600))
    svc.store.commit()
    params = dict(client_id=cfg['client_id'], redirect_uri=cfg['redirect_uri'], response_type='code', scope=google.SCOPE,
                  access_type='offline', prompt='select_account consent', state=state,
                  code_challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode(), code_challenge_method='S256')
    return {'authorization_url': 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode(params)}


@router.get('/oauth/callback')
def callback(request: Request, code: str = '', state: str = '', error: str = '', svc=Depends(service)):
    admin(svc)
    # Callback requires the original admin session AND tenant host; there is no global callback bypass.
    with svc.store.lock():
        row = svc.store.one('SELECT * FROM drive_document_oauth WHERE state_hash=%s AND scope=%s', (digest(state), svc.store.scope))
        if not row or row['used'] or row['expires_at'] < time.time() or row['username'] != svc.user['username'] or row['session_hash'] != digest(svc.user['session_id']):
            raise HTTPException(400, 'OAuth state is invalid, expired, already used, or belongs to a different session.')
        svc.store.execute('UPDATE drive_document_oauth SET used=TRUE WHERE state_hash=%s', (digest(state),))
        svc.store.commit()
        if error or not code: raise HTTPException(400, 'Google consent was declined. Return to Drive settings and connect again.')
        cfg = google.config()
        tokens = google.token_request(dict(client_id=cfg['client_id'], client_secret=cfg['client_secret'], code=code,
            redirect_uri=cfg['redirect_uri'], grant_type='authorization_code', code_verifier=google.decrypt(row['verifier'], svc.store.scope)))
        if google.SCOPE not in tokens.get('scope', '').split(): raise HTTPException(403, 'Required Drive file permission was not granted.')
        about = google.Drive.access(tokens['access_token']).about()['user']
        previous = svc.store.config() or {}
        if previous.get('account_id') and previous['account_id'] != about['permissionId']:
            raise HTTPException(409, 'Reconnect the original Google account to preserve access to existing school documents.')
        refresh = tokens.get('refresh_token')
        if not refresh: raise HTTPException(409, 'Google did not issue offline access. Revoke the app in Google Account settings, then reconnect.')
        svc.store.execute('INSERT INTO drive_document_connections(scope,account_id,account_email,refresh_token,enabled) VALUES(%s,%s,%s,%s,TRUE) ON DUPLICATE KEY UPDATE account_id=VALUES(account_id),account_email=VALUES(account_email),refresh_token=VALUES(refresh_token),enabled=TRUE',
                          (svc.store.scope, about['permissionId'], about.get('emailAddress',''), google.encrypt(refresh, svc.store.scope)))
        svc.store.audit(svc.user, 'connect')
        svc.store.commit()
    # Fixed relative URL: no attacker-controlled return URL or tokens in redirects.
    return RedirectResponse('/GoogleDriveDocuments.html?connected=1', status_code=303, headers={'Referrer-Policy':'no-referrer','Cache-Control':'no-store'})


@router.post('/disconnect')
def disconnect(svc=Depends(service)):
    admin(svc)
    with svc.store.lock():
        svc.store.execute('UPDATE drive_document_connections SET enabled=FALSE,refresh_token=NULL WHERE scope=%s', (svc.store.scope,))
        svc.store.audit(svc.user, 'disconnect', details={'files_preserved': True})
        svc.store.commit()
    return {'status':'disconnected', 'files_preserved':True}


@router.post('/settings/check')
def check_connection(svc=Depends(service)):
    admin(svc)
    drive = drive_without_root(svc)
    cfg = svc.store.config()
    about = drive.about()
    if about['user']['permissionId'] != cfg['account_id']:
        raise HTTPException(409, 'The connected Drive account does not match this school connection.')
    if cfg['root_id']: drive.verify_private(cfg['root_id'], svc.store.scope, folder=True)
    return {'connected':True, 'root_ready':bool(cfg['root_id']), 'storage_quota':about.get('storageQuota',{})}


def drive_without_root(svc):
    cfg = svc.store.config() or {}
    if not cfg.get('enabled') or not cfg.get('refresh_token'): raise HTTPException(409, 'Connect a Google account first.')
    return google.Drive(google.decrypt(cfg['refresh_token'], svc.store.scope))


@router.get('/backups')
def backups(svc=Depends(service)):
    admin(svc)
    return {'data': svc.store.rows('SELECT id,status,message,drive_file_id,sha256,size_bytes,table_count,row_count,created_at,updated_at FROM drive_school_backups WHERE scope=%s ORDER BY created_at DESC LIMIT 30', (svc.store.scope,))}


@router.post('/backups', status_code=202)
def start_backup(tasks: BackgroundTasks, svc=Depends(service)):
    admin(svc)
    from drive_documents.backups import run
    cfg = svc.store.config() or {}
    if not cfg.get('enabled') or not cfg.get('refresh_token'):
        raise HTTPException(409, 'Connect your school Google account first.')
    google.config(); google.secret()
    job = secrets.token_hex(16)
    with svc.store.lock():
        # Interrupted workers can be retried without leaving a school locked forever.
        svc.store.execute("UPDATE drive_school_backups SET status='failed',message='Backup worker was interrupted. Please retry.' WHERE scope=%s AND status IN ('queued','running') AND updated_at < UTC_TIMESTAMP() - INTERVAL 2 HOUR", (svc.store.scope,))
        if svc.store.one("SELECT id FROM drive_school_backups WHERE scope=%s AND status IN ('queued','running') LIMIT 1", (svc.store.scope,)):
            raise HTTPException(409, 'A school backup is already queued or running.')
        svc.store.execute("INSERT INTO drive_school_backups(id,scope,actor,status) VALUES(%s,%s,%s,'queued')", (job, svc.store.scope, svc.user['username']))
        svc.store.audit(svc.user, 'backup_requested')
        svc.store.commit()
    # Only verified server-side routing is captured. Never accept a DB name or path from a browser.
    tasks.add_task(run, get_tenant_id(), str(svc.user['school_id']), svc.store.scope, job)
    return {'id': job, 'status': 'queued'}


@router.get('/folders')
def folders(svc=Depends(service)):
    admin(svc)
    return {'data': drive_without_root(svc).folders(svc.store.scope)}


@router.post('/folders')
def create_folder(payload: Folder, svc=Depends(service)):
    admin(svc)
    with svc.store.lock():
        drive = drive_without_root(svc)
        name = clean_id(payload.name, 'Folder name')
        row = svc.store.one('SELECT * FROM drive_document_folders WHERE scope=%s AND path_hash=%s', (svc.store.scope, digest('ROOT:' + name)))
        if not row:
            row = {'drive_id':drive.generate_id()}
            svc.store.execute('INSERT INTO drive_document_folders(scope,path_hash,drive_id,parent_id,folder_name) VALUES(%s,%s,%s,%s,%s)', (svc.store.scope, digest('ROOT:' + name), row['drive_id'], '', name))
            svc.store.commit()
        folder = drive.create_folder(row['drive_id'], name, svc.store.scope)
        svc.store.audit(svc.user, 'folder_created')
        svc.store.commit()
        return folder


@router.put('/settings')
def save_settings(payload: Settings, svc=Depends(service)):
    admin(svc)
    with svc.store.lock():
        drive = drive_without_root(svc)
        if not payload.root_id: raise HTTPException(422, 'Select a private app-created folder.')
        drive.verify_private(payload.root_id, svc.store.scope, folder=True)
        cfg = svc.store.config()
        if cfg['root_id'] != payload.root_id and svc.store.one('SELECT id FROM drive_document_records WHERE scope=%s LIMIT 1', (svc.store.scope,)):
            raise HTTPException(409, 'The storage folder is locked after the first document. Existing files are never moved automatically.')
        svc.store.execute('UPDATE drive_document_connections SET root_id=%s,max_bytes=%s WHERE scope=%s', (payload.root_id,payload.max_mb * 1048576,svc.store.scope))
        svc.store.audit(svc.user, 'settings_updated', details={'max_mb':payload.max_mb})
        svc.store.commit()
    return {'status':'success'}


@router.get('/access')
def access_settings(svc=Depends(service)):
    admin(svc)
    return {key: svc.store.rows('SELECT ' + columns + ' FROM ' + table + ' WHERE scope=%s', (svc.store.scope,)) for key, columns, table in [
        ('identities','username,student_id,staff_id','drive_document_identities'),
        ('assignments','username,academic_year,course,section,subject','drive_document_assignments')]}


def existing_user(svc, username):
    row = svc.store.one('SELECT username,role FROM ERP_Users WHERE username=%s', (username,))
    if not row: raise HTTPException(404, 'ERP user not found in this school.')
    return row


@router.put('/access/identity')
def identity(payload: Identity, svc=Depends(service)):
    admin(svc)
    with svc.store.lock():
        existing_user(svc, payload.username)
        if payload.student_id and not svc.store.one('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s', (payload.student_id,)): raise HTTPException(404, 'Student not found.')
        if payload.staff_id and not svc.store.one('SELECT Facultyid FROM faculty WHERE Facultyid=%s', (payload.staff_id,)): raise HTTPException(404, 'Staff record not found.')
        for column, value in [('student_id',payload.student_id),('staff_id',payload.staff_id)]:
            if value and svc.store.one('SELECT username FROM drive_document_identities WHERE scope=%s AND ' + column + '=%s AND username<>%s', (svc.store.scope,value,payload.username)):
                raise HTTPException(409, 'That record is bound to another login. Revoke the old binding first.')
        svc.store.execute('INSERT INTO drive_document_identities(scope,username,student_id,staff_id) VALUES(%s,%s,%s,%s) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id),staff_id=VALUES(staff_id)', (svc.store.scope,payload.username,payload.student_id or None,payload.staff_id or None))
        svc.store.audit(svc.user, 'identity_binding', details={'username':payload.username})
        svc.store.commit()
    return {'status':'success'}


@router.post('/access/assignment')
def assignment(payload: Assignment, svc=Depends(service)):
    admin(svc)
    user = existing_user(svc,payload.username)
    if user['role'] not in {'teacher','faculty'}: raise HTTPException(422, 'Assignments require a teacher/faculty account.')
    if not svc.store.one('SELECT AcademicYears FROM academicyears WHERE AcademicYears=%s', (payload.academic_year,)): raise HTTPException(422, 'Unknown academic year.')
    if not svc.store.one('SELECT Section FROM primarydata_sections WHERE Course=%s AND Section=%s', (payload.course,payload.section)): raise HTTPException(422, 'Unknown class/section.')
    svc.store.execute('INSERT IGNORE INTO drive_document_assignments(scope,username,academic_year,course,section,subject) VALUES(%s,%s,%s,%s,%s,%s)', (svc.store.scope,payload.username,payload.academic_year,payload.course,payload.section,payload.subject))
    svc.store.audit(svc.user, 'assignment_granted', details=payload.model_dump())
    svc.store.commit()
    return {'status':'success'}


@router.delete('/access/assignment')
def remove_assignment(payload: Assignment, svc=Depends(service)):
    admin(svc)
    svc.store.execute('DELETE FROM drive_document_assignments WHERE scope=%s AND username=%s AND academic_year=%s AND course=%s AND section=%s AND subject=%s', (svc.store.scope,payload.username,payload.academic_year,payload.course,payload.section,payload.subject))
    svc.store.audit(svc.user,'assignment_revoked',details=payload.model_dump())
    svc.store.commit()
    return {'status':'success'}


@router.get('/documents')
def list_documents(record_type: str = '', record_id: str = '', category: str = '', academic_year: str = '', before: str = '', svc=Depends(service)):
    return svc.list(dict(record_type=record_type,record_id=record_id,category=category,academic_year=academic_year),before)


@router.get('/operations/{retry_key}')
def operation_status(retry_key: str,svc=Depends(service)):
    op=svc.store.one('SELECT * FROM drive_document_operations WHERE scope=%s AND operation_key=%s',(svc.store.scope,digest(svc.user['username']+':'+retry_key)))
    if not op: return {'status':'preparing','uploaded_bytes':0,'size_bytes':0}
    doc=svc.store.document(op['document_id'])
    svc.authorize(doc,'read')
    version=svc.store.version(doc['id'],op['version'])
    return {key:version[key] for key in ('status','uploaded_bytes','size_bytes')}


@router.post('/documents')
def upload(request: Request, metadata: str = Form(...), file: UploadFile = File(...), svc=Depends(service)):
    if len(metadata) > 16384: raise HTTPException(413,'Document metadata is too large.')
    try: values = json.loads(metadata)
    except (ValueError, TypeError): raise HTTPException(422, 'Document metadata must be JSON.') from None
    if not isinstance(values,dict): raise HTTPException(422, 'Invalid document metadata.')
    key = request.headers.get('Idempotency-Key','')
    limit = int((svc.store.config() or {}).get('max_bytes') or 26214400)
    try: content = file.file.read(limit + 1)
    finally: file.file.close()
    return svc.upload(values,file.filename,content,key)


@router.post('/documents/{document_id}/replace')
def replace(document_id: str, request: Request, expected_version: int = Form(...), file: UploadFile = File(...), svc=Depends(service)):
    # Authorize before reading content or reaching Google.
    svc.authorize(svc.store.document(document_id),'replace')
    limit = int((svc.store.config() or {}).get('max_bytes') or 26214400)
    try: content = file.file.read(limit + 1)
    finally: file.file.close()
    return svc.upload({},file.filename,content,request.headers.get('Idempotency-Key',''),document_id,expected_version)


@router.get('/documents/{document_id}/versions')
def versions(document_id: str, svc=Depends(service)):
    doc = svc.store.document(document_id)
    svc.authorize(doc,'read')
    result = []
    for version in svc.store.rows('SELECT * FROM drive_document_versions WHERE document_id=%s ORDER BY version DESC', (document_id,)):
        try: svc.authorize(doc,'read',version['version'])
        except HTTPException: continue
        if svc.user['role'] in {'parent','student'} and not version['published_at']: continue
        result.append(svc.summary(doc,version))
    return {'data':result}


@router.get('/documents/{document_id}/content')
def content(document_id: str, version: int | None = None, preview: bool = False, svc=Depends(service)):
    row,data = svc.content(document_id,version,preview)
    inline = preview and row['mime_type'] in {'application/pdf','image/png','image/jpeg','image/webp'}
    return Response(data,media_type=row['mime_type'],headers={
        'Content-Disposition': ('inline' if inline else 'attachment') + "; filename*=UTF-8''" + quote(row['filename'],safe=''),
        'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"sandbox; default-src 'none'", 'X-Frame-Options':'SAMEORIGIN'})


@router.post('/documents/{document_id}/publish')
def publish(document_id: str, payload: Release, svc=Depends(service)):
    svc.publish(document_id,payload.students,payload.expected_version)
    return {'status':'published'}


@router.post('/documents/{document_id}/draft')
def draft(document_id: str, svc=Depends(service)):
    with svc.store.lock():
        doc=svc.store.document(document_id)
        svc.authorize(doc,'publish')
        if doc['deleted_at']: raise HTTPException(410,'Deleted documents cannot be unpublished or restored through this action.')
        svc.store.execute("UPDATE drive_document_records SET state='draft' WHERE scope=%s AND id=%s",(svc.store.scope,doc['id']))
        svc.store.audit(svc.user,'unpublish',doc['id'],doc['current_version'])
        svc.store.commit()
    return {'status':'draft'}


@router.post('/documents/{document_id}/grants')
def grant(document_id: str,payload: Grant,svc=Depends(service)):
    admin(svc)
    svc.store.document(document_id)
    user=existing_user(svc,payload.username)
    if user['role'] in {'parent','student'}: raise HTTPException(422,'Use student releases for portal access.')
    if not set(payload.permissions)<= {'read','upload','replace'}: raise HTTPException(422,'Invalid document permission.')
    svc.store.execute('DELETE FROM drive_document_grants WHERE scope=%s AND document_id=%s AND username=%s',(svc.store.scope,document_id,payload.username))
    for permission in set(payload.permissions):
        svc.store.execute('INSERT INTO drive_document_grants(scope,document_id,username,permission) VALUES(%s,%s,%s,%s)',(svc.store.scope,document_id,payload.username,permission))
    svc.store.audit(svc.user,'grant',document_id,details=payload.model_dump())
    svc.store.commit()
    return {'status':'success'}


@router.post('/documents/{document_id}/delete')
def delete(document_id: str,payload: Delete,svc=Depends(service)):
    doc=svc.store.document(document_id)
    if doc['state']=='deleting':
        if payload.confirmation!='DELETE': raise HTTPException(422,'Confirm deletion.')
        with svc.store.lock(): svc.cleanup_deleted(doc)
    else: svc.delete(document_id,payload.confirmation,payload.expected_version)
    return {'status':'deleted'}


@router.get('/audit')
def audit(document_id: str = '',svc=Depends(service)):
    admin(svc)
    return {'data':svc.store.rows('SELECT document_id,version,actor,action,details,created_at FROM drive_document_audit WHERE scope=%s AND (%s=\'\' OR document_id=%s) ORDER BY id DESC LIMIT 200',(svc.store.scope,document_id,document_id))}
