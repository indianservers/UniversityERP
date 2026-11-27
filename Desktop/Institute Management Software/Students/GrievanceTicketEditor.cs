using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceTicketEditor : RadForm
{
    private readonly DataTable? students;
    private readonly Dictionary<string, string>? initial;
    private readonly Func<Dictionary<string, string>, Task>? saveTicket;
    private bool initializing;
    private bool saving;

    public GrievanceTicketEditor() => InitializeComponent();

    internal GrievanceTicketEditor(DataTable students, Dictionary<string, string>? initial, Func<Dictionary<string, string>, Task> save)
        : this()
    {
        this.students = students;
        this.initial = initial;
        saveTicket = save;
        if (initial != null && initial.TryGetValue("id", out string ticketId)) Text = $"Edit ticket #{ticketId}";
    }

    private async void EditorShown(object? sender, EventArgs e)
    {
        if (students == null) return;
        initializing = true;
        SetOptions(course, "Select Class", StudentValues("Course", _ => true).Select(Label).ToArray());
        SetOptions(complainantType, "", ("student", "Student"), ("parent", "Parent"), ("staff", "Staff"));
        SetOptions(category, "Select Category", ("bullying", "Bullying"), ("discipline", "Discipline"), ("hostel", "Hostel"),
            ("transport", "Transport"), ("fees", "Fees"), ("academic", "Academic"), ("safety", "Safety"),
            ("facilities", "Facilities"), ("other", "Other"));
        SetOptions(department, "Select Department", ("academics", "Academics"), ("administration", "Administration"),
            ("transport", "Transport"), ("hostel", "Hostel"), ("fees", "Fees"), ("facilities", "Facilities"), ("safety", "Safety"));
        SetOptions(priority, "", ("low", "Low"), ("medium", "Medium"), ("high", "High"), ("critical", "Critical"));
        SetOptions(status, "", ("open", "Open"), ("in_progress", "In Progress"), ("resolved", "Resolved"), ("closed", "Closed"));
        SetOptions(assignee, "Unassigned");
        SetOptions(sourceChannel, "", ("admin_console", "Admin Console"), ("parent_app", "Parent App"), ("email", "Email"),
            ("walk_in", "Walk-in"), ("phone", "Phone"));
        SetOptions(escalation, "None", ("class_teacher", "Class Teacher"), ("hod", "HOD"), ("principal", "Principal"), ("management", "Management"));
        SetOptions(closureReason, "Not applicable", ("resolved", "Resolved"), ("duplicate", "Duplicate"), ("invalid", "Invalid complaint"),
            ("withdrawn", "Withdrawn by complainant"), ("no_response", "No response"));
        SetOptions(template, "Select Template", ("received", "Complaint received"), ("progress", "Action in progress"),
            ("resolved", "Resolution shared"), ("meeting", "Meeting requested"));
        student.NullText = "Optional student link";
        RestoreFields();
        await LoadAssignees();
    }

    private async Task LoadAssignees()
    {
        try
        {
            var staff = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "ERP_Users", "is_active").ConfigureAwait(false)) return new DataTable();
                return await LocalQuery.ReadAsync(db, """
                    SELECT username FROM ERP_Users
                    WHERE role NOT IN ('parent', 'student') AND COALESCE(is_active,1)=1 ORDER BY username
                    """).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            string selected = Selected(assignee);
            SetOptions(assignee, "Unassigned", staff.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "username"))
                .Where(value => value.Length > 0).Distinct(StringComparer.Ordinal).Select(Label).ToArray());
            Pick(assignee, selected);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            // Keep the current choice when staff metadata is unavailable.
        }
    }

    private void RestoreFields()
    {
        initializing = true;
        string Get(string key, string fallback = "") =>
            initial != null && initial.TryGetValue(key, out var value) && value.Length != 0 ? value : fallback;
        string selectedStudent = Get("stud_id");
        var linkedStudent = students?.Rows.Cast<DataRow>().FirstOrDefault(row =>
            LocalQuery.Text(row, "Student ID").Equals(selectedStudent, StringComparison.OrdinalIgnoreCase));
        Pick(course, linkedStudent == null ? Get("course") : LocalQuery.Text(linkedStudent, "Course"));
        LoadSections(linkedStudent == null ? Get("section") : LocalQuery.Text(linkedStudent, "Section"));
        BindStudents(selectedStudent);
        parentUsername.Text = Get("parent_username");
        complainantName.Text = Get("complainant_name");
        title.Text = Get("title");
        subCategory.Text = Get("sub_category");
        description.Text = Get("description");
        resolutionNotes.Text = Get("resolution_notes");
        internalNotes.Text = Get("internal_notes");
        Pick(complainantType, Get("complainant_type", "student"));
        Pick(category, Get("category"));
        Pick(department, Get("department"));
        Pick(priority, Get("priority", "medium"));
        Pick(status, Get("status", "open"));
        Pick(assignee, Get("assigned_to"));
        Pick(sourceChannel, Get("source_channel", "admin_console"));
        Pick(escalation, Get("escalation_level"));
        Pick(closureReason, Get("closure_reason"));
        Pick(template, "");
        TemplateChanged(null, EventArgs.Empty);
        RestoreDate(dateFiled, Get("date_filed"));
        RestoreDate(dueDate, Get("due_date"));
        RestoreDate(followUpDate, Get("follow_up_date"));
        feedback.Text = "";
        initializing = false;
    }

    private static (string Value, string Caption) Label(string value) => (value, value);

    private string[] StudentValues(string field, Func<DataRow, bool> filter) =>
        students?.Rows.Cast<DataRow>().Where(filter).Select(row => LocalQuery.Text(row, field))
            .Where(value => value.Length != 0).Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(value => value, StringComparer.CurrentCultureIgnoreCase).ToArray() ?? [];

    private static void SetOptions(RadDropDownList list, string empty, params (string Value, string Caption)[] items)
    {
        list.Items.Clear();
        if (empty.Length != 0) list.Items.Add(new RadListDataItem(empty) { Value = "" });
        foreach (var (value, caption) in items) list.Items.Add(new RadListDataItem(caption) { Value = value });
        list.SelectedIndex = 0;
    }

    private static string Selected(RadDropDownList list) => Convert.ToString(list.SelectedValue) ?? "";

    private static void Pick(RadDropDownList list, string value)
    {
        if (value.Length > 0 && !list.Items.Any(item => string.Equals(Convert.ToString(item.Value), value, StringComparison.Ordinal)))
            list.Items.Add(new RadListDataItem(value) { Value = value });
        list.SelectedValue = value;
    }

    private void LoadSections(string current)
    {
        string selectedCourse = Selected(course);
        SetOptions(section, "Select Section",
            StudentValues("Section", row => LocalQuery.Text(row, "Course") == selectedCourse).Select(Label).ToArray());
        section.Enabled = selectedCourse.Length > 0;
        Pick(section, current);
    }

    private void BindStudents(string current = "")
    {
        if (students == null) return;
        string selectedCourse = Selected(course);
        string selectedSection = Selected(section);
        var rows = students.Clone();
        bool available = selectedCourse.Length > 0 && selectedSection.Length > 0;
        if (available)
        {
            foreach (DataRow row in students.Rows)
                if (LocalQuery.Text(row, "Course") == selectedCourse && LocalQuery.Text(row, "Section") == selectedSection)
                    rows.ImportRow(row);
        }
        student.DataSource = rows;
        student.DisplayMember = "Name";
        student.ValueMember = "Student ID";
        student.EditorControl.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        foreach (string key in new[] { "Course", "Section" })
            if (student.EditorControl.Columns.Contains(key)) student.EditorControl.Columns[key].IsVisible = false;
        student.Enabled = available;
        var match = student.EditorControl.Rows.FirstOrDefault(row =>
            (Convert.ToString(row.Cells["Student ID"].Value) ?? "").Equals(current, StringComparison.OrdinalIgnoreCase));
        student.SelectedIndex = match?.Index ?? -1;
    }

    private void CourseChanged(object? sender, EventArgs e)
    {
        if (initializing) return;
        initializing = true;
        LoadSections("");
        initializing = false;
        BindStudents();
    }

    private void SectionChanged(object? sender, EventArgs e)
    {
        if (!initializing) BindStudents();
    }

    private void TemplateChanged(object? sender, EventArgs e) => templatePreview.Text = Selected(template) switch
    {
        "received" => "Dear Parent, we have received your concern and assigned it to the school team. We will update you after review.",
        "progress" => "Dear Parent, action is in progress on your grievance. The assigned staff member will share the next update soon.",
        "resolved" => "Dear Parent, your grievance has been reviewed and resolved. Please contact the school office if further support is needed.",
        "meeting" => "Dear Parent, we request a short meeting to discuss this grievance and agree on the next action.",
        _ => "Select a template to preview parent communication text."
    };

    private static string DateValue(DateTimePicker picker) =>
        picker.Checked ? picker.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "";

    private static void RestoreDate(DateTimePicker picker, string value)
    {
        bool valid = DateTime.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed)
            && parsed >= picker.MinDate && parsed <= picker.MaxDate;
        if (valid) picker.Value = parsed;
        picker.Checked = valid;
    }

    private void ResetClicked(object? sender, EventArgs e)
    {
        if (!saving && students != null) RestoreFields();
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saveTicket == null || saving) return;
        if (title.Text.Trim().Length == 0)
        {
            feedback.Text = "Ticket title is required.";
            title.Focus();
            return;
        }
        saving = true;
        save.Enabled = false;
        feedback.Text = "";
        try
        {
            await saveTicket(new Dictionary<string, string>
            {
                ["stud_id"] = Convert.ToString(student.SelectedValue) ?? "",
                ["parent_username"] = parentUsername.Text.Trim(),
                ["complainant_name"] = complainantName.Text.Trim(),
                ["complainant_type"] = Selected(complainantType),
                ["category"] = Selected(category),
                ["sub_category"] = subCategory.Text.Trim(),
                ["department"] = Selected(department),
                ["priority"] = Selected(priority),
                ["status"] = Selected(status),
                ["assigned_to"] = Selected(assignee),
                ["source_channel"] = Selected(sourceChannel),
                ["title"] = title.Text.Trim(),
                ["description"] = description.Text.Trim(),
                ["resolution_notes"] = resolutionNotes.Text.Trim(),
                ["internal_notes"] = internalNotes.Text.Trim(),
                ["date_filed"] = DateValue(dateFiled),
                ["due_date"] = DateValue(dueDate),
                ["follow_up_date"] = DateValue(followUpDate),
                ["escalation_level"] = Selected(escalation),
                ["closure_reason"] = Selected(closureReason)
            });
            saving = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) save.Enabled = true;
        }
    }

    private void EditorClosing(object? sender, FormClosingEventArgs e) => e.Cancel = saving;
}
