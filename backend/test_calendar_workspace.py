import os
os.environ.setdefault("ERP_AUTH_SECRET","calendar-tests-only")
import json
import unittest
from datetime import date
from unittest.mock import MagicMock,patch
from fastapi import HTTPException
import CalendarWorkspace as work
import InstituteWorkingDaysRouter as cal

class CalendarTransactionTests(unittest.TestCase):
    def setUp(self):
        self.conn=MagicMock();self.conn.database="qa_school";self.conn.cursor.return_value.fetchone.return_value={"acquired":1}
        for target,value in [("connect",self.conn)]:
            p=patch.object(cal,target,return_value=value);p.start();self.addCleanup(p.stop)
        p=patch.object(cal.database,"get_cached_setup_data",return_value={"courses":["Class 1","Class 2"],"sections_by_course":{"Class 1":["A"],"Class 2":["A"]}});p.start();self.addCleanup(p.stop)
        self.user={"role":"admin","username":"calendar_admin"}
        self.version=work.revision([],[])
        self.payload={"academic_year":"2027-28","expected_revision":self.version,"day_groups":[{"scopes":[{"course":"Class 1"}],"days":[{"on_date":"2028-02-01","status":"working","hours":4}]}]}

    def test_stale_revision_cannot_overwrite(self):
        with patch.object(work,"load_raw",return_value=([],[])),patch.object(cal,"_write_workspace_days") as write:
            with self.assertRaises(HTTPException) as error:work.execute_batch(work.BatchSave(**{**self.payload,"expected_revision":"stale"}),self.user)
        self.assertEqual(error.exception.status_code,409);write.assert_not_called();self.conn.commit.assert_not_called();self.conn.rollback.assert_called_once()

    def test_failed_second_group_rolls_back_the_whole_batch(self):
        payload=work.BatchSave(**{**self.payload,"month_groups":[{"scopes":[{"course":"Class 2"}],"months":[{"year":2028,"month":2,"working":20}]}]})
        with patch.object(work,"load_raw",return_value=([],[])),patch.object(cal,"_write_workspace_days") as day,patch.object(cal,"_write_workspace_months",side_effect=RuntimeError("failed month")):
            with self.assertRaises(RuntimeError):work.execute_batch(payload,self.user)
        day.assert_called_once();self.assertIs(day.call_args.args[2],self.conn);self.conn.commit.assert_not_called();self.conn.rollback.assert_called_once()

    def test_locked_scope_blocks_legacy_and_new_clients(self):
        lock={"course":"Class 1","section":"A","year":2028,"month":2,"actor":"admin"}
        monthly=[{"id":1,"Course":"__INSTITUTE__","Section":"","calendar_meta":json.dumps({"managed":True,"_workspace":{"locks":[lock]}})}]
        for legacy in [False,True]:
            payload=work.BatchSave(**{**self.payload,"expected_revision":work.revision([],monthly)})
            with patch.object(work,"load_raw",return_value=([],monthly)),patch.object(cal,"_write_workspace_days") as write:
                with self.assertRaises(HTTPException) as error:work.execute_batch(payload,self.user,legacy=legacy)
            self.assertEqual(error.exception.status_code,423);write.assert_not_called()

    def test_success_records_before_after_actor_and_reason(self):
        day={"on_date":date(2028,2,1),"course":"Class 1","section":"","status":"working","note":"","details_json":json.dumps({"hours":4})}
        with patch.object(work,"load_raw",side_effect=[([],[]),([day],[]),([day],[])]),patch.object(cal,"_write_workspace_days"),patch.object(work,"store_governance") as store:
            result=work.execute_batch(work.BatchSave(**self.payload),self.user)
        self.conn.commit.assert_called_once();self.conn.rollback.assert_not_called();entry=store.call_args.args[2]["history"][0]
        self.assertIsNone(entry["before"]);self.assertEqual(entry["after"]["hours"],4);self.assertEqual(entry["actor"],"calendar_admin");self.assertNotEqual(result["revision"],self.version)

    def test_reopening_requires_a_reason(self):
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):work.LockChange(scope={},year=2028,month=2,locked=False,reason="")

    def test_template_requires_unique_weekdays_and_valid_saturdays(self):
        from pydantic import ValidationError
        days=[{"weekday":i,"working":i in range(1,6)} for i in range(7)]
        self.assertEqual(len(work.WeeklyTemplate(name="Primary",days=days).days),7)
        with self.assertRaises(ValidationError):work.WeeklyTemplate(name="Bad",days=[days[0]]*7)
        with self.assertRaises(ValidationError):work.WeeklyTemplate(name="Bad",days=days,saturday_holidays=[6])

    def test_no_new_schema_or_duplicate_count_storage_for_history(self):
        self.assertEqual(work.governance([]),{})
        self.assertNotEqual(work.revision([],[]),work.revision([{ "status":"holiday"}],[]))

    def test_draft_namespace_isolated_by_tenant_and_user(self):
        with patch.object(work,"get_tenant_id",return_value="school_a"):
            first=work.workspace_extras([],[],{"username":"admin"})["draft_namespace"]
        with patch.object(work,"get_tenant_id",return_value="school_b"):
            second=work.workspace_extras([],[],{"username":"admin"})["draft_namespace"]
        self.assertNotEqual(first,second)
