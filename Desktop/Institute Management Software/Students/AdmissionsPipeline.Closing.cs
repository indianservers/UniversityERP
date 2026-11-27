using System.Data;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline
{
    private async void ClosingDeskClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled) return;
        string id = registry.CurrentRow is GridViewDataRowInfo selected
            ? Convert.ToString(selected.Cells["ID"].Value) ?? "" : "";
        DataRow? lead = leads.Rows.Cast<DataRow>().FirstOrDefault(row => Value(row, "id") == id);
        apply.Enabled = clear.Enabled = false;
        ShowDetails();
        string? notice = null;
        DataRow? conversionLead = null;
        try
        {
            var classes = await LocalQuery.RunAsync(async db =>
                await LocalQuery.ReadAsync(db, "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course")
                    .ConfigureAwait(false));
            if (IsDisposed) return;
            using var dialog = new AdmissionsClosingDesk(lead, classes.Rows.Cast<DataRow>().Select(row => Value(row, "Course")), leads.Rows.Cast<DataRow>());
            if (dialog.ShowDialog(this) != DialogResult.OK || dialog.SelectedLeadId is not int leadId) return;

            if (dialog.Outcome == "convert")
                conversionLead = leads.Rows.Cast<DataRow>().FirstOrDefault(row => Value(row, "id") == leadId.ToString());
            else
            {
                await SaveClosingAsync(dialog, leadId);
                notice = $"Lead closed as {dialog.Outcome}";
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
        if (IsDisposed) return;
        if (conversionLead != null) await ConvertAdmissionLeadAsync(conversionLead);
        else if (notice != null) await LoadLeads(notice);
    }

    private static async Task SaveClosingAsync(AdmissionsClosingDesk dialog, int leadId)
    {
        string outcome = dialog.Outcome;
        string admission = outcome == "won" ? dialog.AdmissionNumber : "";
        string reason = outcome == "lost" ? dialog.LostReason : "";
        string admissionClass = dialog.AdmissionClass;
        object joining = (object?)dialog.JoiningDate ?? DBNull.Value;
        string fee = dialog.FeeStatus;
        string documentsJson = new JavaScriptSerializer().Serialize(dialog.Documents);
        await LocalQuery.RunAsync(async db =>
        {
            using var command = LocalQuery.Command(db, """
                UPDATE admissions_pipeline_leads
                SET status=@status, stage='closing', closed_at=NOW(), lost_reason=@reason,
                    admission_number=@admission, class_interest=COALESCE(NULLIF(@class,''),class_interest),
                    joining_date=@joining, application_fee_status=@fee, document_checklist=@documents, archived=0
                WHERE id=@id AND COALESCE(archived,0)=0 AND COALESCE(converted_student_id,'')=''
                """, ("status", outcome), ("reason", reason), ("admission", admission), ("class", admissionClass),
                ("joining", joining), ("fee", fee), ("documents", documentsJson), ("id", leadId));
            if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                throw new InvalidOperationException("This lead is missing, archived, or already converted.");
            return true;
        });
    }
}
