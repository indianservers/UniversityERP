using System.ComponentModel;
using System.Diagnostics;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public abstract class HostedExamWorkspace : RadForm
{
    private static readonly string SettingsPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Institute Management Software", "exam-workspace-url.txt");

    private readonly string page;
    private readonly RadTextBox address = new() { Dock = DockStyle.Fill, AccessibleName = "School ERP web address", MaxLength = 2048 };
    private readonly RadButton open = new() { Text = "Open in browser", Width = 155, Height = 34 };
    private readonly RadLabel feedback = new() { AutoSize = false, Dock = DockStyle.Fill };

    protected HostedExamWorkspace(string title, string page, string description)
    {
        this.page = page;
        Text = title;
        ClientSize = new Size(760, 355);
        MinimumSize = new Size(550, 315);

        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(24), ColumnCount = 1, RowCount = 6 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 44));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 52));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 23));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        var heading = new RadLabel { Text = title, Dock = DockStyle.Fill, Font = new Font(Font, FontStyle.Bold) };
        var details = new Label { Dock = DockStyle.Fill, Text = description };
        var label = new RadLabel { Text = "School ERP web address", Dock = DockStyle.Fill };
        address.NullText = "https://school.example.com/";
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(0, 8, 0, 0) };
        actions.Controls.Add(open);
        layout.Controls.Add(heading, 0, 0);
        layout.Controls.Add(details, 0, 1);
        layout.Controls.Add(label, 0, 2);
        layout.Controls.Add(address, 0, 3);
        layout.Controls.Add(actions, 0, 4);
        layout.Controls.Add(feedback, 0, 5);
        Controls.Add(layout);
        AcceptButton = open;
        Shown += (_, _) => LoadAddress();
        open.Click += (_, _) => OpenWorkspace();
    }

    private void LoadAddress()
    {
        try
        {
            address.Text = SavedAddress();
            if (address.TextLength == 0) feedback.Text = "Enter the address you normally use to sign in to your school ERP.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            feedback.Text = "Enter the school ERP web address to continue.";
        }
    }

    internal static string SavedAddress() => File.Exists(SettingsPath) ? File.ReadAllText(SettingsPath).Trim() : "";

    internal static Uri WorkspaceUri(string baseAddress, string page)
    {
        if (!Uri.TryCreate(baseAddress.Trim(), UriKind.Absolute, out Uri? root) ||
            (root.Scheme != Uri.UriSchemeHttps && (root.Scheme != Uri.UriSchemeHttp || !root.IsLoopback)) ||
            root.UserInfo.Length != 0 || root.Query.Length != 0 || root.Fragment.Length != 0)
            throw new InvalidOperationException("Enter the school's HTTPS ERP address without a sign-in link or query string.");

        string path = root.AbsolutePath.TrimEnd('/');
        if (path.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
            path = path.Substring(0, path.LastIndexOf('/'));
        var address = new UriBuilder(root) { Path = path + "/" };
        return new Uri(address.Uri, page);
    }

    private void OpenWorkspace()
    {
        try
        {
            Uri target = WorkspaceUri(address.Text, page);
            Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true });
            address.Text = new Uri(target, ".").AbsoluteUri;
            feedback.Text = "Opened the school ERP in your browser.";
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(SettingsPath)!);
                File.WriteAllText(SettingsPath, address.Text);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                feedback.Text = "Opened in your browser. Windows could not remember the ERP address.";
            }
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception or UriFormatException)
        {
            feedback.Text = error.Message;
        }
    }
}
