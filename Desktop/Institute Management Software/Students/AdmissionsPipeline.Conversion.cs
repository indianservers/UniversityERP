using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline
{
    private async void ConvertLeadClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled || !convertLead.Enabled || registry.CurrentRow is not GridViewDataRowInfo selected) return;
        string id = Convert.ToString(selected.Cells["ID"].Value) ?? "";
        DataRow? lead = leads.Rows.Cast<DataRow>().FirstOrDefault(row => Value(row, "id") == id);
        if (lead != null) await ConvertAdmissionLeadAsync(lead);
    }

    private async Task ConvertAdmissionLeadAsync(DataRow lead)
    {
        if (MdiParent is not MainWindow shell) return;
        string id = Value(lead, "id");

        string linked = Value(lead, "converted_student_id");
        if (linked.Length != 0)
        {
            shell.OpenStudentDetails(linked);
            return;
        }

        using var registration = new AddStudent(lead);
        if (registration.ShowDialog(this) != DialogResult.OK || registration.ConvertedStudentId is not string studentId) return;
        await LoadLeads($"Lead converted to student {studentId}");
        if (IsDisposed) return;
        var converted = registry.Rows.FirstOrDefault(row => Convert.ToString(row.Cells["ID"].Value) == id);
        if (converted != null) registry.CurrentRow = converted;
    }
}
