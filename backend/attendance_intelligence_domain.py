"""Pure policy functions shared by the workflow service and isolated tests."""
import hashlib
import json
from datetime import date, datetime

PERIODS = ('I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII')


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), default=str)


def fingerprint(value):
    return hashlib.sha256(canonical(value).encode('utf-8')).hexdigest()


def iso_date(value):
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    text = str(value or '').strip()
    for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%Y/%m/%d'):
        try:
            return datetime.strptime(text[:10], fmt).date().isoformat()
        except ValueError:
            continue
    return None


def eligible_on(student, day):
    joined, left = iso_date(student.get('Doj')), iso_date(student.get('Date_Of_Leaving'))
    return (not joined or day >= joined) and (not left or day <= left)


def period_list(values, hours=12):
    return [p for p in PERIODS[:hours] if p in values]


def coverage(calendar_rows, saved_rows):
    """Only explicitly configured dates are expected. Empty masks are non-working."""
    saved = {(r['Course'], r['Section'], str(r['On_Date'])[:10]): int(r.get('Hours') or 0)
             for r in saved_rows if not r.get('default_present')}
    expected = submitted = 0
    missing = []
    for row in calendar_rows:
        periods = json.loads(row['periods_json']) if isinstance(row['periods_json'], str) else row['periods_json']
        periods = period_list(periods)
        key = (row['course'], row['section'], str(row['on_date'])[:10])
        hours = saved.get(key, 0)
        missed = [p for p in periods if PERIODS.index(p) >= hours]
        expected += len(periods)
        submitted += len(periods) - len(missed)
        if missed:
            missing.append({'course': key[0], 'section': key[1], 'date': key[2], 'periods': missed})
    return {'expected': expected, 'submitted': submitted, 'missing': missing,
            'percent': submitted / expected * 100 if expected else None,
            'basis': 'Explicit class/date calendar only; empty period masks exclude holidays and cancelled days.'}


def strict_snapshot(snapshot, roster, calendar_rows=(), from_date=None, to_date=None):
    """Refine the existing summary without inventing dates or changing legacy analytics."""
    if snapshot['attendance_mode'] != 'period_wise':
        return snapshot
    roster = {str(r['Stud_ID']): r for r in roster}
    warnings = list(snapshot.get('data_quality', []))
    calendar = {(r['course'], r['section'], str(r['on_date'])[:10]): json.loads(r['periods_json'])
                for r in calendar_rows}
    dates = {}
    for day in snapshot.get('daily_rows', []):
        date_text = str(day['On_Date'])[:10]
        if day.get('default_present') or (from_date and date_text < from_date) or (to_date and date_text > to_date):
            continue
        hours = int((day.get('source_hours') if 'source_hours' in day else day.get('Hours')) or 0)
        if not 1 <= hours <= 12:
            warnings.append(f"{day['Course']} / {day['Section']} / {date_text}: invalid or missing saved period count; excluded from attendance.")
            continue
        key = (day['Course'], day['Section'], date_text)
        configured = PERIODS[:min(hours, 12)]
        mask = [p for p in configured if p in calendar.get(key, configured)]
        if not mask:
            continue
        dates[key] = {**day, 'On_Date': date_text, 'Hours': hours, 'eligible_periods': mask,
                      'students': 0, 'present_period_marks': 0, 'absent_period_marks': 0,
                      'absent_students': 0, 'default_present': False}
    students = []
    for raw in snapshot.get('student_rows', []):
        sid = str(raw['Stud_Id'])
        student = roster.get(sid, {})
        for field in ('Doj', 'Date_Of_Leaving'):
            if student.get(field) and not iso_date(student[field]):
                warnings.append(f'{sid}: unrecognized {field} date; that enrollment boundary could not be applied.')
        observed = [d for (course, section, day), d in dates.items()
                    if (course, section) == (raw['Course'], raw['Section']) and eligible_on(student, day)]
        details_by_date = {d['date']: d for d in raw.get('absence_details', [])}
        months = {m['key']: {'working': 0, 'working_periods': 0, 'present_period_marks': 0,
                             'absent_period_marks': 0, 'eligible_absent_period_marks': 0,
                             'present': 0, 'absent': 0} for m in snapshot.get('months', [])}
        details = []
        for day in observed:
            mask = day['eligible_periods']
            absent = [p for p in mask if p in details_by_date.get(day['On_Date'], {}).get('absent_periods', [])]
            cell = months[day['On_Date'][:7]]
            cell['working'] += 1
            cell['working_periods'] += len(mask)
            cell['present_period_marks'] += len(mask) - len(absent)
            cell['absent_period_marks'] += len(absent)
            cell['eligible_absent_period_marks'] += len(absent)
            cell['absent'] += len(absent) / len(mask)
            cell['present'] += (len(mask) - len(absent)) / len(mask)
            day['students'] += 1
            day['present_period_marks'] += len(mask) - len(absent)
            day['absent_period_marks'] += len(absent)
            day['absent_students'] += bool(absent)
            if absent:
                details.append({'date': day['On_Date'], 'absent_periods': absent,
                                'absent_period_marks': len(absent), 'source': 'Saved period register'})
        students.append({**raw, 'AdmnNo': student.get('AdmnNo'), 'months': months,
                         'absence_details': details,
                         'enrollment': {'from': iso_date(student.get('Doj')), 'to': iso_date(student.get('Date_Of_Leaving'))}})
    for day in dates.values():
        denominator = day['present_period_marks'] + day['absent_period_marks']
        day['attendance_percent'] = day['present_period_marks'] / denominator * 100 if denominator else None
    return {**snapshot, 'student_rows': students, 'daily_rows': list(dates.values()),
            'summary': [], 'data_quality': sorted(set(warnings)),
            'attendance_basis': 'Saved class/date configurations; enrollment dates and explicit calendar masks applied. Missing submissions excluded.'}
