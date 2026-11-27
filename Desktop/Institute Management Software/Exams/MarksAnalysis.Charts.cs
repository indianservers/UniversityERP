using System.Globalization;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.MarksAnalysisData;

namespace Institute_Management_Software;

public sealed partial class MarksAnalysis
{
    private const string RollingAverage = "Rolling average";
    private const string Percentile = "Percentile";
    private const string RankMovement = "Rank movement";
    private const string SubjectChange = "Subject change";
    private const string ScoreBands = "Score bands";
    private const string ScoreHistogram = "Score histogram";
    private const string PassFail = "Pass / fail";
    private const string GradeDistribution = "Grade distribution";
    private const string CohortPosition = "Cohort position";
    private static readonly string[] AnalysisChartOptions =
        [RollingAverage, Percentile, RankMovement, SubjectChange, ScoreBands, ScoreHistogram, PassFail, GradeDistribution, CohortPosition];

    private sealed record ResultChartDrill(string Title, Result[] Rows, IReadOnlyDictionary<string, int> CohortSizes);
    private sealed record ScoreBand(string Label, decimal Lower, decimal Upper)
    {
        internal bool Contains(decimal percentage) => percentage >= Lower && percentage < Upper;
    }

    private static readonly ScoreBand[] ExamBands =
        [new("0–34", 0, 35), new("35–59", 35, 60), new("60–74", 60, 75), new("75–89", 75, 90), new("90–100", 90, 101)];
    private static readonly ScoreBand[] HistogramBands =
        [new("0–19", 0, 20), new("20–39", 20, 40), new("40–59", 40, 60), new("60–79", 60, 80), new("80–100", 80, 101)];

    private static void DrawAnalysisChart(Chart plot, Analysis snapshot, string chartKind)
    {
        Dictionary<string, int> cohortSizes = snapshot.Cohort.Where(row => row.Complete)
            .GroupBy(row => row.Exam).ToDictionary(group => group.Key, group => group.Count());
        string title = chartKind switch
        {
            RollingAverage => "Three-exam rolling average",
            Percentile => "Section percentile trajectory",
            ScoreBands => "Score distribution by exam",
            ScoreHistogram => "Score histogram by student",
            PassFail => "Pass and fail results",
            _ => chartKind
        };
        var area = new ChartArea("Analysis");
        area.AxisX.Interval = 1;
        plot.Titles.Add(title);
        plot.ChartAreas.Add(area);
        plot.Legends.Add(new Legend { Docking = Docking.Bottom });

        switch (chartKind)
        {
            case RollingAverage:
            case Percentile:
            case RankMovement:
                ConfigureTrendAxis(area.AxisY, chartKind);
                DrawTrajectory(plot, snapshot, cohortSizes, chartKind);
                break;
            case SubjectChange:
                area.AxisY.Title = "Percentage points";
                DrawSubjectChange(plot, snapshot);
                break;
            case ScoreBands:
            case ScoreHistogram:
                area.AxisY.Title = "Complete results";
                area.AxisY.Minimum = 0;
                DrawDistribution(plot, snapshot, cohortSizes, chartKind == ScoreHistogram);
                break;
            case PassFail:
            case GradeDistribution:
                DrawPartition(plot, snapshot, cohortSizes, chartKind == PassFail);
                break;
            case CohortPosition:
                area.AxisX.Title = "Section rank";
                area.AxisX.Minimum = 0;
                ConfigureTrendAxis(area.AxisY, chartKind);
                DrawCohortPosition(plot, snapshot, cohortSizes);
                break;
        }

        if (!plot.Series.SelectMany(series => series.Points).Any(point => !point.IsEmpty))
        {
            string message = chartKind switch
            {
                RollingAverage => "Requires three consecutive complete results.",
                Percentile => "Requires at least two complete section results in an exam.",
                SubjectChange => "Requires recorded marks in at least two exams for a subject.",
                _ => "No complete results are available for this chart."
            };
            plot.Titles.Add(message);
        }
    }

