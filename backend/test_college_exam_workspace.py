import json
import os
import unittest

os.environ.setdefault("ERP_AUTH_SECRET", "college-exam-workspace-tests-only")
from CollegeExamWorkspaceRouter import _summarize


class CollegeExamWorkspaceTests(unittest.TestCase):
    def test_absence_is_separate_from_failure_and_omitted_from_mean_marks(self):
        result = _summarize([
            {"stage": "published", "published_result": {"passed": True, "grade": "A", "percent": "80"}},
            {"stage": "published", "published_result": {
                "passed": False, "grade": "AB", "percent": None, "result_status": "absent",
            }},
        ])
        self.assertEqual(result["absent"], 1)
        self.assertEqual(result["failed"], 0)
        self.assertEqual(result["average_percent"], 80)

    def test_unpublished_revision_does_not_remove_a_published_result_from_analysis(self):
        rows = [
            {"stage": "draft", "published_result": json.dumps({"passed": True, "grade": "A", "percent": "85"})},
            {"stage": "published", "published_result": {"passed": False, "grade": "F", "percent": "32"}},
            {"stage": None, "published_result": None},
        ]
        result = _summarize(rows)
        self.assertEqual(result["registered"], 3)
        self.assertEqual(result["entered"], 2)
        self.assertEqual(result["published"], 2)
        self.assertEqual(result["passed"], 1)
        self.assertEqual(result["pass_rate"], 50)
        self.assertEqual(result["grades"], {"A": 1, "F": 1})
        self.assertEqual(result["stages"], {"draft": 1, "published": 1, "not_entered": 1})
