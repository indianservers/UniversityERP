using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class Administration : RadForm
{
    public Administration()
    {
        InitializeComponent();
    }

    private async void AdministrationLoad(object? sender, EventArgs e)
    {
        if (!DesignMode)
            await RunAsync(RefreshDataAsync);
    }

    private async void AddClassClick(object? sender, EventArgs e)
    {
        string course = className.Text.Trim();
        if (course.Length == 0)
        {
            feedback.Text = "Enter a class or course.";
            className.Focus();
            return;
        }

        await SaveAsync(() => AdministrationData.AddClassAsync(course), className);
    }

    private async void AddSectionClick(object? sender, EventArgs e)
    {
        string? course = sectionClass.SelectedItem?.Text;
        string section = sectionName.Text.Trim();
        if (course is null || course.Length == 0 || section.Length == 0)
        {
            feedback.Text = "Select a class or course and enter a section.";
            return;
        }

        await SaveAsync(() => AdministrationData.AddSectionAsync(course, section), sectionName);
    }

    private async void AddYearClick(object? sender, EventArgs e)
    {
        string year = yearName.Text.Trim();
        if (year.Length == 0)
        {
            feedback.Text = "Enter an academic year.";
            yearName.Focus();
            return;
        }

        bool firstYear = academicYears.Rows.Count == 0;
        await RunAsync(async () =>
        {
            await AdministrationData.AddYearAsync(year);
            if (IsDisposed) return;
            yearName.Clear();
            await RefreshDataAsync();
            if (IsDisposed) return;
            feedback.Text = "Added successfully";
            if (firstYear && MessageBox.Show(this,
                    $"Make {year} the Current Academic Year? This year will be used by ERP modules.",
                    Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
            {
                await SaveCurrentYearAsync(year);
            }
        });
    }

    private async void AddSemesterClick(object? sender, EventArgs e)
    {
        string? course = semesterClass.SelectedItem?.Text;
        string semester = semesterName.Text.Trim();
        if (course is null || course.Length == 0 || semester.Length == 0)
        {
            feedback.Text = "Select a class or course and enter a semester.";
            return;
        }

        await SaveAsync(() => AdministrationData.AddSemesterAsync(course, semester), semesterName);
    }

    private async void AddBatchClick(object? sender, EventArgs e)
    {
        string batch = batchName.Text.Trim();
        if (batch.Length == 0)
        {
            feedback.Text = "Enter a batch.";
            batchName.Focus();
            return;
        }

        await SaveAsync(() => AdministrationData.AddBatchAsync(batch), batchName);
    }

    private async void AddAttendedExamClick(object? sender, EventArgs e)
    {
        string exam = attendedExamName.Text.Trim();
        if (exam.Length == 0)
        {
            feedback.Text = "Enter an attended exam.";
            attendedExamName.Focus();
            return;
        }

        await SaveAsync(() => AdministrationData.AddAttendedExamAsync(exam), attendedExamName);
    }

    private async void AddNationalityClick(object? sender, EventArgs e)
    {
        string value = nationalityName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a nationality.";
            nationalityName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddNationalityAsync(value), nationalityName);
    }

    private async void AddReligionClick(object? sender, EventArgs e)
    {
        string value = religionName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a religion.";
            religionName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddReligionAsync(value), religionName);
    }

    private async void AddMotherTongueClick(object? sender, EventArgs e)
    {
        string value = motherTongueName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a value for mother tongue.";
            motherTongueName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddMotherTongueAsync(value), motherTongueName);
    }

    private async void AddFirstLanguageClick(object? sender, EventArgs e)
    {
        string value = firstLanguageName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a value for first language.";
            firstLanguageName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddFirstLanguageAsync(value), firstLanguageName);
    }

    private async void AddSecondLanguageClick(object? sender, EventArgs e)
    {
        string value = secondLanguageName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a value for second language.";
            secondLanguageName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddSecondLanguageAsync(value), secondLanguageName);
    }

    private async void AddMediumClick(object? sender, EventArgs e)
    {
        string value = mediumName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a value for medium.";
            mediumName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddMediumAsync(value), mediumName);
    }

    private async void AddCategoryClick(object? sender, EventArgs e)
    {
        string category = categoryName.Text.Trim();
        if (category.Length == 0)
        {
            feedback.Text = "Category name is required.";
            categoryName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddCategoryAsync(category), categoryName);
    }

    private async void AddSubcategoryClick(object? sender, EventArgs e)
    {
        string? category = subcategoryParent.SelectedItem?.Text;
        string subcategory = subcategoryName.Text.Trim();
        if (category is null || category.Length == 0 || subcategory.Length == 0)
        {
            feedback.Text = "Category and Sub Category are required.";
            return;
        }
        await SaveAsync(() => AdministrationData.AddSubcategoryAsync(category, subcategory), subcategoryName);
    }

    private async void AddSeatTypeClick(object? sender, EventArgs e)
    {
        string value = seatTypeName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a seat type.";
            seatTypeName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddSeatTypeAsync(value), seatTypeName);
    }

    private async void AddShiftClick(object? sender, EventArgs e)
    {
        string value = shiftName.Text.Trim();
        if (value.Length == 0)
        {
            feedback.Text = "Enter a shift.";
            shiftName.Focus();
            return;
        }
        await SaveAsync(() => AdministrationData.AddShiftAsync(value), shiftName);
    }

    private async void SetYearClick(object? sender, EventArgs e)
    {
        if (currentYear.SelectedItem?.Text is { Length: > 0 } year)
            await RunAsync(() => SaveCurrentYearAsync(year));
    }

    private void DeleteSettingClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not DataRowView record)
            return;

        Func<Task>? delete = e.Row.ViewTemplate switch
        {
            var template when template == classes.MasterTemplate =>
                () => AdministrationData.DeleteClassAsync(Convert.ToInt32(record["ID"])),
            var template when template == sections.MasterTemplate =>
                () => AdministrationData.DeleteSectionAsync(Convert.ToInt32(record["ID"])),
            var template when template == academicYears.MasterTemplate =>
                () => AdministrationData.DeleteYearAsync(LocalQuery.Text(record.Row, "Year")),
            var template when template == semesters.MasterTemplate =>
                () => AdministrationData.DeleteSemesterAsync(Convert.ToInt32(record["ID"])),
            var template when template == batches.MasterTemplate =>
                () => AdministrationData.DeleteBatchAsync(LocalQuery.Text(record.Row, "Batch")),
            var template when template == attendedExams.MasterTemplate =>
                () => AdministrationData.DeleteAttendedExamAsync(LocalQuery.Text(record.Row, "Exam")),
            var template when template == nationalityGrid.MasterTemplate =>
                () => AdministrationData.DeleteNationalityAsync(Convert.ToInt32(record["ID"])),
            var template when template == religionGrid.MasterTemplate =>
                () => AdministrationData.DeleteReligionAsync(Convert.ToInt32(record["ID"])),
            var template when template == motherTongueGrid.MasterTemplate =>
                () => AdministrationData.DeleteMotherTongueAsync(Convert.ToInt32(record["ID"])),
            var template when template == firstLanguageGrid.MasterTemplate =>
                () => AdministrationData.DeleteFirstLanguageAsync(Convert.ToInt32(record["ID"])),
            var template when template == secondLanguageGrid.MasterTemplate =>
                () => AdministrationData.DeleteSecondLanguageAsync(Convert.ToInt32(record["ID"])),
            var template when template == mediumGrid.MasterTemplate =>
                () => AdministrationData.DeleteMediumAsync(Convert.ToInt32(record["ID"])),
            var template when template == categoryGrid.MasterTemplate =>
                () => AdministrationData.DeleteCategoryAsync(Convert.ToInt32(record["ID"])),
            var template when template == subcategoryGrid.MasterTemplate =>
                () => AdministrationData.DeleteSubcategoryAsync(Convert.ToInt32(record["ID"])),
            var template when template == seatTypeGrid.MasterTemplate =>
                () => AdministrationData.DeleteSeatTypeAsync(LocalQuery.Text(record.Row, "SeatType")),
            var template when template == shiftGrid.MasterTemplate =>
                () => AdministrationData.DeleteShiftAsync(LocalQuery.Text(record.Row, "Shift")),
            var template when template == bankGrid.MasterTemplate =>
                () => AdministrationData.DeleteBankAsync(LocalQuery.Text(record.Row, "Bank")),
            var template when template == miscFeeGroupGrid.MasterTemplate =>
                () => AdministrationData.DeleteMiscFeeGroupAsync(LocalQuery.Text(record.Row, "GroupName")),
            var template when template == miscFeeSubgroupGrid.MasterTemplate =>
                () => AdministrationData.DeleteMiscFeeSubgroupAsync(Convert.ToInt32(record["ID"])),
            _ => null
        };
        if (delete != null)
            BeginInvoke(new Action(() => ConfirmSettingDeletion(delete)));
    }

    private async void ConfirmSettingDeletion(Func<Task> delete)
    {
        if (IsDisposed || !pages.Enabled || MessageBox.Show(this,
                "Are you sure you want to delete this setting? Related data might be affected.",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;

        await RunAsync(async () =>
        {
            await delete();
            if (IsDisposed) return;
            await RefreshDataAsync();
            if (!IsDisposed) feedback.Text = "Deleted successfully";
        });
    }

    private async Task SaveCurrentYearAsync(string year)
    {
        await AdministrationData.SetYearAsync(year);
        if (IsDisposed) return;
        await RefreshDataAsync();
        if (!IsDisposed) feedback.Text = $"{year} is now the current academic year.";
    }

    private Task SaveAsync(Func<Task> write, RadTextBox field) => RunAsync(async () =>
    {
        await write();
        if (IsDisposed) return;
        field.Clear();
        await RefreshDataAsync();
        if (!IsDisposed) feedback.Text = "Added successfully";
    });

    private async Task RunAsync(Func<Task> action)
    {
        pages.Enabled = false;
        feedback.Text = "";
        try
        {
            await action();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) pages.Enabled = true;
        }
    }

    private async Task RefreshDataAsync()
    {
        var data = await AdministrationData.LoadAsync();
        if (IsDisposed) return;

        string? selectedClass = sectionClass.SelectedItem?.Text;
        classes.DataSource = data.Classes;
        UpdateChoices(wipeCourse, data.Classes, "Class", wipeCourse.SelectedItem?.Text, false);
        wipeCourseButton.Enabled = wipeCourse.Items.Count > 0;
        sections.DataSource = data.Sections;
        academicYears.DataSource = data.Years;
        semesters.DataSource = data.Semesters;
        batches.DataSource = data.Batches;
        attendedExams.DataSource = data.AttendedExams;
        nationalityGrid.DataSource = data.Nationalities;
        motherTongueGrid.DataSource = data.MotherTongue;
        firstLanguageGrid.DataSource = data.FirstLanguage;
        secondLanguageGrid.DataSource = data.SecondLanguage;
        mediumGrid.DataSource = data.Medium;
        religionGrid.DataSource = data.Religions;
        seatTypeGrid.DataSource = data.SeatTypes;
        shiftGrid.DataSource = data.Shifts;
        categoryGrid.DataSource = data.Categories;
        subcategoryGrid.DataSource = data.Subcategories;
        UpdateChoices(subcategoryParent, data.Categories, "Category", subcategoryParent.SelectedItem?.Text, false);
        addSubcategory.Enabled = subcategoryParent.Items.Count > 0;
        UpdateChoices(semesterClass, data.Classes, "Class", semesterClass.SelectedItem?.Text, false);
        addSemester.Enabled = semesterClass.Items.Count > 0;
        UpdateChoices(sectionClass, data.Classes, "Class", selectedClass, false);
        UpdateChoices(currentYear, data.Years, "Year", data.Current, true);
        addSection.Enabled = sectionClass.Items.Count > 0;
        setYear.Enabled = currentYear.Items.Count > 0;
        currentYearStatus.Text = data.Current.Length == 0 ? "Not set" : $"Current: {data.Current}";
        currentInstructions.Text = currentYear.Items.Count == 0
            ? "Add an academic year to the list, then set it as current."
            : data.Current.Length > 0 && !data.Years.Rows.Cast<DataRow>().Any(row => LocalQuery.Text(row, "Year") == data.Current)
                ? "The current year is missing from the list. Add it again or choose another year."
                : "Choose from the Academic Years list. Add a missing year there first.";
        await RefreshFinanceAsync();
    }

    private static void UpdateChoices(RadDropDownList dropdown, DataTable data, string column,
        string? selection, bool selectFirst)
    {
        dropdown.Items.Clear();
        foreach (DataRow row in data.Rows)
        {
            string value = LocalQuery.Text(row, column);
            if (value.Length > 0) dropdown.Items.Add(value);
        }

        dropdown.SelectedIndex = selectFirst && dropdown.Items.Count > 0 ? 0 : -1;
        for (int i = 0; i < dropdown.Items.Count; i++)
        {
            if (dropdown.Items[i].Text != selection) continue;
            dropdown.SelectedIndex = i;
            break;
        }
        dropdown.Enabled = dropdown.Items.Count > 0;
    }
}
