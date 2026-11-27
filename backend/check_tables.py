import database

conn = database.get_db_connection()
cursor = conn.cursor()
try:
    cursor.execute("SHOW TABLES LIKE '%attend%'")
    print("Attend tables:", cursor.fetchall())
    
    cursor.execute("SHOW TABLES LIKE '%exam%'")
    print("Exam tables:", cursor.fetchall())
    
    cursor.execute("DESCRIBE StudentImages")
    print("StudentImages schema:", [c[0] for c in cursor.fetchall()])
    
    cursor.execute("DESCRIBE studfulldetails")
    print("studfulldetails cols:", [c[0] for c in cursor.fetchall()][:20])
except Exception as e:
    print(e)
finally:
    conn.close()
