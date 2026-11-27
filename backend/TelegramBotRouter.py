from __future__ import annotations

import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from typing import Any, Dict, List, Optional

from FeeTerms import active_concession_sql
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import database
from app_logging import log_backend_event
from AuthRouter import require_roles

router = APIRouter(prefix="/api/telegram-bot", tags=["Telegram Bot"])

BOT_LOCK = threading.Lock()
BOT_THREAD: Optional[threading.Thread] = None
BOT_STOP_EVENT = threading.Event()
BOT_STATE: Dict[str, Any] = {
    "running": False,
    "started_at": "",
    "last_error": "",
    "last_update_at": "",
}
CHAT_CONTEXT: Dict[str, Dict[str, Any]] = {}
TELEGRAM_ERROR_LOG_THROTTLE_SECONDS = 15 * 60
TELEGRAM_RETRY_DELAY_SECONDS = 4
TELEGRAM_MAX_RETRY_DELAY_SECONDS = 60
BOT_ERROR_LOG_STATE: Dict[str, Dict[str, Any]] = {}

MONTH_COLUMNS = [
    ("January", "Jan"),
    ("February", "Feb"),
    ("March", "Mar"),
    ("April", "Apr"),
    ("May", "May"),
    ("June", "Jun"),
    ("July", "Jul"),
    ("August", "Aug"),
    ("September", "Sep"),
    ("October", "Oct"),
    ("November", "Nov"),
    ("December", "Dec"),
]

DEFAULT_SERVICES = [
    {"key": "lookup", "label": "Student Lookup", "icon": "ID", "enabled": True},
    {"key": "fee_balance", "label": "Fee Balance", "icon": "FEE", "enabled": True},
    {"key": "fee_receipt", "label": "Last Fee Receipt", "icon": "RCP", "enabled": True},
    {"key": "fee_receipt_pdf", "label": "Fee Receipt PDF", "icon": "PDF", "enabled": True},
    {"key": "attendance", "label": "Attendance", "icon": "ATT", "enabled": True},
    {"key": "exams", "label": "Subject-wise Exams", "icon": "EXM", "enabled": True},
    {"key": "marks_latest", "label": "Latest Marks", "icon": "MRK", "enabled": True},
    {"key": "marks_all", "label": "All Exams", "icon": "ALL", "enabled": True},
    {"key": "progress_report_pdf", "label": "Progress Report PDF", "icon": "PDF", "enabled": True},
    {"key": "progress_brief", "label": "Progress Brief", "icon": "PRG", "enabled": True},
    {"key": "notices", "label": "Notifications", "icon": "NTC", "enabled": True},
    {"key": "parent_notes", "label": "Parent Notes", "icon": "PAR", "enabled": True},
]

DEFAULT_TEMPLATES = {
    "lookup": "Student: {student_name} ({stud_id})\nClass: {course} - {section}\nParent: {parent_name}\nMobile: {mobile}",
    "fee_balance": "Fee Balance for {student_name} ({academic_year})\nExpected: Rs. {total_expected}\nPaid: Rs. {total_paid}\nConcession: Rs. {total_concession}\nBalance: Rs. {balance}\nPending: {pending_fees}",
    "fee_receipt": "Latest Fee Receipt for {student_name}\nReceipt: {receipt_no}\nDate: {date}\nType: {fee_type}\nPaid: Rs. {amount_paid}\nMode: {paid_by}",
    "fee_receipt_pdf": "Fee receipt PDF prepared for {student_name}. Receipt: {receipt_no}",
    "attendance": "Attendance for {student_name} ({academic_year})\nPresent: {present_days}/{working_days}\nAbsent: {absent_days}\nAttendance: {percentage}%\nLatest absent dates: {absent_dates}",
    "exams": "Subject-wise Exam Marks for {student_name} ({academic_year})\n{exam_subject_lines}",
    "marks_latest": "Latest Marks: {exam}\n{student_name}: {total}/{total_max} ({percentage}%) Grade: {grade}\nResult: {result}\nSubjects:\n{subject_lines}",
    "marks_all": "Exam Summary for {student_name}\n{exam_lines}",
    "progress_report_pdf": "Progress report PDF prepared for {student_name} ({academic_year}).",
    "progress_brief": "Progress Brief for {student_name}\nAttendance: {attendance_percentage}%\nFee Balance: Rs. {fee_balance}\nExam Average: {exam_average}%\nAction: {action}",
    "notices": "Recent notices for {student_name}\n{notice_lines}",
    "parent_notes": "Parent/support notes for {student_name}\n{note_lines}",
}


def _log_telegram_loop_failure(event: str, error: str, *, consecutive_failures: int, retry_delay: int, level: str = "ERROR") -> None:
    key = f"{event}|{error}"
    now = time.monotonic()
    state = BOT_ERROR_LOG_STATE.setdefault(key, {"last_logged_at": 0.0, "suppressed_count": 0})
    elapsed = now - float(state.get("last_logged_at") or 0.0)
    if not state["last_logged_at"] or elapsed >= TELEGRAM_ERROR_LOG_THROTTLE_SECONDS:
        suppressed_count = int(state.get("suppressed_count") or 0)
        log_backend_event(
            event,
            error=error,
            consecutive_failures=consecutive_failures,
            retry_delay_seconds=retry_delay,
            suppressed_count=suppressed_count,
            level=level,
        )
        state["last_logged_at"] = now
        state["suppressed_count"] = 0
    else:
        state["suppressed_count"] = int(state.get("suppressed_count") or 0) + 1


class TelegramConfigPayload(BaseModel):
    bot_token: str = ""
    bot_name: str = ""
    allowed_chat_ids: str = ""
    welcome_message: str = ""
    services: List[Dict[str, Any]] = DEFAULT_SERVICES
    templates: Dict[str, str] = DEFAULT_TEMPLATES


class TelegramServicePreviewPayload(BaseModel):
    identifier: str
    service: str


def safe_float(value: Any) -> float:
    try:
        return float(value or 0)
    except Exception:
        return 0.0


def format_number(value: Any) -> str:
    number = safe_float(value)
    return str(int(number)) if number.is_integer() else f"{number:.2f}".rstrip("0").rstrip(".")


def money(value: Any) -> str:
    return f"{safe_float(value):,.2f}"


def fetch_grade_rules(cursor, course: str, exam: str, academic_year: str) -> List[Dict[str, Any]]:
    try:
        cursor.execute(
            """
            SELECT Grade, Min, Max, Remark
            FROM Exams_Grades
            WHERE Course = %s AND Exam = %s AND AcademicYear = %s
            ORDER BY Max DESC, Min DESC, Grade
            """,
            (course, exam, academic_year),
        )
        return cursor.fetchall() or []
    except Exception:
        return []


def resolve_grade_from_percentage(grade_rules: List[Dict[str, Any]], percentage: float) -> Dict[str, Any]:
    normalized_percentage = safe_float(percentage)
    for rule in grade_rules or []:
        min_value = safe_float(rule.get("Min"))
        max_value = safe_float(rule.get("Max"))
        if min_value <= normalized_percentage <= max_value:
            return {
                "grade": rule.get("Grade") or "",
                "remark": rule.get("Remark") or "",
            }
    return {"grade": "", "remark": ""}


def mask_token(token: str) -> str:
    raw = str(token or "").strip()
    if not raw:
        return ""
    if len(raw) <= 12:
        return "********"
    return f"{raw[:8]}...{raw[-6:]}"


