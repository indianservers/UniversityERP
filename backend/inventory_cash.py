"""Shared transactional controls for inventory and cashbook. No external services."""
import base64
import json
from contextlib import contextmanager
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, Field, ValidationError
import database


def money(value):
    return Decimal(str(value or 0)).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)


def ensure(conn):
    if database.is_production_safe_mode():
        return
    c = conn.cursor()
    for sql in [
        "CREATE TABLE IF NOT EXISTS operations_audit (id INT AUTO_INCREMENT PRIMARY KEY, module VARCHAR(30), record_id INT, action VARCHAR(40), reason VARCHAR(500), before_data LONGTEXT, after_data LONGTEXT, actor VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS cashbook_controls (id INT PRIMARY KEY, closed_through VARCHAR(10), expense_limit DECIMAL(14,2) NOT NULL DEFAULT 10000)",
        "INSERT IGNORE INTO cashbook_controls (id, closed_through) VALUES (1,'')",
        "CREATE TABLE IF NOT EXISTS cashbook_documents (entry_id INT PRIMARY KEY, voucher_no VARCHAR(60) UNIQUE, state VARCHAR(20) DEFAULT 'posted', source_key VARCHAR(150) UNIQUE, reversal_id INT, attachment_name VARCHAR(180), attachment_data LONGTEXT)",
        "CREATE TABLE IF NOT EXISTS cashbook_closings (id INT AUTO_INCREMENT PRIMARY KEY, closing_date VARCHAR(10) UNIQUE, counted_cash DECIMAL(14,2), expected_cash DECIMAL(14,2), reason VARCHAR(500), actor VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS inventory_document_state (kind VARCHAR(20), document_id INT, state VARCHAR(20) DEFAULT 'posted', amount_paid DECIMAL(14,2) DEFAULT 0, PRIMARY KEY(kind,document_id))",
        "CREATE TABLE IF NOT EXISTS inventory_drafts (id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(20), payload LONGTEXT, version INT DEFAULT 1, state VARCHAR(20) DEFAULT 'draft', posted_id INT, created_by VARCHAR(120))",
        "CREATE TABLE IF NOT EXISTS inventory_movements (id INT AUTO_INCREMENT PRIMARY KEY, item_id INT, movement_date VARCHAR(10), kind VARCHAR(30), quantity DECIMAL(14,3), unit_cost DECIMAL(14,2) DEFAULT 0, recipient VARCHAR(180), reason VARCHAR(500), parent_id INT, created_by VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(item_id))",
        "CREATE TABLE IF NOT EXISTS inventory_post_requests (request_key VARCHAR(100) PRIMARY KEY, kind VARCHAR(20), payload_hash VARCHAR(64), document_id INT)",
        "CREATE TABLE IF NOT EXISTS inventory_payments (id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(20), document_id INT, amount DECIMAL(14,2), entry_id INT, request_key VARCHAR(100) UNIQUE)",
        "CREATE TABLE IF NOT EXISTS operations_migrations (name VARCHAR(100) PRIMARY KEY)",
    ]:
        c.execute(sql + " ENGINE=InnoDB DEFAULT CHARSET=utf8mb4" if sql.startswith("CREATE TABLE") else sql)
    # Bootstrap, operations and workspace load concurrently. Serialize the one-time
    # DDL so the first visit to an existing tenant cannot race another request.
    c.execute("SELECT GET_LOCK(SHA2(CONCAT(DATABASE(), ':inv_workspace_v1'), 256), 30)")
    if c.fetchone()[0] != 1:
        raise HTTPException(503, 'Inventory schema is being updated; retry shortly')
    try:
        c.execute("SELECT name FROM operations_migrations WHERE name='inventory_workspace_v1'")
        if not c.fetchone():
            c.execute("SHOW COLUMNS FROM inventory_items")
            present = {row[0] for row in c.fetchall()}
            columns = {'cost_price': 'DECIMAL(14,2) NOT NULL DEFAULT 0', 'sale_price': 'DECIMAL(14,2) NOT NULL DEFAULT 0', 'barcode': "VARCHAR(100) NOT NULL DEFAULT ''", 'location': "VARCHAR(120) NOT NULL DEFAULT 'Main Store'", 'variants': "VARCHAR(200) NOT NULL DEFAULT ''"}
            for name, definition in columns.items():
                if name not in present:
                    c.execute(f'ALTER TABLE inventory_items ADD COLUMN {name} {definition}')
            c.execute("INSERT INTO operations_migrations VALUES ('inventory_workspace_v1')")
            conn.commit()
    finally:
        c.execute("SELECT RELEASE_LOCK(SHA2(CONCAT(DATABASE(), ':inv_workspace_v1'), 256))")
        c.fetchone()
    c.execute("CREATE TABLE IF NOT EXISTS inventory_orders (id INT AUTO_INCREMENT PRIMARY KEY, payload LONGTEXT NOT NULL, state VARCHAR(20) NOT NULL DEFAULT 'ordered', purchase_id INT, created_by VARCHAR(120), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")
    c.execute("CREATE TABLE IF NOT EXISTS inventory_parties (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(180) NOT NULL UNIQUE, phone VARCHAR(40) DEFAULT '', gstin VARCHAR(40) DEFAULT '') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")
    c.execute("CREATE TABLE IF NOT EXISTS inventory_attachments (kind VARCHAR(20), document_id INT, name VARCHAR(180), data LONGTEXT, PRIMARY KEY(kind,document_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")
    c.execute("SELECT name FROM operations_migrations WHERE name='cashbook_decimal_v1'")
    if not c.fetchone():
        c.execute("ALTER TABLE cashbook_entries MODIFY amount DECIMAL(14,2) NOT NULL DEFAULT 0")
        c.execute("INSERT IGNORE INTO operations_migrations VALUES ('cashbook_decimal_v1')")
    c.execute("SELECT name FROM operations_migrations WHERE name='operations_utf8_v1'")
    if not c.fetchone():
        for table in ('operations_audit','cashbook_controls','cashbook_documents','cashbook_closings','inventory_document_state','inventory_drafts','inventory_movements','inventory_payments'):
            c.execute(f'ALTER TABLE {table} CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci')
        c.execute("INSERT IGNORE INTO operations_migrations VALUES ('operations_utf8_v1')")
    conn.commit()
    c.close()


