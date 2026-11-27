import os
os.environ.setdefault('ERP_AUTH_SECRET', 'parent-result-tests-only')
import unittest
from ParentRouter import _build_exam_reports


class ResultCursor:
    def __init__(self, marks):
        self.marks = marks
    def execute(self, query, params):
        self.query = query
    def fetchone(self):
        if 'Exams_PD_Total_Papers' in self.query:
            return {'Total_Papers': 1}
        if 'Exams_PD_PaperNamesAndMaxPassMarks' in self.query:
            return {'Paper1': 'Math', 'MaxMark1': 100, 'PassMark1': 35}
        return self.marks
    def fetchall(self):
        return [{'Exam': 'Test Exam'}] if 'Exams_PD_Exams_List' in self.query else []


class ParentMissingResultTests(unittest.TestCase):
    def test_missing_result_is_not_published_as_zero_or_fail(self):
        for row in [None, {}, {'Paper-1': None}, {'Paper-1': ''}]:
            with self.subTest(row=row):
                self.assertEqual(_build_exam_reports(ResultCursor(row), 'Class 6', 'A', 'QA', '2026-27'), [])

    def test_entered_zero_is_a_real_result(self):
        reports = _build_exam_reports(ResultCursor({'Paper-1': 0}), 'Class 6', 'A', 'QA', '2026-27')
        self.assertEqual(len(reports), 1)
        self.assertEqual(reports[0]['student_total'], 0)
        self.assertEqual(reports[0]['result'], 'Fail')
