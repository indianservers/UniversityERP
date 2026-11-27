using System.Net.Http;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed class ExamPublicationDialog : RadForm
{
    private readonly ExamPublicationSession.Offering offering;
    private readonly RadTextBox address = new() { AccessibleName = "School ERP API address", MaxLength = 2048 };
    private readonly RadTextBox school = new() { AccessibleName = "School code", MaxLength = 80 };
    private readonly RadTextBox username = new() { AccessibleName = "Administrator username", MaxLength = 120 };
    private readonly TextBox password = new() { AccessibleName = "Password", UseSystemPasswordChar = true, MaxLength = 1024 };
    private readonly RadButton signIn = new() { Text = "Sign in" };
    private readonly RadButton import = new() { Text = "Import signed results", Width = 155 };
    private readonly RadButton release = new() { Text = "Create public release", Width = 155 };
    private readonly RadButton zip = new() { Text = "Save public ZIP", Width = 130 };
    private readonly RadButton codes = new() { Text = "Save private access codes", Width = 175 };
    private readonly RadLabel status = new() { Dock = DockStyle.Fill, AutoSize = false, Text = "Sign in to the school ERP to verify the selected offering." };
    private ExamPublicationSession? session;
    private bool canRelease;
    private bool busy;
    private int sequence;

    internal bool ResultsChanged { get; private set; }

    internal ExamPublicationDialog(ExamPublicationSession.Offering offering)
    {
        this.offering = offering;
        Text = offering.Authority == "autonomous" ? "Import signed COE results" : "Create signed public release";
        ClientSize = new Size(820, 320);
        MinimumSize = new Size(700, 310);
        StartPosition = FormStartPosition.CenterParent;
        address.NullText = "https://school.example.com/";
        try { address.Text = HostedExamWorkspace.SavedAddress(); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(14) };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 177));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        var title = new RadLabel { Text = $"{offering.Code} · {offering.Name} · {offering.Year} · Offering {offering.Id}",
            Dock = DockStyle.Fill, AutoSize = false };
        layout.RowCount = 7;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 35));
        layout.Controls.Add(title, 0, 0);
        layout.SetColumnSpan(title, 2);
        Add("School ERP API address", address, 1);
        Add("School code", school, 2);
        Add("Administrator username", username, 3);
        Add("Password", password, 4);
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 51));
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, WrapContents = false, Padding = new Padding(0, 7, 0, 0) };
        actions.Controls.AddRange(offering.Authority == "autonomous" ? [signIn, import] : [signIn, release, zip, codes]);
        layout.Controls.Add(actions, 0, 5);
        layout.SetColumnSpan(actions, 2);
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.Controls.Add(status, 0, 6);
        layout.SetColumnSpan(status, 2);
        Controls.Add(layout);

        signIn.Click += async (_, _) => await RunAsync(SignInAsync);
        import.Click += async (_, _) => await ChooseImportAsync();
        release.Click += async (_, _) => await CreateReleaseAsync();
        zip.Click += async (_, _) => await SaveAsync(false);
        codes.Click += async (_, _) => await SaveAsync(true);
        UpdateActions();

        void Add(string label, Control input, int row)
        {
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 31));
            layout.Controls.Add(new RadLabel { Text = label, Dock = DockStyle.Fill, AutoSize = false }, 0, row);
            input.Dock = DockStyle.Fill;
            layout.Controls.Add(input, 1, row);
        }
    }

    private async Task SignInAsync()
    {
        if (string.IsNullOrWhiteSpace(school.Text) || string.IsNullOrWhiteSpace(username.Text) || password.TextLength == 0)
            throw new InvalidOperationException("Enter the school code, administrator username and password.");
        string secret = password.Text;
        password.Clear();
        var connected = new ExamPublicationSession(address.Text);
        try
        {
            canRelease = await connected.ConnectAsync(school.Text, username.Text, secret, offering);
            session = connected;
            status.Text = offering.Authority == "autonomous" ? "Offering verified. Choose the original signed COE results file."
                : canRelease ? "Offering verified. You can create a signed public release."
                : "Offering verified. Publish at least one result before creating a public release.";
        }
        catch
        {
            await DisposeSessionAsync(connected);
            throw;
        }
    }

    private async Task ChooseImportAsync()
    {
        using var picker = new OpenFileDialog { Title = "Select signed COE results", Filter = "Signed COE results (*.json)|*.json", CheckFileExists = true };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await RunAsync(async () =>
        {
            var result = await session!.ImportAsync(picker.FileName);
            ResultsChanged |= result.Imported > 0;
            status.Text = result.Imported > 0
                ? $"Imported {result.Imported} published results from signed release {result.Sequence}."
                : $"Signed release {result.Sequence} is already imported.";
        });
    }

    private async Task CreateReleaseAsync()
    {
        if (MessageBox.Show(this, $"Create a signed public release for {offering.Code} · {offering.Name}?",
            Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await RunAsync(async () =>
        {
            try { sequence = await session!.ReleaseAsync(); }
            catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
            {
                canRelease = false;
                throw new InvalidOperationException("The release outcome could not be confirmed. Verify the offering in the ERP before creating another release.", error);
            }
            status.Text = $"Created signed release {sequence}. Save the ZIP and private access codes separately.";
        });
    }

    private async Task SaveAsync(bool privateCodes)
    {
        string name = privateCodes ? $"private-access-codes-{offering.Id}-{sequence}.csv" : $"results-{offering.Id}-{sequence}.zip";
        using var picker = new SaveFileDialog { Title = privateCodes ? "Save private access codes" : "Save public release",
            FileName = name, Filter = privateCodes ? "CSV (*.csv)|*.csv" : "ZIP archive (*.zip)|*.zip", AddExtension = true };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await RunAsync(async () =>
        {
            await session!.SaveReleaseAsync(sequence, privateCodes, picker.FileName);
            status.Text = privateCodes ? "Private access-code file saved." : "Public release ZIP saved.";
        });
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        status.Text = "Connecting to the ERP…";
        UpdateActions();
        try { await action(); }
        catch (Exception error) when (error is InvalidOperationException or IOException or UnauthorizedAccessException or
            HttpRequestException or TaskCanceledException or FormatException)
        {
            status.Text = error is TaskCanceledException ? "The ERP did not respond in time. Try again." : error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) UpdateActions();
        }
    }

    private void UpdateActions()
    {
        address.Enabled = school.Enabled = username.Enabled = password.Enabled = signIn.Enabled = !busy && session == null;
        import.Enabled = !busy && session != null;
        release.Enabled = !busy && session != null && canRelease && sequence == 0;
        zip.Enabled = codes.Enabled = !busy && sequence > 0;
    }

    protected override async void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.Cancel) return;
        if (busy) { e.Cancel = true; return; }
        if (session == null) return;
        e.Cancel = true;
        var active = session;
        session = null;
        busy = true;
        UpdateActions();
        await DisposeSessionAsync(active);
        busy = false;
        Close();
    }

    private static async Task DisposeSessionAsync(ExamPublicationSession connection)
    {
        using (connection)
        {
            try { await connection.SignOutAsync(); }
            catch (Exception error) when (error is HttpRequestException or TaskCanceledException) { }
        }
    }
}
