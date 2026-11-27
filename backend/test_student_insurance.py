from datetime import date
from unittest import TestCase
from unittest.mock import Mock, patch

from pydantic import ValidationError

import student_insurance as insurance


class StudentInsuranceTests(TestCase):
    def test_life_and_health_are_saved_independently(self):
        cursor = Mock()
        records = insurance.StudentInsurance.model_validate({
            "life": {"company": " Example Life ", "policy_number": "0012"},
            "health": {"member_id": "H-001", "valid_until": "2027-03-01"},
        })
        with patch.object(insurance.database, "_table_exists", return_value=True):
            insurance.save_student_insurance(cursor, "S1", records)
        life, health = [call.args[1] for call in cursor.execute.call_args_list]
        self.assertEqual(life[:6], ("S1", "life", "Example Life", "0012", "", None))
        self.assertEqual(health[:6], ("S1", "health", "", "", "H-001", date(2027, 3, 1)))

    def test_omitting_a_policy_preserves_it_and_null_removes_only_that_policy(self):
        cursor = Mock()
        with patch.object(insurance.database, "_table_exists", return_value=True):
            insurance.save_student_insurance(cursor, "S1", None)
            cursor.execute.assert_not_called()
            insurance.save_student_insurance(cursor, "S1", insurance.StudentInsurance(life=None))
        cursor.execute.assert_called_once()
        self.assertIn("DELETE", cursor.execute.call_args.args[0])
        self.assertEqual(cursor.execute.call_args.args[1], ("S1", "life"))

    def test_missing_schema_reads_as_empty_and_bad_dates_are_rejected(self):
        cursor = Mock()
        with patch.object(insurance.database, "_table_exists", return_value=False):
            self.assertEqual(insurance.load_student_insurance(cursor, "S1"), {})
        cursor.execute.assert_not_called()
        with self.assertRaises(ValidationError):
            insurance.InsurancePolicy(valid_until="2027-02-30")
