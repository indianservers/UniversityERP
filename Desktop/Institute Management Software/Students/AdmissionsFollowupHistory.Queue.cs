using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsFollowupHistory
{
    private Func<Task<DataRow[]>>? refreshQueue;
    private bool updatingQueue;
    private bool rebuildingQueue;

    internal AdmissionsFollowupHistory(DataRow[] candidates, Func<Task<DataRow[]>> refresh) : this()
    {
        refreshQueue = refresh;
        Text = "Follow-up Desk";
        historyAdd.Visible = false;
        ClientSize = new Size(980, 620);
        RenderQueue(candidates);
    }

    private void RenderQueue(IEnumerable<DataRow> candidates)
    {
        DateTime today = DateTime.Today;
        var open = candidates.Where(row => ReadQueueField(row, "archived") is not ("True" or "1") &&
            ReadQueueField(row, "status") is "" or "open")
            .Select(row => (Row: row, Date: QueueDate(row)))
            .Where(item => item.Date.HasValue).OrderBy(item => item.Date).ToArray();

        rebuildingQueue = true;
        FillQueue(dueToday, open.Where(item => item.Date == today), "No follow-ups due today.");
        FillQueue(overdue, open.Where(item => item.Date < today), "No overdue follow-ups.");
        FillQueue(calendar, open.Where(item => item.Date >= today), "No upcoming follow-ups.");
        rebuildingQueue = false;
    }

    private static string ReadQueueField(DataRow row, string field) =>
        row.Table.Columns.Contains(field) ? LocalQuery.Text(row, field) : "";

    private static DateTime? QueueDate(DataRow row)
    {
        if (!row.Table.Columns.Contains("follow_up_date")) return null;
        if (row["follow_up_date"] is DateTime date) return date.Date;
        return DateTime.TryParse(ReadQueueField(row, "follow_up_date"), System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.None, out date) ? date.Date : null;
    }

    private static void FillQueue(RadListControl list, IEnumerable<(DataRow Row, DateTime? Date)> entries, string empty)
    {
        list.Items.Clear();
        foreach (var entry in entries.Take(8))
        {
            string name = ReadQueueField(entry.Row, "student_name");
            if (name.Length == 0) name = ReadQueueField(entry.Row, "lead_code");
            string action = ReadQueueField(entry.Row, "next_action");
            if (action.Length == 0) action = ReadQueueField(entry.Row, "primary_phone");
            list.Items.Add(new RadListDataItem($"{name}  ·  {entry.Date:yyyy-MM-dd}  ·  {action}") { Tag = entry.Row });
        }
        if (list.Items.Count == 0) list.Items.Add(new RadListDataItem(empty) { Enabled = false });
        list.SelectedIndex = -1;
    }

    private async void QueueSelected(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (sender is RadListControl list) await SelectQueueEntry(list, e.Position);
    }

    private async void QueueClicked(object? sender, MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Left && sender is RadListControl list)
            await SelectQueueEntry(list, list.SelectedIndex);
    }

    private async Task SelectQueueEntry(RadListControl list, int index)
    {
        if (rebuildingQueue || updatingQueue || index < 0 || index >= list.Items.Count ||
            list.Items[index].Tag is not DataRow lead) return;
        int id = Convert.ToInt32(lead["id"]);
        if (id == leadId) return;
        leadId = id;
        code = ReadQueueField(lead, "lead_code");
        if (code.Length == 0) code = ReadQueueField(lead, "student_name");
        editable = true;
        queueSelection.Text = code;
        await UpdateQueueHistory(false);
    }

    private async void AddClicked(object? sender, EventArgs e)
    {
        if (sender is not RadButton { Enabled: true } || !editable || leadId == 0) return;
        using var dialog = new AdmissionsFollowupEditor(code, (date, mode, outcome, remarks, nextStage, nextDate) =>
            AdmissionsPipeline.SaveFollowupAsync(leadId, date, mode, outcome, remarks, nextStage, nextDate));
        if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        Changed = true;
        if (refreshQueue == null) await LoadHistory();
        else await UpdateQueueHistory(true);
    }

    private async Task UpdateQueueHistory(bool refresh)
    {
        updatingQueue = true;
        queueAdd.Enabled = dueToday.Enabled = overdue.Enabled = calendar.Enabled = view.Enabled = edit.Enabled = delete.Enabled = false;
        try
        {
            if (refresh && refreshQueue != null)
            {
                var rows = await refreshQueue();
                if (IsDisposed) return;
                RenderQueue(rows);
            }
            await LoadHistory();
        }
        finally
        {
            updatingQueue = false;
            if (!IsDisposed)
            {
                dueToday.Enabled = overdue.Enabled = calendar.Enabled = true;
                queueAdd.Enabled = leadId != 0;
                RowChanged(null, null);
            }
        }
    }
}
