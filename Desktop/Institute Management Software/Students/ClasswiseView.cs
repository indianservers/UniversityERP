using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ClasswiseView : RadForm
{
    private StudentRegistrationSetup.Configuration? configuration;
    private bool busy;
    private int selectionVersion;
    private int comparisonVersion;
    private string lookupStudentId = "";
    private bool searching;

    public ClasswiseView() => InitializeComponent();

    private async void ViewShown(object? sender, EventArgs e)
    {
        try
        {
            configuration = await StudentRegistrationSetup.LoadAsync();
            if (IsDisposed) return;
            year.Text = configuration.Year.Length > 0 ? configuration.Year : "Year unset";
            course.Items.Add("");
            course.Items.AddRange(configuration.Courses);
            course.SelectedIndex = 0;
            course.Enabled = configuration.Courses.Length != 0;
            status.Text = course.Enabled ? "Select a class to load its roster." : "No visible classes are configured.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
    }

    private void CourseChanged(object? sender, EventArgs e)
    {
        section.Items.Clear();
        section.Items.Add("All Sections");
        if (configuration?.Sections.TryGetValue(course.Text, out var sections) == true)
            section.Items.AddRange(sections);
        section.SelectedIndex = 0;
        section.Enabled = section.Items.Count > 1;
        ScopeChanged(sender, e);
    }

    private void ScopeChanged(object? sender, EventArgs e)
    {
        ClearRoster();
        loadRoster.Enabled = !busy && course.Text.Length > 0;
        if (!busy) status.Text = loadRoster.Enabled ? "Load the roster for this selection." : "Select a class to load its roster.";
    }

    private async void LoadClick(object? sender, EventArgs e)
    {
        if (busy || course.Text.Length == 0) return;
        string selectedCourse = course.Text;
        string query = lookupText.Text.Trim();
        string selectedSection = section.SelectedIndex > 0 ? section.Text : "";
        busy = true;
        course.Enabled = section.Enabled = loadRoster.Enabled = lookupStudent.Enabled = rosterStatus.Enabled = false;
        ClearRoster();
        status.Text = "Loading roster…";
        try
        {
            var rows = await LocalQuery.RunAsync(async db =>
            {
                bool hasPhotos = await LocalQuery.HasColumnAsync(db, "studentimages", "Photo").ConfigureAwait(false);
                string photoCheck = hasPhotos
                    ? "(SELECT OCTET_LENGTH(p.Photo) FROM studentimages p WHERE p.Stud_ID=s.Stud_ID ORDER BY p.id DESC LIMIT 1)"
                    : "NULL";
                string photoValue = hasPhotos
                    ? "(SELECT p.Photo FROM studentimages p WHERE p.Stud_ID=s.Stud_ID ORDER BY p.id DESC LIMIT 1)"
                    : "NULL";
                return await LocalQuery.ReadAsync(db, $"""
                    SELECT s.Stud_ID, s.Stud_Name, s.Course, s.Section, s.Sex, s.MobileNumber, s.Father_Name, s.AdmnNo, s.Doj, s.Hostler,
                        COALESCE(s.Deactive,0)<>0 AS Inactive, {photoValue} AS Photo,
                        (TRIM(COALESCE(s.Student_Aadhar_Number,''))='' OR
                            (TRIM(COALESCE(s.PEN,''))='' AND TRIM(COALESCE(s.APAAR_Number,''))='')) AS MissingDocuments,
                        COALESCE({photoCheck},0)=0 AS NoPhoto,
                        COALESCE(NULLIF(CONCAT_WS(', ', NULLIF(TRIM(s.Res_Door_no),''), NULLIF(TRIM(s.Res_Street),''), NULLIF(TRIM(s.Res_City),'')),''),'Not provided') AS Address
                    FROM studfulldetails s
                    WHERE s.Course=@course AND (@section='' OR s.Section=@section)
                      AND (@query='' OR LOCATE(@query, CONCAT_WS(' ', s.Stud_ID, s.AdmnNo, s.Stud_Name, s.MobileNumber))>0)
                    ORDER BY s.Stud_Name, s.Stud_ID
                    """, ("@course", selectedCourse), ("@section", selectedSection), ("@query", query)).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            SummarizeSignals(rows);
            rosterRows = rows;
            ApplyRosterStatus();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                course.Enabled = loadRoster.Enabled = lookupStudent.Enabled = rosterStatus.Enabled = true;
                section.Enabled = section.Items.Count > 1;
                UpdateCompareAction();
            }
        }
    }

    private static void SummarizeSignals(DataTable rows)
    {
        rows.Columns.Add("Signals");
        rows.Columns.Add("RosterStatus");
        rows.Columns.Add("DocumentsPending", typeof(bool));
        DateTime today = DateTime.Today;
        foreach (DataRow row in rows.Rows)
        {
            var signals = new List<string>();
            bool incomplete = Convert.ToBoolean(row["MissingDocuments"]);
            bool noPhoto = Convert.ToBoolean(row["NoPhoto"]);
            row["DocumentsPending"] = incomplete;
            row["RosterStatus"] = Convert.ToBoolean(row["Inactive"]) ? "Inactive" : "Active";
            if (incomplete) signals.Add("Missing Documents");
            if (noPhoto) signals.Add("No Photo");
            if (new[] { "1", "true", "yes", "y", "hostel" }.Contains(LocalQuery.Text(row, "Hostler").Trim(), StringComparer.OrdinalIgnoreCase))
                signals.Add("Hostel");
            if (DateTime.TryParse(LocalQuery.Text(row, "Doj"), CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime joined) &&
                joined.Date >= today.AddDays(-45) && joined.Date <= today)
            {
                signals.Add("New Admission");
            }
            row["Signals"] = string.Join(", ", signals);
        }
    }

    private DataRow? SelectedStudent => roster.DataSource is DataView { Count: > 0 }
        ? (roster.CurrentRow?.DataBoundItem as DataRowView)?.Row : null;

    private void ClearRoster()
    {
        CloseComparisonClick(this, EventArgs.Empty);
        roster.DataSource = null;
        rosterRows = null;
        ShowRosterPanel(0);
        checkedStudents.Clear();
        ClearRosterPhotos();
        UpdateRosterSummary();
        ClearSelection();
        UpdateCompareAction();
    }

    private void ClearSelection()
    {
        selectionVersion++;
        lookupStudentId = "";
        SetPhoto(null);
        openProfile.Enabled = false;
        previousStudent.Enabled = nextStudent.Enabled = false;
        identity.Text = "Select a student to see details.";
    }

    private async void RosterSelectionChanged(object? sender, CurrentRowChangedEventArgs e)
    {
        lookupStudentId = "";
        UpdateNavigation();
        UpdateCompareAction();
        await ShowSelectedStudentAsync(SelectedStudent);
    }

    private async Task ShowSelectedStudentAsync(DataRow? row)
    {
        int version = ++selectionVersion;
        SetPhoto(null);
        openProfile.Enabled = row != null;
        if (row == null)
        {
            identity.Text = "Select a student to see details.";
            return;
        }
        string id = LocalQuery.Text(row, "Stud_ID");
        string ClassLabel() => string.Join(" / ", new[] { Detail("Course"), Detail("Section") }.Where(value => value.Length != 0));
        string Detail(string column) => row.Table.Columns.Contains(column) ? LocalQuery.Text(row, column) : "";
        var details = new (string Label, string Value)[]
        {
            ("Class", ClassLabel()), ("Father", Detail("Father_Name")), ("Mother", Detail("Mother_Name")),
            ("Mobile", Detail("MobileNumber")), ("Gender", Detail("Sex")), ("Category", Detail("Category"))
        };
        string address = Detail("Address");
        identity.Text = $"{Detail("Stud_Name")}\nStudent ID  {id}\nAdmission  {Detail("AdmnNo")}\n" +
            string.Join("\n", details.Where(item => item.Value.Length != 0).Select(item => $"{item.Label}  {item.Value}")) +
            $"\n{(address.Length == 0 ? "Address not provided" : address)}";
        try
        {
            byte[]? photo = row.Table.Columns.Contains("Photo") ? FeeService.ReadPhotoBytes(row["Photo"]) : await StudentEditData.LoadPhotoAsync(id);
            if (!IsDisposed && version == selectionVersion) SetPhoto(StudentPhotoImage.Decode(photo));
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == selectionVersion) identity.Text += "\nPhoto unavailable.";
        }
    }

    private void LookupKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        SearchRosterClick(sender, EventArgs.Empty);
    }

    private async void LookupClick(object? sender, EventArgs e)
    {
        if (searching) return;
        string query = lookupText.Text.Trim();
        if (query.Length == 0)
        {
            lookupStatus.Text = "Enter a student ID, admission no, name or mobile.";
            return;
        }
        searching = true;
        lookupStudent.Enabled = false;
        lookupStatus.Text = "Searching…";
        try
        {
            var matches = await SearchStudentData.LookupAsync(query);
            if (IsDisposed) return;
            if (matches.Rows.Count == 0)
            {
                lookupStatus.Text = "No student found.";
                if (lookupStudentId.Length != 0) ClearSelection();
                return;
            }
            var match = matches.Rows[0];
            string id = LocalQuery.Text(match, "Stud_ID");
            lookupStatus.Text = matches.Rows.Count == 1 ? "Student found." : $"{matches.Rows.Count:N0} matches, showing first.";
            var rosterRow = VisibleRows().FirstOrDefault(row => ((DataRowView)row.DataBoundItem)["Stud_ID"].ToString() == id);
            if (rosterRow != null)
            {
                roster.ClearSelection();
                roster.CurrentRow = rosterRow;
                rosterRow.IsSelected = true;
                lookupStudentId = "";
            }
            else
            {
                roster.ClearSelection();
                roster.CurrentRow = null;
                lookupStudentId = id;
            }
            await ShowSelectedStudentAsync(match);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) lookupStatus.Text = error.Message;
        }
        finally
        {
            searching = false;
            if (!IsDisposed) lookupStudent.Enabled = true;
        }
    }

    private GridViewDataRowInfo[] VisibleRows() => roster.ChildRows.OfType<GridViewDataRowInfo>()
        .Where(row => row.DataBoundItem is DataRowView).ToArray();

    private void RosterViewChanged(object? sender, EventArgs e)
    {
        var rows = VisibleRows();
        if (rows.Length == 0) ClearSelection();
        else if (Array.IndexOf(rows, roster.CurrentRow) < 0) roster.CurrentRow = rows[0];
        UpdateNavigation();
        UpdateCompareAction();
        UpdateRosterPager();
    }

    private void UpdateNavigation()
    {
        var rows = VisibleRows();
        int index = Array.IndexOf(rows, roster.CurrentRow);
        previousStudent.Enabled = index > 0;
        nextStudent.Enabled = index >= 0 && index < rows.Length - 1;
        openProfile.Enabled = index >= 0 || lookupStudentId.Length != 0;
    }

    private void PreviousStudentClick(object? sender, EventArgs e) => MoveSelection(-1);
    private void NextStudentClick(object? sender, EventArgs e) => MoveSelection(1);

    private void MoveSelection(int step)
    {
        var rows = VisibleRows();
        int index = Array.IndexOf(rows, roster.CurrentRow);
        int target = index + step;
        if (index >= 0 && target >= 0 && target < rows.Length)
        {
            roster.ClearSelection();
            roster.CurrentRow = rows[target];
            rows[target].IsSelected = true;
        }
    }

    private DataRow[] SelectedComparisonRows() => checkedStudents.Count > 0 && roster.DataSource is DataView view
        ? view.Cast<DataRowView>().Where(row => checkedStudents.Contains(LocalQuery.Text(row.Row, "Stud_ID"))).Select(row => row.Row).ToArray()
        : VisibleRows().Where(row => row.IsSelected).Select(row => ((DataRowView)row.DataBoundItem).Row).ToArray();

    private void RosterSelectionCountChanged(object? sender, EventArgs e) => UpdateCompareAction();

    private void UpdateCompareAction() => compareStudents.Enabled = !busy && !comparisonPanel.Visible &&
        SelectedComparisonRows().Length is >= 2 and <= 5;

    private async void CompareStudentsClick(object? sender, EventArgs e)
    {
        var selected = SelectedComparisonRows();
        if (busy || selected.Length is < 2 or > 5) return;
        int version = ++comparisonVersion;
        string selectedCourse = course.Text;
        comparison.DataSource = null;
        attendanceComparison.DataSource = null;
        feeComparison.DataSource = null;
        parentComparison.DataSource = null;
        profileComparison.DataSource = null;
        followUpComparison.DataSource = null;
        examComparison.DataSource = null;
        comparisonTabs.SelectedPage = comparisonOverviewPage;
        comparisonStatus.Text = "Loading student comparison…";
        comparisonPanel.Visible = true;
        comparisonPanel.BringToFront();
        UpdateCompareAction();
        try
        {
            var (rows, attendanceRows, feeRows, exams, parents, profiles, followUps) = await LocalQuery.RunAsync(async db =>
            {
                var output = new DataTable();
                foreach (string field in new[] { "Student ID", "Name", "Section" }) output.Columns.Add(field);
                output.Columns.Add("Attendance %", typeof(decimal));
                output.Columns.Add("Fees Paid", typeof(decimal));
                output.Columns.Add("Fees Outstanding", typeof(decimal));
                output.Columns.Add("Exam %", typeof(decimal));
                output.Columns.Add("Signals");
                output.Columns.Add("Parent Mobile");
                var attendanceTable = new DataTable();
                attendanceTable.Columns.Add("Student");
                foreach (string field in new[] { "Attendance %", "Working Days", "Present", "Absent" })
                    attendanceTable.Columns.Add(field, typeof(decimal));
                attendanceTable.Columns.Add("Recent Absences");
                var feeTable = new DataTable();
                feeTable.Columns.Add("Student");
                foreach (string field in new[] { "Expected", "Paid", "Concession", "Balance" })
                    feeTable.Columns.Add(field, typeof(decimal));
                feeTable.Columns.Add("Transactions", typeof(int));
                var parentTable = new DataTable();
                foreach (string field in new[] { "Student", "Father", "Mother", "Mobile", "Email", "Address" })
                    parentTable.Columns.Add(field);
                var profileTable = new DataTable();
                foreach (string field in new[] { "Student", "Admission No", "Gender", "Date of Birth", "Category", "PEN / APAAR" })
                    profileTable.Columns.Add(field);
                var followUpTable = new DataTable();
                foreach (string field in new[] { "Student", "Signals", "Action", "Summary" })
                    followUpTable.Columns.Add(field);
                var examRows = new DataTable();
                examRows.Columns.Add("Student ID");
                examRows.Columns.Add("Name");
                examRows.Columns.Add("Exam");
                examRows.Columns.Add("Marks", typeof(decimal));
                examRows.Columns.Add("Maximum", typeof(decimal));
                examRows.Columns.Add("Percentage", typeof(decimal));
                examRows.Columns.Add("Grade");
                examRows.Columns.Add("Section Average %", typeof(decimal));
                examRows.Columns.Add("Papers");
                using var yearQuery = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
                string reportYear = Convert.ToString(await yearQuery.ExecuteScalarAsync().ConfigureAwait(false)) ?? "";
                foreach (var student in selected)
                {
                    string id = LocalQuery.Text(student, "Stud_ID");
                    string studentSection = LocalQuery.Text(student, "Section");
                    var attendance = await StudentProfileAttendance.ReadAsync(db, id, selectedCourse, studentSection).ConfigureAwait(false);
                    var fees = await StudentProfileFees.ReadAsync(db, id).ConfigureAwait(false);
                    var marks = await ClasswiseExamComparison.ReadAsync(db, id, selectedCourse, studentSection, reportYear).ConfigureAwait(false);
                    decimal working = attendance.Months.Sum(month => month.Working);
                    decimal present = attendance.Months.Sum(month => month.Present);
                    decimal? attendanceRate = working > 0 ? Math.Round(100m * present / working, 2) : null;
                    object percentage = (object?)attendanceRate ?? DBNull.Value;
                    string name = LocalQuery.Text(student, "Stud_Name");
                    var personal = await LocalQuery.ReadAsync(db, "SELECT * FROM studfulldetails WHERE Stud_ID=@id LIMIT 1",
                        ("@id", id)).ConfigureAwait(false);
                    if (personal.Rows.Count > 0)
                    {
                        DataRow profile = personal.Rows[0];
                        string ProfileText(string column) => profile.Table.Columns.Contains(column)
                            ? LocalQuery.Text(profile, column).Trim()
                            : "";
                        string address = string.Join(", ", new[] { "Res_Door_no", "Res_Street", "Res_Village", "Res_Mandal", "Res_Dist" }
                            .Select(ProfileText).Where(value => value.Length > 0));
                        string email = ProfileText("EmailId");
                        string category = string.Join(" - ", new[] { ProfileText("Category"), ProfileText("SubCategory") }
                            .Where(value => value.Length > 0));
                        string identifiers = string.Join(" / ", new[] { ProfileText("PEN"), ProfileText("APAAR_Number") }
                            .Where(value => value.Length > 0));
                        profileTable.Rows.Add(name, ProfileText("AdmnNo"), ProfileText("Sex"), ProfileText("DOB"), category, identifiers);
                        parentTable.Rows.Add(name, ProfileText("Father_Name"), ProfileText("Mother_Name"), ProfileText("MobileNumber"),
                            email.Length > 0 ? email : ProfileText("Email"), address.Length > 0 ? address : LocalQuery.Text(student, "Address"));
                    }
                    else
                    {
                        profileTable.Rows.Add(name, LocalQuery.Text(student, "AdmnNo"), LocalQuery.Text(student, "Sex"));
                        parentTable.Rows.Add(name, LocalQuery.Text(student, "Father_Name"), "", LocalQuery.Text(student, "MobileNumber"),
                            "", LocalQuery.Text(student, "Address"));
                    }
                    decimal paid = fees.Dues.Sum(due => due.Paid);
                    decimal balance = fees.Dues.Sum(due => Math.Max(0, due.Balance));
                    attendanceTable.Rows.Add(name, percentage, working, present, attendance.Months.Sum(month => month.Absent),
                        string.Join(", ", (attendance.Absences ?? []).Take(4).Select(absence => absence.Date)));
                    feeTable.Rows.Add(name, fees.Dues.Sum(due => due.Expected), paid, fees.Dues.Sum(due => due.Concession),
                        balance, fees.Payments.Length);
                    decimal? examAverage = marks.Length == 0
                        ? null
                        : Math.Round(marks.Average(exam => exam.Percentage ?? 0m), 1, MidpointRounding.AwayFromZero);
                    string signals = LocalQuery.Text(student, "Signals");
                    if (signals.Length == 0) signals = "Clear";
                    var (action, summary) = DescribeFollowUp(name, attendanceRate ?? 0m, balance, examAverage,
                        Convert.ToBoolean(student["MissingDocuments"]));
                    followUpTable.Rows.Add(name, signals, action, summary);
                    output.Rows.Add(id, name, studentSection, percentage,
                        paid, balance,
                        (object?)examAverage ?? DBNull.Value, signals, LocalQuery.Text(student, "MobileNumber"));
                    if (marks.Length == 0) examRows.Rows.Add(id, name, "No exam data available");
                    foreach (var exam in marks)
                        examRows.Rows.Add(id, name, exam.Name, exam.Total, exam.Maximum, (object?)exam.Percentage ?? DBNull.Value,
                            exam.Grade, (object?)exam.ClassAverage ?? DBNull.Value, exam.Papers);
                }
                return (output, attendanceTable, feeTable, examRows, parentTable, profileTable, followUpTable);
            });
            if (IsDisposed || version != comparisonVersion) return;
            comparison.DataSource = rows;
            attendanceComparison.DataSource = attendanceRows;
            feeComparison.DataSource = feeRows;
            parentComparison.DataSource = parents;
            profileComparison.DataSource = profiles;
            followUpComparison.DataSource = followUps;
            followUpComparison.Columns["Summary"].Width = 420;
            examComparison.DataSource = exams;
            comparisonStatus.Text = $"Comparing {rows.Rows.Count:N0} students";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == comparisonVersion) comparisonStatus.Text = error.Message;
        }
    }

    private static (string Action, string Summary) DescribeFollowUp(string name, decimal attendance,
        decimal balance, decimal? examAverage, bool missingDocuments)
    {
        var actions = new List<string>();
        if (attendance < 75) actions.Add("Attendance follow-up");
        if (balance > 0) actions.Add("Fee reminder");
        if (examAverage < 40) actions.Add("Academic support");
        if (missingDocuments) actions.Add("Documents pending");

        string attendanceTone = attendance switch
        {
            >= 90 => "excellent attendance",
            >= 75 => "steady attendance",
            _ => "attendance below the expected 75% level"
        };
        string feeTone = balance > 0 ? $"fee balance of ₹{balance:N2}" : "no visible fee balance";
        string examTone = examAverage switch
        {
            null => "exam trend will appear after marks load",
            >= 75 => $"strong exam average of {examAverage:0.#}%",
            >= 40 => $"developing exam average of {examAverage:0.#}%",
            _ => $"exam risk with {examAverage:0.#}% average"
        };
        return (actions.Count > 0 ? string.Join(", ", actions) : "No urgent follow-up visible",
            $"{name} has {attendance:0.##}% attendance, {feeTone}, and {examTone}. Overall signal: {attendanceTone}. " +
            "Review parent follow-up if attendance, fee, or marks need support.");
    }

    private void CloseComparisonClick(object? sender, EventArgs e)
    {
        comparisonVersion++;
        comparisonPanel.Visible = false;
        comparison.DataSource = null;
        attendanceComparison.DataSource = null;
        feeComparison.DataSource = null;
        parentComparison.DataSource = null;
        profileComparison.DataSource = null;
        followUpComparison.DataSource = null;
        examComparison.DataSource = null;
        UpdateCompareAction();
    }

    private void OpenProfileClick(object? sender, EventArgs e)
    {
        if (MdiParent is not MainWindow shell) return;
        string id = lookupStudentId.Length != 0 ? lookupStudentId : SelectedStudent is DataRow row ? LocalQuery.Text(row, "Stud_ID") : "";
        if (id.Length != 0) shell.OpenStudentDetails(id);
    }

    private void SetPhoto(Image? image)
    {
        var prior = studentPhoto.Image;
        studentPhoto.Image = image;
        prior?.Dispose();
    }

    private void ViewClosed(object? sender, FormClosedEventArgs e)
    {
        SetPhoto(null);
        ClearRosterPhotos();
    }
}
