"""College marks and analysis workspace with scoped COE roster access."""
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import Field, ValidationError
from starlette.responses import JSONResponse

from AuthRouter import get_current_user, require_college_exam_access
from CollegeAcademicsRouter import AcademicInput, MarksEntry, ShortCode, json_object, save_result, workspace

router = APIRouter(
    prefix="/api/college-exam-workspace",
    tags=["College examination workspace"],
    dependencies=[Depends(require_college_exam_access)],
)


def _get_offering(cursor, offering_id):
    cursor.execute(
        """SELECT o.id, o.name, o.academic_year, o.attempt_type, o.assessment_rules, o.exam_authority,
                s.code, s.title, s.curriculum_id, s.semester, c.department, c.programme, c.batch, c.regulation, p.institution_profile
            FROM college_exam_offerings o
            JOIN college_subjects s ON s.id=o.subject_id
            JOIN college_curricula c ON c.id=s.curriculum_id
            JOIN school_profile p ON p.id=1 WHERE o.id=%s""",
        (offering_id,),
    )
    offering = cursor.fetchone()
    if not offering:
        raise HTTPException(404, "Exam offering not found.")
    offering["assessment_rules"] = json_object(offering["assessment_rules"])
    return offering


class RosterCandidate(AcademicInput):
    student_id: ShortCode
    enrolment_year: ShortCode
    enrolment_term: int = Field(gt=0)
    eligibility: Literal["eligible", "condoned", "not_required"]
    seat_number: str | None = Field(default=None, max_length=30)


class RosterTransfer(AcademicInput):
    version: int
    paper: dict
    candidates: list[RosterCandidate] = Field(max_length=10000)


def roster_paper(offering):
    if offering["exam_authority"] == "affiliated":
        raise HTTPException(409, "COE roster transfer requires an autonomous offering.")
    return {key: offering[key] for key in ("name", "academic_year", "attempt_type", "code", "semester",
                                           "department", "programme", "batch", "regulation")}


@router.get("/offerings/{offering_id}/coe-roster")
def export_coe_roster(offering_id: int):
    with workspace() as cursor:
        offering = _get_offering(cursor, offering_id)
        paper = roster_paper(offering)
        cursor.execute("""SELECT e.student_id,e.academic_year AS enrolment_year,e.semester AS enrolment_term,
                a.eligibility_at_registration AS eligibility,a.seat_number
            FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
            WHERE a.offering_id=%s ORDER BY e.student_id,e.academic_year,e.semester LIMIT 10001""", (offering_id,))
        candidates = cursor.fetchall()
        if len(candidates) > 10000:
            raise HTTPException(422, "This roster exceeds the transfer limit of 10,000 candidates.")
        return JSONResponse({"version": 1, "paper": paper, "candidates": candidates},
                            headers={"Cache-Control": "private, no-store"})


def import_coe_roster(offering_id, data, user):
    with workspace(write=True, coe=True) as cursor:
        offering = _get_offering(cursor, offering_id)
        if data.version != 1 or data.paper != roster_paper(offering):
            raise HTTPException(422, "This transfer file does not match the selected paper.")
        return import_roster_in_workspace(cursor, offering_id, data.candidates, user)


def import_roster_in_workspace(cursor, offering_id, candidates, user):
    cursor.execute("""SELECT e.id,e.student_id,e.academic_year,e.semester,a.id AS attempt_id,
            a.seat_number,a.eligibility_at_registration
        FROM college_exam_offerings o
        JOIN college_registrations r ON r.subject_id=o.subject_id
        JOIN college_enrolments e ON e.id=r.enrolment_id
        LEFT JOIN college_exam_attempts a ON a.offering_id=o.id AND a.enrolment_id=e.id
        WHERE o.id=%s""", (offering_id,))
    enrolments = {(row["student_id"], row["academic_year"], row["semester"]): row for row in cursor.fetchall()}
    seen = set()
    seats = {row["seat_number"].casefold(): row["id"] for row in enrolments.values() if row["seat_number"]}
    pending = []
    for candidate in candidates:
        key = (candidate.student_id, candidate.enrolment_year, candidate.enrolment_term)
        row = enrolments.get(key)
        if not row or key in seen:
            raise HTTPException(422, f"Missing or duplicate subject registration for {candidate.student_id}.")
        seen.add(key)
        if row["attempt_id"]:
            if (row["seat_number"], row["eligibility_at_registration"]) != (candidate.seat_number, candidate.eligibility):
                raise HTTPException(409, f"Existing exam registration differs for {candidate.student_id}.")
            continue
        if candidate.seat_number:
            seat = candidate.seat_number.casefold()
            if seat in seats:
                raise HTTPException(422, f"Duplicate seat number for {candidate.student_id}.")
            seats[seat] = row["id"]
        pending.append((offering_id, row["id"], candidate.eligibility, candidate.seat_number, user["username"]))
    if pending:
        cursor.executemany("""INSERT INTO college_exam_attempts
            (offering_id,enrolment_id,eligibility_at_registration,seat_number,registered_by)
            VALUES (%s,%s,%s,%s,%s)""", pending)
        from COERouter import audit

        audit(cursor, offering_id, user, "Roster imported", {"count": len(pending)})
    return {"imported": len(pending), "existing": len(seen) - len(pending)}


