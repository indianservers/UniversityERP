using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class CollegeMarksEntry : RadForm
{
    private sealed record MarkColumn(Paper Paper, Component Component);
    private sealed record StudentRow(string Id, string Name, string Section, Dictionary<long, Attempt> Attempts);
    private Sitting[] sittings = [];
    private Workspace workspace = new([], []);
    private StudentRow[] students = [];
    private readonly HashSet<long> changed = new();
    private bool busy, binding;
    private int page;
    private const int PageSize = 50;
    private readonly CollegeMarksScope? initialScope;

    public CollegeMarksEntry() => InitializeComponent();

    internal CollegeMarksEntry(CollegeMarksScope scope) : this() => initialScope = scope;

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var context = await MasteringMarksData.LoadContextAsync();
        var years = await LocalQuery.RunAsync(async db =>
            (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false))
                .Rows.Cast<DataRow>().Select(row => Value(row, "AcademicYears")).ToArray());
        SetOptions(year, new[] { context.Year }.Concat(years), "Select year", initialScope?.Year ?? context.Year);
        SetOptions(source, ["College", "University"]);
        await LoadYear();
    });

    private Sitting? CurrentSitting => sitting.SelectedValue as Sitting;

    private async void YearChanged(object? sender, EventArgs e)
    {
        if (!busy && changed.Count == 0) await RunAsync(LoadYear);
    }

    private async Task LoadYear()
    {
        sittings = Selected(year).Length == 0 ? [] : await ReadSittings(Selected(year));
        SetOptions(department, sittings.Select(item => item.Department), "All departments");
        SetOptions(regulation, sittings.Select(item => item.Regulation), "All regulations");
        await LoadSittings();
    }

    private async void FilterChanged(object? sender, EventArgs e)
    {
        if (!busy && changed.Count == 0) await RunAsync(LoadSittings);
    }

    private async Task LoadSittings()
    {
        string dept = Selected(department), rule = Selected(regulation);
        var visible = sittings.Where(item => (dept.Length == 0 || item.Department == dept) &&
            (rule.Length == 0 || item.Regulation == rule)).ToArray();
        sitting.Items.Clear();
        sitting.Items.Add(new RadListDataItem("Select an exam"));
        foreach (var exam in visible)
            sitting.Items.Add(new RadListDataItem($"{exam.Name} · {exam.Department} · {exam.Batch} · {exam.Regulation} · Term {exam.Term} · {exam.AttemptType}")
                { Value = exam });
        var preferred = visible.FirstOrDefault(item => initialScope is { } scope &&
            item.Year == scope.Year && item.Name == scope.Name && item.Curriculum == scope.Curriculum &&
            item.Term == scope.Term && item.AttemptType == scope.AttemptType && item.Authority == scope.Authority)
            ?? visible.FirstOrDefault(item => item.AttemptType == "regular") ?? visible.FirstOrDefault();
        sitting.SelectedItem = sitting.Items.FirstOrDefault(item => Equals(item.Value, preferred));
        await LoadGrid(resetFilters: true);
    }

    private async void SittingChanged(object? sender, EventArgs e)
    {
        if (!busy && changed.Count == 0) await RunAsync(() => LoadGrid(resetFilters: true));
    }

    private async Task LoadGrid(bool resetFilters)
    {
        var scope = CurrentSitting;
        workspace = scope == null ? new Workspace([], []) : await ReadWorkspace(scope);
        students = workspace.Attempts.GroupBy(item => item.Student, StringComparer.Ordinal).Select(group =>
        {
            var first = group.First();
            return new StudentRow(first.Student, first.Name, first.Section,
                group.GroupBy(item => item.PaperId).ToDictionary(bucket => bucket.Key, bucket => bucket.First()));
        }).ToArray();
        if (resetFilters)
        {
            page = 0;
            search.Clear();
        }
        SetOptions(section, students.Select(item => item.Section).OrderBy(name => name), "All sections",
            resetFilters ? null : Selected(section));
        changed.Clear();
        BuildColumns();
        BindPage();
        status.Text = scope == null ? "No examination sittings match the selection." : scope.Authority == "autonomous"
            ? "Manage autonomous results in the COE workspace." :
            workspace.Papers.All(paper => paper.Rules == null) ? "Configure assessment rules for this sitting before entering marks."
            : $"{scope.Name} · {workspace.Papers.Length} subjects. Only draft revisions are saved.";
    }

    private void BuildColumns()
    {
        while (grid.Columns.Count > 3) grid.Columns.RemoveAt(3);
        foreach (var paper in workspace.Papers)
        {
            if (paper.Rules == null)
            {
                grid.Columns.Add(new GridViewTextBoxColumn($"setup{paper.Id}")
                { HeaderText = $"{paper.Code} · Setup required", Width = 190, ReadOnly = true });
                continue;
            }
            foreach (var component in paper.Rules.Components)
                grid.Columns.Add(new GridViewTextBoxColumn($"p{paper.Id}_{component.Code}")
                {
                    HeaderText = $"{paper.Code} · {component.Label}\nMax {component.Maximum:0.##} · Pass {component.Minimum:0.##}",
                    Width = 150, Tag = new MarkColumn(paper, component), WrapText = true
                });
        }
    }

    private void RosterFilterChanged(object? sender, EventArgs e)
    {
        if (busy || changed.Count > 0) return;
        page = 0;
        BindPage();
    }

    private void PreviousClick(object? sender, EventArgs e)
    {
        if (page == 0 || changed.Count > 0) return;
        page--;
        BindPage();
    }

    private void NextClick(object? sender, EventArgs e)
    {
        if (changed.Count > 0) return;
        page++;
        BindPage();
    }

    private void BindPage()
    {
        binding = true;
        grid.BeginUpdate();
        try
        {
            grid.Rows.Clear();
            string group = Selected(section), query = search.Text.Trim();
            var matched = students.Where(row => (group.Length == 0 || row.Section == group) &&
                $"{row.Id} {row.Name}".IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0).ToArray();
            page = Math.Max(0, Math.Min(page, (matched.Length - 1) / PageSize));
            foreach (var item in matched.Skip(page * PageSize).Take(PageSize))
            {
                var cells = new object?[grid.Columns.Count];
                cells[0] = item.Id; cells[1] = item.Name; cells[2] = item.Section;
                for (int column = 3; column < grid.Columns.Count; column++)
                {
                    if (grid.Columns[column].Tag is not MarkColumn mark || !item.Attempts.TryGetValue(mark.Paper.Id, out var attempt))
                    {
                        cells[column] = "—";
                        continue;
                    }
                    var result = Json(attempt.ResultText);
                    cells[column] = Part(result, "result_status") == "absent" ? "AB" :
                        result.TryGetValue("marks", out var raw) && raw is Dictionary<string, object> marks
                            ? Part(marks, mark.Component.Code) : "";
                }
                int index = grid.Rows.Add(cells);
                grid.Rows[index].Tag = item;
            }
            range.Text = matched.Length == 0 ? "No registered students match these filters." :
                $"{page * PageSize + 1}–{page * PageSize + grid.Rows.Count} of {matched.Length}";
            previous.Tag = page > 0;
            next.Tag = (page + 1) * PageSize < matched.Length;
        }
        finally { grid.EndUpdate(); binding = false; }
        UpdateActions();
    }

    private string CanEdit(GridViewRowInfo? row, GridViewColumn? column)
    {
        if (CurrentSitting is not Sitting scope || row?.Tag is not StudentRow item || column?.Tag is not MarkColumn mark)
            return "Marks entry applies to registered components.";
        return item.Attempts.TryGetValue(mark.Paper.Id, out var attempt)
            ? BlockReason(scope, mark.Paper, attempt) : "No registered attempt for this subject";
    }

    private void CellBeginEdit(object? sender, GridViewCellCancelEventArgs e)
    {
        string reason = CanEdit(e.Row, e.Column);
        e.Cancel = busy || reason.Length > 0;
        if (reason.Length > 0) status.Text = reason;
    }

    private void CellChanged(object? sender, GridViewCellEventArgs e)
    {
        if (binding || busy || e.Column?.Tag is not MarkColumn mark || e.Row?.Tag is not StudentRow student ||
            !student.Attempts.TryGetValue(mark.Paper.Id, out var attempt) || CanEdit(e.Row, e.Column).Length > 0) return;
        var original = Json(attempt.ResultText);
        var marks = original.TryGetValue("marks", out var raw) && raw is Dictionary<string, object> existing
            ? existing : new Dictionary<string, object>();
        bool differs = grid.Columns.Where(column => column.Tag is MarkColumn item && item.Paper.Id == mark.Paper.Id)
            .Any(column => Convert.ToString(e.Row.Cells[column.Name].Value)?.Trim() != Part(marks, ((MarkColumn)column.Tag).Component.Code));
        if (differs) changed.Add(attempt.Id);
        else changed.Remove(attempt.Id);
        status.Text = changed.Count == 0 ? "No pending edits." : $"{changed.Count} attempts have pending marks. Save Changes to write drafts.";
        UpdateActions();
    }

    private async void SaveClick(object? sender, EventArgs e) => await SaveAsync();

    private async Task SaveAsync()
    {
        if (busy || CurrentSitting is not Sitting scope) return;
        grid.EndEdit();
        if (changed.Count == 0) return;
        await RunAsync(async () =>
        {
            string defaultSource = Selected(source) == "University" ? "university" : "college";
            var drafts = new List<Draft>();
            foreach (var row in grid.Rows.Where(row => row.Tag is StudentRow))
            {
                var student = (StudentRow)row.Tag;
                foreach (var paper in workspace.Papers.Where(paper => paper.Rules != null))
                {
                    if (!student.Attempts.TryGetValue(paper.Id, out var attempt) || !changed.Contains(attempt.Id)) continue;
                    string blocked = BlockReason(scope, paper, attempt);
                    if (blocked.Length > 0) throw new InvalidOperationException(blocked);
                    var marks = new Dictionary<string, decimal>();
                    foreach (var component in paper.Rules!.Components)
                    {
                        string text = Convert.ToString(row.Cells[$"p{paper.Id}_{component.Code}"].Value)?.Trim() ?? "";
                        if (!decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out decimal value))
                            throw new InvalidOperationException($"{student.Id} · {paper.Code}: Enter {component.Label} between 0 and {component.Maximum:0.##}.");
                        marks.Add(component.Code, value);
                    }
                    string kind = attempt.Source.Length > 0 ? attempt.Source : defaultSource;
                    string reference = kind == "university" ? Nonempty(attempt.Reference, sourceReference.Text) : "";
                    drafts.Add(new Draft(attempt, paper, marks, kind, reference, Nonempty(revisionReason.Text, attempt.Reason)));
                }
            }
            int count = await SaveDrafts(scope, drafts.ToArray());
            changed.Clear();
            await LoadGrid(resetFilters: false);
            status.Text = $"Saved {count} {(count == 1 ? "draft" : "drafts")}.";
        });
    }

    private static string Nonempty(string first, string fallback) => string.IsNullOrWhiteSpace(first) ? fallback.Trim() : first.Trim();

    private void RevertClick(object? sender, EventArgs e)
    {
        grid.CancelEdit();
        changed.Clear();
        BindPage();
        status.Text = "Pending changes discarded.";
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == (Keys.Control | Keys.S))
        {
            _ = SaveAsync();
            return true;
        }
        if (grid.ContainsFocus && keyData is Keys.Enter or (Keys.Shift | Keys.Enter) && grid.CurrentColumn?.Tag is MarkColumn)
        {
            var current = grid.CurrentRow;
            var column = grid.CurrentColumn;
            int index = current?.Index ?? -1, step = keyData == Keys.Enter ? 1 : -1;
            for (int next = index + step; next >= 0 && next < grid.Rows.Count; next += step)
            {
                if (CanEdit(grid.Rows[next], column).Length > 0) continue;
                grid.EndEdit();
                grid.CurrentRow = grid.Rows[next];
                grid.CurrentColumn = column;
                grid.BeginEdit();
                break;
            }
            return true;
        }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    private void FormClosingCheck(object? sender, FormClosingEventArgs e)
    {
        if (!busy) grid.EndEdit();
        e.Cancel = busy || changed.Count > 0 && MessageBox.Show(this, "Discard unsaved marks?", "College Marks Entry",
            MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes;
    }

    private void UpdateActions()
    {
        filters.Enabled = !busy && changed.Count == 0;
        search.Enabled = !busy && changed.Count == 0;
        grid.Enabled = !busy;
        save.Enabled = revert.Enabled = !busy && changed.Count > 0;
        previous.Enabled = !busy && changed.Count == 0 && Equals(previous.Tag, true);
        next.Enabled = !busy && changed.Count == 0 && Equals(next.Tag, true);
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        UpdateActions();
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidOperationException)
        {
            status.Text = error.Message;
        }
        finally { busy = false; UpdateActions(); }
    }
}
