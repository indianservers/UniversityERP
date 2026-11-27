using System.Globalization;
using Telerik.WinControls;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringMarksData;

namespace Institute_Management_Software;

public sealed partial class MasteringMarks : RadForm
{
    private readonly System.Windows.Forms.Timer saveTimer = new() { Interval = 1500 };
    private readonly Dictionary<long, Dictionary<int, string?>> changes = new();
    private string year = "";
    private Sheet? sheet;
    private bool busy;
    private bool binding;

    public MasteringMarks()
    {
        InitializeComponent();
        InitializeMarksTools();
        course.SelectedIndexChanged += SheetSelectionChanged;
        section.SelectedIndexChanged += SheetSelectionChanged;
        exam.SelectedIndexChanged += SheetSelectionChanged;
        saveTimer.Tick += async (_, _) => { saveTimer.Stop(); await SaveSheetAsync(); };
        Disposed += (_, _) => saveTimer.Dispose();
        UpdateActions();
    }

    private async void FormShown(object? sender, EventArgs e)
    {
        await RunAsync("Loading exam context…", async () =>
        {
            var context = await LoadContextAsync();
            year = context.Year;
            academicYear.Text = $"Current Academic Year: {year}";
            Fill(course, context.Courses, "Select course");
            Fill(section, [], "Select section");
            Fill(exam, [], "Select exam");
            feedback.Text = "Select course, section and exam.";
        });
    }

    private async void CourseChanged(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (busy || binding) return;
        string current = Choice(course);
        Fill(section, [], "Select section");
        Fill(exam, [], "Select exam");
        if (current.Length == 0) return;
        await RunAsync("Loading sections and exams…", async () =>
        {
            var sections = LoadSectionsAsync(current);
            var exams = LoadExamsAsync(current, year);
            await Task.WhenAll(sections, exams);
            Fill(section, sections.Result, "Select section");
            if (sections.Result.Length == 1) section.SelectedIndex = 1;
            Fill(exam, exams.Result, "Select exam");
            feedback.Text = ScopeMessage() ?? "Select section and exam, then load the marksheet.";
        });
    }

    private static void Fill(RadDropDownList list, IEnumerable<string> values, string placeholder)
    {
        list.Items.Clear();
        list.Items.Add(placeholder);
        foreach (string value in values) list.Items.Add(value);
        list.SelectedIndex = 0;
    }

    private static string Choice(RadDropDownList list) => list.SelectedIndex > 0 ? list.Text : "";

    private SheetKey SelectedSheet => new(Choice(course), Choice(section), Choice(exam), year);
    private bool SelectedSheetIsLoaded => sheet != null && sheet.Key == SelectedSheet;

    private string? ScopeMessage() => sheet != null && !SelectedSheetIsLoaded
        ? $"Showing {sheet.Key.Course} · {sheet.Key.Section} · {sheet.Key.Exam}. Load the selected marksheet to work on it."
        : null;

    private void SheetSelectionChanged(object? sender, EventArgs e)
    {
        if (busy || binding || sheet == null) return;
        UpdateActions();
        ScheduleSave();
        feedback.Text = ScopeMessage() ?? $"Loaded {sheet.Key.Course} · {sheet.Key.Section} · {sheet.Key.Exam}.";
    }

    private async void LoadClick(object? sender, EventArgs e)
    {
        var key = SelectedSheet;
        if (key.Course.Length == 0 || key.Section.Length == 0 || key.Exam.Length == 0)
        {
            feedback.Text = "Select course, section and exam.";
            return;
        }
        if (!ConfirmDiscard()) return;
        await RunAsync("Loading marksheet…", async () =>
        {
            BindSheet(await LoadSheetAsync(key));
            feedback.Text = marks.Rows.Count == 0 ? "No students loaded." : $"{marks.Rows.Count} students loaded.";
        });
    }