def _summarize(rows):
    result = {
        "registered": len(rows), "entered": 0, "published": 0, "passed": 0,
        "failed": 0, "absent": 0, "average_percent": None, "pass_rate": None,
        "grades": {}, "stages": {}, "published_sources": {},
    }
    scores = Decimal(0)
    graded = 0
    for row in rows:
        stage = row["stage"] or "not_entered"
        result["stages"][stage] = result["stages"].get(stage, 0) + 1
        if row["stage"]:
            result["entered"] += 1
        if not row["published_result"]:
            continue
        snapshot = json_object(row["published_result"])
        result["published"] += 1
        source = row.get("published_source")
        if source:
            result["published_sources"][source] = result["published_sources"].get(source, 0) + 1
        absent = snapshot.get("result_status") == "absent"
        result["absent" if absent else "passed" if snapshot["passed"] else "failed"] += 1
        grade = snapshot["grade"]
        result["grades"][grade] = result["grades"].get(grade, 0) + 1
        if not absent:
            scores += Decimal(snapshot["percent"])
            graded += 1
    if graded:
        result["average_percent"] = round(scores / graded, 2)
    if result["published"]:
        result["pass_rate"] = round(100 * result["passed"] / result["published"], 2)
    return result


@router.get("/offerings/{offering_id}")
def offering_workspace(
    offering_id: int,
    section: str = Query(default="", max_length=45),
    student: str = Query(default="", max_length=100),
    page: int = Query(default=1, ge=1, le=10000),
    user: dict = Depends(require_college_exam_access),
):
    with workspace(coe=user["role"] == "coe_scanner") as cursor:
        if user["role"] == "coe_scanner":
            cursor.execute("""SELECT 1 FROM coe_paper_duties WHERE offering_id=%s
                AND role='coe_scanner' AND user_id=%s""", (offering_id, user["id"]))
            if cursor.fetchone() is None:
                raise HTTPException(404, "Paper not found.")
        offering = _get_offering(cursor, offering_id)
        if user["role"] != "admin" and offering.get("exam_authority") == "affiliated":
            raise HTTPException(404, "Paper not found.")
        cursor.execute(
            """SELECT a.id AS attempt_id, e.student_id, st.Stud_Name AS student_name, st.Section AS section,
                    v.id AS version_id, v.status AS stage, v.revision, v.source, v.source_reference,
                    v.revision_reason, v.result_data, p.result_data AS published_result, p.source AS published_source
                FROM college_exam_attempts a
                JOIN college_enrolments e ON e.id=a.enrolment_id
                LEFT JOIN studfulldetails st
                    ON CAST(CONVERT(st.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
                LEFT JOIN college_exam_result_versions v ON v.id=(
                    SELECT x.id FROM college_exam_result_versions x
                    WHERE x.attempt_id=a.id ORDER BY x.revision DESC LIMIT 1
                )
                LEFT JOIN college_exam_result_versions p ON p.id=(
                    SELECT x.id FROM college_exam_result_versions x
                    WHERE x.attempt_id=a.id AND x.status='published' ORDER BY x.revision DESC LIMIT 1
                )
                WHERE a.offering_id=%s ORDER BY st.Section, e.student_id, a.id""",
            (offering_id,),
        )
        rows = cursor.fetchall()
    sections = sorted({row["section"] for row in rows if row["section"]})
    in_section = [row for row in rows if not section or row["section"] == section]
    search = student.strip().casefold()
    matches = [
        row for row in in_section
        if not search or search in f'{row["student_id"]} {row["student_name"] or ""}'.casefold()
    ]
    page_size = 50
    start = (page - 1) * page_size
    roster = matches[start:start + page_size]
    if user["role"] in ("coe", "coe_scanner"):
        return {
            "sections": sections, "total": len(matches), "page": page, "page_size": page_size,
            "rows": [{key: row[key] for key in ("student_id", "student_name", "section")} for row in roster],
        }
    for row in roster:
        row["result_data"] = json_object(row["result_data"])
        row["published_result"] = json_object(row["published_result"])
    return {
        "offering": offering, "sections": sections, "summary": _summarize(in_section),
        "section_summary": [
            {"section": label, **_summarize([row for row in in_section if row["section"] == label])}
            for label in sections if not section or label == section
        ],
        "rows": roster, "total": len(matches), "page": page, "page_size": page_size,
    }


