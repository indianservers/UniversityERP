"""Class-scoped analytics and audited attendance interventions.

No request-time schema changes. Provision explicitly with admin setup or maintenance CLI.
Corrections use the existing register save in the same transaction as review and history.
"""
import calendar
import json
import re
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator, model_validator

import database
from AuthRouter import require_roles
from attendance_intelligence_domain import PERIODS, canonical, coverage, fingerprint, period_list, strict_snapshot

router = APIRouter(prefix='/intelligence', tags=['Attendance Intelligence'])
staff = require_roles('faculty')
admin = require_roles('admin')


def validate_year(value):
    if not re.fullmatch(r'\d{4}[-/]\d{2}(?:\d{2})?', value or '') or not 1900 <= int(value[:4]) <= 9998:
        raise HTTPException(422, 'Use a configured academic year such as 2026-27')


class Scope(BaseModel):
    academic_year: str = Field(min_length=1, max_length=45)
    course: str = Field(min_length=1, max_length=45)
    section: str = Field(default='', max_length=45)

    @model_validator(mode='after')
    def valid_scope(self):
        if not re.fullmatch(r'\d{4}[-/]\d{2}(?:\d{2})?', self.academic_year) or not 1900 <= int(self.academic_year[:4]) <= 9998:
            raise ValueError('Use an academic year such as 2026-27')
        if hasattr(self, 'on_date'):
            start = int(self.academic_year[:4])
            if not date(start, 6, 1) <= self.on_date <= date(start + 1, 5, 31):
                raise ValueError('Date is outside the selected academic session (June–May)')
        return self


class Settings(BaseModel):
    regular: float = Field(default=95, ge=0, le=100)
    watch: float = Field(default=90, ge=0, le=100)
    critical: float = Field(default=75, ge=0, le=100)
    version: int = Field(ge=1)

    @model_validator(mode='after')
    def ordered(self):
        if not self.regular > self.watch > self.critical:
            raise ValueError('Require Regular > Watchlist > Critical')
        return self


class Grant(Scope):
    username: str = Field(min_length=1, max_length=50)
    enabled: bool = True


class Followup(Scope):
    student_id: str = Field(min_length=1, max_length=45)
    status: Literal['pending', 'monitoring', 'counselling', 'completed'] = 'pending'
    note: str = Field(min_length=3, max_length=4000)
    assigned_to: str = Field(default='', max_length=50)
    due_date: date | None = None

    @field_validator('note')
    @classmethod
    def meaningful_note(cls, value):
        if len(value.strip()) < 3:
            raise ValueError('A meaningful note of at least 3 characters is required')
        return value.strip()


class Correction(Scope):
    student_id: str = Field(min_length=1, max_length=45)
    on_date: date
    absent_periods: list[Literal['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']]
    reason: str = Field(min_length=3, max_length=4000)


class Review(BaseModel):
    decision: Literal['approved', 'rejected']
    note: str = Field(min_length=3, max_length=4000)

    @field_validator('note')
    @classmethod
    def meaningful_note(cls, value):
        if len(value.strip()) < 3:
            raise ValueError('A meaningful review note is required')
        return value.strip()


class CalendarDay(Scope):
    on_date: date
    periods: list[Literal['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']]
    reason: str = Field(min_length=3, max_length=500)

    @field_validator('reason')
    @classmethod
    def meaningful_reason(cls, value):
        if len(value.strip()) < 3:
            raise ValueError('A meaningful timetable/calendar reason is required')
        return value.strip()


