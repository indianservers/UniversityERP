from datetime import date

from fastapi import HTTPException
from mysql.connector import errorcode
from mysql.connector.errors import ProgrammingError

from CollegeAcademicsRouter import json_object
from institution_profiles import institution_profile

CAMPAIGNS = {"college_daily_absence", "college_subject_attendance", "college_marks"}


def college_mode(cursor):
    try:
        cursor.execute("SELECT institution_profile FROM school_profile WHERE id = 1")
    except ProgrammingError as exc:
        if exc.errno == errorcode.ER_BAD_FIELD_ERROR:
            # Older school databases predate institution profiles.
            return False
        raise
    profile = cursor.fetchone()
    return bool(profile and institution_profile(profile["institution_profile"]) != "school")


def campaign_rows(cursor, campaign, year, on_date=None, exam="", course="", section="", student_ids=(), from_date=None, enrolment_id=None):
    if campaign not in CAMPAIGNS or not year:
        raise HTTPException(422, "Select a college campaign and academic year.")
    if not college_mode(cursor):
        raise HTTPException(403, "Select a college profile in Institute Setup.")
    filters = ["e.academic_year=%s", "COALESCE(p.Deactive,0)=0"]
    parameters = [year]
    for value, column in ((course, "p.Course"), (section, "p.Section")):
        if value:
            filters.append(f"{column}=%s")
            parameters.append(value)
    if enrolment_id is not None:
        filters.append("e.id=%s")
        parameters.append(enrolment_id)
    if student_ids:
        placeholders = ", ".join(["%s"] * len(student_ids))
        filters.append(f"e.student_id IN ({placeholders})")
        parameters.extend(student_ids)

    student = "p.Stud_ID, p.Stud_Name, p.Course, p.Section"
    roster = """FROM college_enrolments e
        JOIN studfulldetails p ON CAST(CONVERT(p.Stud_ID USING utf8mb4) AS BINARY) = CAST(e.student_id AS BINARY)"""
    if campaign == "college_marks":
        filters.extend(["o.academic_year=%s", "o.name=%s"])
        parameters.extend([year, exam])
        if not exam or len(exam) > 100:
            raise HTTPException(422, "Enter a published exam name.")
        cursor.execute(f"""SELECT {student},
            s.code, s.title, o.name AS Exam, v.result_data
            {roster}
            JOIN college_exam_attempts a ON a.enrolment_id=e.id
            JOIN college_exam_offerings o ON o.id=a.offering_id
            JOIN college_subjects s ON s.id=o.subject_id
            JOIN college_exam_result_versions v ON v.id=(
                SELECT x.id FROM college_exam_result_versions x
                WHERE x.attempt_id=a.id AND x.status='published' ORDER BY x.revision DESC LIMIT 1
            )
            WHERE {" AND ".join(filters)} ORDER BY p.Stud_ID, s.code, a.id""", tuple(parameters))
    else:
        if not on_date or on_date > date.today():
            raise HTTPException(422, "Select a valid attendance date.")
        filters.extend(["t.academic_year=e.academic_year", "t.status='held'"])
        comparison = "=" if campaign == "college_daily_absence" else "<="
        filters.append(f"t.session_date {comparison} %s")
        parameters.append(on_date)
        if from_date is not None:
            if campaign != "college_subject_attendance" or from_date > on_date:
                raise HTTPException(422, "Select a valid attendance summary date range.")
            filters.append("t.session_date >= %s")
            parameters.append(from_date)
        cursor.execute(f"""SELECT {student}, s.code, s.title, t.period, a.status
            {roster}
            JOIN college_session_attendance a ON a.enrolment_id=e.id
            JOIN college_teaching_sessions t ON t.id=a.session_id
            JOIN college_subjects s ON s.id=t.subject_id
            WHERE {" AND ".join(filters)} ORDER BY p.Stud_ID, t.session_date, t.period, s.code""", tuple(parameters))

    grouped = {}
    for row in cursor.fetchall():
        grouped.setdefault(str(row["Stud_ID"]), []).append(row)
    result = {}
    for student_id, records in grouped.items():
        if campaign == "college_daily_absence":
            missed = [f'{row["title"]} (period {row["period"]})' for row in records if row["status"] == "absent"]
            if not missed:
                continue
            summary = f'Missed {len(missed)} of {len(records)} recorded periods: ' + ", ".join(missed)
        elif campaign == "college_subject_attendance":
            subjects = {}
            for row in records:
                present, held = subjects.get((row["code"], row["title"]), (0, 0))
                subjects[row["code"], row["title"]] = (present + (row["status"] == "present"), held + 1)
            summary = "\n".join(f"{title} ({code}): {present}/{held} ({present / held:.1%})"
                                for (code, title), (present, held) in subjects.items())
        else:
            lines = []
            for row in records:
                outcome = json_object(row["result_data"])
                marks = outcome.get("marks") or {}
                components = outcome.get("rules", {}).get("components", [])
                scores = ", ".join(f"{item['code']} {marks[item['code']]}/{item['maximum']}"
                                   for item in components if item["code"] in marks)
                detail = "Absent" if outcome.get("result_status") == "absent" else ", ".join(
                    value for value in (scores, f"{outcome['percent']}%" if "percent" in outcome else "",
                                        f"Grade {outcome['grade']}" if outcome.get("grade") else "") if value)
                lines.append(f'{row["title"]} ({row["code"]}): {detail}')
            summary = "\n".join(lines)
        result[student_id] = {key: records[0][key] for key in ("Stud_ID", "Stud_Name", "Course", "Section")}
        result[student_id].update(Exam=exam, On_Date=on_date, college_summary=summary)
    return result
