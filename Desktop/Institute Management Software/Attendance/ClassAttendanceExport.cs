using System.Globalization;
using System.Drawing.Printing;
using System.Text;
using static Institute_Management_Software.ClassAttendanceData;
using static Institute_Management_Software.FeeReportExport;

namespace Institute_Management_Software;

internal static class ClassAttendanceExport
{
    internal static Worksheet CreateImportTemplate(bool monthly, DateTime period)
    {
        string[] fields = monthly
            ? ["type", "course", "section", "month", "working", "holidays", "hours"]
            : ["type", "course", "section", "date", "status", "hours", "periods", "note", "holiday_type", "start_time", "end_time"];
        object?[] sample = monthly
            ? ["month", "", "", period.ToString("yyyy-MM", CultureInfo.InvariantCulture), 0, 0, ""]
            : ["date", "", "", period.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), "working", "", "", "", "Institute", "", ""];
        return new("Import Template", fields.Select(field => (field, field)).ToArray(), [Row(fields, sample)]);
    }

    internal static Worksheet CreateDates(IReadOnlyDictionary<(Scope, DateTime), DateValue> dates, Scope[] scopes, DateTime[] months)
    {
        string[] fields = ["type", "course", "section", "date", "status", "hours", "periods", "note",
            "holiday_type", "start_time", "end_time", "source"];
        var rows = from scope in scopes
                   from month in months
                   from date in MonthDates(month)
                   let value = EffectiveDate(dates, scope, date, out _)
                   select Row(fields, "date", Course(scope), scope.Section, date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                       value.Status, value.Hours, value.Periods, value.Note, value.HolidayType, value.Start, value.End,
                       scope != Institute && dates.ContainsKey((scope, date)) ? "Class override" : "Institute default");
        return new("Dated Calendar", fields.Select(field => (field, field)).ToArray(), rows.ToArray());
    }

    internal static Worksheet CreateMonths(IReadOnlyDictionary<(Scope, DateTime), DateValue> dates,
        IReadOnlyDictionary<(Scope, DateTime), MonthValue> monthly, Scope[] scopes, DateTime[] months)
    {
        string[] fields = ["type", "course", "section", "month", "working", "holidays", "hours", "calendar_days", "unmarked", "source"];
        var rows = from scope in scopes
                   from month in months
                   let value = EffectiveMonth(monthly, dates, scope, month)
                   let maxDays = DateTime.DaysInMonth(month.Year, month.Month)
                   select Row(fields, "month", Course(scope), scope.Section, month.ToString("yyyy-MM", CultureInfo.InvariantCulture),
                       value.Working, value.Holidays, value.Hours, maxDays, maxDays - value.Working - (value.Holidays ?? 0),
                       value.Source == "calendar" ? "Calendar" : "Monthly override");
        return new("Monthly Totals", fields.Select(field => (field, field)).ToArray(), rows.ToArray());
    }

    private static string Course(Scope scope) => scope == Institute ? "Institute" : scope.Course;

    private static Dictionary<string, object> Row(string[] fields, params object?[] values) =>
        fields.Select((field, index) => (field, value: values[index] ?? "")).ToDictionary(pair => pair.field, pair => pair.value);

    internal static void Csv(string path, Worksheet sheet)
    {
        using var writer = new StreamWriter(path, false, new UTF8Encoding(true));
        writer.WriteLine(string.Join(",", sheet.Columns.Select(column => CsvCell(column.Header))));
        foreach (var row in sheet.Rows)
            writer.WriteLine(string.Join(",", sheet.Columns.Select(column => CsvCell(row[column.Key]))));
    }

    private static string CsvCell(object value)
    {
        string text = Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
        string trimmed = text.TrimStart();
        if (value is string && ((trimmed.Length > 0 && "=+-@".Contains(trimmed[0])) ||
            (text.Length > 0 && text[0] is '\t' or '\r' or '\n'))) text = "'" + text;
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }

    internal static void Pdf(string path, Worksheet data, string year, string scopes, bool monthly, bool includeDraft) =>
        RenderTable(data, year, scopes, monthly, includeDraft, renderPage =>
        {
            bool more = true;
            FeeReportExport.PdfPages(path, 842, 595, (_, graphics, area) =>
            {
                if (!more) return false;
                more = renderPage(graphics, area);
                return true;
            });
        });

    internal static bool Print(IWin32Window owner, Worksheet data, string year, string scopes, bool monthly, bool includeDraft)
    {
        using var document = new PrintDocument { DocumentName = "Working-day Master Calendar", OriginAtMargins = true };
        document.DefaultPageSettings.Landscape = true;
        document.DefaultPageSettings.Margins = new Margins(50, 50, 50, 50);
        using var dialog = new PrintDialog { Document = document };
        if (dialog.ShowDialog(owner) != DialogResult.OK) return false;
        RenderTable(data, year, scopes, monthly, includeDraft, renderPage =>
        {
            document.PrintPage += (_, args) =>
            {
                var graphics = args.Graphics!;
                graphics.PageUnit = GraphicsUnit.Pixel;
                graphics.ScaleTransform(graphics.DpiX / 144F, graphics.DpiY / 144F);
                var area = new RectangleF(0, 0, args.MarginBounds.Width * 1.44F, args.MarginBounds.Height * 1.44F);
                args.HasMorePages = renderPage(graphics, area);
            };
            document.Print();
        });
        return true;
    }

    private static void RenderTable(Worksheet data, string year, string scopes, bool monthly, bool includeDraft,
        Action<Func<Graphics, RectangleF, bool>> output)
    {
        (string Key, string Caption, float Width)[] columns = monthly
            ? [("course", "Course", .22F), ("section", "Section", .13F), ("month", "Month", .17F),
               ("working", "Working days", .13F), ("holidays", "Holidays", .12F), ("hours", "Hours", .10F), ("unmarked", "Unmarked", .13F)]
            : [("course", "Course", .16F), ("section", "Section", .10F), ("date", "Date", .13F),
               ("status", "Status", .12F), ("hours", "Hours", .08F), ("periods", "Periods", .08F), ("note", "Note", .33F)];
        using var title = new Font("Segoe UI", 34F, FontStyle.Bold, GraphicsUnit.Pixel);
        using var body = new Font("Segoe UI", 18F, FontStyle.Regular, GraphicsUnit.Pixel);
        using var bold = new Font(body, FontStyle.Bold);
        using var text = new SolidBrush(Color.FromArgb(21, 36, 69));
        using var header = new SolidBrush(Color.FromArgb(239, 243, 250));
        using var border = new Pen(Color.FromArgb(204, 213, 226));
        using var layout = new StringFormat { Trimming = StringTrimming.None };
        using var alignRight = new StringFormat { Alignment = StringAlignment.Far };
        int nextRow = 0;
        int page = 0;
        output((graphics, area) =>
        {
            float y = area.Top;
            graphics.DrawString("Working-day Master Calendar", title, text, area.Left, y);
            y += title.GetHeight(graphics) + 5;
            string context = $"{year} · {scopes} · {data.Name} · {(includeDraft ? "Includes drafts" : "Saved records")}";
            float contextHeight = graphics.MeasureString(context, body, (int)area.Width).Height;
            graphics.DrawString(context, body, text, new RectangleF(area.Left, y, area.Width, contextHeight));
            y += contextHeight + 14;
            float[] widths = columns.Select(column => column.Width * area.Width).ToArray();
            string[] captions = columns.Select(column => column.Caption).ToArray();
            DrawRow(captions, bold, header);
            int firstRow = nextRow;
            while (nextRow < data.Rows.Length)
            {
                var values = columns.Select(column => Convert.ToString(data.Rows[nextRow][column.Key], CultureInfo.InvariantCulture) ?? "").ToArray();
                if (y + RowHeight(values, body) > area.Bottom - 32) break;
                DrawRow(values, body, null);
                nextRow++;
            }
            if (nextRow == firstRow && nextRow < data.Rows.Length)
                throw new InvalidOperationException("A calendar row is too tall to fit on the PDF page.");
            graphics.DrawString($"Page {++page}", body, text, area.Right, area.Bottom - 22, alignRight);
            return nextRow < data.Rows.Length;

            float RowHeight(string[] values, Font font) => Math.Max(35F, values.Select((value, index) =>
                graphics.MeasureString(value, font, (int)(widths[index] - 14)).Height + 12).Max());

            void DrawRow(string[] values, Font font, Brush? background)
            {
                float height = RowHeight(values, font);
                float x = area.Left;
                for (int index = 0; index < values.Length; index++)
                {
                    float width = widths[index];
                    if (background != null) graphics.FillRectangle(background, x, y, width, height);
                    graphics.DrawRectangle(border, x, y, width, height);
                    graphics.DrawString(values[index], font, text, new RectangleF(x + 7, y + 5, width - 14, height - 10), layout);
                    x += width;
                }
                y += height;
            }
        });
    }

    internal static void CalendarFile(string path, Worksheet dates, string calendarNamespace)
    {
        using var writer = new StreamWriter(path, false, new UTF8Encoding(false)) { NewLine = "\r\n" };
        writer.WriteLine("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//School ERP//Working Days//EN\r\nCALSCALE:GREGORIAN");
        string timestamp = DateTime.UtcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        foreach (var row in dates.Rows)
        {
            if (row["status"] is not string status || status is not ("working" or "holiday")) continue;
            var date = DateTime.ParseExact((string)row["date"], "yyyy-MM-dd", CultureInfo.InvariantCulture);
            string title = status == "working" ? "Working Day" : string.IsNullOrEmpty((string)row["note"]) ? "Holiday" : (string)row["note"];
            string uid = Uri.EscapeDataString($"{calendarNamespace}-{row["course"]}-{row["section"]}-{row["date"]}");
            writer.WriteLine("BEGIN:VEVENT");
            WriteFolded(writer, $"UID:{uid}@school-erp.local");
            writer.WriteLine($"DTSTAMP:{timestamp}");
            writer.WriteLine("DTSTART;VALUE=DATE:" + date.ToString("yyyyMMdd", CultureInfo.InvariantCulture));
            writer.WriteLine("DTEND;VALUE=DATE:" + date.AddDays(1).ToString("yyyyMMdd", CultureInfo.InvariantCulture));
            WriteFolded(writer, "SUMMARY:" + EscapeCalendar($"{row["course"]} · {title}"));
            WriteFolded(writer, "DESCRIPTION:" + EscapeCalendar($"Hours: {row["hours"]}; Periods: {row["periods"]}; {row["note"]}"));
            writer.WriteLine("TRANSP:TRANSPARENT\r\nEND:VEVENT");
        }
        writer.WriteLine("END:VCALENDAR");
    }

    private static string EscapeCalendar(string value) => value.Replace("\\", "\\\\").Replace("\r\n", "\n")
        .Replace("\r", "\n").Replace("\n", "\\n").Replace(",", "\\,").Replace(";", "\\;");

    private static void WriteFolded(StreamWriter writer, string line)
    {
        int used = 0;
        for (int index = 0; index < line.Length;)
        {
            int length = char.IsSurrogatePair(line, index) ? 2 : 1;
            string element = line.Substring(index, length);
            int bytes = Encoding.UTF8.GetByteCount(element);
            if (used + bytes > 75)
            {
                writer.WriteLine();
                writer.Write(' ');
                used = 1;
            }
            writer.Write(element);
            used += bytes;
            index += length;
        }
        writer.WriteLine();
    }
}
