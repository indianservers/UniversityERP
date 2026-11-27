from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import database
from AuthRouter import require_roles


router = APIRouter(prefix="/api/inventory", tags=["Inventory"])
MONEY = Decimal("0.01")
QTY = Decimal("0.001")


class GoodsTypePayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field("", max_length=500)


class ItemPayload(BaseModel):
    item_name: str = Field(..., min_length=1, max_length=180)
    sku: str = Field("", max_length=80)
    goods_type_id: Optional[int] = None
    unit: str = Field("Nos", min_length=1, max_length=30)
    reorder_level: float = Field(0, ge=0, allow_inf_nan=False)
    description: str = Field("", max_length=500)
    cost_price: Decimal = Field(Decimal(0), ge=0, max_digits=14, decimal_places=2)
    sale_price: Decimal = Field(Decimal(0), ge=0, max_digits=14, decimal_places=2)
    barcode: str = Field("", max_length=100)
    location: str = Field("Main Store", min_length=1, max_length=120)
    variants: str = Field("", max_length=200)


class PurchaseLinePayload(BaseModel):
    item_id: int = Field(..., gt=0)
    quantity: float = Field(..., ge=0.001, allow_inf_nan=False)
    unit_cost: float = Field(..., ge=0, allow_inf_nan=False)
    tax_rate: float = Field(0, ge=0, le=100, allow_inf_nan=False)
    discount: float = Field(0, ge=0, allow_inf_nan=False)
    batch_no: str = Field("", max_length=100)
    expiry_date: str = Field("", max_length=20)


class PurchasePayload(BaseModel):
    purchase_date: str = Field(..., min_length=1, max_length=20)
    supplier_name: str = Field(..., min_length=1, max_length=180)
    supplier_phone: str = Field("", max_length=40)
    supplier_gstin: str = Field("", max_length=40)
    supplier_invoice_no: str = Field("", max_length=100)
    payment_mode: str = Field("Cash", max_length=50)
    payment_status: Literal["Paid", "Pending", "Part Paid"] = "Paid"
    amount_paid: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)
    request_key: str | None = Field(None, min_length=8, max_length=100)
    notes: str = Field("", max_length=1000)
    lines: list[PurchaseLinePayload] = Field(..., min_length=1)


class SaleLinePayload(BaseModel):
    item_id: int = Field(..., gt=0)
    quantity: float = Field(..., ge=0.001, allow_inf_nan=False)
    unit_price: float = Field(..., ge=0, allow_inf_nan=False)
    tax_rate: float = Field(0, ge=0, le=100, allow_inf_nan=False)
    discount: float = Field(0, ge=0, allow_inf_nan=False)


class SalePayload(BaseModel):
    sale_date: str = Field(..., min_length=1, max_length=20)
    customer_name: str = Field(..., min_length=1, max_length=180)
    customer_phone: str = Field("", max_length=40)
    customer_gstin: str = Field("", max_length=40)
    payment_mode: str = Field("Cash", max_length=50)
    payment_status: Literal["Paid", "Pending", "Part Paid"] = "Paid"
    amount_paid: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)
    request_key: str | None = Field(None, min_length=8, max_length=100)
    notes: str = Field("", max_length=1000)
    lines: list[SaleLinePayload] = Field(..., min_length=1)


def _decimal(value: Any, quantizer: Decimal = MONEY) -> Decimal:
    try:
        return Decimal(str(value or 0)).quantize(quantizer, rounding=ROUND_HALF_UP)
    except Exception:
        return Decimal("0").quantize(quantizer)


def _iso_date(value: str, field_name: str) -> str:
    normalized = str(value or "").strip()
    try:
        normalized = date.fromisoformat(normalized).isoformat()
    except ValueError:
        raise HTTPException(status_code=400, detail=f"{field_name} must be a valid date")
    return normalized


def _validate_date_range(from_date: str, to_date: str) -> tuple[str, str]:
    normalized_from = _iso_date(from_date, "From date") if from_date.strip() else ""
    normalized_to = _iso_date(to_date, "To date") if to_date.strip() else ""
    if normalized_from and normalized_to and normalized_from > normalized_to:
        raise HTTPException(status_code=400, detail="From date cannot be after to date")
    return normalized_from, normalized_to


