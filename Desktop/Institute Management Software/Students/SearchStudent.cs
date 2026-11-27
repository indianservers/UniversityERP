using System.Data;
using System.ComponentModel;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class SearchStudent : RadForm
{
    private bool busy;
    private bool ready;
    private bool changingPresets;
    private string? presetPath;
    private StudentSearchPresets.Preset[] presets = [];
    public SearchStudent()
    {
        InitializeComponent();
        foreach (var column in results.Columns.Where(column => column is not GridViewCommandColumn && column.Name != "Photo"))
        {
            var item = new RadMenuItem(column.HeaderText) { IsChecked = column.IsVisible, Tag = column };
            item.Click += ColumnVisibilityClick;
            chooseColumns.Items.Add(item);
        }
    }

    private (string Column, RadTextBox Control)[] TextFilters =>
        [("AdmnNo", admission), ("Stud_ID", studentId), ("PEN", pen), ("APAAR_Number", apaar), ("Student_Aadhar_Number", studentAadhar), ("Father_Aadhar_Number", fatherAadhar), ("Mother_Aadhar_Number", motherAadhar), ("Stud_Name", name), ("SurName", surname), ("Father_Name", father), ("Mother_Name", mother), ("Phone", phone), ("Res_City", village)];

    private (string Column, RadCheckedDropDownList Control)[] ChoiceFilters =>
        [("Course", course), ("Section", section), ("Sex", gender), ("Category", category), ("SubCategory", subcategory), ("BloodGroup", blood), ("Seattype", seat), ("Hostler", hostel)];

    private async void SearchStudentShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        await RunAsync(async () =>
        {
            var settings = await SearchStudentData.LoadAsync();
            if (IsDisposed) return;
            academicYear.Items.Add("All Years");
            academicYear.Items.AddRange(settings.Years);
            SelectAcademicYear(settings.Year);
            LoadChoices(course, settings.Courses);
            LoadChoices(section, settings.Sections);
            LoadChoices(seat, settings.Seats);
            LoadChoices(category, settings.Categories);
            LoadChoices(subcategory, settings.Subcategories);
            LoadChoices(blood, settings.BloodGroups);
            LoadChoices(gender, ["Male", "Female"]);
            LoadChoices(hostel, ["Yes", "No"]);
            ready = true;
            status.Text = "Ready to search";
            presetPath = StudentSearchPresets.PathForDatabase();
            if (presetPath == null) return;
            try
            {
                presets = StudentSearchPresets.Load(presetPath);
                RefreshSavedSearches(0);
            }
            catch (Exception error) when (IsPresetError(error))
            {
                presetPath = null;
                status.Text = "Saved searches could not be opened. " + error.Message;
            }
        });
    }

    private static void LoadChoices(RadCheckedDropDownList list, string[] values)
    {
        list.Items.Clear();
        foreach (string value in values) list.Items.Add(new RadCheckedListDataItem(value));
    }

    private async void SearchClick(object? sender, EventArgs e) => await SearchAsync();

    private async void QuickKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        await SearchAsync();
    }

    private Task SearchAsync()
    {
        if (!ready || busy) return Task.CompletedTask;
        var filters = ReadFilters("");
        return RunAsync(async () =>
        {
            var matches = await SearchStudentData.SearchAsync(filters.Query, filters.Text, filters.Choices, includeInactive: true);
            if (IsDisposed) return;
            ClearSearchPhotos();
            results.DataSource = matches;
            UpdateSearchSummary();
            status.Text = matches.Rows.Count == 0 ? "No students matched these filters." : "Search complete";
        });
    }

    private StudentSearchPresets.Preset ReadFilters(string caption) => new()
    {
        Name = caption,
        Query = quick.Text.Trim(),
        Text = TextFilters.Select(item => (item.Column, Value: item.Control.Text.Trim()))
            .Append((Column: "AcademicYear", Value: ReadAcademicYear())).ToDictionary(item => item.Column, item => item.Value),
        Choices = ChoiceFilters.ToDictionary(item => item.Column, item => item.Control.CheckedItems
            .Cast<RadCheckedListDataItem>().Select(option => option.Text).ToArray())
    };

    private void SaveSearchClick(object? sender, EventArgs e)
    {
        if (presetPath == null || busy) return;
        string caption = presetName.Text.Trim();
        if (caption.Length == 0)
        {
            status.Text = "Enter a name for the saved search.";
            presetName.Focus();
            return;
        }
        try
        {
            StudentSearchPresets.Preset[] updated = [.. presets, ReadFilters(caption)];
            StudentSearchPresets.Save(presetPath, updated);
            presets = updated;
            RefreshSavedSearches(presets.Length);
            presetName.Clear();
            status.Text = "Search filters saved.";
        }
        catch (Exception error) when (IsPresetError(error))
        {
            status.Text = "Saved search could not be written. " + error.Message;
        }
    }

    private void RefreshSavedSearches(int index)
    {
        changingPresets = true;
        try
        {
            savedSearches.Items.Clear();
            savedSearches.Items.Add("Select a saved search…");
            foreach (var item in presets) savedSearches.Items.Add(item.Name);
            savedSearches.SelectedIndex = index;
        }
        finally { changingPresets = false; }
    }

    private async void SavedSearchChanged(object? sender, EventArgs e)
    {
        int index = savedSearches.SelectedIndex - 1;
        if (changingPresets || !ready || busy || index < 0 || index >= presets.Length) return;
        var preset = presets[index];
        quick.Text = preset.Query;
        SelectAcademicYear(preset.Text.TryGetValue("AcademicYear", out string? year) ? year : "");
        foreach (var item in TextFilters)
            item.Control.Text = preset.Text.TryGetValue(item.Column, out string? value) ? value : "";
        foreach (var item in ChoiceFilters)
        {
            string[] values = preset.Choices.TryGetValue(item.Column, out var stored) ? stored : [];
            foreach (RadCheckedListDataItem choice in item.Control.Items) choice.Checked = values.Contains(choice.Text);
        }
        await SearchAsync();
    }

    private static bool IsPresetError(Exception error) =>
        error is IOException or UnauthorizedAccessException or CryptographicException or ArgumentException or InvalidOperationException;

    private void ResetClick(object? sender, EventArgs e)
    {
        if (busy) return;
        quick.Clear();
        SelectAcademicYear("");
        results.FilterDescriptors.Clear();
        if (savedSearches.Items.Count > 0) savedSearches.SelectedIndex = 0;
        resultView.SelectedIndex = 0;
        foreach (var field in TextFilters) field.Control.Clear();
        foreach (var field in ChoiceFilters)
            foreach (RadCheckedListDataItem option in field.Control.Items) option.Checked = false;
        results.DataSource = null;
        ClearSearchPhotos();
        UpdateSearchSummary();
        status.Text = "Ready to search";
        UpdateExportActions();
    }

    private void ResultsSelectionChanged(object? sender, EventArgs e) => UpdateExportActions();

    private void ResultViewChanged(object? sender, EventArgs e)
    {
        results.GroupDescriptors.Clear();
        if (resultView.SelectedIndex == 1)
        {
            var group = new Telerik.WinControls.Data.GroupDescriptor();
            group.GroupNames.Add("Course", ListSortDirection.Ascending);
            group.GroupNames.Add("Section", ListSortDirection.Ascending);
            results.GroupDescriptors.Add(group);
        }
        results.TableElement.RowHeight = resultView.SelectedIndex == 2 ? 33 : 47;
        UpdateExportActions();
        UpdateSearchPager();
    }

    private static IEnumerable<GridViewRowInfo> ResultRows(IEnumerable<GridViewRowInfo> rows)
    {
        foreach (var row in rows)
        {
            if (row is GridViewGroupRowInfo group)
            {
                foreach (var child in ResultRows(group.ChildRows)) yield return child;
            }
            else if (row.DataBoundItem is DataRowView)
                yield return row;
        }
    }

    private void ChooseColumnsClick(object? sender, EventArgs e)
    {
        foreach (RadMenuItem item in chooseColumns.Items)
            if (item.Tag is GridViewDataColumn column) item.IsChecked = column.IsVisible;
    }

    private void ColumnVisibilityClick(object? sender, EventArgs e)
    {
        if (sender is not RadMenuItem { Tag: GridViewDataColumn column } item) return;
        if (column.IsVisible && results.Columns.Count(candidate => candidate.IsVisible && candidate is not GridViewCommandColumn) == 1)
        {
            status.Text = "Keep at least one result column visible.";
            return;
        }
        column.IsVisible = !column.IsVisible;
        item.IsChecked = column.IsVisible;
    }

    private void PreviewStudentClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView row || MdiParent is not MainWindow shell) return;
        string studentId = Convert.ToString(row["Stud_ID"], CultureInfo.InvariantCulture) ?? "";
        if (studentId.Length == 0) return;
        if (e.Column?.Name == "Edit") shell.OpenStudentEditor(studentId);
        else if (e.Column?.Name == "More") ShowStudentActions(shell, studentId);
        else shell.OpenStudentDetails(studentId);
    }

    private void UpdateExportActions()
    {
        exportCsv.Enabled = exportExcel.Enabled = !busy && results.ChildRows.Count > 0;
        printResults.Enabled = exportCsv.Enabled;
        exportSelected.Enabled = exportCsv.Enabled && results.SelectedRows.Count > 0;
    }

    private void ExportCsvClick(object? sender, EventArgs e) => Export(false, false);
    private void ExportExcelClick(object? sender, EventArgs e) => Export(true, false);
    private void ExportSelectedClick(object? sender, EventArgs e) => Export(false, true);

    private void PrintResultsClick(object? sender, EventArgs e)
    {
        if (!printResults.Enabled) return;
        try
        {
            using var document = new RadPrintDocument { DocumentName = "Student Search Results" };
            document.DefaultPageSettings.Landscape = true;
            WithoutPaging(() => results.PrintPreview(document));
        }
        catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or
            System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            status.Text = error.Message;
        }
    }

    private void Export(bool excel, bool selected)
    {
        var columns = results.Columns.Where(column => column.IsVisible && column is not GridViewCommandColumn && column.Name != "Photo")
            .Select(column => (Key: column.FieldName, Header: column.HeaderText)).ToArray();
        var selection = selected ? new HashSet<GridViewRowInfo>(results.SelectedRows) : null;
        Dictionary<string, object>[] rows = [];
        void ReadRows() => rows = ResultRows(results.ChildRows).Where(row => selection == null || selection.Contains(row))
            .Select(row => row.DataBoundItem).OfType<DataRowView>().Select(row => columns.ToDictionary(column => column.Key,
                column => (object)(row[column.Key] is DBNull ? "" : Convert.ToString(row[column.Key], CultureInfo.InvariantCulture) ?? ""))).ToArray();
        if (selected) ReadRows();
        else WithoutPaging(ReadRows);
        if (rows.Length == 0) return;
        string suffix = excel ? "xlsx" : "csv";
        using var file = new SaveFileDialog
        {
            Filter = excel ? "Excel workbook|*.xlsx" : "CSV file|*.csv", DefaultExt = suffix, AddExtension = true,
            FileName = selected ? "Selected_students.csv" : $"Student_search.{suffix}"
        };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            if (excel) FeeReportExport.Excel(file.FileName, new FeeReportExport.Worksheet("Student Search", columns, rows));
            else
            {
                using var writer = new StreamWriter(file.FileName, false, new UTF8Encoding(true));
                writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell(column.Header))));
                foreach (var row in rows)
                    writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell((string)row[column.Key]))));
            }
            status.Text = $"Exported {rows.Length:N0} matching students.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
        {
            status.Text = error.Message;
        }
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        search.Enabled = reset.Enabled = false;
        savedSearches.Enabled = saveSearch.Enabled = false;
        status.Text = "Loading…";
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                search.Enabled = ready;
                reset.Enabled = true;
                savedSearches.Enabled = saveSearch.Enabled = ready && presetPath != null;
                UpdateExportActions();
            }
        }
    }
}
