using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdmissionsAnalytics : RadForm
{
    public AdmissionsAnalytics() => InitializeComponent();

    internal AdmissionsAnalytics(DataRow[] leads) : this()
    {
        stages.DataSource = Count(leads, row => AdmissionsBoard.StageLabel(Choice(row, "stage", "new")));
        sources.DataSource = Count(leads, row => Choice(row, "source", "Unknown"));
        categories.DataSource = Conversion(leads, row => Choice(row, "source_category", "Unmapped"));
        partners.DataSource = Conversion(leads.Where(row => Read(row, "source_partner").Length != 0),
            row => Read(row, "source_partner"));

        var completion = new DataTable();
        completion.Columns.Add("Counsellor");
        completion.Columns.Add("Completion", typeof(int));
        completion.Columns.Add("Completed", typeof(int));
        completion.Columns.Add("Total leads", typeof(int));
        var workload = leads.GroupBy(row => Choice(row, "assigned_to", "Unassigned"))
            .Select(group =>
            {
                int total = group.Count();
                int done = group.Count(row => (int.TryParse(Read(row, "followup_count"), out int count) && count > 0) ||
                    Read(row, "status") is "won" or "lost" or "closed");
                return (Label: group.Key, Total: total, Done: done, Rate: Percent(done, total));
            }).OrderByDescending(row => row.Rate).ThenBy(row => row.Label, StringComparer.CurrentCulture);
        foreach (var row in workload) completion.Rows.Add(row.Label, row.Rate, row.Done, row.Total);
        counsellors.DataSource = completion;

        var bands = new DataTable();
        bands.Columns.Add("Probability");
        bands.Columns.Add("Leads", typeof(int));
        int[] scores = leads.Select(AdmissionsBoard.Score).ToArray();
        bands.Rows.Add("High", scores.Count(score => score >= 70));
        bands.Rows.Add("Medium", scores.Count(score => score >= 40 && score < 70));
        bands.Rows.Add("Low", scores.Count(score => score < 40));
        probability.DataSource = bands;

    }

    private void AnalyticsShown(object? sender, EventArgs e)
    {
        if (counsellors.Columns.Contains("Completion")) counsellors.Columns["Completion"].FormatString = "{0}%";
        foreach (var grid in new[] { categories, partners })
            if (grid.Columns.Contains("Won rate")) grid.Columns["Won rate"].FormatString = "{0}%";
    }

    private static string Read(DataRow row, string key) =>
        row.Table.Columns.Contains(key) && !row.IsNull(key) ? LocalQuery.Text(row, key) : "";

    private static string Choice(DataRow row, string key, string fallback) => Read(row, key) is { Length: > 0 } value
        ? value : fallback;

    private static int Percent(int part, int total) => (int)Math.Round(part * 100.0 / total, MidpointRounding.AwayFromZero);

    private static DataTable Count(IEnumerable<DataRow> leads, Func<DataRow, string> label)
    {
        var table = new DataTable();
        table.Columns.Add("Group");
        table.Columns.Add("Leads", typeof(int));
        var counts = leads.GroupBy(label).Select(group => (Label: group.Key, Total: group.Count()))
            .OrderByDescending(row => row.Total).ThenBy(row => row.Label, StringComparer.CurrentCulture);
        foreach (var row in counts) table.Rows.Add(row.Label, row.Total);
        return table;
    }

    private static DataTable Conversion(IEnumerable<DataRow> leads, Func<DataRow, string> label)
    {
        var table = new DataTable();
        table.Columns.Add("Group");
        table.Columns.Add("Leads", typeof(int));
        table.Columns.Add("Won rate", typeof(int));
        var counts = leads.GroupBy(label).Select(group =>
        {
            int total = group.Count();
            return (Label: group.Key, Total: total, Rate: Percent(group.Count(row => Read(row, "status") == "won"), total));
        }).OrderByDescending(row => row.Total).ThenByDescending(row => row.Rate).ThenBy(row => row.Label, StringComparer.CurrentCulture);
        foreach (var row in counts) table.Rows.Add(row.Label, row.Total, row.Rate);
        return table;
    }
}
