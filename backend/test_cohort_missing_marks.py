import os
os.environ.setdefault('ERP_AUTH_SECRET', 'cohort-marks-tests-only')
import unittest
from unittest.mock import MagicMock, patch
import ExamsMarksRouter as marks


class CohortMissingMarksTests(unittest.TestCase):
    def test_blank_candidates_are_excluded_but_zero_and_absent_count(self):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.side_effect = [
            {'Paper1': 'Math', 'MaxMark1': 100, 'PassMark1': 35},
            {'Total_Papers': 1},
        ]
        cursor.fetchall.return_value = [
            {'Stud_ID': str(i), 'Stud_Name': str(i), 'Section': 'A', 'Exam': 'QA', 'Paper-1': value}
            for i, value in enumerate([90, 90, None, '', 0, 'AB'])
        ]
        with patch.object(marks, 'get_db_connection', return_value=conn), \
                patch.object(marks, 'ensure_exams_academic_year_columns'), \
                patch.object(marks, 'fetch_grade_rules', return_value=[]), \
                patch('ProgressReportRouter.hydrate_report_marks', side_effect=lambda cursor, rows, *args: rows):
            result = marks.get_classwise_analysis('Class 6', 'QA', 'A', '2026-27', {'role': 'admin'})
        self.assertEqual(result['summary']['total_students'], 4)
        self.assertEqual(result['summary']['pass_count'], 2)
        self.assertEqual(result['summary']['fail_count'], 2)
        self.assertEqual(result['summary']['avg_percentage'], 45)
        conn.close.assert_called_once()
