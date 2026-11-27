"""School academic-year rollover and placement history."""
from contextlib import contextmanager
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints

import database
from AuthRouter import require_roles
from institution_profiles import institution_profile

admin = require_roles("admin")
router = APIRouter(prefix="/api/admin/school-promotion", dependencies=[Depends(admin)])
Code = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=45)]
DDL = """CREATE TABLE IF NOT EXISTS school_student_promotions (
    student_id VARCHAR(45) NOT NULL,
    source_year VARCHAR(45) NOT NULL,
    target_year VARCHAR(45) NOT NULL,
    source_course VARCHAR(45) NOT NULL,
    source_section VARCHAR(45) NOT NULL,
    target_course VARCHAR(45) DEFAULT NULL,
    target_section VARCHAR(45) DEFAULT NULL,
    decision VARCHAR(16) NOT NULL,
    reason VARCHAR(255) NOT NULL,
    leaving_date DATE DEFAULT NULL,
    decided_by VARCHAR(50) NOT NULL,
    decided_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, source_year),
    UNIQUE KEY school_promotion_target (student_id, target_year),
    KEY school_promotion_source_roster (source_year, source_course, source_section)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"""


def ensure_promotion_schema(conn):
    with conn.cursor() as cursor:
        if not database._table_exists(cursor, "school_student_promotions"):
            cursor.execute(DDL)
    conn.commit()


@contextmanager
def workspace(write=False):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(503, "Database unavailable.")
    try:
        with conn.cursor(dictionary=True) as cursor:
            cursor.execute("SELECT institution_profile FROM school_profile WHERE id=1")
            profile = cursor.fetchone()
            if not profile or institution_profile(profile["institution_profile"]) != "school":
                raise HTTPException(403, "School promotion is available in the school setup.")
            if not database._table_exists(cursor, "school_student_promotions"):
                if database.is_production_safe_mode():
                    raise HTTPException(503, "School promotion requires a database upgrade.")
                ensure_promotion_schema(conn)
            yield cursor
            if write:
                conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


class Decision(BaseModel):
    student_id: Code
    decision: Literal["promote", "retain", "dropout", "dismissed"]
    target_course: Code | None = None
    target_section: Code | None = None
    reason: str = Field(default="", max_length=255)
    leaving_date: date | None = None


class Rollover(BaseModel):
    source_year: Code
    target_year: Code
    course: Code
    section: Code
    rows: list[Decision] = Field(min_length=1, max_length=500)


@router.get("/options")
def options():
    with workspace() as cursor:
        cursor.execute("SELECT DISTINCT AcademicYears AS year FROM academicyears ORDER BY year DESC")
        years = [row["year"] for row in cursor.fetchall()]
        cursor.execute("SELECT AcademicYear AS year FROM academicyear LIMIT 1")
        current = (cursor.fetchone() or {}).get("year")
        cursor.execute("""SELECT DISTINCT Course AS course, Section AS section FROM primarydata_sections
            WHERE Course <> '' AND Section <> '' ORDER BY course, section""")
        return {"years": years, "current_year": current, "classes": cursor.fetchall()}


@router.get("/roster")
def roster(source_year: Code, target_year: Code, course: Code, section: Code):
    with workspace() as cursor:
        cursor.execute("""SELECT s.Stud_ID AS student_id, s.Stud_Name AS student_name, s.AdmnNo AS admission_no
            FROM studfulldetails s WHERE s.Course=%s AND s.Section=%s AND COALESCE(s.Deactive,0)=0
            AND NOT EXISTS (SELECT 1 FROM school_student_promotions p
                WHERE CAST(p.student_id AS BINARY)=CAST(s.Stud_ID AS BINARY)
                  AND (p.source_year=%s OR p.target_year=%s))
            ORDER BY s.Stud_Name,s.Stud_ID""", (course, section, source_year, target_year))
        return {"rows": cursor.fetchall()}


