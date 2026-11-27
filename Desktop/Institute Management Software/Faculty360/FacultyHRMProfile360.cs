using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyHRMProfile360 : RadForm
{
    private string requestedFacultyId = "";
    private bool rosterLoaded;
    private bool loadingProfile;

    public FacultyHRMProfile360()
    {
        InitializeComponent();
        Load += LoadFacultyList;
        faculty.SelectedIndexChanged += SelectionChanged;
        load.Click += LoadClick;
    }

    private async void LoadFacultyList(object? sender, EventArgs e)
    {
        try
        {
            var records = await FacultyManagementData.LoadAsync();
            if (IsDisposed) return;
            foreach (DataRow row in records.Rows)
            {
                string id = LocalQuery.Text(row, "Facultyid");
                if (id.Length > 0)
                    faculty.Items.Add(new RadListDataItem($"{LocalQuery.Text(row, "FullName")} ({id})", row));
            }
            feedback.Text = faculty.Items.Count > 1 ? "Select a faculty member." : "No faculty records found.";
            rosterLoaded = true;
            await OpenRequestedFacultyAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
    }

    private void SelectionChanged(object? sender, EventArgs e)
    {
        load.Enabled = faculty.SelectedValue is DataRow;
        ClearProfile();
        feedback.Text = load.Enabled ? "Click Load Profile 360." : "Select a faculty member.";
    }

    private void ClearProfile()
    {
        metrics.Text = "";
        attendanceTitle.Text = "Recent Attendance";
        identity.Text = roles.Text = payroll.Text = "";
        foreach (var grid in new[] { attendance, leave, documents, performance, timeline }) grid.DataSource = null;
    }

    internal async Task OpenFacultyAsync(string id)
    {
        requestedFacultyId = id;
        await OpenRequestedFacultyAsync();
    }

    private async Task OpenRequestedFacultyAsync()
    {
        if (!rosterLoaded || loadingProfile || requestedFacultyId.Length == 0 || IsDisposed) return;
        string id = requestedFacultyId;
        requestedFacultyId = "";
        var item = faculty.Items.FirstOrDefault(candidate => candidate.Value is DataRow row &&
            LocalQuery.Text(row, "Facultyid") == id);
        if (item == null)
        {
            feedback.Text = "Faculty record no longer exists.";
            return;
        }
        faculty.SelectedItem = item;
        await LoadProfileAsync();
    }

    private async void LoadClick(object? sender, EventArgs e) => await LoadProfileAsync();

    private async Task LoadProfileAsync()
    {
        if (loadingProfile || faculty.SelectedValue is not DataRow person) return;
        loadingProfile = true;
        load.Enabled = faculty.Enabled = false;
        feedback.Text = "Loading faculty snapshot…";
        try
        {
            string id = LocalQuery.Text(person, "Facultyid");
            var registry = await FacultyManagementData.LoadAsync();
            var current = registry.Rows.Cast<DataRow>().FirstOrDefault(row => LocalQuery.Text(row, "Facultyid") == id);
            if (current == null) throw new InvalidOperationException("Faculty not found. Reopen the list to refresh the roster.");
            var snapshot = await FacultyHRMProfile360Data.ReadAsync(id, DateTime.Today);
            if (IsDisposed) return;
            ShowProfile(current, snapshot);
            feedback.Text = $"{LocalQuery.Text(current, "FullName")} · Read-only local snapshot";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) { ClearProfile(); feedback.Text = error.Message; }
        }
        finally
        {
            loadingProfile = false;
            if (!IsDisposed) load.Enabled = faculty.Enabled = true;
        }
        await OpenRequestedFacultyAsync();
    }

    private void ShowProfile(DataRow person, FacultyHRMProfile360Data.Snapshot snapshot)
    {
        string Person(string key) => LocalQuery.Text(person, key);
        string List(IEnumerable<string> entries) => string.Join(", ", entries.Where(value => value.Length > 0).Distinct());
        metrics.Text = $"Attendance  {snapshot.Percent:0.##}%       Present days  {snapshot.Present:0.##}       " +
            $"Leave balance  {snapshot.LeaveBalance:0.##}       Documents  {snapshot.Documents.Rows.Count:N0}";
        identity.Text = string.Join(Environment.NewLine,
            $"Faculty ID  {Person("Facultyid")}", $"Name  {Person("FullName")}",
            $"Department  {Person("department")}", $"Designation  {Person("Designation")}",
            $"Teaching type  {Person("Teaching_Nonteaching")}", $"Employment type  {Person("Employment_Type")}",
            $"Mobile  {Person("MobileNo")}", $"Email  {Person("email")}");
        string subjects = List(new[] { Person("PrimarySubject"), Person("SecondarySubject"), Person("SubjectSpecialization") }
            .SelectMany(value => value.Split(',', ';', '|', '/')).Select(value => value.Trim())
            .Concat(snapshot.Performance.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "SubjectTitle")))
            .OrderBy(value => value, StringComparer.CurrentCulture));
        string pairs = List(snapshot.Roles.Rows.Cast<DataRow>()
            .Select(row => $"{LocalQuery.Text(row, "Course")} {LocalQuery.Text(row, "Section")}".Trim()));
        var timetable = snapshot.Timetable.Rows.Cast<DataRow>().Select(row =>
            $"{LocalQuery.Text(row, "Course")} {LocalQuery.Text(row, "Section")} | {LocalQuery.Text(row, "Subject")} | {LocalQuery.Text(row, "Semester")}");
        roles.Text = $"Subjects  {subjects}{Environment.NewLine}Class teacher roles  {pairs}{Environment.NewLine}Timetable{Environment.NewLine}" +
            string.Join(Environment.NewLine, timetable);
        string latest = snapshot.Documents.Rows.Count > 0 ? LocalQuery.Text(snapshot.Documents.Rows[0], "UploadedOn") : "—";
        payroll.Text = $"Additions  {snapshot.Additions:N2}       Deductions  {snapshot.Deductions:N2}       " +
            $"Increments  {snapshot.Increments:N2}       Net adjustment  {snapshot.Additions - snapshot.Deductions:N2}{Environment.NewLine}" +
            $"Paid leave days  {snapshot.PaidLeaveDays:0.##}       LOP days  {snapshot.LossOfPayDays:0.##}{Environment.NewLine}" +
            $"Documents  {snapshot.Documents.Rows.Count:N0}       Needs attention  {snapshot.AttentionDocuments:N0}       Latest upload  {latest}";
        attendance.DataSource = snapshot.Attendance;
        attendanceTitle.Text = $"Recent Attendance · {snapshot.WorkingDays} working days · {snapshot.AttendanceLeaveDays:0.##} leave days";
        leave.DataSource = snapshot.Leave;
        documents.DataSource = snapshot.Documents;
        performance.DataSource = snapshot.Performance;
        timeline.DataSource = BuildTimeline(snapshot);
    }

    private static DataTable BuildTimeline(FacultyHRMProfile360Data.Snapshot snapshot)
    {
        var events = snapshot.Attendance.Rows.Cast<DataRow>().Select(row =>
                (Date: FacultyHRMProfile360Data.Date(row, "Date"), Type: "Attendance", Detail: LocalQuery.Text(row, "Status")))
            .Concat(snapshot.Leave.Rows.Cast<DataRow>().Select(row =>
                (Date: FacultyHRMProfile360Data.Date(row, "AppliedOn") ?? FacultyHRMProfile360Data.Date(row, "FromDate"), Type: "Leave",
                    Detail: $"{LocalQuery.Text(row, "Type")} · {LocalQuery.Text(row, "Status")}")))
            .Concat(snapshot.Documents.Rows.Cast<DataRow>().Select(row =>
                (Date: FacultyHRMProfile360Data.Date(row, "UploadedOn") ?? FacultyHRMProfile360Data.Date(row, "ExpiryDate"),
                    Type: "Document", Detail: LocalQuery.Text(row, "Title"))))
            .Concat(snapshot.Performance.Rows.Cast<DataRow>().Select(row =>
                (Date: FacultyHRMProfile360Data.Date(row, "RecordedOn"), Type: "Performance",
                    Detail: $"{LocalQuery.Text(row, "Exam")} · {LocalQuery.Text(row, "Course")} {LocalQuery.Text(row, "Section")} · {LocalQuery.Text(row, "SubjectTitle")}")));
        if (snapshot.Additions != 0 || snapshot.Deductions != 0 || snapshot.Increments != 0)
            events = events.Append((null, "Payroll", $"Additions {snapshot.Additions:N2} · Deductions {snapshot.Deductions:N2} · Net {snapshot.Additions - snapshot.Deductions:N2}"));
        var table = new DataTable();
        table.Columns.Add("Date", typeof(DateTime));
        table.Columns.Add("Type");
        table.Columns.Add("Detail");
        foreach (var item in events.OrderByDescending(item => item.Date).Take(20))
            table.Rows.Add((object?)item.Date ?? DBNull.Value, item.Type, item.Detail);
        return table;
    }
}
