using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class ClasswiseExamComparison
{
    internal sealed record Subject(string Name, decimal Maximum, decimal PassMark, string EnteredMark,
        decimal StudentMark, decimal ClassAverageMark, string Status, string Grade);

    internal sealed record Exam(string Name, decimal Total, decimal Maximum, decimal? Percentage,
        decimal? ClassAverage, string Grade, string Papers, int? Rank, int ClassStrength, decimal Percentile, string Result, Subject[] Subjects);

    internal static async Task<Exam[]> ReadAsync(MySqlConnection db, string id, string course, string section, string year)
    {
        if (year.Length == 0) return [];
        var args = new (string, object)[] { ("@course", course), ("@section", section), ("@year", year) };
        bool hasState = await LocalQuery.HasColumnAsync(db, "marks_entry_state", "values_json").ConfigureAwait(false);
        bool hasAbsence = await LocalQuery.HasColumnAsync(db, "exams_absents", "Stud_ID").ConfigureAwait(false);
        string stateJoin = hasState ? "LEFT JOIN marks_entry_state state ON state.marks_id=m.ID" : "";
        string stateField = hasState ? "state.values_json" : "NULL";
        var marks = await LocalQuery.ReadAsync(db, $"""
            SELECT m.*, {stateField} AS StateJson
            FROM exams_marks m {stateJoin}
            WHERE m.Course=@course AND m.Section=@section AND m.AcademicYear=@year
            ORDER BY m.Exam, m.ID
            """, args).ConfigureAwait(false);
        var definitions = await LocalQuery.ReadAsync(db, """
            SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year ORDER BY ID
            """, args).ConfigureAwait(false);
        var totalRows = await LocalQuery.ReadAsync(db, """
            SELECT Total_Papers FROM exams_pd_total_papers WHERE Course=@course AND AcademicYear=@year LIMIT 1
            """, args).ConfigureAwait(false);
        int number = totalRows.Rows.Count == 0 ? 0 : (int)Numeric(Text(totalRows.Rows[0], "Total_Papers"));
        int count = number > 0 ? Math.Min(number, 12) : 12;
        var paperNumbers = Enumerable.Range(1, count).ToArray();
        DataTable grades;
        try
        {
            grades = await LocalQuery.ReadAsync(db, """
                SELECT Exam,Grade,`Min`,`Max` FROM exams_grades WHERE Course=@course AND AcademicYear=@year
                ORDER BY `Max` DESC,`Min` DESC,Grade
                """, args).ConfigureAwait(false);
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146)
        {
            // Grade bands are optional on older installations.
            grades = new DataTable();
        }
        var gradesByExam = grades.Rows.Cast<DataRow>().ToLookup(row => Text(row, "Exam"));
        var absences = hasAbsence ? await LocalQuery.ReadAsync(db, """
            SELECT * FROM exams_absents WHERE Course=@course AND Section=@section AND AcademicYear=@year ORDER BY ID
            """, args).ConfigureAwait(false) : new DataTable();
        var absentRows = absences.Rows.Cast<DataRow>().ToLookup(row => (Text(row, "Exam"), Text(row, "Stud_ID")));
        var serializer = new JavaScriptSerializer();
        var results = new List<Exam>();
        foreach (var group in marks.Rows.Cast<DataRow>().GroupBy(row => Text(row, "Exam")))
        {
            var student = group.FirstOrDefault(row => Text(row, "Stud_ID") == id);
            if (student == null) continue;
            var definition = definitions.Rows.Cast<DataRow>().FirstOrDefault(row => Text(row, "Exam") == group.Key);
            var peers = group.Select(row =>
            {
                var state = ReadMarkState(row, serializer);
                var absence = absentRows[(group.Key, Text(row, "Stud_ID"))].LastOrDefault();
                return (Row: row, Marks: paperNumbers.Select(paper => Mark(row, state, absence, paper)).ToArray());
            }).ToArray();
            var own = peers.First(peer => peer.Row == student);
            var examGrades = gradesByExam[group.Key];
            decimal total = 0, maximum = 0, averageMarks = 0;
            bool incomplete = false;
            bool hasMarks = false;
            var papers = new List<string>();
            var subjects = new List<Subject>();
            var configuredIndexes = new List<int>();
            for (int paper = 1; paper <= count; paper++)
            {
                string name = Text(definition, $"Paper{paper}");
                decimal max = Numeric(Text(definition, $"MaxMark{paper}"));
                if ((name.Length == 0 || name == "0") && max <= 0) continue;
                int index = paper - 1;
                configuredIndexes.Add(index);
                string entered = own.Marks[index];
                hasMarks |= entered.Length != 0;
                incomplete |= entered.Length == 0;
                var cohort = peers.Select(peer => peer.Marks[index])
                    .Where(value => value.Length != 0 && value != "EX").Select(Numeric).ToArray();
                total += Numeric(entered);
                maximum += max;
                decimal classAverage = cohort.Length == 0 ? 0 : Math.Round(cohort.Average(), 2);
                averageMarks += classAverage;
                string subjectName = name.Length == 0 || name == "0" ? $"Paper {paper}" : name;
                decimal passMark = Numeric(Text(definition, $"PassMark{paper}"));
                decimal studentMark = Numeric(entered);
                string status = entered switch
                {
                    "" => "Incomplete",
                    "AB" => "Absent",
                    "EX" => "Exempt",
                    _ => studentMark >= passMark || passMark <= 0 ? "Pass" : "Fail"
                };
                decimal subjectPercentage = max > 0 ? Math.Round(studentMark * 100 / max, 2) : 0;
                string subjectGrade = status is "Pass" or "Fail" ? FindGrade(examGrades, subjectPercentage) : "";
                subjects.Add(new Subject(subjectName, max, passMark, entered.Length == 0 ? "--" : entered,
                    studentMark, classAverage, status, subjectGrade));
                papers.Add($"{subjectName}: {(entered.Length == 0 ? "—" : entered)}/{max:0.##}");
            }
            if (!hasMarks) continue;
            decimal? percent = maximum > 0 ? Math.Round(total * 100 / maximum, 2) : null;
            decimal? average = maximum > 0 ? Math.Round(averageMarks * 100 / maximum, 2) : null;
            string grade = percent.HasValue ? FindGrade(examGrades, percent.Value) : "";
            decimal studentRankTotal = own.Marks.Sum(Numeric);
            var rankedTotals = peers.Where(peer => configuredIndexes.All(index => peer.Marks[index].Length > 0))
                .Select(peer => Math.Round(peer.Marks.Sum(Numeric), 2))
                .ToArray();
            int? rank = incomplete ? null : 1 + rankedTotals.Count(value => value > Math.Round(studentRankTotal, 2));
            decimal percentile = rankedTotals.Length == 0 ? 0 :
                Math.Round(rankedTotals.Count(value => value < studentRankTotal) * 100m / rankedTotals.Length, 2);
            string result = incomplete ? "Incomplete" :
                subjects.Any(subject => subject.Status is "Fail" or "Absent") ? "Fail" : "Pass";
            results.Add(new Exam(group.Key, total, maximum, percent, average, incomplete ? "Incomplete" : grade,
                string.Join(", ", papers), rank, rankedTotals.Length, percentile, result, subjects.ToArray()));
        }
        return results.ToArray();
    }

    private static string FindGrade(IEnumerable<DataRow> grades, decimal percentage) =>
        Text(grades.FirstOrDefault(row =>
            percentage >= Numeric(Text(row, "Min")) && percentage <= Numeric(Text(row, "Max"))), "Grade");

    internal static Dictionary<string, object>? ReadMarkState(DataRow row, JavaScriptSerializer serializer)
    {
        string json = Text(row, "StateJson");
        if (json.Length == 0) return null;
        try { return serializer.DeserializeObject(json) as Dictionary<string, object>; }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException) { return null; }
    }

    internal static string Mark(DataRow row, Dictionary<string, object>? state, DataRow? absence, int paper)
    {
        if (state?.TryGetValue($"mark{paper}", out var value) == true && (value == null || Equals(value, "EX")))
            return value == null ? "" : "EX";
        string column = $"Paper-{paper}";
        bool isAbsent = absence != null && absence.Table.Columns.Contains(column) &&
            (absence[column] is true || Numeric(Text(absence, column)) == 1);
        return isAbsent ? "AB" : Text(row, column).ToUpperInvariant();
    }

    private static string Text(DataRow? row, string name) =>
        row != null && row.Table.Columns.Contains(name) ? LocalQuery.Text(row, name).Trim() : "";
    private static decimal Numeric(string value) =>
        decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal number) ? number : 0;
}