class MarkRow(MarksEntry):
    attempt_id: int = Field(gt=0)


class MarksBatch(AcademicInput):
    rows: list[MarkRow] = Field(min_length=1, max_length=50)


@router.put("/offerings/{offering_id}/marks")
def save_offering_marks(
    offering_id: int,
    data: MarksBatch,
    user: dict = Depends(get_current_user),
):
    attempt_ids = [row.attempt_id for row in data.rows]
    if len(attempt_ids) != len(set(attempt_ids)):
        raise HTTPException(422, "The same student attempt was sent twice.")
    with workspace(write=True) as cursor:
        placeholders = ", ".join(["%s"] * len(attempt_ids))
        cursor.execute(
            f"SELECT id FROM college_exam_attempts WHERE offering_id=%s AND id IN ({placeholders})",
            (offering_id, *attempt_ids),
        )
        if {row["id"] for row in cursor.fetchall()} != set(attempt_ids):
            raise HTTPException(422, "An attempt does not belong to the selected exam.")
        for row in data.rows:
            try:
                save_result(cursor, row.attempt_id, row, user)
            except (HTTPException, ValidationError) as error:
                detail = error.detail if isinstance(error, HTTPException) else "Check the examination's assessment rules."
                raise HTTPException(422, f"Attempt {row.attempt_id}: {detail}") from error
    return {"saved": len(data.rows)}

class GridMarksBatch(AcademicInput):
    rows: list[MarkRow] = Field(min_length=1, max_length=250)


def _sitting_subjects(cursor, anchor):
    cursor.execute(
        """SELECT o.id AS offering_id, s.id AS subject_id, s.code, s.title, s.credits, o.assessment_rules
            FROM college_exam_offerings o
            JOIN college_subjects s ON s.id=o.subject_id
            WHERE s.curriculum_id=%s AND s.semester=%s AND o.academic_year=%s
                AND o.name=%s AND o.attempt_type=%s
                AND COALESCE(o.exam_authority,'affiliated')=COALESCE(%s,'affiliated')
            ORDER BY s.code, o.id""",
        (anchor["curriculum_id"], anchor["semester"], anchor["academic_year"], anchor["name"], anchor["attempt_type"],
         anchor.get("exam_authority")),
    )
    return [{**row, "assessment_rules": json_object(row["assessment_rules"])} for row in cursor.fetchall()]


GRID_ROSTER_SOURCE = """
    FROM college_exam_attempts a
    JOIN college_enrolments e ON e.id=a.enrolment_id
    LEFT JOIN studfulldetails st
        ON CAST(CONVERT(st.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
"""


