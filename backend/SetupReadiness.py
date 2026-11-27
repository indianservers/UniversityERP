from __future__ import annotations

from typing import Any, Dict, List


def _clean(value: Any) -> str:
    return str(value or "").strip()


def get_student_setup_readiness(cursor) -> Dict[str, Any]:
    cursor.execute(
        """
        SELECT Course
        FROM primarydata_courses
        WHERE COALESCE(`Show`, 1) = 1 AND COALESCE(Course, '') <> ''
        ORDER BY Course
        """
    )
    courses = [_clean(row.get("Course")) for row in cursor.fetchall() if _clean(row.get("Course"))]

    cursor.execute(
        """
        SELECT Course, Section
        FROM primarydata_sections
        WHERE COALESCE(Course, '') <> '' AND COALESCE(Section, '') <> ''
        ORDER BY Course, Section
        """
    )
    sections_by_course: Dict[str, List[str]] = {}
    for row in cursor.fetchall():
        course = _clean(row.get("Course"))
        section = _clean(row.get("Section"))
        if not course or not section:
            continue
        sections_by_course.setdefault(course, [])
        if section not in sections_by_course[course]:
            sections_by_course[course].append(section)

    cursor.execute(
        """
        SELECT AcademicYears
        FROM academicyears
        WHERE COALESCE(AcademicYears, '') <> ''
        ORDER BY AcademicYears DESC
        """
    )
    academic_years = [_clean(row.get("AcademicYears")) for row in cursor.fetchall() if _clean(row.get("AcademicYears"))]

    cursor.execute("SELECT AcademicYear FROM academicyear LIMIT 1")
    current_row = cursor.fetchone()
    current_academic_year = _clean(current_row.get("AcademicYear") if current_row else "")

    missing: List[str] = []
    if not courses:
        missing.append("Add minimum 1 class in Administration > Courses & Sections.")

    classes_without_sections = [course for course in courses if not sections_by_course.get(course)]
    if classes_without_sections:
        missing.append(
            "Add minimum 1 section for every class. Missing section for: "
            + ", ".join(classes_without_sections)
            + "."
        )

    if not academic_years:
        missing.append("Add minimum 1 Academic Year in Administration > Academic Years.")

    if not current_academic_year:
        missing.append("Set the mandatory Current Academic Year in Administration > Academic Years.")
    elif academic_years and current_academic_year not in academic_years:
        missing.append(
            f"Current Academic Year '{current_academic_year}' must exist in the Academic Years list."
        )

    tasks = [
        {"id": "classes", "title": "Add your classes", "description": "Add at least one visible class.", "complete": bool(courses), "mandatory": True, "tab": "course-section"},
        {"id": "sections", "title": "Add sections for every class", "description": "Each class needs at least one section.", "complete": bool(courses) and not classes_without_sections, "mandatory": True, "tab": "course-section"},
        {"id": "years", "title": "Add an academic year", "description": "Create at least one academic year, for example 2026-27.", "complete": bool(academic_years), "mandatory": True, "tab": "semesters-tab"},
        {"id": "current_year", "title": "Set the Current Academic Year", "description": "Choose an existing year for attendance, fees, exams and reports.", "complete": bool(current_academic_year and current_academic_year in academic_years), "mandatory": True, "tab": "semesters-tab"},
    ]
    task_missing = {
        "classes": [] if courses else ["No classes or courses added yet. Add at least one class or course."],
        "sections": ([f"{course} → Sections are missing. Add at least one section." for course in classes_without_sections]
                     if courses else ["Add a class or course first, then add its sections."]),
        "years": [] if academic_years else ["No academic years added yet. Add an academic year."],
        "current_year": ([] if current_academic_year in academic_years and current_academic_year else
                         ([f"Current year '{current_academic_year}' is missing from Academic Years. Add it or select a listed year."]
                          if current_academic_year else
                          ["No current academic year selected. Choose one from Academic Years." if academic_years
                           else "Add an academic year first, then set it as the current year."])),
    }
    for task in tasks:
        task["missing"] = task_missing[task["id"]]

    for key, title, table, column, tab in [
        ("mother_tongue", "Add mother tongues", "primarydata_mothertongue", "MT", "languages"),
        ("medium", "Add teaching mediums", "primarydata_medium", "Medium", "languages"),
        ("nationality", "Add nationalities", "primarydata_nationality", "Nation", "demographics"),
    ]:
        cursor.execute(f"SELECT COUNT(*) AS total FROM `{table}` WHERE TRIM(COALESCE(`{column}`, '')) <> ''")
        count = int((cursor.fetchone() or {}).get("total", 0))
        tasks.append({"id": key, "title": title, "description": "Prepare student dropdown choices before admissions.", "complete": count > 0, "mandatory": False, "tab": tab, "missing": [] if count > 0 else [f"No {title.removeprefix('Add ')} configured. Add at least one option."]})

    return {
        "tasks": tasks,
        "ready": not missing,
        "can_add_students": not missing,
        "missing": missing,
        "courses": courses,
        "sections_by_course": sections_by_course,
        "classes_without_sections": classes_without_sections,
        "academic_years": academic_years,
        "current_academic_year": current_academic_year,
        "counts": {
            "classes": len(courses),
            "sections": sum(len(items) for items in sections_by_course.values()),
            "academic_years": len(academic_years),
        },
    }


def format_student_setup_block_message(readiness: Dict[str, Any]) -> str:
    missing = readiness.get("missing") or []
    if not missing:
        return ""
    return "Student entry is locked until setup is completed: " + " ".join(str(item) for item in missing)