def render_template(template: str, values: Dict[str, Any]) -> str:
    rendered = template or ""
    for key, value in values.items():
        rendered = rendered.replace("{" + key + "}", str(value if value is not None else ""))
    return rendered.strip()


def merge_services(saved_services: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    saved_by_key = {item.get("key"): item for item in saved_services or [] if item.get("key")}
    merged = []
    for default_service in DEFAULT_SERVICES:
        saved = saved_by_key.get(default_service["key"], {})
        merged.append({**default_service, **saved})
    for item in saved_services or []:
        if item.get("key") and item.get("key") not in {service["key"] for service in DEFAULT_SERVICES}:
            merged.append(item)
    return merged


def ensure_telegram_bot_tables(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS telegram_bot_settings (
                id INT NOT NULL PRIMARY KEY,
                bot_token TEXT,
                bot_name VARCHAR(160) DEFAULT NULL,
                allowed_chat_ids TEXT,
                welcome_message TEXT,
                services_json LONGTEXT,
                templates_json LONGTEXT,
                is_running_requested TINYINT(1) DEFAULT 0,
                last_update_id BIGINT DEFAULT 0,
                last_error TEXT,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS telegram_bot_logs (
                id INT NOT NULL AUTO_INCREMENT,
                chat_id VARCHAR(80) DEFAULT NULL,
                telegram_user VARCHAR(180) DEFAULT NULL,
                direction VARCHAR(20) DEFAULT 'in',
                service_key VARCHAR(80) DEFAULT NULL,
                message_text TEXT,
                response_text TEXT,
                status VARCHAR(40) DEFAULT 'ok',
                error_text TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_telegram_logs_chat (chat_id, created_at),
                KEY idx_telegram_logs_service (service_key, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS telegram_bot_user_queries (
                id INT NOT NULL AUTO_INCREMENT,
                chat_id VARCHAR(80) DEFAULT NULL,
                telegram_user_id VARCHAR(80) DEFAULT NULL,
                telegram_user VARCHAR(180) DEFAULT NULL,
                query_type VARCHAR(40) DEFAULT 'message',
                query_text TEXT,
                service_key VARCHAR(80) DEFAULT NULL,
                identifier VARCHAR(120) DEFAULT NULL,
                response_text TEXT,
                status VARCHAR(40) DEFAULT 'received',
                error_text TEXT,
                raw_update_json LONGTEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_telegram_queries_chat (chat_id, created_at),
                KEY idx_telegram_queries_service (service_key, created_at),
                KEY idx_telegram_queries_status (status, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            INSERT IGNORE INTO telegram_bot_settings
                (id, services_json, templates_json, welcome_message)
            VALUES (%s, %s, %s, %s)
            """,
            (
                1,
                json.dumps(DEFAULT_SERVICES),
                json.dumps(DEFAULT_TEMPLATES),
                "Welcome to School ERP Telegram Agent. Send student ID or mobile number, then choose a service.",
            ),
        )
        conn.commit()
    finally:
        cursor.close()


def get_config_row(conn, include_token: bool = False) -> Dict[str, Any]:
    ensure_telegram_bot_tables(conn)
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT * FROM telegram_bot_settings WHERE id = 1 LIMIT 1")
        row = cursor.fetchone() or {}
        services = json.loads(row.get("services_json") or "[]") or DEFAULT_SERVICES
        templates = json.loads(row.get("templates_json") or "{}") or DEFAULT_TEMPLATES
        token = row.get("bot_token") or ""
        return {
            "bot_token": token if include_token else "",
            "bot_token_masked": mask_token(token),
            "bot_name": row.get("bot_name") or "",
            "allowed_chat_ids": row.get("allowed_chat_ids") or "",
            "welcome_message": row.get("welcome_message") or "",
            "services": merge_services(services),
            "templates": {**DEFAULT_TEMPLATES, **templates},
            "is_running_requested": bool(row.get("is_running_requested", 0)),
            "last_update_id": int(row.get("last_update_id") or 0),
            "last_error": row.get("last_error") or "",
            "updated_at": row.get("updated_at"),
        }
    finally:
        cursor.close()


def update_last_update_id(update_id: int) -> None:
    conn = database.get_db_connection()
    if not conn:
        return
    try:
        ensure_telegram_bot_tables(conn)
        cursor = conn.cursor()
        cursor.execute("UPDATE telegram_bot_settings SET last_update_id = %s WHERE id = 1", (update_id,))
        conn.commit()
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


def log_bot_message(chat_id: Any, telegram_user: str, direction: str, service_key: str, message: str, response: str = "", status: str = "ok", error: str = "") -> None:
    conn = database.get_db_connection()
    if not conn:
        return
    try:
        ensure_telegram_bot_tables(conn)
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO telegram_bot_logs
                (chat_id, telegram_user, direction, service_key, message_text, response_text, status, error_text)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (str(chat_id or ""), telegram_user, direction, service_key, message, response, status, error),
        )
        conn.commit()
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


def log_user_query(
    chat_id: Any,
    telegram_user_id: Any,
    telegram_user: str,
    query_type: str,
    query_text: str,
    service_key: str = "",
    identifier: str = "",
    response: str = "",
    status: str = "received",
    error: str = "",
    raw_update: Optional[Dict[str, Any]] = None,
) -> None:
    conn = database.get_db_connection()
    if not conn:
        return
    try:
        ensure_telegram_bot_tables(conn)
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO telegram_bot_user_queries
                (chat_id, telegram_user_id, telegram_user, query_type, query_text, service_key,
                 identifier, response_text, status, error_text, raw_update_json)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                str(chat_id or ""),
                str(telegram_user_id or ""),
                telegram_user,
                query_type,
                query_text,
                service_key,
                identifier,
                response,
                status,
                error,
                json.dumps(raw_update or {}, default=str),
            ),
        )
        conn.commit()
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


def telegram_guideline(message: str = "I could not understand that message.") -> str:
    return (
        f"{message}\n\n"
        "Please send a valid student ID or registered mobile number, then choose an option.\n"
        "Examples:\n"
        "222\n"
        "/fee 222\n"
        "/attendance 222\n"
        "/exams 222\n"
        "/marks 222\n"
        "/receipt 222\n"
        "/receiptpdf 222\n"
        "/progresspdf 222\n\n"
        "You can also type /start to see all available buttons."
    )


def telegram_api(token: str, method: str, payload: Optional[Dict[str, Any]] = None, timeout: int = 35) -> Dict[str, Any]:
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = urllib.parse.urlencode(payload or {}).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def send_message(token: str, chat_id: Any, text: str, reply_markup: Optional[Dict[str, Any]] = None) -> None:
    payload = {
        "chat_id": str(chat_id),
        "text": text[:3900],
        "parse_mode": "HTML",
    }
    if reply_markup:
        payload["reply_markup"] = json.dumps(reply_markup)
    telegram_api(token, "sendMessage", payload, timeout=20)


def send_document(token: str, chat_id: Any, document_bytes: bytes, filename: str, caption: str = "") -> None:
    boundary = f"----ERP{int(time.time() * 1000)}"
    fields = {
        "chat_id": str(chat_id),
        "caption": caption[:1024],
    }
    body = bytearray()
    for key, value in fields.items():
        body.extend(f"--{boundary}\r\n".encode("utf-8"))
        body.extend(f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode("utf-8"))
        body.extend(str(value).encode("utf-8"))
        body.extend(b"\r\n")
    body.extend(f"--{boundary}\r\n".encode("utf-8"))
    body.extend(
        (
            f'Content-Disposition: form-data; name="document"; filename="{filename}"\r\n'
            "Content-Type: application/pdf\r\n\r\n"
        ).encode("utf-8")
    )
    body.extend(document_bytes)
    body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode("utf-8"))
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendDocument",
        data=bytes(body),
        method="POST",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(req, timeout=35) as response:
        json.loads(response.read().decode("utf-8"))


def answer_callback(token: str, callback_id: str, text: str = "") -> None:
    try:
        telegram_api(token, "answerCallbackQuery", {"callback_query_id": callback_id, "text": text[:180]}, timeout=10)
    except Exception:
        pass


def allowed_chat(config: Dict[str, Any], chat_id: Any) -> bool:
    raw = str(config.get("allowed_chat_ids") or "").strip()
    if not raw:
        return True
    allowed = {item.strip() for item in raw.replace("\n", ",").split(",") if item.strip()}
    return str(chat_id) in allowed


def service_keyboard(services: List[Dict[str, Any]]) -> Dict[str, Any]:
    rows = []
    enabled = [svc for svc in services if svc.get("enabled", True)]
    for index in range(0, len(enabled), 2):
        rows.append([
            {"text": enabled[index].get("label", enabled[index].get("key")), "callback_data": f"svc:{enabled[index].get('key')}"},
            *([{"text": enabled[index + 1].get("label", enabled[index + 1].get("key")), "callback_data": f"svc:{enabled[index + 1].get('key')}"}] if index + 1 < len(enabled) else []),
        ])
    return {"inline_keyboard": rows}


def get_current_academic_year(cursor) -> str:
    for table in ("academicyear", "academicyears"):
        try:
            cursor.execute(f"SELECT * FROM {table} LIMIT 1")
            row = cursor.fetchone() or {}
            values = list(row.values()) if isinstance(row, dict) else list(row or [])
            if values and str(values[0] or "").strip():
                return str(values[0]).strip()
        except Exception:
            continue
    return ""


def find_student(cursor, identifier: str) -> Dict[str, Any]:
    raw = str(identifier or "").strip()
    if not raw:
        raise ValueError("Please send student ID or mobile number.")
    digits = "".join(ch for ch in raw if ch.isdigit())
    clauses = ["Stud_ID = %s", "AdmnNo = %s"]
    params: List[Any] = [raw, raw]
    if digits:
        clauses.extend(["MobileNumber = %s", "REPLACE(REPLACE(REPLACE(MobileNumber, ' ', ''), '-', ''), '+', '') LIKE %s"])
        params.extend([digits, f"%{digits[-10:]}"])
    cursor.execute(
        f"""
        SELECT *
        FROM studfulldetails
        WHERE ({' OR '.join(clauses)})
          AND COALESCE(Deactive, 0) = 0
        ORDER BY Stud_ID
        LIMIT 1
        """,
        tuple(params),
    )
    student = cursor.fetchone()
    if not student:
        raise ValueError("Student not found. Please send valid student ID or registered mobile number.")
    return student


def table_exists(cursor, table_name: str) -> bool:
    try:
        cursor.execute("SHOW TABLES LIKE %s", (table_name,))
        exists = cursor.fetchone() is not None
        try:
            cursor.fetchall()
        except Exception:
            pass
        return exists
    except Exception:
        return False


def build_fee_summary(cursor, student: Dict[str, Any], academic_year: str) -> Dict[str, Any]:
    stud_id = str(student.get("Stud_ID") or "")
    seat_type = str(student.get("Seattype") or "").strip()
    is_hostler = str(student.get("Hostler") or "").strip().lower() in {"1", "true", "yes", "hostel"}
    cursor.execute(
        """
        SELECT s.Type, s.Amount
        FROM fees_studentfeesstructure s
        WHERE s.Stud_ID = %s
          AND s.AcademicYear = %s
          AND EXISTS (
              SELECT 1
              FROM fees_feestructure fs
              WHERE fs.Course = s.Course
                AND fs.Type = s.Type
                AND fs.AcademicYear = s.AcademicYear
                AND COALESCE(fs.AddToDue, 0) = 1
                AND (
                    COALESCE(NULLIF(TRIM(fs.StudSeatType), ''), 'ALL') = 'ALL'
                    OR (LOWER(TRIM(fs.StudSeatType)) = 'hostel' AND %s = 1)
                    OR TRIM(fs.StudSeatType) = %s
                )
          )
        """,
        (stud_id, academic_year, 1 if is_hostler else 0, seat_type),
    )
    fee_rows = cursor.fetchall() or []
    fee_map = {row.get("Type"): {"fee_type": row.get("Type"), "expected": safe_float(row.get("Amount"))} for row in fee_rows}
    cursor.execute(
        """
        SELECT Type, Amount, AddToDue, StudSeatType
        FROM fees_feestructure
        WHERE Course = %s AND AcademicYear = %s AND AddToDue = 1
        """,
        (student.get("Course") or "", academic_year),
    )
    for row in cursor.fetchall() or []:
        target = str(row.get("StudSeatType") or "ALL").strip()
        include = target.upper() == "ALL" or (target.lower() == "hostel" and is_hostler) or (seat_type and target == seat_type)
        if include and row.get("Type") not in fee_map:
            fee_map[row.get("Type")] = {"fee_type": row.get("Type"), "expected": safe_float(row.get("Amount"))}

    details = []
    for fee_type, item in fee_map.items():
        cursor.execute(
            "SELECT COALESCE(SUM(Amount_Paid), 0) AS total FROM fees_feestransactions WHERE Stud_ID = %s AND Type = %s AND AcademicYear = %s",
            (stud_id, fee_type, academic_year),
        )
        paid = safe_float((cursor.fetchone() or {}).get("total"))
        cursor.execute(
            f"SELECT COALESCE(SUM(Amount), 0) AS total FROM fee_consessions WHERE Stud_ID = %s AND Feetype = %s AND AcademicYear = %s AND {active_concession_sql()}",
            (stud_id, fee_type, academic_year),
        )
        concession = safe_float((cursor.fetchone() or {}).get("total"))
        expected = safe_float(item.get("expected"))
        details.append({
            "fee_type": fee_type,
            "expected": expected,
            "paid": paid,
            "concession": concession,
            "balance": max(0, expected - paid - concession),
        })
    return {
        "details": details,
        "total_expected": sum(row["expected"] for row in details),
        "total_paid": sum(row["paid"] for row in details),
        "total_concession": sum(row["concession"] for row in details),
        "balance": sum(row["balance"] for row in details),
    }


def get_attendance(cursor, student: Dict[str, Any], academic_year: str) -> Dict[str, Any]:
    try:
        cursor.execute("SELECT attendance_mode FROM school_profile WHERE id = 1 LIMIT 1")
        mode_row = cursor.fetchone() or {}
        attendance_mode = mode_row.get("attendance_mode") if isinstance(mode_row, dict) else mode_row[0]
    except Exception:
        attendance_mode = "period_wise"

    if attendance_mode != "month_wise":
        cursor.execute(
            """
            SELECT On_Date, Hours
            FROM stud_attendance_course
            WHERE Course = %s AND Section = %s
            ORDER BY On_Date
            """,
            (student.get("Course") or "", student.get("Section") or ""),
        )
        course_days = cursor.fetchall() or []
        cursor.execute(
            "SELECT * FROM stud_attendance_abscents WHERE Stud_ID = %s ORDER BY On_Date DESC",
            (student.get("Stud_ID"),),
        )
        absent_rows = cursor.fetchall() or []
        absent_by_date = {str(row.get("On_Date") or ""): row for row in absent_rows}
        working = 0.0
        present = 0.0
        absent_dates: List[str] = []
        for day in course_days:
            raw_date = str(day.get("On_Date") or "")
            try:
                parsed = datetime.strptime(raw_date[:10], "%Y-%m-%d")
            except Exception:
                parsed = None
            if parsed and academic_year:
                parts = str(academic_year).split("-")
                try:
                    if parsed.year not in {int(parts[0]), int(parts[1])}:
                        continue
                except Exception:
                    pass
            absent_row = absent_by_date.get(raw_date) or absent_by_date.get(raw_date[:10]) or {}
            period_marks = sum(1 for period in ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"] if safe_float(absent_row.get(period)) > 0)
            hours = safe_float(day.get("Hours"))
            absent_fraction = min(period_marks / hours, 1.0) if hours > 0 else (1.0 if period_marks else 0.0)
            working += 1.0
            present += max(0.0, 1.0 - absent_fraction)
            if period_marks and len(absent_dates) < 5:
                absent_dates.append(raw_date[:10])
        return {
            "working_days": round(working, 2),
            "present_days": round(present, 2),
            "absent_days": round(max(0, working - present), 2),
            "percentage": round((present / working) * 100, 2) if working > 0 else 0,
            "absent_dates": ", ".join(absent_dates) if absent_dates else "None",
        }

    cursor.execute(
        "SELECT * FROM attendance_monthlyattendance_course WHERE Course = %s AND Section = %s AND AcademicYear = %s LIMIT 1",
        (student.get("Course") or "", student.get("Section") or "", academic_year),
    )
    course_att = cursor.fetchone() or {}
    cursor.execute(
        """
        SELECT * FROM attendance_monthlyattendance_student
        WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Stud_ID = %s LIMIT 1
        """,
        (student.get("Course") or "", student.get("Section") or "", academic_year, student.get("Stud_ID")),
    )
    stud_att = cursor.fetchone() or {}
    working = sum(safe_float(course_att.get(month)) for month, _ in MONTH_COLUMNS)
    present = sum(safe_float(stud_att.get(month)) for month, _ in MONTH_COLUMNS)
    return {
        "working_days": round(working, 2),
        "present_days": round(present, 2),
        "absent_days": round(max(0, working - present), 2),
        "percentage": round((present / working) * 100, 2) if working > 0 else 0,
        "absent_dates": "Monthly mode",
    }


def get_exam_reports(cursor, student: Dict[str, Any], academic_year: str) -> List[Dict[str, Any]]:
    course = student.get("Course") or ""
    section = student.get("Section") or ""
    cursor.execute(
        """
        SELECT *
        FROM Exams_Marks
        WHERE Stud_ID = %s AND Course = %s AND Section = %s AND AcademicYear = %s
        ORDER BY id DESC
        """,
        (student.get("Stud_ID"), course, section, academic_year),
    )
    marks_rows = cursor.fetchall() or []
    reports = []
    for row in marks_rows:
        exam = row.get("Exam") or ""
        cursor.execute(
            "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course = %s AND AcademicYear = %s AND Exam = %s LIMIT 1",
            (course, academic_year, exam),
        )
        papers = cursor.fetchone() or {}
        cursor.execute(
            "SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course = %s AND AcademicYear = %s LIMIT 1",
            (course, academic_year),
        )
        total_papers = int(safe_float((cursor.fetchone() or {}).get("Total_Papers"))) or 12
        cursor.execute(
            """
            SELECT *
            FROM Exams_Marks
            WHERE Course = %s AND Section = %s AND AcademicYear = %s AND Exam = %s
            """,
            (course, section, academic_year, exam),
        )
        class_rows = cursor.fetchall() or []
        grade_rules = fetch_grade_rules(cursor, course, exam, academic_year)
        subjects = []
        total = 0.0
        class_total = 0.0
        total_max = 0.0
        result = "Pass"
        for index in range(1, total_papers + 1):
            name = papers.get(f"Paper{index}") or f"Paper {index}"
            max_mark = safe_float(papers.get(f"MaxMark{index}"))
            pass_mark = safe_float(papers.get(f"PassMark{index}"))
            mark = safe_float(row.get(f"Paper-{index}"))
            class_avg = round(
                sum(safe_float(class_row.get(f"Paper-{index}")) for class_row in class_rows) / len(class_rows),
                2,
            ) if class_rows else 0.0
            if max_mark <= 0 and mark <= 0:
                continue
            percentage = round((mark / max_mark) * 100, 2) if max_mark > 0 else 0
            class_avg_percentage = round((class_avg / max_mark) * 100, 2) if max_mark > 0 else 0
            grade_meta = resolve_grade_from_percentage(grade_rules, percentage)
            class_grade_meta = resolve_grade_from_percentage(grade_rules, class_avg_percentage)
            status = "Pass" if pass_mark <= 0 or mark >= pass_mark else "Fail"
            if status == "Fail":
                result = "Fail"
            subjects.append({
                "name": name,
                "mark": mark,
                "max": max_mark,
                "pass": pass_mark,
                "percentage": percentage,
                "grade": grade_meta.get("grade") or "",
                "grade_remark": grade_meta.get("remark") or "",
                "class_avg": class_avg,
                "class_avg_percentage": class_avg_percentage,
                "class_avg_grade": class_grade_meta.get("grade") or "",
                "status": status,
            })
            total += mark
            class_total += class_avg
            total_max += max_mark
        overall_percentage = round((total / total_max) * 100, 2) if total_max > 0 else 0
        class_percentage = round((class_total / total_max) * 100, 2) if total_max > 0 else 0
        overall_grade = resolve_grade_from_percentage(grade_rules, overall_percentage)
        class_grade = resolve_grade_from_percentage(grade_rules, class_percentage)
        reports.append({
            "exam": exam,
            "subjects": subjects,
            "total": round(total, 2),
            "total_max": round(total_max, 2),
            "percentage": overall_percentage,
            "grade": overall_grade.get("grade") or "",
            "grade_remark": overall_grade.get("remark") or "",
            "class_average_total": round(class_total, 2),
            "class_average_percentage": class_percentage,
            "class_average_grade": class_grade.get("grade") or "",
            "result": result,
        })
    return reports


def format_subject_lines(report: Dict[str, Any], max_subjects: int = 12, include_class_average: bool = True) -> str:
    lines = []
    for subject in (report.get("subjects") or [])[:max_subjects]:
        grade = f" {subject.get('grade')}" if subject.get("grade") else ""
        status = subject.get("status") or "-"
        line = (
            f"{subject.get('name')}: "
            f"{format_number(subject.get('mark'))}/{format_number(subject.get('max'))}"
            f" ({format_number(subject.get('percentage'))}%){grade} {status}"
        )
        if include_class_average and safe_float(subject.get("class_avg")) > 0:
            line += f" | Class avg {format_number(subject.get('class_avg'))}"
        lines.append(line)
    return "\n".join(lines) if lines else "-"


def format_exam_subject_blocks(reports: List[Dict[str, Any]], max_exams: int = 4) -> str:
    blocks = []
    for report in reports[:max_exams]:
        grade = f" Grade {report.get('grade')}" if report.get("grade") else ""
        header = (
            f"{report.get('exam') or 'Exam'}: "
            f"{format_number(report.get('total'))}/{format_number(report.get('total_max'))}"
            f" ({format_number(report.get('percentage'))}%){grade} - {report.get('result') or '-'}"
        )
        blocks.append(f"{header}\n{format_subject_lines(report, max_subjects=12, include_class_average=False)}")
    return "\n\n".join(blocks) if blocks else "No marks found"


def safe_filename(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_.-]+", "_", str(value or "").strip())
    return cleaned.strip("_") or "document"


def pdf_escape(value: Any) -> str:
    text = str(value if value is not None else "")
    text = text.encode("latin-1", "replace").decode("latin-1")
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def wrap_pdf_line(text: str, width: int = 86) -> List[str]:
    raw = str(text if text is not None else "")
    if not raw:
        return [""]
    words = raw.split()
    lines: List[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if len(candidate) > width and current:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines or [""]


def build_simple_pdf(title: str, lines: List[str]) -> bytes:
    wrapped_lines: List[str] = []
    wrapped_lines.extend(wrap_pdf_line(title, 70))
    wrapped_lines.append("")
    for line in lines:
        wrapped_lines.extend(wrap_pdf_line(line, 92))

    lines_per_page = 52
    pages = [wrapped_lines[index:index + lines_per_page] for index in range(0, len(wrapped_lines), lines_per_page)] or [[]]
    objects: List[bytes] = []

    def add_object(content: bytes) -> int:
        objects.append(content)
        return len(objects)

    catalog_id = add_object(b"")
    pages_id = add_object(b"")
    font_id = add_object(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    page_ids: List[int] = []

    for page_lines in pages:
        commands = ["BT", "/F1 10 Tf", "14 TL", "50 800 Td"]
        for line_index, line in enumerate(page_lines):
            if line_index:
                commands.append("T*")
            commands.append(f"({pdf_escape(line)}) Tj")
        commands.append("ET")
        stream = "\n".join(commands).encode("latin-1", "replace")
        content_id = add_object(
            f"<< /Length {len(stream)} >>\nstream\n".encode("latin-1") + stream + b"\nendstream"
        )
        page_id = add_object(
            (
                f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 595 842] "
                f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {content_id} 0 R >>"
            ).encode("latin-1")
        )
        page_ids.append(page_id)

    objects[catalog_id - 1] = f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode("latin-1")
    objects[pages_id - 1] = (
        f"<< /Type /Pages /Kids [{' '.join(f'{page_id} 0 R' for page_id in page_ids)}] /Count {len(page_ids)} >>"
    ).encode("latin-1")

    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj_id, content in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{obj_id} 0 obj\n".encode("latin-1"))
        output.extend(content)
        output.extend(b"\nendobj\n")
    xref_offset = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("latin-1"))
    output.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_id} 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF"
        ).encode("latin-1")
    )
    return bytes(output)


def get_recent_notices(cursor, student: Dict[str, Any]) -> List[str]:
    stud_id = str(student.get("Stud_ID") or "")
    course = student.get("Course") or ""
    section = student.get("Section") or ""
    cursor.execute(
        """
        SELECT message, created_at
        FROM School_Notifications
        WHERE is_active = 1
          AND (stud_id = %s OR (target_type = 'student' AND target_value = %s)
               OR (target_type = 'class' AND target_value = %s)
               OR (target_type = 'section' AND target_value IN (%s, %s))
               OR target_type = 'all')
        ORDER BY created_at DESC
        LIMIT 5
        """,
        (stud_id, stud_id, course, section, f"{course}-{section}"),
    )
    return [f"{row.get('created_at')}: {row.get('message')}" for row in cursor.fetchall() or []]


def get_parent_notes(cursor, student: Dict[str, Any]) -> List[str]:
    notes: List[str] = []
    stud_id = str(student.get("Stud_ID") or "")
    if table_exists(cursor, "grievance_tickets"):
        cursor.execute(
            "SELECT title, status, updated_at FROM grievance_tickets WHERE stud_id = %s ORDER BY updated_at DESC LIMIT 5",
            (stud_id,),
        )
        notes.extend([f"Grievance [{row.get('status')}]: {row.get('title')} ({row.get('updated_at')})" for row in cursor.fetchall() or []])
    if table_exists(cursor, "student_sickroom_visits"):
        cursor.execute(
            "SELECT visit_date, reason, action_taken FROM student_sickroom_visits WHERE stud_id = %s ORDER BY visit_date DESC, id DESC LIMIT 5",
            (stud_id,),
        )
        notes.extend([f"Sick room {row.get('visit_date')}: {row.get('reason') or '-'} | {row.get('action_taken') or '-'}" for row in cursor.fetchall() or []])
    return notes


def get_last_fee_receipt(cursor, student: Dict[str, Any], academic_year: str) -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT Fee_Reciept_No, On_Date, Type, Amount_Paid, PaidBy, Details, Time
        FROM fees_feestransactions
        WHERE Stud_ID = %s AND AcademicYear = %s
        ORDER BY ID DESC
        LIMIT 1
        """,
        (student.get("Stud_ID"), academic_year),
    )
    return cursor.fetchone() or {}


def build_fee_receipt_pdf(cursor, student: Dict[str, Any], academic_year: str, receipt: Dict[str, Any]) -> Dict[str, Any]:
    fee = build_fee_summary(cursor, student, academic_year)
    receipt_no = receipt.get("Fee_Reciept_No") or "latest"
    pending = [row for row in fee["details"] if row["balance"] > 0]
    lines = [
        f"Student: {student.get('Stud_Name') or ''} ({student.get('Stud_ID') or ''})",
        f"Class: {student.get('Course') or ''} - {student.get('Section') or ''}",
        f"Academic Year: {academic_year}",
        f"Receipt No: {receipt_no}",
        f"Date: {str(receipt.get('On_Date') or '')[:10]}",
        f"Time: {receipt.get('Time') or '-'}",
        f"Fee Type: {receipt.get('Type') or '-'}",
        f"Paid: Rs. {money(receipt.get('Amount_Paid'))}",
        f"Paid By: {receipt.get('PaidBy') or '-'}",
        f"Remarks: {receipt.get('Details') or '-'}",
        "",
        "Fee Summary",
        f"Expected: Rs. {money(fee['total_expected'])}",
        f"Paid: Rs. {money(fee['total_paid'])}",
        f"Concession: Rs. {money(fee['total_concession'])}",
        f"Balance: Rs. {money(fee['balance'])}",
        "",
        "Pending Fee Heads",
    ]
    if pending:
        lines.extend([f"- {row['fee_type']}: Rs. {money(row['balance'])}" for row in pending])
    else:
        lines.append("- No pending fee")
    filename = f"fee_receipt_{safe_filename(str(student.get('Stud_ID') or 'student'))}_{safe_filename(str(receipt_no))}.pdf"
    return {
        "filename": filename,
        "caption": f"Fee receipt PDF for {student.get('Stud_Name') or 'Student'}",
        "bytes": build_simple_pdf("Official Fee Receipt", lines),
    }


def build_progress_report_pdf(cursor, student: Dict[str, Any], academic_year: str, reports: List[Dict[str, Any]]) -> Dict[str, Any]:
    attendance = get_attendance(cursor, student, academic_year)
    fee = build_fee_summary(cursor, student, academic_year)
    valid_reports = [report for report in reports if report.get("total_max")]
    average = round(sum(report["percentage"] for report in valid_reports) / len(valid_reports), 2) if valid_reports else 0
    lines = [
        f"Student: {student.get('Stud_Name') or ''} ({student.get('Stud_ID') or ''})",
        f"Class: {student.get('Course') or ''} - {student.get('Section') or ''}",
        f"Parent: {student.get('Father_Name') or student.get('Mother_Name') or '-'}",
        f"Academic Year: {academic_year}",
        "",
        "Overall Snapshot",
        f"Attendance: {format_number(attendance.get('percentage'))}% ({format_number(attendance.get('present_days'))}/{format_number(attendance.get('working_days'))})",
        f"Fee Balance: Rs. {money(fee['balance'])}",
        f"Exam Average: {format_number(average)}%",
        "",
        "Exam Performance",
    ]
    if not reports:
        lines.append("No exam marks found.")
    for report in reports[:6]:
        grade = f" Grade {report.get('grade')}" if report.get("grade") else ""
        lines.extend([
            "",
            f"{report.get('exam') or 'Exam'}: {format_number(report.get('total'))}/{format_number(report.get('total_max'))} ({format_number(report.get('percentage'))}%){grade} - {report.get('result') or '-'}",
        ])
        for subject in report.get("subjects", [])[:12]:
            subject_grade = f" {subject.get('grade')}" if subject.get("grade") else ""
            lines.append(
                f"  {subject.get('name')}: {format_number(subject.get('mark'))}/{format_number(subject.get('max'))} "
                f"({format_number(subject.get('percentage'))}%){subject_grade} {subject.get('status') or '-'}"
            )
    filename = f"progress_report_{safe_filename(str(student.get('Stud_ID') or 'student'))}_{safe_filename(academic_year)}.pdf"
    return {
        "filename": filename,
        "caption": f"Progress report PDF for {student.get('Stud_Name') or 'Student'}",
        "bytes": build_simple_pdf("Progress Report", lines),
    }


def service_values(cursor, student: Dict[str, Any], service_key: str, templates: Dict[str, str]) -> str:
    academic_year = get_current_academic_year(cursor)
    name = student.get("Stud_Name") or "Student"
    base = {
        "student_name": name,
        "stud_id": student.get("Stud_ID") or "",
        "course": student.get("Course") or "",
        "section": student.get("Section") or "",
        "parent_name": student.get("Father_Name") or student.get("Mother_Name") or "",
        "mobile": student.get("MobileNumber") or "",
        "academic_year": academic_year,
    }
    if service_key == "lookup":
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), base)
    if service_key == "fee_balance":
        fee = build_fee_summary(cursor, student, academic_year)
        pending = [f"{row['fee_type']} Rs.{money(row['balance'])}" for row in fee["details"] if row["balance"] > 0]
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {
            **base,
            "total_expected": money(fee["total_expected"]),
            "total_paid": money(fee["total_paid"]),
            "total_concession": money(fee["total_concession"]),
            "balance": money(fee["balance"]),
            "pending_fees": ", ".join(pending) if pending else "No pending fee",
        })
    if service_key == "fee_receipt":
        row = get_last_fee_receipt(cursor, student, academic_year)
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {
            **base,
            "receipt_no": row.get("Fee_Reciept_No") or "No receipt found",
            "date": row.get("On_Date") or "-",
            "fee_type": row.get("Type") or "-",
            "amount_paid": money(row.get("Amount_Paid")),
            "paid_by": row.get("PaidBy") or "-",
        })
    if service_key == "fee_receipt_pdf":
        row = get_last_fee_receipt(cursor, student, academic_year)
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {
            **base,
            "receipt_no": row.get("Fee_Reciept_No") or "No receipt found",
        })
    if service_key == "attendance":
        att = get_attendance(cursor, student, academic_year)
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {**base, **att})
    reports = get_exam_reports(cursor, student, academic_year)
    if service_key == "exams":
        template = templates.get(service_key, DEFAULT_TEMPLATES[service_key])
        if "{exam_subject_lines}" not in template:
            template = DEFAULT_TEMPLATES[service_key]
        return render_template(template, {
            **base,
            "exam_list": ", ".join(row["exam"] for row in reports) or "No exams found",
            "exam_subject_lines": format_exam_subject_blocks(reports),
        })
    if service_key == "marks_latest":
        latest = reports[0] if reports else {}
        subject_lines = format_subject_lines(latest, max_subjects=12)
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {
            **base,
            "exam": latest.get("exam") or "No exam found",
            "total": latest.get("total", 0),
            "total_max": latest.get("total_max", 0),
            "percentage": latest.get("percentage", 0),
            "grade": latest.get("grade") or "-",
            "result": latest.get("result", "-"),
            "subject_lines": subject_lines or "-",
        })
    if service_key == "marks_all":
        lines = "\n".join(
            f"{row['exam']}: {format_number(row['total'])}/{format_number(row['total_max'])} "
            f"({format_number(row['percentage'])}%) Grade {row.get('grade') or '-'} {row['result']}"
            for row in reports[:8]
        )
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {**base, "exam_lines": lines or "No marks found"})
    if service_key == "progress_report_pdf":
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), base)
    if service_key == "progress_brief":
        fee = build_fee_summary(cursor, student, academic_year)
        att = get_attendance(cursor, student, academic_year)
        valid_reports = [row for row in reports if row.get("total_max")]
        avg = round(sum(row["percentage"] for row in valid_reports) / len(valid_reports), 2) if valid_reports else 0
        action = "Stable" if att["percentage"] >= 75 and fee["balance"] <= 0 and avg >= 60 else "Follow-up recommended"
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {**base, "attendance_percentage": att["percentage"], "fee_balance": money(fee["balance"]), "exam_average": avg, "action": action})
    if service_key == "notices":
        notices = get_recent_notices(cursor, student)
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {**base, "notice_lines": "\n".join(notices) or "No recent notices"})
    if service_key == "parent_notes":
        notes = get_parent_notes(cursor, student)
        return render_template(templates.get(service_key, DEFAULT_TEMPLATES[service_key]), {**base, "note_lines": "\n".join(notes) or "No parent/support notes found"})
    return "Unknown service."


