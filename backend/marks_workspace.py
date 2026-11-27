"""Marks entry metadata. Uses the school's existing database and save transaction."""
import hashlib
import json
import math
from fastapi import HTTPException


def ensure_workspace(conn):
    cursor = conn.cursor()
    try:
        cursor.execute('''CREATE TABLE IF NOT EXISTS marks_workspace (
            scope CHAR(64) PRIMARY KEY, status VARCHAR(20) NOT NULL DEFAULT 'draft',
            revision BIGINT NOT NULL DEFAULT 0, updated_by VARCHAR(100),
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB''')
        cursor.execute('''CREATE TABLE IF NOT EXISTS marks_entry_state (
            marks_id BIGINT PRIMARY KEY, values_json LONGTEXT NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB''')
        cursor.execute('''CREATE TABLE IF NOT EXISTS marks_entry_history (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, scope CHAR(64) NOT NULL,
            marks_id BIGINT NULL, actor VARCHAR(100) NOT NULL, action VARCHAR(30) NOT NULL,
            before_json LONGTEXT, after_json LONGTEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX marks_history_scope (scope, id)
        ) ENGINE=InnoDB''')
        conn.commit()
    finally:
        cursor.close()


def scope_key(course, section, year, exam):
    return hashlib.sha256(json.dumps([course, section, year, exam], ensure_ascii=False).encode()).hexdigest()


def repair_orphaned_marks_state(conn):
    """Explicit maintenance for metadata left by older exam deletion code."""
    ensure_workspace(conn)
    cursor = conn.cursor()
    try:
        cursor.execute('DELETE s FROM marks_entry_state s LEFT JOIN Exams_Marks m ON m.ID=s.marks_id WHERE m.ID IS NULL')
        removed = cursor.rowcount
        conn.commit()
        return removed
    finally:
        cursor.close()


def row_scope(row):
    return scope_key(row.get('Course') or '', row.get('Section') or '', row.get('AcademicYear') or '', row.get('Exam') or '')


def lock_scope(cursor, scope):
    # Acquire an exclusive lock directly. INSERT IGNORE takes a shared duplicate
    # key lock, so two writers can deadlock when both upgrade to FOR UPDATE.
    cursor.execute('INSERT INTO marks_workspace (scope) VALUES (%s) ON DUPLICATE KEY UPDATE scope=VALUES(scope)', (scope,))
    cursor.execute('SELECT * FROM marks_workspace WHERE scope=%s FOR UPDATE', (scope,))
    return cursor.fetchone()


def read_values(cursor, row, absent, locked=False):
    cursor.execute('SELECT values_json FROM marks_entry_state WHERE marks_id=%s' + (' FOR UPDATE' if locked else ''), (row['ID'],))
    state = cursor.fetchone()
    values = json.loads(state['values_json']) if state else {}
    # Existing numeric marks remain compatible. New missing/exempt values are explicit metadata.
    return {f'mark{i}': (values[f'mark{i}'] if f'mark{i}' in values and values[f'mark{i}'] in (None, 'EX') else 'AB' if int(absent.get(f'Paper-{i}') or 0) else float(row.get(f'Paper-{i}') or 0)) for i in range(1, 13)}


def version_token(row, absent, values):
    content = [row.get(f'Paper-{i}') for i in range(1, 13)] + [absent.get(f'Paper-{i}') for i in range(1, 13)] + [values]
    return hashlib.sha256(json.dumps(content, sort_keys=True, default=str).encode()).hexdigest()


def normalize_value(value, maximum):
    if value is None or str(value).strip() == '':
        return None
    text = str(value).strip().upper()
    if text in ('A', 'AB', 'ABSENT'):
        return 'AB'
    if text in ('EX', 'EXEMPT'):
        return 'EX'
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise HTTPException(422, 'Enter a number, AB for absent, EX for exempt, or leave blank.')
    if not math.isfinite(number) or not 0 <= number <= maximum:
        raise HTTPException(422, f'Marks must be between 0 and {maximum:g}.')
    return number


def calculate(values, papers, rules):
    total = maximum = 0
    complete = bool(papers)
    failed = False
    for paper in papers:
        value = values.get(f"mark{paper['index']}")
        if value is None or value == '':
            complete = False
        if value == 'EX':
            continue
        maximum += float(paper['max'])
        number = float(value or 0) if value != 'AB' else 0
        total += number
        failed |= value == 'AB' or number < float(paper['pass'])
    percentage = math.floor(total / maximum * 1000 + 0.5) / 10 if maximum else 0
    grade = next((r.get('Grade', r.get('grade', '')) for r in rules if float(r.get('Min', r.get('min', 0))) <= percentage <= float(r.get('Max', r.get('max', 0)))), '')
    return dict(total=math.floor(total * 100 + 0.5) / 100, total_max=maximum, percentage=percentage,
                grade=grade if complete and maximum else '',
                result=('Fail' if failed else 'Pass') if complete and maximum else ('Exempt' if complete else 'Incomplete'))


def audit(cursor, scope, marks_id, user, action, before, after):
    cursor.execute('''INSERT INTO marks_entry_history
        (scope, marks_id, actor, action, before_json, after_json) VALUES (%s,%s,%s,%s,%s,%s)''',
        (scope, marks_id, str(user.get('username') or 'Staff')[:100], action,
         json.dumps(before, default=str), json.dumps(after, default=str)))
