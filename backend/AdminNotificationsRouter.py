from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
import database
from AuthRouter import get_current_user

router = APIRouter(prefix="/api/admin/notifications", tags=["Admin Notifications"])

# ─────────────────────────────────────────────
#  MODELS
# ─────────────────────────────────────────────
class CreateNotificationPayload(BaseModel):
    message: str
    target_type: str  # 'all', 'class', 'section', 'student', 'category'
    target_value: Optional[str] = None

class UpdateNotificationPayload(BaseModel):
    message: Optional[str] = None
    target_type: Optional[str] = None
    target_value: Optional[str] = None

# ─────────────────────────────────────────────
#  HELPERS
# ─────────────────────────────────────────────
def get_target_students(conn, target_type: str, target_value: Optional[str]) -> List[str]:
    """Get list of student IDs matching the target criteria"""
    cursor = conn.cursor(dictionary=True)
    stud_ids = []

    cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
    has_deactive_column = cursor.fetchone() is not None
    try:
        cursor.fetchall()
    except Exception:
        pass
    active_filter_sql = " AND COALESCE(Deactive, 0) = 0" if has_deactive_column else ""
    
    if target_type == 'all':
        # Get all students
        cursor.execute(f"SELECT Stud_ID FROM studfulldetails WHERE 1=1{active_filter_sql}")
        stud_ids = [row['Stud_ID'] for row in cursor.fetchall()]
    
    elif target_type == 'class':
        # Get all students in a class
        target_value_parts = target_value.split('|') if target_value else []
        if len(target_value_parts) == 2:
            course, section = target_value_parts
            cursor.execute(
                f"SELECT Stud_ID FROM studfulldetails WHERE Course = %s AND Section = %s{active_filter_sql}",
                (course, section)
            )
        else:
            # Just course
            cursor.execute(f"SELECT Stud_ID FROM studfulldetails WHERE Course = %s{active_filter_sql}", (target_value,))
        stud_ids = [row['Stud_ID'] for row in cursor.fetchall()]
    
    elif target_type == 'section':
        # Get all students in a section (Course|Section format)
        target_value_parts = target_value.split('|') if target_value else []
        if len(target_value_parts) == 2:
            course, section = target_value_parts
            cursor.execute(
                f"SELECT Stud_ID FROM studfulldetails WHERE Course = %s AND Section = %s{active_filter_sql}",
                (course, section)
            )
            stud_ids = [row['Stud_ID'] for row in cursor.fetchall()]
    
    elif target_type == 'student':
        # Single student
        stud_ids = [target_value]
    
    elif target_type == 'category':
        # Get all students in category
        cursor.execute(
            "SELECT stud_id FROM Student_Categories WHERE category_name = %s",
            (target_value,)
        )
        stud_ids = [row['stud_id'] for row in cursor.fetchall()]
    
    return list(set(stud_ids))  # Remove duplicates

def create_read_status_records(conn, notification_id: int, stud_ids: List[str]):
    """Create read status records for all target students"""
    cursor = conn.cursor()
    for stud_id in stud_ids:
        cursor.execute(
            "INSERT IGNORE INTO Notification_Read_Status (notification_id, stud_id, is_read) VALUES (%s, %s, 0)",
            (notification_id, stud_id)
        )
    conn.commit()

# ─────────────────────────────────────────────
#  ENDPOINTS
# ─────────────────────────────────────────────

