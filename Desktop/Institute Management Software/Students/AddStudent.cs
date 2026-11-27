using Telerik.WinControls.UI;
using System.Globalization;

namespace Institute_Management_Software;

public sealed partial class AddStudent : RadForm
{
    private StudentRegistrationSetup.Configuration? configuration;
    private bool saving;
    private System.Data.DataRow? admissionLead;
    private byte[]? pendingPhoto;
    private string lastSavedStudentId = "";
    private int activityVersion;
    private bool issuing;
    private string issuedStudyCertificateId = "";
    private readonly Dictionary<StudentCertificateIssuance.Request, string> issuanceRequests = new();
    private StudentEditData.Demographics? demographics;

    public AddStudent()
    {
        InitializeComponent();
        certificateType.Items.AddRange(new[] { "Study Certificate", "Transfer Certificate" });
        certificateType.SelectedIndex = 0;
        gender.Items.AddRange(new[] { "Male", "Female" });
        blood.Items.AddRange(new[] { "Unknown", "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-" });
        gender.SelectedIndex = 0;
        ResetIdentity();
    }

    internal AddStudent(System.Data.DataRow lead) : this()
    {
        admissionLead = lead;
        gender.Items.Add("Other");
        PrefillAdmissionLead();
    }

    internal string? ConvertedStudentId { get; private set; }

    private string LeadValue(string key) => admissionLead == null || !admissionLead.Table.Columns.Contains(key)
        ? "" : Convert.ToString(admissionLead[key]) ?? "";

    private void PrefillAdmissionLead()
    {
        if (admissionLead == null) return;
        first.Text = LeadValue("student_name");
        father.Text = LeadValue("parent_name");
        mobile.Text = LeadValue("primary_phone");
        email.Text = LeadValue("email");
        homeStreet.Text = LeadValue("address");
        admission.Text = LeadValue("admission_number");
        admission.ReadOnly = true;
        hosteller.Checked = LeadValue("hostel_required") == "Required";
        gender.SelectedIndex = -1;
        bool hasJoining = DateTime.TryParse(LeadValue("joining_date"), out var joining);
        if (hasJoining) joiningDate.Value = joining.Date;
        joiningDate.Checked = hasJoining;
        remarks.Text = LeadValue("notes");
    }

    private async void RegistrationShown(object? sender, EventArgs e) => await ReloadSetupAsync();
    private async void RefreshSetupClick(object? sender, EventArgs e) => await ReloadSetupAsync();

