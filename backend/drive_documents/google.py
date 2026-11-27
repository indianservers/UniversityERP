"""Small synchronous Drive v3 adapter. No access/refresh token reaches the browser."""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse, quote
from urllib.request import Request, urlopen

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import HTTPException

SCOPE = 'https://www.googleapis.com/auth/drive.file'
FILES = 'https://www.googleapis.com/drive/v3/files'
UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
TOKEN = 'https://oauth2.googleapis.com/token'


class RedactOAuthAccess(logging.Filter):
    def filter(self, record):
        if isinstance(record.args, tuple) and len(record.args) >= 3:
            args = list(record.args)
            if '/callback' in str(args[2]) and ('drive-documents' in str(args[2]) or 'google-drive' in str(args[2])):
                args[2] = str(args[2]).split('?')[0]
                record.args = tuple(args)
        return True


logging.getLogger('uvicorn.access').addFilter(RedactOAuthAccess())


def config():
    values = {name: os.getenv('GOOGLE_DRIVE_DOCUMENT_' + name.upper(), '').strip()
              for name in ('client_id', 'client_secret', 'redirect_uri')}
    mapping = os.getenv('GOOGLE_DRIVE_DOCUMENT_REDIRECT_URIS', '').strip()
    if mapping:
        from request_context import get_tenant_id
        try:
            redirects = json.loads(mapping)
            values['redirect_uri'] = str(redirects.get(get_tenant_id(), values['redirect_uri']))
        except (ValueError, AttributeError, TypeError):
            raise HTTPException(503, 'The server Drive redirect mapping is invalid.') from None
    if not all(values.values()):
        raise HTTPException(503, 'Google Drive documents OAuth is not configured on the server.')
    parsed = urlparse(values['redirect_uri'])
    if parsed.scheme != 'https' and not (parsed.scheme == 'http' and parsed.hostname in {'127.0.0.1', 'localhost'}):
        raise HTTPException(503, 'Drive OAuth redirect must use HTTPS (HTTP is allowed only on localhost).')
    return values


def secret():
    raw = os.getenv('GOOGLE_DRIVE_DOCUMENT_TOKEN_KEY', '')
    if len(raw) < 32 or raw.upper().startswith(('CHANGE_ME','REPLACE_')):
        raise HTTPException(503, 'Set a separate Google Drive document encryption key of at least 32 characters.')
    return hashlib.sha256(raw.encode()).digest()


def encrypt(value, scope):
    nonce = os.urandom(12)
    raw = nonce + AESGCM(secret()).encrypt(nonce, value.encode(), ('drive-documents:' + scope).encode())
    return base64.urlsafe_b64encode(raw).decode()


def decrypt(value, scope):
    try:
        raw = base64.urlsafe_b64decode(value)
        return AESGCM(secret()).decrypt(raw[:12], raw[12:], ('drive-documents:' + scope).encode()).decode()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(409, 'Drive credentials cannot be read. Restore the encryption key or reconnect.') from None


def http(url, method='GET', *, headers=None, body=None, accepted=(200, 201, 204), limit=1048576):
    try:
        with urlopen(Request(url, data=body, headers=headers or {}, method=method), timeout=45) as response:
            raw = response.read(limit + 1)
            if len(raw) > limit: raise HTTPException(502, 'Google response exceeds the configured limit.')
            return response.status, dict(response.headers), raw
    except HTTPError as exc:
        if exc.code in accepted:
            return exc.code, dict(exc.headers), exc.read(limit)
        if exc.code == 404: raise HTTPException(410, 'Drive file or folder is missing. Ask an administrator to restore it.') from None
        if exc.code == 401: raise HTTPException(409, 'Google Drive access expired or was revoked. Reconnect the account.') from None
        if exc.code == 403: raise HTTPException(409, 'Google Drive denied access or its storage/quota limit was reached. Check the account and retry.') from None
        if exc.code == 409: raise HTTPException(409, 'Drive resource already exists; retry the same operation.') from None
        if exc.code == 400: raise HTTPException(409, 'Google rejected the request. Reconnect if consent was revoked; otherwise check the document configuration.') from None
        if exc.code == 429 or exc.code >= 500:
            raise HTTPException(503, 'Google Drive is temporarily unavailable. Retry the same upload.', headers={'Retry-After': '5'}) from None
        raise HTTPException(502, 'Google Drive request failed. No credentials were logged.') from None
    except (URLError, TimeoutError, OSError):
        raise HTTPException(503, 'Google Drive could not be reached. Retry the same operation.', headers={'Retry-After': '5'}) from None


def token_request(data):
    _, _, raw = http(TOKEN, 'POST', headers={'Content-Type': 'application/x-www-form-urlencoded'}, body=urlencode(data).encode())
    return json.loads(raw)


