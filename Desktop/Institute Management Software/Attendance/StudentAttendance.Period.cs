using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentAttendance
{
    private StudentAttendancePeriodData.Day? periodBaseline;
    private DataTable? periodRows;
    private readonly Stack<(DataRow Row, int Mask)[]> periodUndo = new();
    private bool loadingPeriod;
    private bool periodBusy;
    private bool pendingPeriodToolRefresh;
    private bool restoringPeriod;

    private async Task PopulatePeriodControlsAsync(ClassAttendanceData.Metadata loaded)
    {
        fillingPeriodScope = true;
        try
        {
            periodCourse.Items.AddRange(loaded.Scopes.Select(scope => scope.Course).Distinct().ToArray());
            periodSection.Items.Add("All Sections");
            periodSection.SelectedIndex = 0;
            periodHours.Items.AddRange(Enumerable.Range(1, 12).Select(value => value.ToString()).ToArray());
            periodHours.SelectedIndex = 7;
            periodSort.Items.AddRange(new[] { "Student Name", "Roll / Admission No", "Student ID", "Mobile", "Attendance" });
            periodSort.SelectedIndex = 0;
            periodFilter.Items.AddRange(new[] { "All Students", "Only Selected / Absent", "Only Present", "Partially Absent" });
            periodFilter.SelectedIndex = 0;
            periodDate.Value = DateTime.Today;
            var defaults = await StudentAttendancePeriodData.LoadDefaultsAsync();
            if (IsDisposed) return;
            periodHours.SelectedIndex = defaults.Hours - 1;
            attendanceTabs.SelectedPage = defaults.MonthlyFirst ? monthlyAttendancePage : periodAttendancePage;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) periodFeedback.Text = error.Message;
        }
        finally
        {
            fillingPeriodScope = false;
            if (!IsDisposed) UpdatePeriodActions();
        }
    }

    private bool fillingPeriodScope;

    private void PeriodCourseChanged(object? sender, EventArgs e)
    {
        if (fillingPeriodScope || metadata == null) return;
        fillingPeriodScope = true;
        try
        {
            periodSection.Items.Clear();
            periodSection.Items.Add("All Sections");
            periodSection.Items.AddRange(metadata.Scopes.Where(scope => scope.Course == periodCourse.Text && scope.Section.Length > 0)
                .Select(scope => scope.Section).Distinct().ToArray());
            periodSection.SelectedIndex = 0;
        }
        finally { fillingPeriodScope = false; }
        PeriodScopeChanged(this, EventArgs.Empty);
    }

    private StudentAttendancePeriodData.Scope PeriodScope() => new(periodCourse.Text,
        periodSection.SelectedIndex <= 0 ? "" : periodSection.Text,
        metadata?.CurrentYear ?? "", periodDate.Value.Date);

    private int PeriodHours => Math.Max(1, periodHours.SelectedIndex + 1);

    private bool HasSelectedPeriod => periodBaseline is { Students.Length: > 0 } &&
        periodBaseline.Scope == PeriodScope();

    private void PeriodScopeChanged(object? sender, EventArgs e)
    {
        if (fillingPeriodScope) return;
        UpdatePeriodActions();
        if (!HasSelectedPeriod)
            periodFeedback.Text = "Choose a date and class, then load the day to mark absences.";
        RefreshPeriodToolsForScope();
    }

    private async void LoadPeriodClick(object? sender, EventArgs e) => await RunPeriodAsync(() => LoadPeriodAsync(true));

    private async Task LoadPeriodAsync(bool confirmDiscard = false)
    {
        var scope = PeriodScope();
        if (confirmDiscard && PeriodChanged() && MessageBox.Show(this,
                "Discard unsaved attendance changes for this selection?", Text, MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        var loaded = await StudentAttendancePeriodData.LoadDayAsync(scope);
        if (IsDisposed) return;
        periodBaseline = loaded;
        periodUndo.Clear();
        if (periodRows != null)
        {
            periodRows.ColumnChanging -= PeriodCellChanging;
            periodRows.ColumnChanged -= PeriodCellChanged;
        }
        var table = new DataTable();
        table.Columns.Add("Pick", typeof(bool));
        foreach (string key in new[] { "StudentId", "StudentName", "Section", "Admission", "Mobile", "Status", "AbsentPeriods" })
            table.Columns.Add(key, typeof(string));
        table.Columns.Add("AbsentCount", typeof(int));
        foreach (string field in StudentAttendancePeriodData.Periods) table.Columns.Add(field, typeof(bool));

        loadingPeriod = true;
        try
        {
            periodHours.SelectedIndex = loaded.Hours - 1;
            foreach (var student in loaded.Students)
            {
                var row = table.NewRow();
                row["Pick"] = false;
                row["StudentId"] = student.Id;
                row["StudentName"] = student.Name;
                row["Admission"] = student.Admission;
                row["Section"] = student.Section;
                row["Mobile"] = student.Mobile;
                SetPeriodMask(row, student.AbsentMask);
                SetPeriodStatus(row);
                table.Rows.Add(row);
            }
            periodRows = table;
            periodGrid.DataSource = table.DefaultView;
            table.ColumnChanging += PeriodCellChanging;
            table.ColumnChanged += PeriodCellChanged;
            RefreshPeriodColumns();
            FilterPeriodRows(this, EventArgs.Empty);
        }
        finally { loadingPeriod = false; }
        periodFeedback.Text = loaded.Students.Length == 0 ? "No students found for the selected class and section." :
            loaded.Working ? $"Working day ({loaded.Hours} periods)." : "No working day has been saved for this date.";
        UpdatePeriodActions();
    }

    private void PeriodHoursChanged(object? sender, EventArgs e)
    {
        if (loadingPeriod || fillingPeriodScope) return;
        RefreshPeriodColumns();
        if (periodRows == null) return;
        foreach (DataRow row in periodRows.Rows) SetPeriodStatus(row);
        FilterPeriodRows(this, EventArgs.Empty);
        UpdatePeriodActions();
    }

    private void RefreshPeriodColumns()
    {
        string[] labels = periodBaseline?.Subjects ?? StudentAttendancePeriodData.Periods;
        periodBulkPeriod.Items.Clear();
        periodBulkPeriod.Items.Add("All Periods");
        for (int index = 0; index < StudentAttendancePeriodData.Periods.Length; index++)
        {
            var column = periodGrid.Columns[StudentAttendancePeriodData.Periods[index]];
            column.HeaderText = labels[index];
            column.IsVisible = index < PeriodHours;
            if (index < PeriodHours) periodBulkPeriod.Items.Add(labels[index]);
        }
        periodBulkPeriod.SelectedIndex = 0;
    }

    private void FilterPeriodRows(object? sender, EventArgs e)
    {
        if (periodRows == null) return;
        periodGrid.EndEdit();
        string query = periodSearch.Text.Trim().Replace("'", "''");
        query = string.Concat(query.Select(ch => ch is '%' or '*' or '[' or ']' ? $"[{ch}]" : ch.ToString()));
        string search = query.Length == 0 ? "" :
            $"(StudentName LIKE '%{query}%' OR StudentId LIKE '%{query}%' OR Admission LIKE '%{query}%' OR Mobile LIKE '%{query}%')";
        string filter = periodFilter.SelectedIndex switch
        {
            1 => "(Pick = true OR AbsentCount > 0)",
            2 => "AbsentCount = 0",
            3 => $"(AbsentCount > 0 AND AbsentCount < {PeriodHours})",
            _ => ""
        };
        periodRows.DefaultView.RowFilter = string.Join(" AND ", new[] { search, filter }.Where(value => value.Length > 0));
        periodRows.DefaultView.Sort = periodSort.SelectedIndex switch
        {
            1 => "Admission ASC, StudentName ASC",
            2 => "StudentId ASC",
            3 => "Mobile ASC, StudentName ASC",
            4 => "AbsentCount DESC, StudentName ASC",
            _ => "StudentName ASC"
        };
    }

    private void PeriodCellChanging(object? sender, DataColumnChangeEventArgs e)
    {
        if (restoringPeriod || e.Column == null || e.Column.Ordinal < 9 || Equals(e.Row[e.Column], e.ProposedValue)) return;
        periodUndo.Push([(e.Row, ReadPeriodMask(e.Row))]);
    }

    private void PeriodCellChanged(object? sender, DataColumnChangeEventArgs e)
    {
        if (restoringPeriod || e.Column == null || e.Column.Ordinal < 9) return;
        SetPeriodStatus(e.Row);
        UpdatePeriodActions();
    }

    private static int ReadPeriodMask(DataRow row)
    {
        int mask = 0;
        for (int index = 0; index < StudentAttendancePeriodData.Periods.Length; index++)
            if (row[StudentAttendancePeriodData.Periods[index]] is true) mask |= 1 << index;
        return mask;
    }

    private static void SetPeriodMask(DataRow row, int mask)
    {
        for (int index = 0; index < StudentAttendancePeriodData.Periods.Length; index++)
        {
            string column = StudentAttendancePeriodData.Periods[index];
            bool present = (mask & (1 << index)) != 0;
            if (!Equals(row[column], present)) row[column] = present;
        }
    }

    private void SetPeriodStatus(DataRow row)
    {
        int mask = ReadPeriodMask(row);
        int count = StudentAttendancePeriodData.CountPeriods(mask, PeriodHours);
        row["AbsentCount"] = count;
        row["Status"] = count == 0 ? "Present" : count == PeriodHours ? "Absent" : "Partial";
        string[] captions = periodBaseline?.Subjects ?? StudentAttendancePeriodData.Periods;
        row["AbsentPeriods"] = count == 0 ? "Present" : string.Join(", ", captions
            .Take(PeriodHours).Where((_, index) => (mask & (1 << index)) != 0));
    }

    private void MarkPresentClick(object? sender, EventArgs e) => ApplyBulkPeriod(false);
    private void MarkAbsentClick(object? sender, EventArgs e) => ApplyBulkPeriod(true);

    private void ApplyBulkPeriod(bool absent)
    {
        if (!HasSelectedPeriod || periodRows == null) return;
        periodGrid.EndEdit();
        var visible = periodRows.DefaultView.Cast<DataRowView>().Select(view => view.Row).ToArray();
        bool selected = periodRows.Rows.Cast<DataRow>().Any(row => row["Pick"] is true);
        var rows = selected ? visible.Where(row => row["Pick"] is true).ToArray() : visible;
        if (rows.Length == 0 || MessageBox.Show(this,
                $"Mark {rows.Length} student(s) {(absent ? "absent" : "present")} for {periodBulkPeriod.Text}?",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;

        int periodMask = periodBulkPeriod.SelectedIndex <= 0 ? (1 << PeriodHours) - 1 : 1 << (periodBulkPeriod.SelectedIndex - 1);
        var prior = rows.Select(row => (Row: row, Mask: ReadPeriodMask(row))).ToArray();
        periodUndo.Push(prior);
        ApplyMasks(prior.Select(item => (item.Row, absent ? item.Mask | periodMask : item.Mask & ~periodMask)));
    }

    private void ApplyMasks(IEnumerable<(DataRow Row, int Mask)> rows)
    {
        restoringPeriod = true;
        try
        {
            foreach (var (row, mask) in rows)
            {
                SetPeriodMask(row, mask);
                SetPeriodStatus(row);
            }
        }
        finally { restoringPeriod = false; }
        UpdatePeriodActions();
    }

    private void UndoPeriodClick(object? sender, EventArgs e)
    {
        periodGrid.EndEdit();
        if (periodUndo.Count > 0) ApplyMasks(periodUndo.Pop());
    }

    private void ClearPeriodClick(object? sender, EventArgs e)
    {
        if (periodBaseline == null || periodRows == null || !PeriodChanged() || MessageBox.Show(this,
                "Discard all unsaved period attendance changes?", Text, MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        var saved = periodBaseline.Students.ToDictionary(student => student.Id, student => student.AbsentMask);
        periodHours.SelectedIndex = periodBaseline.Hours - 1;
        ApplyMasks(periodRows.Rows.Cast<DataRow>().Select(row => (row, saved[(string)row["StudentId"]])));
        periodUndo.Clear();
        UpdatePeriodActions();
    }

    private bool PeriodChanged()
    {
        if (periodBaseline == null || periodRows == null || periodBaseline.Students.Length == 0) return false;
        return periodBaseline.Hours != PeriodHours ||
            periodRows.Rows.Cast<DataRow>().Zip(periodBaseline.Students, (row, student) => ReadPeriodMask(row) != student.AbsentMask).Any(changed => changed);
    }

    private async void SavePeriodClick(object? sender, EventArgs e)
    {
        if (!HasSelectedPeriod || periodBaseline == null || periodRows == null) return;
        periodGrid.EndEdit();
        var day = periodBaseline;
        var requested = periodRows.Rows.Cast<DataRow>().ToDictionary(row => (string)row["StudentId"], ReadPeriodMask);
        await RunPeriodAsync(async () =>
        {
            var result = await StudentAttendancePeriodData.SaveDayAsync(day, PeriodHours, requested);
            if (IsDisposed) return;
            await LoadPeriodAsync();
            if (!IsDisposed) periodFeedback.Text = $"Attendance saved. {result.Students} absent student(s), {result.Marks} period absence(s).";
        });
    }

    private async void SavePeriodDefaultClick(object? sender, EventArgs e) => await RunPeriodAsync(async () =>
    {
        await StudentAttendancePeriodData.SaveDefaultAsync(PeriodHours);
        if (!IsDisposed) periodFeedback.Text = "Institute default working periods saved.";
    });

    private async Task RunPeriodAsync(Func<Task> action)
    {
        if (periodBusy) return;
        periodBusy = true;
        ApplyPeriodActions();
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) periodFeedback.Text = error.Message;
        }
        finally
        {
            periodBusy = false;
            if (!IsDisposed)
            {
                UpdatePeriodActions();
                if (pendingPeriodToolRefresh)
                {
                    pendingPeriodToolRefresh = false;
                    if (IsHandleCreated) BeginInvoke(new Action(() =>
                    {
                        if (!IsDisposed) PeriodToolChanged(this, EventArgs.Empty);
                    }));
                }
            }
        }
    }

    private void ApplyPeriodActions()
    {
        periodFilters.Enabled = !periodBusy;
        loadPeriod.Enabled = !periodBusy && metadata != null && periodCourse.SelectedIndex >= 0;
        savePeriodDefault.Enabled = !periodBusy && metadata != null;
        savePeriod.Enabled = periodGrid.Enabled = markPeriodPresent.Enabled = markPeriodAbsent.Enabled = !periodBusy && HasSelectedPeriod;
        clearPeriod.Enabled = !periodBusy && HasSelectedPeriod && PeriodChanged();
        undoPeriod.Enabled = !periodBusy && HasSelectedPeriod && periodUndo.Count > 0;
    }

    private const string EmptyPeriodSummary = "Students: 0 | Absent students: 0 | Full-day: 0 | Partial-day: 0 | Period absences: 0 | Attendance: —";

    private void UpdatePeriodActions()
    {
        ApplyPeriodActions();
        bool loadedScope = periodRows != null && periodBaseline?.Scope == PeriodScope();
        periodGrid.Visible = loadedScope;
        if (periodRows == null || !loadedScope)
        {
            periodSummary.Text = EmptyPeriodSummary;
            return;
        }
        var counts = periodRows.Rows.Cast<DataRow>().Select(row => (int)row["AbsentCount"]).ToArray();
        int marks = counts.Sum();
        decimal possibleMarks = (decimal)counts.Length * PeriodHours;
        string attendance = possibleMarks > 0 ? ((possibleMarks - marks) / possibleMarks).ToString("0.##%") : "—";
        periodSummary.Text = $"Students: {counts.Length} | Absent students: {counts.Count(count => count > 0)} | " +
            $"Full-day: {counts.Count(count => count == PeriodHours)} | Partial-day: {counts.Count(count => count > 0 && count < PeriodHours)} | " +
            $"Period absences: {marks} | Attendance: {attendance} | {(PeriodChanged() ? "Unsaved changes" : "All changes saved")}";
    }
}
