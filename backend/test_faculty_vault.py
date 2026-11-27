import os
os.environ.setdefault('ERP_AUTH_SECRET','vault-test-only-secret')
import io,json,unittest,zipfile
from unittest.mock import MagicMock,patch
from fastapi import HTTPException,UploadFile
import FacultyHRMRouter as r
class VaultTests(unittest.IsolatedAsyncioTestCase):
    def archive(self,manifest,extra=None):
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:
            z.writestr('manifest.json',json.dumps(manifest))
            for k,v in (extra or {}).items():z.writestr(k,v)
        return UploadFile(filename='backup.zip',file=io.BytesIO(b.getvalue()))
    async def test_malformed_backups(self):
        for f in [UploadFile(filename='x.zip',file=io.BytesIO(b'bad')),self.archive([]),self.archive({'format':'faculty-document-vault-backup','documents':['bad']})]:
            with self.assertRaises(HTTPException) as e:await r.import_faculty_document_backup(f,True,False,{'role':'admin'})
            self.assertEqual(e.exception.status_code,400)
    async def test_preview_and_duplicates_never_insert(self):
        manifest={'format':'faculty-document-vault-backup','documents':[{'faculty_id':'F1','document_type':'Degree Certificate','file_name':'a.pdf','backup_path':'files/a.pdf'}]}
        for duplicate in [False,True]:
            conn=MagicMock();c=conn.cursor.return_value;c.fetchone.side_effect=[{'Facultyid':'F1'},{'id':2} if duplicate else None]
            with patch.object(r.database,'get_db_connection',return_value=conn),patch.object(r,'ensure_faculty_hrm_tables'):
                result=await r.import_faculty_document_backup(self.archive(manifest,{'files/a.pdf':b'%PDF-1.4'}),True,True,{'role':'admin'})
            self.assertEqual(result['imported'],0 if duplicate else 1)
            self.assertEqual(result['skipped_duplicates'],1 if duplicate else 0)
            self.assertFalse(any('INSERT' in call.args[0] for call in c.execute.call_args_list))
    async def test_unsafe_backup_path(self):
        conn=MagicMock();manifest={'format':'faculty-document-vault-backup','documents':[{'faculty_id':'F1','backup_path':'../secret'}]}
        with patch.object(r.database,'get_db_connection',return_value=conn),patch.object(r,'ensure_faculty_hrm_tables'):
            result=await r.import_faculty_document_backup(self.archive(manifest,{'../secret':b'no'}),True,False,{'role':'admin'})
        self.assertEqual(result['skipped_invalid'],1)
    async def test_invalid_version_paths_and_status_shapes_do_not_insert(self):
        for extra in ({"versions":[{"backup_path":"../private"}]},{"verification_status":["Verified"]}):
            conn=MagicMock();cursor=conn.cursor.return_value;cursor.fetchone.return_value={"Facultyid":"F1"}
            manifest={"format":"faculty-document-vault-backup","documents":[{"faculty_id":"F1","backup_path":"files/a.pdf",**extra}]}
            with patch.object(r.database,'get_db_connection',return_value=conn),patch.object(r,'ensure_faculty_hrm_tables'):
                result=await r.import_faculty_document_backup(self.archive(manifest,{"files/a.pdf":b"%PDF-1.4","../private":b"private"}),False,False,{'role':'admin'})
            self.assertEqual(result['skipped_invalid'],1)
            self.assertFalse(any('INSERT' in call.args[0] for call in cursor.execute.call_args_list))

    def test_metadata_validation(self):
        for payload in [{'verification_status':'Authentic'},{'issue_date':'2027-02-30'},{'issue_date':'2027-01-01','expiry_date':'2026-01-01'},{'title':'x'*181}]:
            with self.assertRaises(HTTPException):r.update_vault_metadata(1,payload,{'role':'admin'})
    def test_history_preserves_previous_values(self):
        conn=MagicMock();c=conn.cursor.return_value;c.fetchone.return_value={'Title':'Original','VerificationStatus':'Pending','HistoryJSON':'[]'}
        with patch.object(r.database,'get_db_connection',return_value=conn),patch.object(r,'ensure_faculty_hrm_tables'):
            r.update_vault_metadata(1,{'title':'Updated','verification_status':'Verified'},{'username':'reviewer','role':'admin'})
        params=c.execute.call_args.args[1];self.assertEqual(params[5:7],('Verified','reviewer'));self.assertEqual(json.loads(params[-2])[0]['previous']['Title'],'Original');conn.commit.assert_called_once()
    def test_library_filters_are_parameterized_and_paginated(self):
        c=MagicMock();c.fetchall.return_value=[]
        r.build_faculty_document_rows(c,"F1",{"page":2,"page_size":20,"search":"' OR 1=1 --","department":"Science","tab":"verified","sort":"expiry_asc"})
        sql,params=c.execute.call_args.args
        self.assertIn("LIMIT %s OFFSET %s",sql)
        self.assertIn("COUNT(*) OVER()",sql)
        self.assertNotIn("' OR 1=1",sql)
        self.assertEqual(params[-2:],(20,20))
        self.assertIn("%' OR 1=1 --%",params)
        self.assertIn("d.VerificationStatus='Verified'",sql)

    def test_policy_validation(self):
        for payload in [{'mandatory':['Fake']},{'mandatory':[],'rules':'bad'},{'mandatory':[],'reminder_days':0}]:
            with self.assertRaises(HTTPException):r.save_document_policy(payload,{'role':'admin'})
    async def test_invalid_replacement(self):
        with patch.object(r.database,'get_db_connection') as connect:
            with self.assertRaises(HTTPException):await r.replace_vault_document(1,UploadFile(filename='x.pdf',file=io.BytesIO(b'bad')),{'role':'admin'})
            connect.assert_not_called()
    async def test_mutations_are_admin_only(self):
        from inspect import signature
        for endpoint in [r.update_vault_metadata,r.replace_vault_document,r.save_document_policy,r.delete_faculty_document,r.import_faculty_document_backup]:
            dependency=signature(endpoint).parameters['user'].default.dependency
            with self.assertRaises(HTTPException):await dependency(None, {'role':'faculty'})
if __name__=='__main__':unittest.main()
