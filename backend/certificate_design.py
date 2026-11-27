"""Validation for the versioned canvas document stored in existing templates."""
import base64
import json
import re
from fastapi import HTTPException

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

def validate_design(document):
    if not isinstance(document, dict) or document.get('schema') != 'certificate-studio' or document.get('version') != 1:
        raise HTTPException(422, 'Unsupported certificate design')
    pages = document.get('pages')
    if not isinstance(pages, list) or not 1 <= len(pages) <= 30:
        raise HTTPException(422, 'A design must contain 1 to 30 pages')
    if len(json.dumps(document)) > MAX_DOCUMENT_BYTES:
        raise HTTPException(413, 'Certificate design exceeds 10 MB')
    for key in ('width', 'height'):
        if not isinstance(document.get(key), (int, float)) or not 100 <= document[key] <= 5000:
            raise HTTPException(422, 'Invalid certificate page dimensions')
    count = 0
    def visit(objects, depth=0):
        nonlocal count
        if depth > 12 or not isinstance(objects, list):
            raise HTTPException(422, 'Invalid certificate layers')
        for obj in objects:
            count += 1
            if count > 2000 or not isinstance(obj, dict):
                raise HTTPException(422, 'Too many certificate layers')
            if str(obj.get('type', '')).lower() not in {'textbox', 'text', 'i-text', 'rect', 'circle', 'line', 'group', 'image'}:
                raise HTTPException(422, 'Unsupported certificate object')
            if str(obj.get('type', '')).lower() == 'image':
                src = obj.get('src', '')
                match = re.fullmatch(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)', src)
                if not match:
                    raise HTTPException(422, 'Images must be embedded PNG, JPEG or WebP; remote images and SVG are not accepted')
                try:
                    image = base64.b64decode(match[2], validate=True)
                except ValueError:
                    raise HTTPException(422, 'Invalid image encoding')
                signatures = {'png': image.startswith(b'\x89PNG\r\n\x1a\n'), 'jpeg': image.startswith(b'\xff\xd8\xff'), 'webp': image.startswith(b'RIFF') and image[8:12] == b'WEBP'}
                if len(image) > 5 * 1024 * 1024 or not signatures[match[1]]:
                    raise HTTPException(422, 'Invalid image or image exceeds 5 MB')
            if 'objects' in obj:
                visit(obj['objects'], depth+1)
    for page in pages:
        if not isinstance(page, dict):
            raise HTTPException(422, 'Invalid certificate page')
        visit(page.get('objects', []))
    return document

def validate_template_body(body):
    if len(body.encode('utf-8')) > 15 * 1024 * 1024:
        raise HTTPException(413, 'Certificate template exceeds 15 MB')
    if not body.startswith('<!--CERTIFICATE_STUDIO_V1:'):
        return
    match = re.match(r'^<!--CERTIFICATE_STUDIO_V1:([A-Za-z0-9+/=]+)-->', body)
    if not match:
        raise HTTPException(422, 'Invalid certificate design encoding')
    try:
        document = json.loads(base64.b64decode(match[1], validate=True))
    except (ValueError, UnicodeError):
        raise HTTPException(422, 'Invalid certificate design encoding')
    validate_design(document)