    private void BindSheet(Sheet value)
    {
        binding = true;
        marks.BeginUpdate();
        try
        {
            sheet = value;
            changes.Clear();
            accepted.Clear();
            invalid.Clear();
            undo.Clear();
            redo.Clear();
            marks.Rows.Clear();
            foreach (var column in marks.Columns.Where(column => column.Tag is Paper).ToArray())
                marks.Columns.Remove(column);
            foreach (var paper in value.Papers)
            {
                marks.Columns.Insert(marks.Columns.Count - 4, new GridViewTextBoxColumn($"mark{paper.Index}")
                {
                    HeaderText = $"{paper.Name}\nMax {paper.Maximum} · Pass {paper.Pass}",
                    Width = 135,
                    WrapText = true,
                    Tag = paper
                });
            }
            foreach (var student in value.Rows)
            {
                var row = new GridViewDataRowInfo(marks.MasterView);
                row.Tag = student;
                row.Cells["selected"].Value = false;
                row.Cells["studentId"].Value = student.StudentId;
                row.Cells["studentName"].Value = student.Name;
                foreach (var paper in value.Papers)
                    row.Cells[$"mark{paper.Index}"].Value = student.Values[paper.Index - 1];
                foreach (var paper in value.Papers)
                    accepted[(student.Id, paper.Index)] = student.Values[paper.Index - 1];
                Calculate(row);
                marks.Rows.Add(row);
            }
        }
        finally
        {
            marks.EndUpdate();
            binding = false;
        }
        ResetSubjectFocus();
        UpdateActions();
    }

    private static string? Normalize(object? value, Paper paper) =>
        MasteringMarksData.Normalize(Convert.ToString(value, CultureInfo.InvariantCulture), paper.Maximum);

    private void MarkChanged(object? sender, GridViewCellEventArgs e)
    {
        if (binding || e.Row?.Tag is not Row original || e.Column is null) return;
        if (e.Column.Tag is Paper paper)
        {
            var key = (original.Id, paper.Index);
            try
            {
                string? value = Normalize(e.Row.Cells[e.Column.Name].Value, paper);
                invalid.Remove(key);
                var previous = accepted[key];
                if (previous != value && !replaying)
                    Record([new MarkChange(e.Row, paper, previous, value)]);
                accepted[key] = value;
                feedback.Text = "";
            }
            catch (FormatException error)
            {
                invalid[key] = error.Message;
                feedback.Text = $"{original.Name}, {paper.Name}: {error.Message}";
            }
            Calculate(e.Row);
            Track(e.Row, original);
            if (invalid.Count == 0)
                feedback.Text = changes.Count == 0 ? "All changes saved." : $"{changes.Count} students with unsaved changes.";
            if (!replaying) PersistDraft();
            ScheduleSave();
        }
        if (sheet != null) RefreshVisibility();
        else UpdateActions();
    }

    private void Calculate(GridViewRowInfo row)
    {
        if (sheet == null) return;
        decimal total = 0, maximum = 0;
        bool complete = sheet.Papers.Length > 0;
        bool failed = false;
        foreach (var paper in sheet.Papers)
        {
            string? entry = Accepted(row, paper);
            if (string.IsNullOrEmpty(entry)) complete = false;
            if (entry == "EX") continue;
            maximum += paper.Maximum;
            decimal.TryParse(entry, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out decimal score);
            total += score;
            failed |= entry == "AB" || score < paper.Pass;
        }
        decimal percentage = maximum == 0 ? 0 : Math.Round(total / maximum * 100, 1, MidpointRounding.AwayFromZero);
        row.Cells["total"].Value = Math.Round(total, 2, MidpointRounding.AwayFromZero);
        row.Cells["percentage"].Value = percentage;
        row.Cells["grade"].Value = complete && maximum != 0
            ? sheet.Grades.FirstOrDefault(rule => percentage >= rule.From && percentage <= rule.To)?.Grade ?? "—"
            : "—";
        row.Cells["result"].Value = !complete ? "Incomplete" : maximum == 0 ? "Exempt" : failed ? "Fail" : "Pass";
    }

