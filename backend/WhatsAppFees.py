"""Tenant-scoped WhatsApp fee delivery. Credentials only come from saved settings."""
import json
import base64
import binascii
import re
import uuid
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError


def settings(cursor):
    cursor.execute("SELECT * FROM whatsapp_api_settings WHERE id = 1")
    row = cursor.fetchone() or {}
    row["fee_options"] = json.loads(row.get("fee_options_json") or "{}")
    return row


def normalize_phone(number, country):
    raw = str(number or "").strip()
    if not re.fullmatch(r"\+?[\d\s()-]+", raw):
        raise ValueError("A single valid recipient mobile number is required")
    digits = re.sub(r"\D", "", raw)
    if raw.startswith("00"):
        digits = digits[2:]
    elif not raw.startswith("+") and len(digits) == 10:
        digits = re.sub(r"\D", "", country or "") + digits
    if not 11 <= len(digits) <= 15:
        raise ValueError("Recipient mobile number needs a country code")
    return digits


def _provider_request(request):
    try:
        with urlopen(request, timeout=30) as response:
            return json.load(response)
    except HTTPError as exc:
        # Keep tokens and provider response bodies out of logs and queue rows.
        try:
            error = json.load(exc).get('error', {})
            code = int(error.get('code') or 0)
        except (ValueError, TypeError, AttributeError):
            code = 0
        hints = {
            190: 'WhatsApp access token is invalid or expired',
            131030: 'Add the test recipient to the Meta allowed recipient list',
            131047: 'The customer service window is closed. Use an approved template or ask the recipient to message the sender first',
            131026: 'WhatsApp could not deliver to this recipient',
            133010: 'Register the WhatsApp sender number before sending',
        }
        hint = hints.get(code, 'WhatsApp provider rejected the request')
        raise ValueError(f'{hint} (HTTP {exc.code}, Meta code {code})') from None
    except (URLError, TimeoutError):
        raise ValueError('WhatsApp provider could not be reached; check status before retrying') from None


def _media_file(attachment, config):
    mime = attachment.get('mime_type') or ''
    allowed = {'application/pdf': ('allow_pdf', b'%PDF-'), 'image/png': ('allow_image', b'\x89PNG'), 'image/jpeg': ('allow_image', b'\xff\xd8'), 'image/webp': ('allow_image', b'RIFF')}
    if mime not in allowed:
        raise ValueError('Choose a PDF, PNG, JPEG or WebP attachment')
    flag, signature = allowed[mime]
    if not config.get(flag):
        raise ValueError('This WhatsApp attachment type is disabled in settings')
    data_url = attachment.get('data_url') or ''
    header, separator, encoded = data_url.partition(',')
    if not separator or not header.startswith('data:' + mime + ';') or 'base64' not in header:
        raise ValueError('Attachment needs a valid base64 file')
    if len(encoded) > 7 * 1024 * 1024:
        raise ValueError('WhatsApp attachments must be at most 5 MB')
    try:
        content = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError('Attachment needs a valid base64 file') from None
    if not content.startswith(signature) or len(content) > 5 * 1024 * 1024:
        raise ValueError('Attachment content is invalid or larger than 5 MB')
    filename = re.sub(r'[^a-zA-Z0-9._ -]', '_', str(attachment.get('title') or 'document.pdf'))[:120]
    if mime == 'application/pdf' and not filename.lower().endswith('.pdf'):
        filename += '.pdf'
    return mime, filename, content


