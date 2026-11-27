using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class StudentSupport : RadForm
{
    private sealed record SupportRecord(string Id, string Student, string StudentId, string Teacher, string Course,
        string Section, string Title, string Kind, DateTime Date, string Status, string Priority, int Pending, int Overdue, string Detail, int Version, Dictionary<string, object> Fields);
    private SupportRecord[] records = [];
    private string loadedScope = "";
    private bool loading;

    public StudentSupport() => InitializeComponent();

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        SetOptions(scope, ["Active", "Archived", "Trash"]);
        SetOptions(view, ["All records", "Overdue actions", "Meetings", "Student feedback"]);
        SetOptions(group, ["Student", "Teacher", "Classroom"]);
        SetOptions(statusFilter, ["scheduled", "completed", "absent", "rescheduled", "cancelled"], "All statuses");
        SetOptions(priorityFilter, ["low", "medium", "high", "urgent"], "All priorities");
        var context = await MasteringMarksData.LoadContextAsync();
        SetOptions(course, context.Courses, "All classes");
        SetOptions(section, [], "All sections");
        await LoadStudents();
        await LoadRecords();
    });

    private async void CourseChanged(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var classes = Selected(course);
        SetOptions(section, classes.Length == 0 ? [] : await MasteringMarksData.LoadSectionsAsync(classes), "All sections");
    });

    internal static Task<DataTable> LoadStudentChoices() => LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
            SELECT Stud_ID AS 'Student ID', Stud_Name AS 'Name', Father_Name AS 'Father''s name',
                   AdmnNo AS 'Admission number' FROM studfulldetails ORDER BY Stud_Name,Stud_ID
            """));

    private async Task LoadStudents()
    {
        student.DataSource = await LoadStudentChoices();
        student.DisplayMember = "Name";
        student.ValueMember = "Student ID";
        student.EditorControl.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        student.SelectedIndex = -1;
    }

    private async void ApplyClicked(object? sender, EventArgs e) => await RunAsync(LoadRecords);
    private void GroupOrViewChanged(object? sender, EventArgs e) { if (!loading) RenderRecords(); }
    private void ClearStudentClicked(object? sender, EventArgs e) => student.SelectedIndex = -1;

    private async Task LoadRecords()
    {
        DateTime? start = fromDate.Checked ? fromDate.Value.Date : null;
        DateTime? end = toDate.Checked ? toDate.Value.Date : null;
        if (start > end) throw new InvalidOperationException("From date must not be after To date.");
        string register = Selected(scope), activeCourse = Selected(course), activeSection = Selected(section);
        string teacherText = teacher.Text.Trim(), query = search.Text.Trim();
        string studentId = Convert.ToString(student.SelectedValue) ?? "";
        string recordStatus = Selected(statusFilter), priority = Selected(priorityFilter);
        var data = await LocalQuery.RunAsync(async db =>
        {
            if (!await LocalQuery.HasColumnAsync(db, "student_support_records", "id").ConfigureAwait(false))
                return new DataTable();
            bool archived = await LocalQuery.HasColumnAsync(db, "student_support_records", "archived_at").ConfigureAwait(false);
            bool deleted = await LocalQuery.HasColumnAsync(db, "student_support_records", "deleted_at").ConfigureAwait(false);
            if ((!archived && register == "Archived") || (!deleted && register == "Trash")) return new DataTable();
            string version = archived && deleted && await LocalQuery.HasColumnAsync(db, "student_support_records", "version").ConfigureAwait(false)
                ? "r.version" : "0";
            string notesRevision = await LocalQuery.HasColumnAsync(db, "student_support_records", "notes_revision").ConfigureAwait(false)
                ? "r.notes_revision" : "0";
            string responses = await LocalQuery.HasColumnAsync(db, "student_support_responses", "record_id").ConfigureAwait(false)
                ? """
                (SELECT JSON_ARRAYAGG(JSON_OBJECT('audience',p.audience,'username',p.username,'feedback',p.feedback,
                    'parent_rating',p.parent_rating,'parent_response',p.parent_response,
                    'acknowledged_revision',p.acknowledged_revision,'acknowledged_at',p.acknowledged_at))
                 FROM student_support_responses p WHERE p.record_id=r.id)
                """
                : "NULL";
            string lifecycle = register switch
            {
                "Trash" => "r.deleted_at IS NOT NULL",
                "Archived" => "r.archived_at IS NOT NULL" + (deleted ? " AND r.deleted_at IS NULL" : ""),
                _ => (archived ? "r.archived_at IS NULL" : "1=1") + (deleted ? " AND r.deleted_at IS NULL" : "")
            };
            return await LocalQuery.ReadAsync(db, $"""
                SELECT r.id,r.stud_id,r.teacher,r.kind,r.meeting_date,r.status,r.details,
                       s.Stud_Name AS student_name,s.Course AS course,s.Section AS section,{version} AS version,
                       {notesRevision} AS notes_revision, {responses} AS portal_responses
                FROM student_support_records r JOIN studfulldetails s ON s.Stud_ID=r.stud_id
                WHERE {lifecycle} AND (@student='' OR r.stud_id=@student) AND (@teacher='' OR r.teacher=@teacher)
                  AND (@course='' OR s.Course=@course) AND (@section='' OR s.Section=@section)
                  AND (@status='' OR r.status=@status)
                  AND (@priority='' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(r.details,'$.priority')),'medium')=@priority)
                  AND (@query='' OR r.details LIKE @pattern OR s.Stud_Name LIKE @pattern OR r.stud_id LIKE @pattern)
                  AND (@from IS NULL OR r.meeting_date >= @from) AND (@through IS NULL OR r.meeting_date <= @through)
                ORDER BY r.meeting_date DESC,r.id DESC
                """, ("student", studentId), ("teacher", teacherText), ("course", activeCourse), ("section", activeSection),
                ("status", recordStatus), ("priority", priority), ("query", query), ("pattern", $"%{query}%"),
                ("from", (object?)start ?? DBNull.Value), ("through", (object?)end ?? DBNull.Value)).ConfigureAwait(false);
        });
        loadedScope = register;
        records = data.Rows.Cast<DataRow>().Select(ParseRecord).ToArray();
        RenderRecords();
    }

    private static SupportRecord ParseRecord(DataRow row)
    {
        var details = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }
            .Deserialize<Dictionary<string, object>>(LocalQuery.Text(row, "details"));
        string Field(Dictionary<string, object> item, string key, string fallback = "") =>
            item.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? fallback : fallback;
        Dictionary<string, object>[] List(string key) =>
            details.TryGetValue(key, out var raw) && raw is System.Collections.IEnumerable entries
                ? entries.OfType<Dictionary<string, object>>().ToArray() : [];
        var allActions = List("actions");
        var actions = allActions.Where(action => Field(action, "status") is not ("completed" or "cancelled")).ToArray();
        int overdue = actions.Count(action => DateTime.TryParseExact(Field(action, "due_date"), "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var due) && due.Date < DateTime.Today);
        var notes = new List<string>();
        notes.AddRange(new[] { "title", "agenda", "strengths", "concerns", "student_feedback", "parent_summary" }
            .Select(key => Field(details, key)).Where(text => text.Length != 0));
        notes.Add($"Parent: {Field(details, "parent_response", "invited")} · Attendance: {Field(details, "attendance", "unmarked")} · {List("contacts").Length} contact attempts");
        notes.AddRange(allActions.Select(action =>
            $"{Field(action, "text")} — {Field(action, "owner")} · {Field(action, "due_date")} · {Field(action, "status")} {Field(action, "outcome")}".TrimEnd()));

        if (!row.IsNull("portal_responses"))
        {
            var portal = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }
                .Deserialize<Dictionary<string, object>[]>(LocalQuery.Text(row, "portal_responses"));
            foreach (var response in portal.OrderBy(item => Field(item, "audience")).ThenBy(item => Field(item, "username")))
            {
                var parts = new List<string> { $"{Field(response, "audience")} portal · {Field(response, "username")}" };
                string feedbackText = Field(response, "feedback");
                string rating = Field(response, "parent_rating");
                string parentResponse = Field(response, "parent_response");
                if (feedbackText.Length != 0) parts.Add(feedbackText);
                if (rating.Length != 0) parts.Add($"Rating {rating}/5");
                if (parentResponse.Length != 0) parts.Add(parentResponse);
                if (Field(response, "acknowledged_at").Length != 0)
                {
                    string revision = Field(response, "acknowledged_revision");
                    string state = revision == LocalQuery.Text(row, "notes_revision") ? "current" : "notes changed";
                    parts.Add($"Acknowledged revision {revision} ({state})");
                }
                notes.Add(string.Join(" · ", parts));
            }
        }

        return new SupportRecord(LocalQuery.Text(row, "id"), LocalQuery.Text(row, "student_name"), LocalQuery.Text(row, "stud_id"),
            LocalQuery.Text(row, "teacher"), LocalQuery.Text(row, "course"), LocalQuery.Text(row, "section"),
            Field(details, "title"), LocalQuery.Text(row, "kind"), Convert.ToDateTime(row["meeting_date"]), LocalQuery.Text(row, "status"),
            Field(details, "priority", "medium"), actions.Length, overdue, string.Join(Environment.NewLine, notes), Convert.ToInt32(row["version"]), details);
    }

    private void RenderRecords()
    {
        var rows = Selected(view) switch
        {
            "Overdue actions" => records.Where(record => record.Overdue != 0),
            "Meetings" => records.Where(record => record.Kind == "meeting"),
            "Student feedback" => records.Where(record => record.Kind == "feedback"),
            _ => records
        };
        var visible = rows.ToArray();
        var table = new DataTable();
        foreach (string header in new[] { "ID", "Title", "Student", "Teacher", "Class", "Section", "Kind", "Date", "Status", "Priority", "Pending actions" })
            table.Columns.Add(header);
        foreach (var record in visible)
            table.Rows.Add(record.Id, record.Title, $"{record.Student} ({record.StudentId})", record.Teacher, record.Course,
                record.Section, record.Kind, record.Date.ToString("yyyy-MM-dd"), record.Status, record.Priority, record.Pending);
        registry.DataSource = table;
        registry.Columns["ID"].IsVisible = false;
        counts.Text = $"{visible.Length} records · {records.Sum(record => record.Overdue)} overdue actions";
        var summary = new DataTable();
        foreach (string header in new[] { "Group", "Records", "Pending actions" }) summary.Columns.Add(header);
        string mode = Selected(group);
        foreach (var bucket in visible.GroupBy(record => mode switch
                 {
                     "Teacher" => record.Teacher,
                     "Classroom" => $"{record.Course} / {record.Section}",
                     _ => $"{record.Student} ({record.StudentId})"
                 }))
            summary.Rows.Add(bucket.Key, bucket.Count(), bucket.Sum(item => item.Pending));
        groups.DataSource = summary;
        RenderDetail();
    }

    private void RecordChanged(object? sender, CurrentRowChangedEventArgs e) => RenderDetail();

    private void RenderDetail()
    {
        var record = SelectedRecord();
        detail.Text = record?.Detail ?? "";
        history.Enabled = studentDetails.Enabled = record != null;
        bool canChange = record?.Version > 0;
        string register = loadedScope;
        archive.Enabled = canChange && register == "Active";
        restore.Enabled = canChange && register is "Archived" or "Trash";
        trash.Enabled = canChange && register != "Trash";
        editRecord.Enabled = record != null && register == "Active";
        parentSummary.Enabled = record != null;
        calendar.Enabled = record != null && register == "Active" && record.Kind == "meeting" &&
            SupportField(record.Fields, "start_time").Length >= 5;
    }

    private SupportRecord? SelectedRecord()
    {
        string? id = registry.CurrentRow is GridViewDataRowInfo row && registry.Columns.Contains("ID")
            ? Convert.ToString(row.Cells["ID"].Value) : null;
        return records.FirstOrDefault(record => record.Id == id);
    }

    private void StudentDetailsClicked(object? sender, EventArgs e)
    {
        if (SelectedRecord() is SupportRecord record)
            (MdiParent as MainWindow)?.OpenStudentDetails(record.StudentId);
    }

    private void HistoryClicked(object? sender, EventArgs e)
    {
        if (loading || SelectedRecord() is not SupportRecord record || !int.TryParse(record.Id, out int id)) return;
        using var dialog = new StudentSupportHistory(id, record.Title);
        dialog.ShowDialog(this);
    }

    private async Task RunAsync(Func<Task> work)
    {
        if (loading) return;
        loading = true;
        filters.Enabled = false;
        feedback.Text = "";
        try { await work(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException) { feedback.Text = error.Message; }
        finally { loading = false; if (!IsDisposed) filters.Enabled = true; }
    }
}
