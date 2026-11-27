using System.Data;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SchoolEventTasks : RadForm
{
    private readonly int eventId;
    private int taskId;
    private bool busy;
    internal bool Changed { get; private set; }

    public SchoolEventTasks() => InitializeComponent();

    internal SchoolEventTasks(int id, string caption) : this()
    {
        eventId = id;
        heading.Text = $"Tasks · {caption}";
    }

    private async void TasksShown(object? sender, EventArgs e)
    {
        status.Items.Add(new RadListDataItem("Pending", "pending"));
        status.Items.Add(new RadListDataItem("In Progress", "in_progress"));
        status.Items.Add(new RadListDataItem("Done", "done"));
        status.Items.Add(new RadListDataItem("Blocked", "blocked"));
        ResetDraft();
        if (eventId == 0) return;
        try { await ReloadAsync(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
    }

    private async Task ReloadAsync()
    {
        var source = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
            SELECT id AS ID,task_title AS Task,owner_name AS Owner,due_date AS Due,status AS Status,notes AS Notes
            FROM school_event_tasks WHERE event_id=@event ORDER BY due_date IS NULL,due_date,id DESC
            """, ("event", eventId)));
        if (IsDisposed) { source.Dispose(); return; }
        var previous = grid.DataSource as DataTable;
        grid.DataSource = source;
        previous?.Dispose();
        grid.Columns["ID"].IsVisible = false;
    }

    private void ResetClicked(object? sender, EventArgs e)
    {
        if (busy) return;
        ResetDraft();
        feedback.Text = "";
    }

    private void ResetDraft()
    {
        taskId = 0;
        taskTitle.Clear();
        owner.Clear();
        due.Checked = false;
        status.SelectedIndex = 0;
        notes.Clear();
        mode.Text = "New task";
    }

    private void EditClicked(object? sender, EventArgs e)
    {
        if (busy || grid.CurrentRow is not GridViewDataRowInfo row || !grid.Columns.Contains("ID")) return;
        taskId = Convert.ToInt32(row.Cells["ID"].Value);
        taskTitle.Text = Convert.ToString(row.Cells["Task"].Value) ?? "";
        owner.Text = Convert.ToString(row.Cells["Owner"].Value) ?? "";
        due.Checked = row.Cells["Due"].Value is DateTime;
        if (row.Cells["Due"].Value is DateTime date) due.Value = date;
        status.SelectedIndex = 0;
        string stored = Convert.ToString(row.Cells["Status"].Value) ?? "";
        if (status.Items.Any(item => Equals(item.Value, stored))) status.SelectedValue = stored;
        notes.Text = Convert.ToString(row.Cells["Notes"].Value) ?? "";
        mode.Text = "Edit task";
        feedback.Text = "";
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (busy || eventId == 0) return;
        string title = taskTitle.Text.Trim();
        if (title.Length == 0) { feedback.Text = "Task title is required."; return; }
        if (Encoding.UTF32.GetByteCount(title) > 180 * sizeof(int))
        {
            feedback.Text = "Task title must be 180 characters or fewer.";
            return;
        }
        string sql = taskId == 0 ? """
            INSERT INTO school_event_tasks (event_id,task_title,owner_name,due_date,status,notes)
            VALUES (@event,@title,@owner,@due,@status,@notes)
            """ : """
            UPDATE school_event_tasks SET task_title=@title,owner_name=@owner,due_date=@due,status=@status,notes=@notes
            WHERE id=@id AND event_id=@event
            """;
        await WriteAsync(sql, taskId == 0 ? "Task added." : "Task updated.", [
            ("event", eventId), ("id", taskId), ("title", title), ("owner", owner.Text.Trim()),
            ("due", due.Checked ? (object)due.Value.Date : DBNull.Value), ("status", status.SelectedValue ?? "pending"),
            ("notes", notes.Text.Trim())
        ]);
    }

    private async void DeleteClicked(object? sender, EventArgs e)
    {
        if (busy || grid.CurrentRow is not GridViewDataRowInfo row || !grid.Columns.Contains("ID")) return;
        int selected = Convert.ToInt32(row.Cells["ID"].Value);
        if (MessageBox.Show(this, "Delete this task?", Text, MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await WriteAsync("DELETE FROM school_event_tasks WHERE id=@id AND event_id=@event",
            "Task deleted.", [("id", selected), ("event", eventId)]);
    }

    private async Task WriteAsync(string sql, string notice, (string Name, object Value)[] values)
    {
        busy = true;
        save.Enabled = edit.Enabled = delete.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                using var command = LocalQuery.Command(db, sql, values);
                if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                    throw new InvalidOperationException("Task not found.");
                return true;
            });
            Changed = true;
            if (IsDisposed) return;
            ResetDraft();
            feedback.Text = notice;
            await ReloadAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed) save.Enabled = edit.Enabled = delete.Enabled = true;
        }
    }

    private void TasksClosing(object? sender, FormClosingEventArgs e)
    {
        if (busy) e.Cancel = true;
    }
}
