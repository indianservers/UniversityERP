using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsFollowupHistory : RadForm
{
    private int leadId;
    private bool editable;
    private string code = "";
    internal bool Changed { get; private set; }

    public AdmissionsFollowupHistory() => InitializeComponent();

    internal AdmissionsFollowupHistory(int id, string code, bool editable) : this()
    {
        leadId = id;
        this.code = code;
        this.editable = editable;
        Text = $"Follow-up history · {code}";
        historyAdd.Enabled = editable;
        queueLayout.Visible = false;
        layout.RowStyles[0].Height = 0;
    }

    private void RowChanged(object? sender, CurrentRowChangedEventArgs? e)
    {
        view.Enabled = !updatingQueue && historyGrid.Enabled && historyGrid.CurrentRow is GridViewDataRowInfo && historyGrid.Columns.Contains("ID");
        edit.Enabled = delete.Enabled = view.Enabled && editable;
        if (entryDetails.Visible) ShowEntryDetails();
    }

    private void ViewClicked(object? sender, EventArgs e) => ShowEntryDetails();

    private void ShowEntryDetails()
    {
        entryDetails.Visible = view.Enabled;
        layout.RowStyles[4].Height = view.Enabled ? 155 : 0;
        if (!view.Enabled || historyGrid.CurrentRow is not GridViewDataRowInfo row)
        {
            entryDetails.Clear();
            return;
        }

        string Display(string field)
        {
            object? value = historyGrid.Columns.Contains(field) ? row.Cells[field].Value : null;
            string text = field == "Next stage" ? AdmissionsBoard.StageLabel(Convert.ToString(value) ?? "") :
                value is DateTime date ? date.ToString("yyyy-MM-dd HH:mm") : Convert.ToString(value) ?? "";
            return string.IsNullOrWhiteSpace(text) ? "--" : text;
        }
        entryDetails.Text = string.Join(Environment.NewLine,
            new[] { "Follow-up date", "Mode", "Outcome", "Next stage", "Next follow-up", "Remarks", "Created", "Updated" }
                .Select(field => $"{field}: {Display(field)}"));
    }

    private async void EditClicked(object? sender, EventArgs e)
    {
        if (!edit.Enabled || historyGrid.CurrentRow is not GridViewDataRowInfo row) return;
        string Value(string field) => Convert.ToString(row.Cells[field].Value) ?? "";
        DateTime? Date(string field) => DateTime.TryParseExact(Value(field), "yyyy-MM-dd",
            System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var value) ? value : null;
        int id = Convert.ToInt32(row.Cells["ID"].Value);
        using var dialog = new AdmissionsFollowupEditor(code, (date, mode, outcome, remarks, nextStage, nextDate) =>
            AdmissionsPipeline.SaveFollowupAsync(leadId, date, mode, outcome, remarks, nextStage, nextDate, id));
        dialog.LoadEntry(Date("Follow-up date"), Value("Mode"), Value("Outcome"), Value("Remarks"), Value("Next stage"), Date("Next follow-up"));
        if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
        Changed = true;
        if (refreshQueue == null) await LoadHistory();
        else await UpdateQueueHistory(true);
    }

    private async void DeleteClicked(object? sender, EventArgs e)
    {
        if (!delete.Enabled || historyGrid.CurrentRow is not GridViewDataRowInfo row) return;
        int id = Convert.ToInt32(row.Cells["ID"].Value);
        if (MessageBox.Show(this, "Delete this follow-up?", Text, MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;

        historyGrid.Enabled = historyAdd.Enabled = view.Enabled = edit.Enabled = delete.Enabled = false;
        try
        {
            await AdmissionsPipeline.DeleteFollowupAsync(leadId, id);
            Changed = true;
            if (IsDisposed) return;
            if (refreshQueue == null) await LoadHistory();
            else await UpdateQueueHistory(true);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                historyGrid.Enabled = true;
                historyAdd.Enabled = editable;
                RowChanged(null, null);
            }
        }
    }

    private async void HistoryShown(object? sender, EventArgs e) => await LoadHistory();

    private async Task LoadHistory()
    {
        if (leadId == 0) return;
        try
        {
            var rows = await ReadHistoryAsync(leadId);
            if (IsDisposed) return;
            historyGrid.DataSource = rows;
            if (historyGrid.Columns.Contains("ID")) historyGrid.Columns["ID"].IsVisible = false;
            if (historyGrid.Columns.Contains("Created")) historyGrid.Columns["Created"].IsVisible = false;
            if (historyGrid.Columns.Contains("Updated")) historyGrid.Columns["Updated"].IsVisible = false;
            RowChanged(null, null);
            feedback.Text = rows.Rows.Count == 0 ? "No follow-ups recorded." : $"{rows.Rows.Count} follow-ups";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feedback.Text = error.Message;
        }
    }

    internal static Task<DataTable> ReadHistoryAsync(int leadId) =>
        LocalQuery.RunAsync(async db =>
        {
            if (!await LocalQuery.HasColumnAsync(db, "admissions_pipeline_followups", "lead_id").ConfigureAwait(false))
                return new DataTable();
            string updated = await LocalQuery.HasColumnAsync(db, "admissions_pipeline_followups", "updated_at").ConfigureAwait(false)
                ? "updated_at" : "NULL";
            return await LocalQuery.ReadAsync(db, $"""
                SELECT id AS ID, DATE_FORMAT(follow_up_date,'%Y-%m-%d') AS 'Follow-up date', interaction_mode AS Mode,
                       outcome AS Outcome, remarks AS Remarks, next_stage AS 'Next stage',
                       DATE_FORMAT(next_follow_up_date,'%Y-%m-%d') AS 'Next follow-up', created_at AS Created, {updated} AS Updated
                FROM admissions_pipeline_followups WHERE lead_id=@id
                ORDER BY created_at DESC,id DESC
                """, ("id", leadId)).ConfigureAwait(false);
        });
}
