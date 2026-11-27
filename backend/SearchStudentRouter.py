from fastapi import APIRouter, HTTPException, Query, Body
from database import get_db_connection
from typing import Optional, List, Dict, Any

router = APIRouter()

@router.get("/api/search/filters")
def get_search_filters():
    """Returns all necessary filter options for the search page."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        cursor = conn.cursor(dictionary=True)
        filters = {}

        # Courses
        cursor.execute("SELECT DISTINCT Course FROM primarydata_courses WHERE `Show` = 1 ORDER BY Course")
        filters["courses"] = [r["Course"] for r in cursor.fetchall() if r.get("Course")]

        # Sections - grouped by course for better UX but we can also just return all
        cursor.execute("SELECT DISTINCT Section FROM primarydata_sections ORDER BY Section")
        filters["sections"] = [r["Section"] for r in cursor.fetchall() if r.get("Section")]

        # Seat Types
        cursor.execute("SELECT DISTINCT SeatType FROM primarydata_seattype ORDER BY SeatType")
        filters["seat_types"] = [r["SeatType"] for r in cursor.fetchall() if r.get("SeatType")]

        # Categories
        cursor.execute("SELECT DISTINCT Catogery FROM primarydata_category ORDER BY Catogery")
        filters["categories"] = [r["Catogery"] for r in cursor.fetchall() if r.get("Catogery")]

        # SubCategories
        cursor.execute("SELECT DISTINCT SubCategery FROM primarydata_subcat ORDER BY SubCategery")
        filters["sub_categories"] = [r["SubCategery"] for r in cursor.fetchall() if r.get("SubCategery")]

        # Blood Groups
        # These might be hardcoded or in a table. In legacy it was just a combo. 
        # Let's try to get them from existing student data if no table exists.
        cursor.execute("SELECT DISTINCT BloodGroup FROM studfulldetails WHERE BloodGroup IS NOT NULL AND BloodGroup != ''")
        filters["blood_groups"] = [r["BloodGroup"] for r in cursor.fetchall() if r.get("BloodGroup")]

        return {"status": "success", "filters": filters}
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()

@router.post("/api/search/students")
def search_students(filters: Dict[str, Any] = Body(...)):
    """
    Search students based on multiple filters.
    Legacy Logic Replication:
    - AdmnNo, Stud_ID, Course, Section, Seattype, Sex, Hostler, Category, SubCategory, BloodGroup (Exact)
    - Stud_Name, SecondName, SurName, Phone, Village, Batch (Like)
    """
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        
        cursor.execute("SHOW COLUMNS FROM studfulldetails LIKE 'Deactive'")
        has_deactive_column = cursor.fetchone() is not None
        try:
            cursor.fetchall()
        except Exception:
            pass

        base_query = "SELECT * FROM studfulldetails WHERE 1=1"
        student_status = str(filters.get("Student_Status") or "active").lower()
        if has_deactive_column:
            if student_status == "inactive":
                base_query += " AND COALESCE(Deactive, 0) <> 0"
            elif student_status != "all":
                base_query += " AND COALESCE(Deactive, 0) = 0"
        params = []

        quick_query = str(filters.get("Query") or filters.get("query") or "").strip()
        if quick_query:
            quick_like = f"%{quick_query}%"
            base_query += """
                AND (
                    Stud_ID = %s
                    OR AdmnNo = %s
                    OR Stud_Name LIKE %s
                    OR SecondName LIKE %s
                    OR SurName LIKE %s
                    OR Father_Name LIKE %s
                    OR Mother_Name LIKE %s
                    OR MobileNumber LIKE %s
                    OR Res_Phone_Number LIKE %s
                    OR OfficePhone_Number LIKE %s
                    OR PEN LIKE %s
                    OR APAAR_Number LIKE %s
                    OR Student_Aadhar_Number LIKE %s
                )
            """
            params.extend([
                quick_query,
                quick_query,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
                quick_like,
            ])

        # Exact Match Filters
        mapping_exact = {
            "AdmnNo": "AdmnNo",
            "Stud_ID": "Stud_ID",
            "Course": "Course",
            "Section": "Section",
            "Seattype": "Seattype",
            "Seat_Type": "Seattype",
            "Sex": "Sex",
            "Category": "Category",
            "SubCategory": "SubCategory",
            "BloodGroup": "BloodGroup"
        }

        for key, db_col in mapping_exact.items():
            if filters.get(key):
                value = filters[key]
                if isinstance(value, list):
                    values = list(dict.fromkeys(item for item in value if item is not None and item != ""))
                    if values:
                        base_query += f" AND {db_col} IN ({', '.join(['%s'] * len(values))})"
                        params.extend(values)
                else:
                    base_query += f" AND {db_col} = %s"
                    params.append(value)

        # OR within a filter, AND across filters. Keep legacy scalar requests valid.
        hostler = filters.get("Hostler")
        if hostler is not None:
            values = hostler if isinstance(hostler, list) else [hostler]
            values = list(dict.fromkeys(
                1 if str(value).lower() in ("true", "1", "yes") else 0
                for value in values if value is not None and value != ""
            ))
            if values:
                base_query += f" AND Hostler IN ({', '.join(['%s'] * len(values))})"
                params.extend(values)

        # Like Match Filters
        mapping_like = {
            "Stud_Name": "Stud_Name",
            "SecondName": "SecondName",
            "SurName": "SurName",
            "PEN": "PEN",
            "APAAR_Number": "APAAR_Number",
            "Student_Aadhar_Number": "Student_Aadhar_Number",
            "Father_Aadhar_Number": "Father_Aadhar_Number",
            "Mother_Aadhar_Number": "Mother_Aadhar_Number",
            "Father_Name": "Father_Name",
            "Mother_Name": "Mother_Name",
            "Batch": "Batch",
            "Village": "Res_City"
        }

        for key, db_col in mapping_like.items():
            if filters.get(key):
                base_query += f" AND {db_col} LIKE %s"
                params.append(f"%{filters[key]}%")

        # Phone Filter (Or condition across multiple columns)
        if filters.get("Phone"):
            p = f"%{filters['Phone']}%"
            base_query += " AND (OfficePhone_Number LIKE %s OR Res_Phone_Number LIKE %s OR MobileNumber LIKE %s)"
            params.extend([p, p, p])

        cursor.execute(base_query, tuple(params))
        rows = cursor.fetchall()

        # Format rows for ag-grid
        students = []
        for r in rows:
            # Address Formatting (Matches legacy logic of concatenating 4 lines)
            addr = filter(None, [r.get("Res_Door_no"), r.get("Res_Street"), r.get("Res_City"), r.get("Res_State")])
            address_str = ", ".join([str(p).strip() for p in addr])

            students.append({
                "Stud_ID": r.get("Stud_ID"),
                "Deactive": r.get("Deactive", 0),
                "AdmnNo": r.get("AdmnNo"),
                "Stud_Name": r.get("Stud_Name"),
                "Father_Name": r.get("Father_Name"),
                "Mother_Name": r.get("Mother_Name"),
                "Course": r.get("Course"),
                "Section": r.get("Section"),
                "Sex": r.get("Sex"),
                "Hostler": "Yes" if r.get("Hostler") else "No",
                "Seat_Type": r.get("Seattype"),
                "Category": r.get("Category"),
                "Sub_Category": r.get("SubCategory"),
                "Blood_Group": r.get("BloodGroup"),
                "DOB": str(r.get("Dob")) if r.get("Dob") else None,
                "DOJ": str(r.get("Doj")) if r.get("Doj") else None,
                "MobileNumber": r.get("MobileNumber"),
                "Mobile": r.get("MobileNumber"),
                "Mobile_No": r.get("MobileNumber"),
                "mobile": r.get("MobileNumber"),
                "Landline": r.get("Res_Phone_Number"),
                "Address": address_str
            })

        return {"status": "success", "total_count": len(students), "data": students}

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()
