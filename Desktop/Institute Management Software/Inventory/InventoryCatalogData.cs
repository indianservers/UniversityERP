using System.Data;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class InventoryCatalogData
{
    internal sealed record Category(int Id, string Name, string Description, int Items)
    {
        public override string ToString() => Name;
    }
    internal sealed record Item(int Id, string Name, string Sku, int? CategoryId, string Category, string Unit,
        decimal Available, decimal Reorder, decimal Cost, decimal Price, string Barcode, string Location,
        string Variants, string Description)
    {
        public string Status => Available <= 0 ? "Out of stock" : Available <= Reorder ? "Low stock" : "In stock";
    }
    internal sealed record Catalog(Category[] Categories, Item[] Items);
    internal sealed record Draft(string Name, string Sku, int CategoryId, string Unit, decimal Reorder, decimal Cost,
        decimal Price, string Barcode, string Location, string Variants, string Description);

    internal static Task<Catalog> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        await InventorySchema.EnsureAsync(db).ConfigureAwait(false);
        var categories = await LocalQuery.ReadAsync(db, """
            SELECT c.id,c.name,c.description,(SELECT COUNT(*) FROM inventory_items i
                WHERE i.active=1 AND i.goods_type_id=c.id) AS items
            FROM inventory_goods_types c WHERE c.active=1 ORDER BY c.name
            """).ConfigureAwait(false);
        var items = await LocalQuery.ReadAsync(db, InventoryMovementData.StockSql + " ORDER BY i.item_name,i.id").ConfigureAwait(false);
        return new Catalog(categories.Rows.Cast<DataRow>().Select(row => new Category(Convert.ToInt32(row["id"]),
            LocalQuery.Text(row, "name"), LocalQuery.Text(row, "description"), Convert.ToInt32(row["items"]))).ToArray(),
            items.Rows.Cast<DataRow>().Select(row => new Item(Convert.ToInt32(row["id"]), LocalQuery.Text(row, "item_name"),
                LocalQuery.Text(row, "sku"), row.IsNull("goods_type_id") ? null : Convert.ToInt32(row["goods_type_id"]),
                LocalQuery.Text(row, "category"), LocalQuery.Text(row, "unit"), LocalQuery.Amount(row, "available"),
                LocalQuery.Amount(row, "reorder_level"), LocalQuery.Amount(row, "cost_price"), LocalQuery.Amount(row, "sale_price"),
                LocalQuery.Text(row, "barcode"), LocalQuery.Text(row, "location"), LocalQuery.Text(row, "variants"),
                LocalQuery.Text(row, "description"))).ToArray());
    });

    internal static Task<int> AddCategoryAsync(string name, string description) => LocalQuery.RunAsync(async db =>
    {
        if (string.IsNullOrWhiteSpace(name)) throw new InvalidOperationException("Category name is required.");
        await InventorySchema.EnsureAsync(db).ConfigureAwait(false);
        using var command = LocalQuery.Command(db,
            "INSERT INTO inventory_goods_types (name,description) VALUES (@name,@description)",
            ("name", name.Trim()), ("description", description.Trim()));
        try { await command.ExecuteNonQueryAsync().ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("Goods type already exists.", error);
        }
        return checked((int)command.LastInsertedId);
    });

    internal static Task<int> SaveItemAsync(int? id, Draft draft) => LocalQuery.RunAsync(async db =>
    {
        if (string.IsNullOrWhiteSpace(draft.Name)) throw new InvalidOperationException("Item name is required.");
        await InventorySchema.EnsureAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        await LockCatalogAsync(db, tx).ConfigureAwait(false);
        using var category = Command(db, tx, "SELECT id FROM inventory_goods_types WHERE id=@id AND active=1", ("id", draft.CategoryId));
        if (await category.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("Select a valid category.");
        if (id.HasValue)
        {
            using var item = Command(db, tx, "SELECT id FROM inventory_items WHERE id=@id AND active=1 FOR UPDATE", ("id", id.Value));
            if (await item.ExecuteScalarAsync().ConfigureAwait(false) == null) throw new InvalidOperationException("Item not found.");
        }
        string sku = draft.Sku.Trim();
        if (id.HasValue && sku.Length == 0) sku = $"ITEM-{id.Value:00000}";
        string sql = id.HasValue ? """
            UPDATE inventory_items SET sku=@sku,item_name=@name,goods_type_id=@category,unit=@unit,reorder_level=@reorder,
                description=@description,cost_price=@cost,sale_price=@price,barcode=@barcode,location=@location,variants=@variants
            WHERE id=@id
            """ : """
            INSERT INTO inventory_items (sku,item_name,goods_type_id,unit,reorder_level,description,cost_price,sale_price,barcode,location,variants)
            VALUES (@sku,@name,@category,@unit,@reorder,@description,@cost,@price,@barcode,@location,@variants)
            """;
        using var save = Command(db, tx, sql, ("id", (object?)id ?? DBNull.Value), ("sku", sku.Length == 0 ? DBNull.Value : sku),
            ("name", draft.Name.Trim()), ("category", draft.CategoryId), ("unit", string.IsNullOrWhiteSpace(draft.Unit) ? "Nos" : draft.Unit.Trim()),
            ("reorder", draft.Reorder), ("description", draft.Description.Trim()), ("cost", draft.Cost),
            ("price", draft.Price), ("barcode", draft.Barcode.Trim()), ("location", draft.Location.Trim()), ("variants", draft.Variants.Trim()));
        try
        {
            await save.ExecuteNonQueryAsync().ConfigureAwait(false);
            int savedId = id ?? checked((int)save.LastInsertedId);
            if (sku.Length == 0)
            {
                using var assignSku = Command(db, tx, "UPDATE inventory_items SET sku=@sku WHERE id=@id",
                    ("sku", $"ITEM-{savedId:00000}"), ("id", savedId));
                await assignSku.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            if (id.HasValue)
                await AuditAsync(db, tx, savedId, "update", new JavaScriptSerializer().Serialize(new
                {
                    item_name = draft.Name, sku = draft.Sku, goods_type_id = draft.CategoryId, unit = draft.Unit,
                    reorder_level = draft.Reorder, description = draft.Description, cost_price = draft.Cost.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    sale_price = draft.Price.ToString(System.Globalization.CultureInfo.InvariantCulture), barcode = draft.Barcode,
                    location = draft.Location, variants = draft.Variants
                })).ConfigureAwait(false);
            tx.Commit();
            return savedId;
        }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("SKU already exists.", error);
        }
    });

    internal static Task<DataTable> HistoryAsync(int id) => LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
        SELECT CONVERT(h.purchase_date USING utf8mb4) COLLATE utf8mb4_unicode_ci AS Date,
            'purchase' AS Operation,l.quantity AS Quantity,
            CONVERT(h.purchase_no USING utf8mb4) COLLATE utf8mb4_unicode_ci AS Reference
        FROM inventory_purchase_lines l JOIN inventory_purchase_headers h ON h.id=l.purchase_id WHERE l.item_id=@id
        UNION ALL
        SELECT CONVERT(h.sale_date USING utf8mb4) COLLATE utf8mb4_unicode_ci,'sale',l.quantity,
            CONVERT(h.invoice_no USING utf8mb4) COLLATE utf8mb4_unicode_ci
        FROM inventory_sale_lines l JOIN inventory_sale_headers h ON h.id=l.sale_id WHERE l.item_id=@id
        UNION ALL
        SELECT CONVERT(movement_date USING utf8mb4) COLLATE utf8mb4_unicode_ci,kind,quantity,
            CONVERT(reason USING utf8mb4) COLLATE utf8mb4_unicode_ci
        FROM inventory_movements WHERE item_id=@id
        ORDER BY Date
        """, ("id", id)));

    internal static Task ArchiveAsync(int id) => LocalQuery.RunAsync(async db =>
    {
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        await LockCatalogAsync(db, tx).ConfigureAwait(false);
        using var stock = Command(db, tx, "SELECT available FROM (" + InventoryMovementData.StockSql + " AND i.id=@id) stock", ("id", id));
        object? available = await stock.ExecuteScalarAsync().ConfigureAwait(false);
        if (available == null) throw new InvalidOperationException("Item not found.");
        if (Convert.ToDecimal(available) != 0) throw new InvalidOperationException("Only items with zero remaining stock can be archived.");
        using var archive = Command(db, tx, "UPDATE inventory_items SET active=0 WHERE id=@id AND active=1", ("id", id));
        if (await archive.ExecuteNonQueryAsync().ConfigureAwait(false) != 1) throw new InvalidOperationException("Item not found.");
        await AuditAsync(db, tx, id, "archive", "null").ConfigureAwait(false);
        tx.Commit();
        return true;
    });

    private static async Task LockCatalogAsync(MySqlConnection db, MySqlTransaction tx)
    {
        using var command = Command(db, tx, "SELECT id FROM cashbook_controls WHERE id=1 FOR UPDATE");
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("Inventory accounting controls are unavailable.");
    }

    private static async Task AuditAsync(MySqlConnection db, MySqlTransaction tx, int id, string action, string payload)
    {
        using var command = Command(db, tx, """
            INSERT INTO operations_audit (module,record_id,action,reason,before_data,after_data,actor)
            VALUES ('item',@id,@action,'','null',@payload,@actor)
            """, ("id", id), ("action", action), ("payload", payload), ("actor", Environment.UserName));
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        return command;
    }
}