def provision(conn):
    """Explicit maintenance only; MySQL DDL cannot be rolled back."""
    if database.is_production_safe_mode():
        raise HTTPException(409, 'Provision attendance workflows through company schema maintenance.')
    cursor = conn.cursor()
    try:
        source = Path(__file__).with_name('attendance_intelligence_schema.sql').read_text(encoding='utf-8')
        source = '\n'.join(line for line in source.splitlines() if not line.lstrip().startswith('--'))
        for statement in source.split(';'):
            if statement.strip():
                cursor.execute(statement)
        from AuthRouter import ensure_user_page_access_table
        ensure_user_page_access_table(cursor)
        cursor.execute('INSERT IGNORE INTO attendance_intelligence_settings(id) VALUES(1)')
        conn.commit()
        # Use the existing migration for legacy academic-year columns, before any workflow transaction.
        from StudentAttendanceRouter import ensure_daily_attendance_academic_year_columns
        columns = ensure_daily_attendance_academic_year_columns(conn)
        if not all(columns.values()):
            raise HTTPException(409, 'Workflow tables exist, but attendance academic-year columns could not be provisioned. Complete schema maintenance before correcting attendance.')
        # Reuse equivalent indexes; never add duplicate prefix indexes to large registers.
        for table, name, fields in [
            ('stud_attendance_course', 'idx_ai_course_scope', ('AcademicYear', 'Course', 'Section', 'On_Date')),
            ('stud_attendance_abscents', 'idx_ai_absence_date', ('AcademicYear', 'On_Date', 'Stud_Id')),
        ]:
            cursor.execute(f'SHOW INDEX FROM {table}')
            indexes = {}
            for row in cursor.fetchall():
                key, sequence, field = (row['Key_name'], row['Seq_in_index'], row['Column_name']) if isinstance(row, dict) else (row[2], row[3], row[4])
                indexes.setdefault(key, {})[sequence] = field
            existing = [tuple(value[i] for i in sorted(value)) for value in indexes.values()]
            if not any(value[:len(fields)] == fields for value in existing):
                cursor.execute(f"ALTER TABLE {table} ADD INDEX {name} ({','.join('`'+field+'`' for field in fields)})")
        conn.commit()
    finally:
        cursor.close()


def ready(cursor):
    cursor.execute("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('attendance_intelligence_settings','attendance_intelligence_scopes','attendance_intelligence_followups','attendance_intelligence_corrections','attendance_intelligence_events','attendance_intelligence_calendar')")
    if int(cursor.fetchone()['n']) != 6:
        return False
    cursor.execute('SELECT id FROM attendance_intelligence_settings WHERE id=1')
    return cursor.fetchone() is not None


@contextmanager
def connection(require_ready=True):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, 'Attendance database unavailable')
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        if require_ready and not ready(cursor):
            raise HTTPException(409, 'Attendance workflows need administrator setup or company schema maintenance.')
        yield conn, cursor
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        if cursor:
            cursor.close()
        conn.close()


def scopes(cursor, user, year):
    if user.get('role') == 'admin':
        return None
    cursor.execute('SELECT course,section FROM attendance_intelligence_scopes WHERE username=%s AND academic_year=%s', (user['username'], year))
    return {(r['course'], r['section']) for r in cursor.fetchall()}


def authorize(cursor, user, year, course, section):
    allowed = scopes(cursor, user, year)
    if allowed is not None and (course, section) not in allowed:
        raise HTTPException(403, 'Attendance class is outside your assigned scope')


def student_scope(cursor, user, payload):
    authorize(cursor, user, payload.academic_year, payload.course, payload.section)
    cursor.execute('SELECT Stud_ID,Stud_Name,Course,Section FROM studfulldetails WHERE Stud_ID=%s', (payload.student_id,))
    row = cursor.fetchone()
    if not row or (row['Course'], row['Section'] or '') != (payload.course, payload.section):
        raise HTTPException(404, 'Student does not belong to this class and section')
    return row


