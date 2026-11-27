using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FeeAccounts : RadForm
{
    private readonly FeeService service;
    private bool saving;

    internal FeeAccounts(FeeService service)
    {
        InitializeComponent();
        this.service = service;
    }

    private async void CreateClick(object? sender, EventArgs e)
    {
        if (saving)
            return;
        saving = true;
        save.Enabled = cancel.Enabled = username.Enabled = password.Enabled = false;
        try
        {
            await service.CreateCashierAsync(username.Text, password.Text);
            status.Text = $"Cashier {username.Text.Trim()} created.";
            username.Clear();
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            status.Text = error.Message;
        }
        finally
        {
            password.Clear();
            saving = false;
            save.Enabled = cancel.Enabled = username.Enabled = password.Enabled = true;
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        e.Cancel = saving;
        base.OnFormClosing(e);
    }
}
