using System.Net;
using System.Net.Http;
using System.Text;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MasteringMarksData;

namespace Institute_Management_Software;

internal sealed class MarksReviewSession : IDisposable
{
    private readonly HttpClient client;
    private readonly SheetKey key;
    private readonly JavaScriptSerializer json = new() { MaxJsonLength = 16 * 1024 * 1024 };

    internal sealed record Review(string Status, long Revision);

    internal MarksReviewSession(string address, SheetKey key)
    {
        this.key = key;
        Uri root = HostedExamWorkspace.WorkspaceUri(address, ".");
        Uri api = root.AbsolutePath.TrimEnd('/').EndsWith("/api", StringComparison.OrdinalIgnoreCase) ? root : new Uri(root, "api/");
        client = new HttpClient(new HttpClientHandler { CookieContainer = new CookieContainer(), AllowAutoRedirect = false })
        {
            BaseAddress = api, Timeout = TimeSpan.FromSeconds(30)
        };
    }

    internal async Task SignInAsync(string school, string username, string password)
    {
        var response = await SendAsync("auth/login", new { username, password, school_code = school }).ConfigureAwait(false);
        if (!response.TryGetValue("role", out object? role) || !string.Equals(role as string, "admin", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Only an ERP administrator can review or lock marks.");
    }

    internal async Task<Review> LoadAsync()
    {
        string E(string value) => Uri.EscapeDataString(value);
        var response = await SendAsync($"marks/list?course={E(key.Course)}&section={E(key.Section)}&exam={E(key.Exam)}&academic_year={E(key.Year)}").ConfigureAwait(false);
        if (!response.TryGetValue("can_approve", out object? allowed) || allowed is not true)
            throw new InvalidOperationException("Only an ERP administrator can review or lock marks.");
        return Parse(response);
    }

    internal async Task<Review> TransitionAsync(string action, long revision) => Parse(await SendAsync("marks/workflow", new
    {
        course = key.Course, section = key.Section, exam = key.Exam, academic_year = key.Year, action, revision
    }).ConfigureAwait(false));

    internal async Task SignOutAsync() => await SendAsync("auth/logout", new { }).ConfigureAwait(false);

    private async Task<Dictionary<string, object?>> SendAsync(string path, object? payload = null)
    {
        using var message = new HttpRequestMessage(payload == null ? HttpMethod.Get : HttpMethod.Post, path);
        if (payload != null) message.Content = new StringContent(json.Serialize(payload), Encoding.UTF8, "application/json");
        using var result = await client.SendAsync(message).ConfigureAwait(false);
        string content = await result.Content.ReadAsStringAsync().ConfigureAwait(false);
        Dictionary<string, object?>? data = null;
        if (result.Content.Headers.ContentType?.MediaType?.Equals("application/json", StringComparison.OrdinalIgnoreCase) == true)
        {
            try { data = json.Deserialize<Dictionary<string, object?>>(content); }
            catch (Exception error) when (error is ArgumentException or InvalidOperationException) { }
        }
        if (!result.IsSuccessStatusCode)
            throw new InvalidOperationException(data != null && data.TryGetValue("detail", out object? detail) && detail is string errorMessage
                ? errorMessage : $"The ERP rejected the request ({(int)result.StatusCode}).");
        return data ?? throw new InvalidOperationException("The address did not return an ERP API response. Check the address and try again.");
    }

    private static Review Parse(Dictionary<string, object?> data)
    {
        if (data.TryGetValue("workflow", out object? raw) && raw is Dictionary<string, object?> state &&
            state.TryGetValue("status", out object? status) && status is string value &&
            state.TryGetValue("revision", out object? revision) && (revision is int or long) &&
            value is "draft" or "submitted" or "approved" or "locked")
            return new Review(value, Convert.ToInt64(revision));
        throw new InvalidOperationException("The ERP did not return a valid marks review state.");
    }

    public void Dispose() => client.Dispose();
}

internal sealed class MarksAdministratorReview : RadForm
{
    private readonly SheetKey key;
    private readonly RadTextBox address = new() { Dock = DockStyle.Fill };
    private readonly RadTextBox school = new() { Dock = DockStyle.Fill };
    private readonly RadTextBox username = new() { Dock = DockStyle.Fill };
    private readonly RadTextBox password = new() { Dock = DockStyle.Fill, UseSystemPasswordChar = true };
    private readonly RadButton signIn = new() { Text = "Sign in" };
    private readonly RadButton reload = new() { Text = "Reload status", Width = 120 };
    private readonly RadButton close = new() { Text = "Close", DialogResult = DialogResult.Cancel };
    private readonly RadLabel feedback = new() { Dock = DockStyle.Fill, AutoSize = false };
    private readonly FlowLayoutPanel actions = new() { Dock = DockStyle.Fill };
    private MarksReviewSession? session;
    private MarksReviewSession.Review? review;
    private bool busy;

    internal bool Changed { get; private set; }

    internal MarksAdministratorReview(SheetKey key)
    {
        this.key = key;
        Text = "Administrator marks review";
        ClientSize = new Size(660, 355);
        StartPosition = FormStartPosition.CenterParent;
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(15), ColumnCount = 2, RowCount = 8 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 140));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        var scope = new RadLabel { Dock = DockStyle.Fill, AutoSize = false, Text = $"{key.Course} · {key.Section} · {key.Exam} · {key.Year}" };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
        layout.Controls.Add(scope, 0, 0);
        layout.SetColumnSpan(scope, 2);
        foreach (var (label, input, row) in new[] { ("School ERP API address", address, 1), ("School code", school, 2),
            ("Username", username, 3), ("Password", password, 4) })
        {
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 31));
            layout.Controls.Add(new RadLabel { Text = label, Dock = DockStyle.Fill }, 0, row);
            input.AccessibleName = label;
            layout.Controls.Add(input, 1, row);
        }
        address.NullText = "https://school.example.com/";
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill };
        buttons.Controls.AddRange([signIn, reload, close]);
        layout.Controls.Add(buttons, 0, 5);
        layout.SetColumnSpan(buttons, 2);
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 44));
        layout.Controls.Add(actions, 0, 6);
        layout.SetColumnSpan(actions, 2);
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.Controls.Add(feedback, 0, 7);
        layout.SetColumnSpan(feedback, 2);
        Controls.Add(layout);
        CancelButton = close;
        signIn.Click += async (_, _) => await RunAsync(LoginAsync);
        reload.Click += async (_, _) => await RunAsync(RefreshAsync);
        FormClosing += (_, e) => { if (busy) e.Cancel = true; };
        FormClosed += (_, _) => { if (session is { } current) _ = ReleaseAsync(current); };
        feedback.Text = "Sign in to your school ERP to load the current review status.";
        UpdateActions();
    }

    private async Task LoginAsync()
    {
        if (username.Text.Trim().Length == 0 || password.TextLength == 0)
            throw new InvalidOperationException("Enter your ERP username and password.");
        var next = new MarksReviewSession(address.Text, key);
        try
        {
            await next.SignInAsync(school.Text.Trim().ToUpperInvariant(), username.Text.Trim(), password.Text);
            review = await next.LoadAsync();
            session = next;
            ShowState();
        }
        catch
        {
            await ReleaseAsync(next);
            throw;
        }
        finally { password.Clear(); }
    }

    private async Task RefreshAsync()
    {
        review = null;
        review = await session!.LoadAsync();
        ShowState();
    }

    private void ShowState() => feedback.Text = $"ERP status: {review!.Status} · revision {review.Revision}";

    private async Task ChangeAsync(string action)
    {
        if (session == null || review == null) return;
        long revision = review.Revision;
        review = null;
        review = await session.TransitionAsync(action, revision);
        Changed = true;
        ShowState();
    }

    private async Task RunAsync(Func<Task> operation)
    {
        if (busy) return;
        busy = true;
        UpdateActions();
        try { await operation(); }
        catch (Exception error) when (error is HttpRequestException or InvalidOperationException or ArgumentException or TaskCanceledException)
        {
            feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) UpdateActions();
        }
    }

    private void UpdateActions()
    {
        signIn.Enabled = address.Enabled = school.Enabled = username.Enabled = password.Enabled = !busy && session == null;
        reload.Enabled = !busy && session != null;
        close.Enabled = !busy;
        foreach (Control button in actions.Controls.Cast<Control>().ToArray()) button.Dispose();
        if (busy) return;
        (string Action, string Label)[] choices = review?.Status switch
        {
            "submitted" => [("approve", "Approve marks"), ("return", "Return to draft")],
            "approved" => [("lock", "Lock marksheet"), ("revise", "Return to draft")],
            "locked" => [("reopen", "Reopen as draft")],
            _ => []
        };
        foreach (var (action, label) in choices)
        {
            var button = new RadButton { Text = label, Width = 140 };
            button.Click += async (_, _) => await RunAsync(() => ChangeAsync(action));
            actions.Controls.Add(button);
        }
    }

    private static async Task ReleaseAsync(MarksReviewSession session)
    {
        try { await session.SignOutAsync().ConfigureAwait(false); }
        catch (Exception error) when (error is HttpRequestException or InvalidOperationException or TaskCanceledException) { }
        finally { session.Dispose(); }
    }
}
