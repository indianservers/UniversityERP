using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringExamsData;

namespace Institute_Management_Software;

public sealed partial class MasteringExams
{
    private void RefreshTemplates(string selected = "")
    {
        var choices = MasteringExamsPaperTools.LoadTemplates();
        subjectTemplate.Items.Clear();
        foreach (var template in choices)
            subjectTemplate.Items.Add(new RadListDataItem(template.Name, template));
        subjectTemplate.SelectedItem = subjectTemplate.Items.FirstOrDefault(item => item.Text == selected);
        UpdateSubjectTools();
    }

    private void SubjectTemplateChanged(object? sender, EventArgs e) => UpdateSubjectTools();

    private void UpdateSubjectTools()
    {
        bool configured = selectedExam.Length > 0 && paperCount > 0 && !staleDraft;
        bool hasTemplate = subjectTemplate.SelectedItem?.Value is MasteringExamsPaperTools.Template;
        pasteSubjects.Enabled = saveTemplate.Enabled = configured;
        useTemplate.Enabled = configured && hasTemplate;
        removeTemplate.Enabled = subjectTemplate.SelectedItem?.Value is MasteringExamsPaperTools.Template { Custom: true };
    }

    private void PasteSubjectsClick(object? sender, EventArgs e)
    {
        using var dialog = new MasteringExamsPasteDialog(bulkMax.Text, bulkPass.Text);
        if (dialog.ShowDialog(this) == DialogResult.OK)
            UseSubjectRows(dialog.Imported, "Import pasted subjects");
    }

    private void PapersPasting(object? sender, GridViewClipboardEventArgs e)
    {
        string? text = e.DataObject?.GetData(DataFormats.UnicodeText) as string ?? e.DataObject?.GetData(DataFormats.Text) as string;
        if (text == null || text.IndexOfAny(['\t', '\r', '\n']) < 0) return;
        e.Cancel = true;
        try
        {
            UseSubjectRows(MasteringExamsPaperTools.ParsePastedRows(text, bulkMax.Text, bulkPass.Text), "Paste spreadsheet subjects");
        }
        catch (InvalidOperationException error) { feedback.Text = error.Message; }
    }

    private void UseTemplateClick(object? sender, EventArgs e)
    {
        if (subjectTemplate.SelectedItem?.Value is MasteringExamsPaperTools.Template template)
            UseSubjectRows(template.Papers, $"Use {template.Name} template");
    }

    private void UseSubjectRows(Paper[] papers, string title)
    {
        feedback.Text = "";
        if (papers.Length > paperCount || paperCount == 0)
        {
            feedback.Text = $"Set and save the default paper count to at least {papers.Length} first.";
            defaultCount.Focus();
            return;
        }
        if (!Confirm(title, $"Use {papers.Length} subjects in the {paperCount} default paper rows? Remaining rows will be blank. Save Configuration to publish the draft.")) return;
        var rows = Enumerable.Range(1, paperCount).Select(index => index <= papers.Length
            ? papers[index - 1] with { Index = index } : new Paper(index, "", 0, 0)).ToArray();
        SetPaperRows(rows, changed: true);
    }

    private async void SaveTemplateClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        var papers = ReadPaperRows(validate: true);
        using var dialog = new MasteringExamsNameDialog("Save Subject Template", "Save Template", "", 60, "Template name");
        if (dialog.ShowDialog(this) != DialogResult.OK) return Task.CompletedTask;
        string name = dialog.EnteredName;
        bool exists = MasteringExamsPaperTools.LoadTemplates().Any(template => template.Custom && template.Name == name);
        if (exists && !Confirm("Replace Template", $"Replace the saved {name} template?")) return Task.CompletedTask;
        MasteringExamsPaperTools.SaveTemplate(name, papers);
        RefreshTemplates(name);
        feedback.Text = "Subject template saved on this device.";
        return Task.CompletedTask;
    });

    private async void RemoveTemplateClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        if (subjectTemplate.SelectedItem?.Value is not MasteringExamsPaperTools.Template { Custom: true } template)
            return Task.CompletedTask;
        if (!Confirm("Remove Custom Template", $"Remove {template.Name} from this device's template library?")) return Task.CompletedTask;
        MasteringExamsPaperTools.RemoveTemplate(template.Name);
        RefreshTemplates();
        feedback.Text = "Custom template removed.";
        return Task.CompletedTask;
    });
}

internal sealed partial class MasteringExamsPasteDialog : RadForm
{
    private readonly string maximum;
    private readonly string passing;

    internal MasteringExamsPasteDialog(string maximum, string passing)
    {
        this.maximum = maximum;
        this.passing = passing;
        InitializeComponent();
    }

    internal Paper[] Imported { get; private set; } = [];

    private void ImportClick(object? sender, EventArgs e)
    {
        try
        {
            Imported = MasteringExamsPaperTools.ParsePastedRows(pastedRows.Text, maximum, passing);
            DialogResult = DialogResult.OK;
        }
        catch (InvalidOperationException error) { feedback.Text = error.Message; }
    }
}