def run_service(identifier: str, service_key: str, templates: Dict[str, str]) -> str:
    conn = database.get_db_connection()
    if not conn:
        raise ValueError("Database connection failed.")
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        student = find_student(cursor, identifier)
        return service_values(cursor, student, service_key, templates)
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


def build_service_document(identifier: str, service_key: str) -> Optional[Dict[str, Any]]:
    if service_key not in {"fee_receipt_pdf", "progress_report_pdf"}:
        return None
    conn = database.get_db_connection()
    if not conn:
        raise ValueError("Database connection failed.")
    try:
        database.ensure_notification_tables(conn)
        cursor = conn.cursor(dictionary=True)
        student = find_student(cursor, identifier)
        academic_year = get_current_academic_year(cursor)
        if service_key == "fee_receipt_pdf":
            receipt = get_last_fee_receipt(cursor, student, academic_year)
            if not receipt:
                raise ValueError("No fee receipt found for this student.")
            return build_fee_receipt_pdf(cursor, student, academic_year, receipt)
        reports = get_exam_reports(cursor, student, academic_year)
        return build_progress_report_pdf(cursor, student, academic_year, reports)
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


def send_service_document_if_needed(token: str, chat_id: Any, identifier: str, service_key: str) -> Optional[str]:
    document = build_service_document(identifier, service_key)
    if not document:
        return None
    send_document(
        token,
        chat_id,
        document["bytes"],
        document["filename"],
        document.get("caption") or "ERP PDF document",
    )
    return document["filename"]


