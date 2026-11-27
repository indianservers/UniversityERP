using System.Data;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

public sealed partial class StudentSupport
{
    private async void NewRecordClicked(object? sender, EventArgs e) => await OpenEditor(null);

    private async void EditRecordClicked(object? sender, EventArgs e)
    {
        if (loadedScope == "Active" && SelectedRecord() is SupportRecord record && int.TryParse(record.Id, out int id))
            await OpenEditor(id);
    }

    private Task OpenEditor(int? id) => RunAsync(async () =>
    {
        if (student.DataSource is not DataTable students) return;
        Dictionary<string, object>? initial = null;
        int? version = null;
        if (id.HasValue)
        {
            var rows = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT stud_id,details,version,archived_at,deleted_at FROM student_support_records WHERE id=@id
                """, ("id", id.Value)));
            if (rows.Rows.Count == 0) throw new InvalidOperationException("Support record not found");
            var row = rows.Rows[0];
            if (!row.IsNull("archived_at") || !row.IsNull("deleted_at"))
                throw new InvalidOperationException("Restore this record before editing");
            version = Convert.ToInt32(row["version"]);
            initial = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }
                .Deserialize<Dictionary<string, object>>(LocalQuery.Text(row, "details"));
            initial["stud_id"] = LocalQuery.Text(row, "stud_id");
            initial["id"] = id.Value;
            initial["version"] = version.Value;
        }
        using var editor = new StudentSupportEditor(students.Copy(), initial,
            fields => StudentSupportSaveData.SaveAsync(id, version, fields));
        if (editor.ShowDialog(this) != DialogResult.OK) return;
        await LoadRecords();
        feedback.Text = "Saved. Notes and actions are available in Student 360.";
    });
}
