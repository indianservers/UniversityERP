using System.Data;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class LibraryManagement
{
    private const int AuditPageSize = 20;

    private static readonly (string Key, string Caption)[] LendingColumns =
    [
        ("id", "Loan ID"), ("accession", "Accession"), ("title", "Title"), ("stud_id", "Student ID"),
        ("Stud_Name", "Student"), ("Course", "Class"), ("Section", "Section"), ("issued_on", "Issued"),
        ("due_on", "Due"), ("returned_on", "Returned"), ("status", "Status"), ("overdue_days", "Overdue days"),
        ("renewals", "Renewals"), ("issued_by", "Issued by"), ("returned_by", "Returned by")
    ];

    private async void ExportClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        DateTime? from = exportFrom.Checked ? exportFrom.Value.Date : null;
        DateTime? to = exportTo.Checked ? exportTo.Value.Date : null;
        if (from > to) throw new InvalidOperationException("End date must be after start date.");

        string filter = exportStatus.SelectedValue as string ?? "";
        using var dialog = new SaveFileDialog
        {
            Filter = "CSV file (*.csv)|*.csv",
            FileName = $"library-loans-{DateTime.Today:yyyy-MM-dd}.csv",
            AddExtension = true
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;

        int count = await Task.Run(() => WriteLendingRegisterAsync(dialog.FileName, filter, from, to));
        if (!IsDisposed) status.Text = $"Exported {count} loan(s).";
    });

    private static async Task<int> WriteLendingRegisterAsync(string path, string filter, DateTime? from, DateTime? to)
    {
        const int exportSize = 200;
        int count = 0;
        var output = new StringBuilder(string.Join(",", LendingColumns.Select(column => CsvCell(column.Caption))));
        for (int skip = 0; ; skip += exportSize)
        {
            var records = await LibraryCirculationData.ListLoansAsync("", filter, from, to, exportSize, skip).ConfigureAwait(false);
            foreach (DataRow row in records.Rows)
            {
                output.Append("\r\n").Append(string.Join(",", LendingColumns.Select(column => CsvCell(FormatExportValue(row[column.Key], column.Key)))));
                count++;
            }
            if (records.Rows.Count < exportSize) break;
        }
        File.WriteAllText(path, output.ToString(), new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
        return count;
    }

    private static string FormatExportValue(object value, string column) => value is DateTime date
        ? date.ToString(column == "returned_on" ? "yyyy-MM-dd'T'HH:mm:ss" : "yyyy-MM-dd", CultureInfo.InvariantCulture)
        : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";

    private static string CsvCell(string value)
    {
        if (value.TrimStart().FirstOrDefault() is '=' or '+' or '-' or '@') value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }

    private async Task LoadAuditAsync()
    {
        int requested = auditOffset;
        var rows = await Task.Run(() => LibraryCirculationData.ListAuditAsync(AuditPageSize + 1, requested));
        if (IsDisposed) return;
        bool more = rows.Rows.Count > AuditPageSize;
        if (more) rows.Rows.RemoveAt(AuditPageSize);
        foreach (DataRow row in rows.Rows)
            row["action"] = LocalQuery.Text(row, "action").Replace('_', ' ');
        auditGrid.DataSource = rows;
        previousAudit.Enabled = requested > 0;
        nextAudit.Enabled = more;
        auditCaption.Text = rows.Rows.Count == 0 ? "No library activity recorded yet." :
            $"Recent activity {requested + 1}–{requested + rows.Rows.Count}";
    }

    private async void PreviousAuditClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        auditOffset = Math.Max(0, auditOffset - AuditPageSize);
        await LoadAuditAsync();
    });

    private async void NextAuditClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        auditOffset += AuditPageSize;
        await LoadAuditAsync();
    });

    private void FormatAuditCell(object? sender, CellFormattingEventArgs e)
    {
        if (e.CellElement.ColumnInfo?.Name == "created_at" && e.CellElement.Value is DateTime time)
            e.CellElement.Text = time.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);
    }
}
