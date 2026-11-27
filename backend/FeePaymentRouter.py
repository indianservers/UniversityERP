from fastapi import APIRouter, HTTPException, Query, Depends
from pydantic import BaseModel, Field, model_validator
from database import get_db_connection, is_production_safe_mode
from typing import List, Optional, Dict, Any
from datetime import datetime
import json
import base64
import logging
import WhatsAppFees
from AuthRouter import require_roles
from FeePaymentAccess import require_fee_payment_access
from FeeTerms import (ConcessionTerms, active_concession_sql, approval_decision,
                      concession_amount, installment_position, money)
from request_context import get_request_ip
from utils import parse_datetime

router = APIRouter()
from FeeAuditAnalytics import router as fee_audit_dashboard_router
router.include_router(fee_audit_dashboard_router)


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


def _has_column(cursor, table_name: str, column_name: str) -> bool:
    cursor.execute(f"SHOW COLUMNS FROM `{table_name}` LIKE %s", (column_name,))
    return _fetchone_and_drain(cursor) is not None


def _has_table(cursor, table_name: str) -> bool:
    cursor.execute("SHOW TABLES LIKE %s", (table_name,))
    return _fetchone_and_drain(cursor) is not None


def _has_index(cursor, table_name: str, index_name: str) -> bool:
    cursor.execute(f"SHOW INDEX FROM `{table_name}` WHERE Key_name = %s", (index_name,))
    return _fetchone_and_drain(cursor) is not None


def get_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = _fetchone_and_drain(cursor)
        if not row:
            return ""
        return str(row.get("AcademicYear") if isinstance(row, dict) else row[0] or "").strip()
    except Exception:
        return ""


def ensure_fee_counters_table(conn) -> None:
    if is_production_safe_mode():
        return
    """
    Creates fee_counters table for atomic, race-condition-free sequence generation.
    Uses InnoDB row-level locking + LAST_INSERT_ID(expr) for thread-safe counters.
    Idempotent — safe to call on every payment request.
    """
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS fee_counters (
                name    VARCHAR(50)  NOT NULL,
                value   INT          NOT NULL DEFAULT 0,
                PRIMARY KEY (name)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
        """)
        cursor.execute("SELECT name FROM fee_counters WHERE name IN ('receipt_no', 'transaction_id')")
        existing = {row['name'] for row in cursor.fetchall()}
        if existing == {'receipt_no', 'transaction_id'}:
            return
        # INSERT ... SELECT takes shared locks on transaction rows and can
        # deadlock with a payment holding the counter lock. Read maxima first
        # using a consistent read, then insert only the missing counter values.
        cursor.execute("SELECT COALESCE(MAX(Fee_Reciept_No), 0) AS receipt_no, COALESCE(MAX(ID), 0) AS transaction_id FROM fees_feestransactions")
        maxima = cursor.fetchone()
        for name in ('receipt_no', 'transaction_id'):
            if name not in existing:
                cursor.execute("INSERT IGNORE INTO fee_counters (name, value) VALUES (%s, %s)", (name, maxima[name]))
        conn.commit()
    finally:
        cursor.close()


def _next_fee_counter(cursor, name: str) -> int:
    """
    Atomically increments and returns the next value for a named counter.

    Uses MySQL's LAST_INSERT_ID(expr) trick:
      - The UPDATE acquires a row-level X-lock on the counter row, so concurrent
        callers are serialized — no two calls can get the same value.
      - LAST_INSERT_ID(value + 1) stores the new value in the *connection-local*
        LAST_INSERT_ID register, which is then read back safely per-connection.
    """
    cursor.execute(
        "UPDATE fee_counters SET value = LAST_INSERT_ID(value + 1) WHERE name = %s",
        (name,),
    )
    cursor.execute("SELECT LAST_INSERT_ID() AS val")
    return cursor.fetchone()["val"]


def ensure_fee_audit_table(conn) -> None:
    if is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS fees_audit_log (
                id INT NOT NULL AUTO_INCREMENT,
                action VARCHAR(60) NOT NULL,
                entity_type VARCHAR(60) NOT NULL,
                entity_id VARCHAR(80) NULL,
                stud_id VARCHAR(45) NULL,
                course VARCHAR(45) NULL,
                section VARCHAR(45) NULL,
                academic_year VARCHAR(45) NULL,
                fee_type VARCHAR(80) NULL,
                amount DOUBLE NULL,
                receipt_no VARCHAR(45) NULL,
                remarks VARCHAR(300) NULL,
                payload_json LONGTEXT NULL,
                actor_username VARCHAR(60) NULL,
                actor_role VARCHAR(30) NULL,
                actor_ip VARCHAR(80) NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_fees_audit_log_stud (stud_id),
                KEY idx_fees_audit_log_action (action),
                KEY idx_fees_audit_log_created (created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        extra_columns = {
            "entity_id": "ALTER TABLE fees_audit_log ADD COLUMN entity_id VARCHAR(80) NULL AFTER entity_type",
            "stud_id": "ALTER TABLE fees_audit_log ADD COLUMN stud_id VARCHAR(45) NULL AFTER entity_id",
            "course": "ALTER TABLE fees_audit_log ADD COLUMN course VARCHAR(45) NULL AFTER stud_id",
            "section": "ALTER TABLE fees_audit_log ADD COLUMN section VARCHAR(45) NULL AFTER course",
            "academic_year": "ALTER TABLE fees_audit_log ADD COLUMN academic_year VARCHAR(45) NULL AFTER section",
            "fee_type": "ALTER TABLE fees_audit_log ADD COLUMN fee_type VARCHAR(80) NULL AFTER academic_year",
            "amount": "ALTER TABLE fees_audit_log ADD COLUMN amount DOUBLE NULL AFTER fee_type",
            "receipt_no": "ALTER TABLE fees_audit_log ADD COLUMN receipt_no VARCHAR(45) NULL AFTER amount",
            "remarks": "ALTER TABLE fees_audit_log ADD COLUMN remarks VARCHAR(300) NULL AFTER receipt_no",
            "payload_json": "ALTER TABLE fees_audit_log ADD COLUMN payload_json LONGTEXT NULL AFTER remarks",
            "actor_username": "ALTER TABLE fees_audit_log ADD COLUMN actor_username VARCHAR(60) NULL AFTER payload_json",
            "actor_role": "ALTER TABLE fees_audit_log ADD COLUMN actor_role VARCHAR(30) NULL AFTER actor_username",
            "actor_ip": "ALTER TABLE fees_audit_log ADD COLUMN actor_ip VARCHAR(80) NULL AFTER actor_role",
            "created_at": "ALTER TABLE fees_audit_log ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER actor_role",
        }
        for column_name, sql in extra_columns.items():
            if not _has_column(cursor, "fees_audit_log", column_name):
                cursor.execute(sql)
        indexes = {
            "idx_fees_audit_log_stud": "CREATE INDEX idx_fees_audit_log_stud ON fees_audit_log (stud_id)",
            "idx_fees_audit_log_action": "CREATE INDEX idx_fees_audit_log_action ON fees_audit_log (action)",
            "idx_fees_audit_log_created": "CREATE INDEX idx_fees_audit_log_created ON fees_audit_log (created_at)",
            "idx_fees_audit_log_entity": "CREATE INDEX idx_fees_audit_log_entity ON fees_audit_log (entity_type, entity_id)",
            "idx_fees_audit_log_receipt": "CREATE INDEX idx_fees_audit_log_receipt ON fees_audit_log (receipt_no)",
            "idx_fees_audit_log_actor": "CREATE INDEX idx_fees_audit_log_actor ON fees_audit_log (actor_username)",
        }
        for index_name, sql in indexes.items():
            if not _has_index(cursor, "fees_audit_log", index_name):
                cursor.execute(sql)
        conn.commit()
    finally:
        cursor.close()


_FEE_AUDIT_REQUIRED_COLUMNS = (
    "id",
    "action",
    "entity_type",
    "entity_id",
    "stud_id",
    "course",
    "section",
    "academic_year",
    "fee_type",
    "amount",
    "receipt_no",
    "remarks",
    "payload_json",
    "actor_username",
    "actor_role",
    "actor_ip",
    "created_at",
)


def _fee_audit_table_ready(cursor) -> bool:
    if not _has_table(cursor, "fees_audit_log"):
        return False
    return all(_has_column(cursor, "fees_audit_log", column) for column in _FEE_AUDIT_REQUIRED_COLUMNS)

def ensure_fee_transaction_extensions(conn) -> None:
    """Keep fee transactions compatible with newer payment-mode reporting."""
    if is_production_safe_mode():
        return  # Columns are installed by the explicit school migration.
    cursor = conn.cursor()
    try:
        extra_columns = {
            "Payment_Mode": "ALTER TABLE fees_feestransactions ADD COLUMN Payment_Mode VARCHAR(40) NULL AFTER PaidBy",
            "Ack_Number": "ALTER TABLE fees_feestransactions ADD COLUMN Ack_Number VARCHAR(120) NULL AFTER Payment_Mode",
        }
        for column_name, sql in extra_columns.items():
            if not _has_column(cursor, "fees_feestransactions", column_name):
                cursor.execute(sql)
        conn.commit()
    finally:
        cursor.close()


def log_fee_audit(
    cursor,
    user: dict,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    stud_id: Optional[str] = None,
    course: Optional[str] = None,
    section: Optional[str] = None,
    academic_year: Optional[str] = None,
    fee_type: Optional[str] = None,
    amount: Optional[float] = None,
    receipt_no: Optional[str] = None,
    remarks: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None,
) -> None:
    if not _fee_audit_table_ready(cursor):
        if is_production_safe_mode():
            return
        raise RuntimeError("fees_audit_log table is not ready")

    cursor.execute(
        """
        INSERT INTO fees_audit_log
            (action, entity_type, entity_id, stud_id, course, section, academic_year, fee_type, amount, receipt_no,
             remarks, payload_json, actor_username, actor_role, actor_ip)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            action,
            entity_type,
            entity_id,
            stud_id,
            course,
            section,
            academic_year,
            fee_type,
            amount,
            receipt_no,
            remarks,
            json.dumps(payload or {}, default=str),
            user.get("username"),
            user.get("role"),
            get_request_ip(),
        ),
    )

