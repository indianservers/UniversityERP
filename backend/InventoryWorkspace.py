"""Persistent supporting workflows for the inventory workspace."""
import json
import base64
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field
from AuthRouter import require_roles
from inventory_cash import transaction, audit, post_document


class Supplier(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    phone: str = Field('', max_length=40)
    gstin: str = Field('', max_length=40)


def register_workspace(router):
    staff = Depends(require_roles('admin', 'cashier'))
    admin = Depends(require_roles('admin'))

    @router.put('/documents/{kind}/{record_id}/attachment')
    def attachment_save(kind: str, record_id: int, payload: dict, user: dict = staff):
        from inventory_cash import document_spec
        table, *_ = document_spec(kind)
        name = str(payload.get('name', ''))
        encoded = str(payload.get('data', ''))
        if len(name) > 180 or len(encoded) > 14 * 1024 * 1024:
            raise HTTPException(400, 'Attachment exceeds the allowed size')
        if not name.lower().endswith(('.pdf', '.png', '.jpg', '.jpeg')):
            raise HTTPException(400, 'Choose a PDF, PNG or JPG attachment')
        try:
            raw = base64.b64decode(encoded, validate=True)
        except Exception:
            raise HTTPException(400, 'Invalid attachment data')
        if not raw or len(raw) > 10 * 1024 * 1024:
            raise HTTPException(400, 'Attachment must be between 1 byte and 10 MB')
        with transaction() as (_, c):
            c.execute(f'SELECT id FROM {table} WHERE id=%s', (record_id,))
            if not c.fetchone():
                raise HTTPException(404, 'Document not found')
            c.execute('INSERT INTO inventory_attachments (kind,document_id,name,data) VALUES (%s,%s,%s,%s) ON DUPLICATE KEY UPDATE name=VALUES(name),data=VALUES(data)', (kind, record_id, name, encoded))
            audit(c, 'inventory', record_id, 'attachment', user, after={'name': name})
            return dict(status='success')

    @router.get('/documents/{kind}/{record_id}/attachment')
    def attachment_get(kind: str, record_id: int, user: dict = staff):
        from inventory_cash import document_spec
        document_spec(kind)
        with transaction() as (_, c):
            c.execute('SELECT name,data FROM inventory_attachments WHERE kind=%s AND document_id=%s', (kind, record_id))
            row = c.fetchone()
            if not row:
                raise HTTPException(404, 'This document has no attachment')
            return row

    @router.get('/workspace')
    def workspace(user: dict = staff):
        with transaction() as (_, c):
            c.execute('SELECT * FROM inventory_orders ORDER BY id DESC')
            orders = c.fetchall()
            c.execute('SELECT * FROM inventory_parties ORDER BY name')
            suppliers = c.fetchall()
            c.execute("SELECT * FROM operations_audit WHERE module IN ('inventory','movement','item','draft','order','supplier') ORDER BY id DESC LIMIT 300")
            return dict(orders=orders, suppliers=suppliers, audit=c.fetchall())

    @router.post('/suppliers')
    def supplier_create(payload: Supplier, user: dict = staff):
        if not payload.name.strip():
            raise HTTPException(400, 'Supplier name is required')
        with transaction() as (_, c):
            c.execute('SELECT id FROM inventory_parties WHERE name=%s', (payload.name.strip(),))
            if c.fetchone():
                raise HTTPException(409, 'Supplier already exists')
            c.execute('INSERT INTO inventory_parties (name,phone,gstin) VALUES (%s,%s,%s)', (payload.name.strip(), payload.phone.strip(), payload.gstin.strip()))
            record_id = c.lastrowid
            audit(c, 'supplier', record_id, 'create', user, after=payload.model_dump())
            return dict(id=record_id)

    @router.put('/suppliers/{record_id}')
    def supplier_update(record_id: int, payload: Supplier, user: dict = staff):
        if not payload.name.strip():
            raise HTTPException(400, 'Supplier name is required')
        with transaction() as (_, c):
            c.execute('SELECT * FROM inventory_parties WHERE id=%s', (record_id,))
            if not c.fetchone():
                raise HTTPException(404, 'Supplier not found')
            c.execute('SELECT id FROM inventory_parties WHERE name=%s AND id<>%s', (payload.name.strip(), record_id))
            if c.fetchone():
                raise HTTPException(409, 'Supplier already exists')
            c.execute('UPDATE inventory_parties SET name=%s,phone=%s,gstin=%s WHERE id=%s', (payload.name.strip(), payload.phone.strip(), payload.gstin.strip(), record_id))
            audit(c, 'supplier', record_id, 'update', user, after=payload.model_dump())
            return dict(status='success')

    @router.delete('/suppliers/{record_id}')
    def supplier_delete(record_id: int, user: dict = admin):
        with transaction() as (_, c):
            c.execute('DELETE FROM inventory_parties WHERE id=%s', (record_id,))
            if not c.rowcount:
                raise HTTPException(404, 'Supplier not found')
            audit(c, 'supplier', record_id, 'delete', user)
            return dict(status='success')

    @router.post('/orders')
    def order_create(payload: dict, user: dict = staff):
        from InventoryRouter import PurchasePayload, _stock_rows
        from pydantic import ValidationError
        try:
            model = PurchasePayload.model_validate(payload)
        except ValidationError as exc:
            raise HTTPException(422, str(exc))
        if not model.supplier_name.strip():
            raise HTTPException(400, 'Supplier is required')
        with transaction() as (_, c):
            valid = {x['id'] for x in _stock_rows(c)}
            if any(x.item_id not in valid for x in model.lines):
                raise HTTPException(400, 'Invalid item')
            c.execute('INSERT INTO inventory_orders (payload,created_by) VALUES (%s,%s)', (model.model_dump_json(), user.get('username', '')))
            record_id = c.lastrowid
            audit(c, 'order', record_id, 'create', user, after=payload)
            return dict(id=record_id)

    @router.post('/orders/{record_id}/receive')
    def order_receive(record_id: int, user: dict = staff):
        from InventoryRouter import PurchasePayload
        with transaction() as (_, c):
            c.execute('SELECT * FROM inventory_orders WHERE id=%s FOR UPDATE', (record_id,))
            row = c.fetchone()
            if not row:
                raise HTTPException(404, 'Order not found')
            if row['state'] == 'received':
                return dict(id=row['purchase_id'])
            if row['state'] != 'ordered':
                raise HTTPException(409, 'Order is cancelled')
            result = post_document(c, 'purchase', PurchasePayload.model_validate(json.loads(row['payload'])), user)
            c.execute("UPDATE inventory_orders SET state='received',purchase_id=%s WHERE id=%s", (result['id'], record_id))
            audit(c, 'order', record_id, 'receive', user)
            return result

    @router.delete('/orders/{record_id}')
    def order_cancel(record_id: int, user: dict = staff):
        with transaction() as (_, c):
            c.execute("UPDATE inventory_orders SET state='cancelled' WHERE id=%s AND state='ordered'", (record_id,))
            if not c.rowcount:
                raise HTTPException(409, 'Only pending orders can be cancelled')
            audit(c, 'order', record_id, 'cancel', user)
            return dict(status='success')