@router.get("/offerings/{offering_id}/marks-grid")
def offering_marks_grid(
    offering_id: int,
    section: str = Query(default="", max_length=45),
    student: str = Query(default="", max_length=100),
    page: int = Query(default=1, ge=1, le=10000),
):
    """Return one row per student with marks for every offering in the same sitting."""
    page_size = 50
    with workspace() as cursor:
        anchor = _get_offering(cursor, offering_id)
        subjects = _sitting_subjects(cursor, anchor)
        ids = tuple(row["offering_id"] for row in subjects)
        if not ids:
            raise HTTPException(404, "No subjects found for this examination sitting.")
        placeholders = ", ".join(["%s"] * len(ids))
        scope = f"a.offering_id IN ({placeholders})"
        cursor.execute(
            f"SELECT DISTINCT st.Section AS section {GRID_ROSTER_SOURCE} WHERE {scope} "
            "AND st.Section IS NOT NULL AND st.Section<>'' ORDER BY st.Section",
            ids,
        )
        sections = [row["section"] for row in cursor.fetchall()]

        filters = [scope]
        params = list(ids)
        if section:
            filters.append("st.Section=%s")
            params.append(section)
        if student.strip():
            # LOCATE matches literal characters, including percent signs and underscores.
            filters.append("LOCATE(LOWER(%s), LOWER(CONCAT_WS(' ', e.student_id, CONVERT(st.Stud_Name USING utf8mb4))))>0")
            params.append(student.strip())
        where = " AND ".join(filters)
        cursor.execute(
            f"SELECT COUNT(DISTINCT CAST(e.student_id AS BINARY)) AS total {GRID_ROSTER_SOURCE} WHERE {where}",
            tuple(params),
        )
        total = cursor.fetchone()["total"]
        cursor.execute(
            f"""SELECT DISTINCT CAST(e.student_id AS BINARY) AS student_key, e.student_id,
                    st.Stud_Name AS student_name, st.Section AS section
                {GRID_ROSTER_SOURCE} WHERE {where}
                ORDER BY section, student_id, student_key LIMIT %s OFFSET %s""",
            (*params, page_size, (page - 1) * page_size),
        )
        roster = cursor.fetchall()
        by_student = {}
        for row in roster:
            key = row.pop("student_key")
            by_student[bytes(key) if not isinstance(key, str) else key.encode()] = row
            row["attempts"] = {}

        if by_student:
            student_ids = tuple(by_student)
            keys = ", ".join(["%s"] * len(student_ids))
            cursor.execute(
                f"""SELECT CAST(e.student_id AS BINARY) AS student_key, a.id AS attempt_id, a.offering_id,
                        v.id AS version_id, v.status AS stage, v.revision, v.source, v.source_reference,
                        v.revision_reason, v.result_data, p.result_data AS published_result
                    FROM college_exam_attempts a
                    JOIN college_enrolments e ON e.id=a.enrolment_id
                    LEFT JOIN college_exam_result_versions v ON v.id=(
                        SELECT x.id FROM college_exam_result_versions x
                        WHERE x.attempt_id=a.id ORDER BY x.revision DESC LIMIT 1
                    )
                    LEFT JOIN college_exam_result_versions p ON p.id=(
                        SELECT x.id FROM college_exam_result_versions x
                        WHERE x.attempt_id=a.id AND x.status='published' ORDER BY x.revision DESC LIMIT 1
                    )
                    WHERE {scope} AND CAST(e.student_id AS BINARY) IN ({keys})
                    ORDER BY e.academic_year DESC, a.id DESC""",
                (*ids, *student_ids),
            )
            for attempt in cursor.fetchall():
                key = attempt.pop("student_key")
                attempts = by_student[bytes(key) if not isinstance(key, str) else key.encode()]["attempts"]
                slot = str(attempt["offering_id"])
                if slot in attempts:
                    # A repeated historical enrolment can have another attempt for this subject.
                    attempts[slot].setdefault("alternate_attempt_ids", []).append(attempt["attempt_id"])
                    continue
                attempt["result_data"] = json_object(attempt["result_data"])
                attempt["published_result"] = json_object(attempt["published_result"])
                attempts[slot] = attempt
    return {"offering": anchor, "subjects": subjects, "sections": sections, "rows": roster,
            "total": total, "page": page, "page_size": page_size}


@router.put("/offerings/{offering_id}/marks-grid")
def save_grid_marks(
    offering_id: int,
    data: GridMarksBatch,
    user: dict = Depends(get_current_user),
):
    attempt_ids = [row.attempt_id for row in data.rows]
    if len(attempt_ids) != len(set(attempt_ids)):
        raise HTTPException(422, "The same student attempt was sent twice.")
    with workspace(write=True) as cursor:
        anchor = _get_offering(cursor, offering_id)
        subjects = _sitting_subjects(cursor, anchor)
        ids = tuple(row["offering_id"] for row in subjects)
        if not ids:
            raise HTTPException(404, "No subjects found for this examination sitting.")
        offering_placeholders = ", ".join(["%s"] * len(ids))
        attempt_placeholders = ", ".join(["%s"] * len(attempt_ids))
        cursor.execute(
            f"""SELECT id FROM college_exam_attempts
                WHERE offering_id IN ({offering_placeholders}) AND id IN ({attempt_placeholders})""",
            (*ids, *attempt_ids),
        )
        if {row["id"] for row in cursor.fetchall()} != set(attempt_ids):
            raise HTTPException(422, "An attempt does not belong to the selected examination sitting.")
        for row in data.rows:
            try:
                save_result(cursor, row.attempt_id, row, user)
            except (HTTPException, ValidationError) as error:
                detail = error.detail if isinstance(error, HTTPException) else "Check the examination's assessment rules."
                raise HTTPException(422, f"Attempt {row.attempt_id}: {detail}") from error
    return {"saved": len(data.rows)}
