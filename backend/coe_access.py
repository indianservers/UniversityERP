"""Roles and exact legacy read endpoints used by the college COE workspace."""
import re
from typing import Literal

from fastapi import HTTPException

from institution_profiles import institution_profile

COERole = Literal["coe", "coe_scanner", "coe_evaluator", "coe_operator", "coe_reviewer", "coe_faculty_marks"]
DUTY_ROLES = ("coe_scanner", "coe_evaluator", "coe_operator", "coe_reviewer", "coe_faculty_marks")
COE_ROLES = ("coe", *DUTY_ROLES)


def coe_reference_read(request):
    return request.method == "GET" and (
        request.url.path == "/api/college-academics/exam-offerings" or coe_roster_read(request)
    )


def coe_roster_read(request):
    return request.method == "GET" and bool(
        re.fullmatch(r"/api/college-exam-workspace/offerings/[0-9]+", request.url.path)
    )


def coe_assessment_write(request):
    return request.method == "PUT" and bool(
        re.fullmatch(r"/api/college-academics/exam-offerings/[0-9]+/assessment", request.url.path)
    )


def require_college_profile(cursor):
    cursor.execute("SELECT institution_profile FROM school_profile WHERE id = 1")
    row = cursor.fetchone()
    profile = row["institution_profile"] if isinstance(row, dict) else row[0] if row else None
    if institution_profile(profile) == "school":
        raise HTTPException(403, "The COE workspace is available for colleges only.")


def coe_applications_access(request):
    path = request.url.path
    return (
        (request.method == "GET" and path == "/api/college-operations/exam-applications")
        or (request.method in {"GET", "PUT"} and path == "/api/college-operations/revaluation-policies")
        or (request.method == "POST" and bool(
            re.fullmatch(r"/api/college-operations/exam-applications/[0-9]+/review", path)
        ))
    )
