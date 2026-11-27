from collections import defaultdict
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
from AuthRouter import require_roles
from FacultyHRMRouter import get_current_academic_year, get_faculty_list, split_subject_text

router = APIRouter(prefix="/api/lesson-plan", tags=["Lesson Plan"])

PLAN_STATUSES = {"draft", "planned", "approved", "carried_forward", "cancelled"}
EXECUTION_STATUSES = {"pending", "in_progress", "completed", "partially_completed", "skipped", "cancelled"}
TEACHING_METHODS = [
    "Lecture",
    "Discussion",
    "Activity Based",
    "Demonstration",
    "Group Work",
    "Smart Class",
    "Lab Practice",
    "Project Based",
    "Revision",
]
DELIVERY_MODES = ["Offline", "Online", "Hybrid", "Lab", "Field Work"]


class LessonPlanPayload(BaseModel):
    faculty_id: str = Field(..., min_length=1, max_length=45)
    lesson_date: str = Field(..., min_length=1, max_length=20)
    course: str = Field(..., min_length=1, max_length=45)
    section: str = Field(..., min_length=1, max_length=45)
    subject_name: str = Field(..., min_length=1, max_length=100)
    topic: str = Field(..., min_length=1, max_length=200)
    chapter_name: Optional[str] = Field(default=None, max_length=160)
    period_no: Optional[int] = Field(default=None, ge=1, le=20)
    planned_start_time: Optional[str] = Field(default=None, max_length=15)
    planned_end_time: Optional[str] = Field(default=None, max_length=15)
    plan_status: str = Field(default="planned", max_length=30)
    teaching_method: Optional[str] = Field(default=None, max_length=80)
    delivery_mode: Optional[str] = Field(default="Offline", max_length=45)
    learning_objective: Optional[str] = Field(default=None, max_length=1000)
    planned_activity: Optional[str] = Field(default=None, max_length=2000)
    teaching_aids: Optional[str] = Field(default=None, max_length=500)
    assessment_mode: Optional[str] = Field(default=None, max_length=250)
    homework: Optional[str] = None
    remarks: Optional[str] = None
    next_action: Optional[str] = Field(default=None, max_length=500)


class LessonExecutionPayload(BaseModel):
    execution_status: str = Field(..., min_length=1, max_length=30)
    progress_note: Optional[str] = Field(default=None, max_length=1000)
    coverage_percent: Optional[float] = Field(default=None, ge=0, le=100)
    homework: Optional[str] = None
    remarks: Optional[str] = None
    next_action: Optional[str] = Field(default=None, max_length=500)


def normalize_choice(value: str, allowed_values: set[str], field_name: str) -> str:
    normalized = (value or "").strip().lower().replace(" ", "_")
    if normalized not in allowed_values:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid {field_name}. Allowed values: {', '.join(sorted(allowed_values))}",
        )
    return normalized


