"""Additive leave workflow provisioning; called only by privileged HRM setup."""
from pathlib import Path
import database


def provision_leave_workflows(cursor):
    if database.is_production_safe_mode():
        raise RuntimeError('Provision leave workflow schema through company maintenance')
    sql=Path(__file__).with_name('faculty_leave_schema.sql').read_text(encoding='utf-8')
    sql='\n'.join(line for line in sql.splitlines() if not line.lstrip().startswith('--'))
    for statement in sql.split(';'):
        if statement.strip():
            cursor.execute(statement)
    database._ensure_columns(cursor,'faculty_leave_request_state',{
        'AcademicYear':"AcademicYear VARCHAR(20) NOT NULL DEFAULT ''",
    })
    # ERP usernames are 50 characters and may be Unicode; the legacy reference
    # was only 45 Latin-1 characters. Widen it without changing stored values.
    cursor.execute("SHOW FULL COLUMNS FROM faculty_leave_applications LIKE 'ApproverID'")
    column=cursor.fetchone()
    cursor.fetchall()
    if column:
        kind=column['Type'] if isinstance(column,dict) else column[1]
        collation=column.get('Collation') if isinstance(column,dict) else column[2]
        if kind.lower()!='varchar(50)' or not str(collation).startswith('utf8mb4'):
            cursor.execute('ALTER TABLE faculty_leave_applications MODIFY COLUMN ApproverID VARCHAR(50) CHARACTER SET utf8mb4 NULL')
    # These are the existing HRM defaults, not new entitlements. Preserve every
    # configured row (including inactive types and institution-specific quotas).
    for name,days,paid,carry in [('Casual Leave',12,1,0),('Sick Leave',12,1,0),
        ('Earned Leave',15,1,1),('Loss Of Pay',0,0,0),('On Duty',0,1,0),
        ('Work From Home',0,1,0),('Half Day',0,1,0),('Special Leave',0,1,0)]:
        cursor.execute('''INSERT IGNORE INTO faculty_leave_types
            (LeaveType,DefaultDays,IsPaid,CarryForward,RequiresApproval,Active)
            VALUES(%s,%s,%s,%s,1,1)''',(name,days,paid,carry))
