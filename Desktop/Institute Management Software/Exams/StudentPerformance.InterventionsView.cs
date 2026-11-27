using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.StudentPerformanceInterventionData;

namespace Institute_Management_Software;

public sealed partial class StudentPerformanceInterventionView : UserControl
{
    internal sealed record Exam(string Name, decimal? Score, bool Incomplete, Dictionary<string, decimal?> Subjects);
    private Scope? context;
    private string studentName = "";
    private Exam[] exams = [];
    private string[] availableExams = [];
    private WorkflowTask[] tasks = [];
    private WorkflowTask? editing;
    private bool working;
    private bool binding;
    private WorkflowTask? Goal => tasks.FirstOrDefault(task => task.Status != "Cancelled" && task.Plan?.kind == "goal");

    public StudentPerformanceInterventionView() => InitializeComponent();

    internal void ClearPlan()
    {
        working = false;
        context = null;
        tasks = [];
        taskGrid.DataSource = null;
        subjectTargets.DataSource = null;
        roadmap.Text = counts.Text = "";
        feedback.Text = "Analyze a student and at least one exam to open the intervention plan.";
        planTabs.Enabled = false;
        ResetTaskEditor();
    }

    internal async Task LoadPlanAsync(Scope scope, string name, Exam[] selectedExams, string[] options)
    {
        ClearPlan();
        context = scope;
        studentName = name;
        exams = selectedExams;
        availableExams = options;
        await RunAsync(async current =>
        {
            await RefreshAsync(current);
            if (IsCurrent(current))
                feedback.Text = tasks.Length == 0 ? "No tasks recorded for this student and academic year." : "";
        });
    }

    private async Task RunAsync(Func<Scope, Task> action)
    {
        if (working || context is not Scope scope) return;
        working = true;
        planTabs.Enabled = false;
        try { await action(scope); }
        catch (Exception exception) when (LocalQuery.IsConnectionError(exception) || exception is ArgumentException)
        {
            if (IsCurrent(scope)) feedback.Text = exception.Message;
        }
        finally
        {
            if (IsCurrent(scope))
            {
                working = false;
                planTabs.Enabled = true;
            }
        }
    }

    private async Task RefreshAsync(Scope scope)
    {
        var rows = await LoadAsync(scope);
        if (!IsCurrent(scope)) return;
        tasks = rows;
        BindGoal();
        BindTracker();
    }

    private void BindGoal()
    {
        var task = Goal;
        var plan = task?.Plan;
        goalTarget.Value = plan?.overall_target ?? 90;
        goalOwner.Text = task?.Owner ?? "";
        goalNotes.Text = task?.Notes ?? "";
        goalEvidence.Text = plan?.evidence ?? "";
        goalStart.Value = Date(plan?.start_date, DateTime.Today);
        goalDue.Value = Date(plan?.target_date, DateTime.Today.AddDays(28));
        goalReview.Value = Date(plan?.review_date, DateTime.Today.AddDays(14));
        SetOptions(reviewFrequency, Frequencies, plan?.review_frequency ?? "Weekly");
        baselineExam.Items.Clear();
        targetExam.Items.Clear();
        foreach (string exam in availableExams.Concat(new[] { plan?.baseline_exam ?? "", plan?.target_exam ?? "" })
            .Where(value => value.Length > 0).Distinct(StringComparer.Ordinal))
        {
            baselineExam.Items.Add(new RadListDataItem(exam));
            targetExam.Items.Add(new RadListDataItem(exam));
        }
        Select(baselineExam, plan?.baseline_exam ?? exams.First().Name);
        Select(targetExam, plan?.target_exam ?? exams.Last().Name);
        saveGoal.Text = task == null ? "Save academic goal" : "Save goal changes";

        var baseline = plan == null ? null : FindExam(plan.baseline_exam)?.Score ?? plan.baseline_score;
        var target = plan == null ? null : FindExam(plan.target_exam);
        decimal? targetScore = target is { Incomplete: false } ? target.Score : null;
        decimal? delta = baseline.HasValue && targetScore.HasValue ? targetScore.Value - baseline.Value : null;
        roadmap.Text = plan == null ? "Save a goal to record a baseline, subject targets, and the review schedule." :
            $"Baseline {Percent(baseline)} ({plan.baseline_exam})  ·  Review {plan.review_date}  ·  " +
            $"Target {Percent(plan.overall_target)} ({plan.target_exam})\n" +
            (targetScore.HasValue
                ? $"Recorded {Percent(targetScore)}  ·  {(targetScore >= plan.overall_target ? "Goal achieved" : "Below target")}  ·  Change {delta:+0.0;-0.0;0.0} pp"
                : "Awaiting complete target-exam marks.");

        var table = new DataTable();
        table.Columns.Add("Subject");
        table.Columns.Add("Target (%)");
        table.Columns.Add("Target-exam actual");
        table.Columns.Add("Achievement");
        foreach (string name in exams.SelectMany(exam => exam.Subjects.Keys).Concat((IEnumerable<string>?)plan?.subject_targets.Keys ?? [])
            .Distinct(StringComparer.Ordinal).OrderBy(subject => subject, StringComparer.CurrentCultureIgnoreCase))
        {
            decimal? goal = plan?.subject_targets.TryGetValue(name, out var value) == true ? value : null;
            decimal? actual = target?.Subjects.TryGetValue(name, out var score) == true ? score : null;
            table.Rows.Add(name, goal?.ToString("0.##", CultureInfo.CurrentCulture), Percent(actual),
                !goal.HasValue ? "" : !actual.HasValue ? "Awaiting marks" : actual >= goal ? "Achieved" : "In progress");
        }
        subjectTargets.DataSource = table;
        foreach (string column in new[] { "Subject", "Target-exam actual", "Achievement" })
            subjectTargets.Columns[column].ReadOnly = true;
    }

