using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateIssueHistory : RadForm
{
    private bool loading;

    public CertificateIssueHistory() => InitializeComponent();

    private async void ReloadClicked(object? sender, EventArgs e)
    {
        if (loading) return;
        loading = true;
        search.Enabled = refresh.Enabled = openSnapshot.Enabled = false;
        status.Text = "Loading issuance history…";
        try
        {
            var records = await CertificateIssueHistoryData.ListAsync(search.Text.Trim());
            if (IsDisposed) return;
            history.Rows.Clear();
            foreach (var record in records)
            {
                int index = history.Rows.Add(record.Student, record.Id, record.Type, record.Year, record.Status, record.IssuedAt);
                history.Rows[index].Tag = record;
            }
            history.ClearSelection();
            history.CurrentRow = null;
            status.Text = records.Length == 0 ? "No issuance records found." : $"{records.Length:N0} most recent issuance records.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) UpdateActions();
        }
    }

    private void SelectionChanged(object? sender, EventArgs e) => UpdateActions();

    private void UpdateActions()
    {
        search.Enabled = refresh.Enabled = !loading;
        openSnapshot.Enabled = !loading && history.CurrentRow?.Tag is CertificateIssueHistoryData.Record;
    }

    private async void OpenSnapshotClicked(object? sender, EventArgs e)
    {
        if (loading || history.CurrentRow?.Tag is not CertificateIssueHistoryData.Record record) return;
        loading = true;
        UpdateActions();
        try
        {
            var snapshot = await CertificateIssueHistoryData.ReadAsync(record.Id);
            if (IsDisposed) return;
            using var dialog = new CertificateTemplatePreview();
            if (!dialog.LoadHistoricalCertificate(record.Id, snapshot.Design, snapshot.Fields))
            {
                status.Text = "The saved design has no valid page to preview.";
                return;
            }
            dialog.ShowDialog(this);
            status.Text = record.Id;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            loading = false;
            if (!IsDisposed) UpdateActions();
        }
    }
}
