using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringExamsData;

namespace Institute_Management_Software;

public sealed partial class MasteringExams : RadForm
{
    private string year = "";
    private Selection? scope;
    private ExamInfo[] exams = [];
    private string selectedExam = "";
    private int paperCount;
    private bool busy;
    private bool loading;
    private bool dirty;
    private long lastUndo;

    public MasteringExams() => InitializeComponent();

    private async void WorkspaceShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        draftWorkspace = WorkspacePreferences.CurrentScope();
        var setup = await MasteringExamsData.LoadAsync();
        if (IsDisposed) return;
        year = setup.Year;
        currentYear.Text = year.Length == 0 ? "Current academic year has not been set." : year;
        foreach (string name in setup.Courses) course.Items.Add(name);
        UpdateControls();
        RefreshTemplates();
    });

    private async void CourseChanged(object? sender, EventArgs e)
    {
        if (loading) return;
        if (!CanLeaveDraft())
        {
            loading = true;
            course.SelectedItem = course.Items.FirstOrDefault(item => item.Text == scope?.Course);
            loading = false;
            return;
        }
        await RunAsync(async () =>
        {
            string name = course.SelectedItem?.Text ?? "";
            scope = name.Length > 0 && year.Length > 0 ? new Selection(year, name) : null;
            await ReloadCourseAsync();
        });
    }

    private async Task ReloadCourseAsync(string preferred = "", bool keepUndo = false)
    {
        var data = scope != null ? await LoadCourseAsync(scope) : new CourseWorkspace(0, []);
        if (IsDisposed) return;
        paperCount = data.Count;
        defaultCount.Text = paperCount == 0 ? "" : paperCount.ToString(CultureInfo.InvariantCulture);
        exams = data.Exams;
        ExamSearchChanged(this, EventArgs.Empty);
        examCount.Text = $"{exams.Length} exams";
        if (preferred.Length == 0 || !exams.Any(item => item.Name == preferred))
        {
            selectedExam = "";
            lastUndo = 0;
            editorBaseline = null;
            staleDraft = recoveredDraft = false;
            draftIssue = "";
            SetPaperRows([]);
            UpdateControls();
            return;
        }
        await OpenPapersAsync(preferred, keepUndo);
    }

    private void ExamSearchChanged(object? sender, EventArgs e)
    {
        string query = examSearch.Text.Trim();
        examGrid.DataSource = query.Length == 0
            ? exams
            : exams.Where(item => item.Name.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0).ToArray();
        examSearch.Enabled = scope != null;
    }

    private async Task OpenPapersAsync(string name, bool keepUndo = false)
    {
        if (scope == null) return;
        var key = scope;
        var saved = await LoadEditorAsync(key, name);
        if (IsDisposed) return;
        selectedExam = name;
        paperCount = saved.Count;
        defaultCount.Text = paperCount == 0 ? "" : paperCount.ToString(CultureInfo.InvariantCulture);
        if (!keepUndo) lastUndo = 0;
        copySource.Items.Clear();
        foreach (var exam in exams.Where(exam => exam.Name != name))
            copySource.Items.Add(exam.Name);
        RestoreDraft(key, name, saved);
        UpdateControls();
    }

    private void SetPaperRows(Paper[] papers, bool changed = false)
    {
        loading = true;
        papersGrid.BeginUpdate();
        try
        {
            if (papersGrid.DataSource is DataTable previous) previous.ColumnChanged -= PaperChanged;
            // Detach the old table before changing rows. Telerik's virtualized container can
            // otherwise measure stale row positions while a new DataTable is being assigned.
            papersGrid.DataSource = null;
            var data = new DataTable();
            data.Columns.Add("Index", typeof(int));
            data.Columns.Add("Name", typeof(string));
            data.Columns.Add("Maximum", typeof(string));
            data.Columns.Add("Pass", typeof(string));
            foreach (var paper in papers.Take(Math.Max(0, paperCount)))
                data.Rows.Add(paper.Index, paper.Name == "0" ? "" : paper.Name,
                    paper.Maximum == 0 ? "" : paper.Maximum.ToString(CultureInfo.CurrentCulture),
                    paper.Maximum == 0 && paper.Pass == 0 ? "" : paper.Pass.ToString(CultureInfo.CurrentCulture));
            data.ColumnChanged += PaperChanged;
            papersGrid.DataSource = data;
        }
        finally
        {
            papersGrid.EndUpdate();
            loading = false;
        }
        dirty = changed;
        if (changed) PersistDraft();
        UpdateControls();
    }

    private void UpdateControls()
    {
        scopePanel.Enabled = scope != null;
        configuration.Enabled = selectedExam.Length > 0;
        paperSummary.Text = selectedExam.Length == 0 ? "No exam selected" : $"{selectedExam}   ·   Total Subjects: {paperCount}";
        draftStatus.Text = staleDraft ? "Saved configuration changed. Discard the stale device draft before editing."
            : draftIssue.Length > 0 ? draftIssue
            : recoveredDraft ? "Recovered your unsaved device draft. Review and save it when ready."
            : dirty ? "Unsaved device draft. Save Configuration to publish it."
            : paperCount == 0 ? "Save the default paper count before configuring subjects." : "";
        discard.Enabled = dirty || staleDraft;
        papersGrid.ReadOnly = staleDraft;
        saveConfiguration.Enabled = paperCount > 0 && !staleDraft;
        applyAll.Enabled = saveConfiguration.Enabled && exams.Length > 0;
        applySelected.Enabled = applyAll.Enabled;
        copySubjects.Enabled = copySource.Items.Count > 0 && paperCount > 0 && !staleDraft;
        bulkMarks.Enabled = !staleDraft;
        undo.Enabled = lastUndo != 0;
        UpdateSubjectTools();
    }

    private async void SaveDefaultClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        if (scope == null) return;
        if (!int.TryParse(defaultCount.Text, NumberStyles.None, CultureInfo.InvariantCulture, out int count) || count is < 1 or > 12)
            throw new InvalidOperationException("Total papers must be between 1 and 12.");
        if ((dirty || staleDraft) && !Confirm("Save Default", "Changing the paper count will discard the current device draft. Continue?")) return;
        await SetCountAsync(scope, count);
        ClearDraft(scope, selectedExam);
        await ReloadCourseAsync(selectedExam);
        feedback.Text = $"Total papers set to {count}.";
    });

    private async void AddExamClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        if (scope == null) return;
        string name = examInput.Text.Trim();
        if (!CanLeaveDraft()) return;
        await AddAsync(scope, name);
        examInput.Clear();
        await ReloadCourseAsync(name);
        feedback.Text = $"Exam '{name}' added.";
    });

    private async void ExamCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (scope == null || e.Row?.DataBoundItem is not ExamInfo item) return;
        if (e.Column.Name == "Open")
        {
            if (item.Name != selectedExam && CanLeaveDraft())
                await RunAsync(() => OpenPapersAsync(item.Name));
        }
        else if (e.Column.Name == "Delete" &&
                 Confirm("Delete Exam", $"Permanently delete '{item.Name}' and its papers, marks, and absence records for this class and academic year?"))
        {
            await RunAsync(async () =>
            {
                var target = scope;
                if (target == null) return;
                await DeleteAsync(target, item.Name);
                ClearDraft(target, item.Name);
                if (selectedExam != item.Name) KeepDraft();
                await ReloadCourseAsync(selectedExam == item.Name ? "" : selectedExam);
                feedback.Text = "Exam deleted.";
            });
        }
    }

    private async void RenameClick(object? sender, EventArgs e)
    {
        if (scope == null || selectedExam.Length == 0 || !CanLeaveDraft()) return;
        using var dialog = new MasteringExamsNameDialog("Rename Exam", "Rename", selectedExam);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string original = selectedExam, name = dialog.EnteredName;
        await RunAsync(async () =>
        {
            var target = scope;
            if (target == null) return;
            await RenameAsync(target, original, name);
            MoveDraft(target, original, name);
            await ReloadCourseAsync(name);
            feedback.Text = $"Exam renamed to '{name}'.";
        });
    }

    private async void DuplicateClick(object? sender, EventArgs e)
    {
        if (scope == null || selectedExam.Length == 0 || !CanLeaveDraft()) return;
        using var dialog = new MasteringExamsNameDialog("Duplicate Exam", "Duplicate", selectedExam + " Copy");
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string original = selectedExam, name = dialog.EnteredName;
        await RunAsync(async () =>
        {
            if (scope == null) return;
            await DuplicateAsync(scope, original, name);
            await ReloadCourseAsync(name);
            feedback.Text = $"Exam duplicated as '{name}'.";
        });
    }

    private void PaperChanged(object? sender, DataColumnChangeEventArgs e)
    {
        if (loading) return;
        dirty = true;
        PersistDraft();
        UpdateControls();
    }

    private async void SaveConfigurationClick(object? sender, EventArgs e) => await SaveConfigurationAsync([selectedExam]);
    private async void ApplyAllClick(object? sender, EventArgs e) => await PreviewApplyAsync(true);
    private async void ApplySelectedClick(object? sender, EventArgs e) => await PreviewApplyAsync(false);

    private Task PreviewApplyAsync(bool all) => RunAsync(async () =>
    {
        if (scope == null || selectedExam.Length == 0) return;
        var papers = ReadPaperRows(validate: true);
        var stored = await LoadPaperSetsAsync(scope);
        if (IsDisposed) return;
        var comparisons = exams.Select(exam => new MasteringExamsApplyDialog.Target(exam.Name,
            stored.TryGetValue(exam.Name, out var existing) ? existing : [])).ToArray();
        using var dialog = new MasteringExamsApplyDialog(scope, selectedExam, comparisons, papers, all);
        if (dialog.ShowDialog(this) == DialogResult.OK)
            await SavePapersAsync(dialog.SelectedTargets, papers);
    });

    private Task SaveConfigurationAsync(string[] targets) => RunAsync(() => SavePapersAsync(targets, ReadPaperRows(validate: true)));

    private async Task SavePapersAsync(string[] targets, Paper[] papers)
    {
        if (scope == null || selectedExam.Length == 0 || targets.Length == 0 || editorBaseline == null || staleDraft) return;
        KeepDraft();
        long undoVersion = await MasteringExamsData.SaveAsync(scope, selectedExam, targets, papers, editorBaseline);
        if (IsDisposed) return;
        foreach (string exam in targets) ClearDraft(scope, exam);
        lastUndo = targets.Length == 1 && targets[0] == selectedExam ? undoVersion : 0;
        await ReloadCourseAsync(selectedExam, keepUndo: true);
        feedback.Text = $"Papers saved for {targets.Length} exam(s).";
    }

    private Paper[] ReadPaperRows(bool validate)
    {
        papersGrid.EndEdit();
        if (papersGrid.DataSource is not DataTable table || table.Rows.Count == 0)
        {
            if (validate) throw new InvalidOperationException("Save the default paper count before configuring subjects.");
            return [];
        }
        return table.Rows.Cast<DataRow>().Select(row =>
        {
            int index = (int)row["Index"];
            string name = Convert.ToString(row["Name"])!.Trim();
            bool hasMax = int.TryParse(Convert.ToString(row["Maximum"]), out int max);
            bool hasPass = int.TryParse(Convert.ToString(row["Pass"]), out int pass);
            if (validate && (name.Length == 0 || name.Length > 45 || !hasMax || !hasPass || max < 1 || pass < 0 || pass > max))
                throw new InvalidOperationException($"Paper {index}: enter a subject name, positive whole-number max and pass marks between 0 and max.");
            return new Paper(index, name, max, pass);
        }).ToArray();
    }

    private async void DiscardClick(object? sender, EventArgs e)
    {
        if (scope == null || !Confirm("Discard Draft", "Discard the unsaved changes and reload this exam?")) return;
        await RunAsync(async () =>
        {
            if (scope == null) return;
            ClearDraft(scope, selectedExam);
            await OpenPapersAsync(selectedExam, keepUndo: true);
        });
    }

    private async void CopySubjectsClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        if (scope == null || copySource.SelectedItem is not { } source)
            throw new InvalidOperationException("Choose an exam to copy.");
        if (dirty && !Confirm("Copy Subjects", "Replace the current unsaved subjects?")) return;
        var papers = await LoadPapersAsync(scope, source.Text);
        if (!IsDisposed) SetPaperRows(papers, changed: true);
    });

    private void BulkMarksClick(object? sender, EventArgs e)
    {
        if (!int.TryParse(bulkMax.Text, out int max) || !int.TryParse(bulkPass.Text, out int pass) || max < 1 || pass < 0 || pass > max)
        {
            feedback.Text = "Enter positive max marks and pass marks between 0 and max.";
            return;
        }
        SetPaperRows(ReadPaperRows(validate: false).Select(paper => paper with { Maximum = max, Pass = pass }).ToArray(), changed: true);
    }

    private async void UndoClick(object? sender, EventArgs e)
    {
        if (lastUndo == 0 || !Confirm("Undo Last Save", "Restore the previous subjects and class paper count?")) return;
        await RestoreVersionAsync(lastUndo);
    }

    private async void HistoryClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        if (scope == null || selectedExam.Length == 0) return;
        var versions = await HistoryAsync(scope, selectedExam);
        if (IsDisposed) return;
        if (versions.Length == 0)
        {
            feedback.Text = "No saved configurations for this exam.";
            return;
        }
        using var dialog = new MasteringExamsNameDialog("History / Restore", "Restore Version", versions);
        if (dialog.ShowDialog(this) != DialogResult.OK || dialog.VersionId == 0) return;
        if (Confirm("Restore Version", "Restore the selected subject configuration and class paper count? Scores stay as recorded."))
            await RestoreVersionCoreAsync(dialog.VersionId);
    });

    private Task RestoreVersionAsync(long version) => RunAsync(() => RestoreVersionCoreAsync(version));

    private async Task RestoreVersionCoreAsync(long version)
    {
        if (scope == null) return;
        await RestoreAsync(scope, selectedExam, version);
        ClearDraft(scope, selectedExam);
        await ReloadCourseAsync(selectedExam);
        feedback.Text = "Configuration restored.";
    }

    private bool Confirm(string title, string content) => MessageBox.Show(this, content, title, MessageBoxButtons.YesNo,
        MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;

    private void BackClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow) OpenNeighbour(typeof(DashboardForm));
        else Close();
    }

    private void GradesClick(object? sender, EventArgs e) => OpenNeighbour(typeof(MasteringGrades));
    private void MarksClick(object? sender, EventArgs e) => OpenNeighbour(typeof(MasteringMarks));
    private void ReportClick(object? sender, EventArgs e) => OpenNeighbour(typeof(ProgressReport));

    private void OpenNeighbour(Type form)
    {
        if (MdiParent is MainWindow shell && CanLeaveDraft()) shell.OpenPage(form);
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy || IsDisposed) return;
        busy = true;
        workspace.Enabled = false;
        feedback.Text = "";
        try
        {
            if (draftWorkspace != null && draftWorkspace != WorkspacePreferences.CurrentScope())
                throw new InvalidOperationException("Database settings changed. Reopen Mastering Exams before continuing.");
            await action();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        catch (Exception error)
        {
            UiErrorLog.Write("Mastering Exams action", error);
            if (!IsDisposed) feedback.Text = "The action could not be completed. The error was logged.";
        }
        finally
        {
            busy = false;
            if (!IsDisposed) workspace.Enabled = true;
        }
    }
}