def send_whatsapp(cursor, row):
    config = settings(cursor)
    base = str(config.get('api_base_url') or '').rstrip('/')
    if not re.fullmatch(r'https://graph\.facebook\.com/v\d+\.\d+', base):
        raise ValueError('Configure the Meta Graph API version URL in WhatsApp settings')
    phone_id = str(config.get('sender_phone') or '')
    if not phone_id.isdigit() or not config.get('access_token'):
        raise ValueError('Configure WhatsApp phone number ID and access token')
    from WhatsAppSecrets import decrypt
    authorization = 'Bearer ' + decrypt(config['access_token'])
    payload = {'messaging_product':'whatsapp', 'to':normalize_phone(row.get('mobile_number'), config.get('default_country_code'))}
    metadata = json.loads(row.get('attachment_json') or '{}')
    college_options = config.get("fee_options") or {}
    college_templates = college_options.get("college_templates") or {}
    college_template = college_templates.get(row.get("campaign_type")) if row.get("source_type") == "college_academics" else None
    if college_template:
        payload.update(type="template", template={
            "name": college_template,
            "language": {"code": college_options.get("language") or "en_US"},
            "components": [{"type": "body", "parameters": [
                {"type": "text", "text": " ".join(value.split())} for value in metadata["college_parameters"]
            ]}],
        })
    elif metadata.get('fee_event'):
        kind = metadata['fee_event']
        options = config['fee_options']
        if not options.get(kind + '_enabled', True):
            raise ValueError('This fee notification is disabled in communication settings')
        name = options.get(kind + '_template')
        if not name:
            raise ValueError('Configure an approved WhatsApp ' + kind + ' template in communication settings')
        payload.update(type='template', template={'name':name, 'language':{'code':options.get('language') or 'en_US'}, 'components':[{'type':'body','parameters':[{'type':'text','text':str(value)} for value in metadata['parameters']]}]})
    else:
        message = str(row.get('rendered_message') or '')
        attachments = metadata.get('attachments') or metadata.get('documents') or []
        if attachments:
            if len(attachments) != 1:
                raise ValueError('Send one attachment per queue message to avoid partial delivery and duplicate retries')
            if len(message) > 1024:
                raise ValueError('Shorten the document caption to 1024 characters')
            mime, filename, content = _media_file(attachments[0], config)
            boundary = 'wa-' + uuid.uuid4().hex
            body = (f'--{boundary}\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n'
                    f'--{boundary}\r\nContent-Disposition: form-data; name="type"\r\n\r\n{mime}\r\n'
                    f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n').encode() + content + f'\r\n--{boundary}--\r\n'.encode()
            upload = _provider_request(Request(base + '/' + phone_id + '/media', data=body, headers={'Authorization':authorization, 'Content-Type':'multipart/form-data; boundary=' + boundary}, method='POST'))
            if not upload.get('id'):
                raise ValueError('WhatsApp did not acknowledge the media upload')
            kind = 'document' if mime == 'application/pdf' else 'image'
            media = {'id':upload['id'], 'caption':message}
            if kind == 'document': media['filename'] = filename
            payload.update(type=kind, **{kind:media})
        else:
            if not config.get('allow_text'):
                raise ValueError('WhatsApp text delivery is disabled')
            if not message or len(message) > 4096:
                raise ValueError('WhatsApp text must contain 1 to 4096 characters')
            payload.update(type='text', text={'body':message})
    if row.get('reply_to_id'):
        payload['context'] = {'message_id': row['reply_to_id']}
    result = _provider_request(Request(base + '/' + phone_id + '/messages', data=json.dumps(payload).encode(), headers={'Authorization':authorization, 'Content-Type':'application/json'}, method='POST'))
    message_id = result.get('messages', [{}])[0].get('id')
    if not message_id:
        raise ValueError('WhatsApp provider did not acknowledge the message')
    try:
        from MegaCommunicationRouter import _record_delivery_receipt
        queue_id = row.get('id')
        if queue_id:
            _record_delivery_receipt(cursor, queue_id, 'whatsapp', 'accepted', 'Meta accepted', message_id)
    except (ImportError, TypeError, ValueError):
        pass
    return message_id


def enqueue_fee(cursor, student_id, kind, parameters, reference, actor):
    config = settings(cursor)
    if not config.get("access_token") or not config.get("sender_phone") or not config["fee_options"].get(kind + "_template") or not config["fee_options"].get(kind + "_enabled", True):
        return None
    cursor.execute("SELECT Stud_Name, MobileNumber, Course, Section FROM studfulldetails WHERE Stud_ID = %s", (student_id,))
    student = cursor.fetchone() or {}
    metadata = json.dumps({"fee_event": kind, "parameters": parameters})
    cursor.execute("""INSERT INTO mega_communication_queue
        (batch_id, campaign_type, audience, channel, delivery_channels_json, rendered_message,
         source_type, source_ref, attachment_json, stud_id, stud_name, course, section,
         mobile_number, status, created_by)
        VALUES (%s, 'fee', 'parent', 'whatsapp', '["whatsapp"]', %s,
                'fee', %s, %s, %s, %s, %s, %s, %s, 'waiting', %s)""",
        (uuid.uuid4().hex, "Fee " + kind + ": " + ", ".join(map(str, parameters)), reference, metadata,
         student_id, student.get("Stud_Name"), student.get("Course"), student.get("Section"), student.get("MobileNumber"), actor))
    return cursor.lastrowid


def dispatch_fee(conn, queue_id):
    if not queue_id:
        return "disabled"
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT * FROM mega_communication_queue WHERE id = %s FOR UPDATE", (queue_id,))
        row = cursor.fetchone()
        if not row or row["status"] == "sent":
            return "sent"
        try:
            message_id = send_whatsapp(cursor, row)
            cursor.execute("UPDATE mega_communication_queue SET status='sent', sent_at=NOW(), error_message=NULL, info_note=%s WHERE id=%s", ("Meta accepted: " + message_id, queue_id))
            status = "sent"
        except Exception as exc:
            cursor.execute("UPDATE mega_communication_queue SET status='failed', error_message=%s WHERE id=%s", (str(exc)[:500], queue_id))
            status = "failed"
        conn.commit()
        return status
    finally:
        cursor.close()
