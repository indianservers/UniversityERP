from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
import time
import database
from AuthRouter import ensure_sessions_table, require_roles
from coe_access import COE_ROLES, COERole, require_college_profile
from security import hash_password

router = APIRouter(prefix="/api/users", tags=["UserManagement"])


def require_strict_admin(user: dict = Depends(require_roles('admin'))) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return user


UserRole = Literal['admin', 'staff', 'parent', 'cashier', 'faculty', 'examsmanager', 'librarian', 'warden',
                   'college_student', 'college_hod'] | COERole


class CreateUserPayload(BaseModel):
    username: str = Field(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9_.@-]+$")
    password: str = Field(min_length=8, max_length=255)
    role: UserRole


class UpdateUserPayload(BaseModel):
    password: Optional[str] = Field(default=None, min_length=8, max_length=255)
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None


class UpdatePageAccessPayload(BaseModel):
    pages: List[str] = []


def _ensure_users_table(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS ERP_Users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) UNIQUE,
            password VARCHAR(255),
            role VARCHAR(20) DEFAULT 'admin',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("SHOW COLUMNS FROM ERP_Users")
    existing_columns = {
        (row["Field"] if isinstance(row, dict) else row[0])
        for row in (cursor.fetchall() or [])
    }
    column_sql = {
        "username": "ALTER TABLE ERP_Users ADD COLUMN username VARCHAR(50) UNIQUE AFTER id",
        "password": "ALTER TABLE ERP_Users ADD COLUMN password VARCHAR(255) AFTER username",
        "role": "ALTER TABLE ERP_Users ADD COLUMN role VARCHAR(20) DEFAULT 'admin' AFTER password",
        "created_at": "ALTER TABLE ERP_Users ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP AFTER role",
        "is_active": "ALTER TABLE ERP_Users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1",
    }
    for column_name, sql in column_sql.items():
        if column_name not in existing_columns:
            cursor.execute(sql)


