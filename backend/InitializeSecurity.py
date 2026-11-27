import os
import mysql.connector
from database import get_db_connection
from security import hash_password


BOOTSTRAP_ADMIN_USERNAME = os.getenv("ERP_BOOTSTRAP_ADMIN_USERNAME", "admin").strip() or "admin"
BOOTSTRAP_ADMIN_PASSWORD = os.getenv("ERP_BOOTSTRAP_ADMIN_PASSWORD", "Admin@12345")

def init():
    print("Connecting to database...")
    conn = get_db_connection()
    if not conn:
        print("Failed to connect.")
        return
    
    try:
        cursor = conn.cursor()
        
        # 1. CREATE USER TABLE
        print("Creating ERP_Users table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS ERP_Users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(50) UNIQUE,
                password VARCHAR(255),
                role VARCHAR(20) DEFAULT 'admin'
            )
        """)
        
        # 2. CREATE SESSION TABLE
        print("Creating ERP_Sessions table...")
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS ERP_Sessions (
                username VARCHAR(50),
                session_id VARCHAR(100),
                expires BIGINT
            )
        """)
        
        # 3. INSERT ADMIN USER
        print(f"Inserting {BOOTSTRAP_ADMIN_USERNAME}/bootstrap-password...")
        cursor.execute(
            "REPLACE INTO ERP_Users (username, password, role) VALUES (%s, %s, 'admin')",
            (BOOTSTRAP_ADMIN_USERNAME, hash_password(BOOTSTRAP_ADMIN_PASSWORD)),
        )
        
        conn.commit()
        print("SUCCESS: Tables initialized and admin user created.")
    except Exception as e:
        print(f"ERROR: {e}")
    finally:
        conn.close()

if __name__ == "__main__":
    init()
