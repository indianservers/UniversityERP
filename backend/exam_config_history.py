"""Transactional paper-configuration snapshots within each school's database."""
import json

def ensure_history(conn):
    cursor = conn.cursor()
    cursor.execute("""CREATE TABLE IF NOT EXISTS exam_configuration_history (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        course VARCHAR(45) NOT NULL, academic_year VARCHAR(45) NOT NULL,
        exam VARCHAR(45) NOT NULL, total_papers INT NOT NULL,
        papers_json LONGTEXT NOT NULL, saved_by VARCHAR(100) NOT NULL,
        saved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        action VARCHAR(40) NOT NULL DEFAULT 'save',
        INDEX history_scope (course, academic_year, exam, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4""")
    conn.commit()
    cursor.close()

def papers_from_row(row):
    row = row or {}
    return [{"index": i, "name": (row.get(f"Paper{i}") or "").strip(),
             "max": int(row.get(f"MaxMark{i}") or 0),
             "pass_mark": int(row.get(f"PassMark{i}") or 0)} for i in range(1, 13)]

def snapshot(cursor, course, year, exam, count, papers, actor, action='save'):
    cursor.execute("""INSERT INTO exam_configuration_history
        (course,academic_year,exam,total_papers,papers_json,saved_by,action)
        VALUES (%s,%s,%s,%s,%s,%s,%s)""",
        (course, year, exam, count, json.dumps(papers), actor, action))
