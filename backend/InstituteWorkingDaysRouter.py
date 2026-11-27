"""Institute calendar, independent of student and faculty attendance."""
import calendar
import json
import re
from datetime import date, time, datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from StudentAttendanceRouter import academic_year_months, MONTH_COLUMNS
from CalendarModels import DayEntry, Scope, MonthlyEntry
import database
from AuthRouter import require_roles

router = APIRouter(prefix="/api/institute-working-days", tags=["Institute Working Days"])
SCHEMA = "CREATE TABLE IF NOT EXISTS institute_working_days (\n    on_date DATE PRIMARY KEY,\n    status VARCHAR(12) NOT NULL,\n    note VARCHAR(250) NOT NULL DEFAULT '',\n    updated_by VARCHAR(120) NOT NULL DEFAULT '',\n    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"

class MonthSave(BaseModel):
    year: int = Field(ge=1900, le=2200)
    month: int = Field(ge=1, le=12)
    days: list[DayEntry] = Field(max_length=31)

    @model_validator(mode="after")
    def validate_dates(self):
        dates = [day.on_date for day in self.days]
        if len(set(dates)) != len(dates):
            raise ValueError("Duplicate dates are not allowed")
        if any(day.year != self.year or day.month != self.month for day in dates):
            raise ValueError("Every date must belong to the selected month")
        return self

def connect():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "Database connection unavailable")
    try:
        if not database.is_production_safe_mode():
            cursor = conn.cursor()
            try:
                cursor.execute(SCHEMA)
                conn.commit()
                ensure_calendar_schema(conn)
            finally:
                cursor.close()
        return conn
    except Exception:
        conn.close()
        raise

def month_totals(year, month, rows):
    working = sum(row["status"] == "working" for row in rows)
    holidays = sum(row["status"] == "holiday" for row in rows)
    return {"month": month, "working": working, "holidays": holidays,
            "unmarked": calendar.monthrange(year, month)[1] - working - holidays}

@router.get("")
def get_calendar(year: int = Query(ge=1900, le=2200), user=Depends(require_roles("faculty"))):
    conn = connect()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute("SELECT on_date, status, note FROM institute_working_days WHERE course = '' AND section = '' AND on_date >= %s AND on_date < %s ORDER BY on_date", (date(year, 1, 1), date(year + 1, 1, 1)))
            rows = cursor.fetchall()
            days = [{**row, "on_date": row["on_date"].isoformat()} for row in rows]
            months = [month_totals(year, month, [row for row in rows if row["on_date"].month == month]) for month in range(1, 13)]
            return {"days": days, "months": months, "year": year}
        finally:
            cursor.close()
    finally:
        conn.close()

@router.post("")
def save_calendar(payload: MonthSave, user=Depends(require_roles("admin"))):
    from CalendarWorkspace import execute_batch, BatchSave, DayGroup
    # Legacy calendar-year clients still use the same approvals and transaction guard.
    groups = {}
    for day in payload.days:
        start = day.on_date.year - (day.on_date.month < 6)
        academic_year = f"{start}-{str(start + 1)[-2:]}"
        groups.setdefault(academic_year, []).append(day)
    # A month never crosses an academic year; an empty save is a harmless no-op.
    result = {"status":"success"}
    for year, days in groups.items():
        result = execute_batch(BatchSave(academic_year=year,day_groups=[DayGroup(scopes=[Scope()],days=days)]),user,legacy=True)
    return result


class WorkspaceDaySave(BaseModel):
    academic_year: str = Field(min_length=4, max_length=45)
    start_month: int = Field(default=6, ge=1, le=12)
    scopes: list[Scope] = Field(min_length=1, max_length=200)
    days: list[DayEntry] = Field(max_length=366)
    restore: bool = False

class WorkspaceMonthSave(BaseModel):
    academic_year: str = Field(min_length=4, max_length=45)
    start_month: int = Field(default=6, ge=1, le=12)
    scopes: list[Scope] = Field(min_length=1, max_length=200)
    months: list[MonthlyEntry] = Field(max_length=12)

