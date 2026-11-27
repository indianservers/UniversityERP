using System.Data;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligence
{
    private static readonly Color[] HeadColors =
        [Color.SteelBlue, Color.SeaGreen, Color.Goldenrod, Color.MediumPurple, Color.SlateGray, Color.IndianRed];

    private void BindHeadContribution(DataTable groups)
    {
        headContribution.Series.Clear();
        var series = new Series("Net demand")
        {
            ChartArea = headContribution.ChartAreas[0].Name,
            ChartType = SeriesChartType.Doughnut
        };
        series["DoughnutRadius"] = "32";
        foreach (DataRow group in groups.Rows)
        {
            decimal amount = (decimal)group["Net demand"];
            if (amount <= 0) continue;
            string name = (string)group["Fee head"];
            int index = series.Points.AddY((double)amount);
            var point = series.Points[index];
            point.LegendText = name;
            point.Tag = name;
            point.Color = HeadColors[index % HeadColors.Length];
            point.ToolTip = $"{name}: ₹{amount.ToString("N2", Indian)}";
        }

        if (series.Points.Count == 0)
        {
            headChartStatus.Text = "No positive net demand to chart in this scope.";
            return;
        }
        headContribution.Series.Add(series);
        headChartStatus.Text = "Select a slice to review its supporting accounts.";
    }

    private void HeadContributionClick(object? sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        var hit = headContribution.HitTest(e.X, e.Y, ChartElementType.DataPoint);
        if (hit.Series != null && hit.PointIndex >= 0 && hit.Series.Points[hit.PointIndex].Tag is string name)
            ShowHeadAccounts(name);
    }

    private void HeadSupportingClick(object? sender, EventArgs e)
    {
        if (headsGrid.CurrentRow?.DataBoundItem is DataRowView row) ShowHeadAccounts((string)row["Fee head"]);
    }

    private void ShowHeadAccounts(string name)
    {
        if (visible == null || loading) return;
        var accounts = visible.Accounts.Where(account => account.Head == name).ToArray();
        if (accounts.Length == 0) return;
        if (ShowSupportingAccounts(accounts, $"{name} · supporting accounts", applySegment: true) != DialogResult.OK) return;
        foreach (var option in head.Items.OfType<RadCheckedListDataItem>())
            option.Checked = option.Text == name;
        ApplyFilters();
    }

    private DialogResult ShowSupportingAccounts(FeeIntelligenceData.Account[] accounts, string title, bool applySegment = false)
    {
        var total = new Totals(accounts);
        string generatedIst = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "India Standard Time").ToString("g", Indian);
        var metadata = ExportMetadata(title, generatedIst, accounts.Length, false, Rupees(total.Paid));
        using var dialog = new FeeIntelligenceHeadAccounts(title, BuildAuditBalances(accounts, false),
            $"{accounts.Length:N0} accounts · {total.Students:N0} unique students · Net demand {Money(total.Net)} · Net collected {Money(total.Paid)} · Outstanding {Money(total.Outstanding)}",
            applySegment, metadata);
        return dialog.ShowDialog(this);
    }
}
