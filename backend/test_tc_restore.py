import os
os.environ.setdefault('ERP_AUTH_SECRET','tc-tests-only-not-a-production-secret-000000000')
import unittest
from unittest.mock import MagicMock, patch
from fastapi import HTTPException
import TransferCertificateRouter as tc

class RestoreTests(unittest.TestCase):
    def cursor(self, duplicate=False, other=False):
        c=MagicMock()
        c.fetchone.side_effect=[{'certificate_id':'TC1','stud_id':'S1','status':'issued','is_duplicate':duplicate}, {'certificate_id':'TC2'} if other else None, {'Stud_ID':'S1'}]
        c.fetchall.return_value=[{'certificate_id':'D1','stud_id':'S1','status':'issued','is_duplicate':1}]
        return c
    def payload(self,**kw):
        return tc.TransferCertificateCancelPayload(reason='Issued by mistake',restore_student=True,course='X',section='A',**kw)
    @patch.object(tc,'_get_tc_settings')
    @patch.object(tc,'_audit_tc')
    def test_restore_reactivates_and_cancels_duplicates(self,audit,settings):
        c=self.cursor()
        tc._cancel_and_restore(c,'TC1',self.payload(),{'username':'admin'})
        updates=[(args[0],args[1]) for args,_ in c.execute.call_args_list if args[0].startswith('UPDATE')]
        self.assertTrue(any('Deactive=0' in sql and params==('X','A','S1') for sql,params in updates))
        self.assertEqual(sum('transfer_certificate_records SET' in sql for sql,_ in updates),2)
        self.assertEqual(audit.call_args_list[0].args[2],'restored')
    @patch.object(tc,'_get_tc_settings')
    def test_duplicate_and_other_original_cannot_restore(self,settings):
        for c in [self.cursor(duplicate=True),self.cursor(other=True)]:
            with self.assertRaises(HTTPException):tc._cancel_and_restore(c,'TC1',self.payload(),{})
            self.assertFalse(any(args[0].startswith('UPDATE') for args,_ in c.execute.call_args_list))
    @patch.object(tc,'_get_tc_settings')
    def test_whitespace_reason_rejected(self,settings):
        with self.assertRaises(HTTPException):tc._cancel_and_restore(MagicMock(),'TC1',tc.TransferCertificateCancelPayload(reason=' '),{})
    @patch.object(tc,'_cancel_and_restore',side_effect=[None,HTTPException(409,'conflict')])
    @patch.object(tc,'ensure_transfer_certificate_tables')
    @patch.object(tc.database,'get_db_connection')
    def test_bulk_restore_rolls_back_all_on_conflict(self,db,ensure,restore):
        conn=db.return_value
        with self.assertRaises(HTTPException):tc.bulk_restore_students(tc.BulkRestorePayload(certificate_ids=['TC1','TC2'],reason='Wrong batch',course='X',section='A'),{})
        conn.rollback.assert_called_once()
        conn.commit.assert_not_called()
    @patch.object(tc,'_get_tc_settings',return_value={})
    @patch.object(tc,'ensure_student_certificate_log_table')
    @patch.object(tc,'ensure_transfer_certificate_tables')
    @patch.object(tc.database,'get_db_connection')
    def test_batch_retry_returns_saved_result(self,db,ensure,log,settings):
        import hashlib,json
        payload=tc.BulkTransferCertificatePayload(course='X',request_id='same')
        digest=hashlib.sha256(json.dumps(payload.model_dump(exclude={'request_id'}),sort_keys=True).encode()).hexdigest()
        db.return_value.cursor.return_value.fetchone.return_value={'payload_hash':digest,'result_json':'{"batch_id":"same","created":[]}'}
        self.assertEqual(tc.bulk_generate_transfer_certificates(payload,{})['batch_id'],'same')
        db.return_value.commit.assert_not_called()

class IssueStopTests(unittest.TestCase):
    def test_original_issue_stops_student_even_when_optional_flag_is_false(self):
        conn=MagicMock()
        payload=tc.TransferCertificatePayload(stud_id='S1',status='issued',deactivate_student=False)
        with patch.object(tc.database,'get_db_connection',return_value=conn), patch.object(tc,'ensure_transfer_certificate_tables'), patch.object(tc,'ensure_student_certificate_log_table'), patch.object(tc,'_get_tc_settings',return_value={}), patch.object(tc,'_fetch_student',return_value={'Stud_ID':'S1'}), patch.object(tc,'_existing_issued_tc',return_value=None), patch.object(tc,'_student_fee_due',return_value={}), patch.object(tc,'_next_tc_id',return_value='TC1'), patch.object(tc,'_upsert_transfer_certificate'), patch.object(tc,'_mark_student_inactive') as stop:
            tc.create_transfer_certificate(payload,{'username':'admin'})
            stop.assert_called_once_with(conn.cursor.return_value,'S1','')
            conn.commit.assert_called_once()

if __name__=='__main__':unittest.main()
