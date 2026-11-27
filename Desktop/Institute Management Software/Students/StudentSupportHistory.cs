using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentSupportHistory : RadForm
{
    private readonly int recordId;

    public StudentSupportHistory() => InitializeComponent();

    internal StudentSupportHistory(int recordId, string recordTitle) : this()
    {
        this.recordId = recordId;
        heading.Text = recordTitle;
    }

    private async void HistoryShown(object? sender, EventArgs e)
    {
        if (recordId == 0) return;
        try
        {
            var records = await LocalQuery.RunAsync(async db =>
            {
                if (!await LocalQuery.HasColumnAsync(db, "student_support_history", "id").ConfigureAwait(false))
                    return new DataTable();
                return await LocalQuery.ReadAsync(db, """
                    SELECT h.action,h.actor,h.created_at,h.snapshot FROM student_support_history h
                    JOIN student_support_records r ON r.id=h.record_id
                    WHERE h.record_id=@id ORDER BY h.id DESC
                    """, ("id", recordId)).ConfigureAwait(false);
            });
            if (IsDisposed) return;
            var table = new DataTable();
            foreach (string field in new[] { "Action", "Actor", "Recorded at", "Revision", "Details" }) table.Columns.Add(field);
            foreach (DataRow row in records.Rows)
            {
                var snapshot = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(LocalQuery.Text(row, "snapshot"));
                string revision = Value(snapshot, "version"), notesRevision = Value(snapshot, "notes_revision");
                table.Rows.Add(row["action"], row["actor"], Convert.ToDateTime(row["created_at"]).ToString("yyyy-MM-dd HH:mm"),
                    revision.Length != 0 ? $"Record {revision}" : notesRevision.Length != 0 ? $"Notes {notesRevision}" : "",
                    Describe(snapshot));
            }
            historyRows.DataSource = table;
            historyRows.Columns["Details"].IsVisible = false;
            feedback.Text = table.Rows.Count == 0 ? "No recorded changes yet." : "";
            ShowSnapshot(this, null);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
    }

    private void ShowSnapshot(object? sender, CurrentRowChangedEventArgs? e) =>
        snapshotText.Text = historyRows.CurrentRow is GridViewDataRowInfo row && historyRows.Columns.Contains("Details")
            ? Convert.ToString(row.Cells["Details"].Value) ?? "" : "";

    private static string Describe(Dictionary<string, object> snapshot)
    {
        if (snapshot.TryGetValue("response", out var response) && response is Dictionary<string, object> portal)
            return $"{Value(snapshot, "audience")} · {Value(portal, "username")}\n{Value(portal, "feedback")}\n" +
                   $"Rating: {Value(portal, "parent_rating")} · {Value(portal, "parent_response")}\n" +
                   $"Acknowledged notes revision {Value(portal, "acknowledged_revision")} {Value(portal, "acknowledged_at")}";
        if (snapshot.TryGetValue("action", out var action) && action is Dictionary<string, object> followup)
            return $"{Value(snapshot, "audience")} · {Value(followup, "text")} · {Value(followup, "status")}\n{Value(followup, "outcome")}";
        return string.Join(Environment.NewLine, new[]
        {
            ("Title", "title"), ("Meeting date", "meeting_date"), ("Teacher", "teacher"),
            ("Agenda", "agenda"), ("Parent summary", "parent_summary"), ("Staff notes", "internal_notes"),
            ("Parent feedback", "parent_feedback"), ("Student feedback", "student_feedback")
        }.Select(pair => (pair.Item1, Value(snapshot, pair.Item2)))
            .Where(pair => pair.Item2.Length != 0).Select(pair => $"{pair.Item1}: {pair.Item2}"));
    }

    private static string Value(Dictionary<string, object> row, string key) =>
        row.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";
}
