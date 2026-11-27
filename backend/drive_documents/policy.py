from __future__ import annotations

import hashlib
import io
import json
import re
import zipfile
from pathlib import PurePath

from fastapi import HTTPException

CATEGORIES = {
    'admission': ('student', 'identity', 'Admission Documents'),
    'certificate': ('student', 'standard', 'Certificates'),
    'student_other': ('student', 'identity', 'Other Documents'),
    'report_card': ('student', 'standard', 'Report Cards'),
    'employment': ('staff', 'employment', 'Employment Documents'),
    'qualification': ('staff', 'employment', 'Qualifications'),
    'staff_other': ('staff', 'employment', 'Other Documents'),
    'fee_receipt': ('student', 'financial', 'Fee Receipts'),
    'learning_material': ('class', 'standard', 'Learning Materials'),
    'circular': ('school', 'standard', 'Circulars'),
    'communication': ('school', 'standard', 'Communication Attachments'),
}
MIME = {
    '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
ADMISSIONS = {'admissions', 'admission', 'receptionist'}
ACCOUNTS = {'accounts', 'accountant', 'cashier'}
TEACHERS = {'teacher', 'faculty'}
STAFF = {'staff', 'teacher', 'faculty', 'admissions', 'admission', 'receptionist', 'accounts', 'accountant', 'cashier'}


def deny(message='You do not have access to this document.'):
    raise HTTPException(403, message)


def digest(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def scope_key(tenant_id, school_id):
    if not str(school_id or '').strip():
        deny('A verified school session is required.')
    return digest(json.dumps([str(tenant_id or 'standalone'), str(school_id)], separators=(',', ':')))


def clean_id(value, label='Record ID', required=True):
    value = str(value or '').strip()
    if (required and not value) or len(value) > 120 or any(ord(c) < 32 for c in value):
        raise HTTPException(422, f'{label} is invalid.')
    return value


def segment(value):
    """Readable label plus a hash: slash sanitization cannot collide two IDs."""
    raw = str(value or '').strip()
    label = re.sub(r'[^\w .-]', '_', raw, flags=re.UNICODE).strip(' .')[:70] or 'Unspecified'
    return f'{label} [{digest(raw)[:10]}]'


def folder_parts(doc):
    category = doc['category']
    label = CATEGORIES[category][2]
    student = segment(doc.get('record_id'))
    year = segment(doc.get('academic_year'))
    if category == 'report_card':
        return ['Academics', year, segment(doc['course']), segment(doc['section']), student, label]
    if category == 'fee_receipt':
        return ['Finance', year, student, label]
    if category in {'employment', 'qualification', 'staff_other'}:
        return ['Staff', student, label]
    if category == 'learning_material':
        return ['Learning Materials', year, segment(doc['course']), segment(doc['section']), segment(doc['subject'])]
    if category == 'circular':
        return ['Circulars', year, segment(doc.get('circular_category') or 'General')]
    if doc['record_type'] == 'admission':
        return ['Students', segment(doc['admission_year']), segment('Admission lead ' + doc['record_id']), label]
    return ['Students', segment(doc['admission_year']), student, label]


def validate_file(filename, content, limit):
    filename = PurePath(str(filename).replace('\\', '/')).name
    if not filename or len(filename) > 220 or any(ord(c) < 32 for c in filename):
        raise HTTPException(422, 'Invalid filename.')
    suffix = PurePath(filename).suffix.lower()
    if suffix not in MIME:
        raise HTTPException(415, 'Allowed files: PDF, JPEG, PNG, WebP, DOC/DOCX, XLS/XLSX, PPT/PPTX. Macros and SVG are not allowed.')
    if not content or len(content) > limit:
        raise HTTPException(413, f'File must be non-empty and at most {limit // 1048576} MB.')
    valid = False
    if suffix == '.pdf': valid = content.startswith(b'%PDF-')
    elif suffix == '.png': valid = content.startswith(b'\x89PNG\r\n\x1a\n')
    elif suffix in {'.jpg', '.jpeg'}: valid = content.startswith(b'\xff\xd8\xff')
    elif suffix == '.webp': valid = content[:4] == b'RIFF' and content[8:12] == b'WEBP'
    elif suffix in {'.doc', '.xls', '.ppt'}: valid = content.startswith(b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1')
    else:
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                names = archive.namelist()
                prefix = {'.docx': 'word/', '.xlsx': 'xl/', '.pptx': 'ppt/'}[suffix]
                valid = '[Content_Types].xml' in names and any(n.startswith(prefix) for n in names)
                if sum(i.file_size for i in archive.infolist()) > max(limit * 20, 104857600): valid = False
                if any('vbaproject' in n.lower() or n.startswith(('/', '../')) for n in names): valid = False
        except (zipfile.BadZipFile, OSError): valid = False
    if not valid:
        raise HTTPException(415, 'File contents do not match an allowed document format.')
    return filename, MIME[suffix]


def allowed(user, doc, action, context):
    """Fail closed. Context is constructed only from scoped database queries."""
    if doc['scope'] != context['scope']:
        return False
    role = str(user.get('role') or '').lower()
    if role == 'admin': return True
    if doc.get('deleted_at'): return False
    category, classification = doc['category'], doc['classification']
    identity = context.get('identity') or {}
    if action in {'publish', 'grant', 'audit', 'delete'}: return False
    if role in {'parent', 'student'}:
        if action != 'read' or doc.get('state') != 'published' or classification in {'identity', 'medical', 'employment'}:
            return False
        recipient_ids = set(context.get('released_students') or [])
        if role == 'student': return bool(identity.get('student_id') and identity['student_id'] in recipient_ids)
        linked = context.get('linked_children') or {}
        for student_id in recipient_ids:
            permissions = linked.get(student_id)
            if permissions is None: continue
            if category == 'fee_receipt' and not permissions.get('can_view_fees'): continue
            if category in {'report_card', 'certificate'} and not permissions.get('can_view_exams'): continue
            return True
        return False
    if role in STAFF and doc['record_type'] == 'staff' and identity.get('staff_id') == doc['record_id']:
        return action == 'read'
    if classification == 'medical': return False
    if role in ADMISSIONS and doc['record_type'] in {'student','admission'} and category in {'admission', 'certificate', 'student_other'}:
        return action in {'read', 'upload', 'replace'}
    if role in ACCOUNTS and category == 'fee_receipt':
        return action in {'read', 'upload', 'replace'}
    if role in TEACHERS and classification == 'standard' and category in {'report_card', 'certificate', 'learning_material', 'circular'}:
        assignments = context.get('assignments') or []
        if any(a['academic_year'] == doc.get('academic_year') and a['course'] == doc.get('course')
               and a['section'] == doc.get('section') and (not doc.get('subject') or a['subject'] == doc.get('subject')) for a in assignments):
            return action in {'read', 'upload', 'replace'}
    if role in STAFF and classification == 'standard':
        return action in set(context.get('grants') or [])
    return False
