using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class LessonsPlan : RadForm
{
    private LessonsPlanData.Reference? reference;
    private bool busy, updatingFilters;

    public LessonsPlan() => InitializeComponent();

    private async void PlannerShown(object? sender, EventArgs e) => await Run(LoadReference);

    private async Task LoadReference()
    {
        var data = await LessonsPlanData.ReferenceAsync();
        if (IsDisposed) return;
        reference = data;
        updatingFilters = true;
        try
        {
            string selected = Selected(faculty);
            faculty.Items.Clear();
            faculty.Items.Add(new RadListDataItem("All Faculty", ""));
            foreach (var person in data.Faculty)
                faculty.Items.Add(new RadListDataItem(person.Designation.Length > 0 ? $"{person.Name} · {person.Designation}" : person.Name, person.Id));
            faculty.SelectedItem = faculty.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? faculty.Items[0];
            SetOptions(course, data.Courses, "All Classes", Selected(course));
            RefreshSections();
        }
        finally { updatingFilters = false; }
        year.Text = data.Year.Length == 0 ? "Academic year is unconfigured" : $"Academic year  {data.Year}";
        await Reload();
    }

    private void ScopeChanged(object? sender, EventArgs e)
    {
        if (!updatingFilters) RefreshSections();
    }

    private void RefreshSections()
    {
        string selectedCourse = Selected(course), facultyId = Selected(faculty), selectedSection = Selected(section);
        if (reference == null || !reference.Sections.TryGetValue(selectedCourse, out string[]? sections))
        {
            SetOptions(section, [], "All Sections");
            return;
        }
        var assigned = reference.Assignments.Where(item => item.Faculty == facultyId && item.Course == selectedCourse)
            .Select(item => item.Section).ToHashSet();
        SetOptions(section, assigned.Count > 0 ? sections.Where(assigned.Contains) : sections, "All Sections", selectedSection);
    }

    private async void ApplyClick(object? sender, EventArgs e) => await Run(Reload);
    private async void RefreshClick(object? sender, EventArgs e) => await Run(LoadReference);

    private async void ClearClick(object? sender, EventArgs e) => await Run(async () =>
    {
        faculty.SelectedIndex = course.SelectedIndex = state.SelectedIndex = 0;
        from.NullableValue = to.NullableValue = null;
        await Reload();
    });

    private async void TodayClick(object? sender, EventArgs e) => await Run(async () =>
    {
        from.NullableValue = to.NullableValue = DateTime.Today;
        await Reload();
    });

    private async void ThroughTodayClick(object? sender, EventArgs e) => await Run(async () =>
    {
        to.NullableValue = DateTime.Today;
        state.SelectedIndex = 0;
        await Reload();
    });

    private async Task Reload()
    {
        if (reference == null) return;
        if (from.NullableValue > to.NullableValue)
        {
            footer.Text = "Choose an end date on or after the start date.";
            return;
        }
        string selectedFaculty = Selected(faculty), selectedCourse = Selected(course), selectedSection = Selected(section);
        var result = await LessonsPlanData.PlansAsync(new LessonsPlanData.Filters(selectedFaculty, selectedCourse,
            selectedSection, Selected(state), from.NullableValue, to.NullableValue), DateTime.Today);
        if (IsDisposed) return;
        plans.DataSource = result.Plans;
        summary.Text = $"Total  {result.Plans.Rows.Count:N0}    Today  {result.Today:N0}    Pending  {result.Pending:N0}    " +
            $"In progress  {result.InProgress:N0}    Completed  {result.Complete:N0}    Overdue  {result.Overdue:N0}";
        var schedule = reference.Timetable.Clone();
        foreach (DataRow row in reference.Timetable.Rows)
        {
            if ((selectedFaculty.Length == 0 || LessonsPlanData.Text(row, "FacultyID") == selectedFaculty) &&
                (selectedCourse.Length == 0 || LessonsPlanData.Text(row, "Course") == selectedCourse) &&
                (selectedSection.Length == 0 || LessonsPlanData.Text(row, "Section") == selectedSection))
                schedule.ImportRow(row);
        }
        timetable.DataSource = schedule;
        footer.Text = $"Showing {result.Plans.Rows.Count:N0} lesson plan(s) and {schedule.Rows.Count:N0} published timetable slot(s).";
        PlanChanged(this, EventArgs.Empty);
    }

    private void PlanChanged(object? sender, EventArgs e)
    {
        execution.DataSource = null;
        if (plans.CurrentRow?.DataBoundItem is not DataRowView item)
        {
            detail.Text = "";
            UpdateActions();
            return;
        }
        string Value(string name) => LessonsPlanData.Text(item.Row, name);
        detail.Text = string.Join(Environment.NewLine,
            $"{Value("Topic")} · {Value("ChapterName")}",
            $"Objective  {Value("LearningObjective")}", $"Activity  {Value("PlannedActivity")}",
            $"Homework  {Value("Homework")}", $"Next action  {Value("NextAction")}", $"Remarks  {Value("Remarks")}");
        UpdateActions();
    }

    private async void CreateClick(object? sender, EventArgs e) => await EditAsync(null);

    private async void EditClick(object? sender, EventArgs e)
    {
        if (plans.CurrentRow?.DataBoundItem is DataRowView item) await EditAsync(item.Row);
    }

    private async Task EditAsync(DataRow? row)
    {
        if (busy || reference == null) return;
        using var editor = new LessonsPlanEditor();
        editor.LoadPlan(reference, row);
        if (editor.ShowDialog(this) != DialogResult.OK || editor.Draft is not { } draft) return;
        int? id = row == null ? null : Convert.ToInt32(row["id"]);
        await Run(async () =>
        {
            int saved = await LessonsPlanData.SaveAsync(id, draft);
            if (IsDisposed) return;
            await Reload();
            SelectPlan(saved);
            footer.Text = id.HasValue ? "Lesson plan updated." : "Lesson plan created.";
        });
    }

    private async void ExecutionClick(object? sender, EventArgs e)
    {
        if (busy || plans.CurrentRow?.DataBoundItem is not DataRowView item) return;
        int id = Convert.ToInt32(item["id"]);
        using var editor = new LessonsPlanExecutionEditor();
        editor.LoadExecution(item.Row);
        if (editor.ShowDialog(this) != DialogResult.OK || editor.Draft is not { } draft) return;
        await Run(async () =>
        {
            await LessonsPlanData.ExecuteAsync(id, draft);
            if (IsDisposed) return;
            await Reload();
            SelectPlan(id);
            footer.Text = "Lesson execution updated.";
        });
    }

    private async void DeleteClick(object? sender, EventArgs e)
    {
        if (busy || plans.CurrentRow?.DataBoundItem is not DataRowView item) return;
        int id = Convert.ToInt32(item["id"]);
        if (MessageBox.Show(this, "Delete this lesson plan and its execution trace?", Text, MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await Run(async () =>
        {
            await LessonsPlanData.DeleteAsync(id);
            if (IsDisposed) return;
            await Reload();
            footer.Text = "Lesson plan deleted.";
        });
    }

    private void SelectPlan(int id)
    {
        var row = plans.Rows.FirstOrDefault(record => record.DataBoundItem is DataRowView data && Convert.ToInt32(data["id"]) == id);
        if (row != null) plans.CurrentRow = row;
    }

    private void UpdateActions()
    {
        bool selected = !busy && plans.CurrentRow?.DataBoundItem is DataRowView;
        history.Enabled = edit.Enabled = delete.Enabled = executionUpdate.Enabled = selected;
        create.Enabled = !busy && reference != null;
    }

    private async void HistoryClick(object? sender, EventArgs e) => await Run(async () =>
    {
        if (plans.CurrentRow?.DataBoundItem is not DataRowView item) return;
        int id = Convert.ToInt32(item["id"]);
        var rows = await LessonsPlanData.HistoryAsync(id);
        if (IsDisposed) return;
        execution.DataSource = rows;
        footer.Text = rows.Rows.Count == 0 ? "No execution updates recorded." : $"{rows.Rows.Count:N0} execution update(s).";
    });

    private async Task Run(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        filters.Enabled = plans.Enabled = false;
        UpdateActions();
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) footer.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                filters.Enabled = plans.Enabled = true;
                UpdateActions();
            }
        }
    }
}