def handle_message(token: str, config: Dict[str, Any], message: Dict[str, Any]) -> None:
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    text = str(message.get("text") or "").strip()
    user = message.get("from") or {}
    user_id = user.get("id") or ""
    username = user.get("username") or " ".join(str(user.get(key) or "") for key in ("first_name", "last_name")).strip()
    if not allowed_chat(config, chat_id):
        response = "This chat is not allowed for ERP Telegram Agent."
        send_message(token, chat_id, response)
        log_user_query(chat_id, user_id, username, "message", text, "", "", response, "blocked", "Chat not allowed", message)
        return
    context = CHAT_CONTEXT.setdefault(str(chat_id), {})
    services = config.get("services") or DEFAULT_SERVICES
    templates = config.get("templates") or DEFAULT_TEMPLATES
    if text.lower() in {"/start", "start", "/help", "help"}:
        response = config.get("welcome_message") or "Send student ID or mobile number, then choose a service."
        send_message(token, chat_id, response, service_keyboard(services))
        log_user_query(chat_id, user_id, username, "message", text, "help", context.get("identifier", ""), response, "ok", "", message)
        return
    if not text:
        response = telegram_guideline("Please send text with a student ID, mobile number, or command.")
        send_message(token, chat_id, response, service_keyboard(services))
        log_user_query(chat_id, user_id, username, "message", text, "", "", response, "invalid", "Empty text", message)
        return
    command_parts = text.split(maxsplit=1)
    command = command_parts[0].lower()
    command_map = {
        "/fee": "fee_balance",
        "/receipt": "fee_receipt",
        "/receiptpdf": "fee_receipt_pdf",
        "/attendance": "attendance",
        "/marks": "marks_latest",
        "/exams": "exams",
        "/progresspdf": "progress_report_pdf",
        "/progress": "progress_brief",
        "/notices": "notices",
        "/notes": "parent_notes",
    }
    if command in command_map:
        identifier = command_parts[1].strip() if len(command_parts) > 1 else context.get("identifier", "")
        if not identifier:
            context["pending_service"] = command_map[command]
            response = telegram_guideline("Please send student ID or registered mobile number for this service.")
            send_message(token, chat_id, response, service_keyboard(services))
            log_user_query(chat_id, user_id, username, "message", text, command_map[command], "", response, "needs_identifier", "", message)
            return
        try:
            response = run_service(identifier, command_map[command], templates)
            context["identifier"] = identifier
            send_message(token, chat_id, response, service_keyboard(services))
            sent_file = send_service_document_if_needed(token, chat_id, identifier, command_map[command])
            if sent_file:
                response = f"{response}\n\nDocument sent: {sent_file}"
            log_bot_message(chat_id, username, "in", command_map[command], text, response)
            log_user_query(chat_id, user_id, username, "message", text, command_map[command], identifier, response, "ok", "", message)
        except Exception as exc:
            response = telegram_guideline(str(exc))
            send_message(token, chat_id, response, service_keyboard(services))
            log_bot_message(chat_id, username, "in", command_map[command], text, "", "error", str(exc))
            log_user_query(chat_id, user_id, username, "message", text, command_map[command], identifier, response, "error", str(exc), message)
        return
    if text.startswith("/"):
        response = telegram_guideline(f"Unknown command: {command}")
        send_message(token, chat_id, response, service_keyboard(services))
        log_user_query(chat_id, user_id, username, "message", text, "", context.get("identifier", ""), response, "invalid", "Unknown command", message)
        return
    try:
        service_key = context.get("pending_service") or "lookup"
        student_response = run_service(text, service_key, templates)
        context["identifier"] = text
        context.pop("pending_service", None)
        send_message(token, chat_id, student_response, service_keyboard(services))
        sent_file = send_service_document_if_needed(token, chat_id, text, service_key)
        if sent_file:
            student_response = f"{student_response}\n\nDocument sent: {sent_file}"
        log_bot_message(chat_id, username, "in", service_key, text, student_response)
        log_user_query(chat_id, user_id, username, "message", text, service_key, text, student_response, "ok", "", message)
    except Exception as exc:
        response = telegram_guideline(str(exc))
        send_message(token, chat_id, response, service_keyboard(services))
        log_bot_message(chat_id, username, "in", "", text, "", "error", str(exc))
        log_user_query(chat_id, user_id, username, "message", text, "", text, response, "error", str(exc), message)


