using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal sealed class FacultyDocumentEditor : RadForm
{
    internal static readonly string[] Statuses = ["Pending", "Verified", "Rejected", "Requires correction"];
    private readonly RadTextBox title = new() { MaxLength = 180 };
    private readonly RadTextBox remarks = new() { MaxLength = 300 };
    private readonly RadDropDownList verification = new() { DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDateTimePicker issue = new() { NullText = "Optional" };
    private readonly RadDateTimePicker expiry = new() { NullText = "Optional" };
    private readonly RadDateTimePicker reminder = new() { NullText = "Optional" };
    private readonly RadLabel feedback = new() { Dock = DockStyle.Bottom, Height = 38, AutoSize = false };
    private bool saving;

    internal FacultyDocumentEditor(DataRow row)
    {
        Text = $"Edit Document · {LocalQuery.Text(row, "CertificateId")}";
        ClientSize = new Size(490, 306);
        StartPosition = FormStartPosition.CenterParent;
        title.Text = LocalQuery.Text(row, "Title");
        remarks.Text = LocalQuery.Text(row, "Remarks");
        issue.NullableValue = FacultyHRMProfile360Data.Date(row, "Issued");
        expiry.NullableValue = FacultyHRMProfile360Data.Date(row, "Expires");
        reminder.NullableValue = FacultyHRMProfile360Data.Date(row, "Reminder");
        foreach (string value in Statuses) verification.Items.Add(new RadListDataItem(value, value));
        verification.SelectedIndex = 0;
        string currentStatus = LocalQuery.Text(row, "Verification");
        if (Statuses.Contains(currentStatus)) verification.SelectedValue = currentStatus;

        var fields = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(10) };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 120));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        foreach (var (label, input) in new (string, Control)[]
                 { ("Title", title), ("Issue date", issue), ("Expiry date", expiry),
                   ("Reminder date", reminder), ("Verification", verification), ("Remarks", remarks) })
        {
            fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
            fields.Controls.Add(new RadLabel { Text = label }, 0, fields.RowCount);
            input.Dock = DockStyle.Fill;
            input.AccessibleName = label;
            fields.Controls.Add(input, 1, fields.RowCount++);
        }
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 38, FlowDirection = FlowDirection.RightToLeft };
        var save = new RadButton { Text = "Save" };
        var cancel = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel };
        var history = new RadButton { Text = "History" };
        actions.Controls.AddRange([save, cancel, history]);
        history.Click += (_, _) =>
        {
            using var dialog = new FacultyDocumentHistory(LocalQuery.Text(row, "FacultyId"),
                Convert.ToInt32(row["DocumentId"], CultureInfo.InvariantCulture), LocalQuery.Text(row, "CertificateId"));
            dialog.ShowDialog(this);
        };
        Controls.AddRange([fields, feedback, actions]);
        CancelButton = cancel;
        save.Click += async (_, _) =>
        {
            if (saving) return;
            saving = true;
            fields.Enabled = actions.Enabled = false;
            feedback.Text = "Saving document details…";
            try
            {
                await UpdateAsync(row, title.Text.Trim(), remarks.Text.Trim(), verification.SelectedValue as string ?? "Pending",
                    issue.NullableValue?.Date, expiry.NullableValue?.Date, reminder.NullableValue?.Date);
                DialogResult = DialogResult.OK;
            }
            catch (Exception error) when (IsConnectionError(error) || error is ArgumentException)
            {
                feedback.Text = error.Message;
            }
            finally
            {
                saving = false;
                fields.Enabled = actions.Enabled = true;
            }
        };
        FormClosing += (_, args) => { if (saving && DialogResult != DialogResult.OK) args.Cancel = true; };
    }

    internal static Task UpdateAsync(DataRow expected, string title, string remarks, string status,
        DateTime? issue, DateTime? expiry, DateTime? reminder) => RunAsync(async db =>
    {
        if (!Statuses.Contains(status)) throw new InvalidOperationException("Choose a verification status.");
        if (title.Length > 180 || remarks.Length > 300) throw new InvalidOperationException("The title or remarks are too long.");
        if (expiry < issue) throw new InvalidOperationException("Expiry date cannot be before issue date.");
        if (reminder > expiry) throw new InvalidOperationException("Reminder date cannot be after expiry date.");

        await FacultyDocumentRestore.EnsureMetadataAsync(db).ConfigureAwait(false);
        int id = Convert.ToInt32(expected["DocumentId"], CultureInfo.InvariantCulture);
        string faculty = LocalQuery.Text(expected, "FacultyId");
        using var transaction = db.BeginTransaction();
        var current = new DataTable();
        using (var select = Command(db, """
            SELECT Title,FileName,Remarks,IssueDate,ExpiryDate,RenewalReminderDate,VerificationStatus,VerifiedBy,UpdatedOn,HistoryJSON
            FROM faculty_document_vault WHERE id=@id AND FacultyID=@faculty FOR UPDATE
            """, ("id", id), ("faculty", faculty)))
        {
            select.Transaction = transaction;
            using var reader = await select.ExecuteReaderAsync().ConfigureAwait(false);
            current.Load(reader);
        }
        if (current.Rows.Count == 0) throw new InvalidOperationException("The document no longer exists.");
        var row = current.Rows[0];
        string previousTitle = LocalQuery.Text(row, "Title");
        string previousStatus = LocalQuery.Text(row, "VerificationStatus");
        if (!Equals(row["UpdatedOn"], expected["Updated"]) ||
            (previousTitle.Length == 0 ? LocalQuery.Text(row, "FileName") : previousTitle) != LocalQuery.Text(expected, "Title") ||
            (previousStatus.Length == 0 ? "Pending" : previousStatus) != LocalQuery.Text(expected, "Verification") ||
            LocalQuery.Text(row, "Remarks") != LocalQuery.Text(expected, "Remarks") ||
            FacultyHRMProfile360Data.Date(row, "IssueDate") != FacultyHRMProfile360Data.Date(expected, "Issued") ||
            FacultyHRMProfile360Data.Date(row, "ExpiryDate") != FacultyHRMProfile360Data.Date(expected, "Expires") ||
            FacultyHRMProfile360Data.Date(row, "RenewalReminderDate") != FacultyHRMProfile360Data.Date(expected, "Reminder"))
            throw new InvalidOperationException("This document changed. Close the editor and refresh the Vault before saving.");

        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        string savedHistory = LocalQuery.Text(row, "HistoryJSON");
        var history = savedHistory.Length == 0 ? new List<Dictionary<string, object>>() :
            serializer.Deserialize<List<Dictionary<string, object>>>(savedHistory);
        history.Add(new Dictionary<string, object>
        {
            ["at"] = DateTime.Now.ToString("s", CultureInfo.InvariantCulture), ["by"] = "Desktop",
            ["action"] = "Metadata / verification updated",
            ["previous"] = new[] { "Title", "Remarks", "IssueDate", "ExpiryDate", "RenewalReminderDate", "VerificationStatus", "VerifiedBy" }
                .ToDictionary(column => column, column => LocalQuery.Text(row, column))
        });
        static object DateValue(DateTime? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) is string value ? value : DBNull.Value;
        using var update = Command(db, """
            UPDATE faculty_document_vault SET Title=@title,Remarks=@remarks,IssueDate=@issue,ExpiryDate=@expiry,
                RenewalReminderDate=@reminder,VerificationStatus=@status,VerifiedBy=@by,UpdatedOn=CURRENT_TIMESTAMP,HistoryJSON=@history
            WHERE id=@id AND FacultyID=@faculty
            """, ("id", id), ("faculty", faculty), ("title", title), ("remarks", remarks), ("issue", DateValue(issue)),
            ("expiry", DateValue(expiry)), ("reminder", DateValue(reminder)), ("status", status),
            ("by", status == "Pending" ? (object)DBNull.Value : "Desktop"), ("history", serializer.Serialize(history)));
        update.Transaction = transaction;
        await update.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return true;
    });
}
