using System.Data;
using System.Windows.Forms.DataVisualization.Charting;
using static Institute_Management_Software.FeeIntelligenceData;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligence
{
    private const string ForecastBasis = "The estimate uses all recorded payment modes for matched fee accounts. Receipt-date and search filters select the accounts and preserve their historical baseline.";
    private CollectionTrends? displayedTrends;

    private void ClearTrends()
    {
        displayedTrends = null;
        monthlyChart.Series.Clear();
        revenueBridge.Series.Clear();
        concessionImpact.Series.Clear();
        trendSummary.Text = "";
    }

    private void BindRevenueBridge(Totals totals)
    {
        revenueBridge.Series.Clear();
        var series = new Series("Recorded fee bridge") { ChartType = SeriesChartType.Column, IsXValueIndexed = true };
        foreach (var point in new[]
        {
            (Label: "Gross demand", Amount: totals.Gross, Color: Color.SteelBlue),
            (Label: "Concessions", Amount: -totals.Concession, Color: Color.Goldenrod),
            (Label: "Net demand", Amount: totals.Net, Color: Color.SeaGreen)
        })
        {
            int index = series.Points.AddXY(point.Label, point.Amount / 100d);
            series.Points[index].Color = point.Color;
            series.Points[index].ToolTip = $"{point.Label} · {Money(point.Amount)}";
        }
        revenueBridge.Series.Add(series);
        concessionImpact.Series.Clear();
        if (totals.Net <= 0 && totals.Concession <= 0) return;
        var impact = new Series("Demand")
        {
            ChartType = SeriesChartType.Doughnut, IsValueShownAsLabel = false, IsVisibleInLegend = true
        };
        impact["DoughnutRadius"] = "26";
        foreach (var point in new[]
        {
            (Label: "Net demand", Amount: Math.Max(0, totals.Net), Color: Color.SeaGreen),
            (Label: "Concessions", Amount: Math.Max(0, totals.Concession), Color: Color.Goldenrod)
        })
        {
            int index = impact.Points.AddY(point.Amount / 100d);
            impact.Points[index].Color = point.Color;
            impact.Points[index].LegendText = point.Label;
            impact.Points[index].ToolTip = $"{point.Label} · {Money(point.Amount)}";
        }
        concessionImpact.Series.Add(impact);
    }

    private void BindTrends(DataTable monthly, CollectionTrends trends)
    {
        displayedTrends = trends;
        monthlyChart.Series.Clear();
        AddSeries("Receipts", "Receipts", SeriesChartType.Column, Color.SteelBlue);
        AddSeries("Refunds", "Refunds", SeriesChartType.Column, Color.IndianRed);
        AddSeries("Net receipts", "Net receipts", SeriesChartType.Line, Color.SeaGreen);
        string forecast = trends.Forecast.Projected is long projected
            ? $"Projected collections {Money(projected)}"
            : "Insufficient history for month-end projection";
        string momentum = trends.Momentum.Current is long current
            ? $"Last seven complete days {Money(current)} vs {Money(trends.Momentum.Prior)}"
            : "Insufficient history for weekly comparison";
        trendSummary.Text = $"{forecast}   •   {momentum}";

        void AddSeries(string title, string field, SeriesChartType type, Color color)
        {
            var series = new Series(title)
            {
                ChartArea = monthlyChart.ChartAreas[0].Name, ChartType = type, Color = color, IsXValueIndexed = true,
                BorderWidth = 2, MarkerStyle = type == SeriesChartType.Line ? MarkerStyle.Circle : MarkerStyle.None
            };
            foreach (DataRow row in monthly.Rows)
            {
                decimal value = (decimal)row[field];
                int point = series.Points.AddXY((string)row["Month"], (double)value);
                series.Points[point].ToolTip = $"{row["Month"]} · {title} ₹{value.ToString("N2", Indian)}";
            }
            monthlyChart.Series.Add(series);
        }
    }

    private string CollectionInsight()
    {
        if (displayedTrends is not { } trends) return "";
        string momentum = trends.Momentum.Current is long current
            ? $"Completed-week collection momentum: {Money(current)} compared with {Money(trends.Momentum.Prior)} in the preceding week."
            : "Weekly comparison requires at least two collection days in each completed seven-day window.";
        string coverage = trends.InvalidDates == 0 ? "" :
            $"\n{trends.InvalidDates:N0} undated or future-dated lines remain in session totals and are excluded from the run rate and momentum.";
        return momentum + coverage;
    }

    private void ForecastClick(object? sender, EventArgs e)
    {
        if (displayedTrends is not { } trends) return;
        var estimate = trends.Forecast;
        string projected = estimate.Projected is long amount
            ? $"Projected month-end collection {Money(amount)}\nAdditional {Money(estimate.Additional)} over {estimate.RemainingDays} remaining days."
            : "No month-end projection is available.";
        MessageBox.Show(this,
            $"{projected}\n\n{estimate.Explanation}\n{ForecastBasis}\n\n{CollectionInsight()}\n\n{trends.Momentum.Basis}",
            "Collection forecast methodology", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }
}