def ensure_calendar_schema(conn):
    """Backward-compatible additions to the existing two attendance master tables."""
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute(SCHEMA)
        cursor.execute("SHOW COLUMNS FROM institute_working_days")
        columns = {row["Field"] for row in cursor.fetchall()}
        additions = {"course": "VARCHAR(45) NOT NULL DEFAULT ''", "section": "VARCHAR(45) NOT NULL DEFAULT ''", "details_json": "JSON NULL"}
        clauses = [f"ADD COLUMN `{name}` {definition}" for name, definition in additions.items() if name not in columns]
        if "course" not in columns:
            clauses.extend(["DROP PRIMARY KEY", "ADD PRIMARY KEY (on_date, course, section)"])
        if clauses:
            cursor.execute("ALTER TABLE institute_working_days " + ", ".join(clauses))
        cursor.execute("SHOW COLUMNS FROM attendance_monthlyattendance_course LIKE 'calendar_meta'")
        if not cursor.fetchone():
            cursor.execute("ALTER TABLE attendance_monthlyattendance_course ADD COLUMN calendar_meta JSON NULL")
        conn.commit()
    finally:
        cursor.close()

def decode_meta(raw):
    if isinstance(raw, dict):
        return raw
    return json.loads(raw) if raw else {}

def validate_workspace(cursor, academic_year, start_month, scopes):
    setup = database.get_cached_setup_data()
    known = set(setup.get("courses") or [])
    sections = setup.get("sections_by_course") or {}
    for scope in scopes:
        if (scope.course and scope.course not in known) or (scope.section and scope.section not in sections.get(scope.course, [])):
            raise HTTPException(422, "Choose a class and section from this institute")
        if not scope.course and scope.section:
            raise HTTPException(422, "A section requires a class")
    if len({(scope.course, scope.section) for scope in scopes}) != len(scopes):
        raise HTTPException(422, "Duplicate class scopes")
    if len(scopes) > 1 and any(not scope.course for scope in scopes):
        raise HTTPException(422, "Choose institute defaults or selected classes, not both")
    if not re.fullmatch(r"[0-9]{4}(?:[-/][0-9]{2,4})?", academic_year) or not 1900 <= int(academic_year[:4]) <= 2200:
        raise HTTPException(422, "Choose a valid academic year")
    return academic_year_months(academic_year, start_month)

@router.get("/workspace")
def get_workspace(academic_year: str = Query(min_length=4, max_length=45), start_month: int = Query(default=6, ge=1, le=12), user=Depends(require_roles("faculty"))):
    conn = connect()
    try:
        cursor = conn.cursor(dictionary=True)
        try:
            months = validate_workspace(cursor, academic_year, start_month, [])
            first = date(months[0]["year"], list(calendar.month_name).index(months[0]["column"]), 1)
            end = date(first.year + 1, first.month, 1)
            cursor.execute("SELECT * FROM institute_working_days WHERE on_date >= %s AND on_date < %s ORDER BY on_date", (first, end))
            raw_days = cursor.fetchall()
            days = []
            for row in raw_days:
                days.append({"on_date":row["on_date"].isoformat(), "course":row.get("course") or "", "section":row.get("section") or "", "status":row["status"], "note":row.get("note") or "", **decode_meta(row.get("details_json"))})
            cursor.execute("SELECT * FROM attendance_monthlyattendance_course WHERE AcademicYear = %s ORDER BY id", (academic_year,))
            raw_months = cursor.fetchall()
            monthly = []
            for row in raw_months:
                meta = decode_meta(row.get("calendar_meta"))
                for column in MONTH_COLUMNS:
                    item = meta.get(column)
                    if item and item.get("inherit"):
                        continue
                    # Existing legacy values remain authoritative; new rows only override explicitly saved months.
                    if item is None and meta.get("managed"):
                        continue
                    monthly.append({"course":"" if row.get("Course") == "__INSTITUTE__" else row.get("Course") or "", "section":row.get("Section") or "", "column":column, "working":float(row.get(column) or 0), "holidays":item.get("holidays") if item else None, "hours":item.get("hours") if item else None, "review_note":item.get("review_note", "") if item else "", "source":"manual" if item else "legacy"})
            from CalendarWorkspace import workspace_extras
            return {"days":days, "monthly":monthly, "months":months, "can_edit":user.get("role") == "admin", **workspace_extras(raw_days, raw_months, user)}
        finally:
            cursor.close()
    except database.mysql.connector.Error as error:
        if getattr(error, "errno", None) in (1146, 1054):
            raise HTTPException(503, "Calendar database upgrade is pending. Run the institute calendar migration and retry.") from error
        raise
    finally:
        conn.close()

