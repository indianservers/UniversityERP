using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyRegistration : RadForm
{
    private readonly List<FacultyRegistrationData.Education> educationRecords = [];
    private int educationEditIndex = -1;
    private bool saving;
    private bool dirty;

    public FacultyRegistration()
    {
        InitializeComponent();
        ResetRegistration();
    }

    private async void LoadChoices(object? sender, EventArgs e)
        => await ReloadChoicesAsync();

    private async Task ReloadChoicesAsync()
    {
        try
        {
            var choices = await FacultyRegistrationData.LoadChoicesAsync();
            if (IsDisposed || Disposing)
                return;
            bool wasDirty = dirty;
            SetChoices(department, choices.Departments);
            SetChoices(designation, choices.Designations);
            SetChoices(qualification, choices.Qualifications);
            SetChoices(primarySubject, choices.Subjects);
            dirty = wasDirty;
        }
        catch (Exception ex) when (LocalQuery.IsConnectionError(ex))
        {
            if (!IsDisposed && !Disposing)
                status.Text = status.Text.Length == 0
                    ? "Existing faculty choices could not be loaded. Enter the values directly."
                    : $"{status.Text} Existing faculty choices could not be loaded.";
        }
    }

    private static void SetChoices(RadDropDownList input, string[] options)
    {
        string text = input.Text;
        input.DataSource = options;
        input.SelectedIndex = -1;
        input.Text = text;
    }

    private void GenerateId(object? sender, EventArgs e)
    {
        facultyId.Text = $"FAC-{DateTime.Today.Year}-{Guid.NewGuid().ToString("N").Substring(0, 8).ToUpperInvariant()}";
        facultyId.Focus();
    }

    private void AddressChanged(object? sender, EventArgs e)
    {
        if (sameAddress.IsChecked)
            permanentAddress.Text = currentAddress.Text;
        permanentAddress.ReadOnly = sameAddress.IsChecked;
        MarkDirty(sender, e);
    }

    private void MarkDirty(object? sender, EventArgs e) => dirty = true;

    private async void SaveFaculty(object? sender, EventArgs e) => await SaveAsync(false);

    private async void SaveAnother(object? sender, EventArgs e) => await SaveAsync(true);

    private async Task SaveAsync(bool another)
    {
        if (saving || !ValidateForm())
            return;
        saving = true;
        save.Enabled = false;
        saveAnother.Enabled = false;
        cancel.Enabled = false;
        tabs.Enabled = false;
        status.Text = "Saving faculty profile...";
        try
        {
            string id = await FacultyRegistrationData.CreateAsync(ReadProfile());
            if (IsDisposed || Disposing)
                return;
            ResetRegistration();
            status.Text = $"Faculty {id} created.";
            if (another)
            {
                await ReloadChoicesAsync();
                facultyId.Focus();
            }
            else if (MdiParent is MainWindow shell)
            {
                var openRegistry = shell.MdiChildren.OfType<FacultyManagement>().FirstOrDefault();
                shell.OpenPage(typeof(FacultyManagement));
                Close();
                if (openRegistry != null)
                    await openRegistry.RefreshAsync();
            }
        }
        catch (Exception ex) when (LocalQuery.IsConnectionError(ex))
        {
            if (!IsDisposed && !Disposing)
                status.Text = ex.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed && !Disposing)
            {
                save.Enabled = true;
                saveAnother.Enabled = true;
                cancel.Enabled = true;
                tabs.Enabled = true;
            }
        }
    }

    private bool ValidateForm()
    {
        if (skillEditIndex >= 0 || ReadSkill() != EmptySkill)
            return Invalid(skillName, skills, "Add, apply, or reset the current skill before saving.");
        if (credentialEditIndex >= 0 || ReadCredential() != EmptyCredential)
            return Invalid(credentialName, certifications, "Add, apply, or reset the current certificate before saving.");
        if (publicationEditIndex >= 0 || ReadPublication() != EmptyPublication)
            return Invalid(publicationTitle, publications, "Add, apply, or reset the current publication before saving.");
        if (experienceEditIndex >= 0 || ReadExperience() != EmptyExperience)
            return Invalid(experienceOrganization, experience, "Add, apply, or reset the current experience entry before saving.");
        if (educationEditIndex >= 0 || ReadEducationInputs() != EmptyEducation)
            return Invalid(educationDegree, education, "Add, apply, or reset the current education entry before saving.");
        foreach (var item in new[]
        {
            (Control: (Control)facultyId, Label: "Faculty ID", Page: personal),
            (Control: firstName, Label: "First name", Page: personal),
            (Control: department, Label: "Department", Page: personal),
            (Control: designation, Label: "Designation", Page: personal),
            (Control: facultyType, Label: "Faculty type", Page: personal),
            (Control: primaryMobile, Label: "Primary mobile", Page: contact),
            (Control: officialEmail, Label: "Official email", Page: contact)
        })
            if (Value(item.Control).Length == 0)
                return Invalid(item.Control, item.Page, $"{item.Label} is required.");

        if (birthDate.NullableValue > DateTime.Today)
            return Invalid(birthDate, personal, "Date of birth cannot be in the future.");
        if (joiningDate.NullableValue > DateTime.Today)
            return Invalid(joiningDate, personal, "Date of joining cannot be in the future.");
        if (Value(teachingSince).Length != 0 && (!int.TryParse(Value(teachingSince), out int year) || year < 0 || year > DateTime.Today.Year))
            return Invalid(teachingSince, personal, "Teaching Since must be a valid year.");

        foreach (var input in new[] { primaryMobile, alternateMobile })
            if (Value(input).Length > 0 && !FacultyRegistrationData.IsPhone(Value(input), Value(country)))
                return Invalid(input, contact, "Enter a valid mobile number.");
        foreach (var input in new[] { officialEmail, personalEmail })
            if (Value(input).Length > 0 && !FacultyRegistrationData.IsEmail(Value(input)))
                return Invalid(input, contact, "Enter a valid email address.");
        foreach (var input in new[] { website, linkedin, scholar, researchgate })
            if (Value(input).Length > 0 && !FacultyRegistrationData.IsWebAddress(Value(input)))
                return Invalid(input, additional, "Use an http:// or https:// URL.");
        return true;
    }

    private bool Invalid(Control input, RadPageViewPage page, string message)
    {
        tabs.SelectedPage = page;
        input.Focus();
        status.Text = message;
        return false;
    }

    private FacultyRegistrationData.Profile ReadProfile()
    {
        var core = new FacultyManagementData.CoreProfile(Value(firstName), Value(lastName), Value(department),
            Value(designation), Value(qualification), "", Value(gender), DateText(joiningDate),
            Value(primaryMobile), Value(officialEmail), Value(facultyType), Value(employment));
        var academic = new Dictionary<string, string>
        {
            ["title"] = Value(prefix), ["middle_name"] = Value(middleName), ["display_name"] = Value(displayName),
            ["nationality"] = Value(nationality), ["staff_category"] = Value(staffCategory), ["teaching_since"] = Value(teachingSince),
            ["personal_email"] = Value(personalEmail), ["district"] = Value(district), ["academic_role"] = Value(academicRole),
            ["institutional_code"] = Value(institutionalCode), ["teaching_philosophy"] = Value(philosophy),
            ["languages"] = Value(languages), ["memberships"] = Value(memberships), ["interests"] = Value(interests),
            ["linkedin"] = Value(linkedin), ["orcid"] = Value(orcid), ["scholar"] = Value(scholar),
            ["researchgate"] = Value(researchgate), ["additional_remarks"] = Value(additionalRemarks)
        };
        string specialties = string.Join(", ", Value(specialization).Split(',')
            .Select(value => value.Trim()).Where(value => value.Length > 0).Distinct());
        return new FacultyRegistrationData.Profile(Value(facultyId), core, DateText(birthDate), Value(bloodGroup),
            Value(maritalStatus), Value(reportingTo), active.SelectedIndex != 1, Value(alternateMobile), Value(currentAddress),
            Value(permanentAddress), Value(city), Value(state), Value(postalCode), Value(country), Value(primarySubject),
            Value(secondarySubject), specialties, Value(biography), Value(website), academic, educationRecords.ToArray(),
            workHistory.ToArray(), publicationRecords.ToArray(), credentialRecords.ToArray(), skillRecords.ToArray());
    }

    private static string DateText(RadDateTimePicker picker) =>
        picker.NullableValue?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";

    private static string Value(Control input) => input.Text.Trim();

    private void ResetRegistration()
    {
        foreach (var input in new[] { facultyId, firstName, lastName, middleName, displayName, nationality,
            teachingSince, reportingTo, primaryMobile, alternateMobile, officialEmail, personalEmail, currentAddress,
            permanentAddress, city, district, state, country, postalCode, secondarySubject, specialization,
            academicRole, institutionalCode, biography, philosophy, languages, memberships, interests, website,
            linkedin, orcid, scholar, researchgate, additionalRemarks })
            input.Clear();
        foreach (var input in new[] { prefix, gender, bloodGroup, maritalStatus, facultyType, staffCategory,
            department, designation, qualification, primarySubject, employment })
        {
            input.SelectedIndex = -1;
            if (input.DropDownStyle == Telerik.WinControls.RadDropDownStyle.DropDown)
                input.Text = "";
        }
        active.SelectedIndex = 0;
        country.Text = "India";
        birthDate.NullableValue = null;
        joiningDate.NullableValue = null;
        sameAddress.IsChecked = false;
        educationRecords.Clear();
        BindEducation();
        ResetEducation();
        workHistory.Clear();
        BindExperience();
        ResetExperience();
        publicationRecords.Clear();
        BindPublications();
        ResetPublication();
        credentialRecords.Clear();
        BindCredentials();
        ResetCredential();
        skillRecords.Clear();
        BindSkills();
        ResetSkill();
        tabs.SelectedPage = personal;
        dirty = false;
    }

    private void CancelRegistration(object? sender, EventArgs e) => Close();

    private static readonly FacultyRegistrationData.Education EmptyEducation =
        new("", "", "", "", "", "", "", "", "", "", false);

    private FacultyRegistrationData.Education ReadEducationInputs() => new(Value(educationDegree),
        Value(educationSpecialization), Value(educationBoard), Value(educationCollege), Value(educationStart),
        Value(educationCompletion), Value(educationGrade), Value(educationPercentage),
        educationMode.SelectedIndex <= 0 ? "" : Value(educationMode),
        Value(educationCertificate), educationOngoing.IsChecked);

    private void AddEducation(object? sender, EventArgs e)
    {
        var row = ReadEducationInputs();
        string? error = FacultyRegistrationData.EducationError(row);
        if (error != null)
        {
            status.Text = error;
            return;
        }
        if (educationEditIndex >= 0)
            educationRecords[educationEditIndex] = row;
        else
            educationRecords.Add(row);
        BindEducation();
        ResetEducation();
        dirty = true;
        status.Text = "Qualification ready to save.";
    }

    private void EditEducation(object? sender, EventArgs e)
    {
        if (educationGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Education row)
        {
            status.Text = "Select a qualification to edit.";
            return;
        }
        educationEditIndex = educationRecords.FindIndex(record => ReferenceEquals(record, row));
        educationDegree.Text = row.Degree;
        educationSpecialization.Text = row.Specialization;
        educationBoard.Text = row.Board;
        educationCollege.Text = row.College;
        educationStart.Text = row.StartYear;
        educationCompletion.Text = row.CompletionYear;
        educationGrade.Text = row.Grade;
        educationPercentage.Text = row.Percentage;
        educationMode.SelectedIndex = Math.Max(0, educationMode.FindStringExact(row.StudyMode));
        educationCertificate.Text = row.CertificateNumber;
        educationOngoing.IsChecked = row.InProgress;
        educationAdd.Text = "Apply Changes";
    }

    private void RemoveEducation(object? sender, EventArgs e)
    {
        if (educationGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Education row)
        {
            status.Text = "Select a qualification to remove.";
            return;
        }
        int position = educationRecords.FindIndex(record => ReferenceEquals(record, row));
        if (position < 0)
            return;
        educationRecords.RemoveAt(position);
        BindEducation();
        ResetEducation();
        dirty = true;
        status.Text = "Qualification removed from this registration.";
    }

    private void ClearEducation(object? sender, EventArgs e)
    {
        ResetEducation();
        status.Text = "";
    }

    private void ResetEducation()
    {
        educationEditIndex = -1;
        foreach (var input in new[] { educationDegree, educationSpecialization, educationBoard, educationCollege,
            educationStart, educationCompletion, educationGrade, educationPercentage, educationCertificate })
            input.Clear();
        educationMode.SelectedIndex = 0;
        educationOngoing.IsChecked = false;
        educationAdd.Text = "Add Qualification";
    }

    private void BindEducation() => educationGrid.DataSource = educationRecords.ToArray();

    private void ConfirmClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving && dirty)
            e.Cancel = true;
        else if (dirty && e.CloseReason == CloseReason.UserClosing &&
            MessageBox.Show(this, "Discard this unsaved faculty profile?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes)
            e.Cancel = true;
    }
}
