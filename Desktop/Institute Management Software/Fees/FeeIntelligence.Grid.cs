using System.Data;
using System.Security.Cryptography;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligence
{
    private const string AllTransactions = "All transactions";
    private const string ExceptionsOnly = "Exceptions only";
    private const string RefundsOnly = "Refunds";
    private const string FeeBalances = "Fee balances";
    private static readonly string[] AuditViewNames = [AllTransactions, ExceptionsOnly, RefundsOnly, FeeBalances];
    private string? auditGridStructure;
    private string? auditGridView;
    private bool bindingAuditGrid;

    private static string? AuditGridPath(string structure, string view)
    {
        string? scope = WorkspacePreferences.CurrentScope();
        if (scope == null) return null;
        string format = structure == "All in one row" ? "student" : "account";
        string suffix = view switch
        {
            ExceptionsOnly => "-exceptions", RefundsOnly => "-refunds", FeeBalances => "-balances", _ => ""
        };
        return Path.Combine(Path.GetDirectoryName(scope)!, "FeeIntelligence",
            $"{Path.GetFileNameWithoutExtension(scope)}.grid-{format}{suffix}.dat");
    }

    private void SaveAuditGrid()
    {
        if (auditGridStructure == null || auditGridView == null || bindingAuditGrid || !reports.ContainsKey(auditGrid)) return;
        try
        {
            string? path = AuditGridPath(auditGridStructure, auditGridView);
            if (path == null) return;
            using var layout = new MemoryStream();
            auditGrid.SaveLayout(layout);
            byte[] protectedLayout = ProtectedData.Protect(layout.ToArray(), null, DataProtectionScope.CurrentUser);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            string temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllBytes(temporary, protectedLayout);
                if (File.Exists(path)) File.Replace(temporary, path, null);
                else File.Move(temporary, path);
            }
            finally { File.Delete(temporary); }
        }
        catch (Exception error) when (GridPreferenceError(error))
        {
            status.Text = "Unable to save these local grid preferences.";
        }
    }

    private void RebindAuditGrid(DataTable data, string view, string reportStructure)
    {
        bool sameLayout = auditGridStructure == reportStructure && auditGridView == view
            && auditGrid.Columns.Count == data.Columns.Count
            && auditGrid.Columns.All(column => data.Columns.Contains(column.FieldName));
        SaveAuditGrid();
        bindingAuditGrid = true;
        auditGrid.BeginUpdate();
        try
        {
            if (sameLayout)
            {
                reports[auditGrid] = data;
                auditGrid.DataSource = data;
                return;
            }
            BindDefaultAuditGrid(data);
            auditGridStructure = reportStructure;
            auditGridView = view;
            string? path = AuditGridPath(reportStructure, view);
            if (path == null || !File.Exists(path)) return;
            var layout = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
            using var source = new MemoryStream(layout, false);
            auditGrid.LoadLayout(source);
            if (auditGrid.Columns.Count != data.Columns.Count ||
                auditGrid.Columns.Any(column => !data.Columns.Contains(column.FieldName)))
                BindDefaultAuditGrid(data);
        }
        catch (Exception error) when (GridPreferenceError(error))
        {
            BindDefaultAuditGrid(data);
        }
        finally
        {
            ApplyAuditPageSize();
            auditGrid.EndUpdate();
            bindingAuditGrid = false;
            UpdateAuditGridSummary();
        }
    }

    private void BindDefaultAuditGrid(DataTable data)
    {
        auditGrid.DataSource = null;
        auditGrid.FilterDescriptors.Clear();
        auditGrid.SortDescriptors.Clear();
        auditGrid.Columns.Clear();
        Bind(auditGrid, data);
    }

    private void DashboardClosing(object? sender, FormClosingEventArgs e)
    {
        if (loading) { e.Cancel = true; return; }
        SaveAuditGrid();
    }

    private void AuditFilterChanged(object? sender, EventArgs e)
    {
        if (bindingAuditGrid) return;
        UpdateAuditGridSummary();
        UpdateActions();
    }

    private void UpdateAuditGridSummary()
    {
        if (auditGridSummary == null) return;
        var rows = FilteredAuditRows()
            .Select(row => row.DataBoundItem).OfType<DataRowView>().ToArray();
        string amount = AuditGridAmount(rows);
        int selected = SelectedAuditRows().Count();
        auditGridSummary.Text = $"{rows.Length:N0} matching rows  •  {selected:N0} selected{amount}";
        UpdateAuditSelectionActions(!loading && visible != null, selected);
    }

    private IEnumerable<GridViewDataRowInfo> FilteredAuditRows()
    {
        var view = auditGrid.MasterTemplate.DataView;
        return auditGrid.Rows.OfType<GridViewDataRowInfo>().Where(view.PassesFilter);
    }

    private IEnumerable<GridViewDataRowInfo> SelectedAuditRows()
    {
        var view = auditGrid.MasterTemplate.DataView;
        return auditGrid.SelectedRows.OfType<GridViewDataRowInfo>().Where(view.PassesFilter)
            .OrderBy(row => row, view.Comparer);
    }

    private void AuditPageSizeChanged(object? sender, EventArgs e)
    {
        if (!bindingAuditGrid) ApplyAuditPageSize();
    }

    private void ApplyAuditPageSize()
    {
        auditGrid.MasterTemplate.EnablePaging = true;
        auditGrid.PageSize = int.TryParse(Choice(auditPageSize), out int size) ? size : 25;
        auditGrid.MasterTemplate.MoveToFirstPage();
    }

    private void UpdateAuditSelectionActions(bool ready, int? selected = null)
    {
        bool available = ready && (selected ?? SelectedAuditRows().Count()) > 0;
        inspectTransaction.Enabled = exportAuditSelection.Enabled = available;
    }

    private void AuditSelectionChanged(object? sender, EventArgs e)
    {
        if (!bindingAuditGrid && auditGridSummary != null) UpdateAuditGridSummary();
    }

    private void AuditGridKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter || auditGrid.IsInEditMode || auditGrid.CurrentRow is not GridViewDataRowInfo row) return;
        e.SuppressKeyPress = true;
        InspectTransaction(row);
    }

    private void AuditColumnsClick(object? sender, EventArgs e)
    {
        var columns = auditGrid.Columns.ToArray();
        if (columns.Length == 0) return;
        using var dialog = new RadForm
        {
            Text = "Audit grid columns", ClientSize = new Size(300, 370), StartPosition = FormStartPosition.CenterParent,
            ShowInTaskbar = false, MaximizeBox = false, MinimizeBox = false
        };
        var checklist = new CheckedListBox { Dock = DockStyle.Fill, CheckOnClick = true };
        foreach (var column in columns) checklist.Items.Add(column.HeaderText, column.IsVisible);
        var applyColumns = new RadButton { Text = "Apply", DialogResult = DialogResult.OK, Dock = DockStyle.Bottom };
        applyColumns.Click += (_, _) => dialog.DialogResult = DialogResult.OK;
        dialog.AcceptButton = applyColumns;
        dialog.Controls.Add(checklist);
        dialog.Controls.Add(applyColumns);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        if (checklist.CheckedItems.Count == 0)
        {
            status.Text = "Keep at least one transaction column visible.";
            return;
        }
        for (int index = 0; index < columns.Length; index++) columns[index].IsVisible = checklist.GetItemChecked(index);
        SaveAuditGrid();
    }

    private void ResetAuditGridClick(object? sender, EventArgs e)
    {
        if (!reports.TryGetValue(auditGrid, out var data)) return;
        bindingAuditGrid = true;
        auditGrid.BeginUpdate();
        try { BindDefaultAuditGrid(data); }
        finally
        {
            auditGrid.EndUpdate();
            bindingAuditGrid = false;
        }
        ApplyAuditPageSize();
        UpdateAuditGridSummary();
        UpdateActions();
        status.Text = "Grid filters, columns and sorting reset.";
        SaveAuditGrid();
    }

    private static bool GridPreferenceError(Exception error) => PresetStorageError(error) ||
        error is System.Xml.XmlException or NotSupportedException;
}
