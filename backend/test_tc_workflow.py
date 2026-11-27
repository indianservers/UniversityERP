import unittest
from datetime import date
from tc_workflow import validate_certificate, changed_fields
class TcWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.student=dict(Stud_Name='Test Student',AdmnNo='T1',Course='X',DOB='2010-02-28',Doj='2016-06-01')
        self.payload=dict(status='issued',academic_year='2026-2027',class_left='X',date_of_leaving='2026-11-04',tc_application_date='2026-11-04',issue_date='2026-11-05',reason_for_leaving='Course completed',conduct='Good')
    def test_valid_issue_and_incomplete_draft(self):
        self.assertEqual(validate_certificate(self.payload,self.student),{})
        self.assertEqual(validate_certificate({'status':'draft'},{}),{})
        self.assertIn('reason_for_leaving',validate_certificate({**self.payload,'reason_for_leaving':''},self.student))
    def test_invalid_chronology_and_calendar(self):
        for changes in [{'issue_date':'2026-02-30'},{'date_of_leaving':'2026-11-06'},{'tc_application_date':'2026-11-07'}]:
            self.assertIn('issue_date',validate_certificate({**self.payload,**changes},self.student))
        self.assertIn('date_admission',validate_certificate({**self.payload,'date_admission':'2009-01-01'},self.student))
    def test_duplicate_and_cancel_safeguards(self):
        self.assertIn('duplicate_reason',validate_certificate({**self.payload,'is_duplicate':True},self.student))
        self.assertIn('status',validate_certificate({**self.payload,'status':'cancelled'},self.student))
    def test_audit_records_changes_excludes_operational_fields(self):
        changes=changed_fields({'conduct':'Good','verification_token':'old','updated_at':date(2026,1,1)},{'conduct':'Excellent','verification_token':'new','updated_at':date(2026,2,1)})
        self.assertEqual(changes,{'conduct':{'before':'Good','after':'Excellent'}})
if __name__=='__main__':unittest.main()
