import asyncio
import hashlib
import io
import json
import os
import sys
import unittest
import uuid
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch
from urllib.parse import parse_qs, urlparse

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.requests import Request

os.environ.setdefault('ERP_AUTH_SECRET', 'drive-test-auth-secret-not-used-outside-tests')
from drive_documents.policy import allowed, folder_parts, scope_key, validate_file
from drive_documents import google
from drive_documents.service import Documents
from drive_documents.store import Store
import DriveDocumentsRouter as routes


def principal(role='admin', username=None, school='1'):
    return dict(role=role, username=username or role, school_id=school, session_id='test-session')


def doc(**kwargs):
    value=dict(id='d',scope='school',category='report_card',classification='standard',record_type='student',record_id='S1',academic_year='2026-2027',course='I Class',section='A',subject='Math',admission_year='2022',state='draft',current_version=1,deleted_at=None)
    value.update(kwargs)
    return value


def context(**kwargs):
    value=dict(scope='school',identity={},assignments=[],linked_children={},released_students=[],grants=[])
    value.update(kwargs)
    return value


class PolicyTests(unittest.TestCase):
    def test_admin_still_cannot_cross_school(self):
        self.assertFalse(allowed(principal(),doc(scope='another'),'read',context()))

    def test_scopes_include_both_tenant_and_school(self):
        self.assertNotEqual(scope_key('branch1',1),scope_key('branch2',1))
        self.assertNotEqual(scope_key('branch1',1),scope_key('branch1',2))
        with self.assertRaises(HTTPException): scope_key('', '')

    def test_parent_draft_and_unlinked_child_denied(self):
        ctx=context(linked_children={'S1':{'can_view_fees':1,'can_view_exams':1}},released_students=['S1'])
        self.assertFalse(allowed(principal('parent'),doc(),'read',ctx))
        self.assertTrue(allowed(principal('parent'),doc(state='published'),'read',ctx))
        self.assertFalse(allowed(principal('parent'),doc(state='published'),'read',context(linked_children={'S2':{}},released_students=['S1'])))

    def test_parent_existing_fee_exam_restrictions_respected(self):
        ctx=context(linked_children={'S1':{'can_view_fees':0,'can_view_exams':0}},released_students=['S1'])
        self.assertFalse(allowed(principal('parent'),doc(state='published'),'read',ctx))
        self.assertFalse(allowed(principal('parent'),doc(state='published',category='fee_receipt',classification='financial'),'read',ctx))

    def test_student_requires_explicit_identity_and_release(self):
        self.assertFalse(allowed(principal('student','S1'),doc(state='published'),'read',context(released_students=['S1'])))
        self.assertTrue(allowed(principal('student'),doc(state='published'),'read',context(identity={'student_id':'S1'},released_students=['S1'])))
        self.assertFalse(allowed(principal('student'),doc(state='published'),'read',context(identity={'student_id':'S2'},released_students=['S1'])))

    def test_released_identity_medical_employment_never_portal_visible(self):
        for classification in ['identity','medical','employment']:
            self.assertFalse(allowed(principal('student'),doc(state='published',classification=classification),'read',context(identity={'student_id':'S1'},released_students=['S1'])))

    def test_teacher_exact_assignment_and_subject(self):
        ctx=context(assignments=[dict(academic_year='2026-2027',course='I Class',section='A',subject='Math')])
        self.assertTrue(allowed(principal('teacher'),doc(category='learning_material',record_type='class'),'upload',ctx))
        for values in [dict(subject='Science'),dict(section='B'),dict(academic_year='2025-2026'),dict(course='II Class')]:
            self.assertFalse(allowed(principal('teacher'),doc(category='learning_material',record_type='class',**values),'upload',ctx))

    def test_sensitive_role_boundaries_and_no_teacher_publishing(self):
        ctx=context(assignments=[dict(academic_year='2026-2027',course='I Class',section='A',subject='Math')],grants=['read','replace'])
        self.assertFalse(allowed(principal('teacher'),doc(),'publish',ctx))
        self.assertFalse(allowed(principal('teacher'),doc(classification='identity'),'read',ctx))
        self.assertTrue(allowed(principal('cashier'),doc(category='fee_receipt',classification='financial'),'upload',context()))
        self.assertFalse(allowed(principal('cashier'),doc(category='admission',classification='identity'),'read',context()))
        self.assertTrue(allowed(principal('admissions'),doc(category='admission',classification='identity'),'upload',context()))
        self.assertFalse(allowed(principal('admissions'),doc(category='admission',classification='medical'),'read',context()))

    def test_staff_own_employment_and_explicit_standard_grants(self):
        row=doc(record_type='staff',category='employment',classification='employment',record_id='F1')
        self.assertTrue(allowed(principal('staff'),row,'read',context(identity={'staff_id':'F1'})))
        self.assertFalse(allowed(principal('staff'),row,'read',context(identity={'staff_id':'F2'},grants=['read'])))
        self.assertFalse(allowed(principal('staff'),row,'replace',context(identity={'staff_id':'F1'})))
        self.assertTrue(allowed(principal('staff'),doc(),'read',context(grants=['read'])))
        self.assertFalse(allowed(principal('staff'),doc(),'read',context()))

    def test_unknown_role_deleted_document_and_fake_uploader_no_bypass(self):
        self.assertFalse(allowed(principal('guest'),doc(),'read',context(grants=['read'])))
        self.assertFalse(allowed(principal('teacher'),doc(deleted_at='now'),'read',context(grants=['read'])))
        self.assertFalse(allowed(principal('staff','uploader'),doc(created_by='uploader'),'read',context()))

    def test_folder_ids_do_not_collide_after_sanitization(self):
        self.assertNotEqual(folder_parts(doc(category='admission',record_id='A/B')),folder_parts(doc(category='admission',record_id='A_B')))
        parts=folder_parts(doc(category='report_card'))
        self.assertEqual(parts[0],'Academics')
        self.assertIn('S1',parts[-2])
        self.assertEqual(parts[-1],'Report Cards')

    def test_file_validation_rejects_spoofed_extensions_macros_and_limits(self):
        self.assertEqual(validate_file('card.pdf',b'%PDF-1.7\nhello',100)[1],'application/pdf')
        for name,data,limit in [('x.pdf',b'MZevil',100),('x.svg',b'<svg/>',100),('x.pdf',b'%PDF-x',3),('x.pdf',b'',100)]:
            with self.assertRaises(HTTPException): validate_file(name,data,limit)
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,'w') as z:
            z.writestr('[Content_Types].xml','types');z.writestr('word/document.xml','text');z.writestr('word/vbaProject.bin','macro')
        with self.assertRaises(HTTPException): validate_file('x.docx',buf.getvalue(),1048576)

    def test_office_document_and_unicode_filename(self):
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,'w') as z:
            z.writestr('[Content_Types].xml','types');z.writestr('xl/workbook.xml','text')
        name,mime=validate_file('marks.xlsx',buf.getvalue(),1048576)
        self.assertEqual(name,'marks.xlsx');self.assertIn('spreadsheet',mime)


