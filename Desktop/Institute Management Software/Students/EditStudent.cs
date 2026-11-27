using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class EditStudent : RadForm
{
    private bool busy;
    private bool updatingEnrollment;
    private StudentEditData.Student? current;
    private StudentRegistrationSetup.Configuration? registrationSetup;
    private byte[]? pendingPhoto;
    private byte[]? loadedPhoto;
    private bool updatingDemographics;
    private IReadOnlyDictionary<string, string[]>? academicChoices;
    private StudentEditData.Demographics? demographics;
    public EditStudent() => InitializeComponent();
    internal EditStudent(string id) : this()
    {
        studentId.Text = id;
        studentId.ReadOnly = true;
    }

    private (string Field, Control Control)[] Fields =>
        [
            ("Stud_Name", first),
            ("SecondName", middle),
            ("SurName", surname),
            ("Sex", gender),
            ("BloodGroup", bloodGroup),
            ("DOB", birthDate),
            ("Doj", joiningDate),
            ("AdmnNo", admission),
            ("APAAR_Number", apaar),
            ("Student_Aadhar_Number", studentAadhar),
            ("PEN", pen),
            ("Father_Aadhar_Number", fatherAadhar),
            ("Mother_Aadhar_Number", motherAadhar),
            ("Identification_Marks_1", markOne),
            ("Identification_Marks_2", markTwo),
            ("Nationality", nationality),
            ("Religion", religion),
            ("Caste", caste),
            ("Category", category),
            ("SubCategory", subcategory),
            ("Mother_Tongue", motherTongue),
            ("Annual_Income", annualIncome),
            ("Father_Name", father),
            ("Father_Qualification", fatherQualification),
            ("Father_Occupation", fatherOccupation),
            ("Mother_Name", mother),
            ("Mother_Qualification", motherQualification),
            ("Mother_Occupation", motherOccupation),
            ("Res_Door_no", homeDoor),
            ("Res_Street", street),
            ("Res_City", city),
            ("Res_Dist", homeDistrict),
            ("Res_Phone_Number", phone),
            ("Office_Door_no", officeDoor),
            ("Office_Street", officeStreet),
            ("Office_City", officeCity),
            ("Office_Dist", officeDistrict),
            ("OfficePhone_Number", officePhone),
            ("MobileNumber", mobile),
            ("EmailId", email),
            ("EmegencyName", emergencyName),
            ("EmegencyNameNumber", emergencyNumber),
            ("EmegencyPhysician", physician),
            ("EmegencyPhysicianNum", physicianNumber),
            ("Seattype", seat),
            ("Medium", medium),
            ("First_Language", firstLanguage),
            ("Second_Language", secondLanguage),
            ("Hostler", hosteller),
            ("Pvt", privateShift),
            ("Attended_Exam", attendedExam),
            ("Secured_Rank", examRank),
            ("Batch", batch),
            ("Deactive", deactive),
            ("Prev_Institute_Name", priorInstitute),
            ("Prev_Institute_classStudied", priorClass),
            ("Remarks", remarks)
        ];

    private async void EditorShown(object? sender, EventArgs e)
    {
        if (!DesignMode && studentId.Text.Length > 0) await LoadAsync();
    }

    private async void StudentIdKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        await LoadAsync();
    }

    private async void LoadStudentClick(object? sender, EventArgs e) => await LoadAsync();

    private Task LoadAsync()
    {
        if (busy || !ConfirmDiscard()) return Task.CompletedTask;
        string id = studentId.Text.Trim();
        if (id.Length == 0) { feedback.Text = "Enter a student ID."; return Task.CompletedTask; }
        return RunAsync(async () =>
        {
            current = null;
            loadedPhoto = pendingPhoto = null;
            SetPhotoPreview(null);
            DisplayStudent();
            var student = await StudentEditData.LoadAsync(id);
            if (IsDisposed) return;
            if (student != null)
            {
                await LoadEditorChoicesAsync();
                if (IsDisposed) return;
                byte[]? photo = await StudentEditData.LoadPhotoAsync(student.Id);
                if (IsDisposed) return;
                loadedPhoto = photo;
                SetPhotoPreview(StudentPhotoImage.Decode(photo));
            }
            current = student;
            DisplayStudent();
            feedback.Text = current == null ? "Student not found." : "Personal details loaded.";
        });
    }

    private async Task LoadEditorChoicesAsync()
    {
        registrationSetup = await StudentRegistrationSetup.LoadAsync();
        if (IsDisposed) return;
        editorYear.Text = registrationSetup.Year.Length == 0 ? "Academic Year" : $"Academic Year   •   {registrationSetup.Year}";
        demographics = await StudentEditData.LoadDemographicsAsync();
        academicChoices = await StudentEditData.LoadAcademicChoicesAsync();
    }

    private bool ConfirmDiscard() => current == null ||
        (pendingPhoto == null && ReadQualifications().SequenceEqual(current.Qualifications) &&
         editLifeEnrolled.Checked == (current.Insurance.Life != null) &&
         editHealthEnrolled.Checked == (current.Insurance.Health != null) && ReadInsurance() == current.Insurance &&
         Fields.All(field => FieldValue(field.Control, current.Fields[field.Field]) == current.Fields[field.Field]) &&
         courseChoice.Text == current.Course && sectionChoice.Text == current.Section) ||
        MessageBox.Show(this, "Discard unsaved changes to these personal details?", Text,
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;

    private void EditorClosing(object? sender, FormClosingEventArgs e)
    {
        if (busy || !ConfirmDiscard()) e.Cancel = true;
    }

    private void EditorClosed(object? sender, FormClosedEventArgs e) => SetPhotoPreview(null);

    private async void SaveStudentClick(object? sender, EventArgs e)
    {
        var original = current;
        if (original == null || studentId.Text.Trim() != original.Id) return;
        var qualifications = ReadQualifications();
        var insurance = ReadInsurance();
        if ((editLifeEnrolled.Checked && insurance.Life == null) || (editHealthEnrolled.Checked && insurance.Health == null))
        {
            editorPages.SelectedPage = editorPersonalPage;
            feedback.Text = "Enter at least one policy detail for each enrolled insurance.";
            return;
        }
        var draft = Fields.ToDictionary(item => item.Field, item => FieldValue(item.Control, original.Fields[item.Field]));
        draft["Course"] = courseChoice.Text;
        draft["Section"] = sectionChoice.Text;
        await RunAsync(async () =>
        {
            current = await StudentEditData.SaveAsync(original, draft, pendingPhoto, qualifications, insurance);
            if (pendingPhoto != null) loadedPhoto = pendingPhoto;
            pendingPhoto = null;
            if (IsDisposed) return;
            DisplayStudent();
            feedback.Text = "Personal details saved.";
        });
    }

    private async void ArchiveStudentClick(object? sender, EventArgs e)
    {
        var student = current;
        if (busy || student == null || !ConfirmDiscard()) return;
        if (MessageBox.Show(this, $"Archive student {student.Id} and linked records, including fees? A recovery snapshot will be saved.",
                "Archive Student", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;
        await RunAsync(async () =>
        {
            await StudentArchiveData.ArchiveAsync(student.Id);
            current = null;
            loadedPhoto = pendingPhoto = null;
            SetPhotoPreview(null);
            DisplayStudent();
            feedback.Text = $"Student {student.Id} and linked records were archived.";
        });
    }

    private async void RestoreArchivedStudentClick(object? sender, EventArgs e)
    {
        if (busy) return;
        string studentKey = studentId.Text.Trim();
        if (studentKey.Length == 0)
        {
            feedback.Text = "Enter the archived student ID.";
            return;
        }
        if (!ConfirmDiscard()) return;
        await RunAsync(async () =>
        {
            var archive = await StudentArchiveData.FindRecoveryAsync(studentKey);
            if (IsDisposed) return;
            if (archive == null)
            {
                feedback.Text = "No unrestored archive was found for this student ID.";
                return;
            }
            if (MessageBox.Show(this, $"Restore {archive.Name} ({archive.StudentId}), archived {archive.DeletedAt:g}, and its linked records?",
                    "Restore Archived Student", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            {
                feedback.Text = "Restore canceled.";
                return;
            }
            await LoadEditorChoicesAsync();
            string id = await StudentArchiveData.RestoreAsync(archive.Id);
            studentId.Text = id;
            current = await StudentEditData.LoadAsync(id);
            pendingPhoto = null;
            loadedPhoto = await StudentEditData.LoadPhotoAsync(id);
            SetPhotoPreview(StudentPhotoImage.Decode(loadedPhoto));
            DisplayStudent();
            feedback.Text = $"Student {id} restored from archive.";
        });
    }

    private StudentEditData.Insurance ReadInsurance() => new(
        editLifeEnrolled.Checked ? ReadPolicy(lifeCompany, lifeNumber, lifeMember, lifeExpiry) : null,
        editHealthEnrolled.Checked ? ReadPolicy(healthCompany, healthNumber, healthMember, healthExpiry) : null);

    private static StudentEditData.Policy? ReadPolicy(RadTextBox company, RadTextBox number, RadTextBox member, DateTimePicker expiry) =>
        StudentEditData.PolicyDetails(company.Text, number.Text, member.Text, expiry.Checked ? expiry.Value.Date : null);

    private static void DisplayPolicy(StudentEditData.Policy? policy, RadTextBox company, RadTextBox number, RadTextBox member,
        DateTimePicker expiry)
    {
        company.Text = policy?.Company ?? "";
        number.Text = policy?.Number ?? "";
        member.Text = policy?.MemberId ?? "";
        DateTime? date = policy?.ValidUntil;
        expiry.Value = date is DateTime value && value >= expiry.MinDate && value <= expiry.MaxDate ? value : DateTime.Today;
        expiry.Checked = date.HasValue && expiry.Value == date.Value;
    }

    private Control[] InsuranceControls => [lifeCompany, lifeNumber, lifeMember, lifeExpiry, healthCompany, healthNumber, healthMember, healthExpiry];

    private void AddQualificationClick(object? sender, EventArgs e)
    {
        qualificationGrid.EndEdit();
        qualificationGrid.Rows.Add("", "", "", "", "");
        qualificationGrid.CurrentRow = qualificationGrid.Rows[qualificationGrid.Rows.Count - 1];
        qualificationGrid.CurrentColumn = qualificationGrid.Columns[0];
        qualificationGrid.Focus();
    }

    private void RemoveQualificationClick(object? sender, EventArgs e)
    {
        qualificationGrid.EndEdit();
        if (qualificationGrid.CurrentRow is GridViewDataRowInfo row) qualificationGrid.Rows.Remove(row);
    }

    private void QualificationSelectionChanged(object? sender, CurrentRowChangedEventArgs e) =>
        removeQualification.Enabled = !busy && current != null && qualificationGrid.CurrentRow is GridViewDataRowInfo;

    private StudentEditData.Qualification[] ReadQualifications()
    {
        qualificationGrid.EndEdit();
        return qualificationGrid.Rows.Select(row => new StudentEditData.Qualification(
            QualificationValue(row, 0), QualificationValue(row, 1), QualificationValue(row, 2),
            QualificationValue(row, 3), QualificationValue(row, 4))).ToArray();
    }

    private static string QualificationValue(GridViewRowInfo row, int column) =>
        Convert.ToString(row.Cells[column].Value, CultureInfo.InvariantCulture) ?? "";

    private void ChoosePhotoClick(object? sender, EventArgs e)
    {
        if (current == null || busy) return;
        using var file = new OpenFileDialog { Filter = "Image files|*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif", CheckFileExists = true };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var (photo, image) = StudentPhotoImage.ReadUpload(file.FileName);
            pendingPhoto = photo;
            SetPhotoPreview(image);
            feedback.Text = "Photo selected. Save to apply it.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            feedback.Text = error.Message;
        }
    }

    private void SetPhotoPreview(Image? image)
    {
        Image? prior = photoPreview.Image;
        photoPreview.Image = image;
        removeEditorPhoto.Enabled = !busy && image != null;
        prior?.Dispose();
    }

    private void DisplayStudent()
    {
        identity.Text = current == null ? "Select a student to begin"
            : $"{current.Fields["Stud_Name"]} · {current.Course} {current.Section} · Admission {current.Admission}";
        editorId.Text = current?.Id ?? "";
        BindDemographics();
        DisplayPolicy(current?.Insurance.Life, lifeCompany, lifeNumber, lifeMember, lifeExpiry);
        DisplayPolicy(current?.Insurance.Health, healthCompany, healthNumber, healthMember, healthExpiry);
        editLifeEnrolled.Checked = current?.Insurance.Life != null;
        editHealthEnrolled.Checked = current?.Insurance.Health != null;
        qualificationGrid.Rows.Clear();
        if (current != null)
            foreach (var row in current.Qualifications)
                qualificationGrid.Rows.Add(row.Exam, row.Board, row.Year, row.Marks, row.Division);
        foreach (var (field, choice) in new (string Field, RadDropDownList Choice)[]
        {
            ("Seattype", seat),
            ("Medium", medium),
            ("First_Language", firstLanguage),
            ("Second_Language", secondLanguage),
            ("Attended_Exam", attendedExam),
            ("Batch", batch)
        })
            SetChoice(choice, field, ["", .. (academicChoices?.TryGetValue(field, out var options) == true ? options : [])]);
        SetChoice(gender, "Sex", ["Male", "Female"]);
        SetChoice(bloodGroup, "BloodGroup", ["Unknown", "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"]);
        foreach (var field in Fields)
        {
            string value = current?.Fields[field.Field] ?? "";
            if (field.Control is RadTextBox textbox) textbox.Text = value;
            if (field.Control is CheckBox check) check.Checked = IsChecked(value);
            if (field.Control is DateTimePicker date)
            {
                DateTime? selected = ParseDate(value);
                date.Value = selected ?? DateTime.Today;
                date.Checked = selected.HasValue;
            }
        }
        if (current != null) studentId.Text = current.Id;
        updatingEnrollment = true;
        try
        {
            courseChoice.Items.Clear();
            var courses = (registrationSetup?.Courses ?? []).Concat(current == null ? [] : new[] { current.Course })
                .Where(course => course.Length > 0).Distinct().ToArray();
            courseChoice.Items.AddRange(courses);
            courseChoice.SelectedIndex = Array.IndexOf(courses, current?.Course);
            LoadSections(current?.Section);
        }
        finally { updatingEnrollment = false; }
    }

    private void BindDemographics()
    {
        updatingDemographics = true;
        try
        {
            SetChoice(nationality, "Nationality", ["", .. demographics?.Nationalities ?? []]);
            SetChoice(religion, "Religion", ["", .. demographics?.Religions ?? []]);
            SetChoice(motherTongue, "Mother_Tongue", ["", .. demographics?.MotherTongues ?? []]);
            SetChoice(category, "Category", ["", .. demographics?.Categories ?? []]);
            BindSubcategories(current?.Fields["SubCategory"] ?? "");
        }
        finally { updatingDemographics = false; }
    }

    private void CategoryChanged(object? sender, EventArgs e)
    {
        if (!updatingDemographics) BindSubcategories("");
    }

    private void BindSubcategories(string value)
    {
        var choices = demographics?.Subcategories.TryGetValue(category.Text, out var options) == true ? options : [];
        SetChoiceValue(subcategory, value, ["", .. choices]);
    }

    private static DateTime? ParseDate(string value)
    {
        string date = value.Length > 10 ? value.Substring(0, 10) : value;
        return DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed) &&
               parsed >= DateTimePicker.MinimumDateTime && parsed <= DateTimePicker.MaximumDateTime
            ? parsed : null;
    }

    private static bool IsChecked(string value) => value == "1" || value.Equals("true", StringComparison.OrdinalIgnoreCase);

    private static string FieldValue(Control control, string original)
    {
        if (control is CheckBox check) return check.Checked == IsChecked(original) ? original : check.Checked ? "1" : "0";
        if (control is DateTimePicker date)
        {
            DateTime? value = date.Checked ? date.Value.Date : null;
            return value == ParseDate(original) ? original : value?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
        }
        return control.Text == original ? original : control.Text.Trim();
    }

    private void SetChoice(RadDropDownList choice, string field, string[] options) =>
        SetChoiceValue(choice, current?.Fields[field] ?? "", options);

    private static void SetChoiceValue(RadDropDownList choice, string value, string[] options)
    {
        choice.Items.Clear();
        choice.Items.AddRange(options);
        if (value.Length != 0 && !options.Contains(value))
            choice.Items.Add(value);
        choice.SelectedIndex = Array.IndexOf(options, value);
        if (value.Length != 0 && choice.SelectedIndex == -1)
            choice.SelectedIndex = choice.Items.Count - 1;
    }

    private void CourseChoiceChanged(object? sender, EventArgs e)
    {
        if (!updatingEnrollment) LoadSections(null);
    }

    private void LoadSections(string? selected)
    {
        sectionChoice.Items.Clear();
        string course = courseChoice.Text;
        var configured = registrationSetup?.Sections.TryGetValue(course, out var options) == true ? options : [];
        var sections = configured
            .Concat(current != null && current.Course == course ? new[] { current.Section } : [])
            .Where(section => section.Length > 0).Distinct().ToArray();
        sectionChoice.Items.AddRange(sections);
        sectionChoice.SelectedIndex = Array.IndexOf(sections, selected);
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        load.Enabled = studentId.Enabled = save.Enabled = courseChoice.Enabled = sectionChoice.Enabled = choosePhoto.Enabled = false;
        qualificationGrid.Enabled = addQualification.Enabled = removeQualification.Enabled = false;
        editorReset.Enabled = removeEditorPhoto.Enabled = editLifeEnrolled.Enabled = editHealthEnrolled.Enabled = false;
        archiveStudent.Enabled = restoreArchive.Enabled = false;
        foreach (var control in InsuranceControls) control.Enabled = false;
        foreach (var field in Fields) field.Control.Enabled = false;
        feedback.Text = "Loading…";
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                load.Enabled = studentId.Enabled = true;
                save.Enabled = courseChoice.Enabled = sectionChoice.Enabled = choosePhoto.Enabled = current != null;
                qualificationGrid.Enabled = addQualification.Enabled = current != null;
                editorReset.Enabled = editLifeEnrolled.Enabled = editHealthEnrolled.Enabled = current != null;
                removeEditorPhoto.Enabled = current != null && photoPreview.Image != null;
                archiveStudent.Enabled = current != null;
                restoreArchive.Enabled = true;
                foreach (var control in InsuranceControls) control.Enabled = current != null;
                removeQualification.Enabled = current != null && qualificationGrid.CurrentRow is GridViewDataRowInfo;
                foreach (var field in Fields) field.Control.Enabled = current != null;
            }
        }
    }
}