def safe_float(val):
    if val is None: return 0.0
    try: return float(val)
    except: return 0.0


def _is_hostler(value: Any) -> bool:
    return str(value or "").strip() in {"1", "True", "true", "YES", "Yes", "Y", "y"}


def _active_concession_totals(cursor, stud_id, academic_year):
    cursor.execute(f"""
        SELECT Feetype, SUM(Amount) AS Tot
        FROM fee_consessions
        WHERE Stud_ID = %s AND AcademicYear = %s AND {active_concession_sql()}
        GROUP BY Feetype
    """, (stud_id, academic_year))
    return {row["Feetype"]: safe_float(row["Tot"]) for row in cursor.fetchall()}


def _get_student_fee_position(
    cursor,
    stud_id: str,
    fee_type: str,
    academic_year: str,
    *,
    exclude_concession_id: Optional[int] = None,
) -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT Stud_ID, Stud_Name, Course, Section, Seattype, Hostler
        FROM studfulldetails
        WHERE Stud_ID = %s
        LIMIT 1
        """,
        (stud_id,),
    )
    student = cursor.fetchone()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    expected = _effective_fee_amounts(
        cursor, stud_id, student.get("Course") or "", academic_year,
        str(student.get("Seattype") or ""), _is_hostler(student.get("Hostler")),
    ).get(fee_type, 0.0)

    cursor.execute(
        """
        SELECT COALESCE(SUM(Amount_Paid), 0) AS total
        FROM fees_feestransactions
        WHERE Stud_ID = %s AND Type = %s AND AcademicYear = %s
        """,
        (stud_id, fee_type, academic_year),
    )
    paid = safe_float((cursor.fetchone() or {}).get("total"))

    concession_sql = f"""
        SELECT COALESCE(SUM(Amount), 0) AS total
        FROM fee_consessions
        WHERE Stud_ID = %s AND Feetype = %s AND AcademicYear = %s
          AND {active_concession_sql()}
    """
    concession_params: list[Any] = [stud_id, fee_type, academic_year]
    if exclude_concession_id is not None:
        concession_sql += " AND id <> %s"
        concession_params.append(exclude_concession_id)
    cursor.execute(concession_sql, tuple(concession_params))
    concession = safe_float((cursor.fetchone() or {}).get("total"))

    return {
        "student": student,
        "expected": expected,
        "paid": paid,
        "concession": concession,
        "balance": max(expected - paid - concession, 0.0),
    }


def get_school_profile(cursor) -> Dict[str, Any]:
    try:
        cursor.execute("SELECT * FROM school_profile WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
    except Exception:
        row = {}

    logo_bytes = row.get("logo")
    return {
        "school_name": row.get("school_name") or "",
        "sub_line": row.get("sub_line") or "",
        "address_line1": row.get("address_line1") or "",
        "address_line2": row.get("address_line2") or "",
        "address_line3": row.get("address_line3") or "",
        "contact_info": row.get("contact_info") or "",
        "receipt_note": row.get("receipt_note") or "",
        "signature_left": row.get("signature_left") or "Received By",
        "signature_center": row.get("signature_center") or "Authorized Signatory",
        "signature_right": row.get("signature_right") or "",
        "logo_base64": base64.b64encode(logo_bytes).decode("ascii") if logo_bytes else "",
    }

def _effective_fee_amounts(cursor, stud_id: str, course: str, academic_year: str,
                           seat_type: str = "", is_hostler: bool = False, *,
                           installment_counts: dict | None = None) -> Dict[str, float]:
    """Student overrides win; eligible class defaults fill any missing fee heads."""
    cursor.execute("""
        SELECT s.Type, s.Amount
        FROM fees_studentfeesstructure s
        WHERE s.Stud_ID = %s
          AND s.AcademicYear = %s
          AND EXISTS (
              SELECT 1 FROM fees_feestructure fs
              WHERE fs.Course = s.Course AND fs.Type = s.Type
                AND fs.AcademicYear = s.AcademicYear
                AND COALESCE(fs.AddToDue, 0) = 1
                AND (
                    COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                    OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND %s = 1)
                    OR TRIM(fs.StudSeatType) = %s
                )
          )
    """, (stud_id, academic_year, 1 if is_hostler else 0, seat_type))
    amounts = {row["Type"]: safe_float(row["Amount"]) for row in cursor.fetchall()}
    cursor.execute("""
        SELECT Type, Amount, AddToDue, StudSeatType, Installments
        FROM fees_feestructure
        WHERE Course = %s AND AcademicYear = %s AND AddToDue = 1
        ORDER BY ID
    """, (course, academic_year))
    for row in cursor.fetchall():
        target_seat = (row.get("StudSeatType") or "ALL").strip()
        eligible = (target_seat.upper() == "ALL"
                    or (target_seat.lower() == "hostel" and is_hostler)
                    or (seat_type and target_seat == seat_type))
        if eligible and row["Type"] not in amounts:
            amounts[row["Type"]] = safe_float(row["Amount"])
        if eligible and installment_counts is not None:
            installment_counts.setdefault(row["Type"], row.get("Installments") or 1)
    return amounts


@router.get("/api/feepayment/students")
def get_students(course: str = Query(...), section: str = Query(...), user: dict = Depends(require_fee_payment_access)):
    """Returns list of students for a given course and section."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_transaction_extensions(conn)
        cursor.execute("""
            SELECT Stud_ID, Stud_Name, AdmnNo, Father_Name, Mother_Name, MobileNumber
            FROM studfulldetails 
            WHERE Course = %s AND Section = %s AND COALESCE(Deactive, 0) = 0
            ORDER BY Stud_Name
        """, (course, section))
        students = cursor.fetchall()
        return {"status": "success", "students": students}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