def calculate_line(quantity: Any, unit_price: Any, tax_rate: Any, discount: Any) -> dict[str, Decimal]:
    qty = _decimal(quantity, QTY)
    price = _decimal(unit_price)
    tax_percent = _decimal(tax_rate)
    discount_amount = _decimal(discount)
    subtotal = (qty * price).quantize(MONEY, rounding=ROUND_HALF_UP)
    if discount_amount > subtotal:
        raise HTTPException(status_code=400, detail="Line discount cannot exceed the line amount")
    taxable = subtotal - discount_amount
    tax_amount = (taxable * tax_percent / Decimal("100")).quantize(MONEY, rounding=ROUND_HALF_UP)
    return {
        "quantity": qty,
        "unit_price": price,
        "subtotal": subtotal,
        "discount": discount_amount,
        "tax_rate": tax_percent,
        "tax_amount": tax_amount,
        "line_total": taxable + tax_amount,
    }


def ensure_inventory_tables(conn) -> None:
    if database.is_production_safe_mode():
        return
    cursor = conn.cursor()
    try:
        statements = [
            """
            CREATE TABLE IF NOT EXISTS inventory_goods_types (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(120) NOT NULL,
                description VARCHAR(500) DEFAULT NULL,
                active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_inventory_goods_type_name (name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS inventory_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                sku VARCHAR(80) DEFAULT NULL,
                item_name VARCHAR(180) NOT NULL,
                goods_type_id INT DEFAULT NULL,
                unit VARCHAR(30) NOT NULL DEFAULT 'Nos',
                reorder_level DECIMAL(14,3) NOT NULL DEFAULT 0,
                description VARCHAR(500) DEFAULT NULL,
                active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_inventory_item_sku (sku),
                KEY idx_inventory_item_name (item_name),
                KEY idx_inventory_item_type (goods_type_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS inventory_purchase_headers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                purchase_no VARCHAR(60) NOT NULL,
                purchase_date VARCHAR(20) NOT NULL,
                supplier_name VARCHAR(180) NOT NULL,
                supplier_phone VARCHAR(40) DEFAULT NULL,
                supplier_gstin VARCHAR(40) DEFAULT NULL,
                supplier_invoice_no VARCHAR(100) DEFAULT NULL,
                payment_mode VARCHAR(50) DEFAULT 'Cash',
                payment_status VARCHAR(30) DEFAULT 'Paid',
                subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
                tax_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                discount_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                grand_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                notes TEXT,
                created_by VARCHAR(120) DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_inventory_purchase_no (purchase_no),
                KEY idx_inventory_purchase_date (purchase_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS inventory_purchase_lines (
                id INT AUTO_INCREMENT PRIMARY KEY,
                purchase_id INT NOT NULL,
                item_id INT NOT NULL,
                quantity DECIMAL(14,3) NOT NULL,
                unit_cost DECIMAL(14,2) NOT NULL,
                tax_rate DECIMAL(7,2) NOT NULL DEFAULT 0,
                discount DECIMAL(14,2) NOT NULL DEFAULT 0,
                tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
                line_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                batch_no VARCHAR(100) DEFAULT NULL,
                expiry_date VARCHAR(20) DEFAULT NULL,
                KEY idx_inventory_purchase_line_header (purchase_id),
                KEY idx_inventory_purchase_line_item (item_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS inventory_sale_headers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                invoice_no VARCHAR(60) NOT NULL,
                sale_date VARCHAR(20) NOT NULL,
                customer_name VARCHAR(180) NOT NULL,
                customer_phone VARCHAR(40) DEFAULT NULL,
                customer_gstin VARCHAR(40) DEFAULT NULL,
                payment_mode VARCHAR(50) DEFAULT 'Cash',
                payment_status VARCHAR(30) DEFAULT 'Paid',
                subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
                tax_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                discount_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                grand_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                notes TEXT,
                created_by VARCHAR(120) DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_inventory_invoice_no (invoice_no),
                KEY idx_inventory_sale_date (sale_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS inventory_sale_lines (
                id INT AUTO_INCREMENT PRIMARY KEY,
                sale_id INT NOT NULL,
                item_id INT NOT NULL,
                quantity DECIMAL(14,3) NOT NULL,
                unit_price DECIMAL(14,2) NOT NULL,
                tax_rate DECIMAL(7,2) NOT NULL DEFAULT 0,
                discount DECIMAL(14,2) NOT NULL DEFAULT 0,
                tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
                line_total DECIMAL(14,2) NOT NULL DEFAULT 0,
                KEY idx_inventory_sale_line_header (sale_id),
                KEY idx_inventory_sale_line_item (item_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
        ]
        for statement in statements:
            cursor.execute(statement)
        conn.commit()
        from CashbookRouter import ensure_cashbook_table
        from inventory_cash import ensure
        ensure_cashbook_table(conn)
        ensure(conn)
    finally:
        cursor.close()


def _document_number(prefix: str, record_id: int, document_date: str) -> str:
    year = str(document_date or date.today().isoformat())[:4]
    return f"{prefix}-{year}-{record_id:06d}"


def _stock_rows(cursor, active_only: bool = True) -> list[dict[str, Any]]:
    sql = """
        SELECT i.id, i.sku, i.item_name, i.goods_type_id, gt.name AS goods_type,
               i.unit, i.reorder_level, i.description, i.active,
               i.cost_price, i.sale_price, i.barcode, i.location, i.variants,
               (SELECT GROUP_CONCAT(DISTINCT h.supplier_name SEPARATOR ' | ') FROM inventory_purchase_lines l JOIN inventory_purchase_headers h ON h.id=l.purchase_id WHERE l.item_id=i.id) supplier_names,
               COALESCE(p.purchased_quantity, 0) AS purchased_quantity,
               COALESCE(s.sold_quantity, 0) AS sold_quantity,
               COALESCE(p.purchased_quantity, 0) - COALESCE(s.sold_quantity, 0) + COALESCE(m.delta,0) AS available_quantity,
               COALESCE(p.purchase_value, 0) AS purchase_value,
               COALESCE(s.sale_value, 0) AS sale_value
        FROM inventory_items i
        LEFT JOIN inventory_goods_types gt ON gt.id = i.goods_type_id
        LEFT JOIN (SELECT item_id,SUM(quantity) delta FROM inventory_movements GROUP BY item_id) m ON m.item_id=i.id
        LEFT JOIN (
            SELECT item_id, SUM(quantity) AS purchased_quantity, SUM(line_total) AS purchase_value
            FROM inventory_purchase_lines l WHERE NOT EXISTS (SELECT 1 FROM inventory_document_state d WHERE d.kind='purchase' AND d.document_id=l.purchase_id AND d.state='cancelled')
            GROUP BY item_id
        ) p ON p.item_id = i.id
        LEFT JOIN (
            SELECT item_id, SUM(quantity) AS sold_quantity, SUM(line_total) AS sale_value
            FROM inventory_sale_lines l WHERE NOT EXISTS (SELECT 1 FROM inventory_document_state d WHERE d.kind='sale' AND d.document_id=l.sale_id AND d.state='cancelled')
            GROUP BY item_id
        ) s ON s.item_id = i.id
    """
    if active_only:
        sql += " WHERE i.active = 1"
    sql += " ORDER BY i.item_name, i.id"
    cursor.execute(sql)
    return cursor.fetchall() or []


def _load_document(cursor, kind: str, document_id: int) -> dict[str, Any]:
    is_purchase = kind == "purchase"
    header_table = "inventory_purchase_headers" if is_purchase else "inventory_sale_headers"
    line_table = "inventory_purchase_lines" if is_purchase else "inventory_sale_lines"
    price_column = "unit_cost" if is_purchase else "unit_price"
    foreign_column = "purchase_id" if is_purchase else "sale_id"
    cursor.execute(f"SELECT * FROM {header_table} WHERE id = %s", (document_id,))
    header = cursor.fetchone()
    if not header:
        raise HTTPException(status_code=404, detail=f"{kind.title()} record not found")
    cursor.execute(
        f"""
        SELECT l.*, i.item_name, i.sku, i.unit, gt.name AS goods_type,
               l.{price_column} AS unit_price
        FROM {line_table} l
        JOIN inventory_items i ON i.id = l.item_id
        LEFT JOIN inventory_goods_types gt ON gt.id = i.goods_type_id
        WHERE l.{foreign_column} = %s
        ORDER BY l.id
        """,
        (document_id,),
    )
    header["lines"] = cursor.fetchall() or []
    return header


def _list_documents(
    cursor,
    kind: str,
    from_date: str,
    to_date: str,
    q: str,
) -> list[dict[str, Any]]:
    is_purchase = kind == "purchase"
    table = "inventory_purchase_headers" if is_purchase else "inventory_sale_headers"
    date_column = "purchase_date" if is_purchase else "sale_date"
    party_column = "supplier_name" if is_purchase else "customer_name"
    number_column = "purchase_no" if is_purchase else "invoice_no"
    sql = f"SELECT h.*,COALESCE(ds.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END) amount_paid,h.grand_total-COALESCE(ds.amount_paid,CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END) outstanding FROM {table} h LEFT JOIN inventory_document_state ds ON ds.kind='{kind}' AND ds.document_id=h.id WHERE NOT EXISTS (SELECT 1 FROM inventory_document_state d WHERE d.kind='{kind}' AND d.document_id=h.id AND d.state='cancelled')"
    params: list[Any] = []
    if from_date.strip():
        sql += f" AND {date_column} >= %s"
        params.append(from_date.strip())
    if to_date.strip():
        sql += f" AND {date_column} <= %s"
        params.append(to_date.strip())
    if q.strip():
        like = f"%{q.strip()}%"
        sql += f" AND ({party_column} LIKE %s OR {number_column} LIKE %s OR notes LIKE %s)"
        params.extend([like, like, like])
    sql += f" ORDER BY {date_column} DESC, id DESC"
    cursor.execute(sql, tuple(params))
    return cursor.fetchall() or []


def _movement_rows(cursor, kind: str, to_date: str = "") -> list[dict[str, Any]]:
    is_purchase = kind == "purchase"
    header_table = "inventory_purchase_headers" if is_purchase else "inventory_sale_headers"
    line_table = "inventory_purchase_lines" if is_purchase else "inventory_sale_lines"
    foreign_column = "purchase_id" if is_purchase else "sale_id"
    date_column = "purchase_date" if is_purchase else "sale_date"
    price_column = "unit_cost" if is_purchase else "unit_price"
    sql = f"""
        SELECT l.item_id, h.{date_column} AS movement_date,
               SUM(l.quantity) AS quantity,
               SUM(l.quantity * l.{price_column}) AS base_value,
               SUM(l.discount) AS discount,
               SUM(l.tax_amount) AS tax_amount,
               SUM(l.line_total) AS total_value
        FROM {line_table} l
        JOIN {header_table} h ON h.id = l.{foreign_column}
        WHERE NOT EXISTS (SELECT 1 FROM inventory_document_state d WHERE d.kind='{kind}' AND d.document_id=h.id AND d.state='cancelled')
    """
    params: list[Any] = []
    if to_date.strip():
        sql += f" AND h.{date_column} <= %s"
        params.append(to_date.strip())
    sql += f" GROUP BY l.item_id, h.{date_column} ORDER BY h.{date_column}, l.item_id"
    cursor.execute(sql, tuple(params))
    return cursor.fetchall() or []


def _balance_report_rows(
    cursor,
    from_date: str,
    to_date: str,
    goods_type_id: int | None,
    item_id: int | None,
    q: str,
) -> list[dict[str, Any]]:
    purchases = _movement_rows(cursor, "purchase", to_date)
    sales = _movement_rows(cursor, "sale", to_date)
    cursor.execute("SELECT item_id,movement_date,quantity,unit_cost FROM inventory_movements WHERE (%s='' OR movement_date<=%s)",(to_date,to_date))
    adjustments = cursor.fetchall() or []
    for row in adjustments:
        qty = Decimal(str(row['quantity']))
        target = purchases if qty>0 else sales
        target.append(dict(item_id=row['item_id'],movement_date=row['movement_date'],quantity=abs(qty),base_value=abs(qty)*Decimal(str(row['unit_cost'])),discount=0,tax_amount=0,total_value=0, adjustment=True))
    movement_by_item: dict[int, dict[str, Decimal]] = {}

    def bucket(target_item_id: int) -> dict[str, Decimal]:
        return movement_by_item.setdefault(
            target_item_id,
            {
                "opening_purchase_qty": Decimal("0"),
                "opening_sale_qty": Decimal("0"),
                "period_purchase_qty": Decimal("0"),
                "period_sale_qty": Decimal("0"),
                "closing_purchase_qty": Decimal("0"),
                "closing_sale_qty": Decimal("0"),
                "closing_purchase_cost": Decimal("0"),
                "period_purchase_value": Decimal("0"),
                "period_sale_value": Decimal("0"),
                "financial_sale_qty": Decimal("0"),
            },
        )

    for kind, rows in (("purchase", purchases), ("sale", sales)):
        for row in rows:
            target = bucket(int(row["item_id"]))
            movement_date = str(row.get("movement_date") or "")
            qty = _decimal(row.get("quantity"), QTY)
            net_value = _decimal(row.get("base_value")) - _decimal(row.get("discount"))
            is_opening = bool(from_date.strip() and movement_date < from_date.strip())
            is_period = not from_date.strip() or movement_date >= from_date.strip()
            target[f"closing_{kind}_qty"] += qty
            if is_opening:
                target[f"opening_{kind}_qty"] += qty
            if is_period:
                target[f"period_{kind}_qty"] += qty
                target[f"period_{kind}_value"] += net_value if not row.get("adjustment") else Decimal(0)
            if kind=="sale" and is_period and not row.get("adjustment"):
                target["financial_sale_qty"] += qty
            if kind == "purchase":
                target["closing_purchase_cost"] += net_value

    needle = q.strip().lower()
    results: list[dict[str, Any]] = []
    for item in _stock_rows(cursor, active_only=False):
        if goods_type_id and int(item.get("goods_type_id") or 0) != goods_type_id:
            continue
        if item_id and int(item["id"]) != item_id:
            continue
        if needle and needle not in " ".join(
            str(item.get(field) or "").lower() for field in ("sku", "item_name", "goods_type")
        ):
            continue
        values = bucket(int(item["id"]))
        opening_qty = values["opening_purchase_qty"] - values["opening_sale_qty"]
        closing_qty = values["closing_purchase_qty"] - values["closing_sale_qty"]
        average_cost = (
            values["closing_purchase_cost"] / values["closing_purchase_qty"]
            if values["closing_purchase_qty"] > 0
            else Decimal("0")
        )
        stock_value = closing_qty * average_cost
        estimated_profit = values["period_sale_value"] - (values["financial_sale_qty"] * average_cost)
        results.append(
            {
                **item,
                "opening_quantity": float(opening_qty),
                "inward_quantity": float(values["period_purchase_qty"]),
                "outward_quantity": float(values["period_sale_qty"]),
                "closing_quantity": float(closing_qty),
                "average_cost": float(average_cost.quantize(MONEY, rounding=ROUND_HALF_UP)),
                "stock_value": float(stock_value.quantize(MONEY, rounding=ROUND_HALF_UP)),
                "period_purchase_value": float(values["period_purchase_value"].quantize(MONEY)),
                "period_sale_value": float(values["period_sale_value"].quantize(MONEY)),
                "estimated_profit": float(estimated_profit.quantize(MONEY, rounding=ROUND_HALF_UP)),
            }
        )
    return results


@router.get("/bootstrap")
def inventory_bootstrap(user: dict = Depends(require_roles("admin", "cashier"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_inventory_tables(conn)
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM inventory_goods_types WHERE active = 1 ORDER BY name")
        goods_types = cursor.fetchall() or []
        items = _stock_rows(cursor)
        return {"status": "success", "goods_types": goods_types, "items": items}
    finally:
        conn.close()


@router.post("/goods-types")
def create_goods_type(payload: GoodsTypePayload, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_inventory_tables(conn)
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO inventory_goods_types (name, description) VALUES (%s, %s)",
            (payload.name.strip(), payload.description.strip()),
        )
        conn.commit()
        return {"status": "success", "id": cursor.lastrowid, "message": "Goods type added"}
    except Exception as exc:
        conn.rollback()
        if "Duplicate" in str(exc):
            raise HTTPException(status_code=409, detail="Goods type already exists")
        raise
    finally:
        conn.close()


@router.post("/items")
def create_item(payload: ItemPayload, user: dict = Depends(require_roles("admin", "cashier"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        if not payload.item_name.strip():
            raise HTTPException(400,"Item name is required")
        ensure_inventory_tables(conn)
        cursor = conn.cursor()
        sku = payload.sku.strip() or None
        if payload.goods_type_id is not None:
            cursor.execute(
                "SELECT id FROM inventory_goods_types WHERE id = %s AND active = 1",
                (payload.goods_type_id,),
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=400, detail="Selected goods type is invalid")
        cursor.execute(
            """
            INSERT INTO inventory_items
                (sku, item_name, goods_type_id, unit, reorder_level, description)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                sku,
                payload.item_name.strip(),
                payload.goods_type_id,
                payload.unit.strip() or "Nos",
                _decimal(payload.reorder_level, QTY),
                payload.description.strip(),
            ),
        )
        item_id = cursor.lastrowid
        cursor.execute("UPDATE inventory_items SET cost_price=%s,sale_price=%s,barcode=%s,location=%s,variants=%s WHERE id=%s", (payload.cost_price,payload.sale_price,payload.barcode.strip(),payload.location.strip(),payload.variants.strip(),item_id))
        if not sku:
            cursor.execute("UPDATE inventory_items SET sku = %s WHERE id = %s", (f"ITEM-{item_id:05d}", item_id))
        conn.commit()
        return {"status": "success", "id": item_id, "message": "Inventory item added"}
    except Exception as exc:
        conn.rollback()
        if "Duplicate" in str(exc):
            raise HTTPException(status_code=409, detail="SKU already exists")
        raise
    finally:
        conn.close()


