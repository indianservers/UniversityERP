"""Opt-in authenticated MySQL integration tests; restricted to synthetic local QA tenants."""
import os, unittest, json, uuid, importlib.util, base64
from pathlib import Path

@unittest.skipUnless(os.getenv('ERP_INVENTORY_INTEGRATION')=='1','Requires local QA opt-in')
class InventoryCashIntegration(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  root=Path(__file__).resolve().parents[1]
  spec=importlib.util.spec_from_file_location('ic_setup',root/'scripts'/'qa-ten-schools.py')
  setup=importlib.util.module_from_spec(spec);spec.loader.exec_module(setup)
  config=setup.configure();manifest=json.loads((setup.STATE/'manifest.json').read_text())
  # Unit-test collection may import tenant_config before this opt-in fixture sets
  # its registry environment. Bind the synthetic registry explicitly in either order.
  import tenant_config
  tenant_config.TENANT_REGISTRY_PATH=setup.STATE/'tenants.json'
  tenant_config.clear_tenant_registry_cache()
  tenant=manifest['schools'][0]['tenant']
  assert config['host'] in {'localhost','127.0.0.1'} and tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
  import mysql.connector
  from security import hash_password
  conn=mysql.connector.connect(**{k:config[k] for k in ('host','port','user','password')},database=tenant['database_name'])
  c=conn.cursor()
  c.execute("INSERT INTO ERP_Users (username,password,role) VALUES (%s,%s,'cashier') ON DUPLICATE KEY UPDATE password=VALUES(password),role='cashier'",('ic_cashier',hash_password(manifest['password'])))
  conn.commit();conn.close()
  from fastapi.testclient import TestClient
  from main import app
  cls.admin=TestClient(app,base_url='http://school01.localhost',raise_server_exceptions=False)
  cls.cashier=TestClient(app,base_url='http://school01.localhost',raise_server_exceptions=False)
  cls.other=TestClient(app,base_url='http://school02.localhost',raise_server_exceptions=False)
  for client,role in [(cls.admin,'qa_admin'),(cls.cashier,'ic_cashier'),(cls.other,'qa_admin')]:
   r=client.post('/api/auth/login',json={'username':role,'password':manifest['password']});assert r.status_code==200,r.text
  cls.evidence=[]
  cls.tag='IC-'+uuid.uuid4().hex[:12];cls.day='2026-11-06'
 @classmethod
 def tearDownClass(cls):
  path=Path(__file__).resolve().parents[1]/'artifacts'/'inventory-cash-api-evidence.json'
  path.write_text(json.dumps({'checks':len(cls.evidence),'requests':cls.evidence},indent=2),encoding='utf-8')
 def call(self,method,path,data=None,status=200,client=None):
  if method=='GET' and path.split('?')[0]=='/cashbook/entries' and 'page_size=' not in path:
   path+=('&' if '?' in path else '?')+'export_all=true'
  r=(client or self.admin).request(method,'/api'+path,json=data)
  self.evidence.append(dict(method=method,path=path,status=r.status_code,expected=status))
  self.assertEqual(r.status_code,status,r.text[:1500]);return r.json() if r.content else {}
 def test_workspace_reports_and_receipts(self):
  a=self.call
  tag='WS-'+uuid.uuid4().hex[:10]
  first=a('POST','/inventory/items',dict(item_name=tag,sku=tag,cost_price='10.00',sale_price='20.00',location='QA Workspace Store'))['id']
  second=a('POST','/inventory/items',dict(item_name=tag+' second',sku=tag+'-2',cost_price='30.00',sale_price='40.00'))['id']
  a('PUT',f'/inventory/items/{first}',dict(item_name=tag+' edited',sku=tag,cost_price='12.00',sale_price='22.00',location='QA Workspace Store',barcode=tag,variants='S, M'))
  row=next(i for i in a('GET','/inventory/bootstrap')['items'] if i['id']==first)
  self.assertEqual(float(row['sale_price']),22)
  self.assertEqual(row['barcode'],tag)
  supplier=a('POST','/inventory/suppliers',dict(name=tag,phone='9000000000'))['id']
  a('POST','/inventory/suppliers',dict(name=tag),409)
  a('PUT',f'/inventory/suppliers/{supplier}',dict(name=tag+' edited',phone='9000000001'))
  a('POST','/inventory/suppliers',dict(name='   '),400)
  order=a('POST','/inventory/orders',dict(supplier_name=tag,purchase_date=self.day,payment_status='Part Paid',amount_paid='20.00',lines=[dict(item_id=first,quantity=2,unit_cost=10,batch_no='WS-BATCH',expiry_date='2026-11-20'),dict(item_id=second,quantity=2,unit_cost=30)]))['id']
  purchase=a('POST',f'/inventory/orders/{order}/receive',{})['id']
  self.assertEqual(a('POST',f'/inventory/orders/{order}/receive',{})['id'],purchase)
  a('DELETE',f'/inventory/orders/{order}',status=409)
  selected=a('GET',f'/inventory/reports?item_id={first}&from_date={self.day}&to_date={self.day}')
  row=next(d for d in selected['purchases'] if d['id']==purchase)
  self.assertEqual(float(row['grand_total']),20)
  self.assertEqual(float(row['amount_paid']),5)
  self.assertEqual(float(row['outstanding']),15)
  self.assertEqual(selected['movement_breakdown'],{})
  self.assertEqual(selected['expiring_batches'][0]['batch_no'],'WS-BATCH')
  location=a('GET','/inventory/reports?location=QA%20Workspace%20Store')
  self.assertTrue(all(i['location']=='QA Workspace Store' for i in location['stock']))
  self.assertTrue(any(d['id']==purchase and float(d['grand_total'])==20 for d in location['purchases']))
  a('GET','/inventory/reports?from_date=2026-11-30&to_date=2026-11-01',status=400)
  attachment=dict(name='bill.pdf',data=base64.b64encode(b'%PDF-1.4\nWorkspace fixture').decode())
  a('PUT',f'/inventory/documents/purchase/{purchase}/attachment',attachment)
  self.assertEqual(a('GET',f'/inventory/documents/purchase/{purchase}/attachment')['name'],'bill.pdf')
  a('PUT',f'/inventory/documents/purchase/{purchase}/attachment',dict(name='bad.exe',data=attachment['data']),400)
  a('PUT',f'/inventory/documents/purchase/{purchase}/attachment',dict(name='bad.pdf',data='@@bad@@'),400)
  a('GET','/inventory/documents/purchase/99999999/attachment',status=404)
  a('POST',f'/inventory/documents/purchase/{purchase}/cancel',dict(reason='Workspace QA cleanup'))
  a('DELETE',f'/inventory/items/{first}')
  a('DELETE',f'/inventory/items/{second}')
  a('DELETE',f'/inventory/suppliers/{supplier}')
  self.assertTrue(a('GET','/inventory/workspace')['audit'])
 def test_workflows(self):
  a=self.call
  a('POST','/cashbook/reopen',{'reason':self.tag})
  for row in a('GET','/cashbook/entries')['entries']:
   if row['state']=='pending' and str(row.get('category','')).startswith('IC-'):
    a('POST',f"/cashbook/entries/{row['id']}/reverse",{'reason':'void previous failed synthetic fixture'})
  item=a('POST','/inventory/items',{'item_name':self.tag,'sku':self.tag,'reorder_level':3})['id']
  a('POST','/inventory/items',{'item_name':'Duplicate','sku':self.tag},409)
  a('PUT',f'/inventory/items/{item}',{'item_name':self.tag+' edited','sku':self.tag,'reorder_level':4})
  a('DELETE',f'/inventory/items/{item}',status=403,client=self.cashier)
  self.assertFalse(any(x['sku']==self.tag for x in a('GET','/inventory/bootstrap',client=self.other)['items']))
  purchase={'purchase_date':self.day,'supplier_name':self.tag,'payment_status':'Part Paid','amount_paid':'25.00','lines':[{'item_id':item,'quantity':10,'unit_cost':10}]}
  draft=a('POST','/inventory/drafts/purchase',purchase)
  self.assertEqual(next(x for x in a('GET','/inventory/bootstrap')['items'] if x['id']==item)['available_quantity'],0)
  a('PUT',f"/inventory/drafts/{draft['id']}",{'version':0,'document':purchase},409)
  a('PUT',f"/inventory/drafts/{draft['id']}",{'version':1,'document':purchase})
  pid=a('POST',f"/inventory/drafts/{draft['id']}/post",{})['id']
  self.assertTrue(a('GET',f'/inventory/purchases/{pid}')['purchase']['lines'])
  self.assertEqual(a('POST',f"/inventory/drafts/{draft['id']}/post",{})['id'],pid)
  doc=next(x for x in a('GET','/inventory/operations')['documents'] if x['kind']=='purchase' and x['id']==pid)
  self.assertEqual(float(doc['amount_paid']),25)
  payment={'amount':'25.00','payment_date':self.day,'request_key':uuid.uuid4().hex}
  eid=a('POST',f'/inventory/documents/purchase/{pid}/payments',payment)['entry_id']
  self.assertEqual(a('POST',f'/inventory/documents/purchase/{pid}/payments',payment)['entry_id'],eid)
  a('POST',f'/inventory/documents/purchase/{pid}/payments',{**payment,'amount':'26.00'},409)
  a('POST',f'/inventory/documents/purchase/{pid}/payments',{**payment,'amount':'51.00','request_key':uuid.uuid4().hex},409)
  a('POST',f'/cashbook/entries/{eid}/reverse',{'reason':'linked guard'},409)
  sale_payload={'sale_date':self.day,'customer_name':self.tag,'request_key':uuid.uuid4().hex,'lines':[{'item_id':item,'quantity':2,'unit_price':20}]}
  sale=a('POST','/inventory/sales',sale_payload)['id']
  self.assertEqual(a('POST','/inventory/sales',sale_payload)['id'],sale)
  a('POST','/inventory/sales',{**sale_payload,'customer_name':'changed'},409)
  self.assertTrue(a('GET',f'/inventory/sales/{sale}')['sale']['lines'])
  a('POST',f'/inventory/documents/purchase/{pid}/cancel',{'reason':'used stock'},409)
  a('POST','/inventory/sales',{'sale_date':self.day,'customer_name':self.tag,'lines':[{'item_id':item,'quantity':99,'unit_price':20}]},409)
  move={'item_id':item,'movement_date':self.day,'kind':'issue','quantity':'3','recipient':'QA department','reason':self.tag}
  issue=a('POST','/inventory/movements',move)['id']
  a('POST','/inventory/movements',{**move,'kind':'return','quantity':'4','parent_id':issue},409)
  a('POST','/inventory/movements',{**move,'kind':'return','quantity':'1','parent_id':issue})
  a('POST','/inventory/movements',{**move,'kind':'count','quantity':'5'})
  self.assertEqual(float(next(x for x in a('GET','/inventory/bootstrap')['items'] if x['id']==item)['available_quantity']),5)
  report=a('GET','/inventory/reports?from_date=2026-11-01&to_date=2026-11-30')
  stock=next(x for x in report['stock'] if x['id']==item)
  self.assertEqual(stock['closing_quantity'],5)
  self.assertEqual(stock['average_cost'],10)
  self.assertEqual(stock['stock_value'],50)
  self.assertTrue(a('GET',f'/inventory/items/{item}/history')['history'])
  a('POST',f'/inventory/documents/sale/{sale}/cancel',{'reason':'QA cancellation'})
  a('POST','/inventory/movements',{**move,'kind':'adjustment','quantity':'3'})
  a('POST',f'/inventory/documents/purchase/{pid}/cancel',{'reason':'QA cancellation'})
  self.assertEqual(float(next(x for x in a('GET','/inventory/bootstrap')['items'] if x['id']==item)['available_quantity']),0)
  a('DELETE',f'/inventory/items/{item}')
  a('PUT','/cashbook/controls',{'expense_limit':'100','reason':self.tag})
  cash={'entry_type':'expense','entry_date':self.day,'amount':'100.10','category':self.tag,'payment_mode':'UPI'}
  eid=a('POST','/cashbook/entries',cash,client=self.cashier)['id']
  self.assertEqual(next(x for x in a('GET','/cashbook/entries')['entries'] if x['id']==eid)['state'],'pending')
  a('POST',f'/cashbook/entries/{eid}/approve',{'reason':'approved'},403,client=self.cashier)
  a('POST',f'/cashbook/entries/{eid}/approve',{'reason':'approved'})
  a('PUT',f'/cashbook/entries/{eid}',cash,400)
  a('PUT',f'/cashbook/entries/{eid}',{**cash,'amount':'99.99','reason':'correct amount'})
  a('PUT',f'/cashbook/entries/{eid}',{**cash,'amount':'99.99','reason':'unchanged amount'})
  a('PUT',f'/cashbook/entries/{eid}/attachment',{'name':'bill.pdf','data':base64.b64encode(b'%PDF-1.4\nQA fixture').decode()})
  a('PUT',f'/cashbook/entries/{eid}/attachment',{'name':'bill.pdf','data':'bad'},400)
  self.assertEqual(self.admin.get(f'/api/cashbook/entries/{eid}/attachment').status_code,200)
  a('POST',f'/cashbook/entries/{eid}/reverse',{'reason':'QA reversal'})
  a('POST',f'/cashbook/entries/{eid}/reverse',{'reason':'repeat'},409)
  self.assertGreaterEqual(len(a('GET',f'/cashbook/entries/{eid}/history')['history']),5)
  a('POST','/cashbook/close',{'closing_date':self.day,'counted_cash':'0','reason':'QA closing'})
  a('POST','/cashbook/entries',cash,409)
  a('POST','/inventory/purchases',purchase,409)
  a('POST','/cashbook/reopen',{'reason':'QA cleanup'})
  a('PUT','/cashbook/controls',{'expense_limit':'10000','reason':'restore QA default'})
 def test_concurrent_last_unit_and_payment_retry(self):
  from concurrent.futures import ThreadPoolExecutor
  from fastapi.testclient import TestClient
  from main import app
  a=self.call
  a('POST','/cashbook/reopen',{'reason':'concurrency preparation'})
  item=a('POST','/inventory/items',{'item_name':self.tag+' race','sku':self.tag+'-RACE'})['id']
  a('POST','/inventory/movements',{'item_id':item,'movement_date':self.day,'kind':'opening','quantity':'1','reason':'concurrency fixture'})
  sale={'sale_date':self.day,'customer_name':self.tag,'payment_status':'Pending','lines':[{'item_id':item,'quantity':1,'unit_price':10}]}
  def post(_):
   client=TestClient(app,base_url='http://school01.localhost',raise_server_exceptions=False)
   client.cookies.update(self.admin.cookies)
   r=client.post('/api/inventory/sales',json=sale)
   return r.status_code,r.json()
  with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(post,range(2)))
  self.assertEqual(sorted(x[0] for x in results),[200,409],results)
  sid=next(x[1]['id'] for x in results if x[0]==200)
  payment={'amount':'10.00','payment_date':self.day,'request_key':uuid.uuid4().hex}
  def pay(_):
   client=TestClient(app,base_url='http://school01.localhost',raise_server_exceptions=False)
   client.cookies.update(self.admin.cookies)
   r=client.post(f'/api/inventory/documents/sale/{sid}/payments',json=payment)
   return r.status_code,r.json()
  with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(pay,range(2)))
  self.assertEqual([x[0] for x in results],[200,200],results)
  self.assertEqual(results[0][1]['entry_id'],results[1][1]['entry_id'])
  a('POST',f'/inventory/documents/sale/{sid}/cancel',{'reason':'race cleanup'})
  a('POST','/inventory/movements',{'item_id':item,'movement_date':self.day,'kind':'count','quantity':'0','reason':'race cleanup'})
  a('DELETE',f'/inventory/items/{item}')

 def test_invalid_payloads_and_decimal_balances(self):
  a=self.call
  a('POST','/cashbook/reopen',{'reason':'validation preparation'})
  for path,data in [('/cashbook/controls',{'expense_limit':'NaN','reason':'x'}),('/cashbook/close',{'closing_date':self.day,'counted_cash':'Infinity','reason':'x'})]:
   a('PUT' if path.endswith('controls') else 'POST',path,data,422)
  a('POST','/inventory/drafts/purchase',{},422)
  for amount in ['0.10','0.20']:
   a('POST','/cashbook/entries',{'entry_type':'income','entry_date':self.day,'amount':amount,'category':self.tag+' cents','payment_mode':'UPI'})
  result=a('GET','/cashbook/entries?q='+self.tag+'%20cents')
  from decimal import Decimal
  self.assertEqual(sum(Decimal(str(r['amount'])) for r in result['entries']),Decimal('0.30'))
  self.assertEqual(Decimal(str(result['summary']['closing_balance'])),Decimal(str(result['summary']['opening_balance']))+Decimal(str(result['summary']['balance'])))

if __name__=='__main__':unittest.main()
