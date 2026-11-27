"""Specific, audited corrections that preserve a marksheet's locked state."""
import json
from typing import Any
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field
from AuthRouter import require_roles
import marks_workspace as mw


class CorrectionRequest(BaseModel):
    course: str
    section: str
    academic_year: str
    exam: str
    marks_id: int
    paper_index: int = Field(ge=1, le=12)
    value: Any = None
    reason: str = Field(min_length=5, max_length=1000)
    version: str


class CorrectionDecision(BaseModel):
    action: str
    reason: str = Field(min_length=5, max_length=1000)


def ensure_corrections(conn):
    mw.ensure_workspace(conn)
    cursor = conn.cursor()
    try:
        cursor.execute('''CREATE TABLE IF NOT EXISTS marks_correction_requests (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, scope CHAR(64) NOT NULL,
            marks_id BIGINT NOT NULL, paper_index INT NOT NULL, student VARCHAR(255) NOT NULL,
            subject VARCHAR(255) NOT NULL, old_json TEXT, new_json TEXT, version CHAR(64) NOT NULL,
            reason TEXT NOT NULL, requested_by VARCHAR(100) NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'pending', decision_reason TEXT,
            decided_by VARCHAR(100), decided_at TIMESTAMP NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX correction_scope (scope, id)
        ) ENGINE=InnoDB''')
        cursor.execute("SHOW TABLES LIKE 'marks_correction_requests'")
        if not cursor.fetchone():
            raise HTTPException(503, 'Run the school database repair to enable correction requests.')
        conn.commit()
    finally:
        cursor.close()


def correction_value(value, maximum, previous):
    normalized = mw.normalize_value(value, maximum)
    if normalized == previous:
        raise HTTPException(422, 'The proposed mark is the same as the current mark.')
    return normalized


