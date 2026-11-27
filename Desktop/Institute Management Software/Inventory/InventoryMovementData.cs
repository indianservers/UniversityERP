using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class InventoryMovementData
{
    internal sealed record Item(int Id, string Name, string Unit, decimal Available)
    {
        public override string ToString() => $"{Name} · {Available:0.###} {Unit}";
    }

    internal sealed record Movement(int Id, int ItemId, string ItemName, string Date, string Kind, decimal Quantity,
        string Recipient, string Reason)
    {
        public override string ToString() => $"#{Id} · {ItemName} · {Recipient} · {-Quantity:0.###}";
    }

    internal sealed record Register(Item[] Items, Movement[] Movements);
    internal sealed record Draft(int ItemId, DateTime Date, string Kind, decimal Quantity, decimal UnitCost,
        string Recipient, string Reason, int? ParentId);

    internal const string StockSql = """
        SELECT i.*,c.name AS category,
          COALESCE((SELECT SUM(l.quantity) FROM inventory_purchase_lines l
            WHERE l.item_id=i.id AND NOT EXISTS (SELECT 1 FROM inventory_document_state d
              WHERE d.kind='purchase' AND d.document_id=l.purchase_id AND d.state='cancelled')),0)
          - COALESCE((SELECT SUM(l.quantity) FROM inventory_sale_lines l
            WHERE l.item_id=i.id AND NOT EXISTS (SELECT 1 FROM inventory_document_state d
              WHERE d.kind='sale' AND d.document_id=l.sale_id AND d.state='cancelled')),0)
          + COALESCE((SELECT SUM(m.quantity) FROM inventory_movements m WHERE m.item_id=i.id),0) AS available
        FROM inventory_items i LEFT JOIN inventory_goods_types c ON c.id=i.goods_type_id WHERE i.active=1
        """;

    internal static Task<Register> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "inventory_movements", "id").ConfigureAwait(false))
            return new Register([], []);
        var items = await LocalQuery.ReadAsync(db, StockSql + " ORDER BY i.item_name,i.id").ConfigureAwait(false);
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT m.id,m.item_id,i.item_name,m.movement_date,m.kind,m.quantity,m.recipient,m.reason
            FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id
            ORDER BY m.id DESC LIMIT 300
            """).ConfigureAwait(false);
        return new Register(items.Rows.Cast<DataRow>().Select(row => new Item(Convert.ToInt32(row["id"]),
            LocalQuery.Text(row, "item_name"), LocalQuery.Text(row, "unit"), LocalQuery.Amount(row, "available"))).ToArray(),
            rows.Rows.Cast<DataRow>().Select(row => new Movement(Convert.ToInt32(row["id"]), Convert.ToInt32(row["item_id"]),
                LocalQuery.Text(row, "item_name"), LocalQuery.Text(row, "movement_date"), LocalQuery.Text(row, "kind"),
                LocalQuery.Amount(row, "quantity"), LocalQuery.Text(row, "recipient"), LocalQuery.Text(row, "reason"))).ToArray());
    });

    internal static Task<int> SaveAsync(Draft draft) => LocalQuery.RunAsync(async db =>
    {
        if (string.IsNullOrWhiteSpace(draft.Reason)) throw new InvalidOperationException("A reason is required.");
        if (draft.Kind == "issue" && string.IsNullOrWhiteSpace(draft.Recipient))
            throw new InvalidOperationException("Student, staff or department is required.");
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        using var controls = Command(db, tx, "SELECT COALESCE(closed_through,'') FROM cashbook_controls WHERE id=1 FOR UPDATE");
        var closed = await controls.ExecuteScalarAsync().ConfigureAwait(false) as string
            ?? throw new InvalidOperationException("Inventory accounting controls are unavailable.");
        string day = draft.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (string.CompareOrdinal(day, closed) <= 0)
            throw new InvalidOperationException("This accounting period is closed.");
        using var item = Command(db, tx, StockSql + " AND i.id=@item", ("item", draft.ItemId));
        decimal available;
        using (var reader = await item.ExecuteReaderAsync().ConfigureAwait(false))
        {
            if (!await reader.ReadAsync().ConfigureAwait(false)) throw new InvalidOperationException("Item not found.");
            available = Convert.ToDecimal(reader["available"]);
        }

        decimal quantity = draft.Quantity;
        decimal cost = draft.UnitCost;
        switch (draft.Kind)
        {
            case "count":
                if (quantity < 0) throw new InvalidOperationException("Count cannot be negative.");
                quantity -= available;
                break;
            case "issue":
            case "damage":
            case "loss":
                if (quantity <= 0) throw new InvalidOperationException("Quantity must be positive.");
                quantity = -quantity;
                break;
            case "adjustment":
                break;
            case "opening":
                if (quantity <= 0) throw new InvalidOperationException("Quantity must be positive.");
                using (var opening = Command(db, tx, "SELECT id FROM inventory_movements WHERE item_id=@item AND kind='opening' LIMIT 1",
                    ("item", draft.ItemId)))
                    if (await opening.ExecuteScalarAsync().ConfigureAwait(false) != null)
                        throw new InvalidOperationException("Opening stock already recorded.");
                break;
            case "return":
                if (quantity <= 0) throw new InvalidOperationException("Quantity must be positive.");
                cost = await ValidateReturnAsync(db, tx, draft, day).ConfigureAwait(false);
                break;
            default:
                throw new InvalidOperationException("Select a valid stock operation.");
        }

        if (quantity == 0) throw new InvalidOperationException("No stock change to save.");
        if (available + quantity < 0) throw new InvalidOperationException("Insufficient stock.");
        if (quantity < 0)
            cost = await OutgoingCostAsync(db, tx, draft.ItemId, day).ConfigureAwait(false);
        string actor = Environment.UserName;
        using var insert = Command(db, tx, """
            INSERT INTO inventory_movements (item_id,movement_date,kind,quantity,unit_cost,recipient,reason,parent_id,created_by)
            VALUES (@item,@day,@kind,@quantity,@cost,@recipient,@reason,@parent,@actor)
            """, ("item", draft.ItemId), ("day", day), ("kind", draft.Kind), ("quantity", quantity), ("cost", cost),
            ("recipient", draft.Recipient), ("reason", draft.Reason), ("parent", (object?)draft.ParentId ?? DBNull.Value), ("actor", actor));
        await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        int id = checked((int)insert.LastInsertedId);
        string payload = new JavaScriptSerializer().Serialize(new
        {
            item_id = draft.ItemId, movement_date = day, kind = draft.Kind,
            quantity = draft.Quantity.ToString(CultureInfo.InvariantCulture), unit_cost = draft.UnitCost.ToString(CultureInfo.InvariantCulture),
            recipient = draft.Recipient, reason = draft.Reason, parent_id = draft.ParentId
        });
        using var audit = Command(db, tx, """
            INSERT INTO operations_audit (module,record_id,action,reason,before_data,after_data,actor)
            VALUES ('movement',@id,@kind,@reason,'null',@payload,@actor)
            """, ("id", id), ("kind", draft.Kind), ("reason", draft.Reason), ("payload", payload), ("actor", actor));
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return id;
    });

    private static async Task<decimal> ValidateReturnAsync(MySqlConnection db, MySqlTransaction tx, Draft draft, string day)
    {
        using var command = Command(db, tx, """
            SELECT i.movement_date,i.unit_cost,-i.quantity-COALESCE((SELECT SUM(r.quantity) FROM inventory_movements r
                WHERE r.kind='return' AND r.parent_id=i.id),0) AS remaining
            FROM inventory_movements i WHERE i.id=@parent AND i.kind='issue' AND i.item_id=@item
            """, ("parent", (object?)draft.ParentId ?? DBNull.Value), ("item", draft.ItemId));
        using var row = await command.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await row.ReadAsync().ConfigureAwait(false)) throw new InvalidOperationException("Select the original issue.");
        if (string.CompareOrdinal(day, Convert.ToString(row["movement_date"])) < 0)
            throw new InvalidOperationException("Return cannot precede its original issue.");
        if (draft.Quantity > Convert.ToDecimal(row["remaining"]))
            throw new InvalidOperationException("Return exceeds unreturned issue quantity.");
        return Convert.ToDecimal(row["unit_cost"]);
    }

    private static async Task<decimal> OutgoingCostAsync(MySqlConnection db, MySqlTransaction tx, int itemId, string day)
    {
        using var command = Command(db, tx, """
            SELECT COALESCE(ROUND(SUM(cost)/NULLIF(SUM(quantity),0),2),0)
            FROM (
                SELECT SUM(l.quantity) AS quantity, ROUND(SUM(l.quantity*l.unit_cost),2)-ROUND(SUM(l.discount),2) AS cost
                FROM inventory_purchase_lines l JOIN inventory_purchase_headers h ON h.id=l.purchase_id
                WHERE l.item_id=@item AND h.purchase_date<=@day AND NOT EXISTS (
                    SELECT 1 FROM inventory_document_state d WHERE d.kind='purchase' AND d.document_id=h.id AND d.state='cancelled')
                GROUP BY h.purchase_date
                UNION ALL
                SELECT quantity,ROUND(quantity*unit_cost,2) FROM inventory_movements
                WHERE item_id=@item AND movement_date<=@day AND quantity>0
            ) inbound
            """, ("item", itemId), ("day", day));
        return Convert.ToDecimal(await command.ExecuteScalarAsync().ConfigureAwait(false));
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        return command;
    }
}
