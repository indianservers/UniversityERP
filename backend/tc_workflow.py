"""Pure TC validation and audit helpers, shared by individual and bulk issuance."""
from datetime import date, datetime
import json


def iso_date(value):
    if isinstance(value, (date, datetime)):
        return value.strftime("%Y-%m-%d")
    value = str(value or "").strip()
    if not value:
        return ""
    try:
        parsed = date.fromisoformat(value[:10])
        return parsed.isoformat()
    except ValueError:
        return None


def validate_certificate(payload, student):
    data = payload.model_dump() if hasattr(payload, "model_dump") else payload
    errors = {}
    if data.get("status") not in {"draft", "issued"}:
        errors["status"] = "Use Cancel TC to cancel an issued certificate."
    if data.get("status") == "issued":
        for key, label in [("academic_year", "Academic year"), ("class_left", "Class left"),
                           ("date_of_leaving", "Date of leaving"), ("tc_application_date", "Application date"),
                           ("issue_date", "Issue date"), ("reason_for_leaving", "Reason for leaving"), ("conduct", "Conduct")]:
            if not str(data.get(key) or "").strip():
                errors[key] = f"{label} is required before issuance."
        for key, label in [("Stud_Name", "Student name"), ("AdmnNo", "Admission number"), ("Course", "Class"), ("DOB", "Date of birth"), ("Doj", "Admission date")]:
            if not str(student.get(key) or "").strip():
                errors["stud_id"] = f"Student record is missing {label.lower()}. Update the student record first."
    dates = {"dob": student.get("DOB"), "date_admission": data.get("date_admission") or student.get("Doj"),
             "date_of_leaving": data.get("date_of_leaving"), "tc_application_date": data.get("tc_application_date"), "issue_date": data.get("issue_date")}
    normalized = {}
    for key, raw in dates.items():
        normalized[key] = iso_date(raw)
        if raw and normalized[key] is None:
            errors[key] = "Enter a valid date in YYYY-MM-DD format."
    for earlier, later, message in [
        ("dob", "date_admission", "Admission date cannot be before date of birth."),
        ("date_admission", "date_of_leaving", "Leaving date cannot be before admission."),
        ("date_of_leaving", "issue_date", "Issue date cannot be before leaving date."),
        ("tc_application_date", "issue_date", "Issue date cannot be before application date.")]:
        if normalized.get(earlier) and normalized.get(later) and normalized[earlier] > normalized[later]:
            errors[later] = message
    if data.get("is_duplicate") and not str(data.get("duplicate_reason") or "").strip():
        errors["duplicate_reason"] = "A reason is required for every duplicate certificate."
    return errors


def changed_fields(before, after):
    ignored = {"updated_at", "verification_token", "print_count", "last_printed_at", "issued_at"}
    clean = lambda value: json.loads(json.dumps(value, default=str))
    return {key: {"before": clean(before.get(key)), "after": clean(after.get(key))}
            for key in set(before) | set(after)
            if key not in ignored and clean(before.get(key)) != clean(after.get(key))}

