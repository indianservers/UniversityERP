using System.Data;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class TransferCertificate : RadForm
{
    private bool loading;
    private bool searchingStudents;
    private int candidateVersion;
    private string editingDraftId = "";
    private string editingStudent = "";
    private bool correctingIssued;

    private async void IssueOriginalClicked(object? sender, EventArgs e)
    {
        bool draft = sender == saveDraft;
        if (correctingIssued && string.IsNullOrWhiteSpace(correctionReason.Text))
        {
            issueFeedback.Text = "Enter a correction reason.";
            return;
        }
        DateTime? leaving = leavingDate.NullableValue?.Date;
        DateTime? application = applicationDate.NullableValue?.Date;
        DateTime? issued = certificateDate.NullableValue?.Date;
        string student = editingDraftId.Length > 0 ? editingStudent : studentPicker.SelectedValue as string ?? "";
        if (student.Length == 0 ||
            !draft && (leaving == null || application == null || issued == null))
        {
            issueFeedback.Text = draft ? "Select a student." : "Select a student and enter the leaving, application and issue dates.";
            return;
        }
        if (!draft && MessageBox.Show(this, correctingIssued ? "Save the correction to this issued certificate?" :
            "Issue the original Transfer Certificate and mark this student inactive?",
            "Issue Transfer Certificate", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        issueLayout.Enabled = false;
        try
        {
            string id = await TransferCertificateIssue.IssueAsync(new(student, issueYear.Text.Trim(), classLeft.Text.Trim(),
                leavingReason.Text.Trim(), conduct.Text.Trim(), leaving, application, issued, allowFeeDue.IsChecked, draft, editingDraftId,
                correctingIssued, correctionReason.Text.Trim())
            {
                HiddenPrintFields = HiddenPrintOptions(issuePrintFields),
                AdmissionDate = admissionDate.NullableValue?.Date,
                CasteCategory = casteCategory.Text.Trim(),
                IndividualFields = IndividualCertificateFields.ToDictionary(entry => entry.Key, entry => entry.Value.Text.Trim())
            });
            if (IsDisposed) return;
            issueFeedback.Text = correctingIssued ? $"Transfer Certificate {id} corrected." :
                draft ? $"Transfer Certificate draft {id} saved." : $"Transfer Certificate {id} issued.";
            ResetIssueEditor(this, EventArgs.Empty);
            await ReloadAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) issueFeedback.Text = error.Message;
        }
        finally { if (!IsDisposed) issueLayout.Enabled = true; }
    }

    private void ResumeDraft(DataRow saved)
    {
        ++candidateVersion;
        editingDraftId = LocalQuery.Text(saved, "certificate_id");
        editingStudent = LocalQuery.Text(saved, "stud_id");
        correctingIssued = LocalQuery.Text(saved, "status") == "issued";
        studentQuery.Enabled = findStudent.Enabled = studentPicker.Enabled = false;
        candidateStatus.Text = correctingIssued ? $"Correcting issued certificate {editingDraftId}" : $"Editing draft {editingDraftId}";
        candidatePlacement.Text = LocalQuery.Text(saved, "stud_name");
        candidateCertificate.Text = candidateFees.Text = candidateAttendance.Text = "";
        issueFeedback.Text = "";
        issueYear.Text = LocalQuery.Text(saved, "academic_year");
        classLeft.Text = LocalQuery.Text(saved, "class_left");
        conduct.Text = LocalQuery.Text(saved, "conduct");
        leavingReason.Text = LocalQuery.Text(saved, "reason_for_leaving");
        foreach (var entry in IndividualCertificateFields)
            entry.Value.Text = saved.Table.Columns.Contains(entry.Key) ? LocalQuery.Text(saved, entry.Key) : "";
        SetPrintOptions(issuePrintFields, saved.Table.Columns.Contains("print_options_json") ?
            LocalQuery.Text(saved, "print_options_json") : "");
        leavingDate.NullableValue = SavedDate("date_of_leaving");
        admissionDate.NullableValue = SavedDate("doj");
        casteCategory.Text = saved.Table.Columns.Contains("caste_category") ? LocalQuery.Text(saved, "caste_category") : "";
        applicationDate.NullableValue = SavedDate("tc_application_date");
        certificateDate.NullableValue = SavedDate("issue_date");
        allowFeeDue.IsChecked = false;
        correctionReason.Clear();
        correctionReason.Visible = correctingIssued;
        saveDraft.Enabled = !correctingIssued;
        issueOriginal.Text = correctingIssued ? "Save Correction" : "Issue Original TC";
        workspaceTabs.SelectedPage = issuePage;
        issueSections.SelectedPage = issueCorePage;

        DateTime? SavedDate(string field) => saved.Table.Columns.Contains(field) &&
            DateTime.TryParse(LocalQuery.Text(saved, field), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var date) ? date.Date : null;
    }

    private void ResetIssueEditor(object? sender, EventArgs e)
    {
        editingDraftId = editingStudent = "";
        correctingIssued = false;
        studentQuery.Enabled = findStudent.Enabled = studentPicker.Enabled = true;
        studentPicker.DataSource = null;
        candidateStatus.Text = "";
        CandidateChanged(this, EventArgs.Empty);
        issueYear.Clear();
        classLeft.Clear();
        leavingReason.Clear();
        conduct.Clear();
        admissionDate.NullableValue = null;
        casteCategory.Clear();
        foreach (var entry in IndividualCertificateFields) entry.Value.Clear();
        SetPrintOptions(issuePrintFields, "");
        leavingDate.NullableValue = applicationDate.NullableValue = certificateDate.NullableValue = null;
        allowFeeDue.IsChecked = false;
        correctionReason.Clear();
        correctionReason.Visible = false;
        saveDraft.Enabled = true;
        issueOriginal.Text = "Issue Original TC";
        issueSections.SelectedPage = issueCorePage;
    }
    private DataTable scopes = new();

    private Dictionary<string, RadTextBox> IndividualCertificateFields => new()
    {
        ["class_joined"] = classJoined,
        ["qualified_for_promotion"] = promotion,
        ["fees_paid"] = feesPaid,
        ["subjects"] = subjects,
        ["attendance"] = attendance,
        ["abilities"] = abilities,
        ["note_text"] = certificateNote,
        ["remarks"] = remarks,
        ["collected_by"] = collectedBy,
        ["collected_mobile"] = collectedMobile,
        ["collected_relation"] = collectedRelation,
        ["attachment_name"] = attachmentName,
        ["attachment_note"] = attachmentNote,
        ["guardian_name"] = guardianName,
        ["parent_guardian_mother_name"] = parentGuardianNames,
        ["nationality_religion"] = nationalityReligion,
        ["dob_words"] = dateOfBirthWords,
        ["college_name_place"] = collegeNamePlace,
        ["mother_tongue"] = motherTongue,
        ["medium_instruction"] = mediumInstruction,
        ["languages_part1"] = languagesPartOne,
        ["languages_part2"] = languagesPartTwo,
        ["optional_part3"] = optionalPartThree,
        ["first_admitted_class_year"] = firstAdmittedClassYear,
        ["qualified_study_next_class"] = nextClassEligibility,
        ["eligible_university_course"] = universityEligibility,
        ["scholarship"] = scholarship,
        ["scholarship_details"] = scholarshipDetails,
        ["concession"] = concession,
        ["concession_details"] = concessionDetails,
        ["identification_mark_1"] = identificationMarkOne,
        ["identification_mark_2"] = identificationMarkTwo,
        ["checked_by"] = checkedBy,
        ["principal_label"] = principalLabel,
    };

    public TransferCertificate()
    {
        InitializeComponent();
        InitializePrintFields(issuePrintFields);
        InitializePrintFields(bulkPrintFields);
    }

    private static string[] HiddenPrintOptions(RadCheckedDropDownList control) =>
        control.Items.Cast<RadCheckedListDataItem>().Where(item => !item.Checked).Select(item => (string)item.Value).ToArray();

    private static void SetPrintOptions(RadCheckedDropDownList control, string json)
    {
        var options = TransferCertificatePrint.ReadPrintOptions(json);
        foreach (var item in control.Items.Cast<RadCheckedListDataItem>())
            item.Checked = !options.TryGetValue((string)item.Value, out bool show) || show;
    }

    private async void Opened(object? sender, EventArgs e)
    {
        try
        {
            scopes = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT c.Course, COALESCE(s.Section, '') AS Section
                FROM primarydata_courses c LEFT JOIN primarydata_sections s ON s.Course=c.Course
                WHERE c.`Show`=1 ORDER BY c.Course, s.Section
                """));
            if (IsDisposed) return;
            course.Items.Add("All Classes");
            foreach (string value in scopes.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Course")).Distinct())
            {
                course.Items.Add(value);
                bulkCourse.Items.Add(value);
            }
            course.SelectedIndex = 0;
            bulkCourse.SelectedIndex = 0;
            await ReloadAsync();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
    }

    private void CourseChanged(object? sender, EventArgs e)
    {
        section.Items.Clear();
        section.Items.Add("All Sections");
        string selected = Choice(course);
        foreach (string value in scopes.Rows.Cast<DataRow>()
            .Where(row => selected.Length == 0 || LocalQuery.Text(row, "Course") == selected)
            .Select(row => LocalQuery.Text(row, "Section")).Where(value => value.Length > 0).Distinct())
            section.Items.Add(value);
        section.SelectedIndex = 0;
    }

    private async void LoadClicked(object? sender, EventArgs e) => await ReloadAsync();

    private async void SearchStudentsClicked(object? sender, EventArgs e)
    {
        if (searchingStudents) return;
        searchingStudents = true;
        findStudent.Enabled = false;
        try
        {
            string term = studentQuery.Text.Trim();
            var matches = await LocalQuery.RunAsync(async db =>
            {
                bool hasInactive = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
                string activeFilter = hasInactive ? "AND COALESCE(Deactive,0)=0" : "";
                return await LocalQuery.ReadAsync(db, $"""
                    SELECT Stud_ID, Stud_Name, Father_Name, AdmnNo, Course, Section
                    FROM studfulldetails
                    WHERE (@term='' OR Stud_ID LIKE @like OR Stud_Name LIKE @like OR AdmnNo LIKE @like OR Father_Name LIKE @like)
                        {activeFilter}
                    ORDER BY Course, Section, Stud_Name, Stud_ID LIMIT 40
                    """, ("term", term), ("like", $"%{term}%")).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            studentPicker.DataSource = matches;
            studentPicker.SelectedIndex = matches.Rows.Count == 1 ? 0 : -1;
            candidateStatus.Text = matches.Rows.Count == 0 ? "No active students found." :
                $"{matches.Rows.Count:N0} matching students. Select a student to review their placement.";
            CandidateChanged(this, EventArgs.Empty);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) candidateStatus.Text = error.Message;
        }
        finally
        {
            searchingStudents = false;
            if (!IsDisposed) findStudent.Enabled = true;
        }
    }

    private async void CandidateChanged(object? sender, EventArgs e)
    {
        int version = ++candidateVersion;
        candidateCertificate.Text = "";
        candidateFees.Text = "";
        candidateAttendance.Text = "";
        if (studentPicker.SelectedItem is not GridViewRowInfo { DataBoundItem: DataRowView selected })
        {
            candidatePlacement.Text = "";
            return;
        }
        candidatePlacement.Text = $"{LocalQuery.Text(selected.Row, "Stud_Name")} · {LocalQuery.Text(selected.Row, "Course")} / {LocalQuery.Text(selected.Row, "Section")}";
        classLeft.Text = LocalQuery.Text(selected.Row, "Course");
        candidateCertificate.Text = "Checking issued certificates…";
        candidateFees.Text = "Checking fee balance…";
        candidateAttendance.Text = "Checking attendance…";
        string id = LocalQuery.Text(selected.Row, "Stud_ID");
        try
        {
            var (original, fees) = await LocalQuery.RunAsync(async db =>
            {
                DataRow? issued = null;
                if (await LocalQuery.HasColumnAsync(db, "transfer_certificate_records", "certificate_id").ConfigureAwait(false))
                {
                    var result = await LocalQuery.ReadAsync(db, """
                    SELECT certificate_id, COALESCE(NULLIF(issue_date,''), DATE_FORMAT(issued_at,'%Y-%m-%d')) AS issued_date
                    FROM transfer_certificate_records
                    WHERE stud_id=@id AND status='issued' AND COALESCE(is_duplicate,0)=0
                    ORDER BY issued_at, certificate_id LIMIT 1
                    """, ("id", id)).ConfigureAwait(false);
                    issued = result.Rows.Cast<DataRow>().FirstOrDefault();
                }
                if (!await LocalQuery.HasColumnAsync(db, "fees_studentfeesstructure", "Amount").ConfigureAwait(false) ||
                    !await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Amount_Paid").ConfigureAwait(false))
                    return (issued, null);
                var totals = await LocalQuery.ReadAsync(db, """
                    SELECT scope.AcademicYear,
                        (SELECT COALESCE(SUM(Amount),0) FROM fees_studentfeesstructure
                         WHERE Stud_ID=@id AND AcademicYear=scope.AcademicYear) AS expected,
                        (SELECT COALESCE(SUM(Amount_Paid),0) FROM fees_feestransactions
                         WHERE Stud_ID=@id AND AcademicYear=scope.AcademicYear) AS paid
                    FROM (SELECT AcademicYear FROM fees_studentfeesstructure
                          WHERE Stud_ID=@id ORDER BY AcademicYear DESC LIMIT 1) scope
                    """, ("id", id)).ConfigureAwait(false);
                return (issued, totals.Rows.Cast<DataRow>().FirstOrDefault());
            });
            if (IsDisposed || version != candidateVersion) return;
            candidateCertificate.Text = original == null ? "No original TC issued for this student." :
                $"Original TC {LocalQuery.Text(original, "certificate_id")} issued on {LocalQuery.Text(original, "issued_date")}.";
            if (fees == null)
                candidateFees.Text = "No assigned fee balance available.";
            else
            {
                decimal expected = LocalQuery.Amount(fees, "expected");
                decimal paid = LocalQuery.Amount(fees, "paid");
                candidateFees.Text = $"Fees · {LocalQuery.Text(fees, "AcademicYear")} · Expected {expected:N2} · Paid {paid:N2} · Pending {Math.Max(0, expected - paid):N2}";
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == candidateVersion)
            {
                candidateCertificate.Text = error.Message;
                candidateFees.Text = "";
            }
        }
        if (IsDisposed || version != candidateVersion) return;
        try
        {
            var attendance = await LocalQuery.RunAsync(db => TransferCertificateAttendance.LoadAsync(db, id,
                LocalQuery.Text(selected.Row, "Course"), LocalQuery.Text(selected.Row, "Section")));
            if (IsDisposed || version != candidateVersion) return;
            candidateAttendance.Text = attendance == null ? "No attendance records available." :
                $"Attendance · Working {attendance.Working:0.##} · Present {attendance.Present:0.##} · Absent {attendance.Absent:0.##} · {attendance.Percentage:0.0}%";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == candidateVersion) candidateAttendance.Text = error.Message;
        }
    }

    private async void RestoreSelectedClicked(object? sender, EventArgs e)
    {
        if (loading) return;
        var originals = records.SelectedRows.Select(row => row.DataBoundItem).OfType<DataRowView>()
            .Where(row => LocalQuery.Text(row.Row, "copy_type") == "Original").ToArray();
        if (originals.Length == 0)
        {
            status.Text = "Select original certificates to restore.";
            return;
        }
        var first = originals[0].Row;
        using var dialog = new TransferCertificateDetails(originals.Select(row => LocalQuery.Text(row.Row, "certificate_id")).ToArray(),
            LocalQuery.Text(first, "course"), LocalQuery.Text(first, "section"));
        if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        await ReloadAsync();
        if (!IsDisposed) status.Text = dialog.Outcome;
    }

    private async void OpenCertificateClicked(object? sender, GridViewCellEventArgs e)
    {
        if (loading || e.Column?.Name != "openCertificate" || e.Row?.DataBoundItem is not DataRowView selected)
            return;
        loading = true;
        try
        {
            string id = LocalQuery.Text(selected.Row, "certificate_id");
            var (result, history, prints, school) = await LocalQuery.RunAsync(async db =>
            {
                var certificate = await LocalQuery.ReadAsync(db,
                    "SELECT * FROM transfer_certificate_records WHERE certificate_id=@id LIMIT 1", ("id", id)).ConfigureAwait(false);
                var changes = new DataTable();
                var printLog = new DataTable();
                if (certificate.Rows.Count == 0) return (certificate, changes, printLog, (DataRow?)null);
                if (await LocalQuery.HasColumnAsync(db, "transfer_certificate_history", "certificate_id").ConfigureAwait(false))
                    changes = await LocalQuery.ReadAsync(db, """
                        SELECT changed_at AS `Changed at`, action AS Action, changed_by AS `Changed by`,
                            reason AS Reason, changes_json AS Changes
                        FROM transfer_certificate_history WHERE certificate_id=@id ORDER BY id DESC
                        """, ("id", id)).ConfigureAwait(false);
                if (await LocalQuery.HasColumnAsync(db, "transfer_certificate_print_log", "certificate_id").ConfigureAwait(false))
                    printLog = await TransferCertificatePrint.ReadHistoryAsync(db, id).ConfigureAwait(false);
                var profile = await TransferCertificatePrint.ReadSchoolAsync(db).ConfigureAwait(false);
                return (certificate, changes, printLog, profile);
            });
            if (IsDisposed) return;
            if (result.Rows.Count == 0)
            {
                status.Text = "Transfer certificate not found.";
                return;
            }
            using var details = new TransferCertificateDetails(result.Rows[0], history, prints, school);
            var resultDialog = details.ShowDialog(this);
            if (IsDisposed) return;
            if (details.EditRequested)
                ResumeDraft(result.Rows[0]);
            else if (resultDialog == DialogResult.OK || details.Printed)
            {
                loading = false;
                await ReloadAsync();
                if (!IsDisposed) status.Text = details.Outcome;
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { loading = false; }
    }

    private async void SearchKey(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        await ReloadAsync();
    }

    private async Task ReloadAsync()
    {
        if (loading) return;
        DateTime? start = issuedFrom.NullableValue?.Date;
        DateTime? end = issuedTo.NullableValue?.Date;
        if (start > end)
        {
            status.Text = "Issued from must be on or before Issued to.";
            return;
        }

        loading = true;
        filters.Enabled = false;
        try
        {
            string query = search.Text.Trim();
            string selectedCourse = Choice(course);
            string selectedSection = Choice(section);
            string selectedStatus = Choice(recordStatus);
            string year = academicYear.Text.Trim();
            string batch = batchId.Text.Trim();
            var result = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "transfer_certificate_records", "certificate_id").ConfigureAwait(false))
                    return new DataTable();
                bool hasBatch = batch.Length == 0 ||
                    await LocalQuery.HasColumnAsync(db, "transfer_certificate_records", "batch_id").ConfigureAwait(false);
                if (!hasBatch) return new DataTable();
                string batchFilter = batch.Length == 0 ? "" : "AND batch_id=@batch";
                return await LocalQuery.ReadAsync(db, $"""
                    SELECT certificate_id, COALESCE(NULLIF(issue_date,''), DATE_FORMAT(issued_at,'%Y-%m-%d')) AS issued_date,
                        DATE_FORMAT(issued_at,'%H:%i:%s') AS issued_time, stud_id, stud_name, admn_no, course, section,
                        CASE WHEN COALESCE(is_duplicate,0)=1 THEN 'Duplicate' ELSE 'Original' END AS copy_type,
                        COALESCE(print_count,0) AS print_count, status
                    FROM transfer_certificate_records
                    WHERE (@q='' OR certificate_id LIKE @like OR stud_id LIKE @like OR stud_name LIKE @like OR admn_no LIKE @like)
                        AND (@course='' OR course=@course) AND (@section='' OR section=@section)
                        AND (@status='' OR status=@status) AND (@year='' OR academic_year=@year)
                        AND (@start IS NULL OR DATE(COALESCE(issue_date,issued_at))>=@start)
                        AND (@end IS NULL OR DATE(COALESCE(issue_date,issued_at))<=@end)
                        {batchFilter}
                    ORDER BY issued_at DESC, certificate_id DESC
                    """, ("q", query), ("like", $"%{query}%"), ("course", selectedCourse), ("section", selectedSection),
                    ("start", (object?)start ?? DBNull.Value), ("end", (object?)end ?? DBNull.Value),
                    ("status", selectedStatus), ("year", year), ("batch", batch)).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            records.DataSource = result;
            exportCsv.Enabled = true;
            int duplicates = result.Rows.Cast<DataRow>().Count(row => LocalQuery.Text(row, "copy_type") == "Duplicate");
            summary.Text = $"{result.Rows.Count:N0} issued records   ·   {result.Rows.Count - duplicates:N0} originals   ·   {duplicates:N0} duplicates";
            status.Text = result.Rows.Count == 0 ? "No issued TC certificates found." : "";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) filters.Enabled = true;
        }
    }

    private void ExportCsvClicked(object? sender, EventArgs e)
    {
        if (loading || records.DataSource is not DataTable data) return;
        using var dialog = new SaveFileDialog
        {
            Filter = "CSV files|*.csv",
            DefaultExt = "csv",
            AddExtension = true,
            FileName = $"issued-transfer-certificates-{DateTime.Today:yyyy-MM-dd}.csv"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;

        string[] columns = ["certificate_id", "issued_date", "issued_time", "stud_id", "stud_name",
            "admn_no", "course", "section", "copy_type"];
        string[] headings = ["Certificate ID", "Issued Date", "Issued Time", "Student ID", "Student Name",
            "Admission No", "Class", "Section", "Type"];
        try
        {
            using var writer = new StreamWriter(dialog.FileName, false, new UTF8Encoding(false));
            writer.WriteLine(string.Join(",", headings.Select(FeeReportExport.CsvCell)));
            foreach (DataRow row in data.Rows)
                writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell(LocalQuery.Text(row, column)))));
            status.Text = $"Exported {data.Rows.Count:N0} issued certificates.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            status.Text = error.Message;
        }
    }

    private static string Choice(RadDropDownList list) =>
        list.SelectedIndex > 0 ? list.SelectedItem.Value as string ?? list.SelectedItem.Text : "";
}
