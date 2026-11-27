import os
import unittest
from unittest.mock import Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

os.environ.setdefault("ERP_AUTH_SECRET", "college-academics-test-secret")

import AuthRouter
import CollegeAcademicsRouter as college


class CollegeAcademicsTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(college.router)
        app.include_router(college.portal_router)
        self.role = "admin"
        app.dependency_overrides[AuthRouter.get_current_user] = lambda: {"role": self.role}
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.conn = Mock()
        self.cursor = self.conn.cursor.return_value
        self.cursor.lastrowid = 5
        self.addCleanup(patch.stopall)
        patch.object(college.database, "get_db_connection", return_value=self.conn).start()
        patch.object(college.database, "_table_exists",
                     side_effect=lambda cursor, table: table != "coe_marks_batches").start()
        patch.object(college.database, "_column_exists", return_value=True).start()

    def test_school_and_non_admin_cannot_open_workspace(self):
        self.cursor.fetchone.return_value = {"institution_profile": "school"}
        self.assertEqual(self.client.get("/api/college-academics").status_code, 403)
        self.cursor.reset_mock()
        self.role = "faculty"
        self.assertEqual(self.client.get("/api/college-academics").status_code, 403)
        self.cursor.execute.assert_not_called()

    def test_enrolment_uses_existing_student_identity(self):
        self.cursor.fetchone.side_effect = [
            {"institution_profile": "affiliated_degree"},
            {"institution_profile": "affiliated_degree"},
            {"id": 3},
            {"exists": 1},
            {"Stud_ID": "CANONICAL"},
        ]
        response = self.client.post("/api/college-academics/enrolments", json={
            "student_id": "canonical", "curriculum_id": 3, "academic_year": "2026-27",
            "semester": 3, "entry_type": "lateral",
        })
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(self.cursor.execute.call_args.args[1], ("CANONICAL", 3, "2026-27", 3, "lateral", ""))
        self.conn.commit.assert_called_once()

    def test_registration_rejects_a_second_subject_in_same_elective_group(self):
        self.cursor.fetchone.side_effect = [
            {"institution_profile": "autonomous_engineering"},
            {"institution_profile": "autonomous_engineering"},
            {"elective_group": "open-elective"},
            {"exists": 1},
        ]
        response = self.client.post("/api/college-academics/registrations", json={"enrolment_id": 1, "subject_id": 2})
        self.assertEqual(response.status_code, 409, response.text)
        self.conn.commit.assert_not_called()
        self.conn.rollback.assert_called_once()

    def test_import_preview_rolls_back_and_reports_bad_row(self):
        self.cursor.fetchone.return_value = {"institution_profile": "autonomous_degree"}
        with patch.object(college, "save_enrolment") as save:
            response = self.client.post("/api/college-academics/enrolment-import", json={
                "rows": [{"student_id": "S1", "curriculum_id": 1, "academic_year": "2026-27",
                          "semester": 1, "entry_type": "regular"}, {"student_id": "S2"}],
            })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["imported"], 0)
        self.assertEqual(response.json()["errors"][0]["row"], 2)
        save.assert_called_once()
        self.cursor.execute.assert_any_call("ROLLBACK TO SAVEPOINT enrolment_import")

    def test_mapped_university_import_rejects_ambiguous_registrations(self):
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchall.return_value = [{"id": 7}, {"id": 8}]
        with patch.object(college, "save_result") as save:
            response = self.client.post("/api/college-academics/exam-results/import", json={
                "academic_year": "2026-27", "exam_name": "Final",
                "subject_mapping": {"UNI-M1": "MATH101"},
                "rows": [{"university_number": "U1", "university_subject_code": "UNI-M1",
                          "source_reference": "University result"}],
                "preview": False,
            })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["imported"], 0)
        self.assertIn("No unique affiliated exam attempt", response.json()["errors"][0]["message"])
        self.assertEqual(self.cursor.execute.call_args_list[-2].args[1], ("U1", "2026-27", "Final", "MATH101"))
        save.assert_not_called()

    def test_university_import_reuses_saved_mapping_without_batch_override(self):
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchall.side_effect = [
            [{"university_subject_code": "UNI-M1", "erp_subject_code": "MATH101"}],
            [{"id": 7}],
        ]
        with patch.object(college, "save_result") as save:
            response = self.client.post("/api/college-academics/exam-results/import", json={
                "academic_year": "2026-27", "exam_name": "Final",
                "rows": [{"university_number": "U1", "university_subject_code": "UNI-M1",
                          "source_reference": "University result"}],
                "preview": False,
            })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"errors": [], "total": 1, "imported": 1})
        self.assertEqual(self.cursor.execute.call_args.args[1], ("U1", "2026-27", "Final", "MATH101"))
        self.assertEqual(save.call_args.args[1], 7)

    def test_university_import_rejects_attempt_changed_after_preview(self):
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchall.side_effect = [[{"id": 7}], [{"id": 8}]]
        payload = {"academic_year": "2026-27", "exam_name": "Final", "confirm_preview": True,
                   "subject_mapping": {"UNI-M1": "MATH101"},
                   "rows": [{"university_number": "U1", "university_subject_code": "UNI-M1",
                             "source_reference": "University result"}]}
        with patch.object(college, "save_result") as save:
            preview = self.client.post("/api/college-academics/exam-results/import", json=payload)
            self.assertEqual(preview.json()["resolved_attempts"], [7])
            payload["preview"] = False
            payload["rows"][0]["preview_attempt_id"] = 7
            commit = self.client.post("/api/college-academics/exam-results/import", json=payload)
            self.assertEqual(commit.json()["imported"], 0)
            self.assertIn("changed since preview", commit.json()["errors"][0]["message"])
            save.assert_called_once()
        self.cursor.execute.assert_any_call("ROLLBACK TO SAVEPOINT result_import")

    def test_portal_role_cannot_open_shared_erp_endpoint(self):
        app = FastAPI()
        app.include_router(AuthRouter.router)

        @app.get("/api/example", dependencies=[college.Depends(AuthRouter.get_current_user)])
        def example():
            return {"status": "success"}

        with TestClient(app) as client, patch.object(AuthRouter, "verify_session", return_value={
            "id": 2, "username": "student", "role": "college_student",
        }):
            client.cookies.set("erp_token", "test")
            self.assertEqual(client.get("/api/example").status_code, 403)

    def test_portal_uses_the_assigned_student_scope(self):
        app = FastAPI()
        app.include_router(college.portal_router)
        app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "id": 7, "username": "student", "role": "college_student",
        }
        self.cursor.fetchone.side_effect = [
            {"institution_profile": "affiliated_degree"}, {"scope": "S1"},
        ]
        self.cursor.fetchall.return_value = []
        with TestClient(app) as client:
            response = client.get("/api/college-academics/portal?student_id=S2")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.cursor.execute.call_args.args[1], ("S1",))

    def test_attendance_report_sessions_use_delegated_scope_for_sessions_and_marks(self):
        user = {"role": "faculty", "id": 7}
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: user
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        session = {"id": 1, "status": "held"}
        mark = {"session_id": 1, "enrolment_id": 2, "status": "present"}
        self.cursor.fetchall.side_effect = [[session], [mark]]
        response = self.client.get("/api/college-academics/attendance-report/sessions",
                                   params={"academic_year": "2026-27", "curriculum_id": 3})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"sessions": [session], "marks": [mark]})
        queries = self.cursor.execute.call_args_list[-2:]
        for call in queries:
            sql, args = call.args
            self.assertIn("g.user_id = %s", sql)
            self.assertIn("r.subject_id = t.subject_id", sql)
            self.assertEqual(args[:4], ("2026-27", "2026-27", 3, 7))
        self.assertIn("e.id = a.enrolment_id", queries[1].args[0])

    def test_held_session_requires_exact_roster_and_saves_snapshot(self):
        self.cursor.fetchone.return_value = {"institution_profile": "autonomous_engineering"}
        with patch.object(college, "session_roster", return_value=({"status": "scheduled"}, [{"id": 4}])):
            endpoint = "/api/college-academics/teaching/3/attendance"
            wrong = self.client.post(endpoint, json={"status": "held", "marks": {"5": "present"}})
            self.assertEqual(wrong.status_code, 422)
            self.cursor.executemany.assert_not_called()
            good = self.client.post(endpoint, json={"status": "held", "marks": {"4": "duty_leave"}})
        self.assertEqual(good.status_code, 200, good.text)
        self.assertEqual(self.cursor.executemany.call_args.args[1], [(3, 4, "duty_leave")])
        self.assertEqual(self.cursor.execute.call_args.args[1], ("held", 3))

    def test_cancelled_session_has_no_attendance_rows(self):
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        with patch.object(college, "session_roster", return_value=({"status": "scheduled"}, [{"id": 4}])):
            response = self.client.post("/api/college-academics/teaching/3/attendance", json={"status": "cancelled"})
        self.assertEqual(response.status_code, 200, response.text)
        self.cursor.executemany.assert_not_called()
        self.assertEqual(self.cursor.execute.call_args.args[1], ("cancelled", 3))

    def test_faculty_cannot_mark_students_outside_assigned_sections(self):
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "faculty", "id": 9, "username": "teacher",
        }
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchall.return_value = [{"section": "A"}]
        session = {"status": "scheduled", "subject_id": 8, "academic_year": "2026-27"}
        roster = [{"id": 4, "section": "A", "status": None}, {"id": 5, "section": "B", "status": None}]
        endpoint = "/api/college-academics/attendance-workspace/sessions/3"
        with patch.object(college, "session_roster", return_value=(session, roster)):
            self.assertEqual(self.client.get(endpoint).json()["roster"], [roster[0]])
            rejected = self.client.post(endpoint + "/attendance", json={
                "status": "held", "marks": {"4": "present", "5": "absent"},
            })
            self.assertEqual(rejected.status_code, 422)
            self.cursor.executemany.assert_not_called()
            accepted = self.client.post(endpoint + "/attendance", json={
                "status": "held", "marks": {"4": "present"},
            })
        self.assertEqual(accepted.json(), {"status": "scheduled", "marked": 1})
        self.assertEqual(self.cursor.executemany.call_args.args[1], [(3, 4, "present")])

    def test_faculty_without_permission_cannot_read_or_correct_roster(self):
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "faculty", "id": 9, "username": "teacher",
        }
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchall.return_value = []
        session = {"status": "held", "subject_id": 8, "academic_year": "2026-27"}
        endpoint = "/api/college-academics/attendance-workspace/sessions/3"
        with patch.object(college, "session_roster", return_value=(session, [{"id": 4, "section": "A"}])):
            self.assertEqual(self.client.get(endpoint).status_code, 403)
            self.assertEqual(self.client.post(endpoint + "/correction", json={
                "reason": "Verified register", "marks": {"4": "present"},
            }).status_code, 403)
        self.cursor.executemany.assert_not_called()

    def test_oversight_rejects_an_out_of_scope_decision_before_writing(self):
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "faculty", "id": 9, "username": "mentor",
        }
        self.cursor.fetchone.side_effect = [
            {"institution_profile": "affiliated_degree"},
            {"institution_profile": "affiliated_degree"},
            None,
        ]
        result = self.client.post("/api/college-academics/attendance-oversight/decision", json={
            "enrolment_id": 4, "subject_id": 8, "decision": "condoned", "reason": "Verified attendance",
        })
        self.assertEqual(result.status_code, 403, result.text)
        self.assertEqual(self.cursor.execute.call_args.args[1], [4, 8, 9, "principal", "hod"])
        self.conn.commit.assert_not_called()

    def test_hall_ticket_rechecks_attendance_even_if_repeat_attendance_is_waived(self):
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        attempt = {"enrolment_id": 4, "subject_id": 8, "attempt_type": "supplementary",
                   "attendance_required": False, "exam_date": "2026-11-20",
                   "venue": "Main Hall", "fee_amount": 0}
        with patch.object(college, "attempt_details", return_value=attempt), \
                patch.object(college, "eligibility_rows", return_value=[{"subject_id": 8, "eligibility": "detained"}]):
            response = self.client.get("/api/college-academics/exam-attempts/3/hall-ticket")
        self.assertEqual(response.status_code, 409, response.text)
        self.assertIn("attendance detention", response.json()["detail"])

    def test_eligibility_uses_held_sessions_and_duty_leave_policy(self):
        row = {
            "held": 4, "present": 2, "duty_leave": 1, "duty_leave_counts": True,
            "minimum_percent": 75, "decision": None,
        }
        self.assertEqual(college.eligibility(row)["eligibility"], "eligible")
        self.assertEqual(college.eligibility({**row, "duty_leave_counts": False})["eligibility"], "shortage")
        self.assertEqual(college.eligibility({**row, "held": 0})["eligibility"], "pending")
        self.assertEqual(college.eligibility({**row, "decision": "detained"})["eligibility"], "detained")
        self.assertEqual(college.eligibility(row, {"held": 10, "present": 5, "duty_leave": 1})["percent"], 60)

    def test_attendance_correction_records_previous_and_new_marks(self):
        self.cursor.fetchone.return_value = {"institution_profile": "autonomous_engineering"}
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "admin", "username": "exam-admin",
        }
        with patch.object(college, "session_roster", return_value=({"status": "held"}, [{"id": 4, "status": "absent"}])):
            result = self.client.post("/api/college-academics/teaching/3/correction", json={
                "marks": {"4": "present"}, "reason": "Verified faculty register",
            })
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(self.cursor.executemany.call_args.args[1], [("present", 3, 4)])
        audit = self.cursor.execute.call_args.args[1]
        self.assertEqual(audit[:4], ("attendance_correction", 3, "exam-admin", "Verified faculty register"))
        self.assertIn('"absent"', audit[4])
        self.assertIn('"present"', audit[4])

    def test_exam_registration_blocks_shortage_and_records_condonation(self):
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "admin", "username": "exam-admin",
        }
        profile = {"institution_profile": "autonomous_engineering"}
        offering = {"subject_id": 9, "academic_year": "2026-27", "enrolment_year": "2026-27",
                    "attempt_type": "regular", "attendance_required": 1, "registration_open": 1}
        self.cursor.fetchone.side_effect = [profile, profile, offering, profile, profile, offering]
        endpoint = "/api/college-academics/exam-attempts"
        payload = {"offering_id": 2, "enrolment_id": 4}
        with patch.object(college, "eligibility_rows", side_effect=[
            [{"subject_id": 9, "eligibility": "shortage"}],
            [{"subject_id": 9, "eligibility": "condoned"}],
        ]) as check:
            response = self.client.post(endpoint, json=payload)
            self.assertEqual(response.status_code, 409, response.text)
            self.conn.commit.assert_not_called()
            response = self.client.post(endpoint, json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(check.call_args.args[1:], ("e.id = %s", (4,)))
        self.assertEqual(self.cursor.execute.call_args.args[1], (2, 4, "condoned", "exam-admin"))

    def test_supplementary_attendance_exemption_does_not_bypass_detention(self):
        profile = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchone.side_effect = [profile, profile, {
            "subject_id": 9, "attempt_type": "supplementary", "attendance_required": 0,
            "registration_open": 1,
        }]
        with patch.object(college, "eligibility_rows", return_value=[{"subject_id": 9, "eligibility": "detained"}]):
            response = self.client.post("/api/college-academics/exam-attempts", json={"offering_id": 2, "enrolment_id": 4})
        self.assertEqual(response.status_code, 409, response.text)
        self.conn.commit.assert_not_called()

    def test_component_failure_overrides_high_overall_mark(self):
        from decimal import Decimal
        rules = college.AssessmentRules.model_validate({
            "components": [
                {"code": "INT", "label": "Internal", "kind": "internal", "maximum": 30, "minimum": 10, "weight": 30},
                {"code": "EXT", "label": "External", "kind": "external", "maximum": 70, "minimum": 35, "weight": 70},
            ],
            "overall_minimum": 40,
            "grades": [{"minimum_percent": 40, "grade": "C", "points": 6}],
        })
        result = college.assess_marks(rules, {"INT": Decimal(30), "EXT": Decimal(34)}, Decimal(4))
        self.assertEqual(result["percent"], "64.00")
        self.assertFalse(result["passed"])
        self.assertEqual(result["earned_credits"], "0")

    def test_supplementary_credit_replaces_failure_only_once(self):
        from decimal import Decimal
        failed = {"subject_id": 1, "result_data": {"passed": False, "points": "0", "percent": "35",
                  "subject_credits": "4", "earned_credits": "0"}}
        passed = {"subject_id": 1, "result_data": {"passed": True, "points": "8", "percent": "70",
                  "subject_credits": "4", "earned_credits": "4"}}
        with patch.object(college, "published_attempts", return_value=[failed]):
            college.check_resit_eligibility(self.cursor, 1, 1, "supplementary")
        with patch.object(college, "published_attempts", return_value=[failed, passed]):
            with self.assertRaises(college.HTTPException):
                college.check_resit_eligibility(self.cursor, 1, 1, "supplementary")
        totals = college.credit_totals(college.best_published_by_subject([failed, passed]).values())
        self.assertEqual((totals["earned_credits"], totals["graded_credits"], totals["gpa"]),
                         (Decimal(4), Decimal(4), Decimal("8.00")))

    def test_provisional_issue_uses_completion_policy_and_reprints_the_stored_snapshot(self):
        profile = {"institution_profile": "affiliated_degree"}
        student = {"Stud_ID": "S1", "Stud_Name": "Sample Student"}
        policy = {"final_term": 1, "minimum_credits": "3"}
        result = {"subject_id": 10, "published_at": "2026-11-18", "result_data": {
            "passed": True, "subject_credits": "3", "earned_credits": "3", "points": "8", "percent": "75",
        }}
        term = {"id": 8, "semester": 1, "entry_type": "regular", "programme": "BSc", "term_type": "semester",
                "subjects": [{"id": 10, "standing": "passed", "result": result}]}
        marks = {"terms": [term], "cumulative": {"gpa": "8.00"}}
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "admin", "username": "exam-admin",
        }
        self.cursor.fetchone.side_effect = [profile, profile, student, policy, {"school_name": "Sample College"}]
        self.cursor.fetchall.return_value = [{"id": 10, "semester": 1}]
        endpoint = "/api/college-academics/exam-documents"
        with patch.object(college, "academic_results", return_value=marks), patch.object(college, "read_exam_document") as read:
            read.return_value = {"id": 5}
            response = self.client.post(endpoint, json={
                "student_id": "S1", "curriculum_id": 2, "kind": "provisional", "approval_reason": "Approved by board",
            })
        self.assertEqual(response.status_code, 200, response.text)
        write = self.cursor.execute.call_args.args
        self.assertIn("LAST_INSERT_ID(id)", write[0])
        snapshot = college.json_object(write[1][3])
        self.assertEqual(snapshot["completion"]["completed_on"], "2026-11-18")
        self.assertEqual(snapshot["approval_reason"], "Approved by board")
        self.cursor.fetchone.side_effect = [profile, {"id": 5, "kind": "provisional", "snapshot": write[1][3]}]
        reprint = self.client.get(f"{endpoint}/5")
        self.assertEqual(reprint.json()["snapshot"], snapshot)

        term["subjects"][0]["standing"] = "absent"
        with self.assertRaises(college.HTTPException) as rejected:
            college.approved_completion(marks, policy)
        self.assertEqual(rejected.exception.status_code, 409)

    def test_absent_result_is_saved_without_marks_and_can_be_cleared_by_a_pass(self):
        profile = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchone.side_effect = [profile, profile, None]
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "admin", "username": "exam-admin",
        }
        attempt = {**profile, "credits": 3, "assessment_rules": {
            "components": [{"code": "P", "label": "Practical", "kind": "practical", "maximum": 100,
                            "minimum": 40, "weight": 100}],
            "overall_minimum": 40,
            "grades": [{"minimum_percent": 40, "grade": "C", "points": 6}],
        }}
        with patch.object(college, "attempt_details", return_value=attempt):
            response = self.client.put("/api/college-academics/exam-attempts/4/marks",
                                       json={"result_status": "absent"})
        self.assertEqual(response.status_code, 200, response.text)
        absent = college.json_object(self.cursor.execute.call_args.args[1][4])
        self.assertEqual((absent["grade"], absent["percent"], absent["earned_credits"]), ("AB", None, "0"))
        passed = college.assess_marks(college.AssessmentRules.model_validate(attempt["assessment_rules"]),
                                      {"P": college.Decimal("65")}, 3)
        self.assertEqual(college.best_published_by_subject([
            {"subject_id": 1, "result_data": absent}, {"subject_id": 1, "result_data": passed},
        ])[1]["result_data"], passed)

    def test_published_attempt_is_revised_by_inserting_a_new_draft(self):
        profile = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchone.side_effect = [profile, profile, {"id": 7, "revision": 1, "status": "published"}]
        self.client.app.dependency_overrides[AuthRouter.get_current_user] = lambda: {
            "role": "admin", "username": "exam-admin",
        }
        attempt = {**profile, "credits": 3, "assessment_rules": {
            "components": [{"code": "P", "label": "Practical", "kind": "practical", "maximum": 100,
                            "minimum": 40, "weight": 100}],
            "overall_minimum": 40,
            "grades": [{"minimum_percent": 40, "grade": "C", "points": 6}],
        }}
        with patch.object(college, "attempt_details", return_value=attempt):
            response = self.client.put("/api/college-academics/exam-attempts/4/marks",
                                       json={"marks": {"P": 65}, "revision_reason": "Approved revaluation"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("INSERT INTO college_exam_result_versions", self.cursor.execute.call_args.args[0])
        self.assertEqual(self.cursor.execute.call_args.args[1][:2], (4, 2))
        self.assertEqual(self.cursor.execute.call_args.args[1][2], "college")

    def test_affiliated_engineering_can_assign_exam_seating(self):
        profile = {"institution_profile": "affiliated_engineering"}
        self.cursor.fetchone.side_effect = [profile, profile, {"id": "FAC1"}]
        attempt = {**profile, "offering_id": 9}
        with patch.object(college, "attempt_details", return_value=attempt), patch.object(college, "teaching_audit"):
            response = self.client.post("/api/college-academics/exam-attempts/4/seating",
                                        json={"seat_number": "A1", "invigilator_id": "FAC1"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn(("FAC1", 9), [call.args[1] for call in self.cursor.execute.call_args_list if len(call.args) > 1])

    def test_result_publication_requires_approval_and_reconciled_fee(self):
        profile = {"institution_profile": "autonomous_engineering"}
        self.cursor.fetchone.side_effect = [
            profile, profile, {"id": 7, "attempt_id": 4, "status": "reviewed"},
            profile, profile, {"id": 7, "attempt_id": 4, "status": "approved"},
        ]
        with patch.object(college, "attempt_details", return_value={"fee_amount": 100, "receipt_no": None}) as details:
            endpoint = "/api/college-academics/exam-results/7/transition"
            payload = {"action": "publish", "reason": "Publish approved marks"}
            self.assertEqual(self.client.post(endpoint, json=payload).status_code, 409)
            details.assert_not_called()
            self.assertEqual(self.client.post(endpoint, json=payload).status_code, 409)
            details.assert_called_once()
        self.conn.commit.assert_not_called()
