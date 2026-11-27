using System.Data;
using System.Drawing.Printing;
using System.Drawing.Imaging;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ProgressReport
{
    private sealed record ReportSchool(string Name, string Subline, string Address, byte[]? Logo,
        string Teacher, string Principal, string Guardian);
    private sealed record ReportStudent(string Name, string Id, string Course, string Section, string Year,
        string Admission, string Father, string Mother);
    private sealed record PrintTable(string Heading, string Summary, string[] Columns, string[][] Rows,
        ChartItem[]? Chart = null, ChartKind ChartKind = ChartKind.Bar, string? Notes = null);
    private sealed record PrintCard(ReportStudent Student, List<PrintTable> Tables, bool ShowSignatures, bool ChartAppendix = false);

    private ReportSchool reportSchool = new("Institute ERP", "", "", null, "Class Teacher", "Principal", "Parent / Guardian");

    private static readonly Color ReportInk = Color.FromArgb(15, 23, 42);
    private sealed record ReportStyle(string Name, int AccentValue, int TintValue, int SurfaceValue, bool Monochrome = false)
    {
        public Color Accent => Color.FromArgb(unchecked((int)0xff000000) | AccentValue);
        public Color Tint => Color.FromArgb(unchecked((int)0xff000000) | TintValue);
        public Color Surface => Color.FromArgb(unchecked((int)0xff000000) | SurfaceValue);
        public Color Muted => Monochrome ? Color.DimGray : Color.FromArgb(100, 116, 139);
        public Color Guide => Monochrome ? Color.LightGray : Color.FromArgb(210, 220, 235);
    }

    private static readonly ReportStyle[] ReportStyles =
    [
        new("Academic Classic", 0x2563eb, 0xdbeafe, 0xf8fbff),
        new("Executive Brief", 0x0f766e, 0xd9fbf4, 0xfcfffe),
        new("Parent Journal", 0xdb2777, 0xfce7f3, 0xfffafc),
        new("Future Lab", 0x7c3aed, 0xf3e8ff, 0xfaf7ff),
        new("Heritage Ledger", 0x92400e, 0xffedd5, 0xfffdf8),
        new("Portfolio Board", 0x1d4ed8, 0xe0ecff, 0xfbfdff),
        new("Mentor Notebook", 0x059669, 0xdcfce7, 0xfcfffc),
        new("Studio Profile", 0xea580c, 0xffedd5, 0xfffaf5),
        new("Scholar Certificate", 0xca8a04, 0xfef3c7, 0xfffdf5),
        new(MatrixStyleName, 0x0891b2, 0xcffafe, 0xf8feff),
        new(ChartStyleName, 0x2563eb, 0xdbeafe, 0xfbfdff)
    ];

    private ReportStyle activeStyle = ReportStyles[0];
    private ReportStyle OutputStyle => blackWhite.IsChecked
        ? activeStyle with { AccentValue = 0x222222, TintValue = 0xe3e3e3, SurfaceValue = 0xf6f6f6, Monochrome = true }
        : activeStyle;

    private static async Task<ReportSchool> ReadReportSchoolAsync(MySqlConnection db)
    {
        DataRow? row = null;
        try
        {
            var school = await LocalQuery.ReadAsync(db, "SELECT * FROM school_profile WHERE id=1 LIMIT 1").ConfigureAwait(false);
            row = school.Rows.Cast<DataRow>().FirstOrDefault();
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { }

        string Value(string column, string fallback = "")
        {
            string text = row != null && row.Table.Columns.Contains(column) ? LocalQuery.Text(row, column) : "";
            return string.IsNullOrWhiteSpace(text) ? fallback : text.Trim();
        }
        string address = string.Join(" · ", new[] { "address_line1", "address_line2", "address_line3", "contact_info" }
            .Select(column => Value(column)).Where(value => value.Length > 0));
        byte[]? logo = row != null && row.Table.Columns.Contains("logo") ? row["logo"] as byte[] : null;
        return new ReportSchool(Value("school_name", "Institute ERP"), Value("sub_line"), address, logo,
            Value("signature_left", "Class Teacher"), Value("signature_center", "Principal"), Value("signature_right", "Parent / Guardian"));
    }

    private List<PrintTable> BuildPrintTables(GeneratedReport item)
    {
        var tables = new List<PrintTable>();
        if (parentSummary.IsChecked) tables.Add(BuildParentSummary(item));
        if (IncludeAttendanceOutput && !ChartStyle)
        {
            tables.Add(new PrintTable("Attendance", item.Attendance.Summary, ["Month", "Working", "Present", "Attendance"],
                item.Attendance.Months.Skip(5).Concat(item.Attendance.Months.Take(5)).Select(month =>
                    new[] { month.Name, $"{month.Working:0.##}", $"{month.Present:0.##}", $"{month.Percentage:0.##}%" }).ToArray()));
        }

        bool showMarks = Selected(display) != "Grades only", showGrades = Selected(display) != "Marks only";
        if (MatrixStyle && item.Exams.Length != 0)
        {
            for (int start = 0; start < item.Exams.Length; start += 4)
            {
                var matrix = BuildMatrix(item.Exams.Skip(start).Take(4).ToArray(), showMarks, showGrades,
                    includeAverage: includeClassAverage.IsChecked);
                tables.Add(new PrintTable("Exams and Marks", $"{item.Exams.Length} selected exams", matrix.Columns, matrix.Rows));
            }
            return tables;
        }
        foreach (var exam in item.Exams)
        {
            string score = showMarks ? $"  ·  {exam.Total:0.##}/{exam.Maximum:0.##}  ·  {exam.Percentage:0.##}%" : "";
            string grade = showGrades && exam.Grade.Length > 0 ? $"  ·  Grade {exam.Grade}" : "";
            string rank = exam.Rank.HasValue ? $"  ·  Rank {exam.Rank}/{exam.ClassStrength}" : "";
            bool showAverage = showMarks && includeClassAverage.IsChecked;
            string[] columns = ["Subject", .. showMarks ? new[] { "Mark" } : [], .. showAverage ? new[] { "Class Avg" } : [],
                .. showGrades ? new[] { "Grade" } : [], "Result"];
            string[][] rows = exam.Subjects.Select<ClasswiseExamComparison.Subject, string[]>(paper =>
            [
                paper.Name, .. showMarks ? new[] { $"{paper.EnteredMark}/{paper.Maximum:0.##}" } : [],
                .. showAverage ? new[] { $"{paper.ClassAverageMark:0.##}" } : [],
                .. showGrades ? new[] { paper.Grade } : [], paper.Status
            ]).ToArray();
            tables.Add(new PrintTable(exam.Name, $"{exam.Result}{score}{grade}{rank}", columns, rows));
        }
        if (item.Exams.Length == 0) tables.Add(new PrintTable("Exams and Marks", "No results for the selected exams.", [], []));
        return tables;
    }

    private bool IncludeAttendanceOutput => attendanceBlock.IsChecked && Selected(attendanceOption) != "Hide Attendance";

    private PrintDocument CreateReportDocument()
    {
        var school = OutputSchool;
        var cards = GetPrintCards();
        var document = new PrintDocument { DocumentName = "Student Progress Report" };
        document.DefaultPageSettings.Margins = new Margins(48, 48, 44, 44);
        document.DefaultPageSettings.Landscape = MatrixStyle || ChartStyle;
        if (document.PrinterSettings.IsValid)
        {
            var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(paper => paper.Kind == PaperKind.A4);
            if (a4 != null) document.DefaultPageSettings.PaperSize = a4;
        }
        var style = OutputStyle;
        if (style.Monochrome) document.DefaultPageSettings.Color = false;
        var pagination = new ReportPagination(school, cards, style);
        document.BeginPrint += (_, _) => pagination = new ReportPagination(school, cards, style);
        document.PrintPage += (_, page) => page.HasMorePages = pagination.DrawNext(page.Graphics, page.MarginBounds, 1F);
        return document;
    }

    private PrintCard[] GetPrintCards()
    {
        var cards = new List<PrintCard>();
        bool separate = Selected(chartPlacement) == "Separate Chart Page";
        foreach (var item in generated)
        {
            var charts = IncludeExamCharts
                ? BuildCharts(item.Exams, includeClassAverage.IsChecked)
                    .Select(chart => new PrintTable(chart.Title, chart.Summary, [], [], chart.Items, CurrentChart)).ToList()
                : [];
            if (ChartStyle && !separate && charts.Count > 0)
            {
                if (parentSummary.IsChecked) charts.Insert(0, BuildParentSummary(item));
                AppendAnalytics(charts, item);
                AppendTeacherRemarks(charts, item);
                cards.Add(new PrintCard(item.Student, charts, signatureArea.IsChecked));
                continue;
            }

            var tables = BuildPrintTables(item);
            AppendAnalytics(tables, item);
            if (!separate) tables.AddRange(charts);
            AppendTeacherRemarks(tables, item);
            cards.Add(new PrintCard(item.Student, tables, signatureArea.IsChecked));
            if (separate && charts.Count > 0) cards.Add(new PrintCard(item.Student, charts, ShowSignatures: false, ChartAppendix: true));
        }
        return cards.ToArray();
    }

    private async void PdfClick(object? sender, EventArgs e)
    {
        if (!hasReport) return;
        string suffix = Selected(scope) switch
        {
            "Student" => $"{generated[0].Student.Name}_Progress_Report",
            "Section" => $"{Selected(course)}_{Selected(section)}_Progress_Reports",
            _ => $"{Selected(course)}_Progress_Reports"
        };
        string fileName = string.Concat(suffix.Select(character =>
            char.IsLetterOrDigit(character) || character == '-' ? character : '_'));
        using var picker = new SaveFileDialog
        {
            Filter = "PDF document (*.pdf)|*.pdf",
            DefaultExt = "pdf",
            FileName = $"{fileName}_{DateTime.Today:yyyy-MM-dd}.pdf"
        };
        if (picker.ShowDialog(this) != DialogResult.OK) return;

        string path = picker.FileName;
        bool landscape = MatrixStyle || ChartStyle;
        var pagination = new ReportPagination(OutputSchool, GetPrintCards(), OutputStyle);
        await RunAsync(async () =>
        {
            try
            {
                await Task.Run(() => SaveReportPdf(path, pagination, landscape));
                status.Text = "PDF exported successfully.";
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                status.Text = "Could not save the PDF. " + error.Message;
            }
        });
    }

    private static void SaveReportPdf(string path, ReportPagination pagination, bool landscape)
    {
        // Match PrintDocument measurements in hundredths of an inch (the PDF bitmap is 144 dpi).
        const float scale = 1.44F;
        var bounds = new Rectangle(48, 44, (landscape ? 1169 : 827) - 96, (landscape ? 827 : 1169) - 88);
        string absolute = Path.GetFullPath(path);
        string temporary = Path.Combine(Path.GetDirectoryName(absolute)!, Path.GetRandomFileName());
        try
        {
            FeeReportExport.PdfPages(temporary, landscape ? 842 : 595, landscape ? 595 : 842, (_, graphics, _) =>
            {
                if (!pagination.HasPage) return false;
                var state = graphics.Save();
                try
                {
                    graphics.ScaleTransform(scale, scale);
                    graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                    pagination.DrawNext(graphics, bounds, 1F / scale);
                    return true;
                }
                finally { graphics.Restore(state); }
            });
            if (File.Exists(absolute)) File.Replace(temporary, absolute, null);
            else File.Move(temporary, absolute);
        }
        finally { File.Delete(temporary); }
    }

    private sealed class ReportPagination(ReportSchool school, PrintCard[] cards, ReportStyle style)
    {
        private int card, table, row, page;
        public bool HasPage => card < cards.Length;

        public bool DrawNext(Graphics graphics, Rectangle bounds, float fontScale)
        {
            var current = cards[card];
            if (!DrawReportPage(graphics, bounds, school, current, style, ref table, ref row, ++page, fontScale))
                throw new InvalidOperationException("The selected paper margins leave no room for the progress report.");
            if (table == current.Tables.Count)
            {
                card++;
                table = row = 0;
            }
            return HasPage;
        }
    }

    private static bool DrawReportPage(Graphics graphics, Rectangle bounds, ReportSchool school, PrintCard card,
        ReportStyle style, ref int index, ref int rowIndex, int pageNumber, float fontScale)
    {
        var student = card.Student;
        var tables = card.Tables;
        using var ink = new SolidBrush(style.Monochrome ? Color.Black : ReportInk);
        using var accent = new SolidBrush(style.Accent);
        using var tint = new SolidBrush(style.Tint);
        using var pale = new SolidBrush(style.Surface);
        using var border = new Pen(style.Name == "Academic Classic" ? style.Guide : style.Tint);
        string headingFamily = style.Name is "Heritage Ledger" or "Scholar Certificate" ? "Georgia" : "Segoe UI";
        using var schoolFont = new Font(headingFamily, 19 * fontScale, FontStyle.Bold);
        using var titleFont = new Font(headingFamily, 14 * fontScale, FontStyle.Bold);
        using var bold = new Font("Segoe UI", 10 * fontScale, FontStyle.Bold);
        using var body = new Font("Segoe UI", 10 * fontScale);
        using var small = new Font("Segoe UI", 9 * fontScale);
        using var near = new StringFormat { LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter,
            FormatFlags = StringFormatFlags.NoWrap };
        using var center = new StringFormat(near) { Alignment = StringAlignment.Center };

        void Text(string value, Font font, Brush color, float x, float y, float width, float height, bool centered = false) =>
            graphics.DrawString(value, font, color, new RectangleF(x, y, width, height), centered ? center : near);

        float x = bounds.Left, y = bounds.Top, width = bounds.Width;
        if (style.Name is "Scholar Certificate" or "Heritage Ledger")
        {
            using var frame = new Pen(style.Accent);
            graphics.DrawRectangle(frame, x - 10, y - 10, width + 20, bounds.Height + 20);
            graphics.DrawRectangle(frame, x - 6, y - 6, width + 12, bounds.Height + 12);
        }
        graphics.FillRectangle(accent, x, y, width, 4);
        float logoX = style.Name == "Executive Brief" ? bounds.Right - 67 : x + 10;
        var logoArea = new RectangleF(logoX, y + 16, 57, 57);
        if (school.Logo is { Length: > 0 })
        {
            try
            {
                using var source = new MemoryStream(school.Logo);
                using var logo = Image.FromStream(source);
                float scale = Math.Min(logoArea.Width / logo.Width, logoArea.Height / logo.Height);
                float logoWidth = logo.Width * scale, logoHeight = logo.Height * scale;
                var destination = Rectangle.Round(new RectangleF(logoArea.X + (logoArea.Width - logoWidth) / 2,
                    logoArea.Y + (logoArea.Height - logoHeight) / 2, logoWidth, logoHeight));
                if (style.Monochrome)
                {
                    using var attributes = new ImageAttributes();
                    attributes.SetColorMatrix(new ColorMatrix([
                        [.299F, .299F, .299F, 0, 0], [.587F, .587F, .587F, 0, 0],
                        [.114F, .114F, .114F, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1]]));
                    graphics.DrawImage(logo, destination, 0, 0, logo.Width, logo.Height, GraphicsUnit.Pixel, attributes);
                }
                else graphics.DrawImage(logo, destination);
            }
            catch (ArgumentException) { }
        }
        Text(school.Name, schoolFont, ink, x + 78, y + 10, width - 156, 34, true);
        Text(school.Subline, bold, accent, x + 78, y + 44, width - 156, 16, true);
        Text(school.Address, small, ink, x + 78, y + 61, width - 156, 18, true);
        y += 86;
        graphics.FillRectangle(tint, x, y, width, 30);
        Text(card.ChartAppendix ? "Exams Charts" : "Student Progress Report", titleFont, accent, x, y, width, 30, true);
        y += 42;

        graphics.FillRectangle(pale, x, y, width, 78);
        graphics.DrawRectangle(border, x, y, width, 78);
        Text(student.Name, titleFont, ink, x + 12, y + 5, width / 2 - 18, 25);
        Text($"{student.Course} / {student.Section}   ·   {student.Year}", bold, accent, x + width / 2, y + 5, width / 2 - 8, 25);
        Text($"Student ID  {student.Id}   ·   Admission No.  {student.Admission}", body, ink, x + 12, y + 33, width - 24, 19);
        Text($"Father  {student.Father}   ·   Mother  {student.Mother}", body, ink, x + 12, y + 53, width - 24, 19);
        y += 91;

        float bottom = bounds.Bottom - (card.ShowSignatures ? 72 : 30);
        int startingIndex = index, startingRow = rowIndex;
        while (index < tables.Count)
        {
            var table = tables[index];
            int columns = table.Columns.Length;
            float rowHeight = style.Name == MatrixStyleName ? 18 : 22;
            if (table.Notes != null)
            {
                float available = bottom - y - 41;
                if (available < 18) break;
                using var wrap = new StringFormat { Trimming = StringTrimming.Word, FormatFlags = StringFormatFlags.LineLimit };
                string remainingNotes = table.Notes.Substring(rowIndex);
                var size = graphics.MeasureString(remainingNotes, body, new SizeF(width - 20, available), wrap,
                    out int fitted, out _);
                if (fitted == 0) break;
                if (fitted < remainingNotes.Length && char.IsHighSurrogate(remainingNotes[fitted - 1])) fitted--;
                float noteHeight = size.Height + 12;
                Text(table.Heading, titleFont, ink, x, y, width, 25);
                y += 29;
                graphics.FillRectangle(pale, x, y, width, noteHeight);
                graphics.DrawString(remainingNotes.Substring(0, fitted), body, ink,
                    new RectangleF(x + 10, y + 6, width - 20, noteHeight - 10), wrap);
                y += noteHeight + 10;
                rowIndex += fitted;
                if (rowIndex < table.Notes.Length) break;
                index++;
                rowIndex = 0;
                continue;
            }
            if (table.Chart != null)
            {
                int remaining = table.Chart.Length - rowIndex;
                var items = table.Chart.Skip(rowIndex).Take(ChartBandSize).ToArray();
                if (items.Length == 0)
                {
                    index++;
                    rowIndex = 0;
                    continue;
                }
                float height = ChartHeight(table.ChartKind, items.Length);
                if (y + 47 + height > bottom) break;
                Text(table.Heading, titleFont, ink, x, y, width, 25);
                Text(rowIndex == 0 ? table.Summary : "Continued", small, accent, x, y + 25, width, 20);
                y += 47;
                DrawChart(graphics, new RectangleF(x, y, width, height), items, table.ChartKind, style, small);
                y += height + 12;
                rowIndex += items.Length;
                if (items.Length == remaining)
                {
                    index++;
                    rowIndex = 0;
                }
                continue;
            }
            float intro = columns == 0 ? 53 : 47 + 2 * rowHeight;
            if (y + intro > bottom) break;
            Text(table.Heading, titleFont, ink, x, y, width, 25);
            Text(table.Summary, small, accent, x, y + 25, width, 20);
            y += 47;
            if (columns > 0)
            {
                float firstWidth = width * (style.Name == MatrixStyleName ? 0.25F : 0.39F);
                float otherWidth = (width - firstWidth) / (columns - 1);
                void DrawRow(string[] values, Brush fill, Font font, Brush text)
                {
                    float left = x;
                    for (int column = 0; column < columns; column++)
                    {
                        float cellWidth = column == 0 ? firstWidth : otherWidth;
                        graphics.FillRectangle(fill, left, y, cellWidth, rowHeight);
                        graphics.DrawRectangle(border, left, y, cellWidth, rowHeight);
                        Text(values[column], font, text, left + 6, y, cellWidth - 12, rowHeight, column > 0 && style.Name != "Heritage Ledger");
                        left += cellWidth;
                    }
                    y += rowHeight;
                }

                DrawRow(table.Columns, tint, bold, accent);
                while (rowIndex < table.Rows.Length && y + rowHeight <= bottom)
                {
                    DrawRow(table.Rows[rowIndex], rowIndex % 2 == 0 ? Brushes.White : pale, body, ink);
                    rowIndex++;
                }
                if (rowIndex < table.Rows.Length) break;
            }
            y += 12;
            index++;
            rowIndex = 0;
        }

        if (index == tables.Count && card.ShowSignatures)
        {
            float signedY = bounds.Bottom - 39, signatureWidth = width / 3;
            var signatures = new[] { school.Teacher, school.Principal, school.Guardian };
            for (int i = 0; i < signatures.Length; i++)
            {
                float left = x + i * signatureWidth;
                graphics.DrawLine(border, left + 20, signedY, left + signatureWidth - 20, signedY);
                Text(signatures[i], small, ink, left, signedY + 4, signatureWidth, 16, true);
            }
        }
        Text(pageNumber.ToString(), small, ink, x, bounds.Bottom - 14, width, 14, true);
        return index != startingIndex || rowIndex != startingRow;
    }
}
