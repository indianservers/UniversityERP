"""Run fee HTTP routes against a disposable MySQL database; optional live Meta sends."""
import argparse
import io
import json
import os
from pathlib import Path
import sys
import uuid
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
os.environ.setdefault('ERP_AUTH_SECRET', 'isolated-fee-e2e-test-secret')
import database
import FeePaymentRouter as fees
import IntegrationSettingsRouter as integrations
import MegaCommunicationRouter as communication
import WhatsAppFees as wa
from fastapi import FastAPI
from fastapi.testclient import TestClient

parser = argparse.ArgumentParser()
parser.add_argument('--recipient', default='')
args = parser.parse_args()
source = database.get_db_connection()
assert source, 'Start local MySQL first'
q = source.cursor(dictionary=True)
q.execute('SELECT DATABASE() AS db')
source_name = q.fetchone()['db']
name = 'wa_fee_e2e_' + uuid.uuid4().hex[:12]
original_connect = database.get_db_connection
created = False
try:
    q.execute(f'CREATE DATABASE `{name}`'); created = True
    tables = ['studfulldetails', 'fees_feestructure', 'fees_studentfeesstructure', 'fees_feestransactions', 'fee_consessions', 'academicyear', 'whatsapp_api_settings']
    for table in tables:
        q.execute(f'CREATE TABLE `{name}`.`{table}` LIKE `{source_name}`.`{table}`')
    q.execute(f'INSERT INTO `{name}`.whatsapp_api_settings SELECT * FROM `{source_name}`.whatsapp_api_settings')
    q.execute(f"INSERT INTO `{name}`.academicyear VALUES ('2026-2027')")
    q.execute(f"INSERT INTO `{name}`.studfulldetails (Stud_ID, Stud_Name, Course, Section, MobileNumber, Seattype, Hostler) VALUES ('WA-E2E','WhatsApp Fee Test','WA Test','A',%s,'ALL',0)", (args.recipient or '+919999999999',))
    q.execute(f"INSERT INTO `{name}`.fees_feestructure (ID, Course, Type, Amount, AddToDue, AcademicYear, StudSeatType) VALUES (1,'WA Test','Tuition',1000,1,'2026-2027','ALL')")
    source.commit()
    def connect(*a, **kw):
        return original_connect(overrides={'database': name})
    app = FastAPI()
    app.include_router(fees.router); app.include_router(integrations.router)
    admin = {'id': 1, 'username': 'whatsapp-e2e', 'role': 'admin'}
    for route in app.routes:
        for dependency in getattr(getattr(route, 'dependant', None), 'dependencies', []):
            app.dependency_overrides[dependency.call] = lambda: admin
    requests = []
    def transport(request, **kw):
        requests.append(json.loads(request.data))
        return io.BytesIO(b'{"messages":[{"id":"wamid.isolated-test"}]}')
    with patch.object(database, 'get_db_connection', connect), patch.object(fees, 'get_db_connection', connect):
        client = TestClient(app)
        payload = {'stud_id':'WA-E2E','course':'WA Test','section':'A','academic_year':'2026-2027','date':'2026-11-05','time':'12:00','paid_by':'E2E TEST','details':'Isolated WhatsApp integration test','fine_amount':0,'fine_type':'','payments':[{'fee_type':'Tuition','amount':250}]}
        with patch.object(wa, 'urlopen', transport):
            response = client.post('/api/feepayment/process-payment', json=payload)
            assert response.status_code == 200, response.text
            assert response.json()['whatsapp_status'] == 'sent', response.text
            receipt = response.json()['receipt_no']
            response = client.post('/api/feepayment/whatsapp-reminder', params={'stud_id':'WA-E2E','academic_year':'2026-2027'})
            assert response.status_code == 200 and response.json()['whatsapp_status']=='sent', response.text
            assert requests[-1]['template']['components'][0]['parameters'][1]['text']=='750.00'
            print('PASS: HTTP payment -> committed fee -> template -> queue sent; pending reminder balance 750.00')
        with patch.object(wa, 'urlopen', side_effect=wa.HTTPError('https://graph.facebook.com',400,'Rejected',{},None)):
            response = client.post('/api/feepayment/process-payment', json=payload)
            assert response.status_code==200 and response.json()['whatsapp_status']=='failed', response.text
            failed_receipt = response.json()['receipt_no']
        c=connect();cur=c.cursor(dictionary=True)
        cur.execute('SELECT SUM(Amount_Paid) AS paid FROM fees_feestransactions WHERE Stud_ID=%s',('WA-E2E',))
        assert float(cur.fetchone()['paid'])==500
        cur.execute("SELECT id FROM mega_communication_queue WHERE status='failed'"); failed_id=cur.fetchone()['id'];c.commit()
        with patch.object(wa, 'urlopen', transport):
            assert wa.dispatch_fee(c,failed_id)=='sent'
            count=len(requests);assert wa.dispatch_fee(c,failed_id)=='sent';assert len(requests)==count
        print('PASS: provider rejection preserves payment; queue retry succeeds; sent messages are not resent')
        response=client.get('/api/admin/integrations/whatsapp');assert response.status_code==200,response.text
        config=response.json()['data'];assert config['access_token']=='' and config['access_token_configured']
        cur.execute('SELECT access_token FROM whatsapp_api_settings WHERE id=1'); before=cur.fetchone()['access_token'];c.commit()
        response=client.post('/api/admin/integrations/whatsapp',json=config);assert response.status_code==200,response.text
        cur.execute('SELECT access_token FROM whatsapp_api_settings WHERE id=1');assert cur.fetchone()['access_token']==before;c.commit()
        print('PASS: settings mask token and blank-token saves preserve credentials')
        if args.recipient:
            # Send only synthetic test records to the explicitly supplied recipient.
            for kind,params,ref in [('payment',['WhatsApp Fee Test','250.00',str(receipt)],str(receipt)),('pending',['WhatsApp Fee Test','500.00'],'2026-2027')]:
                queue_id=wa.enqueue_fee(cur,'WA-E2E',kind,params,ref,'whatsapp-e2e');c.commit()
                status=wa.dispatch_fee(c,queue_id)
                cur.execute('SELECT status,error_message,info_note FROM mega_communication_queue WHERE id=%s',(queue_id,))
                print('LIVE',kind,json.dumps(cur.fetchone()))
                c.commit()
        cur.close();c.close()
finally:
    if created:
        assert name.startswith('wa_fee_e2e_') and len(name)==23
        q.execute(f'DROP DATABASE `{name}`')
        print('Removed isolated test database; school fee records unchanged')
    q.close();source.close()