@contextmanager
def transaction():
    from CashbookRouter import ensure_cashbook_table
    from InventoryRouter import ensure_inventory_tables
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, 'Database connection failed')
    try:
        ensure_inventory_tables(conn)
        c = conn.cursor(dictionary=True)
        # One tenant-wide lock serializes closing and all stock/payment mutations.
        c.execute('SELECT * FROM cashbook_controls WHERE id=1 FOR UPDATE')
        c.fetchone()
        yield conn, c
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def audit(c, module, record_id, action, user, reason='', before=None, after=None):
    c.execute('INSERT INTO operations_audit (module,record_id,action,reason,before_data,after_data,actor) VALUES (%s,%s,%s,%s,%s,%s,%s)', (module,record_id,action,reason,json.dumps(before,default=str),json.dumps(after,default=str),user.get('username','')))


def valid_date(value):
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        raise HTTPException(400, 'Use a valid ISO date')


def open_date(c, value):
    value = valid_date(value)
    c.execute('SELECT closed_through FROM cashbook_controls WHERE id=1')
    if value <= (c.fetchone()['closed_through'] or ''):
        raise HTTPException(409, 'This accounting period is closed')
    return value


def require_reason(reason):
    if not reason.strip():
        raise HTTPException(400, 'A reason is required')


def insert_cash(c, data, user, source=None, state='posted'):
    open_date(c, data['entry_date'])
    c.execute('SELECT expense_limit FROM cashbook_controls WHERE id=1')
    limit = c.fetchone()['expense_limit']
    if state == 'posted' and data['entry_type'] == 'expense' and money(data['amount']) >= limit and user.get('role') != 'admin':
        state = 'pending'
    cols = ['entry_type','entry_date','entry_time','category','amount','payment_mode','received_by','paid_by','paid_to','reference_no','remarks']
    c.execute('INSERT INTO cashbook_entries ('+','.join(cols)+',created_by) VALUES ('+','.join(['%s']*12)+')', tuple(data.get(k,'') for k in cols)+(user.get('username',''),))
    entry_id = c.lastrowid
    voucher = f"{'RV' if data['entry_type']=='income' else 'PV'}-{data['entry_date'][:4]}-{entry_id:06d}"
    c.execute('INSERT INTO cashbook_documents (entry_id,voucher_no,state,source_key) VALUES (%s,%s,%s,%s)', (entry_id,voucher,state,source))
    audit(c,'cashbook',entry_id,'create',user,after=data)
    return entry_id, state


def cash_data(entry_type, day, amount, mode, party='', reference='', category='Inventory'):
    return dict(entry_type=entry_type,entry_date=day,entry_time='12:00',amount=money(amount),payment_mode='Bank' if mode=='Bank Transfer' else mode,category=category,paid_to=party if entry_type=='expense' else '',paid_by=party if entry_type=='income' else '',received_by='',reference_no=reference,remarks='')


class Reason(BaseModel):
    reason: str = Field(..., min_length=1, max_length=500)


class Payment(BaseModel):
    amount: Decimal = Field(..., gt=0, max_digits=14, decimal_places=2)
    payment_date: str
    payment_mode: Literal['Cash','Bank','UPI','Cheque','Card'] = 'Cash'
    request_key: str = Field(..., min_length=8, max_length=100)


