using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.Drawing.Text;
using System.Globalization;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static partial class FeeReportExport
{
    internal sealed record PdfColumn(string Key, string Header, int Width, bool Currency);

    private const int TablePageWidth = 842;
    private const int TablePageHeight = 595;

    internal static void PdfTable(string path, string school, string description, PdfColumn[] columns, FeeRow[] rows,
        string reportTitle = "Fees Report", string? generatedStamp = null)
    {
        string absolute = Path.GetFullPath(path);
        string temp = Path.Combine(Path.GetDirectoryName(absolute)!, Path.GetRandomFileName());
        try
        {
            RenderTable(school, description, columns, rows,
                (render, _) => PdfPages(temp, TablePageWidth, TablePageHeight, (page, graphics, _) => render(page, graphics)), reportTitle, generatedStamp);
            if (File.Exists(absolute)) File.Replace(temp, absolute, null);
            else File.Move(temp, absolute);
        }
        finally { File.Delete(temp); }
    }

    internal static void PrintTable(IWin32Window owner, string school, string description, PdfColumn[] columns, FeeRow[] rows,
        string reportTitle = "Fees Report", string? generatedStamp = null)
    {
        using var document = new PrintDocument { DocumentName = reportTitle };
        ConfigureTablePrinter(document);
        using var dialog = new PrintDialog { Document = document, UseEXDialog = true };
        if (dialog.ShowDialog(owner) != DialogResult.OK) return;
        PrintTable(document, school, description, columns, rows, reportTitle, generatedStamp);
    }

    internal static void PrintTable(PrintDocument document, string school, string description, PdfColumn[] columns, FeeRow[] rows,
        string reportTitle = "Fees Report", string? generatedStamp = null)
    {
        ConfigureTablePrinter(document);
        RenderTable(school, description, columns, rows, (render, hasNext) =>
        {
            using var bitmap = new Bitmap(2 * TablePageWidth, 2 * TablePageHeight, PixelFormat.Format24bppRgb);
            bitmap.SetResolution(144, 144);
            using var graphics = Graphics.FromImage(bitmap);
            int page = 0;

            void WritePage(object? sender, PrintPageEventArgs e)
            {
                graphics.Clear(Color.White);
                if (!render(page++, graphics))
                {
                    e.HasMorePages = false;
                    return;
                }
                var area = e.MarginBounds;
                float scale = Math.Min((float)area.Width / bitmap.Width, (float)area.Height / bitmap.Height);
                float width = bitmap.Width * scale, height = bitmap.Height * scale;
                e.Graphics.DrawImage(bitmap, new RectangleF(area.Left + (area.Width - width) / 2,
                    area.Top + (area.Height - height) / 2, width, height));
                e.HasMorePages = hasNext();
            }

            document.PrintPage += WritePage;
            try { document.Print(); }
            finally { document.PrintPage -= WritePage; }
        }, reportTitle, generatedStamp);
    }

    private static void ConfigureTablePrinter(PrintDocument document)
    {
        document.DefaultPageSettings.Landscape = true;
        document.DefaultPageSettings.Margins = new Margins(34, 34, 34, 34);
        if (!document.PrinterSettings.IsValid) return;
        var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(paper => paper.Kind == PaperKind.A4);
        if (a4 != null) document.DefaultPageSettings.PaperSize = a4;
    }

    private static void RenderTable(string school, string description, PdfColumn[] columns, FeeRow[] rows,
        Action<Func<int, Graphics, bool>, Func<bool>> consume, string reportTitle = "Fees Report", string? generatedStamp = null)
    {
        if (columns.Length == 0 || rows.Length == 0)
            throw new InvalidOperationException("Generate a report with visible columns and rows before exporting.");

        const int margin = 48, minColumnWidth = 96, padding = 7;
        const int tableWidth = TablePageWidth * 2 - margin * 2;
        const int maxColumns = tableWidth / minColumnWidth;
        var repeated = columns.TakeWhile(column => column.Key is "Id" or "Student" or "Reference ID" or "Receipt" or "Student ID").Take(2).ToArray();
        var bands = ColumnBands(columns, repeated, maxColumns);

        using var title = new Font("Segoe UI", 28F, FontStyle.Bold, GraphicsUnit.Pixel);
        using var caption = new Font("Segoe UI", 18F, FontStyle.Regular, GraphicsUnit.Pixel);
        using var header = new Font("Segoe UI", 16F, FontStyle.Bold, GraphicsUnit.Pixel);
        using var text = new Font("Segoe UI", 16F, FontStyle.Regular, GraphicsUnit.Pixel);
        using var left = new StringFormat(StringFormat.GenericTypographic);
        using var right = new StringFormat(left) { Alignment = StringAlignment.Far };
        using var headerBrush = new SolidBrush(Color.FromArgb(37, 99, 235));
        using var bandBrush = new SolidBrush(Color.FromArgb(248, 250, 252));
        using var foreground = new SolidBrush(Color.FromArgb(27, 39, 57));
        var indian = CultureInfo.GetCultureInfo("en-IN");
        string exportStamp = generatedStamp ?? $"Generated: {DateTime.Now.ToString("g", indian)}";
        int band = 0, offset = 0;
        var widthsByBand = bands.Select(items => ColumnWidths(items, tableWidth, minColumnWidth)).ToArray();

        consume(Render, () => band < bands.Count);

        bool Render(int page, Graphics graphics)
        {
            if (band >= bands.Count) return false;
            graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            PdfColumn[] active = bands[band];
            float[] widths = widthsByBand[band];
            graphics.DrawString(reportTitle, title, foreground, new PointF(margin, 40));
            graphics.DrawString($"{exportStamp}   ·   {school}", caption, foreground, new PointF(margin, 77));
            float descriptionHeight = graphics.MeasureString(description, caption, tableWidth).Height;
            graphics.DrawString(description, caption, foreground, new RectangleF(margin, 104, tableWidth, descriptionHeight + 4));
            string section = bands.Count > 1 ? $"   ·   Columns {band + 1}/{bands.Count}" : "";
            graphics.DrawString($"Page {page + 1}{section}", caption, foreground,
                new RectangleF(margin, TablePageHeight * 2 - 36, tableWidth, 30), right);

            float y = Math.Max(141, 114 + descriptionHeight);
            string[] labels = active.Select(column => column.Header).ToArray();
            float headerHeight = RowHeight(graphics, labels, widths, header);
            DrawRow(graphics, labels, widths, y, headerHeight, header, headerBrush, Brushes.White, null);
            y += headerHeight;
            int first = offset;
            float bottom = TablePageHeight * 2 - margin;
            while (offset < rows.Length)
            {
                FeeRow row = rows[offset];
                string[] values = active.Select(column => column.Currency
                    ? "₹" + Amount(row, column.Key).ToString("N2", indian)
                    : Value(row, column.Key)).ToArray();
                float height = RowHeight(graphics, values, widths, text);
                if (y + height > bottom)
                {
                    if (offset == first)
                        throw new InvalidOperationException("A report row is too tall to fit on the PDF page.");
                    break;
                }
                var background = offset % 2 == 0 ? Brushes.White : bandBrush;
                DrawRow(graphics, values, widths, y, height, text, background, foreground, active);
                y += height;
                offset++;
            }
            if (offset == rows.Length)
            {
                band++;
                offset = 0;
            }
            return true;
        }

        float RowHeight(Graphics graphics, string[] cells, float[] widths, Font font)
        {
            float height = font.GetHeight(graphics);
            for (int i = 0; i < cells.Length; i++)
            {
                float measured = graphics.MeasureString(cells[i], font, (int)(widths[i] - 2 * padding), left).Height;
                height = Math.Max(height, measured);
            }
            return (float)Math.Ceiling(height) + 2 * padding + 2;
        }

        void DrawRow(Graphics graphics, string[] cells, float[] widths, float y, float height, Font font,
            Brush background, Brush color, PdfColumn[]? bodyColumns)
        {
            graphics.FillRectangle(background, margin, y, tableWidth, height);
            float x = margin;
            for (int i = 0; i < cells.Length; i++)
            {
                var area = new RectangleF(x + padding, y + padding, widths[i] - 2 * padding, height - padding);
                graphics.DrawString(cells[i], font, color, area, bodyColumns?[i].Currency == true ? right : left);
                x += widths[i];
            }
        }
    }

    private static List<PdfColumn[]> ColumnBands(PdfColumn[] columns, PdfColumn[] repeated, int maximum)
    {
        var bands = new List<PdfColumn[]>();
        int continuationCapacity = maximum - repeated.Length;
        int bandCount = columns.Length <= maximum ? 1 :
            1 + (columns.Length - maximum + continuationCapacity - 1) / continuationCapacity;
        int offset = 0;
        for (int index = 0; index < bandCount; index++)
        {
            int remaining = columns.Length - offset;
            int pending = bandCount - index;
            int balanced = (remaining + pending - 1) / pending;
            int needed = remaining - (pending - 1) * continuationCapacity;
            int count = Math.Min(index == 0 ? maximum : continuationCapacity, Math.Max(balanced, needed));
            var part = columns.Skip(offset).Take(count);
            bands.Add((index == 0 ? part : repeated.Concat(part)).ToArray());
            offset += count;
        }
        return bands;
    }

    private static float[] ColumnWidths(PdfColumn[] columns, int width, int minimum)
    {
        int[] weights = columns.Select(column => Math.Max(1, column.Width)).ToArray();
        float total = weights.Sum();
        int remaining = width - minimum * weights.Length;
        return weights.Select(weight => minimum + remaining * weight / total).ToArray();
    }
}
