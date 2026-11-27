import os
os.environ.setdefault("ERP_AUTH_SECRET", "calendar-tests-only")
import unittest
from datetime import date
from unittest.mock import MagicMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from AuthRouter import get_current_user
import InstituteWorkingDaysRouter as cal

class CalendarTests(unittest.TestCase):
    def setUp(self):
        app=FastAPI()
        app.include_router(cal.router)
        self.user={"username":"admin","role":"admin"}
        app.dependency_overrides[get_current_user]=lambda:self.user
        self.client=TestClient(app)
        self.conn=MagicMock()
        self.cursor=self.conn.cursor.return_value
        self.cursor.fetchall.return_value=[]
        self.cursor.fetchone.return_value={"acquired":1,"next_id":1}
        setup_patch=patch.object(cal.database,"get_cached_setup_data",return_value={"courses":[],"sections_by_course":{}})
        setup_patch.start()
        self.addCleanup(setup_patch.stop)
        p=patch.object(cal,"connect",return_value=self.conn)
        p.start()
        self.addCleanup(p.stop)
        self.payload={"year":2028,"month":2,"days":[{"on_date":"2028-02-01","status":"working"}]}

    def test_leap_year_totals(self):
        self.cursor.fetchall.return_value=[{"on_date":date(2028,2,1),"status":"working","note":""},{"on_date":date(2028,2,2),"status":"holiday","note":"Festival"}]
        r=self.client.get("/api/institute-working-days?year=2028")
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json()["months"][1],{"month":2,"working":1,"holidays":1,"unmarked":27})

    def test_validation(self):
        for days in [[{"on_date":"2028-03-01","status":"working"}],[{"on_date":"2027-02-29","status":"working"}],[{"on_date":"2028-02-01","status":"present"}],self.payload["days"]*2]:
            r=self.client.post("/api/institute-working-days",json={**self.payload,"days":days})
            self.assertEqual(r.status_code,422)
        cal.connect.assert_not_called()

    def test_save_and_clear(self):
        self.payload["days"].append({"on_date":"2028-02-02","status":"unmarked"})
        r=self.client.post("/api/institute-working-days",json=self.payload)
        self.assertEqual(r.status_code,200)
        writes=[call.args[0] for call in self.cursor.execute.call_args_list]
        self.assertTrue(any(sql.startswith("INSERT INTO institute_working_days") for sql in writes))
        self.assertTrue(any(sql.startswith("DELETE FROM institute_working_days") for sql in writes))
        self.conn.commit.assert_called_once()

    def test_admin_write_access(self):
        self.user["role"]="faculty"
        self.assertEqual(self.client.post("/api/institute-working-days",json=self.payload).status_code,403)
        cal.connect.assert_not_called()

    def test_rollback(self):
        self.cursor.execute.side_effect=RuntimeError("database failure")
        with self.assertRaises(RuntimeError):
            cal.save_calendar(cal.MonthSave(**self.payload),self.user)
        self.conn.rollback.assert_called_once()
        self.conn.commit.assert_not_called()
        self.conn.close.assert_called_once()


class WorkspaceCalendarTests(CalendarTests):
    def setUp(self):
        super().setUp()
        p=patch.object(cal.database,"get_cached_setup_data",return_value={"courses":["Class 1","Class 2"],"sections_by_course":{"Class 1":["A"],"Class 2":["A"]}})
        p.start()
        self.addCleanup(p.stop)
        self.workspace={"academic_year":"2027-28","scopes":[{"course":"Class 1"},{"course":"Class 2"}],"days":[{"on_date":"2028-02-29","status":"working","hours":4,"periods":6}]}

    def test_scoped_bulk_is_one_transaction(self):
        response=self.client.post("/api/institute-working-days/workspace/days",json=self.workspace)
        self.assertEqual(response.status_code,200)
        inserts=[call for call in self.cursor.execute.call_args_list if call.args[0].startswith("INSERT INTO institute_working_days")]
        self.assertEqual(len(inserts),2)
        self.conn.commit.assert_called_once()
        self.assertEqual(inserts[0].args[1][1],"Class 1")

    def test_invalid_scope_and_outside_year_do_not_write(self):
        for payload in [{**self.workspace,"scopes":[{"course":"Another Institute Class"}]},{**self.workspace,"days":[{"on_date":"2029-02-01","status":"working"}]},{**self.workspace,"academic_year":"bad-year"}]:
            response=self.client.post("/api/institute-working-days/workspace/days",json=payload)
            self.assertEqual(response.status_code,422)
        self.conn.commit.assert_not_called()

    def test_unmarked_class_masks_default_instead_of_deleting_it(self):
        self.workspace["days"][0]["status"]="unmarked"
        response=self.client.post("/api/institute-working-days/workspace/days",json=self.workspace)
        self.assertEqual(response.status_code,200)
        self.assertFalse(any("DELETE" in call.args[0] for call in self.cursor.execute.call_args_list))

    def test_holiday_hours_are_zero(self):
        row=cal.DayEntry(on_date="2028-02-01",status="holiday",hours=9,periods=8)
        self.assertEqual(row.hours,0)
        self.assertEqual(row.periods,0)

    def test_monthly_ranges(self):
        from pydantic import ValidationError
        for values in [{"working":30},{"working":22,"holidays":8},{"working":1.2},{"working":2,"hours":49},{"working":float("nan")}]:
            with self.assertRaises(ValidationError):
                cal.MonthlyEntry(year=2028,month=2,**values)

    def test_scoped_api_requires_admin(self):
        self.user["role"]="faculty"
        self.assertEqual(self.client.post("/api/institute-working-days/workspace/days",json=self.workspace).status_code,403)
        self.assertEqual(self.client.post("/api/institute-working-days/workspace/months",json={"academic_year":"2027-28","scopes":[{}],"months":[]}).status_code,403)
        cal.connect.assert_not_called()

    def test_bulk_failure_rolls_back_all_classes(self):
        writes=[]
        def fail_second_class(sql,params=None):
            if sql.startswith("INSERT INTO institute_working_days"):
                writes.append(params)
                if len(writes)==2:raise RuntimeError("second class failed")
        self.cursor.execute.side_effect=fail_second_class
        with self.assertRaises(RuntimeError):
            cal.save_workspace_days(cal.WorkspaceDaySave(**self.workspace),self.user)
        self.conn.rollback.assert_called_once()
        self.conn.commit.assert_not_called()
