using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

public sealed partial class ClassExamMarks
{
    internal sealed record Student(string Id, string Name, string Section, string Admission, string Father, string Mother);
    internal sealed record Paper(string Name, int Index, decimal Maximum, decimal Pass);
    internal sealed record Score(Paper Paper, string Mark, decimal? Percentage, string Grade, string Status)
    {
        public decimal? ClassAverage { get; set; }
        public decimal? SectionAverage { get; set; }
    }
    internal sealed record Result(string Exam, decimal Total, decimal Maximum, decimal? Percentage, string Grade, string Status, Score[] Scores)
    {
        public string Remark { get; init; } = "";
        public int ClassRankTotal { get; set; }
        public int SectionRankTotal { get; set; }
        public decimal? ClassAverageTotal { get; set; }
        public decimal? ClassMaximumTotal { get; set; }
        public decimal? ClassMaximumPercentage { get; set; }
        public int? ClassRank { get; set; }
        public int? SectionRank { get; set; }
        public decimal? ClassAverage { get; set; }
        public decimal? SectionAverage { get; set; }
        public bool Complete => Status is "Pass" or "Fail";
    }
    internal sealed record StudentResults(Student Student, Result[] Exams)
    {
        public Result? Latest => Exams.LastOrDefault();
        public decimal? Change
        {
            get
            {
                var complete = Exams.Where(exam => exam.Complete).Reverse().Take(2).ToArray();
                return complete.Length == 2 ? complete[0].Percentage - complete[1].Percentage : null;
            }
        }
    }

    internal static Task<string[]> ReadExamNames(string course, string year) => LocalQuery.RunAsync(async db =>
        (await LocalQuery.ReadAsync(db, "SELECT Exam FROM exams_pd_exams_list WHERE Course=@course AND AcademicYear=@year ORDER BY ID",
            ("course", course), ("year", year)).ConfigureAwait(false)).Rows.Cast<DataRow>()
        .Select(row => DbText(row, "Exam")).Where(name => name.Length > 0).Distinct().ToArray());

    internal static Task<string[]> ReadSubjectNames(string course, string year) => LocalQuery.RunAsync(async db =>
        (await LocalQuery.ReadAsync(db, """
            SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year ORDER BY ID
            """, ("course", course), ("year", year)).ConfigureAwait(false)).Rows.Cast<DataRow>()
        .SelectMany(row => Enumerable.Range(1, 12).Where(index => Number(DbText(row, $"MaxMark{index}")) > 0)
            .Select(index => PaperName(row, index))).Distinct(StringComparer.OrdinalIgnoreCase).ToArray());

