using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FeeSignIn : RadForm
{
    private static string lastUsername = "";
    private DatabaseSettings? settings;
    private bool connecting;
    private bool setup;

    internal FeeSignIn()
    {
        InitializeComponent();
        username.Text = lastUsername;
    }

    internal FeeService? Session { get; private set; }
    internal string Username => Session?.Username ?? username.Text.Trim();

    private async void SignInShown(object? sender, EventArgs e)
    {
        connecting = true;
        connect.Enabled = false;
        try
        {
            settings = DatabaseSettings.Load();
            databaseLabel.Text = $"MySQL database: {settings.Database} on {settings.Host}:{settings.Port}";
            setup = await FeeService.NeedsSetupAsync(settings);
            if (setup)
            {
                Text = "Create First Fee Administrator";
                connect.Text = "Create & Sign in";
                status.Text = "Choose an administrator username and a password of at least 12 characters.";
            }
            connect.Enabled = true;
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            status.Text = error.Message;
        }
        finally
        {
            connecting = false;
        }
    }

    private async void ConnectClick(object? sender, EventArgs e)
    {
        if (connecting || settings == null)
            return;
        if (Username.Length is 0 or > 50 || password.Text.Length == 0)
        {
            status.Text = "Enter a username of up to 50 characters and a password.";
            return;
        }

        if (setup && MessageBox.Show(this, $"Create {Username} as the first fee administrator for {settings.Database}?",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;

        connecting = true;
        connect.Enabled = cancel.Enabled = username.Enabled = password.Enabled = false;
        status.Text = "Signing in to MySQL…";
        try
        {
            Session = await FeeService.SignInAsync(settings, Username, password.Text, setup);
            lastUsername = Session.Username;
            connecting = false;
            DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            status.Text = error.Message;
        }
        finally
        {
            connecting = false;
            password.Clear();
            connect.Enabled = cancel.Enabled = username.Enabled = password.Enabled = true;
        }
    }

    private void SignInClosing(object? sender, FormClosingEventArgs e) => e.Cancel = connecting;
}