class Drive:
    def __init__(self, refresh_token):
        cfg = config()
        token = token_request(dict(client_id=cfg['client_id'], client_secret=cfg['client_secret'],
                                  refresh_token=refresh_token, grant_type='refresh_token'))
        self.token = token['access_token']

    @classmethod
    def access(cls, access_token):
        instance = object.__new__(cls)
        instance.token = access_token
        return instance

    def call(self, url, method='GET', body=None, **kwargs):
        headers = {'Authorization': 'Bearer ' + self.token}
        headers.update(kwargs.pop('headers', {}))
        if isinstance(body, dict):
            headers['Content-Type'] = 'application/json'
            body = json.dumps(body).encode()
        return http(url, method, headers=headers, body=body, **kwargs)

    def json(self, url, method='GET', body=None):
        return json.loads(self.call(url, method, body)[2] or b'{}')

    def generate_id(self):
        return self.json(FILES + '/generateIds?count=1&space=drive&type=files')['ids'][0]

    def about(self):
        return self.json('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress),storageQuota')

    def metadata(self, file_id):
        return self.json(FILES + '/' + quote(file_id, safe='') + '?' + urlencode({
            'fields': 'id,name,mimeType,parents,appProperties,md5Checksum,size,trashed,ownedByMe,permissions(id,type,role)'}))

    def verify_private(self, file_id, scope, *, folder=False):
        meta = self.metadata(file_id)
        if meta.get('trashed') or not meta.get('ownedByMe') or meta.get('appProperties', {}).get('school_scope') != scope:
            raise HTTPException(409, 'This is not an app-managed private resource for this school.')
        if any(p.get('role') != 'owner' for p in meta.get('permissions', [])):
            raise HTTPException(409, 'This Drive resource has been shared outside the ERP. Remove sharing before using it.')
        if folder and meta.get('mimeType') != 'application/vnd.google-apps.folder':
            raise HTTPException(422, 'Select a storage folder, not a file.')
        return meta

    def create_folder(self, file_id, name, scope, parent=None):
        body = {'id': file_id, 'name': name, 'mimeType': 'application/vnd.google-apps.folder', 'appProperties': {'school_scope': scope}}
        if parent: body['parents'] = [parent]
        try:
            return self.json(FILES + '?fields=id,name', 'POST', body)
        except HTTPException as exc:
            if exc.status_code != 409: raise
            return self.verify_private(file_id, scope, folder=True)

    def folders(self, scope):
        query = "trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='school_scope' and value='" + scope + "' }"
        result, page = [], ''
        for _ in range(10):
            values = {'q': query, 'spaces': 'drive', 'fields': 'nextPageToken,files(id,name,parents)', 'pageSize': 100}
            if page: values['pageToken'] = page
            payload = self.json(FILES + '?' + urlencode(values))
            result.extend(payload.get('files', []))
            page = payload.get('nextPageToken')
            if not page: break
        return result

    def upload(self, version, doc, parent, content, session, checkpoint):
        file_id, total = version['drive_file_id'], len(content)
        # A committed Google upload may outlive a failed DB response. Recover by its reserved ID.
        try:
            existing = self.verify_private(file_id, doc['scope'])
            if existing.get('md5Checksum') != version['md5'] or int(existing.get('size', -1)) != total or existing.get('appProperties', {}).get('document_id') != doc['id']:
                raise HTTPException(409, 'Reserved Drive file does not match this upload. Contact an administrator.')
            return
        except HTTPException as exc:
            if exc.status_code != 410: raise
        offset = 0
        if session:
            parsed = urlparse(session)
            if parsed.scheme != 'https' or parsed.hostname != 'www.googleapis.com' or not parsed.path.startswith('/upload/drive/'):
                raise HTTPException(409, 'Invalid stored upload session.')
            try:
                status, headers, _ = self.call(session, 'PUT', b'', headers={'Content-Length': '0', 'Content-Range': f'bytes */{total}'}, accepted=(200, 201, 308))
                if status in (200, 201): return
                offset = int(headers.get('Range', headers.get('range', 'bytes=0--1')).rsplit('-', 1)[-1]) + 1 if headers.get('Range') or headers.get('range') else 0
            except HTTPException as exc:
                if exc.status_code != 410: raise
                session = None
        if not session:
            metadata = {'id': file_id, 'name': version['filename'], 'parents': [parent], 'appProperties': {
                'school_scope': doc['scope'], 'document_id': doc['id'], 'version': str(version['version'])}}
            _, headers, _ = self.call(UPLOAD + '?uploadType=resumable', 'POST', metadata,
                                     headers={'X-Upload-Content-Type': version['mime_type'], 'X-Upload-Content-Length': str(total)})
            session = headers.get('Location') or headers.get('location')
            if not session: raise HTTPException(502, 'Google did not return an upload session.')
            parsed = urlparse(session)
            if parsed.scheme != 'https' or parsed.hostname != 'www.googleapis.com' or not parsed.path.startswith('/upload/drive/'):
                raise HTTPException(502, 'Google returned an unexpected upload endpoint.')
            checkpoint(session, 0)
        chunk_size = 1024 * 1024
        while offset < total:
            chunk = content[offset:offset + chunk_size]
            end = offset + len(chunk) - 1
            status, headers, _ = self.call(session, 'PUT', chunk, headers={'Content-Type': version['mime_type'],
                'Content-Length': str(len(chunk)), 'Content-Range': f'bytes {offset}-{end}/{total}'}, accepted=(200, 201, 308))
            if status in (200, 201):
                checkpoint(session, total)
                return
            committed = headers.get('Range') or headers.get('range')
            new_offset = int(committed.rsplit('-', 1)[-1]) + 1 if committed else 0
            if new_offset <= offset: raise HTTPException(503, 'Drive did not advance the upload. Retry the same file.')
            offset = new_offset
            checkpoint(session, offset)

    def download(self, file_id, limit):
        return self.call(FILES + '/' + quote(file_id, safe='') + '?alt=media', limit=limit)[2]

    def trash(self, file_id):
        try: self.json(FILES + '/' + quote(file_id, safe=''), 'PATCH', {'trashed': True})
        except HTTPException as exc:
            if exc.status_code != 410: raise