    private void BindTracker()
    {
        int? selected = SelectedTask()?.Id;
        binding = true;
        try
        {
            var table = new DataTable();
            foreach (string column in new[] { "Action", "Owner", "Due", "Priority", "Status", "Notes / evidence" }) table.Columns.Add(column);
            table.Columns.Add("ID", typeof(int));
            foreach (var task in tasks)
                table.Rows.Add(task.Title, task.Owner, task.Due, task.Priority, task.Status,
                    string.Join(" · ", new[] { task.Notes, task.Plan?.evidence }.Where(value => !string.IsNullOrEmpty(value))), task.Id);
            taskGrid.DataSource = table;
            taskGrid.Columns["ID"].IsVisible = false;
            taskGrid.CurrentRow = taskGrid.Rows.FirstOrDefault(row => Equals(row.Cells["ID"].Value, selected)) ?? taskGrid.Rows.FirstOrDefault();
            var open = tasks.Where(task => task.Status is not ("Done" or "Cancelled")).ToArray();
            var today = DateTime.Today;
            int overdue = open.Count(task => TryDate(task.Due, out var when) && when < today);
            int upcoming = open.Count(task => TryDate(task.Plan?.review_date ?? "", out var when) && when >= today && when <= today.AddDays(14));
            counts.Text = $"Completed {tasks.Count(task => task.Status == "Done")}  ·  Pending {open.Length}  ·  Overdue {overdue}  ·  Upcoming reviews {upcoming}";
        }
        finally { binding = false; }
        SetTrackerSelection();
    }

    private void TrackedRowChanged(object? sender, CurrentRowChangedEventArgs e)
    {
        if (!binding) SetTrackerSelection();
    }

    private void SetTrackerSelection()
    {
        var task = SelectedTask();
        editTask.Enabled = applyStatus.Enabled = taskStatus.Enabled = task != null;
        SetOptions(taskStatus, Statuses, task?.Status ?? "");
    }

    private WorkflowTask? SelectedTask() =>
        taskGrid.CurrentRow is GridViewDataRowInfo row && row.Cells["ID"]?.Value is int id
            ? tasks.FirstOrDefault(task => task.Id == id) : null;

    private async void RefreshClicked(object? sender, EventArgs e) => await RunAsync(async scope =>
    {
        await RefreshAsync(scope);
        if (IsCurrent(scope))
            feedback.Text = tasks.Length == 0 ? "No tasks recorded for this student and academic year." : "Shared tasks refreshed.";
    });

    private async void SaveGoalClicked(object? sender, EventArgs e)
    {
        subjectTargets.EndEdit();
        await RunAsync(async scope =>
        {
            var subjectGoals = new Dictionary<string, decimal>(StringComparer.Ordinal);
            foreach (var row in subjectTargets.Rows)
            {
                string text = Convert.ToString(row.Cells["Target (%)"].Value) ?? "";
                if (string.IsNullOrWhiteSpace(text)) continue;
                if (!decimal.TryParse(text, NumberStyles.Number, CultureInfo.CurrentCulture, out decimal percent) || percent is < 0 or > 100)
                    throw new InvalidOperationException("Enter subject target percentages from 0 to 100.");
                subjectGoals.Add(Convert.ToString(row.Cells["Subject"].Value) ?? "", percent);
            }
            var plan = new Plan
            {
                kind = "goal", overall_target = goalTarget.Value, subject_targets = subjectGoals,
                baseline_exam = baselineExam.Text, baseline_score = FindExam(baselineExam.Text)?.Score,
                target_exam = targetExam.Text, start_date = Iso(goalStart.NullableValue), target_date = Iso(goalDue.NullableValue),
                review_date = Iso(goalReview.NullableValue), review_frequency = reviewFrequency.Text, evidence = goalEvidence.Text
            };
            string title = $"Academic goal: {studentName}";
            await SavePlanAsync(scope, title.Substring(0, Math.Min(title.Length, 180)), goalOwner.Text.Trim(), "Normal", goalNotes.Text, plan);
            await RefreshAsync(scope);
            if (IsCurrent(scope)) feedback.Text = "Academic goal saved.";
        });
    }

