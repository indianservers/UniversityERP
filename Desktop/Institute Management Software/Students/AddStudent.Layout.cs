using Telerik.WinControls;
using Telerik.WinControls.UI;
using static Institute_Management_Software.StudentAdmissionAppearance;

namespace Institute_Management_Software;

public sealed partial class AddStudent
{
    private RadPageViewPage personalDetailsPage = null!;
    private RadButton saveAndNew = null!, resetDraft = null!;
    private CheckBox lifeEnrolled = null!, healthEnrolled = null!;

    private void ConfigureAddStudentAppearance(TableLayoutPanel layout, RadLabel heading, RadPageViewPage personal, RadLabel photoLabel)
    {
        personalDetailsPage = personal;
        ClientSize = new Size(1360, 840);
        MinimumSize = new Size(900, 600);
        BackColor = AdmissionBackground;
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(6);
        layout.BackColor = AdmissionBackground;
        layout.ColumnCount = 1;
        layout.RowCount = 3;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 76));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 62));

        var header = new Panel { Dock = DockStyle.Fill, BackColor = AdmissionSurface, Margin = Padding.Empty, Padding = new Padding(14, 10, 14, 10) };
        var emblem = AdmissionIcon("\uE7BE", 28);
        emblem.Dock = DockStyle.Left;
        emblem.Width = 61;
        var title = new Panel { Dock = DockStyle.Fill };
        heading.Text = "Add Student";
        heading.AutoSize = false;
        heading.Dock = DockStyle.Top;
        heading.Height = 32;
        heading.Font = new Font("Segoe UI", 21F, FontStyle.Bold);
        heading.ForeColor = AdmissionInk;
        var subtitle = AdmissionLabel("Create a new student profile and admission details", 10);
        subtitle.Dock = DockStyle.Fill;
        title.Controls.AddRange([subtitle, heading]);
        var setup = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 421, WrapContents = false, Padding = new Padding(0, 7, 0, 0) };
        year.AutoSize = false;
        year.Text = "Academic Year";
        year.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        year.TextAlignment = ContentAlignment.MiddleCenter;
        year.BackColor = Color.White;
        year.ForeColor = AdmissionInk;
        year.Size = new Size(245, 36);
        refreshSetup.Size = new Size(152, 36);
        refreshSetup.Text = "↻  Refresh Setup";
        AdmissionButton(refreshSetup);
        setup.Controls.AddRange([year, refreshSetup]);
        header.Controls.AddRange([title, setup, emblem]);
        layout.Controls.Add(header, 0, 0);

        PersonalAdmissionLayout(personal, photoLabel);
        registrationPages.Pages.Add(BuildAdmissionDocuments());
        StyleAdmissionTabs(registrationPages);
        layout.Controls.Add(registrationPages, 0, 1);

        var footer = new Panel { Dock = DockStyle.Fill, Margin = Padding.Empty, Padding = new Padding(12, 10, 12, 10), BackColor = AdmissionSurface };
        resetDraft = new RadButton { Text = "↻  Reset", Width = 105, Dock = DockStyle.Left, Enabled = false };
        AdmissionButton(resetDraft);
        resetDraft.Click += (_, _) =>
        {
            if (saving) return;
            ClearRegistrationDraft();
            registrationPages.SelectedPage = personalDetailsPage;
            readiness.Text = "Registration draft reset.";
        };
        var saveActions = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 340, WrapContents = false };
        saveAndNew = new RadButton { Text = "+  Save && New", Size = new Size(148, 36), Enabled = false };
        AdmissionButton(saveAndNew);
        saveAndNew.Click += SaveStudentClick;
        save.Size = new Size(167, 36);
        AdmissionButton(save, true);
        saveActions.Controls.AddRange([saveAndNew, save]);
        readiness.Padding = new Padding(10, 0, 10, 0);
        readiness.ForeColor = AdmissionInk;
        readiness.TextAlignment = ContentAlignment.MiddleLeft;
        footer.Controls.AddRange([readiness, saveActions, resetDraft]);
        layout.Controls.Add(footer, 0, 2);
        Controls.Add(layout);
    }

    private void PersonalAdmissionLayout(RadPageViewPage personal, RadLabel photoLabel)
    {
        personal.BackColor = AdmissionSurface;
        var body = new TableLayoutPanel
        {
            Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, Padding = new Padding(12, 9, 12, 9),
            BackColor = AdmissionSurface
        };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 262));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        var left = new Panel { Dock = DockStyle.Fill, Margin = new Padding(0, 0, 12, 0), BackColor = AdmissionSurface };
        var caption = AdmissionLabel("Personal Details", 14, true);
        caption.BackColor = Color.FromArgb(222, 234, 253);
        caption.Dock = DockStyle.Top;
        caption.Height = 37;
        caption.Padding = new Padding(14, 0, 0, 0);
        enrollment.Enabled = false;
        var inputs = new (string Caption, string Icon, Control Field, bool Required)[]
        {
            ("Class / Course", "\uE81E", course, true), ("Section", "\uE716", section, true),
            ("First Name / Given Name", "\uE77B", first, true), ("Middle Name", "\uE77B", middle, false),
            ("Surname / Last Name", "\uE77B", surname, false), ("Gender", "\uE13D", gender, true),
            ("Student ID", "\uE8C7", studentId, true), ("Admission No.", "\uE8FD", admission, true),
            ("APAAR Number", "\uE81E", apaar, false), ("Aadhaar Number", "\uE8C7", studentAadhar, false),
            ("PEN (Permanent Enrollment No.)", "\uE81E", pen, false), ("Date of Birth", "\uE787", birthDate, false),
            ("Date of Joining", "\uE787", joiningDate, false), ("Blood Group", "\uE799", blood, false),
            ("Identification Mark 1", "\uE8EC", markOne, false), ("Identification Mark 2", "\uE8EC", markTwo, false)
        };
        var fields = new TableLayoutPanel
        {
            Dock = DockStyle.Top, ColumnCount = 2, RowCount = 9, AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(9, 5, 9, 6)
        };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        for (int row = 0; row < 8; row++) fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
        fields.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        for (int i = 0; i < inputs.Length; i++)
        {
            var (label, icon, field, required) = inputs[i];
            fields.Controls.Add(AdmissionField(label, icon, field, required), i % 2, i / 2);
        }
        middle.NullText = "Enter middle name";
        apaar.NullText = "Enter APAAR number";
        studentAadhar.NullText = "Enter student Aadhaar number";
        pen.NullText = "Enter PEN number";
        markOne.NullText = "Enter identification mark 1";
        markTwo.NullText = "Enter identification mark 2";
        foreach (var date in new[] { birthDate, joiningDate })
        {
            date.Format = DateTimePickerFormat.Custom;
            date.CustomFormat = "dd-MM-yyyy";
        }
        fields.Controls.Add(BuildAdmissionInsurance("Life Insurance", "\uE753", lifeCompany, lifeNumber, lifeMember, lifeExpiry, out lifeEnrolled), 0, 8);
        fields.Controls.Add(BuildAdmissionInsurance("Health Insurance", "\uE83D", healthCompany, healthNumber, healthMember, healthExpiry, out healthEnrolled), 1, 8);
        enrollment.RowCount = enrollment.ColumnCount = 1;
        enrollment.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        enrollment.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        enrollment.Controls.Add(fields, 0, 0);
        var scroller = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        enrollment.AutoScroll = false;
        enrollment.Dock = DockStyle.Top;
        enrollment.AutoSize = true;
        enrollment.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        scroller.Controls.Add(enrollment);
        left.Controls.AddRange([scroller, caption]);

        photoPanel.Width = 250;
        photoPanel.Dock = DockStyle.Top;
        photoPanel.Height = 294;
        photoPanel.Padding = new Padding(13, 12, 13, 12);
        photoPanel.BackColor = Color.FromArgb(241, 247, 255);
        photoLabel.Text = "Student Photo";
        photoLabel.Height = 23;
        photoLabel.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        photoPreview.Height = 160;
        photoPreview.BackColor = Color.FromArgb(227, 237, 249);
        photoPreview.Paint += (_, e) =>
        {
            if (photoPreview.Image != null) return;
            using var font = new Font("Segoe MDL2 Assets", 36F);
            TextRenderer.DrawText(e.Graphics, "\uE77B", font, photoPreview.ClientRectangle, Color.FromArgb(112, 152, 206),
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        };
        choosePhoto.Height = removePhoto.Height = 35;
        AdmissionButton(choosePhoto, true);
        AdmissionButton(removePhoto);
        var guide = new Panel { Dock = DockStyle.Top, Height = 137, Padding = new Padding(12, 8, 12, 8), BackColor = Color.FromArgb(226, 237, 253) };
        var guideTitle = AdmissionLabel("Photo Guidelines", 11, true);
        guideTitle.Dock = DockStyle.Top;
        guideTitle.Height = 23;
        var guideText = AdmissionLabel("•  JPG, PNG or WebP (max 2 MB)\n•  Passport size (3.5 × 4.5 cm)\n•  Clear, front-facing photo\n•  Plain background", 9);
        guideText.Dock = DockStyle.Fill;
        guideText.TextAlign = ContentAlignment.TopLeft;
        guide.Controls.AddRange([guideText, guideTitle]);
        var gap = new Panel { Dock = DockStyle.Top, Height = 12 };
        var right = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        right.Controls.AddRange([guide, gap, photoPanel]);
        body.Controls.Add(left, 0, 0);
        body.Controls.Add(right, 1, 0);
        personal.Controls.Add(body);
    }

    private RadPageViewPage BuildAdmissionDocuments()
    {
        var page = new RadPageViewPage { Text = "Documents", BackColor = AdmissionSurface };
        var box = new TableLayoutPanel
        {
            Dock = DockStyle.Top, ColumnCount = 3, RowCount = 6, Height = 259, Padding = new Padding(18)
        };
        box.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 190));
        box.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        box.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 124));
        for (int index = 0; index < box.RowCount; index++) box.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
        var title = AdmissionLabel("Document Details", 14, true);
        title.Dock = DockStyle.Fill;
        box.Controls.Add(title, 0, 0);
        box.SetColumnSpan(title, 3);
        var documents = new (string Caption, RadTextBox Input)[] { ("APAAR Number", apaar), ("Student Aadhaar", studentAadhar),
            ("PEN", pen), ("Father Aadhaar", fatherAadhar), ("Mother Aadhaar", motherAadhar) };
        for (int i = 0; i < documents.Length; i++)
        {
            var (caption, input) = documents[i];
            var label = AdmissionLabel(caption, 10, true);
            label.Dock = DockStyle.Fill;
            var status = AdmissionLabel("Not entered", 10);
            status.Dock = DockStyle.Fill;
            input.TextChanged += (_, _) => status.Text = input.Text.Trim().Length == 0 ? "Not entered" : "Entered";
            var edit = new RadButton { Text = "Go to field", Dock = DockStyle.Fill };
            AdmissionButton(edit);
            edit.Click += (_, _) =>
            {
                registrationPages.SelectedPage = input == fatherAadhar || input == motherAadhar ? registrationPages.Pages[1] : personalDetailsPage;
                input.Focus();
            };
            box.Controls.Add(label, 0, i + 1);
            box.Controls.Add(status, 1, i + 1);
            box.Controls.Add(edit, 2, i + 1);
        }
        page.Controls.Add(box);
        return page;
    }

    private bool ValidatePersonalDetails()
    {
        foreach (var (control, message) in new (Control Control, string Message)[]
        {
            (course, "Select a class or course."), (section, "Select a section."), (first, "Enter the first or given name."),
            (gender, "Select a gender."), (studentId, "Enter a student ID."),
            (admission, "Enter an admission number.")
        })
            if (string.IsNullOrWhiteSpace(control.Text)) return ShowAdmissionIssue(control, message);
        if (lifeEnrolled.Checked && ReadInsurancePolicy(true) == null)
            return ShowAdmissionIssue(lifeCompany, "Enter at least one life insurance policy detail.");
        if (healthEnrolled.Checked && ReadInsurancePolicy(false) == null)
            return ShowAdmissionIssue(healthCompany, "Enter at least one health insurance policy detail.");
        return true;
    }

    private bool ShowAdmissionIssue(Control field, string message)
    {
        registrationPages.SelectedPage = personalDetailsPage;
        readiness.Text = message;
        field.Focus();
        return false;
    }

}