def register_correction_routes(router, get_marks_list, connection):
    access = require_roles('admin', 'examsmanager')

    @router.get('/marks/corrections')
    def list_corrections(course: str, section: str, academic_year: str, exam: str,
                         user: dict = Depends(access)):
        conn = connection()
        try:
            ensure_corrections(conn)
            cursor = conn.cursor(dictionary=True)
            scope = mw.scope_key(course, section, academic_year, exam)
            cursor.execute('SELECT * FROM marks_correction_requests WHERE scope=%s ORDER BY id DESC LIMIT 200', (scope,))
            rows = cursor.fetchall()
            for row in rows:
                row['old_value'] = json.loads(row.pop('old_json'))
                row['new_value'] = json.loads(row.pop('new_json'))
                row.pop('version', None)
            return {'requests': rows}
        finally:
            conn.close()

    @router.post('/marks/corrections')
    def request_correction(payload: CorrectionRequest, user: dict = Depends(access)):
        if len(payload.reason.strip()) < 5:
            raise HTTPException(422, 'Give a meaningful correction reason.')
        data = get_marks_list(payload.course, payload.section, payload.exam, payload.academic_year, user)
        row = next((row for row in data['marks'] if row['id'] == payload.marks_id), None)
        paper = next((paper for paper in data['papers'][:data['total_papers']] if paper['index'] == payload.paper_index), None)
        if not row or not paper:
            raise HTTPException(404, 'Student or subject is not in the selected marksheet.')
        field = f'mark{payload.paper_index}'
        value = correction_value(payload.value, paper['max'], row.get(field))
        conn = connection()
        try:
            ensure_corrections(conn)
            cursor = conn.cursor(dictionary=True)
            scope = mw.scope_key(payload.course, payload.section, payload.academic_year, payload.exam)
            workflow = mw.lock_scope(cursor, scope)
            if workflow['status'] != 'locked':
                raise HTTPException(409, 'Correction requests are only available for locked marksheets.')
            if row['version'] != payload.version or int(workflow['revision']) != int(data['workflow']['revision']):
                raise HTTPException(409, 'Marks changed. Reload before requesting a correction.')
            cursor.execute("SELECT id FROM marks_correction_requests WHERE scope=%s AND marks_id=%s AND paper_index=%s AND status='pending'", (scope, row['id'], payload.paper_index))
            if cursor.fetchone():
                raise HTTPException(409, 'A pending request already exists for this student and subject.')
            cursor.execute('''INSERT INTO marks_correction_requests
                (scope,marks_id,paper_index,student,subject,old_json,new_json,version,reason,requested_by)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
                (scope,row['id'],payload.paper_index,row['name'],paper['name'],json.dumps(row.get(field)),json.dumps(value),row['version'],payload.reason.strip(),str(user.get('username') or 'Staff')[:100]))
            request_id = cursor.lastrowid
            mw.audit(cursor, scope, row['id'], user, 'correction_request', {}, {'request_id': request_id, 'reason': payload.reason.strip(), field: value})
            conn.commit()
            return {'id': request_id, 'status': 'pending'}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    @router.post('/marks/corrections/{request_id}/decision')
    def decide_correction(request_id: int, payload: CorrectionDecision,
                          user: dict = Depends(require_roles('admin'))):
        if str(user.get('role') or '').lower() != 'admin':
            raise HTTPException(403, 'Only an administrator can decide correction requests.')
        if payload.action not in ('approve', 'reject') or len(payload.reason.strip()) < 5:
            raise HTTPException(422, 'Choose approve or reject and provide a decision reason.')
        conn = connection()
        try:
            ensure_corrections(conn)
            cursor = conn.cursor(dictionary=True)
            # Scope first, matching save/workflow lock order; recheck request under its row lock.
            cursor.execute('SELECT scope FROM marks_correction_requests WHERE id=%s', (request_id,))
            scope_row = cursor.fetchone()
            if not scope_row:
                raise HTTPException(404, 'Correction request not found.')
            workflow = mw.lock_scope(cursor, scope_row['scope'])
            cursor.execute('SELECT * FROM marks_correction_requests WHERE id=%s FOR UPDATE', (request_id,))
            request = cursor.fetchone()
            if request['status'] != 'pending':
                raise HTTPException(409, 'This request has already been decided.')
            before = after = {}
            if payload.action == 'approve':
                if workflow['status'] != 'locked':
                    raise HTTPException(409, 'The marksheet must still be locked before applying a correction.')
                cursor.execute('SELECT * FROM Exams_Marks WHERE ID=%s FOR UPDATE', (request['marks_id'],))
                row = cursor.fetchone()
                if not row or mw.row_scope(row) != request['scope'] or row.get('Stud_Name') != request['student']:
                    raise HTTPException(409, 'The marks row was removed or moved. Submit a fresh request.')
                cursor.execute('SELECT * FROM Exams_Absents WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Stud_ID=%s AND Exam=%s FOR UPDATE',
                               (row['Course'],row['Section'],row['AcademicYear'],row['Stud_ID'],row['Exam']))
                absent = cursor.fetchone()
                if not absent:
                    raise HTTPException(409, 'Attendance metadata is missing. Reload the marksheet.')
                before = mw.read_values(cursor,row,absent,locked=True)
                if mw.version_token(row,absent,before) != request['version']:
                    raise HTTPException(409, 'Marks changed after this request. Reject it and create a fresh request.')
                index = int(request['paper_index'])
                cursor.execute('SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s', (row['Course'],row['AcademicYear'],row['Exam']))
                config = cursor.fetchone() or {}
                if str(config.get(f'Paper{index}') or '').strip() != request['subject']:
                    raise HTTPException(409, 'Subject setup changed. Submit a fresh request.')
                value = correction_value(json.loads(request['new_json']),float(config.get(f'MaxMark{index}') or 100),before.get(f'mark{index}'))
                after = {**before,f'mark{index}':value}
                cursor.execute(f'UPDATE Exams_Marks SET `Paper-{index}`=%s WHERE ID=%s', (value if isinstance(value,(int,float)) else 0,row['ID']))
                cursor.execute(f'UPDATE Exams_Absents SET `Paper-{index}`=%s WHERE ID=%s', (int(value == 'AB'),absent['ID']))
                cursor.execute('INSERT INTO marks_entry_state (marks_id,values_json) VALUES (%s,%s) ON DUPLICATE KEY UPDATE values_json=VALUES(values_json)', (row['ID'],json.dumps(after)))
                cursor.execute('UPDATE marks_workspace SET revision=revision+1,updated_by=%s WHERE scope=%s', (str(user.get('username') or 'Staff')[:100],request['scope']))
            status = 'approved' if payload.action == 'approve' else 'rejected'
            cursor.execute('UPDATE marks_correction_requests SET status=%s,decision_reason=%s,decided_by=%s,decided_at=CURRENT_TIMESTAMP WHERE id=%s', (status,payload.reason.strip(),str(user.get('username') or 'Staff')[:100],request_id))
            mw.audit(cursor,request['scope'],request['marks_id'],user,'correction_'+status,before,{**after,'request_id':request_id,'reason':payload.reason.strip()})
            conn.commit()
            return {'status':status}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
