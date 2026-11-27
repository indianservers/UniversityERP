using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline
{
    private async void ArchiveLeadClicked(object? sender, EventArgs e)
    {
        if (!archiveLead.Enabled) return;
        if (MessageBox.Show(this, "Archive the selected lead?", Text, MessageBoxButtons.YesNo,
            MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
            await ChangeLeadArchive(false);
    }

    private async void RestoreLeadClicked(object? sender, EventArgs e)
    {
        if (restoreLead.Enabled) await ChangeLeadArchive(true);
    }

    private async void DeleteLeadClicked(object? sender, EventArgs e)
    {
        if (!deleteLead.Enabled) return;
        if (MessageBox.Show(this, "Delete this lead permanently? This cannot be undone.", Text,
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        await ChangeLead("DELETE FROM admissions_pipeline_leads WHERE id=@id", "Lead deleted");
    }

    private Task ChangeLeadArchive(bool restoring)
    {
        string sql = restoring ? """
            UPDATE admissions_pipeline_leads
            SET archived=0, archive_reason=NULL,
                status=CASE WHEN status='archived' THEN CASE
                    WHEN admission_number<>'' THEN 'won' WHEN lost_reason<>'' THEN 'lost' ELSE 'open' END
                    ELSE status END
            WHERE id=@id AND COALESCE(archived,0)=1
            """ : """
            UPDATE admissions_pipeline_leads SET archived=1, archive_reason=@reason
            WHERE id=@id AND COALESCE(archived,0)=0
            """;
        return ChangeLead(sql, restoring ? "Lead restored" : "Lead archived");
    }

    private async Task ChangeLead(string sql, string notice)
    {
        if (!apply.Enabled || registry.CurrentRow is not GridViewDataRowInfo row ||
            !int.TryParse(Convert.ToString(row.Cells["ID"].Value), out int id)) return;

        string reason = archiveReason.Text.Trim();
        apply.Enabled = clear.Enabled = archiveLead.Enabled = restoreLead.Enabled = deleteLead.Enabled = false;
        try
        {
            await LocalQuery.RunAsync(async db =>
            {
                using var command = LocalQuery.Command(db, sql, ("id", id), ("reason", reason));
                if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                    throw new InvalidOperationException("Lead is no longer in this register.");
                return true;
            });
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
            return;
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
        archiveReason.Clear();
        await LoadLeads(notice);
    }
}