class Movement(BaseModel):
    item_id: int = Field(..., gt=0)
    movement_date: str
    kind: Literal['opening','adjustment','count','issue','return','damage','loss']
    quantity: Decimal = Field(..., max_digits=14, decimal_places=3)
    unit_cost: Decimal = Field(Decimal(0), ge=0, max_digits=14, decimal_places=2)
    recipient: str = Field('', max_length=180)
    reason: str = Field(..., min_length=1, max_length=500)
    parent_id: int | None = None


def document_spec(kind):
    if kind not in {'purchase','sale'}:
        raise HTTPException(400,'Invalid document kind')
    return ('inventory_purchase_headers','inventory_purchase_lines','purchase_id','purchase_date','supplier_name','unit_cost','purchase_no') if kind=='purchase' else ('inventory_sale_headers','inventory_sale_lines','sale_id','sale_date','customer_name','unit_price','invoice_no')


def post_document(c, kind, payload, user):
    from InventoryRouter import calculate_line, _stock_rows, _document_number
    table, lines_table, fk, daycol, partycol, pricecol, numbercol = document_spec(kind)
    import hashlib
    fingerprint=hashlib.sha256(payload.model_dump_json().encode()).hexdigest()
    if payload.request_key:
        c.execute('SELECT * FROM inventory_post_requests WHERE request_key=%s',(payload.request_key,));previous=c.fetchone()
        if previous:
            if previous['kind']!=kind or previous['payload_hash']!=fingerprint: raise HTTPException(409,'Posting request key was already used with different data')
            c.execute(f'SELECT {numbercol},grand_total FROM {table} WHERE id=%s',(previous['document_id'],));doc=c.fetchone()
            return dict(status='success',id=previous['document_id'],grand_total=doc['grand_total'],**{numbercol:doc[numbercol]})
    day = open_date(c, getattr(payload,daycol))
    party = getattr(payload,partycol).strip()
    if not party:
        raise HTTPException(400,'Supplier/customer is required')
    if len({x.item_id for x in payload.lines}) != len(payload.lines):
        raise HTTPException(400,'Use one line per item')
    stock = {x['id']:x for x in _stock_rows(c)}
    totals=[]
    for line in payload.lines:
        if line.item_id not in stock:
            raise HTTPException(400,'Invalid or archived item')
        if kind=='sale' and line.quantity > stock[line.item_id]['available_quantity']:
            raise HTTPException(409,'Insufficient stock')
        if kind=='purchase' and line.expiry_date:
            if valid_date(line.expiry_date) < day:
                raise HTTPException(400,'Expiry cannot precede purchase date')
        totals.append(calculate_line(line.quantity,getattr(line,pricecol),line.tax_rate,line.discount))
    total=sum((x['line_total'] for x in totals),Decimal(0))
    paid = money(payload.amount_paid if payload.amount_paid is not None else (total if payload.payment_status=='Paid' else 0))
    if paid < 0 or paid > total:
        raise HTTPException(400,'Paid amount must be between zero and document total')
    if payload.payment_status=='Part Paid' and not 0 < paid < total:
        raise HTTPException(400,'Part-paid documents require an actual partial amount')
    status='Paid' if paid==total else ('Part Paid' if paid else 'Pending')
    cols=[numbercol,daycol,partycol,'payment_mode','payment_status','subtotal','tax_total','discount_total','grand_total','notes','created_by']
    import uuid
    vals=[uuid.uuid4().hex,day,party,payload.payment_mode,status,sum(x['subtotal'] for x in totals),sum(x['tax_amount'] for x in totals),sum(x['discount'] for x in totals),total,payload.notes,user.get('username','')]
    extras=['supplier_phone','supplier_gstin','supplier_invoice_no'] if kind=='purchase' else ['customer_phone','customer_gstin']
    cols+=extras; vals += [getattr(payload,k) for k in extras]
    c.execute(f"INSERT INTO {table} ({','.join(cols)}) VALUES ({','.join(['%s']*len(vals))})",tuple(vals))
    doc_id=c.lastrowid
    number=_document_number('PUR' if kind=='purchase' else 'INV',doc_id,day)
    c.execute(f'UPDATE {table} SET {numbercol}=%s WHERE id=%s',(number,doc_id))
    c.execute('INSERT INTO inventory_document_state (kind,document_id,amount_paid) VALUES (%s,%s,%s)',(kind,doc_id,paid))
    for line,t in zip(payload.lines,totals):
        cols=[fk,'item_id','quantity',pricecol,'tax_rate','discount','tax_amount','line_total']
        vals=[doc_id,line.item_id,t['quantity'],t['unit_price'],t['tax_rate'],t['discount'],t['tax_amount'],t['line_total']]
        if kind=='purchase':
            cols+=['batch_no','expiry_date']; vals +=[line.batch_no,line.expiry_date]
        c.execute(f"INSERT INTO {lines_table} ({','.join(cols)}) VALUES ({','.join(['%s']*len(vals))})",tuple(vals))
    if paid:
        if user.get('role')!='admin' and kind=='purchase':
            c.execute('SELECT expense_limit FROM cashbook_controls WHERE id=1')
            if paid >= c.fetchone()['expense_limit']:
                raise HTTPException(403,'An admin must post this large inventory payment')
        entry_id,_=insert_cash(c,cash_data('expense' if kind=='purchase' else 'income',day,paid,payload.payment_mode,party,number),user,f'inventory:{kind}:{doc_id}:initial')
        c.execute('INSERT INTO inventory_payments (kind,document_id,amount,entry_id,request_key) VALUES (%s,%s,%s,%s,%s)',(kind,doc_id,paid,entry_id,f'initial:{kind}:{doc_id}'))
    if payload.request_key:
        c.execute('INSERT INTO inventory_post_requests VALUES (%s,%s,%s,%s)',(payload.request_key,kind,fingerprint,doc_id))
    audit(c,'inventory',doc_id,f'post_{kind}',user,after=payload.model_dump())
    return dict(status='success',id=doc_id,grand_total=float(total),amount_paid=float(paid),outstanding=float(total-paid),**{numbercol:number})