class GoogleAdapterTests(unittest.TestCase):
    def test_tenant_specific_oauth_callback_and_nonlocal_http_rejected(self):
        values={'GOOGLE_DRIVE_DOCUMENT_CLIENT_ID':'client','GOOGLE_DRIVE_DOCUMENT_CLIENT_SECRET':'secret',
                'GOOGLE_DRIVE_DOCUMENT_REDIRECT_URI':'https://a.example.test/api/drive-documents/oauth/callback',
                'GOOGLE_DRIVE_DOCUMENT_REDIRECT_URIS':'{"branch-b":"https://b.example.test/api/drive-documents/oauth/callback"}'}
        with patch.dict(os.environ,values),patch('request_context.get_tenant_id',return_value='branch-b'):
            self.assertIn('b.example.test',google.config()['redirect_uri'])
        with patch.dict(os.environ,dict(values,GOOGLE_DRIVE_DOCUMENT_REDIRECT_URIS='',GOOGLE_DRIVE_DOCUMENT_REDIRECT_URI='http://school.example.test/callback')):
            with self.assertRaises(HTTPException):google.config()

    def test_google_errors_are_actionable_without_secret_response_bodies(self):
        from urllib.error import HTTPError
        for status,expected in [(401,409),(403,409),(429,503),(503,503),(404,410)]:
            error=HTTPError('https://www.googleapis.com/drive/v3/files',status,'failure',{},io.BytesIO(b'{"token":"TOP_SECRET"}'))
            with patch.object(google,'urlopen',side_effect=error),self.assertRaises(HTTPException) as result:
                google.http(google.FILES)
            self.assertEqual(result.exception.status_code,expected)
            self.assertNotIn('TOP_SECRET',str(result.exception.detail))

    def test_encryption_bound_to_school(self):
        with patch.dict(os.environ,{'GOOGLE_DRIVE_DOCUMENT_TOKEN_KEY':'test-key-'+'a'*40}):
            encrypted=google.encrypt('refresh-secret','school-a')
            self.assertNotIn('refresh-secret',encrypted)
            self.assertEqual(google.decrypt(encrypted,'school-a'),'refresh-secret')
            with self.assertRaises(HTTPException):google.decrypt(encrypted,'school-b')

    def test_no_insecure_default_encryption_key(self):
        with patch.dict(os.environ,{'GOOGLE_DRIVE_DOCUMENT_TOKEN_KEY':''}):
            with self.assertRaises(HTTPException):google.secret()

    def test_shared_or_wrong_school_drive_file_rejected(self):
        drive=google.Drive.access('not-real')
        for meta in [dict(ownedByMe=True,appProperties={'school_scope':'other'},permissions=[]),
                     dict(ownedByMe=True,appProperties={'school_scope':'school'},permissions=[{'type':'anyone','role':'reader'}]),
                     dict(ownedByMe=False,appProperties={'school_scope':'school'},permissions=[])]:
            with patch.object(drive,'metadata',return_value=meta),self.assertRaises(HTTPException):drive.verify_private('f','school')

    def test_resumable_upload_commits_chunks_and_uses_reserved_id(self):
        drive=google.Drive.access('not-real');content=b'x'*(1048576+7);checkpoints=[]
        location='https://www.googleapis.com/upload/drive/v3/files?upload_id=TEST'
        with patch.object(drive,'verify_private',side_effect=HTTPException(410,'missing')),patch.object(drive,'call',side_effect=[(200,{'Location':location},b''),(308,{'Range':'bytes=0-1048575'},b''),(200,{},b'{}')]) as call:
            drive.upload({'drive_file_id':'reserved','filename':'f.pdf','mime_type':'application/pdf','version':1},doc(), 'folder',content,None,lambda session,count:checkpoints.append(count))
            self.assertEqual(call.call_args_list[0].args[2]['id'],'reserved')
            self.assertEqual(checkpoints,[0,1048576,len(content)])
            self.assertEqual(call.call_args_list[-1].kwargs['headers']['Content-Range'],f'bytes 1048576-1048582/{len(content)}')

    def test_resumption_starts_after_last_confirmed_byte(self):
        drive=google.Drive.access('not-real');content=b'x'*(1048576+7)
        with patch.object(drive,'verify_private',side_effect=HTTPException(410,'missing')),patch.object(drive,'call',side_effect=[(308,{'Range':'bytes=0-1048575'},b''),(200,{},b'{}')]) as call:
            drive.upload({'drive_file_id':'f','filename':'f.pdf','mime_type':'application/pdf','version':1},doc(),'folder',content,'https://www.googleapis.com/upload/drive/v3/files?upload_id=T',lambda *args:None)
            self.assertEqual(len(call.call_args_list[-1].args[2]),7)

    def test_recovery_after_google_commit_does_not_upload_again(self):
        drive=google.Drive.access('not-real')
        meta=dict(md5Checksum='md5',size='3',appProperties={'document_id':'d'})
        with patch.object(drive,'verify_private',return_value=meta),patch.object(drive,'call') as call:
            drive.upload({'drive_file_id':'f','md5':'md5'},doc(),'folder',b'PDF',None,lambda *args:None)
            call.assert_not_called()

    def test_upload_session_ssrf_blocked(self):
        drive=google.Drive.access('not-real')
        with patch.object(drive,'verify_private',side_effect=HTTPException(410,'missing')),self.assertRaises(HTTPException):
            drive.upload({'drive_file_id':'f'},doc(),'folder',b'PDF','http://169.254.169.254/',lambda *args:None)

    def test_oauth_access_log_code_redaction(self):
        import logging
        record=logging.LogRecord('uvicorn.access',20,'',1,'%s %s %s %s %s',('client','GET','/api/drive-documents/oauth/callback?code=SECRET&state=NONCE','1.1',200),None)
        google.RedactOAuthAccess().filter(record)
        self.assertNotIn('SECRET',record.getMessage())


