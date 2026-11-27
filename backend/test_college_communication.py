import json
import unittest
from datetime import date
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from college_communication import campaign_rows
from WhatsAppFees import send_whatsapp


class CollegeCommunicationTests(unittest.TestCase):
    def setUp(self):
        self.cursor = MagicMock()
        self.cursor.fetchone.return_value = {"institution_profile": "affiliated_degree"}
        self.student = {"Stud_ID": "S-1", "Stud_Name": "Asha", "Course": "BSc", "Section": "A"}
        self.day = date(2025, 8, 4)

    def test_school_mode_cannot_read_college_records(self):
        self.cursor.fetchone.return_value = {"institution_profile": "school"}
        with self.assertRaises(HTTPException) as error:
            campaign_rows(self.cursor, "college_daily_absence", "2025-26", self.day)
        self.assertEqual(error.exception.status_code, 403)
        self.assertEqual(self.cursor.execute.call_count, 1)

    def test_daily_absence_groups_missed_periods_and_uses_held_sessions(self):
        self.cursor.fetchall.return_value = [
            dict(self.student, code="CS", title="Computing", period=1, status="present"),
            dict(self.student, code="MA", title="Mathematics", period=2, status="absent"),
            dict(self.student, code="PH", title="Physics", period=3, status="leave"),
        ]
        rows = campaign_rows(self.cursor, "college_daily_absence", "2025-26", self.day)
        self.assertEqual(rows["S-1"]["college_summary"], "Missed 1 of 3 recorded periods: Mathematics (period 2)")
        query, parameters = self.cursor.execute.call_args.args
        self.assertIn("t.status='held'", query)
        self.assertEqual(parameters, ("2025-26", self.day))

    def test_subject_attendance_reports_per_subject_counts(self):
        self.cursor.fetchall.return_value = [
            dict(self.student, code="MA", title="Mathematics", status=status)
            for status in ("absent", "present", "present")
        ]
        rows = campaign_rows(self.cursor, "college_subject_attendance", "2025-26", self.day)
        self.assertEqual(rows["S-1"]["college_summary"], "Mathematics (MA): 2/3 (66.7%)")

    def test_marks_use_the_latest_published_revision_and_component_maxima(self):
        self.cursor.fetchall.return_value = [
            dict(self.student, code="MA", title="Mathematics", result_data=json.dumps({
                "marks": {"THEORY": "38"}, "rules": {"components": [{"code": "THEORY", "maximum": "50"}]},
                "percent": "76.00", "grade": "B",
            })),
        ]
        rows = campaign_rows(self.cursor, "college_marks", "2025-26", exam="Semester I")
        self.assertEqual(rows["S-1"]["college_summary"], "Mathematics (MA): THEORY 38/50, 76.00%, Grade B")
        query, parameters = self.cursor.execute.call_args.args
        self.assertIn("x.status='published' ORDER BY x.revision DESC", query)
        self.assertEqual(parameters, ("2025-26", "2025-26", "Semester I"))

    @patch("WhatsAppFees._provider_request", return_value={"messages": [{"id": "message-id"}]})
    @patch("WhatsAppSecrets.decrypt", return_value="test-token")
    @patch("WhatsAppFees.settings")
    def test_college_whatsapp_uses_approved_template(self, settings, decrypt, provider):
        settings.return_value = {
            "api_base_url": "https://graph.facebook.com/v22.0", "sender_phone": "123", "access_token": "saved",
            "fee_options": {"college_templates": {"college_marks": "college_marks_alert"}, "language": "en"},
        }
        sent = send_whatsapp(self.cursor, {
            "source_type": "college_academics", "campaign_type": "college_marks",
            "mobile_number": "919876543210",
            "attachment_json": json.dumps({"college_parameters": ["Asha", "Semester I", "Math 38/50\nEnglish 40/50"]}),
        })
        self.assertEqual(sent, "message-id")
        request = provider.call_args.args[0]
        template = json.loads(request.data)["template"]
        self.assertEqual(template["name"], "college_marks_alert")
        self.assertEqual([p["text"] for p in template["components"][0]["parameters"]],
                         ["Asha", "Semester I", "Math 38/50 English 40/50"])


if __name__ == "__main__":
    unittest.main()