    private async Task ReloadSetupAsync()
    {
        refreshSetup.Enabled = false;
        SetEntryEnabled(false);
        readiness.Text = "Loading registration setup…";
        try
        {
            configuration = await StudentRegistrationSetup.LoadAsync();
            demographics = await StudentEditData.LoadDemographicsAsync();
            var academics = await StudentEditData.LoadAcademicChoicesAsync();
            if (IsDisposed) return;
            if (certificateYear.Text.Length == 0) certificateYear.Text = configuration.Year;
            year.Text = configuration.Year.Length == 0 ? "Academic Year   •   Unset" : $"Academic Year   •   {configuration.Year}";
            readiness.Text = configuration.Missing.Length == 0
                ? "Student registration setup is ready."
                : string.Join(Environment.NewLine, configuration.Missing);
            string selected = admissionLead == null ? course.Text : LeadValue("class_interest");
            var options = configuration.Courses;
            course.Items.Clear();
            course.Items.AddRange(options);
            int index = Array.IndexOf(options, selected);
            course.SelectedIndex = index >= 0 ? index : admissionLead != null || options.Length == 0 ? -1 : 0;
            string previousSeat = seat.Text;
            seat.Items.Clear();
            seat.Items.Add("");
            seat.Items.AddRange(configuration.SeatTypes);
            seat.SelectedIndex = Math.Max(0, Array.IndexOf(configuration.SeatTypes, previousSeat) + 1);
            string previousSubcategory = subcategory.Text;
            SetChoice(nationality, demographics.Nationalities, nationality.Text);
            SetChoice(religion, demographics.Religions, religion.Text);
            SetChoice(motherTongue, demographics.MotherTongues, motherTongue.Text);
            SetChoice(category, demographics.Categories, category.Text);
            BindSubcategories(previousSubcategory);
            SetChoice(medium, academics.TryGetValue("Medium", out var mediumOptions) ? mediumOptions : [], medium.Text);
            SetChoice(firstLanguage, academics.TryGetValue("First_Language", out var firstLanguageOptions) ? firstLanguageOptions : [], firstLanguage.Text);
            SetChoice(secondLanguage, academics.TryGetValue("Second_Language", out var secondLanguageOptions) ? secondLanguageOptions : [], secondLanguage.Text);
            SetChoice(attendedExam, academics.TryGetValue("Attended_Exam", out var attendedExamOptions) ? attendedExamOptions : [], attendedExam.Text);
            SetChoice(batch, academics.TryGetValue("Batch", out var batchOptions) ? batchOptions : [], batch.Text);
            bool leadReady = admissionLead == null || index >= 0 &&
                (LeadValue("academic_year").Length == 0 || LeadValue("academic_year") == configuration.Year);
            SetEntryEnabled(configuration.Missing.Length == 0 && leadReady);
            if (admissionLead != null && configuration.Missing.Length == 0)
                readiness.Text = leadReady
                    ? $"Converting {LeadValue("lead_code")}. Review the details and select a student ID, section and gender."
                    : "The lead must match an enabled class and the current academic year.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) readiness.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) refreshSetup.Enabled = true;
        }
    }

    private void CourseChanged(object? sender, EventArgs e)
    {
        section.Items.Clear();
        if (configuration?.Sections.TryGetValue(course.Text, out var options) != true) return;
        section.Items.AddRange(options);
        section.SelectedIndex = options.Length == 0 ? -1 : 0;
    }