class ApiBoundaryTests(unittest.TestCase):
    def test_oversized_multipart_request_rejected_before_auth_or_body_parsing(self):
        app=FastAPI();app.add_middleware(routes.DocumentUploadLimit);app.include_router(routes.router)
        with TestClient(app) as client:
            response=client.post('/api/drive-documents/documents',headers={'Content-Length':str(53*1048576)},content=b'')
            self.assertEqual(response.status_code,413)

    def test_chunked_upload_also_has_a_hard_body_limit(self):
        chunk=b'x'*1048576
        async def receive():return {'type':'http.request','body':chunk,'more_body':True}
        async def app(scope,receive,send):
            for _ in range(54):await receive()
        async def send(message):pass
        with self.assertRaises(HTTPException) as result:
            asyncio.run(routes.DocumentUploadLimit(app)({'type':'http','method':'POST','path':'/api/drive-documents/documents','headers':[]},receive,send))
        self.assertEqual(result.exception.status_code,413)

    def test_anonymous_settings_and_guessed_document_id_rejected(self):
        app=FastAPI();app.include_router(routes.router)
        with TestClient(app) as client:
            self.assertEqual(client.get('/api/drive-documents/settings').status_code,401)
            self.assertEqual(client.get('/api/drive-documents/documents/guessed/content').status_code,401)
            self.assertEqual(client.get('/api/drive-documents/documents?audience=parent').status_code,401)

    def test_csrf_header_required_for_writes(self):
        req=Request({'type':'http','method':'POST','path':'/api/drive-documents/documents','headers':[],'query_string':b''})
        with patch.object(routes,'get_current_user',new=AsyncMock(return_value=principal())),self.assertRaises(HTTPException) as error:
            asyncio.run(routes.document_user(req))
        self.assertEqual(error.exception.status_code,403)

    def test_parent_audience_cannot_use_main_cookie(self):
        req=Request({'type':'http','method':'GET','path':'/api/drive-documents/documents','headers':[(b'cookie',b'erp_token=main')],'query_string':b'audience=parent'})
        with patch.object(routes,'get_current_parent',new=AsyncMock(side_effect=HTTPException(401,'missing parent'))) as parent_auth,patch.object(routes,'get_current_user') as main:
            with self.assertRaises(HTTPException):asyncio.run(routes.document_user(req))
            parent_auth.assert_awaited_once_with(None);main.assert_not_called()

    def test_tenant_host_mismatch_denied_before_db_access(self):
        with patch.object(routes,'is_multi_tenant_mode',return_value=True),patch.object(routes,'get_tenant_id',return_value='branch-a'),patch.object(routes.database,'get_db_connection') as db:
            with self.assertRaises(HTTPException):next(routes.service(principal(school='branch-b')))
            db.assert_not_called()

    def test_settings_are_admin_only_and_never_return_tokens(self):
        svc=Mock(user=principal('teacher'))
        with self.assertRaises(HTTPException):routes.settings(svc)
        svc.user=principal();svc.store.config.return_value={'enabled':1,'refresh_token':'TOP-SECRET','account_email':'admin@example.test','max_bytes':26214400}
        self.assertNotIn('TOP-SECRET',json.dumps(routes.settings(svc)))


