from __future__ import annotations

import base64
import io
import json
import traceback
import zipfile
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from xml.etree import ElementTree as ET
from defusedxml.ElementTree import fromstring as safe_xml_fromstring

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, Field, ValidationError

import database
from FeePaymentRouter import ensure_fee_audit_table, log_fee_audit
from SetupReadiness import format_student_setup_block_message, get_student_setup_readiness
from student_insurance import StudentInsurance, prepare_insurance_write, save_student_insurance

router = APIRouter(prefix="/api/addStudent", tags=["AddStudent"])

XLSX_NS = {
    "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "rel": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "pkgrel": "http://schemas.openxmlformats.org/package/2006/relationships",
}

BULK_IMPORT_HEADERS = [
    "StudCourse",
    "StudSection",
    "StudId",
    "StudAdmno",
    "StudName",
    "StudFatherName",
    "StudMotherName",
    "StudSex",
    "Student_Aadhar_Number",
    "PEN",
    "APAAR_Number",
    "Father_Aadhar_Number",
    "Mother_Aadhar_Number",
    "StudSecondName",
    "StudSurName",
    "Studdobst",
    "Studdojst",
    "Studbloodgroup",
    "StudFatherQualification",
    "StudFatherOccupation",
    "StudMotherQualification",
    "StudMotherOccupation",
    "StudAnnIncome",
    "Studmothertongue",
    "Studnationality",
    "Studreligion",
    "Studcaste",
    "Studcategory",
    "Studsubcategory",
    "Studresdorno",
    "StudresStreet",
    "Studrescity",
    "Studresdist",
    "Studresphonenumber",
    "StudOffdorno",
    "StudOffStreet",
    "StudOffcity",
    "StudOffdist",
    "StudOffphonenumber",
    "StudMobile",
    "Studemail",
    "Studemrgname",
    "Studemrgnamenumber",
    "Studemrgphysician",
    "Studemrgphysiciannumber",
    "StudFirstLang",
    "StudSecondLang",
    "Studmedium",
    "StudprevInstituteName",
    "StudPrevInstitueclassstudied",
    "Studidtmarks1",
    "Studidmarks2",
    "Studprivate",
    "StudHostler",
    "Studrating",
    "StudRemarks",
    "StudSeatType",
    "Studattexam",
    "StudRank",
    "DOL",
    "Batch",
    "AcademicDetailsJson",
    "PhotoBase64",
]

REQUIRED_BULK_FIELDS = [
    "StudId",
    "StudAdmno",
    "StudName",
    "StudCourse",
    "StudSection",
    "StudSex",
]

DATE_HEADERS = {"Studdobst", "Studdojst", "DOL"}
INTEGER_HEADERS = {"Studprivate", "StudHostler", "Studrating"}
FLOAT_HEADERS = {"StudAnnIncome"}


class StudentPayload(BaseModel):
    insurance: StudentInsurance | None = None
    StudId: str
    StudAdmno: str
    PEN: Optional[str] = None
    APAAR_Number: Optional[str] = None
    Student_Aadhar_Number: Optional[str] = None
    Father_Aadhar_Number: Optional[str] = None
    Mother_Aadhar_Number: Optional[str] = None
    StudName: str
    StudSecondName: str
    StudSurName: str
    StudCourse: str
    StudSection: str
    StudSex: str
    Studdobst: str
    Studdojst: str
    Studbloodgroup: str
    StudFatherName: str
    StudMotherName: str
    StudFatherQualification: str
    StudFatherOccupation: str
    StudMotherQualification: str
    StudMotherOccupation: str
    StudAnnIncome: float
    Studmothertongue: str
    Studnationality: str
    Studreligion: str
    Studcaste: str
    Studcategory: str
    Studsubcategory: str
    Studresdorno: str
    StudresStreet: str
    Studrescity: str
    Studresdist: str
    Studresphonenumber: str
    StudOffdorno: str
    StudOffStreet: str
    StudOffcity: str
    StudOffdist: str
    StudOffphonenumber: str
    StudMobile: str
    Studemail: str
    Studemrgname: str
    Studemrgnamenumber: str
    Studemrgphysician: str
    Studemrgphysiciannumber: str
    StudFirstLang: str
    StudSecondLang: str
    Studmedium: str
    StudprevInstituteName: str
    StudPrevInstitueclassstudied: str
    Studidtmarks1: str
    Studidmarks2: str
    Studprivate: int
    StudHostler: int
    Studrating: int
    StudRemarks: str
    StudSeatType: str
    Studattexam: str
    StudRank: str
    DOL: str
    Batch: str
    AcademicDetails: List[Dict[str, Any]] = Field(default_factory=list)
    PhotoBase64: str = ""


