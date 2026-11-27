from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
from AuthRouter import require_roles

router = APIRouter(prefix="/api/cashbook", tags=["Cashbook"])


class CashbookEntryPayload(BaseModel):
    entry_type: str = Field(..., min_length=1, max_length=20)
    entry_date: str = Field(..., min_length=1, max_length=20)
    entry_time: str = ""
    category: str = Field("", max_length=120)
    amount: Decimal = Field(..., ge=0, max_digits=14, decimal_places=2)
    request_key: str = Field("", max_length=100)
    reason: str = Field("", max_length=500)
    payment_mode: str = Field("Cash", max_length=40)
    received_by: str = Field("", max_length=180)
    paid_by: str = Field("", max_length=180)
    paid_to: str = Field("", max_length=180)
    reference_no: str = Field("", max_length=120)
    remarks: str = Field("", max_length=4000)


def ensure_cashbook_table(conn) -> None:
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS cashbook_entries (
                id INT AUTO_INCREMENT PRIMARY KEY,
                entry_type VARCHAR(20) NOT NULL,
                entry_date VARCHAR(20) NOT NULL,
                entry_time VARCHAR(20) DEFAULT NULL,
                category VARCHAR(120) DEFAULT NULL,
                amount DECIMAL(14,2) NOT NULL DEFAULT 0,
                payment_mode VARCHAR(40) DEFAULT 'Cash',
                received_by VARCHAR(180) DEFAULT NULL,
                paid_by VARCHAR(180) DEFAULT NULL,
                paid_to VARCHAR(180) DEFAULT NULL,
                reference_no VARCHAR(120) DEFAULT NULL,
                remarks TEXT,
                created_by VARCHAR(120) DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                KEY idx_cashbook_date (entry_date),
                KEY idx_cashbook_type (entry_type)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        conn.commit()
    finally:
        cursor.close()


def _normalize_payload(payload: CashbookEntryPayload) -> dict[str, object]:
    entry_type = payload.entry_type.strip().lower()
    if entry_type not in {"income", "expense"}:
        raise HTTPException(status_code=400, detail="Entry type must be income or expense")
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero")
    entry_date = payload.entry_date.strip()
    try:
        entry_date = date.fromisoformat(entry_date).isoformat()
    except ValueError:
        raise HTTPException(status_code=400, detail="Entry date must be a valid date")
    entry_time = payload.entry_time.strip() or datetime.now().strftime("%H:%M")
    try:
        datetime.strptime(entry_time, "%H:%M")
    except ValueError:
        raise HTTPException(status_code=400, detail="Entry time must use HH:MM format")
    return {
        "entry_type": entry_type,
        "entry_date": entry_date,
        "entry_time": entry_time,
        "category": payload.category.strip(),
        "amount": payload.amount.quantize(Decimal("0.01")),
        "payment_mode": "Bank" if payload.payment_mode.strip() == "Bank Transfer" else (payload.payment_mode.strip() or "Cash"),
        "received_by": payload.received_by.strip(),
        "paid_by": payload.paid_by.strip(),
        "paid_to": payload.paid_to.strip(),
        "reference_no": payload.reference_no.strip(),
        "remarks": payload.remarks.strip(),
    }


def _summary_breakdown(rows: list[dict]) -> dict:
    income = sum(Decimal(str(row.get("amount") or 0)) for row in rows if row.get("entry_type") == "income")
    expense = sum(Decimal(str(row.get("amount") or 0)) for row in rows if row.get("entry_type") == "expense")
    by_date: dict[str, dict[str, float]] = {}
    by_mode: dict[str, dict[str, float]] = {}
    by_category: dict[str, dict[str, float]] = {}

    for row in rows:
        entry_type = row.get("entry_type")
        amount = Decimal(str(row.get("amount") or 0))
        for bucket, key in (
            (by_date, row.get("entry_date") or "No Date"),
            (by_mode, "Bank" if row.get("payment_mode")=="Bank Transfer" else (row.get("payment_mode") or "Not Set")),
            (by_category, row.get("category") or "Uncategorised"),
        ):
            bucket.setdefault(key, {"income": Decimal(0), "expense": Decimal(0), "balance": Decimal(0)})
            if entry_type == "income":
                bucket[key]["income"] += amount
            elif entry_type == "expense":
                bucket[key]["expense"] += amount
            bucket[key]["balance"] = bucket[key]["income"] - bucket[key]["expense"]

    return {
        "income": income,
        "expense": expense,
        "balance": income - expense,
        "count": len(rows),
        "by_date": by_date,
        "by_mode": by_mode,
        "by_category": by_category,
    }


@router.post("/entries")
def create_cashbook_entry(payload: CashbookEntryPayload, user: dict = Depends(require_roles("admin", "cashier"))):
    from inventory_cash import transaction, insert_cash, audit
    import hashlib, json
    data=_normalize_payload(payload)
    fingerprint=hashlib.sha256(json.dumps({**data,'entry_time':payload.entry_time.strip()},sort_keys=True,default=str).encode()).hexdigest()
    with transaction() as (_,cursor):
        # The existing tenant controls lock serializes retries; persist the key in
        # the existing audit store so it survives restarts and successful edits.
        if payload.request_key:
            cursor.execute("SELECT record_id,after_data FROM operations_audit WHERE module='cashbook' AND action='request' AND actor=%s AND reason=%s ORDER BY id LIMIT 1",(user.get('username',''),payload.request_key))
            previous=cursor.fetchone()
            if previous:
                if json.loads(previous['after_data'])['fingerprint'] != fingerprint:
                    raise HTTPException(409,'Request key was already used with different entry data')
                cursor.execute("SELECT COALESCE(state,'posted') state FROM cashbook_documents WHERE entry_id=%s",(previous['record_id'],))
                return dict(status='success',id=previous['record_id'],state=cursor.fetchone()['state'],replayed=True)
        entry_id,state=insert_cash(cursor,data,user)
        if payload.request_key:
            audit(cursor,'cashbook',entry_id,'request',user,payload.request_key,after={'fingerprint':fingerprint})
        return dict(status='success',id=entry_id,state=state,message='Entry saved')


@router.get("/entries")
def list_cashbook_entries(
    from_date: str = "", to_date: str = "", entry_type: str = "ALL", q: str = "",
    payment_mode: str = "", category: str = "", state: str = "",
    page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200),
    export_all: bool = False,
    user: dict = Depends(require_roles("admin", "cashier")),
):
    # Normal reads are bounded, including legacy callers. Explicit export reads
    # use the same snapshot and filters without truncating the resulting report.
    # All totals are SQL aggregates, never page totals.
    for label, day in (("From date", from_date), ("To date", to_date)):
        if day:
            try: date.fromisoformat(day)
            except ValueError: raise HTTPException(400, f"{label} must be a valid date")
    if from_date and to_date and from_date > to_date:
        raise HTTPException(400, "From date cannot be after to date")
    if entry_type.upper() not in ('ALL','INCOME','EXPENSE'):
        raise HTTPException(400, 'Invalid entry type')
    conn = database.get_db_connection()
    if not conn: raise HTTPException(500, 'Database connection failed')
    try:
        ensure_cashbook_table(conn)
        from inventory_cash import ensure
        ensure(conn)
        c = conn.cursor(dictionary=True)
        # One consistent snapshot for counts, summaries, pages and running balances.
        c.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
        c.execute('START TRANSACTION WITH CONSISTENT SNAPSHOT')
        source = "cashbook_entries e LEFT JOIN cashbook_documents d ON d.entry_id=e.id"
        valid = "COALESCE(d.state,'posted') NOT IN ('pending','void')"
        period = "(%s='' OR e.entry_date>=%s) AND (%s='' OR e.entry_date<=%s)"
        dates = (from_date,from_date,to_date,to_date)
        c.execute(f"SELECT COALESCE(SUM(CASE WHEN entry_type='income' THEN amount ELSE -amount END),0) balance FROM {source} WHERE {valid} AND entry_date<%s", (from_date or '0001-01-01',))
        opening = Decimal(str(c.fetchone()['balance']))
        totals = "COALESCE(SUM(CASE WHEN entry_type='income' THEN amount ELSE 0 END),0) income, COALESCE(SUM(CASE WHEN entry_type='expense' THEN amount ELSE 0 END),0) expense, COUNT(*) count"
        c.execute(f"SELECT {totals} FROM {source} WHERE {valid} AND {period}",dates)
        summary = c.fetchone()
        summary['balance'] = summary['income']-summary['expense']
        summary.update(opening_balance=opening,closing_balance=opening+summary['balance'])
        for name,key in [('by_date','entry_date'),('by_mode',"CASE WHEN payment_mode='Bank Transfer' THEN 'Bank' ELSE payment_mode END"),('by_category',"COALESCE(NULLIF(category,''),'Uncategorised')")]:
            c.execute(f"SELECT {key} label, {totals} FROM {source} WHERE {valid} AND {period} GROUP BY {key}",dates)
            summary[name]={r['label']:dict(income=r['income'],expense=r['expense'],balance=r['income']-r['expense']) for r in c.fetchall()}
        c.execute(f"SELECT COUNT(*) count, COALESCE(SUM(amount),0) amount FROM {source} WHERE d.state='pending' AND {period}",dates)
        pending=c.fetchone();summary.update(pending_count=pending['count'],pending_amount=pending['amount'])
        c.execute(f"SELECT {totals} FROM {source} WHERE {valid} AND entry_date=%s",(date.today().isoformat(),))
        today=c.fetchone()
        summary.update(today_income=today['income'],today_expense=today['expense'],today_balance=today['income']-today['expense'],today_count=today['count'])
        c.execute(f"SELECT CASE WHEN payment_mode='Bank Transfer' THEN 'Bank' ELSE payment_mode END payment_mode, COALESCE(SUM(CASE WHEN entry_date<%s THEN CASE WHEN entry_type='income' THEN amount ELSE -amount END ELSE 0 END),0) opening_balance, COALESCE(SUM(CASE WHEN entry_type='income' THEN amount ELSE -amount END),0) closing_balance FROM {source} WHERE {valid} AND (%s='' OR entry_date<=%s) GROUP BY CASE WHEN payment_mode='Bank Transfer' THEN 'Bank' ELSE payment_mode END",(from_date or '0001-01-01',to_date,to_date))
        summary['account_balances']=c.fetchall()
        # Compute the window before register filters or LIMIT, including prior periods.
        projection="e.*, COALESCE(d.voucher_no,CONCAT('LEGACY-',e.id)) voucher_no, COALESCE(d.state,'posted') state, d.source_key,d.attachment_name"
        cutoff=f"FROM {source} WHERE (%s='' OR entry_date<=%s)"
        ledger=f"SELECT {projection}, SUM(CASE WHEN {valid} THEN CASE WHEN entry_type='income' THEN amount ELSE -amount END ELSE 0 END) OVER (ORDER BY entry_date,COALESCE(entry_time,''),e.id ROWS UNBOUNDED PRECEDING) running_balance {cutoff}"
        count_ledger=f"SELECT {projection} {cutoff}"
        where="(%s='' OR entry_date>=%s)";params=[to_date,to_date,from_date,from_date]
        for key,val in [('entry_type',entry_type.lower() if entry_type.upper()!='ALL' else ''),('payment_mode','Bank' if payment_mode=='Bank Transfer' else payment_mode),('category',category),('state',state)]:
            if val:
                keysql="CASE WHEN payment_mode='Bank Transfer' THEN 'Bank' ELSE payment_mode END" if key=='payment_mode' else key
                where+=f" AND {keysql}=%s";params.append(val)
        if q.strip():
            where+=' AND ('+' OR '.join(f"{key} LIKE %s" for key in ('category','paid_by','paid_to','received_by','reference_no','remarks','voucher_no'))+')'
            params.extend(['%'+q.strip()+'%']*7)
        filtered=f"FROM ({ledger}) ledger WHERE {where}"
        c.execute(f'SELECT COUNT(*) total FROM ({count_ledger}) ledger WHERE {where}',tuple(params))
        total=c.fetchone()['total']
        pages=max(1,(total+page_size-1)//page_size) if not export_all else 1
        page=min(page,pages)
        sql='SELECT * '+filtered+" ORDER BY entry_date DESC,COALESCE(entry_time,'') DESC,id DESC"
        if not export_all:
            sql+=' LIMIT %s OFFSET %s';params.extend([page_size,(page-1)*page_size])
        c.execute(sql,tuple(params));rows=c.fetchall()
        return dict(status='success',generated_at=datetime.now().isoformat(timespec='seconds'),entries=rows,summary=summary,pagination=dict(page=page,page_size=None if export_all else page_size,total=total,pages=pages))
    finally:
        conn.rollback()
        conn.close()


@router.get("/entries/{entry_id}")
def get_cashbook_entry(entry_id: int, user: dict = Depends(require_roles("admin", "cashier"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_cashbook_table(conn)
        from inventory_cash import ensure
        ensure(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT e.*,COALESCE(d.voucher_no,CONCAT('LEGACY-',e.id)) voucher_no,COALESCE(d.state,'posted') state,d.source_key,d.attachment_name FROM cashbook_entries e LEFT JOIN cashbook_documents d ON d.entry_id=e.id WHERE e.id=%s", (entry_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Cashbook entry not found")
        return {"status": "success", "entry": row}
    finally:
        conn.close()


@router.put("/entries/{entry_id}")
def update_cashbook_entry(entry_id: int, payload: CashbookEntryPayload, user: dict = Depends(require_roles("admin", "cashier"))):
    from inventory_cash import transaction, open_date, require_reason, audit
    require_reason(payload.reason)
    data=_normalize_payload(payload)
    with transaction() as (_,c):
        c.execute("SELECT e.*,COALESCE(d.state,'posted') state,d.source_key FROM cashbook_entries e LEFT JOIN cashbook_documents d ON d.entry_id=e.id WHERE e.id=%s FOR UPDATE",(entry_id,))
        old=c.fetchone()
        if not old: raise HTTPException(404,'Entry not found')
        if old['source_key']: raise HTTPException(409,'Manage linked entries through inventory')
        if old['state'] not in ('posted','pending'): raise HTTPException(409,'Reversed or void entries cannot be edited')
        open_date(c,old['entry_date']);open_date(c,data['entry_date'])
        fields=list(data)
        c.execute('UPDATE cashbook_entries SET '+','.join(k+'=%s' for k in fields)+' WHERE id=%s',tuple(data.values())+(entry_id,))
        c.execute('SELECT expense_limit FROM cashbook_controls WHERE id=1');limit=c.fetchone()['expense_limit']
        state='pending' if data['entry_type']=='expense' and data['amount']>=limit and user.get('role')!='admin' else 'posted'
        c.execute("INSERT INTO cashbook_documents (entry_id,voucher_no,state) VALUES (%s,%s,%s) ON DUPLICATE KEY UPDATE state=VALUES(state)",(entry_id,f'LEGACY-{entry_id:06d}',state))
        audit(c,'cashbook',entry_id,'update',user,payload.reason,before=old,after=data)
        return dict(status='success',message='Entry updated',state=state)


@router.delete('/entries/{entry_id}')
def delete_cashbook_entry(entry_id:int, reason:str=Query(''),user:dict=Depends(require_roles('admin','cashier'))):
    from inventory_cash import transaction, reverse_cash
    with transaction() as (_,c): return reverse_cash(c,entry_id,reason,user)

from inventory_cash import register_cashbook
register_cashbook(router)
