using System.Data;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SchoolEventPlannerManage : RadForm
{
    private readonly int initialId;
    private int eventId;
    private bool busy;
    internal bool Changed { get; private set; }

    public SchoolEventPlannerManage() => InitializeComponent();
    internal SchoolEventPlannerManage(int id) : this() => initialId = id;

    private async void ManagerShown(object? sender, EventArgs e)
    {
        eventType.Items.AddRange(["Select type", "National Day", "Annual Day", "Cultural Program", "Farewell", "Parent Teacher Meeting",
            "Examination", "Assembly", "Holiday", "Sports Day", "Field Trip", "Workshop"]);
        audience.Items.AddRange(["Select audience", "Whole Institute", "Primary Section", "Junior Wing", "Senior Wing",
            "Staff Only", "Parents", "Selected Class / Section"]);
        status.Items.AddRange(["Planning", "Approval", "Active", "Completed", "Cancelled"]);
        ResetDraft();
        await ReloadAsync(initialId);
    }

    private void ResetClicked(object? sender, EventArgs e)
    {
        if (busy) return;
        ResetDraft();
        eventPicker.SelectedIndex = 0;
        feedback.Text = "";
    }

    private void ResetDraft()
    {
        eventId = 0;
        eventTitle.Clear();
        eventType.SelectedIndex = audience.SelectedIndex = status.SelectedIndex = 0;
        start.Checked = end.Checked = false;
        venue.Clear();
        coordinator.Clear();
        budget.Clear();
        description.Clear();
        checklist.Clear();
        delete.Enabled = manageTasks.Enabled = false;
    }

    private async Task ReloadAsync(int selectedId)
    {
        busy = true;
        eventPicker.Enabled = save.Enabled = delete.Enabled = manageTasks.Enabled = false;
        try
        {
            var rows = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT id,title,event_type,audience,status,start_date,end_date,venue,coordinator,budget,description,checklist_notes
                FROM school_event_planner ORDER BY start_date IS NULL,start_date,id DESC
                """));
            if (IsDisposed) return;
            eventPicker.Items.Clear();
            eventPicker.Items.Add(new RadListDataItem("New event"));
            foreach (DataRow row in rows.Rows)
                eventPicker.Items.Add(new RadListDataItem(LocalQuery.Text(row, "title")) { Tag = row });
            eventPicker.SelectedItem = eventPicker.Items.FirstOrDefault(item =>
                item.Tag is DataRow row && LocalQuery.Amount(row, "id") == selectedId) ?? eventPicker.Items[0];
            LoadDraft();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = "Unable to load events. " + error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) { eventPicker.Enabled = save.Enabled = true; delete.Enabled = manageTasks.Enabled = eventId != 0; }
        }
    }

    private void EventChanged(object? sender, EventArgs e)
    {
        if (!busy) LoadDraft();
    }

    private void LoadDraft()
    {
        ResetDraft();
        if (eventPicker.SelectedItem?.Tag is not DataRow row) return;
        eventId = (int)LocalQuery.Amount(row, "id");
        eventTitle.Text = LocalQuery.Text(row, "title");
        Select(eventType, LocalQuery.Text(row, "event_type"));
        Select(audience, LocalQuery.Text(row, "audience"));
        Select(status, CultureInfo.InvariantCulture.TextInfo.ToTitleCase(LocalQuery.Text(row, "status")));
        if (row["start_date"] is DateTime from) { start.Value = from; start.Checked = true; }
        if (row["end_date"] is DateTime to) { end.Value = to; end.Checked = true; }
        venue.Text = LocalQuery.Text(row, "venue");
        coordinator.Text = LocalQuery.Text(row, "coordinator");
        budget.Text = LocalQuery.Amount(row, "budget").ToString(CultureInfo.CurrentCulture);
        description.Text = LocalQuery.Text(row, "description");
        checklist.Text = LocalQuery.Text(row, "checklist_notes");
        delete.Enabled = manageTasks.Enabled = !busy;
    }

    private static void Select(RadDropDownList list, string value)
    {
        if (value.Length == 0) return;
        var item = list.Items.FirstOrDefault(candidate => candidate.Text == value);
        if (item == null) { item = new RadListDataItem(value); list.Items.Add(item); }
        list.SelectedItem = item;
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (busy) return;
        string title = eventTitle.Text.Trim();
        if (title.Length == 0) { feedback.Text = "Event title is required."; return; }
        if (Encoding.UTF32.GetByteCount(title) > 180 * sizeof(int))
        {
            feedback.Text = "Event title must be 180 characters or fewer.";
            return;
        }
        if (eventType.SelectedIndex <= 0) { feedback.Text = "Select an event type."; return; }
        decimal amount = 0;
        if (budget.Text.Trim().Length != 0 && !decimal.TryParse(budget.Text, out amount))
        {
            feedback.Text = "Enter a valid budget.";
            return;
        }
        int id = eventId;
        (string Name, object Value)[] values =
        [
            ("id", id), ("title", title), ("type", eventType.SelectedIndex > 0 ? eventType.Text : ""),
            ("audience", audience.SelectedIndex > 0 ? audience.Text : ""), ("status", status.Text.ToLowerInvariant()),
            ("start", start.Checked ? (object)start.Value.Date : DBNull.Value), ("end", end.Checked ? (object)end.Value.Date : DBNull.Value),
            ("venue", venue.Text.Trim()), ("coordinator", coordinator.Text.Trim()), ("budget", amount),
            ("description", description.Text.Trim()), ("checklist", checklist.Text.Trim())
        ];
        await WriteAsync(id == 0 ? """
            INSERT INTO school_event_planner (title,event_type,audience,status,start_date,end_date,venue,coordinator,budget,description,checklist_notes)
            VALUES (@title,@type,@audience,@status,@start,@end,@venue,@coordinator,@budget,@description,@checklist)
            """ : """
            UPDATE school_event_planner SET title=@title,event_type=@type,audience=@audience,status=@status,start_date=@start,
                end_date=@end,venue=@venue,coordinator=@coordinator,budget=@budget,description=@description,checklist_notes=@checklist
            WHERE id=@id
            """, id == 0 ? "Event saved." : "Event updated.", values);
    }

    private async void DeleteClicked(object? sender, EventArgs e)
    {
        if (busy || eventId == 0 || MessageBox.Show(this, "Delete this event and its tasks?", Text,
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await WriteAsync("DELETE FROM school_event_planner WHERE id=@id", "Event deleted.", [("id", eventId)]);
    }

    private void ManageTasksClicked(object? sender, EventArgs e)
    {
        if (busy || eventId == 0) return;
        using var dialog = new SchoolEventTasks(eventId, eventPicker.Text);
        dialog.ShowDialog(this);
        Changed |= dialog.Changed;
    }

    private async Task WriteAsync(string sql, string notice, (string Name, object Value)[] values)
    {
        busy = true;
        eventPicker.Enabled = save.Enabled = delete.Enabled = manageTasks.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                using var command = LocalQuery.Command(db, sql, values);
                if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                    throw new InvalidOperationException("Event not found.");
                return true;
            });
            Changed = true;
            if (IsDisposed) return;
            feedback.Text = notice;
            await ReloadAsync(0);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) { eventPicker.Enabled = save.Enabled = true; delete.Enabled = manageTasks.Enabled = eventId != 0; }
        }
    }
}
