using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class VisitorManagement : RadForm
{
    private int editingId;
    private VisitorEntry? selectedPass;
    private bool busy;

    public VisitorManagement() => InitializeComponent();

    private async void VisitorShown(object? sender, EventArgs e)
    {
        ResetEntry();
        filterDate.Value = DateTime.Today;
        filterDate.Checked = true;
        await RunAsync(LoadRegisterAsync);
    }

    private async void RefreshClick(object? sender, EventArgs e) => await RunAsync(LoadRegisterAsync);

    private void SearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        RefreshClick(sender, e);
    }

    private async void SaveClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var entry = ReadForm();
        bool newEntry = entry.Id == 0;
        int id = await Task.Run(() => VisitorManagementData.SaveAsync(entry));
        if (IsDisposed) return;
        RenderPass(entry, id);
        ResetEntry();
        await LoadRegisterAsync();
        feedback.Text = newEntry ? "Visitor saved." : "Visitor updated.";
    });

    private void ResetClick(object? sender, EventArgs e)
    {
        ResetEntry();
        feedback.Text = "";
    }

    private VisitorEntry ReadForm() => new()
    {
        Id = editingId, Name = visitorName.Text.Trim(), Mobile = mobile.Text.Trim(), Date = visitDate.Value,
        InTime = inTime.Text.Trim(), OutTime = outTime.Text.Trim(), Purpose = purpose.Text.Trim(),
        Host = host.Text.Trim(), Department = department.Text.Trim(), IdType = idType.Text.Trim(), IdNumber = idNumber.Text.Trim(),
        Vehicle = vehicle.Text.Trim(), Badge = badge.Text.Trim(), Status = status.SelectedValue as string ?? "expected",
        Notes = notes.Text.Trim()
    };

    private void ResetEntry()
    {
        editingId = 0;
        foreach (var field in new[] { visitorName, mobile, inTime, outTime, purpose, host, department, idType, idNumber, vehicle, badge, notes })
            field.Text = "";
        visitDate.Value = DateTime.Today;
        status.SelectedIndex = 0;
        entryStatus.Text = "New entry";
    }

    private void EditEntry(VisitorEntry entry)
    {
        editingId = entry.Id;
        visitorName.Text = entry.Name;
        mobile.Text = entry.Mobile;
        visitDate.Value = entry.Date ?? DateTime.Today;
        inTime.Text = entry.InTime;
        outTime.Text = entry.OutTime;
        purpose.Text = entry.Purpose;
        host.Text = entry.Host;
        department.Text = entry.Department;
        idType.Text = entry.IdType;
        idNumber.Text = entry.IdNumber;
        vehicle.Text = entry.Vehicle;
        badge.Text = entry.Badge;
        notes.Text = entry.Notes;
        status.SelectedValue = entry.Status;
        if (status.SelectedIndex < 0) status.SelectedIndex = 0;
        entryStatus.Text = $"Editing visitor #{entry.Id}";
        RenderPass(entry);
        scrollPanel.ScrollControlIntoView(entryCard);
        visitorName.Focus();
    }

    private async void RegisterCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (busy || e.Row?.DataBoundItem is not VisitorEntry entry) return;
        switch (e.Column.Name)
        {
            case "Edit":
                EditEntry(entry);
                break;
            case "GatePass":
                RenderPass(entry);
                scrollPanel.ScrollControlIntoView(gatePassCard);
                break;
            case "Delete":
                if (MessageBox.Show(this, "Delete this visitor entry?", Text, MessageBoxButtons.YesNo,
                        MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                    return;
                await RunAsync(async () =>
                {
                    await Task.Run(() => VisitorManagementData.DeleteAsync(entry.Id));
                    if (IsDisposed) return;
                    if (editingId == entry.Id) ResetEntry();
                    await LoadRegisterAsync();
                    feedback.Text = "Visitor deleted.";
                });
                break;
        }
    }

    private async Task LoadRegisterAsync()
    {
        string query = search.Text;
        string filter = statusFilter.SelectedValue as string ?? "";
        DateTime? date = filterDate.Checked ? filterDate.Value : null;
        var data = await Task.Run(() => VisitorManagementData.LoadAsync(query, filter, date));
        if (IsDisposed) return;
        visitorGrid.DataSource = data.Entries;
        totalMetric.Text = $"Total Visitors  {data.Total}";
        todayMetric.Text = $"Today  {data.Today}";
        insideMetric.Text = $"Inside Campus  {data.Inside}";
        expectedMetric.Text = $"Expected  {data.Expected}";
        registerStatus.Text = data.Entries.Length == 0 ? "No visitor records found." : $"{data.Entries.Length} visitor entries";
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        feedback.Text = "";
        save.Enabled = refresh.Enabled = visitorGrid.Enabled = false;
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) save.Enabled = refresh.Enabled = visitorGrid.Enabled = true;
        }
    }

    private void UseCurrentFormClick(object? sender, EventArgs e)
    {
        var entry = ReadForm();
        if (entry.Name.Length == 0)
        {
            feedback.Text = "Enter or select a visitor first.";
            return;
        }
        RenderPass(entry);
        scrollPanel.ScrollControlIntoView(gatePassCard);
        feedback.Text = "Gate pass is ready to print.";
    }

    private void RenderPass(VisitorEntry entry, int id = 0)
    {
        selectedPass = entry;
        int visitorId = id == 0 ? entry.Id : id;
        gatePassStatus.Text = visitorId > 0 ? $"Visitor #{visitorId}" : "Current unsaved form";
        gatePass.Text = GatePassText(entry);
        printPass.Enabled = true;
    }

    private void PrintPassClick(object? sender, EventArgs e)
    {
        if (selectedPass == null)
        {
            feedback.Text = "Enter or select a visitor first.";
            return;
        }
        try { FeeUi.PrintText(this, "Visitor Gate Pass", GatePassText(selectedPass), halfPage: true); }
        catch (Exception error) when (FeeUi.IsExpectedError(error)) { feedback.Text = error.Message; }
    }

    private static string GatePassText(VisitorEntry entry)
    {
        string Value(string value) => value.Length > 0 ? value : "--";
        string id = string.Join(" · ", new[] { entry.IdType, entry.IdNumber }.Where(value => value.Length > 0));
        return new StringBuilder().AppendLine("INSTITUTE VISITOR PASS").AppendLine("GATE PASS")
            .AppendLine(entry.Name).AppendLine($"Badge: {Value(entry.Badge)}     Status: {Value(entry.Status)}")
            .AppendLine($"Date: {(entry.Date.HasValue ? entry.Date.Value.ToString("yyyy-MM-dd") : "--")}     Mobile: {Value(entry.Mobile)}")
            .AppendLine($"Purpose: {Value(entry.Purpose)}")
            .AppendLine($"Person To Meet: {Value(entry.Host)}     Department: {Value(entry.Department)}")
            .AppendLine($"In Time: {Value(entry.InTime)}     Out Time: {Value(entry.OutTime)}")
            .AppendLine($"ID Proof: {Value(id)}     Vehicle: {Value(entry.Vehicle)}").AppendLine()
            .AppendLine("Security Notes").AppendLine(entry.Notes.Length > 0 ? entry.Notes :
                "Carry this pass while inside campus and return it at the gate during exit.").AppendLine()
            .AppendLine("Reception / Security        Visitor Signature        Host Approval").ToString();
    }

    private void DashboardClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow main) main.OpenPage(typeof(DashboardForm));
    }
}
