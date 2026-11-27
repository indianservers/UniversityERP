using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FaceAttendanceViewer
{
    private void PrintReport(object? sender, EventArgs e)
    {
        if (!filters.Enabled) return;
        if (loadedFilter is not { } filter)
        {
            status.Text = "Load attendance records before printing.";
            return;
        }
        try
        {
            using var document = new PrintDocument { DocumentName = "Facial Attendance Report" };
            var totals = new[] { rawTotal, dailyTotal, pendingTotal, multipleTotal, payrollReadyTotal,
                    payrollReviewTotal, issueTotal, confidenceTotal }
                .Select(label => label.Text.Replace("\n", "   ")).ToArray();
            string range = $"{filter.From?.ToString("yyyy-MM-dd") ?? "Any date"} to {filter.To?.ToString("yyyy-MM-dd") ?? "Any date"}";
            document.PrintPage += (_, page) =>
            {
                if (page.Graphics is not { } graphics) return;
                using var title = new Font("Segoe UI", 16, FontStyle.Bold);
                using var content = new Font("Segoe UI", 11);
                var bounds = page.MarginBounds;
                float y = bounds.Top;
                graphics.DrawString(document.DocumentName, title, Brushes.Black, bounds.Left, y);
                y += title.GetHeight(graphics) + 14;
                graphics.DrawString(range, content, Brushes.Black, bounds.Left, y);
                y += content.GetHeight(graphics) + 16;
                foreach (string total in totals)
                {
                    graphics.DrawString(total, content, Brushes.Black, bounds.Left, y);
                    y += content.GetHeight(graphics) + 8;
                }
            };
            using var preview = new PrintPreviewDialog { Document = document, Text = "Facial Attendance Report Print Preview",
                Width = 940, Height = 720, UseAntiAlias = true };
            preview.ShowDialog(this);
        }
        catch (Exception error) when (error is InvalidPrinterException or System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            status.Text = error.Message;
        }
    }

    private void ExportCsv(object? sender, EventArgs e)
        => ExportRows(views.SelectedPage?.Controls.Contains(scanReviewGrid) == true ? scanReviewGrid : records,
            "Export facial attendance scans", "raw");

    private void ExportDailyCsv(object? sender, EventArgs e)
        => ExportRows(daily, "Export facial attendance In/Out", "inout");

    private void ExportExceptionsCsv(object? sender, EventArgs e)
        => ExportRows(exceptions, "Export facial attendance exceptions", "exceptions");

    private void ExportPayrollCsv(object? sender, EventArgs e)
        => ExportRows(payrollGrid, "Export facial attendance payroll", "payroll");

    private DataRow[] StudentPacketRows() => VisibleRows(daily).Where(row =>
        LocalQuery.Text(row, "Person Type") == "Student" && LocalQuery.Text(row, "Person ID").Length > 0).ToArray();

    private void CopyStudentPacket(object? sender, EventArgs e) =>
        CopyCsv(daily, StudentPacketRows(), "Student attendance packet copied.", studentPacket: true);

    private void ExportStudentPacket(object? sender, EventArgs e) =>
        ExportRows(daily, "Export student attendance packet", "student-packet", studentPacket: true);

    private void ExportRows(RadGridView grid, string title, string fileType, bool studentPacket = false)
    {
        var rows = studentPacket ? StudentPacketRows() : VisibleRows(grid);
        if (rows.Length == 0)
        {
            status.Text = "No attendance records to export.";
            return;
        }

        using var save = new SaveFileDialog
        {
            Title = title, Filter = "CSV file|*.csv",
            FileName = $"facial-attendance-{fileType}-{DateTime.Today:yyyy-MM-dd}.csv"
        };
        if (save.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            using var writer = new StreamWriter(save.FileName, false, new UTF8Encoding(true));
            WriteCsv(writer, grid, rows, studentPacket);
            status.Text = $"Exported {rows.Length} attendance record(s).";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            status.Text = error.Message;
        }
    }

    private void CopyVisible(object? sender, EventArgs e)
    {
        if (!filters.Enabled) return;
        var page = views.SelectedPage;
        var grid = page != null && page.Controls.Contains(daily) ? daily :
            page != null && page.Controls.Contains(exceptions) ? exceptions :
            page != null && page.Controls.Contains(payrollGrid) ? payrollGrid :
            page != null && page.Controls.Contains(scanReviewGrid) ? scanReviewGrid : records;
        CopyCsv(grid, VisibleRows(grid), "Visible attendance report copied.");
    }

    private void CopyCsv(RadGridView grid, DataRow[] rows, string message, bool studentPacket = false)
    {
        if (!filters.Enabled) return;
        using var writer = new StringWriter(CultureInfo.InvariantCulture);
        WriteCsv(writer, grid, rows, studentPacket);
        CopyReportText(writer.ToString(), message);
    }

    private void CopyPayrollPostingSummary(object? sender, EventArgs e)
    {
        if (!filters.Enabled) return;
        var rows = VisibleRows(payrollGrid);
        decimal Sum(string column) => rows.Sum(row => LocalQuery.Amount(row, column));
        string summary = string.Join(Environment.NewLine, new[]
        {
            "Face Attendance Payroll Posting Summary",
            $"Rows: {rows.Length}",
            $"Ready: {rows.Count(FaceAttendanceViewerData.IsPayrollPostingReady)}",
            $"Review: {rows.Count(row => LocalQuery.Text(row, "Status") == "Review")}",
            $"Payable Hours: {Sum("Payable Hours"):N2}",
            $"Overtime Hours: {Sum("Overtime Hours"):N2}",
            $"Shortfall Hours: {Sum("Shortfall Hours"):N2}",
            $"Amount Preview: {Sum("Amount Preview"):N2}",
            "",
            "Use Export Payroll CSV for row-level salary processing."
        });
        CopyReportText(summary, "Payroll posting summary copied.");
    }

    private void CopyReportText(string text, string message)
    {
        try
        {
            Clipboard.SetText(text);
            status.Text = message;
        }
        catch (System.Runtime.InteropServices.ExternalException)
        {
            status.Text = "Could not copy the attendance report. Try again.";
        }
    }

    private static DataRow[] VisibleRows(RadGridView grid) =>
        grid.Rows.Select(row => row.DataBoundItem).OfType<DataRowView>().Select(view => view.Row).ToArray();

    private void WriteCsv(TextWriter writer, RadGridView grid, DataRow[] rows, bool studentPacket)
    {
        bool isDaily = grid == daily;
        void Write(params string[] values) => writer.WriteLine(string.Join(",", values.Select(FeeReportExport.CsvCell)));
        if (studentPacket) Write("Date", "Student ID", "Student Name", "Class / Section", "In Time", "Out Time",
            "Duration Minutes", "Face Decision", "Suggested Status");
        else if (grid == payrollGrid) Write("Date", "ID", "Name", "Type", "Group", "In Time", "Out Time", "Worked Hours",
            "Payable Hours", "Overtime Hours", "Shortfall Hours", "Late Minutes", "Early Exit Minutes", "Amount Preview", "Status");
        else if (grid == exceptions) Write("Severity", "Issue", "Date", "ID", "Name", "Type", "Details", "Suggested Action");
        else if (isDaily) Write("Date", "ID", "Name", "Type", "Group", "In Time", "Out Time", "Duration Minutes", "Scan Count", "Decision", "Warning", "Devices");
        else Write("Date", "Time", "ID", "Name", "Type", "Group", "Device", "Location", "GPS", "Confidence", "Remarks", "Event Key");
        foreach (var row in rows)
        {
            string Value(string column) => LocalQuery.Text(row, column);
            string Date(string column, string format) => row[column] is DateTime date
                ? date.ToString(format, CultureInfo.InvariantCulture) : Value(column);
            if (studentPacket)
            {
                string decision = Value("Decision");
                Write(Date("Date", "yyyy-MM-dd"), Value("Person ID"), Value("Person Name"), Value("Group"),
                    Date("In time", "HH:mm:ss"), Date("Out time", "HH:mm:ss"), Value("Duration Minutes"),
                    decision, decision == "Short Day" ? "Review" : "Present");
                continue;
            }
            if (grid == payrollGrid)
            {
                string Decimal(string column) => LocalQuery.Amount(row, column).ToString("F2", CultureInfo.InvariantCulture);
                Write(Date("Date", "yyyy-MM-dd"), Value("ID"), Value("Name"), Value("Type"), Value("Group"),
                    Date("In Time", "HH:mm:ss"), Date("Out Time", "HH:mm:ss"), Decimal("Worked Hours"),
                    Decimal("Payable Hours"), Decimal("Overtime Hours"), Decimal("Shortfall Hours"),
                    Value("Late Minutes"), Value("Early Exit Minutes"), Decimal("Amount Preview"), Value("Status"));
                continue;
            }
            if (grid == exceptions)
            {
                Write(row.ItemArray.Select(value => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "").ToArray());
                continue;
            }
            if (isDaily)
            {
                Write(Date("Date", "yyyy-MM-dd"), Value("Person ID"), Value("Person Name"), Value("Person Type"),
                    Value("Group"), Date("In time", "HH:mm:ss"), Date("Out time", "HH:mm:ss"), Value("Duration Minutes"),
                    Value("Scan count"), Value("Decision"), Value("Remark"), Value("Devices"));
                continue;
            }
            var gps = new List<string>();
            if (!row.IsNull("Latitude") && !row.IsNull("Longitude"))
                gps.Add(string.Format(CultureInfo.InvariantCulture, "{0:F5}, {1:F5}", row["Latitude"], row["Longitude"]));
            if (!row.IsNull("GPS Accuracy"))
                gps.Add(string.Format(CultureInfo.InvariantCulture, "+/-{0:F1}m", row["GPS Accuracy"]));
            string confidence = row.IsNull("Confidence") ? "-" :
                Math.Round(LocalQuery.Amount(row, "Confidence") * 100, MidpointRounding.AwayFromZero)
                    .ToString(CultureInfo.InvariantCulture) + "%";
            string deviceName = Value("Device");
            string remarks = Value("Remarks");
            Write(Date("Date", "yyyy-MM-dd"), Date("Scan Time", "HH:mm:ss"), Value("Person ID"), Value("Person Name"),
                Value("Person Type"), Value("Group"), deviceName.Length == 0 ? Value("Device ID") : deviceName,
                Value("Location"), gps.Count == 0 ? "-" : string.Join(" ", gps), confidence,
                remarks.Length == 0 ? Value("Sync Status") : remarks, Value("Event Key"));
        }
    }
}
