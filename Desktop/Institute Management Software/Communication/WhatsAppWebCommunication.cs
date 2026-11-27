using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class WhatsAppWebCommunication : RadForm
{
    private WhatsAppInboxData.Conversation? active;
    private WhatsAppInboxData.Message[] messages = [];
    private bool hasMore, loading;

    public WhatsAppWebCommunication() => InitializeComponent();

    private async void InboxShown(object? sender, EventArgs e) => await RunAsync(LoadInboxAsync);
    private async void SearchClick(object? sender, EventArgs e) => await RunAsync(LoadInboxAsync);
    private async void FilterChanged(object? sender, EventArgs e) => await RunAsync(LoadInboxAsync);
    private async void RefreshClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        await LoadInboxAsync();
        if (active != null) await LoadThreadAsync();
    });

    private void SearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        searchButton.PerformClick();
    }

    private async void ConversationClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is not GridViewDataRowInfo { Tag: WhatsAppInboxData.Conversation conversation }) return;
        await RunAsync(async () =>
        {
            active = conversation;
            messages = [];
            thread.Rows.Clear();
            linkedStudents.Rows.Clear();
            hasMore = false;
            title.Text = (conversation.Name.Length > 0 ? conversation.Name : "Parent conversation") + $" · +{conversation.Phone}";
            if (conversation.Local) title.Text += " · Local sample";
            await LoadThreadAsync();
        });
    }

    private async void OlderClick(object? sender, EventArgs e) =>
        await RunAsync(() => LoadThreadAsync(messages.FirstOrDefault()));

    private void OpenStudentClick(object? sender, EventArgs e)
    {
        if (linkedStudents.CurrentRow?.Tag is WhatsAppInboxData.Student student)
            (MdiParent as MainWindow)?.OpenStudentDetails(student.Id);
    }

    private async void AttachmentClick(object? sender, EventArgs e)
    {
        if (active == null || thread.CurrentRow?.Tag is not WhatsAppInboxData.Message { Cached: true } message) return;
        await RunAsync(async () =>
        {
            var content = await WhatsAppInboxData.AttachmentAsync(active.Id, message.Id);
            if (content == null) { status.Text = "This attachment is no longer available locally."; return; }
            using var save = new SaveFileDialog { FileName = Path.GetFileName(message.Attachment), Filter = "All files|*.*" };
            if (save.ShowDialog(this) != DialogResult.OK) return;
            File.WriteAllBytes(save.FileName, content);
            status.Text = "Attachment saved.";
        });
    }

    private void ThreadSelectionChanged(object? sender, EventArgs e) =>
        attachment.Enabled = !loading && thread.CurrentRow?.Tag is WhatsAppInboxData.Message { Cached: true };

    private void InboxClosing(object? sender, FormClosingEventArgs e) => e.Cancel = loading;
    private void CloseClick(object? sender, EventArgs e) => Close();

    private async Task RunAsync(Func<Task> action)
    {
        if (loading) return;
        loading = true;
        inbox.Enabled = older.Enabled = attachment.Enabled = false;
        try { await action(); }
        catch (Exception error) when (FeeUi.IsExpectedError(error)) { status.Text = error.Message; }
        finally
        {
            loading = false;
            inbox.Enabled = true;
            older.Enabled = hasMore;
            ThreadSelectionChanged(this, EventArgs.Empty);
        }
    }

    private async Task LoadInboxAsync()
    {
        var result = await WhatsAppInboxData.LoadAsync(search.Text.Trim(), unread.IsChecked);
        conversations.Rows.Clear();
        foreach (var row in result.Conversations)
        {
            int index = conversations.Rows.Add(row.Name.Length > 0 ? row.Name : "+" + row.Phone, row.Phone, row.LastMessage, row.Unread);
            conversations.Rows[index].Tag = row;
        }
        unreadTotal.Text = $"{result.TotalUnread:N0} unread replies · newest 100 conversations";
        status.Text = result.Conversations.Length > 0 ? "" : "No matching conversations.";
    }

    private async Task LoadThreadAsync(WhatsAppInboxData.Message? before = null)
    {
        if (active == null) return;
        var page = await WhatsAppInboxData.ThreadAsync(active.Id, before);
        messages = page.Messages.Concat(messages).GroupBy(message => message.Id).Select(group => group.First())
            .OrderBy(message => message.Date).ThenBy(message => message.Id).ToArray();
        if (before != null || messages.Length <= WhatsAppInboxData.PageSize) hasMore = page.HasMore;
        thread.Rows.Clear();
        foreach (var item in messages)
        {
            int index = thread.Rows.Add(item.Date.ToString("g"), item.Direction, item.Body, item.Status, item.Attachment);
            thread.Rows[index].Tag = item;
        }
        linkedStudents.Rows.Clear();
        foreach (var student in page.Students)
        {
            int index = linkedStudents.Rows.Add(student.Name, student.Course, student.Section);
            linkedStudents.Rows[index].Tag = student;
        }
        openStudent.Enabled = page.Students.Length != 0;
        if (before == null && thread.Rows.Count != 0) thread.CurrentRow = thread.Rows[thread.Rows.Count - 1];

        long boundary = page.Messages.Where(item => item.Direction == "inbound").Select(item => item.Id).DefaultIfEmpty().Max();
        if (boundary > 0)
        {
            await WhatsAppInboxData.MarkReadAsync(active.Id, boundary);
            await LoadInboxAsync();
        }
        status.Text = messages.Length == 0 ? "No messages in this conversation." : "";
    }
}
