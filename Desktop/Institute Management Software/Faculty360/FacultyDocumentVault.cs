using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed class FacultyDocumentVault : RadForm
{
    private readonly RadDropDownList faculty = new() { Width = 230, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList expiry = new() { Width = 125, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList documentType = new() { Width = 150, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList verification = new() { Width = 135, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList department = new() { Width = 145, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList designation = new() { Width = 145, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDropDownList sort = new() { Width = 145, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadDateTimePicker uploadedFrom = new() { Width = 130, NullableValue = null, NullText = "Uploaded from" };
    private readonly RadDateTimePicker uploadedTo = new() { Width = 130, NullableValue = null, NullText = "Uploaded to" };
    private readonly RadDateTimePicker issuedFrom = new() { Width = 130, NullableValue = null, NullText = "Issued from" };
    private readonly RadDateTimePicker expiryTo = new() { Width = 130, NullableValue = null, NullText = "Expiry through" };
    private readonly RadTextBox search = new() { Width = 190, NullText = "Search documents" };
    private readonly RadLabel status = new() { Dock = DockStyle.Bottom, AutoSize = false, Height = 30 };
    private readonly RadButton download = new() { Text = "Download", Width = 95, Enabled = false };
    private readonly RadCheckBox skipDuplicateImports = new() { Text = "Skip identical documents", IsChecked = true, Width = 160 };
    private readonly RadCheckBox possibleDuplicates = new() { Text = "Possible duplicate files", Width = 155 };
    private readonly RadGridView library = new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false, MultiSelect = true,
        AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
    };
    private DataTable documents = new();
    private int request;
    private bool replacing;
    private string preferredFacultyId = "";

    internal void SelectFaculty(string id)
    {
        preferredFacultyId = id;
        if (faculty.Items.FirstOrDefault(item => Equals(item.Value, id)) is { } match)
            faculty.SelectedItem = match;
    }

    public FacultyDocumentVault()
    {
        Text = "Faculty Document Vault";
        MinimumSize = new Size(720, 430);
        var filters = new FlowLayoutPanel
        {
            Dock = DockStyle.Top, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(8)
        };
        faculty.AccessibleName = "Faculty";
        expiry.AccessibleName = "Expiry";
        documentType.AccessibleName = "Document type";
        verification.AccessibleName = "Verification status";
        department.AccessibleName = "Department";
        designation.AccessibleName = "Designation";
        sort.AccessibleName = "Sort documents";
        uploadedFrom.AccessibleName = "Uploaded from";
        uploadedTo.AccessibleName = "Uploaded to";
        issuedFrom.AccessibleName = "Issued from";
        expiryTo.AccessibleName = "Expiry through";
        search.AccessibleName = "Search documents";
        faculty.Items.Add(new RadListDataItem("All faculty", ""));
        faculty.SelectedIndex = 0;
        foreach (string caption in new[] { "All documents", "Expiring", "Expired", "Renewal attention", "Active" })
            expiry.Items.Add(new RadListDataItem(caption));
        expiry.SelectedIndex = 0;
        foreach (string caption in new[] { "All document types" }.Concat(FacultyDocumentUpload.Types))
            documentType.Items.Add(new RadListDataItem(caption, caption));
        foreach (string caption in new[] { "All verification" }.Concat(FacultyDocumentEditor.Statuses))
            verification.Items.Add(new RadListDataItem(caption, caption));
        documentType.SelectedIndex = verification.SelectedIndex = 0;
        department.Items.Add(new RadListDataItem("All departments", ""));
        designation.Items.Add(new RadListDataItem("All designations", ""));
        department.SelectedIndex = designation.SelectedIndex = 0;
        foreach (string label in new[] { "Upload newest", "Upload oldest", "Expiry soon", "Faculty name", "Certificate type" })
            sort.Items.Add(new RadListDataItem(label));
        sort.SelectedIndex = 0;
        var refresh = new RadButton { Text = "Refresh", Width = 82 };
        var upload = new RadButton { Text = "Upload Document", Width = 135 };
        var backup = new RadButton { Text = "Export Backup", Width = 110 };
        var import = new RadButton { Text = "Import Backup", Width = 110 };
        var clear = new RadButton { Text = "Clear filters", Width = 100 };
        var csv = new RadButton { Text = "Export CSV", Width = 95 };
        var print = new RadButton { Text = "Print Register", Width = 110 };
        var edit = new RadButton { Text = "Edit Document", Width = 110, Enabled = false };
        var preview = new RadButton { Text = "Preview", Width = 93, Enabled = false };
        var replace = new RadButton { Text = "Replace File", Width = 110, Enabled = false };
        var delete = new RadButton { Text = "Delete Selected", Width = 115, Enabled = false };
        var policy = new RadButton { Text = "Document Policy", Width = 118 };
        var missing = new RadButton { Text = "Missing Documents", Width = 132 };
        var copy = new RadButton { Text = "Copy IDs", Width = 90 };
        filters.Controls.AddRange([faculty, search, documentType, verification, expiry, department, designation, sort,
            uploadedFrom, uploadedTo, issuedFrom, expiryTo, possibleDuplicates, clear, refresh, download, upload, backup, import,
            skipDuplicateImports, csv, print, preview, edit, replace, delete, policy, missing, copy]);
        Controls.AddRange([library, status, filters]);
        Load += async (_, _) => await LoadRosterAsync();
        faculty.SelectedIndexChanged += async (_, _) => await LoadDocumentsAsync();
        refresh.Click += async (_, _) => await LoadDocumentsAsync();
        search.TextChanged += (_, _) => ApplyFilters();
        expiry.SelectedIndexChanged += (_, _) => ApplyFilters();
        documentType.SelectedIndexChanged += (_, _) => ApplyFilters();
        verification.SelectedIndexChanged += (_, _) => ApplyFilters();
        department.SelectedIndexChanged += (_, _) => ApplyFilters();
        designation.SelectedIndexChanged += (_, _) => ApplyFilters();
        sort.SelectedIndexChanged += (_, _) =>
        {
            library.SortDescriptors.Clear();
            ApplyFilters();
        };
        uploadedFrom.ValueChanged += (_, _) => ApplyFilters();
        uploadedTo.ValueChanged += (_, _) => ApplyFilters();
        issuedFrom.ValueChanged += (_, _) => ApplyFilters();
        expiryTo.ValueChanged += (_, _) => ApplyFilters();
        possibleDuplicates.ToggleStateChanged += (_, _) => ApplyFilters();
        clear.Click += (_, _) =>
        {
            search.Clear();
            documentType.SelectedIndex = verification.SelectedIndex = expiry.SelectedIndex = 0;
            department.SelectedIndex = designation.SelectedIndex = 0;
            sort.SelectedIndex = 0;
            uploadedFrom.NullableValue = uploadedTo.NullableValue = null;
            issuedFrom.NullableValue = expiryTo.NullableValue = null;
            possibleDuplicates.IsChecked = false;
            faculty.SelectedIndex = 0;
            ApplyFilters();
        };
        library.CurrentRowChanged += (_, _) =>
            preview.Enabled = replace.Enabled = edit.Enabled = download.Enabled = library.CurrentRow?.DataBoundItem is DataRowView;
        library.SelectionChanged += (_, _) =>
            delete.Enabled = library.SelectedRows.Any(row => row.DataBoundItem is DataRowView);
        preview.Click += (_, _) =>
        {
            if (library.CurrentRow?.DataBoundItem is not DataRowView selected) return;
            using var dialog = new FacultyDocumentPreview(selected.Row);
            dialog.ShowDialog(this);
        };
        download.Click += DownloadSelected;
        backup.Click += ExportBackup;
        import.Click += ImportBackup;
        csv.Click += ExportCsv;
        print.Click += PrintRegister;
        copy.Click += CopyCertificateIds;
        replace.Click += ReplaceFile;
        delete.Click += DeleteDocument;
        missing.Click += async (_, _) =>
        {
            using var dialog = new FacultyDocumentGaps(faculty.SelectedValue as string ?? "",
                department.SelectedValue as string ?? "", designation.SelectedValue as string ?? "");
            dialog.ShowDialog(this);
            if (dialog.Uploaded && !IsDisposed) await LoadDocumentsAsync();
        };
        edit.Click += async (_, _) =>
        {
            if (library.CurrentRow?.DataBoundItem is not DataRowView selected) return;
            using var editor = new FacultyDocumentEditor(selected.Row);
            if (editor.ShowDialog(this) == DialogResult.OK && !IsDisposed) await LoadDocumentsAsync();
        };
        upload.Click += async (_, _) =>
        {
            upload.Enabled = false;
            try
            {
                var settings = await FacultyDocumentPolicy.LoadAsync();
                if (IsDisposed) return;
                using var dialog = new FacultyDocumentUploadDialog(faculty.Items, faculty.SelectedValue as string ?? "", settings.ReminderDays);
                if (dialog.ShowDialog(this) == DialogResult.OK && !IsDisposed) await LoadDocumentsAsync();
            }
            catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
            {
                if (!IsDisposed) status.Text = error.Message;
            }
            finally { if (!IsDisposed) upload.Enabled = true; }
        };
        policy.Click += async (_, _) =>
        {
            policy.Enabled = false;
            try
            {
                var settings = await FacultyDocumentPolicy.LoadAsync();
                if (IsDisposed) return;
                using var dialog = new FacultyDocumentPolicyDialog(settings);
                if (dialog.ShowDialog(this) == DialogResult.OK && !IsDisposed) status.Text = "Document policy saved.";
            }
            catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
            {
                if (!IsDisposed) status.Text = error.Message;
            }
            finally { if (!IsDisposed) policy.Enabled = true; }
        };
    }

    private async void DeleteDocument(object? sender, EventArgs e)
    {
        var selected = library.SelectedRows.Select(row => row.DataBoundItem).OfType<DataRowView>()
            .Select(view => view.Row).Distinct().ToArray();
        if (selected.Length == 0) return;
        string target = selected.Length == 1
            ? $"{LocalQuery.Text(selected[0], "CertificateId")} · {LocalQuery.Text(selected[0], "Title")}"
            : $"{selected.Length} selected documents ({string.Join(", ", selected.Take(5).Select(row => LocalQuery.Text(row, "CertificateId")))}" +
              (selected.Length > 5 ? ", …)" : ")");
        if (MessageBox.Show(this, $"Permanently delete {target} and all saved versions?",
            "Delete faculty document", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        var toolbar = ((Control)sender!).Parent;
        toolbar.Enabled = library.Enabled = false;
        try
        {
            await FacultyDocumentDeletion.DeleteAsync(selected);
            if (IsDisposed) return;
            await LoadDocumentsAsync();
            if (!IsDisposed) status.Text = selected.Length == 1 ? "Document deleted." : $"Deleted {selected.Length} documents.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) toolbar.Enabled = library.Enabled = true; }
    }

    private async void ReplaceFile(object? sender, EventArgs e)
    {
        if (replacing || library.CurrentRow?.DataBoundItem is not DataRowView selected) return;
        var button = (RadButton)sender!;
        using var file = new OpenFileDialog { Title = "Replace faculty document", Filter = "Documents and images|*.pdf;*.png;*.jpg;*.jpeg" };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        replacing = true;
        button.Enabled = false;
        library.Enabled = false;
        status.Text = "Replacing document…";
        try
        {
            await FacultyDocumentReplacement.ReplaceAsync(selected.Row, file.FileName);
            if (IsDisposed) return;
            await LoadDocumentsAsync();
            if (!IsDisposed) status.Text = "File replaced. The original is available in History.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            replacing = false;
            if (!IsDisposed)
            {
                library.Enabled = true;
                button.Enabled = library.CurrentRow?.DataBoundItem is DataRowView;
            }
        }
    }

    private void ExportCsv(object? sender, EventArgs e)
    {
        var rows = VisibleDocuments();
        if (rows.Length == 0)
        {
            status.Text = "No matching documents to export.";
            return;
        }
        using var save = new SaveFileDialog
        {
            Title = "Export faculty document register", Filter = "CSV file|*.csv",
            FileName = $"faculty-document-vault-{DateTime.Today:yyyy-MM-dd}.csv"
        };
        if (save.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            WriteRegister(save.FileName, rows, DateTime.Today);
            status.Text = $"Exported {rows.Length} document(s) to CSV.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            status.Text = error.Message;
        }
    }

    private DataRow[] VisibleDocuments() =>
        library.Rows.Select(row => row.DataBoundItem).OfType<DataRowView>().Select(view => view.Row).ToArray();

    private void CopyCertificateIds(object? sender, EventArgs e)
    {
        var ids = VisibleDocuments().Select(row => LocalQuery.Text(row, "CertificateId")).ToArray();
        if (ids.Length == 0)
        {
            status.Text = "No matching certificate IDs to copy.";
            return;
        }

        try
        {
            Clipboard.SetText(string.Join(Environment.NewLine, ids));
            status.Text = $"Copied {ids.Length} certificate ID(s).";
        }
        catch (System.Runtime.InteropServices.ExternalException)
        {
            status.Text = "The clipboard is busy. Try copying again.";
        }
    }

    private void PrintRegister(object? sender, EventArgs e)
    {
        var rows = VisibleDocuments();
        if (rows.Length == 0)
        {
            status.Text = "No matching documents to print.";
            return;
        }

        try
        {
            using var document = new PrintDocument { DocumentName = "Faculty Document Register" };
            document.DefaultPageSettings.Landscape = true;
            using var heading = new Font("Segoe UI", 14, FontStyle.Bold);
            using var bold = new Font("Segoe UI", 9, FontStyle.Bold);
            using var normal = new Font("Segoe UI", 9);
            using var cellFormat = new StringFormat { Trimming = StringTrimming.EllipsisCharacter };
            string[] labels = ["Certificate ID", "Faculty", "Type", "Title", "Issue", "Expiry", "Verification"];
            float[] fractions = [.13f, .17f, .13f, .25f, .10f, .10f, .12f];
            int offset = 0;
            document.BeginPrint += (_, _) => offset = 0;
            document.PrintPage += (_, args) =>
            {
                var graphics = args.Graphics!;
                var bounds = args.MarginBounds;
                const int rowHeight = 35;
                int y = bounds.Top;
                graphics.DrawString(document.DocumentName, heading, Brushes.Black, bounds.Left, y);
                y += 28;
                graphics.DrawString($"{rows.Length} matching document(s)", normal, Brushes.Black, bounds.Left, y);
                y += 24;
                DrawRow(labels, bold);
                if (y + rowHeight > bounds.Bottom)
                    throw new InvalidOperationException("The printer margins leave no room for register rows.");
                while (offset < rows.Length && y + rowHeight <= bounds.Bottom)
                {
                    var row = rows[offset++];
                    string id = LocalQuery.Text(row, "FacultyId");
                    string name = LocalQuery.Text(row, "FacultyName");
                    string DateText(string field) => FacultyHRMProfile360Data.Date(row, field)?
                        .ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
                    DrawRow([LocalQuery.Text(row, "CertificateId"), name.Length == 0 ? id : $"{name} ({id})",
                        LocalQuery.Text(row, "Type"), LocalQuery.Text(row, "Title"),
                        DateText("Issued"), DateText("Expires"), LocalQuery.Text(row, "Verification")], normal);
                }
                args.HasMorePages = offset < rows.Length;

                void DrawRow(string[] cells, Font font)
                {
                    float x = bounds.Left;
                    for (int index = 0; index < cells.Length; index++)
                    {
                        float width = bounds.Width * fractions[index];
                        graphics.DrawRectangle(Pens.Gray, x, y, width, rowHeight);
                        graphics.DrawString(cells[index], font, Brushes.Black,
                            new RectangleF(x + 4, y + 3, width - 8, rowHeight - 6), cellFormat);
                        x += width;
                    }
                    y += rowHeight;
                }
            };
            using var preview = new PrintPreviewDialog { Document = document, Text = "Faculty Document Register Print Preview",
                Width = 980, Height = 730, UseAntiAlias = true };
            preview.ShowDialog(this);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidPrinterException)
        {
            status.Text = error.Message;
        }
    }

    internal static void WriteRegister(string path, IReadOnlyList<DataRow> rows, DateTime today)
    {
        string[] headers = ["Certificate ID", "DB ID", "Faculty ID", "Faculty Name", "Department", "Designation",
            "Type", "Title", "File", "Issue Date", "Expiry Date", "Reminder Date", "Status", "Uploaded On", "Remarks"];
        string[] fields = ["CertificateId", "DocumentId", "FacultyId", "FacultyName", "Department", "Designation",
            "Type", "Title", "Filename", "Issued", "Expires", "Reminder"];
        using var writer = new StreamWriter(path, false, new UTF8Encoding(true));
        void Write(IEnumerable<string> cells) => writer.WriteLine(string.Join(",", cells.Select(FeeReportExport.CsvCell)));
        Write(headers);
        foreach (var row in rows)
        {
            string Value(string field) => row[field] is DateTime date
                ? date.ToString(field == "Uploaded" ? "yyyy-MM-dd HH:mm:ss" : "yyyy-MM-dd", CultureInfo.InvariantCulture)
                : LocalQuery.Text(row, field);
            Write([.. fields.Select(Value), DocumentStatus(row, today), Value("Uploaded"), Value("Remarks")]);
        }
    }

    private static string DocumentStatus(DataRow row, DateTime today)
    {
        if (FacultyHRMProfile360Data.Date(row, "Expires") is not DateTime expiry) return "active";
        if (expiry.Date < today.Date) return "expired";
        return expiry.Date <= today.Date.AddDays(90) ? "attention" : "active";
    }

    private static bool NeedsRenewalAttention(DataRow row, DateTime today)
    {
        DateTime horizon = today.Date.AddDays(30);
        return FacultyHRMProfile360Data.Date(row, "Expires")?.Date <= horizon ||
               FacultyHRMProfile360Data.Date(row, "Reminder")?.Date <= horizon;
    }

    private async void ImportBackup(object? sender, EventArgs e)
    {
        var button = (RadButton)sender!;
        bool skipDuplicates = skipDuplicateImports.IsChecked;
        using var file = new OpenFileDialog { Title = "Import faculty document backup", Filter = "ZIP backup|*.zip" };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        button.Enabled = false;
        status.Text = "Checking document backup…";
        try
        {
            var result = await FacultyDocumentRestore.PreviewAsync(file.FileName, skipDuplicates);
            if (IsDisposed) return;
            string Summary(string label, FacultyDocumentRestore.Preview report) =>
                $"{label}: {report.Ready}   Duplicates: {report.Duplicates}   Missing faculty: {report.MissingFaculty}   Invalid: {report.Invalid}";
            status.Text = Summary("Ready", result);
            if (result.Ready == 0 || MessageBox.Show(this, status.Text + "\r\n\r\nRestore the ready documents and their saved versions?",
                "Restore faculty document backup", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

            var restored = await FacultyDocumentRestore.RestoreAsync(file.FileName, skipDuplicates);
            if (IsDisposed) return;
            await LoadDocumentsAsync();
            if (!IsDisposed) status.Text = Summary("Restored", restored);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidDataException or ArgumentException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) button.Enabled = true; }
    }

    private async void ExportBackup(object? sender, EventArgs e)
    {
        var button = (RadButton)sender!;
        string id = faculty.SelectedValue as string ?? "";
        string scope = FacultyDocumentBackup.SafeName(id, "all-faculty");
        using var save = new SaveFileDialog
        {
            Title = id.Length == 0 ? "Export all faculty documents" : "Export selected faculty documents",
            Filter = "ZIP backup|*.zip", FileName = $"faculty-document-vault-{scope}-{DateTime.Now:yyyyMMdd-HHmmss}.zip"
        };
        if (save.ShowDialog(this) != DialogResult.OK) return;
        button.Enabled = false;
        status.Text = "Exporting document backup…";
        try
        {
            int count = await FacultyDocumentBackup.ExportAsync(id, save.FileName);
            if (!IsDisposed) status.Text = $"Exported {count} document(s).";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) button.Enabled = true; }
    }

    private async void DownloadSelected(object? sender, EventArgs e)
    {
        var document = (library.CurrentRow?.DataBoundItem as DataRowView)?.Row;
        await FacultyDocumentDownload.SaveAsync(this, document,
            () => ReferenceEquals((library.CurrentRow?.DataBoundItem as DataRowView)?.Row, document),
            message => status.Text = message);
    }

    private async Task LoadRosterAsync()
    {
        try
        {
            var people = await FacultyManagementData.LoadAsync();
            if (IsDisposed) return;
            foreach (DataRow person in people.Rows)
            {
                string id = LocalQuery.Text(person, "Facultyid");
                if (id.Length > 0)
                    faculty.Items.Add(new RadListDataItem($"{LocalQuery.Text(person, "FullName")} ({id})", id));
            }
            foreach (var (picker, column) in new[] { (department, "department"), (designation, "Designation") })
                foreach (string value in people.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, column))
                    .Where(value => value.Length > 0).Distinct(StringComparer.CurrentCultureIgnoreCase).OrderBy(value => value))
                    picker.Items.Add(new RadListDataItem(value, value));
            int previousRequest = request;
            if (preferredFacultyId.Length > 0) SelectFaculty(preferredFacultyId);
            if (previousRequest == request) await LoadDocumentsAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
    }

    private async Task LoadDocumentsAsync()
    {
        int? currentId = DocumentId(library.CurrentRow);
        var selectedIds = library.SelectedRows.Select(DocumentId).OfType<int>().ToHashSet();
        int version = ++request;
        documents = new DataTable();
        library.DataSource = null;
        status.Text = "Loading documents…";
        try
        {
            var rows = await FacultyProfile360Data.ListDocumentsAsync(faculty.SelectedValue as string ?? "");
            if (IsDisposed || version != request) return;
            documents = rows;
            ApplyFilters();
            RestoreDocumentSelection(currentId, selectedIds);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == request) status.Text = error.Message;
        }
    }

    private static int? DocumentId(GridViewRowInfo? row) => row?.DataBoundItem is DataRowView document
        ? Convert.ToInt32(document["DocumentId"], CultureInfo.InvariantCulture) : null;

    private void RestoreDocumentSelection(int? currentId, HashSet<int> selectedIds)
    {
        if (currentId == null && selectedIds.Count == 0) return;
        var current = currentId.HasValue ? library.Rows.FirstOrDefault(row => DocumentId(row) == currentId) : null;
        var selected = library.Rows.Where(row => DocumentId(row) is int id && selectedIds.Contains(id)).ToArray();
        if (current == null && selected.Length == 0) return;
        library.CurrentRow = current ?? selected[0];
        library.ClearSelection();
        foreach (var row in selected) row.IsSelected = true;
    }

    private void ApplyFilters()
    {
        var filtered = documents.Clone();
        var matches = new List<DataRow>();
        string query = search.Text.Trim();
        DateTime today = DateTime.Today;
        DateTime? first = uploadedFrom.NullableValue?.Date;
        DateTime? last = uploadedTo.NullableValue?.Date;
        DateTime? issueStart = issuedFrom.NullableValue?.Date;
        DateTime? expiryEnd = expiryTo.NullableValue?.Date;
        var duplicates = possibleDuplicates.IsChecked
            ? documents.Rows.Cast<DataRow>().Where(row => !row.IsNull("FileSize")).GroupBy(DuplicateKey)
                .Where(group => group.Count() > 1).Select(group => group.Key).ToHashSet()
            : null;
        if (first > last)
        {
            library.DataSource = null;
            status.Text = "Uploaded from cannot be after uploaded to.";
            return;
        }
        foreach (DataRow document in documents.Rows)
        {
            if (duplicates != null && (document.IsNull("FileSize") || !duplicates.Contains(DuplicateKey(document)))) continue;
            if (query.Length > 0 && !new[] { "Title", "Type", "Filename", "FacultyId", "FacultyName", "CertificateId", "Remarks" }
                    .Any(column => LocalQuery.Text(document, column).IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0))
                continue;
            if (documentType.SelectedIndex > 0 && !Equals(documentType.SelectedValue, LocalQuery.Text(document, "Type"))) continue;
            if (verification.SelectedIndex > 0 && !Equals(verification.SelectedValue, LocalQuery.Text(document, "Verification"))) continue;
            if (!MatchesChoice(department, document, "Department") || !MatchesChoice(designation, document, "Designation")) continue;
            if ((first != null || last != null) &&
                (FacultyHRMProfile360Data.Date(document, "Uploaded") is not DateTime uploaded || uploaded.Date < first || uploaded.Date > last)) continue;
            if (issueStart.HasValue &&
                (FacultyHRMProfile360Data.Date(document, "Issued") is not DateTime issued || issued.Date < issueStart.Value)) continue;
            if (expiryEnd.HasValue &&
                (FacultyHRMProfile360Data.Date(document, "Expires") is not DateTime expires || expires.Date > expiryEnd.Value)) continue;
            string documentStatus = DocumentStatus(document, today);
            if (expiry.SelectedIndex == 1 && documentStatus != "attention") continue;
            if (expiry.SelectedIndex == 2 && documentStatus != "expired") continue;
            if (expiry.SelectedIndex == 3 && !NeedsRenewalAttention(document, today)) continue;
            if (expiry.SelectedIndex == 4 && documentStatus != "active") continue;
            matches.Add(document);
        }
        IEnumerable<DataRow> ordered = sort.SelectedIndex switch
        {
            1 => matches.OrderBy(row => FacultyHRMProfile360Data.Date(row, "Uploaded") ?? DateTime.MaxValue)
                .ThenBy(row => LocalQuery.Amount(row, "DocumentId")),
            2 => matches.OrderBy(row => FacultyHRMProfile360Data.Date(row, "Expires") ?? DateTime.MaxValue),
            3 => matches.OrderBy(row => LocalQuery.Text(row, "FacultyName"), StringComparer.CurrentCultureIgnoreCase),
            4 => matches.OrderBy(row => LocalQuery.Text(row, "Type"), StringComparer.CurrentCultureIgnoreCase),
            _ => matches
        };
        foreach (var row in ordered) filtered.ImportRow(row);
        library.DataSource = filtered;
        if (library.Columns["DocumentId"] is { } id) id.IsVisible = false;
        if (library.Columns["Updated"] is { } updated) updated.IsVisible = false;
        if (library.Columns["FileSize"] is { } fileSize) fileSize.IsVisible = false;
        status.Text = filtered.Rows.Count == 0 ? "No matching documents." : $"{filtered.Rows.Count} document(s).";
    }

    private static (string Faculty, string Filename, decimal Bytes) DuplicateKey(DataRow row) =>
        (LocalQuery.Text(row, "FacultyId"), LocalQuery.Text(row, "Filename"), LocalQuery.Amount(row, "FileSize"));

    private static bool MatchesChoice(RadDropDownList picker, DataRow row, string column) =>
        picker.SelectedIndex <= 0 || string.Equals(picker.SelectedValue as string, LocalQuery.Text(row, column), StringComparison.CurrentCultureIgnoreCase);
}
