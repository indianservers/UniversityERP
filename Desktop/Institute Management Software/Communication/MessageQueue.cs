using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class MessageQueue : RadForm
{
    private static readonly (string Label, string Value)[] Campaigns =
    [
        ("Attendance", "absentees"), ("Fee", "fee_reminders"), ("Exams", "exam_results"), ("Greetings", "greetings"),
        ("Daily Absences", "college_daily_absence"), ("Subject-wise Attendance", "college_subject_attendance"),
        ("Published Marks", "college_marks")
    ];
    private static readonly string[] SearchFields =
        ["stud_id", "stud_name", "recipient_name", "parent_username", "mobile_number", "rendered_message", "subject", "channel"];
    private DataTable? loaded;
    private readonly HashSet<long> selection = new();
    private bool syncingSelection;

    public MessageQueue()
    {
        InitializeComponent();
        foreach (var item in new (string Label, string Value)[]
        {
            ("All Channels", ""), ("Portal", "portal"), ("SMS", "sms"), ("WhatsApp", "whatsapp"),
            ("Parent App", "parent_app"), ("Email", "email")
        })
            channel.Items.Add(new RadListDataItem(item.Label, item.Value));
        channel.SelectedIndex = 0;
        SetCampaigns();
    }

    private async void LoadClick(object? sender, EventArgs e)
    {
        if (!refresh.Enabled) return;
        feedback.Text = "Loading queue...";
        await RunQueueOperationAsync(ReloadQueueAsync);
    }

    private async Task ReloadQueueAsync()
    {
        var rows = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
            SELECT id, COALESCE(NULLIF(status,''),'draft') AS status, campaign_type, audience,
                   channel, stud_id, stud_name, course, section, recipient_name, recipient_role,
                   parent_username, mobile_number, email, subject, rendered_message, error_message,
                   info_note, created_at, sent_at,
                   COALESCE(NULLIF(stud_name,''),stud_id,'') AS display_student,
                   CASE WHEN status='sent' AND LEFT(info_note,21)='Handed to SMS Bridge.'
                        THEN 'Handed to SMS Bridge'
                        ELSE COALESCE(NULLIF(status,''),'draft') END AS display_status
            FROM mega_communication_queue
            ORDER BY id DESC LIMIT 500
            """));
        if (IsDisposed) return;
        loaded = rows;
        selection.Clear();
        SetCampaigns();
        ApplyFilters();
    }

    private async Task RunQueueOperationAsync(Func<Task> operation)
    {
        refresh.Enabled = deleteSelected.Enabled = saveMobile.Enabled = mobile.Enabled = false;
        try
        {
            await operation();
        }
        catch (MySqlException error) when (error.Number == 1146)
        {
            if (!IsDisposed)
            {
                loaded = null;
                selection.Clear();
                grid.DataSource = null;
                DetailChanged(this, EventArgs.Empty);
                UpdateSelectionControls();
                counts.Text = "";
                RenderQueueHealth();
                feedback.Text = "No message queue has been initialized in this database.";
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                mobile.Enabled = CurrentRow != null;
                UpdateSelectionControls();
                MobileChanged(this, EventArgs.Empty);
            }
        }
    }

    private void SetCampaigns()
    {
        string selected = Choice(campaign);
        var observed = new HashSet<string>(StringComparer.Ordinal);
        if (loaded != null)
            foreach (DataRow row in loaded.Rows) observed.Add(LocalQuery.Text(row, "campaign_type"));
        campaign.Items.Clear();
        campaign.Items.Add(new RadListDataItem("All Campaigns", ""));
        foreach (var item in Campaigns)
            if (!item.Value.StartsWith("college_", StringComparison.Ordinal) || observed.Contains(item.Value))
                campaign.Items.Add(new RadListDataItem(item.Label, item.Value));
        campaign.SelectedItem = campaign.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? campaign.Items[0];
    }

    private static string CampaignFilterValue(DataRow row)
    {
        string campaign = LocalQuery.Text(row, "campaign_type");
        return campaign == "fee_reminder" ? "fee_reminders" : campaign;
    }

    private void FilterChanged(object? sender, EventArgs e) => ApplyFilters();

    private void ApplyFilters()
    {
        if (loaded == null) return;
        string state = statusTabs.SelectedPage?.Name ?? "";
        string selectedChannel = Choice(channel), selectedCampaign = Choice(campaign), query = search.Text.Trim();
        long? currentId = CurrentRow == null ? null : RowId(CurrentRow);
        var visible = loaded.Clone();
        visible.Columns.Add("Selected", typeof(bool));
        foreach (DataRow row in loaded.Rows)
        {
            string status = LocalQuery.Text(row, "status");
            if (state == "pending" && status is not ("draft" or "waiting" or "queued") ||
                state is "sent" or "failed" && state != status ||
                selectedChannel.Length > 0 && selectedChannel != LocalQuery.Text(row, "channel") ||
                selectedCampaign.Length > 0 && selectedCampaign != CampaignFilterValue(row) ||
                query.Length > 0 && string.Join(" ", SearchFields.Select(field => LocalQuery.Text(row, field)))
                    .IndexOf(query, StringComparison.OrdinalIgnoreCase) < 0)
                continue;
            visible.ImportRow(row);
            visible.Rows[visible.Rows.Count - 1]["Selected"] = selection.Contains(RowId(row));
        }
        grid.DataSource = visible;
        if (currentId.HasValue)
        {
            var focused = grid.Rows.FirstOrDefault(row =>
                row.DataBoundItem is DataRowView item && RowId(item.Row) == currentId.Value);
            if (focused != null) grid.CurrentRow = focused;
        }
        DetailChanged(this, EventArgs.Empty);
        UpdateSelectionControls();
        int Count(string field, params string[] values) => loaded.Rows.Cast<DataRow>()
            .Count(row => values.Contains(LocalQuery.Text(row, field)));
        counts.Text = $"Waiting / queued: {Count("status", "waiting", "queued")}     Draft: {Count("status", "draft")}     " +
            $"Sent: {Count("status", "sent")}     Failed: {Count("status", "failed")}     " +
            $"Parent: {Count("audience", "parent")}     Student: {Count("audience", "student")}";
        RenderQueueHealth();
        feedback.Text = visible.Rows.Count == 0 ? "No queue rows matched the current tab and filters."
            : $"{loaded.Rows.Count:N0} queue rows loaded, {visible.Rows.Count:N0} visible.";
    }

    private void RenderQueueHealth()
    {
        var pending = loaded?.Rows.Cast<DataRow>()
            .Where(row => LocalQuery.Text(row, "status") is "waiting" or "queued" or "draft").ToArray() ?? [];
        int Count(string state) => pending.Count(row => LocalQuery.Text(row, "status") == state);
        waitingHealth.Text = $"Waiting: {Count("waiting"):N0}       Queued: {Count("queued"):N0}       Draft: {Count("draft"):N0}       " +
            $"Missing mobile: {pending.Count(row => string.IsNullOrWhiteSpace(LocalQuery.Text(row, "mobile_number"))):N0}";

        var oldest = pending.Select(row => (Row: row, Created: QueueCreated(row)))
            .Where(item => item.Created.HasValue).OrderBy(item => item.Created).FirstOrDefault();
        oldestHealth.Text = oldest.Created is DateTime created
            ? $"Oldest pending: {QueueAge(created)} · {LocalQuery.Text(oldest.Row, "status")} row created {created:g}"
            : "Oldest pending: —";

        var channels = pending.GroupBy(row => LocalQuery.Text(row, "channel") is { Length: > 0 } value ? value : "unknown")
            .OrderByDescending(group => group.Count()).ThenBy(group => group.Key, StringComparer.OrdinalIgnoreCase)
            .Select(group => $"{CultureInfo.CurrentCulture.TextInfo.ToTitleCase(group.Key.Replace('_', ' '))}: {group.Count():N0}")
            .ToArray();
        channelHealth.Text = channels.Length == 0 ? "Pending by channel: No pending rows" :
            "Pending by channel: " + string.Join("     ", channels);
    }

    private static DateTime? QueueCreated(DataRow row)
    {
        if (row["created_at"] is DateTime created) return created;
        return DateTime.TryParse(LocalQuery.Text(row, "created_at"), CultureInfo.InvariantCulture, DateTimeStyles.None, out created)
            ? created : null;
    }

    private static string QueueAge(DateTime created)
    {
        var age = DateTime.Now - created;
        if (age.TotalMinutes < 1) return "Now";
        if (age.TotalHours < 1) return $"{(int)age.TotalMinutes}m";
        if (age.TotalDays < 1) return $"{(int)age.TotalHours}h";
        return $"{(int)age.TotalDays}d";
    }

    private static string Choice(RadDropDownList list) => list.SelectedValue as string ?? "";

    private DataRow? CurrentRow => (grid.CurrentRow?.DataBoundItem as DataRowView)?.Row;

    private static long RowId(DataRow row) => Convert.ToInt64(row["id"]);

    private void SelectionChanged(object? sender, GridViewCellEventArgs e)
    {
        if (syncingSelection || e.Column?.Name != "Selected" || e.Row?.DataBoundItem is not DataRowView item) return;
        if (e.Row.Cells["Selected"].Value is true) selection.Add(RowId(item.Row));
        else selection.Remove(RowId(item.Row));
        UpdateSelectionControls();
    }

    private void SelectVisibleClick(object? sender, EventArgs e) => SetVisibleSelection(true);

    private void ClearVisibleClick(object? sender, EventArgs e) => SetVisibleSelection(false);

    private void AllVisibleChanged(object? sender, EventArgs e)
    {
        if (!syncingSelection) SetVisibleSelection(allVisible.IsChecked);
    }

    private void SetVisibleSelection(bool selected)
    {
        grid.EndEdit();
        if (grid.DataSource is not DataTable visible) return;
        syncingSelection = true;
        try
        {
            foreach (DataRow row in visible.Rows)
            {
                long id = RowId(row);
                if (selected) selection.Add(id);
                else selection.Remove(id);
                row["Selected"] = selected;
            }
        }
        finally { syncingSelection = false; }
        UpdateSelectionControls();
    }

    private void UpdateSelectionControls()
    {
        var visible = grid.DataSource as DataTable;
        int total = visible?.Rows.Count ?? 0;
        int selected = visible?.Rows.Cast<DataRow>().Count(row => selection.Contains(RowId(row))) ?? 0;
        syncingSelection = true;
        try { allVisible.IsChecked = total > 0 && selected == total; }
        finally { syncingSelection = false; }
        allVisible.Enabled = selectVisible.Enabled = total > 0;
        clearVisible.Enabled = selected > 0;
        deleteSelected.Enabled = refresh.Enabled && selection.Count > 0;
        selectionCount.Text = $"{selection.Count:N0} selected ({selected:N0} visible)";
    }

    private void DetailChanged(object? sender, EventArgs e)
    {
        var row = CurrentRow;
        mobile.Enabled = row != null && refresh.Enabled;
        mobile.Text = row == null ? "" : LocalQuery.Text(row, "mobile_number");
        MobileChanged(this, EventArgs.Empty);
        if (row == null)
        {
            detail.Text = "";
            detailHeading.Text = "Select a row to see its message and delivery details.";
            return;
        }
        string Text(string field) => LocalQuery.Text(row, field);
        detailHeading.Text = $"Queue #{Text("id")} · {Text("display_status")} · {Text("channel")}";
        string recipientRole = Text("recipient_role");
        string studentName = Text("stud_name"), studentId = Text("stud_id");
        string student = studentName.Length == 0 ? studentId : studentId.Length == 0 ? studentName : $"{studentName} ({studentId})";
        detail.Text = $"Student: {student} · {Text("course")} / {Text("section")}\r\n" +
            $"Recipient: {Text("recipient_name")} ({(recipientRole.Length > 0 ? recipientRole : Text("audience"))}) · {Text("mobile_number")} · {Text("email")}\r\n" +
            $"Subject: {Text("subject")}\r\n{Text("rendered_message")}\r\n\r\n" +
            $"Created: {Text("created_at")} · Sent: {(Text("sent_at").Length > 0 ? Text("sent_at") : "Not sent yet")}\r\n" +
            $"Delivery note: {Text("info_note")}\r\nError: {Text("error_message")}";
    }

    private void MobileChanged(object? sender, EventArgs e) =>
        saveMobile.Enabled = refresh.Enabled && CurrentRow is { } row && mobile.Text != LocalQuery.Text(row, "mobile_number");

    private async void SaveMobileClick(object? sender, EventArgs e)
    {
        if (!saveMobile.Enabled || CurrentRow is not { } row) return;
        string number = mobile.Text.Trim();
        if (number.Length == 0)
        {
            feedback.Text = "Enter a mobile number before saving.";
            return;
        }
        if (number.Length > 30)
        {
            feedback.Text = "Mobile number must be 30 characters or fewer.";
            return;
        }

        long id = RowId(row);
        await RunQueueOperationAsync(async () =>
        {
            int updated = await LocalQuery.RunAsync(async db =>
            {
                using var command = LocalQuery.Command(db, """
                    UPDATE mega_communication_queue
                    SET mobile_number=@number, updated_at=CURRENT_TIMESTAMP WHERE id=@id
                    """, ("number", number), ("id", id));
                return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            });
            if (IsDisposed) return;
            if (updated == 0)
            {
                feedback.Text = "Queue item not found. Refresh the queue.";
                return;
            }
            var existing = loaded?.Rows.Cast<DataRow>().FirstOrDefault(item => RowId(item) == id);
            if (existing != null) existing["mobile_number"] = number;
            ApplyFilters();
            feedback.Text = "Mobile number updated.";
        });
    }

    private async void DeleteSelectedClick(object? sender, EventArgs e)
    {
        if (!refresh.Enabled) return;
        grid.EndEdit();
        if (selection.Count == 0) return;
        long[] ids = selection.ToArray();
        if (MessageBox.Show(this, $"Delete {ids.Length:N0} selected queue row(s)? This cannot be undone.", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;
        feedback.Text = $"Deleting {ids.Length:N0} queue row(s)...";
        await RunQueueOperationAsync(async () =>
        {
            int deleted = await LocalQuery.RunAsync(async db =>
            {
                var parameters = ids.Select((id, index) => ($"id{index}", (object)id)).ToArray();
                string tokens = string.Join(", ", parameters.Select(item => "@" + item.Item1));
                using var command = LocalQuery.Command(db,
                    $"DELETE FROM mega_communication_queue WHERE id IN ({tokens})", parameters);
                return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            });
            if (IsDisposed) return;
            await ReloadQueueAsync();
            if (!IsDisposed) feedback.Text = $"Deleted {deleted:N0} queue row(s).";
        });
    }
}