class FakeDrive:
    def __init__(self, scope):
        self.scope=scope;self.files={'root':{'id':'root','name':'Private root','mimeType':'application/vnd.google-apps.folder','appProperties':{'school_scope':scope},'ownedByMe':True,'permissions':[{'role':'owner'}]}}
        self.uploads=0;self.fail_after_upload=False;self.fail_trash=False

    def generate_id(self):return 'fake_'+uuid.uuid4().hex
    def verify_private(self,file_id,scope,folder=False):
        meta=self.files.get(file_id)
        if not meta:raise HTTPException(410,'missing')
        if meta['appProperties']['school_scope']!=scope:raise HTTPException(409,'wrong school')
        return meta
    def create_folder(self,file_id,name,scope,parent=None):
        self.files[file_id]={'id':file_id,'name':name,'mimeType':'application/vnd.google-apps.folder','appProperties':{'school_scope':scope},'ownedByMe':True,'permissions':[{'role':'owner'}]}
        return self.files[file_id]
    def upload(self,version,document,parent,content,session,checkpoint):
        file_id=version['drive_file_id']
        if file_id in self.files:return
        self.uploads+=1
        checkpoint('https://www.googleapis.com/upload/drive/v3/files?upload_id=test',len(content))
        self.files[file_id]={'id':file_id,'data':content,'appProperties':{'school_scope':self.scope,'document_id':document['id']},'ownedByMe':True,'permissions':[{'role':'owner'}]}
        if self.fail_after_upload:
            self.fail_after_upload=False;raise HTTPException(503,'interrupted after remote commit')
    def download(self,file_id,limit):return self.files[file_id]['data']
    def trash(self,file_id):
        if self.fail_trash:raise HTTPException(503,'retry cleanup')
        self.files.pop(file_id,None)