    private async void SaveStudentClick(object? sender, EventArgs e)
    {
        if (saving || configuration == null || configuration.Missing.Length != 0 || !ValidatePersonalDetails()) return;
        bool startNext = ReferenceEquals(sender, saveAndNew);
        var identity = new FeeService.Identity(pen.Text.Trim(), apaar.Text.Trim(), studentAadhar.Text.Trim(),
            fatherAadhar.Text.Trim(), motherAadhar.Text.Trim(), birthDate.Checked ? birthDate.Value.Date : null,
            joiningDate.Checked ? joiningDate.Value.Date : null, blood.Text, markOne.Text.Trim(), markTwo.Text.Trim());
        var contact = new FeeService.Contact(homeDoor.Text.Trim(), homeStreet.Text.Trim(), homeCity.Text.Trim(), homeDistrict.Text.Trim(), homePhone.Text.Trim(),
            officeDoor.Text.Trim(), officeStreet.Text.Trim(), officeCity.Text.Trim(), officeDistrict.Text.Trim(), officePhone.Text.Trim(),
            mobile.Text.Trim(), email.Text.Trim(), emergencyName.Text.Trim(), emergencyNumber.Text.Trim(), physician.Text.Trim(), physicianNumber.Text.Trim());
        var family = new FeeService.Family(father.Text.Trim(), fatherQualification.Text.Trim(), fatherOccupation.Text.Trim(), mother.Text.Trim(),
            motherQualification.Text.Trim(), motherOccupation.Text.Trim(), annualIncome.Text.Trim(), nationality.Text.Trim(),
            religion.Text.Trim(), caste.Text.Trim(), category.Text.Trim(), subcategory.Text.Trim(), motherTongue.Text.Trim());
        var academic = new FeeService.Academic(medium.Text.Trim(), firstLanguage.Text.Trim(), secondLanguage.Text.Trim(), privateShift.Checked, attendedExam.Text.Trim(),
            examRank.Text.Trim(), batch.Text.Trim(), priorInstitute.Text.Trim(), priorClass.Text.Trim(), remarks.Text.Trim());
        qualifications.EndEdit();
        var previous = qualifications.Rows.Select(row => new StudentEditData.Qualification(
            QualificationValue(row, 0), QualificationValue(row, 1), QualificationValue(row, 2),
            QualificationValue(row, 3), QualificationValue(row, 4))).ToArray();
        var insurance = new StudentEditData.Insurance(
            lifeEnrolled.Checked ? ReadInsurancePolicy(true) : null,
            healthEnrolled.Checked ? ReadInsurancePolicy(false) : null);
        var draft = new FeeService.Registration(studentId.Text, admission.Text, first.Text, middle.Text, surname.Text, gender.Text,
            course.Text, section.Text, configuration.Year, seat.Text, hosteller.Checked, identity, contact, family, academic, previous, pendingPhoto, insurance);
        bool saved = false;
        saving = true;
        refreshSetup.Enabled = false;
        SetEntryEnabled(false);
        readiness.Text = "Saving student…";
        try
        {
            int? leadId = admissionLead == null ? null : Convert.ToInt32(admissionLead["id"]);
            int fees = await FeeService.RegisterStudentAsync(DatabaseSettings.Load(), draft, leadId);
            if (leadId.HasValue)
            {
                ConvertedStudentId = draft.Id.Trim();
                saving = false;
                DialogResult = DialogResult.OK;
                return;
            }
            lastSavedStudentId = draft.Id.Trim();
            saved = true;
            ClearRegistrationDraft();
            registrationPages.SelectedPage = personalDetailsPage;
            readiness.Text = $"Student {draft.Id.Trim()} saved. {fees:N0} fee rows assigned.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            readiness.Text = error.Message;
        }
        finally
        {
            saving = false;
            refreshSetup.Enabled = true;
            SetEntryEnabled(true);
            if (saved && startNext) first.Focus();
        }
    }

    private void ClearRegistrationDraft()
    {
        studentId.Clear();
        admission.Clear();
        first.Clear();
        middle.Clear();
        surname.Clear();
        gender.SelectedIndex = 0;
        hosteller.Checked = false;
        ResetIdentity();
        foreach (var input in academicFields.Controls.OfType<RadTextBox>()) input.Clear();
        foreach (var choice in academicFields.Controls.OfType<RadDropDownList>()) choice.SelectedIndex = 0;
        privateShift.Checked = false;
        qualifications.Rows.Clear();
        SetPhoto(null, null);
        lifeCompany.Clear();
        lifeNumber.Clear();
        lifeMember.Clear();
        lifeExpiry.Checked = false;
        healthCompany.Clear();
        healthNumber.Clear();
        healthMember.Clear();
        healthExpiry.Checked = false;
        foreach (var input in contactFields.Controls.OfType<RadTextBox>()) input.Clear();
        foreach (var input in familyFields.Controls.OfType<RadTextBox>()) input.Clear();
        foreach (var choice in familyFields.Controls.OfType<RadDropDownList>()) choice.SelectedIndex = 0;
        lifeEnrolled.Checked = healthEnrolled.Checked = false;
        seat.SelectedIndex = seat.Items.Count == 0 ? -1 : 0;
        PrefillAdmissionLead();
    }

    private StudentEditData.Policy? ReadInsurancePolicy(bool life)
    {
        var expiry = life ? lifeExpiry : healthExpiry;
        return StudentEditData.PolicyDetails((life ? lifeCompany : healthCompany).Text, (life ? lifeNumber : healthNumber).Text,
            (life ? lifeMember : healthMember).Text, expiry.Checked ? expiry.Value.Date : null);
    }