def event(cursor, user, year, action, reason, course='', section='', student='', day=None, before=None, after=None, reference=None):
    cursor.execute('''INSERT INTO attendance_intelligence_events
        (academic_year,course,section,student_id,action,actor,on_date,before_json,after_json,reason,reference_id)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
        (year, course, section, student, action, user['username'], day,
         canonical(before) if before is not None else None, canonical(after) if after is not None else None, reason, reference))


def write_lock(cursor):
    cursor.execute('SELECT id FROM attendance_intelligence_settings WHERE id=1 FOR UPDATE')
    cursor.fetchall()


def scope_where(cursor, user, year, course='', section='', alias=''):
    prefix = alias + '.' if alias else ''
    clauses, params = [prefix + 'academic_year=%s'], [year]
    allowed = scopes(cursor, user, year)
    if allowed is not None:
        if not allowed:
            clauses.append('1=0')
        else:
            clauses.append('(' + ' OR '.join(f'({prefix}course=%s AND {prefix}section=%s)' for _ in allowed) + ')')
            for c, s in sorted(allowed):
                params.extend([c, s])
    if course:
        clauses.append(prefix + 'course=%s'); params.append(course)
    if section:
        clauses.append(prefix + 'section=%s'); params.append(section)
    return ' AND '.join(clauses), params


def rows_in_scope(cursor, user, table, year, course='', section='', date_from=None, date_to=None, date_column=None):
    # table and date_column are internal constants, never request-supplied SQL identifiers.
    clause, params = scope_where(cursor, user, year, course, section)
    if date_from and date_column:
        clause += f' AND {date_column}>=%s'; params.append(date_from)
    if date_to and date_column:
        clause += f' AND {date_column}<=%s'; params.append(date_to)
    cursor.execute(f'SELECT * FROM {table} WHERE {clause}', tuple(params))
    return cursor.fetchall()


@router.post('/setup')
def setup(user: dict = Depends(admin)):
    with connection(False) as (conn, _):
        provision(conn)
    return {'status': 'success'}


@router.get('/meta')
def meta(academic_year: str = '', user: dict = Depends(staff)):
    from StudentAttendanceRouter import get_attendance_meta
    result = get_attendance_meta(user=user)
    year = academic_year or result['academic_year']
    if year:
        validate_year(year)
    result['academic_year'] = year
    with connection(False) as (_, cursor):
        available = ready(cursor)
        allowed = scopes(cursor, user, year) if available else (None if user['role'] == 'admin' else set())
        if allowed is not None:
            result['courses'] = sorted({c for c, _ in allowed})
            result['sections'] = {c: sorted({s for cc, s in allowed if cc == c}) for c in result['courses']}
        settings = {'regular': 95, 'watch': 90, 'critical': 75, 'version': 1}
        if available:
            cursor.execute('SELECT regular,watch,critical,version FROM attendance_intelligence_settings WHERE id=1')
            settings = cursor.fetchone() or settings
    return {**result, 'workflow_ready': available, 'can_administer': user['role'] == 'admin', 'thresholds': settings}


@router.put('/settings')
def save_settings(payload: Settings, user: dict = Depends(admin)):
    with connection() as (_, cursor):
        cursor.execute('SELECT * FROM attendance_intelligence_settings WHERE id=1 FOR UPDATE')
        before = cursor.fetchone()
        if not before or before['version'] != payload.version:
            raise HTTPException(409, 'Risk settings changed; refresh before saving')
        cursor.execute('UPDATE attendance_intelligence_settings SET regular=%s,watch=%s,critical=%s,version=version+1,updated_by=%s,updated_at=NOW() WHERE id=1',
                       (payload.regular, payload.watch, payload.critical, user['username']))
        event(cursor, user, '', 'settings_changed', 'Administrator updated institution risk thresholds', before=before, after=payload.model_dump())
    return {**payload.model_dump(), 'version': payload.version + 1}


@router.get('/scopes')
def list_scopes(academic_year: str, user: dict = Depends(admin)):
    with connection() as (_, cursor):
        cursor.execute('SELECT * FROM attendance_intelligence_scopes WHERE academic_year=%s ORDER BY username,course,section', (academic_year,))
        return {'data': cursor.fetchall()}


@router.put('/scopes')
def grant(payload: Grant, user: dict = Depends(admin)):
    with connection() as (_, cursor):
        cursor.execute('SELECT role FROM erp_users WHERE username=%s', (payload.username,))
        account = cursor.fetchone()
        if not account or account['role'] not in ('faculty', 'admin'):
            raise HTTPException(400, 'Select an existing faculty account')
        if payload.enabled:
            cursor.execute('INSERT IGNORE INTO attendance_intelligence_scopes(username,academic_year,course,section) VALUES(%s,%s,%s,%s)',
                           (payload.username, payload.academic_year, payload.course, payload.section))
            # A class grant also exposes this dashboard through the existing page-access system.
            cursor.execute('INSERT IGNORE INTO ERP_User_Page_Access(username,page) VALUES(%s,%s)',
                           (payload.username, 'AttendanceIntelligence.html'))
        else:
            cursor.execute('DELETE FROM attendance_intelligence_scopes WHERE username=%s AND academic_year=%s AND course=%s AND section=%s',
                           (payload.username, payload.academic_year, payload.course, payload.section))
        event(cursor, user, payload.academic_year, 'scope_granted' if payload.enabled else 'scope_revoked',
              'Attendance analytics class access updated', payload.course, payload.section, after=payload.model_dump())
    return {'status': 'success'}


@router.post('/followups')
def add_followup(payload: Followup, user: dict = Depends(staff)):
    with connection() as (_, cursor):
        student_scope(cursor, user, payload)
        if payload.assigned_to:
            cursor.execute('SELECT role FROM erp_users WHERE username=%s', (payload.assigned_to,))
            account = cursor.fetchone()
            if not account or account['role'] not in ('faculty', 'admin'):
                raise HTTPException(400, 'Assignee must be an existing faculty or admin account')
            authorize(cursor, {'username': payload.assigned_to, 'role': account['role']}, payload.academic_year, payload.course, payload.section)
        cursor.execute('''INSERT INTO attendance_intelligence_followups
            (student_id,academic_year,course,section,status,note,assigned_to,due_date,actor)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
            (payload.student_id, payload.academic_year, payload.course, payload.section, payload.status,
             payload.note.strip(), payload.assigned_to, payload.due_date, user['username']))
        record_id = cursor.lastrowid
        event(cursor, user, payload.academic_year, 'followup_added', payload.note.strip(), payload.course, payload.section,
              payload.student_id, after=payload.model_dump(), reference=record_id)
    return {'status': 'success', 'id': record_id}


