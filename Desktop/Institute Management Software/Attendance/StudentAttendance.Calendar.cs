using System.Data;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentAttendance
{
    private sealed record PeriodWeek(string Mon, string Tue, string Wed, string Thu, string Fri, string Sat, string Sun);
    private sealed record AbsenteeRow(string StudentId, string StudentName, string Section, string Admission, string Mobile,
        string Status, string AbsentPeriods);
    private sealed record OverviewDisplayRow(string Scope, int Count);

    private DateTime calendarMonth = FirstOfMonth(DateTime.Today);
    private Dictionary<DateTime, StudentAttendancePeriodData.CalendarDay> calendarDays = new();
    private StudentAttendancePeriodData.CalendarStudent[] calendarStudents = [];
    private StudentAttendancePeriodData.DayOverview? dayOverview;
    private bool loadedCalendar;

    private static DateTime FirstOfMonth(DateTime value) => new(value.Year, value.Month, 1);

    private async void PeriodToolChanged(object? sender, EventArgs e)
    {
        if (metadata == null) return;
        if (periodBusy) { pendingPeriodToolRefresh = true; return; }
        if (periodTools.SelectedPage == periodCalendarPage)
        {
            if (!loadedCalendar) calendarMonth = FirstOfMonth(periodDate.Value);
            await RunPeriodAsync(LoadAttendanceCalendarAsync);
        }
        else if (periodTools.SelectedPage == periodAbsenteesPage)
        {
            RefreshAbsenteeRows();
            await RunPeriodAsync(LoadDayOverviewAsync);
        }
    }

    private void RefreshPeriodToolsForScope()
    {
        if (metadata == null || periodBusy) return;
        if (periodTools.SelectedPage == periodCalendarPage)
        {
            calendarMonth = FirstOfMonth(periodDate.Value);
            _ = RunPeriodAsync(LoadAttendanceCalendarAsync);
        }
        else if (periodTools.SelectedPage == periodAbsenteesPage)
        {
            RefreshAbsenteeRows();
            _ = RunPeriodAsync(LoadDayOverviewAsync);
        }
    }

    private async void PreviousAttendanceMonth(object? sender, EventArgs e) => await MoveAttendanceMonth(-1);
    private async void NextAttendanceMonth(object? sender, EventArgs e) => await MoveAttendanceMonth(1);

    private Task MoveAttendanceMonth(int delta) => RunPeriodAsync(async () =>
    {
        calendarMonth = calendarMonth.AddMonths(delta);
        await LoadAttendanceCalendarAsync();
    });

    private async void CurrentAttendanceMonth(object? sender, EventArgs e) => await RunPeriodAsync(async () =>
    {
        calendarMonth = FirstOfMonth(DateTime.Today);
        await LoadAttendanceCalendarAsync();
    });

    private async void RefreshAttendanceCalendarClick(object? sender, EventArgs e) =>
        await RunPeriodAsync(LoadAttendanceCalendarAsync);

    private async Task LoadAttendanceCalendarAsync()
    {
        var scope = PeriodScope();
        var days = await StudentAttendancePeriodData.LoadCalendarAsync(scope, calendarMonth);
        if (IsDisposed) return;
        calendarDays = days.ToDictionary(day => day.Date);
        loadedCalendar = true;
        string caption = scope.Course.Length == 0 ? "Whole Institute" : scope.Section.Length == 0 ? scope.Course :
            $"{scope.Course} - {scope.Section}";
        attendanceCalendarHeading.Text = $"Attendance Calendar · {calendarMonth:MMMM yyyy} · {caption}";
        int working = days.Count(day => day.Working);
        attendanceCalendarSummary.Text = $"Working days: {working} | Non-working: {days.Length - working}";
        DrawAttendanceCalendar();
        if (FirstOfMonth(scope.Date) == calendarMonth)
            await LoadCalendarStudentsAsync(scope);
        else
        {
            calendarStudents = [];
            calendarStudentSummary.Text = "Select a calendar day to show its student attendance.";
            FilterCalendarStudents(this, EventArgs.Empty);
        }
    }

    private void DrawAttendanceCalendar()
    {
        string Caption(int row, int column)
        {
            var date = CalendarDateAt(row, column);
            if (date == null || !calendarDays.TryGetValue(date.Value, out var day)) return "";
            string section = day.Sections == 1 ? "1 section" : $"{day.Sections} sections";
            return day.Working
                ? $"{date.Value.Day} · Working\n{section}\n{day.Absent} absent"
                : $"{date.Value.Day} · Non-working\nNo attendance\n{day.Absent} absent";
        }

        attendanceCalendarGrid.DataSource = Enumerable.Range(0, 6).Select(row => new PeriodWeek(
            Caption(row, 0), Caption(row, 1), Caption(row, 2), Caption(row, 3),
            Caption(row, 4), Caption(row, 5), Caption(row, 6))).ToArray();
    }

    private DateTime? CalendarDateAt(int row, int col)
    {
        if (row < 0 || col is < 0 or > 6) return null;
        int weekdayOffset = ((int)calendarMonth.DayOfWeek + 6) % 7;
        DateTime date = calendarMonth.AddDays(row * 7 + col - weekdayOffset);
        return date.Month == calendarMonth.Month ? date : null;
    }

    private async void AttendanceCalendarCellClick(object? sender, GridViewCellEventArgs e)
    {
        var date = CalendarDateAt(e.RowIndex, e.ColumnIndex);
        if (date == null || periodBusy) return;
        if (date.Value != periodDate.Value.Date && PeriodChanged() && MessageBox.Show(this,
                "Discard unsaved attendance changes for this selection?", Text, MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        fillingPeriodScope = true;
        try { periodDate.Value = date.Value; }
        finally { fillingPeriodScope = false; }
        if (periodBaseline?.Scope.Date != date.Value)
        {
            periodBaseline = null;
            if (periodRows != null)
            {
                periodRows.ColumnChanging -= PeriodCellChanging;
                periodRows.ColumnChanged -= PeriodCellChanged;
            }
            periodRows = null;
            periodGrid.DataSource = null;
            periodUndo.Clear();
            periodFeedback.Text = "Load the selected day to mark absences.";
            periodSummary.Text = EmptyPeriodSummary;
        }
        DrawAttendanceCalendar();
        await RunPeriodAsync(() => LoadCalendarStudentsAsync(PeriodScope()));
    }

    private void FormatAttendanceCalendarCell(object? sender, CellFormattingEventArgs e)
    {
        var cell = e.CellElement;
        var date = CalendarDateAt(cell.RowInfo.Index, cell.ColumnInfo.Index);
        cell.DrawFill = true;
        cell.GradientStyle = GradientStyles.Solid;
        if (date == null || !calendarDays.TryGetValue(date.Value, out var day))
        {
            cell.BackColor = Color.WhiteSmoke;
            return;
        }
        cell.BackColor = date.Value == periodDate.Value.Date ? Color.LightSkyBlue :
            !day.Working ? Color.MistyRose : day.Absent > 0 ? Color.LemonChiffon : Color.Honeydew;
    }

    private async Task LoadCalendarStudentsAsync(StudentAttendancePeriodData.Scope scope)
    {
        var students = await StudentAttendancePeriodData.LoadCalendarDayAsync(scope);
        if (IsDisposed) return;
        calendarStudents = students;
        calendarStudentSummary.Text = $"{scope.Date:dd MMM yyyy} | Students: {students.Length} | " +
            $"Working: {students.Count(student => student.Working)} | Absent: {students.Count(student => student.AbsentCount > 0)}";
        FilterCalendarStudents(this, EventArgs.Empty);
    }

    private void FilterCalendarStudents(object? sender, EventArgs e)
    {
        string search = calendarStudentSearch.Text.Trim();
        calendarStudentsGrid.DataSource = search.Length == 0 ? calendarStudents : calendarStudents.Where(student =>
            new[] { student.Id, student.Name, student.Course, student.Section, student.Admission, student.Mobile, student.Status }
                .Any(value => value.IndexOf(search, StringComparison.CurrentCultureIgnoreCase) >= 0)).ToArray();
    }

    private AbsenteeRow[] VisibleAbsentees()
    {
        if (!HasSelectedPeriod || periodRows == null) return [];
        return periodRows.DefaultView.Cast<DataRowView>().Select(view => view.Row).Where(row => (int)row["AbsentCount"] > 0)
            .Select(row => new AbsenteeRow(LocalQuery.Text(row, "StudentId"), LocalQuery.Text(row, "StudentName"),
                LocalQuery.Text(row, "Section"), LocalQuery.Text(row, "Admission"), LocalQuery.Text(row, "Mobile"),
                (int)row["AbsentCount"] == PeriodHours ? "Full Day" : "Partial", LocalQuery.Text(row, "AbsentPeriods"))).ToArray();
    }

    private void RefreshAbsenteeRows()
    {
        if (!HasSelectedPeriod)
        {
            absenteeGrid.DataSource = null;
            absenteeEmpty.Text = "Load a class day first to view absent students here.";
            exportAbsentees.Enabled = false;
            return;
        }
        var rows = VisibleAbsentees();
        absenteeGrid.DataSource = rows;
        absenteeEmpty.Text = rows.Length == 0 ? "No absentees are marked for the current selection." : "";
        exportAbsentees.Enabled = rows.Length > 0;
    }

    private async void RefreshDayOverviewClick(object? sender, EventArgs e) => await RunPeriodAsync(LoadDayOverviewAsync);

    private async Task LoadDayOverviewAsync()
    {
        dayOverview = await StudentAttendancePeriodData.LoadOverviewAsync(PeriodScope());
        if (!IsDisposed) RenderDayOverview(this, EventArgs.Empty);
    }

    private void RenderDayOverview(object? sender, EventArgs e)
    {
        if (dayOverview is not { } overview) return;
        var scope = PeriodScope();
        var sections = overview.Sections.Where(row =>
            (scope.Course.Length == 0 || row.Course == scope.Course) && (scope.Section.Length == 0 || row.Section == scope.Section)).ToArray();
        overviewSummary.Text = $"Selected scope: {sections.Sum(row => row.Absent)} absent | " +
            $"Whole Institute: {overview.InstituteAbsent} absent (saved attendance)";
        overviewGrid.DataSource = dayOverviewType.SelectedIndex switch
        {
            1 => sections.Select(row => new OverviewDisplayRow($"{row.Course} - {row.Section}", row.Absent)).ToArray(),
            2 => new[] { new OverviewDisplayRow("Whole Institute", overview.InstituteAbsent) },
            _ => overview.Classes.Where(row => scope.Course.Length == 0 || row.Course == scope.Course)
                .Select(row => new OverviewDisplayRow(row.Course, row.Absent)).ToArray()
        };
    }

    private void ExportAbsenteesClick(object? sender, EventArgs e)
    {
        var rows = VisibleAbsentees();
        if (rows.Length == 0)
        {
            periodFeedback.Text = "No absent students available to export.";
            return;
        }
        using var file = new SaveFileDialog
        {
            Filter = "Excel workbook (*.xlsx)|*.xlsx",
            DefaultExt = "xlsx",
            FileName = $"absentees_{periodDate.Value:yyyy-MM-dd}.xlsx"
        };
        if (file.ShowDialog(this) != DialogResult.OK) return;

        try
        {
            var columns = new (string Key, string Header)[]
            {
                ("StudentId", "Student ID"), ("StudentName", "Student Name"), ("Section", "Section"),
                ("Admission", "Admission No"), ("Mobile", "Mobile"), ("Status", "Status"), ("AbsentPeriods", "Absent Periods")
            };
            FeeReportExport.Excel(file.FileName, new FeeReportExport.Worksheet("Absentees", columns,
                rows.Select(row => new Dictionary<string, object>
                {
                    ["StudentId"] = row.StudentId, ["StudentName"] = row.StudentName, ["Section"] = row.Section,
                    ["Admission"] = row.Admission, ["Mobile"] = row.Mobile, ["Status"] = row.Status,
                    ["AbsentPeriods"] = row.AbsentPeriods
                }).ToArray()));
            periodFeedback.Text = "Absentees Excel exported successfully.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
        {
            periodFeedback.Text = error.Message;
        }
    }
}
