using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

internal sealed partial class LessonsPlanExecutionEditor : RadForm
{
    private string? initialHomework, initialRemarks, initialNext;
    internal LessonsPlanData.Execution? Draft { get; private set; }

    public LessonsPlanExecutionEditor() => InitializeComponent();

    internal void LoadExecution(DataRow row)
    {
        string Value(string field) => LessonsPlanData.Text(row, field);
        string current = Value("ExecutionStatus");
        SetOptions(state, LessonsPlanData.ExecutionStatuses, null, current.Length > 0 ? current : "pending");
        note.Text = Value("LastExecutionNote");
        coverage.Value = row.Table.Columns.Contains("CoveragePercent") ? LocalQuery.Amount(row, "CoveragePercent") : 0m;
        homework.Text = initialHomework = Value("Homework");
        remarks.Text = initialRemarks = Value("Remarks");
        nextAction.Text = initialNext = Value("NextAction");
    }

    private void StatusChanged(object? sender, EventArgs e)
    {
        if (Selected(state) == "completed") coverage.Value = 100m;
    }

    private void SaveClick(object? sender, EventArgs e)
    {
        string status = Selected(state);
        if (status.Length == 0) { feedback.Text = "Select an execution status."; return; }
        Draft = new LessonsPlanData.Execution(status, coverage.Value, note.Text.Trim(),
            initialHomework == homework.Text ? null : homework.Text, initialRemarks == remarks.Text ? null : remarks.Text,
            initialNext == nextAction.Text ? null : nextAction.Text);
        DialogResult = DialogResult.OK;
    }
}
