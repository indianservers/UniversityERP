using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SchoolPromotion : RadForm
{
    private PromotionOptions? options;
    private PromotionCohort? loadedCohort;
    private bool busy;

    public SchoolPromotion()
    {
        InitializeComponent();
        var decisionColumn = (GridViewComboBoxColumn)rosterGrid.Columns["decision"];
        decisionColumn.DataSource = new[] { "", "Promote", "Retain / repeat", "Dropout", "Dismissed" };
    }

    private async void WorkspaceShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        options = await Task.Run(SchoolPromotionData.LoadOptionsAsync);
        if (IsDisposed) return;
        BindChoices(sourceYear, options.Years);
        BindChoices(targetYear, options.Years, options.CurrentYear);
        BindChoices(course, options.Classes.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "course")).Distinct());
        BindChoices(section, []);
    });

    private async void LoadRosterClick(object? sender, EventArgs e)
    {
        var cohort = new PromotionCohort(Choice(sourceYear), Choice(targetYear), Choice(course), Choice(section));
        if (new[] { cohort.SourceYear, cohort.TargetYear, cohort.Course, cohort.Section }.Any(string.IsNullOrEmpty))
        {
            feedback.Text = "Select the source year, target year, class, and section.";
            return;
        }

        await RunAsync(() => ShowReviewAsync(cohort));
    }

    private async Task ShowReviewAsync(PromotionCohort cohort)
    {
            var review = await Task.Run(() => SchoolPromotionData.LoadReviewAsync(cohort));
            if (IsDisposed) return;
            context.Text = $"{cohort.Course} / {cohort.Section}   {cohort.SourceYear} to {cohort.TargetYear}";
            review.Roster.Columns.Add("decision", typeof(string));
            review.Roster.Columns.Add("reason", typeof(string));
            review.Roster.Columns.Add("leaving_date", typeof(DateTime));
            rosterGrid.DataSource = review.Roster;
            historyGrid.DataSource = FormatHistory(review.History);
            loadedCohort = cohort;
            BindChoices(destinationCourse, options!.Classes.Rows.Cast<DataRow>()
                .Select(row => LocalQuery.Text(row, "course")).Where(value => value != cohort.Course).Distinct());
            DestinationCourseChanged(this, EventArgs.Empty);
            defaultPromote.Enabled = applyDecisions.Enabled = review.Roster.Rows.Count > 0;
            reviewTabs.Enabled = true;
            rosterCaption.Text = review.Roster.Rows.Count == 0
                ? "No unprocessed active students in this class and section."
                : $"{review.Roster.Rows.Count} eligible students";
            historyCaption.Text = review.History.Rows.Count == 0
                ? "No decisions have been applied for this year."
                : $"{review.History.Rows.Count} recorded decisions";
    }

    private void DestinationCourseChanged(object? sender, EventArgs e)
    {
        var classes = options?.Classes.Rows.Cast<DataRow>() ?? Enumerable.Empty<DataRow>();
        BindChoices(destinationSection, classes.Where(row => LocalQuery.Text(row, "course") == Choice(destinationCourse))
            .Select(row => LocalQuery.Text(row, "section")));
    }

    private void DefaultPromoteClick(object? sender, EventArgs e)
    {
        rosterGrid.EndEdit();
        if (rosterGrid.DataSource is not DataTable roster) return;
        foreach (DataRow row in roster.Rows)
            if (LocalQuery.Text(row, "decision").Length == 0) row["decision"] = "Promote";
    }

    private void RosterCellBeginEdit(object? sender, GridViewCellCancelEventArgs e)
    {
        if (e.Row.DataBoundItem is not DataRowView row) return;
        string decision = LocalQuery.Text(row.Row, "decision");
        e.Cancel = e.Column.Name switch
        {
            "reason" => decision is "" or "Promote",
            "leaving_date" => decision is not ("Dropout" or "Dismissed"),
            _ => false
        };
    }

    private async void ApplyDecisionsClick(object? sender, EventArgs e)
    {
        if (busy || loadedCohort is not { } cohort || rosterGrid.DataSource is not DataTable roster) return;
        rosterGrid.EndEdit();
        var choices = roster.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "decision").Length > 0)
            .Select(row => new PromotionDecision(LocalQuery.Text(row, "student_id"),
                LocalQuery.Text(row, "decision") == "Retain / repeat" ? "retain" : LocalQuery.Text(row, "decision").ToLowerInvariant(),
                Choice(destinationCourse), Choice(destinationSection),
                LocalQuery.Text(row, "decision") == "Promote" ? "" : LocalQuery.Text(row, "reason"),
                LocalQuery.Text(row, "decision") is "Dropout" or "Dismissed" && row["leaving_date"] is DateTime leavingDate
                    ? leavingDate : (DateTime?)null)).ToArray();
        if (choices.Length == 0)
        {
            feedback.Text = "Select at least one decision.";
            return;
        }
        if (choices.Any(row => row.Decision == "promote") &&
            (Choice(destinationCourse).Length == 0 || Choice(destinationSection).Length == 0))
        {
            feedback.Text = "Select the destination class and section for promoted students.";
            return;
        }
        if (MessageBox.Show(this, $"Apply {choices.Length} student decisions for {cohort.TargetYear}?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await RunAsync(async () =>
        {
            int applied = await Task.Run(() => SchoolPromotionData.ApplyAsync(cohort, choices));
            if (IsDisposed) return;
            feedback.Text = $"Applied {applied} student decisions.";
            InvalidateReview(this, EventArgs.Empty);
            await ShowReviewAsync(cohort);
        });
    }

    private static DataTable FormatHistory(DataTable rows)
    {
        var result = new DataTable();
        foreach (string name in new[] { "Student", "Previous placement", "New placement", "Decision", "Reason", "Leaving date", "Applied by" })
            result.Columns.Add(name);
        foreach (DataRow row in rows.Rows)
        {
            string Text(string key) => LocalQuery.Text(row, key);
            var decision = Text("decision") switch
            {
                "promote" => "Promote", "retain" => "Retain / repeat", "dropout" => "Dropout",
                "dismissed" => "Dismissed", var others => others
            };
            result.Rows.Add($"{Text("student_id")} / {Text("student_name")}",
                string.Join(" / ", Text("source_year"), Text("source_course"), Text("source_section")),
                string.Join(" / ", new[] { Text("target_year"), Text("target_course"), Text("target_section") }.Where(s => s.Length > 0)),
                decision, Text("reason"), row["leaving_date"] is DateTime leaving ? leaving.ToString("yyyy-MM-dd") : "",
                Text("decided_by"));
        }
        return result;
    }

    private void CourseChanged(object? sender, EventArgs e)
    {
        var classes = options?.Classes.Rows.Cast<DataRow>() ?? Enumerable.Empty<DataRow>();
        BindChoices(section, classes.Where(row => LocalQuery.Text(row, "course") == Choice(course))
            .Select(row => LocalQuery.Text(row, "section")));
        InvalidateReview(sender, e);
    }

    private void InvalidateReview(object? sender, EventArgs e)
    {
        reviewTabs.Enabled = false;
        loadedCohort = null;
        rosterGrid.DataSource = null;
        historyGrid.DataSource = null;
        rosterCaption.Text = historyCaption.Text = context.Text = "";
    }

    private static string Choice(RadDropDownList control) => control.SelectedValue as string ?? "";

    private static void BindChoices(RadDropDownList control, IEnumerable<string> choices, string selected = "")
    {
        control.Items.Clear();
        control.Items.Add(new RadListDataItem("Select", ""));
        foreach (string choice in choices) control.Items.Add(new RadListDataItem(choice, choice));
        control.SelectedItem = control.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? control.Items[0];
    }

    private async Task RunAsync(Func<Task> operation)
    {
        if (busy) return;
        busy = true;
        filters.Enabled = false;
        feedback.Text = "";
        try { await operation(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || FeeUi.IsExpectedError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) filters.Enabled = options != null;
        }
    }
}
