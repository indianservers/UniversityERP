namespace Institute_Management_Software;

public sealed partial class ProgressReport
{
    private enum ChartKind { Bar, HorizontalBar, Line, Radar, Doughnut, Progress, Heatmap, Area, Comparison, Cards }
    private static readonly string[] ChartNames =
    [
        "Bar Chart", "Horizontal Bar Chart", "Line Chart", "Radar Chart", "Doughnut Chart", "Progress Bars",
        "Heatmap Table", "Area Trend", "Student vs Avg Bars", "Mini Score Cards"
    ];
    private ChartKind CurrentChart => chartType.SelectedIndex >= 0 ? (ChartKind)chartType.SelectedIndex : ChartKind.Bar;
    private const int ChartBandSize = 6;

    private static IEnumerable<ChartItem[]> ChartBands(ChartItem[] items)
    {
        for (int start = 0; start < items.Length; start += ChartBandSize)
            yield return items.Skip(start).Take(ChartBandSize).ToArray();
    }

    private void ChartTypeChanged(object? sender, EventArgs e)
    {
        if (!busy && hasReport) RenderReport();
    }

    private static bool UsesChartRows(ChartKind kind) =>
        kind is ChartKind.HorizontalBar or ChartKind.Comparison or ChartKind.Progress or ChartKind.Heatmap;

    private static float ChartHeight(ChartKind kind, int items) =>
        UsesChartRows(kind) ? items * 25 : kind is ChartKind.Doughnut or ChartKind.Cards ? 90 : 145;

    private static void DrawChart(Graphics graphics, RectangleF area, ChartItem[] items, ChartKind kind, ReportStyle style, Font font)
    {
        if (items.Length == 0) return;
        using var accent = new SolidBrush(style.Accent);
        using var muted = new SolidBrush(style.Muted);
        using var tint = new SolidBrush(style.Tint);
        using var surface = new SolidBrush(style.Surface);
        using var guide = new Pen(style.Guide);
        using var studentPen = new Pen(style.Accent, 2);
        using var averagePen = new Pen(muted.Color, 2);
        using var center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center,
            Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap };
        using var left = new StringFormat(center) { Alignment = StringAlignment.Near };

        float Percent(decimal value, ChartItem item) => (float)Math.Max(0, Math.Min(1, value / Math.Max(1, item.Maximum)));
        string Student(ChartItem item) => $"{item.Student:0.##}{item.Suffix}";
        string Average(ChartItem item) => $"{item.Average:0.##}{item.Suffix}";
        string Values(ChartItem item) => item.Average.HasValue ? $"{Student(item)} | Avg {Average(item)}" : Student(item);
        bool includeAverage = items.Any(item => item.Average.HasValue);

        if (UsesChartRows(kind))
        {
            for (int index = 0; index < items.Length; index++)
            {
                var item = items[index];
                var row = new RectangleF(area.X, area.Y + index * 25, area.Width, 24);
                if (kind == ChartKind.Comparison)
                {
                    DrawChartItem(graphics, row, item, style, font);
                    continue;
                }
                float labelWidth = row.Width * 0.26F;
                float plotLeft = row.X + labelWidth;
                float plotWidth = row.Width * 0.48F;
                graphics.DrawString(item.Name, font, Brushes.Black, new RectangleF(row.X, row.Y, labelWidth - 4, 23), left);
                float student = Percent(item.Student, item), average = Percent(item.Average ?? 0, item);
                if (kind == ChartKind.Heatmap)
                {
                    int cells = includeAverage ? 2 : 1;
                    for (int cell = 0; cell < cells; cell++)
                    {
                        bool own = cell == 0;
                        using var fill = new SolidBrush(Color.FromArgb((int)(28 + (own ? student : average) * 118),
                            own ? style.Accent : muted.Color));
                        var block = new RectangleF(plotLeft + cell * plotWidth / cells, row.Y + 1, plotWidth / cells - 3, 21);
                        graphics.FillRectangle(fill, block);
                        graphics.DrawString(own ? Student(item) : $"Avg {Average(item)}", font, Brushes.Black, block, center);
                    }
                    continue;
                }
                graphics.FillRectangle(tint, plotLeft, row.Y + 4, plotWidth, 15);
                if (kind == ChartKind.Progress)
                {
                    graphics.FillRectangle(accent, plotLeft, row.Y + 4, plotWidth * student, 15);
                    if (includeAverage)
                        graphics.DrawLine(averagePen, plotLeft + plotWidth * average, row.Y + 2, plotLeft + plotWidth * average, row.Y + 21);
                }
                else
                {
                    graphics.FillRectangle(accent, plotLeft, row.Y + 3, plotWidth * student, 8);
                    if (includeAverage) graphics.FillRectangle(muted, plotLeft, row.Y + 13, plotWidth * average, 8);
                }
                graphics.DrawString(Values(item), font, Brushes.Black,
                    new RectangleF(plotLeft + plotWidth + 6, row.Y, row.Right - plotLeft - plotWidth - 6, 23), left);
            }
            return;
        }

