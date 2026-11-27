using System.Globalization;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyDocumentUpload
{
    internal static readonly string[] Types = ["10th Certificate", "10th Rank Card", "Intermediate Certificate",
        "Intermediate Rank Card", "Degree Certificate", "Degree Marks Memo", "PG Certificate",
        "Specialization Certificate", "Qualification Certificate", "Rank Card", "Certificate", "Joining Letter",
        "ID Proof", "Bank Document", "Contract", "Resume", "Other"];

    internal static async Task SaveAsync(string facultyId, string type, string title, string path,
        DateTime? issue, DateTime? expiry, DateTime? reminder, string remarks)
    {
        if (facultyId.Length == 0) throw new InvalidOperationException("Choose a faculty member.");
        if (!Types.Contains(type)) throw new InvalidOperationException("Choose a document type.");
        if (expiry < issue) throw new InvalidOperationException("Expiry date cannot be before issue date.");
        if (reminder > expiry) throw new InvalidOperationException("Reminder date cannot be after expiry date.");
        if (title.Length > 180 || remarks.Length > 300)
            throw new InvalidOperationException("The title or remarks exceed the allowed length.");
        var (filename, mime, bytes) = await ReadFileAsync(path, type == "Certificate").ConfigureAwait(false);

        static object Date(DateTime? value) => value?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) is string date
            ? date : DBNull.Value;
        static object Blank(string value) => value.Length == 0 ? DBNull.Value : value;
        await RunAsync(async db =>
        {
            await EnsureLibraryAsync(db).ConfigureAwait(false);
            using var insert = Command(db, """
                INSERT INTO faculty_document_vault
                    (FacultyID,DocumentType,Title,FileName,MimeType,FileSize,IssueDate,ExpiryDate,RenewalReminderDate,Remarks,ActualFile)
                SELECT Facultyid,@type,@title,@filename,@mime,@size,@issue,@expiry,@reminder,@remarks,@file
                FROM faculty WHERE Facultyid=@faculty LIMIT 1
                """, ("faculty", facultyId), ("type", type), ("title", Blank(title)), ("filename", filename),
                ("mime", mime), ("size", bytes.Length), ("issue", Date(issue)), ("expiry", Date(expiry)),
                ("reminder", Date(reminder)), ("remarks", Blank(remarks)), ("file", bytes));
            if (await insert.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("Faculty record no longer exists.");
            return true;
        }).ConfigureAwait(false);
    }

    internal static async Task<(string Filename, string Mime, byte[] Bytes)> ReadFileAsync(string path, bool verifyContent)
    {
        if (path.Length == 0) throw new InvalidOperationException("Choose a document file first.");
        string filename = Path.GetFileName(path);
        if (filename.Length > 255)
            throw new InvalidOperationException("The filename exceeds the allowed length.");
        byte[] bytes;
        using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true))
        {
            if (file.Length == 0) throw new InvalidOperationException("Uploaded file is empty.");
            if (file.Length > 10 * 1024 * 1024) throw new InvalidOperationException("Keep uploads within 10 MB.");
            bytes = new byte[(int)file.Length];
            int offset = 0;
            while (offset < bytes.Length)
            {
                int read = await file.ReadAsync(bytes, offset, bytes.Length - offset).ConfigureAwait(false);
                if (read == 0) throw new IOException("The document ended before all bytes could be read.");
                offset += read;
            }
        }

        string mime = Path.GetExtension(filename).ToLowerInvariant() switch
        {
            ".pdf" => "application/pdf", ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg",
            _ => throw new InvalidOperationException("Choose a PDF, PNG or JPEG file.")
        };
        if (verifyContent && !(mime switch
        {
            "application/pdf" => bytes.AsSpan().StartsWith("%PDF-"u8),
            "image/png" => bytes.AsSpan().StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
            _ => bytes.AsSpan().StartsWith(new byte[] { 255, 216, 255 })
        })) throw new InvalidOperationException("Academic certificates must be valid PDF, PNG or JPEG files.");

        return (filename, mime, bytes);
    }

    internal static async Task EnsureLibraryAsync(MySqlConnection db)
    {
        using var setup = Command(db, """
            CREATE TABLE IF NOT EXISTS faculty_document_vault (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, FacultyID VARCHAR(45) NOT NULL,
                DocumentType VARCHAR(45) NOT NULL, Title VARCHAR(180), FileName VARCHAR(255) NOT NULL,
                MimeType VARCHAR(120), FileSize BIGINT, IssueDate VARCHAR(20), ExpiryDate VARCHAR(20),
                RenewalReminderDate VARCHAR(20), Remarks VARCHAR(300), UploadedBy VARCHAR(60),
                UploadedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ActualFile LONGBLOB,
                KEY idx_faculty_document_vault_faculty (FacultyID)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await setup.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}

internal sealed class FacultyDocumentUploadDialog : RadForm
{
    private readonly RadDropDownList faculty = new() { DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList type = new() { DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadTextBox title = new() { MaxLength = 180 };
    private readonly RadTextBox file = new() { ReadOnly = true };
    private readonly RadDateTimePicker issue = DatePicker(), expiry = DatePicker(), reminder = DatePicker();
    private readonly RadTextBox remarks = new() { MaxLength = 300 };
    private readonly RadLabel feedback = new() { Dock = DockStyle.Bottom, AutoSize = false, Height = 36 };
    private bool saving;

    internal FacultyDocumentUploadDialog(IEnumerable<RadListDataItem> roster, string selected, int reminderDays,
        string defaultType = "Certificate")
    {
        Text = "Upload Faculty Document";
        ClientSize = new Size(530, 373);
        StartPosition = FormStartPosition.CenterParent;
        expiry.ValueChanged += (_, _) =>
        {
            if (expiry.NullableValue is DateTime date && reminder.NullableValue == null)
                reminder.NullableValue = date.Date.AddDays(-Math.Max(1, Math.Min(365, reminderDays)));
        };
        var fields = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(10) };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 108));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        void Add(string label, Control input)
        {
            fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
            fields.Controls.Add(new RadLabel { Text = label }, 0, fields.RowCount);
            input.Dock = DockStyle.Fill;
            input.AccessibleName = label;
            fields.Controls.Add(input, 1, fields.RowCount++);
        }

        faculty.Items.Add(new RadListDataItem("Select a faculty member", ""));
        foreach (var item in roster)
            if (item.Value is string id && id.Length > 0) faculty.Items.Add(new RadListDataItem(item.Text, id));
        faculty.SelectedItem = faculty.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? faculty.Items[0];
        foreach (string item in FacultyDocumentUpload.Types) type.Items.Add(new RadListDataItem(item, item));
        type.SelectedValue = FacultyDocumentUpload.Types.Contains(defaultType) ? defaultType : "Certificate";
        var picker = new Panel();
        var browse = new RadButton { Text = "Browse…", Width = 78, Dock = DockStyle.Right };
        picker.Controls.Add(file);
        file.Dock = DockStyle.Fill;
        picker.Controls.Add(browse);
        browse.Click += (_, _) =>
        {
            using var open = new OpenFileDialog { Filter = "Documents and images|*.pdf;*.png;*.jpg;*.jpeg" };
            if (open.ShowDialog(this) == DialogResult.OK) file.Text = open.FileName;
        };
        Add("Faculty", faculty);
        Add("Document type", type);
        Add("Title", title);
        Add("File", picker);
        Add("Issue date", issue);
        Add("Expiry date", expiry);
        Add("Reminder date", reminder);
        Add("Remarks", remarks);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 38, FlowDirection = FlowDirection.RightToLeft };
        var save = new RadButton { Text = "Upload Document", Width = 135 };
        var cancel = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel };
        actions.Controls.AddRange([save, cancel]);
        Controls.AddRange([fields, feedback, actions]);
        CancelButton = cancel;
        save.Click += async (_, _) =>
        {
            if (saving) return;
            saving = true;
            fields.Enabled = actions.Enabled = false;
            feedback.Text = "Uploading…";
            try
            {
                await FacultyDocumentUpload.SaveAsync(faculty.SelectedValue as string ?? "", type.SelectedValue as string ?? "",
                    title.Text.Trim(), file.Text, issue.NullableValue, expiry.NullableValue, reminder.NullableValue, remarks.Text.Trim());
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

    private static RadDateTimePicker DatePicker() => new() { NullableValue = null, NullText = "Optional" };
}