@router.post("/apply")
def apply_rollover(data: Rollover, user: dict = Depends(admin)):
    if data.source_year == data.target_year:
        raise HTTPException(422, "Choose two different academic years.")
    if data.source_year[:4].isdigit() and data.target_year[:4].isdigit() and int(data.source_year[:4]) >= int(data.target_year[:4]):
        raise HTTPException(422, "The target academic year must follow the source year.")
    decisions = {row.student_id: row for row in data.rows}
    if len(decisions) != len(data.rows):
        raise HTTPException(422, "Each student can only have one decision in this batch.")
    with workspace(write=True) as cursor:
        cursor.execute("SELECT AcademicYear AS year FROM academicyear LIMIT 1 FOR UPDATE")
        if (cursor.fetchone() or {}).get("year") != data.target_year:
            raise HTTPException(409, "Set the target academic year as current before applying promotion.")
        cursor.execute("SELECT 1 FROM academicyears WHERE AcademicYears=%s LIMIT 1", (data.source_year,))
        if not cursor.fetchone():
            raise HTTPException(422, "Select an existing source academic year.")
        placeholders = ",".join(["%s"] * len(decisions))
        cursor.execute(f"""SELECT Stud_ID AS id, Course AS course, Section AS section, COALESCE(Deactive,0) AS inactive
            FROM studfulldetails WHERE Stud_ID IN ({placeholders}) ORDER BY Stud_ID FOR UPDATE""", tuple(decisions))
        students = {row["id"]: row for row in cursor.fetchall()}
        cursor.execute(f"""SELECT student_id FROM school_student_promotions
            WHERE student_id IN ({placeholders}) AND (source_year=%s OR target_year=%s)""",
            (*decisions, data.source_year, data.target_year))
        processed = {row["student_id"] for row in cursor.fetchall()}
        cursor.execute("SELECT DISTINCT Course AS course, Section AS section FROM primarydata_sections")
        classes = {(row["course"], row["section"]) for row in cursor.fetchall()}
        for sid, row in decisions.items():
            student = students.get(sid)
            if sid in processed or not student or student["inactive"] or (student["course"], student["section"]) != (data.course, data.section):
                raise HTTPException(409, f"{sid} is no longer eligible in this roster. Reload before applying.")
            if row.decision == "promote" and ((row.target_course, row.target_section) not in classes or row.target_course == data.course):
                raise HTTPException(422, f"{sid}: select a different class and a valid section.")
            if row.decision != "promote" and not row.reason.strip():
                raise HTTPException(422, f"{sid}: enter a reason for this decision.")
            if row.decision in ("dropout", "dismissed") and (not row.leaving_date or row.leaving_date > date.today()):
                raise HTTPException(422, f"{sid}: enter a leaving date on or before today.")

        for row in decisions.values():
            exiting = row.decision in ("dropout", "dismissed")
            target = (None, None) if exiting else (data.course, data.section) if row.decision == "retain" else (row.target_course, row.target_section)
            leaving = row.leaving_date if exiting else None
            cursor.execute("""INSERT INTO school_student_promotions
                (student_id, source_year, target_year, source_course, source_section,
                 target_course, target_section, decision, reason, leaving_date, decided_by)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (row.student_id, data.source_year, data.target_year, data.course, data.section,
                 *target, row.decision, row.reason.strip(), leaving, user["username"]))
            if exiting:
                cursor.execute("UPDATE studfulldetails SET Deactive=1, Date_Of_Leaving=%s WHERE Stud_ID=%s",
                               (leaving.isoformat(), row.student_id))
            elif row.decision == "promote":
                cursor.execute("UPDATE studfulldetails SET Course=%s, Section=%s WHERE Stud_ID=%s",
                               (*target, row.student_id))
        return {"applied": len(decisions)}


@router.get("/history")
def history(target_year: Code):
    with workspace() as cursor:
        cursor.execute("""SELECT p.*, s.Stud_Name AS student_name FROM school_student_promotions p
            JOIN studfulldetails s ON CAST(p.student_id AS BINARY)=CAST(s.Stud_ID AS BINARY)
            WHERE p.target_year=%s ORDER BY p.decided_at DESC,p.student_id""", (target_year,))
        return {"rows": cursor.fetchall()}
