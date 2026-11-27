"""Opt-in local MySQL tests; creates and removes isolated TCQA fixtures."""
import os
import unittest
import uuid
from fastapi import HTTPException
import TransferCertificateRouter as routes
import database

@unittest.skipUnless(os.getenv('ERP_TEST_DB') == '1', 'Requires local test DB opt-in')
class TcWorkflowIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.key='TCQA-'+uuid.uuid4().hex[:10]
        self.ids=[self.key+str(i) for i in range(3)]
        self.user={'username':'tc-workflow-test'}
        conn=database.get_db_connection();routes.ensure_transfer_certificate_tables(conn)
        cur=conn.cursor()
        for i,stud in enumerate(self.ids):
            cur.execute("INSERT INTO studfulldetails (Stud_ID,Stud_Name,AdmnNo,Course,Section,DOB,Doj,Deactive) VALUES (%s,%s,%s,%s,'A','2010-02-28','2016-06-01',0)",(stud,'TC Test Student',('' if i==2 else stud),self.key))
        conn.commit();conn.close()
    def tearDown(self):
        conn=database.get_db_connection();cur=conn.cursor()
        for stud in self.ids:
            cur.execute('SELECT certificate_id FROM transfer_certificate_records WHERE stud_id=%s',(stud,))
            certs=[row[0] for row in cur.fetchall()]
            for cert in certs:
                for table in ['transfer_certificate_history','transfer_certificate_print_log','student_certificate_log']:
                    cur.execute('DELETE FROM '+table+' WHERE certificate_id=%s',(cert,))
                cur.execute('DELETE FROM tcreport_copy1 WHERE CertificateID=%s',(cert,))
            cur.execute('DELETE FROM transfer_certificate_records WHERE stud_id=%s',(stud,))
            cur.execute('DELETE FROM studfulldetails WHERE Stud_ID=%s',(stud,))
        conn.commit();conn.close()
    def payload(self,**changes):
        data=dict(stud_id=self.ids[0],academic_year='2026-2027',class_left=self.key,date_of_leaving='2026-11-04',tc_application_date='2026-11-04',issue_date='2026-11-05',reason_for_leaving='Test transfer',father_name='Test Father',mother_name='Test Mother',guardian_name='Test Guardian',dob_words='Twenty-eighth February two thousand ten',date_admission='2016-06-01',conduct='Good')
        data.update(changes);return routes.TransferCertificatePayload(**data)
    def test_lifecycle_audit_duplicate_identity_and_cancellation(self):
        cert=routes.create_transfer_certificate(self.payload(),self.user)['certificate_id']
        row=routes.get_transfer_certificate(cert,self.user)['record']
        self.assertEqual(row['guardian_name'],'Test Guardian')
        self.assertEqual(row['dob_words'],'Twenty-eighth February two thousand ten')
        for payload in [self.payload(conduct='Excellent'),self.payload(stud_id=self.ids[1],correction_note='Wrong student'),self.payload(is_duplicate=True,original_certificate_id=cert,duplicate_reason='Wrong identity',correction_note='Wrong identity')]:
            with self.assertRaises(HTTPException):routes.update_transfer_certificate(cert,payload,self.user)
        routes.update_transfer_certificate(cert,self.payload(conduct='Excellent',correction_note='Correct conduct'),self.user)
        history=routes.get_tc_history(cert,self.user)['history'];self.assertEqual(history[0]['changes']['conduct'],{'before':'Good','after':'Excellent'})
        with self.assertRaises(HTTPException):routes.create_transfer_certificate(self.payload(is_duplicate=True,original_certificate_id=cert),self.user)
        with self.assertRaises(HTTPException):routes.create_transfer_certificate(self.payload(is_duplicate=True,original_certificate_id='WRONG',duplicate_reason='Lost'),self.user)
        duplicate=routes.create_transfer_certificate(self.payload(is_duplicate=True,original_certificate_id=cert,duplicate_reason='Lost original'),self.user)['certificate_id']
        self.assertEqual(routes.get_transfer_certificate(duplicate,self.user)['record']['original_certificate_id'],cert)
        routes.cancel_transfer_certificate(cert,routes.TransferCertificateCancelPayload(reason='Test cancellation'),self.user)
        self.assertEqual(routes.get_tc_history(cert,self.user)['history'][0]['action'],'cancelled')
        with self.assertRaises(HTTPException):routes.update_transfer_certificate(cert,self.payload(correction_note='Try reopening'),self.user)
    def test_bulk_exclusions_and_missing_details(self):
        payload=routes.BulkTransferCertificatePayload(course=self.key,section='A',academic_year='2026-2027',class_left=self.key,date_of_leaving='2026-11-04',tc_application_date='2026-11-04',issue_date='2026-11-05',reason_for_leaving='Test transfer',excluded_student_ids=[self.ids[1]])
        result=routes.bulk_generate_transfer_certificates(payload,self.user)
        self.assertEqual([row['stud_id'] for row in result['created']],[self.ids[0]])
        self.assertEqual({row['reason'] for row in result['skipped']},{'excluded','missing_or_invalid_details'})
    def test_bulk_only_reviewed_students_are_issued(self):
        payload=routes.BulkTransferCertificatePayload(course=self.key,section='A',academic_year='2026-2027',class_left=self.key,date_of_leaving='2026-11-04',tc_application_date='2026-11-04',issue_date='2026-11-05',reason_for_leaving='Test transfer',included_student_ids=[self.ids[0]])
        result=routes.bulk_generate_transfer_certificates(payload,self.user)
        self.assertEqual([row['stud_id'] for row in result['created']],[self.ids[0]])
        self.assertEqual({row['reason'] for row in result['skipped']},{'not_reviewed'})
if __name__=='__main__':unittest.main()
