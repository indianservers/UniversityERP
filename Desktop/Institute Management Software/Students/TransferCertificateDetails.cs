using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class TransferCertificateDetails : RadForm
{
    private string certificateId = "";
    private string[] bulkIds = [];
    private bool saving;
    private DataRow? savedCertificate;
    private DataRow? schoolProfile;
    internal bool Printed { get; private set; }
    internal bool EditRequested { get; private set; }
    internal string Outcome { get; private set; } = "";
    public TransferCertificateDetails() => InitializeComponent();

    internal TransferCertificateDetails(string[] ids, string course, string section) : this()
    {
        bulkIds = ids;
        Text = "Restore Students";
        restoreCourse.Text = course;
        restoreSection.Text = section;
        cancelCertificate.Visible = false;
        duplicate.Visible = duplicateDate.Visible = duplicateFeeOverride.Visible = false;
        while (tabs.Pages.Count > 1) tabs.Pages.RemoveAt(0);
        tabs.SelectedPage = actionsPage;
    }

    internal TransferCertificateDetails(DataRow record, DataTable history, DataTable prints, DataRow? school) : this()
    {
        certificateId = LocalQuery.Text(record, "certificate_id");
        savedCertificate = record;
        schoolProfile = school;
        Text = $"Transfer Certificate {certificateId}";
        restoreCourse.Text = LocalQuery.Text(record, "course");
        restoreSection.Text = LocalQuery.Text(record, "section");
        restore.Enabled = LocalQuery.Text(record, "is_duplicate") != "1";
        duplicate.Enabled = restore.Enabled && LocalQuery.Text(record, "status") == "issued";
        print.Enabled = LocalQuery.Text(record, "status") == "issued";
        string state = LocalQuery.Text(record, "status");
        editDraft.Enabled = state is "draft" or "issued";
        editDraft.Text = state == "issued" ? "Correct Issued TC" : "Edit Draft";
        (string Key, string Label)[] fields =
        [
            ("certificate_id", "Certificate ID"), ("status", "Status"), ("original_certificate_id", "Original certificate ID"),
            ("stud_id", "Student ID"), ("stud_name", "Student name"), ("admn_no", "Admission number"),
            ("course", "Class"), ("section", "Section"), ("academic_year", "Academic year"),
            ("father_name", "Father's name"), ("mother_name", "Mother's name"), ("dob", "Date of birth"),
            ("doj", "Date of joining"), ("date_of_leaving", "Date of leaving"), ("issue_date", "Issue date"),
            ("reason_for_leaving", "Reason for leaving"), ("fees_paid", "Fees paid"), ("conduct", "Conduct"),
            ("issued_by", "Issued by"), ("issued_at", "Issued at"), ("batch_id", "Batch ID"), ("remarks", "Remarks"),
            ("collected_by", "Collected by"), ("collected_mobile", "Collector mobile number"),
            ("collected_relation", "Collector relationship"), ("attachment_name", "Attachment name"), ("attachment_note", "Attachment note")
        ];
        foreach (var (key, label) in fields)
            if (record.Table.Columns.Contains(key))
                details.Rows.Add(label, LocalQuery.Text(record, key));
        changesGrid.DataSource = history;
        printsGrid.DataSource = prints;
        changesEmpty.Visible = history.Rows.Count == 0;
        printsEmpty.Visible = prints.Rows.Count == 0;
    }

    private void PrintHeaderChanged(object? sender, EventArgs e)
    {
        bool letterhead = printHeader.SelectedIndex == 1;
        showLogo.Enabled = !letterhead;
        letterheadLabel.Enabled = letterheadSpace.Enabled = letterhead;
    }

    private TransferCertificatePrint.Header CurrentPrintHeader() =>
        new(printHeader.SelectedIndex == 1, schoolProfile, (int)letterheadSpace.Value, showLogo.IsChecked);

    private void EditDraftClicked(object? sender, EventArgs e)
    {
        EditRequested = true;
        DialogResult = DialogResult.OK;
    }

    private void PreviewClicked(object? sender, EventArgs e)
    {
        if (savedCertificate == null) return;
        try { TransferCertificatePrint.ShowPreview(this, savedCertificate, CurrentPrintHeader()); }
        catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or System.ComponentModel.Win32Exception)
        {
            MessageBox.Show(this, error.Message, "Transfer Certificate Print Preview", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private void SavePdfClicked(object? sender, EventArgs e)
    {
        if (savedCertificate == null) return;
        string filename = string.Concat(certificateId.Select(character =>
            Path.GetInvalidFileNameChars().Contains(character) ? '_' : character));
        using var dialog = new SaveFileDialog
        {
            Filter = "PDF files|*.pdf", DefaultExt = "pdf", AddExtension = true,
            FileName = $"Transfer-Certificate-{filename}.pdf"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try { TransferCertificatePrint.SavePdf(dialog.FileName, savedCertificate, CurrentPrintHeader()); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, error.Message, "Transfer Certificate PDF", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private async void PrintClicked(object? sender, EventArgs e)
    {
        if (saving || savedCertificate == null) return;
        try
        {
            if (!TransferCertificatePrint.Print(this, savedCertificate, CurrentPrintHeader())) return;
        }
        catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or System.ComponentModel.Win32Exception)
        {
            MessageBox.Show(this, error.Message, "Transfer Certificate Print", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        saving = true;
        print.Enabled = false;
        try
        {
            printsGrid.DataSource = await TransferCertificatePrint.RecordPrintAsync(certificateId);
            printsEmpty.Visible = false;
            Printed = true;
            Outcome = "Transfer Certificate sent to the printer and print history recorded.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            Outcome = "Print job submitted. Print history could not be refreshed: " + error.Message;
            MessageBox.Show(this, Outcome, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            saving = false;
            print.Enabled = true;
        }
    }

    private async void ApplyClicked(object? sender, EventArgs e)
    {
        if (saving) return;
        bool restoring = sender == restore;
        bool duplicating = sender == duplicate;
        if (reason.Text.Trim().Length == 0)
        {
            actionStatus.Text = "Enter a reason.";
            return;
        }
        var placement = restoring
            ? new TransferCertificateCancellation.Placement(restoreCourse.Text.Trim(), restoreSection.Text.Trim()) : null;
        if (duplicating && duplicateDate.NullableValue == null)
        {
            actionStatus.Text = "Enter the duplicate issue date.";
            return;
        }
        string confirmation = bulkIds.Length > 0
            ? $"Cancel the selected original certificates and their copies, and restore {bulkIds.Length:N0} students to {placement?.Course} / {placement?.Section}?"
            : duplicating ? "Issue a duplicate of this original certificate?" :
                restoring ? "Cancel this certificate and restore the student?" : "Cancel this certificate?";
        if (MessageBox.Show(this, confirmation,
            Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;
        try
        {
            saving = true;
            actions.Enabled = false;
            if (duplicating)
            {
                string id = await TransferCertificateIssue.IssueDuplicateAsync(certificateId, reason.Text,
                    duplicateDate.NullableValue!.Value, duplicateFeeOverride.IsChecked);
                Outcome = $"Duplicate Transfer Certificate {id} issued.";
            }
            else
            {
                int count = await TransferCertificateCancellation.ApplyAsync(bulkIds.Length > 0 ? bulkIds : [certificateId],
                    reason.Text, placement);
                Outcome = bulkIds.Length > 0 ? $"Restored {count:N0} students." :
                    restoring ? "TC cancelled and student restored." : "Transfer Certificate cancelled.";
            }
            saving = false;
            if (!IsDisposed) DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) actionStatus.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) actions.Enabled = true;
        }
    }

    private void DetailsClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving) e.Cancel = true;
    }
}
