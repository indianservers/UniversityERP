using System.Globalization;
using System.Web.Script.Serialization;
using ExcelDataReader;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringMarksData;

namespace Institute_Management_Software;

public sealed partial class MasteringMarks
{
    private sealed record MarkChange(GridViewRowInfo Row, Paper Paper, string? Before, string? After);
    private readonly Dictionary<(long Student, int Paper), string?> accepted = new();
    private readonly Dictionary<(long Student, int Paper), string> invalid = new();
    private readonly List<MarkChange[]> undo = new();
    private readonly Stack<MarkChange[]> redo = new();
    private bool replaying;
    private readonly RadTextBox findStudent = new() { NullText = "Name, ID or admission number", Width = 195 };
    private readonly RadDropDownList entryStatus = new() { Width = 130 };
    private readonly RadDropDownList subjectFocus = new() { Width = 130 };
    private readonly FlowLayoutPanel moreTools = new() { Dock = DockStyle.Fill, WrapContents = true, AutoScroll = true, Visible = false };
    private RadButton provisionTool = null!, copyTool = null!, importTool = null!, recoveryTool = null!;
    private RadButton undoTool = null!, redoTool = null!;

    private void InitializeMarksTools()
    {
        provisionTool = AddAction(actions, "Provision Missing Students", Provision, 158);
        actions.Controls.SetChildIndex(actions.Controls[actions.Controls.Count - 1], 0);
        copyTool = AddAction(actions, "Copy Previous Exam Marks", CopyPrevious, 155);
        actions.Controls.SetChildIndex(actions.Controls[actions.Controls.Count - 1], 1);
        AddAction(actions, "More tools", () =>
        {
            moreTools.Visible = !moreTools.Visible;
            layout.RowStyles[5].Height = moreTools.Visible ? 76 : 0;
            if (moreTools.Visible) findStudent.Focus();
        });
        layout.RowCount = 8;
        layout.RowStyles.Insert(5, new RowStyle(SizeType.Absolute, 0));
        layout.SetRow(feedback, 7);
        layout.SetRow(marksArea, 6);
        layout.Controls.Add(moreTools, 0, 5);
        entryStatus.DropDownStyle = subjectFocus.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
        foreach (string label in new[] { "All students", "Completed", "Incomplete", "Failed", "Absent", "Invalid", "Unsaved", "Selected" })
            entryStatus.Items.Add(label);
        entryStatus.SelectedIndex = 0;
        moreTools.Controls.Add(findStudent);
        moreTools.Controls.Add(entryStatus);
        moreTools.Controls.Add(subjectFocus);
        findStudent.TextChanged += (_, _) => RefreshVisibility();
        entryStatus.SelectedIndexChanged += (_, _) => RefreshVisibility();
        subjectFocus.SelectedIndexChanged += (_, _) => RefreshVisibility();
        AddAction(moreTools, "Next missing", () => FocusMatching(false));
        AddAction(moreTools, "Validation errors", () => FocusMatching(true));
        AddAction(moreTools, "Select visible", () => SelectRows(true));
        AddAction(moreTools, "Clear selection", () => SelectRows(false));
        undoTool = AddAction(moreTools, "Undo", () => Replay(false), 65);
        redoTool = AddAction(moreTools, "Redo", () => Replay(true), 65);
        importTool = AddAction(moreTools, "Import Excel", ImportMarks);
        AddAction(moreTools, "Excel template", ExportMarksTemplate);
        AddAction(moreTools, "Grade rules", ShowGrades);
        AddAction(moreTools, "Edit history", ShowHistory);
        AddAction(moreTools, "Review && lock", ShowReview);
        recoveryTool = AddAction(moreTools, "Review recovery", RecoverDraft, 123);
        marks.CellFormatting += (_, e) =>
        {
            if (e.CellElement.RowInfo.Tag is not Row row || e.CellElement.ColumnInfo.Tag is not Paper paper) return;
            var cell = e.CellElement;
            if (invalid.TryGetValue((row.Id, paper.Index), out string? error))
            {
                cell.ForeColor = Color.Firebrick;
                cell.ToolTipText = error;
            }
            else
            {
                cell.ResetValue(Telerik.WinControls.VisualElement.ForeColorProperty, Telerik.WinControls.ValueResetFlags.Local);
                cell.ToolTipText = $"0–{paper.Maximum} · Pass {paper.Pass} · AB absent · EX exempt";
            }
        };
        marks.SizeChanged += (_, _) => PinSummaries();
        marks.KeyDown += (_, e) =>
        {
            if (e.Handled || !NavigateMarks(e.KeyData)) return;
            e.SuppressKeyPress = true;
        };
    }

