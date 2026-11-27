import unittest
import os
os.environ.setdefault("ERP_AUTH_SECRET", "certificate-tests-only-not-a-production-secret-000000")
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
import AuthRouter
import CertificateRecordsRouter as records
import TemplateRouter

class Cursor:
    def __init__(self,conn):
        self.conn=conn
        self.row=None
    def execute(self,sql,params=()):
        self.conn.queries.append(sql)
        if 'WHERE request_id=' in sql:
            self.row=self.conn.existing
        elif 'FROM studfulldetails' in sql:
            self.row={'Stud_ID':'1','Stud_Name':'Database Student','Father_Name':'Parent','AdmnNo':'A1','Course':'X','Section':'A'}
        elif 'FROM school_profile' in sql:
            self.row={'school_name':'Database School'}
        elif 'INSERT INTO student_certificate_log' in sql:
            self.conn.inserts+=1
            self.conn.certificate_id=params[0]
        elif 'UPDATE student_certificate_log' in sql:
            self.conn.existing={'certificate_id':self.conn.certificate_id,'stud_id':'1','issued_by':'admin','design_snapshot':params[2],'merged_snapshot':params[3]}
        else:
            self.row=None
    def fetchone(self):
        return self.row
    def close(self):
        pass

class Connection:
    def __init__(self):
        self.queries=[]
        self.existing=None
        self.inserts=0
    def cursor(self,**kwargs):
        return Cursor(self)
    def commit(self):
        pass
    def rollback(self):
        pass
    def close(self):
        pass

class CertificateIssuanceTests(unittest.TestCase):
    def setUp(self):
        self.app=FastAPI()
        self.app.include_router(records.router)
        self.app.include_router(TemplateRouter.router)
        self.app.dependency_overrides[AuthRouter.get_current_user]=lambda:{'username':'admin','role':'admin'}
        self.client=TestClient(self.app)
        self.conn=Connection()
        self.doc={'schema':'certificate-studio','version':1,'width':1123,'height':794,'pages':[{'objects':[{'type':'Textbox','text':'{{name}} at {{school_name}}'}]}]}
    def issue(self,**overrides):
        payload={'stud_id':'1','certificate_type':'study','request_id':'test-request-123456','design_document':self.doc,**overrides}
        with patch.object(records.database,'get_db_connection',return_value=self.conn),patch.object(records,'ensure_student_certificate_log_table'):
            return self.client.post('/api/student-certificates/issue',json=payload)
    def test_retry_returns_same_number_and_immutable_snapshot(self):
        first=self.issue()
        self.assertEqual(first.status_code,200,first.text)
        self.assertEqual(first.json()['merged_data']['name'],'Database Student')
        second=self.issue(design_document={**self.doc,'pages':[{'objects':[]}]})
        self.assertEqual(second.status_code,200,second.text)
        self.assertEqual(first.json()['certificate_id'],second.json()['certificate_id'])
        self.assertEqual(second.json()['design_document'],self.doc)
        self.assertEqual(self.conn.inserts,1)
    def test_unknown_field_is_rejected_before_insert(self):
        self.doc['pages'][0]['objects'][0]['text']='{{not_a_student_field}}'
        result=self.issue()
        self.assertEqual(result.status_code,422,result.text)
        self.assertEqual(self.conn.inserts,0)
    def test_required_missing_field_is_rejected(self):
        self.doc['pages'][0]['objects'][0]['text']='{{mother_name}}'
        self.assertEqual(self.issue().status_code,422)
        self.assertEqual(self.conn.inserts,0)
    def test_optional_missing_field_can_be_issued(self):
        self.doc['pages'][0]['objects'][0]['text']='{{mother_name}}'
        self.doc['fieldRules']={'mother_name':{'required':False,'fallback':'Not recorded'}}
        self.assertEqual(self.issue().status_code,200)
    def test_non_admin_cannot_issue_or_edit_templates(self):
        self.app.dependency_overrides[AuthRouter.get_current_user]=lambda:{'username':'teacher','role':'teacher'}
        self.assertEqual(self.issue().status_code,403)
        self.assertEqual(self.conn.inserts,0)
        self.assertEqual(self.client.post('/api/admin/templates/certificates',json={'template_name':'Denied'}).status_code,403)

if __name__=='__main__':
    unittest.main()
