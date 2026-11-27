using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class MasteringGradesData
{
    internal sealed record Setup(string Current, string[] Years, string[] Courses);
    internal sealed record Rule(string Course, string Exam, string Grade, decimal Minimum, decimal Maximum, string Remark);

    internal static Task<Setup> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        using var yearQuery = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
        string current = Convert.ToString(await yearQuery.ExecuteScalarAsync().ConfigureAwait(false)) ?? "";
        var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false);
        return new Setup(current, new[] { current }.Concat(Values(years, "AcademicYears")).Where(value => value.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToArray(), await CoursesAsync(db).ConfigureAwait(false));
    });

    internal static Task<string[]> ExamsAsync(string year, string[] courses) => LocalQuery.RunAsync(async db =>
    {
        var args = new List<(string, object)> { ("year", year) };
        string courseParams = Parameters(args, "course", courses);
        var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT DISTINCT Exam FROM exams_pd_exams_list
            WHERE AcademicYear=@year AND Course IN ({courseParams}) ORDER BY Exam
            """, args.ToArray()).ConfigureAwait(false);
        return Values(rows, "Exam");
    });

    internal static Task<Rule[]> RulesAsync(string year, string[] courses, string[] exams) => LocalQuery.RunAsync(async db =>
    {
        var args = new List<(string, object)> { ("year", year) };
        string courseParams = Parameters(args, "course", courses);
        string examParams = Parameters(args, "exam", exams);
        var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT Course,Exam,Grade,`Min`,`Max`,Remark FROM exams_grades
            WHERE AcademicYear=@year AND Course IN ({courseParams}) AND Exam IN ({examParams})
            ORDER BY Course,Exam,`Max` DESC,`Min` DESC,Grade
            """, args.ToArray()).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new Rule(
            LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Exam"), LocalQuery.Text(row, "Grade"),
            LocalQuery.Amount(row, "Min"), LocalQuery.Amount(row, "Max"), LocalQuery.Text(row, "Remark"))).ToArray();
    });

    internal static Task<int> SaveAsync(string year, string[] courses, string[] exams, string grade,
        decimal minimum, decimal maximum, string remark, bool all) => WriteAsync(async (db, tx) =>
    {
        if (all) courses = await CoursesAsync(db, tx).ConfigureAwait(false);
        if (courses.Length == 0) throw new InvalidOperationException("Select one or more classes.");
        var rules = courses.SelectMany(course => exams.Select(exam => new Rule(course, exam, grade, minimum, maximum, remark))).ToArray();
        await UpsertAsync(db, tx, year, rules).ConfigureAwait(false);
        return rules.Length;
    });

    internal static Task<int> CopyAsync(string year, Rule[] source, string target) => WriteAsync(async (db, tx) =>
    {
        var rules = new List<Rule>();
        foreach (var group in source.GroupBy(rule => (rule.Course, rule.Grade)))
        {
            var rule = group.First();
            if (group.Any(other => other.Minimum != rule.Minimum || other.Maximum != rule.Maximum || other.Remark != rule.Remark))
                throw new InvalidOperationException("Select one source exam when its grade ranges differ from another selected exam.");
            rules.Add(rule with { Exam = target });
        }
        await UpsertAsync(db, tx, year, rules).ConfigureAwait(false);
        return rules.Count;
    });

    internal static Task<int> DeleteAsync(string year, Rule rule) => WriteAsync(async (db, tx) =>
    {
        using var delete = LocalQuery.Command(db, """
            DELETE FROM exams_grades WHERE AcademicYear=@year AND Course=@course AND Exam=@exam AND Grade=@grade
            """, ("year", year), ("course", rule.Course), ("exam", rule.Exam), ("grade", rule.Grade));
        delete.Transaction = tx;
        return await delete.ExecuteNonQueryAsync().ConfigureAwait(false);
    });

    private static async Task<string[]> CoursesAsync(MySqlConnection db, MySqlTransaction? tx = null)
    {
        using var command = LocalQuery.Command(db, "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course");
        command.Transaction = tx;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var courses = new List<string>();
        while (await reader.ReadAsync().ConfigureAwait(false))
            if (!reader.IsDBNull(0) && Convert.ToString(reader.GetValue(0)) is { Length: > 0 } course) courses.Add(course);
        return courses.ToArray();
    }

    private static async Task UpsertAsync(MySqlConnection db, MySqlTransaction tx, string year, IEnumerable<Rule> rules)
    {
        using var maximumId = LocalQuery.Command(db, "SELECT COALESCE(MAX(ID),0) FROM exams_grades");
        maximumId.Transaction = tx;
        int nextId = Convert.ToInt32(await maximumId.ExecuteScalarAsync().ConfigureAwait(false));
        foreach (var rule in rules)
        {
            using var find = LocalQuery.Command(db, """
                SELECT ID FROM exams_grades WHERE AcademicYear=@year AND Course=@course AND Exam=@exam AND Grade=@grade
                ORDER BY ID LIMIT 1 FOR UPDATE
                """, ("year", year), ("course", rule.Course), ("exam", rule.Exam), ("grade", rule.Grade));
            find.Transaction = tx;
            object? existing = await find.ExecuteScalarAsync().ConfigureAwait(false);
            string sql = existing != null
                ? "UPDATE exams_grades SET `Min`=@min,`Max`=@max,Remark=@remark WHERE ID=@id"
                : "INSERT INTO exams_grades (ID,AcademicYear,Course,Exam,Grade,`Min`,`Max`,Remark) VALUES (@id,@year,@course,@exam,@grade,@min,@max,@remark)";
            using var save = LocalQuery.Command(db, sql, ("id", existing ?? checked(++nextId)), ("year", year),
                ("course", rule.Course), ("exam", rule.Exam), ("grade", rule.Grade),
                ("min", rule.Minimum), ("max", rule.Maximum), ("remark", rule.Remark));
            save.Transaction = tx;
            await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    private static Task<T> WriteAsync<T>(Func<MySqlConnection, MySqlTransaction, Task<T>> operation) =>
        LocalQuery.RunAsync(async db =>
        {
            const string lockName = "CONCAT('ims-grades-',LEFT(SHA2(DATABASE(),256),50))";
            using var acquire = LocalQuery.Command(db, $"SELECT GET_LOCK({lockName},10)");
            if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
                throw new InvalidOperationException("Grade rules are being changed. Retry in a moment.");
            try
            {
                using var tx = db.BeginTransaction();
                var result = await operation(db, tx).ConfigureAwait(false);
                tx.Commit();
                return result;
            }
            finally
            {
                using var release = LocalQuery.Command(db, $"SELECT RELEASE_LOCK({lockName})");
                await release.ExecuteScalarAsync().ConfigureAwait(false);
            }
        });

    private static string[] Values(DataTable rows, string column) => rows.Rows.Cast<DataRow>()
        .Select(row => LocalQuery.Text(row, column)).Where(value => value.Length > 0).ToArray();

    private static string Parameters(List<(string, object)> args, string prefix, string[] values) =>
        string.Join(",", values.Select((value, index) =>
        {
            string parameter = $"{prefix}{index}";
            args.Add((parameter, value));
            return "@" + parameter;
        }));
}