    private void AddQualificationClick(object? sender, EventArgs e)
    {
        qualifications.EndEdit();
        qualifications.Rows.Add("", "", "", "", "");
        qualifications.CurrentRow = qualifications.Rows[qualifications.Rows.Count - 1];
        qualifications.CurrentColumn = qualifications.Columns[0];
        qualifications.Focus();
    }

    private void RemoveQualificationClick(object? sender, EventArgs e)
    {
        qualifications.EndEdit();
        if (qualifications.CurrentRow is GridViewDataRowInfo row) qualifications.Rows.Remove(row);
    }

    private void QualificationSelectionChanged(object? sender, CurrentRowChangedEventArgs e) =>
        removeQualification.Enabled = qualifications.CurrentRow is GridViewDataRowInfo;

    private static string QualificationValue(GridViewRowInfo row, int column) =>
        Convert.ToString(row.Cells[column].Value, CultureInfo.InvariantCulture) ?? "";

    private void CategoryChanged(object? sender, EventArgs e) => BindSubcategories("");

    private void BindSubcategories(string selected)
    {
        var options = demographics?.Subcategories.TryGetValue(category.Text, out var values) == true ? values : [];
        SetChoice(subcategory, options, selected);
    }

    private static void SetChoice(RadDropDownList choice, string[] options, string selected)
    {
        choice.Items.Clear();
        choice.Items.Add("");
        choice.Items.AddRange(options);
        choice.SelectedIndex = Array.IndexOf(options, selected) + 1;
    }

    private void SetEntryEnabled(bool enabled)
    {
        registrationPages.Enabled = save.Enabled = saveAndNew.Enabled = resetDraft.Enabled = enabled;
        enrollment.Enabled = familyFields.Enabled = academicFields.Enabled = contactFields.Enabled = photoPanel.Enabled = enabled;
        if (admissionLead != null)
        {
            course.Enabled = false;
            saveAndNew.Enabled = false;
        }
    }