    private async void SaveTaskClicked(object? sender, EventArgs e) => await RunAsync(async scope =>
    {
        bool update = editing != null;
        if (editing is WorkflowTask task)
            await UpdateTaskAsync(scope, task.Id, taskOwner.Text.Trim(), Iso(taskDue.NullableValue), taskPriority.Text, taskNotes.Text, taskEvidence.Text);
        else
        {
            if (string.IsNullOrWhiteSpace(taskNotes.Text)) throw new InvalidOperationException("Enter notes for the intervention.");
            var goal = Goal?.Plan;
            var plan = new Plan
            {
                kind = "intervention", overall_target = goal?.overall_target ?? 90,
                subject_targets = goal?.subject_targets ?? new Dictionary<string, decimal>(),
                baseline_exam = goal?.baseline_exam ?? exams.First().Name,
                baseline_score = goal?.baseline_score ?? exams.First().Score,
                target_exam = goal?.target_exam ?? exams.Last().Name,
                start_date = Iso(taskStart.NullableValue), target_date = Iso(taskDue.NullableValue), review_date = Iso(taskDue.NullableValue),
                evidence = taskEvidence.Text
            };
            await SavePlanAsync(scope, action.Text, taskOwner.Text.Trim(), taskPriority.Text, taskNotes.Text, plan);
        }
        if (!IsCurrent(scope)) return;
        ResetTaskEditor();
        await RefreshAsync(scope);
        if (IsCurrent(scope)) feedback.Text = update ? "Task changes saved." : "Intervention saved.";
    });

    private void EditTaskClicked(object? sender, EventArgs e)
    {
        if (SelectedTask() is not WorkflowTask task) return;
        editing = task;
        action.Text = task.Title;
        action.ReadOnly = true;
        taskOwner.Text = task.Owner;
        taskStart.Value = Date(task.Plan?.start_date, DateTime.Today);
        taskStart.Enabled = false;
        taskDue.NullableValue = TryDate(task.Due, out var due) ? due : null;
        SetOptions(taskPriority, Priorities, task.Priority);
        taskNotes.Text = task.Notes;
        taskEvidence.Text = task.Plan?.evidence ?? "";
        taskEvidence.Enabled = task.Plan != null;
        saveTask.Text = "Save task changes";
        cancelEdit.Visible = true;
        taskPage.Text = "Edit intervention";
        planTabs.SelectedPage = taskPage;
    }

    private void CancelEditClicked(object? sender, EventArgs e) => ResetTaskEditor();

    private void ResetTaskEditor()
    {
        editing = null;
        action.Clear();
        action.ReadOnly = false;
        taskOwner.Clear();
        taskStart.Enabled = true;
        taskStart.Value = DateTime.Today;
        taskDue.NullableValue = null;
        SetOptions(taskPriority, Priorities, "Normal");
        taskNotes.Text = taskEvidence.Text = "";
        taskEvidence.Enabled = true;
        saveTask.Text = "Create intervention";
        cancelEdit.Visible = false;
        taskPage.Text = "Create intervention";
    }

    private async void ApplyStatusClicked(object? sender, EventArgs e)
    {
        if (SelectedTask() is not WorkflowTask task) return;
        string status = taskStatus.Text;
        await RunAsync(async scope =>
        {
            await UpdateStatusAsync(scope, task.Id, status);
            await RefreshAsync(scope);
            if (IsCurrent(scope)) feedback.Text = "Intervention status saved.";
        });
    }

    private Exam? FindExam(string name) => exams.FirstOrDefault(exam => exam.Name == name);
    private bool IsCurrent(Scope scope) => !IsDisposed && ReferenceEquals(context, scope);
    private static DateTime Date(string? text, DateTime fallback) => TryDate(text ?? "", out var date) ? date : fallback;
    private static string Iso(DateTime? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
    private static string Percent(decimal? value) => value.HasValue ? $"{value:0.0}%" : "Unavailable";

    private static void SetOptions(RadDropDownList control, IEnumerable<string> values, string selected)
    {
        control.Items.Clear();
        foreach (string value in values) control.Items.Add(new RadListDataItem(value));
        Select(control, selected);
    }

    private static void Select(RadDropDownList control, string selected) =>
        control.SelectedItem = control.Items.FirstOrDefault(item => item.Text == selected);
}
