using Telerik.WinControls.UI;
using static Institute_Management_Software.MegaCommunicationData;
using Scope = Institute_Management_Software.StudentPerformanceInterventionData.Scope;

namespace Institute_Management_Software;

public sealed partial class StudentPerformanceParentMessage : RadForm
{
    private Scope? scope;
    private PerformanceParent? recipient;
    private string exam = "";
    private string student = "";
    private bool saving;

    public StudentPerformanceParentMessage() => InitializeComponent();

    internal StudentPerformanceParentMessage(Scope scope, string student, string exam, PerformanceParent recipient, string message) : this()
    {
        this.scope = scope;
        this.student = student;
        this.exam = exam;
        this.recipient = recipient;
        identity.Text = $"{student} · {scope.Year}";
        contact.Items.Add(new RadListDataItem(recipient.Name));
        contact.SelectedIndex = 0;
        content.Text = message;
        channel.SelectedIndex = 0;
    }

    private string ChannelCode => Convert.ToString(channel.SelectedItem?.Value) ?? "";

    private void ReviewChanged(object? sender, EventArgs e)
    {
        confirmed.Checked = false;
        var address = recipient?.Address(ChannelCode) ?? "";
        addressValue.Text = address.Length == 0 ? "No registered address for this channel." : address;
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saving || scope == null || recipient == null) return;
        if (!confirmed.Checked)
        {
            status.Text = "Confirm the recipient, channel, and message before saving.";
            return;
        }
        saving = true;
        save.Enabled = cancel.Enabled = fields.Enabled = false;
        status.Text = "Saving parent message draft…";
        try
        {
            await SavePerformanceDraftAsync(scope, exam, student, recipient, ChannelCode, content.Text);
            saving = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) save.Enabled = cancel.Enabled = fields.Enabled = true;
        }
    }

    private void ParentMessageClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving) e.Cancel = true;
    }
}
