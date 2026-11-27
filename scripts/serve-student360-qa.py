"""Local Student 360 browser fixture. Synthetic records only; no database writes."""
import copy
import json
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
from test_student_profile_fees import StudentProfileLoadingTests

profile, _ = StudentProfileLoadingTests().profile()
profile['personal'].update(Stud_ID='QA360',Stud_Name='Student 360 QA',AdmnNo='QA360',Course='I',Section='A')
profile['fee_transactions'][0].update(On_Date='2026-11-13',Fee_Reciept_No='QA-001',PaidBy='Parent')
profile['parent_engagement']['queue_messages']=[{'id':1,'subject':'Fee receipt QA-001','rendered_message':'Synthetic fee payment received','created_at':'2026-11-13 10:30','status':'sent','channel':'sms'}]
failed = copy.deepcopy(profile)
failed['personal'].update(Stud_ID='QAEMPTY',Stud_Name='Missing Data QA')
failed['data_status'].update(fees='unavailable',academic='unavailable',complaints='unavailable')
failed['fee_structures']=[];failed['fee_transactions']=[];failed['fees_summary']={}

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs":"text/javascript", ".js":"text/javascript"}
    def log_message(self, *_): pass
    def do_GET(self):
        if self.headers.get("If-Modified-Since"): del self.headers["If-Modified-Since"]
        path=urlsplit(self.path).path
        if not path.startswith('/api/'):
            return super().do_GET()
        data={'status':'success','data':{}}
        if path=='/api/auth/verify':data={'status':'success','role':'admin','username':'qa-admin','data':{'role':'admin','username':'qa-admin'}}
        elif path=='/api/admin/currentAcademicYear':data={'status':'success','data':{'AcademicYear':'2026-2027'}}
        elif path=='/api/school/info':data={'status':'success','data':{'school_name':'LOCAL SYNTHETIC QA'}}
        elif path=='/api/studentDetailedView/filters':data={'status':'success','courses':['I'],'sections':{'I':['A']}}
        elif path.startswith('/api/studentDetailedView/profile/'):data={'status':'success','data': failed if path.endswith('QAEMPTY') else profile}
        elif path=='/api/studentDetailedView/students':data={'status':'success','data':[profile['personal'],failed['personal']]}
        elif path=='/api/marks/student-all-exams':data={'status':'success','data':[]}
        elif path.startswith('/api/wellbeing/health/') and path.endswith('/notes'):data={'items':[],'total':0}
        elif path.startswith('/api/wellbeing/health/'):data={'status':'success','data':{'profile':{},'vaccinations':[],'visits':[]}}
        elif path=='/api/drive-documents/capabilities':data={'enabled':False,'role':'admin','categories':[],'max_bytes':1000000}
        elif path=='/api/drive-documents/documents':data={'data':[],'next_cursor':None}
        elif path.startswith('/api/studentDetailedView/photo/'):
            self.send_response(404);self.end_headers();return
        elif path=='/api/admin/setup-readiness':data={'status':'success','data':{'ready':True}}
        body=json.dumps(data).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def do_POST(self):
        # Telemetry only; this fixture never persists or forwards writes.
        self.send_response(204);self.end_headers()

if __name__=='__main__':
    print('Synthetic Student 360 QA: http://127.0.0.1:5188/StudentDetailedView.html?stud_id=QA360',flush=True)
    ThreadingHTTPServer(('127.0.0.1',5188),partial(Handler,directory=str(ROOT/'frontend'))).serve_forever()