@router.post("/purchases")
def create_purchase(payload: PurchasePayload, user: dict = Depends(require_roles("admin", "cashier"))):
    from inventory_cash import transaction, post_document
    with transaction() as (_, cursor):
        return post_document(cursor, "purchase", payload, user)


@router.post("/sales")
def create_sale(payload: SalePayload, user: dict = Depends(require_roles("admin", "cashier"))):
    from inventory_cash import transaction, post_document
    with transaction() as (_, cursor):
        return post_document(cursor, "sale", payload, user)


@router.get("/purchases")
def list_purchases(
    from_date: str = Query(""),
    to_date: str = Query(""),
    q: str = Query(""),
    user: dict = Depends(require_roles("admin", "cashier")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        from_date, to_date = _validate_date_range(from_date, to_date)
        ensure_inventory_tables(conn)
        cursor = conn.cursor(dictionary=True)
        rows = _list_documents(cursor, "purchase", from_date, to_date, q)
        return {"status": "success", "purchases": rows}
    finally:
        conn.close()


@router.get("/purchases/{purchase_id}")
def get_purchase(purchase_id: int, user: dict = Depends(require_roles("admin", "cashier"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_inventory_tables(conn)
        return {"status": "success", "purchase": _load_document(conn.cursor(dictionary=True), "purchase", purchase_id)}
    finally:
        conn.close()


@router.get("/sales")
def list_sales(
    from_date: str = Query(""),
    to_date: str = Query(""),
    q: str = Query(""),
    user: dict = Depends(require_roles("admin", "cashier")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        from_date, to_date = _validate_date_range(from_date, to_date)
        ensure_inventory_tables(conn)
        cursor = conn.cursor(dictionary=True)
        rows = _list_documents(cursor, "sale", from_date, to_date, q)
        return {"status": "success", "sales": rows}
    finally:
        conn.close()


@router.get("/sales/{sale_id}")
def get_sale(sale_id: int, user: dict = Depends(require_roles("admin", "cashier"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        ensure_inventory_tables(conn)
        return {"status": "success", "sale": _load_document(conn.cursor(dictionary=True), "sale", sale_id)}
    finally:
        conn.close()


@router.get("/reports")
def inventory_reports(
    from_date: str = Query(""),
    to_date: str = Query(""),
    q: str = Query(""),
    goods_type_id: int | None = Query(None),
    item_id: int | None = Query(None),
    payment_status: str = Query(""),
    location: str = Query(""),
    user: dict = Depends(require_roles("admin", "cashier")),
):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        from_date, to_date = _validate_date_range(from_date, to_date)
        ensure_inventory_tables(conn)
        cursor = conn.cursor(dictionary=True)
        purchases = _list_documents(cursor, "purchase", from_date, to_date, q)
        sales = _list_documents(cursor, "sale", from_date, to_date, q)
        if payment_status.strip():
            status = payment_status.strip().lower()
            purchases = [row for row in purchases if str(row.get("payment_status") or "").lower() == status]
            sales = [row for row in sales if str(row.get("payment_status") or "").lower() == status]
        balance = _balance_report_rows(cursor, from_date, to_date, goods_type_id, item_id, "")
        if location and location != 'All locations':
            balance = [row for row in balance if row.get('location') == location]
        filtered_item_ids = {int(row["id"]) for row in balance}
        movement_breakdown = {}
        expiring_batches = []
        if filtered_item_ids:
            placeholders = ','.join(['%s'] * len(filtered_item_ids))
            selected_ids = tuple(sorted(filtered_item_ids))
            cursor.execute(f"SELECT kind,SUM(quantity) quantity FROM inventory_movements WHERE item_id IN ({placeholders}) AND (%s='' OR movement_date>=%s) AND (%s='' OR movement_date<=%s) GROUP BY kind", selected_ids + (from_date, from_date, to_date, to_date))
            movement_breakdown = {row['kind']: float(row['quantity']) for row in cursor.fetchall()}
            cursor.execute(f"SELECT l.id,l.batch_no,l.expiry_date,i.item_name FROM inventory_purchase_lines l JOIN inventory_items i ON i.id=l.item_id WHERE l.item_id IN ({placeholders}) AND l.expiry_date>=%s AND l.expiry_date<=DATE_ADD(%s, INTERVAL 30 DAY) AND NOT EXISTS (SELECT 1 FROM inventory_document_state d WHERE d.kind='purchase' AND d.document_id=l.purchase_id AND d.state='cancelled') ORDER BY l.expiry_date", selected_ids + (to_date or date.today().isoformat(), to_date or date.today().isoformat()))
            expiring_batches = cursor.fetchall()
        if goods_type_id or item_id or (location and location != 'All locations'):
            def filtered_documents(rows, kind):
                result = []
                for row in rows:
                    selected = [line for line in _load_document(cursor, kind, int(row['id']))['lines'] if int(line['item_id']) in filtered_item_ids]
                    if not selected:
                        continue
                    filtered_total = sum((_decimal(line['line_total']) for line in selected), Decimal(0))
                    full_total = _decimal(row['grand_total'])
                    allocated_paid = (_decimal(row['amount_paid']) * filtered_total / full_total).quantize(MONEY) if full_total else Decimal(0)
                    result.append({**row, 'grand_total': filtered_total, 'amount_paid': allocated_paid, 'outstanding': filtered_total-allocated_paid, 'tax_total': sum((_decimal(line['tax_amount']) for line in selected), Decimal(0)), 'discount_total': sum((_decimal(line['discount']) for line in selected), Decimal(0))})
                return result
            purchases = filtered_documents(purchases, 'purchase')
            sales = filtered_documents(sales, 'sale')
        purchase_total = sum(float(row.get("grand_total") or 0) for row in purchases)
        sale_total = sum(float(row.get("grand_total") or 0) for row in sales)
        purchase_tax = sum(float(row.get("tax_total") or 0) for row in purchases)
        sale_tax = sum(float(row.get("tax_total") or 0) for row in sales)
        purchase_discount = sum(float(row.get("discount_total") or 0) for row in purchases)
        sale_discount = sum(float(row.get("discount_total") or 0) for row in sales)
        stock_value = sum(float(row.get("stock_value") or 0) for row in balance)
        estimated_profit = sum(float(row.get("estimated_profit") or 0) for row in balance)
        pending_purchases = [
            row for row in purchases if str(row.get("payment_status") or "").lower() in {"pending", "part paid"}
        ]
        pending_sales = [
            row for row in sales if str(row.get("payment_status") or "").lower() in {"pending", "part paid"}
        ]
        recent_activity = sorted(
            [
                {
                    "kind": "Purchase",
                    "id": row["id"],
                    "number": row["purchase_no"],
                    "date": row["purchase_date"],
                    "party": row["supplier_name"],
                    "amount": row["grand_total"],
                    "payment_status": row["payment_status"],
                }
                for row in purchases
            ]
            + [
                {
                    "kind": "Sale",
                    "id": row["id"],
                    "number": row["invoice_no"],
                    "date": row["sale_date"],
                    "party": row["customer_name"],
                    "amount": row["grand_total"],
                    "payment_status": row["payment_status"],
                }
                for row in sales
            ],
            key=lambda row: (str(row["date"]), int(row["id"])),
            reverse=True,
        )[:12]
        return {
            "status": "success",
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "filters": {
                "from_date": from_date,
                "to_date": to_date,
                "q": q,
                "goods_type_id": goods_type_id,
                "item_id": item_id,
                "payment_status": payment_status,
            },
            "purchases": purchases,
            "sales": sales,
            "stock": balance,
            "balance": balance,
            "recent_activity": recent_activity,
            "movement_breakdown": movement_breakdown,
            "expiring_batches": expiring_batches,
            "summary": {
                "purchase_total": round(purchase_total, 2),
                "sale_total": round(sale_total, 2),
                "purchase_tax": round(purchase_tax, 2),
                "sale_tax": round(sale_tax, 2),
                "purchase_discount": round(purchase_discount, 2),
                "sale_discount": round(sale_discount, 2),
                "estimated_profit": round(estimated_profit, 2),
                "gross_margin": round(estimated_profit, 2),
                "purchase_count": len(purchases),
                "sale_count": len(sales),
                "purchase_units": round(sum(float(row.get("inward_quantity") or 0) for row in balance), 3),
                "sale_units": round(sum(float(row.get("outward_quantity") or 0) for row in balance), 3),
                "opening_units": round(sum(float(row.get("opening_quantity") or 0) for row in balance), 3),
                "closing_units": round(sum(float(row.get("closing_quantity") or 0) for row in balance), 3),
                "stock_value": round(stock_value, 2),
                "stock_items": sum(1 for row in balance if float(row.get("closing_quantity") or 0) > 0),
                "low_stock_items": sum(
                    1
                    for row in balance
                    if row.get('active') and float(row.get("closing_quantity") or 0) <= float(row.get("reorder_level") or 0)
                ),
                "pending_purchase_count": len(pending_purchases),
                "pending_purchase_value": round(sum(float(row.get("outstanding") or 0) for row in pending_purchases), 2),
                "pending_sale_count": len(pending_sales),
                "pending_sale_value": round(sum(float(row.get("outstanding") or 0) for row in pending_sales), 2),
            },
        }
    finally:
        conn.close()


@router.put("/items/{item_id}")
def update_item(item_id: int, payload: ItemPayload, user: dict = Depends(require_roles("admin", "cashier"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_inventory_tables(conn)
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM cashbook_controls WHERE id=1 FOR UPDATE")
        cursor.fetchone()
        cursor.execute("SELECT id FROM inventory_items WHERE id=%s AND active=1 FOR UPDATE", (item_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "Item not found")
        if not payload.item_name.strip():
            raise HTTPException(400, "Item name is required")
        if payload.goods_type_id is not None:
            cursor.execute("SELECT id FROM inventory_goods_types WHERE id=%s AND active=1", (payload.goods_type_id,))
            if not cursor.fetchone():
                raise HTTPException(400, "Invalid goods type")
        cursor.execute("UPDATE inventory_items SET item_name=%s, sku=%s, goods_type_id=%s, unit=%s, reorder_level=%s, description=%s WHERE id=%s", (payload.item_name.strip(), payload.sku.strip() or f"ITEM-{item_id:05d}", payload.goods_type_id, payload.unit.strip() or "Nos", _decimal(payload.reorder_level, QTY), payload.description.strip(), item_id))
        from inventory_cash import audit
        cursor.execute("UPDATE inventory_items SET cost_price=%s,sale_price=%s,barcode=%s,location=%s,variants=%s WHERE id=%s", (payload.cost_price,payload.sale_price,payload.barcode.strip(),payload.location.strip(),payload.variants.strip(),item_id))
        audit(cursor,'item',item_id,'update',user,after=payload.model_dump())
        conn.commit()
        return {"status": "success", "message": "Item updated"}
    except Exception as exc:
        conn.rollback()
        if "Duplicate" in str(exc):
            raise HTTPException(409, "SKU already exists")
        raise
    finally:
        conn.close()


@router.delete("/items/{item_id}")
def archive_item(item_id: int, user: dict = Depends(require_roles("admin"))):
    conn = database.get_db_connection()
    if not conn:
        raise HTTPException(500, "Database connection failed")
    try:
        ensure_inventory_tables(conn)
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM cashbook_controls WHERE id=1 FOR UPDATE")
        cursor.fetchone()
        cursor.execute("SELECT id FROM inventory_items WHERE id=%s AND active=1 FOR UPDATE", (item_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "Item not found")
        cursor.execute("SELECT COALESCE((SELECT SUM(quantity) FROM inventory_purchase_lines WHERE item_id=%s),0)-COALESCE((SELECT SUM(quantity) FROM inventory_sale_lines WHERE item_id=%s),0)", (item_id,item_id))
        cursor.fetchone()
        stock_cursor=conn.cursor(dictionary=True)
        remaining=next((row['available_quantity'] for row in _stock_rows(stock_cursor) if row['id']==item_id),0)
        stock_cursor.close()
        if remaining != 0:
            raise HTTPException(409, "Only items with zero remaining stock can be archived")
        cursor.execute("UPDATE inventory_items SET active=0 WHERE id=%s", (item_id,))
        from inventory_cash import audit
        audit(cursor,'item',item_id,'archive',user)
        conn.commit()
        return {"status": "success", "message": "Item archived; transaction history retained"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

from inventory_cash import register_inventory
register_inventory(router)
from InventoryWorkspace import register_workspace
register_workspace(router)
