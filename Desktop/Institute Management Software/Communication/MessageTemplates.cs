using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class MessageTemplates : RadForm
{
    private static readonly (string Token, string Description, string Sample)[] Placeholders =
    [
        ("{{name}}", "Student full name", "Aarav Kumar"),
        ("{{parent_name}}", "Parent name", "Lakshmi Kumar"),
        ("{{course}}", "Class or course", "Class X"),
        ("{{section}}", "Section", "A"),
        ("{{mobile}}", "Mobile number", "+91 9876543210"),
        ("{{email}}", "Email address", "parent@example.com"),
        ("{{academic_year}}", "Academic year", "2025-2026"),
        ("{{fee_due_amount}}", "Outstanding fee amount", "Rs. 12,500"),
        ("{{due_date}}", "Payment due date", "15 April 2026"),
        ("{{attendance_percentage}}", "Attendance percentage", "94%"),
        ("{{exam_name}}", "Exam name", "Term II"),
        ("{{report_link}}", "Portal or download link", "https://portal.school/reports/aarav"),
        ("{{school_name}}", "Institute name", "AI Institute Management Software"),
        ("{{issue_date}}", "Issue date", "")
    ];

    private long? currentTemplateId;
    private bool bindingTemplates;
    private bool busy;

    public MessageTemplates()
    {
        InitializeComponent();
        foreach (var placeholder in Placeholders)
            placeholderSelector.Items.Add(new RadListDataItem($"{placeholder.Token} - {placeholder.Description}", placeholder.Token));
        placeholderSelector.SelectedIndex = 0;
        ApplyTemplate(null);
    }

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(ReloadAsync);
    private async void ReloadClick(object? sender, EventArgs e) => await RunAsync(ReloadAsync);
    private void BackClick(object? sender, EventArgs e) => Close();

    private async Task ReloadAsync()
    {
        var templates = await MessageTemplatesData.LoadAsync();
        if (IsDisposed) return;
        var selected = templates.FirstOrDefault(template => template.Id == currentTemplateId) ?? templates.FirstOrDefault();
        bindingTemplates = true;
        try
        {
            savedTemplates.DataSource = templates;
            savedTemplates.CurrentRow = savedTemplates.Rows.FirstOrDefault(row => ReferenceEquals(row.DataBoundItem, selected));
            listStatus.Text = templates.Length == 0 ? "No message templates yet." : $"{templates.Length} saved template(s).";
            ApplyTemplate(selected);
        }
        finally
        {
            bindingTemplates = false;
        }
    }

    private void TemplateSelected(object? sender, EventArgs e)
    {
        if (!bindingTemplates && savedTemplates.CurrentRow?.DataBoundItem is MessageTemplatesData.Template selected)
            ApplyTemplate(selected);
    }

    private void NewTemplateClick(object? sender, EventArgs e)
    {
        savedTemplates.CurrentRow = null;
        ApplyTemplate(null);
        templateName.Focus();
    }

    private void ApplyTemplate(MessageTemplatesData.Template? selected)
    {
        currentTemplateId = selected?.Id;
        templateName.Text = selected?.Name ?? "";
        string channel = selected?.Channel ?? "multichannel";
        if (!templateChannel.Items.Cast<RadListDataItem>().Any(item => Equals(item.Value, channel)))
            templateChannel.Items.Add(new RadListDataItem(channel, channel));
        templateChannel.SelectedValue = channel;
        subject.Text = selected?.Subject ?? "";
        body.Text = selected?.Body ?? "";
        placeholderNotes.Text = string.IsNullOrEmpty(selected?.PlaceholderNotes)
            ? string.Join(Environment.NewLine, Placeholders.Select(item => $"{item.Token} - {item.Description}"))
            : selected!.PlaceholderNotes;
        notes.Text = selected?.Notes ?? "";
        templateActive.Checked = selected?.Active ?? true;
        deleteTemplate.Enabled = selected != null && !busy;
        status.Text = selected?.UpdatedAt is DateTime updated
            ? $"Editing template last updated on {updated:yyyy-MM-dd HH:mm:ss}." : "Creating a fresh template.";
        UpdatePreview(this, EventArgs.Empty);
    }

    private void InsertPlaceholderClick(object? sender, EventArgs e)
    {
        if (placeholderSelector.SelectedValue is not string token) return;
        int start = body.SelectionStart;
        int length = body.SelectionLength;
        body.Text = body.Text.Substring(0, start) + token + body.Text.Substring(start + length);
        body.Focus();
        body.SelectionStart = start + token.Length;
        body.SelectionLength = 0;
    }

    private void UpdatePreview(object? sender, EventArgs e)
    {
        string name = templateName.Text.Trim();
        string channel = Convert.ToString(templateChannel.SelectedValue) ?? "multichannel";
        previewMeta.Text = $"{(name.Length == 0 ? "Untitled Message Template" : name)} | {channel} | {(templateActive.Checked ? "Active" : "Inactive")}";
        previewSubject.Text = subject.Text.Trim().Length == 0 ? "Message subject preview" : RenderPreview(subject.Text.Trim());
        string text = body.Text.Trim();
        previewBody.Text = text.Length == 0 ? "Message body preview will appear here." : RenderPreview(text);
        previewSummary.Text = $"Preview for {channel}: " + (text.Length == 0
            ? "Once you write the message, its rendered version will appear here." : RenderPreview(text));
    }

    private static string RenderPreview(string value)
    {
        foreach (var placeholder in Placeholders)
        {
            string sample = placeholder.Token == "{{issue_date}}"
                ? DateTime.Today.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : placeholder.Sample;
            value = value.Replace(placeholder.Token, sample);
        }
        return value;
    }

    private async void SaveClick(object? sender, EventArgs e)
    {
        if (string.IsNullOrWhiteSpace(templateName.Text))
        {
            status.Text = "Template name is required.";
            templateName.Focus();
            return;
        }

        var template = new MessageTemplatesData.Template(currentTemplateId ?? 0, templateName.Text,
            Convert.ToString(templateChannel.SelectedValue) ?? "multichannel", subject.Text,
            body.Text, placeholderNotes.Text, notes.Text, templateActive.Checked, null);
        await RunAsync(async () =>
        {
            currentTemplateId = await MessageTemplatesData.SaveAsync(template);
            if (IsDisposed) return;
            await ReloadAsync();
            if (!IsDisposed) status.Text = template.Id == 0 ? "Message template created." : "Message template updated.";
        });
    }

    private async void DeleteClick(object? sender, EventArgs e)
    {
        if (currentTemplateId is not long id ||
            MessageBox.Show(this, "Delete this message template?", Text, MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await RunAsync(async () =>
        {
            await MessageTemplatesData.DeleteAsync(id);
            if (IsDisposed) return;
            currentTemplateId = null;
            await ReloadAsync();
            if (!IsDisposed) status.Text = "Message template deleted.";
        });
    }

    private async Task RunAsync(Func<Task> work)
    {
        if (busy) return;
        busy = true;
        workspace.Enabled = false;
        try
        {
            await work();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) ||
                                      error is InvalidOperationException { Message: "Message template not found." })
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                workspace.Enabled = true;
                deleteTemplate.Enabled = currentTemplateId.HasValue;
            }
        }
    }
}
