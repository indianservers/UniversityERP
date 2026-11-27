import database

conn = database.get_db_connection()
cursor = conn.cursor(dictionary=True)
try:
    cursor.execute("SHOW TABLES LIKE '%attend%'")
    print("attend tables:", cursor.fetchall())
    
    cursor.execute("DESCRIBE exams_marks")
    print("exams_marks cols:", [c['Field'] for c in cursor.fetchall()])
    
    cursor.execute("DESCRIBE fees_feestransactions")
    print("fees_feestransactions cols:", [c['Field'] for c in cursor.fetchall()])
    
    cursor.execute("DESCRIBE fees_studentfeesstructure")
    print("fees_studentfeesstructure cols:", [c['Field'] for c in cursor.fetchall()])

    cursor.execute("SELECT Photo FROM StudentImages LIMIT 1")
    row = cursor.fetchone()
    if row and row['Photo']:
        print("Photo type:", type(row['Photo']))
except Exception as e:
    print(e)
finally:
    conn.close()