    internal static Task<StudentResults[]> ReadClassResults(string course, string year, string[] exams, string[]? subjects = null) => LocalQuery.RunAsync(async db =>
    {
        var args = new (string Name, object Value)[] { ("course", course), ("year", year) };
        bool activeFlag = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
        string active = activeFlag ? "AND COALESCE(Deactive,0)=0" : "";
        var roster = await LocalQuery.ReadAsync(db, $"""
            SELECT Stud_ID,Stud_Name,Section,AdmnNo,Father_Name,Mother_Name FROM studfulldetails
            WHERE Course=@course {active} ORDER BY Section,Stud_Name,Stud_ID
            """, args).ConfigureAwait(false);
        var students = roster.Rows.Cast<DataRow>().Select(row => new Student(DbText(row, "Stud_ID"), DbText(row, "Stud_Name"),
            DbText(row, "Section"), DbText(row, "AdmnNo"), DbText(row, "Father_Name"), DbText(row, "Mother_Name"))).ToArray();
        if (exams.Length == 0) return students.Select(student => new StudentResults(student, [])).ToArray();

        var definitions = await LocalQuery.ReadAsync(db, """
            SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year ORDER BY ID
            """, args).ConfigureAwait(false);
        var totalPapers = await LocalQuery.ReadAsync(db, """
            SELECT Total_Papers FROM exams_pd_total_papers WHERE Course=@course AND AcademicYear=@year LIMIT 1
            """, args).ConfigureAwait(false);
        int count = (int)Number(DbText(totalPapers.Rows.Cast<DataRow>().FirstOrDefault(), "Total_Papers"));
        count = count > 0 ? Math.Min(count, 12) : 12;
        bool hasRemark = await LocalQuery.HasColumnAsync(db, "exams_grades", "Remark").ConfigureAwait(false);
        string remarkColumn = hasRemark ? "Remark" : "NULL AS Remark";
        var grades = await OptionalRead(db, $"""
            SELECT Exam,Grade,`Min`,`Max`,{remarkColumn} FROM exams_grades WHERE Course=@course AND AcademicYear=@year
            ORDER BY `Max` DESC,`Min` DESC,Grade
            """, args).ConfigureAwait(false);
        bool hasState = await LocalQuery.HasColumnAsync(db, "marks_entry_state", "values_json").ConfigureAwait(false);
        string stateColumn = hasState ? "s.values_json" : "NULL";
        string stateJoin = hasState ? "LEFT JOIN marks_entry_state s ON s.marks_id=m.ID" : "";
        var marks = await LocalQuery.ReadAsync(db, $"""
            SELECT m.*, {stateColumn} AS StateJson FROM exams_marks m {stateJoin}
            WHERE m.Course=@course AND m.AcademicYear=@year ORDER BY m.ID DESC
            """, args).ConfigureAwait(false);
        var absences = await OptionalRead(db, """
            SELECT * FROM exams_absents WHERE Course=@course AND AcademicYear=@year ORDER BY ID DESC
            """, args).ConfigureAwait(false);
        var markLookup = marks.Rows.Cast<DataRow>().ToLookup(row => (DbText(row, "Exam"), DbText(row, "Stud_ID")));
        var absentLookup = absences.Rows.Cast<DataRow>().ToLookup(row =>
            (DbText(row, "Exam"), DbText(row, "Stud_ID"), DbText(row, "Section")));
        var gradeLookup = grades.Rows.Cast<DataRow>().ToLookup(row => DbText(row, "Exam"));
        var definitionLookup = definitions.Rows.Cast<DataRow>().ToLookup(row => DbText(row, "Exam"));
        var results = students.ToDictionary(student => student.Id, _ => new List<Result>());
        var serializer = new JavaScriptSerializer();

        foreach (string exam in exams)
        {
            var definition = definitionLookup[exam].FirstOrDefault();
            var papers = Enumerable.Range(1, count).Select(index =>
            {
                return new Paper(PaperName(definition, index), index,
                    Number(DbText(definition, $"MaxMark{index}")), Number(DbText(definition, $"PassMark{index}")));
            }).Where(paper => paper.Maximum > 0 && (subjects == null || subjects.Length == 0 ||
                subjects.Contains(paper.Name, StringComparer.OrdinalIgnoreCase))).ToArray();
            var bands = gradeLookup[exam].ToArray();
            DataRow? GradeBand(decimal value) => bands.FirstOrDefault(row =>
                value >= Number(DbText(row, "Min")) && value <= Number(DbText(row, "Max")));
            var entries = new List<(Student Student, Result Result)>();
            foreach (var student in students)
            {
                var markRow = markLookup[(exam, student.Id)].FirstOrDefault();
                // Match the section recorded with the marks, even after the student transfers.
                var absence = markRow == null ? null : absentLookup[(exam, student.Id, DbText(markRow, "Section"))].FirstOrDefault();
                var state = markRow == null ? null : ClasswiseExamComparison.ReadMarkState(markRow, serializer);
                var scores = papers.Select(paper =>
                {
                    string mark = markRow == null ? "" : ClasswiseExamComparison.Mark(markRow, state, absence, paper.Index);
                    bool numeric = decimal.TryParse(mark, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal score);
                    decimal? pc = numeric ? score * 100 / paper.Maximum : mark == "AB" ? 0 : null;
                    string status = mark switch { "AB" => "Absent", "EX" => "Exempt", _ => !numeric ? "Not Entered" : score < paper.Pass ? "Fail" : "Pass" };
                    return new Score(paper, mark, pc, numeric ? DbText(GradeBand(Round(pc!.Value)), "Grade") : "", status);
                }).ToArray();
                decimal maximum = scores.Where(score => score.Mark != "EX").Sum(score => score.Paper.Maximum);
                decimal total = scores.Sum(score => Number(score.Mark));
                decimal? percentage = maximum > 0 && markRow != null ? Round(total * 100 / maximum) : null;
                string status = scores.Length == 0 && subjects is { Length: > 0 } ? "Not Applicable" :
                    markRow == null ? "Not Entered" : scores.Length == 0 || scores.Any(score => score.Status == "Not Entered")
                    ? "Incomplete" : maximum == 0 ? "Exempt" : scores.Any(score => score.Status is "Absent" or "Fail") ? "Fail" : "Pass";
                var band = percentage.HasValue && status is "Pass" or "Fail" ? GradeBand(percentage.Value) : null;
                var result = new Result(exam, Math.Round(total, 2, MidpointRounding.AwayFromZero), maximum, percentage,
                    DbText(band, "Grade"), status, scores) { Remark = DbText(band, "Remark") };
                entries.Add((student, result));
                results[student.Id].Add(result);
            }

            var complete = entries.Where(entry => entry.Result.Complete).ToArray();
            decimal? average = complete.Length > 0 ? complete.Average(entry => entry.Result.Percentage!.Value) : null;
            decimal? classAverageTotal = complete.Length == 0 ? null : complete.Average(entry => entry.Result.Total);
            decimal? classMaximumTotal = complete.Length == 0 ? null : complete.Max(entry => entry.Result.Total);
            decimal? classMaximumPercentage = complete.Length == 0 ? null : complete.Max(entry => entry.Result.Percentage);
            foreach (var entry in entries)
            {
                entry.Result.ClassAverage = average;
                entry.Result.ClassRankTotal = complete.Length;
                entry.Result.ClassAverageTotal = classAverageTotal;
                entry.Result.ClassMaximumTotal = classMaximumTotal;
                entry.Result.ClassMaximumPercentage = classMaximumPercentage;
            }
            AssignRanks(complete, (result, rank) => result.ClassRank = rank);
            foreach (var section in complete.GroupBy(entry => entry.Student.Section))
                AssignRanks(section, (result, rank) => result.SectionRank = rank);
            for (int index = 0; index < papers.Length; index++)
            {
                decimal? classPaper = Average(entries.Select(entry => entry.Result.Scores[index].Percentage));
                foreach (var section in entries.GroupBy(entry => entry.Student.Section))
                {
                    decimal? sectionPaper = Average(section.Select(entry => entry.Result.Scores[index].Percentage));
                    foreach (var entry in section)
                    {
                        entry.Result.Scores[index].ClassAverage = classPaper;
                        entry.Result.Scores[index].SectionAverage = sectionPaper;
                    }
                }
            }
            foreach (var section in entries.GroupBy(entry => entry.Student.Section))
            {
                decimal? sectionAverage = Average(section.Where(entry => entry.Result.Complete).Select(entry => entry.Result.Percentage));
                int sectionRankTotal = section.Count(entry => entry.Result.Complete);
                foreach (var entry in section)
                {
                    entry.Result.SectionAverage = sectionAverage;
                    entry.Result.SectionRankTotal = sectionRankTotal;
                }
            }
        }
        return students.Select(student => new StudentResults(student, results[student.Id].ToArray())).ToArray();
    });

    private static void AssignRanks(IEnumerable<(Student Student, Result Result)> entries, Action<Result, int> assign)
    {
        int rank = 1;
        foreach (var bucket in entries.OrderByDescending(entry => entry.Result.Total).GroupBy(entry => entry.Result.Total))
        {
            foreach (var entry in bucket) assign(entry.Result, rank);
            rank += bucket.Count();
        }
    }

    private static async Task<DataTable> OptionalRead(MySqlConnection db, string sql, (string Name, object Value)[] args)
    {
        try { return await LocalQuery.ReadAsync(db, sql, args).ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { return new DataTable(); }
    }

    private static string DbText(DataRow? row, string field) =>
        row != null && row.Table.Columns.Contains(field) ? LocalQuery.Text(row, field).Trim() : "";
    private static string PaperName(DataRow? row, int index)
    {
        string name = DbText(row, $"Paper{index}");
        return name.Length == 0 ? $"Paper {index}" : name;
    }
    private static decimal Number(string value) =>
        decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var number) ? number : 0;
    private static decimal Round(decimal number) => Math.Round(number, 1, MidpointRounding.AwayFromZero);
    private static decimal? Average(IEnumerable<decimal?> numbers) => numbers.Average();
}
