using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class Administration
{
    private AdministrationNotificationsData.Lists? notificationLists;
    private long? editingNotificationId;

    private async void StudentNotificationsSelected(object? sender, EventArgs e)
    {
        if (DesignMode || notificationLists != null || pages.SelectedPage != studentNotificationsPage) return;
        await RunAsync(RefreshStudentNotificationsAsync);
    }

    private async Task RefreshStudentNotificationsAsync()
    {
        var lists = await AdministrationNotificationsData.LoadAsync();
        if (IsDisposed) return;

        string? currentStudent = Convert.ToString(notificationStudent.SelectedValue);
        string? currentValue = Convert.ToString(notificationTargetValue.SelectedValue);
        notificationLists = lists;
        notificationStudent.DataSource = lists.Students;
        notificationStudent.SelectedIndex = -1;
        if (currentStudent is { Length: > 0 }) notificationStudent.SelectedValue = currentStudent;
        UpdateNotificationTarget(currentValue);
        notificationHistory.DataSource = lists.History;
        notificationEmpty.Text = lists.History.Rows.Count == 0 ? "No notifications yet." : "";
        saveStudentNotification.Enabled = true;
    }

    private void NotificationTargetChanged(object? sender, EventArgs e) => UpdateNotificationTarget(null);

    private void UpdateNotificationTarget(string? selected)
    {
        string? type = Convert.ToString(notificationTargetType.SelectedValue);
        notificationStudent.Visible = type == "student";
        notificationTargetValue.Visible = type != "student";
        notificationTargetValue.Items.Clear();
        notificationTargetValue.NullText = type == "all" ? "All students selected" : "Select target value";
        notificationTargetValue.Enabled = type is "class" or "section" or "category";
        if (notificationLists == null) return;

        if (type == "category")
        {
            foreach (DataRow row in notificationLists.Categories.Rows)
                AddNotificationChoice(LocalQuery.Text(row, "category_name"));
        }
        else if (type == "class")
        {
            foreach (string course in notificationLists.Classes.Rows.Cast<DataRow>()
                         .Select(row => LocalQuery.Text(row, "Course")).Distinct())
                AddNotificationChoice(course);
        }
        else if (type == "section")
        {
            foreach (DataRow row in notificationLists.Classes.Rows)
            {
                string course = LocalQuery.Text(row, "Course");
                string section = LocalQuery.Text(row, "Section");
                if (course.Length > 0 && section.Length > 0)
                    notificationTargetValue.Items.Add(new RadListDataItem($"{course} - {section}", $"{course}|{section}"));
            }
        }

        notificationTargetValue.SelectedIndex = -1;
        if (selected is { Length: > 0 }) notificationTargetValue.SelectedValue = selected;
    }

    private void AddNotificationChoice(string value)
    {
        if (value.Length > 0) notificationTargetValue.Items.Add(new RadListDataItem(value, value));
    }

    private async void RefreshStudentNotificationsClick(object? sender, EventArgs e) =>
        await RunAsync(RefreshStudentNotificationsAsync);

    private async void SaveStudentNotificationClick(object? sender, EventArgs e)
    {
        string message = notificationMessage.Text.Trim();
        string type = Convert.ToString(notificationTargetType.SelectedValue) ?? "";
        string? target = type switch
        {
            "all" => null,
            "student" => Convert.ToString(notificationStudent.SelectedValue),
            _ => Convert.ToString(notificationTargetValue.SelectedValue)
        };
        if (message.Length == 0 || type.Length == 0 || (type != "all" && string.IsNullOrWhiteSpace(target)))
        {
            feedback.Text = "Enter a message and choose a target.";
            return;
        }

        long? id = editingNotificationId;
        await RunAsync(async () =>
        {
            int count = await AdministrationNotificationsData.SaveAsync(id, message, type, target);
            if (IsDisposed) return;
            ClearStudentNotificationClick(this, EventArgs.Empty);
            await RefreshStudentNotificationsAsync();
            if (!IsDisposed) feedback.Text = $"Notification saved locally for {count} student(s).";
        });
    }

    private void ClearStudentNotificationClick(object? sender, EventArgs e)
    {
        editingNotificationId = null;
        notificationMessage.Clear();
        notificationTargetType.SelectedIndex = -1;
        notificationStudent.SelectedIndex = -1;
        notificationFormTitle.Text = "Create New Notification";
        saveStudentNotification.Text = "Save Local Notification";
    }

    private async void StudentNotificationCommandClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView record) return;

        long id = Convert.ToInt64(record["id"]);
        if (e.Column.Name == "Edit")
        {
            editingNotificationId = id;
            notificationFormTitle.Text = "Edit Notification";
            saveStudentNotification.Text = "Update Notification";
            notificationMessage.Text = LocalQuery.Text(record.Row, "message");
            string type = LocalQuery.Text(record.Row, "target_type");
            string target = LocalQuery.Text(record.Row, "target_value");
            notificationTargetType.SelectedValue = type;
            UpdateNotificationTarget(target);
            if (type == "student") notificationStudent.SelectedValue = target;
            notificationMessage.Focus();
        }
        else if (e.Column.Name == "Delete" && MessageBox.Show(this,
                     "Are you sure you want to delete this notification?", Text, MessageBoxButtons.YesNo,
                     MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
        {
            await RunAsync(async () =>
            {
                await AdministrationNotificationsData.DeleteAsync(id);
                if (IsDisposed) return;
                if (editingNotificationId == id) ClearStudentNotificationClick(this, EventArgs.Empty);
                await RefreshStudentNotificationsAsync();
                if (!IsDisposed) feedback.Text = "Notification deleted.";
            });
        }
    }
}
