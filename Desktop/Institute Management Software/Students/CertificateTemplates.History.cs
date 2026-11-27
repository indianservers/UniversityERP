namespace Institute_Management_Software;

public sealed partial class CertificateTemplates
{
    private void IssueHistoryClicked(object? sender, EventArgs e)
    {
        using var dialog = new CertificateIssueHistory();
        dialog.ShowDialog(this);
    }
}
