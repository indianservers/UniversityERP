using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class CollegeStudentResults
{
    private sealed record TermResult(long Subject, bool Passed, bool Absent, decimal? Percent, string Grade,
        decimal Points, decimal Credits, decimal Earned);
    private DataTable? termSubjects;
    private Dictionary<long, Dictionary<long, TermResult>> termResults = new();

    private async Task LoadStatement()
    {
        try
        {
            termSubjects = await LocalQuery.RunAsync(db => LocalQuery.ReadAsync(db, """
                SELECT e.id,e.curriculum_id,e.academic_year,e.semester,c.term_type,c.programme,c.batch,c.regulation,
                       p.minimum_credits,p.max_backlogs,s.id AS subject_id,s.code,s.title
                FROM college_enrolments e JOIN college_curricula c ON c.id=e.curriculum_id
                LEFT JOIN college_progression_policies p ON p.curriculum_id=e.curriculum_id
                LEFT JOIN college_registrations r ON r.enrolment_id=e.id
                LEFT JOIN college_subjects s ON s.id=r.subject_id
                WHERE BINARY e.student_id=BINARY @student
                ORDER BY e.academic_year,e.semester,e.id,s.code
                """, ("student", studentId)));
            foreach (var group in termSubjects.Rows.Cast<DataRow>().GroupBy(row => Convert.ToInt64(row["id"])))
            {
                var row = group.First();
                string period = LocalQuery.Text(row, "term_type") == "annual" ? "Year" : "Semester";
                terms.Items.Add(new RadListDataItem(
                    $"{row["academic_year"]} · {period} {row["semester"]} · {row["programme"]} · {row["regulation"]}")
                    { Value = group.Key });
            }
            var published = history!.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "status") == "published")
                .OrderByDescending(row => LocalQuery.Amount(row, "revision"))
                .ThenByDescending(row => LocalQuery.Amount(row, "attempt_id"))
                .GroupBy(row => Convert.ToInt64(row["attempt_id"]))
                .Select(group => group.First()).ToArray();
            termResults = published.GroupBy(row => Convert.ToInt64(row["enrolment_id"]))
                .ToDictionary(group => group.Key, group => Best(group.Select(ReadTermResult).OfType<TermResult>()));
            var cumulative = Best(termResults.Values.SelectMany(group => group.Values)).Values;
            cumulativeSummary.Text = $"CGPA {Gpa(cumulative)} · {cumulative.Sum(result => result.Earned):0.##} earned credits · " +
                $"{cumulative.Sum(result => result.Credits):0.##} graded credits";
            terms.SelectedItem = terms.Items.LastOrDefault();
            if (terms.Items.Count == 0) termSummary.Text = "No term enrolments for this student.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            termSummary.Text = error.Message;
        }
    }

    private void TermChanged(object? sender, EventArgs e)
    {
        if (termSubjects == null || terms.SelectedValue is not long id) return;
        var rows = termSubjects.Rows.Cast<DataRow>().Where(row => Convert.ToInt64(row["id"]) == id).ToArray();
        var configuration = rows[0];
        if (!termResults.TryGetValue(id, out var best)) best = new Dictionary<long, TermResult>();
        var table = new DataTable();
        foreach (string column in new[] { "Code", "Subject", "Marks %", "Grade", "Credits earned", "Standing" })
            table.Columns.Add(column);
        int backlogs = 0, pending = 0;
        foreach (var row in rows.Where(row => !row.IsNull("subject_id")))
        {
            best.TryGetValue(Convert.ToInt64(row["subject_id"]), out var result);
            string standing = result == null ? "Pending" : result.Passed ? "Passed" : result.Absent ? "Absent" : "Backlog";
            if (result == null) pending++;
            else if (!result.Passed) backlogs++;
            table.Rows.Add(row["code"], row["title"], result?.Percent, result?.Grade, result?.Earned, standing);
        }
        decimal earned = best.Values.Sum(result => result.Earned);
        string progression = table.Rows.Count == 0 || pending != 0 || configuration.IsNull("minimum_credits") ? "Pending" :
            earned >= LocalQuery.Amount(configuration, "minimum_credits") &&
            backlogs <= LocalQuery.Amount(configuration, "max_backlogs") ? "Eligible" : "Not eligible";
        termSummary.Text = $"Term GPA {Gpa(best.Values)} · {earned:0.##} earned credits · {backlogs} backlogs · Progression {progression}";
        statement.DataSource = table;
    }

    private static TermResult? ReadTermResult(DataRow row)
    {
        var data = ParseResult(row);
        if (data == null) return null;
        string Field(string key) => data.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";
        decimal? Number(string key) =>
            decimal.TryParse(Field(key), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal value) ? value : null;
        return new TermResult(Convert.ToInt64(row["subject_id"]), bool.TryParse(Field("passed"), out bool passed) && passed,
            Field("result_status") == "absent", Number("percent"), Field("grade"), Number("points") ?? 0,
            Number("subject_credits") ?? 0, Number("earned_credits") ?? 0);
    }

    private static Dictionary<long, TermResult> Best(IEnumerable<TermResult> results) =>
        results.GroupBy(result => result.Subject).ToDictionary(group => group.Key, group => group
            .OrderByDescending(result => result.Passed).ThenByDescending(result => !result.Absent)
            .ThenByDescending(result => result.Points).ThenByDescending(result => result.Percent ?? 0).First());

    private static string Gpa(IEnumerable<TermResult> results)
    {
        decimal credits = results.Sum(result => result.Credits);
        return credits == 0 ? "Pending" :
            Math.Round(results.Sum(result => result.Credits * result.Points) / credits, 2, MidpointRounding.AwayFromZero).ToString("0.00");
    }
}
