import os
os.environ.setdefault('ERP_AUTH_SECRET', 'marks-analysis-tests-only')
import unittest
from unittest.mock import MagicMock, patch
import ExamsMarksRouter as router


class AnalysisBrowserTests(unittest.TestCase):
    def test_blank_absent_exempt_zero_and_tied_ranks(self):
        conn = MagicMock()
        cursor = conn.cursor.return_value
        cursor.fetchone.side_effect = [
            {'Total_Papers': 1},
            {'Paper1': 'Maths', 'MaxMark1': 100, 'PassMark1': 35},
            None,  # No review workspace: legacy marks remain unreviewed.
        ]
        students = [dict(Stud_ID=str(i), Stud_Name=f'Student {i}', Course='Class 1', Section='A') for i in range(6)]
        marks = [dict(ID=i, Stud_ID=str(i), Section='A', **{'Paper-1': value}) for i, value in enumerate([90, 90, None, 0, 'AB', 'EX'])]
        cursor.fetchall.side_effect = [students, marks, []]
        with patch.object(router, 'require_connection', return_value=conn), \
                patch.object(router, 'ensure_exams_academic_year_columns'), \
                patch.object(router, 'ensure_student_deactive_column'), \
                patch.object(router, 'fetch_grade_rules', return_value=[{'Min': 0, 'Max': 100, 'Grade': 'School grade'}]), \
                patch('ProgressReportRouter.hydrate_report_marks', side_effect=lambda cursor, rows, *args: rows) as hydrate:
            result = router.get_class_marks_browser('Class 1', 'Exam', 'A', '2026-27', {'role': 'admin'})
        rows = result['students']
        self.assertEqual([r['result'] for r in rows], ['Pass', 'Pass', 'Incomplete', 'Fail', 'Fail', 'Exempt'])
        self.assertEqual([r['rank'] for r in rows], [1, 1, None, 3, 3, None])
        self.assertEqual([r['subjects'][0]['mark'] for r in rows], [90, 90, None, 0, 'AB', 'EX'])
        self.assertEqual(result['summary']['entered_count'], 4)
        self.assertEqual(result['summary']['class_average_percentage'], 45)
        self.assertEqual(rows[5]['total_max'], 0)
        hydrate.assert_called_once()
        self.assertFalse(any('INSERT' in str(call).upper() for call in cursor.execute.call_args_list))
        conn.close.assert_called_once()


if __name__ == '__main__':
    unittest.main()
