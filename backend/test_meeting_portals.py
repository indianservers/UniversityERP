import os
os.environ.setdefault("ERP_AUTH_SECRET","meeting-portal-unit-tests")
import unittest
from unittest.mock import MagicMock
from datetime import datetime
from pydantic import ValidationError
from fastapi import FastAPI
from fastapi.testclient import TestClient
import StudentMeetingPortalRouter as portal

class MeetingPortalTests(unittest.TestCase):
    def record(self):
        return dict(id=1,stud_id="S1",teacher="teacher1",notes_revision=2,version=4,
                    title="Review",meeting_date="2026-11-06",internal_notes="PRIVATE STAFF NOTE",
                    contacts=[dict(notes="PRIVATE CONTACT")],student_feedback="PRIVATE STUDENT VOICE",
                    actions=[dict(text="Read",owner="Parent",owner_role="parent",owner_username="p1",due_date="2026-11-07",status="open")])

    def test_parent_view_is_allowlisted_and_hides_other_guardian_responses(self):
        rows=[dict(audience="parent",username="p1",feedback="Mine",version=1),
              dict(audience="parent",username="p2",feedback="OTHER GUARDIAN PRIVATE",version=1),
              dict(audience="teacher",username="teacher1",feedback="Shared teaching advice",version=1)]
        result=portal.portal_view(self.record(),rows,{"username":"p1"},"parent")
        self.assertNotIn("internal_notes",result)
        self.assertNotIn("contacts",result)
        self.assertNotIn("student_feedback",result)
        self.assertNotIn("owner_username",result["actions"][0])
        self.assertNotIn("OTHER GUARDIAN PRIVATE",str(result))
        self.assertEqual(len(result["responses"]),2)
        self.assertTrue(result["actions"][0]["can_update"])

    def test_followup_ownership_is_explicit(self):
        record=self.record(); action=record["actions"][0]
        self.assertFalse(portal.can_update_action(action,record,{"username":"p2"},"parent"))
        self.assertFalse(portal.can_update_action(action,record,{"username":"teacher1"},"teacher"))
        action["owner_username"]=""
        self.assertTrue(portal.can_update_action(action,record,{"username":"p2"},"parent"))
        action["owner_role"]="staff"
        self.assertFalse(portal.can_update_action(action,record,{"username":"p1"},"parent"))
        action["owner_role"]="parent";record["archived_at"]="2026-11-06"
        self.assertFalse(portal.can_update_action(action,record,{"username":"p1"},"parent"))

    def test_feedback_identity_and_private_fields_cannot_be_forged(self):
        base=dict(feedback="Useful",notes_revision=1,response_version=0)
        for extra in ({"username":"other"},{"internal_notes":"Overwrite"},{"teacher":"other"},{"version":99}):
            with self.subTest(extra=extra),self.assertRaises(ValidationError):
                portal.FeedbackPayload(**base,**extra)
        for value in ("", " "):
            with self.assertRaises(ValidationError):portal.FeedbackPayload(**{**base,"feedback":value})

    def test_completed_followup_requires_outcome_and_cannot_reassign(self):
        with self.assertRaises(ValidationError):portal.FollowupPayload(version=1,status="completed")
        with self.assertRaises(ValidationError):portal.FollowupPayload(version=1,status="open",owner_username="p2")
        self.assertEqual(portal.FollowupPayload(version=1,status="completed",outcome="Reviewed").status,"completed")

    def test_acknowledgement_requires_revision_and_response_version(self):
        for payload in ({},{"notes_revision":1},{"notes_revision":0,"response_version":0},{"notes_revision":1,"response_version":0,"acknowledged_by":"p2"}):
            with self.subTest(payload=payload),self.assertRaises(ValidationError):portal.PortalVersion(**payload)

    def test_parent_ack_timestamp_is_utc(self):
        rows=[dict(audience="parent",username="p1",version=1,acknowledged_revision=1,acknowledged_at=datetime(2026,11,6,12))]
        result=portal.portal_view(self.record(),rows,{"username":"p1"},"parent")
        self.assertTrue(result["my_response"]["acknowledged_at"].endswith("Z"))
        self.assertNotEqual(result["my_response"]["acknowledged_revision"],result["notes_revision"])

    def test_unassigned_teacher_cannot_access_record(self):
        cursor=MagicMock()
        cursor.fetchone.return_value={"id":1,"stud_id":"S1","teacher":"teacher1","details":"{}"}
        with self.assertRaises(Exception) as error:
            portal.authorized_record(cursor,1,{"username":"teacher2"},"teacher")
        self.assertEqual(error.exception.status_code,404)

    def test_parent_cookie_is_required_for_parent_api(self):
        app=FastAPI();app.include_router(portal.router)
        with TestClient(app) as client:
            response=client.get("/api/student-support/parent/students/S1")
            self.assertEqual(response.status_code,401)
            self.assertEqual(client.get("/api/student-support/teacher/records").status_code,401)

if __name__=="__main__":unittest.main()
