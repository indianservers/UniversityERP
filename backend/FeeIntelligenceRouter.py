"""Read-only fee intelligence from the existing ledger. No migrations or financial writes.

Amounts cross the API as integer paise. The cashier's seat/AddToDue rules apply;
student overrides take precedence over course defaults. Receipts never repeat demand.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
import database
from FeePaymentAccess import require_fee_intelligence_access
from FeePaymentRouter import get_current_academic_year
from fee_intelligence_ledger import build_ledger, previous_session

router = APIRouter(prefix="/api/fee-intelligence", tags=["Fee Intelligence"])


def read_sources(cursor, years):
    placeholders = ','.join(['%s'] * len(years))
    cursor.execute('SHOW COLUMNS FROM studfulldetails')
    columns = {row['Field'] for row in cursor.fetchall()}
    fields = ['Stud_ID', 'Stud_Name', 'Course', 'Section', 'Seattype', 'Hostler', 'MobileNumber', 'EmailId', 'Category', 'Deactive']
    cursor.execute('SELECT ' + ','.join(f'`{field}`' if field in columns else f'NULL AS `{field}`' for field in fields) + ' FROM studfulldetails')
    result = {'students': cursor.fetchall()}
    for key, table, field in [('structures', 'fees_studentfeesstructure', 'AcademicYear'), ('masters', 'fees_feestructure', 'AcademicYear'),
                              ('payments', 'fees_feestransactions', 'AcademicYear'), ('concessions', 'fee_consessions', 'AcademicYear'), ('refunds', 'fees_refunds', 'Academic_Year')]:
        cursor.execute(f'SELECT * FROM `{table}` WHERE `{field}` IN ({placeholders})', tuple(years))
        result[key] = cursor.fetchall()
    return result


@router.get('/snapshot')
def snapshot(academic_year: str = Query('', max_length=45), user: dict = Depends(require_fee_intelligence_access)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, 'Fee data is temporarily unavailable')
    cursor = None
    try:
        conn.start_transaction(isolation_level='REPEATABLE READ', consistent_snapshot=True, readonly=True)
        cursor = conn.cursor(dictionary=True)
        current = get_current_academic_year(cursor)
        cursor.execute("SELECT AcademicYear AS year FROM fees_studentfeesstructure UNION SELECT AcademicYear FROM fees_feestransactions UNION SELECT AcademicYear FROM fees_feestructure")
        years = sorted({str(row['year']) for row in cursor.fetchall() if row.get('year')} | ({current} if current else set()), reverse=True)
        selected = academic_year or current
        if not selected:
            raise HTTPException(400, 'Configure an academic year before loading fee intelligence')
        previous = previous_session(years, selected)
        sources = read_sources(cursor, [selected] + ([previous] if previous else []))
        result = build_ledger(**sources, year=selected, current_year=current)
        comparison = build_ledger(**sources, year=previous, current_year=current) if previous else None
        conn.rollback()
        return dict(**result, academic_year=selected, current_year=current, years=years, previous_year=previous,
            comparison=comparison, generated_at=datetime.now(timezone.utc).isoformat(),
            capabilities=dict(due_dates=False, settlement=False, promises=False, schedules=False, collector=False),
            policy_version='fee-ledger-paise-v1')
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(503, 'Unable to read a complete fee ledger snapshot. No partial totals have been shown.') from exc
    finally:
        if cursor:
            cursor.close()
        conn.close()