    private void Track(GridViewRowInfo row, Row original)
    {
        if (sheet == null) return;
        var values = sheet.Papers.ToDictionary(p => p.Index, p => Accepted(row, p));
        if (sheet.Papers.All(p => values[p.Index] == Normalize(original.Values[p.Index - 1], p)))
            changes.Remove(original.Id);
        else
            changes[original.Id] = values;
    }

    private bool Editable => !busy && SelectedSheetIsLoaded && sheet?.Status == "draft";
    private IEnumerable<GridViewRowInfo> CheckedRows => marks.Rows.Where(row => row.Cells["selected"].Value is true);

    private void AbsentClick(object? sender, EventArgs e) => SetSelectedMarks("AB");
    private void ClearClick(object? sender, EventArgs e) => SetSelectedMarks(null);

    private void SetSelectedMarks(string? value)
    {
        if (!Editable || sheet == null) return;
        PreviewBulk(value);
    }

    private void UpdateActions()
    {
        filters.Enabled = !busy;
        bool canUseSheet = !busy && (sheet == null || SelectedSheetIsLoaded);
        marks.Enabled = actions.Enabled = moreTools.Enabled = canUseSheet;
        marks.ReadOnly = !Editable;
        save.Enabled = Editable && changes.Count > 0 && invalid.Count == 0;
        absent.Enabled = clear.Enabled = Editable && CheckedRows.Any();
        export.Enabled = !busy && SelectedSheetIsLoaded && marks.Rows.Count > 0;
        autoSave.Enabled = Editable;
        UpdateToolActions();

        int count = marks.Rows.Count;
        var invalidStudents = new HashSet<long>(invalid.Keys.Select(key => key.Student));
        int pending = marks.Rows.Count(row => Equals(row.Cells["result"].Value, "Incomplete") ||
            row.Tag is Row student && invalidStudents.Contains(student.Id));
        int completed = marks.Rows.Count(row => !Equals(row.Cells["result"].Value, "Incomplete"));
        int percent = count == 0 ? 0 : (int)Math.Round(100m * completed / count, MidpointRounding.AwayFromZero);
        int absentCount = marks.Rows.Count(row => row.Tag is Row student && sheet != null && sheet.Papers.Any(paper => Accepted(row, paper) == "AB"));
        summaryCompleted.Text = $"Completed entries        {completed}";
        summaryPending.Text = $"Pending validations       {pending}";
        summaryAbsent.Text = $"Students with absences    {absentCount}";
        summaryInvalid.Text = $"Invalid / out of range    {invalid.Count}";
        summaryReady.Text = $"Ready for review          {(pending == 0 && invalid.Count == 0 && count > 0 ? "Yes" : "—")}";
        progress.Text = $"Students Loaded: {count}    Subjects: {sheet?.Papers.Length ?? 0}    Completed Entries: {completed}    Pending Validations: {pending}    Marks Entry Progress: {percent}% ({completed} of {count} students)";
        foreach (var column in marks.Columns)
        {
            if (column.Tag is not Paper paper) continue;
            int entered = marks.Rows.Count(row => row.Tag is Row student && !invalid.ContainsKey((student.Id, paper.Index)) && Accepted(row, paper) != null);
            column.HeaderText = $"{paper.Name}\nMax {paper.Maximum} · Pass {paper.Pass}\n{entered}/{count} entered";
        }
    }

    private void AutoSaveChanged(object? sender, StateChangedEventArgs e) => ScheduleSave();
    private void ScheduleSave()
    {
        saveTimer.Stop();
        if (autoSave.IsChecked && Editable && changes.Count > 0 && invalid.Count == 0) saveTimer.Start();
    }

    private async void SaveClick(object? sender, EventArgs e) => await SaveSheetAsync();

