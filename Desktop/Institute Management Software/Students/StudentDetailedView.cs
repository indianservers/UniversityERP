using System.Data;
using System.Windows.Forms.DataVisualization.Charting;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentDetailedView : RadForm
{
    private bool busy;
    private StudentProfileMarks.View? marks;

    public StudentDetailedView()
    {
        InitializeComponent();
        ConfigureProfileLayout();
    }
    internal StudentDetailedView(string id) : this()
    {
        studentId.Text = id;
        studentId.ReadOnly = true;
    }

    private sealed record ProfileData(DataTable Personal, DataTable? Academic = null,
        StudentProfileAttendance.View? Attendance = null, StudentProfileMarks.View? Marks = null,
        StudentProfileFees.View? Fees = null, byte[]? Photo = null, DataTable? Insurance = null, DataTable? Contacts = null,
        DataTable? Complaints = null, DataTable? ParentNotices = null, DataTable? SchoolNotices = null,
        DataTable? Queue = null, DataTable? Grievances = null);

    private async void ProfileShown(object? sender, EventArgs e)
    {
        if (!DesignMode && studentId.Text.Length > 0) await LoadProfileAsync();
    }

    private async void LoadProfileClick(object? sender, EventArgs e) => await LoadProfileAsync();

    private async void StudentIdKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        await LoadProfileAsync();
    }

    private async Task LoadProfileAsync()
    {
        if (busy) return;
        string id = studentId.Text.Trim();
        if (id.Length == 0) { feedback.Text = "Enter a student ID."; return; }
        busy = true;
        loadProfile.Enabled = studentId.Enabled = false;
        foreach (Label value in personalValues) value.Text = "";
        SetProfilePresentation("", "", "", "", []);
        academicHistory.DataSource = null;
        academicStatus.Text = "Choose a student to view qualifications.";
        attendanceHistory.DataSource = null;
        attendanceStatus.Text = "Choose a student to view attendance.";
        absenceHistory.DataSource = null;
        absenceStatus.Text = "Choose a student to view absent dates.";
        marks = null;
        examChoice.Items.Clear();
        marksGrid.DataSource = null;
        marksStatus.Text = "Choose a student to view results.";
        examComparisonGrid.DataSource = null;
        examComparisonSummary.Text = "";
        comparisonExams.Items.Clear();
        analyzeComparison.Enabled = selectAllComparison.Enabled = clearComparison.Enabled = false;
        examPaperComparisonGrid.DataSource = null;
        DrawExamComparison(null);
        examComparisonStatus.Text = "Exam Comparison";
        feesDues.DataSource = null;
        feePayments.DataSource = null;
        feesStatus.Text = "Choose a student to view fees.";
        UpdatePhoto(null);
        insuranceGrid.DataSource = null;
        insuranceStatus.Text = "Choose a student to view insurance.";
        contactsGrid.DataSource = null;
        contactsStatus.Text = "Choose a student to view parent contacts.";
        complaintsGrid.DataSource = null;
        complaintsStatus.Text = "Choose a student to view discipline records.";
        parentNoticesGrid.DataSource = schoolNoticesGrid.DataSource = null;
        parentNoticesStatus.Text = "Choose a student to view parent notifications.";
        schoolNoticesStatus.Text = "Choose a student to view school notifications.";
        queueGrid.DataSource = grievancesGrid.DataSource = null;
        queueStatus.Text = "Choose a student to view queued messages.";
        grievancesStatus.Text = "Choose a student to view grievances.";
        feedback.Text = "Loading…";
        try
        {
            var record = await LocalQuery.RunAsync(async db =>
            {
                var personal = await LocalQuery.ReadAsync(db, "SELECT * FROM studfulldetails WHERE Stud_ID=@id LIMIT 1", ("@id", id)).ConfigureAwait(false);
                if (personal.Rows.Count == 0) return new ProfileData(personal);
                DataRow student = personal.Rows[0];
                string course = LocalQuery.Text(student, "Course"), section = LocalQuery.Text(student, "Section");
                string year = await StudentProfileAttendance.ResolveProfileYearAsync(db, id, course, section).ConfigureAwait(false);
                var attendance = await StudentProfileAttendance.ReadAsync(db, id, course, section, year).ConfigureAwait(false);
                var examResults = await StudentProfileMarks.ReadAsync(db, id, course, section, year).ConfigureAwait(false);
                var fees = await StudentProfileFees.ReadAsync(db, id, year).ConfigureAwait(false);
                byte[]? photo = FeeService.ReadStudentPhoto(db, id);
                var insurance = await ReadOptionalProfileTableAsync(db, """
                    SELECT insurance_type, company, policy_number, member_id, valid_until
                    FROM student_insurance WHERE Stud_ID=@id ORDER BY insurance_type
                    """, id).ConfigureAwait(false);
                var contacts = await ReadOptionalProfileTableAsync(db, """
                    SELECT m.parent_username,
                           CONCAT_WS(' ', NULLIF(TRIM(d.first_name),''), NULLIF(TRIM(d.middle_name),''), NULLIF(TRIM(d.last_name),'')) AS parent_name,
                           d.email, d.mobile1, d.mobile2, d.address
                    FROM parent_student_map m
                    LEFT JOIN parent_details d ON d.username=m.parent_username
                    WHERE m.stud_id=@id ORDER BY d.first_name, m.parent_username
                    """, id).ConfigureAwait(false);
                var complaints = await ReadOptionalProfileTableAsync(db, """
                    SELECT On_Date, ComplaintFrom, Details, Taken_Action,
                           IF(COALESCE(Resolved,0)<>0,'Resolved','Open') AS Status
                    FROM complaints WHERE Stud_Id=@id ORDER BY ID DESC
                    """, id).ConfigureAwait(false);
                var academic = await ReadOptionalProfileTableAsync(db, """
                    SELECT Qualify_Exam, Board_Institute, Year_Of_Passing, Percentage, Class_Division
                    FROM studacademicdetails WHERE Stud_ID=@id ORDER BY Year_Of_Passing DESC, ID
                    """, id).ConfigureAwait(false);
                bool hasParentLinks = await LocalQuery.HasColumnAsync(db, "parent_student_map", "stud_id").ConfigureAwait(false)
                    && await LocalQuery.HasColumnAsync(db, "parent_student_map", "parent_username").ConfigureAwait(false);
                string linkedParentTarget = hasParentLinks ? """
                    OR (n.recipient_type IN ('by_username','parent_username') AND EXISTS (
                        SELECT 1 FROM parent_student_map m WHERE m.stud_id=@id AND m.parent_username=n.recipient_value
                    ))
                    """ : "";
                var parentNotices = await ReadOptionalProfileTableAsync(db, $"""
                    SELECT n.created_at, n.recipient_type AS target, n.message
                    FROM parent_notifications n
                    WHERE n.is_active=1 AND (
                        (n.recipient_type='by_student' AND n.recipient_value=@id)
                        OR n.recipient_type IN ('all_parents','all')
                        {linkedParentTarget}
                    )
                    ORDER BY n.created_at DESC, n.id DESC LIMIT 12
                    """, id).ConfigureAwait(false);
                bool hasSchoolTargets = await LocalQuery.HasColumnAsync(db, "school_notifications", "target_type").ConfigureAwait(false)
                    && await LocalQuery.HasColumnAsync(db, "school_notifications", "target_value").ConfigureAwait(false);
                bool hasDirectSchoolTarget = await LocalQuery.HasColumnAsync(db, "school_notifications", "stud_id").ConfigureAwait(false);
                bool hasActiveSchoolFlag = await LocalQuery.HasColumnAsync(db, "school_notifications", "is_active").ConfigureAwait(false);
                string schoolTarget = hasSchoolTargets ? "target_type" : "'student'";
                string activeSchoolNotice = hasActiveSchoolFlag ? "is_active=1" : "1=1";
                string directSchoolNotice = hasDirectSchoolTarget ? "stud_id=@id" : "1=0";
                string configuredSchoolTargets = hasSchoolTargets ? """
                    OR (target_type='student' AND target_value=@id)
                    OR (target_type='section' AND target_value IN (@section,@classSection))
                    OR (target_type='class' AND target_value=@course) OR target_type='all'
                    """ : "";
                var schoolNotices = await ReadOptionalProfileTableAsync(db, $"""
                    SELECT created_at, {schoolTarget} AS target, message
                    FROM school_notifications
                    WHERE {activeSchoolNotice} AND ({directSchoolNotice} {configuredSchoolTargets})
                    ORDER BY created_at DESC, id DESC LIMIT 12
                    """, id, ("@section", section), ("@classSection", $"{course}-{section}"), ("@course", course)).ConfigureAwait(false);
                var queue = await ReadOptionalProfileTableAsync(db, """
                    SELECT COALESCE(sent_at,updated_at,created_at) AS event_at, channel, subject, rendered_message, status,
                           error_message, info_note
                    FROM mega_communication_queue WHERE stud_id=@id
                    ORDER BY COALESCE(sent_at,updated_at,created_at) DESC, id DESC LIMIT 15
                    """, id).ConfigureAwait(false);
                string dueDate = await LocalQuery.HasColumnAsync(db, "grievance_tickets", "due_date").ConfigureAwait(false)
                    ? "due_date" : "NULL";
                var grievances = await ReadOptionalProfileTableAsync(db, $"""
                    SELECT title, category, priority, status, {dueDate} AS due_date, description, resolution_notes
                    FROM grievance_tickets WHERE stud_id=@id
                    ORDER BY CASE WHEN status='resolved' THEN 1 ELSE 0 END, updated_at DESC, id DESC LIMIT 12
                    """, id).ConfigureAwait(false);
                return new ProfileData(personal, academic, attendance, examResults, fees, photo, insurance, contacts, complaints,
                    parentNotices, schoolNotices, queue, grievances);
            });
            if (IsDisposed) return;
            var stored = record.Personal;
            if (stored.Rows.Count == 0) { feedback.Text = "Student not found."; return; }
            DataRow row = stored.Rows[0];
            string Read(string key)
            {
                if (!stored.Columns.Contains(key) || row.IsNull(key)) return "";
                return row[key] is DateTime date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                    : Convert.ToString(row[key], CultureInfo.CurrentCulture)?.Trim() ?? "";
            }
            string name = Read("Stud_Name") is { Length: > 0 } studentName ? studentName : "Student Profile";
            bool inactive = Read("Deactive") is "1" or "True";
            SetProfilePresentation(name, Read("Stud_ID"), Read("Course"), Read("Section"),
                [inactive ? "Inactive" : "✓  Active", Read("Sex"), Badge("Blood Group", "BloodGroup"),
                 Badge("Seat", "Seattype"), Badge("Joined", "Doj")]);

            string Badge(string caption, string field) => Read(field) is { Length: > 0 } value ? $"{caption}: {value}" : "";
            string address = string.Join(", ", new[] { "Res_Door_no", "Res_Street", "Res_City", "Res_State" }
                .Select(Read).Where(value => value.Length > 0));
            string[] values =
            [
                Read("Stud_ID"), Read("AdmnNo"), Read("Course"), Read("Section"),
                Read("Sex"), Read("Dob"), Read("Doj"), Read("BloodGroup"),
                Read("Seattype"), Read("Category"), Read("SubCategory"), Read("Father_Name"),
                Read("Mother_Name"), Read("MobileNumber"), Read("Res_Phone_Number"), address
            ];
            for (int i = 0; i < values.Length; i++) personalValues[i].Text = values[i];
            feedback.Text = "Personal details loaded.";
            academicHistory.DataSource = record.Academic;
            academicStatus.Text = record.Academic is null ? "Academic history is unavailable in this database."
                : record.Academic.Rows.Count == 0 ? "No qualifications recorded." : $"{record.Academic.Rows.Count:N0} qualifications";
            attendanceHistory.DataSource = record.Attendance?.Months;
            attendanceStatus.Text = record.Attendance?.Summary ?? "Attendance is unavailable.";
            var absences = record.Attendance?.Absences;
            absenceHistory.DataSource = absences;
            absenceStatus.Text = absences == null ? "Absent dates are available for Period-wise attendance."
                : absences.Length == 0 ? "No absent dates recorded." : $"{absences.Length:N0} absent dates";
            marks = record.Marks;
            if (marks is { Available: true })
            {
                examChoice.Items.AddRange(marks.Exams.Select(exam => exam.Name).ToArray());
                if (marks.Exams.Length > 0) examChoice.SelectedIndex = 0;
                else marksStatus.Text = "No exam results recorded for the current academic year.";
            }
            else marksStatus.Text = "Marks data is unavailable in this database.";
            PopulateComparisonExams();
            examComparisonStatus.Text = marks?.Comparisons switch
            {
                { Length: > 0 } => $"Exam Comparison · {marks.Year} · Same class and section",
                { Length: 0 } => "Exam Comparison · No comparable marks",
                null when marks?.Exams.Length > 0 => "Exam Comparison · Unavailable for this database",
                _ => "Exam Comparison"
            };
            feesStatus.Text = record.Fees?.Summary ?? "Fee data is unavailable.";
            feesDues.DataSource = record.Fees?.Dues;
            feePayments.DataSource = record.Fees?.Payments;
            UpdatePhoto(record.Photo);
            insuranceGrid.DataSource = record.Insurance;
            insuranceStatus.Text = record.Insurance == null ? "Insurance data is unavailable in this database."
                : record.Insurance.Rows.Count == 0 ? "No insurance policy recorded." : $"{record.Insurance.Rows.Count:N0} policies";
            contactsGrid.DataSource = record.Contacts;
            contactsStatus.Text = record.Contacts == null ? "Parent contacts are unavailable in this database."
                : record.Contacts.Rows.Count == 0 ? "No parent contacts linked." : $"{record.Contacts.Rows.Count:N0} linked parent contacts";
            complaintsGrid.DataSource = record.Complaints;
            complaintsStatus.Text = record.Complaints == null ? "Discipline records are unavailable in this database."
                : record.Complaints.Rows.Count == 0 ? "No discipline records found." : $"{record.Complaints.Rows.Count:N0} discipline records";
            parentNoticesGrid.DataSource = record.ParentNotices;
            schoolNoticesGrid.DataSource = record.SchoolNotices;
            parentNoticesStatus.Text = NotificationStatus("Parent", record.ParentNotices);
            schoolNoticesStatus.Text = NotificationStatus("School", record.SchoolNotices);
            queueGrid.DataSource = record.Queue;
            grievancesGrid.DataSource = record.Grievances;
            queueStatus.Text = HistoryStatus("Queued messages", record.Queue);
            grievancesStatus.Text = HistoryStatus("Grievances", record.Grievances);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) loadProfile.Enabled = studentId.Enabled = true;
        }
    }

    private static string NotificationStatus(string kind, DataTable? rows) => rows == null
        ? $"{kind} notifications are unavailable in this database."
        : $"{kind} notifications · {rows.Rows.Count:N0} recent";

    private static string HistoryStatus(string caption, DataTable? rows) => rows == null
        ? $"{caption} are unavailable in this database."
        : $"{caption} · {rows.Rows.Count:N0} recent";

    private static async Task<DataTable?> ReadOptionalProfileTableAsync(MySql.Data.MySqlClient.MySqlConnection db, string sql, string id,
        params (string Name, object Value)[] parameters)
    {
        try
        {
            return await LocalQuery.ReadAsync(db, sql, [("@id", id), .. parameters]).ConfigureAwait(false);
        }
        catch (MySql.Data.MySqlClient.MySqlException error) when (error.Number is 1054 or 1146) { return null; }
    }

    private void UpdatePhoto(byte[]? data)
    {
        Image? previous = studentPhoto.Image;
        studentPhoto.Image = null;
        previous?.Dispose();
        photoPlaceholder.Text = "No photo on file";
        photoPlaceholder.Visible = true;
        photoPlaceholderRow.Height = 32;
        if (data == null || data.Length == 0) return;
        studentPhoto.Image = StudentPhotoImage.Decode(data);
        photoPlaceholder.Visible = studentPhoto.Image == null;
        if (studentPhoto.Image != null) photoPlaceholderRow.Height = 0;
        if (studentPhoto.Image == null) photoPlaceholder.Text = "Photo unavailable";
    }

    private void ProfileClosed(object? sender, FormClosedEventArgs e) => studentPhoto.Image?.Dispose();

    private void PopulateComparisonExams()
    {
        var exams = marks?.Comparisons ?? [];
        for (int index = 0; index < exams.Length; index++)
        {
            var item = new RadCheckedListDataItem(exams[index].Name);
            comparisonExams.Items.Add(item);
            item.Checked = index < 4;
        }
        analyzeComparison.Enabled = selectAllComparison.Enabled = clearComparison.Enabled = exams.Length > 0;
        AnalyzeComparisonClick(this, EventArgs.Empty);
    }

    private void SetComparisonChecks(object? sender, EventArgs e)
    {
        foreach (RadCheckedListDataItem item in comparisonExams.Items) item.Checked = sender == selectAllComparison;
    }

    private void AnalyzeComparisonClick(object? sender, EventArgs e)
    {
        var selected = comparisonExams.CheckedItems.Cast<RadCheckedListDataItem>()
            .Select(item => item.Text).ToHashSet(StringComparer.Ordinal);
        var exams = (marks?.Comparisons ?? []).Where(exam => selected.Contains(exam.Name)).ToArray();
        examComparisonGrid.DataSource = exams;
        examPaperComparisonGrid.DataSource = exams.SelectMany(exam => exam.Subjects.Select(subject => new
        {
            Exam = exam.Name,
            Subject = subject.Name,
            subject.Maximum,
            subject.PassMark,
            EnteredMark = subject.Grade.Length == 0 ? subject.EnteredMark : $"{subject.EnteredMark} ({subject.Grade})",
            subject.ClassAverageMark,
            subject.Status
        })).ToArray();
        DrawExamComparison(exams);
        ShowExamComparisonSummary(exams);
        if (sender == analyzeComparison)
            examComparisonStatus.Text = exams.Length == 0 ? "Select exams to compare." :
                $"Exam Comparison · {marks?.Year} · {exams.Length:N0} selected";
    }

    private void ShowExamComparisonSummary(ClasswiseExamComparison.Exam[] exams)
    {
        if (exams.Length == 0)
        {
            examComparisonSummary.Text = "";
            return;
        }

        decimal average = exams.Average(exam => exam.Percentage.GetValueOrDefault());
        decimal gap = average - exams.Average(exam => exam.ClassAverage.GetValueOrDefault());
        var best = exams.OrderByDescending(exam => exam.Percentage.GetValueOrDefault()).First();
        examComparisonSummary.Text =
            $"Selected exams {exams.Length}  ·  Overall average {average:0.0}%  ·  Class gap {gap:+0.0;-0.0;0.0} percentage points\r\n" +
            $"Total marks {exams.Sum(exam => exam.Total):0.##} / {exams.Sum(exam => exam.Maximum):0.##}  ·  " +
            $"Best exam {best.Name} ({best.Percentage.GetValueOrDefault():0.0}%)";
    }

    private void DrawExamComparison(ClasswiseExamComparison.Exam[]? exams)
    {
        examComparisonChart.Series.Clear();
        examTrendChart.Series.Clear();
        subjectComparisonChart.Series.Clear();
        if (exams is not { Length: > 0 }) return;

        var student = new Series("Student %")
        {
            ChartType = SeriesChartType.Column,
            IsXValueIndexed = true,
            Color = Color.RoyalBlue
        };
        var section = new Series("Class Average %")
        {
            ChartType = SeriesChartType.Column,
            IsXValueIndexed = true,
            Color = Color.LightSeaGreen
        };
        var trend = new Series("Performance (%)")
        {
            ChartType = SeriesChartType.Line,
            IsXValueIndexed = true,
            Color = Color.SeaGreen,
            BorderWidth = 3,
            MarkerStyle = MarkerStyle.Circle,
            MarkerSize = 7
        };
        foreach (var exam in exams)
        {
            student.Points.Add(new DataPoint(0, (double)exam.Percentage.GetValueOrDefault())
                { AxisLabel = exam.Name, IsEmpty = !exam.Percentage.HasValue });
            section.Points.Add(new DataPoint(0, (double)exam.ClassAverage.GetValueOrDefault())
                { AxisLabel = exam.Name, IsEmpty = !exam.ClassAverage.HasValue });
            trend.Points.Add(new DataPoint(0, (double)exam.Percentage.GetValueOrDefault())
                { AxisLabel = exam.Name, IsEmpty = !exam.Percentage.HasValue });
        }
        examComparisonChart.Series.Add(student);
        examComparisonChart.Series.Add(section);
        examTrendChart.Series.Add(trend);

        var studentMarks = new Series("Student Avg Mark")
        {
            ChartType = SeriesChartType.Column,
            IsXValueIndexed = true,
            Color = Color.MediumPurple
        };
        var classMarks = new Series("Class Avg Mark")
        {
            ChartType = SeriesChartType.Column,
            IsXValueIndexed = true,
            Color = Color.Plum
        };
        foreach (var subject in exams.SelectMany(exam => exam.Subjects).GroupBy(paper => paper.Name))
        {
            studentMarks.Points.AddXY(subject.Key, Math.Round(subject.Average(paper => paper.StudentMark), 1));
            classMarks.Points.AddXY(subject.Key, Math.Round(subject.Average(paper => paper.ClassAverageMark), 1));
        }
        subjectComparisonChart.Series.Add(studentMarks);
        subjectComparisonChart.Series.Add(classMarks);
    }

    private void ExamChanged(object? sender, EventArgs e)
    {
        int index = examChoice.SelectedIndex;
        if (marks == null || index < 0 || index >= marks.Exams.Length) return;
        var exam = marks.Exams[index];
        marksGrid.DataSource = exam.Papers;
        marksStatus.Text = exam.Maximum > 0
            ? $"{marks.Year} · {exam.Total:0.##} / {exam.Maximum:0.##} · {exam.Total / exam.Maximum * 100:0.##}%"
            : $"{marks.Year} · Total {exam.Total:0.##} · Maximum unavailable";
    }
}
