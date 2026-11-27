"""Shared admissions rules. All writes use the caller's tenant transaction."""
import re
import hashlib

from fastapi import HTTPException

STAGES = {'new', 'contacted', 'visit_scheduled', 'visit_done', 'application_started', 'closing'}
DOCUMENTS = {'Birth Certificate', 'Transfer Certificate', 'Aadhaar / ID Proof', 'Photos', 'Previous Marks Memo'}


def lock_enquiry_identity(conn, payload):
    identity = f'{conn.database}:{payload.student_name.strip().casefold()}:{payload.academic_year.strip()}'
    key = 'enquiry:' + hashlib.sha256(identity.encode()).hexdigest()[:55]
    cursor = conn.cursor()
    cursor.execute('SELECT GET_LOCK(%s, 5)', (key,))
    acquired = cursor.fetchone()[0]
    cursor.close()
    if acquired != 1:
        raise HTTPException(409, 'This enquiry is being saved. Please retry')
    return key


def unlock_enquiry_identity(conn, key):
    if key:
        cursor = conn.cursor()
        cursor.execute('SELECT RELEASE_LOCK(%s)', (key,))
        cursor.fetchone()
        cursor.close()


def phone(value):
    return re.sub(r'\D', '', value or '')[-10:]


def lock_lead(conn, lead_id, *, active=False):
    cursor = conn.cursor(dictionary=True)
    cursor.execute('SELECT * FROM admissions_pipeline_leads WHERE id=%s FOR UPDATE', (lead_id,))
    lead = cursor.fetchone()
    cursor.close()
    if not lead:
        raise HTTPException(404, 'Lead not found')
    if active and (lead.get('archived') or lead['status'] != 'open'):
        raise HTTPException(409, 'Only open, active leads can be changed through this action')
    return lead


def validate_lead(payload, existing=None):
    if not payload.student_name.strip():
        raise HTTPException(400, 'Student name is required')
    if payload.stage not in STAGES or payload.priority not in {'hot', 'warm', 'cold', 'high', 'medium', 'low'}:
        raise HTTPException(400, 'Invalid lead stage or priority')
    if payload.status != (existing['status'] if existing else 'open'):
        raise HTTPException(400, 'Use the closing, archive or restore actions to change lead status')
    if existing and existing['status'] in {'won', 'lost'} and payload.stage != existing['stage']:
        raise HTTPException(400, 'A closed lead must keep its closing stage')
    for value in (payload.primary_phone, payload.alternate_phone):
        digits = re.sub(r'\D', '', value)
        if value and (not re.fullmatch(r'[+\d() .-]+', value) or
                      not (len(digits) == 10 or (len(digits) == 12 and digits.startswith('91')))):
            raise HTTPException(400, 'Enter a valid 10 digit phone number, optionally prefixed with 91')


def check_duplicate(conn, payload, exclude_id=0):
    """A shared parent phone is allowed for different children or academic years."""
    phones = {phone(payload.primary_phone), phone(payload.alternate_phone)} - {''}
    if not phones:
        return
    cursor = conn.cursor(dictionary=True)
    cursor.execute('''SELECT id, primary_phone, alternate_phone FROM admissions_pipeline_leads
        WHERE LOWER(TRIM(student_name))=LOWER(%s) AND COALESCE(academic_year, '')=%s AND id<>%s''',
        (payload.student_name.strip(), payload.academic_year.strip(), exclude_id))
    rows = cursor.fetchall()
    cursor.close()
    if any(phones & {phone(row['primary_phone']), phone(row['alternate_phone'])} for row in rows):
        raise HTTPException(409, 'An enquiry already exists for this student, phone and academic year (including archived leads)')


def validate_followup(payload):
    if not payload.follow_up_date or not payload.outcome:
        raise HTTPException(400, 'Follow-up date and outcome are required')
    if payload.interaction_mode not in {'Call', 'WhatsApp', 'SMS', 'Visit', 'Email', 'Meeting'}:
        raise HTTPException(400, 'Invalid interaction mode')
    if payload.outcome not in {'Interested', 'No Response', 'Visit Fixed', 'Not Interested', 'Call Back'}:
        raise HTTPException(400, 'Invalid follow-up outcome')
    if payload.next_stage and payload.next_stage not in STAGES:
        raise HTTPException(400, 'Invalid next stage')
    if payload.outcome != 'Not Interested' and not payload.next_follow_up_date:
        raise HTTPException(400, 'Next follow-up date is required for this outcome')
    if payload.next_follow_up_date and payload.next_follow_up_date < payload.follow_up_date:
        raise HTTPException(400, 'Next follow-up cannot be before the interaction date')


def sync_latest_followup(conn, lead_id, changed_id):
    """History edits never replace a newer interaction's plan."""
    cursor = conn.cursor(dictionary=True)
    cursor.execute('SELECT id, next_stage, next_follow_up_date FROM admissions_pipeline_followups WHERE lead_id=%s ORDER BY id DESC FOR UPDATE', (lead_id,))
    rows = cursor.fetchall()
    cursor.close()
    if rows and rows[0]['id'] > changed_id:
        return
    cursor = conn.cursor()
    stage = next((row['next_stage'] for row in rows if row['next_stage']), None)
    cursor.execute('''UPDATE admissions_pipeline_leads
        SET stage=COALESCE(%s, followup_base_stage, 'new'), follow_up_date=%s WHERE id=%s''',
        (stage, rows[0]['next_follow_up_date'] if rows else None, lead_id))
    if not rows:
        cursor.execute('UPDATE admissions_pipeline_leads SET follow_up_date=followup_base_date WHERE id=%s', (lead_id,))
    cursor.close()


def validate_closing(payload):
    if payload.close_status not in {'won', 'lost'}:
        raise HTTPException(400, 'Close status must be won or lost')
    if payload.close_status == 'won':
        if not payload.admission_number.strip():
            raise HTTPException(400, 'Admission number is required to close as won')
        if len(payload.admission_number.strip()) > 45:
            raise HTTPException(400, 'Admission number must be at most 45 characters')
        if len(set(payload.document_checklist) & DOCUMENTS) < 3 or set(payload.document_checklist) - DOCUMENTS:
            raise HTTPException(400, 'Select at least three valid admission documents')
    elif not payload.lost_reason.strip():
        raise HTTPException(400, 'Lost reason is required')
    if payload.converted_student_id:
        raise HTTPException(400, 'Student links are set only by student conversion')