def register_inventory(router):
    from fastapi import Depends
    from AuthRouter import require_roles
    staff=Depends(require_roles('admin','cashier'))
    admin=Depends(require_roles('admin'))

    @router.get('/operations')
    def overview(user:dict=staff):
        with transaction() as (_,c):
            result={'role':user.get('role')}
            for key,sql in {
                'drafts':"SELECT * FROM inventory_drafts WHERE state='draft' ORDER BY id DESC",
                'movements':'SELECT m.*,i.item_name FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id ORDER BY m.id DESC LIMIT 300',
                'documents':"SELECT 'purchase' kind,h.id,h.purchase_no number,h.purchase_date document_date,h.supplier_name party,h.grand_total,COALESCE(s.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END) amount_paid,COALESCE(s.state,'posted') state FROM inventory_purchase_headers h LEFT JOIN inventory_document_state s ON s.kind='purchase' AND s.document_id=h.id UNION ALL SELECT 'sale',h.id,h.invoice_no,h.sale_date,h.customer_name,h.grand_total,COALESCE(s.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END),COALESCE(s.state,'posted') FROM inventory_sale_headers h LEFT JOIN inventory_document_state s ON s.kind='sale' AND s.document_id=h.id ORDER BY document_date DESC,id DESC",
                'suppliers':'SELECT DISTINCT supplier_name name,supplier_phone phone,supplier_gstin gstin FROM inventory_purchase_headers ORDER BY supplier_name',
                'customers':'SELECT DISTINCT customer_name name,customer_phone phone,customer_gstin gstin FROM inventory_sale_headers ORDER BY customer_name',
            }.items():
                c.execute(sql); result[key]=c.fetchall()
            return result

    @router.get('/items/{item_id}/history')
    def history(item_id:int,user:dict=staff):
        with transaction() as (_,c):
            c.execute('SELECT * FROM inventory_items WHERE id=%s',(item_id,)); item=c.fetchone()
            if not item: raise HTTPException(404,'Item not found')
            rows=[]
            for kind in ('purchase','sale'):
                table,lines,fk,daycol,_,_,numbercol=document_spec(kind)
                c.execute(f"SELECT %s kind,h.{daycol} date,l.quantity,h.{numbercol} reference FROM {lines} l JOIN {table} h ON h.id=l.{fk} WHERE l.item_id=%s",(kind,item_id))
                rows.extend(c.fetchall())
            c.execute('SELECT kind,movement_date date,quantity,reason reference FROM inventory_movements WHERE item_id=%s',(item_id,))
            rows.extend(c.fetchall())
            return dict(item=item,history=sorted(rows,key=lambda r:r['date']))


    @router.post('/drafts/{kind}')
    def draft_create(kind:str,payload:dict,user:dict=staff):
        from InventoryRouter import PurchasePayload,SalePayload
        document_spec(kind)
        try: model=(PurchasePayload if kind=='purchase' else SalePayload).model_validate(payload)
        except ValidationError as exc: raise HTTPException(422,str(exc))
        with transaction() as (_,c):
            c.execute('INSERT INTO inventory_drafts (kind,payload,created_by) VALUES (%s,%s,%s)',(kind,model.model_dump_json(),user.get('username','')))
            return dict(id=c.lastrowid,version=1)

    @router.put('/drafts/{draft_id}')
    def draft_update(draft_id:int,payload:dict,user:dict=staff):
        from InventoryRouter import PurchasePayload,SalePayload
        with transaction() as (_,c):
            c.execute('SELECT * FROM inventory_drafts WHERE id=%s FOR UPDATE',(draft_id,)); row=c.fetchone()
            if not row or row['state']!='draft': raise HTTPException(409,'Draft is unavailable')
            if payload.get('version')!=row['version']: raise HTTPException(409,'Draft changed; reload before saving')
            try: model=(PurchasePayload if row['kind']=='purchase' else SalePayload).model_validate(payload.get('document',{}))
            except ValidationError as exc: raise HTTPException(422,str(exc))
            c.execute('UPDATE inventory_drafts SET payload=%s,version=version+1 WHERE id=%s',(model.model_dump_json(),draft_id))
            audit(c,'draft',draft_id,'update',user,before=row,after=payload)
            return dict(id=draft_id,version=row['version']+1)

    @router.delete('/drafts/{draft_id}')
    def draft_delete(draft_id:int,user:dict=staff):
        with transaction() as (_,c):
            c.execute("UPDATE inventory_drafts SET state='discarded' WHERE id=%s AND state='draft'",(draft_id,))
            if not c.rowcount: raise HTTPException(404,'Draft not found')
            audit(c,'draft',draft_id,'discard',user)
            return dict(status='success')

    @router.post('/drafts/{draft_id}/post')
    def draft_post(draft_id:int,user:dict=staff):
        from InventoryRouter import PurchasePayload,SalePayload
        with transaction() as (_,c):
            c.execute('SELECT * FROM inventory_drafts WHERE id=%s FOR UPDATE',(draft_id,)); row=c.fetchone()
            if not row: raise HTTPException(404,'Draft not found')
            if row['state']=='posted': return dict(id=row['posted_id'],status='success')
            if row['state']!='draft': raise HTTPException(409,'Draft is unavailable')
            model=(PurchasePayload if row['kind']=='purchase' else SalePayload).model_validate_json(row['payload'])
            result=post_document(c,row['kind'],model,user)
            c.execute("UPDATE inventory_drafts SET state='posted',posted_id=%s WHERE id=%s",(result['id'],draft_id))
            return result

    @router.post('/documents/{kind}/{document_id}/payments')
    def pay(kind:str,document_id:int,payload:Payment,user:dict=staff):
        table,_,_,_,partycol,_,numbercol=document_spec(kind)
        with transaction() as (_,c):
            c.execute('SELECT * FROM inventory_payments WHERE request_key=%s',(payload.request_key,)); old=c.fetchone()
            if old:
                if old['kind']!=kind or old['document_id']!=document_id or old['amount']!=payload.amount: raise HTTPException(409,'Request key already used for another payment')
                return dict(status='success',entry_id=old['entry_id'])
            c.execute(f'SELECT * FROM {table} WHERE id=%s FOR UPDATE',(document_id,)); doc=c.fetchone()
            if not doc: raise HTTPException(404,'Document not found')
            c.execute("SELECT * FROM inventory_document_state WHERE kind=%s AND document_id=%s",(kind,document_id)); state=c.fetchone()
            paid=state['amount_paid'] if state else (doc['grand_total'] if doc['payment_status']=='Paid' else Decimal(0))
            if state and state['state']!='posted': raise HTTPException(409,'Document is cancelled')
            if paid+payload.amount > doc['grand_total']: raise HTTPException(409,'Payment exceeds outstanding balance')
            if kind=='purchase' and user.get('role')!='admin':
                c.execute('SELECT expense_limit FROM cashbook_controls WHERE id=1')
                if payload.amount>=c.fetchone()['expense_limit']: raise HTTPException(403,'Admin approval required for this payment')
            eid,_=insert_cash(c,cash_data('expense' if kind=='purchase' else 'income',payload.payment_date,payload.amount,payload.payment_mode,doc[partycol],doc[numbercol]),user,f'payment:{payload.request_key}')
            c.execute('INSERT INTO inventory_payments (kind,document_id,amount,entry_id,request_key) VALUES (%s,%s,%s,%s,%s)',(kind,document_id,payload.amount,eid,payload.request_key))
            c.execute("INSERT INTO inventory_document_state (kind,document_id,amount_paid) VALUES (%s,%s,%s) ON DUPLICATE KEY UPDATE amount_paid=VALUES(amount_paid)",(kind,document_id,paid+payload.amount))
            c.execute(f'UPDATE {table} SET payment_status=%s WHERE id=%s',('Paid' if paid+payload.amount==doc['grand_total'] else 'Part Paid',document_id))
            audit(c,'inventory',document_id,'payment',user,after=payload.model_dump())
            return dict(status='success',entry_id=eid)

    @router.post('/documents/{kind}/{document_id}/cancel')
    def cancel(kind:str,document_id:int,payload:Reason,user:dict=admin):
        from InventoryRouter import _stock_rows
        table,lines,fk,daycol,_,_,_=document_spec(kind)
        require_reason(payload.reason)
        with transaction() as (_,c):
            c.execute(f'SELECT * FROM {table} WHERE id=%s FOR UPDATE',(document_id,)); doc=c.fetchone()
            if not doc: raise HTTPException(404,'Document not found')
            open_date(c,doc[daycol])
            c.execute('SELECT * FROM inventory_document_state WHERE kind=%s AND document_id=%s',(kind,document_id)); state=c.fetchone()
            if state and state['state']=='cancelled': raise HTTPException(409,'Already cancelled')
            if kind=='purchase':
                stock={x['id']:x['available_quantity'] for x in _stock_rows(c)}
                c.execute(f'SELECT item_id,quantity FROM {lines} WHERE {fk}=%s',(document_id,))
                if any(stock.get(x['item_id'],0)<x['quantity'] for x in c.fetchall()): raise HTTPException(409,'Purchase stock has already been used')
            c.execute("INSERT INTO inventory_document_state (kind,document_id,state,amount_paid) VALUES (%s,%s,'cancelled',0) ON DUPLICATE KEY UPDATE state='cancelled'",(kind,document_id))
            c.execute('SELECT entry_id FROM inventory_payments WHERE kind=%s AND document_id=%s',(kind,document_id))
            for payment in c.fetchall(): reverse_cash(c,payment['entry_id'],payload.reason,user,linked=True)
            audit(c,'inventory',document_id,'cancel_'+kind,user,payload.reason,before=doc)
            return dict(status='success')

    @router.post('/movements')
    def movement(payload:Movement,user:dict=staff):
        from InventoryRouter import _stock_rows
        require_reason(payload.reason)
        with transaction() as (_,c):
            open_date(c,payload.movement_date)
            stock={x['id']:x for x in _stock_rows(c)}
            item=stock.get(payload.item_id)
            if not item: raise HTTPException(404,'Item not found')
            qty=payload.quantity
            movement_cost=payload.unit_cost
            if payload.kind=='count':
                if qty<0: raise HTTPException(400,'Count cannot be negative')
                qty-=item['available_quantity']
            elif payload.kind in {'issue','damage','loss'}:
                if qty<=0: raise HTTPException(400,'Quantity must be positive')
                qty=-qty
            elif payload.kind in {'opening','return'} and qty<=0: raise HTTPException(400,'Quantity must be positive')
            if payload.kind=='opening':
                c.execute('SELECT id FROM inventory_movements WHERE item_id=%s AND kind=%s',(payload.item_id,'opening'))
                if c.fetchone(): raise HTTPException(409,'Opening stock already recorded')
            if payload.kind=='issue' and not payload.recipient.strip(): raise HTTPException(400,'Student, staff or department is required')
            if payload.kind=='return':
                c.execute("SELECT * FROM inventory_movements WHERE id=%s AND kind='issue' AND item_id=%s",(payload.parent_id,payload.item_id)); issue=c.fetchone()
                if not issue: raise HTTPException(400,'Select the original issue')
                movement_cost=issue['unit_cost']
                if payload.movement_date<issue['movement_date']: raise HTTPException(400,'Return cannot precede its original issue')
                c.execute("SELECT COALESCE(SUM(quantity),0) returned FROM inventory_movements WHERE parent_id=%s AND kind='return'",(payload.parent_id,))
                if qty+c.fetchone()['returned'] > -issue['quantity']: raise HTTPException(409,'Return exceeds unreturned issue quantity')
            if qty<0:
                from InventoryRouter import _balance_report_rows
                costs=_balance_report_rows(c,'',payload.movement_date,None,payload.item_id,'')
                movement_cost=money(costs[0]['average_cost']) if costs else Decimal(0)
            if not qty: raise HTTPException(400,'No stock change to save')
            if item['available_quantity']+qty<0: raise HTTPException(409,'Insufficient stock')
            c.execute('INSERT INTO inventory_movements (item_id,movement_date,kind,quantity,unit_cost,recipient,reason,parent_id,created_by) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)',(payload.item_id,payload.movement_date,payload.kind,qty,movement_cost,payload.recipient,payload.reason,payload.parent_id,user.get('username','')))
            mid=c.lastrowid
            audit(c,'movement',mid,payload.kind,user,payload.reason,after=payload.model_dump())
            return dict(id=mid,status='success')


