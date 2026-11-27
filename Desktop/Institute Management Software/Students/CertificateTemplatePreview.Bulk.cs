using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    private StudentCertificateIssuance.Issued[] latestBatch = [];
    private bool loadingScope;
    private RadButton loadScope = null!, previewBatch = null!, downloadBatchZip = null!;

    private void AddMailMergeActions(FlowLayoutPanel actions)
    {
        loadScope = new RadButton { Text = "Load all matching", Width = 125, Enabled = false };
        previewBatch = new RadButton { Text = "Preview selected PDF", Width = 145, Enabled = false };
        downloadBatchZip = new RadButton { Text = "Individual PDFs (ZIP)", Width = 145, Enabled = false };
        loadScope.Click += async (_, _) => await LoadAllMatchingAsync();
        previewBatch.Click += (_, _) => PreviewSelected();
        downloadBatchZip.Click += (_, _) => DownloadIndividualCertificates();
        actions.Controls.AddRange([loadScope, previewBatch, downloadBatchZip]);
    }

    private async Task LoadAllMatchingAsync()
    {
        if (loadedScope == null || RecipientScopeDirty || searching || issuing || loadingScope) return;
        RecipientScope scope = loadedScope;
        loadingScope = true;
        lookup.Enabled = recipientPanel.Enabled = actions.Enabled = previewInputs.Enabled = false;
        try
        {
            while (recipientOffset < recipientTotal)
            {
                int previous = recipientOffset;
                await LoadRecipientsAsync(scope, append: true);
                if (IsDisposed || RecipientScopeDirty || recipientOffset <= previous) return;
            }
            if (!IsDisposed) bulkStatus.Text = $"All {recipientGrid.Rows.Count:N0} matching students loaded. Review the selection before issuing.";
        }
        finally
        {
            loadingScope = false;
            if (!IsDisposed)
            {
                lookup.Enabled = recipientPanel.Enabled = actions.Enabled = true;
                RecipientScopeChanged(this, EventArgs.Empty);
                StudentChanged(this, EventArgs.Empty);
            }
        }
    }

    private GridViewRowInfo[] CheckedRecipients()
    {
        recipientGrid.EndEdit();
        return recipientGrid.Rows.Where(row => row.Tag is DataRow && row.Cells["include"].Value is true).ToArray();
    }

    private void PreviewSelected()
    {
        if (searching || issuing || loadingScope || RecipientScopeDirty) return;
        var recipients = CheckedRecipients().Select(row => (DataRow)row.Tag)
            .Select(student => StudentFields(student, LocalQuery.Text(student, "Stud_ID"))).ToArray();
        if (recipients.Length == 0) { bulkStatus.Text = "Select students to preview."; return; }
        ExportCertificates("selected-certificate-previews.pdf", recipients);
    }

    private void DownloadIndividualCertificates()
    {
        if (latestBatch.Length == 0) return;
        using var dialog = new SaveFileDialog { Filter = "ZIP archive|*.zip", DefaultExt = "zip", AddExtension = true,
            FileName = "issued-certificates.zip" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string temporary = dialog.FileName + "." + Guid.NewGuid().ToString("N") + ".tmp";
        string pdf = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + ".pdf");
        try
        {
            using (var stream = new FileStream(temporary, FileMode.CreateNew))
            using (var archive = new System.IO.Compression.ZipArchive(stream, System.IO.Compression.ZipArchiveMode.Create))
            {
                foreach (var issued in latestBatch)
                {
                    WriteCertificates(pdf, [issued.Snapshot]);
                    string name = string.Concat(issued.Id.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c));
                    using var entry = archive.CreateEntry(name + ".pdf").Open();
                    using var source = File.OpenRead(pdf);
                    source.CopyTo(entry);
                }
            }
            if (File.Exists(dialog.FileName)) File.Replace(temporary, dialog.FileName, null);
            else File.Move(temporary, dialog.FileName);
            bulkStatus.Text = $"{latestBatch.Length:N0} individual certificates saved.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Runtime.InteropServices.ExternalException)
        {
            bulkStatus.Text = "Could not save the ZIP. " + error.Message;
        }
        finally
        {
            foreach (string file in new[] { temporary, pdf })
            {
                try { File.Delete(file); }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException) { }
            }
        }
    }

    private void LoadBulkRecipients(IEnumerable<DataRow> matches, bool append, long total)
    {
        if (!append) recipientGrid.Rows.Clear();
        foreach (DataRow student in matches)
        {
            string id = LocalQuery.Text(student, "Stud_ID");
            var row = recipientGrid.Rows.AddNew();
            row.Tag = student;
            row.Cells["include"].Value = true;
            row.Cells["student"].Value = id;
            row.Cells["name"].Value = LocalQuery.Text(student, "Stud_Name");
            row.Cells["parent"].Value = LocalQuery.Text(student, "Father_Name");
            row.Cells["admission"].Value = LocalQuery.Text(student, "AdmnNo");
        }
        RefreshRecipientReadiness();
        reviewRecipients.Enabled = recipientGrid.Rows.Count > 0 || latestBatch.Length > 0;
        bulkStatus.Text = $"{recipientGrid.Rows.Count:N0} of {total:N0} recipients loaded";
    }

    private void ReviewRecipientsClicked(object? sender, EventArgs e)
    {
        recipientPanel.Visible = !recipientPanel.Visible;
        issueRecipients.Enabled = activeTemplate && !RecipientScopeDirty;
        if (recipientPanel.Visible)
        {
            RefreshRecipientReadiness();
            ShowRecipient(recipientGrid.CurrentRow);
        }
    }

    private void RecipientChanged(object? sender, CurrentRowChangedEventArgs e)
    {
        if (recipientPanel.Visible) ShowRecipient(e.CurrentRow);
    }

    private void ShowRecipient(GridViewRowInfo? row)
    {
        if (row?.Tag is DataRow student)
            studentPicker.SelectedValue = LocalQuery.Text(student, "Stud_ID");
    }

    private void SelectRecipientsClicked(object? sender, EventArgs e) => SetRecipientSelection(true);

    private void ClearRecipientsClicked(object? sender, EventArgs e) => SetRecipientSelection(false);

    private void SelectReadyRecipientsClicked(object? sender, EventArgs e)
    {
        RefreshRecipientReadiness();
        foreach (GridViewRowInfo row in recipientGrid.Rows)
            row.Cells["include"].Value = Convert.ToString(row.Cells["status"].Value) == "Ready to issue";
    }

    private void RefreshRecipientReadiness()
    {
        if (templateDocument == null) return;
        foreach (GridViewRowInfo row in recipientGrid.Rows)
        {
            if (row.Tag is not DataRow student) continue;
            string id = LocalQuery.Text(student, "Stud_ID");
            if (issuedStudents.TryGetValue(id, out var issued))
            {
                row.Cells["include"].Value = false;
                row.Cells["status"].Value = issued.Id;
                continue;
            }
            try
            {
                StudentCertificateIssuance.ValidatePlaceholders(templateDocument, StudentFields(student, id));
                row.Cells["status"].Value = "Ready to issue";
            }
            catch (InvalidOperationException error)
            {
                row.Cells["status"].Value = error.Message;
            }
        }
    }

    private void SetRecipientSelection(bool selected)
    {
        foreach (GridViewRowInfo row in recipientGrid.Rows)
            row.Cells["include"].Value = selected && !issuedStudents.ContainsKey(Convert.ToString(row.Cells["student"].Value) ?? "");
    }

    private async void IssueRecipientsClicked(object? sender, EventArgs e)
    {
        if (!activeTemplate || templateDocument == null || issuing || searching || RecipientScopeDirty) return;
        if (previewIssueDate.NullableValue == null || previewYear.Text.Trim().Length == 0 || previewSignatory.Text.Trim().Length == 0)
        {
            bulkStatus.Text = "Enter an academic year, issue date and authorized signatory.";
            return;
        }
        var checkedRows = CheckedRecipients();
        RefreshRecipientReadiness();
        var included = checkedRows.Where(row =>
            !issuedStudents.ContainsKey(Convert.ToString(row.Cells["student"].Value) ?? "")).ToArray();
        var selected = included.Where(row => Convert.ToString(row.Cells["status"].Value) == "Ready to issue").ToArray();
        int skipped = included.Length - selected.Length;
        if (selected.Length == 0)
        {
            bulkStatus.Text = skipped == 0 ? "Select recipients to issue." : "No selected recipients are ready to issue.";
            return;
        }
        if (MessageBox.Show(this, $"Issue {templateName} for {selected.Length:N0} ready student(s)? {skipped:N0} selected student(s) will be skipped.", "Issue certificates",
            MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        issuing = true;
        actions.Enabled = lookup.Enabled = previewInputs.Enabled = recipientPanel.Enabled = false;
        var completed = new List<StudentCertificateIssuance.Issued>();
        int failed = 0;
        try
        {
            foreach (var row in selected)
            {
                var student = (DataRow)row.Tag;
                string id = LocalQuery.Text(student, "Stud_ID");
                try
                {
                    var issued = await IssueStudentAsync(id, StudentFields(student, id), skipExisting: true);
                    issuedStudents[id] = issued;
                    completed.Add(issued);
                    row.Cells["include"].Value = false;
                    row.Cells["status"].Value = issued.Id;
                }
                catch (StudentCertificateIssuance.AlreadyIssued error)
                {
                    skipped++;
                    row.Cells["include"].Value = false;
                    row.Cells["status"].Value = error.Message;
                }
                catch (Exception error) when (LocalQuery.IsConnectionError(error))
                {
                    failed++;
                    row.Cells["status"].Value = error.Message;
                }
                bulkStatus.Text = $"{completed.Count:N0} issued · {failed:N0} failed · {skipped:N0} skipped";
            }
            if (completed.Count > 0) latestBatch = completed.ToArray();
        }
        finally
        {
            issuing = false;
            if (!IsDisposed)
            {
                actions.Enabled = lookup.Enabled = recipientPanel.Enabled = true;
                downloadBatch.Enabled = downloadBatchZip.Enabled = latestBatch.Length > 0;
                StudentChanged(this, EventArgs.Empty);
            }
        }
    }

    private void DownloadBatchClicked(object? sender, EventArgs e)
    {
        if (latestBatch.Length == 0) return;
        ExportCertificates("issued-certificates.pdf", latestBatch.Select(record => record.Snapshot).ToArray());
    }
}