@router.get('/followups')
def followups(academic_year: str, course: str = '', section: str = '', student_id: str = '', before_id: int | None = None, limit: int = 100, user: dict = Depends(staff)):
    if not 1 <= limit <= 200 or (before_id is not None and before_id < 1):
        raise HTTPException(422, 'Invalid follow-up pagination')
    with connection() as (_, cursor):
        clause, params = scope_where(cursor, user, academic_year, course, section)
        if student_id:
            clause += ' AND student_id=%s'; params.append(student_id)
        if before_id is not None:
            clause += ' AND id<%s'; params.append(before_id)
        cursor.execute(f'SELECT * FROM attendance_intelligence_followups WHERE {clause} ORDER BY id DESC LIMIT %s', tuple(params + [limit + 1]))
        rows = cursor.fetchall()
        return {'data': rows[:limit], 'next_before_id': rows[limit - 1]['id'] if len(rows) > limit else None}


@router.put('/calendar')
def save_calendar(payload: CalendarDay, user: dict = Depends(admin)):
    with connection() as (_, cursor):
        cursor.execute('SELECT * FROM attendance_intelligence_calendar WHERE academic_year=%s AND course=%s AND section=%s AND on_date=%s FOR UPDATE',
                       (payload.academic_year, payload.course, payload.section, payload.on_date))
        before = cursor.fetchone()
        cursor.execute('''INSERT INTO attendance_intelligence_calendar
            (academic_year,course,section,on_date,periods_json,reason,updated_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE
            periods_json=VALUES(periods_json),reason=VALUES(reason),updated_by=VALUES(updated_by),updated_at=NOW(6)''',
            (payload.academic_year, payload.course, payload.section, payload.on_date,
             canonical(period_list(payload.periods)), payload.reason.strip(), user['username']))
        event(cursor, user, payload.academic_year, 'calendar_changed', payload.reason.strip(), payload.course, payload.section,
              day=payload.on_date, before=before, after=payload.model_dump())
    return {'status': 'success'}