def reverse_cash(c,entry_id,reason,user,linked=False):
    require_reason(reason)
    c.execute('SELECT e.*,d.state,d.source_key,d.reversal_id FROM cashbook_entries e LEFT JOIN cashbook_documents d ON d.entry_id=e.id WHERE e.id=%s FOR UPDATE',(entry_id,)); row=c.fetchone()
    if not row: raise HTTPException(404,'Entry not found')
    if row.get('source_key') and not linked: raise HTTPException(409,'Manage this entry through its inventory document')
    if row.get('state') in {'reversed','reversal','void'}: raise HTTPException(409,'Entry already reversed or voided')
    open_date(c,row['entry_date'])
    if row.get('state')=='pending':
        c.execute("UPDATE cashbook_documents SET state='void' WHERE entry_id=%s",(entry_id,)); rid=None
    else:
        data={k:v for k,v in row.items() if k in {'entry_type','entry_date','entry_time','category','amount','payment_mode','received_by','paid_by','paid_to','reference_no','remarks'}}
        data['entry_type']='expense' if row['entry_type']=='income' else 'income'
        data['remarks']=f'Reversal of #{entry_id}: {reason}'
        rid,_=insert_cash(c,data,user,f'reversal:{entry_id}',state='reversal')
        c.execute("INSERT INTO cashbook_documents (entry_id,voucher_no,state,reversal_id) VALUES (%s,%s,'reversed',%s) ON DUPLICATE KEY UPDATE state='reversed',reversal_id=VALUES(reversal_id)",(entry_id,f'LEGACY-{entry_id:06d}',rid))
    audit(c,'cashbook',entry_id,'reverse',user,reason,before=row,after={'reversal_id':rid})
    return dict(status='success',reversal_id=rid)

