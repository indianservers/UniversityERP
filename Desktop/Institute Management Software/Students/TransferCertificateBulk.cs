using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class TransferCertificate
{
    private string bulkScope = "";
    private string bulkSectionScope = "";
    private string bulkRequestId = "";
    private bool bulkBusy;
    private string bulkOutputId = "";
    private string bulkReviewedYear = "";
    private int bulkFeeReviewVersion;

    private static void InitializePrintFields(RadCheckedDropDownList control)
    {
        foreach (var (key, label) in TransferCertificatePrint.OptionalFields)
        {
            var item = new RadCheckedListDataItem(label) { Value = key };
            control.Items.Add(item);
            item.Checked = true;
        }
    }

    private void BulkDuplicatesChanged(object? sender, StateChangedEventArgs e)
    {
        bulkDuplicateReason.Enabled = bulkDuplicates.IsChecked;
        RefreshBulkEligibility(sender, e);
    }

    private void RefreshBulkEligibility(object? sender, EventArgs e)
    {
        if (!bulkBusy) UpdateBulkEligibility();
    }

    private void BulkInclusionChanged(object? sender, GridViewCellEventArgs e)
    {
        if (!bulkBusy && e.Column.Name == "Include") UpdateBulkEligibility();
    }

    private HashSet<DataRow> IncludedBulkStudents() => bulkStudents.Rows
        .Where(row => row.Cells["Include"].Value is true)
        .Select(row => row.DataBoundItem).OfType<DataRowView>().Select(row => row.Row).ToHashSet();

    private async void BulkYearChanged(object? sender, EventArgs e)
    {
        int version = ++bulkFeeReviewVersion;
        if (bulkBusy || bulkStudents.DataSource is not DataTable roster || roster.Rows.Count == 0) return;
        UpdateBulkEligibility();
        string year = bulkYear.Text.Trim();
        if (year == bulkReviewedYear) return;
        string course = bulkScope;
        string section = bulkSectionScope;
        try
        {
            await Task.Delay(350);
            if (!CurrentReview()) return;
            using var refreshed = await ReadBulkRosterAsync(course, section, year);
            if (!CurrentReview()) return;
            var currentFees = refreshed.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "Stud_ID"));
            foreach (DataRow row in roster.Rows)
            {
                var latest = currentFees[LocalQuery.Text(row, "Stud_ID")].FirstOrDefault();
                row["FeeDue"] = latest?["FeeDue"] ?? 0;
                row["BlockFee"] = latest?["BlockFee"] ?? 0;
                row["IdentityIssue"] = latest?["IdentityIssue"] ?? "Student is no longer in the active roster";
            }
            bulkReviewedYear = year;
            UpdateBulkEligibility();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (CurrentReview()) bulkEligibility.Text = "Fee review refresh failed. Load students to retry.";
        }

        bool CurrentReview() => !IsDisposed && version == bulkFeeReviewVersion &&
            ReferenceEquals(roster, bulkStudents.DataSource);
    }

    private void UpdateBulkEligibility()
    {
        if (bulkStudents.DataSource is not DataTable roster || roster.Rows.Count == 0) return;
        var selected = IncludedBulkStudents();
        var leaving = bulkLeaving.NullableValue?.Date;
        var application = bulkApplication.NullableValue?.Date;
        var issued = bulkDate.NullableValue?.Date;
        bool yearChanged = bulkReviewedYear != bulkYear.Text.Trim();
        bool missing = string.IsNullOrWhiteSpace(bulkYear.Text) || string.IsNullOrWhiteSpace(bulkReason.Text) ||
            leaving == null || application == null || issued == null;
        int eligible = 0;
        foreach (DataRow row in roster.Rows)
        {
            string issue = LocalQuery.Text(row, "IdentityIssue");
            if (!selected.Contains(row)) issue = "Excluded";
            else if (issue.Length == 0)
            {
                bool original = LocalQuery.Text(row, "Original").Length > 0;
                if (original && !bulkDuplicates.IsChecked) issue = "Original already issued";
                else if (original && string.IsNullOrWhiteSpace(bulkDuplicateReason.Text)) issue = "Enter a duplicate reason";
                else if (!yearChanged && LocalQuery.Amount(row, "BlockFee") != 0 &&
                    !bulkAllowFeeDue.IsChecked && LocalQuery.Amount(row, "FeeDue") > 0) issue = "Pending fees block issuance";
                else if (missing) issue = "Enter the batch year, dates and reason";
                else if (issued < leaving || issued < application) issue = "Review the batch date order";
                else if (!DateTime.TryParse(LocalQuery.Text(row, "Birth"), out var birth) ||
                    !DateTime.TryParse(LocalQuery.Text(row, "Joined"), out var joined) ||
                    birth > joined || joined > leaving) issue = "Review birth, admission and leaving dates";
                else if (yearChanged && LocalQuery.Amount(row, "BlockFee") != 0 && !bulkAllowFeeDue.IsChecked)
                    issue = "Checking fees for this year";
            }
            if (issue.Length == 0) eligible++;
            row["Review"] = issue.Length == 0 ? "Ready to issue" : issue;
        }
        bulkEligibility.Text = $"{eligible:N0} eligible · {roster.Rows.Count - selected.Count:N0} excluded · {selected.Count - eligible:N0} need attention";
    }

    private void BulkCourseChanged(object? sender, EventArgs e)
    {
        string course = Choice(bulkCourse);
        bulkSection.Items.Clear();
        bulkSection.Items.Add("Whole Class");
        foreach (string section in scopes.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "Course") == course)
            .Select(row => LocalQuery.Text(row, "Section")).Where(section => section.Length > 0).Distinct())
            bulkSection.Items.Add(section);
        bulkSection.SelectedIndex = 0;
        ClearBulkReview(sender, e);
    }

    private void ClearBulkReview(object? sender, EventArgs e)
    {
        bulkRequestId = "";
        bulkFeeReviewVersion++;
        bulkStudents.DataSource = null;
        bulkResults.DataSource = null;
        bulkTabs.SelectedPage = bulkReviewPage;
        bulkOutputId = "";
        bulkPrint.Enabled = bulkDownload.Enabled = false;
        bulkIssue.Enabled = false;
        bulkEligibility.Text = "";
        bulkFeedback.Text = "Load students for the selected class and section.";
    }

    private async void LoadBulkClicked(object? sender, EventArgs e) => await LoadBulkRosterAsync();

    private async void ViewBulkPopupClicked(object? sender, EventArgs e)
    {
        if (bulkBusy) return;
        if (bulkStudents.DataSource is not DataTable { Rows.Count: > 0 }) await LoadBulkRosterAsync();
        if (IsDisposed || bulkStudents.DataSource is not DataTable { Rows.Count: > 0 } roster) return;
        using var dialog = new TransferCertificateRoster();
        dialog.LoadRoster(roster, bulkScope, bulkSectionScope);
        dialog.ShowDialog(this);
    }

    private async Task LoadBulkRosterAsync()
    {
        if (bulkBusy) return;
        string course = Choice(bulkCourse);
        string section = Choice(bulkSection);
        if (course.Length == 0)
        {
            bulkFeedback.Text = "Select a class or course.";
            return;
        }
        ClearBulkReview(null, EventArgs.Empty);
        bulkBusy = true;
        bulkOptions.Enabled = false;
        string year = bulkYear.Text.Trim();
        try
        {
            var roster = await ReadBulkRosterAsync(course, section, year);
            if (IsDisposed) return;
            if (roster.Rows.Count == 5000)
            {
                bulkFeedback.Text = "Class exceeds 4,999 students. Load one section at a time.";
                return;
            }
            bulkScope = course;
            bulkSectionScope = section;
            bulkReviewedYear = year;
            bulkRequestId = Guid.NewGuid().ToString("N");
            foreach (string column in new[] { "FeeDue", "BlockFee", "IdentityIssue" })
                roster.Columns[column]!.ReadOnly = false;
            // The in-memory review can also describe students removed from the active roster.
            roster.Columns["IdentityIssue"]!.MaxLength = -1;
            roster.Columns.Add("Review", typeof(string));
            var include = roster.Columns.Add("Include", typeof(bool));
            foreach (DataRow row in roster.Rows) row[include] = true;
            bulkStudents.DataSource = roster;
            UpdateBulkEligibility();
            bulkIssue.Enabled = roster.Rows.Count > 0;
            bulkFeedback.Text = roster.Rows.Count == 0 ? "No students found for selected class/section." :
                $"{roster.Rows.Count:N0} students loaded. Uncheck Include to exclude a student.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) bulkFeedback.Text = error.Message;
        }
        finally
        {
            bulkBusy = false;
            if (!IsDisposed) bulkOptions.Enabled = true;
        }
    }

    private static Task<DataTable> ReadBulkRosterAsync(string course, string section, string year) =>
    LocalQuery.RunAsync(async db =>
    {
        string active = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false)
            ? "AND COALESCE(s.Deactive,0)=0" : "";
        await TransferCertificateSchema.EnsureAsync(db).ConfigureAwait(false);
        bool fees = await LocalQuery.HasColumnAsync(db, "fees_studentfeesstructure", "Amount").ConfigureAwait(false) &&
            await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Amount_Paid").ConfigureAwait(false);
        string feeYear = year.Length > 0 ? "@year" : """
            (SELECT MAX(a.AcademicYear) FROM fees_studentfeesstructure a WHERE a.Stud_ID=s.Stud_ID)
            """;
        string due = fees ? $"""
            GREATEST(0,COALESCE((SELECT SUM(f.Amount) FROM fees_studentfeesstructure f
                WHERE f.Stud_ID=s.Stud_ID AND f.AcademicYear={feeYear}),0)
            - COALESCE((SELECT SUM(p.Amount_Paid) FROM fees_feestransactions p
                WHERE p.Stud_ID=s.Stud_ID AND p.AcademicYear={feeYear}),0))
            """ : "0";
        string birth = await LocalQuery.HasColumnAsync(db, "studfulldetails", "DOB").ConfigureAwait(false) ? "s.DOB" : "NULL";
        string joined = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Doj").ConfigureAwait(false) ? "s.Doj" : "NULL";
        return await LocalQuery.ReadAsync(db, $"""
            SELECT s.Stud_ID,s.Stud_Name,s.AdmnNo,s.Course,s.Section,s.Father_Name,{due} AS FeeDue,
                COALESCE(original.certificate_id,'') AS Original,
                CASE WHEN original.certificate_id IS NULL THEN 'Not issued'
                    ELSE CONCAT('Issued ',COALESCE(original.issue_date,'')) END AS IssueStatus,
                CASE WHEN NULLIF(TRIM(s.Stud_Name),'') IS NULL OR NULLIF(TRIM(s.AdmnNo),'') IS NULL OR {birth} IS NULL OR {joined} IS NULL
                    THEN 'Missing identity or dates' ELSE '' END AS IdentityIssue,
                {birth} AS Birth,{joined} AS Joined,
                COALESCE((SELECT block_fee_dues FROM transfer_certificate_settings WHERE id=1),0) AS BlockFee
            FROM studfulldetails s
            LEFT JOIN transfer_certificate_records original ON original.certificate_id=(
                SELECT r.certificate_id FROM transfer_certificate_records r WHERE r.stud_id=s.Stud_ID
                    AND r.status='issued' AND COALESCE(r.is_duplicate,0)=0 ORDER BY r.issued_at,r.certificate_id LIMIT 1)
            WHERE s.Course=@course AND (@section='' OR s.Section=@section) {active}
            ORDER BY s.Section,s.Stud_Name,s.Stud_ID LIMIT 5000
            """, ("course", course), ("section", section), ("year", year)).ConfigureAwait(false);
    });

    private async void IssueBulkClicked(object? sender, EventArgs e)
    {
        if (bulkBusy || bulkRequestId.Length == 0) return;
        bulkStudents.EndEdit();
        var selected = IncludedBulkStudents().Select(row => LocalQuery.Text(row, "Stud_ID")).ToArray();
        var excluded = bulkStudents.Rows.Where(row => row.Cells["Include"].Value is false)
            .Select(row => row.DataBoundItem).OfType<DataRowView>()
            .Select(row => LocalQuery.Text(row.Row, "Stud_ID")).ToArray();
        if (selected.Length == 0 || string.IsNullOrWhiteSpace(bulkYear.Text) || string.IsNullOrWhiteSpace(bulkReason.Text) ||
            bulkLeaving.NullableValue == null || bulkApplication.NullableValue == null || bulkDate.NullableValue == null)
        {
            bulkFeedback.Text = "Select students and enter the academic year, dates and reason for leaving.";
            return;
        }
        if (bulkDate.NullableValue?.Date < bulkLeaving.NullableValue?.Date ||
            bulkDate.NullableValue?.Date < bulkApplication.NullableValue?.Date)
        {
            bulkFeedback.Text = "The certificate date must be on or after the leaving and application dates.";
            return;
        }
        string duplicateReason = bulkDuplicates.IsChecked ? bulkDuplicateReason.Text.Trim() : "";
        if (bulkDuplicates.IsChecked && duplicateReason.Length == 0)
        {
            bulkFeedback.Text = "Enter a reason for generating duplicate certificates.";
            return;
        }
        if (MessageBox.Show(this, $"Issue certificates for {selected.Length:N0} selected students? Original issues will mark students inactive.",
            "Bulk Issue TC", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        bulkBusy = true;
        bulkOptions.Enabled = bulkStudents.Enabled = false;
        try
        {
            var request = new TransferCertificateIssue.Request("", bulkYear.Text.Trim(), BatchText(bulkClassLeft, bulkScope),
                bulkReason.Text.Trim(), bulkConduct.Text.Trim(),
                bulkLeaving.NullableValue?.Date, bulkApplication.NullableValue?.Date, bulkDate.NullableValue?.Date,
                bulkAllowFeeDue.IsChecked, false, "", false, "")
            {
                BatchDuplicateReason = duplicateReason,
                BatchClassJoined = bulkClassJoined.Text.Trim(),
                BatchPromotion = BatchText(bulkPromotion, "YES"),
                BatchFeesPaid = BatchText(bulkFeesPaid, "YES"),
                BatchSubjects = bulkSubjects.Text.Trim(),
                BatchNote = bulkNote.Text.Trim(),
                BatchExcludedStudents = excluded,
                HiddenPrintFields = HiddenPrintOptions(bulkPrintFields)
            };
            var result = await TransferCertificateIssue.IssueBatchAsync(bulkRequestId, bulkScope, bulkSectionScope, selected, request);
            if (IsDisposed) return;
            bulkFeedback.Text = $"Batch {result.Id} · Issued {result.Issued:N0} · Skipped {result.Skipped:N0}";
            bulkResults.DataSource = result.Rows;
            bulkOutputId = result.Id;
            bulkPrint.Enabled = bulkDownload.Enabled = result.Issued > 0;
            bulkTabs.SelectedPage = bulkResultsPage;
            bulkIssue.Enabled = false;
            await ReloadAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) bulkFeedback.Text = error.Message;
        }
        finally
        {
            bulkBusy = false;
            if (!IsDisposed) bulkOptions.Enabled = bulkStudents.Enabled = true;
        }
    }

    private static string BatchText(RadTextBox field, string fallback) =>
        string.IsNullOrWhiteSpace(field.Text) ? fallback : field.Text.Trim();

    private void PrintBulkClicked(object? sender, EventArgs e) => OutputBulkAsync(print: true);

    private void DownloadBulkClicked(object? sender, EventArgs e) => OutputBulkAsync(print: false);

    private async void PrintExistingBulkClicked(object? sender, EventArgs e)
    {
        if (bulkBusy) return;
        string course = Choice(bulkCourse);
        string section = Choice(bulkSection);
        if (course.Length == 0)
        {
            bulkFeedback.Text = "Select a class before printing existing duplicate copies.";
            return;
        }
        bulkBusy = true;
        bulkOptions.Enabled = false;
        try
        {
            var data = await LocalQuery.RunAsync(async db =>
            {
                await TransferCertificateSchema.EnsureAsync(db).ConfigureAwait(false);
                return await LocalQuery.ReadAsync(db, """
                    SELECT CONCAT(certificate_id,'-PRINT-DUP') AS certificate_id, certificate_id AS original_certificate_id, 1 AS is_duplicate,
                        stud_id,stud_name,admn_no,course,section,father_name,mother_name,dob,doj,nationality,religion,
                        caste_category,academic_year,class_joined,class_left,date_of_leaving,tc_application_date,issue_date,
                        reason_for_leaving,qualified_for_promotion,fees_paid,conduct,subjects,attendance,duplicate_reason,
                        mother_tongue,medium_instruction,languages_part1,languages_part2,optional_part3,college_name_place,
                        checked_by,principal_label,note_text,remarks,status,print_options_json,dob_words,
                        parent_guardian_mother_name,guardian_name,nationality_religion,abilities,
                        first_admitted_class_year,qualified_study_next_class,eligible_university_course,scholarship,
                        scholarship_details,concession,concession_details,identification_mark_1,identification_mark_2,
                        collected_by,collected_relation
                    FROM transfer_certificate_records
                    WHERE status='issued' AND COALESCE(is_duplicate,0)=0 AND course=@course AND (@section='' OR section=@section)
                    ORDER BY issued_at DESC, certificate_id DESC LIMIT 500
                    """, ("course", course), ("section", section)).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            var copies = data.Rows.Cast<DataRow>().ToArray();
            if (copies.Length == 0)
            {
                bulkFeedback.Text = "No original issued TC records found for this class or section.";
                return;
            }
            var header = await LoadBulkHeaderAsync();
            if (IsDisposed) return;
            TransferCertificatePrint.ShowPreview(this, copies, owner =>
            {
                try
                {
                    if (TransferCertificatePrint.Print(owner, copies, header))
                        bulkFeedback.Text = $"Sent {copies.Length:N0} duplicate copies to the printer.";
                }
                catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or System.ComponentModel.Win32Exception)
                {
                    MessageBox.Show(owner, error.Message, "Transfer Certificate Print", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }, header);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is
            System.Drawing.Printing.InvalidPrinterException or System.ComponentModel.Win32Exception)
        {
            if (!IsDisposed) bulkFeedback.Text = error.Message;
        }
        finally
        {
            bulkBusy = false;
            if (!IsDisposed) bulkOptions.Enabled = true;
        }
    }

    private async void OutputBulkAsync(bool print)
    {
        if (bulkBusy || bulkOutputId.Length == 0) return;
        string batchId = bulkOutputId;
        bulkBusy = true;
        bulkOptions.Enabled = bulkPrint.Enabled = bulkDownload.Enabled = false;
        try
        {
            var data = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT * FROM transfer_certificate_records WHERE batch_id=@batch AND status='issued'
                ORDER BY Section,stud_name,stud_id,certificate_id
                """, ("batch", batchId)));
            if (IsDisposed) return;
            var certificates = data.Rows.Cast<DataRow>().ToArray();
            if (certificates.Length == 0)
            {
                bulkFeedback.Text = "This batch has no currently issued certificates.";
                return;
            }
            var header = await LoadBulkHeaderAsync();
            if (IsDisposed) return;
            if (print)
            {
                if (!TransferCertificatePrint.Print(this, certificates, header)) return;
                bulkFeedback.Text = "Batch sent to printer. Recording print history…";
                try
                {
                    await TransferCertificatePrint.RecordBatchPrintAsync(certificates.Select(row => LocalQuery.Text(row, "certificate_id")).ToArray());
                }
                catch (Exception error) when (LocalQuery.IsConnectionError(error))
                {
                    if (!IsDisposed) bulkFeedback.Text = "Batch sent to printer. Print history failed: " + error.Message;
                    return;
                }
                if (!IsDisposed) bulkFeedback.Text = $"Printed {certificates.Length:N0} certificates and recorded print history.";
            }
            else
            {
                using var dialog = new SaveFileDialog
                {
                    Filter = "PDF files|*.pdf", DefaultExt = "pdf", AddExtension = true,
                    FileName = $"Transfer-Certificate-Batch-{batchId}.pdf"
                };
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                TransferCertificatePrint.SavePdf(dialog.FileName, certificates, header);
                bulkFeedback.Text = $"Saved {certificates.Length:N0} certificates to PDF.";
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is IOException or UnauthorizedAccessException
            or System.Drawing.Printing.InvalidPrinterException or System.ComponentModel.Win32Exception)
        {
            if (!IsDisposed) bulkFeedback.Text = error.Message;
        }
        finally
        {
            bulkBusy = false;
            if (!IsDisposed) bulkOptions.Enabled = bulkPrint.Enabled = bulkDownload.Enabled = true;
        }
    }

    private async Task<TransferCertificatePrint.Header> LoadBulkHeaderAsync()
    {
        if (bulkHeader.SelectedIndex == 1) return new(true, null);
        var school = await LocalQuery.RunAsync(TransferCertificatePrint.ReadSchoolAsync);
        return new(false, school);
    }
}
