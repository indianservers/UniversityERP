using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed class InventoryAudit : RadForm
{
    private const int PageSize = 6;
    private readonly RadTextBox search = new() { Width = 280, NullText = "Search records", AccessibleName = "Search records" };
    private readonly RadButton refresh = new() { Text = "Refresh" };
    private readonly RadButton export = new() { Text = "Export Excel", Enabled = false };
    private readonly RadButton previous = new() { Text = "Previous", Enabled = false };
    private readonly RadButton next = new() { Text = "Next", Enabled = false };
    private readonly RadLabel status = new() { Text = "Loading audit events…", Dock = DockStyle.Fill };
    private readonly RadLabel pageStatus = new() { Text = "Page 1 of 1" };
    private readonly RadGridView grid = new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AutoGenerateColumns = false,
        AllowAddNewRow = false, AllowDeleteRow = false, ShowGroupPanel = false,
        EnableSorting = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
    };

    private DataTable records = new();
    private int page;
    private bool loading;

    public InventoryAudit()
    {
        Text = "Inventory Audit";
        ClientSize = new Size(980, 520);
        MinimumSize = new Size(650, 320);
        foreach (var (field, caption) in new[]
        {
            ("created_at", "Date"), ("module", "Module"), ("action", "Action"),
            ("record_id", "Record"), ("actor", "Actor"), ("reason", "Reason")
        })
            grid.Columns.Add(new GridViewTextBoxColumn(field) { FieldName = field, HeaderText = caption });

        var toolbar = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true };
        toolbar.Controls.AddRange([search, refresh, export]);
        var paging = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true };
        paging.Controls.AddRange([previous, pageStatus, next]);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4, Padding = new Padding(12) };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(toolbar, 0, 0);
        layout.Controls.Add(grid, 0, 1);
        layout.Controls.Add(paging, 0, 2);
        layout.Controls.Add(status, 0, 3);
        Controls.Add(layout);

        Shown += async (_, _) => await RefreshAsync();
        refresh.Click += async (_, _) => await RefreshAsync();
        search.TextChanged += (_, _) => { page = 0; RenderPage(); };
        previous.Click += (_, _) => { page--; RenderPage(); };
        next.Click += (_, _) => { page++; RenderPage(); };
        export.Click += (_, _) => Export();
    }

    private async Task RefreshAsync()
    {
        if (loading) return;
        loading = true;
        refresh.Enabled = export.Enabled = false;
        status.Text = "Loading audit events…";
        try
        {
            var result = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "operations_audit", "id").ConfigureAwait(false))
                    return new DataTable();
                return await LocalQuery.ReadAsync(db, """
                    SELECT id, module, record_id, action, reason, before_data, after_data, actor, created_at
                    FROM operations_audit
                    WHERE module IN ('inventory','movement','item','draft','order','supplier')
                    ORDER BY id DESC LIMIT 300
                    """).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            records = result;
            RenderPage();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = $"Could not load inventory audit events. {error.Message}";
        }
        finally
        {
            loading = false;
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                export.Enabled = records.Rows.Count > 0;
            }
        }
    }

    private void RenderPage()
    {
        string query = search.Text;
        var matches = records.Rows.Cast<DataRow>().Where(row => row.ItemArray.Any(value =>
            Convert.ToString(value, CultureInfo.InvariantCulture)?.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0)).ToArray();
        int pages = Math.Max(1, (matches.Length + PageSize - 1) / PageSize);
        page = Math.Max(0, Math.Min(page, pages - 1));
        var visible = records.Clone();
        foreach (DataRow row in matches.Skip(page * PageSize).Take(PageSize))
            visible.ImportRow(row);
        grid.DataSource = visible;
        previous.Enabled = page > 0;
        next.Enabled = page + 1 < pages;
        pageStatus.Text = $"Page {page + 1} of {pages}";
        status.Text = matches.Length == 0 ? "No audit events found."
            : $"{page * PageSize + 1}–{page * PageSize + visible.Rows.Count} of {matches.Length} records";
    }

    private void Export()
    {
        using var dialog = new SaveFileDialog
        {
            Title = "Export inventory audit", Filter = "Excel workbook|*.xlsx", AddExtension = true,
            FileName = $"Inventory-audit-{DateTime.Today:yyyy-MM-dd}.xlsx"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var columns = records.Columns.Cast<DataColumn>().Select(column => (column.ColumnName, column.ColumnName)).ToArray();
            var rows = records.Rows.Cast<DataRow>().Select(row => columns.ToDictionary(column => column.Item1,
                column => row[column.Item1] is DateTime date ? (object)date.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)
                    : row[column.Item1])).ToArray();
            FeeReportExport.Excel(dialog.FileName, new FeeReportExport.Worksheet("Audit", columns, rows));
            status.Text = $"Exported {rows.Length} audit events.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            status.Text = $"Could not export inventory audit events. {error.Message}";
        }
    }
}
