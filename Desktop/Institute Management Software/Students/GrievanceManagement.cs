using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceManagement : RadForm
{
    private readonly int? initialTicketId;
    private readonly string initialStudent = "";

    internal GrievanceManagement(int ticketId, string studentId) : this()
    {
        initialTicketId = ticketId;
        initialStudent = studentId;
    }

    public GrievanceManagement() => InitializeComponent();

    private async void RegisterShown(object? sender, EventArgs e)
    {
        scope.Items.Add("Active");
        scope.Items.Add("Archived");
        scope.SelectedIndex = 0;
        Options(complainantType, "All complainants", "student", "parent", "staff");
        Options(status, "All statuses", "open", "in_progress", "resolved", "closed");
        Options(priority, "All priorities", "low", "medium", "high", "critical");
        Options(category, "All categories", "bullying", "discipline", "hostel", "transport", "fees", "academic", "safety", "facilities", "other");
        Options(department, "All departments", "academics", "administration", "transport", "hostel", "fees", "facilities", "safety");
        Options(bulkStatus, "Bulk status update", "open", "in_progress", "resolved", "closed", "archived");
        Options(bulkAssignee, "Bulk assign to");
        RefreshSavedFilters();
        student.Text = initialStudent;
        var loadStaff = LoadBulkStaff();
        await LoadTickets();
        await loadStaff;
        if (IsDisposed || !initialTicketId.HasValue || !tickets.Columns.Contains("ID")) return;
        var match = tickets.Rows.FirstOrDefault(row => Convert.ToInt32(row.Cells["ID"].Value) == initialTicketId.Value);
        if (match != null)
            tickets.CurrentRow = match;
        else
            feedback.Text = "The selected grievance is no longer in the active register.";
    }

    private async void RefreshClicked(object? sender, EventArgs e) => await LoadTickets();

    private static void Options(RadDropDownList control, string heading, params string[] values)
    {
        control.Items.Add(new RadListDataItem(heading) { Value = "" });
        foreach (string value in values)
            control.Items.Add(new RadListDataItem(System.Globalization.CultureInfo.InvariantCulture.TextInfo.ToTitleCase(value.Replace('_', ' '))) { Value = value });
        control.SelectedIndex = 0;
    }

    private async void ClearClicked(object? sender, EventArgs e)
    {
        if (!refresh.Enabled) return;
        savedFilter.SelectedIndex = 0;
        filterName.Clear();
        search.Clear();
        student.Clear();
        scope.SelectedIndex = complainantType.SelectedIndex = status.SelectedIndex = priority.SelectedIndex = category.SelectedIndex = department.SelectedIndex = 0;
        filedFrom.Checked = filedThrough.Checked = false;
        await LoadTickets();
    }

    private async Task LoadTickets(string? success = null)
    {
        if (!refresh.Enabled) return;
        refresh.Enabled = false;
        UpdateActions();
        feedback.Text = "";
        try
        {
            string text = search.Text.Trim();
            string studentText = student.Text.Trim();
            bool archived = scope.SelectedIndex == 1;
            DateTime? from = filedFrom.Checked ? filedFrom.Value.Date : null;
            DateTime? through = filedThrough.Checked ? filedThrough.Value.Date : null;
            string typeValue = Convert.ToString(complainantType.SelectedValue) ?? "";
            string statusValue = archived ? "" : Convert.ToString(status.SelectedValue) ?? "";
            string priorityValue = Convert.ToString(priority.SelectedValue) ?? "";
            string categoryValue = Convert.ToString(category.SelectedValue) ?? "";
            string departmentValue = Convert.ToString(department.SelectedValue) ?? "";
            var (rows, totals) = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "grievance_tickets", "id").ConfigureAwait(false))
                    return (new DataTable(), new DataTable());
                var matches = await LocalQuery.ReadAsync(db, """
                    SELECT id AS ID, stud_id AS Student, title AS Title, status AS Status, priority AS Priority,
                        assigned_to AS Assignee, DATE_FORMAT(due_date,'%Y-%m-%d') AS Due, description AS Description, resolution_notes, closure_reason, escalation_level, internal_notes,
                        complainant_name, complainant_type, category, sub_category, department, course, section,
                        source_channel, DATE_FORMAT(follow_up_date,'%Y-%m-%d') AS follow_up,
                        DATE_FORMAT(created_at,'%Y-%m-%d %H:%i') AS created,
                        DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i') AS updated
                    FROM grievance_tickets
                    WHERE ((@archived=1 AND status='archived') OR (@archived=0 AND COALESCE(status,'open')<>'archived'))
                      AND (@text='' OR title LIKE @match OR description LIKE @match OR complainant_name LIKE @match OR stud_id LIKE @match)
                      AND (@student='' OR stud_id LIKE @studentMatch OR complainant_name LIKE @studentMatch)
                      AND (@type='' OR complainant_type=@type) AND (@status='' OR status=@status)
                      AND (@priority='' OR priority=@priority) AND (@category='' OR category=@category)
                      AND (@department='' OR department=@department)
                      AND (@from IS NULL OR DATE(COALESCE(date_filed,created_at))>=@from)
                      AND (@through IS NULL OR DATE(COALESCE(date_filed,created_at))<=@through)
                    ORDER BY CASE WHEN status='resolved' THEN 1 ELSE 0 END, updated_at DESC, id DESC
                    """, ("archived", archived ? 1 : 0), ("text", text), ("match", $"%{text}%"),
                    ("student", studentText), ("studentMatch", $"%{studentText}%"),
                    ("type", typeValue), ("status", statusValue), ("priority", priorityValue),
                    ("category", categoryValue), ("department", departmentValue),
                    ("from", (object?)from ?? DBNull.Value), ("through", (object?)through ?? DBNull.Value)).ConfigureAwait(false);
                var summary = await LocalQuery.ReadAsync(db, """
                    SELECT COUNT(*) AS total,
                           COUNT(CASE WHEN status IN ('open','in_progress') THEN 1 END) AS active,
                           COUNT(CASE WHEN status='in_progress' THEN 1 END) AS in_progress,
                           COUNT(CASE WHEN status='resolved' THEN 1 END) AS resolved,
                           COUNT(CASE WHEN status='closed' THEN 1 END) AS closed,
                           COUNT(CASE WHEN status='archived' THEN 1 END) AS archived,
                           COUNT(CASE WHEN priority IN ('high','critical') AND status NOT IN ('resolved','closed','archived') THEN 1 END) AS urgent
                    FROM grievance_tickets
                    """).ConfigureAwait(false);
                return (matches, summary);
            });
            if (IsDisposed) return;
            ShowOverview(totals);
            rows.Columns.Add(new DataColumn("Pick", typeof(bool)) { DefaultValue = false });
            rows.Columns["Pick"].SetOrdinal(0);
            tickets.DataSource = rows;
            foreach (GridViewDataColumn column in tickets.Columns)
                column.ReadOnly = column.Name != "Pick";
            if (tickets.Columns["Pick"] is GridViewCheckBoxColumn pick)
            {
                pick.HeaderText = "Select";
                pick.EditMode = EditMode.OnValueChange;
                pick.IsVisible = !archived;
            }
            foreach (var (field, _) in CsvColumns)
            {
                if (field is not ("ID" or "Title" or "Priority" or "Status" or "Assignee" or "Student" or "Due") &&
                    tickets.Columns.Contains(field))
                    tickets.Columns[field].IsVisible = false;
            }
            if (tickets.Columns.Contains("resolution_notes")) tickets.Columns["resolution_notes"].IsVisible = false;
            foreach (string field in new[] { "closure_reason", "escalation_level", "internal_notes" })
                if (tickets.Columns.Contains(field)) tickets.Columns[field].IsVisible = false;
            feedback.Text = rows.Rows.Count == 0 ? "No grievances match these filters." : $"{rows.Rows.Count} grievances";
            if (success != null) feedback.Text = $"{success}. {feedback.Text}";
            ShowDetails();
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
                UpdateActions();
            }
        }
    }

    private void ShowOverview(DataTable totals)
    {
        string Count(string name) => totals.Rows.Count == 0 ? "0" : LocalQuery.Text(totals.Rows[0], name);
        overview.Text = $"Total {Count("total")}  ·  Open {Count("active")}  ·  In progress {Count("in_progress")}  ·  " +
            $"Resolved {Count("resolved")}  ·  Closed {Count("closed")}  ·  Archived {Count("archived")}  ·  Urgent {Count("urgent")}";
    }

    private void ViewTicketClicked(object? sender, EventArgs e)
    {
        if (!viewTicket.Enabled || tickets.CurrentRow is not GridViewDataRowInfo row) return;
        string Raw(string field) => Convert.ToString(row.Cells[field].Value) ?? "";
        string Display(string field, string fallback = "--") => Raw(field).Length == 0 ? fallback : Raw(field);
        string Pair(string first, string second)
        {
            string result = string.Join(" / ", new[] { Raw(first), Raw(second) }.Where(value => value.Length != 0));
            return result.Length == 0 ? "--" : result;
        }
        var fields = new (string Name, string Value)[]
        {
            ("Title", Display("Title")), ("Complainant", $"{Display("complainant_name")} ({Display("complainant_type")})"),
            ("Student", Display("Student")), ("Class", Pair("course", "section")), ("Category", Pair("category", "sub_category")),
            ("Department", Display("department")), ("Priority", Display("Priority")), ("Status", Display("Status")),
            ("Assigned To", Display("Assignee", "Unassigned")), ("Due Date", Display("Due")), ("Follow-up Date", Display("follow_up")),
            ("Escalation", Display("escalation_level")), ("Description", Display("Description")),
            ("Resolution Notes", Display("resolution_notes")), ("Internal Notes", Display("internal_notes"))
        };
        using var dialog = new GrievanceTicketDetails(Raw("ID"), fields);
        dialog.ShowDialog(this);
    }

    private async void ArchiveClicked(object? sender, EventArgs e)
    {
        if (!archive.Enabled || tickets.CurrentRow is not GridViewDataRowInfo row) return;
        int id = Convert.ToInt32(row.Cells["ID"].Value);
        if (MessageBox.Show(this, $"Archive ticket #{id}?", Text, MessageBoxButtons.YesNo,
            MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
            await ChangeTicketLifecycle(id, restoring: false);
    }

    private async void DeleteTicketClicked(object? sender, EventArgs e)
    {
        if (!deleteTicket.Enabled || tickets.CurrentRow is not GridViewDataRowInfo row) return;
        int id = Convert.ToInt32(row.Cells["ID"].Value);
        string title = Convert.ToString(row.Cells["Title"].Value) ?? "";
        if (MessageBox.Show(this, $"Delete ticket #{id} ({title})? This action cannot be undone.", Text,
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await UpdateTicket("DELETE FROM grievance_tickets WHERE id=@id", "Ticket deleted", ("id", id));
    }

    private async void RestoreClicked(object? sender, EventArgs e)
    {
        if (restore.Enabled && tickets.CurrentRow is GridViewDataRowInfo row)
            await ChangeTicketLifecycle(Convert.ToInt32(row.Cells["ID"].Value), restoring: true);
    }

    private Task ChangeTicketLifecycle(int id, bool restoring)
    {
        string sql = restoring
            ? "UPDATE grievance_tickets SET status='open', archived_at=NULL WHERE id=@id AND status='archived'"
            : "UPDATE grievance_tickets SET status='archived', archived_at=NOW() WHERE id=@id AND COALESCE(status,'open')<>'archived'";
        return UpdateTicket(sql, restoring ? "Ticket restored" : "Ticket archived", ("id", id));
    }

    private async void CloseTicketClicked(object? sender, EventArgs e)
    {
        if (closeTicket.Enabled && tickets.CurrentRow is GridViewDataRowInfo row)
            await SetTicketClosed(Convert.ToInt32(row.Cells["ID"].Value), closed: true);
    }

    private async void ReopenClicked(object? sender, EventArgs e)
    {
        if (reopen.Enabled && tickets.CurrentRow is GridViewDataRowInfo row)
            await SetTicketClosed(Convert.ToInt32(row.Cells["ID"].Value), closed: false);
    }

    private Task SetTicketClosed(int id, bool closed) => UpdateTicket("""
        UPDATE grievance_tickets SET status=@status, resolution_notes=@notes, closure_reason=@reason, resolved_at=@resolved
        WHERE id=@id AND COALESCE(status,'open')<>'archived'
        """, closed ? "Ticket closed" : "Ticket reopened", ("id", id), ("status", closed ? "closed" : "open"),
        ("notes", closed ? closureNote.Text.Trim() : ""), ("reason", closed ? "resolved" : ""),
        ("resolved", closed ? (object)DateTime.Now : DBNull.Value));

    private Task UpdateTicket(string sql, string success, params (string Name, object Value)[] parameters) =>
        UpdateTicket(success, () => LocalQuery.RunAsync(async db =>
        {
            using var command = LocalQuery.Command(db, sql, parameters);
            if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                throw new InvalidOperationException("Ticket is no longer in this register.");
            return true;
        }));

    private async Task UpdateTicket(string success, Func<Task> update)
    {
        refresh.Enabled = false;
        UpdateActions();
        try
        {
            await update();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
            return;
        }
        finally
        {
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                UpdateActions();
            }
        }
        if (!IsDisposed) await LoadTickets(success);
    }

    private async Task LoadBulkStaff()
    {
        try
        {
            var rows = await LocalQuery.RunAsync(async db =>
                await LocalQuery.HasColumnAsync(db, "ERP_Users", "is_active").ConfigureAwait(false)
                    ? await LocalQuery.ReadAsync(db, """
                        SELECT username FROM ERP_Users
                        WHERE role NOT IN ('parent', 'student') AND COALESCE(is_active,1)=1 ORDER BY username
                        """).ConfigureAwait(false)
                    : new DataTable());
            if (IsDisposed) return;
            foreach (DataRow row in rows.Rows)
            {
                string name = LocalQuery.Text(row, "username");
                if (name.Length > 0) bulkAssignee.Items.Add(new RadListDataItem(name) { Value = name });
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            // Assignment choices are optional on installations without staff metadata.
        }
    }

    private async void BulkApplyClicked(object? sender, EventArgs e)
    {
        if (!bulkApply.Enabled) return;
        string nextStatus = Convert.ToString(bulkStatus.SelectedValue) ?? "";
        string assignee = Convert.ToString(bulkAssignee.SelectedValue) ?? "";
        if (nextStatus.Length == 0 && assignee.Length == 0)
        {
            feedback.Text = "Select a bulk status or assignee.";
            return;
        }

        tickets.EndEdit();
        int[] ids = tickets.Rows.Where(row => row.IsVisible && row.Cells["Pick"].Value is true &&
            Convert.ToString(row.Cells["Status"].Value) != "archived")
            .Select(row => Convert.ToInt32(row.Cells["ID"].Value)).ToArray();
        if (ids.Length == 0)
        {
            feedback.Text = "Select at least one ticket.";
            return;
        }
        string[] names = ids.Select((_, index) => $"ticket{index}").ToArray();
        string placeholders = string.Join(",", names.Select(name => "@" + name));
        string changes = nextStatus == "archived"
            ? "status='archived', archived_at=NOW()"
            : assignee.Length == 0
                ? "status=@status, resolution_notes='', closure_reason='', resolved_at=IF(@status IN ('resolved','closed'),NOW(),NULL)"
                : "assigned_to=@assignee, status=COALESCE(NULLIF(@status,''),NULLIF(status,''),'open'), resolved_at=IF(status IN ('resolved','closed'),NOW(),NULL)";
        var parameters = names.Select((name, index) => (name, (object)ids[index]))
            .Concat(new[] { ("status", (object)nextStatus), ("assignee", (object)assignee) }).ToArray();
        string selection = $"id IN ({placeholders}) AND COALESCE(status,'open')<>'archived'";
        string sql = $"UPDATE grievance_tickets SET {changes} WHERE {selection}";
        string success = ids.Length == 1 ? "Updated 1 ticket" : $"Updated {ids.Length} tickets";
        if (assignee.Length == 0 || nextStatus == "archived")
            await UpdateTicket(sql, success, parameters);
        else
            await UpdateTicket(success, () => AssignTickets(sql, selection, parameters));
    }

    private static Task AssignTickets(string sql, string selection, (string Name, object Value)[] parameters) =>
        LocalQuery.RunAsync(async db =>
        {
            await GrievanceTicketSaveData.EnsureGrievanceNotificationTables(db, hasParent: true).ConfigureAwait(false);
            using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
            using var change = LocalQuery.Command(db, sql, parameters);
            change.Transaction = tx;
            if (await change.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                throw new InvalidOperationException("Tickets are no longer in this register.");

            using var read = LocalQuery.Command(db, $"""
                SELECT stud_id,parent_username,title,status,assigned_to,resolution_notes
                FROM grievance_tickets WHERE {selection}
                """, parameters);
            read.Transaction = tx;
            var rows = new DataTable();
            using (var reader = await read.ExecuteReaderAsync().ConfigureAwait(false))
                rows.Load(reader);
            foreach (DataRow row in rows.Rows)
            {
                string status = LocalQuery.Text(row, "status");
                await GrievanceTicketSaveData.AddGrievanceNotifications(tx, LocalQuery.Text(row, "stud_id").Trim(),
                    LocalQuery.Text(row, "parent_username").Trim(), LocalQuery.Text(row, "title"), status,
                    LocalQuery.Text(row, "assigned_to"), status == "resolved" ? LocalQuery.Text(row, "resolution_notes").Trim() : "")
                    .ConfigureAwait(false);
            }
            tx.Commit();
            return true;
        });

    private void TicketChanged(object? sender, CurrentRowChangedEventArgs e)
    {
        ShowDetails();
        string saved = tickets.CurrentRow is GridViewDataRowInfo row && tickets.Columns.Contains("resolution_notes")
            ? Convert.ToString(row.Cells["resolution_notes"].Value) ?? "" : "";
        closureNote.Text = saved.Length == 0 ? "Resolved and communicated." : saved;
        UpdateActions();
    }

    private void UpdateActions()
    {
        bool available = refresh.Enabled && tickets.CurrentRow is GridViewDataRowInfo && tickets.Columns.Contains("Status");
        bool archived = available && Convert.ToString(tickets.CurrentRow.Cells["Status"].Value) == "archived";
        bulkApply.Enabled = refresh.Enabled && tickets.Columns.Contains("Status") &&
            tickets.Rows.Any(row => row.IsVisible && Convert.ToString(row.Cells["Status"].Value) != "archived");
        report.Enabled = exportCsv.Enabled = refresh.Enabled && tickets.Rows.Any(row => row.IsVisible);
        newTicket.Enabled = refresh.Enabled;
        editTicket.Enabled = available && !archived;
        supportRecord.Enabled = available && !archived && !string.IsNullOrWhiteSpace(Convert.ToString(tickets.CurrentRow.Cells["Student"].Value));
        viewTicket.Enabled = deleteTicket.Enabled = available;
        archive.Enabled = available && !archived;
        restore.Enabled = available && archived;
        closeTicket.Enabled = reopen.Enabled = closureNote.Enabled = available && !archived;
    }

    private void ShowDetails() =>
        description.Text = tickets.CurrentRow is GridViewDataRowInfo row && tickets.Columns.Contains("Description")
            ? Convert.ToString(row.Cells["Description"].Value) ?? "" : "";
}
