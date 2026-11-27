"""Read-only fee audit investigation. No schema changes or audit writes."""
from datetime import date, datetime, timedelta
from typing import Literal, Optional
import csv
import io

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from AuthRouter import require_roles
from database import get_db_connection

router = APIRouter(prefix='/api/feepayment/audit-dashboard', tags=['Fee audit'])
access = require_roles('admin', 'cashier')  # Same access as the existing audit log.
COLUMNS = ('id action entity_type entity_id stud_id course section academic_year fee_type '
           'amount receipt_no remarks actor_username actor_role actor_ip created_at').split()
CATEGORY = """CASE
 WHEN a.action='PROCESS_PAYMENT' THEN 'payments'
 WHEN a.action='PROCESS_REFUND' THEN 'refunds'
 WHEN a.action IN ('ADD_CONCESSION','UPDATE_CONCESSION','DELETE_CONCESSION','APPLY_CONCESSION') THEN 'concessions'
 WHEN a.action IN ('ADD_FEE_TYPE','UPDATE_FEE_TYPE','DELETE_FEE_TYPE','ASSIGN_STUDENT_FEE',
 'UPDATE_STUDENT_FEE','UPDATE_STUDENT_FEE_ROW','ADD_FINE_RULE','DELETE_FINE_RULE') THEN 'master'
 WHEN a.action LIKE 'UPDATE%' OR a.action LIKE 'EDIT%' THEN 'edits'
 ELSE 'other' END"""


class Filters:
    def __init__(self, start: Optional[date] = None, end: Optional[date] = None,
                 stud_id: str = '', action: str = '', academic_year: str = '',
                 entity_type: str = '', fee_type: str = '', actor_username: str = '',
                 course: str = '', section: str = '', receipt_no: str = '', actor_ip: str = '',
                 q: str = Query('', max_length=150),
                 amount_min: Optional[float] = Query(None, ge=0, allow_inf_nan=False),
                 amount_max: Optional[float] = Query(None, ge=0, allow_inf_nan=False),
                 category: Literal['', 'payments', 'edits', 'refunds', 'concessions', 'master', 'other'] = '',
                 risk: Literal['', 'High', 'Medium', 'Informational'] = '',
                 rule: Literal['', 'high_edit', 'cancellation', 'missing', 'repeat_edit', 'outside_hours'] = '',
                 exceptions: bool = False,
                 threshold: float = Query(5000, ge=0, allow_inf_nan=False),
                 business_start: Optional[int] = Query(None, ge=0, le=23),
                 business_end: Optional[int] = Query(None, ge=1, le=24)):
        self.values = locals().copy()
        self.values.pop('self')
        if start and end and start > end:
            raise HTTPException(422, 'Start date must not follow end date')
        if amount_min is not None and amount_max is not None and amount_min > amount_max:
            raise HTTPException(422, 'Minimum amount must not exceed maximum')
        if (business_start is None) != (business_end is None) or (business_start is not None and business_start >= business_end):
            raise HTTPException(422, 'Business hours need a start before end; overnight shifts are not supported')
        if end == date.max:
            raise HTTPException(422, 'End date is out of range')


def rules(f):
    v = f.values
    # Literal formatting is safe here: numeric inputs have been validated by FastAPI.
    high = f"(a.action IN ('UPDATE_TRANSACTION','UPDATE_RECEIPT') AND ABS(COALESCE(a.amount,0)) >= {float(v['threshold'])})"
    cancelled = "(a.action IN ('DELETE_TRANSACTION','CANCEL_PAYMENT','REVERSE_PAYMENT','CANCEL_RECEIPT'))"
    missing = "(COALESCE(a.actor_username,'')='' OR COALESCE(a.entity_id,'')='' OR COALESCE(a.actor_ip,'')='')"
    repeated = """(a.action='UPDATE_TRANSACTION' AND COALESCE(a.entity_id,'')<>'' AND EXISTS (
       SELECT 1 FROM fees_audit_log r WHERE r.action='UPDATE_TRANSACTION' AND r.id<>a.id
       AND r.entity_type=a.entity_type AND r.entity_id=a.entity_id
       AND r.academic_year <=> a.academic_year AND r.stud_id <=> a.stud_id))"""
    outside = '0=1'
    if v['business_start'] is not None:
        outside = f"(HOUR(a.created_at)<{int(v['business_start'])} OR HOUR(a.created_at)>={int(v['business_end'])})"
    return dict(high_edit=high, cancellation=cancelled, missing=missing, repeat_edit=repeated, outside_hours=outside)


def risk_sql(f):
    r = rules(f)
    return f"CASE WHEN {r['high_edit']} OR {r['cancellation']} THEN 'High' WHEN {r['repeat_edit']} OR {r['outside_hours']} THEN 'Medium' ELSE 'Informational' END"


