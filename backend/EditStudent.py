from fastapi import APIRouter, HTTPException, Query, Depends
from AuthRouter import require_roles
from typing import Dict, Any, List
import database
from pydantic import BaseModel
import traceback
import base64
from typing import Optional
import json
from student_insurance import StudentInsurance, load_student_insurance, prepare_insurance_write, save_student_insurance

router = APIRouter(prefix="/api/editStudent", tags=["EditStudent"])

STUDENT_ID_COLUMNS = ["stud_id", "studid", "student_id", "stud id"]
STUDENT_NAME_COLUMNS = [
    "stud_name",
    "student_name",
    "st_name",
    "stname",
    "name",
    "studname",
    "studentname",
    "sname",
]
STUDENT_MOBILE_COLUMNS = [
    "mobilenumber",
    "mobile",
    "mobile_no",
    "mobileno",
    "mobile_number",
]
STUDENT_COURSE_COLUMNS = ["course"]
STUDENT_SECTION_COLUMNS = ["section"]
STUDENT_DEACTIVE_COLUMNS = ["deactive"]
ARCHIVE_TABLE = "deleted_student_archive"


def _fetchone_and_drain(cursor):
    row = cursor.fetchone()
    try:
        cursor.fetchall()
    except Exception:
        pass
    return row


def ensure_deleted_student_archive_table(cursor) -> None:
    cursor.execute(
        f"""
        CREATE TABLE IF NOT EXISTS `{ARCHIVE_TABLE}` (
            Archive_ID BIGINT NOT NULL AUTO_INCREMENT,
            Stud_ID VARCHAR(100) NOT NULL,
            Stud_Name VARCHAR(255) NULL,
            Deleted_At TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Restored_At TIMESTAMP NULL DEFAULT NULL,
            Is_Restored TINYINT(1) NOT NULL DEFAULT 0,
            Payload_JSON LONGTEXT NOT NULL,
            PRIMARY KEY (Archive_ID),
            KEY idx_deleted_student_archive_stud_id (Stud_ID),
            KEY idx_deleted_student_archive_restored (Is_Restored, Deleted_At)
        )
        """
        )


def ensure_student_deactive_column(conn) -> None:
    cursor = conn.cursor()
    try:
        cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
        if _fetchone_and_drain(cursor) is None:
            cursor.execute("ALTER TABLE studfulldetails ADD COLUMN Deactive TINYINT(1) NOT NULL DEFAULT 0")
            conn.commit()
    finally:
        cursor.close()


def _json_safe_value(value):
    if isinstance(value, bytes):
        return {
            "__type__": "bytes",
            "base64": base64.b64encode(value).decode("ascii"),
        }
    return value


def _json_restore_value(value):
    if isinstance(value, dict) and value.get("__type__") == "bytes":
        return base64.b64decode(value.get("base64", ""))
    return value


def _table_exists(cursor, table_name: str) -> bool:
    cursor.execute("SHOW TABLES LIKE %s", (table_name,))
    return _fetchone_and_drain(cursor) is not None


def _student_image_tables(cursor) -> list[str]:
    cursor.execute("SHOW TABLES")
    tables: list[str] = []
    for row in cursor.fetchall() or []:
        table_name = next(iter(row.values())) if isinstance(row, dict) else row[0]
        if str(table_name).lower() == "studentimages" and table_name not in tables:
            tables.append(table_name)
    return sorted(tables, key=lambda name: 0 if name == "studentimages" else 1) or ["studentimages"]


def _save_student_photo(cursor, stud_id: str, photo_base64: str) -> None:
    if not photo_base64 or not photo_base64.startswith("data:image"):
        return

    base64_data = photo_base64.split(",", 1)[-1]
    img_bytes = base64.b64decode(base64_data)
    image_tables = _student_image_tables(cursor)
    for table_name in image_tables:
        cursor.execute(f"DELETE FROM `{table_name}` WHERE Stud_ID = %s", (stud_id,))
    for table_name in image_tables:
        cursor.execute(
            f"INSERT INTO `{table_name}` (Stud_ID, Photo, Relation) VALUES (%s, %s, %s)",
            (stud_id, img_bytes, "Self"),
        )


