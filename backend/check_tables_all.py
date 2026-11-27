import database

conn = database.get_db_connection()
cursor = conn.cursor(dictionary=True)
try:
    cursor.execute("SHOW TABLES")
    all_tables = [list(c.values())[0] for c in cursor.fetchall()]
    print("All tables:", all_tables)
except Exception as e:
    print(e)
finally:
    conn.close()