@router.get("/api/feepayment/summary")
def get_fee_summary(stud_id: str = Query(...), academic_year: str = Query(default=""), user: dict = Depends(require_fee_payment_access)):
    """Returns fee balances and transaction history for a student."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_transaction_extensions(conn)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Current academic year is not configured")

        cursor.execute("""
            SELECT Stud_ID, Stud_Name, Course, Section, Seattype, Hostler, MobileNumber
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
        """, (stud_id,))
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        seat_type = student.get("Seattype") or ""
        is_hostler = _is_hostler(student.get("Hostler"))
        installment_counts = {}
        fee_map = _effective_fee_amounts(cursor, stud_id, student["Course"], resolved_year,
                                         seat_type, is_hostler, installment_counts=installment_counts)

        fee_data = []
        for fee_type, expected in fee_map.items():

            # Paid Amount
            cursor.execute("""
                SELECT SUM(Amount_Paid) as Tot 
                FROM fees_feestransactions 
                WHERE Stud_ID = %s AND Type = %s AND AcademicYear = %s
            """, (stud_id, fee_type, resolved_year))
            paid_res = cursor.fetchone()
            paid = safe_float(paid_res["Tot"]) if paid_res else 0.0
            
            # Concession Amount (Note: Table spelling fee_consessions)
            cursor.execute(f"""
                SELECT SUM(Amount) as Tot 
                FROM fee_consessions 
                WHERE Stud_ID = %s AND Feetype = %s AND AcademicYear = %s
                  AND {active_concession_sql()}
            """, (stud_id, fee_type, resolved_year))
            conc_res = cursor.fetchone()
            concession = safe_float(conc_res["Tot"]) if conc_res else 0.0
            
            balance = expected - paid - concession
            count, next_number, next_amount = installment_position(
                expected, paid, concession, installment_counts.get(fee_type, 1)
            )
            
            fee_data.append({
                "FeeType": fee_type,
                "TotalFee": expected,
                "Paid": paid,
                "Concession": concession,
                "Balance": balance,
                "Installments": count,
                "NextInstallment": next_number,
                "NextInstallmentAmount": next_amount,
            })

        fee_data.sort(key=lambda row: row["FeeType"])
            
        # 3. Fetch Transaction History
        cursor.execute("""
            SELECT ID, Amount_Paid, On_Date, Type, Details, Time, PaidBy, Payment_Mode, Ack_Number, Fee_Reciept_No
            FROM fees_feestransactions
            WHERE Stud_ID = %s AND AcademicYear = %s
            ORDER BY ID DESC
        """, (stud_id, resolved_year))
        history = cursor.fetchall()
        
        return {
            "status": "success", 
            "student": {
                "stud_id": student.get("Stud_ID") or stud_id,
                "name": student.get("Stud_Name") or "",
                "course": student.get("Course") or "",
                "section": student.get("Section") or "",
                "mobile": student.get("MobileNumber") or "",
            },
            "fee_data": fee_data,
            "transaction_history": history
        }
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

@router.get("/api/feepayment/receipt/{receipt_no}")
def get_fee_receipt(receipt_no: int, academic_year: Optional[str] = None, user: dict = Depends(require_fee_payment_access)):
    """Returns a full receipt payload for reprint by receipt number."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        sql = """
            SELECT ID, Stud_ID, ST_Name, Course, Section, Amount_Paid, On_Date, Type, Details, Time, PaidBy,
                   Payment_Mode, Ack_Number, AcademicYear, Fee_Reciept_No, ConcessionSnapshot
            FROM fees_feestransactions
            WHERE Fee_Reciept_No = %s
        """
        params = [receipt_no]
        if academic_year:
            sql += " AND AcademicYear = %s"
            params.append(academic_year)
        sql += " ORDER BY ID ASC"
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall()
        if not rows:
            raise HTTPException(status_code=404, detail="Receipt not found")

        first = rows[0]
        stud_id = first["Stud_ID"]
        course = first.get("Course") or ""
        section = first.get("Section") or ""
        ay = first.get("AcademicYear") or academic_year or ""
        min_id = min(row["ID"] for row in rows)

        cursor.execute("""
            SELECT Stud_Name, Father_Name, Mother_Name, AdmnNo, Course, Section, MobileNumber, Seattype, Hostler
            FROM studfulldetails
            WHERE Stud_ID = %s
            LIMIT 1
        """, (stud_id,))
        student_row = cursor.fetchone() or {}

        structure_map = _effective_fee_amounts(
            cursor, stud_id, course or student_row.get("Course") or "", ay,
            str(student_row.get("Seattype") or ""),
            _is_hostler(student_row.get("Hostler")),
        )

        snapshot = first.get("ConcessionSnapshot")
        if snapshot is None:
            concession_map = _active_concession_totals(cursor, stud_id, ay)
        else:
            concession_map = json.loads(snapshot) if isinstance(snapshot, (str, bytes)) else snapshot

        cursor.execute("""
            SELECT Type, SUM(Amount_Paid) AS Tot
            FROM fees_feestransactions
            WHERE Stud_ID = %s AND AcademicYear = %s AND ID < %s
            GROUP BY Type
        """, (stud_id, ay, min_id))
        paid_before_rows = cursor.fetchall()
        paid_before_map = {row["Type"]: safe_float(row["Tot"]) for row in paid_before_rows}

        cursor.execute("""
            SELECT Type, SUM(Amount_Paid) AS Tot
            FROM fees_feestransactions
            WHERE Stud_ID = %s AND AcademicYear = %s AND ID <= %s
            GROUP BY Type
        """, (stud_id, ay, max(row["ID"] for row in rows)))
        paid_upto_rows = cursor.fetchall()
        paid_upto_map = {row["Type"]: safe_float(row["Tot"]) for row in paid_upto_rows}

        receipt_items = []
        grouped_paid = {}
        for row in rows:
            grouped_paid[row["Type"]] = grouped_paid.get(row["Type"], 0.0) + safe_float(row["Amount_Paid"])

        for fee_type, paid_now in grouped_paid.items():
            expected = safe_float(structure_map.get(fee_type))
            concession = safe_float(concession_map.get(fee_type))
            paid_before = safe_float(paid_before_map.get(fee_type))
            before_balance = max(expected - concession - paid_before, 0.0) if fee_type in structure_map else 0.0
            after_balance = max(before_balance - paid_now, 0.0) if fee_type in structure_map else 0.0
            receipt_items.append({
                "fee_type": fee_type,
                "before_balance": before_balance,
                "paid_now": paid_now,
                "after_balance": after_balance,
            })

        # Match the ledger: clamp each eligible fee head separately. Fine or
        # non-dues payments must not reduce another fee head's outstanding amount.
        before_outstanding = sum(
            max(expected - safe_float(concession_map.get(fee_type))
                - safe_float(paid_before_map.get(fee_type)), 0.0)
            for fee_type, expected in structure_map.items()
        )
        after_outstanding = sum(
            max(expected - safe_float(concession_map.get(fee_type))
                - safe_float(paid_upto_map.get(fee_type)), 0.0)
            for fee_type, expected in structure_map.items()
        )

        fine_total = sum(
            safe_float(item["paid_now"])
            for item in receipt_items
            if str(item["fee_type"]).lower().startswith("fine")
        )
        fee_paid_total = sum(safe_float(item["paid_now"]) for item in receipt_items) - fine_total
        school_profile = get_school_profile(cursor)

        return {
            "status": "success",
            "receipt": {
                "receipt_no": receipt_no,
                "profile": school_profile,
                "student": {
                    "stud_id": stud_id,
                    "name": student_row.get("Stud_Name") or first.get("ST_Name") or "Unknown",
                    "father_name": student_row.get("Father_Name") or "",
                    "mother_name": student_row.get("Mother_Name") or "",
                    "mobile": student_row.get("MobileNumber") or "",
                    "admn_no": student_row.get("AdmnNo") or "",
                    "course": student_row.get("Course") or course,
                    "section": student_row.get("Section") or section,
                    "academic_year": ay,
                },
                "payment": {
                    "date": str(first.get("On_Date") or "")[:10],
                    "time": first.get("Time") or "",
                    "paid_by": first.get("PaidBy") or "",
                    "payment_mode": first.get("Payment_Mode") or first.get("PaidBy") or "",
                    "ack_number": first.get("Ack_Number") or "",
                    "remarks": first.get("Details") or "",
                    "fee_paid": fee_paid_total,
                    "fine_amount": fine_total,
                    "total_collected": fee_paid_total + fine_total,
                    "before_outstanding": before_outstanding,
                    "after_outstanding": after_outstanding,
                    "status": "Partially Paid" if after_outstanding > 0 else "Paid",
                },
                "items": receipt_items,
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

class PaymentItem(BaseModel):
    fee_type: str
    amount: float = Field(ge=0, allow_inf_nan=False)

class PaymentPayload(BaseModel):
    stud_id: str
    course: str
    section: str
    academic_year: str = ""
    date: str
    time: str
    paid_by: str
    payment_mode: str = "Cash"
    ack_number: str = ""
    details: str
    fine_amount: float = Field(ge=0, allow_inf_nan=False)
    fine_type: str
    payments: List[PaymentItem]

    @model_validator(mode="after")
    def require_positive_payment(self):
        if self.fine_amount <= 0 and not any(item.amount > 0 for item in self.payments):
            raise ValueError("At least one positive fee payment or fine is required")
        return self

RECEIPT_SMS_RESENDABLE = {"sent", "delivered", "failed", "rejected", "invalid_number", "no_mobile_number", "no_device"}


class ReceiptSmsRequest(BaseModel):
    previous_message_uuid: str = Field(default="", pattern=r"^(?:[a-f0-9]{32})?$")


@router.post("/api/feepayment/receipt/{receipt_no}/send-sms")
def send_fee_receipt_sms(receipt_no: int, payload: ReceiptSmsRequest | None = None,
                         user: dict = Depends(require_fee_payment_access)):
    from anyio import from_thread
    from SmsBridgeRouter import QueueSmsPayload, SmsRecipientPayload, _mobile_status, _normalize_mobile, _queue_messages

    saved = get_fee_receipt(receipt_no, user=user)["receipt"]
    request_id = f"fee-receipt-{receipt_no}"
    if payload and payload.previous_message_uuid:
        previous = fee_receipt_sms_status(receipt_no, user=user)
        if (previous.get("message_uuid") != payload.previous_message_uuid
                or previous.get("status") not in RECEIPT_SMS_RESENDABLE):
            raise HTTPException(409, "The receipt SMS status changed. Check its latest status before resending.")
        request_id += f"-{payload.previous_message_uuid}"
    student = saved["student"]
    mobile = _normalize_mobile(student["mobile"])
    if _mobile_status(mobile) != "queued":
        raise HTTPException(422, "Add a valid registered mobile number to the student record.")
    total = saved["payment"]["total_collected"]
    body = f"Fee payment received for {student['name']}. Amount: Rs. {total:.2f}. Receipt: {receipt_no}."
    result = from_thread.run(lambda: _queue_messages(QueueSmsPayload(
        require_live=True, client_request_id=request_id, batch_label=f"Fee Receipt {receipt_no}",
        recipients=[SmsRecipientPayload(
            recipient_name=student["father_name"] or student["mother_name"] or student["name"],
            mobile_number=mobile, message_body=body, reference_id=str(receipt_no),
        )],
    ), user, request_owner="fee-receipt"))
    sms = result["messages"][0]
    return {"status": sms["status"], "message_uuid": sms["message_uuid"]}


@router.get("/api/feepayment/receipt/{receipt_no}/sms-status")
def fee_receipt_sms_status(receipt_no: int, user: dict = Depends(require_fee_payment_access)):
    from SmsBridgeRouter import _ensure_bridge_tables

    conn = get_db_connection()
    if not conn:
        raise HTTPException(503, "Receipt SMS status unavailable")
    try:
        _ensure_bridge_tables(conn)
        with conn.cursor(dictionary=True) as cursor:
            sql = """SELECT status, ack_message, message_uuid FROM sms_bridge_messages
                     WHERE reference_id=%s AND batch_label=%s"""
            args = [str(receipt_no), f"Fee Receipt {receipt_no}"]
            if user.get("role") != "admin":
                sql += " AND sender_id=%s"
                args.append(user.get("id"))
            cursor.execute(sql + " ORDER BY id DESC LIMIT 1", tuple(args))
            return cursor.fetchone() or {}
    finally:
        conn.close()


@router.post("/api/feepayment/process-payment")
def process_payment(payload: PaymentPayload, user: dict = Depends(require_fee_payment_access)):
    """Processes a fee payment, atomic insert across transactions."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        ensure_fee_counters_table(conn)
        ensure_fee_transaction_extensions(conn)
        # Schema/counter reads may already have opened a REPEATABLE READ snapshot.
        # After waiting for the student lock, balances must include the payment
        # committed by the previous lock holder, rather than that stale snapshot.
        conn.commit()
        conn.start_transaction(isolation_level="READ COMMITTED")
        resolved_year = (payload.academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Current academic year is not configured")

        # ── Step 1: Validate student exists ──────────────────────────────────────
        cursor.execute(
            "SELECT Stud_Name FROM studfulldetails WHERE Stud_ID = %s LIMIT 1",
            (payload.stud_id,),
        )
        s_res = cursor.fetchone()
        if not s_res:
            raise HTTPException(status_code=404, detail="Student not found")
        st_name = s_res["Stud_Name"]

        # ── Step 2: Lock the student row for the duration of this transaction ────
        # SELECT … FOR UPDATE acquires an InnoDB row-level X-lock.
        # Any concurrent process_payment call for the SAME student will block here
        # until we commit, preventing double-payment and race conditions on balances.
        cursor.execute(
            "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID = %s FOR UPDATE",
            (payload.stud_id,),
        )
        cursor.fetchone()  # consume the result set; required before the next execute()

        requested_by_type: Dict[str, float] = {}
        for p in payload.payments:
            if p.amount > 0:
                requested_by_type[p.fee_type] = requested_by_type.get(p.fee_type, 0.0) + safe_float(p.amount)

        for fee_type, amount in requested_by_type.items():
            fee_position = _get_student_fee_position(
                cursor,
                payload.stud_id,
                fee_type,
                resolved_year,
            )
            if fee_position["expected"] <= 0:
                raise HTTPException(status_code=400, detail=f"No fee structure found for {fee_type}.")
            if amount > fee_position["balance"] + 0.01:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"{fee_type} payment exceeds concession-adjusted balance. "
                        f"Balance: {fee_position['balance']:.2f}, paying: {amount:.2f}."
                    ),
                )

        # ── Step 3: Atomic receipt number & transaction ID ───────────────────────
        # _next_fee_counter uses LAST_INSERT_ID(value+1) which holds an X-lock on
        # the fee_counters row — guaranteed unique values even across concurrent
        # payments for different students.
        receipt_no = _next_fee_counter(cursor, "receipt_no")
        next_id    = _next_fee_counter(cursor, "transaction_id")
        payment_mode = (payload.payment_mode or "Cash").strip() or "Cash"
        ack_number = (payload.ack_number or "").strip()
        concession_snapshot = json.dumps(_active_concession_totals(cursor, payload.stud_id, resolved_year))

        # ── Step 4: Insert fee rows ───────────────────────────────────────────────
        for p in payload.payments:
            if p.amount <= 0:
                continue
            cursor.execute("""
                INSERT INTO fees_feestransactions
                    (ID, Stud_ID, ST_Name, Course, Section, Amount_Paid, On_Date,
                     Type, Details, Time, PaidBy, Payment_Mode, Ack_Number, AcademicYear, Fee_Reciept_No,
                     ConcessionSnapshot)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (next_id, payload.stud_id, st_name, payload.course, payload.section,
                  p.amount, payload.date, p.fee_type, payload.details, payload.time,
                  payload.paid_by, payment_mode, ack_number, resolved_year, receipt_no, concession_snapshot))
            next_id = _next_fee_counter(cursor, "transaction_id")

        # fine if any
        if payload.fine_amount > 0:
            fine_desc = f"Fine : {payload.fine_type}" if payload.fine_type else "Fine"
            cursor.execute("""
                INSERT INTO fees_feestransactions
                    (ID, Stud_ID, ST_Name, Course, Section, Amount_Paid, On_Date,
                     Type, Details, Time, PaidBy, Payment_Mode, Ack_Number, AcademicYear, Fee_Reciept_No,
                     ConcessionSnapshot)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (next_id, payload.stud_id, st_name, payload.course, payload.section,
                  payload.fine_amount, payload.date, fine_desc, payload.details, payload.time,
                  payload.paid_by, payment_mode, ack_number, resolved_year, receipt_no, concession_snapshot))
            # next_id not needed after the last insert

        log_fee_audit(
            cursor,
            user,
            action="PROCESS_PAYMENT",
            entity_type="fees_receipt",
            entity_id=str(receipt_no),
            stud_id=payload.stud_id,
            course=payload.course,
            section=payload.section,
            academic_year=resolved_year,
            amount=sum(p.amount for p in payload.payments) + payload.fine_amount,
            receipt_no=str(receipt_no),
            remarks=payload.details,
            payload={
                "payments": [p.model_dump() for p in payload.payments],
                "fine_amount": payload.fine_amount,
                "fine_type": payload.fine_type,
                "paid_by": payload.paid_by,
                "payment_mode": payment_mode,
                "ack_number": ack_number,
                "date": payload.date,
                "time": payload.time,
            },
        )
            
        # Notification setup must never prevent a valid fee payment. Schema is
        # installed in maintenance, not in this financial transaction.
        queue_id = None
        cursor.execute("SAVEPOINT whatsapp_notification")
        try:
            queue_id = WhatsAppFees.enqueue_fee(
                cursor, payload.stud_id, "payment",
                [st_name, f"{sum(p.amount for p in payload.payments) + payload.fine_amount:.2f}", str(receipt_no)],
                str(receipt_no), user.get("username", ""))
        except Exception:
            cursor.execute("ROLLBACK TO SAVEPOINT whatsapp_notification")
            logging.getLogger(__name__).warning("Fee notification could not be queued; payment retained")
        conn.commit()
        try:
            whatsapp_status = WhatsAppFees.dispatch_fee(conn, queue_id)
        except Exception:
            logging.getLogger(__name__).exception("Fee WhatsApp dispatch deferred")
            whatsapp_status = "waiting"
        return {
            "status": "success",
            "message": "Transaction successful",
            "receipt_no": receipt_no,
            "whatsapp_status": whatsapp_status
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

@router.get("/api/feepayment/structure")
def get_fee_structure(course: str = Query(...), academic_year: str = Query(default=""), user: dict = Depends(require_roles('admin', 'cashier'))):
    """Returns general fee structure for a course."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Current academic year is not configured")
        cursor.execute("""
            SELECT ID, Type, Amount, AddToDue, StudSeatType, AcademicYear, Installments
            FROM fees_feestructure 
            WHERE Course = %s AND AcademicYear = %s
        """, (course, resolved_year))
        structure = cursor.fetchall()
        return {"status": "success", "structure": structure}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

class FeeStructureItem(BaseModel):
    course: str
    fee_type: str
    amount: float
    academic_year: str
    seat_type: str = "ALL"
    add_to_due: bool = True
    installments: int = Field(default=1, ge=1, le=24)


class FeeStructureBulkItem(BaseModel):
    courses: List[str]
    fee_type: str
    amount: float
    academic_year: str
    seat_type: str = "ALL"
    add_to_due: bool = True
    installments: int = Field(default=1, ge=1, le=24)


def _insert_fee_structure_item(conn, item: FeeStructureItem, user: dict) -> dict[str, Any]:
    cursor = conn.cursor(dictionary=True)
    try:
        ensure_fee_audit_table(conn)
        if item.amount < 0:
            raise HTTPException(status_code=400, detail="Amount cannot be negative")

        cursor.execute(
            """
            SELECT ID FROM fees_feestructure
            WHERE Course = %s AND Type = %s AND AcademicYear = %s AND StudSeatType = %s
            """,
            (item.course, item.fee_type, item.academic_year, item.seat_type),
        )
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail=f"Fee type already exists for {item.course} ({item.academic_year}, {item.seat_type})")

        cursor.execute("SELECT MAX(ID) as m_id FROM fees_feestructure")
        m_res = cursor.fetchone()
        next_structure_id = (m_res["m_id"] or 0) + 1

        cursor.execute("SELECT MAX(ID) as id_max FROM fees_account2")
        acc_res = cursor.fetchone()
        next_acc_id = (acc_res["id_max"] or 0) + 1

        cursor.execute(
            """
            INSERT INTO fees_feestructure (ID, Course, Type, Amount, AddToDue, StudSeatType, AcademicYear, Installments)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                next_structure_id,
                item.course,
                item.fee_type,
                item.amount,
                1 if item.add_to_due else 0,
                item.seat_type,
                item.academic_year,
                item.installments,
            ),
        )

        cursor.execute(
            """
            INSERT INTO fees_account2 (ID, Course, Type, Amount)
            VALUES (%s, %s, %s, %s)
            """,
            (next_acc_id, item.course, item.fee_type, 0),
        )

        if item.seat_type == "ALL":
            cursor.execute("SELECT Stud_ID, Stud_Name, Section FROM studfulldetails WHERE Course = %s", (item.course,))
        elif item.seat_type == "Hostel":
            cursor.execute("SELECT Stud_ID, Stud_Name, Section FROM studfulldetails WHERE Course = %s AND Hostler = 1", (item.course,))
        else:
            cursor.execute("SELECT Stud_ID, Stud_Name, Section FROM studfulldetails WHERE Course = %s AND Seattype = %s", (item.course, item.seat_type))

        students = cursor.fetchall()

        cursor.execute("SELECT MAX(ID) as m_id FROM fees_studentfeesstructure")
        s_res = cursor.fetchone()
        next_stud_fee_id = (s_res["m_id"] or 0) + 1

        for s in students:
            cursor.execute(
                """
                INSERT INTO fees_studentfeesstructure (ID, Course, Section, Stud_ID, STName, Type, Amount, AcademicYear)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    next_stud_fee_id,
                    item.course,
                    s["Section"],
                    s["Stud_ID"],
                    s["Stud_Name"],
                    item.fee_type,
                    item.amount,
                    item.academic_year,
                ),
            )
            next_stud_fee_id += 1

        log_fee_audit(
            cursor,
            user,
            action="ADD_FEE_TYPE",
            entity_type="fee_structure",
            entity_id=str(next_structure_id),
            course=item.course,
            academic_year=item.academic_year,
            fee_type=item.fee_type,
            amount=item.amount,
            remarks=f"Applied to {len(students)} students; seat type {item.seat_type}; add_to_due={item.add_to_due}",
            payload=item.model_dump(),
        )

        conn.commit()
        return {
            "course": item.course,
            "structure_id": next_structure_id,
            "account_id": next_acc_id,
            "student_rows": len(students),
            "message": f"Added fee type and applied to {len(students)} students.",
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()

@router.post("/api/feepayment/add-structure-item")
def add_structure_item(item: FeeStructureItem, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Adds a fee type to course structure and applies to all students."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        result = _insert_fee_structure_item(conn, item, user)
        return {"status": "success", "message": result["message"], "course": result["course"], "student_rows": result["student_rows"]}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'conn' in locals() and conn: conn.close()


@router.post("/api/feepayment/add-structure-item-bulk")
def add_structure_item_bulk(item: FeeStructureBulkItem, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Adds a fee type to multiple courses in one request."""
    if not item.courses:
        raise HTTPException(status_code=400, detail="At least one course is required")
    if item.amount < 0:
        raise HTTPException(status_code=400, detail="Amount cannot be negative")

    results: list[dict[str, Any]] = []
    failed: list[dict[str, str]] = []

    for course in item.courses:
        conn = get_db_connection()
        if not conn:
            failed.append({"course": course, "error": "Database connection failed"})
            continue
        try:
            single_item = FeeStructureItem(
                course=course,
                fee_type=item.fee_type,
                amount=item.amount,
                academic_year=item.academic_year,
                seat_type=item.seat_type,
                add_to_due=item.add_to_due,
                installments=item.installments,
            )
            result = _insert_fee_structure_item(conn, single_item, user)
            results.append(result)
        except Exception as exc:
            failed.append({"course": course, "error": str(exc)})
        finally:
            conn.close()

    if not results:
        raise HTTPException(status_code=500, detail="Fee type could not be added to any class.")

    return {
        "status": "success",
        "message": f"Added fee type to {len(results)} class(es).",
        "results": results,
        "failed": failed,
        "total_students": sum(int(row.get("student_rows") or 0) for row in results),
    }

@router.delete("/api/feepayment/delete-structure-item")
def delete_structure_item(course: str = Query(...), fee_type: str = Query(...), academic_year: str = Query(...), user: dict = Depends(require_roles('admin', 'cashier'))):
    """Deletes a fee type from course structure and student records."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        cursor.execute(
            "SELECT COUNT(*) AS total FROM fees_studentfeesstructure WHERE Course = %s AND Type = %s AND AcademicYear = %s",
            (course, fee_type, academic_year),
        )
        linked_students = int((cursor.fetchone() or {}).get("total") or 0)
        cursor.execute(
            """
            SELECT *
            FROM fees_feestransactions
            WHERE Course = %s AND Type = %s AND AcademicYear = %s
            """,
            (course, fee_type, academic_year),
        )
        linked_transactions = cursor.fetchall() or []
        
        # 1. Delete from general structure
        cursor.execute("""
            DELETE FROM fees_feestructure 
            WHERE Course = %s AND Type = %s AND AcademicYear = %s
        """, (course, fee_type, academic_year))
        
        # 2. Delete from student specific structure
        cursor.execute("""
            DELETE FROM fees_studentfeesstructure 
            WHERE Course = %s AND Type = %s AND AcademicYear = %s
        """, (course, fee_type, academic_year))

        # 3. Delete from fees_account2
        cursor.execute("""
            DELETE FROM fees_account2
            WHERE Course = %s AND Type = %s
        """, (course, fee_type))
        
        # 4. Delete from transactions (DESTRUCTIVE - following legacy logic)
        cursor.execute("""
            DELETE FROM fees_feestransactions 
            WHERE Course = %s AND Type = %s AND AcademicYear = %s
        """, (course, fee_type, academic_year))

        for transaction in linked_transactions:
            log_fee_audit(
                cursor,
                user,
                action="DELETE_TRANSACTION",
                entity_type="transaction",
                entity_id=str(transaction.get("ID") or ""),
                stud_id=transaction.get("Stud_ID"),
                course=transaction.get("Course"),
                section=transaction.get("Section"),
                academic_year=transaction.get("AcademicYear"),
                fee_type=transaction.get("Type"),
                amount=safe_float(transaction.get("Amount_Paid")),
                receipt_no=str(transaction.get("Fee_Reciept_No") or ""),
                remarks=f"Deleted by fee type deletion: {fee_type}",
                payload={"source_action": "DELETE_FEE_TYPE", "deleted_transaction": transaction},
            )

        log_fee_audit(
            cursor,
            user,
            action="DELETE_FEE_TYPE",
            entity_type="fee_structure",
            course=course,
            academic_year=academic_year,
            fee_type=fee_type,
            remarks=f"Deleted fee type across structure, student fees, account head, and {len(linked_transactions)} transactions for {linked_students} student rows.",
            payload={
                "course": course,
                "fee_type": fee_type,
                "academic_year": academic_year,
                "linked_student_rows": linked_students,
                "deleted_transaction_count": len(linked_transactions),
                "deleted_transactions": linked_transactions,
            },
        )
        
        conn.commit()
        return {"status": "success", "message": "Fee type deleted from all records."}
        
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

class StudentFeeUpdate(BaseModel):
    stud_id: str
    fee_type: str
    amount: float
    academic_year: str


class StudentFeeRowUpdate(BaseModel):
    fee_type: str
    amount: float
    academic_year: str

@router.post("/api/feepayment/update-student-fee")
def update_student_fee(item: StudentFeeUpdate, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Updates a specific student's fee amount."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        if item.amount < 0:
            raise HTTPException(status_code=400, detail="Amount cannot be negative")
        cursor.execute("""
            UPDATE fees_studentfeesstructure 
            SET Amount = %s 
            WHERE Stud_ID = %s AND Type = %s AND AcademicYear = %s
        """, (item.amount, item.stud_id, item.fee_type, item.academic_year))
        
        if cursor.rowcount == 0:
             raise HTTPException(status_code=404, detail="Student fee record not found")

        log_fee_audit(
            cursor,
            user,
            action="UPDATE_STUDENT_FEE",
            entity_type="student_fee",
            stud_id=item.stud_id,
            academic_year=item.academic_year,
            fee_type=item.fee_type,
            amount=item.amount,
            payload=item.model_dump(),
        )
             
        conn.commit()
        return {"status": "success", "message": "Student fee amount updated."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()


@router.put("/api/feepayment/student-fee/{record_id}")
def update_student_fee_row(record_id: int, item: StudentFeeRowUpdate, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Updates a specific student fee row by record id, including fee type."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        if item.amount < 0:
            raise HTTPException(status_code=400, detail="Amount cannot be negative")
        cursor.execute("SELECT Stud_ID, Course, Section FROM fees_studentfeesstructure WHERE ID = %s LIMIT 1", (record_id,))
        existing = cursor.fetchone() or {}
        cursor.execute(
            """
            UPDATE fees_studentfeesstructure
            SET Type = %s, Amount = %s
            WHERE ID = %s AND AcademicYear = %s
            """,
            (item.fee_type, item.amount, record_id, item.academic_year),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Student fee record not found")
        log_fee_audit(
            cursor,
            user,
            action="UPDATE_STUDENT_FEE_ROW",
            entity_type="student_fee",
            entity_id=str(record_id),
            stud_id=existing.get("Stud_ID"),
            course=existing.get("Course"),
            section=existing.get("Section"),
            academic_year=item.academic_year,
            fee_type=item.fee_type,
            amount=item.amount,
            payload=item.model_dump(),
        )
        conn.commit()
        return {"status": "success", "message": "Student fee row updated."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        if 'conn' in locals() and conn:
            conn.close()

class ConcessionPayload(ConcessionTerms):
    stud_id: str
    course: str
    fee_type: str
    academic_year: str


class ConcessionUpdatePayload(ConcessionTerms):
    pass


def _concession_terms(row):
    return {
        "mode": row.get("ConcessionMode") or "amount",
        "amount": safe_float(row.get("ConcessionValue") if row.get("ConcessionValue") is not None else row.get("Amount")),
        "valid_from": row.get("ValidFrom"),
        "valid_to": row.get("ValidTo"),
        "approval_required": bool(row.get("ApprovalRequired")),
        "approval_status": row.get("ApprovalStatus") or "approved",
    }


def _lock_fee_student(cursor, stud_id):
    cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE Stud_ID = %s FOR UPDATE", (stud_id,))
    if not _fetchone_and_drain(cursor):
        raise HTTPException(404, "Student not found.")


def _lock_concession(cursor, concession_id):
    cursor.execute("SELECT Stud_ID FROM fee_consessions WHERE id = %s", (concession_id,))
    target = _fetchone_and_drain(cursor)
    if not target:
        raise HTTPException(404, "Concession not found.")
    _lock_fee_student(cursor, target["Stud_ID"])
    cursor.execute("SELECT * FROM fee_consessions WHERE id = %s FOR UPDATE", (concession_id,))
    existing = _fetchone_and_drain(cursor)
    if not existing:
        raise HTTPException(404, "Concession not found.")
    return existing


def _resolve_concession(cursor, payload, user, student_id, fee_type, year, existing=None):
    existing = existing or {}
    previous = _concession_terms(existing)
    if existing:
        # The web editor historically sent a currency amount and remarks only.
        # Preserve advanced settings and interpret an unchanged legacy amount as a remarks-only edit.
        supplied = payload.model_dump(exclude_unset=True)
        if "mode" not in supplied and previous["mode"] == "percentage":
            if money(payload.amount) != money(existing.get("Amount")):
                raise HTTPException(400, "Use the advanced editor to change a percentage concession.")
            supplied["amount"] = previous["amount"]
        values = {**previous, "approval_status": None, **supplied}
        if values["valid_from"] and values["valid_to"] and values["valid_from"] > values["valid_to"]:
            raise HTTPException(400, "Valid From must be on or before Valid To.")
        payload = ConcessionTerms.model_construct(**{
            "remarks1": payload.remarks1, "remarks2": payload.remarks2, **values
        })

    position = _get_student_fee_position(cursor, student_id, fee_type, year,
                                         exclude_concession_id=existing.get("id"))
    if position["expected"] <= 0:
        raise HTTPException(400, f"No fee structure found for {fee_type}.")

    required, decision, approver = approval_decision(payload, existing, user)
    same_terms = existing and all(
        getattr(payload, field) == previous[field] for field in ("mode", "amount", "valid_from", "valid_to")
    )
    if existing and previous["approval_required"] and previous["approval_status"] == "approved":
        if not same_terms and user.get("role") != "admin":
            raise HTTPException(403, "Only ERP administrators can change approved concession terms.")
    preserve = same_terms and required == previous["approval_required"] and payload.approval_status is None
    if preserve:
        decision, approver = previous["approval_status"], existing.get("ApprovedBy")
        amount = money(existing.get("Amount"))
    else:
        amount = concession_amount(payload.amount, payload.mode, position["expected"])
    if amount <= 0:
        raise HTTPException(400, "The concession must be worth at least 0.01.")

    if decision == "approved" and not preserve:
        # Reserve approved credits with overlapping validity against the remaining charge.
        cursor.execute("""
            SELECT COALESCE(SUM(Amount), 0) AS total FROM fee_consessions
            WHERE Stud_ID=%s AND Feetype=%s AND AcademicYear=%s AND ApprovalStatus='approved'
              AND (%s IS NULL OR id <> %s)
              AND (ValidFrom IS NULL OR %s IS NULL OR ValidFrom <= %s)
              AND (ValidTo IS NULL OR ValidTo >= GREATEST(CURRENT_DATE, COALESCE(%s, CURRENT_DATE)))
        """, (student_id, fee_type, year, existing.get("id"), existing.get("id"),
              payload.valid_to, payload.valid_to, payload.valid_from))
        committed = money((_fetchone_and_drain(cursor) or {}).get("total"))
        maximum = max(0, money(position["expected"]) - money(position["paid"]) - committed)
        if amount > maximum:
            raise HTTPException(400, f"Concession exceeds the pending amount. Maximum: {maximum:.2f}.")
    approved_at = existing.get("ApprovedAt") if preserve else datetime.utcnow() if approver else None
    columns = (amount, payload.mode, money(payload.amount), payload.valid_from, payload.valid_to,
               required, decision, approver, approved_at)
    audit = {**payload.model_dump(mode="json"), "approval_required": required, "approval_status": decision,
             "approved_by": approver, "credit": str(amount)}
    return position["student"], columns, audit


def _concession_response_row(cursor, row: Dict[str, Any]) -> Dict[str, Any]:
    position = _get_student_fee_position(
        cursor,
        row.get("Stud_ID"),
        row.get("Feetype"),
        row.get("AcademicYear"),
    )
    edit_position = _get_student_fee_position(
        cursor,
        row.get("Stud_ID"),
        row.get("Feetype"),
        row.get("AcademicYear"),
        exclude_concession_id=row.get("id"),
    )
    student = position["student"]
    return {
        "id": row.get("id"),
        "Stud_ID": row.get("Stud_ID"),
        "STName": row.get("STName") or row.get("Stud_Name") or student.get("Stud_Name"),
        "Stud_Name": row.get("STName") or row.get("Stud_Name") or student.get("Stud_Name"),
        "Course": row.get("Course") or student.get("Course"),
        "Section": row.get("Section") or student.get("Section"),
        "Feetype": row.get("Feetype"),
        "Amount": safe_float(row.get("Amount")),
        "AcademicYear": row.get("AcademicYear"),
        "Remarks1": row.get("Remarks1") or "",
        "Remarks2": row.get("Remarks2") or "",
        "ConcessionMode": _concession_terms(row)["mode"],
        "ConcessionValue": _concession_terms(row)["amount"],
        "ValidFrom": row.get("ValidFrom"),
        "ValidTo": row.get("ValidTo"),
        "ApprovalRequired": bool(row.get("ApprovalRequired")),
        "ApprovalStatus": row.get("ApprovalStatus") or "approved",
        "ApprovedBy": row.get("ApprovedBy"),
        "ApprovedAt": row.get("ApprovedAt"),
        "AppliesToday": bool(row.get("AppliesToday")),
        "Expected": position["expected"],
        "Paid": position["paid"],
        "TotalConcession": position["concession"],
        "BalanceAfterConcession": position["balance"],
        "MaxEditableAmount": edit_position["balance"],
    }


@router.get("/api/feepayment/concessions")
def list_concessions(
    academic_year: str = Query(default=""),
    course: Optional[str] = Query(None),
    section: Optional[str] = Query(None),
    stud_id: Optional[str] = Query(None),
    fee_type: Optional[str] = Query(None),
    user: dict = Depends(require_roles('admin', 'cashier')),
):
    """Lists student fee concessions with current concession-adjusted balances."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Current academic year is not configured")
        sql = f"""
            SELECT
                fc.id, fc.Stud_ID, fc.Course, fc.Feetype, fc.Amount, fc.AcademicYear,
                fc.Remarks1, fc.Remarks2, s.Stud_Name, s.Section,
                fc.ConcessionMode, fc.ConcessionValue, fc.ValidFrom, fc.ValidTo,
                fc.ApprovalRequired, fc.ApprovalStatus, fc.ApprovedBy, fc.ApprovedAt,
                ({active_concession_sql("fc")}) AS AppliesToday
            FROM fee_consessions fc
            LEFT JOIN studfulldetails s ON s.Stud_ID = fc.Stud_ID
            WHERE fc.AcademicYear = %s
        """
        params: list[Any] = [resolved_year]
        if course:
            sql += " AND COALESCE(fc.Course, s.Course) = %s"
            params.append(course)
        if section:
            sql += " AND s.Section = %s"
            params.append(section)
        if stud_id:
            sql += " AND fc.Stud_ID = %s"
            params.append(stud_id)
        if fee_type:
            sql += " AND fc.Feetype = %s"
            params.append(fee_type)
        sql += " ORDER BY fc.id DESC"
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall() or []
        return {
            "status": "success",
            "concessions": [_concession_response_row(cursor, row) for row in rows],
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        if 'conn' in locals() and conn:
            conn.close()


@router.post("/api/feepayment/add-concession")
def add_concession(payload: ConcessionPayload, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Adds a fee concession for a student."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        conn.commit()
        conn.start_transaction(isolation_level="READ COMMITTED")
        _lock_fee_student(cursor, payload.stud_id)
        student, values, audit = _resolve_concession(
            cursor, payload, user, payload.stud_id, payload.fee_type, payload.academic_year,
        )
        course = student["Course"]
        cursor.execute("""
            INSERT INTO fee_consessions
                (Stud_ID, Course, Feetype, AcademicYear, Remarks1, Remarks2, Amount,
                 ConcessionMode, ConcessionValue, ValidFrom, ValidTo, ApprovalRequired,
                 ApprovalStatus, ApprovedBy, ApprovedAt)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (payload.stud_id, course, payload.fee_type, payload.academic_year,
              payload.remarks1, payload.remarks2, *values))
        next_id = cursor.lastrowid

        log_fee_audit(
            cursor,
            user,
            action="ADD_CONCESSION",
            entity_type="concession",
            entity_id=str(next_id),
            stud_id=payload.stud_id,
            course=course,
            academic_year=payload.academic_year,
            fee_type=payload.fee_type,
            amount=values[0],
            remarks=payload.remarks1,
            payload=audit,
        )
        
        conn.commit()
        return {"status": "success", "message": "Concession saved.", "approval_status": audit["approval_status"], "id": next_id}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()


@router.put("/api/feepayment/concession/{concession_id}")
def update_concession(concession_id: int, payload: ConcessionUpdatePayload, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Updates an existing student fee concession."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        conn.commit()
        conn.start_transaction(isolation_level="READ COMMITTED")
        existing = _lock_concession(cursor, concession_id)
        _, values, audit = _resolve_concession(
            cursor, payload, user, existing["Stud_ID"], existing["Feetype"], existing["AcademicYear"], existing,
        )
        cursor.execute("""
            UPDATE fee_consessions
            SET Remarks1=%s, Remarks2=%s, Amount=%s, ConcessionMode=%s, ConcessionValue=%s,
                ValidFrom=%s, ValidTo=%s, ApprovalRequired=%s, ApprovalStatus=%s, ApprovedBy=%s, ApprovedAt=%s
            WHERE id=%s
        """, (payload.remarks1, payload.remarks2, *values, concession_id))
        log_fee_audit(
            cursor,
            user,
            action="UPDATE_CONCESSION",
            entity_type="concession",
            entity_id=str(concession_id),
            stud_id=existing.get("Stud_ID"),
            course=existing.get("Course"),
            academic_year=existing.get("AcademicYear"),
            fee_type=existing.get("Feetype"),
            amount=values[0],
            remarks=payload.remarks1,
            payload={"before": _concession_terms(existing), "after": audit},
        )
        conn.commit()
        return {"status": "success", "message": "Concession updated.", "approval_status": audit["approval_status"]}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        if 'conn' in locals() and conn:
            conn.close()


@router.delete("/api/feepayment/concession/{concession_id}")
def delete_concession(concession_id: int, user: dict = Depends(require_roles('admin', 'cashier'))):
    """Deletes a student fee concession."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        conn.commit()
        conn.start_transaction(isolation_level="READ COMMITTED")
        existing = _lock_concession(cursor, concession_id)
        if existing.get("ApprovalRequired") and existing.get("ApprovalStatus") == "approved" and user.get("role") != "admin":
            raise HTTPException(403, "Only ERP administrators can delete an approved concession that required approval.")
        cursor.execute("DELETE FROM fee_consessions WHERE id = %s", (concession_id,))
        log_fee_audit(
            cursor,
            user,
            action="DELETE_CONCESSION",
            entity_type="concession",
            entity_id=str(concession_id),
            stud_id=existing.get("Stud_ID"),
            course=existing.get("Course"),
            academic_year=existing.get("AcademicYear"),
            fee_type=existing.get("Feetype"),
            amount=safe_float(existing.get("Amount")),
            remarks=existing.get("Remarks1"),
            payload=existing,
        )
        conn.commit()
        return {"status": "success", "message": "Concession deleted."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor:
            cursor.close()
        if 'conn' in locals() and conn:
            conn.close()


@router.get("/api/feepayment/calculate-fine")
def calculate_fine(course: str = Query(...), academic_year: str = Query(default=""), fee_type: str = Query(...), date: str = Query(None), user: dict = Depends(require_roles('admin', 'cashier'))):
    """Calculates automatic fine based on due date."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        check_date = parse_datetime(date) if date else datetime.now()

        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Current academic year is not configured")
        cursor.execute("""
            SELECT AfterDate, Fine
            FROM fees_feefines
            WHERE Course = %s AND AcademicYear = %s AND FeeType = %s
        """, (course, resolved_year, fee_type))

        fines = cursor.fetchall()
        applied_fine = 0.0

        for f in fines:
            try:
                after_dt = parse_datetime(f.get("AfterDate"))
                if not after_dt: continue

                if after_dt and check_date > after_dt:
                    if f["Fine"] > applied_fine:
                        applied_fine = f["Fine"]
            except:
                continue
                
        return {"status": "success", "fine_amount": applied_fine}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

# --- New Endpoints for Advanced Management ---

class FineRule(BaseModel):
    course: str
    academic_year: str
    fee_type: str
    after_date: str
    fine: float

@router.get("/api/feepayment/fines")
def get_fine_rules(
    course: Optional[str] = None,
    academic_year: Optional[str] = None,
    user: dict = Depends(require_roles('admin', 'cashier')),
):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        sql = "SELECT * FROM fees_feefines"
        params: list[Any] = []
        if course:
            sql += " WHERE Course = %s"
            params.append(course)
        if resolved_year:
            sql += " AND AcademicYear = %s" if params else " WHERE AcademicYear = %s"
            params.append(resolved_year)
        cursor.execute(sql, tuple(params))
        return {"status": "success", "fines": cursor.fetchall()}
    finally:
        conn.close()

@router.post("/api/feepayment/add-fine-rule")
def add_fine_rule(rule: FineRule, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        ensure_fee_audit_table(conn)
        cursor.execute("SELECT MAX(id) FROM fees_feefines")
        next_id = (cursor.fetchone()[0] or 0) + 1
        cursor.execute("""
            INSERT INTO fees_feefines (id, Course, AcademicYear, FeeType, AfterDate, Fine)
            VALUES (%s, %s, %s, %s, %s, %s)
        """, (next_id, rule.course, rule.academic_year, rule.fee_type, rule.after_date, rule.fine))
        log_fee_audit(
            cursor,
            user,
            action="ADD_FINE_RULE",
            entity_type="fine_rule",
            entity_id=str(next_id),
            course=rule.course,
            academic_year=rule.academic_year,
            fee_type=rule.fee_type,
            amount=rule.fine,
            remarks=f"After date {rule.after_date}",
            payload=rule.model_dump(),
        )
        conn.commit()
        return {"status": "success", "id": next_id}
    finally:
        conn.close()

@router.get("/api/feepayment/transactions-list")
def list_transactions(
    course: Optional[str] = None,
    stud_id: Optional[str] = None,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    academic_year: Optional[str] = None,
    user: dict = Depends(require_roles('admin', 'cashier')),
):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        sql = """
            SELECT t.*
            FROM fees_feestransactions t
            WHERE EXISTS (
                SELECT 1
                FROM studfulldetails live_student
                WHERE live_student.Stud_ID = t.Stud_ID
                  AND COALESCE(live_student.Deactive, 0) = 0
            )
        """
        params = []
        if resolved_year:
            sql += " AND t.AcademicYear = %s"
            params.append(resolved_year)
        if course:
            sql += " AND t.Course = %s"
            params.append(course)
        if stud_id:
            sql += " AND t.Stud_ID = %s"
            params.append(stud_id)
        if from_date:
            sql += " AND t.On_Date >= %s"
            params.append(from_date)
        if to_date:
            sql += " AND t.On_Date <= %s"
            params.append(to_date)
        
        cursor.execute(sql, tuple(params))
        return {"status": "success", "transactions": cursor.fetchall()}
    finally:
        conn.close()

@router.delete("/api/feepayment/delete-transaction/{transaction_id}")
def delete_transaction(transaction_id: int, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        cursor.execute("SELECT * FROM fees_feestransactions WHERE ID = %s LIMIT 1", (transaction_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Transaction not found")
        cursor.execute("DELETE FROM fees_feestransactions WHERE ID = %s", (transaction_id,))
        log_fee_audit(
            cursor,
            user,
            action="DELETE_TRANSACTION",
            entity_type="transaction",
            entity_id=str(transaction_id),
            stud_id=existing.get("Stud_ID"),
            course=existing.get("Course"),
            section=existing.get("Section"),
            academic_year=existing.get("AcademicYear"),
            fee_type=existing.get("Type"),
            amount=safe_float(existing.get("Amount_Paid")),
            receipt_no=str(existing.get("Fee_Reciept_No") or ""),
            remarks=existing.get("Details"),
            payload=existing,
        )
        conn.commit()
        return {"status": "success", "message": "Transaction deleted"}
    finally:
        conn.close()

class RefundPayload(BaseModel):
    stud_id: str
    fee_type: str
    amount: float = Field(gt=0, allow_inf_nan=False)
    academic_year: str
    purpose: str
    details: str
    remarks: str
    date: str
    time: str

@router.post("/api/feepayment/process-refund")
def process_refund(refund: RefundPayload, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="Database connection failed")
    try:
        cursor = conn.cursor()
        ensure_fee_audit_table(conn)
        conn.commit()
        conn.start_transaction(isolation_level="READ COMMITTED")
        # Serialize refunds for this student, including retries after the first
        # request committed. A refund cannot exceed the remaining paid amount.
        cursor.execute("SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=%s FOR UPDATE", (refund.stud_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Student not found")
        cursor.execute(
            "SELECT COALESCE(SUM(Amount_Paid),0) FROM fees_feestransactions WHERE Stud_ID=%s AND Type=%s AND AcademicYear=%s",
            (refund.stud_id, refund.fee_type, refund.academic_year),
        )
        paid = float(cursor.fetchone()[0])
        cursor.execute(
            "SELECT COALESCE(SUM(Amount),0) FROM fees_refunds WHERE Stud_ID=%s AND Type=%s AND Academic_Year=%s",
            (refund.stud_id, refund.fee_type, refund.academic_year),
        )
        refunded = float(cursor.fetchone()[0])
        if refund.amount > paid - refunded + 0.000001:
            raise HTTPException(status_code=400, detail="Refund exceeds the remaining refundable payment amount")
        cursor.execute("SELECT MAX(id) FROM fees_refunds")
        next_id = (cursor.fetchone()[0] or 0) + 1
        cursor.execute("""
            INSERT INTO fees_refunds (id, Stud_ID, Type, Amount, On_Date, On_Time, Academic_Year, Purpose, Details, Remarks)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (next_id, refund.stud_id, refund.fee_type, refund.amount, refund.date, refund.time, 
              refund.academic_year, refund.purpose, refund.details, refund.remarks))
        log_fee_audit(
            cursor,
            user,
            action="PROCESS_REFUND",
            entity_type="refund",
            entity_id=str(next_id),
            stud_id=refund.stud_id,
            academic_year=refund.academic_year,
            fee_type=refund.fee_type,
            amount=refund.amount,
            remarks=refund.remarks or refund.purpose,
            payload=refund.model_dump(),
        )
        conn.commit()
        return {"status": "success", "id": next_id}
    except Exception:
        conn.rollback()
        raise
    finally:
        if 'cursor' in locals():
            cursor.close()
        conn.close()

@router.get("/api/feepayment/misc-groups")
def get_misc_groups(user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM fees_misli_groupheaders")
        return {"status": "success", "groups": cursor.fetchall()}
    finally:
        conn.close()

@router.get("/api/feepayment/misc-subgroups")
def get_misc_subgroups(group: str, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM fees_misli_subgroupheaders WHERE `Group` = %s", (group,))
        return {"status": "success", "subgroups": cursor.fetchall()}
    finally:
        conn.close()

class MiscCollectionPayload(BaseModel):
    group: str
    sub_group: str
    dept_course: str
    paid_by: str
    amount: float
    date: str
    remarks1: str = ""
    remarks2: str = ""

@router.post("/api/feepayment/add-misc-collection")
def add_misc_collection(payload: MiscCollectionPayload, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        ensure_fee_audit_table(conn)
        cursor.execute("SELECT MAX(id) FROM fees_misli_collections")
        next_id = (cursor.fetchone()[0] or 0) + 1
        cursor.execute("""
            INSERT INTO fees_misli_collections (id, `Group`, Sub_Group, Dept_Course_Other, Paid_By, On_Date, Amount, Remarks1, Remarks2)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (next_id, payload.group, payload.sub_group, payload.dept_course, payload.paid_by, 
              payload.date, payload.amount, payload.remarks1, payload.remarks2))
        log_fee_audit(
            cursor,
            user,
            action="ADD_MISC_COLLECTION",
            entity_type="misc_collection",
            entity_id=str(next_id),
            course=payload.dept_course,
            amount=payload.amount,
            remarks=payload.remarks1,
            payload=payload.model_dump(),
        )
        conn.commit()
        return {"status": "success", "id": next_id}
    finally:
        conn.close()


class FeeMasterStructureUpdate(BaseModel):
    course: str
    fee_type: str
    academic_year: str
    seat_type: str = "ALL"
    amount: float
    add_to_due: bool = True
    installments: int | None = Field(default=None, ge=1, le=24)


class FeeTransactionUpdate(BaseModel):
    amount_paid: float
    on_date: str
    fee_type: str
    details: str = ""
    time: str = ""
    paid_by: str = ""
    academic_year: str
    fee_receipt_no: Optional[int] = None


@router.get("/api/feemaster/meta")
def get_fee_master_meta(user: dict = Depends(require_fee_payment_access)):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]

        cursor.execute("SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section")
        sections_map: Dict[str, List[str]] = {}
        for row in cursor.fetchall():
            course = row.get("Course")
            section = row.get("Section")
            if not course or not section:
                continue
            sections_map.setdefault(course, [])
            if section not in sections_map[course]:
                sections_map[course].append(section)

        academic_years: List[str] = []
        current_academic_year = get_current_academic_year(cursor)
        for table_name in ("academicyears", "academicyear"):
            try:
                cursor.execute(f"SELECT * FROM {table_name}")
                for row in cursor.fetchall():
                    values = list(row.values())
                    if values and str(values[0]) not in academic_years:
                        academic_years.append(str(values[0]))
            except Exception:
                continue

        seat_types = ["ALL", "Hostel"]
        try:
            cursor.execute("SELECT * FROM primarydata_seattype")
            for row in cursor.fetchall():
                vals = list(row.values())
                if vals and str(vals[0]) not in seat_types:
                    seat_types.append(str(vals[0]))
        except Exception:
            pass

        return {
            "status": "success",
            "courses": courses,
            "sections": sections_map,
            "academic_years": [current_academic_year] + [year for year in academic_years if year != current_academic_year] if current_academic_year else academic_years,
            "current_academic_year": current_academic_year,
            "seat_types": seat_types,
            "can_approve_concessions": user.get("role") == "admin",
            "username": user.get("username"),
        }
    finally:
        conn.close()


@router.put("/api/feepayment/update-structure-item")
def update_structure_item(item: FeeMasterStructureUpdate, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        if item.amount < 0:
            raise HTTPException(status_code=400, detail="Amount cannot be negative")
        cursor.execute(
            """
            UPDATE fees_feestructure
            SET Amount = %s, AddToDue = %s, Installments = COALESCE(%s, Installments)
            WHERE Course = %s AND Type = %s AND AcademicYear = %s AND StudSeatType = %s
            """,
            (item.amount, 1 if item.add_to_due else 0, item.installments,
             item.course, item.fee_type, item.academic_year, item.seat_type),
        )
        if cursor.rowcount == 0:
            cursor.execute(
                "SELECT ID FROM fees_feestructure WHERE Course=%s AND Type=%s AND AcademicYear=%s AND StudSeatType=%s",
                (item.course, item.fee_type, item.academic_year, item.seat_type),
            )
            if not _fetchone_and_drain(cursor):
                raise HTTPException(status_code=404, detail="Fee structure record not found")

        if item.seat_type == "ALL":
            cursor.execute(
                """
                UPDATE fees_studentfeesstructure
                SET Amount = %s
                WHERE Course = %s AND Type = %s AND AcademicYear = %s
                """,
                (item.amount, item.course, item.fee_type, item.academic_year),
            )
        elif item.seat_type == "Hostel":
            cursor.execute(
                """
                UPDATE fees_studentfeesstructure s
                INNER JOIN studfulldetails d ON d.Stud_ID = s.Stud_ID
                SET s.Amount = %s
                WHERE s.Course = %s AND s.Type = %s AND s.AcademicYear = %s AND d.Hostler = 1
                """,
                (item.amount, item.course, item.fee_type, item.academic_year),
            )
        else:
            cursor.execute(
                """
                UPDATE fees_studentfeesstructure s
                INNER JOIN studfulldetails d ON d.Stud_ID = s.Stud_ID
                SET s.Amount = %s
                WHERE s.Course = %s AND s.Type = %s AND s.AcademicYear = %s AND d.Seattype = %s
                """,
                (item.amount, item.course, item.fee_type, item.academic_year, item.seat_type),
            )

        log_fee_audit(
            cursor,
            user,
            action="UPDATE_FEE_TYPE",
            entity_type="fee_structure",
            course=item.course,
            academic_year=item.academic_year,
            fee_type=item.fee_type,
            amount=item.amount,
            remarks=f"Seat type {item.seat_type}; add_to_due={item.add_to_due}",
            payload=item.model_dump(),
        )

        conn.commit()
        return {"status": "success", "message": "Fee type updated and applied to matching student fees."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/api/feepayment/student-fees")
def list_student_fees(
    academic_year: str = Query(default=""),
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    stud_id: Optional[str] = Query(default=None),
    fee_type: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles('admin', 'cashier')),
):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        resolved_year = (academic_year or get_current_academic_year(cursor)).strip()
        if not resolved_year:
            raise HTTPException(status_code=400, detail="Current academic year is not configured")
        sql = """
            SELECT s.ID, s.Course, s.Section, s.Stud_ID, s.STName, s.Type, s.Amount, s.AcademicYear
            FROM fees_studentfeesstructure s
            WHERE s.AcademicYear = %s
              AND EXISTS (
                  SELECT 1
                  FROM studfulldetails live_student
                  WHERE live_student.Stud_ID = s.Stud_ID
                    AND COALESCE(live_student.Deactive, 0) = 0
              )
        """
        params: List[Any] = [resolved_year]
        if course:
            sql += " AND s.Course = %s"
            params.append(course)
        if section:
            sql += " AND s.Section = %s"
            params.append(section)
        if stud_id:
            sql += " AND s.Stud_ID = %s"
            params.append(stud_id)
        if fee_type:
            sql += " AND s.Type = %s"
            params.append(fee_type)
        sql += " ORDER BY s.Course, s.Section, s.STName, s.Type"
        cursor.execute(sql, tuple(params))
        return {"status": "success", "student_fees": cursor.fetchall()}
    finally:
        conn.close()


@router.put("/api/feepayment/transaction/{transaction_id}")
def update_transaction(transaction_id: int, payload: FeeTransactionUpdate, user: dict = Depends(require_roles('admin', 'cashier'))):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        cursor = conn.cursor(dictionary=True)
        ensure_fee_audit_table(conn)
        if payload.amount_paid < 0:
            raise HTTPException(status_code=400, detail="Amount paid cannot be negative")
        cursor.execute("SELECT * FROM fees_feestransactions WHERE ID = %s LIMIT 1", (transaction_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Transaction not found")
        cursor.execute(
            """
            UPDATE fees_feestransactions
            SET Amount_Paid = %s,
                On_Date = %s,
                Type = %s,
                Details = %s,
                Time = %s,
                PaidBy = %s,
                AcademicYear = %s,
                Fee_Reciept_No = COALESCE(%s, Fee_Reciept_No)
            WHERE ID = %s
            """,
            (
                payload.amount_paid,
                payload.on_date,
                payload.fee_type,
                payload.details,
                payload.time,
                payload.paid_by,
                payload.academic_year,
                payload.fee_receipt_no,
                transaction_id,
            ),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Transaction not found")
        log_fee_audit(
            cursor,
            user,
            action="UPDATE_TRANSACTION",
            entity_type="transaction",
            entity_id=str(transaction_id),
            stud_id=existing.get("Stud_ID"),
            course=existing.get("Course"),
            section=existing.get("Section"),
            academic_year=payload.academic_year,
            fee_type=payload.fee_type,
            amount=payload.amount_paid,
            receipt_no=str(payload.fee_receipt_no or existing.get("Fee_Reciept_No") or ""),
            remarks=payload.details,
            payload={"before": existing, "after": payload.model_dump()},
        )
        conn.commit()
        return {"status": "success", "message": "Transaction updated."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.get("/api/feepayment/audit-logs")
def get_fee_audit_logs(
    stud_id: Optional[str] = Query(default=None),
    action: Optional[str] = Query(default=None),
    academic_year: Optional[str] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    user: dict = Depends(require_roles('admin', 'cashier')),
):
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_fee_audit_table(conn)
        cursor = conn.cursor(dictionary=True)
        if not _fee_audit_table_ready(cursor):
            return {"status": "success", "logs": []}
        sql = """
            SELECT id, action, entity_type, entity_id, stud_id, course, section, academic_year, fee_type,
                   amount, receipt_no, remarks, payload_json, actor_username, actor_role, actor_ip, created_at
            FROM fees_audit_log
            WHERE 1=1
        """
        params: List[Any] = []
        if stud_id:
            sql += " AND stud_id = %s"
            params.append(stud_id)
        if action:
            sql += " AND action = %s"
            params.append(action)
        if academic_year:
            sql += " AND academic_year = %s"
            params.append(academic_year)
        sql += " ORDER BY id DESC LIMIT %s"
        params.append(limit)
        cursor.execute(sql, tuple(params))
        return {"status": "success", "logs": cursor.fetchall()}
    finally:
        conn.close()


@router.post("/api/feepayment/whatsapp-reminder")
def whatsapp_fee_reminder(stud_id: str, academic_year: str = "", user: dict = Depends(require_fee_payment_access)):
    summary = get_fee_summary(stud_id, academic_year, user)
    balance = sum(max(0, item["Balance"]) for item in summary["fee_data"])
    if balance <= 0:
        raise HTTPException(status_code=400, detail="No pending fees for this student")
    from database import ensure_whatsapp_settings_table
    from MegaCommunicationRouter import ensure_mega_communication_tables
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_whatsapp_settings_table(conn)
        ensure_mega_communication_tables(conn)
        cursor = conn.cursor(dictionary=True)
        queue_id = WhatsAppFees.enqueue_fee(cursor, stud_id, "pending", [summary["student"]["name"], f"{balance:.2f}"], academic_year, user.get("username", ""))
        conn.commit()
        cursor.close()
        return {"status": "success", "whatsapp_status": WhatsAppFees.dispatch_fee(conn, queue_id)}
    finally:
        conn.close()
