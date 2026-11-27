using System.Globalization;

namespace Institute_Management_Software;

public sealed partial class FacultyRegistration
{
    private readonly List<FacultyRegistrationData.Skill> skillRecords = [];
    private int skillEditIndex = -1;
    private static readonly FacultyRegistrationData.Skill EmptySkill = new("", "", "", "", "");

    private FacultyRegistrationData.Skill ReadSkill() => new(Value(skillName),
        skillCategory.SelectedIndex <= 0 ? "" : Value(skillCategory),
        skillLevel.SelectedIndex <= 0 ? "" : Value(skillLevel), Value(skillYears), Value(skillNotes));

    private void AddSkill(object? sender, EventArgs e)
    {
        var row = ReadSkill();
        if (row.Name.Length == 0)
        {
            status.Text = "Skill Name is required.";
            return;
        }
        if (row.Years.Length > 0 &&
            (!decimal.TryParse(row.Years, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var years) || years < 0))
        {
            status.Text = "Enter a non-negative number of years.";
            return;
        }
        int duplicate = skillRecords.FindIndex(existing => string.Equals(existing.Name, row.Name, StringComparison.OrdinalIgnoreCase));
        if (duplicate >= 0 && duplicate != skillEditIndex)
        {
            status.Text = "This skill has already been added.";
            return;
        }
        if (skillEditIndex >= 0)
            skillRecords[skillEditIndex] = row;
        else
        {
            if (skillRecords.Count >= 500)
            {
                status.Text = "A faculty profile can have up to 500 skills.";
                return;
            }
            skillRecords.Add(row);
        }
        BindSkills();
        ResetSkill();
        dirty = true;
        status.Text = "Skill ready to save.";
    }

    private void EditSkill(object? sender, EventArgs e)
    {
        if (skillsGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Skill row)
        {
            status.Text = "Select a skill to edit.";
            return;
        }
        skillEditIndex = skillRecords.FindIndex(item => ReferenceEquals(item, row));
        skillName.Text = row.Name;
        skillCategory.SelectedIndex = Math.Max(0, skillCategory.FindStringExact(row.Category));
        skillLevel.SelectedIndex = Math.Max(0, skillLevel.FindStringExact(row.Level));
        skillYears.Text = row.Years;
        skillNotes.Text = row.Notes;
        skillAdd.Text = "Apply Changes";
    }

    private void RemoveSkill(object? sender, EventArgs e)
    {
        if (skillsGrid.CurrentRow?.DataBoundItem is not FacultyRegistrationData.Skill row)
        {
            status.Text = "Select a skill to remove.";
            return;
        }
        int index = skillRecords.FindIndex(item => ReferenceEquals(item, row));
        if (index < 0)
            return;
        skillRecords.RemoveAt(index);
        BindSkills();
        ResetSkill();
        dirty = true;
        status.Text = "Skill removed from this registration.";
    }

    private void ClearSkill(object? sender, EventArgs e) => ResetSkill();

    private void BindSkills() => skillsGrid.DataSource = skillRecords.ToArray();

    private void ResetSkill()
    {
        skillEditIndex = -1;
        skillName.Clear();
        skillYears.Clear();
        skillNotes.Clear();
        skillCategory.SelectedIndex = 0;
        skillLevel.SelectedIndex = 0;
        skillAdd.Text = "Add Skill";
    }
}