@unittest.skipUnless(os.getenv('ERP_DRIVE_MYSQL_TESTS')=='1','Set ERP_DRIVE_MYSQL_TESTS=1 for isolated MySQL integration tests.')
class MySQLDocumentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import database
        from request_context import clear_request_context
        clear_request_context()
        cls.db_name='erp_drive_test_'+uuid.uuid4().hex[:12]
        config=database.refresh_db_config()
        if config.get('host') not in {'127.0.0.1','localhost','::1'}:
            raise RuntimeError('Drive integration tests require a local MySQL host')
        # Creating an isolated schema is maintenance work. A restricted school
        # runtime account must never be used to create or drop databases.
        cls.maintenance=database.schema_maintenance()
        cls.maintenance.__enter__()
        cls.addClassCleanup(cls.maintenance.__exit__,None,None,None)
        cls.base=database.get_provisioning_connection(host=config['host'],port=config.get('port',3306))
        cls.addClassCleanup(cls.base.close)
        cursor=cls.base.cursor()
        try:cursor.execute('CREATE DATABASE '+cls.db_name+' CHARACTER SET utf8mb4')
        finally:cursor.close()
        cls.addClassCleanup(cls.cleanup_database)
        cls.conn=database.get_provisioning_connection(cls.db_name,host=config['host'],port=config.get('port',3306))
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
        from migrate_drive_documents import migrate
        migrate(cls.conn)
        cursor=cls.conn.cursor()
        for sql in [
            'CREATE TABLE studfulldetails(Stud_ID VARCHAR(120) PRIMARY KEY,Course VARCHAR(120),Section VARCHAR(120),Doj VARCHAR(45),Batch VARCHAR(45))',
            'CREATE TABLE academicyears(AcademicYears VARCHAR(120) PRIMARY KEY)',
            'CREATE TABLE faculty(Facultyid VARCHAR(120) PRIMARY KEY)',
            'CREATE TABLE Parent_Student_Map(parent_username VARCHAR(120),stud_id VARCHAR(120),can_view_fees INT,can_view_exams INT)',
            'CREATE TABLE ERP_Users(username VARCHAR(120),role VARCHAR(20))',
            'CREATE TABLE admissions_pipeline_leads(id INT PRIMARY KEY,academic_year VARCHAR(120),converted_student_id VARCHAR(120))',
        ]:cursor.execute(sql)
        cls.conn.commit();cursor.close()

    @classmethod
    def cleanup_database(cls):
        if hasattr(cls,'conn'):cls.conn.close()
        cursor=cls.base.cursor()
        try:cursor.execute('DROP DATABASE '+cls.db_name)
        finally:cursor.close()

    def setUp(self):
        self.env=patch.dict(os.environ,{'GOOGLE_DRIVE_DOCUMENT_TOKEN_KEY':'test-only-encryption-key-'+'x'*40});self.env.start()
        cursor=self.conn.cursor();cursor.execute('SET FOREIGN_KEY_CHECKS=0');cursor.execute('SHOW TABLES');tables=[r[0] for r in cursor.fetchall()]
        for table in tables:cursor.execute('DELETE FROM '+table)
        cursor.execute('SET FOREIGN_KEY_CHECKS=1');self.conn.commit();cursor.close()
        self.scope=scope_key('standalone','1');self.store=Store(self.conn,self.scope);self.drive=FakeDrive(self.scope);self.admin=Documents(self.store,principal(),lambda token:self.drive)
        self.store.execute('INSERT INTO drive_document_connections(scope,account_id,account_email,refresh_token,root_id,enabled) VALUES(%s,%s,%s,%s,%s,TRUE)',(self.scope,'account-1','test@example.test',google.encrypt('fake-refresh',self.scope),'root'))
        for student in ['S1','S2']:self.store.execute('INSERT INTO studfulldetails VALUES(%s,%s,%s,%s,%s)',(student,'I Class','A','2022-06-01','2022'))
        self.store.execute('INSERT INTO academicyears VALUES(%s)',('2026-2027',));self.store.execute('INSERT INTO faculty VALUES(%s)',('F1',))
        self.store.execute('INSERT INTO Parent_Student_Map VALUES(%s,%s,1,1)',('parent','S1'))
        self.store.commit()

    def tearDown(self):self.conn.rollback();self.env.stop()
    def values(self,**kwargs):
        values=dict(category='report_card',record_id='S1',academic_year='2026-2027',source_ref='exam:term-1')
        values.update(kwargs);return values
    def upload(self,**kwargs):return self.admin.upload(self.values(**kwargs),'report.pdf',b'%PDF-1.7\nreport','operation-1')
    def actor(self,role,username=None):return Documents(self.store,principal(role,username),lambda token:self.drive)

    def test_interrupted_upload_retry_uses_one_drive_file_and_one_version(self):
        self.drive.fail_after_upload=True
        with self.assertRaises(HTTPException):self.upload()
        pending=self.store.one('SELECT * FROM drive_document_versions')
        self.assertEqual(pending['status'],'pending');self.assertEqual(self.drive.uploads,1)
        listed=self.admin.list({})['data']
        self.assertEqual(listed[0]['status'],'pending')
        self.assertNotIn('upload_session',listed[0])
        saved=self.upload()
        self.assertEqual(saved['version'],1);self.assertEqual(saved['status'],'ready');self.assertEqual(self.drive.uploads,1)
        self.assertEqual(self.store.one('SELECT COUNT(*) AS total FROM drive_document_versions')['total'],1)

    def test_idempotent_response_and_conflicting_retry_body(self):
        first=self.upload();second=self.upload();self.assertEqual(first['id'],second['id']);self.assertEqual(self.drive.uploads,1)
        with self.assertRaises(HTTPException) as error:self.admin.upload(self.values(),'report.pdf',b'%PDF-1.7\nDIFFERENT','operation-1')
        self.assertEqual(error.exception.status_code,409)

    def test_new_retry_key_identical_content_no_duplicate_and_is_bound(self):
        first=self.upload()
        result=self.admin.upload(self.values(),'report.pdf',b'%PDF-1.7\nreport','operation-2')
        self.assertEqual(first['id'],result['id']);self.assertEqual(self.drive.uploads,1)
        with self.assertRaises(HTTPException):self.admin.upload(self.values(),'report.pdf',b'%PDF-1.7\nchanged','operation-2')

    def test_regeneration_versions_stable_id_and_promotion_association(self):
        first=self.upload()
        self.store.execute("UPDATE studfulldetails SET Course='II Class',Section='B' WHERE Stud_ID='S1'");self.store.commit()
        second=self.admin.upload(self.values(),'report.pdf',b'%PDF-1.7\nnew marks','operation-2')
        self.assertEqual(first['id'],second['id']);self.assertEqual(second['version'],2)
        record=self.store.document(first['id']);self.assertEqual(record['record_id'],'S1');self.assertEqual(record['course'],'I Class');self.assertEqual(record['section'],'A')
        self.assertEqual(record['admission_year'],'2022')

    def test_no_cross_school_document_id_or_record_list_access(self):
        first=self.upload();other=Store(self.conn,scope_key('standalone','2'))
        with self.assertRaises(HTTPException):other.document(first['id'])
        self.assertEqual(Documents(other,principal(school='2')).list({})['data'],[])

    def test_draft_published_parent_child_access_and_audit(self):
        first=self.upload();parent=self.actor('parent')
        self.assertEqual(parent.list({})['data'],[])
        self.admin.publish(first['id'],[],1)
        self.assertEqual(len(parent.list({})['data']),1)
        version,content=parent.content(first['id']);self.assertEqual(content,b'%PDF-1.7\nreport')
        self.assertTrue(self.store.one("SELECT id FROM drive_document_audit WHERE action='download' AND actor='parent'"))
        self.store.execute("UPDATE Parent_Student_Map SET stud_id='S2' WHERE parent_username='parent'");self.store.commit()
        with self.assertRaises(HTTPException):parent.content(first['id'])

    def test_published_student_needs_binding_and_unpublish_revokes_access(self):
        first=self.upload();student=self.actor('student','student-login');self.admin.publish(first['id'],[],1)
        with self.assertRaises(HTTPException):student.content(first['id'])
        self.store.execute('INSERT INTO drive_document_identities(scope,username,student_id) VALUES(%s,%s,%s)',(self.scope,'student-login','S1'));self.store.commit()
        self.assertEqual(student.content(first['id'])[1],b'%PDF-1.7\nreport')
        routes.draft(first['id'],self.admin)
        with self.assertRaises(HTTPException):student.content(first['id'])

    def test_parent_finance_flag(self):
        first=self.upload(category='fee_receipt');self.admin.publish(first['id'],[],1)
        self.store.execute('UPDATE Parent_Student_Map SET can_view_fees=0');self.store.commit()
        with self.assertRaises(HTTPException):self.actor('parent').content(first['id'])

    def test_version_replacement_returns_to_draft_and_keeps_old_binary(self):
        first=self.upload();self.admin.publish(first['id'],[],1)
        second=self.admin.upload({},'replacement.pdf',b'%PDF-1.7\nnew','replace-1',first['id'],1)
        self.assertEqual(second['state'],'draft');self.assertEqual(second['version'],2)
        self.assertEqual(self.admin.content(first['id'],1)[1],b'%PDF-1.7\nreport')
        with self.assertRaises(HTTPException):self.actor('parent').content(first['id'],1)
        with self.assertRaises(HTTPException):self.admin.upload({},'stale.pdf',b'%PDF-1.7\nstale','replace-2',first['id'],1)

    def test_teacher_assignment_required_before_drive_writes(self):
        teacher=self.actor('teacher');values=self.values(category='learning_material',record_type='class',course='I Class',section='A',subject='Math')
        with self.assertRaises(HTTPException):teacher.upload(values,'lesson.pdf',b'%PDF-1.7\nlesson','lesson-1')
        self.assertEqual(self.drive.uploads,0)
        self.store.execute('INSERT INTO drive_document_assignments VALUES(%s,%s,%s,%s,%s,%s)',(self.scope,'teacher','2026-2027','I Class','A','Math'));self.store.commit()
        saved=teacher.upload(values,'lesson.pdf',b'%PDF-1.7\nlesson','lesson-1')
        with self.assertRaises(HTTPException):teacher.publish(saved['id'],['S1'],1)
        with self.assertRaises(HTTPException):teacher.upload(dict(values,subject='Science'),'lesson.pdf',b'%PDF-1.7\nlesson','lesson-2')

    def test_publish_cannot_release_other_student_or_sensitive_document(self):
        first=self.upload()
        with self.assertRaises(HTTPException):self.admin.publish(first['id'],['S2'],1)
        sensitive=self.admin.upload(self.values(category='admission'),'id.pdf',b'%PDF-1.7\nidentity','identity-1')
        with self.assertRaises(HTTPException):self.admin.publish(sensitive['id'],['S1'],1)

    def test_learning_material_release_recipient_snapshot_survives_promotion(self):
        saved=self.upload(category='learning_material',record_type='class',course='I Class',section='A',subject='Math')
        self.admin.publish(saved['id'],['S1'],1)
        self.store.execute("UPDATE studfulldetails SET Course='II Class',Section='B' WHERE Stud_ID='S1'");self.store.commit()
        self.assertEqual(self.actor('parent').content(saved['id'])[1],b'%PDF-1.7\nreport')
        self.assertEqual(self.actor('parent').list({'record_type':'student','record_id':'S1'})['data'][0]['id'],saved['id'])

    def test_admission_lead_documents_appear_after_existing_conversion(self):
        self.store.execute('INSERT INTO admissions_pipeline_leads VALUES(7,%s,NULL)',('2026-2027',));self.store.commit()
        saved=self.upload(category='admission',record_type='admission',record_id='7')
        self.assertEqual(self.admin.list({'record_type':'student','record_id':'S1'})['data'],[])
        self.store.execute("UPDATE admissions_pipeline_leads SET converted_student_id='S1' WHERE id=7");self.store.commit()
        self.assertEqual(self.admin.list({'record_type':'student','record_id':'S1'})['data'][0]['id'],saved['id'])

    def test_missing_file_and_out_of_band_content_change_detected(self):
        saved=self.upload();file_id=saved['drive_file_id'];original=self.drive.files[file_id]['data'];self.drive.files[file_id]['data']=b'altered'
        with self.assertRaises(HTTPException) as error:self.admin.content(saved['id'])
        self.assertEqual(error.exception.status_code,409)
        self.drive.files.pop(file_id)
        with self.assertRaises(HTTPException) as error:self.admin.content(saved['id'])
        self.assertEqual(error.exception.status_code,410)

    def test_disconnection_preserves_files_and_blocks_new_writes(self):
        saved=self.upload();routes.disconnect(self.admin)
        self.assertIn(saved['drive_file_id'],self.drive.files)
        self.assertEqual(self.store.document(saved['id'])['current_version'],1)
        with self.assertRaises(HTTPException):self.admin.upload(self.values(source_ref='next'),'new.pdf',b'%PDF-1.7\nnew','new-op')

    def test_deletion_confirmation_tombstone_and_safe_cleanup_retry(self):
        saved=self.upload()
        with self.assertRaises(HTTPException):self.admin.delete(saved['id'],'',1)
        self.drive.fail_trash=True
        with self.assertRaises(HTTPException):self.admin.delete(saved['id'],'DELETE',1)
        self.assertEqual(self.store.document(saved['id'])['state'],'deleting')
        with self.assertRaises(HTTPException):self.admin.content(saved['id'])
        self.drive.fail_trash=False;routes.delete(saved['id'],routes.Delete(confirmation='DELETE',expected_version=1),self.admin)
        self.assertEqual(self.store.document(saved['id'])['state'],'deleted')
        self.assertNotIn(saved['drive_file_id'],self.drive.files)

    def test_oauth_nonce_session_binding_and_replay_rejection(self):
        cfg=dict(client_id='client',client_secret='secret',redirect_uri='http://127.0.0.1:5174/api/drive-documents/oauth/callback')
        with patch.object(google,'config',return_value=cfg):
            url=routes.connect(self.admin)['authorization_url'];params=parse_qs(urlparse(url).query)
            self.assertEqual(params['scope'],[google.SCOPE]);self.assertEqual(params['code_challenge_method'],['S256'])
            self.assertEqual(params['prompt'], ['select_account consent'])
            state=params['state'][0]
            wrong=Documents(self.store,dict(principal(),session_id='other-session'))
            with self.assertRaises(HTTPException):routes.callback(None,'code',state,'',wrong)
            about=Mock();about.about.return_value={'user':{'permissionId':'account-1','emailAddress':'test@example.test'}}
            with patch.object(google,'token_request',return_value={'scope':google.SCOPE,'access_token':'fake','refresh_token':'fake-refresh'}),patch.object(google.Drive,'access',return_value=about):
                response=routes.callback(None,'code',state,'',self.admin)
                self.assertEqual(response.status_code,303);self.assertNotIn('code',response.headers['location'])
                with self.assertRaises(HTTPException):routes.callback(None,'code',state,'',self.admin)

    def test_oauth_expired_nonce_does_not_exchange_code(self):
        cfg=dict(client_id='client',client_secret='secret',redirect_uri='http://127.0.0.1:5174/api/drive-documents/oauth/callback')
        with patch.object(google,'config',return_value=cfg):
            state=parse_qs(urlparse(routes.connect(self.admin)['authorization_url']).query)['state'][0]
        self.store.execute('UPDATE drive_document_oauth SET expires_at=0');self.store.commit()
        with patch.object(google,'token_request') as exchange,self.assertRaises(HTTPException):routes.callback(None,'code',state,'',self.admin)
        exchange.assert_not_called()

    def test_staff_own_documents_use_explicit_stable_staff_binding(self):
        saved=self.upload(category='employment',record_id='F1')
        staff=self.actor('staff')
        with self.assertRaises(HTTPException):staff.content(saved['id'])
        self.store.execute('INSERT INTO drive_document_identities(scope,username,staff_id) VALUES(%s,%s,%s)',(self.scope,'staff','F1'));self.store.commit()
        self.assertEqual(staff.content(saved['id'])[1],b'%PDF-1.7\nreport')
        with self.assertRaises(HTTPException):staff.upload({},'new.pdf',b'%PDF-1.7\nnew','replace-staff',saved['id'],1)


if __name__=='__main__':unittest.main()