    private static void ConfigureTrendAxis(Axis axis, string chartKind)
    {
        bool isRank = chartKind == RankMovement;
        axis.Title = isRank ? "Section rank" : chartKind == Percentile ? "Percentile (%)" : "Percentage";
        axis.IsReversed = isRank;
        axis.Minimum = isRank ? 1 : 0;
        if (!isRank) axis.Maximum = 100;
    }

    private static void DrawTrajectory(Chart plot, Analysis snapshot, IReadOnlyDictionary<string, int> cohortSizes, string chartKind)
    {
        foreach (var student in snapshot.Selected.GroupBy(row => row.Student.Id))
        {
            var byExam = student.ToDictionary(row => row.Exam);
            Result?[] rows = snapshot.Exams.Select(exam =>
                byExam.TryGetValue(exam, out var row) && row.Complete ? row : null).ToArray();
            var series = NewSeries(plot, student.First().Student.Name, SeriesChartType.Line);
            for (int index = 0; index < rows.Length; index++)
            {
                string exam = snapshot.Exams[index];
                Result? row = rows[index];
                cohortSizes.TryGetValue(exam, out int size);
                decimal? value = chartKind switch
                {
                    RollingAverage => ThreeExamAverage(rows, index),
                    Percentile => SectionPercentile(row?.Rank, size),
                    _ => row?.Rank
                };
                var details = value.HasValue && row != null
                    ? chartKind == RollingAverage ? rows.Skip(index - 2).Take(3).OfType<Result>().ToArray() : [row]
                    : [];
                AddResultPoint(series, exam, value, new ResultChartDrill($"{student.First().Student.Name} · {exam}", details, cohortSizes));
            }
        }
    }

    private static decimal? ThreeExamAverage(Result?[] rows, int index)
    {
        if (index < 2 || rows[index - 2] is not { } first ||
            rows[index - 1] is not { } second || rows[index] is not { } latest)
            return null;
        return (first.Percentage + second.Percentage + latest.Percentage) / 3;
    }

    private static decimal? SectionPercentile(int? rank, int cohortSize) =>
        rank.HasValue && cohortSize > 1 ? 100m * (cohortSize - rank.Value) / (cohortSize - 1) : null;

    private static void DrawSubjectChange(Chart plot, Analysis snapshot)
    {
        var series = NewSeries(plot, "Change", SeriesChartType.Bar);
        foreach (string subject in SubjectNames(snapshot.Selected))
        {
            var means = snapshot.Exams.Select(exam => snapshot.Selected.Where(row => row.Exam == exam)
                .SelectMany(row => row.Scores).Where(score => score.Paper.Name == subject)
                .Average(score => score.Percentage)).OfType<decimal>().ToArray();
            AddPoint(series, subject, means.Length < 2 ? null : means[means.Length - 1] - means[0], new Line([], Subject: subject));
        }
    }

    private static void DrawDistribution(Chart plot, Analysis snapshot, IReadOnlyDictionary<string, int> cohortSizes, bool histogram)
    {
        var complete = snapshot.Selected.Where(row => row.Complete).ToArray();
        if (complete.Length == 0) return;
        var bands = histogram ? HistogramBands : ExamBands;
        var datasets = histogram
            ? complete.GroupBy(row => row.Student.Id).Select(group => (Label: group.First().Student.Name, Rows: group.ToArray()))
            : snapshot.Exams.Select(exam => (Label: exam, Rows: complete.Where(row => row.Exam == exam).ToArray()));
        foreach (var dataset in datasets)
        {
            var series = NewSeries(plot, dataset.Label, SeriesChartType.Column);
            foreach (var band in bands)
            {
                Result[] rows = dataset.Rows.Where(row => band.Contains(row.Percentage)).ToArray();
                AddResultPoint(series, band.Label, rows.Length,
                    new ResultChartDrill($"{dataset.Label} · {band.Label}%", rows, cohortSizes));
            }
        }
    }

