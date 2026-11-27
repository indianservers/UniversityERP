using System.Data;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed class InventorySuppliers : RadForm
{
    private readonly RadTextBox search = new() { Width = 225, NullText = "Search suppliers", AccessibleName = "Search suppliers" };
    private readonly RadButton refresh = new() { Text = "Refresh" };
    private readonly RadButton add = new() { Text = "Add supplier", Width = 125 };
    private readonly RadButton edit = new() { Text = "Edit" };
    private readonly RadButton delete = new() { Text = "Delete" };
    private readonly RadButton previous = new() { Text = "Previous" };
    private readonly RadButton next = new() { Text = "Next" };
    private readonly RadGridView grid = InventoryPostingRegister.NewGrid();
    private readonly Label status = new() { Dock = DockStyle.Bottom, Height = 25 };
    private readonly RadLabel pageStatus = new() { Text = "Page 1 of 1" };
    private DataTable snapshot = new();
    private bool busy;
    private int page;

    public InventorySuppliers()
    {
        Text = "Inventory Suppliers";
        ClientSize = new Size(940, 490);
        var header = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8) };
        header.Controls.AddRange([search, refresh, add, edit, delete]);
        var footer = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true };
        footer.Controls.AddRange([previous, pageStatus, next]);
        grid.EnableSorting = false;
        grid.AutoGenerateColumns = false;
        foreach (string column in new[] { "Supplier", "Phone", "GSTIN", "Outstanding" })
            grid.Columns.Add(new GridViewTextBoxColumn(column) { HeaderText = column, FieldName = column });
        Controls.Add(grid);
        Controls.Add(status);
        Controls.Add(footer);
        Controls.Add(header);
        Shown += async (_, _) => await RefreshAsync();
        refresh.Click += async (_, _) => await RefreshAsync();
        search.TextChanged += (_, _) => { page = 0; Render(); };
        previous.Click += (_, _) => { page--; Render(); };
        next.Click += (_, _) => { page++; Render(); };
        add.Click += async (_, _) => await EditAsync(null);
        edit.Click += async (_, _) => await EditAsync(grid.CurrentRow?.DataBoundItem as DataRowView);
        delete.Click += async (_, _) => await DeleteAsync();
        grid.CurrentRowChanged += (_, _) => UpdateActions();
        SetBusy(true);
    }

    private async Task RefreshAsync(string? message = null)
    {
        SetBusy(true);
        try
        {
            snapshot = await InventorySupplierData.LoadAsync();
            if (IsDisposed) return;
            Render();
            if (message != null) status.Text = message;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { if (!IsDisposed) status.Text = error.Message; }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private async Task EditAsync(DataRowView? row)
    {
        using var dialog = InventoryCatalogEditor.Supplier(row);
        if (dialog.ShowDialog(this) == DialogResult.OK)
            await RefreshAsync(row == null ? "Supplier added." : "Supplier updated.");
    }

    private async Task DeleteAsync()
    {
        if (grid.CurrentRow?.DataBoundItem is not DataRowView row) return;
        if (MessageBox.Show(this, $"Delete supplier {row["Supplier"]}?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        SetBusy(true);
        try
        {
            await InventorySupplierData.DeleteAsync(Convert.ToInt32(row["Id"]));
            if (!IsDisposed) await RefreshAsync("Supplier deleted.");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { if (!IsDisposed) status.Text = error.Message; }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private void SetBusy(bool value)
    {
        busy = value;
        refresh.Enabled = add.Enabled = !busy;
        UpdateActions();
    }

    private void UpdateActions() => edit.Enabled = delete.Enabled = !busy && grid.CurrentRow?.DataBoundItem is DataRowView;

    private void Render()
    {
        const int pageSize = 6;
        var rows = snapshot.Rows.Cast<DataRow>().Where(row => $"{row["Id"]} {row["Supplier"]} {row["Phone"]} {row["GSTIN"]}"
            .IndexOf(search.Text, StringComparison.OrdinalIgnoreCase) >= 0).ToArray();
        int pages = Math.Max(1, (rows.Length + pageSize - 1) / pageSize);
        page = Math.Max(0, Math.Min(page, pages - 1));
        var data = snapshot.Clone();
        foreach (DataRow row in rows.Skip(page * pageSize).Take(pageSize)) data.ImportRow(row);
        grid.DataSource = data;
        previous.Enabled = page > 0;
        next.Enabled = page + 1 < pages;
        pageStatus.Text = $"Page {page + 1} of {pages}";
        status.Text = rows.Length == 0 ? "No matching suppliers." : $"{rows.Length} suppliers";
        UpdateActions();
    }
}

internal static class InventorySupplierData
{
    internal static Task<DataTable> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        await InventorySchema.EnsureAsync(db).ConfigureAwait(false);
        return await LocalQuery.ReadAsync(db, """
            SELECT p.id AS Id,p.name AS Supplier,p.phone AS Phone,p.gstin AS GSTIN,
                COALESCE((SELECT SUM(h.grand_total-COALESCE(s.amount_paid,
                   CASE WHEN h.payment_status='Paid' THEN h.grand_total ELSE 0 END))
                   FROM inventory_purchase_headers h
                   LEFT JOIN inventory_document_state s ON s.kind='purchase' AND s.document_id=h.id
                   WHERE BINARY CONVERT(h.supplier_name USING utf8mb4)=BINARY CONVERT(p.name USING utf8mb4)
                   AND COALESCE(s.state,'posted')='posted'),0) AS Outstanding
            FROM inventory_parties p ORDER BY p.name
            """).ConfigureAwait(false);
    });

    internal static Task SaveAsync(int? id, string name, string phone, string gstin) => WriteAsync(id, name, phone, gstin, false);
    internal static Task DeleteAsync(int id) => WriteAsync(id, "", "", "", true);

    private static Task WriteAsync(int? id, string name, string phone, string gstin, bool delete) => LocalQuery.RunAsync(async db =>
    {
        if (!delete && string.IsNullOrWhiteSpace(name)) throw new InvalidOperationException("Supplier name is required.");
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        using var controls = LocalQuery.Command(db, "SELECT id FROM cashbook_controls WHERE id=1 FOR UPDATE");
        controls.Transaction = tx;
        if (await controls.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("Inventory accounting controls are unavailable.");
        if (id.HasValue)
        {
            using var existing = LocalQuery.Command(db, "SELECT id FROM inventory_parties WHERE id=@id FOR UPDATE", ("id", id.Value));
            existing.Transaction = tx;
            if (await existing.ExecuteScalarAsync().ConfigureAwait(false) == null) throw new InvalidOperationException("Supplier not found.");
        }
        string sql = delete ? "DELETE FROM inventory_parties WHERE id=@id"
            : id.HasValue ? "UPDATE inventory_parties SET name=@name,phone=@phone,gstin=@gstin WHERE id=@id"
            : "INSERT INTO inventory_parties (name,phone,gstin) VALUES (@name,@phone,@gstin)";
        using var save = LocalQuery.Command(db, sql, ("id", (object?)id ?? DBNull.Value), ("name", name.Trim()),
            ("phone", phone.Trim()), ("gstin", gstin.Trim()));
        save.Transaction = tx;
        try { await save.ExecuteNonQueryAsync().ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number == 1062)
        {
            throw new InvalidOperationException("Supplier already exists.", error);
        }
        string action = delete ? "delete" : id.HasValue ? "update" : "create";
        string payload = delete ? "null" : new JavaScriptSerializer().Serialize(new { name, phone, gstin });
        using var audit = LocalQuery.Command(db, """
            INSERT INTO operations_audit (module,record_id,action,reason,before_data,after_data,actor)
            VALUES ('supplier',@id,@action,'','null',@payload,@actor)
            """, ("id", id.HasValue ? id.Value : save.LastInsertedId), ("action", action),
            ("payload", payload), ("actor", Environment.UserName));
        audit.Transaction = tx;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return true;
    });
}
