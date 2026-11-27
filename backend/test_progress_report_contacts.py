import os
os.environ.setdefault('ERP_AUTH_SECRET', 'progress-report-tests-only')
import unittest
from unittest.mock import MagicMock
from ProgressReportRouter import detect_student_email_column


class ContactColumnTests(unittest.TestCase):
    def test_supported_schema_spellings_preserve_actual_column_name(self):
        for name in ['EmailId', 'email', 'Email_ID', 'student_email', 'EmailAddress']:
            cursor = MagicMock()
            cursor.fetchall.return_value = [{'Field': 'Stud_ID'}, {'Field': name}]
            self.assertEqual(detect_student_email_column(cursor), name)

    def test_missing_contact_column_is_optional(self):
        cursor = MagicMock()
        cursor.fetchall.return_value = [{'Field':'Stud_ID'}]
        self.assertEqual(detect_student_email_column(cursor), '')


if __name__ == '__main__':
    unittest.main()
