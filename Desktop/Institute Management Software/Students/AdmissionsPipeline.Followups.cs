using System.Data;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsPipeline
{
    private async void AddFollowupClicked(object? sender, EventArgs e)
    {
        if (!apply.Enabled || !addFollowup.Enabled || registry.CurrentRow is not GridViewDataRowInfo row ||
            !int.TryParse(Convert.ToString(row.Cells["ID"].Value), out int id)) return;
        using var editor = new AdmissionsFollowupEditor(Convert.ToString(row.Cells["Lead"].Value) ?? "",
            (date, mode, outcome, remarks, nextStage, nextDate) => SaveFollowupAsync(id, date, mode, outcome, remarks, nextStage, nextDate));
        if (editor.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        await LoadLeads();
    }

    internal static Task SaveFollowupAsync(int id, DateTime date, string mode, string outcome, string remarks,
        string nextStage, DateTime? nextDate, int? followupId = null)
    {
        if (mode is not ("Call" or "WhatsApp" or "SMS" or "Visit" or "Email" or "Meeting"))
            throw new InvalidOperationException("Invalid interaction mode.");
        if (outcome is not ("Interested" or "No Response" or "Visit Fixed" or "Not Interested" or "Call Back"))
            throw new InvalidOperationException("Follow-up date and outcome are required.");
        if (nextStage is not ("" or "new" or "contacted" or "visit_scheduled" or "visit_done" or "application_started" or "closing"))
            throw new InvalidOperationException("Invalid next stage.");
        if (outcome != "Not Interested" && !nextDate.HasValue)
            throw new InvalidOperationException("Next follow-up date is required for this outcome.");
        if (nextDate?.Date < date.Date)
            throw new InvalidOperationException("Next follow-up cannot be before the interaction date.");

        return LocalQuery.RunAsync(async db =>
        {
            using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
            await LockActiveLead(tx, id).ConfigureAwait(false);

            using var baseline = FollowupCommand(tx, """
                UPDATE admissions_pipeline_leads
                SET followup_base_stage=stage,followup_base_date=follow_up_date WHERE id=@id
                AND NOT EXISTS (SELECT 1 FROM admissions_pipeline_followups WHERE lead_id=@id)
                """, ("id", id));
            await baseline.ExecuteNonQueryAsync().ConfigureAwait(false);
            string writeSql = followupId.HasValue ? """
                UPDATE admissions_pipeline_followups
                SET follow_up_date=@date,interaction_mode=@mode,outcome=@outcome,remarks=@remarks,
                    next_stage=@stage,next_follow_up_date=@nextDate
                WHERE id=@followup AND lead_id=@id
                """ : """
                INSERT INTO admissions_pipeline_followups
                    (lead_id,follow_up_date,interaction_mode,outcome,remarks,next_stage,next_follow_up_date)
                VALUES (@id,@date,@mode,@outcome,@remarks,@stage,@nextDate)
                """;
            using var insert = FollowupCommand(tx, writeSql, ("followup", (object?)followupId ?? DBNull.Value),
                ("id", id), ("date", date.Date), ("mode", mode), ("outcome", outcome),
                ("remarks", remarks.Trim()), ("stage", nextStage), ("nextDate", (object?)nextDate?.Date ?? DBNull.Value));
            if (await insert.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                throw new InvalidOperationException("Follow-up not found.");
            await SyncFollowupPlan(tx, id, followupId).ConfigureAwait(false);
            tx.Commit();
            return true;
        });
    }

    internal static Task DeleteFollowupAsync(int id, int followupId) =>
        LocalQuery.RunAsync(async db =>
        {
            using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
            await LockActiveLead(tx, id).ConfigureAwait(false);
            using var delete = FollowupCommand(tx,
                "DELETE FROM admissions_pipeline_followups WHERE id=@followup AND lead_id=@id",
                ("id", id), ("followup", followupId));
            if (await delete.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
                throw new InvalidOperationException("Follow-up not found.");
            await SyncFollowupPlan(tx, id, followupId).ConfigureAwait(false);
            tx.Commit();
            return true;
        });

    private static async Task LockActiveLead(MySqlTransaction tx, int id)
    {
        using var lead = FollowupCommand(tx, """
            SELECT IF(COALESCE(archived,0)=0 AND status='open',1,0)
            FROM admissions_pipeline_leads WHERE id=@id FOR UPDATE
            """, ("id", id));
        var active = await lead.ExecuteScalarAsync().ConfigureAwait(false);
        if (active == null) throw new InvalidOperationException("Lead not found.");
        if (Convert.ToInt32(active) == 0)
            throw new InvalidOperationException("Only open, active leads can be changed through this action.");
    }

    private static async Task SyncFollowupPlan(MySqlTransaction tx, int id, int? changedId)
    {
        using var sync = FollowupCommand(tx, """
            UPDATE admissions_pipeline_leads
            SET stage=COALESCE((SELECT next_stage FROM admissions_pipeline_followups
                WHERE lead_id=@id AND COALESCE(next_stage,'')<>'' ORDER BY id DESC LIMIT 1),followup_base_stage,'new'),
                follow_up_date=CASE WHEN EXISTS (SELECT 1 FROM admissions_pipeline_followups WHERE lead_id=@id)
                    THEN (SELECT next_follow_up_date FROM admissions_pipeline_followups WHERE lead_id=@id ORDER BY id DESC LIMIT 1)
                    ELSE followup_base_date END
            WHERE id=@id AND (@changed IS NULL OR @changed >=
                COALESCE((SELECT MAX(id) FROM admissions_pipeline_followups WHERE lead_id=@id),0))
            """, ("id", id), ("changed", (object?)changedId ?? DBNull.Value));
        await sync.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static MySqlCommand FollowupCommand(MySqlTransaction tx, string sql, params (string Name, object Value)[] parameters)
    {
        var command = LocalQuery.Command(tx.Connection, sql, parameters);
        command.Transaction = tx;
        return command;
    }
}
