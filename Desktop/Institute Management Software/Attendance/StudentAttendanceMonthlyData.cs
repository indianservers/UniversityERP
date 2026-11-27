using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentAttendanceMonthlyData
{
    internal sealed record Month(string Column, string Label, int Days, DateTime Start);
    internal sealed record Student(string Id, string Name, string Section, string Admission, string Mobile, decimal[] Present);
    internal sealed record Matrix(string Course, string Section, string Year, int StartMonth, Month[] Months,
        decimal[] Working, Student[] Students);

    internal static Task<Matrix> LoadAsync(string course, string section, string year, int startMonth) =>
        LocalQuery.RunAsync(async db =>
        {
            using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
            var snapshot = await ReadAsync(db, tx, course, section, year, startMonth).ConfigureAwait(false);
            tx.Commit();
            return snapshot.Matrix;
        });

    internal static Task<int> SaveAsync(Matrix baseline, decimal[] working, IReadOnlyDictionary<string, decimal[]> present) =>
        LocalQuery.RunAsync(async db =>
        {
            bool hasAudit = await LocalQuery.HasColumnAsync(db, "attendance_audit_log", "id").ConfigureAwait(false);
            using var tx = db.BeginTransaction(IsolationLevel.Serializable);
            var (matrix, courseRows, studentRows) = await ReadAsync(db, tx, baseline.Course, baseline.Section,
                baseline.Year, baseline.StartMonth).ConfigureAwait(false);
            if (matrix.Students.Length == 0)
                throw new InvalidOperationException("No students found for the selected class.");
            if (!SameMatrix(baseline, matrix))
                throw new InvalidOperationException("Monthly attendance changed after it was loaded. Reload before saving.");
            if (working.Length != matrix.Months.Length || present.Count != matrix.Students.Length)
                throw new InvalidOperationException("Load the full monthly attendance matrix before saving.");

            for (int month = 0; month < matrix.Months.Length; month++)
                Validate(working[month], matrix.Months[month], "Working days");

            foreach (var student in matrix.Students)
            {
                if (!present.TryGetValue(student.Id, out var values) || values.Length != matrix.Months.Length)
                    throw new InvalidOperationException("Load the full monthly attendance matrix before saving.");
                for (int month = 0; month < matrix.Months.Length; month++)
                {
                    Validate(values[month], matrix.Months[month], "Present days", student.Present[month]);
                    if (values[month] > working[month])
                        throw new InvalidOperationException($"{student.Name}: present days for {matrix.Months[month].Label} cannot exceed working days ({working[month]:0.##}).");
                }
            }

            string[] sections = matrix.Students.Select(student => student.Section).Where(section => section.Length > 0).Distinct().ToArray();
            if (sections.Length == 0) sections = [matrix.Section];
            int nextCourseId = await NextIdAsync(db, tx, "attendance_monthlyattendance_course").ConfigureAwait(false);
            foreach (string section in sections)
            {
                int id = FindId(courseRows, section, null);
                await WriteMonthsAsync(db, tx, matrix, section, null, working, id, id == 0 ? nextCourseId++ : id)
                    .ConfigureAwait(false);
            }

            int nextStudentId = await NextIdAsync(db, tx, "attendance_monthlyattendance_student").ConfigureAwait(false);
            foreach (var student in matrix.Students)
            {
                int id = FindId(studentRows, student.Section, student.Id);
                await WriteMonthsAsync(db, tx, matrix, student.Section, student.Id, present[student.Id],
                    id, id == 0 ? nextStudentId++ : id).ConfigureAwait(false);
            }

            if (hasAudit)
            {
                using var audit = Command(db, tx, """
                    INSERT INTO attendance_audit_log
                        (actor, actor_ip, course, section, on_date, is_working_day, hours, absent_students, absent_period_marks)
                    VALUES ('desktop', '', @course, @section, @year, 1, 0, 0, 0)
                    """, ("course", matrix.Course), ("section", matrix.Section.Length == 0 ? "ALL" : matrix.Section),
                    ("year", matrix.Year));
                await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            tx.Commit();
            return matrix.Students.Length;
        });

    private static async Task<(Matrix Matrix, DataTable CourseRows, DataTable StudentRows)> ReadAsync(MySqlConnection db,
        MySqlTransaction tx, string course, string section, string year, int startMonth)
    {
        if (course.Length == 0 || year.Length == 0)
            throw new InvalidOperationException("Select a class and academic year first. Section is optional.");
        Month[] months = GetMonths(year, startMonth);
        const string scope = "Course=@course AND (@section='' OR Section=@section)";
        var scopeArgs = new (string Name, object Value)[] { ("course", course), ("section", section) };
        var monthArgs = scopeArgs.Concat(new[] { ("year", (object)year) }).ToArray();
        var roster = await ReadTableAsync(db, tx, $"""
            SELECT CAST(Stud_ID AS CHAR) AS Stud_ID, Stud_Name, Section, AdmnNo, MobileNumber
            FROM studfulldetails WHERE {scope} ORDER BY Section, Stud_Name, Stud_ID
            """, scopeArgs).ConfigureAwait(false);
        var courseRows = await ReadTableAsync(db, tx, $"""
            SELECT * FROM attendance_monthlyattendance_course
            WHERE {scope} AND AcademicYear=@year ORDER BY id
            """, monthArgs).ConfigureAwait(false);
        var studentRows = await ReadTableAsync(db, tx, """
            SELECT * FROM attendance_monthlyattendance_student
            WHERE Course=@course AND AcademicYear=@year ORDER BY id
            """, monthArgs).ConfigureAwait(false);
        var studentValues = studentRows.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "Stud_ID"));
        var students = roster.Rows.Cast<DataRow>().Select(row =>
        {
            string id = LocalQuery.Text(row, "Stud_ID");
            var old = studentValues[id].LastOrDefault();
            return new Student(id, LocalQuery.Text(row, "Stud_Name"), LocalQuery.Text(row, "Section"),
                LocalQuery.Text(row, "AdmnNo"), LocalQuery.Text(row, "MobileNumber"),
                months.Select(month => Number(old, month.Column)).ToArray());
        }).ToArray();
        var working = months.Select(month => courseRows.Rows.Cast<DataRow>()
            .Select(row => Number(row, month.Column)).DefaultIfEmpty(0).Max()).ToArray();
        return (new Matrix(course, section, year, startMonth, months, working, students), courseRows, studentRows);
    }

    internal static Month[] GetMonths(string year, int firstMonth)
    {
        int startYear = DateTime.Today.Year;
        foreach (string part in year.Replace('/', '-').Split('-'))
        {
            string value = part.Trim();
            if (value.Length == 4 && int.TryParse(value, out int parsed) && parsed is > 0 and < 9999)
            {
                startYear = parsed;
                break;
            }
        }
        var start = new DateTime(startYear, firstMonth, 1);
        return Enumerable.Range(0, 12).Select(offset =>
        {
            var month = start.AddMonths(offset);
            return new Month(month.ToString("MMMM", CultureInfo.InvariantCulture),
                month.ToString("MMM yyyy", CultureInfo.InvariantCulture), DateTime.DaysInMonth(month.Year, month.Month), month);
        }).ToArray();
    }

    private static bool SameMatrix(Matrix left, Matrix right) => left.Working.SequenceEqual(right.Working) &&
        left.Students.Length == right.Students.Length && left.Students.Zip(right.Students,
            (a, b) => a.Id == b.Id && a.Section == b.Section && a.Present.SequenceEqual(b.Present)).All(equal => equal);

    private static decimal Number(DataRow? row, string column) => row == null || row.IsNull(column) ? 0 :
        Math.Round(Math.Max(0, Convert.ToDecimal(row[column], CultureInfo.InvariantCulture)), 2);

    private static void Validate(decimal days, Month month, string field, decimal? saved = null)
    {
        if (days < 0 || days > month.Days)
            throw new InvalidOperationException($"{field} for {month.Label} must be between 0 and {month.Days} days.");
        if (days * 2m % 1m != 0 && days != saved)
            throw new InvalidOperationException($"{field} for {month.Label} must be in half-day steps.");
    }

    private static int FindId(DataTable rows, string section, string? student) =>
        rows.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "Section") == section &&
            (student == null || LocalQuery.Text(row, "Stud_ID") == student))
            .Select(row => Convert.ToInt32(row["id"])).FirstOrDefault();

    private static async Task<int> NextIdAsync(MySqlConnection db, MySqlTransaction tx, string table)
    {
        using var command = Command(db, tx, $"SELECT COALESCE(MAX(id),0)+1 FROM {table}");
        return Convert.ToInt32(await command.ExecuteScalarAsync().ConfigureAwait(false));
    }

    private static async Task WriteMonthsAsync(MySqlConnection db, MySqlTransaction tx, Matrix matrix,
        string section, string? student, decimal[] values, int existingId, int id)
    {
        string table = student == null ? "attendance_monthlyattendance_course" : "attendance_monthlyattendance_student";
        string[] fields = matrix.Months.Select(month => month.Column).ToArray();
        string[] parameters = Enumerable.Range(0, fields.Length).Select(index => $"@month{index}").ToArray();
        string quoted = string.Join(",", fields.Select(field => $"`{field}`"));
        string assignments = string.Join(",", fields.Zip(parameters, (field, parameter) => $"`{field}`={parameter}"));
        string studentColumn = student == null ? "" : ",Stud_ID";
        string studentParameter = student == null ? "" : ",@student";
        string sql = existingId == 0
            ? $"INSERT INTO {table} (id,Course,Section,AcademicYear{studentColumn},{quoted}) VALUES (@id,@course,@section,@year{studentParameter},{string.Join(",", parameters)})"
            : $"UPDATE {table} SET {assignments} WHERE id=@id";
        using var command = Command(db, tx, sql, ("id", id), ("course", matrix.Course), ("section", section),
            ("year", matrix.Year), ("student", student ?? ""));
        for (int index = 0; index < values.Length; index++)
            command.Parameters.AddWithValue(parameters[index], values[index]);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task<DataTable> ReadTableAsync(MySqlConnection db, MySqlTransaction tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = Command(db, tx, sql, values);
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var data = new DataTable();
        data.Load(reader);
        return data;
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] values)
    {
        var command = LocalQuery.Command(db, sql, values);
        command.Transaction = tx;
        return command;
    }
}
