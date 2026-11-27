using System.Globalization;

namespace Institute_Management_Software;

public sealed partial class FacultyRegistration
{
    private readonly List<FacultyRegistrationData.WorkHistory> workHistory = [];
    private int experienceEditIndex = -1;
    private static readonly FacultyRegistrationData.WorkHistory EmptyExperience =
        new("", "", "", "", "", false, "", "", "", "");

    private FacultyRegistrationData.WorkHistory ReadExperience() => new(
        Value(experienceOrganization), Value(experienceDesignation), Value(experienceDepartment),
        DateText(experienceStart), experienceCurrent.IsChecked ? "" : DateText(experienceEnd),
        experienceCurrent.IsChecked, experienceEngagement.SelectedIndex <= 0 ? "" : Value(experienceEngagement),
        Value(experienceSubjects), Value(experienceResponsibilities), Value(experienceAchievements));

    private void AddExperience(object? sender, EventArgs e)
    {
        var row = ReadExperience();
        if (FacultyRegistrationData.ValidateExperience(row, DateTime.Today) is { } error)
        {
            status.Text = error;
            return;
        }
        if (experienceEditIndex >= 0)
            workHistory[experienceEditIndex] = row;
        else
            workHistory.Add(row);
        BindExperience();
        ResetExperience();
        dirty = true;
        status.Text = "Experience ready to save.";
    }

    private void EditExperience(object? sender, EventArgs e)
    {
        if (experienceGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.WorkHistory row)
        {
            status.Text = "Select an experience record to edit.";
            return;
        }
        experienceEditIndex = workHistory.FindIndex(item => ReferenceEquals(item, row));
        experienceOrganization.Text = row.Organization;
        experienceDesignation.Text = row.Designation;
        experienceDepartment.Text = row.Department;
        experienceStart.NullableValue = ParseExperienceDate(row.Start);
        experienceEnd.NullableValue = ParseExperienceDate(row.End);
        experienceCurrent.IsChecked = row.Current;
        experienceEngagement.SelectedIndex = Math.Max(0, experienceEngagement.FindStringExact(row.Engagement));
        experienceSubjects.Text = row.Subjects;
        experienceResponsibilities.Text = row.Responsibilities;
        experienceAchievements.Text = row.Achievements;
        experienceAdd.Text = "Apply Changes";
    }

    private void RemoveExperience(object? sender, EventArgs e)
    {
        if (experienceGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.WorkHistory row)
        {
            status.Text = "Select an experience record to remove.";
            return;
        }
        int index = workHistory.FindIndex(item => ReferenceEquals(item, row));
        if (index < 0)
            return;
        workHistory.RemoveAt(index);
        BindExperience();
        ResetExperience();
        dirty = true;
        status.Text = "Experience removed from this registration.";
    }

    private void ClearExperience(object? sender, EventArgs e) => ResetExperience();

    private void ExperienceCurrentChanged(object? sender, EventArgs e)
    {
        experienceEnd.Enabled = !experienceCurrent.IsChecked;
        MarkDirty(sender, e);
    }

    private void BindExperience()
    {
        experienceGrid.DataSource = workHistory.ToArray();
        experienceTotal.Text = $"Total experience: {FacultyRegistrationData.ExperienceYears(workHistory, DateTime.Today)} years";
    }

    private void ResetExperience()
    {
        experienceEditIndex = -1;
        foreach (var input in new[] { experienceOrganization, experienceDesignation, experienceDepartment,
            experienceSubjects, experienceResponsibilities, experienceAchievements })
            input.Clear();
        experienceStart.NullableValue = null;
        experienceEnd.NullableValue = null;
        experienceCurrent.IsChecked = false;
        experienceEnd.Enabled = true;
        experienceEngagement.SelectedIndex = 0;
        experienceAdd.Text = "Add Experience";
    }

    private static DateTime? ParseExperienceDate(string value) => value.Length == 0
        ? null : DateTime.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture);
}