def where(f, previous=False):
    v = f.values
    parts, params = ['1=1'], []
    start, end = v['start'], v['end']
    if previous:
        if not start or not end:
            return '0=1', []
        span = (end - start).days + 1
        if start.toordinal() <= span:
            return '0=1', []
        end, start = start - timedelta(days=1), start - timedelta(days=span)
    if start:
        parts.append('a.created_at >= %s'); params.append(datetime.combine(start, datetime.min.time()))
    if end:
        parts.append('a.created_at < %s'); params.append(datetime.combine(end + timedelta(days=1), datetime.min.time()))
    for key in ('stud_id', 'action', 'academic_year', 'entity_type', 'fee_type', 'actor_username', 'course', 'section', 'receipt_no', 'actor_ip'):
        if v[key]:
            parts.append(f'a.{key} = %s'); params.append(v[key])
    for key, op in [('amount_min', '>='), ('amount_max', '<=')]:
        if v[key] is not None:
            parts.append(f'a.amount {op} %s'); params.append(v[key])
    if v['q']:
        # Audit-only search: names not recorded in this table are deliberately not invented/joined.
        fields = ['action', 'entity_id', 'stud_id', 'receipt_no', 'remarks', 'actor_username', 'course', 'fee_type', 'actor_ip', 'payload_json']
        parts.append('(' + ' OR '.join(f'LOWER(COALESCE(a.{x},\'\')) LIKE LOWER(%s)' for x in fields) + ')')
        params.extend(['%' + v['q'] + '%'] * len(fields))
    if v['category']:
        parts.append(f'({CATEGORY}) = %s'); params.append(v['category'])
    if v['risk']:
        parts.append(f'({risk_sql(f)}) = %s'); params.append(v['risk'])
    if v['rule']:
        parts.append(rules(f)[v['rule']])
    if v['exceptions']:
        parts.append(f"(({CATEGORY}) IN ('edits','master') OR {rules(f)['cancellation']} OR {rules(f)['high_edit']} OR {rules(f)['repeat_edit']} OR {rules(f)['missing']} OR {rules(f)['outside_hours']})")
    return ' AND '.join(parts), params


def connect():
    conn = get_db_connection()
    if not conn:
        raise HTTPException(503, 'Audit database is unavailable')
    return conn


def ready(cursor):
    cursor.execute("SHOW TABLES LIKE 'fees_audit_log'")
    row = cursor.fetchone()
    cursor.fetchall()
    return row is not None


def grouped(cursor, condition, params):
    cursor.execute(f"""SELECT {CATEGORY} AS category, COUNT(*) AS count,
        SUM(CASE WHEN a.action IN ('PROCESS_PAYMENT','PROCESS_REFUND','ADD_CONCESSION') THEN COALESCE(a.amount,0) ELSE 0 END) AS amount,
        SUM(CASE WHEN a.action IN ('PROCESS_PAYMENT','PROCESS_REFUND','ADD_CONCESSION') AND a.amount IS NULL THEN 1 ELSE 0 END) AS missing_amount
        FROM fees_audit_log a WHERE {condition} GROUP BY category""", tuple(params))
    return cursor.fetchall()


@router.get('')
def dashboard(response: Response, f: Filters = Depends(), limit: int = Query(50, ge=1, le=200),
              offset: int = Query(0, ge=0), bucket: Literal['daily', 'weekly', 'monthly'] = 'daily',
              sort: str = 'created_at', direction: Literal['asc', 'desc'] = 'desc',
              user: dict = Depends(access)):
    if sort not in COLUMNS:
        raise HTTPException(422, 'Unsupported sort field')
    response.headers['Cache-Control'] = 'no-store'
    conn = connect()
    try:
        conn.start_transaction(consistent_snapshot=True, readonly=True)
        cursor = conn.cursor(dictionary=True)
        empty = dict(logs=[], total=0, categories=[], previous=[], trend=[], insights=[], actors=[], options={}, limit=limit, offset=offset)
        if not ready(cursor):
            return dict(empty, unavailable=True)
        condition, params = where(f)
        categories = grouped(cursor, condition, params)
        previous = grouped(cursor, *where(f, previous=True)) if f.values['start'] and f.values['end'] else []
        total = sum(int(x['count']) for x in categories)
        period = {'daily': 'DATE(a.created_at)', 'weekly': 'DATE_SUB(DATE(a.created_at), INTERVAL WEEKDAY(a.created_at) DAY)', 'monthly': "DATE_FORMAT(a.created_at,'%Y-%m-01')"}[bucket]
        cursor.execute(f'SELECT {period} AS period, {CATEGORY} AS category, COUNT(*) AS count FROM fees_audit_log a WHERE {condition} GROUP BY period, category ORDER BY period', tuple(params))
        trend = cursor.fetchall()
        # No unbounded history is sent to the browser; aggregates remain in SQL.
        insights = []
        for key, predicate in rules(f).items():
            cursor.execute(f'SELECT COUNT(*) AS count FROM fees_audit_log a WHERE {condition} AND {predicate}', tuple(params))
            count = cursor.fetchone()['count']
            if count:
                insights.append(dict(rule=key, count=count, severity='High' if key in ('high_edit', 'cancellation') else 'Medium' if key in ('repeat_edit', 'outside_hours') else 'Informational'))
        cursor.execute(f"SELECT actor_username, actor_role, COUNT(*) AS count, MIN(created_at) AS first_at, MAX(created_at) AS last_at, SUM(CASE WHEN ({risk_sql(f)})='High' THEN 1 ELSE 0 END) AS flagged FROM fees_audit_log a WHERE {condition} GROUP BY actor_username,actor_role ORDER BY count DESC LIMIT 100", tuple(params))
        actors = cursor.fetchall()
        options = {}
        for field in ('action', 'academic_year', 'entity_type', 'fee_type', 'actor_username', 'course', 'section'):
            cursor.execute(f"SELECT DISTINCT a.{field} AS value FROM fees_audit_log a WHERE {condition} AND COALESCE(a.{field},'')<>'' ORDER BY value LIMIT 200", tuple(params))
            options[field] = [r['value'] for r in cursor.fetchall()]
        fields = ','.join('a.' + c for c in COLUMNS)
        cursor.execute(f'SELECT {fields}, {CATEGORY} AS category, {risk_sql(f)} AS risk FROM fees_audit_log a WHERE {condition} ORDER BY a.{sort} {direction}, a.id {direction} LIMIT %s OFFSET %s', tuple(params + [limit, offset]))
        return dict(logs=cursor.fetchall(), total=total, categories=categories, previous=previous,
                    trend=trend, insights=insights, actors=actors, options=options, limit=limit, offset=offset,
                    timezone='Database session time; no timezone conversion applied',
                    comparison_available=bool(f.values['start'] and f.values['end']))
    finally:
        conn.rollback()
        conn.close()