def _get_related_student_tables(cursor) -> list[dict[str, str]]:
    id_placeholders = ", ".join(["%s"] * len(STUDENT_ID_COLUMNS))
    cursor.execute(
        f"""
        SELECT TABLE_NAME, COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(COLUMN_NAME) IN ({id_placeholders})
        ORDER BY TABLE_NAME, COLUMN_NAME
        """,
        tuple(STUDENT_ID_COLUMNS),
    )
    tables: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for row in cursor.fetchall() or []:
        table_name = row.get("TABLE_NAME")
        column_name = row.get("COLUMN_NAME")
        if not table_name or not column_name:
            continue
        key = (table_name.lower(), column_name.lower())
        if key in seen or table_name.lower() == ARCHIVE_TABLE.lower():
            continue
        seen.add(key)
        tables.append({"table_name": table_name, "id_column": column_name})
    return tables


def _fetch_rows(cursor, table_name: str, id_column: str, stud_id: str) -> list[dict[str, Any]]:
    if not _table_exists(cursor, table_name):
        return []
    cursor.execute(f"SELECT * FROM `{table_name}` WHERE `{id_column}` = %s", (stud_id,))
    rows = cursor.fetchall() or []
    normalized_rows: list[dict[str, Any]] = []
    for row in rows:
        normalized_rows.append({key: _json_safe_value(value) for key, value in row.items()})
    return normalized_rows


def _insert_row(cursor, table_name: str, row: dict[str, Any]) -> None:
    if not row:
        return
    columns = list(row.keys())
    column_sql = ", ".join(f"`{column}`" for column in columns)
    placeholder_sql = ", ".join(["%s"] * len(columns))
    values = tuple(_json_restore_value(row[column]) for column in columns)
    cursor.execute(
        f"INSERT INTO `{table_name}` ({column_sql}) VALUES ({placeholder_sql})",
        values,
    )


def _build_student_archive_payload(cursor, stud_id: str) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    for table_meta in _get_related_student_tables(cursor):
        table_name = table_meta["table_name"]
        id_column = table_meta["id_column"]
        payload[table_name] = _fetch_rows(cursor, table_name, id_column, stud_id)
    payload["student"] = payload.get("studfulldetails", [None])[0] if payload.get("studfulldetails") else None
    # Marks metadata uses marks_id rather than Stud_ID, so the generic student
    # table scan cannot discover it. Archive it before removing the marks rows.
    marks_rows = next((rows for table, rows in payload.items() if table.lower() == "exams_marks"), [])
    marks_ids = [row["ID"] for row in marks_rows]
    if marks_ids:
        placeholders = ",".join(["%s"] * len(marks_ids))
        for table in ("marks_entry_state", "marks_entry_history", "marks_correction_requests"):
            if _table_exists(cursor, table):
                cursor.execute(f"SELECT * FROM `{table}` WHERE marks_id IN ({placeholders})", tuple(marks_ids))
                payload[table] = [{key: _json_safe_value(value) for key, value in row.items()} for row in cursor.fetchall()]
    return payload


def _build_student_field_maps(payload: "StudentUpdatePayload", old_data: Dict[str, Any]) -> dict[str, Any]:
    return {
        "name": payload.StudName,
        "mobile": payload.StudMobile,
        "course": payload.StudCourse,
        "section": payload.StudSection,
        "deactive": payload.StudDeactive,
    }