    private void UpdateToolActions()
    {
        provisionTool.Enabled = copyTool.Enabled = importTool.Enabled = recoveryTool.Enabled = Editable;
        undoTool.Enabled = Editable && undo.Count > 0;
        redoTool.Enabled = Editable && redo.Count > 0;
    }

    private static RadButton AddAction(FlowLayoutPanel parent, string label, Action action, int width = 104)
    {
        var button = new RadButton { Text = label, Width = width };
        button.Click += (_, _) => action();
        parent.Controls.Add(button);
        return button;
    }

    private void PinSummaries()
    {
        bool pinned = marks.ClientSize.Width > 1100;
        foreach (var column in new[] { totalColumn, percentageColumn, gradeColumn, resultColumn })
        {
            column.IsPinned = pinned;
            column.PinPosition = pinned ? PinnedColumnPosition.Right : PinnedColumnPosition.None;
        }
    }

    private string? Accepted(GridViewRowInfo row, Paper paper) =>
        accepted.TryGetValue((((Row)row.Tag).Id, paper.Index), out var value) ? value : null;

    private IEnumerable<GridViewRowInfo> VisibleRows() => marks.ChildRows.Where(row => row.IsVisible && row.Tag is Row);

    private void ResetSubjectFocus()
    {
        subjectFocus.Items.Clear();
        subjectFocus.Items.Add("All subjects");
        foreach (var paper in sheet?.Papers ?? []) subjectFocus.Items.Add(paper.Name);
        subjectFocus.SelectedIndex = 0;
        RefreshVisibility();
    }

    private void RefreshVisibility()
    {
        if (binding || sheet == null) return;
        var focus = subjectFocus.SelectedIndex;
        foreach (var column in marks.Columns)
            if (column.Tag is Paper paper)
                column.IsVisible = focus <= 0 || sheet.Papers[focus - 1].Index == paper.Index;
        foreach (var row in marks.Rows)
        {
            var student = (Row)row.Tag;
            string lookup = $"{student.Name} {student.StudentId} {student.AdmissionNo}";
            string result = Convert.ToString(row.Cells["result"].Value) ?? "";
            row.IsVisible = lookup.IndexOf(findStudent.Text.Trim(), StringComparison.OrdinalIgnoreCase) >= 0 && (entryStatus.SelectedIndex switch
            {
                1 => result != "Incomplete",
                2 => result == "Incomplete",
                3 => result == "Fail",
                4 => sheet.Papers.Any(paper => Accepted(row, paper) == "AB"),
                5 => sheet.Papers.Any(paper => invalid.ContainsKey((student.Id, paper.Index))),
                6 => changes.ContainsKey(student.Id),
                7 => row.Cells["selected"].Value is true,
                _ => true
            });
        }
        UpdateActions();
    }

