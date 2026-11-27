"""Student analysis must preserve missing evidence and normalize valid maxima."""
import os
os.environ.setdefault('ERP_AUTH_SECRET', 'student-performance-tests-only')
import unittest
from unittest.mock import MagicMock, patch
import ExamsMarksRouter as marks


class StudentPerformanceTests(unittest.TestCase):
    def analyze(self, value):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.side_effect = [
            {'Paper1': 'Maths', 'MaxMark1': 50, 'PassMark1': 15,
             'Paper2': 'English', 'MaxMark2': 100, 'PassMark2': 35},
            {'Total_Papers': 2}, {'Paper-1': value, 'Paper-2': 80},
        ]
        with patch.object(marks, 'get_db_connection', return_value=conn), \
                patch.object(marks, 'ensure_exams_academic_year_columns'), \
                patch.object(marks, 'fetch_grade_rules', return_value=[]):
            result = marks.get_student_analysis('X', 'A', '1', 'FA-I', '2026-27', {'role': 'admin'})
        conn.close.assert_called_once()
        self.assertIn('2026-27', str(conn.cursor.return_value.execute.call_args_list))
        return result

    def test_missing_and_absence_are_not_fabricated_zero_scores(self):
        for value in [None, '', 'AB', 'EX', -1, float('nan'), float('inf')]:
            with self.subTest(value=value):
                result = self.analyze(value)
                self.assertIsNone(result['papers'][0]['mark'])
                self.assertEqual(result['total_max'], 100)
                self.assertEqual(result['percentage'], 80)

    def test_numeric_zero_remains_a_recorded_score(self):
        result = self.analyze(0)
        self.assertEqual(result['papers'][0]['mark'], 0)
        self.assertEqual(result['total_max'], 150)
        self.assertEqual(result['percentage'], 53.3)

    def test_valid_marks_use_actual_subject_maximum(self):
        result = self.analyze(40)
        self.assertEqual(result['papers'][0]['percentage'], 80)
        self.assertEqual(result['percentage'], 80)


if __name__ == '__main__':
    unittest.main()
