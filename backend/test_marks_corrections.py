import unittest
from fastapi import HTTPException
import test_marks_workspace as fixtures
import ExamsMarksRouter as routes
from marks_corrections import CorrectionRequest, CorrectionDecision, ensure_corrections, correction_value
from database import get_db_connection


def endpoint(path):
    return next(route.endpoint for route in routes.router.routes if route.path == path and 'POST' in route.methods)


class CorrectionValidationTests(unittest.TestCase):
    def test_bounds_and_unchanged_marks(self):
        for value in [-1, 101, float('nan'), 'bad', 50]:
            with self.assertRaises(HTTPException):
                correction_value(value,100,50)
        self.assertEqual(correction_value('AB',100,50),'AB')
        self.assertIsNone(correction_value('',100,50))


class CorrectionIntegrationTests(fixtures.WorkspaceIntegrationTests):
    def setUp(self):
        super().setUp()
        conn=get_db_connection()
        try: ensure_corrections(conn)
        finally: conn.close()

    def tearDown(self):
        conn=get_db_connection()
        try:
            cursor=conn.cursor();cursor.execute('DELETE FROM marks_correction_requests WHERE scope=%s',(self.scope,));conn.commit()
        finally: conn.close()
        super().tearDown()

    def locked(self):
        row=self.load()['marks'][0]
        self.save(row,{'mark1':80,'mark2':40})
        self.transition('submit');self.transition('approve');self.transition('lock')
        return self.load()['marks'][0]

    def request(self,row,value=90,index=1):
        return endpoint('/marks/corrections')(CorrectionRequest(course=self.course,section='A',academic_year=self.year,exam=self.exam,marks_id=row['id'],paper_index=index,value=value,reason='Paper rechecked by teacher',version=row['version']),self.staff)

    def decide(self,request_id,action='approve',user=None):
        return endpoint('/marks/corrections/{request_id}/decision')(request_id,CorrectionDecision(action=action,reason='Verified paper and approved change'),user or self.admin)

    def test_specific_correction_preserves_lock_and_audit(self):
        row=self.locked();request=self.request(row,'AB')
        self.assertEqual(self.load()['marks'][0]['mark1'],80)
        with self.assertRaises(HTTPException) as denied:self.decide(request['id'],user=self.staff)
        self.assertEqual(denied.exception.status_code,403)
        self.decide(request['id'])
        current=self.load();self.assertEqual(current['workflow']['status'],'locked')
        self.assertEqual(current['marks'][0]['mark1'],'AB');self.assertEqual(current['marks'][0]['mark2'],40)
        with self.assertRaises(HTTPException):self.decide(request['id'])
        history=routes.marks_edit_history(self.course,'A',self.exam,self.year,0,self.admin)['history']
        self.assertEqual(history[0]['action'],'correction_approved');self.assertEqual(history[0]['after']['mark1'],'AB')

    def test_rejection_and_stale_approval(self):
        row=self.locked();first=self.request(row,90);second=self.request(row,45,2)
        self.decide(first['id'])
        with self.assertRaises(HTTPException) as stale:self.decide(second['id'])
        self.assertEqual(stale.exception.status_code,409)
        self.decide(second['id'],'reject')
        self.assertEqual(self.load()['marks'][0]['mark2'],40)

    def test_request_guards(self):
        row=self.load()['marks'][0]
        with self.assertRaises(HTTPException):self.request(row)
        row=self.locked()
        with self.assertRaises(HTTPException):self.request(row,101)
        request=self.request(row)
        with self.assertRaises(HTTPException) as duplicate:self.request(row)
        self.assertEqual(duplicate.exception.status_code,409)
        self.decide(request['id'],'reject')


if __name__=='__main__':unittest.main()
