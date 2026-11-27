using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class ProgressReport
{
    private const string MatrixStyleName = "Subject Rows + Multi-Exam Columns";
    private const string ChartStyleName = "With Charts";
    private bool MatrixStyle => activeStyle.Name == MatrixStyleName;
    private bool ChartStyle => activeStyle.Name == ChartStyleName;
    private sealed record ChartItem(string Name, decimal Student, decimal? Average, decimal Maximum, string Suffix);
    private sealed record ChartSection(string Title, string Summary, ChartItem[] Items);
    private ChartSection[] previewCharts = [];

    private static (string[] Columns, string[][] Rows) BuildMatrix(ClasswiseExamComparison.Exam[] exams, bool showMarks,
        bool showGrades, bool preview = false, bool includeAverage = true)
    {
        var subjectNames = exams.SelectMany(exam => exam.Subjects).Select(subject => subject.Name.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase);
        var subjectsByExam = exams.Select(exam => exam.Subjects.ToLookup(subject => subject.Name.Trim(), StringComparer.OrdinalIgnoreCase))
            .ToArray();
        var rows = new List<string[]>();
        foreach (string name in subjectNames)
        {
            var row = new string[1 + exams.Length + (preview ? 2 : 0)];
            row[0] = name;
            decimal bestMark = decimal.MinValue;
            string bestExam = "—";
            bool needsSupport = false;
            for (int exam = 0; exam < exams.Length; exam++)
            {
                var subject = subjectsByExam[exam][name].FirstOrDefault();
                if (subject == null)
                {
                    row[exam + 1] = "—";
                    continue;
                }
                var values = new List<string>();
                if (showMarks)
                {
                    values.Add($"{subject.EnteredMark}/{subject.Maximum:0.##}");
                    if (includeAverage) values.Add($"Avg {subject.ClassAverageMark:0.##}");
                }
                if (showGrades && subject.Grade.Length > 0) values.Add(subject.Grade);
                values.Add(subject.Status);
                row[exam + 1] = string.Join(" | ", values);
                if (subject.StudentMark > bestMark)
                {
                    bestMark = subject.StudentMark;
                    bestExam = exams[exam].Name;
                }
                needsSupport |= subject.Status == "Fail";
            }
            if (preview)
            {
                row[row.Length - 2] = showMarks ? $"{bestExam} · {bestMark:0.##}" : bestExam;
                row[row.Length - 1] = needsSupport ? "Needs support" : "On track";
            }
            rows.Add(row);
        }
        return (["Subject", .. exams.Select(exam => exam.Name), .. preview ? new[] { "Best Exam", "Learning Signal" } : []],
            rows.ToArray());
    }

    private static ChartSection[] BuildCharts(ClasswiseExamComparison.Exam[] exams, bool includeAverage = true)
    {
        if (exams.Length == 0) return [];
        decimal maximum = exams.Sum(exam => exam.Maximum);
        decimal total = exams.Sum(exam => exam.Total);
        decimal average = maximum > 0 ? exams.Sum(exam => (exam.ClassAverage ?? 0) * exam.Maximum) / maximum : 0;
        decimal percentage = maximum > 0 ? total * 100 / maximum : 0;
        string best = exams.OrderByDescending(exam => exam.Percentage ?? 0).First().Name;
        string classAverage = includeAverage ? $"   ·   Class average {average:0.0}%" : "";
        var charts = new List<ChartSection>
        {
            new("Exam Trend", $"Exam average {percentage:0.0}%{classAverage}   ·   Marks {total:0.##}/{maximum:0.##}   ·   Best exam {best}",
                exams.Select(exam => new ChartItem(exam.Name, exam.Percentage ?? 0, includeAverage ? exam.ClassAverage ?? 0 : null, 100, "%")).ToArray())
        };
        foreach (var exam in exams)
        {
            string rank = exam.Rank.HasValue ? $"   ·   Rank {exam.Rank}/{exam.ClassStrength}" : "";
            charts.Add(new ChartSection(exam.Name, $"{exam.Total:0.##}/{exam.Maximum:0.##}{rank}",
                exam.Subjects.Select(paper => new ChartItem(paper.Name, paper.StudentMark,
                    includeAverage ? paper.ClassAverageMark : null, paper.Maximum, "")).ToArray()));
        }
        return charts.ToArray();
    }

    private void RenderAlternateLayout(bool showMarks, bool showGrades)
    {
        matrixGrid.Visible = MatrixStyle;
        chartPanel.Visible = ChartStyle && showMarks;
        papers.Visible = !matrixGrid.Visible && !chartPanel.Visible;
        if (MatrixStyle)
        {
            var matrix = BuildMatrix(report, showMarks, showGrades, preview: true);
            matrixGrid.BeginUpdate();
            try
            {
                matrixGrid.Rows.Clear();
                matrixGrid.Columns.Clear();
                foreach (string column in matrix.Columns)
                    matrixGrid.Columns.Add(new GridViewTextBoxColumn
                    {
                        HeaderText = column,
                        Width = matrixGrid.Columns.Count == 0 ? 155 : 210
                    });
                foreach (var row in matrix.Rows) matrixGrid.Rows.Add(row.Cast<object>().ToArray());
            }
            finally { matrixGrid.EndUpdate(); }
        }
        previewCharts = ChartStyle && showMarks ? BuildCharts(report) : [];
        chartPanel.AutoScrollPosition = Point.Empty;
        chartPanel.AutoScrollMinSize = new Size(0, (int)previewCharts.Sum(section => 55 +
            ChartBands(section.Items).Sum(items => ChartHeight(CurrentChart, items.Length))));
        chartPanel.Invalidate();
    }

    private void ChartPanelPaint(object? sender, PaintEventArgs e)
    {
        using var headline = new Font("Segoe UI", 12, FontStyle.Bold);
        using var detail = new Font("Segoe UI", 9);
        using var ink = new SolidBrush(ReportInk);
        var graphics = e.Graphics;
        float x = 10, y = 8 + chartPanel.AutoScrollPosition.Y;
        float width = Math.Max(200, chartPanel.ClientSize.Width - 26);
        if (previewCharts.Length == 0)
            graphics.DrawString("No exam data for the selected filters.", detail, ink, x, y);
        foreach (var chart in previewCharts)
        {
            graphics.DrawString(chart.Title, headline, ink, x, y);
            graphics.DrawString(chart.Summary, detail, ink, x, y + 25);
            y += 44;
            foreach (var items in ChartBands(chart.Items))
            {
                float height = ChartHeight(CurrentChart, items.Length);
                DrawChart(graphics, new RectangleF(x, y, width, height), items, CurrentChart, activeStyle, detail);
                y += height;
            }
            y += 11;
        }
    }

    private static void DrawChartItem(Graphics graphics, RectangleF area, ChartItem item, ReportStyle style, Font font)
    {
        using var accent = new SolidBrush(style.Accent);
        using var muted = new SolidBrush(style.Muted);
        using var track = new SolidBrush(style.Surface);
        using var format = new StringFormat { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap };
        float labelWidth = area.Width * 0.27F, valueWidth = area.Width * 0.23F;
        float left = area.Left + labelWidth, span = area.Width - labelWidth - valueWidth - 10;
        float max = Math.Max(1, (float)item.Maximum);
        float student = span * Math.Min(max, Math.Max(0, (float)item.Student)) / max;
        float average = span * Math.Min(max, Math.Max(0, (float)(item.Average ?? 0))) / max;
        graphics.DrawString(item.Name, font, Brushes.Black, new RectangleF(area.Left, area.Top + 4, labelWidth - 4, 18), format);
        graphics.FillRectangle(track, left, area.Top + 2, span, 17);
        graphics.FillRectangle(accent, left, area.Top + 3, student, 7);
        if (item.Average.HasValue) graphics.FillRectangle(muted, left, area.Top + 12, average, 6);
        string caption = $"{item.Student:0.##}{item.Suffix}" + (item.Average.HasValue ? $" / Avg {item.Average:0.##}{item.Suffix}" : "");
        graphics.DrawString(caption, font, Brushes.Black,
            new RectangleF(left + span + 7, area.Top + 4, valueWidth, 18), format);
    }
}
