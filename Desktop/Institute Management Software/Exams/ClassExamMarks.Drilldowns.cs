using System.Text;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ClassExamMarks
{
    private sealed record ChartResult(string Category, decimal? Student, decimal? Class, decimal? Section);
    private bool SubjectChart => Selected(chartMode) == "Subject Performance";

    private ChartResult[] ChartResults()
    {
        if (current == null) return [];
        if (SubjectChart)
        {
            var selected = current.Exams.FirstOrDefault(exam => exam.Exam == Selected(chartExam));
            return selected?.Scores.Select(score => new ChartResult(score.Paper.Name, score.Percentage,
                score.ClassAverage, score.SectionAverage)).ToArray() ?? [];
        }
        return current.Exams.Select(exam => new ChartResult(exam.Exam, exam.Complete ? exam.Percentage : null,
            exam.ClassAverage, exam.SectionAverage)).ToArray();
    }

    private void ChartChanged(object? sender, EventArgs e) => RenderChart(overview);

    private void RenderChart(Chart chart)
    {
        chart.Series.Clear();
        var report = ChartResults();
        if (chart == overview)
        {
            chartExam.Enabled = SubjectChart && chartExam.Items.Count > 0;
            chartType.Enabled = expandChart.Enabled = chartPng.Enabled = chartCsv.Enabled = report.Length != 0;
        }
        if (report.Length == 0) return;

        var kind = Selected(chartType) switch
        {
            "Column" => SeriesChartType.Column, "Bar" => SeriesChartType.Bar,
            "Area" => SeriesChartType.Area, "Scatter" => SeriesChartType.Point, _ => SeriesChartType.Line
        };
        AddSeries("Student", Color.RoyalBlue, row => row.Student);
        AddSeries("Class Average", Color.SlateGray, row => row.Class);
        AddSeries("Section Average", Color.Teal, row => row.Section);

        void AddSeries(string name, Color color, Func<ChartResult, decimal?> value)
        {
            var series = new Series(name)
            {
                ChartType = kind, BorderWidth = 2,
                Color = kind == SeriesChartType.Area ? Color.FromArgb(95, color) : color,
                MarkerStyle = kind is SeriesChartType.Line or SeriesChartType.Point ? MarkerStyle.Circle : MarkerStyle.None
            };
            foreach (var row in report)
            {
                decimal? number = value(row);
                int index = series.Points.AddXY(row.Category, (double)(number ?? 0));
                var point = series.Points[index];
                point.IsEmpty = !number.HasValue;
                point.Tag = row.Category;
                point.ToolTip = $"{row.Category} · {name}: {Percent(number)}";
            }
            chart.Series.Add(series);
        }
    }

    private void ChartPointClick(object? sender, MouseEventArgs e)
    {
        if (sender is not Chart chart) return;
        var hit = chart.HitTest(e.X, e.Y, ChartElementType.DataPoint);
        if (hit.Series == null || hit.PointIndex < 0 || hit.Series.Points[hit.PointIndex].Tag is not string category) return;
        if (SubjectChart) OpenSubject(category, chart.FindForm());
        else OpenExam(category, chart.FindForm());
    }

    private void ExamRowClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo && e.Row.Cells["Exam"].Value is string exam) OpenExam(exam);
    }

    private void SubjectRowClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo && e.Row.Cells["Paper"].Value is string paper) OpenSubject(paper);
    }

    private void OpenExam(string name, Form? owner = null)
    {
        var exam = current?.Exams.FirstOrDefault(item => item.Exam == name);
        if (exam == null) return;
        using var dialog = new ClassExamMarksDrilldown(name, exam.Scores.Select(score => DrilldownRow(score.Paper.Name, score)).ToArray());
        dialog.ShowDialog(owner ?? this);
    }

    private void OpenSubject(string name, Form? owner = null)
    {
        if (current == null) return;
        var rows = current.Exams.SelectMany(exam => exam.Scores.Where(score =>
            string.Equals(score.Paper.Name.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase))
            .Select(score => DrilldownRow(exam.Exam, score))).ToArray();
        if (rows.Length == 0) return;
        using var dialog = new ClassExamMarksDrilldown($"{name} — Examination Results", rows, examColumn: true);
        dialog.ShowDialog(owner ?? this);
    }

    private static object[] DrilldownRow(string name, Score score) =>
        [name, score.Mark.Length == 0 ? "—" : score.Mark, score.Paper.Maximum, score.Paper.Pass,
            Percent(score.Percentage), score.Grade, score.Status];

    private void ExpandChartClick(object? sender, EventArgs e)
    {
        using var dialog = new RadForm { Text = Selected(chartMode), Width = 1060, Height = 680,
            StartPosition = FormStartPosition.CenterParent, ShowInTaskbar = false };
        using var chart = new Chart { Dock = DockStyle.Fill };
        var plot = new ChartArea();
        plot.AxisY.Minimum = 0;
        plot.AxisY.Maximum = 100;
        plot.AxisY.Title = "Percentage";
        plot.AxisX.MajorGrid.Enabled = false;
        chart.ChartAreas.Add(plot);
        chart.Legends.Add(new Legend());
        chart.MouseDoubleClick += ChartPointClick;
        dialog.Controls.Add(chart);
        RenderChart(chart);
        dialog.ShowDialog(this);
    }

    private void ChartPngClick(object? sender, EventArgs e) => ExportChart(true);

    private void ChartCsvClick(object? sender, EventArgs e) => ExportChart(false);

    private void ExportChart(bool asPng)
    {
        var chart = ChartResults();
        if (chart.Length == 0) return;
        string extension = asPng ? "png" : "csv";
        using var dialog = new SaveFileDialog
        {
            FileName = $"Class_Exam_Marks_Chart.{extension}", DefaultExt = extension,
            Filter = $"{extension.ToUpperInvariant()} (*.{extension})|*.{extension}"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            if (asPng) overview.SaveImage(dialog.FileName, ChartImageFormat.Png);
            else
            {
                var headings = new[] { "Category", "Student %", "Class Average %", "Section Average %" };
                File.WriteAllLines(dialog.FileName, new[] { headings }.Concat(chart.Select(row =>
                    new[] { row.Category, ChartNumber(row.Student), ChartNumber(row.Class), ChartNumber(row.Section) }))
                    .Select(row => string.Join(",", row.Select(FeeReportExport.CsvCell))), new UTF8Encoding(true));
            }
            status.Text = $"Chart {extension.ToUpperInvariant()} exported.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException)
        {
            status.Text = error.Message;
        }
    }

    private static string ChartNumber(decimal? number) =>
        number?.ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) ?? "";
}
