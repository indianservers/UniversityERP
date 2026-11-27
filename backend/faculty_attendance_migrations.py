from pathlib import Path
import database


def provision_attendance(cursor):
    if database.is_production_safe_mode():
        raise RuntimeError('Attendance schema requires company maintenance')
    # Older school installations have the legacy HRM tables but not the
    # shared leave/audit metadata used by attendance. Provision only CREATE
    # statements: do not seed leave settings or rewrite historical rows.
    prerequisites=Path(__file__).with_name('faculty_leave_schema.sql').read_text(encoding='utf-8')
    prerequisites='\n'.join(line for line in prerequisites.splitlines() if not line.lstrip().startswith('--'))
    for statement in prerequisites.split(';'):
        if statement.strip():
            if not statement.lstrip().upper().startswith('CREATE TABLE IF NOT EXISTS '):
                raise RuntimeError('Attendance prerequisites must be additive CREATE statements')
            cursor.execute(statement)
    cursor.execute('''CREATE TABLE IF NOT EXISTS faculty_status_history (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        FacultyID VARCHAR(45) NOT NULL,
        PreviousActive TINYINT(1) NOT NULL, NextActive TINYINT(1) NOT NULL,
        Reason VARCHAR(300) NOT NULL, ChangedBy VARCHAR(100) NOT NULL,
        ChangedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_faculty_status_history(FacultyID,id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4''')
    sql = Path(__file__).with_name('faculty_attendance_schema.sql').read_text(encoding='utf-8')
    sql = '\n'.join(line for line in sql.splitlines() if not line.lstrip().startswith('--'))
    for statement in sql.split(';'):
        if statement.strip():
            cursor.execute(statement)
