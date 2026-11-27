"""Opt-in MySQL integration checks. Run with ERP_TEST_DB=1 and ERP_AUTH_SECRET set."""
import os
import unittest
import uuid
from unittest.mock import patch
from fastapi import HTTPException
from pydantic import ValidationError
import ExamsMarksRouter as routes
from database import get_db_connection
from exam_config_history import ensure_history

@unittest.skipUnless(os.getenv('ERP_TEST_DB') == '1', 'Requires explicit local test database opt-in')
class ExamConfigurationTests(unittest.TestCase):
    def setUp(self):
        self.course = 'UX-' + uuid.uuid4().hex[:12]
        self.year = '2026-2027'
        self.user = {'username': 'ux-verification'}
        conn=get_db_connection();ensure_history(conn);conn.close()
        for exam in ['Source','Target','Untouched']:
            routes.add_exam(routes.AddExamPayload(course=self.course,academic_year=self.year,exam=exam),self.user)
    def tearDown(self):
        conn=get_db_connection();cursor=conn.cursor()
        for table,col in [('exam_configuration_history','course'),('Exams_Marks','Course'),('Exams_PD_PaperNamesAndMaxPassMarks','Course'),('Exams_PD_Exams_List','Course'),('Exams_PD_Total_Papers','Course')]:
            cursor.execute('DELETE FROM '+table+' WHERE '+col+'=%s',(self.course,))
        conn.commit();conn.close()
    def payload(self, **kwargs):
        data=dict(course=self.course,academic_year=self.year,exam='Source',papers=[dict(index=1,name='English',max=100,pass_mark=35)],total_papers=1)
        data.update(kwargs)
        return routes.SavePapersPayload(**data)
    def papers(self,exam):
        return routes.get_papers(self.course,exam,self.year,self.user)['papers']
    def test_selected_apply_history_restore_and_scope(self):
        result=routes.save_papers(self.payload(target_exams=['Source','Target']),self.user)
        self.assertEqual(result['exams_updated'],2)
        self.assertEqual(self.papers('Target')[0]['name'],'English')
        self.assertEqual(self.papers('Untouched')[0]['name'],'')
        history=routes.configuration_history(self.course,'Source',self.year,self.user)['versions']
        self.assertEqual(len(history),2)
        self.assertEqual(history[0]['saved_by'],'ux-verification')
        self.assertEqual(history[-1]['action'],'baseline')
        routes.restore_configuration(routes.RestoreConfigurationPayload(course=self.course,academic_year=self.year,exam='Source',version_id=history[-1]['id']),self.user)
        self.assertEqual(self.papers('Source')[0]['name'],'')
        self.assertEqual(self.papers('Target')[0]['name'],'English')
        self.assertEqual(len(routes.configuration_history(self.course,'Source',self.year,self.user)['versions']),4)
        with self.assertRaises(HTTPException) as ctx:
            routes.restore_configuration(routes.RestoreConfigurationPayload(course=self.course,academic_year=self.year,exam='Untouched',version_id=history[0]['id']),self.user)
        self.assertEqual(ctx.exception.status_code,404)
    def test_apply_all_and_missing_paper_record(self):
        conn=get_db_connection();cursor=conn.cursor();cursor.execute('DELETE FROM Exams_PD_PaperNamesAndMaxPassMarks WHERE Course=%s AND Exam=%s',(self.course,'Target'));conn.commit();conn.close()
        result=routes.save_papers(self.payload(apply_to_all=True),self.user)
        self.assertEqual(result['exams_updated'],3)
        self.assertTrue(all(self.papers(exam)[0]['name']=='English' for exam in ['Source','Target','Untouched']))
    def test_rejects_invalid_targets_without_mutations(self):
        for targets in [[],['Other class exam']]:
            with self.assertRaises(HTTPException) as ctx:routes.save_papers(self.payload(target_exams=targets),self.user)
            self.assertEqual(ctx.exception.status_code,422)
        self.assertEqual(self.papers('Source')[0]['name'],'')
        self.assertEqual(routes.configuration_history(self.course,'Source',self.year,self.user)['versions'],[])
    def test_index_and_mark_validation(self):
        for index in [0,13]:
            with self.assertRaises(ValidationError):self.payload(papers=[dict(index=index,name='X',max=10,pass_mark=5)])
        for papers in [[dict(index=1,name='X',max=10,pass_mark=11)],[dict(index=1,name='X',max=10,pass_mark=5)]*2]:
            with self.assertRaises(HTTPException):routes.save_papers(self.payload(papers=papers),self.user)
    def test_history_moves_with_rename(self):
        routes.save_papers(self.payload(),self.user)
        routes.rename_exam(routes.RenameExamPayload(course=self.course,academic_year=self.year,old_exam='Source',new_exam='Renamed'),self.user)
        self.assertEqual(len(routes.configuration_history(self.course,'Renamed',self.year,self.user)['versions']),2)
        self.assertEqual(routes.configuration_history(self.course,'Source',self.year,self.user)['versions'],[])
    def test_deleted_exam_does_not_keep_old_versions(self):
        routes.save_papers(self.payload(),self.user)
        routes.delete_exam(self.course,'Source',self.year,self.user)
        self.assertEqual(routes.configuration_history(self.course,'Source',self.year,self.user)['versions'],[])
    def test_failure_rolls_back_papers_and_history(self):
        import exam_config_history
        original=exam_config_history.snapshot
        calls=[]
        def failing(*args,**kwargs):
            calls.append(1)
            if len(calls)==4:raise RuntimeError('Simulated storage failure')
            return original(*args,**kwargs)
        with patch.object(routes,'snapshot',side_effect=failing):
            with self.assertRaises(HTTPException):routes.save_papers(self.payload(target_exams=['Source','Target']),self.user)
        self.assertEqual(self.papers('Source')[0]['name'],'')
        self.assertEqual(self.papers('Target')[0]['name'],'')
        self.assertEqual(routes.configuration_history(self.course,'Source',self.year,self.user)['versions'],[])

if __name__=='__main__':unittest.main()
