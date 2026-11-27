using Telerik.WinControls.Enumerations;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringExamsData;

namespace Institute_Management_Software;

internal sealed partial class MasteringExamsApplyDialog : RadForm
{
    internal sealed record Target(string Exam, Paper[] Papers);
    private sealed record Change(string Exam, string Paper, string Before, string After);

    private readonly Dictionary<string, Paper[]> stored;
    private readonly Paper[] proposed;
    private bool populating = true;

    internal MasteringExamsApplyDialog(Selection scope, string source, Target[] choices, Paper[] proposed, bool all)
    {
        this.proposed = proposed;
        stored = choices.ToDictionary(item => item.Exam, item => item.Papers);
        InitializeComponent();
        Text = all ? "Apply to All Exams: Preview" : "Apply to Selected Exams: Preview";
        context.Text = $"{scope.Course} · {scope.Year} · Review the targets and changes before saving.";
        foreach (var choice in choices)
        {
            var item = new ListViewDataItem(choice.Exam);
            targets.Items.Add(item);
            if (all || choice.Exam == source) item.CheckState = ToggleState.On;
        }
        targets.Enabled = !all;
        populating = false;
        RefreshPreview();
    }

    internal string[] SelectedTargets => targets.Items.Cast<ListViewDataItem>()
        .Where(item => item.CheckState == ToggleState.On).Select(item => item.Text).ToArray();

    private void TargetsChanged(object? sender, EventArgs e)
    {
        if (!populating) RefreshPreview();
    }

    private void RefreshPreview()
    {
        string[] selected = SelectedTargets;
        var rows = new List<Change>();
        int differences = 0;
        foreach (string target in selected)
        {
            var byIndex = stored[target].ToDictionary(paper => paper.Index);
            var updated = proposed.Where(paper => !byIndex.TryGetValue(paper.Index, out var old) || old != paper).ToArray();
            differences += updated.Length;
            if (updated.Length == 0) rows.Add(new Change(target, "", "No subject changes", ""));
            foreach (var paper in updated)
            {
                byIndex.TryGetValue(paper.Index, out var before);
                rows.Add(new Change(target, $"Paper {paper.Index}", Describe(before), Describe(paper)));
            }
        }
        preview.DataSource = rows;
        summary.Text = $"{selected.Length} exams selected · {differences} changed paper rows · {proposed.Length} subjects per exam";
        apply.Enabled = selected.Length > 0;
    }

    private static string Describe(Paper? paper) => paper == null || paper.Name.Length == 0 || paper.Name == "0"
        ? "(empty)" : $"{paper.Name} ({paper.Maximum}/{paper.Pass})";
}
