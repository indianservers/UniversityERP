"""One-time live tests. Only the user-authorized destination is permitted."""
import argparse,base64,json,urllib.request,urllib.error,http.cookiejar
from pathlib import Path
from datetime import datetime,timezone
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--send',action='store_true');args=parser.parse_args()
if not args.send:raise SystemExit('Pass --send only with explicit authorization for the three live tests.')
result_path=root/'artifacts/whatsapp-live-tests.json'
if result_path.exists():raise SystemExit('A live-test record already exists. Inspect it before deciding whether any retry is appropriate.')
client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def api(path,payload=None):
 req=urllib.request.Request('http://localhost:5173/api/'+path,data=json.dumps(payload).encode() if payload is not None else None,headers={'Content-Type':'application/json'})
 with client.open(req,timeout=90) as response:return json.load(response)
pw=json.loads((root/'artifacts/ten-school-qa/manifest.json').read_text())['password']
user=api('auth/login',{'username':'qa_admin','password':pw,'school_code':'QA01'})
assert user.get('tenant_id','').startswith('qa_'),'Only the synthetic test school is allowed'
config=api('admin/integrations/whatsapp')['data']
assert config['access_token_configured'] and config['sender_phone'],'WhatsApp connection is incomplete'
report=root/'output/pdf/whatsapp-test-progress-report.pdf'
assert report.read_bytes().startswith(b'%PDF-')
attachments=json.dumps({'attachments':[{'title':report.name,'mime_type':'application/pdf','data_url':'data:application/pdf;base64,'+base64.b64encode(report.read_bytes()).decode(),'student_id':'C6A01'}]})
summary=api('feepayment/summary?stud_id=C6A01&academic_year=2026-27')
balance=sum(max(0,float(row['Balance'])) for row in summary['fee_data'])
name=summary['student']['name']
tests=[
 ('greeting','greetings','Hello! Greetings from Indian Servers. This is the WhatsApp school communication test you requested. The next fee reminder and progress report use synthetic QA student data.','', ''),
 ('fee_reminder','fee_reminders',f'Hello {name}, your pending school fee balance is INR {balance:.2f}. Please contact the school fee office for payment details. If you have recently paid, please contact us to reconcile your account.','C6A01',''),
 ('progress_report','report','TEST progress report for QA01 Student C6A01. Synthetic school data only; this is not an official student record.','C6A01',attachments),
]
result={'destination':'+919618222220','sender':'+919246478419','started_at':datetime.now(timezone.utc).isoformat(),'tests':[]}
def save():result_path.write_text(json.dumps(result,indent=2)+'\n')
save()
for label,campaign,message,student_id,attachment in tests:
 entry={'kind':label,'message':message};result['tests'].append(entry);save()
 try:
  payload={'academic_year':'2026-27','campaign_type':campaign,'audience':'student','channel':'whatsapp','delivery_channels':['whatsapp'],'workspace_mode':'wa_web_style','message':message,'recipients':[{'stud_id':student_id,'stud_name':name if student_id else 'Authorized test recipient','recipient_name':name if student_id else 'Authorized test recipient','mobile_number':'+919618222220','message':message,'attachment_json':attachment}]}
  queued=api('mega-communication/queue',payload);entry['queue_ids']=queued['queue_ids'];save()
  processed=api('mega-communication/queue/process',{'queue_ids':queued['queue_ids']});entry['process_result']=processed;save()
  rows=api('mega-communication/queue?limit=200')['rows'];row=next(row for row in rows if row['id'] in queued['queue_ids'])
  entry.update(status=row['status'],provider_reference=row['info_note'],error=row['error_message']);print(label,entry['status'],entry['provider_reference'],entry['error'],flush=True)
 except urllib.error.HTTPError as exc:
  entry.update(status='request_failed',http_status=exc.code);print(label,'HTTP',exc.code,flush=True)
 save()
result['finished_at']=datetime.now(timezone.utc).isoformat();save();print('Saved evidence:',result_path,flush=True)