def _write_workspace_days(payload, user, conn=None):
    owns_connection = conn is None
    conn = conn or connect()
    try:
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        try:
            months = validate_workspace(cursor, payload.academic_year, payload.start_month, payload.scopes)
            allowed = {(month["year"], list(calendar.month_name).index(month["column"])) for month in months}
            if len({day.on_date for day in payload.days}) != len(payload.days) or any((day.on_date.year, day.on_date.month) not in allowed for day in payload.days):
                raise HTTPException(422, "Dates must be unique and within the selected academic year")
            for scope in payload.scopes:
                for day in payload.days:
                    if payload.restore or (day.status == "unmarked" and not scope.course):
                        cursor.execute("DELETE FROM institute_working_days WHERE on_date=%s AND course=%s AND section=%s", (day.on_date, scope.course, scope.section))
                    else:
                        details = day.model_dump(mode="json", exclude={"on_date","status","note"})
                        cursor.execute("INSERT INTO institute_working_days (on_date, course, section, status, note, details_json, updated_by) VALUES (%s,%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE status=VALUES(status), note=VALUES(note), details_json=VALUES(details_json), updated_by=VALUES(updated_by)", (day.on_date, scope.course, scope.section, day.status, day.note.strip(), json.dumps(details), user.get("username", "")))
            if owns_connection:
                conn.commit()
            return {"status":"success"}
        except Exception:
            if owns_connection:
                conn.rollback()
            raise
        finally:
            cursor.close()
    finally:
        if owns_connection:
            conn.close()

