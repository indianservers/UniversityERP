"""Seed 120 synthetic inventory items and verify workspace APIs on a local QA tenant."""
import base64
import json
import sys
from pathlib import Path
import httpx

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / 'artifacts/ten-school-qa/manifest.json').read_text())
tenant = manifest['schools'][0]['tenant']
assert tenant['settings']['test_only'] and tenant['database_name'].startswith('qa_')
client = httpx.Client(base_url='http://127.0.0.1:8012', headers={'Host': 'inventory-qa.localhost'}, timeout=45)
evidence = []


def call(method, path, payload=None, expected=200):
    r = client.request(method, '/api'+path, json=payload)
    evidence.append(dict(method=method, path=path, status=r.status_code, expected=expected))
    assert r.status_code == expected, (path, r.status_code, r.text[:500])
    return r.json()


call('POST', '/auth/login', {'username': 'qa_admin', 'password': manifest['password']})
base = call('GET', '/inventory/bootstrap')
categories = {c['name']: c['id'] for c in base['goods_types']}
for name in ['Stationery', 'Uniforms', 'Textbooks', 'Lab Supplies', 'Sports']:
    if name not in categories:
        categories[name] = call('POST', '/inventory/goods-types', {'name': name})['id']
existing = {i['sku']: i for i in base['items']}
samples = [('A4 Notebook (200 Pages)', 'Stationery', 40, 65, 500), ('Blue Ball Pen', 'Stationery', 8, 12, 400), ('School Uniform Shirt (Size 32)', 'Uniforms', 180, 250, 100), ('Class 8 Science Textbook', 'Textbooks', 300, 395, 200), ('Lab Safety Goggles', 'Lab Supplies', 140, 280, 50), ('A4 Paper Ream (500 Sheets)', 'Stationery', 250, 320, 80)]
families = [('Drawing Book', 'Stationery', 24, 40, 25), ('Uniform Trousers', 'Uniforms', 220, 350, 20), ('Mathematics Textbook', 'Textbooks', 180, 240, 20), ('Lab Beaker 250 ml', 'Lab Supplies', 75, 120, 15), ('Sports Training Ball', 'Sports', 120, 200, 15)]
for idx in range(120):
    sku = f'IVUI-{idx+1:04d}'
    if sku in existing:
        continue
    name, category, cost, sale, reorder = samples[idx] if idx < 6 else families[idx % len(families)]
    if idx >= 6:
        name += f' · Variant {idx+1:03d}'
    payload = dict(item_name=name, sku=sku, goods_type_id=categories[category], unit='Ream' if idx == 5 else 'Nos', reorder_level=reorder, cost_price=cost, sale_price=sale, barcode=f'890000{idx+1:07d}', location='Main Store', variants='28, 30, 32, 34, 36' if category == 'Uniforms' else '', description='Synthetic local inventory acceptance fixture')
    item_id = call('POST', '/inventory/items', payload)['id']
    qty = [3470, 2200, 58, 322, 46, 136][idx] if idx < 6 else 30+idx
    day = f'2026-11-{idx%6+1:02d}'
    call('POST', '/inventory/purchases', dict(purchase_date=day, supplier_name=['Sri Lakshmi Stationers', 'Campus Uniforms Co.', 'Modern Lab Supplies'][idx % 3], supplier_invoice_no=f'IVUI-BILL-{idx+1}', payment_status='Pending', amount_paid='0.00', notes='Synthetic UI fixture', request_key=f'ivui-purchase-v1-{idx}', lines=[dict(item_id=item_id, quantity=qty, unit_cost=cost)]))
    call('POST', '/inventory/sales', dict(sale_date=day, customer_name=f'Test Student {idx+1:03d} · Grade {idx%10+1}', payment_status='Pending', amount_paid='0.00', notes='Synthetic UI fixture', request_key=f'ivui-sale-v1-{idx}', lines=[dict(item_id=item_id, quantity=10 if idx>1 else 50, unit_price=sale)]))
    print(f'Created fixture {idx+1}/120', flush=True) if idx % 20 == 0 else None

# Supporting workflow CRUD, persisted prices, order receipt idempotency, attachments.
import uuid
tag = 'UIQA-'+uuid.uuid4().hex[:10]
item = call('POST', '/inventory/items', dict(item_name=tag, sku=tag, cost_price='12.50', sale_price='20.00', barcode=tag, location='Main Store'))['id']
call('PUT', f'/inventory/items/{item}', dict(item_name=tag+' edited', sku=tag, cost_price='13.50', sale_price='21.00', location='Science Store', variants='S, M'))
row = next(i for i in call('GET', '/inventory/bootstrap')['items'] if i['id'] == item)
assert float(row['sale_price']) == 21 and row['location'] == 'Science Store'
sid = call('POST', '/inventory/suppliers', dict(name=tag, phone='9000000000', gstin='TEST-GSTIN'))['id']
call('PUT', f'/inventory/suppliers/{sid}', dict(name=tag+' updated', phone='9000000001'))
order = call('POST', '/inventory/orders', dict(supplier_name=tag, purchase_date='2026-11-06', payment_status='Pending', lines=[dict(item_id=item, quantity=20, unit_cost=13.5)]))['id']
received = call('POST', f'/inventory/orders/{order}/receive', {})['id']
assert call('POST', f'/inventory/orders/{order}/receive', {})['id'] == received
call('DELETE', f'/inventory/orders/{order}', expected=409)
assert float(next(i for i in call('GET', '/inventory/bootstrap')['items'] if i['id'] == item)['available_quantity']) == 20
call('PUT', f'/inventory/documents/purchase/{received}/attachment', dict(name='qa-bill.pdf', data=base64.b64encode(b'%PDF-1.4\nSynthetic bill').decode()))
assert call('GET', f'/inventory/documents/purchase/{received}/attachment')['name'] == 'qa-bill.pdf'
call('POST', f'/inventory/documents/purchase/{received}/cancel', {'reason': 'Synthetic QA reversal'})
call('DELETE', f'/inventory/items/{item}')
call('DELETE', f'/inventory/suppliers/{sid}')
base = call('GET', '/inventory/bootstrap')
assert len([i for i in base['items'] if i['sku'].startswith('IVUI-')]) == 120
workspace = call('GET', '/inventory/workspace')
assert workspace['audit'] and workspace['orders']
report = call('GET', '/inventory/reports?from_date=2026-11-01&to_date=2026-11-30')
assert len(report['stock']) >= 120 and len(report['purchases']) >= 120 and len(report['sales']) >= 120
out = ROOT / 'artifacts/inventory-workspace-api-evidence.json'
out.write_text(json.dumps(dict(items=len(base['items']), purchases=len(report['purchases']), sales=len(report['sales']), checks=len(evidence), requests=evidence), indent=2), encoding='utf-8')
print(json.dumps(dict(items=len(base['items']), purchases=len(report['purchases']), sales=len(report['sales']), checks=len(evidence), result='PASS')))
