import os
os.environ.setdefault("ERP_AUTH_SECRET", "student-support-test-only")
import json
import unittest
from unittest.mock import MagicMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
import StudentSupportRouter as support

BASE = dict(stud_id="S1", title="Term review", meeting_date="2026-11-06", teacher="teacher1")

class StudentSupportTests(unittest.TestCase):
    def test_validation(self):
        for changes in ({"stud_id":" "}, {"title":" "}, {"teacher":" "}, {"kind":"invalid"}, {"meeting_date":"bad"}):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                support.SupportPayload(**{**BASE, **changes})

    def test_completed_action_requires_outcome(self):
        with self.assertRaises(ValidationError):
            support.Action(text="Practice", owner="Parent", due_date="2026-11-10", status="completed")
        action = support.Action(text="Practice", owner="Parent", due_date="2026-11-10", status="completed", outcome="Reviewed worksheet")
        self.assertEqual(action.status, "completed")

    def connection(self):
        conn = MagicMock()
        conn.cursor.return_value.fetchone.return_value = {"Stud_ID":"S1"}
        conn.cursor.return_value.lastrowid = 42
        return conn

    def test_create_commits_notes_and_actions(self):
        conn = self.connection()
        payload = support.SupportPayload(**BASE, actions=[dict(text="Read daily", owner="Parent", due_date="2026-11-10")])
        with patch.object(support, "_get_conn", return_value=conn), patch.object(support,"ensure_support_tables"), patch.object(support,"ensure_student_wellbeing_tables"):
            result = support.create_record(payload, {"username":"admin"})
        self.assertEqual(result["record_id"],42)
        query, values = next(call.args for call in conn.cursor.return_value.execute.call_args_list if "INSERT INTO student_support_records" in call.args[0])
        self.assertIn("INSERT INTO student_support_records",query)
        self.assertEqual(json.loads(values[6])["actions"][0]["owner"],"Parent")
        conn.commit.assert_called_once()
        conn.close.assert_called_once()

    def test_appointment_and_acknowledgement_validation(self):
        for changes in ({"start_time":"23:50","duration_minutes":30},
                        {"start_time":"09:00:30"}, {"duration_minutes":0},
                        {"acknowledged_by":"Parent"}, {"acknowledged_on":"2026-11-06"},
                        {"parent_rating":6}, {"status":"absent","attendance":"present"}):
            with self.subTest(changes=changes), self.assertRaises(ValidationError):
                support.SupportPayload(**{**BASE, **changes})
        self.assertEqual(str(support.SupportPayload(**BASE,start_time="09:30",acknowledged_by="Parent",acknowledged_on="2026-11-06").start_time),"09:30:00")

    def test_contact_attempt_cannot_have_empty_notes(self):
        with self.assertRaises(ValidationError):
            support.ContactAttempt(occurred_at="2026-11-06T09:00",notes=" ")

    def test_stale_edit_cannot_overwrite_record(self):
        cursor = MagicMock()
        cursor.fetchone.return_value = {"id":1,"version":2}
        for version in (None,1):
            with self.subTest(version=version), self.assertRaises(Exception) as error:
                support.lock_record(cursor,1,version)
            self.assertEqual(error.exception.status_code,409)

    def test_slot_conflict_is_rejected(self):
        cursor = MagicMock()
        cursor.fetchone.side_effect = [{"teacher":"teacher1"},{"id":2}]
        with self.assertRaises(Exception) as error:
            support.check_slot(cursor,support.SupportPayload(**BASE,start_time="09:00"))
        self.assertEqual(error.exception.status_code,409)

    def test_feedback_and_cancelled_meetings_do_not_reserve_slots(self):
        for changes in ({"kind":"feedback"},{"status":"cancelled"},{"status":"completed"}):
            cursor = MagicMock()
            support.check_slot(cursor,support.SupportPayload(**{**BASE,**changes},start_time="09:00"))
            cursor.execute.assert_not_called()

    def test_grievance_must_belong_to_student(self):
        conn = self.connection()
        conn.cursor.return_value.fetchone.side_effect = [{"Stud_ID":"S1"},None]
        with patch.object(support,"_get_conn",return_value=conn), patch.object(support,"ensure_support_tables"), patch.object(support,"ensure_student_wellbeing_tables"):
            with self.assertRaises(Exception) as error:
                support.create_record(support.SupportPayload(**BASE,grievance_id=5),{})
        self.assertEqual(error.exception.status_code,400)
        conn.rollback.assert_called_once()

    def test_missing_record_does_not_insert(self):
        conn = self.connection()
        conn.cursor.return_value.fetchone.side_effect = [{"Stud_ID":"S1"},None]
        with patch.object(support,"_get_conn",return_value=conn), patch.object(support,"ensure_support_tables"), patch.object(support,"ensure_student_wellbeing_tables"):
            with self.assertRaises(Exception) as error:
                support.update_record(999,support.SupportPayload(**BASE),{})
        self.assertEqual(error.exception.status_code,404)
        conn.commit.assert_not_called()

    def test_read_filters_parameterized_and_decodes_actions(self):
        cursor=MagicMock()
        cursor.fetchall.return_value=[{"id":1,"stud_id":"S1","details":json.dumps({"title":"Review","actions":[]})}]
        result=support.read_support_records(cursor,stud_id="S1'",teacher="t",course="6",section="A")
        sql,params=cursor.execute.call_args_list[0].args
        self.assertNotIn("S1'",sql)
        self.assertEqual(params,("S1'","t","6","A"))
        self.assertEqual(result[0]["title"],"Review")

    def test_non_admin_cannot_read_private_support_notes(self):
        from AuthRouter import get_current_user
        app = FastAPI(); app.include_router(support.router)
        app.dependency_overrides[get_current_user] = lambda: {"username":"parent1","role":"parent"}
        with TestClient(app) as client:
            for method, path in (("GET","/records"), ("GET","/records/1"),
                                 ("GET","/records/1/history"), ("POST","/records"),
                                 ("PUT","/records/1"), ("DELETE","/records/1?version=1"),
                                 ("POST","/records/1/archive"), ("POST","/records/1/restore")):
                with self.subTest(method=method,path=path):
                    self.assertEqual(client.request(method,"/api/student-support"+path,json={**BASE,"version":1}).status_code,403)

    def test_api_rejects_invalid_payload(self):
        app=FastAPI(); app.include_router(support.router)
        app.dependency_overrides[support.access]=lambda: {"username":"admin","role":"admin"}
        with TestClient(app) as client:
            self.assertEqual(client.post("/api/student-support/records",json={**BASE,"meeting_date":"wrong"}).status_code,422)

if __name__ == "__main__": unittest.main()