def ensure_lesson_plan_tables(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS lesson_plan_master (
                id INT NOT NULL AUTO_INCREMENT,
                FacultyID VARCHAR(45) NOT NULL,
                FacultyName VARCHAR(140) NULL,
                AcademicYear VARCHAR(45) NULL,
                LessonDate VARCHAR(20) NOT NULL,
                Course VARCHAR(45) NOT NULL,
                Section VARCHAR(45) NOT NULL,
                SubjectName VARCHAR(100) NOT NULL,
                ChapterName VARCHAR(160) NULL,
                Topic VARCHAR(200) NOT NULL,
                PeriodNo INT NULL,
                PlannedStartTime VARCHAR(15) NULL,
                PlannedEndTime VARCHAR(15) NULL,
                ActualStartTime DATETIME NULL,
                ActualEndTime DATETIME NULL,
                PlanStatus VARCHAR(30) NOT NULL DEFAULT 'planned',
                ExecutionStatus VARCHAR(30) NOT NULL DEFAULT 'pending',
                TeachingMethod VARCHAR(80) NULL,
                DeliveryMode VARCHAR(45) NULL,
                LearningObjective TEXT NULL,
                PlannedActivity TEXT NULL,
                TeachingAids VARCHAR(500) NULL,
                AssessmentMode VARCHAR(250) NULL,
                Homework TEXT NULL,
                CoveragePercent DOUBLE NOT NULL DEFAULT 0,
                Remarks TEXT NULL,
                NextAction VARCHAR(500) NULL,
                LastExecutionNote TEXT NULL,
                CreatedBy VARCHAR(60) NULL,
                UpdatedBy VARCHAR(60) NULL,
                CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lesson_plan_faculty_date (FacultyID, LessonDate),
                KEY idx_lesson_plan_class_date (Course, Section, LessonDate),
                KEY idx_lesson_plan_exec (ExecutionStatus),
                KEY idx_lesson_plan_subject (SubjectName)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS lesson_plan_execution_log (
                id INT NOT NULL AUTO_INCREMENT,
                LessonPlanID INT NOT NULL,
                ExecutionStatus VARCHAR(30) NOT NULL,
                CoveragePercent DOUBLE NULL,
                ProgressNote TEXT NULL,
                HomeworkSnapshot TEXT NULL,
                RemarksSnapshot TEXT NULL,
                NextActionSnapshot VARCHAR(500) NULL,
                UpdatedBy VARCHAR(60) NULL,
                LoggedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_lesson_plan_execution_log_plan (LessonPlanID),
                KEY idx_lesson_plan_execution_log_status (ExecutionStatus),
                CONSTRAINT fk_lesson_plan_execution_log_plan
                    FOREIGN KEY (LessonPlanID) REFERENCES lesson_plan_master(id)
                    ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """
        )

        database._ensure_columns(cursor, "lesson_plan_master", {
            "ChapterName": "ChapterName VARCHAR(160) NULL AFTER SubjectName",
            "TeachingMethod": "TeachingMethod VARCHAR(80) NULL AFTER ExecutionStatus",
            "DeliveryMode": "DeliveryMode VARCHAR(45) NULL AFTER TeachingMethod",
            "TeachingAids": "TeachingAids VARCHAR(500) NULL AFTER PlannedActivity",
            "AssessmentMode": "AssessmentMode VARCHAR(250) NULL AFTER TeachingAids",
            "CoveragePercent": "CoveragePercent DOUBLE NOT NULL DEFAULT 0 AFTER Homework",
            "NextAction": "NextAction VARCHAR(500) NULL AFTER Remarks",
            "LastExecutionNote": "LastExecutionNote TEXT NULL AFTER NextAction",
            "ActualStartTime": "ActualStartTime DATETIME NULL AFTER PlannedEndTime",
            "ActualEndTime": "ActualEndTime DATETIME NULL AFTER ActualStartTime",
        })
        database._ensure_columns(cursor, "lesson_plan_execution_log", {
            "HomeworkSnapshot": "HomeworkSnapshot TEXT NULL AFTER ProgressNote",
            "RemarksSnapshot": "RemarksSnapshot TEXT NULL AFTER HomeworkSnapshot",
            "NextActionSnapshot": "NextActionSnapshot VARCHAR(500) NULL AFTER RemarksSnapshot",
        })

        conn.commit()
    finally:
        cursor.close()


def get_sections_map(cursor) -> dict[str, list[str]]:
    cursor.execute("SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section")
    sections_map: dict[str, list[str]] = {}
    for row in cursor.fetchall():
        course = row.get("Course")
        section = row.get("Section")
        if not course or not section:
            continue
        sections_map.setdefault(course, [])
        if section not in sections_map[course]:
            sections_map[course].append(section)
    return sections_map


def build_faculty_reference(cursor) -> tuple[list[dict], dict[str, list[str]], dict[str, list[dict]]]:
    faculty_rows = [row for row in get_faculty_list(cursor) if row.get("Active")]
    subjects_by_faculty: dict[str, set[str]] = defaultdict(set)
    assignments_by_faculty: dict[str, list[dict]] = defaultdict(list)
    assignment_seen: set[tuple[str, str, str]] = set()

    try:
        cursor.execute(
            """
            SELECT FacultyID, SubjectSpecialization, PrimarySubject, SecondarySubject
            FROM faculty_profile_extended
            """
        )
        for row in cursor.fetchall():
            faculty_id = row.get("FacultyID")
            if not faculty_id:
                continue
            for key in ("PrimarySubject", "SecondarySubject", "SubjectSpecialization"):
                for subject in split_subject_text(row.get(key)):
                    subjects_by_faculty[faculty_id].add(subject)
    except Exception:
        pass

    try:
        cursor.execute(
            """
            SELECT DISTINCT FacultyID, Course, Section, SubjectTitle
            FROM faculty_performance
            WHERE FacultyID IS NOT NULL AND FacultyID <> ''
            ORDER BY FacultyID, Course, Section, SubjectTitle
            """
        )
        for row in cursor.fetchall():
            faculty_id = row.get("FacultyID")
            if not faculty_id:
                continue
            subject_name = str(row.get("SubjectTitle") or "").strip()
            if subject_name:
                subjects_by_faculty[faculty_id].add(subject_name)
            course = str(row.get("Course") or "").strip()
            section = str(row.get("Section") or "").strip()
            if course and section and (faculty_id, course, section) not in assignment_seen:
                assignments_by_faculty[faculty_id].append({"course": course, "section": section, "source": "faculty_performance"})
                assignment_seen.add((faculty_id, course, section))
    except Exception:
        pass

    try:
        cursor.execute(
            """
            SELECT Faculty_ID, Course, Section
            FROM courseheads
            WHERE Faculty_ID IS NOT NULL AND Faculty_ID <> ''
            ORDER BY Faculty_ID, Course, Section
            """
        )
        for row in cursor.fetchall():
            faculty_id = row.get("Faculty_ID")
            course = str(row.get("Course") or "").strip()
            section = str(row.get("Section") or "").strip()
            if not faculty_id or not course or not section:
                continue
            if (faculty_id, course, section) in assignment_seen:
                continue
            assignments_by_faculty[faculty_id].append({"course": course, "section": section, "source": "class_teacher"})
            assignment_seen.add((faculty_id, course, section))
    except Exception:
        pass

    enriched_faculty = []
    for row in faculty_rows:
        faculty_id = row.get("Facultyid")
        enriched_faculty.append(
            {
                "faculty_id": faculty_id,
                "faculty_name": row.get("FullName") or row.get("Faculty_Name") or faculty_id,
                "designation": row.get("Designation"),
                "department": row.get("department"),
                "email": row.get("email"),
                "mobile_no": row.get("MobileNo"),
                "subjects": sorted(subjects_by_faculty.get(faculty_id, set())),
                "class_roles": assignments_by_faculty.get(faculty_id, []),
            }
        )

    return (
        enriched_faculty,
        {faculty_id: sorted(subjects) for faculty_id, subjects in subjects_by_faculty.items()},
        dict(assignments_by_faculty),
    )


def get_faculty_name(cursor, faculty_id: str) -> str:
    cursor.execute(
        """
        SELECT Faculty_Name, Last_Name
        FROM faculty
        WHERE Facultyid = %s
        LIMIT 1
        """,
        (faculty_id,),
    )
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Faculty not found.")
    return " ".join([part for part in [row.get("Faculty_Name"), row.get("Last_Name")] if part]).strip() or faculty_id


def build_plan_summary(rows: list[dict], today: str) -> dict[str, int]:
    return {
        "total": len(rows),
        "today": sum(1 for row in rows if (row.get("LessonDate") or "") == today),
        "pending": sum(1 for row in rows if (row.get("ExecutionStatus") or "pending") == "pending"),
        "in_progress": sum(1 for row in rows if (row.get("ExecutionStatus") or "") == "in_progress"),
        "completed": sum(1 for row in rows if (row.get("ExecutionStatus") or "") == "completed"),
        "partially_completed": sum(1 for row in rows if (row.get("ExecutionStatus") or "") == "partially_completed"),
        "overdue": sum(
            1
            for row in rows
            if (row.get("LessonDate") or "") < today
            and (row.get("ExecutionStatus") or "pending") not in {"completed", "skipped", "cancelled"}
        ),
    }


def serialize_plan(row: dict, logs: list[dict]) -> dict:
    return {
        "id": row.get("id"),
        "faculty_id": row.get("FacultyID"),
        "faculty_name": row.get("FacultyName"),
        "academic_year": row.get("AcademicYear"),
        "lesson_date": row.get("LessonDate"),
        "course": row.get("Course"),
        "section": row.get("Section"),
        "subject_name": row.get("SubjectName"),
        "chapter_name": row.get("ChapterName"),
        "topic": row.get("Topic"),
        "period_no": row.get("PeriodNo"),
        "planned_start_time": row.get("PlannedStartTime"),
        "planned_end_time": row.get("PlannedEndTime"),
        "actual_start_time": row.get("ActualStartTime").isoformat(sep=" ", timespec="seconds") if row.get("ActualStartTime") else None,
        "actual_end_time": row.get("ActualEndTime").isoformat(sep=" ", timespec="seconds") if row.get("ActualEndTime") else None,
        "plan_status": row.get("PlanStatus"),
        "execution_status": row.get("ExecutionStatus"),
        "teaching_method": row.get("TeachingMethod"),
        "delivery_mode": row.get("DeliveryMode"),
        "learning_objective": row.get("LearningObjective"),
        "planned_activity": row.get("PlannedActivity"),
        "teaching_aids": row.get("TeachingAids"),
        "assessment_mode": row.get("AssessmentMode"),
        "homework": row.get("Homework"),
        "coverage_percent": float(row.get("CoveragePercent") or 0),
        "remarks": row.get("Remarks"),
        "next_action": row.get("NextAction"),
        "last_execution_note": row.get("LastExecutionNote"),
        "created_by": row.get("CreatedBy"),
        "updated_by": row.get("UpdatedBy"),
        "created_at": row.get("CreatedAt").isoformat(sep=" ", timespec="seconds") if row.get("CreatedAt") else None,
        "updated_at": row.get("UpdatedAt").isoformat(sep=" ", timespec="seconds") if row.get("UpdatedAt") else None,
        "logs": logs,
    }


@router.get("/meta")
def get_lesson_plan_meta(user: dict = Depends(require_roles("admin", "faculty"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_lesson_plan_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        courses = [row["Course"] for row in cursor.fetchall() if row.get("Course")]
        sections_map = get_sections_map(cursor)
        faculty_rows, subjects_by_faculty, assignments_by_faculty = build_faculty_reference(cursor)
        academic_year = get_current_academic_year(cursor)
        timetable_reference = []
        try:
            cursor.execute(
                """
                SELECT
                    s.class_client_id,
                    c.class_name,
                    c.section_name,
                    s.day_label,
                    s.period_index,
                    s.subject_name,
                    s.teacher_id,
                    s.teacher_name,
                    s.room_name
                FROM timetable2_saved_slots s
                LEFT JOIN timetable2_classes c ON c.client_id = s.class_client_id
                ORDER BY c.class_name, c.section_name, s.day_label, s.period_index
                LIMIT 300
                """
            )
            timetable_reference = [
                {
                    "class_client_id": row.get("class_client_id"),
                    "course": row.get("class_name"),
                    "section": row.get("section_name"),
                    "day": row.get("day_label"),
                    "period": int(row.get("period_index") or 0) + 1,
                    "subject_name": row.get("subject_name"),
                    "teacher_id": row.get("teacher_id"),
                    "teacher_name": row.get("teacher_name"),
                    "room_name": row.get("room_name"),
                }
                for row in cursor.fetchall()
            ]
        except Exception:
            timetable_reference = []
        return {
            "status": "success",
            "user": {"username": user.get("username"), "role": user.get("role")},
            "today": date.today().isoformat(),
            "academic_year": academic_year,
            "courses": courses,
            "sections_by_course": sections_map,
            "faculty": faculty_rows,
            "subjects_by_faculty": subjects_by_faculty,
            "assignments_by_faculty": assignments_by_faculty,
            "plan_statuses": sorted(PLAN_STATUSES),
            "execution_statuses": sorted(EXECUTION_STATUSES),
            "teaching_methods": TEACHING_METHODS,
            "delivery_modes": DELIVERY_MODES,
            "timetable_reference": timetable_reference,
        }
    finally:
        conn.close()


@router.get("/plans")
def get_lesson_plans(
    faculty_id: Optional[str] = Query(default=None),
    course: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    lesson_date: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    execution_status: Optional[str] = Query(default=None),
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_lesson_plan_tables(conn)
        cursor = conn.cursor(dictionary=True)
        where = []
        params: list = []

        if faculty_id:
            where.append("FacultyID = %s")
            params.append(faculty_id.strip())
        if course:
            where.append("Course = %s")
            params.append(course.strip())
        if section:
            where.append("Section = %s")
            params.append(section.strip())
        if lesson_date:
            where.append("LessonDate = %s")
            params.append(lesson_date.strip())
        if date_from:
            where.append("LessonDate >= %s")
            params.append(date_from.strip())
        if date_to:
            where.append("LessonDate <= %s")
            params.append(date_to.strip())
        if execution_status:
            where.append("ExecutionStatus = %s")
            params.append(normalize_choice(execution_status, EXECUTION_STATUSES, "execution status"))

        where_sql = f"WHERE {' AND '.join(where)}" if where else ""
        cursor.execute(
            f"""
            SELECT *
            FROM lesson_plan_master
            {where_sql}
            ORDER BY LessonDate DESC, Course, Section, PeriodNo, id DESC
            """,
            tuple(params),
        )
        rows = cursor.fetchall()
        logs_by_plan: dict[int, list[dict]] = defaultdict(list)

        plan_ids = [row.get("id") for row in rows if row.get("id")]
        if plan_ids:
            placeholders = ", ".join(["%s"] * len(plan_ids))
            cursor.execute(
                f"""
                SELECT id, LessonPlanID, ExecutionStatus, CoveragePercent, ProgressNote,
                       HomeworkSnapshot, RemarksSnapshot, NextActionSnapshot, UpdatedBy, LoggedAt
                FROM lesson_plan_execution_log
                WHERE LessonPlanID IN ({placeholders})
                ORDER BY LoggedAt DESC, id DESC
                """,
                tuple(plan_ids),
            )
            for log in cursor.fetchall():
                logs_by_plan[log.get("LessonPlanID")].append(
                    {
                        "id": log.get("id"),
                        "execution_status": log.get("ExecutionStatus"),
                        "coverage_percent": float(log.get("CoveragePercent") or 0),
                        "progress_note": log.get("ProgressNote"),
                        "homework_snapshot": log.get("HomeworkSnapshot"),
                        "remarks_snapshot": log.get("RemarksSnapshot"),
                        "next_action_snapshot": log.get("NextActionSnapshot"),
                        "updated_by": log.get("UpdatedBy"),
                        "logged_at": log.get("LoggedAt").isoformat(sep=" ", timespec="seconds") if log.get("LoggedAt") else None,
                    }
                )

        today = date.today().isoformat()
        plans = [serialize_plan(row, logs_by_plan.get(row.get("id"), [])) for row in rows]
        return {
            "status": "success",
            "summary": build_plan_summary(rows, today),
            "plans": plans,
            "server_time": datetime.now().isoformat(timespec="seconds"),
            "today": today,
        }
    finally:
        conn.close()


@router.post("/plans")
def create_lesson_plan(
    payload: LessonPlanPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    normalized_plan_status = normalize_choice(payload.plan_status, PLAN_STATUSES, "plan status")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_lesson_plan_tables(conn)
        cursor = conn.cursor(dictionary=True)
        faculty_name = get_faculty_name(cursor, payload.faculty_id.strip())
        academic_year = get_current_academic_year(cursor)
        cursor.execute(
            """
            INSERT INTO lesson_plan_master (
                FacultyID, FacultyName, AcademicYear, LessonDate, Course, Section, SubjectName, ChapterName, Topic,
                PeriodNo, PlannedStartTime, PlannedEndTime, PlanStatus, ExecutionStatus, TeachingMethod, DeliveryMode,
                LearningObjective, PlannedActivity, TeachingAids, AssessmentMode, Homework, CoveragePercent, Remarks,
                NextAction, CreatedBy, UpdatedBy
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s, 'pending', %s, %s,
                %s, %s, %s, %s, %s, 0, %s,
                %s, %s, %s
            )
            """,
            (
                payload.faculty_id.strip(),
                faculty_name,
                academic_year,
                payload.lesson_date.strip(),
                payload.course.strip(),
                payload.section.strip(),
                payload.subject_name.strip(),
                (payload.chapter_name or "").strip() or None,
                payload.topic.strip(),
                payload.period_no,
                (payload.planned_start_time or "").strip() or None,
                (payload.planned_end_time or "").strip() or None,
                normalized_plan_status,
                (payload.teaching_method or "").strip() or None,
                (payload.delivery_mode or "").strip() or None,
                payload.learning_objective,
                payload.planned_activity,
                (payload.teaching_aids or "").strip() or None,
                (payload.assessment_mode or "").strip() or None,
                payload.homework,
                payload.remarks,
                (payload.next_action or "").strip() or None,
                user.get("username", ""),
                user.get("username", ""),
            ),
        )
        lesson_plan_id = cursor.lastrowid
        conn.commit()
        return {"status": "success", "message": "Lesson plan created.", "lesson_plan_id": lesson_plan_id}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.put("/plans/{lesson_plan_id}")
def update_lesson_plan(
    lesson_plan_id: int,
    payload: LessonPlanPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    normalized_plan_status = normalize_choice(payload.plan_status, PLAN_STATUSES, "plan status")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_lesson_plan_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM lesson_plan_master WHERE id = %s LIMIT 1", (lesson_plan_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Lesson plan not found.")

        faculty_name = get_faculty_name(cursor, payload.faculty_id.strip())
        cursor.execute(
            """
            UPDATE lesson_plan_master
            SET FacultyID = %s,
                FacultyName = %s,
                LessonDate = %s,
                Course = %s,
                Section = %s,
                SubjectName = %s,
                ChapterName = %s,
                Topic = %s,
                PeriodNo = %s,
                PlannedStartTime = %s,
                PlannedEndTime = %s,
                PlanStatus = %s,
                TeachingMethod = %s,
                DeliveryMode = %s,
                LearningObjective = %s,
                PlannedActivity = %s,
                TeachingAids = %s,
                AssessmentMode = %s,
                Homework = %s,
                Remarks = %s,
                NextAction = %s,
                UpdatedBy = %s
            WHERE id = %s
            """,
            (
                payload.faculty_id.strip(),
                faculty_name,
                payload.lesson_date.strip(),
                payload.course.strip(),
                payload.section.strip(),
                payload.subject_name.strip(),
                (payload.chapter_name or "").strip() or None,
                payload.topic.strip(),
                payload.period_no,
                (payload.planned_start_time or "").strip() or None,
                (payload.planned_end_time or "").strip() or None,
                normalized_plan_status,
                (payload.teaching_method or "").strip() or None,
                (payload.delivery_mode or "").strip() or None,
                payload.learning_objective,
                payload.planned_activity,
                (payload.teaching_aids or "").strip() or None,
                (payload.assessment_mode or "").strip() or None,
                payload.homework,
                payload.remarks,
                (payload.next_action or "").strip() or None,
                user.get("username", ""),
                lesson_plan_id,
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Lesson plan updated.", "lesson_plan_id": lesson_plan_id}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.post("/plans/{lesson_plan_id}/execution")
def update_lesson_execution(
    lesson_plan_id: int,
    payload: LessonExecutionPayload,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    normalized_execution_status = normalize_choice(payload.execution_status, EXECUTION_STATUSES, "execution status")
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_lesson_plan_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM lesson_plan_master WHERE id = %s LIMIT 1", (lesson_plan_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Lesson plan not found.")

        started_at = existing.get("ActualStartTime")
        ended_at = existing.get("ActualEndTime")
        now = datetime.now()
        if normalized_execution_status == "in_progress" and not started_at:
            started_at = now
        if normalized_execution_status in {"completed", "partially_completed", "skipped", "cancelled"}:
            if not started_at and normalized_execution_status in {"completed", "partially_completed"}:
                started_at = now
            ended_at = now

        coverage_percent = payload.coverage_percent
        if coverage_percent is None:
            coverage_percent = float(existing.get("CoveragePercent") or 0)
            if normalized_execution_status == "completed":
                coverage_percent = 100.0

        updated_homework = payload.homework if payload.homework is not None else existing.get("Homework")
        updated_remarks = payload.remarks if payload.remarks is not None else existing.get("Remarks")
        updated_next_action = payload.next_action if payload.next_action is not None else existing.get("NextAction")

        cursor.execute(
            """
            UPDATE lesson_plan_master
            SET ExecutionStatus = %s,
                CoveragePercent = %s,
                Homework = %s,
                Remarks = %s,
                NextAction = %s,
                LastExecutionNote = %s,
                ActualStartTime = %s,
                ActualEndTime = %s,
                UpdatedBy = %s
            WHERE id = %s
            """,
            (
                normalized_execution_status,
                coverage_percent,
                updated_homework,
                updated_remarks,
                updated_next_action,
                payload.progress_note,
                started_at,
                ended_at,
                user.get("username", ""),
                lesson_plan_id,
            ),
        )
        cursor.execute(
            """
            INSERT INTO lesson_plan_execution_log (
                LessonPlanID, ExecutionStatus, CoveragePercent, ProgressNote, HomeworkSnapshot,
                RemarksSnapshot, NextActionSnapshot, UpdatedBy
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                lesson_plan_id,
                normalized_execution_status,
                coverage_percent,
                payload.progress_note,
                updated_homework,
                updated_remarks,
                updated_next_action,
                user.get("username", ""),
            ),
        )
        conn.commit()
        return {"status": "success", "message": "Lesson execution updated.", "lesson_plan_id": lesson_plan_id}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()


@router.delete("/plans/{lesson_plan_id}")
def delete_lesson_plan(
    lesson_plan_id: int,
    user: dict = Depends(require_roles("admin", "faculty")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    try:
        ensure_lesson_plan_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM lesson_plan_master WHERE id = %s LIMIT 1", (lesson_plan_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Lesson plan not found.")
        cursor.execute("DELETE FROM lesson_plan_master WHERE id = %s", (lesson_plan_id,))
        conn.commit()
        return {"status": "success", "message": "Lesson plan deleted."}
    except Exception as exc:
        conn.rollback()
        if isinstance(exc, HTTPException):
            raise exc
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        conn.close()
