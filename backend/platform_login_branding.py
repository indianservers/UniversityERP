"""Operator-owned login images for a common-URL deployment.

School profile logos remain school-owned. Login branding never falls back to a
school database when an operator branding file is configured.
"""
import base64
import json
import os
import hashlib
import tempfile
from contextlib import contextmanager
from pathlib import Path

from fastapi import HTTPException

IMAGE_KEYS = ('logo_url', 'login_header_image_url', 'login_left_image_url', 'login_footer_image_url')


def locked():
    return bool(os.getenv('ERP_PLATFORM_LOGIN_BRANDING_FILE', '').strip())


def images():
    if not locked():
        return None
    try:
        path = Path(os.environ['ERP_PLATFORM_LOGIN_BRANDING_FILE'])
        override = os.getenv('ERP_PLATFORM_LOGIN_BRANDING_OVERRIDES_FILE', '').strip()
        if override and Path(override).exists():
            path = Path(override)
        if path.stat().st_size > 32 * 1024 * 1024:
            raise ValueError('Oversized branding file')
        data = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(data, dict):
            raise ValueError('Invalid branding object')
        result = {}
        for key in IMAGE_KEYS:
            value = data.get(key, '')
            if not isinstance(value, str):
                raise ValueError('Invalid image')
            if value:
                media, encoded = value.split(';base64,', 1)
                if media not in {'data:image/png', 'data:image/jpeg', 'data:image/gif', 'data:image/webp', 'data:image/svg+xml'}:
                    raise ValueError('Invalid image type')
                base64.b64decode(encoded, validate=True)
            result[key] = value
        # Keep a constant platform logo even if a school's own profile logo changes.
        if not result['logo_url']:
            svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><text x="40" y="53" text-anchor="middle" font-family="Arial,sans-serif" font-size="36" font-weight="bold" fill="white">BS</text></svg>'
            result['logo_url'] = 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()
        return result
    except (OSError, ValueError, KeyError, TypeError):
        raise HTTPException(503, 'Platform login branding is temporarily unavailable.') from None


SLOTS = {'logo': 'logo_url', 'header': 'login_header_image_url', 'left': 'login_left_image_url', 'footer': 'login_footer_image_url'}
MAX_IMAGE_BYTES = 2 * 1024 * 1024


def update_path():
    value = os.getenv('ERP_PLATFORM_LOGIN_BRANDING_OVERRIDES_FILE', '').strip()
    if not locked() or not value:
        return None
    path = Path(value)
    if not path.is_absolute() or path.resolve() == Path(os.environ['ERP_PLATFORM_LOGIN_BRANDING_FILE']).resolve():
        raise HTTPException(503, 'Company login image storage is not configured correctly.')
    return path


def revision(values):
    return hashlib.sha256(json.dumps(values, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def settings():
    enabled = update_path() is not None
    values = images() if enabled else {}
    return {'enabled': enabled, 'images': values, 'revision': revision(values), 'max_bytes': MAX_IMAGE_BYTES}


@contextmanager
def edit_lock(path):
    with path.with_suffix('.lock').open('a+b') as handle:
        if os.name == 'nt':
            import msvcrt
            if not handle.tell(): handle.write(b'0'); handle.flush()
            handle.seek(0)
            try: msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError: raise HTTPException(409, 'Another image change is being saved. Retry shortly.') from None
            try: yield
            finally: handle.seek(0); msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            try: fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError: raise HTTPException(409, 'Another image change is being saved. Retry shortly.') from None
            try: yield
            finally: fcntl.flock(handle, fcntl.LOCK_UN)


def atomic_write(path, raw):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.login-branding-', delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        os.chmod(temporary, 0o600)
        os.replace(temporary, path)
    finally:
        if temporary: temporary.unlink(missing_ok=True)


def save_image(slot, expected_revision, content, filename, remove, audit):
    path = update_path()
    if path is None: raise HTTPException(404, 'Company login image settings are unavailable on this installation.')
    if slot not in SLOTS: raise HTTPException(404, 'Unknown login image slot.')
    value = ''
    if not remove:
        from drive_documents.policy import validate_file
        if Path(filename or '').suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp'}:
            raise HTTPException(415, 'Choose a PNG, JPEG or WebP image.')
        _, media = validate_file(filename, content, MAX_IMAGE_BYTES)
        value = 'data:' + media + ';base64,' + base64.b64encode(content).decode()
    try:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with edit_lock(path):
            current = images()
            if revision(current) != expected_revision:
                raise HTTPException(409, 'Login images changed in another session. Refresh before saving.')
            before = path.read_bytes() if path.exists() else None
            updated = dict(current); updated[SLOTS[slot]] = value
            if before is not None: atomic_write(path.with_suffix('.previous.json'), before)
            atomic_write(path, json.dumps(updated, sort_keys=True).encode())
            try:
                after_revision = revision(images())
                audit({'slot': slot, 'reset': remove, 'revision': after_revision, 'unchanged': after_revision == revision(current)})
            except Exception:
                if before is None: path.unlink(missing_ok=True)
                else: atomic_write(path, before)
                raise HTTPException(503, 'The change could not be audited. Previous login images were preserved.') from None
            return settings()
    except OSError:
        raise HTTPException(503, 'Company login images could not be saved. Please retry or contact support.') from None
