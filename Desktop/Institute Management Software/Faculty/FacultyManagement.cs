using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyManagement : RadForm
{
    private static readonly string[] CompletionFields =
        ["Facultyid", "FullName", "Designation", "department", "MobileNo", "email", "Employment_Type", "PrimarySubject"];
    private static readonly string[] RequiredFields = ["MobileNo", "email", "department", "Designation", "Employment_Type"];
    private static readonly string[] SearchFields =
        ["Facultyid", "FullName", "department", "Designation", "PrimarySubject", "SecondarySubject", "SubjectSpecialization",
         "Skills", "MobileNo", "email", "Qualification", "ReportingTo", "AadhaarNo", "PanNo", "BankAccountNo", "BiometricEnrollID"];
    private DataTable? faculty;
    private bool bindingFilters;
    private readonly HashSet<string> selectedForExport = new(StringComparer.Ordinal);
    private bool syncExportSelection;

    public FacultyManagement()
    {
        InitializeComponent();
        BindChoices(status, "All statuses", ["Active", "Inactive"]);
        BindChoices(department, "All departments", []);
        BindChoices(facultyType, "All types", ["Teaching", "Non-Teaching"]);
        BindChoices(employment, "All employment", []);
        BindChoices(missing, "Any record", ["Show Missing Data", "Missing Mobile", "Missing Email", "Missing Bank", "Missing Aadhaar", "Missing PAN"]);
        BindChoices(sort, "Name", ["Department", "Recently Edited", "Completion"]);
    }

    private async void RefreshClick(object? sender, EventArgs e) => await RefreshAsync();

    internal async Task<bool> RefreshAsync()
    {
        if (!refresh.Enabled) return false;
        refresh.Enabled = false;
        changeStatus.Enabled = false;
        editProfile.Enabled = viewProfile.Enabled = false;
        bulk.Enabled = false;
        feedback.Text = "Loading faculty…";
        try
        {
            var records = await FacultyManagementData.LoadAsync();
            if (IsDisposed) return false;
            records.Columns.Add("RegistryType", typeof(string));
            records.Columns.Add("RegistryStatus", typeof(string));
            records.Columns.Add("Completion", typeof(int));
            records.Columns.Add("Skills", typeof(string));
            records.Columns.Add("ExportSelected", typeof(bool));
            foreach (DataRow row in records.Rows)
            {
                row["RegistryType"] = FirstText(row, "Teaching_Nonteaching", "Employment_Type");
                row["RegistryStatus"] = LocalQuery.Amount(row, "ActiveFlag") != 0 ? "Active" : "Inactive";
                row["Completion"] = (int)Math.Round(CompletionFields.Count(field => HasValue(row, field)) * 100m / CompletionFields.Length,
                    MidpointRounding.AwayFromZero);
                row["Skills"] = FacultyManagementData.Skills(LocalQuery.Text(row, "AcademicData"));
            }

            bindingFilters = true;
            try
            {
                faculty = records;
                var rows = records.Rows.Cast<DataRow>();
                selectedForExport.IntersectWith(rows.Select(row => LocalQuery.Text(row, "Facultyid")));
                BindChoices(department, "All departments", rows.Select(row => LocalQuery.Text(row, "department")));
                BindChoices(facultyType, "All types", new[] { "Teaching", "Non-Teaching" }
                    .Concat(rows.SelectMany(row => new[] { LocalQuery.Text(row, "Teaching_Nonteaching"), LocalQuery.Text(row, "Employment_Type") })));
                BindChoices(employment, "All employment", rows.Select(row => LocalQuery.Text(row, "Employment_Type")));
            }
            finally { bindingFilters = false; }
            FiltersChanged(this, EventArgs.Empty);
            return true;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = faculty == null ? "Could not load faculty." : "Could not refresh faculty. Showing the last loaded records.";
            return false;
        }
        finally
        {
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                CurrentFacultyChanged(this, EventArgs.Empty);
                UpdateExportControls();
            }
        }
    }

    private void FiltersChanged(object? sender, EventArgs e)
    {
        if (faculty == null || bindingFilters) return;
        string selectedId = CurrentFaculty is { } selected ? LocalQuery.Text(selected, "Facultyid") : "";
        string query = search.Text.Trim();
        var rows = faculty.Rows.Cast<DataRow>().Where(row =>
            Matches(status, LocalQuery.Text(row, "RegistryStatus")) &&
            Matches(department, LocalQuery.Text(row, "department")) &&
            Matches(employment, LocalQuery.Text(row, "Employment_Type")) &&
            Matches(facultyType, LocalQuery.Text(row, "Teaching_Nonteaching"), LocalQuery.Text(row, "Employment_Type")) &&
            MatchesMissing(row, missing.SelectedIndex) &&
            (query.Length == 0 || string.Join(" ", SearchFields.Select(field => LocalQuery.Text(row, field)))
                .IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0));
        var comparer = StringComparer.CurrentCultureIgnoreCase;
        var ordered = sort.SelectedIndex switch
        {
            1 => rows.OrderBy(row => LocalQuery.Text(row, "department"), comparer),
            2 => rows.OrderBy(row => LocalQuery.Text(row, "Facultyid"), comparer),
            3 => rows.OrderBy(row => LocalQuery.Amount(row, "Completion")),
            _ => rows.OrderBy(row => LocalQuery.Text(row, "FullName"), comparer)
        };
        var visible = faculty.Clone();
        foreach (DataRow row in ordered)
        {
            visible.ImportRow(row);
            visible.Rows[visible.Rows.Count - 1]["ExportSelected"] = selectedForExport.Contains(LocalQuery.Text(row, "Facultyid"));
        }
        registry.DataSource = visible;
        if (selectedId.Length > 0)
        {
            var matching = registry.Rows.FirstOrDefault(row => Convert.ToString(row.Cells["Facultyid"].Value) == selectedId);
            if (matching != null) registry.CurrentRow = matching;
        }
        feedback.Text = visible.Rows.Count == 0 ? "No faculty records match the current filters." :
            $"{visible.Rows.Count:N0} of {faculty.Rows.Count:N0} faculty records";
        CurrentFacultyChanged(this, EventArgs.Empty);
        UpdateExportControls();
    }

    private DataRow? CurrentFaculty => (registry.CurrentRow?.DataBoundItem as DataRowView)?.Row;

    private void CurrentFacultyChanged(object? sender, EventArgs e)
    {
        var rows = RegistryRows();
        int index = Array.IndexOf(rows, registry.CurrentRow);
        previous.Enabled = index > 0;
        next.Enabled = index >= 0 && index + 1 < rows.Length;
        changeStatus.Enabled = refresh.Enabled && CurrentFaculty != null;
        editProfile.Enabled = viewProfile.Enabled = changeStatus.Enabled;
        if (CurrentFaculty is not { } row)
        {
            changeStatus.Text = "Change status";
            selectedHeading.Text = "No faculty selected";
            preview.Clear();
            return;
        }
        changeStatus.Text = LocalQuery.Text(row, "RegistryStatus") == "Active" ? "Mark inactive" : "Reactivate";
        selectedHeading.Text = FirstText(row, "FullName", "Facultyid");
        preview.Text = string.Join(Environment.NewLine, new[] {
            Describe(row, "Facultyid", "Faculty ID"), Describe(row, "RegistryStatus", "Status"),
            Describe(row, "department", "Department"), Describe(row, "Designation", "Designation"),
            Describe(row, "RegistryType", "Type"), Describe(row, "Employment_Type", "Employment"),
            Describe(row, "Qualification", "Qualification"), Describe(row, "Experience", "Experience"),
            Describe(row, "doj", "Joining date"), Describe(row, "MobileNo", "Mobile"), Describe(row, "email", "Email"),
            Describe(row, "PrimarySubject", "Primary subject"), Describe(row, "SecondarySubject", "Secondary subject"),
            Describe(row, "SubjectSpecialization", "Specialization"), Describe(row, "ReportingTo", "Reporting to"),
            Describe(row, "Skills", "Skills"), $"Profile completion  {LocalQuery.Text(row, "Completion")}%"
        });
    }

    private GridViewRowInfo[] RegistryRows() => registry.ChildRows.OfType<GridViewDataRowInfo>()
        .Cast<GridViewRowInfo>().ToArray();

    private void MoveRecord(int offset)
    {
        var rows = RegistryRows();
        int index = Array.IndexOf(rows, registry.CurrentRow);
        if (index >= 0 && index + offset >= 0 && index + offset < rows.Length)
            registry.CurrentRow = rows[index + offset];
    }

    private void RegistryValueChanged(object? sender, GridViewCellEventArgs e)
    {
        if (e.Column?.Name != "ExportSelected" || e.Row?.DataBoundItem is not DataRowView item) return;
        string id = LocalQuery.Text(item.Row, "Facultyid");
        if (item.Row["ExportSelected"] is true) selectedForExport.Add(id);
        else selectedForExport.Remove(id);
        if (!syncExportSelection) UpdateExportControls();
    }

    private void SelectVisibleChanged(object? sender, EventArgs e)
    {
        if (syncExportSelection) return;
        registry.EndEdit();
        syncExportSelection = true;
        try
        {
            foreach (var row in RegistryRows()) row.Cells["ExportSelected"].Value = selectVisible.IsChecked;
        }
        finally { syncExportSelection = false; }
        UpdateExportControls();
    }

    private void UpdateExportControls()
    {
        var rows = RegistryRows();
        syncExportSelection = true;
        try
        {
            export.Enabled = rows.Length > 0;
            bulk.Enabled = refresh.Enabled && (rows.Length > 0 || selectedForExport.Count > 0);
            selectVisible.Enabled = rows.Length > 0;
            selectVisible.IsChecked = rows.Length > 0 && rows.All(row => row.Cells["ExportSelected"].Value is true);
        }
        finally { syncExportSelection = false; }
    }

    private async void ImportClick(object? sender, EventArgs e)
    {
        if (!refresh.Enabled) return;
        using var dialog = new FacultyImportDialog();
        if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        if (await RefreshAsync() && !IsDisposed)
            feedback.Text = $"Imported {dialog.SavedCount} faculty record(s). " + feedback.Text;
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        registry.EndEdit();
        var visible = RegistryRows().Select(row => (row.DataBoundItem as DataRowView)?.Row).OfType<DataRow>().ToArray();
        if (visible.Length == 0) return;
        var selected = visible.Where(row => selectedForExport.Contains(LocalQuery.Text(row, "Facultyid"))).ToArray();
        var rows = selected.Length > 0 ? selected : visible;
        using var options = new FacultyExportDialog(rows.Length, selected.Length > 0);
        DialogResult format = options.ShowDialog(this);
        if (format is not (DialogResult.OK or DialogResult.Yes)) return;
        bool pdf = format == DialogResult.Yes;
        var columns = options.SelectedColumns;
        using var save = new SaveFileDialog
        {
            Filter = pdf ? "PDF document|*.pdf" : "Excel workbook|*.xlsx",
            FileName = pdf ? "faculty-management.pdf" : "faculty-management.xlsx"
        };
        if (save.ShowDialog(this) != DialogResult.OK) return;
        var values = rows.Select(row => columns.ToDictionary(column => column.Key, column =>
            (object)(column.Key == "Completion" ? $"{LocalQuery.Text(row, column.Key)}%" :
                pdf && row.IsNull(column.Key) ? "-" : LocalQuery.Text(row, column.Key)))).ToArray();
        try
        {
            if (pdf) FacultyRegistryPdf.Save(save.FileName, columns, values);
            else FeeReportExport.Excel(save.FileName, new FeeReportExport.Worksheet("Faculty", columns, values));
            feedback.Text = $"Saved {rows.Length:N0} faculty records.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            feedback.Text = error.Message;
        }
    }

    private async void BulkUpdateClick(object? sender, EventArgs e)
    {
        if (faculty == null || !refresh.Enabled) return;
        registry.EndEdit();
        bool selected = selectedForExport.Count > 0;
        var target = selected
            ? faculty.Rows.Cast<DataRow>().Where(row => selectedForExport.Contains(LocalQuery.Text(row, "Facultyid"))).ToArray()
            : RegistryRows().Select(row => (row.DataBoundItem as DataRowView)?.Row).OfType<DataRow>().ToArray();
        if (target.Length == 0) return;
        using var dialog = new FacultyBulkEditor(target, selected);
        if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        selectedForExport.Clear();
        if (await RefreshAsync() && !IsDisposed)
            feedback.Text = $"Bulk updated {target.Length:N0} record(s). {feedback.Text}";
    }

    private void PreviousClick(object? sender, EventArgs e) => MoveRecord(-1);
    private void NextClick(object? sender, EventArgs e) => MoveRecord(1);
    private void ActiveClick(object? sender, EventArgs e) => status.SelectedValue = "Active";
    private void InactiveClick(object? sender, EventArgs e) => status.SelectedValue = "Inactive";
    private void TeachingClick(object? sender, EventArgs e) => facultyType.SelectedValue = "Teaching";
    private void NonTeachingClick(object? sender, EventArgs e) => facultyType.SelectedValue = "Non-Teaching";

    private async void ChangeStatusClick(object? sender, EventArgs e)
    {
        if (!refresh.Enabled || CurrentFaculty is not { } row) return;
        bool activate = LocalQuery.Text(row, "RegistryStatus") == "Inactive";
        using var dialog = new FacultyStatusDialog(LocalQuery.Text(row, "Facultyid"), activate);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        refresh.Enabled = false;
        changeStatus.Enabled = false;
        editProfile.Enabled = viewProfile.Enabled = false;
        bool saved = false;
        try
        {
            await FacultyManagementData.SetStatusAsync(row, activate, dialog.Reason, Environment.UserName);
            saved = true;
        }
        catch (InvalidOperationException error)
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = "Could not update faculty status.";
        }
        finally
        {
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                CurrentFacultyChanged(this, EventArgs.Empty);
            }
        }
        if (saved && !IsDisposed && await RefreshAsync() && !IsDisposed)
            feedback.Text = (activate ? "Faculty record reactivated. " : "Faculty record marked inactive. ") + feedback.Text;
    }

    private void RegistryProfileOpened(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo && e.Column?.Name != "ExportSelected")
            EditProfileClick(sender, EventArgs.Empty);
    }

    private async void EditProfileClick(object? sender, EventArgs e)
    {
        if (!refresh.Enabled || CurrentFaculty is not { } row) return;
        using var dialog = new FacultyCoreEditor(row);
        if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        if (await RefreshAsync() && !IsDisposed)
            feedback.Text = "Faculty profile updated. " + feedback.Text;
    }

    private void ViewProfileClick(object? sender, EventArgs e)
    {
        if (viewProfile.Enabled && CurrentFaculty is { } row && MdiParent is MainWindow shell)
            shell.OpenFacultyProfile(LocalQuery.Text(row, "Facultyid"));
    }

    private void ClearClick(object? sender, EventArgs e)
    {
        bindingFilters = true;
        try
        {
            search.Clear();
            foreach (var control in new[] { status, department, facultyType, employment, missing, sort }) control.SelectedIndex = 0;
            registry.SortDescriptors.Clear();
        }
        finally { bindingFilters = false; }
        FiltersChanged(this, EventArgs.Empty);
    }

    private static void BindChoices(RadDropDownList control, string first, IEnumerable<string> values)
    {
        string current = control.SelectedValue as string ?? "";
        control.Items.Clear();
        control.Items.Add(new RadListDataItem(first, ""));
        foreach (string value in values.Where(value => value.Length > 0).Distinct(StringComparer.Ordinal))
            control.Items.Add(new RadListDataItem(value, value));
        control.SelectedItem = control.Items.FirstOrDefault(item => Equals(item.Value, current)) ?? control.Items[0];
    }

    private static bool Matches(RadDropDownList control, params string[] values) =>
        control.SelectedIndex <= 0 || values.Contains(control.SelectedValue as string, StringComparer.Ordinal);

    private static bool MatchesMissing(DataRow row, int selected) => selected switch
    {
        1 => RequiredFields.Any(field => !HasValue(row, field)),
        2 => !HasValue(row, "MobileNo"),
        3 => !HasValue(row, "email"),
        4 => !HasValue(row, "BankAccountNo"),
        5 => !HasValue(row, "AadhaarNo"),
        6 => !HasValue(row, "PanNo"),
        _ => true
    };

    private static bool HasValue(DataRow row, string field) => !string.IsNullOrWhiteSpace(LocalQuery.Text(row, field));

    private static string FirstText(DataRow row, string field, string fallback) =>
        HasValue(row, field) ? LocalQuery.Text(row, field) : LocalQuery.Text(row, fallback);

    private static string Describe(DataRow row, string field, string label) =>
        $"{label}  {(HasValue(row, field) ? LocalQuery.Text(row, field) : "—")}";
}