    private bool NavigateMarks(Keys key)
    {
        if (!Editable || marks.CurrentRow?.Tag is not Row || marks.CurrentColumn?.Tag is not Paper) return false;
        if (key == (Keys.Control | Keys.V) && Clipboard.ContainsText())
        {
            var paste = Clipboard.GetText().Replace("\r", "").TrimEnd('\n');
            if (paste.Contains('\t') || paste.Contains('\n'))
            {
                PasteMarks(paste);
                return true;
            }
        }
        if (key is not (Keys.Tab or (Keys.Shift | Keys.Tab) or Keys.Enter or (Keys.Shift | Keys.Enter) or Keys.Up or Keys.Down or Keys.Left or Keys.Right))
            return false;
        if (key is Keys.Left or Keys.Right &&
            marks.ActiveEditor is RadTextBoxEditor editor && editor.EditorElement is RadTextBoxEditorElement element &&
            element.TextBoxItem.SelectionLength > 0) return false;
        var rows = VisibleRows().ToArray();
        var columns = marks.Columns.Where(column => column.IsVisible && column.Tag is Paper).ToArray();
        int row = Array.IndexOf(rows, marks.CurrentRow);
        int col = Array.IndexOf(columns, marks.CurrentColumn);
        if (row < 0 || col < 0) return false;
        if (key is Keys.Tab or (Keys.Shift | Keys.Tab))
        {
            int next = row * columns.Length + col + (key == Keys.Tab ? 1 : -1);
            if (next < 0 || next >= rows.Length * columns.Length) return false;
            row = next / columns.Length;
            col = next % columns.Length;
        }
        else if (key is Keys.Left or Keys.Right) col += key == Keys.Left ? -1 : 1;
        else row += key is Keys.Up or (Keys.Shift | Keys.Enter) ? -1 : 1;
        if (row < 0 || row >= rows.Length || col < 0 || col >= columns.Length) return true;
        marks.EndEdit();
        FocusMark(rows[row], (Paper)columns[col].Tag);
        return true;
    }

    private void FocusMark(GridViewRowInfo row, Paper paper)
    {
        var column = marks.Columns[$"mark{paper.Index}"];
        marks.Focus();
        marks.CurrentRow = row;
        marks.CurrentColumn = column;
        if (Editable) marks.BeginEdit();
        if (marks.ActiveEditor is RadTextBoxEditor editor && editor.EditorElement is RadTextBoxEditorElement element)
            element.TextBoxItem.SelectAll();
    }

