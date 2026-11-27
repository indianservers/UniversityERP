import os
import unittest
from pathlib import Path
from unittest.mock import patch


os.environ.setdefault("ERP_AUTH_SECRET", "test-only-faculty-delete-secret")

from FacultyHRMRouter import FACULTY_ID_COLUMN_ALIASES, _delete_faculty_related_rows


class RecordingCursor:
    def __init__(self):
        self.statements = []
        self.rowcount = 1

    def execute(self, sql, params=None):
        self.statements.append((sql, params))


class FacultyDeleteCleanupTests(unittest.TestCase):
    def test_delete_clears_master_and_linked_faculty_tables(self):
        cursor = RecordingCursor()
        related_tables = [
            {"table_name": "faculty", "id_column": "Facultyid"},
            {"table_name": "facultyattendance", "id_column": "FacultyID"},
            {"table_name": "faculty_salary_slips", "id_column": "FacultyID"},
            {"table_name": "faculty_leave_applications", "id_column": "FacultyID"},
            {"table_name": "faculty_document_vault", "id_column": "FacultyID"},
            {"table_name": "timetable2_teachers", "id_column": "faculty_ref_id"},
        ]

        with (
            patch("FacultyHRMRouter._faculty_related_tables", return_value=related_tables),
            patch("FacultyHRMRouter._faculty_timetable_teacher_ids", return_value=[]),
            patch("FacultyHRMRouter._table_exists", return_value=True),
        ):
            deleted_tables = _delete_faculty_related_rows(cursor, "FAC-001")

        sql = "\n".join(statement for statement, _ in cursor.statements)
        for table_name in (
            "faculty",
            "facultyattendance",
            "faculty_salary_slips",
            "faculty_leave_applications",
            "faculty_document_vault",
            "timetable2_teachers",
        ):
            self.assertIn(f"DELETE FROM `{table_name}`", sql)
        self.assertIn("DELETE FROM `faculty`", cursor.statements[-1][0])
        self.assertTrue(all(params == ("FAC-001",) for _, params in cursor.statements))
        self.assertEqual(len(deleted_tables), len(related_tables))

    def test_timetable_faculty_reference_is_discovered(self):
        self.assertIn("faculty_ref_id", FACULTY_ID_COLUMN_ALIASES)

    def test_delete_clears_dependent_timetable_rows_by_internal_teacher_id(self):
        cursor = RecordingCursor()
        with (
            patch("FacultyHRMRouter._faculty_related_tables", return_value=[]),
            patch(
                "FacultyHRMRouter._faculty_timetable_teacher_ids",
                return_value=["teacher-internal-7"],
            ),
            patch("FacultyHRMRouter._table_exists", return_value=True),
        ):
            deleted_tables = _delete_faculty_related_rows(cursor, "FAC-007")

        sql = "\n".join(statement for statement, _ in cursor.statements)
        self.assertIn("DELETE FROM `timetable2_teacher_subjects`", sql)
        self.assertIn("DELETE FROM `timetable2_teacher_unavailability`", sql)
        self.assertIn("DELETE FROM `timetable2_mappings`", sql)
        self.assertIn("DELETE FROM `timetable2_saved_slots`", sql)
        self.assertIn("DELETE FROM `timetable2_draft_slots`", sql)
        self.assertIn("DELETE FROM `timetable2_teachers`", sql)
        self.assertTrue(
            all(params == ("teacher-internal-7",) for _, params in cursor.statements)
        )
        self.assertEqual(len(deleted_tables), 6)

    def test_edit_form_and_grid_both_expose_delete_controls(self):
        project_root = Path(__file__).resolve().parents[1]
        html = (project_root / "frontend" / "FacultyManagement.html").read_text(encoding="utf-8")
        javascript = (project_root / "frontend" / "FacultyManagement.js").read_text(encoding="utf-8")

        self.assertIn('id="fm-editor-delete-btn"', html)
        self.assertIn('data-row-action="delete"', javascript)
        self.assertIn("deleteProfile(facultyId)", javascript)
        self.assertNotIn("Restore now?", javascript)


if __name__ == "__main__":
    unittest.main()
