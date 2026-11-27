"""School-scoped parent inbox. Webhook authentication stays in the onboarding router."""
import base64
import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, build_opener, HTTPRedirectHandler

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

import database
from AuthRouter import get_current_user
from request_context import get_tenant_id
from WhatsAppFees import normalize_phone, settings, send_whatsapp, _provider_request, _media_file
from WhatsAppSecrets import decrypt

router = APIRouter(prefix='/api/whatsapp-inbox', tags=['WhatsApp inbox'])
MAX_MEDIA = 5 * 1024 * 1024


def ensure_tables(conn):
    cursor = conn.cursor()
    try:
        sql = Path(__file__).with_name('migrations').joinpath('20261106_whatsapp_inbox.sql').read_text() + '\n' + Path(__file__).with_name('migrations').joinpath('whatsapp_onboarding.sql').read_text()
        sql = '\n'.join(line for line in sql.splitlines() if not line.strip().startswith('--'))
        for statement in sql.split(';'):
            if statement.strip():
                cursor.execute(statement)
        cursor.execute("SHOW FULL COLUMNS FROM wa_inbox_messages WHERE Field IN ('provider_message_id','client_request_id')")
        for column in cursor.fetchall():
            if column[2] != 'ascii_bin':
                name=column[0];length=255 if name=='provider_message_id' else 64
                cursor.execute(f'ALTER TABLE wa_inbox_messages MODIFY `{name}` VARCHAR({length}) CHARACTER SET ascii COLLATE ascii_bin NULL')
        conn.commit()
    finally:
        cursor.close()


async def inbox_user(user=Depends(get_current_user)):
    allowed = {str(page).lower() for page in (user.get('allowed_pages') or [])}
    if user.get('role') != 'admin' and not (
        user.get('role') in {'faculty', 'cashier', 'examsmanager', 'staff'}
        and 'whatsappwebcommunication.html' in allowed
    ):
        raise HTTPException(403, 'WhatsApp communication page access is required')
    return user


def connection():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, 'School database unavailable')
    return conn


def utc_timestamp(value):
    try:
        return datetime.fromtimestamp(int(value), timezone.utc).replace(tzinfo=None)
    except (ValueError, TypeError, OverflowError, OSError):
        raise ValueError('Invalid WhatsApp message timestamp') from None


def parse_incoming(message):
    message_id = str(message.get('id') or '')[:255]
    if not message_id or not message_id.isascii():
        raise ValueError('WhatsApp message ID is missing')
    phone = normalize_phone(message.get('from'), '91')
    kind = str(message.get('type') or 'unsupported')[:30]
    media = message.get(kind) or {}
    text = (message.get('text') or {}).get('body', '')
    if kind in {'image', 'document', 'audio', 'video', 'sticker'}:
        text = media.get('caption') or ''
    elif kind == 'button':
        text = media.get('text') or ''
    elif kind == 'interactive':
        text = (media.get('button_reply') or media.get('list_reply') or {}).get('title') or '[Interactive reply]'
    elif kind != 'text':
        text = '[' + kind + ' message]'
    return dict(provider_id=message_id, phone=phone, kind=kind, body=str(text)[:16000],
                media_id=str(media.get('id') or '')[:128], mime=str(media.get('mime_type') or '')[:120],
                filename=str(media.get('filename') or '')[:255], sha256=str(media.get('sha256') or '')[:128],
                reply_to=str((message.get('context') or {}).get('id') or '')[:255],
                created_at=utc_timestamp(message.get('timestamp')))


def get_conversation(cursor, phone, name='', local=False):
    cursor.execute("INSERT INTO wa_conversations(phone,display_name,is_local_test) VALUES(%s,%s,%s) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)", (phone, name[:255], int(local)))
    return cursor.lastrowid


