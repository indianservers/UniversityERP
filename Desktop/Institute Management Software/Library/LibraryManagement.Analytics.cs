using System.Globalization;
using System.Windows.Forms.DataVisualization.Charting;

namespace Institute_Management_Software;

public sealed partial class LibraryManagement
{
    private async Task LoadAnalyticsAsync()
    {
        var data = await Task.Run(LibraryCirculationData.ReadAnalyticsAsync);
        if (IsDisposed) return;
        UpdateActivityChart(overviewActivityChart, data);
        UpdateActivityChart(reportActivityChart, data);
        UpdateCategoryChart(reportCategoryChart, data.Categories);
        LoadCatalogCategories(data.Categories);
        memberSummary.Text = $"{data.ActiveMembers} eligible students in the school register.";
    }

    private static void UpdateActivityChart(Chart chart, LibraryAnalytics data)
    {
        var issued = chart.Series["Issued"];
        var returned = chart.Series["Returned"];
        issued.Points.Clear();
        returned.Points.Clear();
        for (int batch = 0; batch < 6; batch++)
        {
            var start = data.Today.AddDays(-29 + 5 * batch);
            var end = start.AddDays(5);
            var events = data.Activity.Where(row => row.Date >= start && row.Date < end).ToArray();
            string label = start.ToString("MMM d", CultureInfo.CurrentCulture);
            issued.Points.AddXY(label, events.Sum(row => row.Issued));
            returned.Points.AddXY(label, events.Sum(row => row.Returned));
        }
    }

    private static void UpdateCategoryChart(Chart chart, LibraryCategoryCount[] groups)
    {
        var series = chart.Series["Book titles"];
        series.Points.Clear();
        foreach (var group in groups)
        {
            int index = series.Points.AddY(group.Count);
            var point = series.Points[index];
            point.LegendText = $"{group.Label} ({group.Count})";
            point.ToolTip = point.LegendText;
        }
        chart.Titles["Categories"].Text = groups.Length == 0 ? "Books by Category — No categories yet" :
            $"Books by Category — {groups.Sum(group => group.Count)} titles";
    }

    private void OpenMembersClick(object? sender, EventArgs e) => libraryTabs.SelectedPage = membersPage;
}
