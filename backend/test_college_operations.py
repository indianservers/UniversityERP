from contextlib import contextmanager
from datetime import date
from decimal import Decimal
from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from CollegeOperationsRouter import (
    ApplicationReview, ExamApplication, PlacementSummary, TimetableImport, TimetableMapping,
    attendance_alert, department_report, generate_timetable, review_exam_application, save_placement_summary,
    submit_exam_application,
)
from college_communication import campaign_rows


class CollegeOperationsTests(TestCase):
    def setUp(self):
        self.cursor = MagicMock()
        self.admin = {"id": 1, "role": "admin", "username": "admin"}
        self.student = {"id": 2, "role": "college_student"}

    @contextmanager
    def workspace(self, **options):
        yield self.cursor

    def test_warning_margin_and_overrides(self):
        row = {"percent": Decimal("78.5"), "minimum_percent": Decimal("75"), "eligibility": "eligible"}
        self.assertEqual(attendance_alert(row, 5), "approaching")
        self.assertIsNone(attendance_alert(row, 2))
        self.assertIsNone(attendance_alert(dict(row, eligibility="condoned"), 5))
        self.assertEqual(attendance_alert(dict(row, eligibility="shortage", percent=70), 5), "shortage")

    def test_weekly_summary_limits_held_records_to_range_and_enrolment(self):
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.cursor.fetchall.return_value = []
        campaign_rows(self.cursor, "college_subject_attendance", "2025-26", date(2025, 8, 10),
                      from_date=date(2025, 8, 4), enrolment_id=7)
        statement, values = self.cursor.execute.call_args.args
        self.assertIn("t.session_date >= %s", statement)
        self.assertIn("e.id=%s", statement)
        self.assertEqual(values, ("2025-26", 7, date(2025, 8, 10), date(2025, 8, 4)))

    @patch("CollegeOperationsRouter.database._table_exists", return_value=True)
    @patch("CollegeOperationsRouter.schedule_session_in_workspace", return_value={"scheduled": 2, "skipped": 1})
    def test_timetable_maps_weekday_inside_date_range(self, schedule, table):
        self.cursor.fetchone.return_value = {"day_label": "Monday", "period": 4}
        data = TimetableImport(academic_year="2025-26", start_date=date(2025, 8, 5), end_date=date(2025, 8, 26),
                              mappings=[TimetableMapping(timetable_slot_id=1, subject_id=2, faculty_id="F1", lab_batch_id=3)])
        with patch("CollegeOperationsRouter.workspace", self.workspace):
            self.assertEqual(generate_timetable(data, self.admin), {"scheduled": 2, "skipped": 1})
        session = schedule.call_args.args[1]
        self.assertEqual((session.session_date, session.period, session.lab_batch_id), (date(2025, 8, 11), 4, 3))
        self.assertTrue(schedule.call_args.kwargs["skip_imported"])

    def test_student_application_checks_ownership_in_query(self):
        self.cursor.fetchone.side_effect = [{"scope": "S1"}, None]
        data = ExamApplication(enrolment_id=9, offering_id=2, kind="revaluation", reason="Review")
        with patch("CollegeOperationsRouter.workspace", self.workspace), self.assertRaises(HTTPException) as error:
            submit_exam_application(data, self.student)
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.cursor.execute.call_args.args[1], ("S1", 9, 2))

    @patch("CollegeOperationsRouter.register_exam_attempt_in_workspace", return_value={"id": 19})
    @patch("CollegeOperationsRouter.link_exam_receipt_in_workspace")
    def test_supplementary_approval_checks_receipt_and_creates_attempt(self, link, register):
        request = {"status": "submitted", "kind": "supplementary", "academic_year": "2025-26",
                   "fee_amount": 250, "enrolment_id": 3, "offering_id": 4, "attempt_id": None}
        self.cursor.fetchone.side_effect = [request, request, None]
        with patch("CollegeOperationsRouter.workspace", self.workspace):
            with self.assertRaises(HTTPException) as error:
                review_exam_application(3, ApplicationReview(action="approve", note="Checked"), self.admin)
            self.assertEqual(error.exception.status_code, 422)
            register.assert_not_called()
            result = review_exam_application(3, ApplicationReview(action="approve", note="Checked", receipt_no=9), self.admin)
        self.assertEqual(result, {"status": "approved", "attempt_id": 19})
        self.assertEqual(link.call_args.args[2].receipt_no, 9)

    def test_revaluation_completion_requires_new_publication(self):
        self.cursor.fetchone.return_value = {"status": "approved", "kind": "revaluation",
                                             "attempt_id": 7, "published_revision": 2, "baseline_revision": 2}
        with patch("CollegeOperationsRouter.workspace", self.workspace), self.assertRaises(HTTPException) as error:
            review_exam_application(3, ApplicationReview(action="complete", note="Checked"), self.admin)
        self.assertEqual(error.exception.status_code, 409)

    def test_placement_counts_are_bounded(self):
        self.cursor.fetchone.return_value = {"students": 9}
        data = PlacementSummary(academic_year="2025-26", curriculum_id=2, eligible=10, placed=9, evidence="Register")
        with patch("CollegeOperationsRouter.workspace", self.workspace), self.assertRaises(HTTPException) as error:
            save_placement_summary(data, self.admin)
        self.assertEqual(error.exception.status_code, 422)


    @patch("CollegeOperationsRouter.fee_receipt_amount", return_value=Decimal("50"))
    def test_revaluation_approval_reconciles_its_own_fee(self, receipt_amount):
        request = {"status": "submitted", "kind": "revaluation", "academic_year": "2025-26",
                   "fee_amount": Decimal("70"), "fee_type": "Revaluation", "student_id": "S1", "attempt_id": 8}
        self.cursor.fetchone.side_effect = [request, None, None]
        with patch("CollegeOperationsRouter.workspace", self.workspace), self.assertRaises(HTTPException) as error:
            review_exam_application(3, ApplicationReview(action="approve", note="Checked", receipt_no=9), self.admin)
        self.assertEqual(error.exception.status_code, 422)
        self.assertEqual(receipt_amount.call_args.args[1]["fee_type"], "Revaluation")

    @patch("CollegeOperationsRouter.approved_completion")
    @patch("CollegeOperationsRouter.academic_results")
    def test_department_report_counts_published_subjects_and_cohort_placement(self, results, completion):
        self.cursor.fetchall.side_effect = [
            [{"id": 2, "department": "Science", "programme": "BSc", "batch": "2025", "regulation": "R",
              "student_id": "S1", "final_term": 2, "minimum_credits": Decimal("10")}],
            [{"id": 7, "semester": 2, "curriculum_id": 2}],
            [{"curriculum_id": 2, "eligible": 1, "placed": 1, "evidence": "Placement register"}],
        ]
        results.return_value = {"terms": [
            {"academic_year": "2024-25", "semester": 1, "progression": "eligible", "subjects": [{"standing": "passed"}]},
            {"academic_year": "2025-26", "semester": 2, "progression": "pending",
             "subjects": [{"standing": status} for status in ["passed", "backlog", "pending"]]},
        ]}
        with patch("CollegeOperationsRouter.workspace", self.workspace):
            cohort = department_report("2025-26", 2, self.admin)["rows"][0]
        self.assertEqual((cohort["term_enrolments"], cohort["pass_rate"], cohort["pending"], cohort["backlogs"]),
                         (1, 50, 1, 1))
        self.assertEqual((cohort["completed"], cohort["placement"]["placed"]), (1, 1))
        completion.assert_called_once()

    def test_department_reports_reject_students(self):
        with self.assertRaises(HTTPException) as error:
            department_report("2025-26", user=self.student)
        self.assertEqual(error.exception.status_code, 403)