def _ensure_user_page_access_table(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS ERP_User_Page_Access (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) NOT NULL,
            page VARCHAR(150) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_user_page_access (username, page),
            INDEX idx_user_page_access_username (username)
        )
    """)


def _normalize_page(page: str) -> str:
    value = (page or "").strip().replace("\\", "/")
    value = value.split("#", 1)[0].split("?", 1)[0]
    if "/" in value:
        value = value.rsplit("/", 1)[-1]
    return value.lower()


def _get_user_page_access(cursor, username: str) -> list[str]:
    _ensure_user_page_access_table(cursor)
    cursor.execute(
        "SELECT page FROM ERP_User_Page_Access WHERE username=%s ORDER BY page",
        (username,),
    )
    return [row["page"] if isinstance(row, dict) else row[0] for row in cursor.fetchall()]


def seed_default_users(cursor):
    defaults = [
        ("cashier1", "password", "cashier"),
        ("examuser1", "password", "examsmanager"),
        ("faculty1", "password", "faculty"),
        ("parentdemo", "password", "parent"),
    ]
    for u, p, r in defaults:
        cursor.execute("INSERT IGNORE INTO ERP_Users (username, password, role) VALUES (%s,%s,%s)", (u, hash_password(p), r))


@router.get("/admin/list")
def list_users(user: dict = Depends(require_strict_admin)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_users_table(cursor)
        _ensure_user_page_access_table(cursor)
        ensure_sessions_table(cursor)
        conn.commit()
        cursor.execute("""
            SELECT u.username, u.role, u.is_active, u.created_at, COUNT(DISTINCT a.page) AS page_count,
                   COUNT(DISTINCT s.session_id) AS active_session_count
            FROM ERP_Users u
            LEFT JOIN ERP_User_Page_Access a ON a.username = u.username
            LEFT JOIN ERP_Sessions s ON s.username = u.username AND s.expires > %s
            GROUP BY u.username, u.role, u.is_active, u.created_at
            ORDER BY u.username
        """, (int(time.time()),))
        return {"status": "success", "users": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/admin/create")
def create_user(payload: CreateUserPayload, user: dict = Depends(require_strict_admin)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_users_table(cursor)
        _ensure_user_page_access_table(cursor)
        if payload.role in COE_ROLES:
            require_college_profile(cursor)
        cursor.execute("INSERT INTO ERP_Users (username, password, role) VALUES (%s,%s,%s)", (payload.username, hash_password(payload.password), payload.role))
        conn.commit()
        return {"status": "success", "message": "User created"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        if "Duplicate" in str(e):
            raise HTTPException(status_code=400, detail="Username already exists")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.put("/admin/{username}")
def update_user(username: str, payload: UpdateUserPayload, user: dict = Depends(require_strict_admin)):
    if payload.password is None and payload.role is None and payload.is_active is None:
        raise HTTPException(status_code=400, detail="Nothing to update")
    if username == user.get('username') and (payload.is_active is False or (payload.role is not None and payload.role != 'admin')):
        raise HTTPException(status_code=400, detail="You cannot disable or demote your own administrator account")

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_users_table(cursor)
        _ensure_user_page_access_table(cursor)
        ensure_sessions_table(cursor)
        conn.commit()

        cursor.execute("SELECT username FROM ERP_Users WHERE username=%s", (username,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="User not found")

        set_parts = []
        vals = []
        if payload.password is not None:
            set_parts.append("password=%s")
            vals.append(hash_password(payload.password))
        if payload.role is not None:
            if payload.role in COE_ROLES:
                require_college_profile(cursor)
            set_parts.append("role=%s")
            vals.append(payload.role)
        if payload.is_active is not None:
            set_parts.append("is_active=%s")
            vals.append(int(payload.is_active))
        vals.append(username)
        cursor.execute(f"UPDATE ERP_Users SET {', '.join(set_parts)} WHERE username=%s", tuple(vals))
        # Existing tokens must not retain old credentials, roles or activation.
        cursor.execute("DELETE FROM ERP_Sessions WHERE username=%s", (username,))
        if payload.password is not None or payload.is_active is False:
            cursor.execute("SHOW TABLES LIKE 'Parent_Device_Tokens'")
            if cursor.fetchone():
                cursor.execute("DELETE FROM Parent_Device_Tokens WHERE username=%s", (username,))
        conn.commit()
        return {"status": "success", "message": "User updated"}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/admin/{username}")
def delete_user(username: str, user: dict = Depends(require_strict_admin)):
    if username == "admin":
        raise HTTPException(status_code=400, detail="Cannot delete default admin")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_users_table(cursor)
        _ensure_user_page_access_table(cursor)
        ensure_sessions_table(cursor)
        cursor.execute("DELETE FROM ERP_User_Page_Access WHERE username=%s", (username,))
        cursor.execute("DELETE FROM ERP_Sessions WHERE username=%s", (username,))
        cursor.execute("DELETE FROM ERP_Users WHERE username=%s", (username,))
        conn.commit()
        return {"status": "success", "message": "User deleted"}
    finally:
        conn.close()


@router.get("/admin/sessions/list")
def list_active_sessions(user: dict = Depends(require_strict_admin)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_users_table(cursor)
        ensure_sessions_table(cursor)
        now_ts = int(time.time())
        cursor.execute("DELETE FROM ERP_Sessions WHERE expires <= %s", (now_ts,))
        conn.commit()
        cursor.execute(
            """
            SELECT s.username, u.role, s.session_id, s.expires, s.created_at, s.last_seen, s.ip_address, s.user_agent
            FROM ERP_Sessions s
            LEFT JOIN ERP_Users u ON u.username = s.username
            WHERE s.expires > %s
            ORDER BY s.last_seen DESC, s.created_at DESC
            """,
            (now_ts,),
        )
        sessions = []
        for row in cursor.fetchall() or []:
            session_id = row.get("session_id") or ""
            expires = int(row.get("expires") or 0)
            sessions.append({
                "username": row.get("username") or "",
                "role": row.get("role") or "",
                "session_id": session_id,
                "session_short": f"{session_id[:8]}...{session_id[-6:]}" if len(session_id) > 16 else session_id,
                "expires_at": expires,
                "seconds_remaining": max(0, expires - now_ts),
                "created_at": int(row.get("created_at") or 0),
                "last_seen": int(row.get("last_seen") or 0),
                "ip_address": row.get("ip_address") or "",
                "user_agent": row.get("user_agent") or "",
            })
        return {"status": "success", "sessions": sessions}
    finally:
        conn.close()


@router.get("/admin/{username}/access")
def get_user_page_access(username: str, user: dict = Depends(require_strict_admin)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_users_table(cursor)
        _ensure_user_page_access_table(cursor)
        cursor.execute("SELECT role FROM ERP_Users WHERE username=%s", (username,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        return {
            "status": "success",
            "username": username,
            "role": row[0],
            "pages": _get_user_page_access(cursor, username),
        }
    finally:
        conn.close()


@router.put("/admin/{username}/access")
def update_user_page_access(username: str, payload: UpdatePageAccessPayload, user: dict = Depends(require_strict_admin)):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        _ensure_users_table(cursor)
        _ensure_user_page_access_table(cursor)
        cursor.execute("SELECT role FROM ERP_Users WHERE username=%s", (username,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        if row[0] == "admin":
            return {"status": "success", "message": "Admin users can access all pages"}

        pages = sorted({page for page in (_normalize_page(item) for item in payload.pages) if page and page.endswith(".html")})
        cursor.execute("DELETE FROM ERP_User_Page_Access WHERE username=%s", (username,))
        if pages:
            cursor.executemany(
                "INSERT INTO ERP_User_Page_Access (username, page) VALUES (%s, %s)",
                [(username, page) for page in pages],
            )
        conn.commit()
        return {"status": "success", "message": "Page access updated", "pages": pages}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()