    private async Task ResolveSaveFailureAsync(Sheet current)
    {
        var choice = MessageBox.Show(this,
            feedback.Text + "\n\nReload saved marks and review your device draft?",
            "Save needs attention", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
        if (choice != DialogResult.Yes) return;
        PersistDraft();
        bool loaded = false;
        await RunAsync("Loading saved marks…", async () =>
        {
            BindSheet(await LoadSheetAsync(current.Key));
            loaded = true;
        });
        if (loaded) RecoverDraft();
    }

    private void FocusMatching(bool error)
    {
        if (sheet == null) return;
        foreach (var row in VisibleRows())
            foreach (var paper in sheet.Papers.Where(p => marks.Columns[$"mark{p.Index}"].IsVisible))
                if (error ? invalid.ContainsKey((((Row)row.Tag).Id, paper.Index)) : Accepted(row, paper) == null)
                {
                    FocusMark(row, paper);
                    return;
                }
        feedback.Text = error ? "No visible validation errors." : "No visible missing marks.";
    }

    private void SelectRows(bool visible)
    {
        foreach (var row in (visible ? VisibleRows().ToArray() : marks.Rows.ToArray()))
            row.Cells["selected"].Value = visible;
        RefreshVisibility();
    }

    private void Record(MarkChange[] batch)
    {
        undo.Add(batch);
        if (undo.Count > 100) undo.RemoveAt(0);
        redo.Clear();
    }

    private void Replay(bool forward)
    {
        if (!Editable) return;
        marks.EndEdit();
        if (forward ? redo.Count == 0 : undo.Count == 0) return;
        var batch = forward ? redo.Pop() : undo[undo.Count - 1];
        if (forward) undo.Add(batch);
        else { undo.RemoveAt(undo.Count - 1); redo.Push(batch); }
        ApplyBatch(batch, forward);
    }

    private void ApplyBatch(MarkChange[] batch, bool forward)
    {
        replaying = true;
        try
        {
            foreach (var item in batch)
                item.Row.Cells[$"mark{item.Paper.Index}"].Value = forward ? item.After : item.Before;
        }
        finally { replaying = false; }
        PersistDraft();
        RefreshVisibility();
    }

    private MarkChange Change(GridViewRowInfo row, Paper paper, string? value) => new(row, paper, Accepted(row, paper), value);

    private void Preview(string title, IEnumerable<MarkChange> proposed, IEnumerable<string>? errors = null)
    {
        var batch = proposed.ToArray();
        var issues = errors?.Distinct().ToArray() ?? [];
        saveTimer.Stop();
        using var dialog = new RadForm { Text = title, ClientSize = new Size(690, 420), StartPosition = FormStartPosition.CenterParent };
        using var preview = new RadGridView
        {
            Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false,
            AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill,
            DataSource = batch.Take(100).Select(item => new
            {
                Student = ((Row)item.Row.Tag).Name,
                Subject = item.Paper.Name,
                Current = item.Before ?? "Missing",
                New = item.After ?? "Missing"
            }).ToArray()
        };
        using var label = new RadLabel
        {
            Dock = DockStyle.Top, AutoSize = false, Height = issues.Length > 0 ? 60 : 28,
            Text = issues.Length == 0 ? $"{batch.Length} cells · first {Math.Min(100, batch.Length)} shown"
                : string.Join(Environment.NewLine, issues.Take(3)) + (issues.Length > 3 ? $"\n{issues.Length} errors in total." : "")
        };
        using var apply = new RadButton
        {
            Text = "Apply changes", Dock = DockStyle.Bottom, DialogResult = DialogResult.OK,
            Enabled = Editable && batch.Length > 0 && issues.Length == 0
        };
        using var downloadErrors = new RadButton
        {
            Text = "Download errors", Dock = DockStyle.Bottom, Visible = issues.Length > 0
        };
        downloadErrors.Click += (_, _) => ExportMarksErrors(dialog, issues);
        dialog.Controls.Add(preview);
        dialog.Controls.Add(label);
        dialog.Controls.Add(downloadErrors);
        dialog.Controls.Add(apply);
        if (dialog.ShowDialog(this) != DialogResult.OK) { ScheduleSave(); return; }
        Record(batch);
        ApplyBatch(batch, true);
    }

    private string? ChooseToolOption(string title, string label, string[] options)
    {
        if (options.Length == 0) { feedback.Text = "No options are available."; return null; }
        using var dialog = new RadForm { Text = title, ClientSize = new Size(370, 105), StartPosition = FormStartPosition.CenterParent };
        using var list = new RadDropDownList { Dock = DockStyle.Top, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        using var caption = new RadLabel { Text = label, Dock = DockStyle.Top };
        using var button = new RadButton { Text = "Preview", Dock = DockStyle.Bottom, DialogResult = DialogResult.OK };
        foreach (string option in options) list.Items.Add(option);
        list.SelectedIndex = 0;
        dialog.Controls.Add(list);
        dialog.Controls.Add(caption);
        dialog.Controls.Add(button);
        return dialog.ShowDialog(this) == DialogResult.OK ? list.Text : null;
    }

    private void PreviewBulk(string? value)
    {
        if (sheet == null) return;
        marks.EndEdit();
        string PaperOption(MasteringMarksData.Paper paper) => $"Paper {paper.Index}: {paper.Name}";
        string? subject = ChooseToolOption(value == "AB" ? "Mark selected students absent" : "Clear selected marks",
            "Subject", new[] { "Entire exam" }.Concat(sheet.Papers.Select(PaperOption)).ToArray());
        if (subject == null) return;
        Preview("Review bulk changes", CheckedRows.SelectMany(row => sheet.Papers
            .Where(paper => subject == "Entire exam" || PaperOption(paper) == subject).Select(paper => Change(row, paper, value))));
    }

    private async void Provision()
    {
        if (busy) return;
        if (sheet == null) { feedback.Text = "Load a marksheet first."; return; }
        if (!Editable) { feedback.Text = "Only draft marksheets can be provisioned."; return; }
        if (!ConfirmDiscard()) return;
        var key = sheet.Key;
        await RunAsync("Provisioning missing students…", async () =>
        {
            BindSheet(await LoadSheetAsync(key));
            feedback.Text = $"{marks.Rows.Count} students loaded.";
        });
    }

    private async void CopyPrevious()
    {
        if (busy) return;
        if (sheet == null) { feedback.Text = "Load a marksheet first."; return; }
        if (!Editable) return;
        marks.EndEdit();
        var key = sheet.Key;
        string[] options = [];
        await RunAsync("Loading exams…", async () => options = await LoadExamsAsync(key.Course, key.Year));
        string? source = ChooseToolOption("Copy Previous Exam Marks", "Source exam", options.Where(name => name != key.Exam).ToArray());
        if (source == null) return;
        Sheet? from = null;
        await RunAsync("Reading source marks…", async () => from = await LoadCopySourceAsync(key with { Exam = source }));
        if (from == null) return;
        var batch = new List<MarkChange>();
        var errors = new List<string>();
        foreach (var row in marks.Rows)
        {
            var student = (Row)row.Tag;
            var sourceRow = from.Rows.FirstOrDefault(item => item.StudentId == student.StudentId);
            if (sourceRow == null) { errors.Add($"No source marks for {student.Name}."); continue; }
            foreach (var paper in sheet.Papers)
            {
                var sourcePaper = from.Papers.FirstOrDefault(item => SameHeader(item.Name, paper.Name));
                if (sourcePaper == null) { errors.Add($"Source has no subject {paper.Name}."); continue; }
                ValidateProposed(row, paper, sourceRow.Values[sourcePaper.Index - 1], batch, errors);
            }
        }
        Preview("Review copied marks", batch, errors);
    }

    private static bool SameHeader(string left, string right) => left.Trim().Equals(right.Trim(), StringComparison.OrdinalIgnoreCase);

    private static (Paper? Paper, bool Ambiguous) ResolveImportHeader(string header, Paper[] papers)
    {
        var matches = papers.Where(paper => SameHeader(header, paper.Name) ||
            SameHeader(header, $"Paper {paper.Index}: {paper.Name}")).Take(2).ToArray();
        return matches.Length == 1 ? (matches[0], false) : (null, matches.Length > 1);
    }

    private void ValidateProposed(GridViewRowInfo row, Paper paper, string? raw, List<MarkChange> batch, List<string> errors)
    {
        try { batch.Add(Change(row, paper, Normalize(raw, paper))); }
        catch (FormatException error) { errors.Add($"{((Row)row.Tag).Name}, {paper.Name}: {error.Message}"); }
    }

    private void PasteMarks(string text)
    {
        var anchorRow = marks.CurrentRow;
        var anchorColumn = marks.CurrentColumn;
        marks.EndEdit();
        var rows = VisibleRows().ToArray();
        var columns = marks.Columns.Where(column => column.IsVisible && column.Tag is Paper).ToArray();
        int startRow = Array.IndexOf(rows, anchorRow), startColumn = Array.IndexOf(columns, anchorColumn);
        if (startRow < 0 || startColumn < 0) return;
        var batch = new List<MarkChange>();
        var errors = new List<string>();
        string[] lines = text.Split('\n');
        for (int line = 0; line < lines.Length; line++)
        {
            string[] cells = lines[line].Split('\t');
            for (int col = 0; col < cells.Length; col++)
            {
                if (line + startRow >= rows.Length || col + startColumn >= columns.Length)
                    errors.Add($"Pasted cell {line + 1},{col + 1} exceeds the grid.");
                else ValidateProposed(rows[line + startRow], (Paper)columns[col + startColumn].Tag, cells[col], batch, errors);
            }
        }
        Preview("Review pasted marks", batch, errors);
    }

    private void ImportMarks()
    {
        if (!Editable || sheet == null) return;
        marks.EndEdit();
        using var dialog = new OpenFileDialog { Filter = "Excel workbooks (*.xlsx;*.xls)|*.xlsx;*.xls" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        ImportMarksFile(dialog.FileName);
    }

    private void ImportMarksFile(string fileName)
    {
        if (!Editable || sheet == null) return;
        try
        {
            using var stream = File.OpenRead(fileName);
            if (stream.Length > 5 * 1024 * 1024) throw new FormatException("Choose a file under 5 MB.");
            using var reader = ExcelReaderFactory.CreateReader(stream);
            if (!reader.Read()) throw new FormatException("The file is empty.");
            string[] Read() => Enumerable.Range(0, reader.FieldCount)
                .Select(index => Convert.ToString(reader.GetValue(index), CultureInfo.InvariantCulture)?.Trim() ?? "").ToArray();
            var headings = Read();
            string[] identifiers = ["student id", "id", "admission number", "roll number"];
            int idColumn = Array.FindIndex(headings, text => identifiers.Contains(text, StringComparer.OrdinalIgnoreCase));
            if (idColumn < 0) throw new FormatException("Include a Student ID column.");
            var errors = new List<string>();
            var resolutions = headings.Select(text => ResolveImportHeader(text, sheet.Papers)).ToArray();
            var mapped = resolutions.Select(result => result.Paper).ToArray();
            for (int index = 0; index < headings.Length; index++)
                if (resolutions[index].Ambiguous)
                    errors.Add($"Ambiguous subject column: {headings[index]}. Use the numbered template header.");
            if (mapped.All(paper => paper == null) && errors.Count == 0) throw new FormatException("No subject headers match this marksheet.");
            string[] metadata = ["student name", "name", "total", "percentage", "%", "overall grade", "grade", "result", "course", "section", "exam", "academic year"];
            for (int index = 0; index < headings.Length; index++)
                if (headings[index].Length > 0 && mapped[index] == null && !resolutions[index].Ambiguous &&
                    !identifiers.Concat(metadata).Contains(headings[index], StringComparer.OrdinalIgnoreCase))
                    errors.Add($"Unknown subject column: {headings[index]}");
            foreach (var paper in sheet.Papers.Where(paper => mapped.Count(item => item == paper) > 1))
                errors.Add($"Duplicate subject column: {paper.Name}");
            var seen = new HashSet<string>(StringComparer.Ordinal);
            var batch = new List<MarkChange>();
            int line = 1;
            while (reader.Read())
            {
                line++;
                var cells = Read();
                if (cells.All(string.IsNullOrEmpty)) continue;
                string id = cells[idColumn];
                var row = marks.Rows.FirstOrDefault(item => ((Row)item.Tag).StudentId == id);
                if (row == null || !seen.Add(id))
                {
                    errors.Add($"Row {line}: {(row == null ? "Unknown" : "Duplicate")} student {id}.");
                    continue;
                }
                for (int index = 0; index < mapped.Length; index++)
                    if (mapped[index] is Paper paper) ValidateProposed(row, paper, cells[index], batch, errors);
            }
            Preview("Review Excel import", batch, errors);
        }
        catch (Exception error)
        {
            feedback.Text = error.Message;
        }
    }

    private void ShowGrades()
    {
        if (sheet == null) return;
        string rules = sheet.Grades.Length == 0 ? "No configured grade rules." :
            string.Join("\n", sheet.Grades.Select(rule => $"{rule.Grade}    {rule.From}% – {rule.To}%"));
        MessageBox.Show(this, rules + "\n\nBlank: incomplete. Zero: entered. AB: absent and fails the subject. EX: excluded from maximum. Every subject pass mark must be met.",
            "Grade rules and entry states");
    }

    private async void ShowHistory()
    {
        if (sheet == null || busy) return;
        var key = sheet.Key;
        long before = 0;
        do
        {
            HistoryEntry[] page = [];
            await RunAsync("Loading marks edit history…", async () => page = await LoadHistoryAsync(key, before));
            if (page.Length == 0) { feedback.Text = "No earlier changes."; return; }
            feedback.Text = "";
            using var form = new RadForm { Text = "Marks edit history", ClientSize = new Size(880, 430), StartPosition = FormStartPosition.CenterParent };
            using var grid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false,
                AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill, DataSource = page.Select(item => new
                { Student = item.Student.Length == 0 ? "Marksheet" : item.Student, item.Action, item.Actor, item.Created,
                    Changes = DescribeHistory(item, sheet.Papers) }).ToArray() };
            using var older = new RadButton { Dock = DockStyle.Bottom, Text = "Load older changes", Enabled = page.Length == 100, DialogResult = DialogResult.Retry };
            form.Controls.Add(grid);
            form.Controls.Add(older);
            form.Shown += (_, _) =>
            {
                if (grid.Columns["Changes"] is { } changesColumn) changesColumn.Width = 390;
            };
            if (form.ShowDialog(this) != DialogResult.Retry) return;
            before = page[page.Length - 1].Id;
        } while (!IsDisposed);
    }

    private static string DescribeHistory(HistoryEntry item, Paper[] papers)
    {
        var json = new JavaScriptSerializer();
        try
        {
            var before = json.Deserialize<Dictionary<string, object?>>(item.Before.Length == 0 ? "{}" : item.Before);
            var after = json.Deserialize<Dictionary<string, object?>>(item.After.Length == 0 ? "{}" : item.After);
            string? Value(Dictionary<string, object?> values, string key) =>
                values.TryGetValue(key, out var value) && value != null ? Convert.ToString(value, CultureInfo.InvariantCulture) : null;
            var edits = papers.Select(paper => (paper.Name, Old: Value(before, $"mark{paper.Index}"),
                New: Value(after, $"mark{paper.Index}"))).Where(edit => edit.Old != edit.New).Select(edit =>
                    $"{edit.Name}: {edit.Old ?? "Missing"} → {edit.New ?? "Missing"}").ToArray();
            string details = edits.Length > 0 ? string.Join(" · ", edits) : Value(before, "status") is string status
                ? $"{status} → {Value(after, "status")}" : "No subject changes";
            return Value(after, "reason") is string reason ? $"{details} · {reason}" : details;
        }
        catch (ArgumentException)
        {
            return "History details unavailable";
        }
    }

    private async void ShowReview()
    {
        if (sheet == null || busy) return;
        marks.EndEdit();
        var current = sheet;
        int incomplete = marks.Rows.Count(row => Equals(row.Cells["result"].Value, "Incomplete"));
        int unmatched = marks.Rows.Count(row => Equals(row.Cells["grade"].Value, "—") &&
            !Equals(row.Cells["result"].Value, "Incomplete") && !Equals(row.Cells["result"].Value, "Exempt"));
        string message = $"Status: {current.Status}\nIncomplete: {incomplete}\nMissing grades: {unmatched}\nInvalid marks: {invalid.Count}\nUnsaved students: {changes.Count}";
        if (current.Status is "submitted" or "approved" or "locked" && SelectedSheetIsLoaded &&
            changes.Count == 0 && invalid.Count == 0)
        {
            using var review = new MarksAdministratorReview(current.Key);
            review.ShowDialog(this);
            if (review.Changed)
                await RunAsync("Refreshing local marksheet…", async () =>
                {
                    BindSheet(await LoadSheetAsync(current.Key));
                    feedback.Text = $"ERP review saved. Local marksheet status: {sheet!.Status}.";
                });
            return;
        }
        bool canSubmit = Editable && marks.Rows.Count > 0 && current.Grades.Length > 0 &&
            incomplete == 0 && unmatched == 0 && changes.Count == 0 && invalid.Count == 0;
        if (!canSubmit) { MessageBox.Show(this, message, "Review and approval"); return; }
        if (MessageBox.Show(this, message + "\n\nSubmit for review?", "Review and approval", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        await RunAsync("Submitting marks…", async () =>
        {
            BindSheet(await SubmitAsync(current, Environment.UserName));
            feedback.Text = "Submitted for review.";
        });
    }
}