@router.get('/export')
def export(f: Filters = Depends(), user: dict = Depends(access)):
    """Same role gate and filter compiler as the table. Bounded export; never truncate silently."""
    conn = connect()
    try:
        conn.start_transaction(consistent_snapshot=True, readonly=True)
        cursor = conn.cursor(dictionary=True)
        if not ready(cursor):
            raise HTTPException(404, 'No audit history is available')
        condition, params = where(f)
        cursor.execute(f'SELECT COUNT(*) AS count FROM fees_audit_log a WHERE {condition}', tuple(params))
        if cursor.fetchone()['count'] > 10000:
            raise HTTPException(422, 'Export exceeds 10,000 records. Narrow the filters and retry.')
        fields = COLUMNS + ['payload_json']
        cursor.execute(f"SELECT {','.join('a.'+c for c in fields)} FROM fees_audit_log a WHERE {condition} ORDER BY a.created_at DESC,a.id DESC LIMIT 10000", tuple(params))
        out = io.StringIO(); writer = csv.writer(out); writer.writerow(fields)
        for row in cursor.fetchall():
            writer.writerow([csv_value(row.get(c)) for c in fields])
        return Response('\ufeff' + out.getvalue(), media_type='text/csv', headers={'Content-Disposition': 'attachment; filename="fee-audit.csv"', 'Cache-Control': 'no-store'})
    finally:
        conn.rollback()
        conn.close()


def csv_value(value):
    text = '' if value is None else str(value)
    # Excel treats leading whitespace/control characters before formulas as significant.
    return "'" + text if text.lstrip().startswith(('=', '+', '-', '@')) or text.startswith(('\t', '\r', '\n')) else text


@router.get('/{event_id}')
def detail(event_id: int, response: Response, user: dict = Depends(access)):
    response.headers['Cache-Control'] = 'no-store'
    conn = connect()
    try:
        conn.start_transaction(consistent_snapshot=True, readonly=True)
        cursor = conn.cursor(dictionary=True)
        if not ready(cursor):
            raise HTTPException(404, 'Audit event not found')
        cursor.execute(f'SELECT a.*, {CATEGORY} AS category FROM fees_audit_log a WHERE a.id=%s', (event_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, 'Audit event not found')
        # Receipt numbers can repeat across students/years; never link on receipt alone.
        conditions, params = [], []
        if row.get('entity_id'):
            conditions.append('(entity_type=%s AND entity_id=%s AND academic_year <=> %s AND stud_id <=> %s)')
            params.extend([row['entity_type'], row['entity_id'], row.get('academic_year'), row.get('stud_id')])
        if row.get('stud_id') and row.get('academic_year'):
            conditions.append('(stud_id=%s AND academic_year=%s)')
            params.extend([row['stud_id'], row['academic_year']])
        related = []
        if conditions:
            cursor.execute(f"SELECT {','.join(COLUMNS)} FROM fees_audit_log WHERE id<>%s AND ({' OR '.join(conditions)}) ORDER BY created_at DESC,id DESC LIMIT 51", tuple([event_id] + params))
            related = cursor.fetchall()
        return dict(event=row, related=related[:50], related_has_more=len(related)>50,
                    note='Related events are bounded to 50 and matched by entity/student and academic year; current transaction state is not inferred.')
    finally:
        conn.rollback()
        conn.close()