    private void ChoosePhotoClick(object? sender, EventArgs e)
    {
        using var picker = new OpenFileDialog { Filter = "Student photos|*.jpg;*.jpeg;*.png;*.webp", CheckFileExists = true };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var (bytes, image) = StudentPhotoImage.ReadUpload(picker.FileName);
            SetPhoto(bytes, image);
            readiness.Text = "Photo selected. Save Student to apply it.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            readiness.Text = error.Message;
        }
    }

    private void RemovePhotoClick(object? sender, EventArgs e)
    {
        SetPhoto(null, null);
        readiness.Text = "Photo removed from the draft.";
    }

    private void SetPhoto(byte[]? bytes, Image? preview)
    {
        pendingPhoto = bytes;
        var previous = photoPreview.Image;
        photoPreview.Image = preview;
        previous?.Dispose();
        removePhoto.Enabled = bytes != null;
    }

    private void CertificateStudentChanged(object? sender, EventArgs e)
    {
        issuedStudyCertificateId = "";
        printStudyCertificate.Enabled = false;
        activityVersion++;
        certificateActivity.DataSource = null;
        certificateSummary.Text = CertificateStudentId().Length == 0 ? "Enter a saved Student ID in Personal Details." : "Refresh to load certificate activity.";
    }

    private void CertificateTypeChanged(object? sender, EventArgs e)
    {
        issuedStudyCertificateId = "";
        printStudyCertificate.Enabled = false;
    }

    private string CertificateStudentId() => studentId.Text.Trim() is { Length: > 0 } draft ? draft : lastSavedStudentId;

    private async void CertificatesSelected(object? sender, EventArgs e)
    {
        if (registrationPages.SelectedPage == certificatesPage) await RefreshCertificateActivityAsync();
    }

    private async void RefreshCertificatesClick(object? sender, EventArgs e) => await RefreshCertificateActivityAsync();

    private async void IssueCertificateClick(object? sender, EventArgs e)
    {
        string id = CertificateStudentId();
        if (issuing || id.Length == 0)
        {
            if (!issuing) certificateSummary.Text = "Enter a saved Student ID.";
            return;
        }
        var request = new StudentCertificateIssuance.Request(id,
            certificateType.SelectedIndex == 1 ? "transfer_certificate" : "study_certificate",
            certificateYear.Text.Trim(), recipient.Text.Trim(), conduct.Text.Trim(), reason.Text.Trim(), certificateRemarks.Text.Trim());
        if (!issuanceRequests.TryGetValue(request, out var key))
            issuanceRequests.Add(request, key = Guid.NewGuid().ToString("N"));
        issuing = true;
        issueCertificate.Enabled = false;
        printStudyCertificate.Enabled = false;
        try
        {
            string certificate = await StudentCertificateIssuance.IssueAsync(request, key);
            if (CertificateStudentId() == id)
            {
                await RefreshCertificateActivityAsync();
                if (CertificateStudentId() == id)
                {
                    certificateSummary.Text = $"Certificate ID  {certificate}";
                    if (request.Type == "study_certificate" && certificateType.SelectedIndex == 0)
                        issuedStudyCertificateId = certificate;
                }
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (CertificateStudentId() == id) certificateSummary.Text = error.Message;
        }
        finally
        {
            issuing = false;
            issueCertificate.Enabled = true;
            printStudyCertificate.Enabled = issuedStudyCertificateId.Length != 0 && certificateType.SelectedIndex == 0;
        }
    }

    private async void PrintStudyCertificateClick(object? sender, EventArgs e)
    {
        string id = issuedStudyCertificateId;
        string student = CertificateStudentId();
        if (id.Length == 0) return;
        printStudyCertificate.Enabled = false;
        try
        {
            var certificate = await StudyCertificatePrint.LoadAsync(id, student);
            if (!IsDisposed && issuedStudyCertificateId == id && CertificateStudentId() == student)
                StudyCertificatePrint.ShowPreview(this, certificate);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is System.Drawing.Printing.InvalidPrinterException)
        {
            if (!IsDisposed) certificateSummary.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) printStudyCertificate.Enabled = issuedStudyCertificateId.Length != 0 && certificateType.SelectedIndex == 0 && !issuing;
        }
    }

    private async Task RefreshCertificateActivityAsync()
    {
        string id = CertificateStudentId();
        if (id.Length == 0) { CertificateStudentChanged(this, EventArgs.Empty); return; }
        int version = ++activityVersion;
        refreshCertificates.Enabled = false;
        certificateSummary.Text = $"Loading certificate activity for {id}…";
        certificateActivity.DataSource = null;
        try
        {
            var rows = await StudentCertificateActivity.LoadAsync(id);
            if (IsDisposed || version != activityVersion) return;
            certificateActivity.DataSource = rows;
            certificateSummary.Text = rows.Rows.Count == 0
                ? $"{id} · No certificates issued."
                : $"{id} · {(rows.Rows.Count == 50 ? "50+" : rows.Rows.Count.ToString(CultureInfo.CurrentCulture))} recent · " +
                  $"Latest {Convert.ToDateTime(rows.Rows[0]["Issued At"]):d} · {rows.Rows[0]["Status"]}";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && version == activityVersion) certificateSummary.Text = $"Certificate activity unavailable. {error.Message}";
        }
        finally
        {
            if (!IsDisposed && (version == activityVersion || CertificateStudentId() != id)) refreshCertificates.Enabled = true;
        }
    }

    private void ResetIdentity()
    {
        pen.Clear();
        apaar.Clear();
        studentAadhar.Clear();
        fatherAadhar.Clear();
        motherAadhar.Clear();
        markOne.Clear();
        markTwo.Clear();
        birthDate.Checked = false;
        joiningDate.Value = DateTime.Today;
        joiningDate.Checked = true;
        blood.SelectedIndex = 0;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (saving || issuing) e.Cancel = true;
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        SetPhoto(null, null);
        base.OnFormClosed(e);
    }
}
