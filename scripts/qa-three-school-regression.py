"""Fresh local-only API regression passes against three disposable QA tenants.

Uses the actual FastAPI app, signed logins and MySQL; no browser coverage is
claimed. External fee-message delivery is stubbed. Each pass creates distinct
fixtures and preserves its responses and failures for inspection.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import sys
import time
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
spec = importlib.util.spec_from_file_location("qa_setup", Path(__file__).with_name("qa-ten-schools.py"))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


def run(number, iteration):
    config = setup.configure()
    manifest = json.loads((setup.STATE / "manifest.json").read_text())
    tenant = manifest["schools"][number - 1]["tenant"]
    if not (tenant["settings"]["test_only"] and tenant["database_name"].startswith("qa_" + manifest["run"] + "_")):
        raise RuntimeError("Refusing a database outside the disposable local QA run")
    from fastapi.testclient import TestClient
    from main import app
    from AddStudent import StudentPayload
    from EditStudent import StudentUpdatePayload

    tag = f"R{number}{iteration}{time.time_ns() % 1000000000}"
    course = "E2E-" + tag
    sid = tag + "A"
    other_sid = tag + "B"
    year = "2026-27"
    client = TestClient(app, base_url=f"http://school{number:02d}.localhost", raise_server_exceptions=False)
    results = []
    captures = {}

    def case(name, method, path, data=None, expected=(200,), check=None, params=None, actor=None):
        started = time.perf_counter()
        c = actor or client
        response = c.request(method, path, json=data, params=params)
        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:1000]}
        ok = response.status_code in expected
        error = ""
        if ok and check:
            try:
                ok = bool(check(body))
            except Exception as exc:
                ok = False
                error = str(exc)
        results.append({"case": name, "status": response.status_code, "passed": ok,
                        "ms": round((time.perf_counter() - started) * 1000, 2),
                        **({"response": body, "error": error} if not ok else {})})
        captures[name] = body
        if not ok:
            print(f"FAIL school {number} pass {iteration}: {name}: {response.status_code} {str(body)[:220]}", flush=True)
        return body

    def get(name, path, params=None, check=None, expected=(200,), actor=None):
        return case(name, "GET", path, params=params, check=check, expected=expected, actor=actor)

    def post(name, path, data, expected=(200,), check=None, actor=None):
        return case(name, "POST", path, data, expected, check, actor=actor)

    def login(c, role, label):
        return post(label, "/api/auth/login", {"username": role, "password": manifest["password"]}, actor=c)

    def scope(**extra):
        return {"course": course, "section": "A", "academic_year": year, **extra}

    def summary(name, student=sid):
        return get(name, "/api/feepayment/summary", {"stud_id": student, "academic_year": year})

    def balance(body, head="Tuition"):
        return next(row["Balance"] for row in body["fee_data"] if row["FeeType"] == head)

    def payment(amount, **extra):
        return {"stud_id": sid, **scope(), "date": "2026-11-06", "time": "10:00:00",
                "paid_by": "Local QA parent", "payment_mode": "Cash", "details": tag + " synthetic; no funds",
                "fine_amount": 0, "fine_type": "", "payments": [{"fee_type": "Tuition", "amount": amount}], **extra}

    def marks(name):
        return get(name, "/api/marks/list", scope(exam="Assessment"))

    try:
        with patch("WhatsAppFees.enqueue_fee", return_value=None), patch("WhatsAppFees.dispatch_fee", return_value="disabled_for_local_qa"):
            anonymous = TestClient(app, base_url=str(client.base_url), raise_server_exceptions=False)
            get("anonymous denied", "/api/auth/verify", expected=(401,), actor=anonymous)
            post("invalid login rejected", "/api/auth/login", {"username": "qa_admin", "password": "invalid-qa-password"}, expected=(401,), actor=anonymous)
            login(client, "qa_admin", "admin login")
            get("admin identity", "/api/auth/verify", check=lambda b: b["role"] == "admin" and b["username"] == "qa_admin")
            get("school brand isolated", "/api/admin/school-profile", check=lambda b: f"{number:02d}" in json.dumps(b))
            foreign = TestClient(app, base_url=f"http://school{number % 3 + 1:02d}.localhost", raise_server_exceptions=False)
            foreign.headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in client.cookies.items())
            get("foreign school session denied", "/api/auth/verify", expected=(403,), actor=foreign)

            post("class create", "/api/admin/settings/courses", {"data": {"Course": course, "Show": 1}})
            for section in ("A", "B"):
                post("section create " + section, "/api/admin/settings/sections", {"data": {"Course": course, "Section": section}})
            for head, amount in (("Tuition", 100), ("Transport", 50)):
                data = {"course": course, "academic_year": year, "fee_type": head, "amount": amount, "seat_type": "ALL"}
                post("fee head create " + head, "/api/feepayment/add-structure-item", data)
                post("fee duplicate rejected " + head, "/api/feepayment/add-structure-item", data, expected=(400, 409))
            post("negative fee rejected", "/api/feepayment/add-structure-item", {"course": course, "academic_year": year, "fee_type": "Invalid", "amount": -10}, expected=(400, 422))

            payload = {k: "" for k, f in StudentPayload.model_fields.items() if f.is_required()}
            payload.update(StudId=sid, StudAdmno="ADM-" + sid, StudName=f"QA{number:02d} O'Neil విద్యార్థి", StudCourse=course,
                           StudSection="A", StudSex="Male", Studdobst="2014-06-01", Studdojst="2026-06-01",
                           StudAnnIncome=0, Studprivate=0, StudHostler=0, Studrating=3, StudMobile="", Studemail="",
                           StudSeatType="Regular", Batch=year, AcademicDetails=[])
            post("student create", "/api/addStudent/save", payload, check=lambda b: b.get("success") is True)
            post("duplicate student rejected", "/api/addStudent/save", payload, expected=(400, 409))
            post("duplicate admission rejected", "/api/addStudent/save", {**payload, "StudId": tag + "DUP"}, expected=(400, 409))
            post("missing required student fields", "/api/addStudent/save", {"StudId": "INVALID"}, expected=(422,))
            post("second student create", "/api/addStudent/save", {**payload, "StudId": other_sid, "StudAdmno": "ADM-" + other_sid, "StudName": "QA second student"})
            get("student read and unicode", f"/api/editStudent/get/{sid}", check=lambda b: b["data"]["Stud_Name"] == payload["StudName"])
            post("student exact search", "/api/search/students", {"Query": sid}, check=lambda b: b["total_count"] == 1 and b["data"][0]["Stud_ID"] == sid)
            get("missing student returns 404", f"/api/editStudent/get/{tag}NONE", expected=(404,))
            update = {k: "" for k, f in StudentUpdatePayload.model_fields.items() if f.is_required()}
            update.update({k: v for k, v in payload.items() if k in StudentUpdatePayload.model_fields})
            update.update(AcademicDetails=[], StudName="QA edited student", StudRemarks="Local test correction")
            case("student update", "PUT", f"/api/editStudent/update/{sid}", update)
            get("student update persisted", f"/api/editStudent/get/{sid}", check=lambda b: b["data"]["Stud_Name"] == "QA edited student")
            update["StudSection"] = "B"
            case("section transfer", "PUT", f"/api/editStudent/update/{sid}", update)
            get("section transfer persisted", f"/api/editStudent/get/{sid}", check=lambda b: b["data"]["Section"] == "B")
            update["StudSection"] = "A"
            case("section transfer restored", "PUT", f"/api/editStudent/update/{sid}", update)

            get("fee structure read", "/api/feepayment/structure", {"course": course, "academic_year": year}, check=lambda b: len(b["structure"]) == 2)
            s = summary("fee assignment ledger")
            case("fee assigned total", "GET", "/api/feepayment/summary", params={"stud_id": sid, "academic_year": year}, check=lambda b: sum(r["Balance"] for r in b["fee_data"]) == 150)
            get("missing fee student returns 404", "/api/feepayment/summary", {"stud_id": tag + "NONE", "academic_year": year}, expected=(404,))
            concession = {"stud_id": sid, "course": course, "fee_type": "Tuition", "academic_year": year, "amount": 10}
            post("concession create", "/api/feepayment/add-concession", concession)
            rows = get("concession read", "/api/feepayment/concessions", {"stud_id": sid, "academic_year": year}, check=lambda b: len(b["concessions"]) == 1)
            cid = rows["concessions"][0]["id"]
            for amount in (0, -1, 1000):
                case(f"invalid concession update {amount}", "PUT", f"/api/feepayment/concession/{cid}", {"amount": amount}, expected=(400, 422))
            case("missing concession update", "PUT", "/api/feepayment/concession/2147483647", {"amount": 10}, expected=(404,))
            case("concession update", "PUT", f"/api/feepayment/concession/{cid}", {"amount": 20})
            get("concession reduces balance", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, check=lambda b: balance(b) == 80)
            post("excess concession rejected", "/api/feepayment/add-concession", {**concession, "amount": 1000}, expected=(400, 422))
            for amount in (0, -1):
                post(f"invalid concession {amount}", "/api/feepayment/add-concession", {**concession, "amount": amount}, expected=(400, 422))
            for amount in (0, -1, "invalid"):
                post(f"invalid payment {amount}", "/api/feepayment/process-payment", payment(amount), expected=(422,))
            post("empty payment rejected", "/api/feepayment/process-payment", payment(0, payments=[]), expected=(422,))
            post("negative fine rejected", "/api/feepayment/process-payment", payment(1, fine_amount=-1), expected=(422,))
            post("unassigned fee payment rejected", "/api/feepayment/process-payment", payment(1, payments=[{"fee_type": "Missing", "amount": 1}]), expected=(400,))
            post("wrong year payment rejected", "/api/feepayment/process-payment", payment(1, academic_year="2025-26"), expected=(400,))
            post("duplicate head aggregate overpayment rejected", "/api/feepayment/process-payment", payment(0, payments=[{"fee_type": "Tuition", "amount": 50}] * 2), expected=(400,))
            get("missing receipt returns 404", "/api/feepayment/receipt/2147483647", expected=(404,))
            post("excess payment rejected", "/api/feepayment/process-payment", payment(1000), expected=(400, 422))
            paid = post("partial payment", "/api/feepayment/process-payment", payment(30), check=lambda b: "receipt_no" in b)
            get("partial balance reconciles", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, check=lambda b: balance(b) == 50)
            get("receipt read", f"/api/feepayment/receipt/{paid['receipt_no']}", check=lambda b: sid in json.dumps(b))
            get("receipt reread stable", f"/api/feepayment/receipt/{paid['receipt_no']}", check=lambda b: sid in json.dumps(b))
            paid2 = post("settlement payment", "/api/feepayment/process-payment", payment(50))
            get("settled balance zero", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, check=lambda b: balance(b) == 0)
            get("receipts unique and ledger count", "/api/feepayment/transactions-list", {"stud_id": sid, "academic_year": year}, check=lambda b: len(b["transactions"]) == 2 and paid["receipt_no"] != paid2["receipt_no"])
            post("paid balance prevents repeat", "/api/feepayment/process-payment", payment(1), expected=(400, 422))
            get("other academic year separated", "/api/feepayment/summary", {"stud_id": sid, "academic_year": "2025-26"}, check=lambda b: not b["fee_data"] and not b["transaction_history"])
            refund = {"stud_id": sid, "fee_type": "Tuition", "amount": 10, "academic_year": year, "purpose": "Local QA", "details": tag, "remarks": "No actual funds", "date": "2026-11-06", "time": "10:00:00"}
            for amount in (0, -1):
                post(f"invalid refund {amount}", "/api/feepayment/process-refund", {**refund, "amount": amount}, expected=(422,))
            post("excess refund rejected", "/api/feepayment/process-refund", {**refund, "amount": 1000}, expected=(400,))
            post("missing student refund rejected", "/api/feepayment/process-refund", {**refund, "stud_id": tag + "NONE"}, expected=(404,))
            post("refund recorded", "/api/feepayment/process-refund", refund, check=lambda b: b.get("status") == "success")
            post("remaining refund capped", "/api/feepayment/process-refund", {**refund, "amount": 75}, expected=(400,))
            case("concession delete", "DELETE", f"/api/feepayment/concession/{cid}")
            get("concession delete restores balance", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, check=lambda b: balance(b) == 20)
            transactions = get("transaction list", "/api/feepayment/transactions-list", {"stud_id": sid, "academic_year": year})["transactions"]
            transaction_id = transactions[0]["ID"]
            case("payment cancellation", "DELETE", f"/api/feepayment/delete-transaction/{transaction_id}")
            get("cancelled payment restores balance", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, check=lambda b: balance(b) == 50)

            attendance = {**scope(), "on_date": "2026-11-05", "is_working_day": True, "hours": 8, "student_periods": {sid: ["I", "II"]}}
            get("attendance roster", "/api/student-attendance/students", scope(), check=lambda b: sid in json.dumps(b) and other_sid in json.dumps(b))
            post("attendance mixed save", "/api/student-attendance/save", attendance)
            get("attendance persisted", "/api/student-attendance/day", scope(on_date=attendance["on_date"]), check=lambda b: next(s for s in b["students"] if s["Stud_ID"] == sid)["absent_periods"] == ["I", "II"])
            post("attendance repeat save", "/api/student-attendance/save", attendance)
            post("attendance correction", "/api/student-attendance/save", {**attendance, "student_periods": {sid: ["I"]}})
            get("attendance correction persisted", "/api/student-attendance/day", scope(on_date=attendance["on_date"]), check=lambda b: next(s for s in b["students"] if s["Stud_ID"] == sid)["absent_periods"] == ["I"])
            get("monthly attendance read", "/api/student-attendance/monthly", scope(), check=lambda b: sid in json.dumps(b))
            get("attendance year separated", "/api/student-attendance/day", scope(on_date=attendance["on_date"], academic_year="2025-26"), check=lambda b: not b["is_working_day"])
            post("holiday removes register", "/api/student-attendance/save", {**attendance, "is_working_day": False, "student_periods": {}})
            get("holiday persisted", "/api/student-attendance/day", scope(on_date=attendance["on_date"]), check=lambda b: not b["is_working_day"])
            post("all present register", "/api/student-attendance/save", {**attendance, "student_periods": {}})
            get("all present persisted", "/api/student-attendance/day", scope(on_date=attendance["on_date"]), check=lambda b: b["is_working_day"] and all(not s["absent_periods"] for s in b["students"]))
            for hours in (0, 13):
                post(f"invalid attendance hours {hours}", "/api/student-attendance/save", {**attendance, "hours": hours}, expected=(422,))
                post(f"invalid attendance defaults {hours}", "/api/student-attendance/defaults", {"course": course, "section": "A", "hours": hours}, expected=(422,))
            post("empty attendance course rejected", "/api/student-attendance/save", {**attendance, "course": ""}, expected=(422,))
            post("invalid attendance date rejected", "/api/student-attendance/save", {**attendance, "on_date": "2026-02-30"}, expected=(400, 422))
            post("missing class attendance rejected", "/api/student-attendance/save", {**attendance, "course": tag + "NONE"}, expected=(404,))

            exam = {"course": course, "academic_year": year, "exam": "Assessment"}
            post("exam create", "/api/exams/add", exam)
            for empty_name in ("", "   "):
                post(f"empty exam name {empty_name!r} rejected", "/api/exams/add", {**exam, "exam": empty_name}, expected=(422,))
            post("duplicate exam rejected", "/api/exams/add", exam, expected=(400, 409))
            get("exam list", "/api/exams/list", {"course": course, "academic_year": year}, check=lambda b: "Assessment" in json.dumps(b))
            post("target exam create", "/api/exams/add", {**exam, "exam": "Target"})
            papers = {**exam, "total_papers": 2, "papers": [{"index": 1, "name": "English", "max": 100, "pass_mark": 35}, {"index": 2, "name": "Math", "max": 100, "pass_mark": 35}]}
            case("paper configuration save", "PUT", "/api/exams/save-papers", papers)
            get("paper configuration read", "/api/exams/papers", exam, check=lambda b: b["papers"][0]["name"] == "English")
            history = get("configuration history", "/api/exams/configuration-history", exam, check=lambda b: len(b["versions"]) >= 2)
            for label, paper in (("pass above max", {"index": 1, "name": "X", "max": 10, "pass_mark": 11}), ("negative max", {"index": 1, "name": "X", "max": -1, "pass_mark": 0}), ("invalid index", {"index": 13, "name": "X", "max": 100, "pass_mark": 35})):
                case("paper rejects " + label, "PUT", "/api/exams/save-papers", {**papers, "papers": [paper]}, expected=(422,))
            case("duplicate paper index rejected", "PUT", "/api/exams/save-papers", {**papers, "papers": [papers["papers"][0]] * 2}, expected=(422,))
            case("empty paper list rejected", "PUT", "/api/exams/save-papers", {**papers, "papers": []}, expected=(422,))
            for count in (-1, 13):
                case(f"invalid total papers {count}", "PUT", "/api/exams/set-total-papers", {"course": course, "academic_year": year, "total_papers": count}, expected=(400, 422))
            case("apply selected exams", "PUT", "/api/exams/save-papers", {**papers, "target_exams": ["Assessment", "Target"]}, check=lambda b: b["exams_updated"] == 2)
            get("selected target updated", "/api/exams/papers", {**exam, "exam": "Target"}, check=lambda b: b["papers"][1]["name"] == "Math")
            case("invalid targets rejected", "PUT", "/api/exams/save-papers", {**papers, "target_exams": ["Missing"]}, expected=(422,))
            post("baseline configuration restore", "/api/exams/restore-configuration", {**exam, "version_id": history["versions"][-1]["id"]})
            case("paper configuration restore active", "PUT", "/api/exams/save-papers", papers)
            for label, low, high in (("A", 80, 100), ("B", 35, 79.99), ("F", 0, 34.99)):
                post("grade create " + label, "/api/grades/upsert", {**exam, "grade": label, "min_value": low, "max_value": high, "remark": "Local QA"})
            post("invalid grade range rejected", "/api/grades/upsert", {**exam, "grade": "X", "min_value": 90, "max_value": 10}, expected=(400, 422))
            get("grade read", "/api/grades/rules", exam, check=lambda b: len(b["rules"]) == 3)
            case("marks provision", "POST", "/api/marks/provision", params=scope(exam="Assessment"))
            sheet = marks("marks roster")
            post("incomplete sheet submission rejected", "/api/marks/workflow", {**scope(exam="Assessment"), "action": "submit", "revision": sheet["workflow"]["revision"]}, expected=(422,))
            first = next(row for row in sheet["marks"] if row["stud_id"] == sid)
            for value in (-1, 101, "invalid"):
                case(f"marks reject {value}", "PUT", "/api/marks/save", {"entries": [{"id": first["id"], "version": first["version"], "marks": {"mark1": value}}]}, expected=(400, 422))
            entries = [{"id": row["id"], "version": row["version"], "marks": {"mark1": 80, "mark2": 90}, "absents": {}} for row in sheet["marks"]]
            case("marks save", "PUT", "/api/marks/save", {"entries": entries})
            case("stale marks rejected", "PUT", "/api/marks/save", {"entries": entries}, expected=(409,))
            get("marks totals and tied ranks", "/api/marks/list", scope(exam="Assessment"), check=lambda b: all(r["total"] == 170 and r["percentage"] == 85 and r["result"] == "Pass" for r in b["marks"]))
            report = post("progress report reconciles", "/api/progress-report/generate", {**scope(), "stud_id": sid, "exams": ["Assessment"]}, check=lambda b: b["exam_reports"][0]["student_total"] == 170 and b["exam_reports"][0]["student_rank"] == 1)
            current = marks("marks before boundary edits")
            first = next(row for row in current["marks"] if row["stud_id"] == sid)
            for label, values in (("zero", {"mark1": 0, "mark2": 100}), ("pass threshold", {"mark1": 35, "mark2": 35}), ("absent", {"mark1": "AB", "mark2": 80}), ("exempt", {"mark1": "EX", "mark2": 80}), ("missing", {"mark1": None, "mark2": 80}), ("restore", {"mark1": 80, "mark2": 90})):
                case("marks boundary " + label, "PUT", "/api/marks/save", {"entries": [{"id": first["id"], "version": first["version"], "marks": values}]})
                b = get("marks reload " + label, "/api/marks/list", scope(exam="Assessment"), check=lambda b: all(next(r for r in b["marks"] if r["stud_id"] == sid)[k] == v for k, v in values.items()))
                first = next(row for row in b["marks"] if row["stud_id"] == sid)
            get("marks history", "/api/marks/history", scope(exam="Assessment"), check=lambda b: len(b["history"]) >= 6)
            for action in ("submit", "approve", "lock"):
                current = marks("workflow read " + action)
                post("workflow " + action, "/api/marks/workflow", {**scope(exam="Assessment"), "action": action, "revision": current["workflow"]["revision"]})
            first = next(row for row in marks("locked marks read")["marks"] if row["stud_id"] == sid)
            case("locked marks edits rejected", "PUT", "/api/marks/save", {"entries": [{"id": first["id"], "version": first["version"], "marks": {"mark1": 60}}]}, expected=(409,))
            current = marks("workflow read reopen")
            post("workflow reopen", "/api/marks/workflow", {**scope(exam="Assessment"), "action": "reopen", "revision": current["workflow"]["revision"]})
            case("exam rename", "PUT", "/api/exams/rename", {"course": course, "academic_year": year, "old_exam": "Assessment", "new_exam": "Renamed"})
            get("rename preserves marks", "/api/marks/list", scope(exam="Renamed"), check=lambda b: len(b["marks"]) == 2)
            get("rename preserves history", "/api/exams/configuration-history", {**exam, "exam": "Renamed"}, check=lambda b: len(b["versions"]) >= 2)
            get("rename preserves marks edit history", "/api/marks/history", scope(exam="Renamed"), check=lambda b: len(b["history"]) >= 6)
            removed = case("delete student with marks", "DELETE", f"/api/editStudent/delete/{other_sid}", check=lambda b: "marks_entry_state" in b["deleted_tables"])
            get("marks roster after student delete", "/api/marks/list", scope(exam="Renamed"), check=lambda b: len(b["marks"]) == 1)
            post("restore student with marks", f"/api/editStudent/restore/{removed['archive_id']}", {})
            get("restored marks retain values", "/api/marks/list", scope(exam="Renamed"), check=lambda b: next(r for r in b["marks"] if r["stud_id"] == other_sid)["mark1"] == 80)
            post("duplicate student restore rejected", f"/api/editStudent/restore/{removed['archive_id']}", {}, expected=(409,))

            for role in ("qa_faculty", "qa_cashier", "qa_examsmanager"):
                staff = TestClient(app, base_url=str(client.base_url), raise_server_exceptions=False)
                login(staff, role, role + " login")
                get(role + " user management denied", "/api/users/admin/list", expected=(403,), actor=staff)
                case(role + " student delete denied", "DELETE", f"/api/editStudent/delete/{sid}", expected=(403,), actor=staff)
                if role == "qa_faculty":
                    get("faculty attendance allowed", "/api/student-attendance/day", scope(on_date="2026-11-05"), actor=staff)
                    get("faculty fees denied", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, expected=(403,), actor=staff)
                elif role == "qa_cashier":
                    get("cashier fee allowed", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, actor=staff)
                    post("cashier exam denied", "/api/exams/add", {**exam, "exam": "Forbidden"}, expected=(403,), actor=staff)
                else:
                    get("exam manager marks allowed", "/api/marks/list", scope(exam="Renamed"), actor=staff)
                    get("exam manager fee denied", "/api/feepayment/summary", {"stud_id": sid, "academic_year": year}, expected=(403,), actor=staff)
                staff.close()
            for exam_name in ("Target", "Renamed"):
                case("exam delete " + exam_name, "DELETE", "/api/exams/delete", params={**exam, "exam": exam_name})
            get("exam delete persisted", "/api/exams/list", {"course": course, "academic_year": year}, check=lambda b: "Renamed" not in json.dumps(b) and "Target" not in json.dumps(b))
            case("student delete with dependencies", "DELETE", f"/api/editStudent/delete/{sid}")
            get("deleted student absent", f"/api/editStudent/get/{sid}", expected=(404,))
            post("deleted student search empty", "/api/search/students", {"Query": sid}, check=lambda b: b["total_count"] == 0)
            get("deleted student transactions cleaned", "/api/feepayment/transactions-list", {"stud_id": sid, "academic_year": year}, check=lambda b: not b["transactions"])
            get("deleted student concessions cleaned", "/api/feepayment/concessions", {"stud_id": sid, "academic_year": year}, check=lambda b: not b["concessions"])
            case("unused student delete", "DELETE", f"/api/editStudent/delete/{other_sid}")
            post("admin logout", "/api/auth/logout", {})
            get("session invalid after logout", "/api/auth/verify", expected=(401,))
    except Exception as exc:
        results.append({"case": "runner dependency failure", "passed": False, "error": repr(exc)})
        import traceback
        traceback.print_exc()
    finally:
        client.close()
        output = {"school": number, "pass": iteration, "tag": tag, "course": course,
                  "environment": "local FastAPI ASGI and isolated MySQL QA tenant; not browser",
                  "external_notifications": "stubbed", "results": results,
                  "passed": sum(r["passed"] for r in results), "failed": sum(not r["passed"] for r in results)}
        setup.save(setup.STATE / "three-school-regression" / f"school{number:02d}-pass{iteration}-{tag}.json", output)
        print(f"School {number:02d} pass {iteration}: {output['passed']} passed, {output['failed']} failed", flush=True)
    return output["failed"] == 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--school", type=int, choices=(1, 2, 3), required=True)
    parser.add_argument("--pass", type=int, choices=(1, 2, 3), dest="iteration", required=True)
    args = parser.parse_args()
    sys.exit(0 if run(args.school, args.iteration) else 1)