    private static void DrawPartition(Chart plot, Analysis snapshot, IReadOnlyDictionary<string, int> cohortSizes, bool passFail)
    {
        var complete = snapshot.Selected.Where(row => row.Complete).ToArray();
        if (complete.Length == 0) return;
        var parts = complete.ToLookup(row => passFail ? row.Status : GradeText(row.Grade));
        string[] labels = passFail ? ["Pass", "Fail"] : parts.Select(group => group.Key).OrderBy(label => label).ToArray();
        var series = NewSeries(plot, "Complete results", SeriesChartType.Doughnut);
        foreach (string label in labels)
        {
            Result[] rows = parts[label].ToArray();
            AddResultPoint(series, label, rows.Length, new ResultChartDrill($"{label} results", rows, cohortSizes));
            var point = series.Points[series.Points.Count - 1];
            point.Label = $"{label} ({rows.Length})";
            point.LegendText = label;
        }
    }

    private static void DrawCohortPosition(Chart plot, Analysis snapshot, IReadOnlyDictionary<string, int> cohortSizes)
    {
        string? exam = snapshot.Exams.LastOrDefault();
        var complete = snapshot.Cohort.Where(row => row.Complete && row.Exam == exam && row.Rank.HasValue)
            .OrderBy(row => row.Rank).ToArray();
        if (complete.Length == 0) return;
        var selection = new HashSet<string>(snapshot.Selected.Select(row => row.Student.Id));
        var series = NewSeries(plot, "Section", SeriesChartType.Point);
        var selected = NewSeries(plot, "Selected students", SeriesChartType.Point);
        series.IsXValueIndexed = false;
        selected.IsXValueIndexed = false;
        var atPosition = complete.GroupBy(row => (row.Rank, row.Percentage))
            .ToDictionary(group => group.Key, group => group.ToArray());
        foreach (var row in complete)
        {
            var target = selection.Contains(row.Student.Id) ? selected : series;
            var matches = atPosition[(row.Rank, row.Percentage)];
            string title = matches.Length == 1 ? $"{row.Student.Name} · {row.Exam}" : $"{row.Exam} · Tied section rank {row.Rank}";
            AddResultPoint(target, $"{row.Student.Name} · Rank {row.Rank}", row.Percentage,
                new ResultChartDrill(title, matches, cohortSizes), row.Rank);
        }
    }

    private static void AddResultPoint(Series series, string label, decimal? value, ResultChartDrill drill, int? xValue = null)
    {
        var point = new DataPoint
        {
            AxisLabel = xValue.HasValue ? "" : label,
            YValues = [(double)(value ?? 0)],
            IsEmpty = !value.HasValue,
            Tag = drill,
            ToolTip = $"{label}: {Number(value)}"
        };
        if (xValue.HasValue) point.XValue = xValue.Value;
        series.Points.Add(point);
    }

    private void ShowChartResults(ResultChartDrill drill)
    {
        using var dialog = new RadForm
        {
            Text = drill.Title, ClientSize = new Size(940, 520), StartPosition = FormStartPosition.CenterParent
        };
        var grid = new RadGridView
        {
            Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, AllowDeleteRow = false,
            AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
        };
        BindGrid(grid, ["Student", "Exam", "Marks / max", "Percentage", "Grade", "Result", "Section rank"],
            drill.Rows.Select(row =>
            {
                drill.CohortSizes.TryGetValue(row.Exam, out int size);
                string rank = row.Rank.HasValue ? $"{row.Rank}/{size.ToString(CultureInfo.InvariantCulture)}" : "—";
                return new Line([row.Student.Name, row.Exam, $"{Number(row.Total)} / {Number(row.Maximum)}",
                    Percent(row.Percentage), GradeText(row.Grade), row.Status, rank]);
            }).ToArray());
        dialog.Controls.Add(grid);
        if (drill.Rows.Length == 1) AddStudentPortrait(dialog, drill.Rows[0].Student);
        dialog.ShowDialog(this);
    }
}
