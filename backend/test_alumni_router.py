import unittest
from unittest.mock import Mock, patch
from fastapi import HTTPException

from AlumniRouter import AlumniDonation, AlumniDonationUpdate, AlumniEvent, AlumniProfile, MentorshipRequest, MentorshipUpdate, _assert_student_reference, _can_manage, _school_id


class AlumniRouterTests(unittest.TestCase):
    def test_profile_references_existing_student_without_duplicate_identity_fields(self):
        profile = AlumniProfile(student_id="STU-100", graduation_year=2024, programme="BSc", employer="Research Lab")
        self.assertEqual(profile.student_id, "STU-100")
        self.assertEqual(profile.employer, "Research Lab")
        self.assertNotIn("first_name", AlumniProfile.model_fields)

    def test_tenant_and_role_boundaries(self):
        self.assertEqual(_school_id({"school_id": 42}), "42")
        self.assertEqual(_school_id({"college_code": "COL-1"}), "COL-1")
        self.assertTrue(_can_manage({"role": "college_admin"}))
        self.assertFalse(_can_manage({"role": "alumni"}))

    def test_event_payload_supports_tenant_engagement(self):
        event = AlumniEvent(title="Alumni Reunion", event_date="2027-02-20", location="Main Campus")
        self.assertEqual(event.title, "Alumni Reunion")

    def test_mentoring_and_donation_payloads_support_engagement(self):
        request = MentorshipRequest(mentor_profile_id=3, mentee_student_id="STU-200", focus_area="Placements")
        self.assertEqual(request.focus_area, "Placements")
        self.assertEqual(MentorshipUpdate(status="active").status, "active")
        donation = AlumniDonation(profile_id=3, amount=2500, purpose="Scholarship fund")
        self.assertEqual(donation.amount, 2500)
        self.assertEqual(AlumniDonationUpdate(status="received", payment_reference="RCPT-1").status, "received")

    def test_student_reference_reuses_canonical_register(self):
        cursor = Mock()
        cursor.fetchone.return_value = None
        with patch("AlumniRouter.database._table_exists", return_value=True):
            with self.assertRaises(HTTPException) as error:
                _assert_student_reference(cursor, "UNKNOWN")
        self.assertEqual(error.exception.status_code, 422)
        cursor.fetchone.return_value = {"ok": 1}
        with patch("AlumniRouter.database._table_exists", return_value=True):
            _assert_student_reference(cursor, "STU-100")


if __name__ == "__main__":
    unittest.main()
