using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentSupportEditor : RadForm
{
    private readonly Func<Dictionary<string, object>, Task>? saveRecord;
    private bool saving;
    private bool ready;
    private bool editingRecord;
    private bool loadingGrievances;
    private int grievanceRequest;
    private string initialGrievance = "";
    private string initialStudent = "";

    public StudentSupportEditor() => InitializeComponent();

    internal StudentSupportEditor(DataTable students, Dictionary<string, object>? initial, Func<Dictionary<string, object>, Task> save)
        : this()
    {
        saveRecord = save;
        InitializeChoices();
        student.DataSource = students;
        student.DisplayMember = "Name";
        student.ValueMember = "Student ID";
        student.EditorControl.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        student.SelectedIndex = -1;
        meetingDate.Value = DateTime.Today;
        if (initial != null) LoadRecord(initial);
    }

    private void InitializeChoices()
    {
        SetChoices(kind, "meeting", ("meeting", "Meeting"), ("feedback", "Feedback"));
        SetChoices(status, "scheduled", ("scheduled", "Scheduled"), ("completed", "Completed"), ("absent", "Absent"),
            ("rescheduled", "Rescheduled"), ("cancelled", "Cancelled"));
        SetChoices(mode, "in_person", ("in_person", "In Person"), ("phone", "Phone"), ("online", "Online"));
        SetChoices(category, "general", "general", "academic", "attendance", "behaviour", "wellbeing", "appreciation", "other");
        SetChoices(priority, "medium", "low", "medium", "high", "urgent");
        SetChoices(parentResponse, "invited", ("invited", "Invited"), ("confirmed", "Confirmed"), ("declined", "Declined"),
            ("no_response", "No response"));
        SetChoices(attendance, "unmarked", ("unmarked", "Unmarked"), ("present", "Present"), ("absent", "Absent"));
        SetChoices(parentRating, "", ("", "Not recorded"), ("1", "1 — Very dissatisfied"), ("2", "2 — Dissatisfied"),
            ("3", "3 — Neutral"), ("4", "4 — Satisfied"), ("5", "5 — Very satisfied"));
        SetChoices(template, "", ("", "Choose a template"), ("academic", "Academic review"), ("attendance", "Attendance support"),
            ("wellbeing", "Student wellbeing"), ("appreciation", "Appreciation"));
        SetChoices(grievance, "", ("", "None"));
        GridChoices(contactsGrid, "channel", "phone", "email", "in_person", "portal", "other");
        GridChoices(contactsGrid, "result", "contacted", "no_answer", "callback_requested", "message_left", "declined");
        GridChoices(actionsGrid, "status", "open", "in_progress", "awaiting_parent", "completed", "cancelled");
        GridChoices(actionsGrid, "owner_role", "staff", "teacher", "parent", "student");
    }

    private static void GridChoices(RadGridView grid, string name, params string[] choices)
    {
        var column = (GridViewComboBoxColumn)grid.Columns[name];
        column.DisplayMember = "Text";
        column.ValueMember = "Value";
        column.DataSource = choices.Select(value => new { Text = value.Replace('_', ' '), Value = value }).ToList();
    }

    private static void SetChoices(RadDropDownList control, string selected, params string[] choices) =>
        SetChoices(control, selected, choices.Select(choice => (choice, choice)).ToArray());

    private static void SetChoices(RadDropDownList control, string selected, params (string Value, string Text)[] choices)
    {
        control.Items.Clear();
        foreach (var (value, label) in choices) control.Items.Add(new RadListDataItem(label) { Value = value });
        control.SelectedValue = selected;
    }

    private static string Value(object? value) => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
    private static string Field(Dictionary<string, object> fields, string key) =>
        fields.TryGetValue(key, out var value) ? Value(value) : "";

    private void LoadRecord(Dictionary<string, object> fields)
    {
        string Get(string name) => Field(fields, name);
        string id = Get("id");
        editingRecord = id.Length != 0;
        if (editingRecord) Text = $"Update record #{id}";
        initialStudent = Get("stud_id");
        title.Text = Get("title");
        teacher.Text = Get("teacher");
        participants.Text = Get("participants");
        location.Text = Get("location");
        acknowledgedBy.Text = Get("acknowledged_by");
        SetDate(meetingDate, Get("meeting_date"));
        SetDate(nextReview, Get("next_review"));
        SetDate(acknowledgedOn, Get("acknowledged_on"));
        if (TimeSpan.TryParse(Get("start_time"), CultureInfo.InvariantCulture, out var start))
        {
            startTime.Value = DateTime.Today.Add(start);
            startTime.Checked = true;
        }
        if (decimal.TryParse(Get("duration_minutes"), NumberStyles.Integer, CultureInfo.InvariantCulture, out var minutes))
            duration.Value = Math.Max(duration.Minimum, Math.Min(duration.Maximum, minutes));
        foreach (var (list, name) in new[] { (kind, "kind"), (status, "status"), (mode, "mode"), (category, "category"),
            (priority, "priority"), (parentResponse, "parent_response"), (attendance, "attendance"), (parentRating, "parent_rating") })
        {
            string value = Get(name);
            if (value.Length != 0) list.SelectedValue = value;
        }
        initialGrievance = Get("grievance_id");
        agenda.Text = Get("agenda");
        strengths.Text = Get("strengths");
        concerns.Text = Get("concerns");
        parentFeedback.Text = Get("parent_feedback");
        studentFeedback.Text = Get("student_feedback");
        internalNotes.Text = Get("internal_notes");
        parentSummary.Text = Get("parent_summary");
        LoadRows(contactsGrid, fields, "contacts");
        LoadRows(actionsGrid, fields, "actions");
    }

    private static void SetDate(RadDateTimePicker control, string raw)
    {
        if (!DateTime.TryParseExact(raw, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) return;
        control.Value = date;
        if (control.ShowCheckBox) control.Checked = true;
    }

    private static void LoadRows(RadGridView grid, Dictionary<string, object> fields, string key)
    {
        if (!fields.TryGetValue(key, out var raw) || raw is not System.Collections.IEnumerable entries) return;
        foreach (var row in entries.OfType<Dictionary<string, object>>())
        {
            object[] values = grid.Columns.Select(column =>
            {
                string value = Field(row, column.Name);
                if (column.Name == "occurred_at") value = value.Replace('T', ' ');
                if (column.Name == "owner_role" && value.Length == 0) value = "staff";
                return (object)value;
            }).ToArray();
            grid.Rows.Add(values);
        }
    }

    private async void EditorShown(object? sender, EventArgs e)
    {
        var match = student.EditorControl.Rows.FirstOrDefault(row =>
            Value(row.Cells["Student ID"].Value).Equals(initialStudent, StringComparison.OrdinalIgnoreCase));
        student.SelectedIndex = match?.Index ?? -1;
        ready = true;
        await Task.WhenAll(LoadGrievances(initialGrievance), LoadStaffSuggestions());
    }

    private async Task LoadStaffSuggestions()
    {
        try
        {
            var staff = await LocalQuery.RunAsync(async connection =>
            {
                if (!await LocalQuery.HasColumnAsync(connection, "ERP_Users", "is_active").ConfigureAwait(false))
                    return new DataTable();
                return await LocalQuery.ReadAsync(connection, """
                    SELECT username FROM ERP_Users
                    WHERE role NOT IN ('parent', 'student') AND COALESCE(is_active, 1)=1
                    ORDER BY username
                    """).ConfigureAwait(false);
            });
            if (IsDisposed || staff.Rows.Count == 0) return;
            var suggestions = new AutoCompleteStringCollection();
            suggestions.AddRange(staff.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "username"))
                .Where(username => username.Length != 0).ToArray());
            teacher.AutoCompleteCustomSource = suggestions;
            teacher.AutoCompleteSource = AutoCompleteSource.CustomSource;
            teacher.AutoCompleteMode = AutoCompleteMode.Suggest;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            // The web filter also leaves suggestions empty when staff metadata is unavailable.
        }
    }

    private async void StudentChanged(object? sender, EventArgs e)
    {
        if (ready) await LoadGrievances("");
    }

    private int? SelectedGrievanceId() =>
        grievanceGrid.CurrentRow is GridViewDataRowInfo row && grievanceGrid.Columns.Contains("ID") &&
        int.TryParse(Value(row.Cells["ID"].Value), out var id) ? id : null;

    private void GrievanceSelectionChanged(object? sender, CurrentRowChangedEventArgs e) =>
        openGrievance.Enabled = SelectedGrievanceId().HasValue;

    private async void OpenGrievanceClicked(object? sender, EventArgs e)
    {
        if (SelectedGrievanceId() is not int ticketId) return;
        using var register = new GrievanceManagement(ticketId, Value(student.SelectedValue));
        register.ShowDialog(this);
        await LoadGrievances(Value(grievance.SelectedValue));
    }

    private async Task LoadGrievances(string selected)
    {
        int request = ++grievanceRequest;
        grievanceGrid.DataSource = null;
        grievanceStatus.Text = "Select a student to see their existing tickets.";
        string id = Value(student.SelectedValue);
        if (selected.Length == 0)
            SetChoices(grievance, "", ("", "None"));
        else
            SetChoices(grievance, selected, ("", "None"), (selected, $"#{selected} (linked ticket)"));
        loadingGrievances = id.Length != 0;
        if (!loadingGrievances) return;
        grievanceStatus.Text = "Loading tickets...";
        try
        {
            var rows = await LocalQuery.RunAsync(async connection =>
            {
                if (!await LocalQuery.HasColumnAsync(connection, "grievance_tickets", "id").ConfigureAwait(false)) return new DataTable();
                return await LocalQuery.ReadAsync(connection, """
                    SELECT id AS ID, title AS Title, description AS Description, status AS Status,
                        COALESCE(NULLIF(assigned_to,''),'Unassigned') AS Assignee,
                        DATE_FORMAT(due_date,'%Y-%m-%d') AS Due
                    FROM grievance_tickets
                    WHERE stud_id=@student AND (COALESCE(status, 'open') <> 'archived' OR id=@retained)
                    ORDER BY CASE WHEN status = 'resolved' THEN 1 ELSE 0 END, updated_at DESC, id DESC
                    """, ("student", id), ("retained", editingRecord && selected == initialGrievance && int.TryParse(selected, out int retained) ? (object)retained : DBNull.Value)).ConfigureAwait(false);
            });
            if (IsDisposed || request != grievanceRequest) return;
            var choices = new List<(string Value, string Text)> { ("", "None") };
            foreach (DataRow row in rows.Rows)
            {
                string ticket = LocalQuery.Text(row, "ID");
                string status = LocalQuery.Text(row, "Status");
                choices.Add((ticket, status == "archived" ? $"#{ticket} (archived linked ticket)"
                    : $"#{ticket} {LocalQuery.Text(row, "Title")} ({status})"));
            }
            if (selected.Length != 0 && !choices.Any(choice => choice.Value == selected))
                selected = "";
            if (rows.Columns.Contains("Status"))
            {
                foreach (DataRow row in rows.Select("Status = 'archived'"))
                    rows.Rows.Remove(row);
            }
            SetChoices(grievance, selected, choices.ToArray());
            grievanceGrid.DataSource = rows;
            grievanceStatus.Text = rows.Rows.Count == 0 ? "No active grievances for this student." : "";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && request == grievanceRequest)
            {
                grievanceStatus.Text = error.Message;
            }
        }
        finally
        {
            if (request == grievanceRequest) loadingGrievances = false;
        }
    }

    private void TemplateChanged(object? sender, EventArgs e)
    {
        string chosen = Value(template.SelectedValue);
        string? content = chosen switch
        {
            "academic" => "Celebrate recent progress\nReview subject performance\nDiscuss learning difficulties\nAgree home and school support\nSet a review date",
            "attendance" => "Review attendance and punctuality\nUnderstand barriers\nAgree attendance support\nAssign actions and a review date",
            "wellbeing" => "Discuss student strengths and wellbeing\nListen to parent and student concerns\nAgree support and responsible staff\nSet a confidential review date",
            "appreciation" => "Celebrate achievements\nCollect parent and student feedback\nDiscuss next learning goals\nAgree enrichment opportunities",
            _ => null
        };
        if (content == null) return;
        if (agenda.Text.Trim().Length != 0 && MessageBox.Show(this, "Replace the current agenda with this template?",
            Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        agenda.Text = content.Replace("\n", Environment.NewLine);
        category.SelectedValue = chosen;
    }

    private void AddContactClicked(object? sender, EventArgs e)
    {
        if (contactsGrid.Rows.Count >= 100) { message.Text = "A record may have at most 100 contact attempts."; return; }
        AddRow(contactsGrid, DateTime.Now.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture), "phone", "contacted", "");
    }

    private void AddActionClicked(object? sender, EventArgs e)
    {
        if (actionsGrid.Rows.Count >= 50) { message.Text = "A record may have at most 50 agreed actions."; return; }
        AddRow(actionsGrid, "", "", "", "open", "", "staff", "");
    }

    private static void AddRow(RadGridView grid, params object[] values)
    {
        grid.EndEdit();
        int index = grid.Rows.Add(values);
        grid.CurrentRow = grid.Rows[index];
        grid.CurrentColumn = grid.Columns[0];
        grid.Focus();
    }

    private void RemoveContactClicked(object? sender, EventArgs e) => RemoveRow(contactsGrid);
    private void RemoveActionClicked(object? sender, EventArgs e) => RemoveRow(actionsGrid);

    private static void RemoveRow(RadGridView grid)
    {
        grid.EndEdit();
        if (grid.CurrentRow is GridViewDataRowInfo row) grid.Rows.Remove(row);
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saveRecord == null || saving) return;
        if (loadingGrievances)
        {
            message.Text = "Wait for the linked grievances to load.";
            return;
        }
        saving = true;
        save.Enabled = false;
        message.Text = "";
        try
        {
            await saveRecord(BuildPayload());
            saving = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) message.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) save.Enabled = true;
        }
    }

    private void EditorClosing(object? sender, FormClosingEventArgs e) => e.Cancel = saving;

    private Dictionary<string, object> BuildPayload()
    {
        string studentId = Value(student.SelectedValue);
        if (studentId.Length == 0 || title.Text.Trim().Length == 0 || teacher.Text.Trim().Length == 0)
            throw new InvalidOperationException("Student, title and teacher are required");
        if (startTime.Checked && startTime.Value.Hour * 60 + startTime.Value.Minute + duration.Value >= 1440)
            throw new InvalidOperationException("Meeting must finish before midnight");
        if ((acknowledgedBy.Text.Trim().Length > 0) != acknowledgedOn.Checked)
            throw new InvalidOperationException("Parent acknowledgement requires both a name and date");
        if (Value(status.SelectedValue) == "absent" && Value(attendance.SelectedValue) == "present")
            throw new InvalidOperationException("Absent meetings cannot have present attendance");

        var actions = GridRows(actionsGrid);
        foreach (var row in actions)
        {
            if (Field(row, "text").Length == 0 || Field(row, "owner").Length == 0)
                throw new InvalidOperationException("Action and owner are required");
            if (!DateTime.TryParseExact(Field(row, "due_date"), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                throw new InvalidOperationException("Enter each action due date as YYYY-MM-DD.");
            if (Field(row, "status") == "completed" && Field(row, "outcome").Length == 0)
                throw new InvalidOperationException("Add an outcome for each completed action.");
        }
        var contacts = GridRows(contactsGrid);
        foreach (var row in contacts)
        {
            string date = Field(row, "occurred_at").Replace('T', ' ');
            if (!DateTime.TryParseExact(date, new[] { "yyyy-MM-dd HH:mm", "yyyy-MM-dd HH:mm:ss" }, CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var occurred))
                throw new InvalidOperationException("Enter contact date and time as YYYY-MM-DD HH:mm.");
            if (Field(row, "notes").Length == 0) throw new InvalidOperationException("Contact notes are required");
            row["occurred_at"] = occurred.ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture);
        }

        return new Dictionary<string, object>
        {
            ["stud_id"] = studentId,
            ["title"] = title.Text,
            ["meeting_date"] = DateValue(meetingDate),
            ["teacher"] = teacher.Text,
            ["participants"] = participants.Text,
            ["next_review"] = nextReview.Checked ? DateValue(nextReview) : null!,
            ["kind"] = Value(kind.SelectedValue),
            ["status"] = Value(status.SelectedValue),
            ["mode"] = Value(mode.SelectedValue),
            ["grievance_id"] = NumberOrNull(grievance.SelectedValue)!,
            ["start_time"] = startTime.Checked ? startTime.Value.ToString("HH:mm", CultureInfo.InvariantCulture) : null!,
            ["duration_minutes"] = Convert.ToInt32(duration.Value),
            ["location"] = location.Text,
            ["category"] = Value(category.SelectedValue),
            ["priority"] = Value(priority.SelectedValue),
            ["parent_response"] = Value(parentResponse.SelectedValue),
            ["attendance"] = Value(attendance.SelectedValue),
            ["acknowledged_by"] = acknowledgedBy.Text,
            ["acknowledged_on"] = acknowledgedOn.Checked ? DateValue(acknowledgedOn) : null!,
            ["parent_rating"] = NumberOrNull(parentRating.SelectedValue)!,
            ["agenda"] = agenda.Text,
            ["strengths"] = strengths.Text,
            ["concerns"] = concerns.Text,
            ["parent_feedback"] = parentFeedback.Text,
            ["student_feedback"] = studentFeedback.Text,
            ["internal_notes"] = internalNotes.Text,
            ["parent_summary"] = parentSummary.Text,
            ["actions"] = actions,
            ["contacts"] = contacts
        };
    }

    private static List<Dictionary<string, object>> GridRows(RadGridView grid)
    {
        grid.EndEdit();
        return grid.Rows.OfType<GridViewDataRowInfo>().Select(row => grid.Columns.ToDictionary(column => column.Name,
            column => (object)Value(row.Cells[column.Name].Value).Trim())).ToList();
    }

    private static string DateValue(RadDateTimePicker date) => date.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static int? NumberOrNull(object? value) =>
        int.TryParse(Value(value), NumberStyles.Integer, CultureInfo.InvariantCulture, out int number) ? number : null;
}
