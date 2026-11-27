"""Signed inbound webhook and inbox acceptance checks; every outbound provider call is mocked."""
import os,json,runpy,uuid,hmac,hashlib,base64
from pathlib import Path
from datetime import datetime,timedelta,timezone
from unittest.mock import patch,Mock
root=Path(__file__).resolve().parents[1]
runpy.run_path(str(root/'scripts/serve-inventory-cash-qa.py'),run_name='qa_setup')
from fastapi.testclient import TestClient
from main import app
import database,tenant_config
import WhatsAppInboxRouter as inbox
import WhatsAppOnboardingRouter as onboarding
from AuthRouter import get_current_user
schools=tenant_config.list_tenants()[:2]
for school in schools:
 conn=database.get_db_connection(overrides=school.mysql_config());inbox.ensure_tables(conn);conn.close()
manifest=json.loads((root/'artifacts/ten-school-qa/manifest.json').read_text())
suffix=uuid.uuid4().hex;prefix='inbox-qa-'+suffix;secret='local-webhook-unit-secret'
os.environ['ERP_WHATSAPP_TOKEN_KEY']='local-webhook-route-signing-key'
route=onboarding.route_key(schools[0].tenant_id,schools[0].tenant_id)
callback='/api/integrations/whatsapp/webhook/'+route
checks=[]
def check(name,condition):
 if not condition:raise AssertionError(name)
 checks.append(name);print('PASS',name,flush=True)
def body_for(messages=None,statuses=None,phone_id=None):
 return {'entry':[{'id':saved['business_account_id'],'changes':[{'value':{'metadata':{'phone_number_id':phone_id or saved['sender_phone']},'contacts':[{'wa_id':'919000000101','profile':{'name':'QA Parent '+suffix[:6]}}],'messages':messages or [],'statuses':statuses or []}}]}]}
