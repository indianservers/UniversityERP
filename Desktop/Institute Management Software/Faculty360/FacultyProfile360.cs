using System.Collections;
using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed class FacultyProfile360 : RadForm
{
    private readonly RadDropDownList faculty = new() { Width = 300, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private readonly RadLabel status = new() { Dock = DockStyle.Bottom, AutoSize = false, Height = 32 };
    private readonly RadPageView sections = new() { Dock = DockStyle.Fill };
    private readonly RadButton edit = new() { Text = "Edit Basic Details", Width = 126, Enabled = false };
    private readonly RadButton hrm = new() { Text = "Attendance, leave, payroll and performance", Width = 260, Height = 34, Enabled = false };
    private readonly RadGridView overview;
    private readonly RadGridView details;
    private readonly RadGridView education;
    private readonly RadGridView skills;
    private readonly RadGridView credentials;
    private readonly RadGridView publications;
    private readonly RadGridView experience;
    private readonly RadGridView contacts;
    private readonly RadGridView documents;
    private readonly List<RadButton> overviewCards = [];
    private readonly RadDropDownList publicationFilter = new() { Dock = DockStyle.Top, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
    private DataTable? publicationRows;
    private static readonly string[][] PublicationTypes =
        [["Research Paper", "Journal Article", "Conference Paper"], ["Book Chapter"], ["Book"]];
    private int selectionVersion;
    private DataRow? selectedIdentity;
    private readonly string initialFacultyId;

    public FacultyProfile360() : this("") { }

    internal FacultyProfile360(string facultyId)
    {
        initialFacultyId = facultyId;
        Text = "Faculty Profile 360°";
        MinimumSize = new Size(740, 460);
        var header = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 44, Padding = new Padding(8) };
        header.Controls.Add(new RadLabel { Text = "Select Faculty", Margin = new Padding(3, 6, 8, 0) });
        header.Controls.Add(faculty);
        header.Controls.Add(edit);
        edit.Click += EditFaculty;
        faculty.AccessibleName = "Select Faculty";
        faculty.Items.Add(new RadListDataItem("Select a faculty member", ""));
        faculty.SelectedIndex = 0;
        overview = AddSection("Overview");
        details = AddSection("Basic Details");
        education = AddSection("Education");
        skills = AddSection("Specialization & Skills");
        credentials = AddSection("Certifications");
        publications = AddSection("Publications");
        experience = AddSection("Experience");
        contacts = AddSection("Emergency Contacts");
        documents = AddSection("Documents");
        var cards = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 86, Padding = new Padding(6) };
        overview.Parent.Controls.Add(cards);
        string[] labels = ["Research papers", "Book chapters", "Books", "Experience records", "Qualifications", "Documents"];
        RadGridView[] targets = [publications, publications, publications, experience, education, documents];
        for (int index = 0; index < labels.Length; index++)
        {
            var label = labels[index];
            var target = targets[index];
            int filter = index < PublicationTypes.Length ? index + 1 : 0;
            var card = new RadButton { Text = label, Tag = label, Width = 106, Height = 34, Enabled = false };
            card.Click += (_, _) =>
            {
                sections.SelectedPage = (RadPageViewPage)target.Parent;
                if (target == publications) publicationFilter.SelectedIndex = filter;
            };
            cards.Controls.Add(card);
            overviewCards.Add(card);
        }
        publicationFilter.AccessibleName = "Publication type";
        cards.Controls.Add(hrm);
        hrm.Click += async (_, _) =>
        {
            if (selectedIdentity != null && MdiParent is MainWindow shell)
                await shell.OpenFacultyHrmProfileAsync(LocalQuery.Text(selectedIdentity, "Facultyid"));
        };
        foreach (string label in new[] { "All publications", "Research papers", "Book chapters", "Books" })
            publicationFilter.Items.Add(new RadListDataItem(label));
        publicationFilter.SelectedIndex = 0;
        publicationFilter.SelectedIndexChanged += (_, _) => FilterPublications();
        publications.Parent.Controls.Add(publicationFilter);
        var documentActions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 40 };
        var download = new RadButton { Text = "Download selected document", Width = 185, Height = 32 };
        var openVault = new RadButton { Text = "Open Document Vault", Width = 150, Height = 32 };
        var previewDocument = new RadButton { Text = "Preview selected document", Width = 175, Height = 32 };
        download.Click += DownloadDocument;
        openVault.Click += (_, _) =>
        {
            if (selectedIdentity != null && MdiParent is MainWindow shell)
                shell.OpenFacultyDocumentVault(LocalQuery.Text(selectedIdentity, "Facultyid"));
        };
        previewDocument.Click += (_, _) =>
        {
            if (documents.CurrentRow?.DataBoundItem is not DataRowView selected)
            {
                status.Text = "Select a document to preview.";
                return;
            }
            using var dialog = new FacultyDocumentPreview(selected.Row);
            dialog.ShowDialog(this);
        };
        documentActions.Controls.AddRange([download, previewDocument, openVault]);
        documents.Parent.Controls.Add(documentActions);
        Controls.AddRange([sections, status, header]);
        Load += LoadFaculty;
        faculty.SelectedIndexChanged += SelectFaculty;
    }

    private RadGridView AddSection(string name)
    {
        var page = new RadPageViewPage { Text = name };
        var grid = new RadGridView
        {
            Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
        };
        page.Controls.Add(grid);
        sections.Pages.Add(page);
        return grid;
    }

    private async void LoadFaculty(object? sender, EventArgs e)
    {
        status.Text = "Loading faculty…";
        try
        {
            var records = await FacultyManagementData.LoadAsync();
            if (IsDisposed) return;
            foreach (DataRow row in records.Rows)
            {
                string id = LocalQuery.Text(row, "Facultyid");
                if (id.Length > 0)
                    faculty.Items.Add(new RadListDataItem($"{LocalQuery.Text(row, "FullName")} ({id})", id));
            }
            if (initialFacultyId.Length > 0)
            {
                if (SelectFacultyById(initialFacultyId)) return;
                status.Text = "Faculty record no longer exists.";
            }
            else
                status.Text = faculty.Items.Count > 1 ? "Select a faculty member." : "No faculty records found.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
    }

    internal bool SelectFacultyById(string id)
    {
        var match = faculty.Items.FirstOrDefault(item => Equals(item.Value, id));
        if (match == null) return false;
        faculty.SelectedItem = match;
        return true;
    }

    private async void SelectFaculty(object? sender, EventArgs e) => await LoadSelectedFacultyAsync();

    private async Task LoadSelectedFacultyAsync()
    {
        int version = ++selectionVersion;
        selectedIdentity = null;
        edit.Enabled = hrm.Enabled = false;
        publicationRows = null;
        publicationFilter.SelectedIndex = 0;
        foreach (var card in overviewCards)
        {
            card.Enabled = false;
            card.Text = (string)card.Tag;
        }
        foreach (RadPageViewPage page in sections.Pages)
            ((RadGridView)page.Controls[0]).DataSource = null;
        if (faculty.SelectedValue is not string id || id.Length == 0)
        {
            status.Text = "Select a faculty member.";
            return;
        }

        status.Text = "Loading saved faculty profile…";
        try
        {
            var profile = await FacultyProfile360Data.LoadAsync(id);
            if (IsDisposed || version != selectionVersion) return;
            if (profile == null)
            {
                status.Text = "Faculty record no longer exists.";
                return;
            }
            ShowProfile(profile);
            selectedIdentity = profile.Identity;
            if (faculty.SelectedItem is { } item)
                item.Text = $"{LocalQuery.Text(profile.Identity, "FullName")} ({id})";
            edit.Enabled = hrm.Enabled = true;
            status.Text = "Saved faculty profile";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed && version == selectionVersion) status.Text = error.Message;
        }
    }

    private async void EditFaculty(object? sender, EventArgs e)
    {
        if (selectedIdentity == null) return;
        using var dialog = new FacultyCoreEditor(selectedIdentity);
        if (dialog.ShowDialog(this) == DialogResult.OK && !IsDisposed)
            await LoadSelectedFacultyAsync();
    }

    private void ShowProfile(FacultyProfile360Data.AcademicProfile profile)
    {
        string Value(string column) => LocalQuery.Text(profile.Identity, column);
        overview.DataSource = Fields(("Faculty", Value("FullName")), ("Faculty ID", Value("Facultyid")),
            ("Designation", Value("Designation")), ("Department", Value("department")),
            ("Qualification", Value("Qualification")), ("Experience", Value("Experience")));
        details.DataSource = Fields(("First name", Value("Faculty_Name")), ("Last name", Value("Last_Name")),
            ("Gender", Value("Gender")), ("Date of joining", Value("doj")), ("Mobile", Value("MobileNo")),
            ("Alternate mobile", Value("AlternateMobile")), ("Email", Value("email")),
            ("Current address", Value("CurrentAddress")), ("Permanent address", Value("PermanentAddress")),
            ("City", Value("City")), ("State", Value("State")), ("Postal code", Value("Pincode")),
            ("Country", Value("Country")), ("Faculty type", Value("Teaching_Nonteaching")),
            ("Employment type", Value("Employment_Type")), ("Reporting to", Value("ReportingTo")),
            ("Primary subject", Value("PrimarySubject")), ("Secondary subject", Value("SecondarySubject")),
            ("Specialization", Value("SubjectSpecialization")));
        education.DataSource = AcademicRows(profile.Education, profile.Academic, "education_details",
            ["Qualify_Exam", "Board_Institute", "Year_Of_Passing"],
            [("Qualification", "Qualify_Exam"), ("Board / university", "Board_Institute"),
             ("Completed", "Year_Of_Passing"), ("Grade", "Class_Division"), ("Percentage", "Percentage")],
            [("Specialization", "specialization"), ("Institution", "institution"), ("Start year", "start_year"),
             ("Study mode", "study_mode"), ("Certificate number", "certificate_number"), ("In progress", "in_progress")]);
        publicationRows = AcademicRows(profile.Publications, profile.Academic, "publication_details",
            ["Title", "PublicationType", "PublicationYear"],
            [("Title", "Title"), ("Type", "PublicationType"), ("Year", "PublicationYear"),
             ("Publisher / journal", "PublisherOrJournal"), ("ISBN / ISSN", "ISBN_ISSN"),
             ("Indexed in", "IndexedIn"), ("Remarks", "Remarks")],
            [("Authors", "authors"), ("Book title", "book_title"), ("Editors", "editors"),
             ("Published", "publication_date"), ("DOI", "doi"), ("Volume / pages", "volume_pages"),
             ("Link", "url"), ("Keywords", "keywords"), ("Abstract", "abstract")]);
        FilterPublications();
        skills.DataSource = Collection(profile.Academic, "skills", ("Name", "name"), ("Category", "category"),
            ("Level", "level"), ("Years", "years"), ("Notes", "notes"));
        credentials.DataSource = Collection(profile.Academic, "credentials", ("Certificate", "name"),
            ("Category", "category"), ("Issuer", "issuer"), ("Issued", "issue_date"), ("Expires", "expiry_date"));
        experience.DataSource = Collection(profile.Academic, "experience_records", ("Organization", "organization"),
            ("Designation", "designation"), ("Department", "department"), ("From", "start_date"), ("To", "end_date"),
            ("Current", "current"), ("Responsibilities", "responsibilities"));
        var emergencyContacts = Collection(profile.Academic, "emergency_contacts", ("Name", "name"),
            ("Relationship", "relationship"), ("Primary mobile", "mobile"), ("Alternate mobile", "alternate_mobile"),
            ("Primary contact", "primary"));
        if (emergencyContacts.Rows.Count == 0 && Value("EmergencyContactName") is { Length: > 0 } name)
            emergencyContacts.Rows.Add(name, "", Value("EmergencyContactNo"), "", "True");
        contacts.DataSource = emergencyContacts;
        documents.DataSource = profile.Documents;
        if (documents.Columns["DocumentId"] is { } idColumn) idColumn.IsVisible = false;
        foreach (string column in new[] { "FacultyId", "FacultyName", "Department", "Designation", "Updated", "FileSize" })
            if (documents.Columns[column] is { } identityColumn) identityColumn.IsVisible = false;
        int[] totals = [.. PublicationTypes.Select(types => publicationRows.Rows.Cast<DataRow>().Count(row => MatchesPublication(row, types))),
            ((DataTable)experience.DataSource).Rows.Count, profile.Education.Rows.Count, profile.Documents.Rows.Count];
        for (int index = 0; index < overviewCards.Count; index++)
        {
            var card = overviewCards[index];
            card.Text = $"{card.Tag} ({totals[index]})";
            card.Enabled = true;
        }
    }

    private void FilterPublications()
    {
        if (publicationRows == null) return;
        int filter = publicationFilter.SelectedIndex - 1;
        if (filter < 0)
        {
            publications.DataSource = publicationRows;
            return;
        }
        var filtered = publicationRows.Clone();
        foreach (DataRow row in publicationRows.Rows)
            if (MatchesPublication(row, PublicationTypes[filter])) filtered.ImportRow(row);
        publications.DataSource = filtered;
    }

    private static bool MatchesPublication(DataRow row, string[] types) =>
        types.Contains(LocalQuery.Text(row, "Type").Trim(), StringComparer.OrdinalIgnoreCase);

    private async void DownloadDocument(object? sender, EventArgs e)
    {
        var document = (documents.CurrentRow?.DataBoundItem as DataRowView)?.Row;
        int version = selectionVersion;
        await FacultyDocumentDownload.SaveAsync(this, document, () => version == selectionVersion, message => status.Text = message);
    }

    private static DataTable Fields(params (string Label, string Value)[] fields)
    {
        var table = new DataTable();
        table.Columns.Add("Field");
        table.Columns.Add("Value");
        foreach (var field in fields) table.Rows.Add(field.Label, field.Value);
        return table;
    }

    private static DataTable AcademicRows(DataTable saved, Dictionary<string, object> academic, string metadataKey,
        string[] keyColumns, (string Caption, string Key)[] columns, (string Caption, string Key)[] extras)
    {
        var table = new DataTable();
        foreach (var field in columns.Concat(extras)) table.Columns.Add(field.Caption);
        academic.TryGetValue(metadataKey, out var metadata);
        var index = metadata as Dictionary<string, object>;
        foreach (DataRow row in saved.Rows)
        {
            string key = string.Join("|", keyColumns.Select(column => LocalQuery.Text(row, column)));
            var details = index != null && index.TryGetValue(key, out var value) ? value as Dictionary<string, object> : null;
            var cells = columns.Select(column => LocalQuery.Text(row, column.Key))
                .Concat(extras.Select(column => details != null && details.TryGetValue(column.Key, out var cell)
                    ? Convert.ToString(cell) ?? "" : ""));
            table.Rows.Add(cells.ToArray());
        }
        return table;
    }

    private static DataTable Collection(Dictionary<string, object> metadata, string key,
        params (string Caption, string Key)[] fields)
    {
        var table = new DataTable();
        foreach (var field in fields) table.Columns.Add(field.Caption);
        if (metadata.TryGetValue(key, out var value) && value is IList items)
            foreach (var item in items.OfType<Dictionary<string, object>>())
                table.Rows.Add(fields.Select(field => item.TryGetValue(field.Key, out var cell) ? Convert.ToString(cell) : "").ToArray());
        return table;
    }
}
