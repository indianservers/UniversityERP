using System.Data;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance
{
    private sealed record SubjectEvidence(string Name, MarksAnalysisData.Score?[] Papers, decimal[] Values)
    {
        internal decimal Latest => Values.Last();
        internal decimal Mean => Values.Average();
        internal decimal? Change => Values.Length < 2 ? null : Values.Last() - Values[0];
        internal double Volatility => Deviation(Values);
    }

    private Assessment[] subjectAssessments = [];
    private SubjectEvidence[] subjects = [];

    private void ShowSubjects(Assessment[] assessments)
    {
        subjectAssessments = assessments;
        subjects = assessments.SelectMany(exam => exam.Papers).Select(paper => paper.Paper.Name).Distinct()
            .Select(name =>
            {
                var papers = assessments.Select(exam => exam.Papers.FirstOrDefault(paper => paper.Paper.Name == name)).ToArray();
                var values = papers.OfType<MarksAnalysisData.Score>()
                    .Select(paper => (decimal)paper.Mark! * 100 / paper.Paper.Maximum).ToArray();
                return new SubjectEvidence(name, papers, values);
            }).ToArray();
        string prior = Selected(subjectChoice);
        SetOptions(subjectChoice, subjects.Select(item => item.Name), selected: prior);
        if (subjectChoice.SelectedIndex < 0 && subjectChoice.Items.Count != 0) subjectChoice.SelectedIndex = 0;
        SubjectChanged(this, EventArgs.Empty);
        ThresholdChanged(this, EventArgs.Empty);
        SetOptions(scenarioSubject, assessments.Last().Papers.Select(paper => paper.Paper.Name));
        ScenarioChanged(this, EventArgs.Empty);
        exportCsv.Enabled = subjects.Length != 0;
        printReport.Enabled = subjects.Length != 0;
    }

    private void ClearSubjects()
    {
        subjects = [];
        subjectAssessments = [];
        subjectMarks.DataSource = null;
        subjectChart.Series.Clear();
        subjectChart.ChartAreas.Clear();
        learningGaps.DataSource = null;
        subjectSummary.Text = "";
        exportCsv.Enabled = false;
        printReport.Enabled = false;
        SetOptions(subjectChoice, []);
        SetOptions(scenarioSubject, []);
        scenarioResult.Text = "";
    }

    private void SubjectChanged(object? sender, EventArgs e)
    {
        var evidence = subjects.FirstOrDefault(item => item.Name == Selected(subjectChoice));
        if (evidence == null) return;
        subjectSummary.Text = $"Latest {evidence.Latest:0.0}% · Mean {evidence.Mean:0.0}% · " +
            $"High {evidence.Values.Max():0.0}% · Low {evidence.Values.Min():0.0}% · " +
            $"Change {ChangeText(evidence.Change)} · Volatility {evidence.Volatility:0.0} pp";
        var table = new DataTable();
        foreach (string column in new[] { "Exam", "Obtained / maximum", "Grade" }) table.Columns.Add(column);
        for (int index = 0; index < subjectAssessments.Length; index++)
        {
            var score = evidence.Papers[index];
            table.Rows.Add(subjectAssessments[index].Exam,
                score == null ? "No eligible result" : $"{score.Mark} / {score.Paper.Maximum:0.##}", score?.Grade);
        }
        subjectMarks.DataSource = table;
        subjectChart.Series.Clear();
        subjectChart.ChartAreas.Clear();
        var trajectory = subjectAssessments.Select((exam, index) => exam with
        {
            Score = evidence.Papers[index] is MarksAnalysisData.Score score
                ? (decimal)score.Mark! * 100 / score.Paper.Maximum : null
        }).ToArray();
        BuildTrendChart(subjectChart, trajectory);
        subjectChart.Series[0].Name = evidence.Name;
        RefreshSubjectBenchmark();
    }

    private void ThresholdChanged(object? sender, EventArgs e)
    {
        if (subjects.Length == 0) return;
        decimal threshold = reviewThreshold.Value;
        var table = new DataTable();
        foreach (string column in new[] { "Subject", "Latest available", "Mean", "Change", "Volatility", "Priority", "Suggested action" })
            table.Columns.Add(column);
        foreach (var evidence in subjects)
        {
            string priority = evidence.Latest < threshold - 20 ? "Critical" : evidence.Change <= -10 ? "High" :
                evidence.Mean < threshold ? "Medium" : "Low";
            table.Rows.Add(evidence.Name, $"{evidence.Latest:0.0}%", $"{evidence.Mean:0.0}%",
                ChangeText(evidence.Change), $"{evidence.Volatility:0.0} pp", priority,
                priority == "Low" ? "Maintain regular practice" : "Review marks with teacher and assign focused revision");
        }
        learningGaps.DataSource = table;
    }

    private static string ChangeText(decimal? value) => value.HasValue ? $"{value.Value:+0.0;-0.0;0.0} pp" : "—";

    private void ScenarioChanged(object? sender, EventArgs e)
    {
        var exam = subjectAssessments.LastOrDefault();
        var paper = exam?.Papers.FirstOrDefault(item => item.Paper.Name == Selected(scenarioSubject));
        if (exam == null || paper == null)
        {
            scenarioResult.Text = subjectAssessments.Length == 0 ? "" : "No eligible paper in the last selected assessment.";
            return;
        }
        decimal marks = exam.Papers.Sum(item => (decimal)item.Mark!) - (decimal)paper.Mark! +
                        paper.Paper.Maximum * scenarioTarget.Value / 100;
        decimal possible = exam.Papers.Sum(item => item.Paper.Maximum);
        scenarioResult.Text = $"{exam.Exam} · Hypothetical overall result: {marks * 100 / possible:0.0}%";
    }
}
