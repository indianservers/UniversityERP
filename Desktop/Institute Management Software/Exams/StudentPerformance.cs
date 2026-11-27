using System.Data;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance : RadForm
{
    private bool busy;
    private MarksAnalysisData.Student[] roster = [];
    private string[] examOrder = [];
    private readonly List<string> selectedExams = new();

    public StudentPerformance() => InitializeComponent();

    private async void FormShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var context = await MasteringMarksData.LoadContextAsync();
        var available = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db,
            "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC"));
        SetOptions(year, new[] { context.Year }.Concat(available.Rows.Cast<DataRow>()
            .Select(row => LocalQuery.Text(row, "AcademicYears"))), "Select year", context.Year);
        SetOptions(course, context.Courses, "Select class");
        await LoadClassAsync();
    });

    private async void ScopeChanged(object? sender, EventArgs e) => await RunAsync(LoadClassAsync);
    private async void SectionChanged(object? sender, EventArgs e) => await RunAsync(LoadStudentsAsync);

    private async Task LoadClassAsync()
    {
        SetOptions(section, [], "Select section");
        selectedExams.Clear();
        RefreshSequence();
        examOrder = [];
        if (Selected(course).Length != 0 && Selected(year).Length != 0)
        {
            string activeCourse = Selected(course), activeYear = Selected(year);
            var sections = MasteringMarksData.LoadSectionsAsync(activeCourse);
            var examNames = MasteringMarksData.LoadExamsAsync(activeCourse, activeYear);
            await Task.WhenAll(sections, examNames);
            examOrder = await MarksAnalysisData.OrderExamsAsync(activeCourse, activeYear, examNames.Result);
            SetOptions(section, sections.Result, "Select section");
        }
        BindExams();
        await LoadStudentsAsync();
    }

    private async Task LoadStudentsAsync()
    {
        ClearAnalysis();
        string activeCourse = Selected(course), activeSection = Selected(section);
        student.DataSource = null;
        roster = [];
        if (activeCourse.Length == 0 || activeSection.Length == 0) return;
        roster = await MarksAnalysisData.LoadRosterAsync(activeCourse, activeSection);
        var identity = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
            SELECT Stud_ID,Father_Name FROM studfulldetails WHERE Course=@course AND Section=@section
            """, ("course", activeCourse), ("section", activeSection)));
        var fathers = identity.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "Stud_ID"));
        var table = new DataTable();
        foreach (string column in new[] { "Student ID", "Name", "Father's name", "Admission number" }) table.Columns.Add(column);
        foreach (var person in roster)
        {
            var row = fathers[person.Id].FirstOrDefault();
            table.Rows.Add(person.Id, person.Name, row == null ? "" : LocalQuery.Text(row, "Father_Name"), person.Admission);
        }
        student.DataSource = table;
        student.DisplayMember = "Name";
        student.ValueMember = "Student ID";
        student.EditorControl.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        student.SelectedIndex = -1;
    }

    private void StudentChanged(object? sender, EventArgs e)
    {
        if (!busy) ClearAnalysis();
    }

    private void ClearAnalysis()
    {
        results.DataSource = null;
        ClearTrend();
        ClearSubjects();
        ClearBenchmarks();
        interventionView.ClearPlan();
        summary.Text = "Select a student and exams.";
    }

    private void ExamSearchChanged(object? sender, EventArgs e) => BindExams();

    private void BindExams()
    {
        exams.ItemCheck -= ExamChecked;
        try
        {
            exams.Items.Clear();
            foreach (string exam in examOrder.Where(exam => exam.IndexOf(examSearch.Text.Trim(), StringComparison.CurrentCultureIgnoreCase) >= 0))
                exams.Items.Add(exam, selectedExams.Contains(exam));
        }
        finally { exams.ItemCheck += ExamChecked; }
    }

    private void ExamChecked(object? sender, ItemCheckEventArgs e)
    {
        string exam = (string)exams.Items[e.Index];
        if (e.NewValue == CheckState.Checked)
        {
            if (!selectedExams.Contains(exam)) selectedExams.Add(exam);
        }
        else selectedExams.Remove(exam);
        RefreshSequence(exam);
    }

    private async void AnalyzeClicked(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        string id = Convert.ToString(student.SelectedValue) ?? "";
        if (id.Length == 0 || selectedExams.Count == 0)
        {
            summary.Text = "Select a student and at least one exam.";
            results.DataSource = null;
            ClearTrend();
            ClearSubjects();
            ClearBenchmarks();
            interventionView.ClearPlan();
            return;
        }
        string[] selected = selectedExams.ToArray();
        var cohort = await MarksAnalysisData.LoadResultsAsync(Selected(course), Selected(section), Selected(year), selected, roster);
        var records = cohort.Where(result => result.Student.Id == id).ToArray();
        var table = new DataTable();
        foreach (string header in new[] { "Exam", "Subject", "Marks", "Maximum", "Percentage", "Grade", "Status" })
            table.Columns.Add(header);
        foreach (var result in records)
            foreach (var paper in result.Scores)
                table.Rows.Add(result.Exam, paper.Paper.Name, paper.Mark, paper.Paper.Maximum,
                    paper.Percentage?.ToString("0.##"), paper.Grade, paper.Status);
        results.DataSource = table;
        var assessment = records.Select(result =>
        {
            var valid = result.Scores.Where(score => score.Mark is decimal mark && mark >= 0 && score.Paper.Maximum > 0 &&
                score.Status is "Pass" or "Fail").ToArray();
            decimal maximum = valid.Sum(score => score.Paper.Maximum);
            return new Assessment(result.Exam, maximum == 0 ? null : valid.Sum(score => (decimal)score.Mark!) * 100 / maximum,
                valid.Length != result.Scores.Length,
                string.Join("|", valid.OrderBy(score => score.Paper.Name, StringComparer.Ordinal)
                    .ThenBy(score => score.Paper.Maximum).Select(score => $"{score.Paper.Name}:{score.Paper.Maximum}")), valid);
        }).ToArray();
        decimal[] scores = assessment.Where(exam => exam.Score.HasValue).Select(exam => exam.Score!.Value).ToArray();
        if (scores.Length == 0)
        {
            summary.Text = "No marks data found for the selected student and exams.";
            ClearTrend();
            ClearSubjects();
            ClearBenchmarks();
            interventionView.ClearPlan();
            return;
        }
        decimal average = scores.Average();
        summary.Text = $"{records[0].Student.Name} · {records.Length} exam(s) · Selected average {average:0.0}% · Top performance {scores.Max():0.0}%";
        ShowTrend(assessment, scores, average);
        ShowSubjects(assessment);
        await LoadInterventionsAsync(records[0].Student.Name, assessment);
        await LoadBenchmarks(Selected(course), Selected(section), Selected(year), selected, id);
    });

    private sealed record Assessment(string Exam, decimal? Score, bool Incomplete, string Structure, MarksAnalysisData.Score[] Papers);

    private void ShowTrend(Assessment[] assessments, decimal[] scores, decimal average)
    {
        ClearTrend();
        BuildTrendChart(chart, assessments);
        string change = scores.Length < 2 ? "—" : $"{scores.Last() - scores[0]:+0.0;-0.0;0.0} pp";
        double deviation = Deviation(scores);
        bool comparable = assessments.All(exam => exam.Structure == assessments[0].Structure);
        string projection = "Needs history";
        if (!comparable) projection = "Different subject or marks structure";
        else if (scores.Length >= 3 && scores.Length == assessments.Length && assessments.All(exam => !exam.Incomplete))
        {
            decimal middle = (scores.Length - 1) / 2m;
            decimal slope = scores.Select((score, index) => (index - middle) * (score - average)).Sum() /
                scores.Select((_, index) => (index - middle) * (index - middle)).Sum();
            projection = $"{Math.Min(100, Math.Max(0, average + slope * (scores.Length - middle))):0.0}%";
        }
        trendSummary.Text = $"First to last {change} · Volatility {deviation:0.0} pp · Trend projection {projection}";
        projectionSummary.Text = $"Next-assessment projection: {projection}";
    }

    private static void BuildTrendChart(Chart target, Assessment[] assessments)
    {
        target.ChartAreas.Add(new ChartArea("Assessments")
        {
            AxisX = { Interval = 1, MajorGrid = { Enabled = false } },
            AxisY = { Minimum = 0, Maximum = 100, Interval = 20, Title = "Marks (%)", MajorGrid = { LineColor = Color.LightGray } }
        });
        var series = new Series("Exam score") { ChartType = SeriesChartType.Line, BorderWidth = 3, MarkerSize = 8, MarkerStyle = MarkerStyle.Circle };
        for (int index = 0; index < assessments.Length; index++)
        {
            var exam = assessments[index];
            series.Points.Add(new DataPoint(index + 1, (double)(exam.Score ?? 0))
            {
                AxisLabel = exam.Exam,
                IsEmpty = !exam.Score.HasValue
            });
        }
        target.Series.Add(series);
    }

    private static double Deviation(decimal[] values)
    {
        decimal average = values.Average();
        return Math.Sqrt((double)values.Average(value => (value - average) * (value - average)));
    }

    private void ClearTrend()
    {
        chart.Series.Clear();
        chart.ChartAreas.Clear();
        trendSummary.Text = "";
        projectionSummary.Text = "";
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        selection.Enabled = false;
        try { await action(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { summary.Text = error.Message; }
        finally
        {
            busy = false;
            if (!IsDisposed) selection.Enabled = true;
        }
    }
}