@router.post("")
def create_notification(payload: CreateNotificationPayload, user: dict = Depends(get_current_user)):
    """Create a new notification"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    if not payload.message or not payload.target_type:
        raise HTTPException(status_code=400, detail="Message and target_type are required")
    
    if payload.target_type not in ['all', 'class', 'section', 'student', 'category']:
        raise HTTPException(status_code=400, detail="Invalid target_type")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor()
        database.ensure_notification_tables(conn)
        
        # Insert notification
        admin_id = user.get('id', 1)
        cursor.execute(
            "INSERT INTO School_Notifications (sender_id, message, target_type, target_value, is_active) VALUES (%s, %s, %s, %s, 1)",
            (admin_id, payload.message, payload.target_type, payload.target_value)
        )
        notification_id = cursor.lastrowid
        conn.commit()
        
        # Get target students and create read status records
        stud_ids = get_target_students(conn, payload.target_type, payload.target_value)
        create_read_status_records(conn, notification_id, stud_ids)
        
        return {
            "status": "success",
            "notification_id": notification_id,
            "message": "Notification created successfully",
            "target_count": len(stud_ids)
        }
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.put("/{notification_id}")
def update_notification(notification_id: int, payload: UpdateNotificationPayload, user: dict = Depends(get_current_user)):
    """Update an existing notification"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        
        # Verify notification exists
        cursor.execute("SELECT * FROM School_Notifications WHERE id = %s AND is_active = 1", (notification_id,))
        notif = cursor.fetchone()
        if not notif:
            raise HTTPException(status_code=404, detail="Notification not found")
        
        # Update fields
        updates = []
        params = []
        
        if payload.message:
            updates.append("message = %s")
            params.append(payload.message)
        if payload.target_type:
            if payload.target_type not in ['all', 'class', 'section', 'student', 'category']:
                raise HTTPException(status_code=400, detail="Invalid target_type")
            updates.append("target_type = %s")
            params.append(payload.target_type)
        if payload.target_value is not None:
            updates.append("target_value = %s")
            params.append(payload.target_value)
        
        if not updates:
            raise HTTPException(status_code=400, detail="No fields to update")
        
        updates.append("updated_at = CURRENT_TIMESTAMP")
        params.append(notification_id)
        
        cursor.execute(f"UPDATE School_Notifications SET {', '.join(updates)} WHERE id = %s", params)
        conn.commit()
        
        # If target changed, reset read status for affected students
        if payload.target_type or payload.target_value:
            target_type = payload.target_type or notif['target_type']
            target_value = payload.target_value or notif['target_value']
            
            # Delete old read status records
            cursor.execute("DELETE FROM Notification_Read_Status WHERE notification_id = %s", (notification_id,))
            conn.commit()
            
            # Create new ones for updated targets
            stud_ids = get_target_students(conn, target_type, target_value)
            create_read_status_records(conn, notification_id, stud_ids)
        
        return {"status": "success", "message": "Notification updated successfully"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.delete("/{notification_id}")
def delete_notification(notification_id: int, user: dict = Depends(get_current_user)):
    """Delete a notification (soft delete)"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor()
        cursor.execute("UPDATE School_Notifications SET is_active = 0 WHERE id = %s", (notification_id,))
        conn.commit()
        return {"status": "success", "message": "Notification deleted"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.get("")
def list_notifications(user: dict = Depends(get_current_user), page: int = 1, limit: int = 20):
    """List all notifications (admin only)"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        offset = (page - 1) * limit
        
        cursor.execute(
            """SELECT n.*, COUNT(r.id) as target_count, 
               SUM(CASE WHEN r.is_read = 1 THEN 1 ELSE 0 END) as read_count
               FROM School_Notifications n
               LEFT JOIN Notification_Read_Status r ON n.id = r.notification_id
               WHERE n.is_active = 1
               GROUP BY n.id
               ORDER BY n.created_at DESC
               LIMIT %s OFFSET %s""",
            (limit, offset)
        )
        notifications = cursor.fetchall()
        
        # Get total count
        cursor.execute("SELECT COUNT(*) as total FROM School_Notifications WHERE is_active = 1")
        total = cursor.fetchone()['total']
        
        return {
            "status": "success",
            "notifications": notifications,
            "page": page,
            "limit": limit,
            "total": total
        }
    finally:
        conn.close()

@router.get("/classes")
def get_class_list(user: dict = Depends(get_current_user)):
    """Get list of classes and sections for notification targeting"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
        has_deactive_column = cursor.fetchone() is not None
        try:
            cursor.fetchall()
        except Exception:
            pass
        active_filter_sql = "WHERE COALESCE(Deactive, 0) = 0" if has_deactive_column else ""
        cursor.execute(f"""
            SELECT DISTINCT Course, Section
            FROM studfulldetails
            {active_filter_sql}
            ORDER BY Course, Section
        """)
        classes = cursor.fetchall()
        return {"status": "success", "classes": classes}
    finally:
        conn.close()

@router.get("/categories")
def get_categories(user: dict = Depends(get_current_user)):
    """Get list of available categories"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT DISTINCT category_name FROM Student_Categories ORDER BY category_name")
        categories = cursor.fetchall()
        return {"status": "success", "categories": [c['category_name'] for c in categories]}
    finally:
        conn.close()
# ─────────────────────────────────────────────
#  PARENT NOTIFICATIONS ENDPOINTS
# ─────────────────────────────────────────────

class CreateParentNotificationPayload(BaseModel):
    message: str
    recipient_type: str  # 'all_parents', 'by_student', 'by_username'
    recipient_value: Optional[str] = None

