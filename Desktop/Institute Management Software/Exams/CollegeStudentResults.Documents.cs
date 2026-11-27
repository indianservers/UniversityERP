using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class CollegeStudentResults
{
    private bool issuingDocument;
    private bool savingCompletionPolicy;
    private bool loadingCompletionPolicy;
    private long? completionCurriculum;
    private int completionRequest;

    private void RegularMemoTermChanged(object? sender, EventArgs e)
    {
        if (issuingDocument || savingCompletionPolicy || terms.SelectedValue is not long selected || history == null || termSubjects == null)
        {
            issueRegularMemo.Enabled = issueConsolidatedMemo.Enabled = memoFormat.Enabled = false;
            return;
        }
        var enrolments = termSubjects.Rows.Cast<DataRow>();
        var curriculum = enrolments.First(row => Convert.ToInt64(row["id"]) == selected)["curriculum_id"];
        var registered = enrolments.Where(row => Equals(row["curriculum_id"], curriculum) && !row.IsNull("subject_id"))
            .Select(row => (Convert.ToInt64(row["id"]), Convert.ToInt64(row["subject_id"]))).ToHashSet();
        var published = history.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "status") == "published" &&
            registered.Contains((Convert.ToInt64(row["enrolment_id"]), Convert.ToInt64(row["subject_id"])))).ToArray();
        issueRegularMemo.Enabled = published.Any(row => Convert.ToInt64(row["enrolment_id"]) == selected &&
            LocalQuery.Text(row, "attempt_type") == "regular");
        issueConsolidatedMemo.Enabled = published.Length > 0;
        memoFormat.Enabled = issueRegularMemo.Enabled || issueConsolidatedMemo.Enabled;
    }

    private async void IssueRegularMemoClicked(object? sender, EventArgs e)
    {
        if (issuingDocument || terms.SelectedValue is not long selected || !issueRegularMemo.Enabled) return;
        await IssueMemoAsync(selected, memoFormat.SelectedIndex == 1, memoMessage);
    }

    private async void IssueConsolidatedMemoClicked(object? sender, EventArgs e)
    {
        if (issuingDocument || terms.SelectedValue is not long selected || !issueConsolidatedMemo.Enabled) return;
        await IssueMemoAsync(selected, memoFormat.SelectedIndex == 1, memoMessage, consolidated: true);
    }

    private DataRow? SelectedPublishedAttempt() => history == null || sitting.SelectedValue is not long id ? null :
        history.Rows.Cast<DataRow>().FirstOrDefault(row => Convert.ToInt64(row["attempt_id"]) == id &&
            LocalQuery.Text(row, "status") == "published");

    private void UpdateAttemptMemoAvailability() =>
        issueAttemptMemo.Enabled = attemptFormat.Enabled = !issuingDocument && !savingCompletionPolicy && SelectedPublishedAttempt() != null;

    private async void IssueAttemptMemoClicked(object? sender, EventArgs e)
    {
        if (issuingDocument || !issueAttemptMemo.Enabled || SelectedPublishedAttempt() is not DataRow selected) return;
        await IssueMemoAsync(Convert.ToInt64(selected["enrolment_id"]), attemptFormat.SelectedIndex == 1,
            message, Convert.ToInt64(selected["attempt_id"]));
    }

    private Task IssueMemoAsync(long selected, bool marks, RadLabel feedback, long? attemptId = null, bool consolidated = false) =>
        IssueDocumentAsync(() => CollegeDocumentIssuance.IssueAsync(studentId, selected, marks, attemptId, consolidated), feedback, "memo");

    private async Task IssueDocumentAsync(Func<Task<DataRow>> issue, RadLabel feedback, string documentType)
    {
        issuingDocument = true;
        terms.Enabled = sitting.Enabled = false;
        completionLayout.Enabled = false;
        RegularMemoTermChanged(this, EventArgs.Empty);
        UpdateAttemptMemoAvailability();
        feedback.Text = $"Issuing {documentType}…";
        try
        {
            var issued = await issue();
            if (IsDisposed) return;
            long id = Convert.ToInt64(issued["id"], CultureInfo.InvariantCulture);
            await LoadDocumentRegister();
            if (IsDisposed) return;
            feedback.Text = $"Issued EX-{id:D7}.";
            OpenDocumentPreview(issued, id);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException or InvalidPrinterException)
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            issuingDocument = false;
            if (!IsDisposed)
            {
                terms.Enabled = sitting.Enabled = true;
                completionLayout.Enabled = completionCurriculum.HasValue && !loadingCompletionPolicy;
                RegularMemoTermChanged(this, EventArgs.Empty);
                UpdateAttemptMemoAvailability();
            }
        }
    }

    private async void CompletionCurriculumChanged(object? sender, EventArgs e)
    {
        var row = terms.SelectedValue is long id ? termSubjects?.Rows.Cast<DataRow>()
            .FirstOrDefault(term => Convert.ToInt64(term["id"]) == id) : null;
        long? curriculum = row == null ? null : Convert.ToInt64(row["curriculum_id"]);
        if (completionCurriculum == curriculum) return;
        completionCurriculum = curriculum;
        int request = ++completionRequest;
        loadingCompletionPolicy = curriculum.HasValue;
        completionLayout.Enabled = false;
        completionTerm.Clear();
        completionCredits.Clear();
        completionApproval.Clear();
        completionMessage.Text = "";
        if (!curriculum.HasValue) return;
        try
        {
            var policy = await CollegeDocumentIssuance.LoadCompletionPolicyAsync(curriculum.Value);
            if (IsDisposed || request != completionRequest) return;
            if (policy != null)
            {
                completionTerm.Text = policy.FinalTerm.ToString(CultureInfo.CurrentCulture);
                completionCredits.Text = policy.MinimumCredits.ToString("0.##", CultureInfo.CurrentCulture);
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && request == completionRequest) completionMessage.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed && request == completionRequest)
            {
                loadingCompletionPolicy = false;
                completionLayout.Enabled = !issuingDocument && !savingCompletionPolicy;
            }
        }
    }

    private async void SaveCompletionPolicyClicked(object? sender, EventArgs e)
    {
        if (!completionLayout.Enabled || completionCurriculum is not long curriculum) return;
        if (!int.TryParse(completionTerm.Text, out int finalTerm) || finalTerm < 1 || finalTerm > 20)
        {
            completionMessage.Text = "Enter a final semester or year from 1 to 20.";
            completionTerm.Focus();
            return;
        }
        if (!decimal.TryParse(completionCredits.Text, NumberStyles.AllowDecimalPoint, CultureInfo.CurrentCulture, out decimal credits)
            || credits <= 0 || credits > 9999 || decimal.Round(credits, 2) != credits)
        {
            completionMessage.Text = "Enter minimum earned credits from 0.01 to 9999 with up to two decimal places.";
            completionCredits.Focus();
            return;
        }
        savingCompletionPolicy = true;
        terms.Enabled = completionLayout.Enabled = false;
        RegularMemoTermChanged(this, EventArgs.Empty);
        UpdateAttemptMemoAvailability();
        completionMessage.Text = "Saving programme completion rules…";
        try
        {
            await CollegeDocumentIssuance.SaveCompletionPolicyAsync(curriculum, new(finalTerm, credits));
            if (!IsDisposed) completionMessage.Text = "Programme completion rules saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) completionMessage.Text = error.Message;
        }
        finally
        {
            savingCompletionPolicy = false;
            if (!IsDisposed)
            {
                terms.Enabled = completionLayout.Enabled = true;
                RegularMemoTermChanged(this, EventArgs.Empty);
                UpdateAttemptMemoAvailability();
            }
        }
    }

    private async void IssueProvisionalClicked(object? sender, EventArgs e)
    {
        if (!completionLayout.Enabled || terms.SelectedValue is not long selected) return;
        string approval = completionApproval.Text.Trim();
        if (approval.Length == 0)
        {
            completionMessage.Text = "Record the completion approval or reference before issuing.";
            completionApproval.Focus();
            return;
        }
        await IssueDocumentAsync(() => CollegeDocumentIssuance.IssueProvisionalAsync(studentId, selected, approval),
            completionMessage, "provisional certificate");
    }

    private async Task LoadDocumentRegister()
    {
        try
        {
            var entries = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "college_document_issues", "id").ConfigureAwait(false))
                    return new DataTable();
                return await LocalQuery.ReadAsync(db, """
                    SELECT id,kind,issued_at,issued_by FROM college_document_issues
                    WHERE BINARY student_id=BINARY @student ORDER BY id DESC
                    """, ("student", studentId)).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            var table = new DataTable();
            table.Columns.Add("Document number");
            table.Columns.Add("Type");
            table.Columns.Add("Issued on", typeof(DateTime));
            table.Columns.Add("Issued by");
            table.Columns.Add("Issue ID", typeof(long));
            foreach (DataRow row in entries.Rows)
            {
                string kind = LocalQuery.Text(row, "kind");
                string title = kind switch
                {
                    "regular" => "Semester / annual memo",
                    "attempt" => "Examination attempt memo",
                    "consolidated" => "Consolidated memo",
                    "provisional" => "Provisional certificate",
                    _ => kind
                };
                long id = Convert.ToInt64(row["id"], CultureInfo.InvariantCulture);
                table.Rows.Add($"EX-{id:D7}", title, row["issued_at"], row["issued_by"], id);
            }
            documentRegister.DataSource = table;
            documentRegister.Columns["Issue ID"].IsVisible = false;
            documentMessage.Text = entries.Rows.Count == 0 ? "No issued documents for this student." : "";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) documentMessage.Text = error.Message;
        }
    }

    private void DocumentSelectionChanged(object? sender, CurrentRowChangedEventArgs e) =>
        reprintDocument.Enabled = e.CurrentRow is GridViewDataRowInfo;

    private async void ReprintDocumentClicked(object? sender, EventArgs e)
    {
        if (documentRegister.CurrentRow is not GridViewDataRowInfo row || row.Cells["Issue ID"].Value is not long id)
            return;
        reprintDocument.Enabled = false;
        documentRegister.Enabled = false;
        try
        {
            var entries = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT id,kind,issued_at,issued_by,snapshot FROM college_document_issues
                WHERE id=@id AND BINARY student_id=BINARY @student
                """, ("id", id), ("student", studentId)));
            if (IsDisposed) return;
            if (entries.Rows.Count == 0)
                throw new InvalidOperationException("Issued document not found.");
            OpenDocumentPreview(entries.Rows[0], id);
            documentMessage.Text = $"Opened EX-{id:D7}.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException or InvalidPrinterException)
        {
            if (!IsDisposed) documentMessage.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                documentRegister.Enabled = true;
                reprintDocument.Enabled = documentRegister.CurrentRow is GridViewDataRowInfo;
            }
        }
    }

    private void OpenDocumentPreview(DataRow issued, long id)
    {
        using var print = CollegeIssuedDocument.Create(issued);
        using var preview = new PrintPreviewDialog
        {
            Document = print,
            Text = $"Issued document EX-{id:D7}",
            Width = 900,
            Height = 700
        };
        preview.ShowDialog(this);
    }
}
