using System.Data;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.ClassExamMarks;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ClasswiseAnalysis : RadForm
{
    private sealed record ReportTable(string[] Headers, string[][] Rows);
    private sealed record ExamStats(int Students, int Complete, int Pass, int Fail, decimal? Average,
        decimal? High, decimal? Low, decimal? MeanMarks)
    {
        public decimal? PassRate => Complete == 0 ? null : 100m * Pass / Complete;
    }

    private static readonly string[] ReportNames = ["Executive Class Report", "Section Comparison Report",
        "Subject Performance Report", "Examination Comparison Report", "Student Ranking Report", "At-Risk Students Report", "Detailed Academic Data Report"];
    private readonly Dictionary<string, ReportTable> reports = new();
    private StudentResults[] cohort = [];
    private string[] selectedExams = [];
    private bool busy;
    private string scope = "";

    public ClasswiseAnalysis() => InitializeComponent();

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var context = await MasteringMarksData.LoadContextAsync();
        var years = await LocalQuery.RunAsync(async db =>
            (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false))
            .Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "AcademicYears")).ToArray());
        SetOptions(year, new[] { context.Year }.Concat(years), "Select year", context.Year);
        SetOptions(course, context.Courses, "Select class");
        SetOptions(metric, ["Percentage", "Marks", "Pass percentage"]);
        SetOptions(reportType, ReportNames);
        status.Text = "Select a class and examinations.";
    });

    private async void ScopeChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        await RunAsync(async () =>
        {
            ClearAnalysis();
            sections.Items.Clear();
            exams.Items.Clear();
            subjects.Items.Clear();
            string selectedCourse = Selected(course), selectedYear = Selected(year);
            if (selectedCourse.Length == 0 || selectedYear.Length == 0) return;
            var groups = MasteringMarksData.LoadSectionsAsync(selectedCourse);
            var tests = ReadExamNames(selectedCourse, selectedYear);
            var papers = ReadSubjectNames(selectedCourse, selectedYear);
            await Task.WhenAll(groups, tests, papers);
            foreach (var section in groups.Result) sections.Items.Add(section, true);
            foreach (var exam in tests.Result) exams.Items.Add(exam, true);
            foreach (var paper in papers.Result) subjects.Items.Add(paper, false);
            status.Text = tests.Result.Length == 0 ? "No examinations are configured for this class and year." :
                "Choose sections, examinations and optional subjects, then select Analyze.";
        });
    }

    private async void AnalyzeClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        ClearAnalysis();
        string selectedCourse = Selected(course), selectedYear = Selected(year);
        string[] chosenExams = Choices(exams);
        if (chosenExams.Length == 0) { status.Text = "Select at least one examination."; return; }
        string[] groups = Choices(sections), papers = Choices(subjects);
        var students = await ReadClassResults(selectedCourse, selectedYear, chosenExams, papers);
        cohort = students.Where(entry => groups.Length == 0 || groups.Contains(entry.Student.Section)).ToArray();
        selectedExams = chosenExams;
        scope = $"{selectedCourse} · {selectedYear} · {(groups.Length == 0 ? "All sections" : string.Join(", ", groups))}\n" +
            $"Exams: {string.Join(", ", chosenExams)} · Subjects: {(papers.Length == 0 ? "All subjects" : string.Join(", ", papers))}";
        if (cohort.Length == 0) { status.Text = "No students in the selected sections."; return; }
        BuildResults();
        status.Text = $"{cohort.Length} students · {selectedExams.Length} examinations · {selectedExams.Last()} latest";
    });

    private static string[] Choices(CheckedListBox control) => control.CheckedItems.Cast<string>().ToArray();

    private void ModeChanged(object? sender, EventArgs e)
    {
        if (!busy && reports.Count > 0) DrawTrend();
    }

    private void ExamChecksChanged(object? sender, ItemCheckEventArgs e)
    {
        if (!busy) BeginInvoke(new Action(UpdateActions));
    }

    private void ExamSelectionChanged(object? sender, EventArgs e) => UpdateActions();
    private void EarlierExamClick(object? sender, EventArgs e) => MoveExam(-1);
    private void LaterExamClick(object? sender, EventArgs e) => MoveExam(1);

    private void MoveExam(int direction)
    {
        int index = exams.SelectedIndex;
        int target = index + direction;
        if (busy || index < 0 || target < 0 || target >= exams.Items.Count) return;
        object exam = exams.Items[index];
        CheckState check = exams.GetItemCheckState(index);
        exams.BeginUpdate();
        try
        {
            exams.Items.RemoveAt(index);
            exams.Items.Insert(target, exam);
            exams.SetItemCheckState(target, check);
            exams.SelectedIndex = target;
        }
        finally { exams.EndUpdate(); }
        ClearAnalysis();
        status.Text = "Examination order changed. Select Analyze to refresh.";
        UpdateActions();
    }

    private void AllExamsClick(object? sender, EventArgs e) => SetExams(true);
    private void ClearExamsClick(object? sender, EventArgs e) => SetExams(false);

    private void SetExams(bool value)
    {
        for (int i = 0; i < exams.Items.Count; i++) exams.SetItemChecked(i, value);
        UpdateActions();
    }

    private void BuildResults()
    {
        string latest = selectedExams.Last();
        var stats = Stats(cohort.Select(item => item.Latest!));
        overviewStatus.Text = $"{latest}   ·   {stats.Students} students   ·   {stats.Complete} complete   ·   {WithPercent(stats.Average)} average   ·   {WithPercent(stats.PassRate)} passing";
        var summary = Create(["Metric", "Value"],
            ["Unique students", stats.Students.ToString()], ["Complete", stats.Complete.ToString()],
            ["Average", WithPercent(stats.Average)], ["Pass rate", WithPercent(stats.PassRate)],
            ["Highest", WithPercent(stats.High)], ["Lowest", WithPercent(stats.Low)], ["Passed", stats.Pass.ToString()], ["Failed", stats.Fail.ToString()]);
        reports[ReportNames[0]] = summary;
        var comparison = Create(["Section", "Students", "Complete", "Average", "Pass Rate", "Highest", "Lowest"],
            cohort.GroupBy(item => item.Student.Section).Select(group => StatsRow(group.Key, group.Select(item => item.Latest!))).ToArray());
        reports[ReportNames[1]] = comparison;
        var paperRows = cohort.SelectMany(item => item.Exams.SelectMany(exam => exam.Scores.Select(score => (exam.Exam, Score: score))))
            .GroupBy(item => item.Score.Paper.Name.Trim(), StringComparer.OrdinalIgnoreCase);
        reports[ReportNames[2]] = Create(["Subject", "Average %", "Recorded", "Pass", "Fail", "Absent"],
            paperRows.Select(group =>
            {
                var marks = group.Select(item => item.Score.Mark == "AB" ? 0M : item.Score.Percentage).ToArray();
                return new[] { group.Key, WithPercent(marks.Average()), marks.Count(mark => mark.HasValue).ToString(),
                    group.Count(item => item.Score.Status == "Pass").ToString(), group.Count(item => item.Score.Status == "Fail").ToString(),
                    group.Count(item => item.Score.Status == "Absent").ToString() };
            }).OrderBy(row => row[0]).ToArray());
        reports[ReportNames[3]] = Create(["Examination", "Students", "Complete", "Average", "Pass Rate", "Highest", "Lowest"],
            selectedExams.Select(name => StatsRow(name, cohort.SelectMany(item => item.Exams.Where(exam => exam.Exam == name)))).ToArray());
        reports[ReportNames[4]] = Create(["ID", "Student", "Section", "Admission", "Percentage", "Grade", "Outcome", "Class Rank", "Section Rank", "Movement"],
            cohort.OrderBy(item => item.Latest?.ClassRank ?? int.MaxValue).ThenBy(item => item.Student.Name).Select(StudentRow).ToArray());
        reports[ReportNames[5]] = Create(reports[ReportNames[4]].Headers,
            cohort.Where(item => item.Latest?.Status == "Fail").OrderBy(item => item.Latest!.Percentage).Select(StudentRow).ToArray());
        reports[ReportNames[6]] = Create(["ID", "Student", "Section", "Examination", "Subject", "Mark", "Max", "Grade", "Outcome"],
            cohort.SelectMany(item => item.Exams.SelectMany(exam => exam.Scores.Select(score =>
                new[] { item.Student.Id, item.Student.Name, item.Student.Section, exam.Exam, score.Paper.Name,
                    score.Mark, $"{score.Paper.Maximum:0.##}", score.Grade, score.Status }))).ToArray());
        Bind(overviewGrid, summary);
        Bind(sectionsGrid, comparison);
        Bind(subjectsGrid, reports[ReportNames[2]]);
        Bind(examsGrid, reports[ReportNames[3]]);
        RenderStudents();
        var insightRows = new[] { ("High Achievers", 85M, 1000M), ("Above Average", 70M, 85M), ("Needs Attention", 55M, 70M), ("Critical", 0M, 55M) }
            .Select(range => new[] { range.Item1, cohort.Count(item => item.Latest is { Complete: true } e &&
                e.Percentage >= range.Item2 && e.Percentage < range.Item3).ToString() }).ToArray();
        Bind(insightsGrid, Create(["Performance Cluster", "Latest Exam Students"], insightRows));
        DrawTrend();
    }

    private void SearchChanged(object? sender, EventArgs e) => RenderStudents();

    private void RenderStudents()
    {
        if (!reports.TryGetValue(ReportNames[4], out var table)) return;
        string query = search.Text.Trim();
        Bind(studentsGrid, Create(table.Headers, table.Rows.Where(row => string.Join(" ", row.Take(4))
            .IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0).ToArray()));
    }

    private void DrawTrend()
    {
        trend.Series.Clear();
        if (cohort.Length == 0) return;
        string mode = Selected(metric);
        var colors = new[] { Color.RoyalBlue, Color.SeaGreen, Color.IndianRed, Color.DarkViolet, Color.Goldenrod };
        int color = 0;
        Add("Selected cohort", cohort);
        foreach (var group in cohort.GroupBy(item => item.Student.Section)) Add(group.Key, group);
        trend.ChartAreas[0].AxisY.Maximum = mode == "Marks" ? double.NaN : 100D;
        trend.ChartAreas[0].AxisY.Title = mode;

        void Add(string name, IEnumerable<StudentResults> values)
        {
            var series = new Series(name.Length == 0 ? "Unassigned" : name)
            {
                ChartType = SeriesChartType.Line, MarkerStyle = MarkerStyle.Circle, BorderWidth = 2,
                Color = colors[color++ % colors.Length]
            };
            foreach (string exam in selectedExams)
            {
                var stats = Stats(values.SelectMany(item => item.Exams.Where(entry => entry.Exam == exam)));
                decimal? value = mode switch { "Marks" => stats.MeanMarks, "Pass percentage" => stats.PassRate, _ => stats.Average };
                int index = series.Points.AddXY(exam, (double)(value ?? 0));
                series.Points[index].IsEmpty = !value.HasValue;
            }
            trend.Series.Add(series);
        }
    }

    private static string[] StudentRow(StudentResults item)
    {
        var latest = item.Latest!;
        return [item.Student.Id, item.Student.Name, item.Student.Section, item.Student.Admission,
            WithPercent(latest.Complete ? latest.Percentage : null), latest.Grade, latest.Status, latest.ClassRank?.ToString() ?? "—",
            latest.SectionRank?.ToString() ?? "—", item.Change.HasValue ? $"{item.Change:+0.0;-0.0;0.0} pp" : "—"];
    }

    private static string[] StatsRow(string name, IEnumerable<Result> entries)
    {
        var stats = Stats(entries);
        return [name, stats.Students.ToString(), stats.Complete.ToString(), WithPercent(stats.Average),
            WithPercent(stats.PassRate), WithPercent(stats.High), WithPercent(stats.Low)];
    }

    private static ExamStats Stats(IEnumerable<Result> entries)
    {
        var rows = entries.ToArray();
        var valid = rows.Where(row => row.Complete).ToArray();
        var percentages = valid.Select(row => row.Percentage).ToArray();
        return new ExamStats(rows.Length, valid.Length, valid.Count(row => row.Status == "Pass"), valid.Count(row => row.Status == "Fail"),
            percentages.Average(), percentages.Max(), percentages.Min(), valid.Select(row => (decimal?)row.Total).Average());
    }

    private static string WithPercent(decimal? value) => value.HasValue ? $"{value:0.0}%" : "—";
    private static ReportTable Create(string[] headers, params string[][] rows) => new(headers, rows);

    private static void Bind(RadGridView grid, ReportTable report)
    {
        var table = new DataTable();
        foreach (var header in report.Headers) table.Columns.Add(header, typeof(string));
        foreach (var row in report.Rows) table.Rows.Add(row.Cast<object>().ToArray());
        grid.DataSource = table;
    }

    private void ClearAnalysis()
    {
        cohort = [];
        selectedExams = [];
        reports.Clear();
        overviewStatus.Text = "Analyze a class to view results.";
        foreach (var grid in new[] { overviewGrid, examsGrid, sectionsGrid, subjectsGrid, studentsGrid, insightsGrid }) grid.DataSource = null;
        trend.Series.Clear();
    }

    private void UpdateActions()
    {
        analyze.Enabled = !busy && exams.CheckedItems.Count > 0;
        earlierExam.Enabled = !busy && exams.SelectedIndex > 0;
        laterExam.Enabled = !busy && exams.SelectedIndex >= 0 && exams.SelectedIndex + 1 < exams.Items.Count;
        csv.Enabled = excel.Enabled = pdf.Enabled = print.Enabled = !busy && reports.Count > 0;
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        filters.Enabled = false;
        status.Text = "Loading…";
        UpdateActions();
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is InvalidOperationException) { status.Text = error.Message; }
        finally
        {
            busy = false;
            filters.Enabled = true;
            UpdateActions();
        }
    }
}
