using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FacultyCoreEditor : RadForm
{
    private readonly DataRow? expected;
    private bool saving;

    public FacultyCoreEditor() => InitializeComponent();

    internal FacultyCoreEditor(DataRow row) : this()
    {
        expected = row;
        facultyId.Text = LocalQuery.Text(row, "Facultyid");
        firstName.Text = LocalQuery.Text(row, "Faculty_Name");
        lastName.Text = LocalQuery.Text(row, "Last_Name");
        department.Text = LocalQuery.Text(row, "department");
        designation.Text = LocalQuery.Text(row, "Designation");
        qualification.Text = LocalQuery.Text(row, "Qualification");
        experience.Text = LocalQuery.Text(row, "Experience");
        joined.Text = LocalQuery.Text(row, "doj");
        mobile.Text = LocalQuery.Text(row, "MobileNo");
        email.Text = LocalQuery.Text(row, "email");
        SetOptions(gender, ["Male", "Female", "Other"], LocalQuery.Text(row, "Gender"));
        SetOptions(facultyType, ["Teaching", "Non-Teaching", "Admin", "Support Staff"], LocalQuery.Text(row, "Teaching_Nonteaching"));
        SetOptions(employment, ["Permanent", "Contract", "Part-time", "Guest", "Temporary"], LocalQuery.Text(row, "Employment_Type"));
    }

    private async void SaveClick(object? sender, EventArgs e)
    {
        if (expected == null || saving) return;
        var profile = new FacultyManagementData.CoreProfile(firstName.Text.Trim(), lastName.Text.Trim(), department.Text.Trim(),
            designation.Text.Trim(), qualification.Text.Trim(), experience.Text.Trim(), Choice(gender), joined.Text.Trim(),
            mobile.Text.Trim(), email.Text.Trim(), Choice(facultyType), Choice(employment));
        saving = true;
        save.Enabled = cancel.Enabled = fields.Enabled = false;
        feedback.Text = "Saving faculty profile…";
        bool saved = false;
        try
        {
            await FacultyManagementData.UpdateCoreAsync(expected, profile);
            saved = true;
        }
        catch (InvalidOperationException error)
        {
            feedback.Text = error.Message;
            if (profile.FirstName.Length == 0) firstName.Select();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = "Could not save the faculty profile.";
        }
        finally
        {
            saving = false;
            save.Enabled = cancel.Enabled = fields.Enabled = true;
        }
        if (saved) DialogResult = DialogResult.OK;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (saving && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    }

    private static string Choice(RadDropDownList control) => control.SelectedValue as string ?? "";

    private static void SetOptions(RadDropDownList control, string[] options, string existing)
    {
        control.Items.Add(new RadListDataItem("Not Set", ""));
        foreach (string option in options) control.Items.Add(new RadListDataItem(option, option));
        if (existing.Length > 0 && !options.Contains(existing, StringComparer.Ordinal))
            control.Items.Add(new RadListDataItem(existing, existing));
        control.SelectedValue = existing;
    }
}