def handle_callback(token: str, config: Dict[str, Any], callback: Dict[str, Any]) -> None:
    chat_id = (callback.get("message") or {}).get("chat", {}).get("id")
    data = str(callback.get("data") or "")
    callback_id = callback.get("id") or ""
    user = callback.get("from") or {}
    user_id = user.get("id") or ""
    username = user.get("username") or " ".join(str(user.get(key) or "") for key in ("first_name", "last_name")).strip()
    if not data.startswith("svc:"):
        answer_callback(token, callback_id)
        log_user_query(chat_id, user_id, username, "callback", data, "", "", "", "ignored", "Unknown callback", callback)
        return
    service_key = data.split(":", 1)[1]
    context = CHAT_CONTEXT.setdefault(str(chat_id), {})
    identifier = context.get("identifier", "")
    answer_callback(token, callback_id, "Working...")
    if not identifier:
        context["pending_service"] = service_key
        response = telegram_guideline("Please send student ID or registered mobile number for this service.")
        send_message(token, chat_id, response)
        log_user_query(chat_id, user_id, username, "callback", data, service_key, "", response, "needs_identifier", "", callback)
        return
    try:
        response = run_service(identifier, service_key, config.get("templates") or DEFAULT_TEMPLATES)
        send_message(token, chat_id, response, service_keyboard(config.get("services") or DEFAULT_SERVICES))
        sent_file = send_service_document_if_needed(token, chat_id, identifier, service_key)
        if sent_file:
            response = f"{response}\n\nDocument sent: {sent_file}"
        log_bot_message(chat_id, username, "callback", service_key, identifier, response)
        log_user_query(chat_id, user_id, username, "callback", data, service_key, identifier, response, "ok", "", callback)
    except Exception as exc:
        response = telegram_guideline(str(exc))
        send_message(token, chat_id, response, service_keyboard(config.get("services") or DEFAULT_SERVICES))
        log_bot_message(chat_id, username, "callback", service_key, identifier, "", "error", str(exc))
        log_user_query(chat_id, user_id, username, "callback", data, service_key, identifier, response, "error", str(exc), callback)


