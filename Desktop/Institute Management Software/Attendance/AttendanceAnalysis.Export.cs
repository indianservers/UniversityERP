using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class AttendanceAnalysis
{
    private RadGridView ActiveGrid => tabs.SelectedPage == dailyPage ? daily :
        tabs.SelectedPage == studentPage ? students : tabs.SelectedPage == monthPage ? monthlyGrid :
        tabs.SelectedPage == overview ? classRollup : summary;

    private void ActiveViewChanged(object? sender, EventArgs e)
    {
        bool available = analyze.Enabled && loadedScope.Length > 0 &&
            ActiveGrid.ChildRows.OfType<GridViewDataRowInfo>().Any(row => row.IsVisible);
        exportCsv.Enabled = exportPdf.Enabled = print.Enabled = available;
    }

    private void ExportActiveView(object? sender, EventArgs e)
    {
        var grid = ActiveGrid;
        var rows = grid.ChildRows.OfType<GridViewDataRowInfo>().Where(row => row.IsVisible).ToArray();
        var columns = grid.Columns.Where(column => column.IsVisible).ToArray();
        if (rows.Length == 0 || columns.Length == 0) return;
        string title = $"Attendance Analysis / {tabs.SelectedPage.Text}";
        string Value(GridViewDataRowInfo row, GridViewDataColumn column) =>
            Convert.ToString(row.Cells[column.Name].Value, CultureInfo.InvariantCulture) ?? "";
        string Content() => $"{title}\r\n{loadedScope}\r\n\r\n" + string.Join("\r\n\r\n",
            rows.Select(row => string.Join("\r\n", columns.Select(column => $"{column.HeaderText}: {Value(row, column)}"))));
        try
        {
            if (sender == print)
            {
                FeeUi.PrintText(this, title, Content());
                return;
            }
            bool pdf = sender == exportPdf;
            string extension = pdf ? "pdf" : "csv";
            using var dialog = new SaveFileDialog
            {
                Filter = $"{extension.ToUpperInvariant()} file|*.{extension}",
                FileName = $"Attendance Analysis.{extension}"
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            if (pdf) FeeReportExport.Pdf(dialog.FileName, Content());
            else
            {
                using var writer = new StreamWriter(dialog.FileName, false, new System.Text.UTF8Encoding(true));
                writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell(column.HeaderText))));
                foreach (var row in rows)
                    writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell(Value(row, column)))));
            }
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Drawing.Printing.InvalidPrinterException)
        {
            status.Text = error.Message;
        }
    }
}
