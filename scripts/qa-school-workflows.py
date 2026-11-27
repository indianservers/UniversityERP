"""Exercise real authenticated school APIs; metadata is explicitly not counted."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import importlib.util
import json
from pathlib import Path
import statistics
import threading
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

spec = importlib.util.spec_from_file_location("qa_setup", Path(__file__).with_name("qa-ten-schools.py"))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
from AddStudent import StudentPayload

STATE = setup.STATE
YEAR = "2026-27"
BASE = "http://127.0.0.1:8010"
LEDGER = STATE / "operations.jsonl"
LEDGER_LOCK = threading.Lock()


class School:
    def __init__(self, number, password):
        self.number = number
        self.host = f"school{number:02d}.localhost"
        self.password = password
        self.cookie = ""
        self.done = set()
        if LEDGER.exists():
            for line in LEDGER.read_text().splitlines():
                entry = json.loads(line)
                if entry["school"] == number and entry["verified"]:
                    self.done.add(entry["key"])

    def call(self, key, method, path, data=None, kind="workflow", expected=200, check=None, form=False, resume=True):
        if resume and key in self.done:
            return None
        body = (urlencode(data).encode() if form else json.dumps(data).encode()) if data is not None else None
        headers = {"Host": self.host, "Content-Type": "application/x-www-form-urlencoded" if form else "application/json"}
        if self.cookie:
            headers["Cookie"] = self.cookie
        started = time.perf_counter()
        try:
            response = urlopen(Request(BASE + path, data=body, method=method, headers=headers), timeout=120)
        except HTTPError as error:
            response = error
        status = response.code
        raw = response.read().decode()
        try:
            result = json.loads(raw)
        except ValueError:
            result = {"raw": raw[:1000]}
        if path == "/api/auth/login" and status == 200:
            self.cookie = next((value.split(";", 1)[0] for value in response.headers.get_all("Set-Cookie", []) if value.startswith("erp_token=") and not value.startswith('erp_token=""')), "")
        verified = (status in expected if isinstance(expected, tuple) else status == expected) and (check(result) if check else True)
        entry = {"school": self.number, "key": key, "kind": kind, "method": method, "path": path, "status": status, "ms": round((time.perf_counter()-started)*1000, 2), "verified": bool(verified)}
        if not verified:
            entry["error"] = str(result)[:1500]
        with LEDGER_LOCK:
            with LEDGER.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps(entry) + "\n")
        if not verified:
            raise RuntimeError(f"School {self.number:02d} {key}: HTTP {status}: {entry.get('error')}")
        self.done.add(key)
        return result

    def login(self, username="qa_admin"):
        return self.call("login-"+username, "POST", "/api/auth/login", {"username":username,"password":self.password}, kind="auth", resume=False)

    def metadata(self):
        self.call("profile", "POST", "/api/admin/school-profile", {"school_name":f"QA School {self.number:02d}", "sub_line":"Local acceptance test campus", "address_line1":f"{self.number} Test Campus Road", "address_line2":"Hyderabad", "address_line3":"Telangana 500001", "contact_info":f"qa{self.number:02d}@example.invalid | 9000000000", "attendance_mode":"period_wise", "receipt_note":"TEST RECEIPT — no real money collected"},kind="metadata",form=True)
        settings = [("academicyears", {"AcademicYears":YEAR}), ("medium",{"Medium":"English"}), ("mothertongue",{"MT":"Telugu"}), ("nationality",{"Nation":"Indian"}), ("firstlanguage",{"FL":"English"}), ("secondlanguage",{"SL":"Telugu"}), ("categories",{"Catogery":"General"}), ("religion",{"Religion":"Not specified"}), ("seattype",{"Seattype":"Regular"})]
        for kind, data in settings:
            self.call("setting-"+kind,"POST","/api/admin/settings/"+kind,{"data":data},kind="metadata")
        self.call("current-year","POST","/api/admin/currentAcademicYear",{"data":{"AcademicYear":YEAR}},kind="metadata")
        for grade in (6,7,8):
            course = f"Class {grade}"
            self.call(f"course-{grade}","POST","/api/admin/settings/courses",{"data":{"Course":course,"Show":1}},kind="metadata")
            for section in ("A","B"):
                self.call(f"section-{grade}-{section}","POST","/api/admin/settings/sections",{"data":{"Course":course,"Section":section}},kind="metadata")
            for term, amount in [("Term 1",9000),("Term 2",6000)]:
                self.call(f"fee-{grade}-{term}","POST","/api/feepayment/add-structure-item",{"course":course,"fee_type":term,"amount":amount,"academic_year":YEAR,"seat_type":"ALL"},kind="metadata")

    def students(self):
        for grade in (6,7,8):
            for section in ("A","B"):
                for index in range(1,12):
                    student_id = f"C{grade}{section}{index:02d}"
                    payload = {key:"" for key, field in StudentPayload.model_fields.items() if field.is_required()}
                    payload.update(StudId=student_id, StudAdmno=f"ADM{student_id}", StudName=f"QA{self.number:02d} Student {student_id}", StudSecondName="Test", StudSurName="Synthetic", StudCourse=f"Class {grade}", StudSection=section, StudSex="Male" if index%2 else "Female", Studdobst="2014-06-01", Studdojst="2026-06-01", Studbloodgroup="O+", StudFatherName=f"QA Father {index:02d}", StudMotherName=f"QA Mother {index:02d}", StudFatherQualification="Graduate", StudFatherOccupation="Test occupation", StudMotherQualification="Graduate", StudMotherOccupation="Test occupation", StudAnnIncome=300000, Studmothertongue="Telugu", Studnationality="Indian", Studreligion="Not specified", Studcaste="General", Studcategory="General", Studresdorno=str(index), StudresStreet="Test Street", Studrescity="Hyderabad", Studresdist="Hyderabad", StudMobile="9000000000", Studemail=f"student{student_id.lower()}@example.invalid", StudFirstLang="English", StudSecondLang="Telugu", Studmedium="English", Studprivate=0, StudHostler=0, Studrating=3, StudRemarks="Synthetic local QA student", StudSeatType="Regular", Batch=YEAR)
                    self.call("add-"+student_id,"POST","/api/addStudent/save",payload,check=lambda result:result.get("success") is True)
        print(f"School {self.number:02d}: 66 students created across three classes / two sections",flush=True)

    def fees_and_search(self):
        for grade in (6,7,8):
            for section in ("A","B"):
                for index in range(1,12):
                    sid=f"C{grade}{section}{index:02d}"
                    self.call("pay-"+sid,"POST","/api/feepayment/process-payment",{"stud_id":sid,"course":f"Class {grade}","section":section,"academic_year":YEAR,"date":"2026-11-05","time":"10:00:00","paid_by":"QA Parent","payment_mode":"Cash","details":"Synthetic QA payment; no real funds","fine_amount":0,"fine_type":"","payments":[{"fee_type":"Term 1","amount":1000}]})
                    self.call("search-"+sid,"POST","/api/search/students",{"Query":sid},check=lambda result: result.get("total_count")==1 and result["data"][0].get("Stud_Name", "").startswith(f"QA{self.number:02d}"))
                    self.call("transactions-"+sid,"GET","/api/feepayment/transactions-list?"+urlencode({"stud_id":sid,"academic_year":YEAR}),check=lambda result:len(result.get("transactions",[]))==1)
        print(f"School {self.number:02d}: 66 payments, 66 student searches, 66 transaction searches verified",flush=True)

    def attendance(self):
        for grade in (6,7,8):
            for section in ("A","B"):
                for day in (2,3,4):
                    # API accepts the roman-numeral periods a student missed.
                    periods = {f"C{grade}{section}{day:02d}":["I","II","III","IV","V","VI","VII","VIII"]}
                    self.call(f"attendance-v2-{grade}-{section}-{day}","POST","/api/student-attendance/save",{"course":f"Class {grade}","section":section,"academic_year":YEAR,"on_date":f"2026-11-{day:02d}","is_working_day":True,"student_periods":periods,"hours":8})

    def exam_reports(self):
        exam="Midterm QA"
        for grade in (6,7,8):
            course=f"Class {grade}"
            self.call(f"exam-{grade}","POST","/api/exams/add",{"course":course,"academic_year":YEAR,"exam":exam},kind="metadata")
            self.call(f"papers-{grade}","PUT","/api/exams/save-papers",{"course":course,"academic_year":YEAR,"exam":exam,"total_papers":3,"papers":[{"index":i,"name":name,"max":100,"pass_mark":35} for i,name in enumerate(["English","Mathematics","Science"],1)]},kind="metadata")
            for label, low, high in [("A",80,100),("B",60,79.99),("C",35,59.99),("F",0,34.99)]:
                self.call(f"grade-{grade}-{label}","POST","/api/grades/upsert",{"course":course,"academic_year":YEAR,"exam":exam,"grade":label,"min_value":low,"max_value":high,"remark":"QA grading rule"},kind="metadata")
            for section in ("A","B"):
                scope=urlencode({"course":course,"section":section,"exam":exam,"academic_year":YEAR})
                self.call(f"provision-marks-{grade}-{section}","POST","/api/marks/provision?"+scope)
                marks=self.call(f"marks-read-{grade}-{section}","GET","/api/marks/list?"+scope,resume=False)
                setup.save(STATE/f"marks-response-{self.number:02d}-{grade}-{section}.json",marks)
                entries=[{"id":row["id"],"version":row["version"],"marks":{"mark1":78,"mark2":85,"mark3":91},"absents":{}} for row in marks["marks"]]
                self.call(f"marks-save-{grade}-{section}","PUT","/api/marks/save",{"entries":entries})
                for index in (1,2):
                    sid=f"C{grade}{section}{index:02d}"
                    def valid_report(result):
                        attendance=result["attendance"]
                        return attendance["total_working_days"]==3 and attendance["total_present_days"]==(3 if index==1 else 2) and result["exam_reports"][0]["student_total"]==254 and result["exam_reports"][0]["student_rank"]==1
                    report=self.call("report-v2-"+sid,"POST","/api/progress-report/generate",{"course":course,"section":section,"stud_id":sid,"academic_year":YEAR,"exams":[exam]},check=valid_report,resume=False)
                    setup.save(STATE/f"report-{self.number:02d}-{sid}.json",report)

    def users(self):
        for role,pages in [("faculty",["SearchStudent.html","StudentAttendance.html"]),("cashier",["SearchStudent.html","FeePayment.html","FeeReports.html"]),("examsmanager",["SearchStudent.html","MasteringMarks.html","ProgressReport.html"])]:
            username="qa_"+role
            self.call("create-"+username,"POST","/api/users/admin/create",{"username":username,"password":self.password,"role":role},kind="metadata")
            self.call("pages-"+username,"PUT",f"/api/users/admin/{username}/access",{"pages":pages},kind="metadata")
        for role in ("faculty","cashier","examsmanager"):
            self.login("qa_"+role)
            self.call("role-"+role,"GET","/api/auth/verify",kind="rbac",check=lambda result:result["role"]==role,resume=False)
            self.call("search-as-"+role,"POST","/api/search/students",{"Query":"C6A01"},kind="rbac",check=lambda result:result["total_count"]==1,resume=False)
            self.call("deny-users-"+role,"GET","/api/users/admin/list",kind="rbac",expected=403,resume=False)
            if role=="faculty":
                self.call("faculty-attendance-read","GET","/api/student-attendance/monthly?"+urlencode({"course":"Class 6","section":"A","academic_year":YEAR}),kind="rbac",resume=False)
                self.call("faculty-attendance-save","POST","/api/student-attendance/save",{"course":"Class 6","section":"A","academic_year":YEAR,"on_date":"2026-11-02","is_working_day":True,"student_periods":{"C6A02":["I","II","III","IV","V","VI","VII","VIII"]},"hours":8},kind="rbac")
                self.call("deny-faculty-fees","GET","/api/feepayment/summary?stud_id=C6A01&academic_year="+YEAR,kind="rbac",expected=403,resume=False)
            elif role=="cashier":
                self.call("cashier-fee-read","GET","/api/feepayment/summary?stud_id=C6A01&academic_year="+YEAR,kind="rbac",resume=False)
                self.call("deny-cashier-exams","POST","/api/exams/add",{"course":"Class 6","academic_year":YEAR,"exam":"Unauthorized Exam"},kind="rbac",expected=403,resume=False)
            else:
                self.call("exam-user-report","POST","/api/progress-report/generate",{"course":"Class 6","section":"A","stud_id":"C6A02","academic_year":YEAR,"exams":["Midterm QA"]},kind="rbac",check=lambda result:result["exam_reports"][0]["student_total"]==254,resume=False)
        self.login()

    def run(self):
        self.login()
        self.metadata()
        self.students()
        self.fees_and_search()
        self.attendance()
        self.exam_reports()
        self.users()
        print(f"School {self.number:02d}: attendance, marks, reports and three non-admin roles verified",flush=True)


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--school",type=int,default=1)
    parser.add_argument("--all",action="store_true")
    args=parser.parse_args()
    manifest=json.loads((STATE/"manifest.json").read_text())
    for school in range(1,11) if args.all else [args.school]:
        School(school,manifest["password"]).run()
