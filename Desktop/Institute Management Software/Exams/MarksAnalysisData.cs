using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class MarksAnalysisData
{
    internal sealed record Student(string Id, string Name, string Admission, string Section);
    internal sealed record Paper(int Index, string Name, decimal Maximum, decimal Pass);
    internal sealed record Score(Paper Paper, object? Mark, decimal? Percentage, string Grade, string Status);
    internal sealed record Result(Student Student, string Exam, decimal Total, decimal Maximum,
        decimal Percentage, string Grade, string Status, Score[] Scores)
    {
        internal int? Rank { get; set; }
        internal bool Complete => Maximum > 0 && Status is "Pass" or "Fail";
    }

    internal static Task<string[]> OrderExamsAsync(string course, string year, string[] exams) =>
        LocalQuery.RunAsync(async db =>
        {
            // The web picker reorders the shared alphabetical lookup by registration ID.
            var order = await LocalQuery.ReadAsync(db,
                "SELECT Exam FROM exams_pd_exams_list WHERE Course=@course AND AcademicYear=@year ORDER BY ID",
                ("course", course), ("year", year)).ConfigureAwait(false);
            return order.Rows.Cast<DataRow>().Select(row => Value(row, "Exam"))
                .Intersect(exams).Concat(exams).Distinct().ToArray();
        });

    internal static Task<Student[]> LoadRosterAsync(string course, string? section) => LocalQuery.RunAsync(async db =>
    {
        bool hasActiveFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
        string active = hasActiveFlag ? "AND COALESCE(Deactive,0)=0" : "";
        string sectionFilter = section == null ? "" : "AND Section=@section";
        var students = await LocalQuery.ReadAsync(db, $"""
            SELECT Stud_ID,Stud_Name,AdmnNo,Section FROM studfulldetails
            WHERE Course=@course {sectionFilter} {active} ORDER BY Stud_Name,Stud_ID
            """, ("course", course), ("section", (object?)section ?? DBNull.Value)).ConfigureAwait(false);
        return students.Rows.Cast<DataRow>().Select(row =>
        {
            string id = Value(row, "Stud_ID");
            string admission = Value(row, "AdmnNo");
            return new Student(id, Value(row, "Stud_Name"), admission.Length == 0 ? id : admission, Value(row, "Section"));
        }).ToArray();
    });

    internal static Task<Result[]> LoadResultsAsync(string course, string? section, string year,
        string[] exams, Student[] roster) => LocalQuery.RunAsync(async db =>
    {
        var scope = new (string Name, object Value)[] { ("course", course), ("section", (object?)section ?? DBNull.Value), ("year", year) };
        const string examScope = "Course=@course AND AcademicYear=@year AND Exam=@exam";
        string sectionFilter = section == null ? "" : "AND Section=@section";
        var counts = await LocalQuery.ReadAsync(db,
            "SELECT Total_Papers FROM exams_pd_total_papers WHERE Course=@course AND AcademicYear=@year LIMIT 1", scope).ConfigureAwait(false);
        int count = (int)Number(Value(counts.Rows.Cast<DataRow>().FirstOrDefault(), "Total_Papers"));
        count = count == 0 ? 12 : Math.Max(1, Math.Min(count, 12));
        bool hasState = await LocalQuery.HasColumnAsync(db, "marks_entry_state", "values_json").ConfigureAwait(false);
        string stateColumn = hasState ? "(SELECT s.values_json FROM marks_entry_state s WHERE s.marks_id=m.ID)" : "NULL";
        var serializer = new JavaScriptSerializer();
        var results = new List<Result>();
        foreach (string exam in exams)
        {
            var args = scope.Concat(new[] { ("exam", (object)exam) }).ToArray();
            var definitions = await LocalQuery.ReadAsync(db,
                $"SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE {examScope} LIMIT 1", args).ConfigureAwait(false);
            var definition = definitions.Rows.Cast<DataRow>().FirstOrDefault();
            var papers = Enumerable.Range(1, count).Select(index =>
            {
                string name = Value(definition, $"Paper{index}").Trim();
                return new Paper(index, name.Length == 0 ? $"Paper {index}" : name,
                    Number(Value(definition, $"MaxMark{index}")), Number(Value(definition, $"PassMark{index}")));
            }).Where(paper => paper.Maximum > 0).ToArray();
            var marks = await LocalQuery.ReadAsync(db,
                $"SELECT m.*, {stateColumn} AS AnalysisState FROM exams_marks m WHERE {examScope} {sectionFilter} ORDER BY ID DESC", args).ConfigureAwait(false);
            var absent = await LocalQuery.ReadAsync(db,
                $"SELECT * FROM exams_absents WHERE {examScope} {sectionFilter} ORDER BY ID", args).ConfigureAwait(false);
            var bands = await ReadGradesAsync(db, examScope, args).ConfigureAwait(false);
            var byStudent = marks.Rows.Cast<DataRow>().ToLookup(row => Value(row, "Stud_ID"));
            var flags = absent.Rows.Cast<DataRow>().ToLookup(row =>
                (Value(row, "Stud_ID"), Value(row, "Section")));
            string Grade(decimal percentage) => Value(bands.Rows.Cast<DataRow>().FirstOrDefault(rule =>
                percentage >= Number(Value(rule, "Min")) && percentage <= Number(Value(rule, "Max"))), "Grade");
            var rows = roster.Select(student =>
            {
                var record = byStudent[student.Id].FirstOrDefault();
                // The web browser hydrates absence flags against the section recorded on each marks row.
                var absence = record == null ? null : flags[(student.Id, Value(record, "Section"))].LastOrDefault();
                string json = Value(record, "AnalysisState");
                Dictionary<string, object>? state = null;
                if (json.Length > 0)
                {
                    try { state = serializer.Deserialize<Dictionary<string, object>>(json); }
                    catch (ArgumentException) { }
                }
                var scores = papers.Select(paper => ReadScore(paper, record, absence, state, Grade)).ToArray();
                decimal maximum = scores.Where(score => score.Status != "Exempt").Sum(score => score.Paper.Maximum);
                decimal total = scores.Sum(score => score.Mark is decimal value ? value : 0);
                decimal percentage = maximum == 0 ? 0 : Math.Round(total * 100 / maximum, 1, MidpointRounding.AwayFromZero);
                string status = record == null ? "Not Entered" :
                    scores.Length == 0 || scores.Any(score => score.Mark == null) ? "Incomplete" :
                    maximum == 0 ? "Exempt" :
                    scores.Any(score => score.Status == "Absent" || score.Mark is decimal scoreValue && scoreValue < score.Paper.Pass) ? "Fail" : "Pass";
                return new Result(student, exam, Math.Round(total, 2, MidpointRounding.AwayFromZero), maximum,
                    percentage, status is "Pass" or "Fail" ? Grade(percentage) : "", status, scores);
            }).ToArray();
            int rank = 1;
            foreach (var tied in rows.Where(row => row.Complete).OrderByDescending(row => row.Total).GroupBy(row => row.Total))
            {
                foreach (var row in tied) row.Rank = rank;
                rank += tied.Count();
            }
            results.AddRange(rows);
        }
        return results.ToArray();
    });

    private static async Task<DataTable> ReadGradesAsync(MySqlConnection db, string scope,
        (string Name, object Value)[] args)
    {
        try
        {
            return await LocalQuery.ReadAsync(db,
                $"SELECT Grade, `Min`, `Max` FROM exams_grades WHERE {scope} ORDER BY `Max` DESC,`Min` DESC,Grade", args).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { return new DataTable(); }
    }

    private static Score ReadScore(Paper paper, DataRow? marks, DataRow? absence,
        Dictionary<string, object>? state, Func<decimal, string> grade)
    {
        string field = $"Paper-{paper.Index}";
        if (marks == null) return new Score(paper, null, null, "", "Not Entered");
        if (state != null && state.TryGetValue($"mark{paper.Index}", out var explicitValue))
        {
            if (explicitValue == null) return new Score(paper, null, null, "", "Not Entered");
            if (Equals(explicitValue, "EX")) return new Score(paper, "EX", null, "", "Exempt");
        }
        string raw = Value(marks, field);
        string absenceFlag = Value(absence, field);
        if (Number(absenceFlag) == 1 || bool.TryParse(absenceFlag, out bool absent) && absent || raw == "AB")
            return new Score(paper, "AB", 0, "", "Absent");
        if (raw == "EX") return new Score(paper, "EX", null, "", "Exempt");
        if (raw.Length == 0) return new Score(paper, null, null, "", "Not Entered");
        decimal mark = Number(raw);
        decimal percentage = mark * 100 / paper.Maximum;
        return new Score(paper, mark, percentage, grade(Math.Round(percentage, 1)),
            paper.Pass > 0 && mark < paper.Pass ? "Fail" : "Pass");
    }

    private static string Value(DataRow? row, string field) =>
        row != null && row.Table.Columns.Contains(field)
            ? Convert.ToString(row[field], CultureInfo.InvariantCulture) ?? "" : "";

    private static decimal Number(string text) =>
        decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) ? value : 0;
}
