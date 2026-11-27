using System.Drawing.Text;

namespace Institute_Management_Software;

internal static class FacultyRegistryPdf
{
    internal static void Save(string path, (string Key, string Header)[] columns, Dictionary<string, object>[] rows)
    {
        bool landscape = columns.Length > 7;
        int width = landscape ? 842 : 595, height = landscape ? 595 : 842;
        const int margin = 50, padding = 7, maximumColumns = 10;
        int tableWidth = width * 2 - margin * 2;
        var bands = new List<(string Key, string Header)[]> { columns.Take(maximumColumns).ToArray() };
        var repeated = bands[0].Where(column => column.Key is "Facultyid" or "FullName").ToArray();
        int stride = maximumColumns - repeated.Length;
        for (int start = maximumColumns; start < columns.Length; start += stride)
            bands.Add(repeated.Concat(columns.Skip(start).Take(stride)).ToArray());

        using var title = new Font("Segoe UI", 31, FontStyle.Bold, GraphicsUnit.Pixel);
        using var caption = new Font("Segoe UI", 17, FontStyle.Regular, GraphicsUnit.Pixel);
        using var header = new Font("Segoe UI", 17, FontStyle.Bold, GraphicsUnit.Pixel);
        using var body = new Font("Segoe UI", 17, FontStyle.Regular, GraphicsUnit.Pixel);
        using var format = new StringFormat(StringFormat.GenericTypographic);
        using var footer = new StringFormat(format) { Alignment = StringAlignment.Far };
        using var ink = new SolidBrush(Color.FromArgb(25, 48, 67));
        using var heading = new SolidBrush(Color.FromArgb(29, 74, 105));
        using var stripe = new SolidBrush(Color.FromArgb(239, 244, 248));
        string stamp = $"{rows.Length:N0} {(rows.Length == 1 ? "record" : "records")} | {DateTime.Now:g}";
        int band = 0, offset = 0;
        string absolute = Path.GetFullPath(path);
        string temp = Path.Combine(Path.GetDirectoryName(absolute)!, Path.GetRandomFileName());
        try
        {
            FeeReportExport.PdfPages(temp, width, height, PaintPage);
            if (File.Exists(absolute)) File.Replace(temp, absolute, null);
            else File.Move(temp, absolute);
        }
        finally { File.Delete(temp); }

        bool PaintPage(int page, Graphics graphics, RectangleF _)
        {
            if (band >= bands.Count) return false;
            graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            var active = bands[band];
            var weights = active.Select(column => column.Key switch
            {
                "FullName" or "email" => 1.45f,
                "RegistryStatus" or "Completion" => 0.82f,
                _ => 1.0f
            }).ToArray();
            float total = weights.Sum();
            var widths = weights.Select(weight => weight * tableWidth / total).ToArray();
            graphics.DrawString("Faculty List", title, ink, margin, 43);
            graphics.DrawString(stamp, caption, ink, margin, 84);
            string continuation = bands.Count > 1 ? $" | Columns {band + 1}/{bands.Count}" : "";
            graphics.DrawString($"Page {page + 1}{continuation}", caption, ink,
                new RectangleF(margin, height * 2 - 39, tableWidth, 25), footer);
            float y = 121;
            DrawRow(active.Select(column => column.Header).ToArray(), header, heading, Brushes.White);
            int first = offset;
            while (offset < rows.Length)
            {
                string[] cells = active.Select(column => Convert.ToString(rows[offset][column.Key]) ?? "-").ToArray();
                if (!DrawRow(cells, body, offset % 2 == 0 ? Brushes.White : stripe, ink)) break;
                offset++;
            }
            if (offset == first) throw new InvalidOperationException("A faculty row is too tall for the PDF page.");
            if (offset == rows.Length) { band++; offset = 0; }
            return true;

            bool DrawRow(string[] cells, Font font, Brush background, Brush foreground)
            {
                float rowHeight = font.GetHeight(graphics);
                for (int i = 0; i < cells.Length; i++)
                    rowHeight = Math.Max(rowHeight, graphics.MeasureString(cells[i], font, (int)(widths[i] - 2 * padding), format).Height);
                rowHeight = (float)Math.Ceiling(rowHeight) + 2 * padding;
                if (y + rowHeight > height * 2 - margin) return false;
                graphics.FillRectangle(background, margin, y, tableWidth, rowHeight);
                float x = margin;
                for (int i = 0; i < cells.Length; i++)
                {
                    graphics.DrawString(cells[i], font, foreground,
                        new RectangleF(x + padding, y + padding, widths[i] - 2 * padding, rowHeight - padding), format);
                    x += widths[i];
                }
                y += rowHeight;
                return true;
            }
        }
    }
}
