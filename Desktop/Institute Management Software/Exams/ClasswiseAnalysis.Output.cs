using System.Drawing.Printing;
using System.Text;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ClasswiseAnalysis
{
    private void CsvClick(object? sender, EventArgs e) => Export("csv");
    private void ExcelClick(object? sender, EventArgs e) => Export("xlsx");
    private void PdfClick(object? sender, EventArgs e) => Export("pdf");

    private void Export(string extension)
    {
        string name = Selected(reportType);
        if (!reports.TryGetValue(name, out var table)) return;
        using var picker = new SaveFileDialog
        {
            FileName = name.Replace(' ', '_') + "." + extension, DefaultExt = extension,
            Filter = $"{extension.ToUpperInvariant()} (*.{extension})|*.{extension}"
        };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            switch (extension)
            {
                case "csv":
                    File.WriteAllLines(picker.FileName, new[] { table.Headers }.Concat(table.Rows)
                        .Select(row => string.Join(",", row.Select(FeeReportExport.CsvCell))), new UTF8Encoding(true));
                    break;
                case "xlsx":
                    var columns = table.Headers.Select((header, index) => (Key: $"c{index}", Header: header)).ToArray();
                    var rows = table.Rows.Select(row => row.Select((value, index) => (Key: $"c{index}", Value: (object)value))
                        .ToDictionary(cell => cell.Key, cell => cell.Value)).ToArray();
                    FeeReportExport.Excel(picker.FileName, columns, rows);
                    break;
                case "pdf":
                    SavePdf(picker.FileName, name, table);
                    break;
            }
            status.Text = $"{extension.ToUpperInvariant()} exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            status.Text = error.Message;
        }
    }

    private void SavePdf(string path, string name, ReportTable table)
    {
        string target = Path.GetFullPath(path);
        string temporary = Path.Combine(Path.GetDirectoryName(target)!, Path.GetRandomFileName());
        int index = 0;
        try
        {
            FeeReportExport.PdfPages(temporary, 842, 595, (page, graphics, _) =>
            {
                if (page > 0 && index >= table.Rows.Length) return false;
                var state = graphics.Save();
                try
                {
                    const float scale = 1.44F;
                    graphics.ScaleTransform(scale, scale);
                    DrawPage(graphics, new Rectangle(45, 45, 1079, 737), name, scope, table, ref index, 1F / scale);
                    return true;
                }
                finally { graphics.Restore(state); }
            });
            if (File.Exists(target)) File.Replace(temporary, target, null);
            else File.Move(temporary, target);
        }
        finally { File.Delete(temporary); }
    }

    private void PrintClick(object? sender, EventArgs e)
    {
        string name = Selected(reportType);
        if (!reports.TryGetValue(name, out var table)) return;
        using var document = new PrintDocument { DocumentName = "Classwise Analysis" };
        if (!document.PrinterSettings.IsValid) { status.Text = "Set a printer in Windows to preview this report."; return; }
        document.DefaultPageSettings.Landscape = true;
        document.DefaultPageSettings.Margins = new Margins(45, 45, 45, 45);
        var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(size => size.Kind == PaperKind.A4);
        if (a4 != null) document.DefaultPageSettings.PaperSize = a4;
        int index = 0;
        document.BeginPrint += (_, _) => index = 0;
        document.PrintPage += (_, page) =>
        {
            DrawPage(page.Graphics, page.MarginBounds, name, scope, table, ref index, 1F);
            page.HasMorePages = index < table.Rows.Length;
        };
        using var dialog = new PrintPreviewDialog { Document = document, Width = 900, Height = 700, Text = "Classwise Analysis Print Preview" };
        dialog.ShowDialog(this);
    }

    private static void DrawPage(Graphics graphics, Rectangle area, string name, string scope, ReportTable table, ref int index, float scale)
    {
        using var header = new Font("Segoe UI", 17 * scale, FontStyle.Bold);
        using var text = new Font("Segoe UI", 10 * scale);
        using var format = new StringFormat { FormatFlags = StringFormatFlags.NoWrap, Trimming = StringTrimming.EllipsisCharacter };
        float y = area.Top;
        graphics.FillRectangle(Brushes.RoyalBlue, area.Left, y, area.Width, 3);
        graphics.DrawString(name, header, Brushes.Black, new RectangleF(area.Left, y + 12, area.Width, 30), format);
        var scopeLines = scope.Split('\n');
        foreach (string line in scopeLines)
        {
            graphics.DrawString(line, text, Brushes.Black, new RectangleF(area.Left, y + 44, area.Width, 18), format);
            y += 18;
        }
        y += 47;
        float width = (float)area.Width / table.Headers.Length;
        void DrawRow(string[] values, Brush background, Brush foreground)
        {
            graphics.FillRectangle(background, area.Left, y, area.Width, 24);
            for (int column = 0; column < values.Length; column++)
                graphics.DrawString(values[column], text, foreground,
                    new RectangleF(area.Left + column * width + 5, y + 4, width - 10, 18), format);
            y += 24;
        }
        DrawRow(table.Headers, Brushes.RoyalBlue, Brushes.White);
        if (table.Rows.Length == 0)
        {
            graphics.DrawString("No data in the selected scope.", text, Brushes.Black, area.Left + 5, y + 8);
            return;
        }
        int first = index;
        while (index < table.Rows.Length && y + 24 < area.Bottom)
            DrawRow(table.Rows[index++], index % 2 == 0 ? Brushes.AliceBlue : Brushes.White, Brushes.Black);
        if (first == index) throw new InvalidOperationException("The selected paper margins leave no room for results.");
    }
}
