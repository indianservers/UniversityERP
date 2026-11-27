"""Seed the requested student dropdown defaults without overwriting existing values."""
import database

RELIGIONS = ("Hindu", "Muslim", "Christian", "Sikh", "Buddhist", "Jain", "Other", "Prefer Not to Say")
SUBCATEGORIES = {"OC": ("OC", "ECB"), "BC": ("A", "B", "C", "D", "E"), "SC": ("SC",), "ST": ("ST",)}


def seed_student_defaults(conn):
    cursor = conn.cursor(dictionary=True)
    added = {}
    try:
        for table, columns, defaults in (
            ("primarydata_religion", ("Religion",), [(name,) for name in RELIGIONS]),
            ("primarydata_category", ("Catogery",), [(name,) for name in SUBCATEGORIES]),
            ("primarydata_subcat", ("Category", "SubCategery"), [(category, name) for category, names in SUBCATEGORIES.items() for name in names]),
        ):
            column_sql = ', '.join(f'`{column}`' for column in columns)
            cursor.execute(f"SELECT ID, {column_sql} FROM `{table}` FOR UPDATE")
            rows = cursor.fetchall()
            existing = {tuple(str(row[column] or '').strip().casefold() for column in columns) for row in rows}
            next_id = max((int(row['ID']) for row in rows), default=0) + 1
            inserted = []
            for values in defaults:
                if tuple(value.casefold() for value in values) in existing:
                    continue
                placeholders = ', '.join(['%s'] * (len(columns) + 1))
                cursor.execute(f"INSERT INTO `{table}` (ID, {column_sql}) VALUES ({placeholders})", (next_id, *values))
                inserted.append(' / '.join(values))
                next_id += 1
            added[table] = inserted
        conn.commit()
        return added
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()


if __name__ == '__main__':
    conn = database.get_db_connection()
    if not conn:
        raise SystemExit('Database connection failed; no defaults added.')
    try:
        for table, values in seed_student_defaults(conn).items():
            print(f"{table}: added {len(values)}: {', '.join(values) or 'already configured'}")
    finally:
        conn.close()
