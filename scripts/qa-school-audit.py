"""Read-only final reconciliation against every database in this local QA run."""
import importlib.util
import json
from pathlib import Path

spec=importlib.util.spec_from_file_location("workflows",Path(__file__).with_name("qa-school-workflows.py"))
w=importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
config=w.setup.configure()
manifest=json.loads((w.STATE/"manifest.json").read_text())
events=[json.loads(line) for line in w.LEDGER.read_text().splitlines()]
schools=[]
for number,school in enumerate(manifest["schools"],1):
    connection=w.setup.database.mysql.connector.connect(**{**{key:config[key] for key in ("host","port","user","password")},"database":school["tenant_id"]})
    try:
        cursor=connection.cursor(dictionary=True)
        cursor.execute("SELECT Course,Section,COUNT(*) AS students FROM studfulldetails GROUP BY Course,Section ORDER BY Course,Section")
        sections=cursor.fetchall()
        assert len(sections)==6 and all(row["students"]==11 for row in sections)
        cursor.execute("SELECT COUNT(*) AS transactions,COUNT(DISTINCT Fee_Reciept_No) AS receipts,SUM(Amount_Paid) AS collected FROM fees_feestransactions")
        fees=cursor.fetchone()
        assert fees["transactions"]==75 and fees["receipts"]==75 and fees["collected"]==80000,fees
        cursor.execute("SELECT COUNT(*) AS invalid FROM (SELECT f.Stud_ID,f.Type,f.Amount-COALESCE(p.paid,0) AS balance FROM fees_studentfeesstructure f LEFT JOIN (SELECT Stud_ID,Type,SUM(Amount_Paid) AS paid FROM fees_feestransactions WHERE AcademicYear='2026-27' GROUP BY Stud_ID,Type) p ON p.Stud_ID=f.Stud_ID AND p.Type=f.Type WHERE f.AcademicYear='2026-27') b WHERE balance<0")
        assert cursor.fetchone()["invalid"]==0
        cursor.execute("SELECT COUNT(*) AS marks, MIN(`Paper-1`+`Paper-2`+`Paper-3`) AS minimum_total,MAX(`Paper-1`+`Paper-2`+`Paper-3`) AS maximum_total FROM Exams_Marks WHERE AcademicYear='2026-27'")
        marks=cursor.fetchone()
        assert marks["marks"]==66 and marks["minimum_total"]==254 and marks["maximum_total"]==254,marks
        cursor.execute("SELECT I,II FROM stud_attendance_abscents WHERE Stud_Id='C6A03' AND On_Date='2026-11-02' AND AcademicYear='2026-27'")
        partial=cursor.fetchone()
        assert partial and partial["I"]==1 and partial["II"]==0,partial
        cursor.execute("SELECT school_name,address_line1,contact_info FROM school_profile WHERE id=1")
        profile=cursor.fetchone()
        assert profile["school_name"]==f"QA School {number:02d}" and profile["address_line1"] and profile["contact_info"]
        workflows={entry["key"] for entry in events if entry["school"]==number and entry["kind"]=="workflow" and entry["verified"] and not entry["key"].startswith("attendance-")}
        assert len(workflows)>=200,len(workflows)
        client=w.School(number,manifest["password"])
        client.login()
        report=client.call("final-report","POST","/api/progress-report/generate",{"course":"Class 6","section":"A","stud_id":"C6A02","academic_year":"2026-27","exams":["Midterm QA"]},kind="verification",resume=False)
        assert report["student"]["name"].startswith(f"QA{number:02d}") and report["attendance"]["total_working_days"]==3 and report["attendance"]["total_present_days"]==2
        assert report["exam_reports"][0]["student_total"]==254 and report["exam_reports"][0]["student_rank"]==1
        schools.append({"school":number,"tenant_id":school["tenant_id"],"students":66,"classes":3,"sections":sections,"fees":fees,"marks":marks,"verified_nonmetadata_operations":len(workflows),"progress_report_attendance":report["attendance"]["percentage"],"faculty_partial_absence":partial,"passed":True})
        print(f"School {number:02d}: 66 students, 75 receipts, 80000 collected, {len(workflows)} unique nonmetadata workflows; final checks passed",flush=True)
    finally:
        connection.close()
stress=json.loads((w.STATE/"stress-result.json").read_text())
assert stress["errors"]==[]
result={"schools":schools,"students":660,"receipts":750,"collected":800000,"stress_requests":stress["mixed_requests"],"concurrent_clients":stress["concurrency"],"stress_p95_ms":stress["p95_ms"],"passed":True}
w.setup.save(w.STATE/"final-audit.json",result)
print("Final ten-school database reconciliation passed",flush=True)
