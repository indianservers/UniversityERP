using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentAttendance : RadForm
{
    private static readonly string[] MonthNames = CultureInfo.InvariantCulture.DateTimeFormat.MonthNames.Take(12).ToArray();
    private ClassAttendanceData.Metadata? metadata;
    private StudentAttendanceMonthlyData.Matrix? baseline;
    private DataTable? entries;
    private readonly Stack<(DataRow Row, string Column, object Value)[]> undoHistory = new();
    private readonly Stack<(DataRow Row, string Column, object Value)[]> redoHistory = new();
    private bool restoring;
    private bool busy;
    private bool updatingScope;
    private int invalidMonthlyCells;
    private DataRow? firstInvalidMonthlyRow;
    private string? firstInvalidMonthlyColumn;

    public StudentAttendance()
    {
        InitializeComponent();
        startingMonth.Items.AddRange(MonthNames);
        startingMonth.SelectedIndex = 5;
        monthlySort.Items.AddRange(new[] { "Name A–Z", "Student ID", "Attendance ↑" });
        monthlySort.SelectedIndex = 0;
        UpdateActions();
    }

    private async void StudentAttendanceShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var loaded = await ClassAttendanceData.LoadMetadataAsync();
        if (IsDisposed) return;
        metadata = loaded;
        updatingScope = true;
        try
        {
            monthlyCourse.Items.AddRange(loaded.Scopes.Select(scope => scope.Course).Distinct().ToArray());
            monthlyYear.Items.AddRange(loaded.Years);
            monthlyYear.SelectedIndex = Array.IndexOf(loaded.Years, loaded.CurrentYear);
        }
        finally { updatingScope = false; }
        await PopulatePeriodControlsAsync(loaded);
    });

    private void ChangeCourse(object? sender, EventArgs e)
    {
        if (updatingScope || metadata == null) return;
        updatingScope = true;
        try
        {
            monthlySection.Items.Clear();
            monthlySection.Items.Add("All Sections");
            monthlySection.Items.AddRange(metadata.Scopes.Where(scope => scope.Course == monthlyCourse.Text && scope.Section.Length > 0)
                .Select(scope => scope.Section).Distinct().ToArray());
            monthlySection.SelectedIndex = 0;
        }
        finally { updatingScope = false; }
        ScopeChanged(this, EventArgs.Empty);
    }

    private void ScopeChanged(object? sender, EventArgs e)
    {
        if (updatingScope || baseline == null) return;
        if (HasLoadedMonthlyScope && baseline.Students.Length > 0)
            ShowMonthlyEditStatus();
        else
            feedback.Text = HasLoadedMonthlyScope
                ? "No students found for the selected class and section."
                : "Filters changed. Load Monthly Attendance before saving.";
        UpdateActions();
    }

    private void StudentAttendanceClosing(object? sender, FormClosingEventArgs e)
    {
        if (e.Cancel || e.CloseReason is CloseReason.WindowsShutDown or CloseReason.TaskManagerClosing) return;

        attendanceMatrix.EndEdit();
        periodGrid.EndEdit();
        if (!HasUnsavedMonthlyEdits() && !PeriodChanged()) return;

        e.Cancel = MessageBox.Show(this, "Close and discard unsaved attendance changes?", Text,
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes;
    }


    private async void LoadMonthlyClick(object? sender, EventArgs e)
    {
        attendanceMatrix.EndEdit();
        if (HasUnsavedMonthlyEdits() && MessageBox.Show(this,
                "Reload and discard unsaved monthly attendance?", Text, MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;

        await RunAsync(LoadMonthlyAsync);
    }

    private bool HasUnsavedMonthlyEdits() => CountUnsavedMonthlyEdits() > 0;

    private int CountUnsavedMonthlyEdits()
    {
        if (baseline == null || entries == null) return 0;

        return entries.Rows.Cast<DataRow>().Where(row => row.RowState == DataRowState.Modified || row.HasVersion(DataRowVersion.Proposed))
            .Sum(row => baseline.Months.Count(month =>
                !Equals(row[month.Column], row[month.Column, DataRowVersion.Original])));
    }

    private void ShowMonthlyEditStatus(bool showCleanStatus = true)
    {
        var (countInvalid, firstInvalid, row, column) = FindInvalidMonthlyCells();
        firstInvalidMonthlyRow = row;
        firstInvalidMonthlyColumn = column;
        invalidMonthlyCells = countInvalid;
        if (invalidMonthlyCells > 0)
        {
            feedback.Text = invalidMonthlyCells == 1 ? $"1 invalid cell. {firstInvalid}"
                : $"{invalidMonthlyCells} invalid cells. {firstInvalid}";
            return;
        }

        if (!showCleanStatus) return;

        int count = CountUnsavedMonthlyEdits();
        feedback.Text = count switch
        {
            0 => "All changes saved.",
            1 => "1 unsaved change.",
            _ => $"{count} unsaved changes."
        };
    }


    private (int Count, string? First, DataRow? Row, string? Column) FindInvalidMonthlyCells()
    {
        if (baseline == null || entries == null || entries.Rows.Count == 0) return (0, null, null, null);
        var working = entries.Rows[0];
        int invalid = 0;
        string? first = null;
        DataRow? firstRow = null;
        string? firstColumn = null;
        foreach (var month in baseline.Months)
        {
            decimal limit = (decimal)working[month.Column];
            if (limit < 0 || limit > month.Days || limit * 2m % 1m != 0)
            {
                invalid++;
                if (first == null)
                {
                    first = $"Working Days, {month.Label} must be 0–{month.Days} in half-day steps.";
                    firstRow = working;
                    firstColumn = month.Column;
                }
            }
            foreach (DataRow row in entries.Rows.Cast<DataRow>().Skip(1))
            {
                decimal present = (decimal)row[month.Column];
                if (present < 0 || present > month.Days || present > limit ||
                    (present * 2m % 1m != 0 && !Equals(present, row[month.Column, DataRowVersion.Original])))
                {
                    invalid++;
                    if (first == null)
                    {
                        first = $"{row["StudentName"]} ({row["StudentId"]}), {month.Label} must be 0–{Math.Max(0, Math.Min(limit, month.Days)):0.##} in half-day steps.";
                        firstRow = row;
                        firstColumn = month.Column;
                    }
                }
            }
        }
        return (invalid, first, firstRow, firstColumn);
    }


    private void GoToFirstMonthlyError(object? sender, EventArgs e)
    {
        attendanceMatrix.EndEdit();
        if (!CanEditMatrix || firstInvalidMonthlyRow == null || firstInvalidMonthlyColumn == null) return;

        monthlySearch.Clear();
        belowAttendanceThreshold.IsChecked = false;
        var column = attendanceMatrix.Columns.First(item => item.FieldName == firstInvalidMonthlyColumn);
        if (!column.IsVisible) showFutureMonths.IsChecked = true;
        var row = attendanceMatrix.Rows.FirstOrDefault(item =>
            item.DataBoundItem is DataRowView view && view.Row == firstInvalidMonthlyRow);
        if (row == null) return;

        attendanceMatrix.CurrentRow = row;
        attendanceMatrix.CurrentColumn = column;
        attendanceMatrix.Focus();
    }


    private async Task LoadMonthlyAsync()
    {
        var loaded = await StudentAttendanceMonthlyData.LoadAsync(monthlyCourse.Text,
            monthlySection.SelectedIndex <= 0 ? "" : monthlySection.Text, monthlyYear.Text, startingMonth.SelectedIndex + 1);
        if (IsDisposed) return;
        baseline = loaded;
        undoHistory.Clear();
        redoHistory.Clear();
        if (entries != null)
        {
            entries.ColumnChanging -= MatrixCellChanging;
            entries.ColumnChanged -= MatrixCellChanged;
            entries.DefaultView.ListChanged -= MonthlyRosterChanged;
        }
        var table = new DataTable();
        table.Columns.Add("Working", typeof(bool));
        table.Columns.Add("StudentId", typeof(string));
        table.Columns.Add("StudentName", typeof(string));
        table.Columns.Add("Section", typeof(string));
        table.Columns.Add("Admission", typeof(string));
        table.Columns.Add("Mobile", typeof(string));
        table.Columns.Add("Total", typeof(decimal));
        table.Columns.Add("AttendanceRate", typeof(decimal));
        foreach (var month in loaded.Months) table.Columns.Add(month.Column, typeof(decimal));

        if (loaded.Students.Length > 0)
        {
            AddGridRow(table, true, "Working", "Working Days", "-", "-", "", loaded.Working);
            foreach (var student in loaded.Students)
                AddGridRow(table, false, student.Id, student.Name, student.Section, student.Admission, student.Mobile, student.Present);
        }
        table.ColumnChanging += MatrixCellChanging;
        table.ColumnChanged += MatrixCellChanged;
        entries = table;
        attendanceMatrix.BeginUpdate();
        try
        {
            attendanceMatrix.DataSource = null;
            for (int index = 0; index < loaded.Months.Length; index++)
            {
                var month = loaded.Months[index];
                var column = (GridViewDecimalColumn)attendanceMatrix.Columns["Month" + (index + 1)];
                column.FieldName = month.Column;
                column.HeaderText = month.Label;
                column.Maximum = month.Days;
                column.IsVisible = showFutureMonths.IsChecked || month.Start <= DateTime.Today;
            }
            UpdateMonthlyTotals();
            table.AcceptChanges();
            attendanceMatrix.DataSource = table.DefaultView;
            table.DefaultView.ListChanged += MonthlyRosterChanged;
            FilterMonthlyChanged(this, EventArgs.Empty);
        }
        finally { attendanceMatrix.EndUpdate(); }
        feedback.Text = loaded.Students.Length == 0
            ? "No students found for the selected class and section."
            : $"Students: {loaded.Students.Length} | {monthlySection.Text} | {loaded.Months[0].Label} to {loaded.Months[11].Label}";
        ShowMonthlyEditStatus(showCleanStatus: false);
    }

    private void ShowMonthlyIdentifiersChanged(object? sender, EventArgs e)
    {
        attendanceMatrix.EndEdit();
        attendanceMatrix.BeginUpdate();
        try
        {
            bool visible = showMonthlyIdentifiers.IsChecked;
            matrixStudentId.IsVisible = visible;
            matrixSection.IsVisible = visible;
            matrixAdmission.IsVisible = visible;
        }
        finally { attendanceMatrix.EndUpdate(); }
    }


    private void ShowFutureMonthsChanged(object? sender, EventArgs e)
    {
        if (baseline == null) return;

        attendanceMatrix.EndEdit();
        attendanceMatrix.BeginUpdate();
        try
        {
            for (int index = 0; index < baseline.Months.Length; index++)
                attendanceMatrix.Columns["Month" + (index + 1)].IsVisible =
                    showFutureMonths.IsChecked || baseline.Months[index].Start <= DateTime.Today;
        }
        finally { attendanceMatrix.EndUpdate(); }
    }

    private static void AddGridRow(DataTable table, bool working, string id, string name, string section, string admission,
        string mobile, decimal[] days)
    {
        var row = table.NewRow();
        row["Working"] = working;
        row["StudentId"] = id;
        row["StudentName"] = name;
        row["Section"] = section;
        row["Admission"] = admission;
        row["Mobile"] = mobile;
        for (int index = 0; index < days.Length; index++)
            row[index + 8] = days[index];
        table.Rows.Add(row);
    }

    private void FilterMonthlyChanged(object? sender, EventArgs e)
    {
        if (entries == null) return;
        attendanceMatrix.EndEdit();
        string query = monthlySearch.Text.Trim().Replace("'", "''");
        query = string.Concat(query.Select(ch => ch is '%' or '*' or '[' or ']' ? $"[{ch}]" : ch.ToString()));
        var filters = new List<string>();
        if (query.Length > 0)
            filters.Add($"(StudentName LIKE '%{query}%' OR StudentId LIKE '%{query}%' OR Admission LIKE '%{query}%')");
        if (belowAttendanceThreshold.IsChecked)
        {
            string threshold = (attendanceThreshold.Value / 100m).ToString(CultureInfo.InvariantCulture);
            filters.Add($"AttendanceRate < {threshold}");
        }

        entries.DefaultView.RowFilter = filters.Count == 0
            ? ""
            : $"Working = true OR ({string.Join(" AND ", filters)})";
        entries.DefaultView.Sort = "Working DESC, " + (monthlySort.SelectedIndex switch
        {
            1 => "StudentId ASC",
            2 => "Total ASC, StudentName ASC",
            _ => "StudentName ASC"
        });
        UpdateMonthlyRosterCount();
    }

    private void MonthlyRosterChanged(object? sender, System.ComponentModel.ListChangedEventArgs e) =>
        UpdateMonthlyRosterCount();

    private void UpdateMonthlyRosterCount()
    {
        if (entries == null || baseline == null) return;
        int workingRows = entries.Rows.Count > 0 ? 1 : 0;
        monthlyVisibleCount.Text = $"{entries.DefaultView.Count - workingRows} of {baseline.Students.Length} students shown";
    }


    private void MatrixCellChanging(object? sender, DataColumnChangeEventArgs e)
    {
        if (restoring || e.Column == null || e.Column.Ordinal < 8 || Equals(e.Row[e.Column], e.ProposedValue)) return;
        undoHistory.Push([(e.Row, e.Column.ColumnName, e.Row[e.Column])]);
        redoHistory.Clear();
        UpdateActions();
    }

    private void MatrixCellChanged(object? sender, DataColumnChangeEventArgs e)
    {
        if (restoring || e.Column == null || e.Column.Ordinal < 8) return;
        UpdateMonthlyTotals(e.Row);
        ShowMonthlyEditStatus();
        UpdateActions();
    }

    private void UpdateMonthlyTotals(DataRow? edited = null)
    {
        if (baseline == null || entries == null || entries.Rows.Count == 0)
        {
            monthlySummary.Text = "";
            return;
        }

        var working = entries.Rows[0];
        var today = DateTime.Today;
        var eligible = baseline.Months.Where(month => month.Start <= today &&
            (decimal)working[month.Column] > 0).ToArray();
        decimal workingTotal = eligible.Sum(month => (decimal)working[month.Column]);

        void UpdateRow(DataRow row)
        {
            decimal present = eligible.Sum(month => (decimal)row[month.Column]);
            row["Total"] = present;
            row["AttendanceRate"] = row == working || workingTotal == 0
                ? DBNull.Value
                : (object)(present / workingTotal);
        }

        if (edited != null && edited != working)
            UpdateRow(edited);
        else
            foreach (DataRow row in entries.Rows)
                UpdateRow(row);

        UpdateMonthlySummary();
    }

    private void UpdateMonthlySummary()
    {
        if (entries == null || entries.Rows.Count == 0) return;

        decimal workingTotal = (decimal)entries.Rows[0]["Total"];
        var rates = entries.Rows.Cast<DataRow>().Skip(1).Select(row => row["AttendanceRate"])
            .OfType<decimal>().ToArray();
        string average = rates.Length > 0 ? rates.Average().ToString("0.##%") : "—";
        decimal threshold = attendanceThreshold.Value / 100m;
        int below = rates.Count(rate => rate < threshold);
        monthlySummary.Text = $"Working days: {workingTotal:0.##}   Average attendance: {average}   Below {threshold:0.##%}: {below}";
    }

    private void MonthlyThresholdChanged(object? sender, EventArgs e)
    {
        FilterMonthlyChanged(sender, e);
        UpdateMonthlySummary();
    }

    private void CopyWorkingDaysClick(object? sender, EventArgs e)
    {
        if (!CanEditMatrix || baseline == null || entries == null) return;
        attendanceMatrix.EndEdit();
        var working = entries.Rows[0];
        var previous = new List<(DataRow Row, string Column, object Value)>();
        restoring = true;
        try
        {
            foreach (DataRow row in entries.Rows.Cast<DataRow>().Skip(1))
            {
                foreach (var month in baseline.Months.Where(month => !Equals(row[month.Column], working[month.Column])))
                {
                    previous.Add((row, month.Column, row[month.Column]));
                    row[month.Column] = working[month.Column];
                }
            }
        }
        finally { restoring = false; }

        UpdateMonthlyTotals();
        if (previous.Count > 0)
        {
            undoHistory.Push(previous.ToArray());
            redoHistory.Clear();
        }
        ShowMonthlyEditStatus();
        UpdateActions();
    }

    private void UndoMonthlyClick(object? sender, EventArgs e) =>
        ReplayMonthlyEdit(undoHistory, redoHistory);

    private void RedoMonthlyClick(object? sender, EventArgs e) =>
        ReplayMonthlyEdit(redoHistory, undoHistory);

    private void ReplayMonthlyEdit(Stack<(DataRow Row, string Column, object Value)[]> source,
        Stack<(DataRow Row, string Column, object Value)[]> destination)
    {
        if (!CanEditMatrix) return;
        attendanceMatrix.EndEdit();
        if (source.Count == 0) return;

        var changeSet = source.Pop();
        destination.Push(changeSet.Select(change =>
            (change.Row, change.Column, change.Row[change.Column])).ToArray());
        restoring = true;
        try
        {
            foreach (var change in changeSet) change.Row[change.Column] = change.Value;
        }
        finally { restoring = false; }
        UpdateMonthlyTotals();
        ShowMonthlyEditStatus();
        UpdateActions();
    }


    private async void SaveMonthlyClick(object? sender, EventArgs e)
    {
        if (!CanEditMatrix || baseline == null || entries == null) return;
        attendanceMatrix.EndEdit();
        if (invalidMonthlyCells > 0) return;
        var loaded = baseline;
        decimal[] Extract(DataRow row) => loaded.Months.Select(month => row[month.Column] is decimal number ? number : 0).ToArray();
        var working = Extract(entries.Rows[0]);
        var studentDays = entries.Rows.Cast<DataRow>().Skip(1).ToDictionary(row => LocalQuery.Text(row, "StudentId"), Extract);
        await RunAsync(async () =>
        {
            int count = await StudentAttendanceMonthlyData.SaveAsync(loaded, working, studentDays);
            if (IsDisposed) return;
            await LoadMonthlyAsync();
            if (!IsDisposed) feedback.Text = $"Monthly attendance saved for {count} student(s).";
        });
    }

    private bool HasLoadedMonthlyScope => baseline != null && baseline.Course == monthlyCourse.Text &&
        baseline.Section == (monthlySection.SelectedIndex <= 0 ? "" : monthlySection.Text) &&
        baseline.Year == monthlyYear.Text && baseline.StartMonth == startingMonth.SelectedIndex + 1;

    private bool CanEditMatrix => HasLoadedMonthlyScope && baseline is { Students.Length: > 0 };

    private void UpdateActions()
    {
        loadMonthly.Enabled = !busy && metadata != null;
        monthlySummary.Visible = monthlyVisibleCount.Visible = HasLoadedMonthlyScope;
        copyWorkingDays.Enabled = attendanceMatrix.Enabled = !busy && CanEditMatrix;
        saveMonthly.Enabled = !busy && CanEditMatrix && invalidMonthlyCells == 0;
        undoMonthly.Enabled = !busy && CanEditMatrix && undoHistory.Count > 0;
        redoMonthly.Enabled = !busy && CanEditMatrix && redoHistory.Count > 0;
        firstMonthlyError.Visible = CanEditMatrix && invalidMonthlyCells > 0;
        firstMonthlyError.Enabled = !busy;
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        monthlyFilters.Enabled = false;
        UpdateActions();
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                monthlyFilters.Enabled = true;
                UpdateActions();
            }
        }
    }
}
