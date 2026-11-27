using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class AttendanceAnalysis : RadForm
{
    private sealed record MonthDetail(string Month, DataRow Row, decimal Recorded, decimal Working, decimal Present)
    {
        internal decimal Absent => Math.Max(0m, Working - Present);
    }
    private ClassAttendanceData.Scope[] scopes = [];
    private DataTable? overviewRows;
    private DataTable? dailyRows;
    private DataTable? studentRows;
    private string loadedScope = "";

    public AttendanceAnalysis()
    {
        InitializeComponent();
        ArrangeAnalysis();
        FeeUi.SetOptions(overviewSort,
            ["Class A-Z", "Working Days High-Low", "Working Days Low-High", "Absent Marks High-Low"],
            selected: "Class A-Z");
        FeeUi.SetOptions(studentBand, ["All Percentages", "90% and above", "75% to 89.99%", "Below 75%", "No working days"],
            selected: "All Percentages");
        FeeUi.SetOptions(studentDensity, ["Compact", "Comfortable"], selected: "Compact");
        FeeUi.SetOptions(monthRangePreset, ["Entire academic year", "Last three months", "Last month"], "Month range");
        FeeUi.SetOptions(studentClass, [], "All classes");
        FeeUi.SetOptions(studentSection, [], "All sections");
    }

    private async void LoadFilters(object? sender, EventArgs e)
    {
        try
        {
            var metadata = await ClassAttendanceData.LoadMetadataAsync();
            if (IsDisposed) return;
            scopes = metadata.Scopes;
            FeeUi.SetOptions(course, scopes.Select(scope => scope.Course), "All Classes");
            FeeUi.SetOptions(section, [], "All Sections");
            FeeUi.SetOptions(year, metadata.Years, "Academic year", metadata.CurrentYear);
            FeeUi.SetOptions(month, CultureInfo.InvariantCulture.DateTimeFormat.MonthNames.Take(12), selected: "June");
            FeeUi.SetOptions(model, ["Direct Monthly", "Period Wise Daily"], selected: "Direct Monthly");
            analyze.Enabled = true;
            status.Text = "Select the scope and analyze monthly attendance.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
    }

    private void CourseChanged(object? sender, EventArgs e) =>
        FeeUi.SetOptions(section, scopes.Where(scope => scope.Course == FeeUi.Selected(course))
            .Select(scope => scope.Section), "All Sections");

    private void AcademicCalendarChanged(object? sender, EventArgs e)
    {
        string selectedYear = FeeUi.Selected(year);
        var labels = selectedYear.Length == 0 || month.SelectedIndex < 0
            ? []
            : StudentAttendanceMonthlyData.GetMonths(selectedYear, month.SelectedIndex + 1).Select(item => item.Label).ToArray();
        FeeUi.SetOptions(fromMonth, labels, "From month");
        FeeUi.SetOptions(toMonth, labels, "To month");
        monthRangePreset.SelectedIndex = 0;
    }

    private void MonthRangePresetChanged(object? sender, EventArgs e)
    {
        int months = fromMonth.Items.Count - 1;
        if (months < 1) return;
        switch (FeeUi.Selected(monthRangePreset))
        {
            case "Entire academic year":
                fromMonth.SelectedIndex = toMonth.SelectedIndex = 0;
                break;
            case "Last three months":
                fromMonth.SelectedIndex = Math.Max(1, months - 2);
                toMonth.SelectedIndex = months;
                break;
            case "Last month":
                fromMonth.SelectedIndex = toMonth.SelectedIndex = months;
                break;
        }
    }

    private async void AnalyzeClick(object? sender, EventArgs e)
    {
        string selectedYear = FeeUi.Selected(year);
        if (selectedYear.Length == 0 || month.SelectedIndex < 0)
        {
            status.Text = "Select the academic year and start month.";
            return;
        }
        int first = Math.Max(0, fromMonth.SelectedIndex - 1);
        int last = toMonth.SelectedIndex > 0 ? toMonth.SelectedIndex - 1 : 11;
        if (first > last)
        {
            status.Text = "From month must be before To month.";
            return;
        }
        analyze.Enabled = course.Enabled = section.Enabled = year.Enabled = month.Enabled = fromMonth.Enabled = toMonth.Enabled = model.Enabled = false;
        ActiveViewChanged(this, EventArgs.Empty);
        export.Enabled = exportDetail.Enabled = false;
        bool periodWise = model.SelectedIndex == 1;
        status.Text = "Loading attendance analysis…";
        try
        {
            string selectedCourse = FeeUi.Selected(course), selectedSection = FeeUi.Selected(section);
            int startMonth = month.SelectedIndex + 1;
            var report = periodWise
                ? await StudentAttendancePeriodData.AnalyzeAsync(selectedYear, selectedCourse, selectedSection, startMonth, first, last)
                : await LoadMonthlyAsync();
            if (IsDisposed) return;
            var calendar = StudentAttendanceMonthlyData.GetMonths(selectedYear, startMonth);
            string placement = selectedCourse.Length == 0 ? "All classes" : selectedCourse;
            if (selectedSection.Length > 0) placement += $" / {selectedSection}";
            loadedScope = $"{selectedYear} · {calendar[first].Label} to {calendar[last].Label} · " +
                $"{(periodWise ? "Period Wise Daily" : "Direct Monthly")} · {placement}";
            appliedScope.Text = loadedScope;
            overviewRows = report.Classes;
            OverviewToolsChanged(this, EventArgs.Empty);
            studentRows = report.Students;
            FeeUi.SetOptions(studentClass, studentRows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Class")),
                "All classes", FeeUi.Selected(studentClass));
            StudentClassChanged(this, EventArgs.Empty);
            dailyRows = report.Daily;
            timetable = periodWise ? await ReadPeriodTimetableAsync() : new DataTable();
            if (IsDisposed) return;
            var latest = dailyRows?.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "Source") == "Saved register")
                .Select(row => LocalQuery.Text(row, "Date")).OrderByDescending(value => value, StringComparer.Ordinal).FirstOrDefault();
            if (DateTime.TryParse(latest, out var date)) periodMonth = periodDate = date.Date;
            else if (DateTime.TryParseExact(calendar[first].Label, "MMM yyyy", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var firstMonth)) periodMonth = periodDate = firstMonth;
            DrawPeriodCalendar();
            DailySearchChanged(this, EventArgs.Empty);
            RefreshAnalysisDashboard(calendar.Skip(first).Take(last - first + 1).Select(item => item.Label), periodWise);
            studentPage.Text = periodWise ? "Student Periods" : "Student Detail";
            status.Text = report.Classes.Rows.Count + report.Students.Rows.Count == 0
                ? "No attendance records match the selected scope."
                : $"{report.Classes.Rows.Count:N0} class and section rows · {report.Students.Rows.Count:N0} student rows";
            if (report.Quality.Length > 0) status.Text += $" · {report.Quality}";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        catch (Exception error)
        {
            UiErrorLog.Write("Attendance Analysis", error);
            if (!IsDisposed) status.Text = "Attendance analysis could not be completed. The error was logged.";
        }
        finally
        {
            if (!IsDisposed)
            {
                analyze.Enabled = course.Enabled = section.Enabled = year.Enabled = month.Enabled = fromMonth.Enabled = toMonth.Enabled = model.Enabled = true;
                ActiveViewChanged(this, EventArgs.Empty);
                export.Enabled = VisibleStudents().Length > 0;
                StudentCellChanged(this, EventArgs.Empty);
            }
        }

        async Task<(DataTable Classes, DataTable Students, DataTable? Daily, string Quality)> LoadMonthlyAsync()
        {
            var monthly = await AttendanceAnalysisData.LoadMonthlyAsync(selectedYear, FeeUi.Selected(course),
                FeeUi.Selected(section), month.SelectedIndex + 1, first, last);
            return (monthly.Classes, monthly.Students, null, "");
        }
    }

    private void ScopeChanged(object? sender, EventArgs e)
    {
        if (loadedScope.Length > 0) appliedScope.Text = loadedScope + " · Filters changed. Select Analyze.";
    }

    private DataRowView[] VisibleStudents() => students.ChildRows.OfType<GridViewDataRowInfo>()
        .Where(row => row.IsVisible).Select(row => row.DataBoundItem).OfType<DataRowView>().ToArray();

    private void OverviewToolsChanged(object? sender, EventArgs e)
    {
        if (overviewRows == null) return;
        string search = overviewSearch.Text.Trim();
        var fields = new[] { "Class", "Section", "Working days", "Working periods", "Absent marks" }
            .Where(overviewRows.Columns.Contains).ToArray();
        var rows = overviewRows.Rows.Cast<DataRow>().Where(row =>
            string.Join(" ", fields.Select(field => LocalQuery.Text(row, field)))
                .IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0);
        var ordered = FeeUi.Selected(overviewSort) switch
        {
            "Working Days High-Low" => rows.OrderByDescending(row => LocalQuery.Amount(row, "Working days")),
            "Working Days Low-High" => rows.OrderBy(row => LocalQuery.Amount(row, "Working days")),
            "Absent Marks High-Low" when overviewRows.Columns.Contains("Absent marks") =>
                rows.OrderByDescending(row => LocalQuery.Amount(row, "Absent marks")),
            _ => rows.OrderBy(row => LocalQuery.Text(row, "Class"), StringComparer.CurrentCultureIgnoreCase)
        };
        var visible = overviewRows.Clone();
        foreach (var row in ordered) visible.ImportRow(row);
        summary.DataSource = visible;
        ActiveViewChanged(this, EventArgs.Empty);
    }

    private void DailySearchChanged(object? sender, EventArgs e)
    {
        DailySelectionChanged(this, EventArgs.Empty);
        dailyHeading.Text = "Daily Attendance Register";
        dailyMetrics.Text = dailyRows == null ? "Select Period Wise Daily and Analyze to load attendance." : "Select a date to see the period breakdown.";
        if (dailyRows == null)
        {
            daily.DataSource = null;
            ActiveViewChanged(this, EventArgs.Empty);
            return;
        }

        string search = dailySearch.Text.Trim();
        var visible = dailyRows.Clone();
        foreach (DataRow row in dailyRows.Rows)
        {
            if (filterDailyDate && (!DateTime.TryParse(LocalQuery.Text(row, "Date"), out var date) ||
                date.Date != periodDate.Date)) continue;
            string text = string.Join(" ", LocalQuery.Text(row, "Date"), LocalQuery.Text(row, "Class"),
                LocalQuery.Text(row, "Section"), LocalQuery.Text(row, "Hours"),
                LocalQuery.Text(row, "Absent students"), LocalQuery.Text(row, "Absent marks"));
            if (text.IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0) visible.ImportRow(row);
        }
        if (filterDailyDate) ShowPeriodRows(visible);
        else daily.DataSource = visible;
        ActiveViewChanged(this, EventArgs.Empty);
    }

    private void DailySelectionChanged(object? sender, EventArgs e)
    {
        dailyStudentDetails.DataSource = null;
        dailyStudentDetails.Visible = false;
        exportDayDetail.Enabled = false;
    }

    private void DailyRowOpen(object? sender, EventArgs e)
    {
        if (filterDailyDate) return;
        if (daily.CurrentRow?.DataBoundItem is not DataRowView day || studentRows == null ||
            !studentRows.Columns.Contains("Period absence details")) return;
        string date = LocalQuery.Text(day.Row, "Date");
        string course = LocalQuery.Text(day.Row, "Class");
        string section = LocalQuery.Text(day.Row, "Section");
        int hours = (int)LocalQuery.Amount(day.Row, "Hours");
        var detail = new DataTable();
        detail.Columns.Add("Student ID");
        detail.Columns.Add("Student");
        var periods = StudentAttendancePeriodData.Periods;
        foreach (string period in periods) detail.Columns.Add("Period " + period);
        foreach (DataRow student in studentRows.Rows)
        {
            if (LocalQuery.Text(student, "Class") != course || LocalQuery.Text(student, "Section") != section) continue;
            var absences = ((StudentAttendancePeriodData.PeriodAbsence[])student["Period absence details"])
                .Where(absence => absence.Date == date).SelectMany(absence => absence.Periods.Split(','))
                .Select(mark => mark.Trim()).ToHashSet(StringComparer.Ordinal);
            detail.Rows.Add(new object[] { LocalQuery.Text(student, "ID"), LocalQuery.Text(student, "Student") }
                .Concat(periods.Select((period, index) => (object)(index >= hours ? "—" :
                    absences.Contains(period) ? "Absent" : "Present"))).ToArray());
        }
        dailyStudentDetails.DataSource = detail;
        dailyStudentDetails.Visible = true;
        exportDayDetail.Enabled = detail.Rows.Count > 0;
    }

    private void ExportDayDetailClick(object? sender, EventArgs e)
    {
        if (daily.CurrentRow?.DataBoundItem is not DataRowView day ||
            dailyStudentDetails.DataSource is not DataTable detail || detail.Rows.Count == 0) return;
        string[] scope = ["Date", "Class", "Section"];
        var columns = scope.Concat(detail.Columns.Cast<DataColumn>().Select(column => column.ColumnName))
            .Select(name => (Key: name, Header: name)).ToArray();
        var rows = detail.Rows.Cast<DataRow>().Select(row => columns.ToDictionary(column => column.Key,
            column => detail.Columns.Contains(column.Key) ? row[column.Key] : day[column.Key])).ToArray();
        SaveWorkbook("Attendance Day Detail.xlsx", new FeeReportExport.Worksheet("Day Detail", columns, rows));
    }

    private void StudentFilterChanged(object? sender, EventArgs e) =>
        export.Enabled = analyze.Enabled && VisibleStudents().Length > 0;

    private void ResetStudentSearchClick(object? sender, EventArgs e)
    {
        students.FilterDescriptors.Clear();
        studentClass.SelectedIndex = 0;
        studentSection.SelectedIndex = 0;
        studentBand.SelectedIndex = 0;
        studentSearch.Clear();
    }

    private void StudentDensityChanged(object? sender, EventArgs e) =>
        students.TableElement.RowHeight = studentDensity.SelectedIndex == 1 ? 36 : 24;

    private void StudentClassChanged(object? sender, EventArgs e)
    {
        if (studentRows == null) return;
        string selected = FeeUi.Selected(studentClass);
        var sections = studentRows.Rows.Cast<DataRow>()
            .Where(row => selected.Length == 0 || LocalQuery.Text(row, "Class") == selected)
            .Select(row => LocalQuery.Text(row, "Section"));
        FeeUi.SetOptions(studentSection, sections, "All sections", FeeUi.Selected(studentSection));
        StudentSearchChanged(this, EventArgs.Empty);
    }

    private void StudentSearchChanged(object? sender, EventArgs e)
    {
        if (studentRows == null) return;
        string search = studentSearch.Text.Trim();
        string selectedClass = FeeUi.Selected(studentClass);
        string selectedSection = FeeUi.Selected(studentSection);
        var visible = studentRows.Clone();
        foreach (DataRow row in studentRows.Rows)
            if ((selectedClass.Length == 0 || LocalQuery.Text(row, "Class") == selectedClass) &&
                (selectedSection.Length == 0 || LocalQuery.Text(row, "Section") == selectedSection) &&
                (LocalQuery.Text(row, "Student").IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0 ||
                 LocalQuery.Text(row, "ID").IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0) &&
                MatchesAttendanceBand(row, studentBand.SelectedIndex))
                visible.ImportRow(row);
        students.DataSource = visible;
        foreach (var column in students.Columns.Where(column =>
            column.FieldName.StartsWith(AttendanceAnalysisData.RecordedPrefix, StringComparison.Ordinal) ||
            column.FieldName.StartsWith(AttendanceAnalysisData.WorkingPrefix, StringComparison.Ordinal) ||
            column.FieldName == "Period absence details"))
            column.IsVisible = false;
        StudentFilterChanged(this, EventArgs.Empty);
        StudentCellChanged(this, EventArgs.Empty);
        ActiveViewChanged(this, EventArgs.Empty);
    }

    private static bool MatchesAttendanceBand(DataRow row, int band)
    {
        if (band <= 0) return true;
        decimal working;
        decimal present;
        if (row.Table.Columns.Contains("Working periods"))
        {
            working = LocalQuery.Amount(row, "Working periods");
            present = LocalQuery.Amount(row, "Present periods");
        }
        else
        {
            const string prefix = AttendanceAnalysisData.RecordedPrefix;
            var months = row.Table.Columns.Cast<DataColumn>()
                .Where(column => column.ColumnName.StartsWith(prefix, StringComparison.Ordinal) && !row.IsNull(column))
                .Select(column => column.ColumnName.Substring(prefix.Length)).ToArray();
            working = months.Sum(month => LocalQuery.Amount(row, AttendanceAnalysisData.WorkingPrefix + month));
            present = months.Sum(month => LocalQuery.Amount(row, month));
        }
        if (working <= 0m) return band == 4;
        decimal percent = present * 100m / working;
        return band switch
        {
            1 => percent >= 90m,
            2 => percent >= 75m && percent < 90m,
            3 => percent < 75m,
            _ => false
        };
    }

    private void StudentCellChanged(object? sender, EventArgs e)
    {
        var periodRows = SelectedPeriodDetails();
        periodDetails.DataSource = periodRows;
        periodDetails.Visible = periodRows.Length > 0;
        var detail = SelectedMonthDetail();
        exportDetail.Enabled = analyze.Enabled && (detail != null || periodRows.Length > 0);
        monthDetail.Text = periodRows.Length > 0 ? $"{periodRows.Length:N0} absence date(s) in {students.CurrentColumn.HeaderText}."
            : detail == null ? "Select a month cell with attendance records to view details."
            : $"{LocalQuery.Text(detail.Row, "Student")} · {detail.Month} · Recorded {detail.Recorded:N2} · Working {detail.Working:N2} · Present {detail.Present:N2} · Absent {detail.Absent:N2}";
    }

    private StudentAttendancePeriodData.PeriodAbsence[] SelectedPeriodDetails()
    {
        if (students.CurrentRow?.DataBoundItem is not DataRowView row || students.CurrentColumn == null ||
            !row.Row.Table.Columns.Contains("Period absence details"))
            return [];
        string month = students.CurrentColumn.FieldName;
        return ((StudentAttendancePeriodData.PeriodAbsence[])row["Period absence details"])
            .Where(detail => detail.Month == month).ToArray();
    }

    private MonthDetail? SelectedMonthDetail()
    {
        if (students.CurrentRow?.DataBoundItem is not DataRowView row || students.CurrentColumn == null)
            return null;
        string monthLabel = students.CurrentColumn.FieldName;
        string recordedKey = AttendanceAnalysisData.RecordedPrefix + monthLabel;
        if (!row.DataView.Table.Columns.Contains(recordedKey))
            return null;
        var recorded = LocalQuery.Amount(row.Row, recordedKey);
        var working = LocalQuery.Amount(row.Row, AttendanceAnalysisData.WorkingPrefix + monthLabel);
        var present = LocalQuery.Amount(row.Row, monthLabel);
        return working <= 0m && row.Row.IsNull(recordedKey) ? null
            : new MonthDetail(monthLabel, row.Row, recorded, working, present);
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        var rows = VisibleStudents();
        if (rows.Length == 0) return;
        var columns = students.Columns.Where(column => column.IsVisible)
            .Select(column => (Key: column.FieldName, Header: column.HeaderText)).ToArray();
        var values = rows.Select(row => columns.ToDictionary(column => column.Key, column => row[column.Key])).ToArray();
        SaveWorkbook("Attendance Analysis.xlsx", new FeeReportExport.Worksheet("Main Grid", columns, values));
    }

    private void ExportDetailClick(object? sender, EventArgs e)
    {
        var periodRows = SelectedPeriodDetails();
        if (periodRows.Length > 0 && students.CurrentRow?.DataBoundItem is DataRowView student)
        {
            var values = periodRows.Select(detail => new Dictionary<string, object>
            {
                ["Student ID"] = LocalQuery.Text(student.Row, "ID"), ["Name"] = LocalQuery.Text(student.Row, "Student"),
                ["Class"] = LocalQuery.Text(student.Row, "Class"), ["Section"] = LocalQuery.Text(student.Row, "Section"),
                ["Date"] = detail.Date, ["Absent Periods"] = detail.Periods, ["Absent Marks"] = detail.Marks,
                ["Working Periods"] = detail.Working, ["Source"] = "Period-wise entry"
            }).ToArray();
            SaveWorkbook("Attendance Analysis Detail.xlsx",
                new FeeReportExport.Worksheet("Subgrid", values[0].Keys.Select(key => (key, key)).ToArray(), values));
            return;
        }
        var detail = SelectedMonthDetail();
        if (detail == null) return;
        var row = new Dictionary<string, object>
        {
            ["Student ID"] = LocalQuery.Text(detail.Row, "ID"), ["Name"] = LocalQuery.Text(detail.Row, "Student"),
            ["Class"] = LocalQuery.Text(detail.Row, "Class"), ["Section"] = LocalQuery.Text(detail.Row, "Section"),
            ["Month"] = detail.Month, ["Recorded days"] = detail.Recorded, ["Working days"] = detail.Working,
            ["Present days"] = detail.Present, ["Absent days"] = detail.Absent, ["Source"] = "Direct Monthly"
        };
        SaveWorkbook("Attendance Analysis Detail.xlsx",
            new FeeReportExport.Worksheet("Subgrid", row.Keys.Select(key => (key, key)).ToArray(), [row]));
    }

    private void SaveWorkbook(string fileName, FeeReportExport.Worksheet worksheet)
    {
        using var dialog = new SaveFileDialog { Filter = "Excel workbook|*.xlsx", FileName = fileName };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            FeeReportExport.Excel(dialog.FileName, worksheet);
            status.Text = "Attendance workbook saved.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            status.Text = error.Message;
        }
    }
}
