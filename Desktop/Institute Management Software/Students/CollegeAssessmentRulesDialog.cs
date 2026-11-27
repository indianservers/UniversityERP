using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.CollegeAssessmentData;

namespace Institute_Management_Software;

internal sealed partial class CollegeAssessmentRulesDialog : RadForm
{
    private long offeringId;
    private bool saving;
    private bool updating;

    public CollegeAssessmentRulesDialog() => InitializeComponent();

    internal void LoadRules(long id, string name, EditorState state, bool showGrades = false)
    {
        offeringId = id;
        Text = $"Assessment configuration — {name}";
        updating = true;
        foreach (var c in state.Rules.components)
            components.Rows.Add(c.code, c.label, c.kind, Format(c.maximum), Format(c.minimum), Format(c.weight));
        foreach (var g in state.Rules.grades)
            grades.Rows.Add(g.grade, Format(g.minimum_percent), "", Format(g.points));
        overall.Text = Format(state.Rules.overall_minimum);
        updating = false;
        UpdateTotals();
        UpdateGradeBounds();
        if (state.LockReason != null) SetLocked(state.LockReason);
        if (showGrades) pages.SelectedPage = gradesPage;
    }

    private void SetLocked(string reason)
    {
        components.ReadOnly = grades.ReadOnly = true;
        componentTools.Enabled = gradeTools.Enabled = save.Enabled = false;
        feedback.Text = reason;
    }

    private void AddComponentClicked(object? sender, EventArgs e)
    {
        if (components.Rows.Count >= 20) return;
        int index = components.Rows.Add("", "", "theory", "", "", "");
        components.CurrentRow = components.Rows[index];
        UpdateTotals();
    }

    private void RemoveComponentClicked(object? sender, EventArgs e)
    {
        if (components.CurrentRow is GridViewDataRowInfo row && components.Rows.Count > 1) components.Rows.Remove(row);
        UpdateTotals();
    }

    private void AddGradeClicked(object? sender, EventArgs e)
    {
        if (grades.Rows.Count >= 20) return;
        int index = grades.Rows.Add("", "", "", "");
        grades.CurrentRow = grades.Rows[index];
        UpdateGradeBounds();
    }

    private void RemoveGradeClicked(object? sender, EventArgs e)
    {
        if (grades.CurrentRow is GridViewDataRowInfo row && grades.Rows.Count > 1) grades.Rows.Remove(row);
        UpdateGradeBounds();
    }

    private void ApplyMarksClicked(object? sender, EventArgs e)
    {
        try
        {
            components.EndEdit();
            decimal maximum = Number(maxAll.Text, "bulk maximum");
            decimal minimum = Number(passAll.Text, "bulk pass mark");
            if (maximum is <= 0 or > 10000 || minimum < 0 || minimum > maximum)
                throw new InvalidOperationException("Enter valid bulk maximum and pass marks before applying.");
            foreach (var row in components.Rows)
            {
                row.Cells["maximum"].Value = Format(maximum);
                row.Cells["minimum"].Value = Format(minimum);
            }
            feedback.Text = "Maximum and pass marks applied to every component.";
        }
        catch (InvalidOperationException error)
        {
            feedback.Text = error.Message;
        }
    }

    private void ComponentChanged(object? sender, GridViewCellEventArgs e)
    {
        if (!updating && e.Column?.Name == "weight") UpdateTotals();
    }

    private void UpdateTotals()
    {
        decimal sum = components.Rows.Sum(row => TryNumber(row, "weight") ?? 0);
        weight.Text = $"Total weight {Format(sum)}% / 100%";
    }

    private void GradeChanged(object? sender, GridViewCellEventArgs e)
    {
        if (!updating && e.Column?.Name == "minimum") UpdateGradeBounds();
    }

    private void UpdateGradeBounds()
    {
        var thresholds = grades.Rows.Select(row => TryNumber(row, "minimum")).Where(value => value.HasValue)
            .Select(value => value.GetValueOrDefault()).Distinct().OrderBy(value => value).ToArray();
        foreach (var row in grades.Rows)
        {
            decimal? floor = TryNumber(row, "minimum");
            int index = floor.HasValue ? Array.IndexOf(thresholds, floor.Value) : -1;
            row.Cells["upper"].Value = index < 0 ? "" : index + 1 < thresholds.Length ? $"Below {Format(thresholds[index + 1])}%" : "100% inclusive";
        }
    }

    private static decimal? TryNumber(GridViewRowInfo row, string column) =>
        decimal.TryParse(TextCell(row, column), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out decimal value) ? value : null;

    private static string TextCell(GridViewRowInfo row, string column) =>
        Convert.ToString(row.Cells[column].Value, CultureInfo.InvariantCulture)?.Trim() ?? "";

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saving || offeringId <= 0) return;
        components.EndEdit();
        grades.EndEdit();
        saving = true;
        pages.Enabled = save.Enabled = cancel.Enabled = false;
        try
        {
            var rules = new Rules(
                components.Rows.Select(row => new Component(TextCell(row, "code"), TextCell(row, "label"), TextCell(row, "kind"),
                    Number(row.Cells["maximum"].Value, "maximum"), Number(row.Cells["minimum"].Value, "pass mark"),
                    Number(row.Cells["weight"].Value, "weight"))).ToArray(),
                Number(overall.Text, "overall pass mark"),
                grades.Rows.Select(row => new Grade(Number(row.Cells["minimum"].Value, "grade minimum"), TextCell(row, "grade"),
                    Number(row.Cells["points"].Value, "grade points"))).ToArray());
            await SaveAsync(offeringId, rules);
            if (!IsDisposed) DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) pages.Enabled = save.Enabled = cancel.Enabled = true;
        }
    }

    private void EditorClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving && DialogResult != DialogResult.OK && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    }
}
