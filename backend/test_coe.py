import os
import unittest
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from decimal import Decimal
from unittest.mock import Mock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

os.environ.setdefault("ERP_AUTH_SECRET", "coe-tests-only")

import AuthRouter
import COEEvaluationOps
import COEEvaluationRouter
import COEMarksRouter
import COEReleaseRouter
import COERouter
import COEStorage
import COEScansRouter
import CollegeAcademicsRouter
import CollegeExamWorkspaceRouter


class COEAccessTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(AuthRouter.router, prefix="/api")
        app.include_router(COERouter.router)
        app.include_router(CollegeAcademicsRouter.router)
        app.include_router(CollegeExamWorkspaceRouter.router)
        self.client = TestClient(app, cookies={"erp_token": "test"})
        self.cursor = Mock()
        self.cursor.fetchall.return_value = []
        self.cursor.fetchone.return_value = None

    @contextmanager
    def workspace(self, **kwargs):
        yield self.cursor

    def test_withdrawing_a_script_preserves_immutable_scan_history(self):
        with patch.object(COEScansRouter, "workspace", self.workspace), \
                patch.object(COEScansRouter, "batch_row", return_value={"offering_id": 9, "status": "draft"}), \
                patch.object(COEScansRouter, "script_row", return_value={"withdrawn": False}):
            result = COEScansRouter.remove_script(4, 12, {"role": "coe", "username": "controller"})
        self.assertEqual(result, {"id": 12, "withdrawn": True})
        statements = [call.args[0] for call in self.cursor.execute.call_args_list]
        self.assertTrue(any("SET withdrawn=1" in statement for statement in statements))
        self.assertFalse(any(statement.startswith("DELETE FROM coe_scripts") for statement in statements))

    def test_question_analytics_normalizes_scores_and_learning_outcomes(self):
        result = COEEvaluationRouter.build_question_analytics([
            {"paper_setup": {"questions": [
                {"label": "Q1", "maximum": 10, "learning_outcomes": ["LO1"]},
                {"label": "Q2", "maximum": 5, "learning_outcomes": ["LO1", "LO2"]},
            ]}, "response": {"scores": {"Q1": "8", "Q2": "4"}}},
            {"paper_setup": {"questions": [
                {"label": "Q1", "maximum": 10, "learning_outcomes": ["LO1"]},
                {"label": "Q2", "maximum": 5, "learning_outcomes": ["LO1", "LO2"]},
            ]}, "response": {"scores": {"Q1": "6", "Q2": "3"}}},
        ])
        self.assertEqual(result["scripts"], 2)
        self.assertEqual(result["questions"][0]["label"], "Q1")
        self.assertEqual(result["questions"][0]["average"], Decimal("7"))
        lo1 = next(item for item in result["learning_outcomes"] if item["learning_outcome"] == "LO1")
        self.assertEqual(lo1["attempts"], 4)
        self.assertEqual(lo1["percentage"], Decimal("70"))

    def test_paper_setup_rejects_non_positive_subquestion_marks(self):
        payload = {
            "revision": 0, "maximum": 5, "marking_scheme": "Manual",
            "questions": [{"label": "Q1", "maximum": 5, "sub_questions": [{"label": "a", "maximum": 0}]}],
        }
        with self.assertRaises(ValidationError):
            COERouter.PaperSetup.model_validate(payload)

    def test_question_rejects_duplicate_choices_and_learning_outcomes(self):
        with self.assertRaises(ValidationError):
            COERouter.Question(label="Q1", maximum=5, choices=["A", "a"])
        with self.assertRaises(ValidationError):
            COERouter.Question(label="Q1", maximum=5, learning_outcomes=["LO1", "LO1"])

    def test_reviewer_file_uses_decryption_and_access_audit(self):
        self.cursor.fetchone.return_value = {
            "id": 12, "pdf": b"encrypted", "content_encrypted": True,
            "content_purged_at": None,
        }
        with patch.object(COEEvaluationRouter, "workspace", self.workspace), \
                patch.object(COEEvaluationRouter, "decrypt_document", return_value=b"plain") as decrypt, \
                patch.object(COEEvaluationRouter, "record_document_access") as audit, \
                patch.object(COEEvaluationRouter, "pdf_response", return_value="response") as response:
            result = COEEvaluationRouter.review_pdf(12, download=True, user={"id": 7})
        self.assertEqual(result, "response")
        decrypt.assert_called_once_with(b"encrypted", True)
        audit.assert_called_once()
        response.assert_called_once_with(b"plain", 12, True)

    def test_controller_monitor_file_records_access_audit(self):
        self.cursor.fetchone.return_value = {
            "id": 13, "pdf": b"encrypted", "content_encrypted": True,
            "content_purged_at": None,
        }
        with patch.object(COEEvaluationRouter, "workspace", self.workspace), \
                patch.object(COEEvaluationRouter, "decrypt_document", return_value=b"plain") as decrypt, \
                patch.object(COEEvaluationRouter, "record_document_access") as audit, \
                patch.object(COEEvaluationRouter, "pdf_response", return_value="response") as response:
            result = COEEvaluationRouter.monitor_pdf(9, 13, user={"id": 8})
        self.assertEqual(result, "response")
        decrypt.assert_called_once_with(b"encrypted", True)
        audit.assert_called_once()
        response.assert_called_once_with(b"plain", 13, False)

    def test_storage_health_reports_external_object_storage_configuration(self):
        self.cursor.fetchone.side_effect = [{"n": 0}, {"n": 1}, {"n": 2}]
        with patch.object(COEScansRouter, "workspace", self.workspace), \
                patch.dict(os.environ, {"ERP_COE_STORAGE_BUCKET": "answer-sheets", "ERP_COE_STORAGE_ENDPOINT": "https://s3.example"}, clear=False):
            result = COEScansRouter.storage_health({"role": "coe"})
            self.assertEqual(result["object_storage"], {"configured": True, "bucket_configured": True, "endpoint_configured": True,
                                                        "dependency_available": False, "ready": False, "backend": "s3-compatible"})

    def test_document_reads_prefer_object_storage(self):
        row = {"pdf": b"database-copy", "storage_backend": "s3", "storage_key": "coe/a.bin"}
        with patch.object(COEStorage, "get", return_value=b"object-copy") as get_object:
            self.assertEqual(COEScansRouter.document_content(row), b"object-copy")
            get_object.assert_called_once_with("coe/a.bin")

    def test_document_reads_database_fallback_when_object_unavailable(self):
        row = {"pdf": b"database-copy", "storage_backend": "s3", "storage_key": "coe/a.bin"}
        with patch.object(COEStorage, "get", side_effect=RuntimeError("unavailable")):
            self.assertEqual(COEScansRouter.document_content(row), b"database-copy")

    def test_object_storage_migration_preserves_database_recovery_columns(self):
        sql = Path(__file__).with_name("migrations").joinpath("20261128_coe_object_storage.sql").read_text(encoding="utf-8").lower()
        for table in ("coe_scripts", "coe_script_versions"):
            self.assertIn(f"alter table {table}", sql)
            for column in ("storage_backend", "storage_key", "storage_etag"):
                self.assertIn(f"add column if not exists {column}", sql)
        self.assertIn("existing pdf columns remain", sql)

    def test_opening_script_invalidates_untouched_reassignment_preview(self):
        script = {
            "id": 2, "pdf": b"%PDF-1.4", "opened_at": None, "evaluator_id": 3, "evaluator": "faculty",
            "due_date": None, "revision": None, "state": None, "response": None, "paper_setup": None,
        }
        opened_at = datetime(2026, 11, 20, 10, 0)

        def execute(sql, params):
            if sql.startswith("UPDATE coe_scripts SET opened_at="):
                script["opened_at"] = opened_at

        self.cursor.execute.side_effect = execute
        self.cursor.fetchone.side_effect = lambda: dict(script)
        with patch.object(COEScansRouter, "workspace", self.workspace), patch.object(
            COEEvaluationOps, "ops_workspace", self.workspace
        ), patch.object(COEEvaluationOps, "replacement_evaluators", return_value=[{"id": 4}]):
            controller = {"role": "coe"}
            preview = COEEvaluationOps.preview_reassignment(1, 2, controller)
            self.assertIsNone(preview["opened_at"])
            self.assertEqual(COEScansRouter.evaluation_file(2, user={"id": 3}).body, script["pdf"])
            updated_preview = COEEvaluationOps.preview_reassignment(1, 2, controller)
            self.assertEqual(updated_preview["opened_at"], opened_at)
            payload = COEEvaluationOps.Reassignment(
                evaluator_id=4, old_evaluator_id=preview["evaluator_id"], revision=preview["revision"],
                old_due_date=preview["due_date"], opened_at=preview["opened_at"], reason="Redistribute workload",
            )
            with self.assertRaises(HTTPException) as error:
                COEEvaluationOps.reassign(1, 2, payload, controller)
            self.assertEqual(error.exception.status_code, 409)
            self.assertFalse(any("SET evaluator_id=" in call.args[0] for call in self.cursor.execute.call_args_list))

    def test_controller_can_read_the_existing_exam_list_but_cannot_use_legacy_marks_apis(self):
        with patch.object(AuthRouter, "verify_session", return_value={"role": "coe"}), patch.object(
            CollegeAcademicsRouter, "workspace", self.workspace
        ):
            self.assertEqual(self.client.get("/api/college-academics/exam-offerings?academic_year=2026-27").status_code, 200)
            self.assertEqual(self.client.get("/api/college-academics").status_code, 403)
            self.assertEqual(self.client.get("/api/college-exam-workspace/offerings/1/marks-grid").status_code, 403)
            self.assertEqual(self.client.put("/api/college-exam-workspace/offerings/1/marks", json={}).status_code, 403)

    def test_faculty_portal_cannot_read_legacy_rosters_or_controller_data(self):
        with patch.object(AuthRouter, "verify_session", return_value={"role": "coe_evaluator", "username": "faculty"}),                 patch.object(COERouter, "workspace", self.workspace):
            self.assertEqual(self.client.get("/api/coe/home").json(), {"role": "coe_evaluator", "username": "faculty"})
            self.assertEqual(self.client.get("/api/coe/papers/1/setup").status_code, 403)
            self.assertEqual(self.client.get("/api/college-exam-workspace/offerings/1").status_code, 403)

    def test_controller_receives_roster_without_legacy_marks(self):
        self.cursor.fetchone.return_value = {"id": 1, "assessment_rules": None}
        self.cursor.fetchall.return_value = [
            {"student_id": "S1", "student_name": "Student One", "section": "A", "result_data": {"private": 1}},
        ]
        with patch.object(AuthRouter, "verify_session", return_value={"role": "coe"}), patch.object(
            CollegeExamWorkspaceRouter, "workspace", self.workspace
        ):
            response = self.client.get("/api/college-exam-workspace/offerings/1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["rows"], [{"student_id": "S1", "student_name": "Student One", "section": "A"}])

    def test_admin_has_no_controller_access(self):
        with patch.object(AuthRouter, "verify_session", return_value={"role": "admin"}):
            self.assertEqual(self.client.get("/api/coe/home").status_code, 403)
            self.assertEqual(self.client.get("/api/coe/papers/1/setup").status_code, 403)

    def test_autonomous_offering_requires_coe_before_a_marks_batch_exists(self):
        with patch.object(CollegeAcademicsRouter.database, "_table_exists", return_value=False):
            with self.assertRaises(HTTPException) as error:
                CollegeAcademicsRouter.require_coe_marks_owner(self.cursor, 1, {"role": "admin"}, "autonomous")
            self.assertEqual(error.exception.status_code, 409)
            CollegeAcademicsRouter.require_coe_marks_owner(self.cursor, 1, {"role": "admin"}, "affiliated")

    def test_roster_import_maps_student_to_local_enrolment_and_retries_safely(self):
        paper = {"name": "Final", "academic_year": "2026-27", "attempt_type": "regular", "code": "M1",
                 "semester": 1, "department": "Science", "programme": "BSc", "batch": "2026", "regulation": "R1"}
        payload = CollegeExamWorkspaceRouter.RosterTransfer(version=1, paper=paper, candidates=[{
            "student_id": "S1", "enrolment_year": "2026-27", "enrolment_term": 1,
            "eligibility": "eligible", "seat_number": "A1",
        }])
        row = {"id": 42, "student_id": "S1", "academic_year": "2026-27", "semester": 1, "attempt_id": None,
               "seat_number": None, "eligibility_at_registration": None}
        self.cursor.fetchall.side_effect = [[row], [
            {**row, "attempt_id": 18, "seat_number": "A1", "eligibility_at_registration": "eligible"},
        ]]
        with patch.object(CollegeExamWorkspaceRouter, "workspace", self.workspace), patch.object(
            CollegeExamWorkspaceRouter, "_get_offering", return_value={**paper, "exam_authority": "autonomous"}
        ):
            user = {"role": "coe", "username": "controller"}
            self.assertEqual(CollegeExamWorkspaceRouter.import_coe_roster(9, payload, user)["imported"], 1)
            self.assertEqual(CollegeExamWorkspaceRouter.import_coe_roster(9, payload, user)["existing"], 1)
        self.assertEqual(self.cursor.executemany.call_args.args[1], [(9, 42, "eligible", "A1", "controller")])
        self.assertEqual(self.cursor.executemany.call_count, 1)

    def test_unsigned_erp_transfer_is_rejected_before_opening_database(self):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

        data = COEReleaseRouter.ERPResultPackage(payload="e30=", signature="e30=")
        with patch.dict(os.environ, {"COE_ERP_ISSUER": "test-college"}), patch.object(
            COEReleaseRouter, "load_key", return_value=Ed25519PrivateKey.generate().public_key()
        ), patch.object(COEReleaseRouter, "workspace") as workspace:
            with self.assertRaises(HTTPException) as error:
                COEReleaseRouter.import_erp_results(1, data, {"role": "admin", "username": "admin"})
            self.assertEqual(error.exception.status_code, 422)
            workspace.assert_not_called()

    def test_public_projection_excludes_internal_and_assignment_marks(self):
        official = {
            "rules": {"components": [{"code": "THEORY", "kind": "theory"},
                                      {"code": "INTERNAL", "kind": "internal"},
                                      {"code": "ASSIGNMENT", "kind": "assignment"}]},
            "marks": {"THEORY": "70", "INTERNAL": "10", "ASSIGNMENT": "5"},
        }
        self.assertEqual(COEReleaseRouter.public_marks(official), {"THEORY": "70"})

    def test_school_profile_is_denied(self):
        connection = Mock()
        connection.cursor.return_value = self.cursor
        self.cursor.fetchone.return_value = {"institution_profile": "school"}
        with patch.object(AuthRouter, "verify_session", return_value={"role": "coe", "username": "controller"}),                 patch.object(CollegeAcademicsRouter.database, "get_db_connection", return_value=connection):
            self.assertEqual(self.client.get("/api/coe/home").status_code, 403)
            self.assertEqual(self.client.get("/api/college-academics/exam-offerings?academic_year=2026-27").status_code, 403)

    def test_optional_questions_contribute_only_the_required_number_to_total(self):
        payload = {
            "revision": 0, "maximum": 15, "marking_scheme": "Award one mark per correct step.",
            "questions": [
                {"label": "1", "maximum": 5},
                {"label": "2", "maximum": 10, "group": "B"},
                {"label": "3", "maximum": 10, "group": "B"},
            ],
            "optional_groups": [{"label": "B", "answer_count": 1}],
        }
        self.assertEqual(COERouter.PaperSetup.model_validate(payload).maximum, 15)
        with self.assertRaises(ValidationError):
            COERouter.PaperSetup.model_validate({**payload, "maximum": 25})
        with self.assertRaises(ValidationError):
            COERouter.PaperSetup.model_validate({**payload, "optional_groups": []})

    def test_manual_scoring_requires_selected_optional_answers_and_counts_zero_marks(self):
        setup = {
            "questions": [
                {"label": "1", "group": None, "maximum": "5"},
                {"label": "2", "group": "B", "maximum": "10"},
                {"label": "3", "group": "B", "maximum": "10"},
            ],
            "optional_groups": [{"label": "B", "answer_count": 1}],
        }
        total = COEEvaluationRouter.score_total
        self.assertEqual(total(setup, {"1": Decimal("0"), "2": Decimal("8.25")}, True), Decimal("8.25"))
        self.assertEqual(total(setup, {"1": Decimal("2")}, False), Decimal("2"))
        invalid = (
            {"1": Decimal("2")},
            {"2": Decimal("10")},
            {"1": Decimal("5"), "2": Decimal("0"), "3": Decimal("0")},
            {"1": Decimal("5.01"), "3": Decimal("9")},
        )
        for scores in invalid:
            with self.subTest(scores=scores), self.assertRaises(HTTPException) as caught:
                total(setup, scores, True)
            self.assertEqual(caught.exception.status_code, 422)

    def test_first_submission_of_saved_draft_accepts_null_submission_history(self):
        setup = {
            "questions": [{"label": "1", "group": None, "maximum": "5"}],
            "optional_groups": [],
        }
        current = {"revision": 1, "state": "draft", "evaluator_id": 7,
                   "paper_setup": setup, "response": {"scores": {"1": "4"}, "comments": ""},
                   "last_submission": None}
        payload = COEEvaluationRouter.ScoreInput(revision=1, scores={"1": 4})
        with patch.object(COEEvaluationRouter, "workspace", return_value=self.workspace()), \
                patch.object(COEEvaluationRouter, "evaluator_script", return_value={"offering_id": 1}), \
                patch.object(COEEvaluationRouter, "read_evaluation", return_value=current):
            result = COEEvaluationRouter.save_work(1, payload, {"id": 7, "username": "evaluator"}, submit=True)
        self.assertEqual(result["state"], "submitted")
        self.assertEqual(result["total"], 4)

    def test_approval_snapshot_ignores_transfer_id_but_blocks_source_changes(self):
        final = {"status": "graded", "marks": {"TH": "75"}, "source": "direct", "script_id": None}
        rules = {"components": []}
        batch = {"rules": rules, "snapshot": {"11": {**final, "result_version_id": 4}}}
        with patch.object(COEMarksRouter, "submit_snapshot", return_value=(rules, {"11": final})):
            self.assertEqual(COEMarksRouter.ensure_current_snapshot(self.cursor, {"id": 1}, batch),
                             batch["snapshot"])
        changed = {"11": {**final, "source": "evaluation", "script_id": 9}}
        with patch.object(COEMarksRouter, "submit_snapshot", return_value=(rules, changed)):
            with self.assertRaises(HTTPException) as error:
                COEMarksRouter.ensure_current_snapshot(self.cursor, {"id": 1}, batch)
        self.assertEqual(error.exception.status_code, 409)

    def test_question_only_return_preserves_the_submitted_score(self):
        row = {
            "script_id": 9, "offering_id": 1, "evaluator_id": 5, "revision": 2,
            "paper_setup": {"questions": [{"label": "1"}]}, "state": "submitted", "total": 5,
            "last_submission": {"response": {"scores": {"1": "5"}}, "total": "5"},
        }
        reviewer = {"id": 8, "username": "reviewer"}
        decide = COEEvaluationRouter.decide
        payload = COEEvaluationRouter.Decision(revision=2, action="return", question_feedback={"1": "Check the method."})
        self.assertEqual(decide(self.cursor, row, payload, reviewer, "submitted"), {"state": "returned", "revision": 3})
        self.assertEqual(row["last_submission"]["question_feedback"], {"1": "Check the method."})
        self.assertEqual(row["last_submission"]["response"]["scores"], {"1": "5"})
        for changes in ({"action": "approve"}, {"question_feedback": {"unknown": "Check"}}):
            with self.subTest(changes=changes), self.assertRaises(HTTPException) as caught:
                decide(self.cursor, row, payload.model_copy(update=changes), reviewer, "submitted")
            self.assertEqual(caught.exception.status_code, 422)

    def test_draft_reopens_without_submission_metadata(self):
        self.cursor.fetchone.return_value = {
            "script_id": 9, "state": "draft", "revision": 1, "paper_setup": "{}",
            "response": '{"annotations":[{"page":2,"question":"1","text":"Check the method."}]}',
            "total": 0, "note": "", "last_submission": None,
        }
        row = COEEvaluationRouter.read_evaluation(self.cursor, 9)
        draft = COEEvaluationRouter.public_evaluation(row)
        self.assertEqual(draft["question_feedback"], {})
        self.assertEqual(draft["response"]["annotations"][0]["page"], 2)

    def test_discrepancies_use_exact_thresholds_and_flag_different_choices(self):
        setup = {"questions": [{"label": label} for label in ("1", "2", "3")],
                 "discrepancy_question": "2", "discrepancy_total": "3.50"}
        result = COEEvaluationRouter.discrepancies(setup, {"1": "2.00", "2": "1.50"}, {"1": "0", "3": "0"})
        self.assertEqual(result["questions"], {"1": "2.00", "2": "choice", "3": "choice"})
        self.assertTrue(result["total_flagged"])
        self.assertEqual(result["total"], "3.50")

    def test_balancing_respects_existing_workload_and_ignores_assigned_scripts(self):
        rows = [{"id": script, "evaluator_id": owner, "due_date": None}
                for script, owner in ((10, 2), (11, None), (12, None), (13, None))]
        evaluators = [{"id": 2, "username": "Second", "workload": 2},
                      {"id": 1, "username": "First", "workload": 0}]
        assignments = COEEvaluationOps.balance(rows, evaluators, 3)
        self.assertEqual([(row["script_id"], row["evaluator_id"], row["workload_after"]) for row in assignments],
                         [(11, 1, 1), (12, 1, 2), (13, 1, 3)])
        self.assertEqual(evaluators[1]["workload"], 0)

    def test_progress_keeps_completed_work_under_an_inactive_evaluator(self):
        day = COEEvaluationOps.local_day()
        totals, evaluators = COEEvaluationOps.summarize([
            {"evaluator": None, "historical_evaluator": "Previous assessor", "state": "approved", "due_date": None},
            {"evaluator": None, "historical_evaluator": "Previous assessor", "state": "draft", "due_date": None},
        ], day)
        groups = {item["evaluator"]: item for item in evaluators}
        self.assertEqual(totals["assigned"], 1)
        self.assertEqual(groups["Previous assessor"]["approved"], 1)
        self.assertEqual(groups["Unassigned"]["unassigned"], 1)
