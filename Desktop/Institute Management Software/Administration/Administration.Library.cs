using System.Data;
using System.ComponentModel;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class Administration
{
    private LibraryMasterData.Snapshot? libraryData;
    private bool libraryBusy;
    private bool? libraryGuideOpen;

    private async void LibraryPageChanged(object? sender, EventArgs e)
    {
        if (!DesignMode && LicenseManager.UsageMode != LicenseUsageMode.Designtime && pages.SelectedPage == libraryPane)
            await RunLibraryAsync(LoadLibraryAsync);
    }

    private async void RefreshLibraryClick(object? sender, EventArgs e) => await RunLibraryAsync(LoadLibraryAsync);
    private void ToggleLibraryGuide(object? sender, EventArgs e)
    {
        libraryGuideOpen = !libraryGuideTasks.Visible;
        libraryGuideTasks.Visible = libraryGuideOpen.Value;
    }

    private void LibraryFilterChanged(object? sender, EventArgs e) => RenderLibraryRecords();
    private void LibraryModuleClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow main) main.OpenPage(typeof(LibraryManagement));
    }

    private async void AddLibraryRackClick(object? sender, EventArgs e) => await OpenLibraryEditorAsync(LibraryMaster.Rack);
    private async void AddLibraryTitleClick(object? sender, EventArgs e) => await OpenLibraryEditorAsync(LibraryMaster.Title);
    private async void AddLibraryCopyClick(object? sender, EventArgs e) => await OpenLibraryEditorAsync(LibraryMaster.Copy);

    private async void LibraryGridCommand(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView view) return;
        var kind = e.Row.ViewTemplate == libraryRacks.MasterTemplate ? LibraryMaster.Rack :
            e.Row.ViewTemplate == libraryTitles.MasterTemplate ? LibraryMaster.Title : LibraryMaster.Copy;
        DataRow row = view.Row;
        if (kind == LibraryMaster.Copy && !row.IsNull("loan_id"))
        {
            feedback.Text = "Return this copy before editing or archiving it.";
            return;
        }
        if (e.Column.Name == "Edit")
        {
            await OpenLibraryEditorAsync(kind, row);
            return;
        }
        string question = kind == LibraryMaster.Copy ? "Archive this copy and retain its lending history?" :
            $"Delete this {kind.ToString().ToLowerInvariant()}? Referenced records cannot be deleted.";
        if (MessageBox.Show(this, question, Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;
        await RunLibraryAsync(async () =>
        {
            await LibraryMasterData.RemoveAsync(kind, Convert.ToInt32(row["id"]));
            await LoadLibraryAsync();
            feedback.Text = kind == LibraryMaster.Copy ? "Copy archived. Lending history retained." : "Deleted successfully.";
        });
    }

    private Task OpenLibraryEditorAsync(LibraryMaster kind, DataRow? row = null) => RunLibraryAsync(async () =>
    {
        using var editor = new LibraryMasterEditor(kind, libraryData ?? await LibraryMasterData.ReadAsync(), row);
        if (IsDisposed) return;
        if (editor.ShowDialog(this) != DialogResult.OK) return;
        await LoadLibraryAsync();
        feedback.Text = "Saved successfully.";
    });

    private async Task LoadLibraryAsync()
    {
        var data = await LibraryMasterData.ReadAsync();
        if (IsDisposed) return;
        libraryData = data;
        int racks = data.Racks.Rows.Count, titles = data.Titles.Rows.Count, copies = data.Copies.Rows.Count;
        int completed = (racks > 0 ? 1 : 0) + (titles > 0 ? 1 : 0) + (copies > 0 ? 1 : 0);
        libraryGuide.Text = $"Library setup guide  |  {completed} of 3 required steps complete  |  Racks {racks}  |  Titles {titles}  |  Copies {copies}  |  Available {data.Available}";
        libraryGuideOpen ??= completed < 3;
        libraryGuideTasks.Visible = libraryGuideOpen.Value;
        libraryRackTask.Text = $"Add racks · {racks} saved";
        libraryTitleTask.Text = $"Add book titles · {titles} saved";
        libraryCopyTask.Text = $"Register book copies · {copies} saved";
        libraryAvailabilityTask.Text = $"Keep copies available · {data.Available} available";
        RenderLibraryRecords();
    }

    private void RenderLibraryRecords()
    {
        if (libraryData == null) return;
        string query = librarySearch.Text.Trim();
        var racks = FilterLibraryRecords(libraryData.Racks, query);
        var titles = FilterLibraryRecords(libraryData.Titles, query);
        var copies = FilterLibraryRecords(libraryData.Copies, query);
        libraryRacks.DataSource = racks.Table;
        libraryTitles.DataSource = titles.Table;
        libraryCopies.DataSource = copies.Table;
        libraryMatchCount.Text = $"{racks.Count} racks, {titles.Count} titles, {copies.Count} copies match · up to 50 shown per list";
    }

    private static (DataTable Table, int Count) FilterLibraryRecords(DataTable source, string query)
    {
        DataTable table = source.Clone();
        int count = 0;
        foreach (DataRow row in source.Rows)
        {
            if (query.Length > 0 && !row.ItemArray.Any(value => value is string or IConvertible &&
                (Convert.ToString(value)?.IndexOf(query, StringComparison.OrdinalIgnoreCase) ?? -1) >= 0)) continue;
            if (count < 50) table.ImportRow(row);
            count++;
        }
        return (table, count);
    }

    private async Task RunLibraryAsync(Func<Task> action)
    {
        if (libraryBusy) return;
        libraryBusy = true;
        libraryPane.Enabled = false;
        feedback.Text = "";
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            libraryBusy = false;
            if (!IsDisposed) libraryPane.Enabled = true;
        }
    }
}