class BulkImportSavePayload(BaseModel):
    rows: List[StudentPayload]


def _fetch_config_list(cursor, query: str, col_idx: int) -> List[str]:
    cursor.execute(query)
    rows = cursor.fetchall()
    if not rows:
        return []
    keys = list(rows[0].keys())
    if col_idx < len(keys):
        key_name = keys[col_idx]
        return [str(row.get(key_name) or "").strip() for row in rows if str(row.get(key_name) or "").strip()]
    return [str(row) for row in rows]


def _fetch_subcategory_config(cursor) -> tuple[List[str], Dict[str, List[str]], List[Dict[str, str]]]:
    cursor.execute(
        """
        SELECT Category, SubCategery
        FROM primarydata_subcat
        WHERE COALESCE(Category, '') <> '' AND COALESCE(SubCategery, '') <> ''
        ORDER BY Category, SubCategery
        """
    )
    rows = cursor.fetchall()
    flat: List[str] = []
    grouped: Dict[str, List[str]] = {}
    mapped_rows: List[Dict[str, str]] = []
    for row in rows:
        category = str(row.get("Category") or "").strip()
        subcategory = str(row.get("SubCategery") or "").strip()
        if not category or not subcategory:
            continue
        if subcategory not in flat:
            flat.append(subcategory)
        grouped.setdefault(category, [])
        if subcategory not in grouped[category]:
            grouped[category].append(subcategory)
        mapped_rows.append({"Category": category, "SubCategery": subcategory})
    return flat, grouped, mapped_rows


def _assert_student_setup_ready(cursor) -> Dict[str, Any]:
    readiness = get_student_setup_readiness(cursor)
    if not readiness.get("ready"):
        raise HTTPException(status_code=409, detail=format_student_setup_block_message(readiness))
    return readiness


def _student_image_tables(cursor) -> List[str]:
    cursor.execute("SHOW TABLES")
    tables: List[str] = []
    for row in cursor.fetchall() or []:
        table_name = next(iter(row.values())) if isinstance(row, dict) else row[0]
        if str(table_name).lower() == "studentimages" and table_name not in tables:
            tables.append(table_name)
    return sorted(tables, key=lambda name: 0 if name == "studentimages" else 1) or ["studentimages"]


def _save_student_photo(cursor, stud_id: str, photo_base64: str) -> None:
    if not photo_base64:
        return

    base64_data = photo_base64.split(",", 1)[-1]
    image_bytes = base64.b64decode(base64_data)
    image_tables = _student_image_tables(cursor)
    for table_name in image_tables:
        cursor.execute(f"DELETE FROM `{table_name}` WHERE Stud_ID = %s", (stud_id,))
    for table_name in image_tables:
        cursor.execute(
            f"INSERT INTO `{table_name}` (Stud_ID, Photo, Relation) VALUES (%s, %s, %s)",
            (stud_id, image_bytes, "Self"),
        )


