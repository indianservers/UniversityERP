from fastapi import APIRouter, HTTPException, Depends, Query
from pydantic import BaseModel
from datetime import datetime
import database
from AuthRouter import get_current_parent

router = APIRouter(prefix="/api/notifications", tags=["Student Notifications"])

# ─────────────────────────────────────────────
#  MODELS
# ─────────────────────────────────────────────
class MarkReadPayload(BaseModel):
    notification_id: int

# ─────────────────────────────────────────────
#  ENDPOINTS
# ─────────────────────────────────────────────

@router.get("")
def get_student_notifications(stud_id: str = Query(...), user: dict = Depends(get_current_parent)):
    """Get notifications for a specific student"""
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        
        # Verify student assignment to parent
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user['username'], stud_id)
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")
        
        # Get student's class and section
        cursor.execute("SELECT Course, Section FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        stud_info = cursor.fetchone()
        if not stud_info:
            raise HTTPException(status_code=404, detail="Student not found")
        
        course = stud_info.get('Course')
        section = stud_info.get('Section')
        
        # Get student's categories
        cursor.execute("SELECT category_name FROM Student_Categories WHERE stud_id = %s", (stud_id,))
        categories = [row['category_name'] for row in cursor.fetchall()]
        
        # Build dynamic WHERE clause for all matching notification types
        where_conditions = []
        params = []
        
        # 1. All-school notifications
        where_conditions.append("(n.target_type = 'all')")
        
        # 2. Class notifications
        where_conditions.append(f"(n.target_type = 'class' AND (n.target_value = %s OR n.target_value = %s))")
        params.extend([course, f"{course}|{section}"])
        
        # 3. Section notifications
        where_conditions.append(f"(n.target_type = 'section' AND n.target_value = %s)")
        params.append(f"{course}|{section}")
        
        # 4. Student-specific notifications
        where_conditions.append(f"(n.target_type = 'student' AND n.target_value = %s)")
        params.append(stud_id)
        
        # 5. Category notifications
        if categories:
            category_placeholders = ','.join(['%s'] * len(categories))
            where_conditions.append(f"(n.target_type = 'category' AND n.target_value IN ({category_placeholders}))")
            params.extend(categories)
        
        where_clause = " OR ".join(where_conditions)
        final_params = [stud_id] + params  # Add stud_id for read status join first
        
        # Fetch notifications with read status
        query = f"""
            SELECT n.id, n.message, n.target_type, n.created_at, n.updated_at,
                   COALESCE(r.is_read, 0) as is_read, r.read_at
            FROM School_Notifications n
            LEFT JOIN Notification_Read_Status r ON n.id = r.notification_id AND r.stud_id = %s
            WHERE n.is_active = 1 AND ({where_clause})
            ORDER BY n.created_at DESC
            LIMIT 100
        """
        
        cursor.execute(query, final_params)
        notifications = cursor.fetchall()
        
        return {
            "status": "success",
            "notifications": notifications,
            "count": len(notifications)
        }
    finally:
        conn.close()

@router.put("/{notification_id}/read")
def mark_notification_as_read(notification_id: int, user: dict = Depends(get_current_parent), stud_id: str = Query(...)):
    """Mark a notification as read for a specific student"""
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor()
        
        # Verify student assignment
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user['username'], stud_id)
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")
        
        # Update read status
        cursor.execute("""
            UPDATE Notification_Read_Status
            SET is_read = 1, read_at = CURRENT_TIMESTAMP
            WHERE notification_id = %s AND stud_id = %s
        """, (notification_id, stud_id))
        
        affected = cursor.rowcount
        conn.commit()
        
        if affected == 0:
            # Record might not exist, create it as read
            cursor.execute("""
                INSERT IGNORE INTO Notification_Read_Status (notification_id, stud_id, is_read, read_at)
                VALUES (%s, %s, 1, CURRENT_TIMESTAMP)
            """, (notification_id, stud_id))
            conn.commit()
        
        return {"status": "success", "message": "Notification marked as read"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.get("/unread-count")
def get_unread_count(stud_id: str = Query(...), user: dict = Depends(get_current_parent)):
    """Get count of unread notifications for a student"""
    
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        
        # Verify student assignment
        cursor.execute(
            "SELECT 1 FROM Parent_Student_Map WHERE parent_username = %s AND stud_id = %s",
            (user['username'], stud_id)
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=403, detail="Forbidden: student not assigned to this parent")
        
        # Get student's class and categories
        cursor.execute("SELECT Course, Section FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        stud_info = cursor.fetchone()
        if not stud_info:
            raise HTTPException(status_code=404, detail="Student not found")
        
        course = stud_info.get('Course')
        section = stud_info.get('Section')
        
        cursor.execute("SELECT category_name FROM Student_Categories WHERE stud_id = %s", (stud_id,))
        categories = [row['category_name'] for row in cursor.fetchall()]
        
        # Build WHERE clause (same as above)
        where_conditions = []
        params = []
        
        where_conditions.append("(n.target_type = 'all')")
        where_conditions.append(f"(n.target_type = 'class' AND (n.target_value = %s OR n.target_value = %s))")
        params.extend([course, f"{course}|{section}"])
        
        where_conditions.append(f"(n.target_type = 'section' AND n.target_value = %s)")
        params.append(f"{course}|{section}")
        
        where_conditions.append(f"(n.target_type = 'student' AND n.target_value = %s)")
        params.append(stud_id)
        
        if categories:
            category_placeholders = ','.join(['%s'] * len(categories))
            where_conditions.append(f"(n.target_type = 'category' AND n.target_value IN ({category_placeholders}))")
            params.extend(categories)
        
        where_clause = " OR ".join(where_conditions)
        final_params = [stud_id, 0] + params  # Add stud_id for read status join and unread filter first
        
        query = f"""
            SELECT COUNT(*) as unread_count
            FROM School_Notifications n
            LEFT JOIN Notification_Read_Status r ON n.id = r.notification_id AND r.stud_id = %s
            WHERE n.is_active = 1 AND COALESCE(r.is_read, 0) = %s AND ({where_clause})
        """
        
        cursor.execute(query, final_params)
        result = cursor.fetchone()
        
        return {
            "status": "success",
            "unread_count": result['unread_count'] if result else 0
        }
    finally:
        conn.close()