def _write_workspace_months(payload, user, conn=None):
    owns_connection = conn is None
    conn = conn or connect()
    try:
        conn.autocommit = False
        cursor = conn.cursor(dictionary=True)
        locked = False
        try:
            months = validate_workspace(cursor, payload.academic_year, payload.start_month, payload.scopes)
            allowed = {(month["year"], list(calendar.month_name).index(month["column"])) for month in months}
            keys = [(item.year, item.month) for item in payload.months]
            if len(set(keys)) != len(keys) or any(key not in allowed for key in keys):
                raise HTTPException(422, "Months must be unique and within the academic year")
            # Legacy table IDs are assigned manually. Serialize allocation within this tenant database.
            lock_name = "calendar-months:" + str(conn.database)
            if owns_connection:
                cursor.execute("SELECT GET_LOCK(%s, 10) AS acquired", (lock_name,))
                if not (cursor.fetchone() or {}).get("acquired"):
                    raise HTTPException(409, "Another calendar save is in progress; retry")
                locked = True
            for scope in payload.scopes:
                course = scope.course or "__INSTITUTE__"
                if scope.course and not scope.section:
                    cursor.execute("SELECT * FROM attendance_monthlyattendance_course WHERE Course=%s AND AcademicYear=%s ORDER BY id FOR UPDATE", (course, payload.academic_year))
                else:
                    cursor.execute("SELECT * FROM attendance_monthlyattendance_course WHERE Course=%s AND Section=%s AND AcademicYear=%s ORDER BY id FOR UPDATE", (course, scope.section, payload.academic_year))
                rows = cursor.fetchall()
                target_sections = ((database.get_cached_setup_data().get("sections_by_course") or {}).get(scope.course) or [""]) if scope.course and not scope.section else [scope.section]
                existing_sections = {row.get("Section") or "" for row in rows}
                missing_sections = [section for section in dict.fromkeys(target_sections) if section not in existing_sections]
                if missing_sections:
                    cursor.execute("SELECT COALESCE(MAX(id),0)+1 AS next_id FROM attendance_monthlyattendance_course")
                    row_id = cursor.fetchone()["next_id"]
                    for section_name in missing_sections:
                        cursor.execute("INSERT INTO attendance_monthlyattendance_course (id, Course, Section, AcademicYear, calendar_meta) VALUES (%s,%s,%s,%s,%s)", (row_id, course, section_name, payload.academic_year, json.dumps({"managed":True})))
                        rows.append({"id":row_id,"Section":section_name,"calendar_meta":json.dumps({"managed":True})})
                        row_id += 1
                for row in rows:
                    meta = decode_meta(row.get("calendar_meta"))
                    for item in payload.months:
                        column = calendar.month_name[item.month]
                        previous = meta.get(column) or {}
                        history = previous.get("history", [])
                        history.append({"working":row.get(column),"holidays":previous.get("holidays"),"hours":previous.get("hours"),"actor":user.get("username", ""),"at":datetime.now(timezone.utc).isoformat()})
                        meta[column] = {"inherit":True,"history":history} if item.restore else {"holidays":item.holidays,"hours":item.hours,"review_note":item.review_note,"history":history}
                        value = item.working or 0
                        if item.restore:
                            cursor.execute("SELECT * FROM attendance_monthlyattendance_course WHERE Course='__INSTITUTE__' AND Section='' AND AcademicYear=%s ORDER BY id LIMIT 1", (payload.academic_year,))
                            default_row = cursor.fetchone()
                            default_meta = decode_meta((default_row or {}).get("calendar_meta"))
                            if scope.course and default_row and not (default_meta.get(column) or {}).get("inherit") and (not default_meta.get("managed") or column in default_meta):
                                value = float(default_row.get(column) or 0)
                            else:
                                first = date(item.year, item.month, 1)
                                last = date(item.year + (item.month == 12), item.month % 12 + 1, 1)
                                cursor.execute("SELECT on_date, course, section, status FROM institute_working_days WHERE on_date >= %s AND on_date < %s AND (course='' OR course=%s)", (first, last, scope.course))
                                effective = {}
                                for entry in sorted(cursor.fetchall(), key=lambda entry: (bool(entry["course"]), bool(entry["section"]))):
                                    if not entry["section"] or entry["section"] == (row.get("Section") or scope.section):
                                        effective[entry["on_date"]] = entry["status"]
                                value = sum(status == "working" for status in effective.values())
                        cursor.execute(f"UPDATE attendance_monthlyattendance_course SET `{column}`=%s WHERE id=%s", (value, row["id"]))
                    cursor.execute("UPDATE attendance_monthlyattendance_course SET calendar_meta=%s WHERE id=%s", (json.dumps(meta), row["id"]))
            if any(not scope.course for scope in payload.scopes):
                cursor.execute("SELECT * FROM attendance_monthlyattendance_course WHERE AcademicYear=%s AND Course <> '__INSTITUTE__' FOR UPDATE", (payload.academic_year,))
                for inherited_row in cursor.fetchall():
                    inherited_meta = decode_meta(inherited_row.get("calendar_meta"))
                    for item in payload.months:
                        column = calendar.month_name[item.month]
                        marker = inherited_meta.get(column) or {}
                        if not item.restore and (marker.get("inherit") or (inherited_meta.get("managed") and column not in inherited_meta)):
                            cursor.execute(f"UPDATE attendance_monthlyattendance_course SET `{column}`=%s WHERE id=%s", (item.working or 0, inherited_row["id"]))
            if owns_connection:
                conn.commit()
            return {"status":"success"}
        except Exception:
            if owns_connection:
                conn.rollback()
            raise
        finally:
            if locked:
                cursor.execute("SELECT RELEASE_LOCK(%s)", (lock_name,))
                cursor.fetchone()
            cursor.close()
    finally:
        if owns_connection:
            conn.close()


@router.post("/workspace/days")
def save_workspace_days(payload: WorkspaceDaySave, user=Depends(require_roles("admin"))):
    from CalendarWorkspace import execute_batch, BatchSave, DayGroup
    return execute_batch(BatchSave(academic_year=payload.academic_year,start_month=payload.start_month,day_groups=[DayGroup(scopes=payload.scopes,days=payload.days,restore=payload.restore)]),user,legacy=True)

@router.post("/workspace/months")
def save_workspace_months(payload: WorkspaceMonthSave, user=Depends(require_roles("admin"))):
    from CalendarWorkspace import execute_batch, BatchSave, MonthGroup
    return execute_batch(BatchSave(academic_year=payload.academic_year,start_month=payload.start_month,month_groups=[MonthGroup(scopes=payload.scopes,months=payload.months)]),user,legacy=True)

from CalendarWorkspace import BatchSave

@router.post("/workspace/batch")
def save_workspace_batch(payload: BatchSave, user=Depends(require_roles("admin"))):
    from CalendarWorkspace import execute_batch
    return execute_batch(payload,user)