        float cellWidth = area.Width / items.Length;
        if (kind is ChartKind.Doughnut or ChartKind.Cards)
        {
            using var ring = new Pen(style.Tint, 7);
            using var filledRing = new Pen(style.Accent, 7);
            for (int index = 0; index < items.Length; index++)
            {
                var item = items[index];
                float x = area.X + index * cellWidth;
                graphics.FillRectangle(surface, x + 2, area.Y + 3, cellWidth - 4, area.Height - 6);
                if (kind == ChartKind.Doughnut)
                {
                    var circle = new RectangleF(x + cellWidth / 2 - 19, area.Y + 9, 38, 38);
                    graphics.DrawEllipse(ring, circle);
                    float sweep = Percent(item.Student, item) * 360;
                    if (sweep > 0) graphics.DrawArc(filledRing, circle, -90, sweep);
                }
                else
                {
                    using var valueFont = new Font(font.FontFamily, font.Size * 1.5F, FontStyle.Bold);
                    graphics.DrawString(Student(item), valueFont, accent, new RectangleF(x + 3, area.Y + 12, cellWidth - 6, 35), center);
                }
                graphics.DrawString(item.Name, font, Brushes.Black, new RectangleF(x + 3, area.Y + 52, cellWidth - 6, 17), center);
                graphics.DrawString(kind == ChartKind.Cards ? includeAverage ? $"Avg {Average(item)}" : "" : Values(item), font, Brushes.Black,
                    new RectangleF(x + 3, area.Y + 69, cellWidth - 6, 17), center);
            }
            return;
        }

        float baseline = area.Bottom - 35, plotTop = area.Top + 5, plotHeight = baseline - plotTop;
        var studentPoints = new PointF[items.Length];
        var averagePoints = new PointF[items.Length];
        for (int index = 0; index < items.Length; index++)
        {
            var item = items[index];
            float x = area.X + cellWidth * (index + 0.5F);
            studentPoints[index] = new PointF(x, baseline - Percent(item.Student, item) * plotHeight);
            averagePoints[index] = new PointF(x, baseline - Percent(item.Average ?? 0, item) * plotHeight);
            graphics.DrawString(item.Name, font, Brushes.Black,
                new RectangleF(x - cellWidth / 2, baseline + 2, cellWidth, 16), center);
            graphics.DrawString(Values(item), font, Brushes.Black,
                new RectangleF(x - cellWidth / 2, baseline + 18, cellWidth, 16), center);
        }

        if (kind == ChartKind.Radar && items.Length >= 3)
        {
            float radius = plotHeight * 0.43F;
            var origin = new PointF(area.X + area.Width / 2, plotTop + plotHeight / 2);
            var rim = new PointF[items.Length];
            for (int index = 0; index < items.Length; index++)
            {
                double angle = 2 * Math.PI * index / items.Length - Math.PI / 2;
                float dx = radius * (float)Math.Cos(angle), dy = radius * (float)Math.Sin(angle);
                rim[index] = new PointF(origin.X + dx, origin.Y + dy);
                studentPoints[index] = new PointF(origin.X + dx * Percent(items[index].Student, items[index]),
                    origin.Y + dy * Percent(items[index].Student, items[index]));
                averagePoints[index] = new PointF(origin.X + dx * Percent(items[index].Average ?? 0, items[index]),
                    origin.Y + dy * Percent(items[index].Average ?? 0, items[index]));
                graphics.DrawLine(guide, origin, rim[index]);
            }
            graphics.DrawPolygon(guide, rim);
            graphics.FillPolygon(tint, studentPoints);
            graphics.DrawPolygon(studentPen, studentPoints);
            if (includeAverage) graphics.DrawPolygon(averagePen, averagePoints);
            for (int index = 0; index < rim.Length; index++)
                graphics.DrawString((index + 1).ToString(), font, Brushes.Black,
                    new RectangleF(rim[index].X - 10, rim[index].Y - 10, 20, 20), center);
            for (int index = 0; index < items.Length; index++)
                graphics.DrawString((index + 1).ToString(), font, accent,
                    new RectangleF(area.X + index * cellWidth, baseline - 15, cellWidth, 15), center);
            return;
        }
        graphics.DrawLine(guide, area.X, baseline, area.Right, baseline);
        if (kind == ChartKind.Bar)
        {
            float barWidth = Math.Min(20, cellWidth / 4);
            for (int index = 0; index < items.Length; index++)
            {
                var own = studentPoints[index];
                var avg = averagePoints[index];
                graphics.FillRectangle(accent, own.X - (includeAverage ? barWidth + 1 : barWidth / 2), own.Y, barWidth, baseline - own.Y);
                if (includeAverage) graphics.FillRectangle(muted, avg.X + 1, avg.Y, barWidth, baseline - avg.Y);
            }
            return;
        }
        if (kind == ChartKind.Area && items.Length > 1)
            graphics.FillPolygon(tint, [new PointF(studentPoints[0].X, baseline), .. studentPoints,
                new PointF(studentPoints[studentPoints.Length - 1].X, baseline)]);
        if (items.Length > 1)
        {
            graphics.DrawLines(studentPen, studentPoints);
            if (includeAverage) graphics.DrawLines(averagePen, averagePoints);
        }
        foreach (var point in studentPoints) graphics.FillEllipse(accent, point.X - 3, point.Y - 3, 6, 6);
        if (includeAverage)
            foreach (var point in averagePoints) graphics.FillEllipse(muted, point.X - 3, point.Y - 3, 6, 6);
    }
}