def bot_loop() -> None:
    with BOT_LOCK:
        BOT_STATE.update({"running": True, "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "last_error": ""})
    log_backend_event("telegram_bot_loop_started")
    consecutive_failures = 0
    retry_delay = TELEGRAM_RETRY_DELAY_SECONDS
    while not BOT_STOP_EVENT.is_set():
        conn = database.get_db_connection()
        if not conn:
            time.sleep(5)
            continue
        try:
            config = get_config_row(conn, include_token=True)
            token = config.get("bot_token") or ""
            if not token:
                raise RuntimeError("Telegram bot token is not configured.")
            offset = int(config.get("last_update_id") or 0) + 1
            result = telegram_api(token, "getUpdates", {"timeout": 25, "offset": offset, "allowed_updates": json.dumps(["message", "callback_query"])}, timeout=35)
            consecutive_failures = 0
            retry_delay = TELEGRAM_RETRY_DELAY_SECONDS
            for update in result.get("result") or []:
                update_id = int(update.get("update_id") or 0)
                if update.get("message"):
                    handle_message(token, config, update["message"])
                if update.get("callback_query"):
                    handle_callback(token, config, update["callback_query"])
                update_last_update_id(update_id)
                with BOT_LOCK:
                    BOT_STATE["last_update_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        except urllib.error.URLError as exc:
            consecutive_failures += 1
            with BOT_LOCK:
                BOT_STATE["last_error"] = f"Telegram network error: {exc}"
            _log_telegram_loop_failure(
                "telegram_bot_network_error",
                str(exc),
                consecutive_failures=consecutive_failures,
                retry_delay=retry_delay,
                level="WARNING",
            )
            time.sleep(retry_delay)
            retry_delay = min(retry_delay * 2, TELEGRAM_MAX_RETRY_DELAY_SECONDS)
        except Exception as exc:
            consecutive_failures += 1
            with BOT_LOCK:
                BOT_STATE["last_error"] = str(exc)
            _log_telegram_loop_failure(
                "telegram_bot_loop_error",
                str(exc),
                consecutive_failures=consecutive_failures,
                retry_delay=retry_delay,
            )
            time.sleep(retry_delay)
            retry_delay = min(retry_delay * 2, TELEGRAM_MAX_RETRY_DELAY_SECONDS)
        finally:
            try:
                conn.close()
            except Exception:
                pass
    with BOT_LOCK:
        BOT_STATE["running"] = False
    log_backend_event("telegram_bot_loop_stopped")


def start_bot_thread() -> bool:
    global BOT_THREAD
    with BOT_LOCK:
        if BOT_THREAD and BOT_THREAD.is_alive():
            BOT_STATE["running"] = True
            return False
        BOT_STOP_EVENT.clear()
        BOT_THREAD = threading.Thread(target=bot_loop, name="telegram-erp-bot", daemon=True)
        BOT_THREAD.start()
        return True


def stop_bot_thread() -> None:
    BOT_STOP_EVENT.set()
    with BOT_LOCK:
        BOT_STATE["running"] = False


def start_bot_if_requested() -> None:
    conn = database.get_db_connection()
    if not conn:
        return
    try:
        config = get_config_row(conn, include_token=True)
        if config.get("is_running_requested") and config.get("bot_token"):
            start_bot_thread()
    finally:
        conn.close()


@router.get("/services")
def get_telegram_services(user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_services_requested", username=user.get("username"), role=user.get("role"))
    return {"status": "success", "services": DEFAULT_SERVICES, "templates": DEFAULT_TEMPLATES}


@router.get("/config")
def get_telegram_config(user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_config_requested", username=user.get("username"), role=user.get("role"))
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        return {"status": "success", "data": get_config_row(conn)}
    finally:
        conn.close()


@router.post("/config")
def save_telegram_config(payload: TelegramConfigPayload, user: dict = Depends(require_roles("admin"))):
    log_backend_event(
        "telegram_config_save_requested",
        username=user.get("username"),
        role=user.get("role"),
        bot_name=payload.bot_name,
        token_supplied=bool(payload.bot_token.strip()),
        enabled_services=[item.get("key") for item in payload.services if item.get("enabled", True)],
    )
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_telegram_bot_tables(conn)
        current = get_config_row(conn, include_token=True)
        next_token = payload.bot_token.strip() or current.get("bot_token", "")
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE telegram_bot_settings
            SET bot_token = %s,
                bot_name = %s,
                allowed_chat_ids = %s,
                welcome_message = %s,
                services_json = %s,
                templates_json = %s
            WHERE id = 1
            """,
            (
                next_token,
                payload.bot_name.strip(),
                payload.allowed_chat_ids.strip(),
                payload.welcome_message.strip(),
                json.dumps(payload.services or DEFAULT_SERVICES),
                json.dumps({**DEFAULT_TEMPLATES, **(payload.templates or {})}),
            ),
        )
        conn.commit()
        log_backend_event("telegram_config_saved", username=user.get("username"), bot_name=payload.bot_name)
        return {"status": "success", "message": "Telegram bot connector saved.", "data": get_config_row(conn)}
    except Exception as exc:
        conn.rollback()
        log_backend_event("telegram_config_save_failed", username=user.get("username"), error=str(exc))
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/status")
def get_telegram_status(user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_status_requested", username=user.get("username"), role=user.get("role"))
    with BOT_LOCK:
        state = dict(BOT_STATE)
    state["thread_alive"] = bool(BOT_THREAD and BOT_THREAD.is_alive())
    return {"status": "success", "data": state}


@router.get("/queries")
def get_telegram_queries(limit: int = 80, user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_queries_requested", username=user.get("username"), role=user.get("role"), limit=limit)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_telegram_bot_tables(conn)
        cursor = conn.cursor(dictionary=True)
        safe_limit = max(10, min(int(limit or 80), 250))
        cursor.execute(
            """
            SELECT id, chat_id, telegram_user_id, telegram_user, query_type, query_text,
                   service_key, identifier, response_text, status, error_text, created_at
            FROM telegram_bot_user_queries
            ORDER BY id DESC
            LIMIT %s
            """,
            (safe_limit,),
        )
        rows = cursor.fetchall() or []
        return {"status": "success", "data": rows}
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


@router.post("/start")
def start_telegram_bot(user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_start_requested", username=user.get("username"), role=user.get("role"))
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        config = get_config_row(conn, include_token=True)
        if not config.get("bot_token"):
            raise HTTPException(status_code=400, detail="Save Telegram bot token before starting.")
        cursor = conn.cursor()
        cursor.execute("UPDATE telegram_bot_settings SET is_running_requested = 1, last_error = NULL WHERE id = 1")
        conn.commit()
        started = start_bot_thread()
        log_backend_event("telegram_start_completed", username=user.get("username"), started=started)
        return {"status": "success", "message": "Telegram bot started." if started else "Telegram bot is already running.", "data": dict(BOT_STATE)}
    finally:
        conn.close()


@router.post("/stop")
def stop_telegram_bot(user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_stop_requested", username=user.get("username"), role=user.get("role"))
    conn = database.get_db_connection()
    if conn:
        try:
            ensure_telegram_bot_tables(conn)
            cursor = conn.cursor()
            cursor.execute("UPDATE telegram_bot_settings SET is_running_requested = 0 WHERE id = 1")
            conn.commit()
        finally:
            conn.close()
    stop_bot_thread()
    log_backend_event("telegram_stop_completed", username=user.get("username"))
    return {"status": "success", "message": "Telegram bot stopped.", "data": dict(BOT_STATE)}


@router.post("/preview")
def preview_telegram_service(payload: TelegramServicePreviewPayload, user: dict = Depends(require_roles("admin"))):
    log_backend_event("telegram_preview_requested", username=user.get("username"), service=payload.service, identifier=payload.identifier)
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        config = get_config_row(conn)
        response = run_service(payload.identifier, payload.service, config.get("templates") or DEFAULT_TEMPLATES)
        return {"status": "success", "message": response}
    except Exception as exc:
        log_backend_event("telegram_preview_failed", username=user.get("username"), service=payload.service, error=str(exc))
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        conn.close()