def link_matching_students(cursor, conversation_id, phone):
    # Match complete normalized phone numbers, never student/parent names.
    config = settings(cursor)
    country = re.sub(r'\D', '', config.get('default_country_code') or '91')
    variants = [phone]
    if phone.startswith(country) and len(phone) == len(country) + 10:
        variants.append(phone[len(country):])
    placeholders = ','.join(['%s'] * len(variants))
    cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE COALESCE(Deactive,0)=0 AND REGEXP_REPLACE(COALESCE(MobileNumber,''),'[^0-9]','') IN (" + placeholders + ")", tuple(variants))
    ids = {str(row['Stud_ID']) for row in cursor.fetchall()}
    cursor.execute("SELECT DISTINCT m.stud_id FROM Parent_Details p JOIN Parent_Student_Map m ON m.parent_username=p.username JOIN studfulldetails s ON s.Stud_ID=m.stud_id WHERE COALESCE(s.Deactive,0)=0 AND (REGEXP_REPLACE(COALESCE(p.mobile1,''),'[^0-9]','') IN (" + placeholders + ") OR REGEXP_REPLACE(COALESCE(p.mobile2,''),'[^0-9]','') IN (" + placeholders + "))", tuple(variants + variants))
    ids.update(str(row['stud_id']) for row in cursor.fetchall())
    for stud_id in ids:
        cursor.execute('INSERT IGNORE INTO wa_conversation_students(conversation_id,stud_id) VALUES(%s,%s)', (conversation_id, stud_id))


def store_incoming(cursor, value, local=False):
    profiles = {str(item.get('wa_id')): str((item.get('profile') or {}).get('name') or '') for item in value.get('contacts', [])}
    count = 0
    for raw in value.get('messages', []):
        item = parse_incoming(raw)
        conversation_id = get_conversation(cursor, item['phone'], profiles.get(item['phone'], ''), local)
        cursor.execute("INSERT IGNORE INTO wa_inbox_messages(conversation_id,provider_message_id,direction,body,message_type,media_id,media_mime,media_filename,media_sha256,reply_to_id,status,created_at) VALUES(%s,%s,'inbound',%s,%s,%s,%s,%s,%s,%s,'received',%s)",
                       (conversation_id, item['provider_id'], item['body'], item['kind'], item['media_id'], item['mime'], item['filename'], item['sha256'], item['reply_to'], item['created_at']))
        if cursor.rowcount:
            count += 1
            cursor.execute('UPDATE wa_conversations SET last_message_at=GREATEST(COALESCE(last_message_at,%s),%s),last_inbound_at=GREATEST(COALESCE(last_inbound_at,%s),%s) WHERE id=%s', (item['created_at'], item['created_at'], item['created_at'], item['created_at'], conversation_id))
            link_matching_students(cursor, conversation_id, item['phone'])
    return count


def serialize_message(row):
    return {key: row.get(key) for key in ('id', 'provider_message_id', 'direction', 'body', 'message_type', 'media_mime', 'media_filename', 'reply_to_id', 'status', 'actor_username', 'error_message', 'created_at')} | {'has_attachment': bool(row.get('media_id') or row.get('has_media'))}


def sync_queue_history(cursor, conversation_id, phone):
    cursor.execute("SELECT * FROM mega_communication_queue WHERE REGEXP_REPLACE(COALESCE(mobile_number,''),'[^0-9]','') IN (%s,%s) AND status='sent' AND info_note LIKE 'Meta accepted: %%' ORDER BY id DESC LIMIT 100", (phone, phone[2:] if phone.startswith('91') and len(phone) == 12 else phone))
    for row in cursor.fetchall():
        provider_id = row['info_note'].removeprefix('Meta accepted: ').split(' | ')[0]
        cursor.execute('SELECT id FROM wa_inbox_messages WHERE provider_message_id=%s', (provider_id,))
        if cursor.fetchone():
            continue
        metadata = json.loads(row.get('attachment_json') or '{}')
        attachment = (metadata.get('attachments') or [{}])[0]
        content = None
        if attachment.get('data_url'):
            try:
                _, _, content = _media_file(attachment, {'allow_pdf': True, 'allow_image': True})
            except ValueError:
                pass
        kind = 'document' if attachment.get('mime_type') == 'application/pdf' else 'image' if content else 'text'
        cursor.execute("INSERT IGNORE INTO wa_inbox_messages(conversation_id,provider_message_id,direction,body,message_type,media_mime,media_filename,media_content,status,actor_username,created_at) VALUES(%s,%s,'outbound',%s,%s,%s,%s,%s,'accepted',%s,%s)", (conversation_id, provider_id, row['rendered_message'], kind, attachment.get('mime_type', ''), attachment.get('title', ''), content, row.get('created_by') or '', row.get('sent_at') or row['created_at']))
        cursor.execute('UPDATE wa_conversations SET last_message_at=GREATEST(COALESCE(last_message_at,%s),%s) WHERE id=%s',(row.get('sent_at') or row['created_at'],row.get('sent_at') or row['created_at'],conversation_id))
        if row.get('stud_id'):
            cursor.execute('INSERT IGNORE INTO wa_conversation_students(conversation_id,stud_id) VALUES(%s,%s)', (conversation_id, row['stud_id']))


