using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;

namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    private Dictionary<string, object> fieldRules = new();
    private Dictionary<string, string>? mergedFields;
    private bool searching;
    private bool issuing;
    private bool activeTemplate;
    private string templateKind = "";
    private string templateName = "";
    private int? templateId;
    private Dictionary<string, object>? templateDocument;
    private readonly Dictionary<string, StudentCertificateIssuance.Issued> issuedStudents = new();
    private readonly Dictionary<string, string> requests = new();

    private async void SearchStudentClicked(object? sender, EventArgs e) =>
        await LoadRecipientsAsync(CurrentRecipientScope(), append: false);

    private async Task LoadRecipientsAsync(RecipientScope scope, bool append)
    {
        if (searching || issuing) return;
        searching = true;
        findStudent.Enabled = moreRecipients.Enabled = false;
        try
        {
            var page = await QueryRecipientsAsync(scope, append ? recipientOffset : 0, previewYear.Text.Trim().Length == 0);
            if (IsDisposed) { page.Rows.Dispose(); return; }
            int fetched = page.Rows.Rows.Count;
            string? selected = append ? studentPicker.SelectedValue as string : null;
            var previous = studentPicker.DataSource as DataTable;
            var data = page.Rows;
            IEnumerable<DataRow> newRows = data.Rows.Cast<DataRow>();
            if (append && previous != null)
            {
                var known = new HashSet<string>(previous.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Stud_ID")));
                var added = new List<DataRow>();
                foreach (DataRow row in data.Rows)
                {
                    if (!known.Add(LocalQuery.Text(row, "Stud_ID"))) continue;
                    previous.ImportRow(row);
                    added.Add(previous.Rows[previous.Rows.Count - 1]);
                }
                data.Dispose();
                data = previous;
                newRows = added;
            }
            if (previewYear.Text.Trim().Length == 0) previewYear.Text = page.Year;
            if (!append)
            {
                studentPicker.DataSource = data;
                previous?.Dispose();
                studentPicker.SelectedIndex = data.Rows.Count == 1 ? 0 : -1;
            }
            else if (selected != null) studentPicker.SelectedValue = selected;
            else studentPicker.SelectedIndex = -1;
            loadedScope = scope;
            recipientOffset = append ? recipientOffset + fetched : fetched;
            recipientTotal = fetched == 0 ? recipientOffset : page.Total;
            LoadBulkRecipients(newRows, append, recipientTotal);
            StudentChanged(this, EventArgs.Empty);
            issueRecipients.Enabled = activeTemplate && !RecipientScopeDirty;
            if (RecipientScopeDirty) lookupStatus.Text = "Filters changed. Load class & preview to use this scope.";
            else ReportRecipientScope();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) lookupStatus.Text = error.Message;
        }
        finally
        {
            searching = false;
            if (!IsDisposed)
            {
                findStudent.Enabled = true;
                RecipientScopeChanged(this, EventArgs.Empty);
            }
        }
    }

    private void StudentChanged(object? sender, EventArgs e)
    {
        mergedFields = null;
        if (studentPicker.SelectedIndex >= 0 && studentPicker.SelectedValue is string id &&
            studentPicker.DataSource is DataTable matches &&
            matches.Rows.Cast<DataRow>().FirstOrDefault(row => LocalQuery.Text(row, "Stud_ID") == id) is { } student)
        {
            mergedFields = StudentFields(student, id);
        }
        exportPdf.Enabled = mergedFields != null;
        bool issued = false;
        if (studentPicker.SelectedValue is string selected && issuedStudents.TryGetValue(selected, out var record))
        {
            mergedFields = record.Snapshot;
            issued = true;
        }
        previewInputs.Enabled = !issued && !issuing && !loadingScope && !RecipientScopeDirty;
        exportPdf.Text = issued ? "Download issued PDF" : "Download preview PDF";
        issueCertificate.Enabled = activeTemplate && mergedFields != null && !issued && !issuing && !RecipientScopeDirty;
        surface.Invalidate();
    }

    private Dictionary<string, string> StudentFields(DataRow student, string id)
    {
        string Student(params string[] keys) => keys.Where(student.Table.Columns.Contains)
            .Select(key => LocalQuery.Text(student, key)).FirstOrDefault(value => value.Length > 0) ?? "";
        string Date(params string[] keys) => DateTime.TryParse(Student(keys), CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var date) ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : Student(keys);
        return new()
        {
            ["name"] = Student("Stud_Name"), ["student_id"] = id, ["admission_no"] = Student("AdmnNo"),
            ["father_name"] = Student("Father_Name"), ["mother_name"] = Student("Mother_Name"),
            ["roll_no"] = Student("RollNo", "Roll_No"), ["course"] = Student("Course"),
            ["last_class_studied"] = Student("Course"), ["section"] = Student("Section"),
            ["date_of_birth"] = Date("DOB", "Date_Of_Birth"), ["date_of_joining"] = Date("Doj", "DOJ", "Date_Of_Joining"),
            ["date_of_leaving"] = Date("DOL", "Date_Of_Leaving"), ["academic_year"] = previewYear.Text.Trim(),
            ["school_name"] = SchoolText("school_name"),
            ["school_address"] = string.Join(", ", new[] { "address_line1", "address_line2", "address_line3" }
                .Select(SchoolText).Where(address => address.Length > 0)),
            ["school_phone"] = SchoolText("contact_info"), ["school_contact"] = SchoolText("contact_info"),
            ["school_email"] = SchoolText("email"), ["school_website"] = SchoolText("website"),
            ["affiliation_no"] = SchoolText("affiliation_no"), ["principal_name"] = SchoolText("principal_name"),
            ["principal_designation"] = new[] { SchoolText("principal_designation"), SchoolText("signature_center"), previewSignatory.Text.Trim() }
                .FirstOrDefault(value => value.Length > 0) ?? "",
            ["issue_date"] = previewIssueDate.NullableValue?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "",
            ["signatory"] = previewSignatory.Text.Trim(), ["mobile"] = Student("MobileNumber", "Mobile"),
            ["conduct"] = previewConduct.SelectedIndex > 0 ? previewConduct.SelectedItem.Text : Student("Conduct"),
            ["place_of_issue"] = previewPlace.Text.Trim(), ["purpose"] = previewPurpose.Text.Trim(),
            ["reason_for_leaving"] = previewReason.Text.Trim(),
            ["certificate_no"] = "Assigned on issue", ["certificate_number"] = "Assigned on issue"
        };
    }

    private async void IssueCertificateClicked(object? sender, EventArgs e)
    {
        if (issuing || searching || RecipientScopeDirty || !activeTemplate || templateDocument == null || mergedFields == null ||
            studentPicker.SelectedValue is not string student || issuedStudents.ContainsKey(student)) return;
        if (previewIssueDate.NullableValue == null || previewYear.Text.Trim().Length == 0 ||
            previewSignatory.Text.Trim().Length == 0)
        {
            lookupStatus.Text = "Enter an academic year, issue date and authorized signatory.";
            return;
        }
        if (MessageBox.Show(this, $"Issue {templateName} for {mergedFields["name"]}?", "Issue certificate",
            MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        issuing = true;
        actions.Enabled = lookup.Enabled = previewInputs.Enabled = recipientPanel.Enabled = false;
        try
        {
            var issued = await IssueStudentAsync(student, mergedFields);
            if (!IsDisposed)
            {
                issuedStudents[student] = issued;
                RefreshRecipientReadiness();
                lookupStatus.Text = $"Issued {issued.Id}";
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) lookupStatus.Text = error.Message;
        }
        finally
        {
            issuing = false;
            if (!IsDisposed)
            {
                actions.Enabled = lookup.Enabled = recipientPanel.Enabled = true;
                StudentChanged(this, EventArgs.Empty);
            }
        }
    }

    private void PreviewClosing(object? sender, FormClosingEventArgs e)
    {
        if ((issuing || loadingScope) && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    }

    private Task<StudentCertificateIssuance.Issued> IssueStudentAsync(string student, Dictionary<string, string> data, bool skipExisting = false)
    {
        string remarks = $"Issued using {templateName}";
        var request = new StudentCertificateIssuance.Request(student, templateKind, data["academic_year"],
            data["name"], data["conduct"], data["reason_for_leaving"], remarks)
        {
            SkipExisting = skipExisting, TemplateId = templateId, Design = CaptureIssuedDesign(), IssueDate = previewIssueDate.NullableValue,
            Signatory = data["signatory"], Purpose = data["purpose"], Place = data["place_of_issue"]
        };
        if (!requests.TryGetValue(student, out string? requestId)) requests.Add(student, requestId = Guid.NewGuid().ToString("N"));
        return StudentCertificateIssuance.IssueWithSnapshotAsync(request, requestId);
    }

    private string MergePreviewText(string text)
    {
        if (mergedFields == null) return text;
        return Regex.Replace(text, @"\{\{\s*([a-z_]+)\s*\}\}", match =>
        {
            string key = match.Groups[1].Value;
            var rule = fieldRules.TryGetValue(key, out object? raw) ? raw as Dictionary<string, object> : null;
            if (!mergedFields.TryGetValue(key, out string? value) || value.Length == 0)
                return rule != null && rule.TryGetValue("required", out object? required) && required is false
                    ? Value(rule, "fallback") : match.Value;
            if (rule == null) return value;
            string format = Value(rule, "dateFormat");
            if (format is "long" or "short" && DateTime.TryParseExact(value, "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
                value = date.ToString(format == "long" ? "d MMMM yyyy" : "dd/MM/yyyy", CultureInfo.GetCultureInfo("en-GB"));
            return Value(rule, "textCase") switch
            {
                "upper" => value.ToUpperInvariant(), "lower" => value.ToLowerInvariant(), _ => value
            };
        });
    }
}