internal sealed partial class MasteringExamsNameDialog : RadForm
{
    private readonly int nameLimit;

    internal MasteringExamsNameDialog(string title, string confirmText, string initialName, int maximumLength = 45, string inputLabel = "Exam name")
    {
        InitializeComponent();
        Text = title;
        accept.Text = confirmText;
        caption.Text = inputLabel;
        nameLimit = maximumLength;
        name.AccessibleName = inputLabel;
        name.MaxLength = maximumLength;
        name.Text = initialName;
        versions.Visible = false;
    }

    internal MasteringExamsNameDialog(string title, string confirmText, MasteringExamsData.Version[] history)
    {
        InitializeComponent();
        Text = title;
        accept.Text = confirmText;
        caption.Text = "Saved version";
        name.Visible = false;
        foreach (var item in history) versions.Items.Add(new RadListDataItem(item.Display, item.Id));
        if (versions.Items.Count > 0) versions.SelectedIndex = 0;
    }

    internal string EnteredName => name.Text.Trim();
    internal long VersionId => versions.SelectedValue is long value ? value : 0;

    private void ConfirmClick(object? sender, EventArgs e)
    {
        if (name.Visible && (EnteredName.Length == 0 || EnteredName.Length > nameLimit))
        {
            error.Text = $"{caption.Text} must contain 1 to {nameLimit} characters.";
            return;
        }
        if (versions.Visible && VersionId == 0) return;
        DialogResult = DialogResult.OK;
    }
}
