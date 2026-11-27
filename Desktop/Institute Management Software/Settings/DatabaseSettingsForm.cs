using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

public partial class DatabaseSettingsForm : Form
{
    private readonly TextBox host = new();
    private readonly TextBox port = new();
    private readonly TextBox database = new();
    private readonly TextBox username = new();
    private readonly TextBox password = new() { UseSystemPasswordChar = true };
    private readonly Label status = new() { AutoSize = true, MaximumSize = new Size(375, 0) };
    private readonly Button test = new() { Text = "Test Connection", AutoSize = true };
    private readonly Button save = new() { Text = "Save", AutoSize = true };

    public DatabaseSettingsForm()
    {
        InitializeComponent();
        Text = "Database Settings";
        ClientSize = new Size(560, 320);
        MinimumSize = Size;
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(24), ColumnCount = 2, AutoScroll = true };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        AddField(layout, "Host", host);
        AddField(layout, "Port", port);
        AddField(layout, "Database name", database);
        AddField(layout, "Username", username);
        AddField(layout, "Password", password);

        var actions = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        actions.Controls.AddRange([test, save]);
        layout.Controls.Add(actions, 1, 5);
        layout.Controls.Add(status, 1, 6);
        Controls.Add(layout);
        AcceptButton = test;
        test.Click += async (_, _) => await CheckConnectionAsync();
        save.Click += async (_, _) => await CheckConnectionAsync(persist: true);
    }

    private static void AddField(TableLayoutPanel layout, string caption, TextBox field)
    {
        int row = layout.RowCount++;
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(new Label { Text = caption, AutoSize = true, Anchor = AnchorStyles.Left }, 0, row);
        field.Dock = DockStyle.Top;
        field.AccessibleName = caption;
        layout.Controls.Add(field, 1, row);
    }

    private void DatabaseSettingsForm_Load(object? sender, EventArgs e)
    {
        try
        {
            var settings = DatabaseSettings.Load();
            host.Text = settings.Host;
            port.Text = settings.Port.ToString();
            database.Text = settings.Database;
            username.Text = settings.Username;
            password.Text = settings.Password;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or FormatException)
        {
            status.Text = $"Could not read database settings. {error.Message}";
        }
    }

    private async Task CheckConnectionAsync(bool persist = false)
    {
        if (!uint.TryParse(port.Text, out uint portNumber) || portNumber is 0 or > 65535
            || string.IsNullOrWhiteSpace(host.Text) || string.IsNullOrWhiteSpace(database.Text)
            || string.IsNullOrWhiteSpace(username.Text))
        {
            status.Text = "Enter a host, database, username, and port between 1 and 65535.";
            return;
        }

        var settings = new DatabaseSettings(host.Text.Trim(), portNumber, database.Text.Trim(),
            username.Text.Trim(), password.Text);
        test.Enabled = save.Enabled = false;
        status.Text = "Connecting…";
        try
        {
            using var connection = settings.CreateConnection();
            await connection.OpenAsync();
            if (persist)
            {
                settings.Save();
            }

            status.Text = persist ? "Connection verified and settings saved." : "Connection successful.";
        }
        catch (MySqlException error)
        {
            status.Text = $"Connection failed. {error.Message}";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            status.Text = $"Could not save database settings. {error.Message}";
        }
        finally
        {
            test.Enabled = save.Enabled = true;
        }
    }
}