def register_state(cursor, payload):
    """Lock the existing class row and capture all absence marks to prevent stale approvals."""
    cursor.execute("SELECT ID,Hours,AcademicYear FROM stud_attendance_course WHERE (AcademicYear=%s OR AcademicYear IS NULL OR AcademicYear='') AND Course=%s AND Section=%s AND On_Date=%s ORDER BY ID FOR UPDATE",
                   (payload.academic_year, payload.course, payload.section, payload.on_date.isoformat()))
    days = cursor.fetchall()
    if len(days) != 1 or days[0]['AcademicYear'] != payload.academic_year or not 1 <= int(days[0]['Hours'] or 0) <= 12:
        raise HTTPException(409, 'Correction requires one explicitly saved class/date record in this academic year. Resolve missing, legacy or duplicate rows first.')
    cursor.execute('''SELECT a.* FROM stud_attendance_abscents a JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
        WHERE (a.AcademicYear=%s OR a.AcademicYear IS NULL OR a.AcademicYear='') AND a.On_Date=%s AND s.Course=%s AND COALESCE(s.Section,'')=%s ORDER BY a.ID FOR UPDATE''',
        (payload.academic_year, payload.on_date.isoformat(), payload.course, payload.section))
    rows = cursor.fetchall()
    if any(row['AcademicYear'] != payload.academic_year for row in rows):
        raise HTTPException(409, 'Legacy absence records have no academic year. Reconcile their year before correction.')
    ids = [r['Stud_Id'] for r in rows]
    if len(ids) != len(set(ids)):
        raise HTTPException(409, 'Duplicate student/date attendance must be reconciled before correction')
    hours = int(days[0]['Hours'])
    marks = {str(r['Stud_Id']): [p for p in PERIODS if int(r.get(p) or 0) == 1] for r in rows}
    if any(set(values) - set(PERIODS[:hours]) for values in marks.values()):
        raise HTTPException(409, 'Out-of-schedule absence marks require source reconciliation before correction')
    # Include roster in optimistic state so transfers/admissions cannot be silently overwritten.
    cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE Course=%s AND COALESCE(Section,'')=%s ORDER BY Stud_ID FOR UPDATE", (payload.course, payload.section))
    roster = [str(r['Stud_ID']) for r in cursor.fetchall()]
    return {'hours': hours, 'marks': marks, 'roster': roster, 'day_id': days[0]['ID']}


def require_year_columns(cursor):
    for table in ('stud_attendance_course', 'stud_attendance_abscents'):
        cursor.execute(f'SHOW COLUMNS FROM {table} LIKE %s', ('AcademicYear',))
        found = cursor.fetchall()
        if not found:
            raise HTTPException(409, 'Provision attendance academic-year columns through schema maintenance first')