    private async Task SaveSheetAsync()
    {
        saveTimer.Stop();
        if (!Editable || sheet == null) return;
        marks.EndEdit();
        if (marks.IsInEditMode || changes.Count == 0 || invalid.Count != 0) return;
        var current = sheet;
        var edits = current.Rows.Where(row => changes.ContainsKey(row.Id))
            .Select(row => new Edit(row, changes[row.Id])).ToArray();
        bool failed = false;
        await RunAsync("Saving marks…", async () =>
        {
            BindSheet(await SaveAsync(current, edits, Environment.UserName));
            PersistDraft();
            feedback.Text = $"Saved {edits.Length} students. {marks.Rows.Count(row => Equals(row.Cells["result"].Value, "Incomplete"))} remain incomplete.";
        }, "Save failed. Your edits remain in the marksheet. ", () =>
        {
            autoSave.IsChecked = false;
            failed = true;
        });
        if (failed) await ResolveSaveFailureAsync(current);
    }

    private async Task RunAsync(string message, Func<Task> operation, string failurePrefix = "", Action? onFailure = null)
    {
        busy = true;
        feedback.Text = message;
        UpdateActions();
        try { await operation(); }
        catch (Exception error)
        {
            feedback.Text = failurePrefix + error.Message;
            onFailure?.Invoke();
        }
        finally
        {
            busy = false;
            UpdateActions();
        }
    }

    private bool ConfirmDiscard() => (changes.Count == 0 && invalid.Count == 0 && !marks.IsInEditMode) || MessageBox.Show(this,
        "Discard unsaved marks?", "Student Marks Entry", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes;

    private void ClosingForm(object? sender, FormClosingEventArgs e)
    {
        e.Cancel = busy || !ConfirmDiscard();
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData != (Keys.Control | Keys.S))
            return (marks.ContainsFocus && NavigateMarks(keyData)) || base.ProcessCmdKey(ref msg, keyData);
        _ = SaveSheetAsync();
        return true;
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        if (busy || !SelectedSheetIsLoaded || sheet == null || marks.Rows.Count == 0) return;
        marks.EndEdit();
        if (marks.IsInEditMode) return;
        string name = $"Marks_{sheet.Key.Course}_{sheet.Key.Section}_{sheet.Key.Exam}.xlsx";
        foreach (char invalid in Path.GetInvalidFileNameChars()) name = name.Replace(invalid, '_');
        using var dialog = new SaveFileDialog { Filter = "Excel Workbook (*.xlsx)|*.xlsx", FileName = name };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var exportColumns = new[] { studentIdColumn, studentNameColumn }.Cast<GridViewDataColumn>()
            .Concat(sheet.Papers.Select(paper => marks.Columns[$"mark{paper.Index}"]))
            .Concat(new[] { totalColumn, percentageColumn, gradeColumn, resultColumn });
        var columns = exportColumns.Select(column =>
            (column.Name, column.Tag is Paper paper ? paper.Name : column.Name switch
            {
                "studentId" => "Student ID",
                "percentage" => "Percentage",
                _ => column.HeaderText
            })).ToArray();
        var rows = VisibleRows().Select(row => columns.ToDictionary(column => column.Name, column =>
        {
            object value = row.Cells[column.Name].ColumnInfo.Tag is Paper configured
                ? Accepted(row, configured) ?? "" : row.Cells[column.Name].Value ?? "";
            return row.Cells[column.Name].ColumnInfo.Tag is Paper && value is string mark &&
                decimal.TryParse(mark, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out decimal score)
                ? score : value;
        })).ToArray();
        if (rows.Length == 0) { feedback.Text = "No matching students to export."; return; }
        try
        {
            FeeReportExport.Excel(dialog.FileName, new FeeReportExport.Worksheet("Marks", columns, rows));
            feedback.Text = $"Exported {rows.Length} students.";
        }
        catch (IOException error) { feedback.Text = error.Message; }
        catch (UnauthorizedAccessException error) { feedback.Text = error.Message; }
    }
}