@router.post("/parent")
def create_parent_notification(payload: CreateParentNotificationPayload, user: dict = Depends(get_current_user)):
    """Create a notification for parents"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    if not payload.message or not payload.recipient_type:
        raise HTTPException(status_code=400, detail="Message and recipient_type are required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        database.ensure_notification_tables(conn)
        
        admin_id = user.get('id', 1)
        cursor.execute(
            "INSERT INTO Parent_Notifications (sender_id, message, recipient_type, recipient_value, is_active) VALUES (%s, %s, %s, %s, 1)",
            (admin_id, payload.message, payload.recipient_type, payload.recipient_value)
        )
        notification_id = cursor.lastrowid
        conn.commit()
        
        # Create read status records for recipients
        parent_usernames = []
        
        if payload.recipient_type == 'all_parents':
            cursor.execute("SELECT username FROM ERP_Users WHERE role = 'parent'")
            parent_usernames = [row['username'] for row in cursor.fetchall()]
        
        elif payload.recipient_type == 'by_student':
            # Get parents linked to this student
            cursor.execute(
                "SELECT DISTINCT parent_username FROM Parent_Student_Map WHERE stud_id = %s",
                (payload.recipient_value,)
            )
            parent_usernames = [row['parent_username'] for row in cursor.fetchall()]
        
        elif payload.recipient_type == 'by_username':
            # Single parent
            parent_usernames = [payload.recipient_value]
        
        for parent_username in parent_usernames:
            cursor.execute(
                "INSERT IGNORE INTO Parent_Notification_Read_Status (notification_id, parent_username, is_read) VALUES (%s, %s, 0)",
                (notification_id, parent_username)
            )
        conn.commit()
        
        return {
            "status": "success",
            "notification_id": notification_id,
            "message": "Notification sent successfully",
            "recipient_count": len(parent_usernames)
        }
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.put("/parent/{notification_id}")
def update_parent_notification(notification_id: int, payload: CreateParentNotificationPayload, user: dict = Depends(get_current_user)):
    """Update a parent notification"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE Parent_Notifications SET message = %s, recipient_type = %s, recipient_value = %s, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
            (payload.message, payload.recipient_type, payload.recipient_value, notification_id)
        )
        conn.commit()
        
        # Reset read status if recipients changed
        cursor.execute("DELETE FROM Parent_Notification_Read_Status WHERE notification_id = %s", (notification_id,))
        
        parent_usernames = []
        if payload.recipient_type == 'all_parents':
            cursor.execute("SELECT username FROM ERP_Users WHERE role = 'parent'")
            parent_usernames = [row['username'] for row in cursor.fetchall()]
        elif payload.recipient_type == 'by_student':
            cursor.execute("SELECT DISTINCT parent_username FROM Parent_Student_Map WHERE stud_id = %s", (payload.recipient_value,))
            parent_usernames = [row['parent_username'] for row in cursor.fetchall()]
        elif payload.recipient_type == 'by_username':
            parent_usernames = [payload.recipient_value]
        
        for parent_username in parent_usernames:
            cursor.execute(
                "INSERT IGNORE INTO Parent_Notification_Read_Status (notification_id, parent_username, is_read) VALUES (%s, %s, 0)",
                (notification_id, parent_username)
            )
        conn.commit()
        
        return {"status": "success", "message": "Parent notification updated"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.delete("/parent/{notification_id}")
def delete_parent_notification(notification_id: int, user: dict = Depends(get_current_user)):
    """Delete a parent notification (soft delete)"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor()
        cursor.execute("UPDATE Parent_Notifications SET is_active = 0 WHERE id = %s", (notification_id,))
        conn.commit()
        return {"status": "success", "message": "Parent notification deleted"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.get("/parent")
def list_parent_notifications(user: dict = Depends(get_current_user), page: int = 1, limit: int = 20):
    """List all parent notifications"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        offset = (page - 1) * limit
        
        cursor.execute("""
            SELECT n.*, COUNT(r.id) as recipient_count, 
                   SUM(CASE WHEN r.is_read = 1 THEN 1 ELSE 0 END) as read_count
            FROM Parent_Notifications n
            LEFT JOIN Parent_Notification_Read_Status r ON n.id = r.notification_id
            WHERE n.is_active = 1
            GROUP BY n.id
            ORDER BY n.created_at DESC
            LIMIT %s OFFSET %s
        """, (limit, offset))
        notifications = cursor.fetchall()
        
        cursor.execute("SELECT COUNT(*) as total FROM Parent_Notifications WHERE is_active = 1")
        total = cursor.fetchone()['total']
        
        return {
            "status": "success",
            "notifications": notifications,
            "page": page,
            "limit": limit,
            "total": total
        }
    finally:
        conn.close()

@router.get("/parent/parents-list")
def get_parents_list(user: dict = Depends(get_current_user)):
    """Get list of all parents for notification targeting"""
    if user.get('role') != 'admin':
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT u.username, COALESCE(d.first_name, '') as first_name, 
                   COALESCE(d.last_name, '') as last_name, COALESCE(d.email, '') as email,
                   GROUP_CONCAT(m.stud_id) as assigned_students
            FROM ERP_Users u
            LEFT JOIN Parent_Details d ON u.username = d.username
            LEFT JOIN Parent_Student_Map m ON u.username = m.parent_username
            WHERE LOWER(TRIM(COALESCE(u.role, ''))) = 'parent'
            GROUP BY u.username
            ORDER BY d.first_name, d.last_name
        """)
        parents = cursor.fetchall()
        
        for parent in parents:
            if parent.get('assigned_students'):
                parent['assigned_students'] = parent['assigned_students'].split(',')
            else:
                parent['assigned_students'] = []
        
        return {"status": "success", "parents": parents}
    finally:
        conn.close()