class ControlsPayload(Reason):
    expense_limit: Decimal = Field(..., gt=0, max_digits=14, decimal_places=2)
class ClosingPayload(Reason):
    closing_date: str
    counted_cash: Decimal = Field(..., ge=0, max_digits=14, decimal_places=2)

def register_cashbook(router):
    from fastapi import Depends
    from AuthRouter import require_roles
    staff=Depends(require_roles('admin','cashier'))
    admin=Depends(require_roles('admin'))

    @router.get('/controls')
    def controls(user:dict=staff):
        with transaction() as (_,c):
            c.execute('SELECT * FROM cashbook_controls WHERE id=1'); result=c.fetchone();result['role']=user.get('role')
            c.execute('SELECT * FROM cashbook_closings ORDER BY closing_date DESC LIMIT 30');result['closings']=c.fetchall()
            c.execute('SELECT DISTINCT category FROM cashbook_entries WHERE category IS NOT NULL');result['categories']=[x['category'] for x in c.fetchall()]
            c.execute("SELECT DISTINCT paid_to name FROM cashbook_entries WHERE paid_to<>'' UNION SELECT paid_by FROM cashbook_entries WHERE paid_by<>''");result['payees']=[x['name'] for x in c.fetchall()]
            return result

    @router.put('/controls')
    def set_controls(payload:ControlsPayload,user:dict=admin):
        payload=payload.model_dump()
        require_reason(str(payload.get('reason','')))
        limit=money(payload.get('expense_limit',10000))
        if not limit.is_finite() or limit<=0: raise HTTPException(400,'Approval limit must be positive')
        with transaction() as (_,c):
            c.execute('SELECT expense_limit FROM cashbook_controls WHERE id=1')
            before=c.fetchone()['expense_limit']
            c.execute('UPDATE cashbook_controls SET expense_limit=%s WHERE id=1',(limit,))
            audit(c,'cashbook',0,'set_limit',user,payload['reason'],before={'limit':before},after={'limit':limit})
            return dict(status='success')

    @router.post('/close')
    def close_day(payload:ClosingPayload,user:dict=admin):
        payload=payload.model_dump()
        day=valid_date(str(payload.get('closing_date','')))
        counted=money(payload.get('counted_cash',0));require_reason(str(payload.get('reason','')))
        if not counted.is_finite() or counted<0: raise HTTPException(400,'Counted cash must be nonnegative')
        with transaction() as (_,c):
            open_date(c,day)
            c.execute("SELECT COUNT(*) n FROM cashbook_entries e JOIN cashbook_documents d ON d.entry_id=e.id WHERE e.entry_date<=%s AND d.state='pending'",(day,))
            if c.fetchone()['n']: raise HTTPException(409,'Approve or void pending entries before closing')
            c.execute("SELECT COALESCE(SUM(CASE WHEN entry_type='income' THEN amount ELSE -amount END),0) balance FROM cashbook_entries e LEFT JOIN cashbook_documents d ON d.entry_id=e.id WHERE entry_date<=%s AND payment_mode='Cash' AND COALESCE(d.state,'posted') NOT IN ('pending','void')",(day,));expected=c.fetchone()['balance']
            c.execute('INSERT INTO cashbook_closings (closing_date,counted_cash,expected_cash,reason,actor) VALUES (%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE counted_cash=VALUES(counted_cash),expected_cash=VALUES(expected_cash),reason=VALUES(reason),actor=VALUES(actor)',(day,counted,expected,payload['reason'],user.get('username','')))
            c.execute('UPDATE cashbook_controls SET closed_through=%s WHERE id=1',(day,))
            audit(c,'cashbook',0,'close',user,payload['reason'],after=payload)
            return dict(status='success',expected_cash=expected,difference=counted-expected)

    @router.post('/reopen')
    def reopen(payload:Reason,user:dict=admin):
        require_reason(payload.reason)
        with transaction() as (_,c):
            c.execute('SELECT closed_through FROM cashbook_controls WHERE id=1');before=c.fetchone()
            c.execute("UPDATE cashbook_controls SET closed_through='' WHERE id=1")
            audit(c,'cashbook',0,'reopen',user,payload.reason,before=before)
            return dict(status='success')

    @router.get('/entries/{entry_id}/history')
    def cash_history(entry_id:int,user:dict=staff):
        with transaction() as (_,c):
            c.execute("SELECT * FROM operations_audit WHERE module='cashbook' AND record_id=%s ORDER BY id",(entry_id,))
            return dict(history=c.fetchall())

    @router.post('/entries/{entry_id}/reverse')
    def reverse(entry_id:int,payload:Reason,user:dict=staff):
        with transaction() as (_,c): return reverse_cash(c,entry_id,payload.reason,user)

    @router.post('/entries/{entry_id}/approve')
    def approve(entry_id:int,payload:Reason,user:dict=admin):
        require_reason(payload.reason)
        with transaction() as (_,c):
            c.execute('SELECT * FROM cashbook_entries WHERE id=%s',(entry_id,)); row=c.fetchone()
            if not row: raise HTTPException(404,'Entry not found')
            open_date(c,row['entry_date'])
            c.execute("UPDATE cashbook_documents SET state='posted' WHERE entry_id=%s AND state='pending'",(entry_id,))
            if not c.rowcount: raise HTTPException(409,'Entry is not pending approval')
            audit(c,'cashbook',entry_id,'approve',user,payload.reason)
            return dict(status='success')

    @router.put('/entries/{entry_id}/attachment')
    def attach(entry_id:int,payload:dict,user:dict=staff):
        name=str(payload.get('name',''))[:180]
        content=str(payload.get('data',''))
        if not name.lower().endswith(('.pdf','.png','.jpg','.jpeg')): raise HTTPException(400,'Use a PDF, PNG or JPEG bill')
        try: raw=base64.b64decode(content,validate=True)
        except Exception: raise HTTPException(400,'Invalid attachment')
        if not raw or len(raw)>2*1024*1024: raise HTTPException(400,'Bill must be at most 2 MB')
        ext=name.rsplit('.',1)[-1].lower()
        matches=(ext=='pdf' and raw.startswith(b'%PDF-')) or (ext=='png' and raw.startswith(b'\x89PNG\r\n\x1a\n')) or (ext in ('jpg','jpeg') and raw.startswith(b'\xff\xd8\xff'))
        if not matches: raise HTTPException(400,'Attachment content does not match its file extension')
        with transaction() as (_,c):
            c.execute('SELECT entry_date FROM cashbook_entries WHERE id=%s',(entry_id,)); row=c.fetchone()
            if not row: raise HTTPException(404,'Entry not found')
            open_date(c,row['entry_date'])
            c.execute('INSERT INTO cashbook_documents (entry_id,voucher_no,attachment_name,attachment_data) VALUES (%s,%s,%s,%s) ON DUPLICATE KEY UPDATE attachment_name=VALUES(attachment_name),attachment_data=VALUES(attachment_data)',(entry_id,f'LEGACY-{entry_id:06d}',name,content))
            audit(c,'cashbook',entry_id,'attachment',user,after={'name':name})
            return dict(status='success')

    @router.get('/entries/{entry_id}/attachment')
    def download(entry_id:int,user:dict=staff):
        from fastapi.responses import Response
        with transaction() as (_,c):
            c.execute('SELECT attachment_name,attachment_data FROM cashbook_documents WHERE entry_id=%s',(entry_id,));row=c.fetchone()
            if not row or not row['attachment_data']: raise HTTPException(404,'No bill attached')
            return Response(base64.b64decode(row['attachment_data']),media_type='application/octet-stream',headers={'Content-Disposition':'attachment; filename="bill-'+str(entry_id)+'.'+row['attachment_name'].rsplit('.',1)[-1].lower()+'"','X-Content-Type-Options':'nosniff'})
