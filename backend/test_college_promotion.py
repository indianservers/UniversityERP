import unittest
from unittest.mock import Mock, patch

from CollegePromotionRouter import RegistrationChoices, candidate, registration_evidence, validate_choices


class CollegePromotionTests(unittest.TestCase):
    def test_repeated_failure_keeps_original_backlog_enrolment(self):
        failed = {"id": 7, "code": "CS101", "standing": "backlog"}
        passed = {"id": 8, "code": "CS102", "standing": "passed",
                  "result": {"result_data": {"earned_credits": "3"}}}
        terms = [
            {"id": 10, "semester": 1, "academic_year": "2025-26", "subjects": [failed]},
            {"id": 20, "semester": 1, "academic_year": "2026-27", "subjects": [failed, passed]},
        ]
        source = {"id": 20, "student_id": "S1", "student_name": "Student", "section": "A",
                  "university_number": "UNI1", "academic_year": "2026-27"}
        rule = {"curriculum_id": 1, "source_term": 1, "target_term": 2,
                "rules": {"mandatory_passes": [], "minimum_credits": "3", "max_backlogs": 1}}
        with patch("CollegePromotionRouter.academic_results", return_value={"terms": terms}):
            result = candidate(None, source, rule)
        self.assertEqual(result["suggested"], "advance")
        self.assertEqual(result["backlogs"], [{"subject_id": 7, "code": "CS101", "original_enrolment_id": 10}])

    def test_repeat_registration_uses_original_term_credits(self):
        cursor = Mock()
        cursor.fetchone.side_effect = [{"credits": 6}, None]
        cursor.fetchall.side_effect = [[
            {"id": 7, "code": "CS101", "credits": 3, "subject_category": "core",
             "prerequisite_code": "", "elective_group": ""},
            {"id": 8, "code": "CS102", "credits": 3, "subject_category": "core",
             "prerequisite_code": "", "elective_group": ""},
        ], []]
        registration = {"rule_id": 1, "source_enrolment_id": 10, "semester": 1,
                        "student_id": "S1", "curriculum_id": 2, "academic_year": "2027-28"}
        transition = {"source_term": 1, "rules": {"min_registration_credits": "5", "max_registration_credits": "5"}}
        with patch("CollegePromotionRouter.get_rule", return_value=transition), \
                patch("CollegePromotionRouter.academic_results", return_value={"terms": []}):
            rule, subjects, labs, _ = registration_evidence(cursor, registration)
        selected = validate_choices(RegistrationChoices(), rule, subjects, labs, approve=True)
        self.assertEqual([row["id"] for row in selected], [7, 8])
