using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsFollowupEditor : RadForm
{
    private readonly Func<DateTime, string, string, string, string, DateTime?, Task>? saveFollowup;
    private bool saving;

    public AdmissionsFollowupEditor() => InitializeComponent();

    internal AdmissionsFollowupEditor(string leadCode, Func<DateTime, string, string, string, string, DateTime?, Task> save)
        : this()
    {
        saveFollowup = save;
        heading.Text = $"New follow-up · {leadCode}";
        date.Value = DateTime.Today;
        AddOptions(mode, Named("Call", "WhatsApp", "SMS", "Visit", "Email", "Meeting"));
        AddOptions(outcome, [("", "Select outcome"), .. Named("Interested", "No Response", "Visit Fixed", "Not Interested", "Call Back")]);
        AddOptions(nextStage, [("", "No stage change"), ("new", "New"), ("contacted", "Contacted"),
            ("visit_scheduled", "Visit Scheduled"), ("visit_done", "Visit Done"),
            ("application_started", "Application Started"), ("closing", "Closing")]);
        AddOptions(template, [("", "Use template"),
            ("Shared admission details and requested parent to visit campus.", "Admission details shared"),
            ("Parent did not answer. Schedule another call.", "No response call back"),
            ("Campus visit fixed. Confirm documents and timing.", "Visit fixed confirmation"),
            ("Sent fee structure, brochure, and class details.", "Brochure shared"),
            ("Parent is comparing schools. Follow up with scholarship or transport details.", "Decision support")]);
    }

    internal void LoadEntry(DateTime? interaction, string channel, string result, string note, string stage, DateTime? next)
    {
        heading.Text = heading.Text.Replace("New follow-up", "Edit follow-up");
        if (interaction.HasValue) date.Value = interaction.Value;
        date.Checked = interaction.HasValue;
        if (channel.Length != 0) mode.SelectedValue = channel;
        outcome.SelectedValue = result;
        remarks.Text = note;
        nextStage.SelectedValue = stage;
        if (next.HasValue) nextDate.Value = next.Value;
        nextDate.Checked = next.HasValue;
    }

    private static (string Value, string Caption)[] Named(params string[] values) =>
        values.Select(value => (value, value)).ToArray();

    private static void AddOptions(RadDropDownList list, (string Value, string Caption)[] choices)
    {
        foreach (var (value, caption) in choices) list.Items.Add(new RadListDataItem(caption, value));
        list.SelectedIndex = 0;
    }

    private static string Selected(RadDropDownList list) => Convert.ToString(list.SelectedValue) ?? "";

    private void TemplateChanged(object? sender, EventArgs e)
    {
        string selected = Selected(template);
        if (selected.Length > 0 && string.IsNullOrWhiteSpace(remarks.Text)) remarks.Text = selected;
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saving || saveFollowup == null) return;
        string result = Selected(outcome);
        DateTime interaction = date.Value.Date;
        DateTime? next = nextDate.Checked ? nextDate.Value.Date : null;
        if (!date.Checked || result.Length == 0)
        {
            message.Text = "Follow-up date and outcome are required.";
            return;
        }
        if (next < interaction)
        {
            message.Text = "Next follow-up cannot be before the interaction date.";
            return;
        }
        if (!next.HasValue && result != "Not Interested")
        {
            message.Text = "Next follow-up date is required for this outcome.";
            return;
        }

        saving = true;
        save.Enabled = cancel.Enabled = false;
        message.Text = "";
        try
        {
            await saveFollowup(interaction, Selected(mode), result, remarks.Text.Trim(), Selected(nextStage), next);
            saving = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) message.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) save.Enabled = cancel.Enabled = true;
        }
    }

    private void EditorClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving) e.Cancel = true;
    }
}