@router.get('/conversations')
def conversations(q: str = Query('', max_length=150), unread_only: bool = False, stud_id: str = '', limit: int = Query(100, ge=1, le=100), user=Depends(inbox_user)):
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        sql = """SELECT c.*, (SELECT COUNT(*) FROM wa_inbox_messages m WHERE m.conversation_id=c.id AND m.direction='inbound' AND m.id>COALESCE(r.last_read_id,0)) AS unread_count,
        (SELECT body FROM wa_inbox_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_body
        FROM wa_conversations c LEFT JOIN wa_conversation_reads r ON r.conversation_id=c.id AND r.username=%s WHERE 1=1"""
        params = [user['username']]
        if stud_id:
            sql += ' AND EXISTS(SELECT 1 FROM wa_conversation_students l WHERE l.conversation_id=c.id AND l.stud_id=%s)'
            params.append(stud_id)
        if q:
            sql += " AND (c.phone LIKE %s OR c.display_name LIKE %s OR EXISTS(SELECT 1 FROM wa_inbox_messages m WHERE m.conversation_id=c.id AND m.body LIKE %s) OR EXISTS(SELECT 1 FROM wa_conversation_students l JOIN studfulldetails s ON s.Stud_ID=l.stud_id WHERE l.conversation_id=c.id AND (s.Stud_Name LIKE %s OR s.Stud_ID LIKE %s)))"
            params.extend(['%' + q + '%'] * 5)
        if unread_only:
            sql += ' HAVING unread_count>0'
        sql += ' ORDER BY c.last_message_at DESC,c.id DESC LIMIT %s'
        cursor.execute(sql, tuple(params + [limit]))
        rows = cursor.fetchall()
        for row in rows:
            cursor.execute('SELECT l.stud_id,s.Stud_Name AS name,s.Course AS course,s.Section AS section FROM wa_conversation_students l JOIN studfulldetails s ON s.Stud_ID=l.stud_id WHERE l.conversation_id=%s', (row['id'],))
            row['students'] = cursor.fetchall()
        cursor.execute("SELECT COUNT(*) AS count FROM wa_inbox_messages m LEFT JOIN wa_conversation_reads r ON r.conversation_id=m.conversation_id AND r.username=%s WHERE m.direction='inbound' AND m.id>COALESCE(r.last_read_id,0)",(user['username'],))
        total_unread=cursor.fetchone()['count']
        local = os.getenv('ERP_WHATSAPP_LOCAL_TEST_MODE') == 'true'
        return {'conversations': rows, 'total_unread':total_unread, 'limit': limit, 'local_test_mode': local and get_tenant_id().startswith('qa_'), 'live_incoming_configured': all(os.getenv('ERP_WHATSAPP_' + key) for key in ('APP_SECRET', 'VERIFY_TOKEN', 'PUBLIC_ORIGIN', 'TOKEN_KEY'))}
    finally:
        conn.close()


@router.get('/conversations/{conversation_id}/messages')
def messages(conversation_id: int, before_id: int = 0, limit: int = Query(50, ge=1, le=100), user=Depends(inbox_user)):
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT * FROM wa_conversations WHERE id=%s', (conversation_id,))
        conversation = cursor.fetchone()
        if not conversation:
            raise HTTPException(404, 'Conversation not found')
        sync_queue_history(cursor, conversation_id, conversation['phone'])
        conditions=''; params=[conversation_id]
        if before_id:
            cursor.execute('SELECT created_at FROM wa_inbox_messages WHERE id=%s AND conversation_id=%s',(before_id,conversation_id))
            before=cursor.fetchone()
            if not before: raise HTTPException(400,'Invalid message page cursor')
            conditions=' AND (created_at<%s OR (created_at=%s AND id<%s))';params.extend([before['created_at'],before['created_at'],before_id])
        cursor.execute('SELECT id,provider_message_id,direction,body,message_type,media_id,media_mime,media_filename,reply_to_id,status,actor_username,error_message,created_at,(media_content IS NOT NULL) AS has_media FROM wa_inbox_messages WHERE conversation_id=%s'+conditions+' ORDER BY created_at DESC,id DESC LIMIT %s',tuple(params+[limit+1]))
        rows = cursor.fetchall()
        has_more = len(rows) > limit
        rows = rows[:limit]
        cursor.execute('SELECT message_id,status FROM whatsapp_delivery_events WHERE BINARY message_id IN (SELECT BINARY provider_message_id FROM wa_inbox_messages WHERE conversation_id=%s) ORDER BY received_at', (conversation_id,))
        statuses = {row['message_id']: row['status'] for row in cursor.fetchall()}
        for row in rows:
            if row['provider_message_id'] in statuses:
                row['status'] = statuses[row['provider_message_id']]
        conn.commit()
        return {'conversation': conversation, 'messages': [serialize_message(row) for row in reversed(rows)], 'has_more': has_more, 'read_up_to_id': max((row['id'] for row in rows if row['direction'] == 'inbound'), default=0)}
    finally:
        conn.close()