def _sync_student_related_references(cursor, stud_id: str, payload: "StudentUpdatePayload", old_data: Dict[str, Any]) -> list[str]:
    field_value_map = _build_student_field_maps(payload, old_data)
    families = [
        ("name", STUDENT_NAME_COLUMNS),
        ("mobile", STUDENT_MOBILE_COLUMNS),
        ("course", STUDENT_COURSE_COLUMNS),
        ("section", STUDENT_SECTION_COLUMNS),
        ("deactive", STUDENT_DEACTIVE_COLUMNS),
    ]
    field_aliases = []
    for _, aliases in families:
        for alias in aliases:
            if alias not in field_aliases:
                field_aliases.append(alias)

    cursor.execute(
        f"""
        SELECT TABLE_NAME, COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND (
            LOWER(COLUMN_NAME) IN ({", ".join(["%s"] * len(STUDENT_ID_COLUMNS))})
            OR LOWER(COLUMN_NAME) IN ({", ".join(["%s"] * len(field_aliases))})
          )
        ORDER BY TABLE_NAME, COLUMN_NAME
        """,
        tuple(STUDENT_ID_COLUMNS + field_aliases),
    )

    table_columns: Dict[str, Dict[str, str]] = {}
    for row in cursor.fetchall() or []:
        table_name = row.get("TABLE_NAME")
        column_name = row.get("COLUMN_NAME")
        if not table_name or not column_name:
            continue
        table_columns.setdefault(table_name, {})[column_name.lower()] = column_name

    updated_tables: list[str] = []
    for table_name, columns in table_columns.items():
        if table_name.lower() in {ARCHIVE_TABLE.lower(), "studfulldetails"}:
            continue

        id_column = next((columns.get(col) for col in STUDENT_ID_COLUMNS if columns.get(col)), None)
        if not id_column:
            continue

        set_parts: list[str] = []
        params: list[Any] = []
        for field_name, aliases in families:
            value = field_value_map.get(field_name)
            if value is None:
                continue
            matched_columns = []
            for alias in aliases:
                actual_column = columns.get(alias)
                if actual_column and actual_column not in matched_columns:
                    matched_columns.append(actual_column)
            for actual_column in matched_columns:
                set_parts.append(f"`{actual_column}`=%s")
                params.append(value)

        if not set_parts:
            continue

        params.append(stud_id)
        cursor.execute(f"UPDATE `{table_name}` SET {', '.join(set_parts)} WHERE `{id_column}` = %s", tuple(params))
        if cursor.rowcount:
            updated_tables.append(table_name)

    return sorted(set(updated_tables))


def _delete_student_related_rows(cursor, stud_id: str) -> list[str]:
    tables = _get_related_student_tables(cursor)
    deleted_tables: list[str] = []
    if any(row["table_name"].lower() == "exams_marks" for row in tables):
        for table in ("marks_entry_state", "marks_entry_history", "marks_correction_requests"):
            if _table_exists(cursor, table):
                cursor.execute(f"DELETE s FROM `{table}` s INNER JOIN Exams_Marks m ON m.ID=s.marks_id WHERE m.Stud_ID=%s", (stud_id,))
                if cursor.rowcount:
                    deleted_tables.append(table)
    for table_meta in tables:
        table_name = table_meta["table_name"]
        id_column = table_meta["id_column"]
        if table_name.lower() == "studfulldetails":
            continue
        cursor.execute(f"DELETE FROM `{table_name}` WHERE `{id_column}` = %s", (stud_id,))
        if cursor.rowcount:
            deleted_tables.append(table_name)
    return sorted(set(deleted_tables))

class StudentUpdatePayload(BaseModel):
    insurance: StudentInsurance | None = None
    # Personal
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
    
    # Family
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
    
    # Address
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
    
    # Emergency
    Studemrgname: str
    Studemrgnamenumber: str
    Studemrgphysician: str
    Studemrgphysiciannumber: str
    
    # Misc
    StudFirstLang: str
    StudSecondLang: str
    Studmedium: str
    StudprevInstituteName: str
    StudPrevInstitueclassstudied: str
    Studidtmarks1: str
    Studidmarks2: str
    Studprivate: int
    StudHostler: int
    StudDeactive: int = 0
    Studrating: int
    StudRemarks: str
    StudSeatType: str
    Studattexam: str
    StudRank: str
    DOL: str
    Batch: str
    
    # Academic & Photo
    AcademicDetails: List[Dict[str, Any]]
    PhotoBase64: str = ""  # Format: "data:image/jpeg;base64,....."

