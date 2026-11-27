from fastapi import APIRouter, HTTPException, Query
from database import get_cached_setup_data, get_db_connection
from typing import Optional

router = APIRouter()

@router.get("/api/classwise/filters")
def get_classwise_filters():
    """Returns available courses and sections for the Classwise View."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        setup_cache = get_cached_setup_data(conn)
        courses = setup_cache.get("courses") or []
        sections_map = setup_cache.get("sections_by_course") or {}
        return {"status": "success", "courses": courses, "sections": sections_map}
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'conn' in locals() and conn: conn.close()

@router.get("/api/classwise/students")
def get_classwise_students(course: str = Query(...), section: Optional[str] = Query(None)):
    """Returns a dense list of students for the interactive grid preview."""
    conn = get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        cursor = conn.cursor(dictionary=True)
        
        if section:
            # If section is provided
            cursor.execute("""
                SELECT Stud_ID, Stud_Name, Sex, Section, Father_Name, MobileNumber, PEN, APAAR_Number,
                       Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number,
                       Res_Door_no, Res_Street, Res_City, Category, 
                       Nationality, AdmnNo, Doj, Religion
                FROM studfulldetails
                WHERE Course = %s AND Section = %s AND COALESCE(Deactive, 0) = 0
                ORDER BY Stud_Name
            """, (course, section))
        else:
            # Fallback if section isn't strictly used
            cursor.execute("""
                SELECT Stud_ID, Stud_Name, Sex, Section, Father_Name, MobileNumber, PEN, APAAR_Number,
                       Student_Aadhar_Number, Father_Aadhar_Number, Mother_Aadhar_Number,
                       Res_Door_no, Res_Street, Res_City, Category, 
                       Nationality, AdmnNo, Doj, Religion
                FROM studfulldetails
                WHERE Course = %s AND COALESCE(Deactive, 0) = 0
                ORDER BY Stud_Name
            """, (course,))
            
        rows = cursor.fetchall()
        
        # Clean up data into a consistent payload
        students = []
        for r in rows:
            # Compile partial address fields into an array or single string securely
            address_parts = filter(None, [r.get("Res_Door_no"), r.get("Res_Street"), r.get("Res_City")])
            address = ", ".join([str(p).strip() for p in address_parts])
            
            students.append({
                "Stud_ID": r.get("Stud_ID"),
                "AdmnNo": r.get("AdmnNo"),
                "Section": r.get("Section"),
                "PEN": r.get("PEN"),
                "APAAR_Number": r.get("APAAR_Number"),
                "Student_Aadhar_Number": r.get("Student_Aadhar_Number"),
                "Father_Aadhar_Number": r.get("Father_Aadhar_Number"),
                "Mother_Aadhar_Number": r.get("Mother_Aadhar_Number"),
                "Stud_Name": r.get("Stud_Name"),
                "Sex": r.get("Sex"),
                "Father_Name": r.get("Father_Name"),
                "MobileNumber": r.get("MobileNumber"),
                "Mobile": r.get("MobileNumber"),
                "Mobile_No": r.get("MobileNumber"),
                "mobile": r.get("MobileNumber"),
                "Address": address if address else "Not provided",
                "Category": r.get("Category"),
                "DOJ": str(r.get("Doj")) if r.get("Doj") else None,
                "Nationality": r.get("Nationality"),
                "Religion": r.get("Religion")
            })
            
        return {"status": "success", "total_count": len(students), "data": students}
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if 'cursor' in locals() and cursor: cursor.close()
        if 'conn' in locals() and conn: conn.close()
