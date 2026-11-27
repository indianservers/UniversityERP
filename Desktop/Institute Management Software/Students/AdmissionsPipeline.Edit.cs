using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline
{
    private async void NewLeadClicked(object? sender, EventArgs e) => await OpenLeadEditor(null);

    private async void EditLeadClicked(object? sender, EventArgs e)
    {
        if (!editLead.Enabled || registry.CurrentRow is not GridViewDataRowInfo selected) return;
        string id = Convert.ToString(selected.Cells["ID"].Value) ?? "";
        var lead = leads.Rows.Cast<DataRow>().FirstOrDefault(row => Value(row, "id") == id);
        if (lead != null) await OpenLeadEditor(lead);
    }

    private async Task OpenLeadEditor(DataRow? lead)
    {
        if (!apply.Enabled) return;
        apply.Enabled = clear.Enabled = false;
        ShowDetails();
        int? savedId = null;
        bool created = false;
        try
        {
            var options = await LocalQuery.RunAsync(async db =>
            {
                var courses = await LocalQuery.ReadAsync(db, "SELECT DISTINCT Course FROM primarydata_courses ORDER BY Course").ConfigureAwait(false);
                var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false);
                var owners = await LocalQuery.ReadAsync(db, "SELECT DISTINCT assigned_to FROM admissions_pipeline_leads ORDER BY assigned_to").ConfigureAwait(false);
                using var year = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
                string current = Convert.ToString(await year.ExecuteScalarAsync().ConfigureAwait(false)) ?? "";
                var sources = await LocalQuery.HasColumnAsync(db, "admissions_pipeline_sources", "source_name").ConfigureAwait(false)
                    ? (await LocalQuery.ReadAsync(db, "SELECT category, source_name FROM admissions_pipeline_sources WHERE active=1 ORDER BY category,source_name")
                        .ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => (Value(row, "category"), Value(row, "source_name"))).ToArray()
                    : Array.Empty<(string, string)>();
                return (Choices(courses, "Course"), Choices(years, "AcademicYears"), Choices(owners, "assigned_to"), current, sources);
            });
            if (IsDisposed) return;
            using var editor = new AdmissionsLeadEditor(lead, options.Item1, options.Item2, options.Item3, options.current, options.sources, leads.Rows.Cast<DataRow>().ToArray());
            if (editor.ShowDialog(this) == DialogResult.OK)
            {
                savedId = editor.SavedId;
                created = editor.SavedAsNew;
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                apply.Enabled = clear.Enabled = true;
                ShowDetails();
            }
        }

        if (IsDisposed || savedId == null) return;
        await LoadLeads(created ? "Lead created" : "Lead updated");
        if (IsDisposed) return;
        var saved = registry.Rows.FirstOrDefault(row => Convert.ToString(row.Cells["ID"].Value) == savedId.ToString());
        if (saved != null) registry.CurrentRow = saved;
    }

    private static string[] Choices(DataTable table, string field) =>
        table.Rows.Cast<DataRow>().Select(row => Value(row, field)).Where(value => value.Length != 0).Distinct().ToArray();
}
