"""Add missing default first/second languages without changing existing records."""
import database

DEFAULT_LANGUAGES = (
    "English", "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam",
    "Marathi", "Bengali", "Gujarati", "Punjabi", "Urdu", "Sanskrit", "Odia",
)
LANGUAGE_TABLES = (
    ("primarydata_firstlanguage", "FL"),
    ("primarydata_secondlanguage", "SL"),
)


def seed_default_languages(conn):
    cursor = conn.cursor(dictionary=True)
    added = {}
    try:
        for table, column in LANGUAGE_TABLES:
            cursor.execute(f"SELECT ID, `{column}` FROM `{table}` FOR UPDATE")
            rows = cursor.fetchall()
            existing = {str(row[column] or "").strip().casefold() for row in rows}
            next_id = max((int(row["ID"]) for row in rows), default=0) + 1
            missing = [name for name in DEFAULT_LANGUAGES if name.casefold() not in existing]
            for name in missing:
                cursor.execute(
                    f"INSERT INTO `{table}` (ID, `{column}`) VALUES (%s, %s)",
                    (next_id, name),
                )
                next_id += 1
            added[column] = missing
        conn.commit()
        return added
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()


if __name__ == "__main__":
    connection = database.get_db_connection()
    if not connection:
        raise SystemExit("Database connection failed; no defaults were added.")
    try:
        for field, names in seed_default_languages(connection).items():
            print(f"{field}: added {len(names)} language(s): {', '.join(names) or 'already configured'}")
    finally:
        connection.close()
