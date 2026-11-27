using System.Data;
using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class StudentPerformance
{
    private sealed record Benchmark(int Rank, int Count, decimal Percentile, decimal Mean, decimal TopMean);
    private Dictionary<string, Benchmark> subjectBenchmarks = new(StringComparer.Ordinal);

    private async Task LoadBenchmarks(string activeCourse, string activeSection, string activeYear, string[] selected, string id)
    {
        ClearBenchmarks();
        try
        {
            var classRoster = await MarksAnalysisData.LoadRosterAsync(activeCourse, section: null);
            var classResults = await MarksAnalysisData.LoadResultsAsync(activeCourse, null, activeYear, selected, classRoster);
            var table = new DataTable();
            foreach (string column in new[] { "Exam", "Class rank", "Section rank", "Class percentile", "Class mean", "Top 10% mean" })
                table.Columns.Add(column);
            foreach (string exam in selected)
            {
                var eligible = classResults.Where(row => row.Exam == exam && row.Complete &&
                    row.Scores.Length != 0 && row.Scores.All(score => score.Mark is decimal mark && mark >= 0 &&
                        score.Paper.Maximum > 0 && score.Status is "Pass" or "Fail")).ToArray();
                var target = eligible.FirstOrDefault(row => row.Student.Id == id);
                if (target == null)
                {
                    table.Rows.Add(exam, "Not eligible", "Not eligible", "—", "—", "—");
                    continue;
                }
                decimal targetScore = ExactPercent(target);
                var classRank = CalculateBenchmark(eligible.Select(ExactPercent).ToArray(), targetScore);
                decimal[] sectionScores = eligible.Where(row => row.Student.Section == activeSection).Select(ExactPercent).ToArray();
                string sectionRank = sectionScores.Length == 0 ? "Not eligible" :
                    RankText(CalculateBenchmark(sectionScores, targetScore));
                table.Rows.Add(exam, RankText(classRank), sectionRank, $"{classRank.Percentile:0.0}",
                    $"{classRank.Mean:0.0}%", $"{classRank.TopMean:0.0}%");

                if (exam != selected.Last()) continue;
                foreach (var paper in target.Scores)
                {
                    decimal[] values = eligible.Select(row => row.Scores.Single(item => item.Paper.Index == paper.Paper.Index))
                        .Select(ExactPaperPercent).ToArray();
                    if (!subjectBenchmarks.ContainsKey(paper.Paper.Name))
                        subjectBenchmarks.Add(paper.Paper.Name, CalculateBenchmark(values, ExactPaperPercent(paper)));
                }
            }
            cohortRanks.DataSource = table;
            RefreshSubjectBenchmark();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { cohortNote.Text = error.Message; }
    }

    private void ClearBenchmarks()
    {
        subjectBenchmarks.Clear();
        cohortRanks.DataSource = null;
        cohortNote.Text = "Complete, present results only. Equal scores share a rank.";
        subjectBenchmark.Text = "";
    }

    private void RefreshSubjectBenchmark()
    {
        subjectBenchmark.Text = subjectBenchmarks.TryGetValue(Selected(subjectChoice), out var benchmark) ?
            $"Latest selected exam · Class mean {benchmark.Mean:0.0}% · Rank {RankText(benchmark)} · Top 10% mean {benchmark.TopMean:0.0}%" :
            "No eligible subject cohort for the latest selected exam.";
    }

    private static decimal ExactPercent(MarksAnalysisData.Result result) =>
        result.Scores.Sum(score => (decimal)score.Mark!) * 100 / result.Scores.Sum(score => score.Paper.Maximum);

    private static decimal ExactPaperPercent(MarksAnalysisData.Score score) => (decimal)score.Mark! * 100 / score.Paper.Maximum;

    private static Benchmark CalculateBenchmark(decimal[] values, decimal score)
    {
        const decimal tolerance = 0.0000001m;
        int higher = values.Count(value => value > score + tolerance);
        int lower = values.Count(value => value < score - tolerance);
        int tied = values.Length - higher - lower;
        return new Benchmark(1 + higher, values.Length, (lower + tied / 2m) * 100 / values.Length,
            values.Average(), values.OrderByDescending(value => value).Take((int)Math.Ceiling(values.Length / 10m)).Average());
    }

    private static string RankText(Benchmark benchmark) => $"{benchmark.Rank} / {benchmark.Count}";
}
