using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceManagement
{
    private static WorkspacePreferences LoadFilterPreferences() =>
        WorkspacePreferences.Load(Path.ChangeExtension(WorkspacePreferences.CurrentScope(), ".grievance-filters.json"));

    private void RefreshSavedFilters()
    {
        Options(savedFilter, "Saved filter");
        foreach (string name in LoadFilterPreferences().GrievanceFilters.Keys)
            savedFilter.Items.Add(new RadListDataItem(name) { Value = name });
    }

    private void SaveFilterClicked(object? sender, EventArgs e)
    {
        if (!refresh.Enabled) return;
        string name = filterName.Text.Trim();
        if (name.Length == 0)
        {
            feedback.Text = "Enter a filter name.";
            return;
        }

        try
        {
            var preferences = LoadFilterPreferences();
            preferences.GrievanceFilters[name] = new Dictionary<string, string>
            {
                ["q"] = search.Text,
                ["student"] = student.Text,
                ["complainant_type"] = Convert.ToString(complainantType.SelectedValue) ?? "",
                ["status"] = Convert.ToString(status.SelectedValue) ?? "",
                ["priority"] = Convert.ToString(priority.SelectedValue) ?? "",
                ["category"] = Convert.ToString(category.SelectedValue) ?? "",
                ["department"] = Convert.ToString(department.SelectedValue) ?? "",
                ["date_from"] = SavedDate(filedFrom),
                ["date_to"] = SavedDate(filedThrough)
            };
            preferences.Save();
            savedFilter.Items.Clear();
            RefreshSavedFilters();
            filterName.Clear();
            feedback.Text = "Filter saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            feedback.Text = error.Message;
        }
    }

    private async void SavedFilterChanged(object? sender, EventArgs e)
    {
        string name = Convert.ToString(savedFilter.SelectedValue) ?? "";
        if (!refresh.Enabled || name.Length == 0 ||
            !LoadFilterPreferences().GrievanceFilters.TryGetValue(name, out var filter)) return;

        string Get(string field) => filter.TryGetValue(field, out var value) ? value : "";
        search.Text = Get("q");
        student.Text = Get("student");
        scope.SelectedIndex = 0;
        complainantType.SelectedValue = Get("complainant_type");
        status.SelectedValue = Get("status");
        priority.SelectedValue = Get("priority");
        category.SelectedValue = Get("category");
        department.SelectedValue = Get("department");
        RestoreDate(filedFrom, Get("date_from"));
        RestoreDate(filedThrough, Get("date_to"));
        await LoadTickets();
    }

    private static string SavedDate(DateTimePicker picker) =>
        picker.Checked ? picker.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "";

    private static void RestoreDate(DateTimePicker picker, string raw)
    {
        bool valid = DateTime.TryParseExact(raw, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            && date >= picker.MinDate && date <= picker.MaxDate;
        if (valid) picker.Value = date;
        picker.Checked = valid;
    }
}
