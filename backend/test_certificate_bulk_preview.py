import os
os.environ.setdefault('ERP_AUTH_SECRET','certificate-bulk-tests-only-local-secret-000000')
import unittest
from unittest.mock import MagicMock,patch
import TransferCertificateRouter as router

class BulkPreviewStudentQueryTests(unittest.TestCase):
 def setUp(self):
  self.cursor=MagicMock();self.cursor.fetchone.return_value={'total':450};self.cursor.fetchall.return_value=[{'Stud_ID':'201','Stud_Name':'Sample Student','Course':'X','Section':'A'}];self.conn=MagicMock();self.conn.cursor.return_value=self.cursor
 def test_lightweight_paginated_preview_reuses_authorized_student_query(self):
  with patch.object(router.database,'get_db_connection',return_value=self.conn),patch.object(router,'_has_column',return_value=False),patch.object(router,'ensure_transfer_certificate_tables') as ensure:
   result=router.search_students(q="O'Connor",course='X',section='A',limit=200,offset=200,include_tc_details=False,user={'role':'admin'})
  self.assertEqual(result['total'],450);self.assertTrue(result['has_more']);self.assertEqual(result['offset'],200);ensure.assert_not_called();sql,values=self.cursor.execute.call_args.args;self.assertIn('LIMIT %s OFFSET %s',sql);self.assertEqual(values[-2:],(200,200));self.assertNotIn("O'Connor",sql);self.assertIn("%O'Connor%",values);self.conn.close.assert_called_once()
 def test_existing_transfer_callers_can_keep_their_enriched_response(self):
  with patch.object(router.database,'get_db_connection',return_value=self.conn),patch.object(router,'_has_column',return_value=False),patch.object(router,'ensure_transfer_certificate_tables'),patch.object(router,'_existing_issued_tc',return_value={}),patch.object(router,'_student_fee_due',return_value={'total_due':0}),patch.object(router,'_attendance_summary',return_value={'days':0}):
   result=router.search_students(q='',course='X',section='',limit=40,offset=0,include_tc_details=True,user={'role':'admin'})
  self.assertIn('fee_due',result['students'][0]);self.assertIn('attendance_summary',result['students'][0]);self.assertFalse(result['students'][0]['tc_issued'])
 def test_counts_aggregate_active_students_by_class_and_section(self):
  self.cursor.fetchall.side_effect=[[{'Course':'X'},{'Course':'XI'}],[{'Course':'X','Section':'A'}],[{'Course':'X','Section':'A','student_count':12},{'Course':'X','Section':'B','student_count':8},{'Course':'XI','Section':'A','student_count':4}]]
  with patch.object(router.database,'get_db_connection',return_value=self.conn),patch.object(router,'_has_column',return_value=True),patch.object(router,'ensure_transfer_certificate_tables'),patch.object(router,'_get_tc_settings',return_value={}):
   result=router.get_transfer_certificate_meta(include_counts=True,user={'role':'admin'})
  self.assertEqual(result['student_count'],24);self.assertEqual(result['course_counts']['X'],20);self.assertEqual(result['section_counts']['X']['A'],12);self.assertIn('COALESCE(Deactive, 0) = 0',self.cursor.execute.call_args.args[0])
 def test_roll_alias_is_included_only_when_supported(self):
  with patch.object(router.database,'get_db_connection',return_value=self.conn),patch.object(router,'_has_column',side_effect=lambda c,t,k:k=='Roll_No'):
   router.search_students(q='',course='',section='',limit=40,offset=0,include_tc_details=False,user={'role':'admin'})
  self.assertIn('`Roll_No` AS RollNo',self.cursor.execute.call_args.args[0])
 def test_issuance_rejects_a_different_design_type_before_writing(self):
  import CertificateRecordsRouter as records
  from fastapi import HTTPException
  payload=records.CertificateIssuePayload(stud_id='1',certificate_type='conduct',design_document={'schema':'certificate-studio','version':1,'width':1123,'height':794,'pages':[{'objects':[]}],'certificateType':'study'})
  with patch.object(records.database,'get_db_connection') as connect:
   with self.assertRaises(HTTPException) as failure:records.issue_student_certificate(payload,user={'role':'admin'})
   self.assertEqual(failure.exception.status_code,422);connect.assert_not_called()
if __name__=='__main__':unittest.main()
