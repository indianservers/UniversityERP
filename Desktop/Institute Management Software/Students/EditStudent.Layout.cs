using Telerik.WinControls;
using Telerik.WinControls.UI;
using static Institute_Management_Software.StudentAdmissionAppearance;

namespace Institute_Management_Software;

public sealed partial class EditStudent
{
    private RadPageView editorPages = null!;
    private RadPageViewPage editorPersonalPage = null!;
    private RadLabel editorYear = null!;
    private RadTextBox editorId = null!;
    private RadButton editorReset = null!, removeEditorPhoto = null!;
    private CheckBox editLifeEnrolled = null!, editHealthEnrolled = null!;

    private void ConfigureStudentEditor(TableLayoutPanel layout, RadPageView pages, RadPageViewPage personal,
        TableLayoutPanel oldFields, Panel photo, FlowLayoutPanel actions, TableLayoutPanel family, TableLayoutPanel contact,
        TableLayoutPanel academics)
    {
        editorPages = pages;
        editorPersonalPage = personal;
        ClientSize = new Size(1360, 840);
        MinimumSize = new Size(900, 600);
        BackColor = AdmissionBackground;
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(6);
        layout.ColumnCount = 1;
        layout.RowCount = 4;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 72));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 48));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 62));

        var header = new Panel { Dock = DockStyle.Fill, BackColor = AdmissionSurface, Margin = Padding.Empty, Padding = new Padding(14, 8, 14, 8) };
        var emblem = AdmissionIcon("\uE7BE", 28);
        emblem.Dock = DockStyle.Left;
        emblem.Width = 61;
        var title = new Panel { Dock = DockStyle.Fill, Padding = new Padding(3, 0, 0, 0) };
        heading.Text = "Edit Student";
        heading.Dock = DockStyle.Top;
        heading.AutoSize = false;
        heading.Height = 33;
        heading.Font = new Font("Segoe UI", 21F, FontStyle.Bold);
        heading.ForeColor = AdmissionInk;
        var subtitle = AdmissionLabel("View and update student profile and admission details", 10);
        subtitle.Dock = DockStyle.Fill;
        title.Controls.AddRange([subtitle, heading]);
        editorYear = new RadLabel { Dock = DockStyle.Right, Width = 245, Text = "Academic Year", AutoSize = false,
            Font = new Font("Segoe UI", 10F, FontStyle.Bold), ForeColor = AdmissionInk, BackColor = Color.White };
        editorYear.TextAlignment = ContentAlignment.MiddleCenter;
        header.Controls.AddRange([title, editorYear, emblem]);
        layout.Controls.Add(header, 0, 0);

        var locator = new Panel { Dock = DockStyle.Fill, BackColor = AdmissionSurface, Margin = new Padding(0, 2, 0, 1), Padding = new Padding(12, 5, 12, 5) };
        var lookup = new TableLayoutPanel { Dock = DockStyle.Left, Width = 405, ColumnCount = 3, RowCount = 1 };
        lookup.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 89));
        lookup.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        lookup.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 122));
        lookup.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        var idLabel = AdmissionLabel("Student ID", 10, true);
        idLabel.Dock = DockStyle.Fill;
        studentId.AccessibleName = "Student ID lookup";
        studentId.NullText = "Enter student ID";
        studentId.AutoSize = false;
        studentId.Dock = DockStyle.Fill;
        studentId.Font = new Font("Segoe UI", 10F);
        load.AutoSize = false;
        load.Dock = DockStyle.Fill;
        AdmissionButton(load, true);
        lookup.Controls.Add(idLabel, 0, 0);
        lookup.Controls.Add(studentId, 1, 0);
        lookup.Controls.Add(load, 2, 0);
        identity.Text = "Select a student to begin";
        identity.AutoSize = false;
        identity.TextAlignment = ContentAlignment.MiddleLeft;
        identity.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
        identity.ForeColor = AdmissionInk;
        identity.Padding = new Padding(14, 0, 0, 0);
        locator.Controls.AddRange([identity, lookup]);
        layout.Controls.Add(locator, 0, 1);

        BuildEditorPersonal(personal, oldFields, photo);
        RestyleEditorFields(pages.Pages[1], family);
        RestyleEditorFields(pages.Pages[2], contact);
        RestyleEditorFields(pages.Pages[3], academics);
        pages.Pages.Add(BuildEditorDocuments());
        StyleAdmissionTabs(pages);
        layout.Controls.Add(pages, 0, 2);

        var footer = new Panel { Dock = DockStyle.Fill, BackColor = AdmissionSurface, Margin = Padding.Empty, Padding = new Padding(12, 10, 12, 10) };
        editorReset = new RadButton { Text = "↻  Reset", Dock = DockStyle.Left, Width = 103, Enabled = false };
        AdmissionButton(editorReset);
        editorReset.Click += (_, _) =>
        {
            if (busy || current == null || !ConfirmDiscard()) return;
            pendingPhoto = null;
            SetPhotoPreview(StudentPhotoImage.Decode(loadedPhoto));
            DisplayStudent();
            feedback.Text = "Restored the loaded student details.";
        };
        save.Text = "Save Changes";
        actions.Dock = DockStyle.Right;
        actions.AutoSize = false;
        restoreArchive.Text = "Restore Archive";
        actions.Width = 441;
        foreach (var (button, width) in new[] { (restoreArchive, 150), (archiveStudent, 122), (save, 149) })
        {
            button.AutoSize = false;
            button.Size = new Size(width, 36);
            AdmissionButton(button, button == save);
        }
        feedback.AutoSize = false;
        feedback.TextAlignment = ContentAlignment.MiddleLeft;
        feedback.Padding = new Padding(10, 0, 5, 0);
        footer.Controls.AddRange([feedback, actions, editorReset]);
        layout.Controls.Add(footer, 0, 3);
        Controls.Add(layout);
    }

    private void BuildEditorPersonal(RadPageViewPage page, TableLayoutPanel oldFields, Panel photo)
    {
        page.BackColor = AdmissionSurface;
        var body = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 1, Padding = new Padding(12, 9, 12, 9) };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 262));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        editorId = new RadTextBox { ReadOnly = true, TabStop = false };
        var inputs = new (string Caption, string Icon, Control Field, bool Required)[]
        {
            ("Class / Course", "\uE81E", courseChoice, true), ("Section", "\uE716", sectionChoice, true),
            ("First Name / Given Name", "\uE77B", first, true), ("Middle Name", "\uE77B", middle, false),
            ("Surname / Last Name", "\uE77B", surname, false), ("Gender", "\uE13D", gender, false),
            ("Student ID", "\uE8C7", editorId, false), ("Admission No.", "\uE8FD", admission, true),
            ("APAAR Number", "\uE81E", apaar, false), ("Aadhaar Number", "\uE8C7", studentAadhar, false),
            ("PEN (Permanent Enrollment No.)", "\uE81E", pen, false), ("Date of Birth", "\uE787", birthDate, false),
            ("Date of Joining", "\uE787", joiningDate, false), ("Blood Group", "\uE799", bloodGroup, false),
            ("Identification Mark 1", "\uE8EC", markOne, false), ("Identification Mark 2", "\uE8EC", markTwo, false)
        };
        var fields = EditorFieldGrid();
        fields.RowCount = 9;
        for (int row = 0; row < 8; row++) fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
        fields.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        for (int i = 0; i < inputs.Length; i++)
        {
            var (caption, icon, input, required) = inputs[i];
            fields.Controls.Add(AdmissionField(caption, icon, input, required), i % 2, i / 2);
        }
        foreach (var date in new[] { birthDate, joiningDate })
        {
            date.Format = DateTimePickerFormat.Custom;
            date.CustomFormat = "dd-MM-yyyy";
        }
        fields.Controls.Add(BuildAdmissionInsurance("Life Insurance", "\uE753", lifeCompany, lifeNumber, lifeMember, lifeExpiry, out editLifeEnrolled), 0, 8);
        fields.Controls.Add(BuildAdmissionInsurance("Health Insurance", "\uE83D", healthCompany, healthNumber, healthMember, healthExpiry, out editHealthEnrolled), 1, 8);
        editLifeEnrolled.Enabled = editHealthEnrolled.Enabled = false;
        var formerPanel = oldFields.Parent;
        formerPanel.Controls.Remove(photo);
        formerPanel.Dispose();
        var left = EditorSection("Personal Details", fields);
        left.Margin = new Padding(0, 0, 12, 0);
        body.Controls.Add(left, 0, 0);

        photo.Dock = DockStyle.Top;
        photo.Height = 294;
        photo.Padding = new Padding(13, 12, 13, 12);
        photo.BackColor = Color.FromArgb(241, 247, 255);
        var photoHeading = AdmissionLabel("Student Photo", 10, true);
        photoHeading.Dock = DockStyle.Top;
        photoHeading.Height = 23;
        photoPreview.Height = 160;
        photoPreview.BackColor = Color.FromArgb(227, 237, 249);
        photoPreview.Paint += (_, e) =>
        {
            if (photoPreview.Image != null) return;
            using var font = new Font("Segoe MDL2 Assets", 36F);
            TextRenderer.DrawText(e.Graphics, "\uE77B", font, photoPreview.ClientRectangle, Color.FromArgb(112, 152, 206),
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        };
        choosePhoto.Height = 35;
        AdmissionButton(choosePhoto, true);
        removeEditorPhoto = new RadButton { Text = "Remove Photo", Dock = DockStyle.Top, Height = 35, Enabled = false };
        AdmissionButton(removeEditorPhoto);
        removeEditorPhoto.Click += (_, _) =>
        {
            if (busy || current == null || photoPreview.Image == null) return;
            // An empty newest photo entry clears the current preview without deleting photo history.
            pendingPhoto = loadedPhoto == null ? null : [];
            SetPhotoPreview(null);
            feedback.Text = "Photo cleared from the draft.";
        };
        photo.Controls.Clear();
        photo.Controls.AddRange([removeEditorPhoto, choosePhoto, photoPreview, photoHeading]);
        var guide = AdmissionLabel("Photo Guidelines\n\n•  JPG, PNG or WebP (max 2 MB)\n•  Passport size (3.5 × 4.5 cm)\n•  Clear, front-facing photo\n•  Plain background", 10);
        guide.Dock = DockStyle.Top;
        guide.Height = 139;
        guide.Padding = new Padding(12, 9, 12, 8);
        guide.TextAlign = ContentAlignment.TopLeft;
        guide.BackColor = Color.FromArgb(226, 237, 253);
        var right = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        right.Controls.AddRange([guide, new Panel { Dock = DockStyle.Top, Height = 12 }, photo]);
        body.Controls.Add(right, 1, 0);
        page.Controls.Add(body);
    }

    private static TableLayoutPanel EditorFieldGrid()
    {
        var grid = new TableLayoutPanel { Dock = DockStyle.Top, ColumnCount = 2, AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(9, 5, 9, 6) };
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        return grid;
    }

    private static Panel EditorSection(string title, Control fields)
    {
        var header = AdmissionLabel(title, 14, true);
        header.BackColor = Color.FromArgb(222, 234, 253);
        header.Dock = DockStyle.Top;
        header.Height = 37;
        header.Padding = new Padding(14, 0, 0, 0);
        var scroller = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        scroller.Controls.Add(fields);
        var section = new Panel { Dock = DockStyle.Fill, BackColor = AdmissionSurface };
        section.Controls.AddRange([scroller, header]);
        return section;
    }

    private static void RestyleEditorFields(RadPageViewPage page, TableLayoutPanel oldFields)
    {
        var fields = EditorFieldGrid();
        int cell = 0;
        for (int i = 0; i < oldFields.RowCount; i++)
        {
            var label = oldFields.GetControlFromPosition(0, i);
            var input = oldFields.GetControlFromPosition(1, i);
            if (label is RadGridView grid)
            {
                if (cell % 2 != 0) cell++;
                int row = cell / 2;
                fields.RowCount = row + 1;
                fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 176));
                fields.Controls.Add(grid, 0, row);
                fields.SetColumnSpan(grid, 2);
                cell += 2;
                continue;
            }
            if (input == null) continue;
            int target = cell / 2;
            if (fields.RowCount <= target)
            {
                fields.RowCount = target + 1;
                fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
            }
            if (input is CheckBox)
            {
                input.Dock = DockStyle.Fill;
                input.Margin = new Padding(8, 3, 8, 3);
                fields.Controls.Add(input, cell % 2, target);
            }
            else fields.Controls.Add(AdmissionField(label?.Text ?? "", "", input), cell % 2, target);
            cell++;
        }
        oldFields.Dispose();
        page.Controls.Add(EditorSection(page.Text, fields));
    }

    private RadPageViewPage BuildEditorDocuments()
    {
        var page = new RadPageViewPage { Text = "Documents", BackColor = AdmissionSurface };
        var fields = EditorFieldGrid();
        var documents = new (string Caption, RadTextBox Field)[] { ("APAAR Number", apaar), ("Student Aadhaar", studentAadhar),
            ("PEN", pen), ("Father Aadhaar", fatherAadhar), ("Mother Aadhaar", motherAadhar) };
        fields.RowCount = 3;
        for (int i = 0; i < 3; i++) fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
        for (int i = 0; i < documents.Length; i++)
        {
            var (caption, input) = documents[i];
            var link = new RadButton { Text = "Not entered · Go to field" };
            AdmissionButton(link);
            input.TextChanged += (_, _) => link.Text = input.Text.Trim().Length == 0 ? "Not entered · Go to field" : "Entered · Go to field";
            link.Click += (_, _) =>
            {
                editorPages.SelectedPage = input == fatherAadhar || input == motherAadhar ? editorPages.Pages[1] : editorPersonalPage;
                input.Focus();
            };
            fields.Controls.Add(AdmissionField(caption, "", link), i % 2, i / 2);
        }
        page.Controls.Add(EditorSection("Document Details", fields));
        return page;
    }
}
