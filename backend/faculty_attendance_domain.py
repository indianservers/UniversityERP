"""Attendance rules. Times use the institution's Asia/Kolkata timezone."""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo
import hashlib
import json
import math
from fastapi import HTTPException
from utils import parse_time

TZ = ZoneInfo('Asia/Kolkata')
STATUSES = ('Present', 'Absent', 'Half Day', 'On Leave', 'On Duty', 'Work From Home', 'Holiday', 'Unmarked')


def encode(value):
    return json.dumps(value, default=str, sort_keys=True, ensure_ascii=False, separators=(',', ':'))


def revision(value):
    return hashlib.sha256(encode(value).encode()).hexdigest()


def iso(value):
    try:
        return date.fromisoformat(str(value))
    except (ValueError, TypeError):
        raise HTTPException(422, 'Expected an ISO attendance date')


def clock(value):
    try:
        parsed=time.fromisoformat(str(value).strip())
        return parsed if parsed.tzinfo is None else None
    except (TypeError, ValueError):
        return parse_time(value)


def punch(value, on_date, start, overnight):
    if value is None:
        return None
    text = str(value).strip()
    try:
        if 'T' in text or ' ' in text:
            result = datetime.fromisoformat(text.replace('Z', '+00:00'))
            return result.replace(tzinfo=TZ) if result.tzinfo is None else result.astimezone(TZ)
        parsed = clock(text)
        if parsed is None:
            return None
        result = datetime.combine(on_date, parsed, TZ)
        # Time-only device records are assigned to their shift date.
        if overnight and parsed < start and (start.hour * 60 + start.minute - parsed.hour * 60 - parsed.minute) > 720:
            result += timedelta(days=1)
        return result
    except (ValueError, TypeError):
        return None


def lateness(on_date, punches, policy, exempt=False, working=True):
    day = iso(on_date)
    start, end = clock(policy.get('shift_start')), clock(policy.get('shift_end'))
    result = dict(late_minutes=None, early_minutes=None, first_punch=None, last_punch=None,
                  duplicate_punches=0, invalid_punches=0, missing_checkin=True, missing_checkout=True,
                  checkout_overdue=False, policy_status='Configured', late_exempt=exempt)
    if not start or not end:
        return {**result, 'policy_status': 'Invalid shift configuration'}
    overnight = end <= start
    begin = datetime.combine(day, start, TZ)
    finish = datetime.combine(day + timedelta(days=int(overnight)), end, TZ)
    result['checkout_overdue']=datetime.now(TZ)>finish
    values = []
    for raw in punches:
        parsed = punch(raw, day, start, overnight)
        if parsed is None or not begin - timedelta(hours=12) <= parsed <= finish + timedelta(hours=12):
            result['invalid_punches'] += 1
        else:
            values.append(parsed)
    unique = sorted(set(values))
    result['duplicate_punches'] = len(values) - len(unique)
    if not unique:
        return result
    first = unique[0]
    result.update(first_punch=first.strftime('%H:%M:%S'), missing_checkin=False)
    if len(unique) > 1:
        result.update(last_punch=unique[-1].strftime('%H:%M:%S'), missing_checkout=False,
                      checkout_overdue=False,
                      early_minutes=max(0, int((finish - unique[-1]).total_seconds() // 60)))
    grace = max(0, int(policy.get('grace_minutes') or 0))
    result['late_minutes'] = 0 if exempt or not working else max(0, math.ceil((first - begin).total_seconds() / 60 - grace))
    result['scheduled_start'] = begin.isoformat()
    result['scheduled_end'] = finish.isoformat()
    result['grace_minutes'] = grace
    return result


def derive_periods(statuses):
    # Individual presence sessions, never a teaching completion metric.
    values = [s for s in statuses if s != 'Free']
    if not values or 'Unmarked' in values:
        return None
    if all(s == 'On Leave' for s in values):
        return 'On Leave'
    if all(s == 'Holiday' for s in values):
        return 'Holiday'
    equivalents = sum(1 if s in ('Present', 'On Duty', 'Work From Home') else .5 if s == 'Half Day' else 0 for s in values)
    return 'Present' if equivalents == len(values) else 'Half Day' if equivalents > 0 else 'Absent'