def _to_string(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def _to_int(value: Any) -> int:
    text = _to_string(value)
    if not text:
        return 0
    lowered = text.lower()
    if lowered in {"true", "yes", "y"}:
        return 1
    if lowered in {"false", "no", "n"}:
        return 0
    return int(float(text))


def _to_float(value: Any) -> float:
    text = _to_string(value)
    if not text:
        return 0.0
    return float(text)


def _excel_serial_to_iso(value: Any) -> str:
    text = _to_string(value)
    if not text:
        return ""
    try:
        serial = float(text)
    except ValueError:
        return text
    if serial <= 0:
        return ""
    excel_epoch = datetime(1899, 12, 30)
    return (excel_epoch + timedelta(days=serial)).date().isoformat()


def _read_shared_strings(archive: zipfile.ZipFile) -> List[str]:
    if "xl/sharedStrings.xml" not in archive.namelist():
        return []
    root = safe_xml_fromstring(archive.read("xl/sharedStrings.xml"))
    values: List[str] = []
    for si in root.findall("main:si", XLSX_NS):
        parts = []
        for text_node in si.findall(".//main:t", XLSX_NS):
            parts.append(text_node.text or "")
        values.append("".join(parts))
    return values


def _resolve_first_sheet_path(archive: zipfile.ZipFile) -> str:
    workbook = safe_xml_fromstring(archive.read("xl/workbook.xml"))
    rels = safe_xml_fromstring(archive.read("xl/_rels/workbook.xml.rels"))

    first_sheet = workbook.find("main:sheets/main:sheet", XLSX_NS)
    if first_sheet is None:
        raise HTTPException(status_code=400, detail="Excel file does not contain any worksheet")

    rel_id = first_sheet.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
    if not rel_id:
        raise HTTPException(status_code=400, detail="Unable to resolve the first worksheet")

    for rel in rels.findall("pkgrel:Relationship", XLSX_NS):
        if rel.attrib.get("Id") == rel_id:
            target = rel.attrib.get("Target", "")
            target = target.lstrip("/")
            if not target.startswith("xl/"):
                target = f"xl/{target}"
            return target

    raise HTTPException(status_code=400, detail="Unable to resolve the worksheet path")


def _column_ref_to_index(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha()).upper()
    total = 0
    for letter in letters:
        total = total * 26 + (ord(letter) - 64)
        if total > 16384:
            raise HTTPException(400, "Excel cell column exceeds the worksheet limit")
    return max(total - 1, 0)


def _read_cell_value(cell: ET.Element, shared_strings: List[str]) -> str:
    cell_type = cell.attrib.get("t", "")
    if cell_type == "inlineStr":
        return "".join(node.text or "" for node in cell.findall(".//main:t", XLSX_NS)).strip()

    value_node = cell.find("main:v", XLSX_NS)
    if value_node is None or value_node.text is None:
        return ""

    raw_value = value_node.text
    if cell_type == "s":
        try:
            return shared_strings[int(raw_value)].strip()
        except (IndexError, ValueError):
            return ""
    if cell_type == "b":
        return "1" if raw_value == "1" else "0"
    return raw_value.strip()


def _parse_xlsx_rows(file_bytes: bytes) -> List[Dict[str, Any]]:
    with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
        # Check sizes before decompressing attacker-controlled workbook members.
        if len(archive.infolist()) > 2000 or sum(member.file_size for member in archive.infolist()) > 32 * 1024 * 1024:
            raise HTTPException(413, "Excel workbook exceeds the expanded size limit")
        shared_strings = _read_shared_strings(archive)
        sheet_path = _resolve_first_sheet_path(archive)
        root = safe_xml_fromstring(archive.read(sheet_path))

        parsed_rows: List[Dict[str, Any]] = []
        for row in root.findall(".//main:sheetData/main:row", XLSX_NS):
            if len(parsed_rows) >= 10001:
                raise HTTPException(413, "Import at most 10000 student rows at a time")
            row_number = int(row.attrib.get("r", "0") or 0)
            values_by_index: Dict[int, str] = {}
            max_index = -1
            for cell in row.findall("main:c", XLSX_NS):
                cell_ref = cell.attrib.get("r", "")
                col_index = _column_ref_to_index(cell_ref)
                values_by_index[col_index] = _read_cell_value(cell, shared_strings)
                if col_index > max_index:
                    max_index = col_index

            row_values = [values_by_index.get(index, "") for index in range(max_index + 1)]
            parsed_rows.append({"row_number": row_number, "values": row_values})
        return parsed_rows


def _parse_academic_details_json(raw_value: str) -> List[Dict[str, Any]]:
    text = _to_string(raw_value)
    if not text:
        return []
    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise ValueError("AcademicDetailsJson must be a JSON array")
    normalized: List[Dict[str, Any]] = []
    for item in parsed:
        if not isinstance(item, dict):
            raise ValueError("Each academic detail must be a JSON object")
        normalized.append(
            {
                "Qualification": _to_string(item.get("Qualification")),
                "Board": _to_string(item.get("Board")),
                "YearOfPassing": _to_string(item.get("YearOfPassing")),
                "TotalMarks": _to_string(item.get("TotalMarks")),
                "ClassObtained": _to_string(item.get("ClassObtained")),
            }
        )
    return normalized


def _normalize_bulk_row(row_map: Dict[str, Any]) -> Dict[str, Any]:
    normalized: Dict[str, Any] = {}
    for header in BULK_IMPORT_HEADERS:
        raw_value = row_map.get(header, "")
        if header in INTEGER_HEADERS:
            normalized[header] = _to_int(raw_value)
        elif header in FLOAT_HEADERS:
            normalized[header] = _to_float(raw_value)
        elif header in DATE_HEADERS:
            normalized[header] = _excel_serial_to_iso(raw_value)
        else:
            normalized[header] = _to_string(raw_value)

    normalized["AcademicDetails"] = _parse_academic_details_json(normalized.pop("AcademicDetailsJson", ""))
    normalized["PhotoBase64"] = normalized.get("PhotoBase64", "")
    return normalized


def _validate_bulk_business_rules(
    cursor,
    payload_data: Dict[str, Any],
    seen_student_ids: set[str],
    seen_admission_numbers: set[str],
) -> List[str]:
    errors: List[str] = []

    for field_name in REQUIRED_BULK_FIELDS:
        if not _to_string(payload_data.get(field_name)):
            errors.append(f"{field_name} is required")

    student_id = _to_string(payload_data.get("StudId"))
    admission_no = _to_string(payload_data.get("StudAdmno"))

    if student_id:
        lowered = student_id.lower()
        if lowered in seen_student_ids:
            errors.append("Duplicate StudId found inside the uploaded file")
        else:
            seen_student_ids.add(lowered)
        cursor.execute("SELECT 1 FROM studfulldetails WHERE Stud_ID = %s LIMIT 1", (student_id,))
        if cursor.fetchone():
            errors.append("StudId already exists in the database")

    if admission_no:
        lowered = admission_no.lower()
        if lowered in seen_admission_numbers:
            errors.append("Duplicate StudAdmno found inside the uploaded file")
        else:
            seen_admission_numbers.add(lowered)
        cursor.execute("SELECT 1 FROM studfulldetails WHERE AdmnNo = %s LIMIT 1", (admission_no,))
        if cursor.fetchone():
            errors.append("StudAdmno already exists in the database")

    return errors


def _format_existing_student(row: Any) -> str:
    if not row:
        return "another student"
    if isinstance(row, dict):
        student_name = _to_string(row.get("Stud_Name"))
        course = _to_string(row.get("Course"))
        section = _to_string(row.get("Section"))
    else:
        student_name = _to_string(row[1] if len(row) > 1 else "")
        course = _to_string(row[2] if len(row) > 2 else "")
        section = _to_string(row[3] if len(row) > 3 else "")

    label = student_name or "another student"
    class_bits = " / ".join(part for part in [course, section] if part)
    return f"{label} ({class_bits})" if class_bits else label


def _raise_if_student_identity_exists(cursor, payload: StudentPayload) -> None:
    cursor.execute(
        "SELECT Stud_ID, Stud_Name, Course, Section, AdmnNo FROM studfulldetails WHERE Stud_ID = %s LIMIT 1",
        (payload.StudId,),
    )
    existing_student_id = cursor.fetchone()
    if existing_student_id:
        assigned_to = _format_existing_student(existing_student_id)
        raise HTTPException(
            status_code=409,
            detail=f"Student ID '{payload.StudId}' is already assigned to {assigned_to}. Change the Student ID and try again.",
        )

    cursor.execute(
        "SELECT Facultyid, Faculty_Name, Last_Name, department FROM faculty WHERE Facultyid = %s LIMIT 1",
        (payload.StudId,),
    )
    existing_faculty_id = cursor.fetchone()
    if existing_faculty_id:
        if isinstance(existing_faculty_id, dict):
            faculty_name = " ".join(
                part for part in [existing_faculty_id.get("Faculty_Name"), existing_faculty_id.get("Last_Name")] if part
            ).strip() or "a faculty member"
            department = _to_string(existing_faculty_id.get("department"))
        else:
            faculty_name = " ".join(part for part in [existing_faculty_id[1], existing_faculty_id[2]] if part).strip() or "a faculty member"
            department = _to_string(existing_faculty_id[3] if len(existing_faculty_id) > 3 else "")
        assigned_to = f"{faculty_name} ({department})" if department else faculty_name
        raise HTTPException(
            status_code=409,
            detail=f"Student ID '{payload.StudId}' is already used as Faculty ID for {assigned_to}. Use a different Student ID.",
        )

    cursor.execute(
        "SELECT Stud_ID, Stud_Name, Course, Section, AdmnNo FROM studfulldetails WHERE AdmnNo = %s LIMIT 1",
        (payload.StudAdmno,),
    )
    existing_admission_no = cursor.fetchone()
    if existing_admission_no:
        assigned_to = _format_existing_student(existing_admission_no)
        raise HTTPException(
            status_code=409,
            detail=f"Admission No '{payload.StudAdmno}' is already assigned to {assigned_to}. Change the Admission No and try again.",
        )


def _insert_student_with_cursor(cursor, payload: StudentPayload) -> None:
    query_stud = """
        INSERT INTO studfulldetails
        (Stud_ID, AdmnNo, Stud_Name, Sex, Medium, Father_Name, Mother_Name, Annual_Income,
        Mother_Tongue, Nationality, Religion, Caste, Category, Res_Door_no, Res_Street,
        Res_City, Res_Dist, Res_Phone_Number, DOB, Prev_Institute_Name, Prev_Institute_classStudied,
        BloodGroup, Doj, Pvt, Identification_Marks_1, Identification_Marks_2, Rating, Photo_URL,
        EmegencyName, EmegencyNameNumber, EmailId, First_Language, Second_Language, MobileNumber,
        SecondName, SurName, Course, Section, Hostler, Remarks, Seattype, Attended_Exam, Secured_Rank, Date_Of_Leaving, Batch,
        PEN, APAAR_Number, Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number)
        VALUES
        (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    """

    # Web admissions store uploaded photos through _save_student_photo. No
    # desktop image file is created, so don't fabricate a local Windows path.
    photo_url = None
    params_stud = (
        payload.StudId,
        payload.StudAdmno,
        payload.StudName,
        payload.StudSex,
        payload.Studmedium,
        payload.StudFatherName,
        payload.StudMotherName,
        payload.StudAnnIncome,
        payload.Studmothertongue,
        payload.Studnationality,
        payload.Studreligion,
        payload.Studcaste,
        payload.Studcategory,
        payload.Studresdorno,
        payload.StudresStreet,
        payload.Studrescity,
        payload.Studresdist,
        payload.Studresphonenumber,
        payload.Studdobst,
        payload.StudprevInstituteName,
        payload.StudPrevInstitueclassstudied,
        payload.Studbloodgroup,
        payload.Studdojst,
        payload.Studprivate,
        payload.Studidtmarks1,
        payload.Studidmarks2,
        payload.Studrating,
        photo_url,
        payload.Studemrgname,
        payload.Studemrgnamenumber,
        payload.Studemail,
        payload.StudFirstLang,
        payload.StudSecondLang,
        payload.StudMobile,
        payload.StudSecondName,
        payload.StudSurName,
        payload.StudCourse,
        payload.StudSection,
        payload.StudHostler,
        payload.StudRemarks,
        payload.StudSeatType,
        payload.Studattexam,
        payload.StudRank,
        payload.DOL,
        payload.Batch,
        payload.PEN,
        payload.APAAR_Number,
        payload.Student_Aadhar_Number,
        payload.Father_Aadhar_Number,
        payload.Mother_Aadhar_Number,
    )
    cursor.execute(query_stud, params_stud)

    cursor.execute("SELECT max(ID) FROM fees_studentfeesstructure")
    max_fee_id_row = cursor.fetchone()
    fee_id = 1 if max_fee_id_row[0] is None else int(max_fee_id_row[0]) + 1

    cursor.execute("SELECT * FROM academicyear LIMIT 1")
    academic_year_row = cursor.fetchone()
    academic_year = academic_year_row[0] if academic_year_row else ""

    if payload.StudHostler == 1:
        fee_query = "SELECT * FROM fees_feestructure WHERE Course=%s AND AcademicYear=%s AND (StudSeatType='ALL' OR StudSeatType='Hostel' OR StudSeatType=%s)"
    else:
        fee_query = "SELECT * FROM fees_feestructure WHERE Course=%s AND AcademicYear=%s AND (StudSeatType='ALL' OR StudSeatType=%s)"

    cursor.execute(fee_query, (payload.StudCourse, academic_year, payload.StudSeatType))
    applicable_fees = cursor.fetchall()
    for fee_row in applicable_fees:
        fee_type = str(fee_row[2])
        fee_amount = float(fee_row[3])
        current_fee_id = fee_id
        cursor.execute(
            "INSERT INTO fees_studentfeesstructure (ID, Course, Section, Stud_ID, STName, Type, Amount, AcademicYear) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
            (current_fee_id, payload.StudCourse, payload.StudSection, payload.StudId, payload.StudName, fee_type, fee_amount, academic_year),
        )
        log_fee_audit(
            cursor,
            {"username": "system", "role": "admission"},
            action="ASSIGN_STUDENT_FEE",
            entity_type="student_fee",
            entity_id=str(current_fee_id),
            stud_id=payload.StudId,
            course=payload.StudCourse,
            section=payload.StudSection,
            academic_year=academic_year,
            fee_type=fee_type,
            amount=fee_amount,
            remarks="Fee due assigned during student add/import.",
            payload={
                "student_id": payload.StudId,
                "student_name": payload.StudName,
                "course": payload.StudCourse,
                "section": payload.StudSection,
                "seat_type": payload.StudSeatType,
                "hostler": payload.StudHostler,
                "fee_structure_row": fee_row,
            },
        )
        fee_id += 1

    cursor.execute("SELECT max(ID) FROM studacademicdetails")
    max_academic_id_row = cursor.fetchone()
    academic_id = 1 if max_academic_id_row[0] is None else int(max_academic_id_row[0]) + 1

    for academic_detail in payload.AcademicDetails:
        cursor.execute(
            "INSERT INTO studacademicdetails (ID, Stud_ID, Qualify_Exam, Board_Institute, Year_Of_Passing, Percentage, Class_Division) VALUES (%s, %s, %s, %s, %s, %s, %s)",
            (
                academic_id,
                payload.StudId,
                academic_detail.get("Qualification", ""),
                academic_detail.get("Board", ""),
                academic_detail.get("YearOfPassing", ""),
                academic_detail.get("TotalMarks", ""),
                academic_detail.get("ClassObtained", ""),
            ),
        )
        academic_id += 1

    if payload.PhotoBase64:
        try:
            _save_student_photo(cursor, payload.StudId, payload.PhotoBase64)
        except Exception as exc:
            print("Failed to decode and save photo blob:", exc)


def _save_students(payloads: List[StudentPayload], admission_lead_id: int | None = None) -> Dict[str, Any]:
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    conn.autocommit = False
    cursor = conn.cursor()
    try:
        prepare_insurance_write(conn, cursor, [payload.insurance for payload in payloads])
        readiness_cursor = conn.cursor(dictionary=True)
        try:
            readiness = _assert_student_setup_ready(readiness_cursor)
        finally:
            readiness_cursor.close()
        ensure_fee_audit_table(conn)
        if admission_lead_id is not None:
            import AdmissionsWorkflow as admissions
            if len(payloads) != 1:
                raise HTTPException(400, "Convert one lead at a time")
            payload = payloads[0]
            for name in ('StudId', 'StudAdmno', 'StudName', 'StudCourse', 'StudSection', 'StudSex'):
                setattr(payload, name, getattr(payload, name).strip())
            if len(payload.StudId) > 45:
                raise HTTPException(400, "Student ID must be at most 45 characters")
            lead = admissions.lock_lead(conn, admission_lead_id)
            if lead.get('archived') or lead['status'] != 'won':
                raise HTTPException(409, "Close the active lead as won before converting")
            if lead.get('converted_student_id'):
                if lead['converted_student_id'] != payload.StudId.strip():
                    raise HTTPException(409, "This lead is already linked to another student")
                return {"success": True, "student_id": lead['converted_student_id'], "already_converted": True}
            for name in ('StudId', 'StudAdmno', 'StudName', 'StudCourse', 'StudSection', 'StudSex'):
                if not getattr(payload, name).strip():
                    raise HTTPException(400, f"{name} is required")
            if payload.StudAdmno.strip() != lead['admission_number']:
                raise HTTPException(409, "Admission number must match the won lead")
            if payload.StudCourse != lead['class_interest']:
                raise HTTPException(409, "Admission class must match the won lead")
            if payload.StudSex not in {'Male', 'Female', 'Other'}:
                raise HTTPException(400, 'Select a valid gender')
            if lead.get('academic_year') and lead['academic_year'] != readiness.get('current_academic_year'):
                raise HTTPException(409, 'Lead academic year must match the current academic year for student admission')
            cursor.execute('SELECT 1 FROM primarydata_sections WHERE Course=%s AND Section=%s LIMIT 1', (payload.StudCourse, payload.StudSection))
            if not cursor.fetchone():
                raise HTTPException(400, "Select a configured class and section")
        from subscription_policy import require_capacity
        require_capacity(cursor, 'students', len(payloads))
        for payload in payloads:
            _raise_if_student_identity_exists(cursor, payload)
            _insert_student_with_cursor(cursor, payload)
            save_student_insurance(cursor, payload.StudId, payload.insurance)
        if admission_lead_id is not None:
            cursor.execute('UPDATE admissions_pipeline_leads SET converted_student_id=%s WHERE id=%s',
                           (payloads[0].StudId, admission_lead_id))
        conn.commit()
        return {"success": True, "message": "Students created successfully", "imported_count": len(payloads), "student_id": payloads[0].StudId if admission_lead_id else None}
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        cursor.close()
        conn.close()


@router.get("/config")
def get_config():
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    cursor = conn.cursor(dictionary=True)
    try:
        setup_cache = database.get_cached_setup_data(conn)
        readiness = get_student_setup_readiness(cursor)
        subcategories, subcategories_by_category, subcategory_rows = _fetch_subcategory_config(cursor)
        config = {
            "courses": setup_cache.get("courses") or [],
            "sections": setup_cache.get("sections") or [],
            "motherTongue": _fetch_config_list(cursor, "SELECT * FROM primarydata_mothertongue", 1),
            "category": _fetch_config_list(cursor, "SELECT * FROM primarydata_category", 1),
            "subCategory": subcategories,
            "subCategoryByCategory": subcategories_by_category,
            "subCategoryRows": subcategory_rows,
            "medium": _fetch_config_list(cursor, "SELECT * FROM primarydata_medium", 1),
            "firstLanguage": _fetch_config_list(cursor, "SELECT * FROM primarydata_firstlanguage", 1),
            "secondLanguage": _fetch_config_list(cursor, "SELECT * FROM primarydata_secondlanguage", 1),
            "nationality": _fetch_config_list(cursor, "SELECT * FROM primarydata_nationality", 1),
            "religion": _fetch_config_list(cursor, "SELECT * FROM primarydata_religion", 1),
            "seatType": _fetch_config_list(cursor, "SELECT * FROM primarydata_seattype", 0),
            "exams": setup_cache.get("exam_names") or [],
            "batches": _fetch_config_list(cursor, "SELECT * FROM batcheslist", 0),
            "shifts": _fetch_config_list(cursor, "SELECT * FROM primarydata_shifts", 0),
            "bulkImportHeaders": BULK_IMPORT_HEADERS,
            "setupReadiness": readiness,
        }
        config["academicYear"] = setup_cache.get("academic_year") or ""
        return {"data": config}
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        cursor.close()
        conn.close()


@router.post("/save")
def save_student(payload: StudentPayload):
    result = _save_students([payload])
    return {"success": result["success"], "message": "Student created successfully"}


@router.get("/import/template")
def get_import_template():
    return {
        "status": "success",
        "headers": BULK_IMPORT_HEADERS,
        "notes": [
            "Upload .xlsx files only.",
            "Header names and header order must match exactly.",
            "AcademicDetailsJson must be a JSON array of objects with Qualification, Board, YearOfPassing, TotalMarks, and ClassObtained.",
            "PhotoBase64 is optional and can be left blank.",
        ],
    }


@router.post("/import/preview")
async def preview_import(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Only .xlsx Excel files are supported")

    file_bytes = await file.read(8 * 1024 * 1024 + 1)
    if len(file_bytes) > 8 * 1024 * 1024:
        raise HTTPException(413, "Excel upload exceeds the 8 MB limit")
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    try:
        parsed_rows = _parse_xlsx_rows(file_bytes)
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid .xlsx workbook") from exc
    except HTTPException:
        raise
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"Unable to read Excel file: {exc}") from exc

    if not parsed_rows:
        raise HTTPException(status_code=400, detail="Excel file does not contain any rows")

    header_row = parsed_rows[0]["values"]
    if header_row != BULK_IMPORT_HEADERS:
        return {
            "status": "error",
            "header_match": False,
            "expected_headers": BULK_IMPORT_HEADERS,
            "received_headers": header_row,
            "message": "Excel headers must match exactly, in the same order.",
        }

    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")

    cursor = conn.cursor()
    preview_rows: List[Dict[str, Any]] = []
    valid_payloads: List[Dict[str, Any]] = []
    seen_student_ids: set[str] = set()
    seen_admission_numbers: set[str] = set()

    try:
        for row in parsed_rows[1:]:
            row_number = row["row_number"] or (len(preview_rows) + 2)
            raw_values = row["values"]
            row_map = {header: raw_values[index] if index < len(raw_values) else "" for index, header in enumerate(BULK_IMPORT_HEADERS)}

            if not any(_to_string(value) for value in row_map.values()):
                continue

            row_errors: List[str] = []
            normalized_payload: Optional[Dict[str, Any]] = None
            try:
                normalized_payload = _normalize_bulk_row(row_map)
                row_errors.extend(
                    _validate_bulk_business_rules(cursor, normalized_payload, seen_student_ids, seen_admission_numbers)
                )
                validated = StudentPayload(**normalized_payload)
                normalized_payload = validated.model_dump()
            except json.JSONDecodeError as exc:
                row_errors.append(f"AcademicDetailsJson is invalid JSON: {exc.msg}")
            except ValueError as exc:
                row_errors.append(str(exc))
            except ValidationError as exc:
                for error in exc.errors():
                    field_path = ".".join(str(part) for part in error.get("loc", []))
                    row_errors.append(f"{field_path}: {error.get('msg', 'Invalid value')}")
            except Exception as exc:
                row_errors.append(str(exc))

            if normalized_payload and not row_errors:
                valid_payloads.append(normalized_payload)

            preview_rows.append(
                {
                    "row_number": row_number,
                    "status": "error" if row_errors else "ok",
                    "errors": row_errors,
                    "course": row_map.get("StudCourse", ""),
                    "section": row_map.get("StudSection", ""),
                    "student_id": row_map.get("StudId", ""),
                    "admission_no": row_map.get("StudAdmno", ""),
                    "student_name": row_map.get("StudName", ""),
                    "gender": row_map.get("StudSex", ""),
                    "father_name": row_map.get("StudFatherName", ""),
                    "mother_name": row_map.get("StudMotherName", ""),
                    "student_aadhar": row_map.get("Student_Aadhar_Number", ""),
                }
            )

        error_count = sum(1 for row in preview_rows if row["status"] == "error")
        return {
            "status": "success",
            "header_match": True,
            "expected_headers": BULK_IMPORT_HEADERS,
            "rows": preview_rows,
            "valid_rows": valid_payloads,
            "total_rows": len(preview_rows),
            "valid_count": len(valid_payloads),
            "error_count": error_count,
            "message": "Preview generated successfully" if error_count == 0 else "Preview generated with validation errors",
        }
    finally:
        cursor.close()
        conn.close()


@router.post("/import/save")
def save_imported_students(payload: BulkImportSavePayload):
    if not payload.rows:
        raise HTTPException(status_code=400, detail="No valid rows were provided for import")
    result = _save_students(payload.rows)
    return {"status": "success", **result}
