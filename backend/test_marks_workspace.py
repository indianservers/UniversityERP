import os
import unittest
import uuid
from fastapi import HTTPException
import ExamsMarksRouter as routes
import marks_workspace as mw
from database import get_db_connection

class DomainTests(unittest.TestCase):
    def test_validation_and_states(self):
        for value in [-1,101,'invalid',float('nan')]:
            with self.assertRaises(HTTPException): mw.normalize_value(value,100)
        self.assertIsNone(mw.normalize_value('',100))
        self.assertEqual(mw.normalize_value('ex',100),'EX')
        papers=[{'index':1,'max':100,'pass':35},{'index':2,'max':50,'pass':20}]
        rules=[{'Grade':'A','Min':80,'Max':100}]
        self.assertEqual(mw.calculate({'mark1':'EX','mark2':40},papers,rules)['percentage'],80)
        self.assertEqual(mw.calculate({'mark1':None,'mark2':40},papers,rules)['result'],'Incomplete')
        self.assertEqual(mw.calculate({'mark1':100,'mark2':19},papers,rules)['result'],'Fail')

@unittest.skipUnless(os.getenv('ERP_TEST_DB')=='1','Opt-in local MySQL integration fixture')
class WorkspaceIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.course='MarksTest-'+uuid.uuid4().hex[:10];self.year='2026-2027';self.exam='Entry Test';self.sid=self.course+'-1'
        self.admin={'username':'marks-test-admin','role':'admin'};self.staff={'username':'marks-test-staff','role':'examsmanager'}
        self.scope=mw.scope_key(self.course,'A',self.year,self.exam)
        conn=get_db_connection();mw.ensure_workspace(conn);cursor=conn.cursor()
        cursor.execute('INSERT INTO studfulldetails (Stud_ID,Stud_Name,Course,Section) VALUES (%s,%s,%s,%s)',(self.sid,'Test Student',self.course,'A'))
        cursor.execute('SELECT COALESCE(MAX(ID),0)+1 FROM Exams_PD_PaperNamesAndMaxPassMarks');paper_id=cursor.fetchone()[0]
        cursor.execute('SELECT COALESCE(MAX(ID),0)+1 FROM Exams_PD_Total_Papers');count_id=cursor.fetchone()[0]
        cursor.execute('SELECT COALESCE(MAX(ID),0)+1 FROM Exams_Grades');grade_id=cursor.fetchone()[0]
        cursor.execute('INSERT INTO Exams_PD_PaperNamesAndMaxPassMarks (ID,Course,AcademicYear,Exam,Paper1,MaxMark1,PassMark1,Paper2,MaxMark2,PassMark2) VALUES (%s,%s,%s,%s,%s,100,35,%s,50,20)',(paper_id,self.course,self.year,self.exam,'Hindi','English'))
        cursor.execute('INSERT INTO Exams_PD_Total_Papers (ID,Course,AcademicYear,Total_Papers) VALUES (%s,%s,%s,2)',(count_id,self.course,self.year))
        cursor.execute('INSERT INTO Exams_Grades (ID,Course,AcademicYear,Exam,Grade,Min,Max,Remark) VALUES (%s,%s,%s,%s,%s,0,100,%s)',(grade_id,self.course,self.year,self.exam,'A','Test'))
        conn.commit();conn.close()
    def tearDown(self):
        conn=get_db_connection();cursor=conn.cursor()
        cursor.execute('DELETE FROM marks_entry_state WHERE marks_id IN (SELECT ID FROM Exams_Marks WHERE Course=%s)',(self.course,))
        cursor.execute('DELETE FROM marks_entry_history WHERE scope=%s',(self.scope,));cursor.execute('DELETE FROM marks_workspace WHERE scope=%s',(self.scope,))
        for table in ['Exams_Marks','Exams_Absents','Exams_Grades','Exams_PD_PaperNamesAndMaxPassMarks','Exams_PD_Total_Papers','studfulldetails']:
            cursor.execute('DELETE FROM '+table+' WHERE Course=%s',(self.course,))
        conn.commit();conn.close()
    def load(self):return routes.get_marks_list(self.course,'A',self.exam,self.year,self.admin)
    def save(self,row,marks):return routes.save_marks(routes.SaveMarksPayload(entries=[routes.MarkEntry(id=row['id'],version=row['version'],marks=marks)]),self.staff)
    def transition(self,action,user=None):
        data=self.load();return routes.update_marks_workflow(routes.MarksWorkflowPayload(course=self.course,section='A',exam=self.exam,academic_year=self.year,action=action,revision=data['workflow']['revision']),user or self.admin)
    def test_full_entry_review_and_conflict_cycle(self):
        original=self.load()['marks'][0];self.assertEqual(original['result'],'Incomplete')
        self.save(original,{'mark1':'EX','mark2':40})
        current=self.load()['marks'][0];self.assertEqual(current['mark1'],'EX');self.assertEqual(current['percentage'],80)
        with self.assertRaises(HTTPException) as conflict:self.save(original,{'mark1':80})
        self.assertEqual(conflict.exception.status_code,409)
        self.transition('submit',self.staff)
        with self.assertRaises(HTTPException):self.save(current,{'mark2':45})
        with self.assertRaises(HTTPException) as denied:self.transition('approve',self.staff)
        self.assertEqual(denied.exception.status_code,403)
        self.transition('approve');self.transition('lock');self.transition('reopen')
        current=self.load()['marks'][0];self.save(current,{'mark1':None,'mark2':'AB'})
        restored=self.load()['marks'][0];self.assertIsNone(restored['mark1']);self.assertEqual(restored['mark2'],'AB')
        with self.assertRaises(HTTPException):self.transition('submit',self.staff)
        history=routes.marks_edit_history(self.course,'A',self.exam,self.year,0,self.admin)['history']
        self.assertEqual(len(history),6);self.assertEqual(history[0]['actor'],self.staff['username']);self.assertEqual(history[0]['after']['mark2'],'AB')
    def test_batch_is_atomic_and_bounds_enforced(self):
        row=self.load()['marks'][0]
        with self.assertRaises(HTTPException): self.save(row,{'mark1':80,'mark2':51})
        row=self.load()['marks'][0];self.assertIsNone(row['mark1'])
        self.assertEqual(routes.marks_edit_history(self.course,'A',self.exam,self.year,0,self.admin)['history'],[])
    def test_simultaneous_edit_rejects_one_writer(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        row=self.load()['marks'][0];barrier=Barrier(2)
        def write(value):
            barrier.wait()
            try:self.save(row,{'mark1':value});return 200
            except HTTPException as error:return error.status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes=list(pool.map(write,[81,82]))
        self.assertEqual(sorted(outcomes),[200,409])
        self.assertIn(self.load()['marks'][0]['mark1'],[81,82])
    def test_read_only_copy_and_stale_review(self):
        row=self.load()['marks'][0];self.save(row,{'mark1':90,'mark2':45})
        source=routes.marks_copy_source(self.course,'A',self.exam,self.year,self.admin)
        self.assertEqual(source['students'][0]['mark1'],90)
        payload=routes.MarksWorkflowPayload(course=self.course,section='A',exam=self.exam,academic_year=self.year,action='submit',revision=0)
        with self.assertRaises(HTTPException) as conflict:routes.update_marks_workflow(payload,self.staff)
        self.assertEqual(conflict.exception.status_code,409)

if __name__=='__main__':unittest.main()
