import os
os.environ.setdefault("ERP_AUTH_SECRET", "progress-report-tests-only")
import unittest
from unittest.mock import MagicMock, patch
import ProgressReportRouter as reports


class ProgressReportRankingTests(unittest.TestCase):
    def report(self, student_id, mark, classmates):
        cursor = MagicMock()
        cursor.fetchone.side_effect = [{"Total_Papers": 1}, {"Paper1": "Math", "MaxMark1": 100, "PassMark1": 35}, {"Stud_ID": student_id, "Paper-1": mark}]
        cursor.fetchall.return_value = [{"Stud_ID": name, "Paper-1": score} for name, score in classmates]
        with patch.object(reports, "fetch_grade_rules", return_value=[]), patch.object(reports, "hydrate_report_marks", side_effect=lambda cursor, rows, *args: rows):
            return reports.build_exam_report(cursor,"Class 6","A",student_id,"Midterm","2026-27")

    def test_equal_totals_share_rank_and_leave_competition_gap(self):
        classmates = [("first",90),("second",90),("third",80)]
        self.assertEqual(self.report("first",90,classmates)["student_rank"],1)
        self.assertEqual(self.report("second",90,classmates)["student_rank"],1)
        self.assertEqual(self.report("third",80,classmates)["student_rank"],3)

    def test_missing_student_is_not_falsely_ranked_first(self):
        self.assertIsNone(self.report("missing",0,[("other",90)])["student_rank"])

    def test_blank_classmates_do_not_lower_average_or_receive_rank(self):
        report = self.report('entered', 80, [('entered',80),('blank',None),('zero',0)])
        self.assertEqual(report['subjects'][0]['class_average_mark'],40)
        self.assertEqual(report['class_strength'],2)

    def test_missing_result_has_no_exam_report(self):
        self.assertIsNone(self.report('missing',None,[('other',90)]))

    def test_absent_and_zero_have_distinct_labels(self):
        absent = self.report('absent','AB',[('absent','AB'),('zero',0)])
        zero = self.report('zero',0,[('absent','AB'),('zero',0)])
        self.assertEqual(absent['subjects'][0]['student_mark'],'AB')
        self.assertEqual(absent['subjects'][0]['status'],'Absent')
        self.assertEqual(zero['subjects'][0]['student_mark'],0)
        self.assertEqual(zero['subjects'][0]['status'],'Fail')

    def test_workspace_metadata_restores_missing_exempt_and_absent(self):
        cursor = MagicMock()
        cursor.fetchall.side_effect = [[{'marks_id':1,'values_json':'{"mark1":null,"mark2":"EX"}'}], [{'Stud_ID':'student','Paper-3':1}]]
        row = {'ID':1,'Stud_ID':'student','Paper-1':0,'Paper-2':0,'Paper-3':0}
        reports.hydrate_report_marks(cursor,[row],'Class 6','A','Exam','2026-27')
        self.assertIsNone(row['Paper-1'])
        self.assertEqual(row['Paper-2'],'EX')
        self.assertEqual(row['Paper-3'],'AB')
