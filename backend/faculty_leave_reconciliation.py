"""Read-only reconciliation of approved leave and saved faculty attendance."""
from datetime import date, timedelta
import json


def charged_days(leave):
    value=leave.get('DaysJSON')
    return json.loads(value) if isinstance(value,(str,bytes)) else value


def as_date(value):
    return value if isinstance(value, date) else date.fromisoformat(str(value)[:10])


def approved_status(leave, day):
    snapshot=charged_days(leave)
    if snapshot is not None:
        amount=snapshot.get(as_date(day).isoformat(),0)
        if not amount:
            return None
        if amount==.5:
            return 'Half Day'
    # The application API subtracts one half-day from an inclusive date range.
    if leave.get('SessionMode') == 'Half Day' and as_date(day) == as_date(leave['ToDate']):
        return 'Half Day'
    return {'on duty':'On Duty','work from home':'Work From Home'}.get(str(leave.get('LeaveType') or '').strip().lower(), 'On Leave')


def leave_days_in_range(leave, first, last):
    snapshot=charged_days(leave)
    if snapshot is not None:
        return sum(float(n) for day,n in snapshot.items() if as_date(first)<=as_date(day)<=as_date(last))
    start, end = max(as_date(leave['FromDate']), as_date(first)), min(as_date(leave['ToDate']), as_date(last))
    if end < start:
        return 0.0
    days = float((end - start).days + 1)
    if leave.get('SessionMode') == 'Half Day' and start <= as_date(leave['ToDate']) <= end:
        days -= .5
    return days


def reconcile_rows(attendance, leaves, first=None, last=None):
    rows = {(str(row['FacultyID']), str(row['OnDate'])[:10]): dict(row) for row in attendance}
    for leave in leaves:
        if leave.get('Status', 'Approved') != 'Approved':
            continue
        start, end = as_date(leave['FromDate']), as_date(leave['ToDate'])
        if first:
            start = max(start, as_date(first))
        if last:
            end = min(end, as_date(last))
        day = start
        while day <= end:
            key = (str(leave['FacultyID']), day.isoformat())
            status=approved_status(leave,day)
            if status:
                rows.setdefault(key, {'FacultyID': leave['FacultyID'], 'OnDate': day.isoformat(), 'Leave': status, 'source': 'approved_leave'})
            day += timedelta(days=1)
    return list(rows.values())


def payroll_attendance_rows(attendance,leaves,first,last):
    """Derive payroll interpretation without modifying a source attendance event."""
    result={(str(r['FacultyID']),str(r['OnDate'])[:10]):dict(r) for r in attendance}
    for leave in leaves:
        if leave.get('Status','Approved')!='Approved':
            continue
        day=max(as_date(first),as_date(leave['FromDate']));end=min(as_date(last),as_date(leave['ToDate']))
        while day<=end:
            status=approved_status(leave,day)
            if status:
                key=(str(leave['FacultyID']),day.isoformat())
                previous=result.get(key,{})
                amount=leave_days_in_range(leave,day,day)
                result[key]={**previous,'FacultyID':leave['FacultyID'],'OnDate':day.isoformat(),
                    'Leave':status,'source_attendance_status':previous.get('Leave'),
                    'uncovered_absence':max(0,1-amount) if previous.get('Leave')=='Absent' else 0,
                    'derived_from_application':leave.get('id')}
            day+=timedelta(days=1)
    return list(result.values())
