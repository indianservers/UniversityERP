"""Automatic, tenant-local homework reminders in the parent notification inbox."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import os
import re
import threading
import database
from app_logging import log_backend_event
from request_context import set_request_context, clear_request_context
from tenant_config import is_multi_tenant_mode, list_tenants

_STOP = threading.Event()
_THREAD = None
_START_LOCK = threading.Lock()
PENDING = {'assigned', 'pending', 'processing', 'needs_correction'}


def ensure_reminder_tables(conn):
    cursor = conn.cursor()
    try:
        cursor.execute("""CREATE TABLE IF NOT EXISTS homework_reminder_settings (
            id INT PRIMARY KEY, enabled TINYINT NOT NULL DEFAULT 1,
            send_time VARCHAR(5) NOT NULL DEFAULT '08:00',
            timezone_name VARCHAR(80) NOT NULL DEFAULT 'Asia/Kolkata',
            last_run_at DATETIME NULL, last_created INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        cursor.execute("INSERT IGNORE INTO homework_reminder_settings(id) VALUES(1)")
        cursor.execute("""CREATE TABLE IF NOT EXISTS homework_reminder_deliveries (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, tracker_id INT NOT NULL,
            parent_username VARCHAR(80) NOT NULL, reminder_day DATE NOT NULL,
            reminder_kind VARCHAR(20) NOT NULL, notification_id INT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_homework_reminder(tracker_id,parent_username,reminder_day),
            KEY idx_homework_reminder_notification(notification_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
        conn.commit()
    finally:
        cursor.close()


def get_settings(conn):
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute('SELECT * FROM homework_reminder_settings WHERE id=1')
        return cursor.fetchone()
    finally:
        cursor.close()


def validate_settings(send_time, timezone_name):
    if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', send_time):
        raise ValueError('Reminder time must use HH:MM (24-hour time)')
    try:
        ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError('Choose a valid IANA timezone, such as Asia/Kolkata')


def _clock_minutes(value):
    text = value.strip().upper().replace('.', '')
    for fmt in ('%H:%M', '%I:%M %p', '%I %p', '%I:%M%p', '%I%p'):
        try:
            time = datetime.strptime(text, fmt)
            return time.hour * 60 + time.minute
        except ValueError:
            pass
    raise ValueError('Invalid quiet hours')


def in_quiet_hours(value, local_now):
    if not (value or '').strip():
        return False
    try:
        start, end = re.split(r'\s*[-–—]\s*', value.strip())
        start, end = _clock_minutes(start), _clock_minutes(end)
    except (ValueError, TypeError):
        # An unrecognized quiet period must not silently permit notifications.
        return True
    current = local_now.hour * 60 + local_now.minute
    if start == end:
        return True
    return start <= current < end if start < end else current >= start or current < end


def reminder_kind(due_date, status, local_day):
    if status not in PENDING:
        return None
    try:
        due = datetime.strptime(str(due_date), '%Y-%m-%d').date()
    except (ValueError, TypeError):
        return None
    days = (due-local_day).days
    return 'due_tomorrow' if days == 1 else 'due_today' if days == 0 else 'overdue' if days < 0 else None


def run_school_reminders(conn, now=None):
    """One transaction plus a MySQL connection lock makes worker retries safe."""
    cursor = conn.cursor(dictionary=True)
    locked = False
    try:
        cursor.execute("SHOW TABLES LIKE 'assignment_tracker_master'")
        if not cursor.fetchone():
            return {'created': 0, 'skipped': 'homework_not_initialized'}
        ensure_reminder_tables(conn)
        settings = get_settings(conn)
        if not settings['enabled']:
            return {'created': 0, 'skipped': 'disabled'}
        local_now = (now or datetime.now(timezone.utc)).astimezone(ZoneInfo(settings['timezone_name']))
        if local_now.strftime('%H:%M') < settings['send_time']:
            return {'created': 0, 'skipped': 'before_send_time'}
        cursor.execute("SELECT GET_LOCK(CONCAT('hw-reminder:',LEFT(SHA2(DATABASE(),256),40)),0) AS acquired")
        locked = bool(cursor.fetchone()['acquired'])
        if not locked:
            return {'created': 0, 'skipped': 'another_worker'}
        database.ensure_notification_tables(conn)
        # Old schools may not have opened the preferences page yet.
        cursor.execute("SHOW TABLES LIKE 'Parent_Preferences'")
        has_preferences = bool(cursor.fetchone())
        preference_select = 'COALESCE(p.homework_alerts,1) AS homework_alerts, p.quiet_hours' if has_preferences else '1 AS homework_alerts, NULL AS quiet_hours'
        preference_join = 'LEFT JOIN Parent_Preferences p ON p.parent_username=m.parent_username' if has_preferences else ''
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        year = cursor.fetchone()
        if not year:
            return {'created': 0, 'skipped': 'no_academic_year'}
        day = local_now.date()
        cursor.execute(f"""SELECT s.id, s.status, s.student_name, s.stud_id,
                   a.title, a.subject_name, a.due_date, m.parent_username, {preference_select}
            FROM assignment_tracker_students s
            JOIN assignment_tracker_master a ON a.id=s.assignment_id
            JOIN studfulldetails child ON child.Stud_ID=s.stud_id
            JOIN Parent_Student_Map m ON m.stud_id=s.stud_id
            JOIN ERP_Users u ON u.username=m.parent_username AND u.role='parent' AND COALESCE(u.is_active,1)=1
            {preference_join}
            WHERE a.academic_year=%s AND a.assignment_date<=%s AND a.due_date<=%s
              AND s.status IN ('assigned','pending','processing','needs_correction')
              AND COALESCE(child.Deactive,0)=0
              AND NOT EXISTS (SELECT 1 FROM homework_reminder_deliveries d
                  WHERE d.tracker_id=s.id AND d.parent_username=m.parent_username AND d.reminder_day=%s)
            ORDER BY s.assignment_id,s.id,m.parent_username""",
            (year['AcademicYear'], day.isoformat(), (day+timedelta(days=1)).isoformat(), day.isoformat()))
        candidates = cursor.fetchall()
        created = 0
        for row in candidates:
            kind = reminder_kind(row['due_date'], row['status'], day)
            if not kind or not row['homework_alerts'] or in_quiet_hours(row['quiet_hours'], local_now):
                continue
            # Serialize with homework review/submission so a completed task cannot
            # receive a reminder because of a stale candidate snapshot.
            cursor.execute('SELECT a.id FROM assignment_tracker_master a JOIN assignment_tracker_students s ON s.assignment_id=a.id WHERE s.id=%s FOR UPDATE', (row['id'],))
            cursor.fetchone()
            cursor.execute('SELECT status FROM assignment_tracker_students WHERE id=%s FOR UPDATE', (row['id'],))
            current = cursor.fetchone()
            if not current or current['status'] not in PENDING:
                continue
            when = {'due_tomorrow': 'due tomorrow', 'due_today': 'due today', 'overdue': 'overdue'}[kind]
            message = f"Homework reminder: {row['student_name'] or row['stud_id']} - {row['subject_name'] or 'Homework'}: {row['title']} is {when} (due {row['due_date']}). Open Homework & Goals to respond."
            cursor.execute("INSERT INTO Parent_Notifications(sender_id,message,recipient_type,recipient_value,is_active) VALUES(1,%s,'by_username',%s,1)", (message, row['parent_username']))
            notification_id = cursor.lastrowid
            cursor.execute('INSERT INTO homework_reminder_deliveries(tracker_id,parent_username,reminder_day,reminder_kind,notification_id) VALUES(%s,%s,%s,%s,%s)',
                           (row['id'], row['parent_username'], day.isoformat(), kind, notification_id))
            created += 1
        cursor.execute('UPDATE homework_reminder_settings SET last_run_at=%s,last_created=%s WHERE id=1',
                       (datetime.now(timezone.utc).replace(tzinfo=None), created))
        conn.commit()
        return {'created': created, 'checked': len(candidates)}
    except Exception:
        conn.rollback()
        raise
    finally:
        if locked:
            cursor.execute("SELECT RELEASE_LOCK(CONCAT('hw-reminder:',LEFT(SHA2(DATABASE(),256),40)))")
            cursor.fetchone()
        cursor.close()


def run_reminder_cycle():
    """Resolve each database explicitly; never use the multi-tenant fallback."""
    if is_multi_tenant_mode():
        # Short-lived worker connections must not allocate a full HTTP connection
        # pool for every school just to perform one periodic check.
        targets = [(t.tenant_id, t.mysql_config()) for t in list_tenants() if t.is_active]
    else:
        targets = []
        registered = []
        master = database.get_master_db_connection()
        if master:
            try:
                cursor = master.cursor(dictionary=True)
                cursor.execute('SELECT id,db_name,db_host,db_port,is_active FROM erp_schools')
                registered = cursor.fetchall()
                targets = [(str(r['id']), {k:v for k,v in dict(database=r['db_name'],host=r['db_host'],port=r['db_port']).items() if v})
                           for r in registered if r['is_active'] and r['db_name']]
                cursor.close()
            finally:
                master.close()
        if not registered:
            targets = [('local', None)]
    results = []
    for identity, overrides in targets:
        conn = None
        try:
            clear_request_context()
            if is_multi_tenant_mode():
                set_request_context(tenant_id=identity)
            conn = database.get_db_connection(overrides=overrides)
            if not conn:
                raise RuntimeError('School database unavailable')
            from contextlib import nullcontext
            from tenant_work import school_job
            with school_job(identity) if is_multi_tenant_mode() else nullcontext():
                homework_disabled=os.getenv('ERP_HOMEWORK_REMINDERS_DISABLED','').lower() in {'1','true','yes'}
                result = {'created':0} if homework_disabled else run_school_reminders(conn)
                if os.getenv('ERP_FACULTY_LEAVE_REMINDERS_DISABLED','').lower() not in {'1','true','yes'}:
                    from faculty_leave_service import run_school_reminders as run_leave_reminders
                    try:
                        result['faculty_leave']=run_leave_reminders(conn)
                    except Exception as exc:
                        log_backend_event('faculty_leave_reminder_error',school=identity,error=str(exc))
            results.append({'school': identity, **result})
        except Exception as exc:
            log_backend_event('homework_reminder_error', school=identity, error=str(exc))
        finally:
            if conn:
                conn.close()
            clear_request_context()
    return results


def _loop():
    while not _STOP.is_set():
        try:
            run_reminder_cycle()
        except Exception as exc:
            log_backend_event('homework_reminder_cycle_error', error=str(exc))
        _STOP.wait(60)


def start_scheduler():
    global _THREAD
    if (os.getenv('ERP_HOMEWORK_REMINDERS_DISABLED','').lower() in {'1','true','yes'} and
        os.getenv('ERP_FACULTY_LEAVE_REMINDERS_DISABLED','').lower() in {'1','true','yes'}):
        return
    with _START_LOCK:
        if _THREAD and _THREAD.is_alive():
            return
        _STOP.clear()
        # The worker cycle clears request context before resolving each school.
        _THREAD = threading.Thread(target=_loop, name='homework-reminders', daemon=True)
        _THREAD.start()


def stop_scheduler():
    _STOP.set()
    if _THREAD:
        _THREAD.join(timeout=2)