class ReadPayload(BaseModel):
    through_id: int = Field(ge=0)


@router.post('/conversations/{conversation_id}/read')
def mark_read(conversation_id: int, payload: ReadPayload, user=Depends(inbox_user)):
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT COALESCE(MAX(id),0) AS last_id FROM wa_inbox_messages WHERE conversation_id=%s AND direction='inbound' AND id<=%s", (conversation_id, payload.through_id))
        last_id = cursor.fetchone()['last_id']
        cursor.execute('INSERT INTO wa_conversation_reads(conversation_id,username,last_read_id) VALUES(%s,%s,%s) ON DUPLICATE KEY UPDATE last_read_id=GREATEST(last_read_id,VALUES(last_read_id))', (conversation_id, user['username'], last_id))
        conn.commit()
        return {'read_through_id': last_id}
    finally:
        conn.close()


class ReplyPayload(BaseModel):
    message: str = Field('', max_length=4096)
    attachment: dict | None = None
    client_request_id: str = Field(min_length=16, max_length=64, pattern=r'^[A-Za-z0-9-]+$')
    reply_to_id: str = Field('', max_length=255)
    local_only: bool = False


@router.post('/conversations/{conversation_id}/reply')
def reply(conversation_id: int, payload: ReplyPayload, user=Depends(inbox_user)):
    if not payload.message.strip() and not payload.attachment:
        raise HTTPException(400, 'Write a reply or attach a file')
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT * FROM wa_conversations WHERE id=%s FOR UPDATE', (conversation_id,))
        conversation = cursor.fetchone()
        if not conversation:
            raise HTTPException(404, 'Conversation not found')
        cursor.execute('SELECT id,status,conversation_id FROM wa_inbox_messages WHERE client_request_id=%s', (payload.client_request_id,))
        previous = cursor.fetchone()
        if previous:
            if previous['conversation_id'] != conversation_id:
                raise HTTPException(409, 'This request key belongs to another conversation')
            return {'message_id': previous['id'], 'status': previous['status'], 'already_submitted': True}
        if not conversation['last_inbound_at'] or conversation['last_inbound_at'] < datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=24):
            raise HTTPException(409, 'The 24-hour reply window is closed. Use an approved template from the communication workspace.')
        if bool(conversation['is_local_test']) != payload.local_only:
            raise HTTPException(409, 'Local sample conversations require a local-only reply; live conversations cannot use test replies.')
        if payload.reply_to_id:
            cursor.execute('SELECT id FROM wa_inbox_messages WHERE conversation_id=%s AND provider_message_id=%s', (conversation_id, payload.reply_to_id))
            if not cursor.fetchone():
                raise HTTPException(400, 'The quoted message must belong to this conversation')
        metadata = json.dumps({'attachments': [payload.attachment]}) if payload.attachment else ''
        content, mime, filename = None, '', ''
        if payload.attachment:
            try:
                mime, filename, content = _media_file(payload.attachment, {'allow_pdf':True,'allow_image':True} if payload.local_only else settings(cursor))
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
        cursor.execute("INSERT INTO wa_inbox_messages(conversation_id,client_request_id,direction,body,message_type,media_mime,media_filename,media_content,status,actor_username,reply_to_id,created_at) VALUES(%s,%s,'outbound',%s,%s,%s,%s,%s,'sending',%s,%s,UTC_TIMESTAMP())", (conversation_id, payload.client_request_id, payload.message, 'document' if mime == 'application/pdf' else 'image' if content else 'text', mime, filename, content, user['username'], payload.reply_to_id))
        local_id = cursor.lastrowid
        # Persist the idempotency key before the network request. A crash must never trigger an automatic resend.
        conn.commit()
        try:
            if payload.local_only:
                provider_id,status,error=None,'local_only',''
            else:
                provider_id = send_whatsapp(cursor, {'mobile_number': conversation['phone'], 'rendered_message': payload.message, 'attachment_json': metadata, 'reply_to_id': payload.reply_to_id})
                status, error = 'accepted', ''
        except ValueError as exc:
            provider_id = None
            error = str(exc)[:500]
            status = 'uncertain' if 'check status' in error else 'failed'
        cursor.execute('UPDATE wa_inbox_messages SET provider_message_id=%s,status=%s,error_message=%s WHERE id=%s', (provider_id, status, error, local_id))
        cursor.execute('UPDATE wa_conversations SET last_message_at=UTC_TIMESTAMP() WHERE id=%s', (conversation_id,))
        conn.commit()
        return {'message_id': local_id, 'status': status, 'error_message': error}
    finally:
        conn.close()


