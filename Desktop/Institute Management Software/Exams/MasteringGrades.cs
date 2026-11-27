using System.Globalization;
using Telerik.WinControls.Enumerations;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class MasteringGrades : RadForm
{
    private bool updating;
    private bool busy;
    private string currentYear = "";
    private MasteringGradesData.Rule[] visibleRules = [];

    public MasteringGrades() => InitializeComponent();

    private async void WorkspaceShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var setup = await MasteringGradesData.LoadAsync();
        if (IsDisposed) return;
        currentYear = setup.Current;
        updating = true;
        foreach (string year in setup.Years) academicYear.Items.Add(year);
        foreach (string course in setup.Courses) courses.Items.Add(new ListViewDataItem(course));
        if (academicYear.Items.Count > 0) academicYear.SelectedIndex = 0;
        updating = false;
        Render([]);
    });

    private string Year => academicYear.SelectedItem?.Text ?? "";

    private static string[] Checked(RadListView list) => list.Items.Cast<ListViewDataItem>()
        .Where(item => item.CheckState == ToggleState.On).Select(item => item.Text).ToArray();

    private async void ScopeChanged(object? sender, EventArgs e)
    {
        if (!updating) await RunAsync(() => LoadExamsAsync());
    }

    private async void ExamsChanged(object? sender, EventArgs e)
    {
        if (!updating) await RunAsync(LoadRulesAsync);
    }

    private async Task LoadExamsAsync(string? select = null)
    {
        string[] selectedCourses = Checked(courses);
        var choices = Year.Length > 0 && selectedCourses.Length > 0
            ? await MasteringGradesData.ExamsAsync(Year, selectedCourses) : [];
        if (IsDisposed) return;
        updating = true;
        exams.Items.Clear();
        foreach (string exam in choices)
        {
            var item = new ListViewDataItem(exam);
            exams.Items.Add(item);
            if (exam == select) item.CheckState = ToggleState.On;
        }
        updating = false;
        await LoadRulesAsync();
    }

    private async Task LoadRulesAsync()
    {
        string[] selectedCourses = Checked(courses), selectedExams = Checked(exams);
        var rules = Year.Length == 0 || selectedCourses.Length == 0 || selectedExams.Length == 0
            ? [] : await MasteringGradesData.RulesAsync(Year, selectedCourses, selectedExams);
        if (!IsDisposed) Render(rules);
    }

    private void Render(MasteringGradesData.Rule[] rules)
    {
        visibleRules = rules;
        rulesGrid.DataSource = rules;
        var bands = rules.GroupBy(rule => (rule.Grade, rule.Minimum, rule.Maximum)).Select(group => group.First()).ToArray();
        distributionGrid.DataSource = bands;
        bandCount.Text = bands.Length == 0 ? "No grade bands to preview." : $"{bands.Length} bands";
        string[] chosenCourses = Checked(courses), chosenExams = Checked(exams);
        summary.Text = $"Selected Classes: {Selection(chosenCourses)}    ·    Selected Exams: {Selection(chosenExams)}    ·    Defined Rules: {rules.Length}";
        yearStatus.Text = currentYear.Length > 0 ? $"Current Academic Year: {currentYear}" : "";
        emptyStatus.Text = chosenCourses.Length == 0 || chosenExams.Length == 0
            ? "Choose academic year, class and exam to load grade rules."
            : rules.Length == 0 ? "No grade rules for this selection." : "";
        duplicate.Enabled = rules.Length > 0;
    }

    private static string Selection(string[] values) => values.Length switch
    {
        0 => "Not selected",
        1 => values[0],
        _ => $"{values.Length} selected"
    };

    private async void SelectAllCoursesClick(object? sender, EventArgs e) => await SetAllAsync(courses, true, LoadExamsAsyncForSelection);
    private async void ClearCoursesClick(object? sender, EventArgs e) => await SetAllAsync(courses, false, LoadExamsAsyncForSelection);
    private async void SelectAllExamsClick(object? sender, EventArgs e) => await SetAllAsync(exams, true, LoadRulesAsync);
    private async void ClearExamsClick(object? sender, EventArgs e) => await SetAllAsync(exams, false, LoadRulesAsync);
    private Task LoadExamsAsyncForSelection() => LoadExamsAsync();

    private Task SetAllAsync(RadListView list, bool mark, Func<Task> reload) => RunAsync(async () =>
    {
        updating = true;
        foreach (ListViewDataItem item in list.Items) item.CheckState = mark ? ToggleState.On : ToggleState.Off;
        updating = false;
        await reload();
    });

    private async void SaveClick(object? sender, EventArgs e) => await SaveAsync(false);
    private async void SaveAllClick(object? sender, EventArgs e) => await SaveAsync(true);

    private Task SaveAsync(bool all) => RunAsync(async () =>
    {
        string year = Year, label = grade.Text.Trim();
        string[] selectedCourses = Checked(courses), selectedExams = Checked(exams);
        if (year.Length == 0) throw new InvalidOperationException("Select an academic year.");
        if (label.Length == 0) throw new InvalidOperationException("Enter a grade label.");
        if (!all && selectedCourses.Length == 0) throw new InvalidOperationException("Select one or more classes.");
        if (selectedExams.Length == 0) throw new InvalidOperationException("Select one or more exams.");
        if (!ReadPercentage(minimum.Text, out decimal min) || !ReadPercentage(maximum.Text, out decimal max) ||
            min < 0 || max > 100 || min > max)
            throw new InvalidOperationException("Enter a valid percentage range between 0 and 100 (minimum ≤ maximum).");
        int count = await MasteringGradesData.SaveAsync(year, selectedCourses, selectedExams, label, min, max, remark.Text.Trim(), all);
        if (IsDisposed) return;
        ResetFields();
        await LoadRulesAsync();
        feedback.Text = $"Grade rule saved for {count} class/exam combinations.";
    });

    private static bool ReadPercentage(string text, out decimal value) =>
        decimal.TryParse(text, NumberStyles.Float, CultureInfo.CurrentCulture, out value) ||
        decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out value);

    private void ResetClick(object? sender, EventArgs e) => ResetFields();

    private void ResetFields()
    {
        grade.Clear();
        minimum.Clear();
        maximum.Clear();
        remark.Clear();
    }

    private async void RulesCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not MasteringGradesData.Rule rule) return;
        if (e.Column.Name == "Edit")
        {
            await RunAsync(async () =>
            {
                grade.Text = rule.Grade;
                minimum.Text = rule.Minimum.ToString("0.##");
                maximum.Text = rule.Maximum.ToString("0.##");
                remark.Text = rule.Remark;
                updating = true;
                foreach (ListViewDataItem item in courses.Items)
                    item.CheckState = item.Text == rule.Course ? ToggleState.On : ToggleState.Off;
                updating = false;
                await LoadExamsAsync(rule.Exam);
                if (!IsDisposed) grade.Focus();
            });
        }
        else if (e.Column.Name == "Delete" && MessageBox.Show(this, $"Delete grade {rule.Grade} for {rule.Course} / {rule.Exam}?",
                     "Delete Grade Rule", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
        {
            await RunAsync(async () =>
            {
                await MasteringGradesData.DeleteAsync(Year, rule);
                if (!IsDisposed)
                {
                    await LoadRulesAsync();
                    feedback.Text = "Grade rule deleted.";
                }
            });
        }
    }

    private async void DuplicateClick(object? sender, EventArgs e)
    {
        if (visibleRules.Length == 0) return;
        using var dialog = new MasteringGradesCopyDialog(exams.Items.Cast<ListViewDataItem>().Select(item => item.Text));
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string target = dialog.SelectedExam;
        await RunAsync(async () =>
        {
            await MasteringGradesData.CopyAsync(Year, visibleRules, target);
            if (IsDisposed) return;
            await LoadRulesAsync();
            feedback.Text = $"Rules copied to {target}.";
        });
    }

    private void BackClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell) shell.OpenPage(typeof(DashboardForm));
        else Close();
    }
    private void ExamsClick(object? sender, EventArgs e) => (MdiParent as MainWindow)?.OpenPage(typeof(MasteringExams));
    private void MarksClick(object? sender, EventArgs e) => (MdiParent as MainWindow)?.OpenPage(typeof(MasteringMarks));
    private void ReportClick(object? sender, EventArgs e) => (MdiParent as MainWindow)?.OpenPage(typeof(ProgressReport));

    private async Task RunAsync(Func<Task> action)
    {
        if (busy || IsDisposed) return;
        busy = true;
        workspace.Enabled = false;
        feedback.Text = "";
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) workspace.Enabled = true;
        }
    }
}

internal sealed partial class MasteringGradesCopyDialog : RadForm
{
    internal MasteringGradesCopyDialog(IEnumerable<string> exams)
    {
        InitializeComponent();
        foreach (string exam in exams) targetExam.Items.Add(exam);
        if (targetExam.Items.Count > 0) targetExam.SelectedIndex = 0;
        copy.Enabled = targetExam.SelectedIndex >= 0;
    }

    internal string SelectedExam => targetExam.SelectedItem?.Text ?? "";
}
