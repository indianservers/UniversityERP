using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceManagement
{
    private static readonly (string Field, string Caption)[] CsvColumns =
    [
        ("ID", "ID"), ("Title", "Title"), ("complainant_name", "Complainant"), ("complainant_type", "Type"),
        ("category", "Category"), ("sub_category", "Sub Category"), ("department", "Department"), ("Priority", "Priority"),
        ("Status", "Status"), ("Assignee", "Assigned To"), ("course", "Class"), ("section", "Section"),
        ("Student", "Student ID"), ("source_channel", "Source"), ("Due", "Due Date"), ("follow_up", "Follow-up"),
        ("created", "Created"), ("updated", "Updated")
    ];

    private void ReportClicked(object? sender, EventArgs e)
    {
        if (!report.Enabled) return;
        var rows = tickets.Rows.Where(row => row.IsVisible).ToArray();
        var summary = new System.Data.DataTable();
        summary.Columns.Add("Breakdown");
        summary.Columns.Add("Value");
        summary.Columns.Add("Tickets", typeof(int));
        var dimensions = new[] { ("Status", "Status"), ("Priority", "Priority"), ("Category", "category"),
            ("Department", "department"), ("Assigned Staff", "Assignee"), ("Closure Reasons", "closure_reason") };
        foreach (var (caption, field) in dimensions)
        {
            foreach (var group in rows.GroupBy(row => Convert.ToString(row.Cells[field].Value) ?? ""))
                summary.Rows.Add(caption, group.Key.Length == 0 ? "Unspecified" : group.Key, group.Count());
        }
        using var dialog = new GrievanceReport(summary);
        dialog.ShowDialog(this);
    }

    private void ExportCsvClicked(object? sender, EventArgs e)
    {
        if (!exportCsv.Enabled) return;
        var visible = tickets.Rows.Where(row => row.IsVisible).ToArray();
        using var dialog = new SaveFileDialog
        {
            Filter = "CSV file (*.csv)|*.csv",
            FileName = $"grievances-{DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}.csv",
            RestoreDirectory = true
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            File.WriteAllText(dialog.FileName, BuildTicketCsv(visible), new UTF8Encoding(true));
            feedback.Text = $"Exported {visible.Length} tickets.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = error.Message;
        }
    }

    private static string BuildTicketCsv(IEnumerable<GridViewRowInfo> rows)
    {
        var lines = rows.Select(row => string.Join(",", CsvColumns.Select(column =>
            FeeReportExport.CsvCell(Convert.ToString(row.Cells[column.Field].Value, CultureInfo.InvariantCulture) ?? ""))));
        return string.Join(Environment.NewLine, new[] { string.Join(",", CsvColumns.Select(column => column.Caption)) }.Concat(lines));
    }
}