@router.post('/corrections')
def request_correction(payload: Correction, user: dict = Depends(staff)):
    if len(payload.reason.strip()) < 3:
        raise HTTPException(422, 'Correction reason is required')
    with connection() as (_, cursor):
        write_lock(cursor)
        student_scope(cursor, user, payload)
        require_year_columns(cursor)
        state = register_state(cursor, payload)
        new = period_list(payload.absent_periods, state['hours'])
        if set(payload.absent_periods) - set(PERIODS[:state['hours']]):
            raise HTTPException(422, 'A selected period is outside this saved class schedule')
        before = state['marks'].get(payload.student_id, [])
        if before == new:
            raise HTTPException(422, 'No attendance change requested')
        cursor.execute('''INSERT INTO attendance_intelligence_corrections
            (academic_year,course,section,on_date,student_id,before_json,after_json,fingerprint,reason,requested_by)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
            (payload.academic_year, payload.course, payload.section, payload.on_date, payload.student_id,
             canonical(before), canonical(new), fingerprint(state), payload.reason.strip(), user['username']))
        record_id = cursor.lastrowid
        event(cursor, user, payload.academic_year, 'correction_requested', payload.reason.strip(), payload.course, payload.section,
              payload.student_id, payload.on_date, before, new, record_id)
    return {'status': 'pending', 'id': record_id}


@router.post('/corrections/{record_id}/review')
def review_correction(record_id: int, payload: Review, user: dict = Depends(admin)):
    with connection() as (conn, cursor):
        write_lock(cursor)
        cursor.execute('SELECT * FROM attendance_intelligence_corrections WHERE id=%s FOR UPDATE', (record_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, 'Correction not found')
        if row['status'] != 'pending':
            raise HTTPException(409, 'This request has already been reviewed')
        if row['requested_by'].casefold() == user['username'].casefold():
            raise HTTPException(403, 'A different administrator must review this correction')
        if payload.decision == 'approved':
            scope = Correction(**{**row, 'absent_periods': json.loads(row['after_json'])})
            student_scope(cursor, user, scope)
            require_year_columns(cursor)
            current = register_state(cursor, scope)
            if fingerprint(current) != row['fingerprint']:
                raise HTTPException(409, 'Attendance or roster changed after this request. Reject it and request a fresh correction.')
            from StudentAttendanceRouter import AttendanceSavePayload, save_attendance_transaction
            marks = {sid: period_list(values, current['hours']) for sid, values in current['marks'].items()}
            marks[row['student_id']] = json.loads(row['after_json'])
            # The existing class save recalculates monthly totals. No second attendance write implementation.
            save_attendance_transaction(AttendanceSavePayload(course=row['course'], section=row['section'],
                academic_year=row['academic_year'], on_date=str(row['on_date']), hours=current['hours'],
                is_working_day=True, student_periods=marks), user, connection=conn, include_inactive=True)
        cursor.execute('UPDATE attendance_intelligence_corrections SET status=%s,reviewed_by=%s,reviewed_at=NOW(6),review_note=%s WHERE id=%s',
                       (payload.decision, user['username'], payload.note.strip(), record_id))
        event(cursor, user, row['academic_year'], 'correction_' + payload.decision, payload.note.strip(), row['course'], row['section'],
              row['student_id'], row['on_date'], json.loads(row['before_json']), json.loads(row['after_json']), record_id)
    return {'status': payload.decision}


@router.get('/snapshot')
def snapshot(academic_year: str, course: str = '', section: str = '', analysis_mode: Literal['period_wise', 'month_wise'] = 'period_wise',
             month: int | None = Query(None, ge=1, le=12), from_date: date | None = None, to_date: date | None = None,
             user: dict = Depends(staff)):
    from StudentAttendanceRouter import get_attendance_summary, academic_year_months, get_subject_name_map
    validate_year(academic_year)
    if from_date and to_date and from_date > to_date:
        raise HTTPException(422, 'Date range is reversed')
    if analysis_mode == 'month_wise' and (from_date or to_date):
        if (from_date and from_date.day != 1) or (to_date and to_date.day != calendar.monthrange(to_date.year, to_date.month)[1]):
            raise HTTPException(422, 'Monthly day totals require whole-month date boundaries; individual dates are not stored')
    with connection() as (_, cursor):
        allowed = scopes(cursor, user, academic_year)
        targets = [(course or None, section or None)] if allowed is None else [(c, s) for c, s in sorted(allowed) if (not course or c == course) and (not section or s == section)]
        if allowed is not None and course and not targets:
            raise HTTPException(403, 'Attendance class is outside your assigned scope')
        parts = [get_attendance_summary(course=c, section=s, academic_year=academic_year, month=month,
                 year=None, start_month=6, analysis_mode=analysis_mode, include_inactive=True, user=user) for c, s in targets]
        result = {'attendance_mode': analysis_mode, 'academic_year': academic_year,
                  'months': parts[0]['months'] if parts else academic_year_months(academic_year, 6),
                  **{key: [row for part in parts for row in part.get(key, [])] for key in ('summary', 'daily_rows', 'student_rows', 'data_quality')}}
        for item in result['months']:
            item.setdefault('month', list(calendar.month_name).index(item['column']))
            item.setdefault('key', f"{int(item['year']):04d}-{item['month']:02d}")
        if allowed is not None:
            # Legacy monthly warnings can include IDs from other sections when section=''.
            result['data_quality'] = []
        # A blank section in the legacy API means all sections; constrain merged results again server-side.
        if allowed is not None:
            for key in ('summary', 'daily_rows', 'student_rows'):
                unique = {}
                for row in result[key]:
                    if (row.get('Course'), row.get('Section') or '') in allowed:
                        unique[canonical(row)] = row
                result[key] = list(unique.values())
        calendar_rows = rows_in_scope(cursor, user, 'attendance_intelligence_calendar', academic_year, course, section,
                                      from_date, to_date, 'on_date')
        # Fetch enrollment metadata for only the visible roster; no contacts are returned.
        ids = [str(r['Stud_Id']) for r in result['student_rows']]
        roster = []
        for start in range(0, len(ids), 500):
            batch = ids[start:start + 500]
            cursor.execute(f"SELECT Stud_ID,AdmnNo,Doj,Date_Of_Leaving FROM studfulldetails WHERE Stud_ID IN ({','.join(['%s'] * len(batch))})", tuple(batch))
            roster.extend(cursor.fetchall())
        result = strict_snapshot(result, roster, calendar_rows, str(from_date) if from_date else None, str(to_date) if to_date else None)
        if analysis_mode == 'month_wise':
            low = from_date.isoformat()[:7] if from_date else ''
            high = to_date.isoformat()[:7] if to_date else ''
            result['months'] = [m for m in result['months'] if (not low or m['key'] >= low) and (not high or m['key'] <= high)]
            keys = {m['key'] for m in result['months']}
            for row in result['student_rows']:
                row['months'] = {k: v for k, v in row['months'].items() if k in keys}
        if month:
            calendar_rows = [r for r in calendar_rows if r['on_date'].month == month]
        # Coverage never projects today's timetable backwards across the session.
        today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
        result['coverage'] = coverage([r for r in calendar_rows if r['on_date'] < today], result['daily_rows']) if analysis_mode == 'period_wise' else None
        result['calendar'] = calendar_rows
        result['subject_labels'] = [{'course': c, 'section': s, 'periods': get_subject_name_map(cursor, c, s)}
                                    for c, s in sorted({(r['Course'], r['Section']) for r in result['student_rows']})] if analysis_mode == 'period_wise' else []
        followup_clause, followup_params = scope_where(cursor, user, academic_year, course, section)
        cursor.execute(f'''SELECT * FROM attendance_intelligence_followups WHERE id IN
            (SELECT MAX(id) FROM attendance_intelligence_followups WHERE {followup_clause} GROUP BY student_id)''', tuple(followup_params))
        followups = cursor.fetchall()
        latest = {}
        for row in sorted(followups, key=lambda r: r['id'], reverse=True):
            latest.setdefault(row['student_id'], row)
        for row in result['student_rows']:
            row['intervention'] = latest.get(str(row['Stud_Id']))
        cursor.execute('SELECT regular,watch,critical,version FROM attendance_intelligence_settings WHERE id=1')
        result['thresholds'] = cursor.fetchone()
        result['can_administer'] = user['role'] == 'admin'
        result['data_quality'] = sorted(set(result['data_quality'] + ['Historical class transfers are not recorded; current class placement is used.']))
        return result


@router.get('/audit')
def audit(academic_year: str, course: str = '', section: str = '', from_date: date | None = None, to_date: date | None = None,
          status: Literal['', 'pending', 'approved', 'rejected'] = '', page: int = Query(1, ge=1), limit: int = Query(50, ge=1, le=200),
          user: dict = Depends(staff)):
    validate_year(academic_year)
    with connection() as (_, cursor):
        clause, params = scope_where(cursor, user, academic_year, course, section)
        if user['role'] == 'admin' and not course and not section:
            clause = "(academic_year=%s OR academic_year='')"
            params = [academic_year]
        if from_date:
            clause += ' AND on_date>=%s'; params.append(from_date)
        if to_date:
            clause += ' AND on_date<=%s'; params.append(to_date)
        # Request/review events are separate from legacy save logs and never rewritten.
        cursor.execute(f'SELECT COUNT(*) AS n FROM attendance_intelligence_events WHERE {clause}', tuple(params))
        count = cursor.fetchone()['n']
        cursor.execute(f'SELECT * FROM attendance_intelligence_events WHERE {clause} ORDER BY id DESC LIMIT %s OFFSET %s', tuple(params + [limit, (page - 1) * limit]))
        events = cursor.fetchall()
        correction_clause, correction_params = scope_where(cursor, user, academic_year, course, section)
        if from_date:
            correction_clause += ' AND on_date>=%s'; correction_params.append(from_date)
        if to_date:
            correction_clause += ' AND on_date<=%s'; correction_params.append(to_date)
        cursor.execute(f'SELECT status,COUNT(*) AS n FROM attendance_intelligence_corrections WHERE {correction_clause} GROUP BY status', tuple(correction_params))
        counts = {r['status']: r['n'] for r in cursor.fetchall()}
        if status:
            correction_clause += ' AND status=%s'; correction_params.append(status)
        cursor.execute(f'SELECT COUNT(*) AS n FROM attendance_intelligence_corrections WHERE {correction_clause}', tuple(correction_params))
        correction_count = cursor.fetchone()['n']
        cursor.execute(f'SELECT * FROM attendance_intelligence_corrections WHERE {correction_clause} ORDER BY id DESC LIMIT %s OFFSET %s', tuple(correction_params + [limit, (page - 1) * limit]))
        corrections = cursor.fetchall()
        # Include genuine legacy staff save activity, constrained by scope and date (legacy log has no year column).
        legacy_clause, legacy_params = [], []
        allowed = scopes(cursor, user, academic_year)
        if allowed is not None:
            legacy_clause.append('(' + (' OR '.join('(course=%s AND section=%s)' for _ in allowed) or '1=0') + ')')
            for c, s in sorted(allowed): legacy_params.extend([c, s])
        for key, value in [('course', course), ('section', section)]:
            if value: legacy_clause.append(key + '=%s'); legacy_params.append(value)
        from StudentAttendanceRouter import academic_year_months
        bounds = academic_year_months(academic_year, 6)
        first = date(int(bounds[0]['year']), list(calendar.month_name).index(bounds[0]['column']), 1)
        last_month = list(calendar.month_name).index(bounds[-1]['column'])
        last = date(int(bounds[-1]['year']), last_month, calendar.monthrange(int(bounds[-1]['year']), last_month)[1])
        legacy_clause.extend(['on_date>=%s', 'on_date<=%s']); legacy_params.extend([str(from_date or first), str(to_date or last)])
        cursor.execute('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=%s', ('attendance_audit_log',))
        legacy = []
        if cursor.fetchone()['n']:
            cursor.execute('SELECT acted_at,actor,course,section,on_date,hours,absent_students,absent_period_marks FROM attendance_audit_log WHERE ' + ' AND '.join(legacy_clause) + ' ORDER BY id DESC LIMIT 10', tuple(legacy_params))
            legacy = cursor.fetchall()
    return {'data': events, 'total_count': count, 'counts': counts, 'corrections': corrections,
            'correction_count': correction_count, 'legacy_activity': legacy, 'page': page, 'can_review': user['role'] == 'admin'}
