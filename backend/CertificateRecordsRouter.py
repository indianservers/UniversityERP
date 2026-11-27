from datetime import datetime
import json
from uuid import uuid4
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
from AuthRouter import require_roles
from certificate_design import validate_design
import re

router = APIRouter(prefix="/api/student-certificates", tags=["Student Certificates"])


class CertificateIssuePayload(BaseModel):
    stud_id: str = Field(..., min_length=1, max_length=45)
    certificate_type: str = Field(..., min_length=1, max_length=40)
    academic_year: str = ""
    reason: str = ""
    conduct: str = "Good"
    remarks: str = ""
    issued_to: str = ""
    request_id: Optional[str] = Field(None, min_length=16, max_length=80)
    template_id: Optional[int] = None
    design_document: Optional[dict] = None
    issue_date: Optional[str] = None
    signatory: str = Field("Principal", max_length=180)
    purpose: str = Field("", max_length=500)
    place_of_issue: str = Field("", max_length=180)


def ensure_student_certificate_log_table(conn) -> None:
    if database.is_production_safe_mode():
        return  # Installed through the explicit school migration.
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS student_certificate_log (
                id INT AUTO_INCREMENT PRIMARY KEY,
                certificate_id VARCHAR(80) NOT NULL UNIQUE,
                stud_id VARCHAR(45) NOT NULL,
                stud_name VARCHAR(180) DEFAULT NULL,
                course VARCHAR(60) DEFAULT NULL,
                section VARCHAR(30) DEFAULT NULL,
                admn_no VARCHAR(60) DEFAULT NULL,
                father_name VARCHAR(180) DEFAULT NULL,
                certificate_type VARCHAR(40) NOT NULL,
                academic_year VARCHAR(45) DEFAULT NULL,
                reason VARCHAR(255) DEFAULT NULL,
                conduct VARCHAR(80) DEFAULT NULL,
                remarks TEXT,
                issued_to VARCHAR(180) DEFAULT NULL,
                issued_by VARCHAR(120) DEFAULT NULL,
                issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                status VARCHAR(30) NOT NULL DEFAULT 'issued',
                KEY idx_student_certificate_log_student (stud_id, certificate_type),
                KEY idx_student_certificate_log_cert (certificate_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute("SHOW COLUMNS FROM student_certificate_log")
        columns = {row[0] for row in cursor.fetchall()}
        additions = {
            "request_id": "VARCHAR(80) NULL",
            "template_id": "INT NULL",
            "design_snapshot": "MEDIUMTEXT NULL",
            "merged_snapshot": "TEXT NULL",
        }
        for name, definition in additions.items():
            if name not in columns:
                cursor.execute(f"ALTER TABLE student_certificate_log ADD COLUMN {name} {definition}")
        cursor.execute("SHOW INDEX FROM student_certificate_log WHERE Key_name='uq_certificate_request'")
        if not cursor.fetchone():
            cursor.execute("ALTER TABLE student_certificate_log ADD UNIQUE KEY uq_certificate_request (request_id)")
        conn.commit()
    finally:
        cursor.close()


def _certificate_prefix(certificate_type: str) -> str:
    normalized = certificate_type.strip().lower()
    if normalized in {"transfer", "tc", "transfer_certificate"}:
        return "TC"
    if normalized in {"study", "study_certificate"}:
        return "SC"
    return "CERT"


@router.post("/issue")
def issue_student_certificate(payload: CertificateIssuePayload, user: dict = Depends(require_roles("admin"))):
    if payload.design_document is not None:
        validate_design(payload.design_document)
        design_type = str(payload.design_document.get("certificateType") or "").strip().lower()
        if design_type and design_type != payload.certificate_type.strip().lower():
            raise HTTPException(status_code=422, detail="Certificate type must match the active template")
    if payload.issue_date:
        try:
            datetime.strptime(payload.issue_date, "%Y-%m-%d")
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid issue date")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_student_certificate_log_table(conn)
        cursor = conn.cursor(dictionary=True)
        if payload.request_id:
            cursor.execute("SELECT certificate_id, stud_id, issued_by, design_snapshot, merged_snapshot FROM student_certificate_log WHERE request_id=%s", (payload.request_id,))
            existing = cursor.fetchone()
            if existing:
                if existing.get("stud_id") != payload.stud_id or existing.get("issued_by") != (user.get("username") or ""):
                    raise HTTPException(status_code=409, detail="Issuance request belongs to another record")
                return {"status": "success", "certificate_id": existing["certificate_id"], "reused": True, "design_document": json.loads(existing.get("design_snapshot") or "null"), "merged_data": json.loads(existing.get("merged_snapshot") or "{}")}
        if payload.template_id:
            cursor.execute("SELECT id FROM certificate_templates WHERE id=%s", (payload.template_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Template not found")
        cursor.execute(
            """
            SELECT *
            FROM studfulldetails
            WHERE Stud_ID=%s LIMIT 1
            """,
            (payload.stud_id.strip(),),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        prefix = _certificate_prefix(payload.certificate_type)
        certificate_id = f"{prefix}-{datetime.now().strftime('%Y%m%d')}-{uuid4().hex[:16].upper()}"
        snapshot = {
            "name": student.get("Stud_Name"), "father_name": student.get("Father_Name"),
            "admission_no": student.get("AdmnNo"), "course": student.get("Course"),
            "section": student.get("Section"), "academic_year": payload.academic_year,
            "issue_date": payload.issue_date or datetime.now().date().isoformat(),
            "signatory": payload.signatory, "certificate_number": certificate_id, "certificate_no": certificate_id,
            "conduct": payload.conduct, "purpose": payload.purpose, "place_of_issue": payload.place_of_issue,
            "reason_for_leaving": payload.reason, "last_class_studied": student.get("Course") or "",
            "mother_name": student.get("Mother_Name") or "",
            "date_of_birth": str(student.get("DOB") or student.get("Date_Of_Birth") or ""),
            "date_of_joining": str(student.get("Doj") or student.get("DOJ") or student.get("Date_Of_Joining") or ""),
            "date_of_leaving": str(student.get("DOL") or student.get("Date_Of_Leaving") or ""),
            "roll_no": str(student.get("RollNo") or student.get("Roll_No") or ""),
            "mobile": str(student.get("Mobile") or ""),
        }
        cursor.execute("SELECT * FROM school_profile WHERE id=1 LIMIT 1")
        school = cursor.fetchone() or {}
        snapshot["school_name"] = school.get("school_name") or ""
        snapshot.update({
            "school_address": ", ".join(str(school.get(key) or "") for key in ("address_line1", "address_line2", "address_line3") if school.get(key)),
            "school_phone": school.get("contact_info") or "", "school_email": school.get("email") or "",
            "school_website": school.get("website") or "", "affiliation_no": school.get("affiliation_no") or "",
            "principal_name": school.get("principal_name") or "",
            "principal_designation": school.get("principal_designation") or school.get("signature_center") or payload.signatory,
        })
        if payload.design_document:
            rules = payload.design_document.get("fieldRules") or {}
            if payload.design_document.get("linkedBranding") and not snapshot["school_name"]:
                raise HTTPException(status_code=422, detail="Complete the school name in school settings before issuing")
            def validate_fields(objects):
                for obj in objects:
                    if obj.get("visible") is False:
                        continue
                    if obj.get("optionalField") and any(not str(snapshot.get(key) or "").strip() for key in obj["optionalField"].split(",")):
                        continue
                    for key in re.findall(r"\{\{\s*([^{}]+?)\s*\}\}", str(obj.get("text", ""))):
                        if key not in snapshot:
                            raise HTTPException(status_code=422, detail=f"Unknown placeholder: {key}")
                        if not str(snapshot.get(key) or "").strip() and rules.get(key, {}).get("required", True):
                            raise HTTPException(status_code=422, detail=f"Missing required field: {key}")
                    validate_fields(obj.get("objects", []))
            for page in payload.design_document["pages"]:
                validate_fields(page.get("objects", []))
        cursor.execute(
            """
            INSERT INTO student_certificate_log
                (certificate_id, stud_id, stud_name, course, section, admn_no, father_name, certificate_type,
                 academic_year, reason, conduct, remarks, issued_to, issued_by)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                certificate_id,
                student.get("Stud_ID"),
                student.get("Stud_Name"),
                student.get("Course"),
                student.get("Section"),
                student.get("AdmnNo"),
                student.get("Father_Name"),
                payload.certificate_type.strip(),
                payload.academic_year.strip(),
                payload.reason.strip(),
                payload.conduct.strip(),
                payload.remarks.strip(),
                payload.issued_to.strip(),
                user.get("username") or "",
            ),
        )
        cursor.execute(
            "UPDATE student_certificate_log SET request_id=%s, template_id=%s, design_snapshot=%s, merged_snapshot=%s WHERE certificate_id=%s",
            (payload.request_id, payload.template_id, json.dumps(payload.design_document) if payload.design_document else None, json.dumps(snapshot), certificate_id),
        )
        conn.commit()
        return {
            "status": "success",
            "certificate_id": certificate_id,
            "design_document": payload.design_document,
            "merged_data": snapshot,
            "certificate": {
                "certificate_id": certificate_id,
                "stud_id": student.get("Stud_ID"),
                "stud_name": student.get("Stud_Name"),
                "course": student.get("Course"),
                "section": student.get("Section"),
                "admn_no": student.get("AdmnNo"),
                "father_name": student.get("Father_Name"),
                "academic_year": payload.academic_year.strip(),
                "reason": payload.reason.strip(),
                "conduct": payload.conduct.strip(),
                "remarks": payload.remarks.strip(),
                "issued_to": payload.issued_to.strip(),
                "issue_date": datetime.now().date().isoformat(),
            },
            "message": "Certificate logged successfully",
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("")
def list_student_certificates(
    stud_id: str = Query(""),
    certificate_type: str = Query(""),
    limit: int = Query(50, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_student_certificate_log_table(conn)
        cursor = conn.cursor(dictionary=True)
        sql = "SELECT id, certificate_id, stud_id, stud_name, course, section, admn_no, certificate_type, academic_year, issued_by, issued_at, status, template_id FROM student_certificate_log WHERE 1=1"
        params: list[object] = []
        if stud_id.strip():
            sql += " AND stud_id=%s"
            params.append(stud_id.strip())
        if certificate_type.strip():
            sql += " AND certificate_type=%s"
            params.append(certificate_type.strip())
        sql += " ORDER BY issued_at DESC, id DESC LIMIT %s"
        params.append(limit)
        cursor.execute(sql, tuple(params))
        return {"status": "success", "certificates": cursor.fetchall()}
    finally:
        conn.close()


@router.get("/{certificate_id}/snapshot")
def get_certificate_snapshot(certificate_id: str, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_student_certificate_log_table(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT certificate_id, design_snapshot, merged_snapshot, issued_at, status FROM student_certificate_log WHERE certificate_id=%s", (certificate_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Certificate not found")
        row["design_document"] = json.loads(row.pop("design_snapshot") or "null")
        row["merged_data"] = json.loads(row.pop("merged_snapshot") or "{}")
        return {"status": "success", "certificate": row}
    finally:
        conn.close()
