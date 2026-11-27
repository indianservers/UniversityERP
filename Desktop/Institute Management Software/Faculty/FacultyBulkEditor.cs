using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FacultyBulkEditor : RadForm
{
    private readonly DataRow[] target = [];
    private bool saving;

    public FacultyBulkEditor()
    {
        InitializeComponent();
        status.Items.Add(new RadListDataItem("No Change", ""));
        status.Items.Add(new RadListDataItem("Active", "true"));
        status.Items.Add(new RadListDataItem("Inactive", "false"));
        status.SelectedIndex = 0;
    }

    internal FacultyBulkEditor(DataRow[] target, bool selected) : this()
    {
        this.target = target;
        scope.Text = $"{(selected ? "Selected records" : "Visible records")}: {target.Length:N0}";
    }

    private async void ApplyClick(object? sender, EventArgs e)
    {
        if (saving || target.Length == 0) return;
        string departmentValue = department.Text.Trim(), designationValue = designation.Text.Trim();
        bool? active = status.SelectedValue switch { "true" => true, "false" => false, _ => null };
        if (departmentValue.Length == 0 && designationValue.Length == 0 && active == null)
        {
            feedback.Text = "Choose at least one bulk value.";
            return;
        }
        saving = true;
        apply.Enabled = cancel.Enabled = department.Enabled = designation.Enabled = status.Enabled = false;
        feedback.Text = "Updating faculty…";
        bool updated = false;
        try
        {
            await FacultyManagementData.BulkUpdateAsync(target, departmentValue, designationValue, active, Environment.UserName);
            updated = true;
        }
        catch (InvalidOperationException error) { feedback.Text = error.Message; }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { feedback.Text = "Could not update faculty."; }
        finally
        {
            saving = false;
            apply.Enabled = cancel.Enabled = department.Enabled = designation.Enabled = status.Enabled = true;
        }
        if (updated) DialogResult = DialogResult.OK;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (saving && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    }
}
