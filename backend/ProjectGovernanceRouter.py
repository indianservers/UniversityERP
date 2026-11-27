from __future__ import annotations

import json
import hashlib
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

import database
from AuthRouter import require_roles


router = APIRouter(prefix="/api/project-governance", tags=["ProjectGovernance"])


class FeatureTogglePayload(BaseModel):
    feature_key: str
    label: str = ""
    area: str = "General"
    enabled: bool = True
    notes: str = ""


class WidgetVisibilityPayload(BaseModel):
    widget_key: str
    role: str
    visible: bool = True


class AnnouncementPayload(BaseModel):
    title: str
    message: str
    category: str = "General"
    priority: str = "normal"
    audience: str = "all"
    start_date: Optional[str] = None
    expiry_date: Optional[str] = None
    is_active: bool = True


class BulkStudentPreviewPayload(BaseModel):
    student_ids: List[str]
    course: Optional[str] = None
    section: Optional[str] = None
    academic_year: Optional[str] = None


class SnapshotPayload(BaseModel):
    setting_area: str = "governance_setup"


class SnapshotImportPayload(BaseModel):
    setting_area: str = "governance_setup"
    snapshot: Dict[str, Any]


def _conn():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    return conn


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=True, default=str)


def _snapshot_hash(snapshot: dict) -> str:
    payload = dict(snapshot or {})
    payload.pop("snapshot_hash", None)
    canonical = json.dumps(payload, ensure_ascii=True, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _payload_dict(payload: BaseModel) -> dict:
    return payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()


def _ensure_tables(cursor) -> None:
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS erp_feature_toggles (
            feature_key VARCHAR(120) PRIMARY KEY,
            label VARCHAR(180) DEFAULT '',
            area VARCHAR(80) DEFAULT 'General',
            enabled TINYINT DEFAULT 1,
            notes VARCHAR(500) DEFAULT '',
            updated_by VARCHAR(80) DEFAULT '',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS erp_dashboard_widget_visibility (
            id INT AUTO_INCREMENT PRIMARY KEY,
            widget_key VARCHAR(120) NOT NULL,
            role VARCHAR(40) NOT NULL,
            visible TINYINT DEFAULT 1,
            updated_by VARCHAR(80) DEFAULT '',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_widget_role (widget_key, role)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS erp_priority_announcements (
            id INT AUTO_INCREMENT PRIMARY KEY,
            title VARCHAR(180) NOT NULL,
            message TEXT,
            category VARCHAR(80) DEFAULT 'General',
            priority VARCHAR(30) DEFAULT 'normal',
            audience VARCHAR(40) DEFAULT 'all',
            start_date DATE DEFAULT NULL,
            expiry_date DATE DEFAULT NULL,
            is_active TINYINT DEFAULT 1,
            created_by VARCHAR(80) DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_announcement_active (is_active, start_date, expiry_date)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS erp_project_audit (
            id INT AUTO_INCREMENT PRIMARY KEY,
            event VARCHAR(120) NOT NULL,
            entity_type VARCHAR(80) DEFAULT '',
            entity_key VARCHAR(160) DEFAULT '',
            details_json JSON NULL,
            created_by VARCHAR(80) DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_project_audit_created (created_at)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS erp_setup_history (
            id INT AUTO_INCREMENT PRIMARY KEY,
            setting_area VARCHAR(80) NOT NULL,
            snapshot_json JSON NOT NULL,
            created_by VARCHAR(80) DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_setup_history_area (setting_area, created_at)
        )
        """
    )


def _audit(cursor, user: Dict[str, Any], event: str, entity_type: str, entity_key: str, details: Dict[str, Any]) -> None:
    cursor.execute(
        """
        INSERT INTO erp_project_audit (event, entity_type, entity_key, details_json, created_by)
        VALUES (%s,%s,%s,%s,%s)
        """,
        (event, entity_type, entity_key, _json(details), user.get("username", "admin")),
    )


def _fetchall(cursor, sql: str, params: tuple = ()) -> list[dict]:
    try:
        cursor.execute(sql, params)
        return cursor.fetchall() or []
    except Exception:
        return []


def _count(cursor, sql: str, params: tuple = ()) -> int:
    try:
        cursor.execute(sql, params)
        row = cursor.fetchone() or {}
        return int(row.get("total") or 0)
    except Exception:
        return 0


def _student_quality_rows(cursor, where_sql: str, params: tuple = (), limit: int = 200) -> list[dict]:
    return _fetchall(
        cursor,
        f"""
        SELECT Stud_ID, Stud_Name, AdmnNo, Course, Section, DOB, MobileNumber,
               Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number, PEN, APAAR_Number
        FROM studfulldetails
        WHERE {where_sql}
        ORDER BY Course, Section, Stud_Name
        LIMIT {int(limit)}
        """,
        params,
    )


def _table_rows(cursor, table_name: str, order_by: str = "", limit: int = 500) -> list[dict]:
    sql = f"SELECT * FROM `{table_name}`"
    if order_by:
        sql += f" ORDER BY {order_by}"
    sql += f" LIMIT {int(limit)}"
    return _fetchall(cursor, sql)


def _school_profile_snapshot(cursor, conn) -> dict:
    database.ensure_school_profile_table(conn)
    cursor.execute("SELECT * FROM school_profile WHERE id=1 LIMIT 1")
    row = cursor.fetchone() or {}
    for binary_col in ("logo", "login_header_image", "login_left_image", "login_footer_image"):
        row.pop(binary_col, None)
    return row


def _build_setup_snapshot(cursor, conn, setting_area: str) -> dict:
    area = (setting_area or "governance_setup").strip() or "governance_setup"
    profile = _school_profile_snapshot(cursor, conn)
    snapshot = {
        "snapshot_version": 3,
        "captured_at": datetime.utcnow().isoformat() + "Z",
        "setting_area": area,
        "school_profile": profile,
    }
    if area != "school_profile":
        snapshot.update({
            "feature_toggles": _table_rows(cursor, "erp_feature_toggles", "area, feature_key", 1000),
            "dashboard_widget_visibility": _table_rows(cursor, "erp_dashboard_widget_visibility", "widget_key, role", 1000),
            "priority_announcements": _table_rows(cursor, "erp_priority_announcements", "id DESC", 500),
            "summary_counts": _data_quality(cursor),
            "duplicates": _duplicate_summary(cursor),
        })
    snapshot["snapshot_hash"] = _snapshot_hash(snapshot)
    return snapshot


def _restore_school_profile(cursor, snapshot: dict) -> list[str]:
    profile = snapshot.get("school_profile") if "school_profile" in snapshot else snapshot
    if not isinstance(profile, dict):
        return []
    allowed = [
        "school_name", "sub_line", "address_line1", "address_line2", "address_line3",
        "contact_info", "receipt_note", "login_ticker_text", "show_login_news",
        "show_parent_login_news", "show_parent_dashboard_news", "signature_left",
        "signature_center", "signature_right",
    ]
    set_parts = [f"{col}=%s" for col in allowed if col in profile]
    values = [profile.get(col) for col in allowed if col in profile]
    if set_parts:
        values.append(1)
        cursor.execute(f"UPDATE school_profile SET {', '.join(set_parts)} WHERE id=%s", tuple(values))
    return [col for col in allowed if col in profile]


def _restore_governance_rows(cursor, table_name: str, rows: list[dict], key_columns: list[str]) -> int:
    restored = 0
    if not rows:
        return restored
    cursor.execute(f"SHOW COLUMNS FROM `{table_name}`")
    valid_columns = [row.get("Field") for row in cursor.fetchall() or [] if row.get("Field")]
    skip = {"id", "created_at", "updated_at"}
    insert_columns = [col for col in valid_columns if col not in skip]
    update_columns = [col for col in insert_columns if col not in set(key_columns)]
    for row in rows:
        values = [row.get(col) for col in insert_columns]
        if not any(row.get(col) for col in key_columns):
            continue
        sql = f"""
            INSERT INTO `{table_name}` ({', '.join(f'`{col}`' for col in insert_columns)})
            VALUES ({', '.join(['%s'] * len(insert_columns))})
            ON DUPLICATE KEY UPDATE {', '.join(f'`{col}`=VALUES(`{col}`)' for col in update_columns)}
        """
        cursor.execute(sql, tuple(values))
        restored += 1
    return restored


@router.get("/summary")
def get_project_governance_summary(user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        conn.commit()
        return {
            "status": "success",
            "feature_toggles": _fetchall(cursor, "SELECT * FROM erp_feature_toggles ORDER BY area, feature_key"),
            "widget_visibility": _fetchall(cursor, "SELECT * FROM erp_dashboard_widget_visibility ORDER BY widget_key, role"),
            "announcements": _fetchall(cursor, "SELECT * FROM erp_priority_announcements ORDER BY is_active DESC, priority DESC, id DESC LIMIT 50"),
            "audit": _fetchall(cursor, "SELECT * FROM erp_project_audit ORDER BY id DESC LIMIT 30"),
            "history": _fetchall(cursor, "SELECT id, setting_area, created_by, created_at FROM erp_setup_history ORDER BY id DESC LIMIT 20"),
            "data_quality": _data_quality(cursor),
            "duplicates": _duplicate_summary(cursor),
            "recent_activity": _recent_activity(cursor),
        }
    finally:
        conn.close()


@router.post("/feature-toggles")
def save_feature_toggle(payload: FeatureTogglePayload, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        cursor.execute(
            """
            INSERT INTO erp_feature_toggles (feature_key, label, area, enabled, notes, updated_by)
            VALUES (%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE label=VALUES(label), area=VALUES(area), enabled=VALUES(enabled),
                notes=VALUES(notes), updated_by=VALUES(updated_by)
            """,
            (payload.feature_key.strip(), payload.label.strip(), payload.area.strip(), int(payload.enabled), payload.notes.strip(), user.get("username", "admin")),
        )
        _audit(cursor, user, "feature_toggle_saved", "feature_toggle", payload.feature_key, _payload_dict(payload))
        conn.commit()
        return {"status": "success"}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/dashboard-widgets")
def save_widget_visibility(payload: WidgetVisibilityPayload, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        cursor.execute(
            """
            INSERT INTO erp_dashboard_widget_visibility (widget_key, role, visible, updated_by)
            VALUES (%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE visible=VALUES(visible), updated_by=VALUES(updated_by)
            """,
            (payload.widget_key.strip(), payload.role.strip().lower(), int(payload.visible), user.get("username", "admin")),
        )
        _audit(cursor, user, "widget_visibility_saved", "dashboard_widget", payload.widget_key, _payload_dict(payload))
        conn.commit()
        return {"status": "success"}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/announcements")
def save_announcement(payload: AnnouncementPayload, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        cursor.execute(
            """
            INSERT INTO erp_priority_announcements
                (title, message, category, priority, audience, start_date, expiry_date, is_active, created_by)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """,
            (
                payload.title.strip(),
                payload.message.strip(),
                payload.category.strip(),
                payload.priority.strip().lower(),
                payload.audience.strip().lower(),
                payload.start_date or None,
                payload.expiry_date or None,
                int(payload.is_active),
                user.get("username", "admin"),
            ),
        )
        _audit(cursor, user, "announcement_saved", "announcement", str(cursor.lastrowid), _payload_dict(payload))
        conn.commit()
        return {"status": "success", "id": cursor.lastrowid}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/snapshots")
def create_setup_snapshot(payload: SnapshotPayload, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        snapshot = _build_setup_snapshot(cursor, conn, payload.setting_area)
        cursor.execute(
            "INSERT INTO erp_setup_history (setting_area, snapshot_json, created_by) VALUES (%s,%s,%s)",
            (snapshot.get("setting_area") or payload.setting_area, _json(snapshot), user.get("username", "admin")),
        )
        _audit(cursor, user, "setup_snapshot_created", snapshot.get("setting_area") or payload.setting_area, str(cursor.lastrowid), {"sections": list(snapshot.keys())})
        conn.commit()
        return {"status": "success", "id": cursor.lastrowid, "snapshot": snapshot}
    finally:
        conn.close()


@router.get("/snapshots/{snapshot_id}/download")
def download_setup_snapshot(snapshot_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        cursor.execute("SELECT id, setting_area, snapshot_json, created_by, created_at FROM erp_setup_history WHERE id=%s", (snapshot_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Snapshot not found")
        snapshot = json.loads(row.get("snapshot_json") or "{}")
        return {
            "status": "success",
            "snapshot_id": snapshot_id,
            "setting_area": row.get("setting_area"),
            "created_by": row.get("created_by"),
            "created_at": row.get("created_at"),
            "snapshot": snapshot,
        }
    finally:
        conn.close()


@router.post("/snapshots/import")
def import_setup_snapshot(payload: SnapshotImportPayload, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        snapshot = payload.snapshot or {}
        setting_area = snapshot.get("setting_area") or payload.setting_area or "governance_setup"
        cursor.execute(
            "INSERT INTO erp_setup_history (setting_area, snapshot_json, created_by) VALUES (%s,%s,%s)",
            (setting_area, _json(snapshot), user.get("username", "admin")),
        )
        snapshot_id = cursor.lastrowid
        _audit(cursor, user, "setup_snapshot_imported", setting_area, str(snapshot_id), {"sections": list(snapshot.keys())})
        conn.commit()
        return {"status": "success", "id": snapshot_id, "message": "Snapshot imported into setup history"}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/snapshots/{snapshot_id}/restore")
def restore_setup_snapshot(snapshot_id: int, user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        database.ensure_school_profile_table(conn)
        cursor.execute("SELECT * FROM erp_setup_history WHERE id=%s", (snapshot_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Snapshot not found")
        snapshot = json.loads(row.get("snapshot_json") or "{}")
        expected_hash = str(snapshot.get("snapshot_hash") or "")
        if expected_hash and expected_hash != _snapshot_hash(snapshot):
            raise HTTPException(status_code=409, detail="Snapshot hash mismatch. Restore blocked.")
        safety_snapshot = _build_setup_snapshot(cursor, conn, row.get("setting_area") or "governance_setup")
        cursor.execute(
            "INSERT INTO erp_setup_history (setting_area, snapshot_json, created_by) VALUES (%s,%s,%s)",
            (
                f"before_restore_{row.get('setting_area') or 'setup'}"[:80],
                _json(safety_snapshot),
                user.get("username", "admin"),
            ),
        )
        safety_snapshot_id = cursor.lastrowid
        profile_fields = _restore_school_profile(cursor, snapshot)
        restored = {"school_profile_fields": profile_fields, "safety_snapshot_id": safety_snapshot_id}
        if row.get("setting_area") != "school_profile":
            restored["feature_toggles"] = _restore_governance_rows(cursor, "erp_feature_toggles", snapshot.get("feature_toggles") or [], ["feature_key"])
            restored["dashboard_widget_visibility"] = _restore_governance_rows(cursor, "erp_dashboard_widget_visibility", snapshot.get("dashboard_widget_visibility") or [], ["widget_key", "role"])
            if "priority_announcements" in snapshot:
                cursor.execute("DELETE FROM erp_priority_announcements")
            restored["priority_announcements"] = _restore_governance_rows(cursor, "erp_priority_announcements", snapshot.get("priority_announcements") or [], ["title", "audience", "start_date"])
        _audit(cursor, user, "setup_snapshot_restored", row.get("setting_area") or "setup", str(snapshot_id), restored)
        conn.commit()
        return {"status": "success", "restored": restored}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/global-search")
def global_search(q: str = Query("", min_length=1), user: dict = Depends(require_roles("admin"))):
    term = f"%{q.strip()}%"
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        results: list[dict] = []
        for row in _fetchall(
            cursor,
            """
            SELECT Stud_ID AS id, Stud_Name AS title, CONCAT(Course,' ',Section) AS subtitle
            FROM studfulldetails
            WHERE Stud_ID LIKE %s OR Stud_Name LIKE %s OR MobileNumber LIKE %s OR AdmnNo LIKE %s
            LIMIT 10
            """,
            (term, term, term, term),
        ):
            results.append({"type": "Student", **row})
        for row in _fetchall(
            cursor,
            """
            SELECT username AS id, CONCAT_WS(' ', first_name, last_name) AS title, COALESCE(mobile1,email,'') AS subtitle
            FROM Parent_Details
            WHERE username LIKE %s OR first_name LIKE %s OR last_name LIKE %s OR mobile1 LIKE %s OR email LIKE %s
            LIMIT 10
            """,
            (term, term, term, term, term),
        ):
            results.append({"type": "Parent", **row})
        for row in _fetchall(
            cursor,
            """
            SELECT id, COALESCE(student_name, lead_code) AS title, COALESCE(primary_phone, source, '') AS subtitle
            FROM admissions_pipeline_leads
            WHERE student_name LIKE %s OR parent_name LIKE %s OR primary_phone LIKE %s OR lead_code LIKE %s
            LIMIT 10
            """,
            (term, term, term, term),
        ):
            results.append({"type": "Admission Lead", **row})
        return {"status": "success", "results": results[:30]}
    finally:
        conn.close()


@router.get("/permission-test")
def permission_test(username: str = "", page: str = "", user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT username, role FROM ERP_Users WHERE username=%s LIMIT 1", (username,))
        account = cursor.fetchone()
        if not account:
            raise HTTPException(status_code=404, detail="User not found")
        normalized = page.strip().split("?", 1)[0].split("#", 1)[0].replace("\\", "/").split("/")[-1].lower()
        allowed = account.get("role") == "admin"
        explicit = []
        if not allowed:
            explicit = _fetchall(cursor, "SELECT page FROM ERP_User_Page_Access WHERE username=%s ORDER BY page", (username,))
            allowed_pages = {str(row.get("page") or "").lower() for row in explicit}
            allowed = normalized in allowed_pages or normalized == "index.html"
        return {"status": "success", "username": username, "role": account.get("role"), "page": normalized, "allowed": allowed, "explicit_pages": explicit}
    finally:
        conn.close()


@router.post("/bulk-student-preview")
def bulk_student_preview(payload: BulkStudentPreviewPayload, user: dict = Depends(require_roles("admin"))):
    ids = [item.strip() for item in payload.student_ids if item.strip()]
    if not ids:
        raise HTTPException(status_code=400, detail="No student IDs supplied")
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        placeholders = ",".join(["%s"] * len(ids))
        rows = _fetchall(cursor, f"SELECT Stud_ID, Stud_Name, Course, Section FROM studfulldetails WHERE Stud_ID IN ({placeholders}) AND COALESCE(Deactive,0)=0", tuple(ids))
        return {"status": "success", "matched": len(rows), "rows": rows, "changes": _payload_dict(payload)}
    finally:
        conn.close()


@router.post("/bulk-student-update")
def bulk_student_update(payload: BulkStudentPreviewPayload, user: dict = Depends(require_roles("admin"))):
    ids = [item.strip() for item in payload.student_ids if item.strip()]
    updates = {k: v for k, v in {"Course": payload.course, "Section": payload.section}.items() if v}
    if not ids or not updates:
        raise HTTPException(status_code=400, detail="Student IDs and at least one update field are required")
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        _ensure_tables(cursor)
        preview = bulk_student_preview(payload, user)
        set_sql = ", ".join([f"{col}=%s" for col in updates])
        placeholders = ",".join(["%s"] * len(ids))
        cursor.execute(f"UPDATE studfulldetails SET {set_sql} WHERE Stud_ID IN ({placeholders}) AND COALESCE(Deactive,0)=0", tuple(updates.values()) + tuple(ids))
        _audit(cursor, user, "bulk_student_update", "students", ",".join(ids[:10]), {"before": preview.get("rows", []), "updates": updates})
        conn.commit()
        return {"status": "success", "updated": cursor.rowcount}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


def _data_quality(cursor) -> dict:
    return {
        "students_missing_mobile": _count(cursor, "SELECT COUNT(*) AS total FROM studfulldetails WHERE COALESCE(MobileNumber,'')=''"),
        "students_missing_dob": _count(cursor, "SELECT COUNT(*) AS total FROM studfulldetails WHERE DOB IS NULL OR COALESCE(DOB,'')=''"),
        "students_missing_aadhaar": _count(cursor, "SELECT COUNT(*) AS total FROM studfulldetails WHERE COALESCE(Student_Aadhar_Number,'')=''"),
        "students_missing_parent_aadhaar": _count(cursor, "SELECT COUNT(*) AS total FROM studfulldetails WHERE COALESCE(Father_Aadhar_Number,'')='' OR COALESCE(Mother_Aadhar_Number,'')=''"),
        "students_missing_pen": _count(cursor, "SELECT COUNT(*) AS total FROM studfulldetails WHERE COALESCE(PEN,'')=''"),
        "students_missing_apaar": _count(cursor, "SELECT COUNT(*) AS total FROM studfulldetails WHERE COALESCE(APAAR_Number,'')=''"),
        "parents_missing_contact": _count(cursor, "SELECT COUNT(*) AS total FROM Parent_Details WHERE COALESCE(mobile1,'')='' AND COALESCE(email,'')=''"),
        "parents_missing_mobile": _count(cursor, "SELECT COUNT(*) AS total FROM Parent_Details WHERE COALESCE(mobile1,'')=''"),
        "parents_missing_email": _count(cursor, "SELECT COUNT(*) AS total FROM Parent_Details WHERE COALESCE(email,'')=''"),
    }


@router.get("/data-quality/{check_key}")
def data_quality_details(check_key: str, limit: int = Query(200, ge=1, le=1000), user: dict = Depends(require_roles("admin"))):
    conn = _conn()
    try:
        cursor = conn.cursor(dictionary=True)
        key = check_key.strip().lower()
        title = key.replace("_", " ")
        rows: list[dict] = []
        if key == "students_missing_mobile":
            rows = _student_quality_rows(cursor, "COALESCE(MobileNumber,'')=''", limit=limit)
        elif key == "students_missing_dob":
            rows = _student_quality_rows(cursor, "DOB IS NULL OR COALESCE(DOB,'')=''", limit=limit)
        elif key == "students_missing_aadhaar":
            rows = _student_quality_rows(cursor, "COALESCE(Student_Aadhar_Number,'')=''", limit=limit)
        elif key == "students_missing_parent_aadhaar":
            rows = _student_quality_rows(cursor, "COALESCE(Father_Aadhar_Number,'')='' OR COALESCE(Mother_Aadhar_Number,'')=''", limit=limit)
        elif key == "students_missing_pen":
            rows = _student_quality_rows(cursor, "COALESCE(PEN,'')=''", limit=limit)
        elif key == "students_missing_apaar":
            rows = _student_quality_rows(cursor, "COALESCE(APAAR_Number,'')=''", limit=limit)
        elif key in {"parents_missing_contact", "parents_missing_mobile", "parents_missing_email"}:
            if key == "parents_missing_contact":
                where_sql = "COALESCE(p.mobile1,'')='' AND COALESCE(p.email,'')=''"
            elif key == "parents_missing_mobile":
                where_sql = "COALESCE(p.mobile1,'')=''"
            else:
                where_sql = "COALESCE(p.email,'')=''"
            rows = _fetchall(
                cursor,
                f"""
                SELECT p.username, CONCAT_WS(' ', p.first_name, p.middle_name, p.last_name) AS parent_name,
                       p.relationship_type, p.mobile1, p.mobile2, p.email, p.address,
                       s.Stud_ID, s.Stud_Name, s.Course, s.Section
                FROM Parent_Details p
                LEFT JOIN studfulldetails s
                    ON s.Stud_ID = p.username OR s.AdmnNo = p.username
                WHERE {where_sql}
                ORDER BY parent_name, p.username
                LIMIT {int(limit)}
                """,
            )
        else:
            raise HTTPException(status_code=404, detail="Unknown data quality check")
        return {"status": "success", "key": key, "title": title, "count": len(rows), "rows": rows}
    finally:
        conn.close()


def _duplicate_summary(cursor) -> dict:
    return {
        "student_aadhaar_duplicates": _fetchall(cursor, "SELECT Student_Aadhar_Number AS value, COUNT(*) AS total FROM studfulldetails WHERE COALESCE(Student_Aadhar_Number,'')<>'' GROUP BY Student_Aadhar_Number HAVING COUNT(*)>1 LIMIT 20"),
        "parent_mobile_duplicates": _fetchall(cursor, "SELECT mobile1 AS value, COUNT(*) AS total FROM Parent_Details WHERE COALESCE(mobile1,'')<>'' GROUP BY mobile1 HAVING COUNT(*)>1 LIMIT 20"),
        "parent_email_duplicates": _fetchall(cursor, "SELECT email AS value, COUNT(*) AS total FROM Parent_Details WHERE COALESCE(email,'')<>'' GROUP BY email HAVING COUNT(*)>1 LIMIT 20"),
    }


def _recent_activity(cursor) -> list[dict]:
    rows = _fetchall(cursor, "SELECT event AS title, entity_type AS area, created_at FROM erp_project_audit ORDER BY id DESC LIMIT 10")
    rows.extend(_fetchall(cursor, "SELECT title, 'Announcement' AS area, created_at FROM erp_priority_announcements ORDER BY id DESC LIMIT 5"))
    return sorted(rows, key=lambda row: str(row.get("created_at") or ""), reverse=True)[:12]
