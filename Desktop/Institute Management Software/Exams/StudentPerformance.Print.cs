using System.Data;
using System.Drawing.Printing;
using System.Windows.Forms.DataVisualization.Charting;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance
{
    private sealed record ReportPage(string Title, string[] Headers, string[][] Rows, string Note = "", Image? Chart = null,
        string AfterTable = "");

    private void PrintReportClicked(object? sender, EventArgs e)
    {
        if (busy || subjects.Length == 0) return;
        try
        {
            using var document = CreatePerformanceDocument();
            using var preview = new PrintPreviewDialog
            {
                Document = document,
                Width = 980,
                Height = 760,
                Text = "Student Performance Print Preview"
            };
            preview.ShowDialog(this);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidPrinterException)
        {
            MessageBox.Show(this, error.Message, "Student Performance Print Preview", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private PrintDocument CreatePerformanceDocument()
    {
        var pages = new List<ReportPage>();
        string identity = $"{student.Text} · ID {student.SelectedValue} · {Selected(course)} / {Selected(section)} · {Selected(year)}";
        AddPages("Academic performance summary", ["Assessment", "Obtained / valid maximum", "Normalized result", "Coverage"],
            subjectAssessments.Select(exam => new[]
            {
                exam.Exam,
                $"{exam.Papers.Sum(paper => (decimal)paper.Mark!):0.##} / {exam.Papers.Sum(paper => paper.Paper.Maximum):0.##}",
                exam.Score.HasValue ? $"{exam.Score:0.0}%" : "Unavailable",
                exam.Incomplete ? "Partial" : "Complete"
            }), $"{summary.Text}\n{trendSummary.Text}");

        using var reportChart = new Chart { Width = 1100, Height = 620 };
        BuildTrendChart(reportChart, subjectAssessments);
        pages.Add(new ReportPage("Selected assessment trajectory", [], [], Chart: CaptureChart(reportChart)));
        for (int start = 0; start < subjects.Length; start += 6)
        {
            var shown = subjects.Skip(start).Take(6).ToArray();
            using var trends = CreateSubjectReportChart();
            foreach (var subject in shown)
            {
                var series = new Series(subject.Name) { ChartType = SeriesChartType.Line, BorderWidth = 2, MarkerStyle = MarkerStyle.Circle };
                for (int index = 0; index < subjectAssessments.Length; index++)
                    AddReportPoint(series, index, subjectAssessments[index].Exam, subject.Papers[index]);
                trends.Series.Add(series);
            }
            pages.Add(new ReportPage("Subject trajectories", [], [], "Missing marks are omitted from each subject series.",
                CaptureChart(trends)));
            for (int firstExam = 0; firstExam < subjectAssessments.Length; firstExam += 4)
            {
                using var comparison = CreateSubjectReportChart();
                for (int examIndex = firstExam; examIndex < Math.Min(firstExam + 4, subjectAssessments.Length); examIndex++)
                {
                    var series = new Series(subjectAssessments[examIndex].Exam) { ChartType = SeriesChartType.Column, IsXValueIndexed = true };
                    for (int index = 0; index < shown.Length; index++)
                        AddReportPoint(series, index, shown[index].Name, shown[index].Papers[examIndex]);
                    comparison.Series.Add(series);
                }
                pages.Add(new ReportPage("Comparative subject results", [], [], Chart: CaptureChart(comparison)));
            }
        }

        for (int start = 0; start < subjectAssessments.Length; start += 4)
        {
            var block = subjectAssessments.Skip(start).Take(4).ToArray();
            AddPages("Detailed marks & subject comparison", ["Subject", .. block.Select(exam => exam.Exam), "Change"],
                subjects.Select(subject => new[] { subject.Name }.Concat(subject.Papers.Skip(start).Take(block.Length)
                    .Select(paper => paper == null ? "Unavailable" :
                        $"{paper.Mark}/{paper.Paper.Maximum:0.##} · {paper.Percentage:0.0}%" +
                        (paper.Grade.Length == 0 ? "" : $" · {paper.Grade}")))
                    .Append(ChangeText(subject.Change)).ToArray()));
        }
        AddTable("Cohort rankings & benchmarks", cohortRanks.DataSource as DataTable);
        AddTable("Evidence & learning priorities", learningGaps.DataSource as DataTable);
        AddInterventions(pages);

        var document = new PrintDocument { DocumentName = "Student Performance" };
        document.Disposed += (_, _) =>
        {
            foreach (var page in pages) page.Chart?.Dispose();
        };
        var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(paper => paper.Kind == PaperKind.A4);
        if (a4 != null) document.DefaultPageSettings.PaperSize = a4;
        document.DefaultPageSettings.Margins = new System.Drawing.Printing.Margins(50, 50, 50, 50);
        int pageIndex = 0;
        document.BeginPrint += (_, _) => pageIndex = 0;
        document.PrintPage += (_, args) =>
        {
            if (args.Graphics == null) return;
            DrawPerformancePage(args.Graphics, args.MarginBounds, pages[pageIndex], identity, pageIndex + 1, pages.Count);
            args.HasMorePages = ++pageIndex < pages.Count;
        };
        return document;

        void AddPages(string title, string[] headers, IEnumerable<string[]> rows, string note = "")
        {
            var items = rows.ToArray();
            for (int start = 0; start < items.Length; start += 10)
                pages.Add(new ReportPage(title, headers, items.Skip(start).Take(10).ToArray(), start == 0 ? note : ""));
        }

        void AddTable(string title, DataTable? table)
        {
            if (table == null) return;
            AddPages(title, table.Columns.Cast<DataColumn>().Select(column => column.ColumnName).ToArray(),
                table.Rows.Cast<DataRow>().Select(row => row.ItemArray.Select(value => Convert.ToString(value) ?? "").ToArray()));
        }
    }

    private void AddInterventions(List<ReportPage> pages)
    {
        var tasks = interventionView.ReportTasks;
        if (tasks.Count == 0)
        {
            pages.Add(new ReportPage("Goals & interventions", [], [], "No saved tasks for this analysis."));
            return;
        }
        foreach (var task in tasks)
        {
            var plan = task.Plan;
            var targetExam = subjectAssessments.FirstOrDefault(exam => exam.Exam == plan?.target_exam);
            string context = task.Title;
            if (plan != null)
            {
                context += $"\nOverall target {plan.overall_target:0.0}% · Baseline: {plan.baseline_exam} · Target assessment: {plan.target_exam}" +
                    $"\nStart: {plan.start_date} · Target date: {plan.target_date} · Review: {plan.review_date} {plan.review_frequency}";
            }
            pages.Add(new ReportPage("Saved goals & interventions", ["Owner", "Due date", "Priority", "Status"],
                [[task.Owner, task.Due, task.Priority, task.Status]], context,
                AfterTable: task.Notes.Length is > 0 and <= 500 ? $"Notes\n{task.Notes}" : ""));
            if (task.Notes.Length > 500) AddText("Intervention notes", task.Title, task.Notes);
            if (plan == null) continue;
            var rows = (plan.subject_targets ?? new Dictionary<string, decimal>()).Select(goal =>
            {
                var paper = targetExam?.Papers.FirstOrDefault(item => item.Paper.Name == goal.Key);
                decimal? actual = paper?.Percentage;
                return new[] { goal.Key, $"{goal.Value:0.0}%", actual.HasValue ? $"{actual:0.0}%" : "—",
                    actual.HasValue ? actual.Value >= goal.Value ? "Achieved" : "Below target" : "Awaiting result" };
            }).ToArray();
            for (int index = 0; index < rows.Length; index += 10)
                pages.Add(new ReportPage("Subject goal achievement", ["Subject", "Target", "Target-exam actual", "Achievement"],
                    rows.Skip(index).Take(10).ToArray(), task.Title));
            AddText("Intervention completion evidence", task.Title, plan.evidence);
        }

        void AddText(string heading, string taskTitle, string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return;
            const int maximum = 870;
            int begin = 0;
            while (begin < text.Length)
            {
                int length = Math.Min(maximum, text.Length - begin);
                if (begin + length < text.Length)
                {
                    int split = text.LastIndexOfAny([' ', '\r', '\n'], begin + length - 1, length);
                    if (split > begin) length = split - begin + 1;
                }
                pages.Add(new ReportPage(heading, [], [], $"{taskTitle}\n\n{text.Substring(begin, length).Trim()}"));
                begin += length;
            }
        }
    }

    private static Chart CreateSubjectReportChart()
    {
        var chart = new Chart { Width = 1100, Height = 620 };
        var axes = new ChartArea("Subject results");
        axes.AxisX.Interval = 1;
        axes.AxisX.MajorGrid.Enabled = false;
        axes.AxisY.Minimum = 0;
        axes.AxisY.Maximum = 100;
        axes.AxisY.Interval = 20;
        axes.AxisY.Title = "Marks (%)";
        axes.AxisY.MajorGrid.LineColor = Color.LightGray;
        chart.ChartAreas.Add(axes);
        chart.Legends.Add(new Legend { Docking = Docking.Bottom });
        return chart;
    }

    private static void AddReportPoint(Series series, int index, string label, MarksAnalysisData.Score? score) =>
        series.Points.Add(new DataPoint(index + 1, (double)(score?.Percentage ?? 0))
        {
            AxisLabel = label,
            IsEmpty = score == null
        });

    private static Bitmap CaptureChart(Chart chart)
    {
        using var data = new MemoryStream();
        chart.SaveImage(data, ChartImageFormat.Png);
        data.Position = 0;
        using var source = Image.FromStream(data);
        return new Bitmap(source);
    }

    private static void DrawPerformancePage(Graphics graphics, Rectangle bounds, ReportPage page, string identity, int number, int count)
    {
        using var heading = new Font("Georgia", 18, FontStyle.Bold);
        using var body = new Font("Arial", 10);
        using var bold = new Font("Arial", 10, FontStyle.Bold);
        using var ink = new SolidBrush(Color.FromArgb(28, 57, 74));
        using var fill = new SolidBrush(Color.FromArgb(233, 241, 244));
        using var rule = new Pen(Color.FromArgb(198, 214, 223));
        using var format = new StringFormat { Trimming = StringTrimming.EllipsisWord };
        float y = bounds.Top;
        graphics.FillRectangle(ink, bounds.Left, y, bounds.Width, 4);
        y += 12;
        Write("ACADEMIC INTELLIGENCE SUITE", bold);
        Write(page.Title, heading);
        Write(identity, body);
        y += 10;
        if (page.Note.Length != 0) Write(page.Note, body);
        if (page.Chart != null)
        {
            float height = Math.Min(bounds.Height * .65f, bounds.Width * (float)page.Chart.Height / page.Chart.Width);
            graphics.DrawImage(page.Chart, new RectangleF(bounds.Left, y, bounds.Width, height));
        }
        else if (page.Headers.Length != 0)
        {
            DrawRow(page.Headers, true);
            foreach (var row in page.Rows) DrawRow(row, false);
            if (page.AfterTable.Length != 0)
            {
                y += 12;
                Write(page.AfterTable, body);
            }
        }
        graphics.DrawLine(rule, bounds.Left, bounds.Bottom - 16, bounds.Right, bounds.Bottom - 16);
        graphics.DrawString($"Student performance · {number} / {count}", body, ink, bounds.Left, bounds.Bottom - 12);

        void Write(string text, Font font)
        {
            float height = graphics.MeasureString(text, font, bounds.Width).Height + 5;
            graphics.DrawString(text, font, ink, new RectangleF(bounds.Left, y, bounds.Width, height));
            y += height;
        }

        void DrawRow(string[] cells, bool header)
        {
            var font = header ? bold : body;
            bool recommendation = page.Headers.LastOrDefault() == "Suggested action";
            float width = (float)bounds.Width / (cells.Length + (recommendation ? 1 : 0));
            float height = 52;
            if (header) graphics.FillRectangle(fill, bounds.Left, y, bounds.Width, height);
            for (int index = 0; index < cells.Length; index++)
                graphics.DrawString(cells[index], font, ink,
                    new RectangleF(bounds.Left + index * width + 4, y + 4,
                        width * (recommendation && index == cells.Length - 1 ? 2 : 1) - 8, height - 8), format);
            y += height;
            graphics.DrawLine(rule, bounds.Left, y, bounds.Right, y);
        }
    }
}
