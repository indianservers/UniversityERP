using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class CollegeResultTransitionDialog : RadForm
{
    private readonly long version;
    private readonly string action = "";
    private bool saving;

    public CollegeResultTransitionDialog() => InitializeComponent();

    internal CollegeResultTransitionDialog(long version, string action, string title, string context) : this()
    {
        this.version = version;
        this.action = action;
        Text = $"{title} result";
        contextLabel.Text = context;
        submit.Text = title;
    }

    private async void SubmitClick(object? sender, EventArgs e)
    {
        if (saving) return;
        saving = true;
        submit.Enabled = cancel.Enabled = reason.Enabled = false;
        message.Text = "";
        try
        {
            await CollegeResultPublication.TransitionAsync(version, action, reason.Text);
            saving = false;
            DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            message.Text = error.Message;
        }
        finally
        {
            saving = false;
            submit.Enabled = cancel.Enabled = reason.Enabled = true;
        }
    }

    private void DialogClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving) e.Cancel = true;
    }
}