def allowed_media_url(value):
    try:
        parsed = urlparse(value)
        host = (parsed.hostname or '').lower()
        return parsed.scheme == 'https' and not parsed.username and not parsed.password and parsed.port in (None, 443) and any(host == domain or host.endswith('.' + domain) for domain in ('facebook.com', 'fbsbx.com', 'fbcdn.net'))
    except (ValueError, TypeError):
        return False


class MediaRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed_media_url(newurl):
            raise HTTPException(502, 'Unrecognized WhatsApp media host')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


@router.get('/messages/{message_id}/attachment')
def attachment(message_id: int, user=Depends(inbox_user)):
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT * FROM wa_inbox_messages WHERE id=%s', (message_id,))
        row = cursor.fetchone()
        if not row or not (row['media_id'] or row['media_content']):
            raise HTTPException(404, 'Attachment not found')
        content = row['media_content']
        mime = row['media_mime']
        allowed = {'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'video/mp4', 'text/plain'}
        if mime not in allowed:
            raise HTTPException(415, 'This attachment format is not supported for download')
        if not content:
            config = settings(cursor)
            base = str(config.get('api_base_url') or '').rstrip('/')
            if not re.fullmatch(r'https://graph\.facebook\.com/v\d+\.\d+', base) or not row['media_id'].isdigit():
                raise HTTPException(409, 'WhatsApp media connection is unavailable')
            token = decrypt(config.get('access_token') or '')
            try:
                metadata = _provider_request(Request(base + '/' + row['media_id'], headers={'Authorization': 'Bearer ' + token}))
                if not allowed_media_url(metadata.get('url') or ''):
                    raise HTTPException(502, 'Unrecognized WhatsApp media host')
                if int(metadata.get('file_size') or 0) > MAX_MEDIA:
                    raise HTTPException(413, 'This attachment exceeds the 5 MB inbox download limit')
                with build_opener(MediaRedirects()).open(Request(metadata['url'], headers={'Authorization': 'Bearer ' + token}), timeout=30) as response:
                    content = response.read(MAX_MEDIA + 1)
                if len(content) > MAX_MEDIA:
                    raise HTTPException(413, 'This attachment exceeds the 5 MB inbox download limit')
                expected = row['media_sha256']
                if expected and hashlib.sha256(content).hexdigest() != expected.lower() and base64.b64encode(hashlib.sha256(content).digest()).decode() != expected:
                    raise HTTPException(502, 'Attachment checksum validation failed')
            except ValueError as exc:
                raise HTTPException(502, str(exc)) from exc
            except OSError:
                raise HTTPException(502, 'Unable to download WhatsApp attachment') from None
            cursor.execute('UPDATE wa_inbox_messages SET media_content=%s WHERE id=%s', (content, message_id))
            conn.commit()
        filename = re.sub(r'[^A-Za-z0-9._ -]', '_', row['media_filename'] or ('attachment.pdf' if mime == 'application/pdf' else 'attachment'))
        return Response(content, media_type=mime, headers={'Content-Disposition': 'attachment; filename="' + filename[:120] + '"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})
    finally:
        conn.close()


class LinkPayload(BaseModel):
    stud_ids: list[str] = Field(max_length=20)


@router.post('/conversations/{conversation_id}/students')
def link_students(conversation_id: int, payload: LinkPayload, user=Depends(inbox_user)):
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT id FROM wa_conversations WHERE id=%s', (conversation_id,))
        if not cursor.fetchone():
            raise HTTPException(404, 'Conversation not found')
        for stud_id in set(payload.stud_ids):
            cursor.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s AND COALESCE(Deactive,0)=0', (stud_id,))
            if not cursor.fetchone():
                raise HTTPException(400, 'Select an active student in this school')
            cursor.execute('INSERT IGNORE INTO wa_conversation_students(conversation_id,stud_id) VALUES(%s,%s)', (conversation_id, stud_id))
        conn.commit()
        return {'linked': True}
    finally:
        conn.close()


@router.post('/local-test')
def local_sample(stud_id: str = '', user=Depends(inbox_user)):
    if user.get('role') != 'admin' or os.getenv('ERP_WHATSAPP_LOCAL_TEST_MODE') != 'true' or not get_tenant_id().startswith('qa_'):
        raise HTTPException(403, 'Local samples are available only in synthetic QA schools')
    conn = connection()
    try:
        cursor = conn.cursor(dictionary=True)
        sample_id = 'local-sample-' + datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S%f')
        store_incoming(cursor, {'contacts': [{'wa_id': '99999999999', 'profile': {'name': 'Local test parent'}}], 'messages': [{'id': sample_id, 'from': '99999999999', 'timestamp': str(int(datetime.now(timezone.utc).timestamp())), 'type': 'text', 'text': {'body': 'LOCAL SAMPLE: Could you share my child’s progress report? This message was generated locally, not received from WhatsApp.'}}]}, local=True)
        sample_doc=Path(__file__).resolve().parents[1]/'output/pdf/whatsapp-test-progress-report.pdf'
        if sample_doc.exists() and sample_doc.stat().st_size<=MAX_MEDIA:
            cursor.execute('SELECT id FROM wa_conversations WHERE phone=%s',('99999999999',))
            cid=cursor.fetchone()['id']
            cursor.execute("INSERT INTO wa_inbox_messages(conversation_id,provider_message_id,direction,body,message_type,media_mime,media_filename,media_content,status,created_at) VALUES(%s,%s,'inbound','LOCAL SAMPLE: attached test progress report','document','application/pdf','local-test-progress-report.pdf',%s,'received',UTC_TIMESTAMP())",(cid,sample_id+'-file',sample_doc.read_bytes()))
        if stud_id:
            cursor.execute('SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s AND COALESCE(Deactive,0)=0', (stud_id,))
            if not cursor.fetchone(): raise HTTPException(400, 'Select an active student')
            cursor.execute('SELECT id FROM wa_conversations WHERE phone=%s', ('99999999999',))
            conversation_id=cursor.fetchone()['id']
            cursor.execute('INSERT IGNORE INTO wa_conversation_students(conversation_id,stud_id) VALUES(%s,%s)',(conversation_id,stud_id))
        conn.commit()
        return {'created': True, 'local_sample': True}
    finally:
        conn.close()


@router.get('/students')
def find_students(q: str = Query('',max_length=100),user=Depends(inbox_user)):
    conn=connection()
    try:
        cursor=conn.cursor(dictionary=True)
        term='%'+q+'%'
        cursor.execute('SELECT Stud_ID AS stud_id,Stud_Name AS name,Course AS course,Section AS section FROM studfulldetails WHERE COALESCE(Deactive,0)=0 AND (Stud_Name LIKE %s OR Stud_ID LIKE %s) ORDER BY Stud_Name LIMIT 50',(term,term))
        return {'students':cursor.fetchall()}
    finally:conn.close()


@router.delete('/conversations/{conversation_id}/students/{stud_id}')
def unlink_student(conversation_id:int,stud_id:str,user=Depends(inbox_user)):
    conn=connection()
    try:
        cursor=conn.cursor();cursor.execute('DELETE FROM wa_conversation_students WHERE conversation_id=%s AND stud_id=%s',(conversation_id,stud_id));conn.commit()
        return {'unlinked':True}
    finally:conn.close()
