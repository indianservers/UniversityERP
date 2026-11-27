"""Parent feedback must preserve review state and enforce child access."""
import os
os.environ.setdefault("ERP_AUTH_SECRET", "homework-feedback-tests")
import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
import AssignmentTrackerRouter as homework


class ParentFeedbackTests(unittest.TestCase):
    def save(self, allowed=True, notes="Please explain question 3"):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {"id": 7} if allowed else None
        with patch.object(homework.database, "get_db_connection", return_value=conn), \
             patch.object(homework, "ensure_assignment_tracker_tables"), \
             patch.object(homework, "get_current_academic_year", return_value="2026-2027"):
            result = homework.parent_homework_feedback(7, homework.ParentHomeworkFeedbackPayload(notes=notes), {"username": "parent1"})
        return result, conn, cursor

    def test_saves_feedback_without_changing_review_or_submission(self):
        result, conn, cursor = self.save()
        self.assertEqual(result["status"], "success")
        query, values = cursor.execute.call_args_list[0].args
        self.assertIn("Parent_Student_Map", query)
        self.assertIn("a.academic_year", query)
        self.assertIn("a.assignment_date", query)
        self.assertEqual(values[:3], (7, "parent1", "2026-2027"))
        update, values = cursor.execute.call_args_list[1].args
        self.assertIn("parent_notes=%s", update)
        self.assertNotIn("status=", update)
        self.assertNotIn("submitted_at", update)
        self.assertNotIn("teacher_feedback", update)
        conn.commit.assert_called_once()
        conn.close.assert_called_once()

    def test_rejects_unmapped_or_unavailable_homework(self):
        with self.assertRaises(HTTPException) as error:
            self.save(allowed=False)
        self.assertEqual(error.exception.status_code, 403)

    def test_rejects_blank_feedback(self):
        with self.assertRaises(HTTPException) as error:
            self.save(notes="   ")
        self.assertEqual(error.exception.status_code, 400)

    def test_teaching_plan_is_bounded_and_optional(self):
        from pydantic import ValidationError
        payload = dict(course="3", section="A", teaching_plan="Fractions and practice")
        self.assertEqual(homework.CreateAssignmentPayload(**payload).teaching_plan, payload["teaching_plan"])
        with self.assertRaises(ValidationError):
            homework.CreateAssignmentPayload(course="3", section="A", teaching_plan="x" * 8001)
