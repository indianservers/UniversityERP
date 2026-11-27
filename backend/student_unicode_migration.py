"""Preserve legacy data while enabling Unicode in student-facing text fields.

Run during explicit database install/repair, never while saving a student.
Identifiers and indexed scope columns retain their original collation.
"""
TEXT_COLUMNS = {
    "stud_name", "st_name", "stname", "student_name", "secondname", "surname",
    "father_name", "mother_name", "father_qualification", "mother_qualification",
    "father_occupation", "mother_occupation", "res_street", "res_city", "res_dist",
    "office_street", "office_city", "office_dist", "emegencyname",
    "emegencyphysician", "identification_marks_1", "identification_marks_2", "remarks",
}


def ensure_student_unicode_columns(conn):
    cursor = conn.cursor(dictionary=True)
    changed = []
    try:
        cursor.execute("""
            SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE,
                   COLUMN_DEFAULT, EXTRA
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND CHARACTER_SET_NAME = 'latin1'
        """)
        for row in cursor.fetchall():
            if row["COLUMN_NAME"].lower() not in TEXT_COLUMNS:
                continue
            table = row["TABLE_NAME"].replace("`", "``")
            column = row["COLUMN_NAME"].replace("`", "``")
            # Only legacy VARCHAR/CHAR columns: don't rewrite generated columns,
            # TEXT/BLOB defaults, indexes, or any unrelated schema properties.
            kind = row["COLUMN_TYPE"].lower()
            if not kind.startswith(("varchar(", "char(")) or row["EXTRA"]:
                continue
            nullable = "NULL" if row["IS_NULLABLE"] == "YES" else "NOT NULL"
            default = row["COLUMN_DEFAULT"]
            sql = (f"ALTER TABLE `{table}` MODIFY COLUMN `{column}` {kind} "
                   f"CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci {nullable}")
            if default is not None:
                sql += " DEFAULT %s"
                cursor.execute(sql, (default,))
            else:
                cursor.execute(sql)
            changed.append(f"{row['TABLE_NAME']}.{row['COLUMN_NAME']}")
        conn.commit()
        return changed
    finally:
        cursor.close()