@router.get("/search")
def search_students(query: str = Query(..., min_length=1)):
    """Search for students by ID or Name"""
    conn = database.get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        ensure_student_deactive_column(conn)
        search_term = f"%{query}%"
        cursor.execute(
            "SELECT Stud_ID, Stud_Name, Course, Section, PEN, APAAR_Number, Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number, Deactive FROM studfulldetails WHERE Stud_ID LIKE %s OR Stud_Name LIKE %s LIMIT 15",
            (search_term, search_term)
        )
        results = cursor.fetchall()
        return {"data": results}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        cursor.close()
        conn.close()

@router.get("/get/{stud_id}")
def get_student(stud_id: str):
    """Get the full representation of a student"""
    conn = database.get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        ensure_student_deactive_column(conn)
        # Get Primary Data
        cursor.execute("SELECT * FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        student_data = cursor.fetchone()
        if not student_data:
            raise HTTPException(status_code=404, detail="Student not found")

        # Get Academic Details
        cursor.execute("SELECT * FROM studacademicdetails WHERE Stud_ID = %s", (stud_id,))
        academic_data = cursor.fetchall()
        
        # We don't necessarily need to return the photo as base64 immediately unless we really want to.
        # But for full hydration, let's at least see if it exists. Returning massive blobs slows down.
        # So we skip sending actual image bytes until requested, just send a flag if they have one.
        
        return {
            "data": student_data,
            "academic": academic_data,
            "insurance": load_student_insurance(cursor, student_data.get("Stud_ID") or stud_id),
        }
    except HTTPException:
        raise
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        cursor.close()
        conn.close()

@router.put("/update/{stud_id}")
def update_student(stud_id: str, payload: StudentUpdatePayload):
    """Save modifications to a student."""
    conn = database.get_db_connection()
    conn.autocommit = False
    cursor = conn.cursor(dictionary=True)
    try:
        ensure_student_deactive_column(conn)
        prepare_insurance_write(conn, cursor, [payload.insurance])
        # Check if student exists
        cursor.execute("SELECT Stud_Name, Course, Section FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        old_data = cursor.fetchone()
        if not old_data:
            raise HTTPException(status_code=404, detail="Student not found")
        
        # 1. Update studfulldetails
        query_update = """
            UPDATE studfulldetails SET 
                AdmnNo=%s, PEN=%s, APAAR_Number=%s, Student_Aadhar_Number=%s, Father_Aadhar_Number=%s, Mother_Aadhar_Number=%s,
                Stud_Name=%s, Sex=%s, Medium=%s, Father_Name=%s, Mother_Name=%s,
                Father_Qualification=%s, Father_Occupation=%s, Mother_Qualification=%s, Mother_Occupation=%s,
                Annual_Income=%s, Mother_Tongue=%s, Nationality=%s, Religion=%s, Caste=%s, Category=%s, SubCategory=%s,
                Res_Door_no=%s, Res_Street=%s, Res_City=%s, Res_Dist=%s, Res_Phone_Number=%s,
                Office_Door_no=%s, Office_Street=%s, Office_City=%s, Office_Dist=%s, OfficePhone_Number=%s,
                DOB=%s, Prev_Institute_Name=%s, Prev_Institute_classStudied=%s, BloodGroup=%s, Doj=%s, Pvt=%s,
                Identification_Marks_1=%s, Identification_Marks_2=%s, Rating=%s, EmegencyName=%s, EmegencyNameNumber=%s,
                EmegencyPhysician=%s, EmegencyPhysicianNum=%s, EmailId=%s, First_Language=%s, Second_Language=%s,
                MobileNumber=%s, SecondName=%s, SurName=%s, Course=%s, Section=%s, Hostler=%s,
                Remarks=%s, Seattype=%s, Attended_Exam=%s, Secured_Rank=%s, Date_Of_Leaving=%s, Batch=%s, Deactive=%s
            WHERE Stud_ID = %s
        """
        
        params_update = (
            payload.StudAdmno, payload.PEN, payload.APAAR_Number, payload.Student_Aadhar_Number,
            payload.Father_Aadhar_Number, payload.Mother_Aadhar_Number, payload.StudName, payload.StudSex, payload.Studmedium, payload.StudFatherName, payload.StudMotherName,
            payload.StudFatherQualification, payload.StudFatherOccupation, payload.StudMotherQualification, payload.StudMotherOccupation,
            payload.StudAnnIncome, payload.Studmothertongue, payload.Studnationality, payload.Studreligion, payload.Studcaste, payload.Studcategory, payload.Studsubcategory,
            payload.Studresdorno, payload.StudresStreet, payload.Studrescity, payload.Studresdist, payload.Studresphonenumber,
            payload.StudOffdorno, payload.StudOffStreet, payload.StudOffcity, payload.StudOffdist, payload.StudOffphonenumber,
            payload.Studdobst, payload.StudprevInstituteName, payload.StudPrevInstitueclassstudied, payload.Studbloodgroup, payload.Studdojst, payload.Studprivate,
            payload.Studidtmarks1, payload.Studidmarks2, payload.Studrating, payload.Studemrgname, payload.Studemrgnamenumber,
            payload.Studemrgphysician, payload.Studemrgphysiciannumber, payload.Studemail, payload.StudFirstLang, payload.StudSecondLang,
            payload.StudMobile, payload.StudSecondName, payload.StudSurName, payload.StudCourse, payload.StudSection, payload.StudHostler,
            payload.StudRemarks, payload.StudSeatType, payload.Studattexam, payload.StudRank, payload.DOL, payload.Batch, payload.StudDeactive,
            stud_id
        )
        
        cursor.execute(query_update, params_update)
        save_student_insurance(cursor, stud_id, payload.insurance)
        
        updated_related_tables = _sync_student_related_references(cursor, stud_id, payload, old_data)

        # 2. Update studacademicdetails
        # Strategy: Clear out old academic details and insert new ones.
        cursor.execute("DELETE FROM studacademicdetails WHERE Stud_ID = %s", (stud_id,))
        
        cursor.execute("SELECT max(ID) FROM studacademicdetails")
        max_acad_id_row = cursor.fetchone()
        
        # Check if max_acad_id_row is None or dictionary max is None
        max_val = max_acad_id_row.get('max(ID)') if max_acad_id_row else None
        if max_val is None:
            max_val = list(max_acad_id_row.values())[0] if max_acad_id_row and list(max_acad_id_row.values())[0] is not None else 0
            
        acad_id = int(max_val) + 1
        
        for acad in payload.AcademicDetails:
            cursor.execute(
                "INSERT INTO studacademicdetails (ID, Stud_ID, Qualify_Exam, Board_Institute, Year_Of_Passing, Percentage, Class_Division) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (acad_id, stud_id, acad.get("Qualification",""), acad.get("Board",""), acad.get("YearOfPassing",""), acad.get("TotalMarks",""), acad.get("ClassObtained",""))
            )
            acad_id += 1
            
        # 4. Save photo to both legacy case variants when both exist.
        try:
            _save_student_photo(cursor, stud_id, payload.PhotoBase64)
        except Exception as ex:
            print("Failed to decode and update photo blob:", ex)
        
        conn.commit()
        return {
            "success": True,
            "message": "Student updated successfully",
            "synced_tables": updated_related_tables,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        cursor.close()
        conn.close()

@router.delete("/delete/{stud_id}", dependencies=[Depends(require_roles("admin"))])
def delete_student(stud_id: str):
    """Archive student snapshot, then remove the live rows."""
    conn = database.get_db_connection()
    conn.autocommit = False
    cursor = conn.cursor(dictionary=True)
    try:
        ensure_deleted_student_archive_table(cursor)

        # Check if student exists
        cursor.execute("SELECT Stud_Name FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        student_row = cursor.fetchone()
        if not student_row:
            raise HTTPException(status_code=404, detail="Student not found")

        archive_payload = _build_student_archive_payload(cursor, stud_id)
        if not archive_payload.get("student"):
            raise HTTPException(status_code=404, detail="Student not found")

        cursor.execute(
            f"""
            INSERT INTO `{ARCHIVE_TABLE}` (Stud_ID, Stud_Name, Payload_JSON)
            VALUES (%s, %s, %s)
            """,
            (
                stud_id,
                student_row.get("Stud_Name"),
                json.dumps(archive_payload, default=str),
            ),
        )
        archive_id = cursor.lastrowid

        # Delete from every table that stores the student key, then remove the master row last.
        deleted_tables = _delete_student_related_rows(cursor, stud_id)
        cursor.execute("DELETE FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        if _table_exists(cursor, "StudDetails"):
            cursor.execute("DELETE FROM StudDetails WHERE Stud_ID = %s", (stud_id,))
            if cursor.rowcount:
                deleted_tables.append("StudDetails")

        conn.commit()
        fee_tables = sorted(
            table_name
            for table_name in set(deleted_tables)
            if table_name.lower().startswith(("fee", "print_fee", "tempfee"))
        )
        return {
            "success": True,
            "archive_id": archive_id,
            "message": (
                f"Student {stud_id} and all linked live records, including fee dues "
                "and transactions, moved to archive. Undo is available."
            ),
            "deleted_tables": sorted(set(deleted_tables)),
            "deleted_fee_tables": fee_tables,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        cursor.close()
        conn.close()


@router.post("/restore/{archive_id}", dependencies=[Depends(require_roles("admin"))])
def restore_student(archive_id: int):
    """Restore a student from the delete archive."""
    conn = database.get_db_connection()
    conn.autocommit = False
    cursor = conn.cursor(dictionary=True)
    try:
        ensure_deleted_student_archive_table(cursor)
        cursor.execute(
            f"""
            SELECT Archive_ID, Stud_ID, Stud_Name, Payload_JSON, Is_Restored
            FROM `{ARCHIVE_TABLE}`
            WHERE Archive_ID = %s
            """,
            (archive_id,),
        )
        archive_row = cursor.fetchone()
        if not archive_row:
            raise HTTPException(status_code=404, detail="Archived delete record not found")
        if int(archive_row.get("Is_Restored") or 0) == 1:
            raise HTTPException(status_code=409, detail="This delete has already been restored")

        payload = json.loads(archive_row.get("Payload_JSON") or "{}")
        stud_id = archive_row.get("Stud_ID")
        student_rows = payload.get("studfulldetails") or []
        if not student_rows:
            raise HTTPException(status_code=400, detail="Archive payload is incomplete")

        cursor.execute("SELECT 1 FROM studfulldetails WHERE Stud_ID = %s", (stud_id,))
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail=f"Student {stud_id} already exists in live records")

        from subscription_policy import require_capacity
        require_capacity(cursor, 'students', len(student_rows))
        restore_order = ["studfulldetails", "StudDetails"]
        restored_tables: list[str] = []

        for table_name in restore_order:
            if not _table_exists(cursor, table_name):
                continue
            for row in payload.get(table_name) or []:
                _insert_row(cursor, table_name, row)
            if payload.get(table_name):
                restored_tables.append(table_name)

        for table_name, rows in payload.items():
            if table_name in {"student", "studfulldetails", "StudDetails"}:
                continue
            if not _table_exists(cursor, table_name):
                continue
            for row in rows or []:
                _insert_row(cursor, table_name, row)
            if rows:
                restored_tables.append(table_name)

        cursor.execute(
            f"""
            UPDATE `{ARCHIVE_TABLE}`
            SET Is_Restored = 1, Restored_At = CURRENT_TIMESTAMP
            WHERE Archive_ID = %s
            """,
            (archive_id,),
        )

        conn.commit()
        return {
            "success": True,
            "stud_id": stud_id,
            "message": f"Student {stud_id} restored from archive.",
            "restored_tables": sorted(set(restored_tables)),
        }
    except HTTPException:
        conn.rollback()
        raise
    except json.JSONDecodeError:
        conn.rollback()
        raise HTTPException(status_code=500, detail="Archived student payload is corrupted")
    except Exception as e:
        conn.rollback()
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        cursor.close()
        conn.close()
