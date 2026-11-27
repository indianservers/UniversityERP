"""Guarded synthetic QA snapshot/cleanup; never operates on an existing school database."""
import hashlib,json,runpy,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
runpy.run_path(str(root/"scripts"/"serve-inventory-cash-qa.py"),run_name="calendar_qa_setup")
import database
registry=json.loads((root/"artifacts"/"inventory-cash-tenants.json").read_text())
target=registry["tenants"][0]["tenant_id"]
assert target.startswith("qa_") and database.refresh_db_config()["host"] in ("localhost","127.0.0.1")
conn=database.get_provisioning_connection(target)
try:
 c=conn.cursor(dictionary=True)
 if sys.argv[1]=="cleanup":
  if len(sys.argv)>2:
   start=int(sys.argv[2]);assert 2095<=start<=2198
   c.execute("DELETE FROM institute_working_days WHERE on_date >= %s AND on_date < %s AND course IN ('','Class 1','Class 2','Class 6')",(f"{start}-06-01",f"{start+1}-06-01"))
   c.execute("DELETE FROM attendance_monthlyattendance_course WHERE AcademicYear=%s AND Course IN ('__INSTITUTE__','Class 1','Class 2','Class 6')",(f"{start}-{str(start+1)[-2:]}",))
  else:
   c.execute("DELETE FROM institute_working_days WHERE on_date >= '2095-06-01' AND on_date < '2097-06-01' AND course IN ('','Class 1','Class 2','Class 6')")
   c.execute("DELETE FROM attendance_monthlyattendance_course WHERE AcademicYear IN ('2095-96','2096-97') AND Course IN ('__INSTITUTE__','Class 1','Class 2','Class 6')")
  conn.commit()
  print("Synthetic calendar QA entries removed")
 else:
  result={}
  for table in ['stud_attendance_course','stud_attendance_abscents','attendance_monthlyattendance_student','facultyattendance','facultyattendancemonth','attendance_monthlyattendance_course']:
   c.execute(f"SELECT * FROM `{table}`" + (" WHERE AcademicYear NOT IN ('2095-96','2096-97','2098-99')" if table=='attendance_monthlyattendance_course' else ''))
   data=sorted(json.dumps(row,sort_keys=True,default=str) for row in c.fetchall())
   result[table]={"rows":len(data),"hash":hashlib.sha256(json.dumps(data).encode()).hexdigest()}
  print(json.dumps(result))
 c.close()
finally:conn.close()
