using System.Windows.Forms.DataVisualization.Charting;
using static Institute_Management_Software.FeeIntelligenceData;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligence
{
    private void ClearRealization()
    {
        realizationChart.Series.Clear();
        realizationSummary.Text = "";
    }

    private void BindRealization(Account[] accounts, Totals totals)
    {
        realizationChart.Series.Clear();
        long applied = Sum(accounts.Select(account => Math.Max(0, Math.Min(account.Net, account.Paid))));
        long open = totals.Outstanding;
        if (applied == 0 && open == 0)
        {
            realizationSummary.Text = "No chartable collections or open balances for this scope.";
            return;
        }

        string percentage = ((decimal)applied / ((decimal)applied + open)).ToString("P1", Indian);
        realizationSummary.Text = $"{percentage} applied collections / open balances\nNet demand {Money(totals.Net)}   •   Advances {Money(totals.Advance)}";

        var series = new Series("Revenue realization")
        {
            ChartArea = realizationChart.ChartAreas[0].Name,
            ChartType = SeriesChartType.Doughnut,
            IsValueShownAsLabel = false
        };
        series["DoughnutRadius"] = "32";
        AddSlice("Applied collections", applied, Color.SteelBlue);
        AddSlice("Outstanding", open, Color.SeaGreen);
        realizationChart.Series.Add(series);

        void AddSlice(string title, long amount, Color color)
        {
            if (amount == 0) return;
            var point = series.Points.AddY((double)Rupees(amount));
            var slice = series.Points[point];
            slice.AxisLabel = title;
            slice.LegendText = title;
            slice.ToolTip = $"{title}: {Money(amount)}";
            slice.Color = color;
        }
    }
}