def webhook(client,body,signature=True):
 raw=json.dumps(body).encode();return client.post(callback,content=raw,headers={'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest() if signature else 'invalid'})
conn=database.get_db_connection(overrides=schools[0].mysql_config());cursor=conn.cursor(dictionary=True);cursor.execute('SELECT business_account_id,sender_phone FROM whatsapp_api_settings WHERE id=1');saved=cursor.fetchone();cursor.close();conn.close()
provider_ids=[];conversation_id=None;queue_fixture=None
try:
 with TestClient(app,base_url='http://localhost',raise_server_exceptions=True) as client,patch.object(onboarding,'config',return_value={'APP_SECRET':secret,'VERIFY_TOKEN':'local-verify'}):
  check('anonymous inbox rejected',client.get('/api/whatsapp-inbox/conversations').status_code==401)
  check('admin login',client.post('/api/auth/login',json={'username':'qa_admin','password':manifest['password'],'school_code':'QA01'}).status_code==200)
  check('verification challenge',client.get(callback,params={'hub.mode':'subscribe','hub.verify_token':'local-verify','hub.challenge':'12345'}).text=='12345')
  first={'id':prefix+'-text','from':'919000000101','timestamp':str(int(datetime.now(timezone.utc).timestamp())),'type':'text','text':{'body':prefix+' Please share my report'}};provider_ids.append(first['id'])
  check('unsigned webhook rejected',webhook(client,body_for([first]),False).status_code==403)
  check('wrong sender phone ignored',webhook(client,body_for([first],phone_id='wrong')).status_code==200 and not client.get('/api/whatsapp-inbox/conversations',params={'q':prefix}).json()['conversations'])
  check('signed incoming text stored',webhook(client,body_for([first])).status_code==200)
  check('duplicate incoming event accepted idempotently',webhook(client,body_for([first])).status_code==200)
  rows=client.get('/api/whatsapp-inbox/conversations',params={'q':prefix}).json()['conversations'];check('one unread message after duplicate delivery',len(rows)==1 and rows[0]['unread_count']==1);conversation_id=rows[0]['id']
  check('phone matches both sibling student records',{'C6A01','C6A02'} <= {row['stud_id'] for row in rows[0]['students']})
  pdf=(root/'output/pdf/whatsapp-test-progress-report.pdf').read_bytes()
  media={'id':prefix+'-pdf','from':'919000000101','timestamp':str(int(datetime.now(timezone.utc).timestamp())),'type':'document','context':{'id':first['id']},'document':{'id':'123456789','mime_type':'application/pdf','filename':'parent-report.pdf','sha256':base64.b64encode(hashlib.sha256(pdf).digest()).decode(),'caption':prefix+' attachment'}};provider_ids.append(media['id'])
  check('incoming PDF metadata stored',webhook(client,body_for([media])).status_code==200)
  queued_id=prefix+'-campaign';provider_ids.append(queued_id)
  conn=database.get_db_connection(overrides=schools[0].mysql_config());cur=conn.cursor()
  when=datetime.now(timezone.utc).replace(tzinfo=None)-timedelta(minutes=5)
  cur.execute("INSERT INTO mega_communication_queue(batch_id,campaign_type,audience,channel,rendered_message,mobile_number,status,info_note,created_by,created_at,sent_at,stud_id) VALUES(%s,'inbox_test','student','whatsapp',%s,'919000000101','sent',%s,'qa_admin',%s,%s,'C6A01')",(prefix,'LOCAL FIXTURE: earlier campaign history','Meta accepted: '+queued_id,when,when));queue_fixture=cur.lastrowid;conn.commit();cur.close();conn.close()

  transcript=client.get(f'/api/whatsapp-inbox/conversations/{conversation_id}/messages').json();text=next(row for row in transcript['messages'] if row['provider_message_id']==first['id']);file=next(row for row in transcript['messages'] if row['provider_message_id']==media['id'])
  check('quoted message and attachment exposed safely',file['has_attachment'] and file['reply_to_id']==first['id'] and 'media_content' not in file)
  check('earlier campaign appears beside parent replies',transcript['messages'][0]['provider_message_id']==queued_id and transcript['messages'][0]['direction']=='outbound')
  check('message-content search',bool(client.get('/api/whatsapp-inbox/conversations',params={'q':'Please share my report'}).json()['conversations']))
  check('student history finds parent conversation',any(row['id']==conversation_id for row in client.get('/api/whatsapp-inbox/conversations',params={'stud_id':'C6A01'}).json()['conversations']))
  response=Mock();response.read.return_value=pdf;opener=Mock();opener.open.return_value=Mock(__enter__=Mock(return_value=response),__exit__=Mock())
  with patch.object(inbox,'_provider_request',return_value={'url':'https://lookaside.fbsbx.com/media/test','file_size':len(pdf)}),patch.object(inbox,'build_opener',return_value=opener):
   downloaded=client.get(f"/api/whatsapp-inbox/messages/{file['id']}/attachment");check('authenticated PDF download matches exact bytes',downloaded.status_code==200 and downloaded.content==pdf and downloaded.headers['content-type']=='application/pdf')
  with patch.object(inbox,'_provider_request',side_effect=AssertionError('cached file must not refetch')):
   check('attachment cache avoids repeated provider downloads',client.get(f"/api/whatsapp-inbox/messages/{file['id']}/attachment").content==pdf)
  check('read marker records only visible boundary',client.post(f'/api/whatsapp-inbox/conversations/{conversation_id}/read',json={'through_id':text['id']}).status_code==200)
  row=next(row for row in client.get('/api/whatsapp-inbox/conversations',params={'q':prefix}).json()['conversations'] if row['id']==conversation_id);check('later attachment remains unread',row['unread_count']==1)
  staff={'username':'inbox_qa_staff','role':'faculty','allowed_pages':[]}
  app.dependency_overrides[get_current_user]=lambda:staff
  check('staff without page access rejected',client.get('/api/whatsapp-inbox/conversations').status_code==403)
  staff['allowed_pages']=['WhatsAppWebCommunication.html']
  staff_rows=client.get('/api/whatsapp-inbox/conversations',params={'q':prefix}).json()['conversations'];check('unread counts are independent per staff member',next(row for row in staff_rows if row['id']==conversation_id)['unread_count']==2)
  app.dependency_overrides.clear()
  older={**first,'id':prefix+'-older','timestamp':str(int((datetime.now(timezone.utc)-timedelta(minutes=2)).timestamp())),'text':{'body':prefix+' older message delivered late'}};provider_ids.append(older['id']);webhook(client,body_for([older]))
  page=client.get(f'/api/whatsapp-inbox/conversations/{conversation_id}/messages',params={'limit':2}).json()
  check('history is chronological even when webhook arrives late',page['has_more'] and all(row['provider_message_id']!=older['id'] for row in page['messages']))
  previous=client.get(f'/api/whatsapp-inbox/conversations/{conversation_id}/messages',params={'before_id':page['messages'][0]['id'],'limit':2}).json()
  check('earlier-message pagination retains late-arriving events',any(row['provider_message_id']==older['id'] for row in previous['messages']))
  key=uuid.uuid4().hex;reply={'message':'QA staff response','client_request_id':key,'reply_to_id':first['id']};out_id=prefix+'-out';provider_ids.append(out_id)
  with patch.object(inbox,'send_whatsapp',return_value=out_id) as sender:
   sent=client.post(f'/api/whatsapp-inbox/conversations/{conversation_id}/reply',json=reply);check('staff reply accepted and attributed',sent.status_code==200 and sent.json()['status']=='accepted')
   duplicate=client.post(f'/api/whatsapp-inbox/conversations/{conversation_id}/reply',json=reply);check('duplicate reply request does not resend',duplicate.json().get('already_submitted') and sender.call_count==1)
   check('reply destination and quoted parent message are server bound',sender.call_args.args[1]['mobile_number']=='919000000101' and sender.call_args.args[1]['reply_to_id']==first['id'])
  check('delivery webhook updates staff message',webhook(client,body_for(statuses=[{'id':out_id,'status':'delivered','timestamp':str(int(datetime.now(timezone.utc).timestamp()))}])).status_code==200)
  check('delivered status visible in history',any(row['provider_message_id']==out_id and row['status']=='delivered' for row in client.get(f'/api/whatsapp-inbox/conversations/{conversation_id}/messages').json()['messages']))
  with TestClient(app,base_url='http://school02.localhost',raise_server_exceptions=True) as other:
   other.post('/api/auth/login',json={'username':'qa_admin','password':manifest['password'],'school_code':'QA02'})
   check('other school cannot search this conversation',other.get('/api/whatsapp-inbox/conversations',params={'q':prefix}).json()['conversations']==[])
  conn=database.get_db_connection(overrides=schools[0].mysql_config());cur=conn.cursor();cur.execute('UPDATE wa_conversations SET last_inbound_at=%s WHERE id=%s',(datetime.now(timezone.utc).replace(tzinfo=None)-timedelta(days=2),conversation_id));conn.commit();cur.close();conn.close()
  with patch.object(inbox,'send_whatsapp') as sender:
   check('closed reply window blocks untemplated sends',client.post(f'/api/whatsapp-inbox/conversations/{conversation_id}/reply',json={'message':'Closed-window test','client_request_id':uuid.uuid4().hex}).status_code==409 and sender.call_count==0)
  sample=client.post('/api/whatsapp-inbox/local-test',params={'stud_id':'C6A01'},json={});check('local sample is available only as explicit test data',sample.status_code==200)
  local=next(row for row in client.get('/api/whatsapp-inbox/conversations').json()['conversations'] if row['is_local_test'])
  with patch.object(inbox,'send_whatsapp') as sender:
   check('local conversation rejects a live-send request',client.post(f"/api/whatsapp-inbox/conversations/{local['id']}/reply",json={'message':'Must not send','client_request_id':uuid.uuid4().hex}).status_code==409)
   local_reply=client.post(f"/api/whatsapp-inbox/conversations/{local['id']}/reply",json={'message':'LOCAL TEST REPLY: report attached','client_request_id':uuid.uuid4().hex,'local_only':True,'attachment':{'title':'local-staff-report.pdf','mime_type':'application/pdf','data_url':'data:application/pdf;base64,'+base64.b64encode(pdf).decode()}})
   check('local staff reply and attachment never call WhatsApp',local_reply.status_code==200 and local_reply.json()['status']=='local_only' and sender.call_count==0)
  check('unsafe media host rejected',not inbox.allowed_media_url('http://127.0.0.1/private') and not inbox.allowed_media_url('https://facebook.com.evil.test/media'))
finally:
 app.dependency_overrides.clear()
 conn=database.get_db_connection(overrides=schools[0].mysql_config());cursor=conn.cursor()
 if queue_fixture:cursor.execute('DELETE FROM mega_communication_queue WHERE id=%s',(queue_fixture,))
 if provider_ids:
  slots=','.join(['%s']*len(provider_ids));cursor.execute('DELETE FROM wa_inbox_messages WHERE provider_message_id IN ('+slots+')',tuple(provider_ids));cursor.execute('DELETE FROM whatsapp_delivery_events WHERE message_id IN ('+slots+')',tuple(provider_ids))
 if conversation_id:
  cursor.execute('DELETE FROM wa_conversation_reads WHERE conversation_id=%s AND username IN (%s,%s)',(conversation_id,'qa_admin','inbox_qa_staff'))
 if conversation_id:
  cursor.execute('SELECT COUNT(*) FROM wa_inbox_messages WHERE conversation_id=%s',(conversation_id,))
  if cursor.fetchone()[0]==0:
   cursor.execute('DELETE FROM wa_conversation_students WHERE conversation_id=%s',(conversation_id,));cursor.execute('DELETE FROM wa_conversation_reads WHERE conversation_id=%s',(conversation_id,));cursor.execute('DELETE FROM wa_conversations WHERE id=%s',(conversation_id,))
 conn.commit();cursor.close();conn.close()
(root/'artifacts/whatsapp-inbox-qa.json').write_text(json.dumps({'checks':checks,'count':len(checks),'outbound':'mocked; no messages sent'},indent=2)+'\n')
print('Completed',len(checks),'inbox checks',flush=True)
