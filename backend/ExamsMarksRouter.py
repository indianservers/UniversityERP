from fastapi import APIRouter, HTTPException, Query, Depends
from pydantic import BaseModel, Field, field_validator
from database import clear_setup_cache, get_cached_setup_data, get_db_connection, ensure_legacy_exam_tables, _ensure_columns
from typing import List, Optional, Dict, Any
import traceback
import math
import json
from exam_config_history import ensure_history, papers_from_row, snapshot
from AuthRouter import require_roles
from app_logging import log_backend_event
import marks_workspace as mw

router = APIRouter()

# ─────────────────────────────────────────────
#  HELPERS
# ─────────────────────────────────────────────

def safe_float(val):
    if val is None: return 0.0
    try: return float(val)
    except: return 0.0

def safe_int(val):
    if val is None: return 0
    try: return int(val)
    except: return 0


def require_connection():
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=503, detail="Database connection failed")
    return conn


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


def ensure_student_deactive_column(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
        if _fetchone_and_drain(cursor) is None:
            cursor.execute("ALTER TABLE studfulldetails ADD COLUMN Deactive TINYINT(1) NOT NULL DEFAULT 0")
            conn.commit()
    finally:
        cursor.close()


def get_current_academic_year(cursor) -> str:
    try:
        cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
        row = cursor.fetchone() or {}
        if isinstance(row, dict):
            return row.get("AcademicYear") or ""
        return row[0] or ""
    except Exception:
        return ""


def get_academic_years(cursor) -> List[str]:
    years: List[str] = []
    for table_name, column_name in (("academicyears", "AcademicYears"), ("academicyear", "AcademicYear")):
        try:
            cursor.execute(f"SELECT {column_name} AS academic_year FROM {table_name} ORDER BY {column_name} DESC")
            years.extend(
                row.get("academic_year")
                for row in cursor.fetchall()
                if isinstance(row, dict) and row.get("academic_year")
            )
        except Exception:
            continue
    unique_years: List[str] = []
    for year in years:
        if year and year not in unique_years:
            unique_years.append(year)
    return unique_years


def ensure_exams_academic_year_columns(conn) -> None:
    ensure_legacy_exam_tables(conn)
    cursor = conn.cursor()
    try:
        _ensure_columns(cursor, "Exams_PD_Exams_List", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        _ensure_columns(cursor, "Exams_PD_PaperNamesAndMaxPassMarks", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        _ensure_columns(cursor, "Exams_PD_Total_Papers", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})
        _ensure_columns(cursor, "Exams_Marks", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Section"})
        _ensure_columns(cursor, "Exams_Absents", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Section"})
        _ensure_columns(cursor, "Exams_Credits", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Section"})
        _ensure_columns(cursor, "Exams_Marks_Grades", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Section"})
        _ensure_columns(cursor, "Exams_Grades", {"AcademicYear": "AcademicYear VARCHAR(45) NULL AFTER Course"})

        current_year = ""
        try:
            probe = conn.cursor(dictionary=True)
            current_year = get_current_academic_year(probe)
            probe.close()
        except Exception:
            current_year = ""

        if current_year:
            for table_name in (
                "Exams_PD_Exams_List",
                "Exams_PD_PaperNamesAndMaxPassMarks",
                "Exams_PD_Total_Papers",
                "Exams_Marks",
                "Exams_Absents",
                "Exams_Credits",
                "Exams_Marks_Grades",
                "Exams_Grades",
            ):
                try:
                    cursor.execute(
                        f"UPDATE {table_name} SET AcademicYear = %s WHERE AcademicYear IS NULL OR AcademicYear = ''",
                        (current_year,),
                    )
                except Exception:
                    pass
        conn.commit()
    finally:
        cursor.close()


def safe_ensure_exams_schema(conn, context: str = "exams") -> None:
    try:
        ensure_exams_academic_year_columns(conn)
    except Exception as exc:
        log_backend_event(
            "exams_schema_ensure_warning",
            level="WARNING",
            context=context,
            error_type=type(exc).__name__,
            error=str(exc),
            traceback=traceback.format_exc(),
        )


def table_exists(cursor, table_name: str) -> bool:
    try:
        cursor.execute("SHOW TABLES LIKE %s", (table_name,))
        return _fetchone_and_drain(cursor) is not None
    except Exception:
        return False


def ensure_primary_courses_table(conn) -> str:
    cursor = conn.cursor(dictionary=True)
    candidates = ("PrimaryData_Courses", "Primarydata_Courses", "primarydata_courses")
    try:
        existing = [name for name in candidates if table_exists(cursor, name)]
        if "PrimaryData_Courses" in existing:
            return "PrimaryData_Courses"

        if existing:
            source_table = existing[0]
            try:
                cursor.execute(f"CREATE TABLE `PrimaryData_Courses` LIKE `{source_table}`")
                cursor.execute(f"INSERT INTO `PrimaryData_Courses` SELECT * FROM `{source_table}`")
                conn.commit()
                log_backend_event(
                    "primary_courses_compat_created",
                    source_table=source_table,
                    target_table="PrimaryData_Courses",
                )
                return "PrimaryData_Courses"
            except Exception as exc:
                conn.rollback()
                log_backend_event(
                    "primary_courses_compat_warning",
                    level="WARNING",
                    source_table=source_table,
                    error=str(exc),
                )
                return source_table

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS `PrimaryData_Courses` (
                `ID` INT NOT NULL,
                `Course` VARCHAR(45) DEFAULT NULL,
                `Show` TINYINT(1) DEFAULT 1,
                PRIMARY KEY (`ID`)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        try:
            cursor.execute(
                """
                INSERT INTO `PrimaryData_Courses` (`ID`, `Course`, `Show`)
                SELECT ROW_NUMBER() OVER (ORDER BY Course) AS ID, Course, 1
                FROM (
                    SELECT DISTINCT Course
                    FROM studfulldetails
                    WHERE Course IS NOT NULL AND Course <> ''
                ) src
                """
            )
        except Exception:
            # Older MySQL versions may not support ROW_NUMBER. Keep the table
            # available; Administration can add courses normally.
            pass
        conn.commit()
        log_backend_event("primary_courses_table_created", target_table="PrimaryData_Courses")
        return "PrimaryData_Courses"
    finally:
        cursor.close()


def fetch_mastering_courses(conn) -> List[str]:
    cursor = conn.cursor(dictionary=True)
    last_error = ""
    try:
        table_name = ""
        try:
            table_name = ensure_primary_courses_table(conn)
        except Exception as exc:
            last_error = str(exc)
            log_backend_event(
                "primary_courses_table_ensure_failed",
                level="WARNING",
                error_type=type(exc).__name__,
                error=str(exc),
                traceback=traceback.format_exc(),
            )

        candidate_sql = []
        if table_name:
            candidate_sql.extend([
                f"SELECT Course FROM `{table_name}` WHERE COALESCE(`Show`, 1)=1 ORDER BY Course",
                f"SELECT Course FROM `{table_name}` ORDER BY Course",
            ])
        candidate_sql.append("SELECT DISTINCT Course FROM studfulldetails WHERE Course IS NOT NULL AND Course <> '' ORDER BY Course")

        for sql in candidate_sql:
            try:
                cursor.execute(sql)
                courses = [
                    row.get("Course")
                    for row in cursor.fetchall()
                    if isinstance(row, dict) and row.get("Course")
                ]
                if courses:
                    return courses
            except Exception as exc:
                last_error = str(exc)
                continue
        log_backend_event(
            "exams_courses_lookup_failed",
            level="ERROR",
            error=last_error or "No course table candidate worked",
        )
        return []
    finally:
        cursor.close()


def fetch_grade_rules(cursor, course: str, exam: str, academic_year: str) -> List[Dict[str, Any]]:
    try:
        cursor.execute(
            """
            SELECT Grade, Min, Max, Remark
            FROM Exams_Grades
            WHERE Course=%s AND Exam=%s AND AcademicYear=%s
            ORDER BY Max DESC, Min DESC, Grade
            """,
            (course, exam, academic_year),
        )
        return cursor.fetchall() or []
    except Exception:
        return []


def resolve_grade_from_percentage(grade_rules: List[Dict[str, Any]], percentage: float) -> Dict[str, Any]:
    pct = safe_float(percentage)
    for rule in grade_rules or []:
        min_value = safe_float(rule.get("Min"))
        max_value = safe_float(rule.get("Max"))
        if min_value <= pct <= max_value:
            return {
                "grade": rule.get("Grade") or "",
                "remark": rule.get("Remark") or "",
            }
    return {"grade": "", "remark": ""}


# ─────────────────────────────────────────────
#  COURSES / SECTIONS / STUDENTS (shared refs)
# ─────────────────────────────────────────────

@router.get("/exams/courses")
def get_courses(user: dict = Depends(require_roles('admin', 'examsmanager'))):
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        safe_ensure_exams_schema(conn, "get_courses")
        setup_cache = get_cached_setup_data(conn)
        return {
            "status": "success",
            "courses": setup_cache.get("courses") or fetch_mastering_courses(conn),
            "academic_years": setup_cache.get("academic_years") or get_academic_years(cursor),
            "current_academic_year": setup_cache.get("academic_year") or get_current_academic_year(cursor),
        }
    except HTTPException:
        raise
    except Exception as exc:
        log_backend_event(
            "exams_courses_error",
            level="ERROR",
            error_type=type(exc).__name__,
            error=str(exc),
            traceback=traceback.format_exc(),
        )
        raise HTTPException(status_code=500, detail=f"Unable to load exam courses: {exc}") from exc
    finally:
        conn.close()


@router.get("/exams/sections")
def get_sections(course: str = Query(...), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        setup_cache = get_cached_setup_data(conn)
        sections_by_course = setup_cache.get("sections_by_course") or {}
        sections: List[str] = list(sections_by_course.get(course, []))

        if not sections:
            ensure_student_deactive_column(conn)
            cursor.execute(
                """
                SELECT DISTINCT TRIM(Section) AS Section
                FROM studfulldetails
                WHERE Course = %s
                  AND COALESCE(TRIM(Section), '') <> ''
                  AND COALESCE(Deactive, 0) = 0
                ORDER BY Section
                """,
                (course,),
            )
            sections = [r["Section"] for r in cursor.fetchall() if r.get("Section")]

        return {"status": "success", "sections": sections}
    except Exception as exc:
        log_backend_event(
            "exams_sections_error",
            level="ERROR",
            error_type=type(exc).__name__,
            error=str(exc),
            course=course,
            traceback=traceback.format_exc(),
        )
        raise HTTPException(status_code=500, detail=f"Unable to load exam sections: {exc}") from exc
    finally:
        conn.close()


@router.get("/exams/students")
def get_students(course: str = Query(...), section: str = Query(...), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_student_deactive_column(conn)
        cursor.execute(
            "SELECT Stud_ID, Stud_Name, Father_Name, AdmnNo, Sex AS Gender FROM studfulldetails WHERE Course=%s AND Section=%s AND COALESCE(Deactive, 0) = 0 ORDER BY Stud_Name",
            (course, section)
        )
        return {"status": "success", "students": cursor.fetchall()}
    finally:
        conn.close()


# ─────────────────────────────────────────────
#  EXAM LIST CRUD
# ─────────────────────────────────────────────

@router.get("/exams/list")
def get_exams_list(course: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Returns all exams defined for a course."""
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute(
            "SELECT ID, Course, AcademicYear, Exam FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s ORDER BY Exam",
            (course, resolved_year),
        )
        return {"status": "success", "exams": cursor.fetchall()}
    finally:
        conn.close()


class AddExamPayload(BaseModel):
    course: str = Field(min_length=1, max_length=45)
    academic_year: str = ""
    exam: str = Field(min_length=1, max_length=45)

    @field_validator("course", "exam", mode="before")
    @classmethod
    def trim_names(cls, value):
        return value.strip() if isinstance(value, str) else value


@router.post("/exams/add")
def add_exam(payload: AddExamPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Adds an exam to Exams_PD_Exams_List and a blank paper row to Exams_PD_PaperNamesAndMaxPassMarks."""
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = payload.academic_year or get_current_academic_year(cursor)

        # Check duplicate
        cursor.execute(
            "SELECT ID FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
            (payload.course, resolved_year, payload.exam)
        )
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="Exam already exists for this course and academic year.")

        # Insert into exam list
        cursor.execute("SELECT MAX(ID) as m FROM Exams_PD_Exams_List")
        next_id = (cursor.fetchone()["m"] or 0) + 1
        cursor.execute(
            "INSERT INTO Exams_PD_Exams_List (ID, Course, AcademicYear, Exam) VALUES (%s, %s, %s, %s)",
            (next_id, payload.course, resolved_year, payload.exam)
        )

        # Insert blank paper row
        cursor.execute("SELECT MAX(ID) as m FROM Exams_PD_PaperNamesAndMaxPassMarks")
        next_id2 = (cursor.fetchone()["m"] or 0) + 1
        cursor.execute("""
            INSERT INTO Exams_PD_PaperNamesAndMaxPassMarks
            (ID, Course, AcademicYear, Exam,
             Paper1,MaxMark1,PassMark1, Paper2,MaxMark2,PassMark2,
             Paper3,MaxMark3,PassMark3, Paper4,MaxMark4,PassMark4,
             Paper5,MaxMark5,PassMark5, Paper6,MaxMark6,PassMark6,
             Paper7,MaxMark7,PassMark7, Paper8,MaxMark8,PassMark8,
             Paper9,MaxMark9,PassMark9, Paper10,MaxMark10,PassMark10,
             Paper11,MaxMark11,PassMark11, Paper12,MaxMark12,PassMark12)
            VALUES (%s,%s,%s,%s,
                    ' ',0,0,' ',0,0,' ',0,0,' ',0,0,' ',0,0,' ',0,0,
                    ' ',0,0,' ',0,0,' ',0,0,' ',0,0,' ',0,0,' ',0,0)
        """, (next_id2, payload.course, resolved_year, payload.exam))

        conn.commit()
        clear_setup_cache()
        return {"status": "success", "message": f"Exam '{payload.exam}' added."}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


class RenameExamPayload(BaseModel):
    course: str
    academic_year: str
    old_exam: str
    new_exam: str


def _exam_sections(cursor, course, year, exam):
    cursor.execute(
        "SELECT Section FROM Exams_Marks WHERE Course=%s AND AcademicYear=%s AND Exam=%s "
        "UNION SELECT Section FROM Exams_Absents WHERE Course=%s AND AcademicYear=%s AND Exam=%s "
        "UNION SELECT Section FROM primarydata_sections WHERE Course=%s UNION SELECT '' AS Section",
        (course, year, exam, course, year, exam, course),
    )
    return [str((row.get("Section") if isinstance(row, dict) else row[0]) or "") for row in cursor.fetchall()]


@router.put("/exams/rename")
def rename_exam(payload: RenameExamPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Rename the class/year's exam and its paper and marks records atomically."""
    new_exam = payload.new_exam.strip()
    if not new_exam or len(new_exam) > 45:
        raise HTTPException(status_code=422, detail="Exam name must contain 1 to 45 characters.")
    conn = require_connection()
    try:
        ensure_exams_academic_year_columns(conn)
        cursor = conn.cursor(dictionary=True)
        ensure_history(conn)
        mw.ensure_workspace(conn)
        # Lock this class/year's exam list before checking the source and target.
        cursor.execute(
            "SELECT ID FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s FOR UPDATE",
            (payload.course, payload.academic_year),
        )
        cursor.fetchall()
        cursor.execute(
            "SELECT ID FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
            (payload.course, payload.academic_year, payload.old_exam),
        )
        source_rows = cursor.fetchall()
        if not source_rows:
            raise HTTPException(status_code=404, detail="Exam not found for this class and academic year.")
        cursor.execute(
            "SELECT ID FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
            (payload.course, payload.academic_year, new_exam),
        )
        source_ids = {row["ID"] for row in source_rows}
        if any(row["ID"] not in source_ids for row in cursor.fetchall()):
            raise HTTPException(status_code=409, detail="An exam with that name already exists for this class and academic year.")
        for section in _exam_sections(cursor, payload.course, payload.academic_year, payload.old_exam):
            old_scope = mw.scope_key(payload.course, section, payload.academic_year, payload.old_exam)
            new_scope = mw.scope_key(payload.course, section, payload.academic_year, new_exam)
            if old_scope == new_scope:
                continue
            cursor.execute("SELECT scope FROM marks_workspace WHERE scope=%s FOR UPDATE", (new_scope,))
            if cursor.fetchone():
                raise HTTPException(409, "A marks workspace already uses the target exam name.")
            cursor.execute("UPDATE marks_workspace SET scope=%s WHERE scope=%s", (new_scope, old_scope))
            cursor.execute("UPDATE marks_entry_history SET scope=%s WHERE scope=%s", (new_scope, old_scope))
            if table_exists(cursor, 'marks_correction_requests'):
                cursor.execute("UPDATE marks_correction_requests SET scope=%s WHERE scope=%s", (new_scope, old_scope))
        updated = {}
        for table in ("Exams_PD_Exams_List", "Exams_PD_PaperNamesAndMaxPassMarks", "Exams_Marks", "Exams_Absents"):
            cursor.execute(
                f"UPDATE {table} SET Exam=%s WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
                (new_exam, payload.course, payload.academic_year, payload.old_exam),
            )
            updated[table] = cursor.rowcount
        cursor.execute("UPDATE exam_configuration_history SET exam=%s WHERE course=%s AND academic_year=%s AND exam=%s", (new_exam,payload.course,payload.academic_year,payload.old_exam))
        conn.commit()
        clear_setup_cache()
        return {"status": "success", "message": "Exam and class marks renamed.", "exam": new_exam, "marks_updated": updated["Exams_Marks"]}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/exams/delete")
def delete_exam(course: str = Query(...), exam: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Deletes exam from all three tables (destructive)."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        ensure_exams_academic_year_columns(conn)
        ensure_history(conn)
        mw.ensure_workspace(conn)
        year_cursor = conn.cursor(dictionary=True)
        resolved_year = academic_year or get_current_academic_year(year_cursor)
        year_cursor.close()
        sections = _exam_sections(cursor, course, resolved_year, exam)
        cursor.execute("DELETE s FROM marks_entry_state s INNER JOIN Exams_Marks m ON m.ID=s.marks_id WHERE m.Course=%s AND m.AcademicYear=%s AND m.Exam=%s", (course, resolved_year, exam))
        for section in sections:
            scope = mw.scope_key(course, section, resolved_year, exam)
            cursor.execute("DELETE FROM marks_entry_history WHERE scope=%s", (scope,))
            cursor.execute("DELETE FROM marks_workspace WHERE scope=%s", (scope,))
            if table_exists(cursor, 'marks_correction_requests'):
                cursor.execute("DELETE FROM marks_correction_requests WHERE scope=%s", (scope,))
        cursor.execute("DELETE FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam))
        cursor.execute("DELETE FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam))
        cursor.execute("DELETE FROM Exams_Marks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam))
        cursor.execute("DELETE FROM Exams_Absents WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam))
        cursor.execute("DELETE FROM exam_configuration_history WHERE course=%s AND academic_year=%s AND exam=%s", (course,resolved_year,exam))
        conn.commit()
        clear_setup_cache()
        return {"status": "success", "message": "Exam deleted."}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ─────────────────────────────────────────────
#  PAPER NAMES / MAX / PASS MARKS
# ─────────────────────────────────────────────

@router.get("/exams/papers")
def get_papers(course: str = Query(...), exam: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Returns paper names and max/pass marks for a course+exam."""
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute(
            "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
            (course, resolved_year, exam)
        )
        row = cursor.fetchone()
        if not row:
            return {"status": "success", "papers": []}

        papers = []
        for i in range(1, 13):
            papers.append({
                "index": i,
                "name": row.get(f"Paper{i}", "").strip(),
                "max":  safe_int(row.get(f"MaxMark{i}", 0)),
                "pass": safe_int(row.get(f"PassMark{i}", 0)),
            })
        return {"status": "success", "papers": papers}
    finally:
        conn.close()


class PaperItem(BaseModel):
    index: int = Field(ge=1, le=12)
    name: str = Field(max_length=45)
    max: int
    pass_mark: int


class SavePapersPayload(BaseModel):
    course: str
    academic_year: str = ""
    exam: str
    papers: List[PaperItem] = Field(min_length=1, max_length=12)
    apply_to_all: bool = False
    target_exams: Optional[List[str]] = None
    total_papers: Optional[int] = Field(default=None, ge=0, le=12)


@router.put("/exams/save-papers")
def save_papers(payload: SavePapersPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Saves paper names, max and pass marks. Can apply to single exam or all exams."""
    conn = require_connection()
    try:
        ensure_exams_academic_year_columns(conn)
        ensure_history(conn)
        cursor = conn.cursor(dictionary=True)
        resolved_year = payload.academic_year or get_current_academic_year(cursor)

        # Build set clause
        set_parts = []
        vals = []
        for p in payload.papers:
            i = p.index
            set_parts.append(f"Paper{i}=%s, MaxMark{i}=%s, PassMark{i}=%s")
            vals.extend([p.name, p.max, p.pass_mark])

        set_clause = ", ".join(set_parts)

        if len({p.index for p in payload.papers}) != len(payload.papers):
            raise HTTPException(status_code=422, detail="Duplicate paper indexes.")
        if any(p.max < 0 or p.pass_mark < 0 or p.pass_mark > p.max for p in payload.papers):
            raise HTTPException(status_code=422, detail="Pass marks must be between zero and max marks.")

        cursor.execute(
            "SELECT Exam FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s FOR UPDATE",
            (payload.course, resolved_year),
        )
        exams = list(dict.fromkeys(r["Exam"] for r in cursor.fetchall()))
        if payload.exam not in exams:
            raise HTTPException(status_code=404, detail="Exam not found for this course and academic year.")
        if payload.apply_to_all and payload.target_exams is not None:
            raise HTTPException(status_code=422, detail="Choose all exams or selected exams, not both.")
        targets = exams if payload.apply_to_all else list(dict.fromkeys(payload.target_exams if payload.target_exams is not None else [payload.exam]))
        if not targets or any(exam not in exams for exam in targets):
            raise HTTPException(status_code=422, detail="Select valid target exams in this class and year.")
        cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s FOR UPDATE", (payload.course, resolved_year))
        count_row = cursor.fetchone()
        old_count = safe_int(count_row["Total_Papers"]) if count_row else 0
        next_count = payload.total_papers if payload.total_papers is not None else old_count
        actor = str(user.get("username") or "Staff")[:100]
        undo_versions = []
        for exam_name in targets:
            cursor.execute(
                "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
                (payload.course, resolved_year, exam_name),
            )
            existing = cursor.fetchall()
            cursor.execute("SELECT id FROM exam_configuration_history WHERE course=%s AND academic_year=%s AND exam=%s LIMIT 1", (payload.course, resolved_year, exam_name))
            previous_version = cursor.fetchone()
            snapshot(cursor, payload.course, resolved_year, exam_name, old_count, papers_from_row(existing[0] if existing else {}), actor, 'before_save' if previous_version else 'baseline')
            undo_versions.append({"exam": exam_name, "id": cursor.lastrowid})
            if not existing:
                cursor.execute("SELECT COALESCE(MAX(ID), 0) + 1 AS next_id FROM Exams_PD_PaperNamesAndMaxPassMarks")
                next_id = cursor.fetchone()["next_id"]
                columns = ["ID", "Course", "AcademicYear", "Exam"]
                initial_values = [next_id, payload.course, resolved_year, exam_name]
                for i in range(1, 13):
                    columns.extend([f"Paper{i}", f"MaxMark{i}", f"PassMark{i}"])
                    initial_values.extend([" ", 0, 0])
                cursor.execute(
                    f"INSERT INTO Exams_PD_PaperNamesAndMaxPassMarks ({', '.join(columns)}) VALUES ({', '.join(['%s'] * len(columns))})",
                    initial_values,
                )
            cursor.execute(
                f"UPDATE Exams_PD_PaperNamesAndMaxPassMarks SET {set_clause} WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
                vals + [payload.course, resolved_year, exam_name],
            )
            cursor.execute("SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (payload.course, resolved_year, exam_name))
            saved_rows = cursor.fetchall()
            snapshot(cursor, payload.course, resolved_year, exam_name, next_count, papers_from_row(saved_rows[0]), actor)

        if payload.total_papers is not None:
            if count_row:
                cursor.execute("UPDATE Exams_PD_Total_Papers SET Total_Papers=%s WHERE Course=%s AND AcademicYear=%s", (next_count, payload.course, resolved_year))
            else:
                cursor.execute("SELECT COALESCE(MAX(ID),0)+1 AS next_id FROM Exams_PD_Total_Papers")
                next_id = cursor.fetchone()["next_id"]
                cursor.execute("INSERT INTO Exams_PD_Total_Papers (ID,Course,AcademicYear,Total_Papers) VALUES (%s,%s,%s,%s)", (next_id,payload.course,resolved_year,next_count))
        conn.commit()
        clear_setup_cache()
        return {"status": "success", "message": "Papers saved.", "exams_updated": len(targets), "targets": targets, "undo_versions": undo_versions}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ─────────────────────────────────────────────
#  TOTAL PAPERS (controls dynamic columns)
# ─────────────────────────────────────────────

@router.get("/exams/configuration-history")
def configuration_history(course: str, exam: str, academic_year: str = "", user: dict = Depends(require_roles('admin', 'examsmanager'))):
    conn = require_connection()
    try:
        ensure_history(conn)
        cursor = conn.cursor(dictionary=True)
        year = academic_year or get_current_academic_year(cursor)
        cursor.execute("SELECT id,total_papers,papers_json,saved_by,saved_at,action FROM exam_configuration_history WHERE course=%s AND academic_year=%s AND exam=%s ORDER BY id DESC LIMIT 50", (course,year,exam))
        versions = cursor.fetchall()
        for version in versions:
            version["papers"] = json.loads(version.pop("papers_json"))
        return {"status": "success", "versions": versions}
    finally:
        conn.close()


class RestoreConfigurationPayload(BaseModel):
    course: str
    academic_year: str
    exam: str
    version_id: int


@router.post("/exams/restore-configuration")
def restore_configuration(payload: RestoreConfigurationPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    conn = require_connection()
    try:
        ensure_history(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT total_papers,papers_json FROM exam_configuration_history WHERE id=%s AND course=%s AND academic_year=%s AND exam=%s", (payload.version_id,payload.course,payload.academic_year,payload.exam))
        version = cursor.fetchone()
        if not version:
            raise HTTPException(status_code=404, detail="Configuration version not found for this exam.")
    finally:
        conn.close()
    return save_papers(SavePapersPayload(course=payload.course, academic_year=payload.academic_year, exam=payload.exam, papers=json.loads(version["papers_json"]), total_papers=version["total_papers"]), user)


@router.get("/exams/total-papers")
def get_total_papers(course: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Returns the total number of papers/subjects for a course."""
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s", (course, resolved_year))
        row = cursor.fetchone()
        if row:
            return {"status": "success", "total_papers": safe_int(row["Total_Papers"])}
        else:
            # Auto-create entry
            cursor.execute("SELECT MAX(ID) as m FROM Exams_PD_Total_Papers")
            next_id = (cursor.fetchone()["m"] or 0) + 1
            cursor.execute("INSERT INTO Exams_PD_Total_Papers (ID, Course, AcademicYear, Total_Papers) VALUES (%s, %s, %s, 0)", (next_id, course, resolved_year))
            conn.commit()
            return {"status": "success", "total_papers": 0}
    finally:
        conn.close()


class SetTotalPapersPayload(BaseModel):
    course: str
    academic_year: str = ""
    total_papers: int


@router.put("/exams/set-total-papers")
def set_total_papers(payload: SetTotalPapersPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Updates Total_Papers for a course (1–12)."""
    if not (1 <= payload.total_papers <= 12):
        raise HTTPException(status_code=400, detail="Total papers must be between 1 and 12.")
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = payload.academic_year or get_current_academic_year(cursor)
        cursor.execute("SELECT ID FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s", (payload.course, resolved_year))
        row = cursor.fetchone()
        if row:
            cursor.execute("UPDATE Exams_PD_Total_Papers SET Total_Papers=%s WHERE Course=%s AND AcademicYear=%s", (payload.total_papers, payload.course, resolved_year))
        else:
            cursor.execute("SELECT MAX(ID) as m FROM Exams_PD_Total_Papers")
            next_id = (cursor.fetchone()["m"] or 0) + 1
            cursor.execute("INSERT INTO Exams_PD_Total_Papers (ID, Course, AcademicYear, Total_Papers) VALUES (%s,%s,%s,%s)", (next_id, payload.course, resolved_year, payload.total_papers))
        conn.commit()
        return {"status": "success", "message": f"Total papers set to {payload.total_papers}."}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ─────────────────────────────────────────────
#  MARKS ENTRY
# ─────────────────────────────────────────────

@router.get("/marks/list")
def get_marks_list(course: str = Query(...), section: str = Query(...), exam: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Returns dynamic papers configuration and student marks for the given exam in the section."""
    conn = get_db_connection()
    try:
        mw.ensure_workspace(conn)
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        conn.commit()
        scope = mw.scope_key(course, section, resolved_year, exam)
        workflow = mw.lock_scope(cursor, scope)
        
        # 1. Get paper configuration (max marks, pass marks)
        cursor.execute("SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam))
        paper_row = cursor.fetchone()
        papers = []
        if paper_row:
            for i in range(1, 13):
                papers.append({
                    "index": i,
                    "name": (paper_row.get(f"Paper{i}") or "").strip(),
                    "max":  safe_int(paper_row.get(f"MaxMark{i}", 0)),
                    "pass": safe_int(paper_row.get(f"PassMark{i}", 0)),
                })

        # 2. Get total papers count setting
        cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s", (course, resolved_year))
        tp_row = cursor.fetchone()
        total_papers = safe_int(tp_row["Total_Papers"]) if tp_row else 12

        # 3. Get all students from section and current marks records
        cursor.execute("SELECT Stud_ID, Stud_Name, AdmnNo FROM studfulldetails WHERE Course=%s AND Section=%s AND COALESCE(Deactive, 0) = 0", (course, section))
        student_list = cursor.fetchall()
        
        cursor.execute(
            """
            SELECT m.*
            FROM Exams_Marks m
            INNER JOIN studfulldetails s ON s.Stud_ID = m.Stud_ID AND COALESCE(s.Deactive, 0) = 0
            WHERE m.Course=%s AND m.Section=%s AND m.AcademicYear=%s AND m.Exam=%s
            """,
            (course, section, resolved_year, exam),
        )
        marks_rows = cursor.fetchall()
        marks_dict = {str(m["Stud_ID"]): m for m in marks_rows}

        cursor.execute(
            """
            SELECT a.*
            FROM Exams_Absents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_ID AND COALESCE(s.Deactive, 0) = 0
            WHERE a.Course=%s AND a.Section=%s AND a.AcademicYear=%s AND a.Exam=%s
            """,
            (course, section, resolved_year, exam),
        )
        absent_rows = cursor.fetchall()
        absent_dict = {str(a["Stud_ID"]): a for a in absent_rows}

        provisioned = False
        # 4. Auto-provision missing students only while the sheet is a draft
        cursor.execute("SELECT MAX(ID) as m FROM Exams_Marks")
        next_id = (cursor.fetchone()["m"] or 0) + 1
        cursor.execute("SELECT MAX(ID) as m FROM Exams_Absents")
        next_absent_id = (cursor.fetchone()["m"] or 0) + 1
        
        for s in student_list:
            sid_str = str(s["Stud_ID"])
            if sid_str not in marks_dict and workflow['status'] == 'draft':
                provisioned = True
                cursor.execute("""
                    INSERT INTO Exams_Marks
                    (ID, Stud_ID, Stud_Name, Course, Section, AcademicYear, Exam, 
                     `Paper-1`,`Paper-2`,`Paper-3`,`Paper-4`,`Paper-5`,`Paper-6`,
                     `Paper-7`,`Paper-8`,`Paper-9`,`Paper-10`,`Paper-11`,`Paper-12`)
                    VALUES (%s,%s,%s,%s,%s,%s,%s, 0,0,0,0,0,0, 0,0,0,0,0,0)
                """, (next_id, s["Stud_ID"], s["Stud_Name"], course, section, resolved_year, exam))
                
                # Fetch back for the loop below
                cursor.execute("SELECT * FROM Exams_Marks WHERE ID=%s", (next_id,))
                new_row = cursor.fetchone()
                marks_dict[sid_str] = new_row
                next_id += 1
                cursor.execute('INSERT INTO marks_entry_state (marks_id, values_json) VALUES (%s,%s)', (new_row['ID'], json.dumps({f'mark{i}': None for i in range(1, 13)})))
            if sid_str not in absent_dict and workflow['status'] == 'draft':
                cursor.execute("""
                    INSERT INTO Exams_Absents
                    (ID, Stud_ID, Stud_Name, Course, Section, AcademicYear, Exam,
                     `Paper-1`,`Paper-2`,`Paper-3`,`Paper-4`,`Paper-5`,`Paper-6`,
                     `Paper-7`,`Paper-8`,`Paper-9`,`Paper-10`,`Paper-11`,`Paper-12`)
                    VALUES (%s,%s,%s,%s,%s,%s,%s, 0,0,0,0,0,0, 0,0,0,0,0,0)
                """, (next_absent_id, s["Stud_ID"], s["Stud_Name"], course, section, resolved_year, exam))

                cursor.execute("SELECT * FROM Exams_Absents WHERE ID=%s", (next_absent_id,))
                new_absent_row = cursor.fetchone()
                absent_dict[sid_str] = new_absent_row
                next_absent_id += 1

        if provisioned:
            cursor.execute('UPDATE marks_workspace SET revision=revision+1 WHERE scope=%s', (scope,))
        # 5. Build final result list (Order by Name)
        results = []
        ordered_students = sorted(student_list, key=lambda x: str(x["Stud_Name"]))
        grade_rules = fetch_grade_rules(cursor, course, exam, resolved_year)
        
        for s in ordered_students:
            sid_str = str(s["Stud_ID"])
            m_row = marks_dict.get(sid_str)
            a_row = absent_dict.get(sid_str) or {}
            if not m_row: continue # Should not happen now
            
            entry = {
                "id": m_row["ID"],
                "stud_id": s["Stud_ID"],
                "name": s["Stud_Name"],
                "admn_no": s.get("AdmnNo") or "",
                "course": course,
                "section": section,
                "academic_year": resolved_year,
                "exam": exam,
            }
            
            total = 0
            total_max = 0
            fail = False
            
            for i in range(1, total_papers + 1):
                # Always load from database (it will be 0 for new rows)
                val = safe_float(m_row.get(f"Paper-{i}", 0))
                is_absent = safe_int(a_row.get(f"Paper-{i}", 0)) == 1
                entry[f"mark{i}"] = "AB" if is_absent else val
                entry[f"absent{i}"] = is_absent
                if not is_absent:
                    total += val
                
                if papers and i <= len(papers):
                    pm = papers[i-1]
                    total_max += pm["max"]
                    if is_absent or (pm["pass"] > 0 and val < pm["pass"]):
                        fail = True
            
            entry["total"] = total
            entry["total_max"] = total_max
            entry["percentage"] = round((total / total_max * 100), 1) if total_max > 0 else 0
            overall_grade = resolve_grade_from_percentage(grade_rules, entry["percentage"])
            entry["grade"] = overall_grade.get("grade") or ""
            entry["grade_remark"] = overall_grade.get("remark") or ""
            entry["result"] = "Fail" if (fail and total_max > 0) else ("Pass" if total_max > 0 else "N/A")
            values = mw.read_values(cursor, m_row, a_row)
            entry.update(values)
            entry.update(mw.calculate(values, papers[:total_papers], grade_rules))
            entry['version'] = mw.version_token(m_row, a_row, values)
            results.append(entry)

        scope = mw.scope_key(course, section, resolved_year, exam)
        cursor.execute('SELECT status, revision, updated_by, updated_at FROM marks_workspace WHERE scope=%s', (scope,))
        workflow = cursor.fetchone() or {'status': 'draft', 'revision': 0}
        conn.commit()
        return {"status": "success", "marks": results, "papers": papers[:total_papers], "total_papers": total_papers,
                "grade_rules": grade_rules, "workflow": workflow, "can_approve": str(user.get('role') or '').lower() == 'admin'}
    finally:
        conn.close()


def _attach_marks_review_status(cursor, rows, course, resolved_year, exam):
    # Read existing review metadata without provisioning rows on a dashboard read.
    # Unknown/draft scopes are never treated as reviewed academic results.
    cursor.execute("SHOW TABLES LIKE 'marks_workspace'")
    review_by_section = {}
    if cursor.fetchone():
        section_scopes = {str(row.get('section') or ''): mw.scope_key(course, str(row.get('section') or ''), resolved_year, exam) for row in rows}
        if section_scopes:
            scope_values = list(section_scopes.values())
            cursor.execute(f"SELECT scope, status FROM marks_workspace WHERE scope IN ({','.join(['%s'] * len(scope_values))})", tuple(scope_values))
            statuses = {item['scope']: item['status'] for item in cursor.fetchall()}
            review_by_section = {key: statuses.get(value, 'unreviewed') for key, value in section_scopes.items()}
    for row in rows:
        row['review_status'] = review_by_section.get(str(row.get('section') or ''), 'unreviewed')



@router.get("/marks/class-browser")
def get_class_marks_browser(
    course: str = Query(...),
    exam: str = Query(...),
    section: str = Query(""),
    academic_year: str = Query(""),
    user: dict = Depends(require_roles('admin', 'examsmanager')),
):
    """Read-only class/section marks browser for dashboards and chart views.

    Unlike /marks/list this endpoint never provisions missing rows. Students
    without marks are returned with has_marks=false so the UI can show data
    entry gaps without mutating production data.
    """
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)

        cursor.execute(
            "SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s",
            (course, resolved_year),
        )
        tp_row = cursor.fetchone() or {}
        total_papers = safe_int(tp_row.get("Total_Papers")) or 12
        total_papers = max(1, min(total_papers, 12))

        cursor.execute(
            "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s LIMIT 1",
            (course, resolved_year, exam),
        )
        paper_row = cursor.fetchone() or {}
        papers = []
        for i in range(1, total_papers + 1):
            papers.append({
                "index": i,
                "name": str(paper_row.get(f"Paper{i}") or "").strip() or f"Paper {i}",
                "max": safe_float(paper_row.get(f"MaxMark{i}", 0)),
                "pass": safe_float(paper_row.get(f"PassMark{i}", 0)),
            })

        student_params: List[Any] = [course]
        student_section_sql = ""
        if section:
            student_section_sql = " AND Section=%s"
            student_params.append(section)
        cursor.execute(
            f"""
            SELECT Stud_ID, Stud_Name, Father_Name, Mother_Name, Course, Section, Sex AS Gender, AdmnNo
            FROM studfulldetails
            WHERE Course=%s {student_section_sql} AND COALESCE(Deactive, 0)=0
            ORDER BY Section, Stud_Name
            """,
            tuple(student_params),
        )
        students = cursor.fetchall() or []

        marks_params: List[Any] = [course, resolved_year, exam]
        marks_section_sql = ""
        if section:
            marks_section_sql = " AND m.Section=%s"
            marks_params.append(section)
        cursor.execute(
            f"""
            SELECT m.*
            FROM Exams_Marks m
            INNER JOIN studfulldetails s ON s.Stud_ID = m.Stud_ID AND COALESCE(s.Deactive, 0)=0
            WHERE m.Course=%s AND m.AcademicYear=%s AND m.Exam=%s {marks_section_sql}
            ORDER BY m.ID DESC
            """,
            tuple(marks_params),
        )
        marks_rows = cursor.fetchall() or []
        marks_by_student: Dict[str, Dict[str, Any]] = {}
        for row in marks_rows:
            sid = str(row.get("Stud_ID") or "")
            if sid and sid not in marks_by_student:
                marks_by_student[sid] = row

        absent_params: List[Any] = [course, resolved_year, exam]
        absent_section_sql = ""
        if section:
            absent_section_sql = " AND a.Section=%s"
            absent_params.append(section)
        cursor.execute(
            f"""
            SELECT a.*
            FROM Exams_Absents a
            INNER JOIN studfulldetails s ON s.Stud_ID = a.Stud_ID AND COALESCE(s.Deactive, 0)=0
            WHERE a.Course=%s AND a.AcademicYear=%s AND a.Exam=%s {absent_section_sql}
            ORDER BY a.ID DESC
            """,
            tuple(absent_params),
        )
        absent_rows = cursor.fetchall() or []
        absent_by_student: Dict[str, Dict[str, Any]] = {}
        for row in absent_rows:
            sid = str(row.get("Stud_ID") or "")
            if sid and sid not in absent_by_student:
                absent_by_student[sid] = row

        from ProgressReportRouter import hydrate_report_marks
        for row_section in {row.get("Section") for row in marks_rows}:
            hydrate_report_marks(cursor, [row for row in marks_rows if row.get("Section") == row_section], course, row_section, exam, resolved_year)
        papers = [paper for paper in papers if paper["max"] > 0]
        grade_rules = fetch_grade_rules(cursor, course, exam, resolved_year)
        rows = []
        subject_accumulators = [
            {"index": paper["index"], "name": paper["name"], "max": paper["max"], "pass": paper["pass"], "total": 0.0, "count": 0, "pass_count": 0, "fail_count": 0}
            for paper in papers
        ]
        entered_count = 0
        pass_count = 0
        fail_count = 0
        class_total_sum = 0.0
        total_max = sum(safe_float(paper.get("max")) for paper in papers)

        for student in students:
            sid = str(student.get("Stud_ID") or "")
            mark_row = marks_by_student.get(sid) or {}
            absent_row = absent_by_student.get(sid) or {}
            has_marks = bool(mark_row)
            total = 0.0
            failed = False
            subjects = []

            for paper in papers:
                i = paper["index"]
                value = mark_row.get(f"Paper-{i}") if has_marks else None
                is_absent = value == "AB"
                raw_mark = safe_float(value) if value not in (None, "", "AB", "EX") else 0.0
                if not is_absent:
                    total += raw_mark
                if is_absent or (safe_float(paper.get("pass")) > 0 and raw_mark < safe_float(paper.get("pass"))):
                    failed = True

                subject_status = "Not Entered" if value in (None, "") else "Exempt" if value == "EX" else "Absent" if is_absent else ("Fail" if safe_float(paper.get("pass")) > 0 and raw_mark < safe_float(paper.get("pass")) else "Pass")
                subjects.append({
                    "index": i,
                    "name": paper["name"],
                    "mark": value,
                    "grade": resolve_grade_from_percentage(grade_rules, round(raw_mark / paper["max"] * 100, 1)).get("grade", "") if subject_status in ("Pass", "Fail") else "",
                    "numeric_mark": raw_mark,
                    "max": paper["max"],
                    "pass": paper["pass"],
                    "status": subject_status,
                })
                if subject_status in ("Pass", "Fail"):
                    bucket = next(b for b in subject_accumulators if b["index"] == i)
                    bucket["total"] += raw_mark
                    bucket["count"] += 1
                    if subject_status == "Pass":
                        bucket["pass_count"] += 1
                    elif subject_status == "Fail":
                        bucket["fail_count"] += 1
                elif has_marks and is_absent:
                    next(b for b in subject_accumulators if b["index"] == i)["fail_count"] += 1

            calculated = mw.calculate({f"mark{p['index']}": mark_row.get(f"Paper-{p['index']}") for p in papers}, papers, grade_rules)
            total = calculated["total"]
            row_max = calculated["total_max"]
            percentage = calculated["percentage"]
            result = calculated["result"] if has_marks else "Not Entered"
            grade_meta = {"grade": calculated["grade"]}
            if result in ("Pass", "Fail"):
                entered_count += 1
                class_total_sum += total
                if result == "Pass":
                    pass_count += 1
                else:
                    fail_count += 1

            rows.append({
                "stud_id": sid,
                "name": student.get("Stud_Name") or "",
                "father_name": student.get("Father_Name") or "",
                "mother_name": student.get("Mother_Name") or "",
                "admn_no": student.get("AdmnNo") or "",
                "course": student.get("Course") or course,
                "section": student.get("Section") or "",
                "gender": student.get("Gender") or "",
                "has_marks": has_marks,
                "total": round(total, 2),
                "total_max": round(row_max, 2),
                "percentage": percentage,
                "grade": grade_meta.get("grade") or "",
                "grade_remark": grade_meta.get("remark") or "",
                "result": result,
                "subjects": subjects,
            })

        _attach_marks_review_status(cursor, rows, course, resolved_year, exam)

        ranked = sorted([row for row in rows if row["result"] in ("Pass", "Fail")], key=lambda item: item["total"], reverse=True)
        previous_total, previous_rank = None, 0
        for index, row in enumerate(ranked, start=1):
            if row["total"] != previous_total:
                previous_rank = index
            row["rank"] = previous_rank
            previous_total = row["total"]
        rank_by_student = {row["stud_id"]: row.get("rank") for row in ranked}
        for row in rows:
            row["rank"] = rank_by_student.get(row["stud_id"])

        subject_stats = []
        for bucket in subject_accumulators:
            avg = round(bucket["total"] / bucket["count"], 2) if bucket["count"] else 0.0
            subject_stats.append({
                "index": bucket["index"],
                "name": bucket["name"],
                "max": bucket["max"],
                "pass": bucket["pass"],
                "average": avg,
                "average_percentage": round((avg / bucket["max"]) * 100, 2) if bucket["max"] else 0.0,
                "entered_count": bucket["count"],
                "pass_count": bucket["pass_count"],
                "fail_count": bucket["fail_count"],
            })

        class_average_total = round(class_total_sum / entered_count, 2) if entered_count else 0.0
        summary = {
            "total_students": len(students),
            "entered_count": entered_count,
            "missing_count": max(len(students) - entered_count, 0),
            "pass_count": pass_count,
            "fail_count": fail_count,
            "class_average_total": class_average_total,
            "class_average_percentage": round(sum(row["percentage"] for row in ranked) / len(ranked), 2) if ranked else 0.0,
            "top_score": ranked[0]["total"] if ranked else 0,
            "top_student": ranked[0]["name"] if ranked else "",
        }

        return {
            "status": "success",
            "course": course,
            "section": section,
            "exam": exam,
            "academic_year": resolved_year,
            "papers": papers,
            "summary": summary,
            "subject_stats": subject_stats,
            "students": rows,
        }
    finally:
        conn.close()


@router.get("/marks/student-exam-browser")
def get_student_exam_browser(
    stud_id: str = Query(...),
    course: str = Query(""),
    section: str = Query(""),
    academic_year: str = Query(""),
    user: dict = Depends(require_roles('admin', 'examsmanager')),
):
    """Read-only student marks browser grouped by exam for class drilldowns."""
    conn = require_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)

        cursor.execute(
            """
            SELECT Stud_ID, Stud_Name, Father_Name, Mother_Name, Course, Section, Sex AS Gender, AdmnNo
            FROM studfulldetails
            WHERE Stud_ID=%s AND COALESCE(Deactive, 0)=0
            LIMIT 1
            """,
            (stud_id,),
        )
        student = cursor.fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        resolved_course = course or student.get("Course") or ""
        resolved_section = section or student.get("Section") or ""

        cursor.execute(
            "SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s",
            (resolved_course, resolved_year),
        )
        tp_row = cursor.fetchone() or {}
        total_papers = safe_int(tp_row.get("Total_Papers")) or 12
        total_papers = max(1, min(total_papers, 12))

        exam_names: List[str] = []
        exam_seen = set()
        exam_sources = [
            (
                """
                SELECT Exam
                FROM Exams_PD_Exams_List
                WHERE Course=%s AND AcademicYear=%s
                """,
                (resolved_course, resolved_year),
            ),
            (
                """
                SELECT Exam
                FROM Exams_PD_PaperNamesAndMaxPassMarks
                WHERE Course=%s AND AcademicYear=%s
                """,
                (resolved_course, resolved_year),
            ),
            (
                """
                SELECT DISTINCT Exam
                FROM Exams_Marks
                WHERE Course=%s AND AcademicYear=%s AND Stud_ID=%s
                """,
                (resolved_course, resolved_year, stud_id),
            ),
            (
                """
                SELECT DISTINCT Exam
                FROM Exams_Absents
                WHERE Course=%s AND AcademicYear=%s AND Stud_ID=%s
                """,
                (resolved_course, resolved_year, stud_id),
            ),
        ]
        for sql, params in exam_sources:
            try:
                cursor.execute(sql, params)
                for row in cursor.fetchall() or []:
                    exam_value = str(row.get("Exam") or "").strip()
                    exam_key = exam_value.lower()
                    if exam_value and exam_key not in exam_seen:
                        exam_seen.add(exam_key)
                        exam_names.append(exam_value)
            except Exception:
                continue
        exam_names.sort(key=lambda value: value.lower())

        exams = []
        entered_percent_sum = 0.0
        entered_total_sum = 0.0
        entered_count = 0
        pass_count = 0
        fail_count = 0
        missing_count = 0
        best_exam = {"exam": "", "percentage": -1.0}
        weakest_exam = {"exam": "", "percentage": 101.0}

        for exam_name in exam_names:
            cursor.execute(
                "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s LIMIT 1",
                (resolved_course, resolved_year, exam_name),
            )
            paper_row = cursor.fetchone() or {}
            papers = []
            for i in range(1, total_papers + 1):
                paper_name = str(paper_row.get(f"Paper{i}") or "").strip()
                paper_max = safe_float(paper_row.get(f"MaxMark{i}", 0))
                paper_pass = safe_float(paper_row.get(f"PassMark{i}", 0))
                if not paper_name and paper_max <= 0 and paper_pass <= 0:
                    continue
                papers.append({
                    "index": i,
                    "name": paper_name or f"Paper {i}",
                    "max": paper_max,
                    "pass": paper_pass,
                })

            cursor.execute(
                """
                SELECT *
                FROM Exams_Marks
                WHERE Course=%s AND AcademicYear=%s AND Exam=%s AND Stud_ID=%s
                ORDER BY ID DESC
                LIMIT 1
                """,
                (resolved_course, resolved_year, exam_name, stud_id),
            )
            mark_row = cursor.fetchone() or {}
            cursor.execute(
                """
                SELECT *
                FROM Exams_Absents
                WHERE Course=%s AND AcademicYear=%s AND Exam=%s AND Stud_ID=%s
                ORDER BY ID DESC
                LIMIT 1
                """,
                (resolved_course, resolved_year, exam_name, stud_id),
            )
            absent_row = cursor.fetchone() or {}
            grade_rules = fetch_grade_rules(cursor, resolved_course, exam_name, resolved_year)

            has_marks = bool(mark_row)
            total = 0.0
            total_max = sum(safe_float(paper.get("max")) for paper in papers)
            failed = False
            passed_subjects = 0
            failed_subjects = 0
            absent_subjects = 0
            subjects = []

            for paper in papers:
                i = paper["index"]
                is_absent = safe_int(absent_row.get(f"Paper-{i}", 0)) == 1
                raw_mark = safe_float(mark_row.get(f"Paper-{i}", 0)) if has_marks else 0.0
                pass_mark = safe_float(paper.get("pass"))
                if not is_absent:
                    total += raw_mark
                subject_failed = is_absent or (pass_mark > 0 and raw_mark < pass_mark)
                if subject_failed:
                    failed = True
                    if is_absent:
                        absent_subjects += 1
                    elif has_marks:
                        failed_subjects += 1
                elif has_marks:
                    passed_subjects += 1

                subjects.append({
                    "index": i,
                    "name": paper["name"],
                    "mark": "AB" if is_absent else raw_mark,
                    "numeric_mark": raw_mark,
                    "max": paper["max"],
                    "pass": paper["pass"],
                    "percentage": round((raw_mark / safe_float(paper.get("max"))) * 100, 2) if safe_float(paper.get("max")) else 0.0,
                    "status": "Absent" if is_absent else ("Fail" if subject_failed and has_marks else ("Pass" if has_marks else "Not Entered")),
                })

            class_marks_params: List[Any] = [resolved_course, resolved_year, exam_name]
            class_absent_params: List[Any] = [resolved_course, resolved_year, exam_name]
            class_scope_sql = ""
            if resolved_section:
                class_scope_sql = " AND s.Section=%s"
                class_marks_params.append(resolved_section)
                class_absent_params.append(resolved_section)
            cursor.execute(
                f"""
                SELECT m.*
                FROM Exams_Marks m
                INNER JOIN studfulldetails s ON s.Stud_ID=m.Stud_ID AND COALESCE(s.Deactive, 0)=0
                WHERE m.Course=%s AND m.AcademicYear=%s AND m.Exam=%s {class_scope_sql}
                ORDER BY m.ID DESC
                """,
                tuple(class_marks_params),
            )
            class_mark_rows = cursor.fetchall() or []
            cursor.execute(
                f"""
                SELECT a.*
                FROM Exams_Absents a
                INNER JOIN studfulldetails s ON s.Stud_ID=a.Stud_ID AND COALESCE(s.Deactive, 0)=0
                WHERE a.Course=%s AND a.AcademicYear=%s AND a.Exam=%s {class_scope_sql}
                ORDER BY a.ID DESC
                """,
                tuple(class_absent_params),
            )
            class_absent_rows = cursor.fetchall() or []
            latest_marks_by_student: Dict[str, Dict[str, Any]] = {}
            latest_absents_by_student: Dict[str, Dict[str, Any]] = {}
            for row in class_mark_rows:
                row_sid = str(row.get("Stud_ID") or "")
                if row_sid and row_sid not in latest_marks_by_student:
                    latest_marks_by_student[row_sid] = row
            for row in class_absent_rows:
                row_sid = str(row.get("Stud_ID") or "")
                if row_sid and row_sid not in latest_absents_by_student:
                    latest_absents_by_student[row_sid] = row

            class_totals = []
            for row_sid, class_mark in latest_marks_by_student.items():
                class_absent = latest_absents_by_student.get(row_sid) or {}
                class_total = 0.0
                for paper in papers:
                    i = paper["index"]
                    if safe_int(class_absent.get(f"Paper-{i}", 0)) == 1:
                        continue
                    class_total += safe_float(class_mark.get(f"Paper-{i}", 0))
                class_totals.append({"stud_id": row_sid, "total": round(class_total, 2)})
            class_totals.sort(key=lambda item: item["total"], reverse=True)
            rank_by_student: Dict[str, int] = {}
            previous_total = None
            previous_rank = 0
            for index, row in enumerate(class_totals, start=1):
                current_total = row["total"]
                if previous_total is None or current_total != previous_total:
                    previous_rank = index
                    previous_total = current_total
                rank_by_student[row["stud_id"]] = previous_rank
            class_average_total = round(sum(row["total"] for row in class_totals) / len(class_totals), 2) if class_totals else 0.0
            class_average_percentage = round((class_average_total / total_max) * 100, 2) if total_max else 0.0
            class_max_total = class_totals[0]["total"] if class_totals else 0.0
            class_max_percentage = round((class_max_total / total_max) * 100, 2) if total_max else 0.0

            percentage = round((total / total_max) * 100, 2) if total_max > 0 else 0.0
            grade_meta = resolve_grade_from_percentage(grade_rules, percentage)
            result = "Not Entered"
            if has_marks and total_max > 0:
                result = "Fail" if failed else "Pass"
                entered_count += 1
                entered_percent_sum += percentage
                entered_total_sum += total
                if result == "Pass":
                    pass_count += 1
                else:
                    fail_count += 1
                if percentage > best_exam["percentage"]:
                    best_exam = {"exam": exam_name, "percentage": percentage}
                if percentage < weakest_exam["percentage"]:
                    weakest_exam = {"exam": exam_name, "percentage": percentage}
            else:
                missing_count += 1

            exams.append({
                "exam": exam_name,
                "academic_year": resolved_year,
                "has_marks": has_marks,
                "total": round(total, 2),
                "total_max": round(total_max, 2),
                "percentage": percentage,
                "rank": rank_by_student.get(str(stud_id)),
                "rank_total": len(class_totals),
                "class_average_total": class_average_total,
                "class_average_percentage": class_average_percentage,
                "class_max_total": class_max_total,
                "class_max_percentage": class_max_percentage,
                "grade": grade_meta.get("grade") or "",
                "grade_remark": grade_meta.get("remark") or "",
                "result": result,
                "passed_subjects": passed_subjects,
                "failed_subjects": failed_subjects,
                "absent_subjects": absent_subjects,
                "subjects": subjects,
            })

        summary = {
            "total_exams": len(exams),
            "entered_count": entered_count,
            "missing_count": missing_count,
            "pass_count": pass_count,
            "fail_count": fail_count,
            "average_total": round(entered_total_sum / entered_count, 2) if entered_count else 0.0,
            "average_percentage": round(entered_percent_sum / entered_count, 2) if entered_count else 0.0,
            "best_exam": best_exam if best_exam["exam"] else None,
            "weakest_exam": weakest_exam if weakest_exam["exam"] else None,
        }

        return {
            "status": "success",
            "academic_year": resolved_year,
            "course": resolved_course,
            "section": resolved_section,
            "student": {
                "stud_id": str(student.get("Stud_ID") or ""),
                "name": student.get("Stud_Name") or "",
                "father_name": student.get("Father_Name") or "",
                "mother_name": student.get("Mother_Name") or "",
                "admn_no": student.get("AdmnNo") or "",
                "course": student.get("Course") or resolved_course,
                "section": student.get("Section") or resolved_section,
                "gender": student.get("Gender") or "",
            },
            "summary": summary,
            "exams": exams,
        }
    finally:
        conn.close()


@router.post("/marks/provision")
def provision_marks(course: str = Query(...), section: str = Query(...), exam: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Ensures all students in section have a marks row for the exam. Creates missing rows."""
    conn = get_db_connection()
    try:
        mw.ensure_workspace(conn)
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        ensure_student_deactive_column(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute("SELECT Stud_ID, Stud_Name FROM studfulldetails WHERE Course=%s AND Section=%s AND COALESCE(Deactive, 0) = 0", (course, section))
        students = cursor.fetchall()

        cursor.execute("SELECT MAX(ID) as m FROM Exams_Marks")
        next_id = (cursor.fetchone()["m"] or 0) + 1
        cursor.execute("SELECT MAX(ID) as m FROM Exams_Absents")
        next_absent_id = (cursor.fetchone()["m"] or 0) + 1

        workflow = mw.lock_scope(cursor, mw.scope_key(course, section, resolved_year, exam))
        if workflow['status'] != 'draft':
            raise HTTPException(409, 'Return this marksheet to draft before adding student rows.')
        inserted = 0
        absent_inserted = 0
        for s in students:
            cursor.execute("SELECT ID FROM Exams_Marks WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Stud_ID=%s AND Exam=%s", (course, section, resolved_year, s["Stud_ID"], exam))
            if not cursor.fetchone():
                cursor.execute("""
                    INSERT INTO Exams_Marks
                    (ID, Stud_ID, Stud_Name, Course, Section, AcademicYear, Exam, 
                     `Paper-1`,`Paper-2`,`Paper-3`,`Paper-4`,`Paper-5`,`Paper-6`,
                     `Paper-7`,`Paper-8`,`Paper-9`,`Paper-10`,`Paper-11`,`Paper-12`)
                    VALUES (%s,%s,%s,%s,%s,%s,%s, 0,0,0,0,0,0, 0,0,0,0,0,0)
                """, (next_id, s["Stud_ID"], s["Stud_Name"], course, section, resolved_year, exam))
                cursor.execute('INSERT INTO marks_entry_state (marks_id, values_json) VALUES (%s,%s)', (next_id, json.dumps({f'mark{i}': None for i in range(1, 13)})))
                next_id += 1
                inserted += 1

            cursor.execute("SELECT ID FROM Exams_Absents WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Stud_ID=%s AND Exam=%s", (course, section, resolved_year, s["Stud_ID"], exam))
            if not cursor.fetchone():
                cursor.execute("""
                    INSERT INTO Exams_Absents
                    (ID, Stud_ID, Stud_Name, Course, Section, AcademicYear, Exam,
                     `Paper-1`,`Paper-2`,`Paper-3`,`Paper-4`,`Paper-5`,`Paper-6`,
                     `Paper-7`,`Paper-8`,`Paper-9`,`Paper-10`,`Paper-11`,`Paper-12`)
                    VALUES (%s,%s,%s,%s,%s,%s,%s, 0,0,0,0,0,0, 0,0,0,0,0,0)
                """, (next_absent_id, s["Stud_ID"], s["Stud_Name"], course, section, resolved_year, exam))
                next_absent_id += 1
                absent_inserted += 1

        if inserted:
            cursor.execute('UPDATE marks_workspace SET revision=revision+1 WHERE scope=%s', (mw.scope_key(course, section, resolved_year, exam),))
        conn.commit()
        return {"status": "success", "inserted": inserted, "absent_inserted": absent_inserted}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


class MarkEntry(BaseModel):
    id: Optional[int]
    marks: Dict[str, Any]   # {"mark1": 45.0, "mark2": "AB", ...}
    absents: Dict[str, bool] = Field(default_factory=dict)
    version: Optional[str] = None


class SaveMarksPayload(BaseModel):
    entries: List[MarkEntry]


@router.put("/marks/save")
def save_marks(payload: SaveMarksPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Batch saves mark updates."""
    conn = get_db_connection()
    try:
        mw.ensure_workspace(conn)
        cursor = conn.cursor(dictionary=True)
        saved = []
        # Acquire scope locks in stable order to serialize saves and review transitions.
        scopes = set()
        scope_states = {}
        for entry in payload.entries:
            cursor.execute("SELECT * FROM Exams_Marks WHERE ID=%s", (entry.id,))
            record = cursor.fetchone()
            if record: scopes.add(mw.row_scope(record))
        for scope in sorted(scopes):
            state = mw.lock_scope(cursor, scope)
            scope_states[scope] = state
            if state["status"] != "draft":
                raise HTTPException(409, "This marksheet is submitted, approved or locked. Return it to draft before editing.")
        paper_config_cache: Dict[tuple, Dict[int, Dict[str, Any]]] = {}

        def get_paper_config(course: str, academic_year: str, exam: str) -> Dict[int, Dict[str, Any]]:
            cache_key = (course, academic_year, exam)
            if cache_key in paper_config_cache:
                return paper_config_cache[cache_key]

            cursor.execute(
                "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s",
                (course, academic_year, exam),
            )
            paper_row = cursor.fetchone() or {}
            paper_config: Dict[int, Dict[str, Any]] = {}
            for paper_index in range(1, 13):
                max_marks = safe_float(paper_row.get(f"MaxMark{paper_index}", 0))
                paper_config[paper_index] = {
                    "name": paper_row.get(f"Paper{paper_index}") or f"Paper {paper_index}",
                    "max": max_marks if max_marks > 0 else 100.0,
                }

            paper_config_cache[cache_key] = paper_config
            return paper_config

        def ensure_absent_row(marks_row: Dict[str, Any]) -> Dict[str, Any]:
            cursor.execute(
                """
                SELECT * FROM Exams_Absents
                WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Stud_ID=%s AND Exam=%s FOR UPDATE
                """,
                (
                    marks_row.get("Course"),
                    marks_row.get("Section"),
                    marks_row.get("AcademicYear"),
                    marks_row.get("Stud_ID"),
                    marks_row.get("Exam"),
                ),
            )
            absent_row = cursor.fetchone()
            if absent_row:
                return absent_row

            cursor.execute("SELECT MAX(ID) as m FROM Exams_Absents")
            next_absent_id = (cursor.fetchone()["m"] or 0) + 1
            cursor.execute(
                """
                INSERT INTO Exams_Absents
                (ID, Stud_ID, Stud_Name, Course, Section, AcademicYear, Exam,
                 `Paper-1`,`Paper-2`,`Paper-3`,`Paper-4`,`Paper-5`,`Paper-6`,
                 `Paper-7`,`Paper-8`,`Paper-9`,`Paper-10`,`Paper-11`,`Paper-12`)
                VALUES (%s,%s,%s,%s,%s,%s,%s, 0,0,0,0,0,0, 0,0,0,0,0,0)
                """,
                (
                    next_absent_id,
                    marks_row.get("Stud_ID"),
                    marks_row.get("Stud_Name"),
                    marks_row.get("Course"),
                    marks_row.get("Section"),
                    marks_row.get("AcademicYear"),
                    marks_row.get("Exam"),
                ),
            )
            cursor.execute("SELECT * FROM Exams_Absents WHERE ID=%s", (next_absent_id,))
            return cursor.fetchone()

        for entry in payload.entries:
            # If ID is missing, we need to create the row first (Student had no marks record)
            if entry.id is None:
                 # We need the context from frontend or find it
                 # BUT saving marks usually implies they were shown, and we provision in get_marks_list now if missing.
                 # Let's check why its None. 
                 # In get_marks_list I return None for id if missing.
                 continue # For now skip, recommended to call provision first.

            cursor.execute(
                "SELECT * FROM Exams_Marks WHERE ID=%s FOR UPDATE",
                (entry.id,),
            )
            marks_row = cursor.fetchone()
            if not marks_row:
                raise HTTPException(status_code=404, detail=f"Marks row {entry.id} was not found.")

            paper_config = get_paper_config(
                marks_row.get("Course") or "",
                marks_row.get("AcademicYear") or "",
                marks_row.get("Exam") or "",
            )
            absent_row = ensure_absent_row(marks_row)
            before = mw.read_values(cursor, marks_row, absent_row, locked=True)
            token = mw.version_token(marks_row, absent_row, before)
            if entry.version is not None and entry.version != token:
                raise HTTPException(409, f"{marks_row.get('Stud_Name')}: marks changed since loading. Reload and review your changes.")
            after = dict(before)

            set_parts = []
            absent_set_parts = []
            vals = []
            absent_vals = []
            for i in range(1, 13):
                k = f"mark{i}"
                if k in entry.marks:
                    subject_meta = paper_config.get(i) or {"name": f"Paper {i}", "max": 100.0}
                    max_marks = safe_float(subject_meta.get("max")) or 100.0
                    value = mw.normalize_value(entry.marks[k], max_marks)
                    if entry.absents.get(f'absent{i}', False): value = 'AB'
                    after[k] = value
                    is_absent = value == 'AB'
                    mark_value = value if isinstance(value, (int, float)) else 0.0
                    set_parts.append(f"`Paper-{i}`=%s")
                    vals.append(mark_value)
                    absent_set_parts.append(f"`Paper-{i}`=%s")
                    absent_vals.append(1 if is_absent else 0)
            if not set_parts:
                continue
            vals.append(entry.id)
            cursor.execute(
                f"UPDATE Exams_Marks SET {', '.join(set_parts)} WHERE ID=%s",
                vals
            )
            if absent_set_parts:
                absent_vals.append(absent_row["ID"])
                cursor.execute(
                    f"UPDATE Exams_Absents SET {', '.join(absent_set_parts)} WHERE ID=%s",
                    absent_vals
                )
            cursor.execute('INSERT INTO marks_entry_state (marks_id, values_json) VALUES (%s,%s) ON DUPLICATE KEY UPDATE values_json=VALUES(values_json)', (entry.id, json.dumps(after)))
            mw.audit(cursor, mw.row_scope(marks_row), entry.id, user, 'edit', before, after)
            cursor.execute('SELECT * FROM Exams_Marks WHERE ID=%s', (entry.id,))
            updated_row = cursor.fetchone()
            cursor.execute('SELECT * FROM Exams_Absents WHERE ID=%s', (absent_row['ID'],))
            updated_absent = cursor.fetchone()
            saved.append({'id': entry.id, 'version': mw.version_token(updated_row, updated_absent, after)})
        for scope in sorted(scopes):
            cursor.execute('UPDATE marks_workspace SET revision=revision+1, updated_by=%s WHERE scope=%s', (str(user.get('username') or 'Staff')[:100], scope))
        conn.commit()
        return {"status": "success", "message": f"Saved {len(saved)} records.", "saved": saved, "workflow": ({"status": "draft", "revision": int(next(iter(scope_states.values()))["revision"]) + 1} if len(scope_states) == 1 else None)}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ─────────────────────────────────────────────
#  STUDENT MARK ANALYSIS
# ─────────────────────────────────────────────

class GradeRulePayload(BaseModel):
    course: str = ""
    exam: str = ""
    academic_year: str
    grade: str
    min_value: float
    max_value: float
    remark: str = ""
    courses: List[str] = []
    exams: List[str] = []
    all_courses: bool = False
    all_exams: bool = False


def normalize_target_courses(payload: GradeRulePayload, cursor) -> List[str]:
    if payload.all_courses:
        cursor.execute("SELECT Course FROM PrimaryData_Courses WHERE `Show`=1 ORDER BY Course")
        return [row["Course"] for row in cursor.fetchall() if row.get("Course")]
    if payload.courses:
        unique_courses = []
        for course_name in payload.courses:
            if course_name and course_name not in unique_courses:
                unique_courses.append(course_name)
        return unique_courses
    if payload.course:
        return [payload.course]
    return []


def normalize_target_exams(payload: GradeRulePayload, cursor, target_courses: List[str]) -> List[str]:
    if payload.all_exams:
        exam_names: List[str] = []
        for course_name in target_courses:
            cursor.execute(
                "SELECT Exam FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s ORDER BY Exam",
                (course_name, payload.academic_year),
            )
            for row in cursor.fetchall():
                exam_name = row.get("Exam")
                if exam_name and exam_name not in exam_names:
                    exam_names.append(exam_name)
        return exam_names
    if payload.exams:
        unique_exams = []
        for exam_name in payload.exams:
            if exam_name and exam_name not in unique_exams:
                unique_exams.append(exam_name)
        return unique_exams
    if payload.exam:
        return [payload.exam]
    return []


@router.get("/grades/rules")
def get_grade_rules(
    course: str = Query(""),
    courses: str = Query(""),
    exam: str = Query(""),
    exams: str = Query(""),
    academic_year: str = Query(""),
    user: dict = Depends(require_roles('admin', 'examsmanager'))
):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        target_courses = [item.strip() for item in courses.split(",") if item.strip()]
        if course and course not in target_courses:
            target_courses.insert(0, course)
        if not target_courses and course:
            target_courses = [course]
        target_exams = [item.strip() for item in exams.split(",") if item.strip()]
        if exam and exam not in target_exams:
            target_exams.insert(0, exam)
        rules = []
        for course_name in target_courses:
            for exam_name in target_exams:
                course_rules = fetch_grade_rules(cursor, course_name, exam_name, resolved_year)
                rules.extend([{
                    **rule,
                    "_course_name": course_name,
                    "_exam_name": exam_name,
                } for rule in course_rules])
        return {
            "status": "success",
            "academic_year": resolved_year,
            "rules": [
                {
                    "course": rule.get("_course_name") or course,
                    "exam": rule.get("_exam_name") or exam,
                    "academic_year": resolved_year,
                    "grade": rule.get("Grade") or "",
                    "min": safe_float(rule.get("Min")),
                    "max": safe_float(rule.get("Max")),
                    "remark": rule.get("Remark") or "",
                }
                for rule in rules
            ],
        }
    finally:
        conn.close()


@router.post("/grades/upsert")
def upsert_grade_rule(payload: GradeRulePayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    if payload.min_value > payload.max_value:
        raise HTTPException(status_code=400, detail="Minimum value cannot be greater than maximum value.")
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        target_courses = normalize_target_courses(payload, cursor)
        if not target_courses:
            raise HTTPException(status_code=400, detail="Select at least one course.")
        target_exams = normalize_target_exams(payload, cursor, target_courses)
        if not target_exams:
            raise HTTPException(status_code=400, detail="Select at least one exam.")
        cursor.execute("SELECT MAX(ID) AS m FROM Exams_Grades")
        next_id = (cursor.fetchone()["m"] or 0) + 1
        for course_name in target_courses:
            for exam_name in target_exams:
                cursor.execute(
                    "SELECT ID FROM Exams_Grades WHERE Course=%s AND Exam=%s AND AcademicYear=%s AND Grade=%s",
                    (course_name, exam_name, payload.academic_year, payload.grade),
                )
                existing = cursor.fetchone()
                if existing:
                    cursor.execute(
                        "UPDATE Exams_Grades SET Min=%s, Max=%s, Remark=%s WHERE ID=%s",
                        (payload.min_value, payload.max_value, payload.remark, existing['ID']),
                    )
                else:
                    cursor.execute(
                        """
                        INSERT INTO Exams_Grades (ID, Course, AcademicYear, Exam, Grade, Min, Max, Remark)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (next_id, course_name, payload.academic_year, exam_name, payload.grade, payload.min_value, payload.max_value, payload.remark),
                    )
                    next_id += 1
        conn.commit()
        return {"status": "success", "message": f"Grade rule saved for {len(target_courses)} course(s) across {len(target_exams)} exam(s)."}
    except HTTPException:
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/grades/upsert-all-courses")
def upsert_grade_rule_all_courses(payload: GradeRulePayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    if payload.min_value > payload.max_value:
        raise HTTPException(status_code=400, detail="Minimum value cannot be greater than maximum value.")
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        payload.all_courses = True
        courses = normalize_target_courses(payload, cursor)
        target_exams = normalize_target_exams(payload, cursor, courses)
        if not target_exams:
            raise HTTPException(status_code=400, detail="Select at least one exam.")
        cursor.execute("SELECT MAX(ID) AS m FROM Exams_Grades")
        next_id = (cursor.fetchone()["m"] or 0) + 1
        for course_name in courses:
            for exam_name in target_exams:
                cursor.execute(
                    "SELECT ID FROM Exams_Grades WHERE Course=%s AND Exam=%s AND AcademicYear=%s AND Grade=%s",
                    (course_name, exam_name, payload.academic_year, payload.grade),
                )
                existing = cursor.fetchone()
                if existing:
                    cursor.execute(
                        "UPDATE Exams_Grades SET Min=%s, Max=%s, Remark=%s WHERE ID=%s",
                        (payload.min_value, payload.max_value, payload.remark, existing['ID']),
                    )
                else:
                    cursor.execute(
                        """
                        INSERT INTO Exams_Grades (ID, Course, AcademicYear, Exam, Grade, Min, Max, Remark)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (next_id, course_name, payload.academic_year, exam_name, payload.grade, payload.min_value, payload.max_value, payload.remark),
                    )
                    next_id += 1
        conn.commit()
        return {"status": "success", "message": f"Grade rule applied to {len(courses)} courses across {len(target_exams)} exams."}
    except HTTPException:
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.delete("/grades/rules")
def delete_grade_rule(
    course: str = Query(...),
    exam: str = Query(...),
    grade: str = Query(...),
    academic_year: str = Query(""),
    user: dict = Depends(require_roles('admin', 'examsmanager'))
):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute(
            "DELETE FROM Exams_Grades WHERE Course=%s AND Exam=%s AND AcademicYear=%s AND Grade=%s",
            (course, exam, resolved_year, grade),
        )
        conn.commit()
        return {"status": "success", "message": "Grade rule deleted."}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/marks/student-analysis")
def get_student_analysis(
    course: str = Query(...),
    section: str = Query(...),
    stud_id: str = Query(...),
    exam: str = Query(...),
    academic_year: str = Query(""),
    user: dict = Depends(require_roles('admin', 'examsmanager'))
):
    """Returns a single student's detailed mark analysis for one exam."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)

        # Get papers metadata
        cursor.execute(
            "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam)
        )
        paper_row = cursor.fetchone()

        cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s", (course, resolved_year))
        tp = cursor.fetchone()
        total_papers = safe_int(tp["Total_Papers"]) if tp else 12

        # Get marks
        cursor.execute(
            """
            SELECT m.*
            FROM Exams_Marks m
            INNER JOIN studfulldetails s ON s.Stud_ID = m.Stud_ID
            WHERE m.Course=%s AND m.Section=%s AND m.AcademicYear=%s AND m.Stud_ID=%s AND m.Exam=%s
            """,
            (course, section, resolved_year, stud_id, exam),
        )
        marks_row = cursor.fetchone()
        if not marks_row:
            return {"status": "success", "papers": [], "total": 0, "percentage": 0, "result": "N/A"}
        from ProgressReportRouter import hydrate_report_marks
        hydrate_report_marks(cursor, [marks_row], course, section, exam, resolved_year)
        grade_rules = fetch_grade_rules(cursor, course, exam, resolved_year)

        papers = []
        total = 0
        total_max = 0
        result = "Pass"

        for i in range(1, total_papers + 1):
            pname = (paper_row.get(f"Paper{i}") or f"Paper {i}").strip() if paper_row else f"Paper {i}"
            pmax  = safe_int(paper_row.get(f"MaxMark{i}", 0)) if paper_row else 0
            ppass = safe_int(paper_row.get(f"PassMark{i}", 0)) if paper_row else 0
            raw_mark = marks_row.get(f"Paper-{i}")
            # Preserve absent/exempt/unentered marks instead of silently converting to zero.
            try:
                mark = float(raw_mark) if raw_mark is not None and str(raw_mark).strip() else None
                if mark is not None and (not math.isfinite(mark) or mark < 0):
                    mark = None
            except (TypeError, ValueError):
                mark = None
            if pmax <= 0:
                continue
            if mark is None:
                papers.append({"index": i, "name": pname, "max": pmax, "pass": ppass,
                               "mark": None, "percentage": None, "grade": "", "status": "Missing / absent / exempt"})
                continue
            pct = round((mark / pmax * 100), 1) if pmax > 0 else 0
            grade_meta = resolve_grade_from_percentage(grade_rules, pct)

            passed = mark >= ppass if ppass > 0 else True
            if not passed:
                result = "Fail"

            total += mark
            total_max += pmax
            papers.append({
                "index": i,
                "name": pname,
                "max": pmax,
                "pass": ppass,
                "mark": mark,
                "percentage": pct,
                "grade": grade_meta.get("grade") or "",
                "grade_remark": grade_meta.get("remark") or "",
                "status": "Pass" if passed else "Fail"
            })

        pct = round((total / total_max * 100), 1) if total_max > 0 else 0
        overall_grade = resolve_grade_from_percentage(grade_rules, pct)

        return {
            "status": "success",
            "stud_id": stud_id,
            "papers": papers,
            "total": total,
            "total_max": total_max,
            "percentage": pct,
            "grade": overall_grade.get("grade") or "",
            "grade_remark": overall_grade.get("remark") or "",
            "result": result
        }
    except Exception as exc:
        print(f"[ExamsMarksRouter.get_student_analysis] course={course} section={section} stud_id={stud_id} exam={exam} error={exc}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.get("/marks/student-all-exams")
def get_student_all_exams(course: str = Query(...), section: str = Query(...), stud_id: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Returns student marks across ALL exams for charting/comparison."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)

        cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s", (course, resolved_year))
        tp = cursor.fetchone()
        total_papers = safe_int(tp["Total_Papers"]) if tp else 12

        cursor.execute(
            """
            SELECT m.*
            FROM Exams_Marks m
            INNER JOIN studfulldetails s ON s.Stud_ID = m.Stud_ID
            WHERE m.Course=%s AND m.Section=%s AND m.AcademicYear=%s AND m.Stud_ID=%s
            ORDER BY m.Exam
            """,
            (course, section, resolved_year, stud_id),
        )
        rows = cursor.fetchall()
        grade_rules_cache: Dict[str, List[Dict[str, Any]]] = {}

        result = []
        for r in rows:
            exam_name = r["Exam"]
            cursor.execute(
                "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam_name)
            )
            paper_row = cursor.fetchone()
            grade_rules = grade_rules_cache.get(exam_name)
            if grade_rules is None:
                grade_rules = fetch_grade_rules(cursor, course, exam_name, resolved_year)
                grade_rules_cache[exam_name] = grade_rules
            
            total = 0
            total_max = 0
            for i in range(1, total_papers + 1):
                m = safe_float(r.get(f"Paper-{i}", 0))
                total += m
                if paper_row:
                    total_max += safe_int(paper_row.get(f"MaxMark{i}", 0))
            pct = round((total / total_max * 100), 1) if total_max > 0 else 0
            grade_meta = resolve_grade_from_percentage(grade_rules, pct)
            
            result.append({
                "exam": exam_name,
                "total": total,
                "total_max": total_max,
                "percentage": pct,
                "grade": grade_meta.get("grade") or "",
            })

        return {"status": "success", "data": result}
    except Exception as exc:
        print(f"[ExamsMarksRouter.get_student_all_exams] course={course} section={section} stud_id={stud_id} error={exc}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


# ─────────────────────────────────────────────
#  CLASS-WISE RESULT ANALYSIS
# ─────────────────────────────────────────────

@router.get("/marks/classwise-analysis")
def get_classwise_analysis(
    course: str = Query(...),
    exam: str = Query(...),
    section: Optional[str] = Query(None),
    academic_year: str = Query(""),
    user: dict = Depends(require_roles('admin', 'examsmanager'))
):
    """Returns result analysis for all students in a course/exam (optionally filtered by section)."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)

        # Get paper metadata
        cursor.execute(
            "SELECT * FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND AcademicYear=%s AND Exam=%s", (course, resolved_year, exam)
        )
        paper_row = cursor.fetchone()

        cursor.execute("SELECT Total_Papers FROM Exams_PD_Total_Papers WHERE Course=%s AND AcademicYear=%s", (course, resolved_year))
        tp = cursor.fetchone()
        total_papers = safe_int(tp["Total_Papers"]) if tp else 12

        papers_meta = []
        if paper_row:
            for i in range(1, total_papers + 1):
                papers_meta.append({
                    "index": i,
                    "name": (paper_row.get(f"Paper{i}") or f"Paper {i}").strip(),
                    "max":  safe_int(paper_row.get(f"MaxMark{i}", 0)),
                    "pass": safe_int(paper_row.get(f"PassMark{i}", 0)),
                })

        # Get marks
        if section:
            cursor.execute(
                """
                SELECT m.*
                FROM Exams_Marks m
                INNER JOIN studfulldetails s ON s.Stud_ID = m.Stud_ID AND COALESCE(s.Deactive, 0) = 0
                WHERE m.Course=%s AND m.AcademicYear=%s AND m.Exam=%s AND m.Section=%s
                ORDER BY m.Section, m.Stud_Name
                """,
                (course, resolved_year, exam, section),
            )
        else:
            cursor.execute(
                """
                SELECT m.*
                FROM Exams_Marks m
                INNER JOIN studfulldetails s ON s.Stud_ID = m.Stud_ID AND COALESCE(s.Deactive, 0) = 0
                WHERE m.Course=%s AND m.AcademicYear=%s AND m.Exam=%s
                ORDER BY m.Section, m.Stud_Name
                """,
                (course, resolved_year, exam),
            )
        rows = cursor.fetchall()
        # Marks entry stores intentional blanks separately from legacy numeric columns.
        # Restore that state before deciding which candidates have a complete result.
        from ProgressReportRouter import hydrate_report_marks
        for row_section in {row.get("Section") for row in rows}:
            hydrate_report_marks(cursor, [row for row in rows if row.get("Section") == row_section], course, row_section, exam, resolved_year)
        grade_rules = fetch_grade_rules(cursor, course, exam, resolved_year)

        students = []
        pass_count = 0
        fail_count = 0

        for r in rows:
            if any(r.get(f"Paper-{pm['index']}") in (None, "") for pm in papers_meta if pm["max"] > 0):
                continue
            entry = {
                "stud_id": r["Stud_ID"],
                "name": r["Stud_Name"],
                "section": r["Section"],
                "exam": r["Exam"],
            }
            total = 0
            total_max = 0
            fail = False

            for i, pm in enumerate(papers_meta, start=1):
                mark = safe_float(r.get(f"Paper-{i}", 0))
                entry[f"mark{i}"] = mark
                subject_percentage = round((mark / pm["max"] * 100), 1) if pm["max"] > 0 else 0
                grade_meta = resolve_grade_from_percentage(grade_rules, subject_percentage)
                entry[f"grade{i}"] = grade_meta.get("grade") or ""
                total += mark
                total_max += pm["max"]
                if pm["pass"] > 0 and mark < pm["pass"]:
                    fail = True

            entry["total"] = total
            entry["total_max"] = total_max
            entry["percentage"] = round((total / total_max * 100), 1) if total_max > 0 else 0
            overall_grade = resolve_grade_from_percentage(grade_rules, entry["percentage"])
            entry["grade"] = overall_grade.get("grade") or ""
            entry["result"] = "Fail" if fail else "Pass"

            if entry["result"] == "Pass":
                pass_count += 1
            else:
                fail_count += 1

            students.append(entry)

        summary = {
            "total_students": len(students),
            "pass_count": pass_count,
            "fail_count": fail_count,
            "pass_percentage": round((pass_count / len(students) * 100), 1) if students else 0,
            "avg_percentage": round(sum(s["percentage"] for s in students) / len(students), 1) if students else 0,
        }

        return {
            "status": "success",
            "students": students,
            "papers": papers_meta,
            "total_papers": total_papers,
            "summary": summary
        }
    finally:
        conn.close()


@router.get("/marks/exams-for-course")
def get_exams_for_course(course: str = Query(...), academic_year: str = Query(""), user: dict = Depends(require_roles('admin', 'examsmanager'))):
    """Returns all exams available for a course (used in analysis dropdowns)."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor(dictionary=True)
        ensure_exams_academic_year_columns(conn)
        resolved_year = academic_year or get_current_academic_year(cursor)
        cursor.execute("SELECT Exam FROM Exams_PD_Exams_List WHERE Course=%s AND AcademicYear=%s ORDER BY Exam", (course, resolved_year))
        return {"status": "success", "exams": [r["Exam"] for r in cursor.fetchall()]}
    finally:
        conn.close()


class MarksWorkflowPayload(BaseModel):
    course: str
    section: str
    academic_year: str
    exam: str
    action: str
    revision: int


@router.post('/marks/workflow')
def update_marks_workflow(payload: MarksWorkflowPayload, user: dict = Depends(require_roles('admin', 'examsmanager'))):
    data = get_marks_list(payload.course, payload.section, payload.exam, payload.academic_year, user)
    conn = require_connection()
    try:
        mw.ensure_workspace(conn)
        cursor = conn.cursor(dictionary=True)
        scope = mw.scope_key(payload.course, payload.section, payload.academic_year, payload.exam)
        state = mw.lock_scope(cursor, scope)
        if int(state['revision']) != payload.revision or int(data['workflow']['revision']) != payload.revision:
            raise HTTPException(409, 'The marksheet changed. Reload before changing review status.')
        transitions = {'submit': ('draft', 'submitted'), 'approve': ('submitted', 'approved'),
                       'lock': ('approved', 'locked'), 'return': ('submitted', 'draft'),
                       'reopen': ('locked', 'draft'), 'revise': ('approved', 'draft')}
        if payload.action not in transitions:
            raise HTTPException(422, 'Unknown review action.')
        previous, target = transitions[payload.action]
        if state['status'] != previous:
            raise HTTPException(409, 'This action is not available in the current review state.')
        if payload.action != 'submit' and str(user.get('role') or '').lower() != 'admin':
            raise HTTPException(403, 'Only an administrator can approve, lock or return marks.')
        if payload.action == 'submit':
            if not data['marks'] or not data['grade_rules'] or any(r['result'] == 'Incomplete' or (r['result'] != 'Exempt' and not r['grade']) for r in data['marks']):
                raise HTTPException(422, 'Complete all entries and configure grade rules before submitting.')
        cursor.execute('UPDATE marks_workspace SET status=%s, revision=revision+1, updated_by=%s WHERE scope=%s', (target, str(user.get('username') or 'Staff')[:100], scope))
        mw.audit(cursor, scope, None, user, payload.action, {'status': previous}, {'status': target})
        conn.commit()
        return {'status': 'success', 'workflow': {'status': target, 'revision': payload.revision + 1}}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get('/marks/history')
def marks_edit_history(course: str, section: str, exam: str, academic_year: str, before_id: int = 0,
                       user: dict = Depends(require_roles('admin', 'examsmanager'))):
    conn = require_connection()
    try:
        mw.ensure_workspace(conn)
        cursor = conn.cursor(dictionary=True)
        scope = mw.scope_key(course, section, academic_year, exam)
        cursor.execute("SELECT h.*, m.Stud_Name AS student FROM marks_entry_history h LEFT JOIN Exams_Marks m ON m.ID=h.marks_id WHERE h.scope=%s AND (%s=0 OR h.id<%s) ORDER BY h.id DESC LIMIT 100", (scope, before_id, before_id))
        history = cursor.fetchall()
        for item in history:
            item['before'] = json.loads(item.pop('before_json') or '{}')
            item['after'] = json.loads(item.pop('after_json') or '{}')
        return {'history': history}
    finally:
        conn.close()


@router.get('/marks/copy-source')
def marks_copy_source(course: str, section: str, exam: str, academic_year: str,
                      user: dict = Depends(require_roles('admin', 'examsmanager'))):
    # Read-only source: never provisions students or changes the source marksheet.
    data = get_class_marks_browser(course, exam, section, academic_year, user)
    conn = require_connection()
    try:
        mw.ensure_workspace(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute('SELECT * FROM Exams_Marks WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Exam=%s', (course, section, academic_year, exam))
        records = {str(r['Stud_ID']): r for r in cursor.fetchall()}
        cursor.execute('SELECT * FROM Exams_Absents WHERE Course=%s AND Section=%s AND AcademicYear=%s AND Exam=%s', (course, section, academic_year, exam))
        absents = {str(r['Stud_ID']): r for r in cursor.fetchall()}
        students = []
        for student in data['students']:
            sid = str(student['stud_id'])
            if sid in records:
                students.append({'stud_id': sid, **mw.read_values(cursor, records[sid], absents.get(sid, {}))})
        return {'papers': data['papers'], 'students': students}
    finally:
        conn.close()


from marks_corrections import register_correction_routes
register_correction_routes(router, get_marks_list, require_connection)
