using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class StudentAttendancePeriodData
{
    internal static readonly string[] Periods = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
    private const string CourseTable = "stud_attendance_course";
    private const string AbsenceTable = "stud_attendance_abscents";
    private const string MonthlyCourseTable = "attendance_monthlyattendance_course";
    private const string MonthlyStudentTable = "attendance_monthlyattendance_student";
    private const string Institute = "__INSTITUTE__";

    internal sealed record Scope(string Course, string Section, string Year, DateTime Date);
    internal sealed record Student(string Id, string Name, string Section, string Admission, string Mobile, string Father, int AbsentMask);
    internal sealed record WorkingRecord(int Id, string Course, string Section, string Date, int Hours);
    internal sealed record Day(Scope Scope, WorkingRecord[] Records, int Hours, string[] Subjects, Student[] Students)
    {
        public bool Working => Records.Length > 0;
    }
    internal sealed record Defaults(int Hours, bool MonthlyFirst);
    private sealed record Schema(bool ActiveFlag, bool CourseYear, bool AbsenceYear, bool Subjects, bool Workflows);

    internal static Task<Defaults> LoadDefaultsAsync() => LocalQuery.RunAsync(async db =>
    {
        bool monthlyFirst = false;
        if (await LocalQuery.HasColumnAsync(db, "school_profile", "attendance_mode").ConfigureAwait(false))
            monthlyFirst = Equals(await ScalarAsync(db, null, "SELECT attendance_mode FROM school_profile WHERE id=1").ConfigureAwait(false), "month_wise");
        return new Defaults(await DefaultHoursAsync(db).ConfigureAwait(false), monthlyFirst);
    });

    internal static Task SaveDefaultAsync(int hours) => LocalQuery.RunAsync(async db =>
    {
        HoursInRange(hours);
        if (!await LocalQuery.HasColumnAsync(db, "student_attendance_defaults", "id").ConfigureAwait(false))
        {
            await ExecuteAsync(db, null, """
                CREATE TABLE IF NOT EXISTS student_attendance_defaults (
                    id INT AUTO_INCREMENT PRIMARY KEY, course VARCHAR(45) NOT NULL, section VARCHAR(45) NOT NULL,
                    hours INT NOT NULL DEFAULT 8, mode VARCHAR(20) NOT NULL DEFAULT 'school', updated_by VARCHAR(120),
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_attendance_default_class (course, section)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """).ConfigureAwait(false);
        }
        await ExecuteAsync(db, null, """
            INSERT INTO student_attendance_defaults (course, section, hours, mode, updated_by)
            VALUES (@scope, @scope, @hours, 'school', 'desktop')
            ON DUPLICATE KEY UPDATE hours=@hours, mode='school', updated_by='desktop', updated_at=CURRENT_TIMESTAMP
            """, ("scope", Institute), ("hours", hours)).ConfigureAwait(false);
        return true;
    });

    internal static Task<Day> LoadDayAsync(Scope scope) => LocalQuery.RunAsync(async db =>
    {
        ValidateScope(scope);
        var schema = await ReadSchemaAsync(db, false).ConfigureAwait(false);
        int defaultHours = await DefaultHoursAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var day = await ReadDayAsync(db, tx, schema, scope, defaultHours).ConfigureAwait(false);
        tx.Commit();
        return day;
    });

    internal static Task<(int Students, int Marks)> SaveDayAsync(Day baseline, int hours,
        IReadOnlyDictionary<string, int> requested) => LocalQuery.RunAsync(async db =>
    {
        HoursInRange(hours);
        var scope = baseline.Scope;
        ValidateScope(scope);
        var schema = await ReadSchemaAsync(db, true).ConfigureAwait(false);
        int defaultHours = await DefaultHoursAsync(db).ConfigureAwait(false);
        await EnsureAuditAsync(db).ConfigureAwait(false);

        using var tx = db.BeginTransaction(IsolationLevel.Serializable);
        bool logWorkflow = schema.Workflows && await ScalarAsync(db, tx,
            "SELECT id FROM attendance_intelligence_settings WHERE id=1 FOR UPDATE").ConfigureAwait(false) != null;
        var day = await ReadDayAsync(db, tx, schema, scope, defaultHours).ConfigureAwait(false);
        if (day.Students.Length == 0)
            throw new InvalidOperationException("No students found for the selected class.");
        if (!day.Records.SequenceEqual(baseline.Records) || day.Students.Length != baseline.Students.Length ||
            !day.Students.Zip(baseline.Students, (left, right) => (left.Id, left.Section, left.AbsentMask) ==
                (right.Id, right.Section, right.AbsentMask)).All(match => match))
            throw new InvalidOperationException("Attendance changed after it was loaded. Reload the day before saving.");

        int activePeriods = (1 << hours) - 1;
        var absences = day.Students.Select(student => (Student: student,
                Mask: requested.TryGetValue(student.Id, out int value) ? value & activePeriods : 0))
            .Where(entry => entry.Mask != 0).ToArray();
        int marks = absences.Sum(entry => CountPeriods(entry.Mask, hours));
        string[] sections = day.Students.Select(student => student.Section).Distinct().ToArray();
        var args = Parameters(scope);
        string rosterScope = "s.Course=@course AND (@section='' OR s.Section=@section)" + Active(schema);
        await ExecuteAsync(db, tx, $"""
            DELETE a FROM stud_attendance_abscents a
            INNER JOIN studfulldetails s ON a.Stud_Id=s.Stud_ID
            WHERE a.On_Date=@date AND {rosterScope} {YearFilter("a", schema.AbsenceYear)}
            """, args).ConfigureAwait(false);
        await ExecuteAsync(db, tx, $"""
            DELETE FROM stud_attendance_course WHERE Course=@course AND On_Date=@date
                AND (@section='' OR Section=@section) {YearFilter("", schema.CourseYear)}
            """, args).ConfigureAwait(false);

        int nextDay = await NextIdAsync(db, tx, CourseTable).ConfigureAwait(false);
        foreach (string section in sections)
        {
            await ExecuteAsync(db, tx, """
                INSERT INTO stud_attendance_course (ID,Course,Section,AcademicYear,On_Date,Hours)
                VALUES (@id,@course,@section,@year,@date,@hours)
                """, ("id", nextDay++), ("course", scope.Course), ("section", section), ("year", scope.Year),
                ("date", DateText(scope.Date)), ("hours", hours)).ConfigureAwait(false);
        }

        int nextAbsence = await NextIdAsync(db, tx, AbsenceTable).ConfigureAwait(false);
        string fields = string.Join(",", Periods.Select(period => $"`{period}`"));
        string placeholders = string.Join(",", Periods.Select(period => $"@period{period}"));
        foreach (var (student, mask) in absences)
        {
            using var command = Command(db, tx, $"""
                INSERT INTO stud_attendance_abscents (ID,Stud_Id,Stud_Name,On_Date,AcademicYear,{fields})
                VALUES (@id,@student,@name,@date,@year,{placeholders})
                """, ("id", nextAbsence++), ("student", student.Id), ("name", student.Name),
                ("date", DateText(scope.Date)), ("year", scope.Year));
            for (int position = 0; position < Periods.Length; position++)
                command.Parameters.AddWithValue($"period{Periods[position]}", (mask >> position) & 1);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        await RefreshMonthlyAsync(db, tx, schema, day, sections, hours).ConfigureAwait(false);
        await ExecuteAsync(db, tx, """
            INSERT INTO attendance_audit_log
                (actor,actor_ip,course,section,on_date,is_working_day,hours,absent_students,absent_period_marks)
            VALUES ('desktop','',@course,@section,@date,1,@hours,@absent,@marks)
            """, ("course", scope.Course), ("section", scope.Section.Length == 0 ? "ALL" : scope.Section),
            ("date", DateText(scope.Date)), ("hours", hours), ("absent", absences.Length), ("marks", marks)).ConfigureAwait(false);
        if (logWorkflow)
        {
            var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            var before = new
            {
                days = day.Records.Select(record => new
                {
                    record.Course, record.Section, On_Date = record.Date, record.Hours
                }),
                student_periods = day.Students.Where(student => student.AbsentMask != 0)
                    .ToDictionary(student => student.Id, student => PeriodNames(student.AbsentMask))
            };
            var after = new
            {
                hours, working = true, student_periods = absences.ToDictionary(entry => entry.Student.Id, entry => PeriodNames(entry.Mask))
            };
            await ExecuteAsync(db, tx, """
                INSERT INTO attendance_intelligence_events
                    (academic_year,course,section,student_id,action,actor,on_date,before_json,after_json,reason,reference_id)
                VALUES (@year,@course,@section,'','register_saved','desktop',@date,@before,@after,
                    'Class attendance saved through the existing register',NULL)
                """, ("course", scope.Course), ("section", scope.Section.Length == 0 ? "ALL" : scope.Section),
                ("date", DateText(scope.Date)), ("year", scope.Year), ("before", serializer.Serialize(before)),
                ("after", serializer.Serialize(after))).ConfigureAwait(false);
        }
        tx.Commit();
        return (absences.Length, marks);
    });

    internal static int CountPeriods(int mask, int hours) => Enumerable.Range(0, hours).Count(index => (mask & (1 << index)) != 0);

    private static string[] PeriodNames(int mask) => Periods.Where((_, index) => (mask & (1 << index)) != 0).ToArray();

    private static async Task<Day> ReadDayAsync(MySqlConnection db, MySqlTransaction tx, Schema schema, Scope scope, int fallback)
    {
        var args = Parameters(scope);
        var dayRows = await ReadAsync(db, tx, $"""
            SELECT ID, Course, Section, On_Date, Hours FROM stud_attendance_course
            WHERE Course=@course AND On_Date=@date AND (@section='' OR Section=@section)
            {YearFilter("", schema.CourseYear)} ORDER BY ID DESC
            """, args).ConfigureAwait(false);
        var working = dayRows.Rows.Cast<DataRow>().Select(row => new WorkingRecord(Convert.ToInt32(row["ID"]),
            LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"), LocalQuery.Text(row, "On_Date"),
            ReadHours(row["Hours"], fallback))).ToArray();
        var rows = await ReadAsync(db, tx, $"""
            SELECT CAST(s.Stud_ID AS CHAR) AS Stud_ID, s.Stud_Name, s.Section, s.AdmnNo, s.MobileNumber, s.Father_Name,
                {string.Join(",", Periods.Select(period => $"a.`{period}`"))}
            FROM studfulldetails s LEFT JOIN stud_attendance_abscents a ON a.ID = (
                SELECT MAX(candidate.ID) FROM stud_attendance_abscents candidate
                WHERE candidate.Stud_Id=s.Stud_ID AND candidate.On_Date=@date {YearFilter("candidate", schema.AbsenceYear)}
            )
            WHERE s.Course=@course AND (@section='' OR s.Section=@section) {Active(schema)}
            ORDER BY s.Section, s.Stud_Name, s.Stud_ID
            """, args).ConfigureAwait(false);
        var students = rows.Rows.Cast<DataRow>().Select(row => new Student(LocalQuery.Text(row, "Stud_ID"),
            LocalQuery.Text(row, "Stud_Name"), LocalQuery.Text(row, "Section"), LocalQuery.Text(row, "AdmnNo"),
            LocalQuery.Text(row, "MobileNumber"), LocalQuery.Text(row, "Father_Name"), Mask(row))).ToArray();
        string[] subjects = Periods.ToArray();
        if (schema.Subjects && scope.Section.Length > 0)
        {
            var subjectRows = await ReadAsync(db, tx, """
                SELECT * FROM stud_attendance_subjectnames WHERE Course=@course AND Section=@section ORDER BY ID DESC LIMIT 1
                """, args).ConfigureAwait(false);
            if (subjectRows.Rows.Count > 0)
                for (int index = 0; index < subjects.Length; index++)
                {
                    string subject = LocalQuery.Text(subjectRows.Rows[0], Periods[index]);
                    if (subject.Length > 0) subjects[index] = subject;
                }
        }
        return new Day(scope, working, working.FirstOrDefault()?.Hours ?? fallback, subjects, students);
    }

    private static async Task RefreshMonthlyAsync(MySqlConnection db, MySqlTransaction tx, Schema schema, Day day,
        string[] sections, int hours)
    {
        var scope = day.Scope;
        var month = new DateTime(scope.Date.Year, scope.Date.Month, 1);
        var args = Parameters(scope).Concat(new[] { ("first", (object)DateText(month)), ("last", (object)DateText(month.AddMonths(1))) }).ToArray();
        var working = await ReadAsync(db, tx, $"""
            SELECT Section, On_Date, Hours FROM stud_attendance_course
            WHERE Course=@course AND (@section='' OR Section=@section)
                AND On_Date>=@first AND On_Date<@last {YearFilter("", schema.CourseYear)} ORDER BY ID
            """, args).ConfigureAwait(false);
        var bySection = working.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "Section"));
        var absences = await ReadAsync(db, tx, $"""
            SELECT CAST(a.Stud_Id AS CHAR) AS Stud_Id,a.On_Date,
                {string.Join(",", Periods.Select(period => $"a.`{period}`"))}
            FROM stud_attendance_abscents a INNER JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
            WHERE s.Course=@course AND (@section='' OR s.Section=@section) {Active(schema)}
                AND a.On_Date>=@first AND a.On_Date<@last {YearFilter("a", schema.AbsenceYear)}
            ORDER BY a.ID
            """, args).ConfigureAwait(false);
        var masks = new Dictionary<(string Student, string Date), int>();
        foreach (DataRow row in absences.Rows)
            masks[(LocalQuery.Text(row, "Stud_Id"), LocalQuery.Text(row, "On_Date"))] = Mask(row);

        string field = month.ToString("MMMM", CultureInfo.InvariantCulture);
        int nextCourse = await NextIdAsync(db, tx, MonthlyCourseTable).ConfigureAwait(false);
        foreach (string section in sections)
            nextCourse = await WriteTotalAsync(db, tx, scope, section, null, field, bySection[section].Count(), nextCourse).ConfigureAwait(false);
        int nextStudent = await NextIdAsync(db, tx, MonthlyStudentTable).ConfigureAwait(false);
        foreach (var student in day.Students)
        {
            decimal present = bySection[student.Section].Sum(row =>
            {
                int dayHours = ReadHours(row["Hours"], hours);
                masks.TryGetValue((student.Id, LocalQuery.Text(row, "On_Date")), out int absent);
                return (decimal)(dayHours - CountPeriods(absent, dayHours)) / dayHours;
            });
            nextStudent = await WriteTotalAsync(db, tx, scope, student.Section, student.Id, field,
                Math.Round(present, 2), nextStudent).ConfigureAwait(false);
        }
    }

    private static async Task<int> WriteTotalAsync(MySqlConnection db, MySqlTransaction tx, Scope scope, string section,
        string? student, string field, decimal total, int nextId)
    {
        string table = student == null ? MonthlyCourseTable : MonthlyStudentTable;
        string studentFilter = student == null ? "" : " AND Stud_ID=@student";
        var args = new (string Name, object Value)[]
        {
            ("course", scope.Course), ("section", section), ("year", scope.Year), ("student", student ?? ""), ("total", total)
        };
        var existing = await ScalarAsync(db, tx,
            $"SELECT id FROM {table} WHERE Course=@course AND Section=@section AND AcademicYear=@year{studentFilter} ORDER BY id LIMIT 1", args)
            .ConfigureAwait(false);
        if (existing != null && existing != DBNull.Value)
        {
            await ExecuteAsync(db, tx, $"UPDATE {table} SET `{field}`=@total WHERE id=@id",
                args.Concat(new[] { ("id", existing) }).ToArray()).ConfigureAwait(false);
            return nextId;
        }

        string column = student == null ? "" : ",Stud_ID";
        string parameter = student == null ? "" : ",@student";
        await ExecuteAsync(db, tx,
            $"INSERT INTO {table} (id,Course,Section,AcademicYear{column},`{field}`) VALUES (@id,@course,@section,@year{parameter},@total)",
            args.Concat(new[] { ("id", (object)nextId) }).ToArray()).ConfigureAwait(false);
        return checked(nextId + 1);
    }

    private static int Mask(DataRow row)
    {
        int mask = 0;
        for (int index = 0; index < Periods.Length; index++)
            if (!row.IsNull(Periods[index]) && Convert.ToInt32(row[Periods[index]]) == 1) mask |= 1 << index;
        return mask;
    }

    private static async Task<Schema> ReadSchemaAsync(MySqlConnection db, bool forSave)
    {
        bool courseYear = await EnsureYearAsync(db, CourseTable, forSave).ConfigureAwait(false);
        bool absenceYear = await EnsureYearAsync(db, AbsenceTable, forSave).ConfigureAwait(false);
        bool active = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
        bool subjects = await LocalQuery.HasColumnAsync(db, "stud_attendance_subjectnames", "I").ConfigureAwait(false);
        bool workflows = forSave && Convert.ToInt32(await ScalarAsync(db, null, """
            SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (
                'attendance_intelligence_settings','attendance_intelligence_scopes','attendance_intelligence_followups',
                'attendance_intelligence_corrections','attendance_intelligence_events','attendance_intelligence_calendar')
            """).ConfigureAwait(false)) == 6;
        return new Schema(active, courseYear, absenceYear, subjects, workflows);
    }

    private static async Task<bool> EnsureYearAsync(MySqlConnection db, string table, bool update)
    {
        if (await LocalQuery.HasColumnAsync(db, table, "AcademicYear").ConfigureAwait(false)) return true;
        if (!update) return false;
        try { await ExecuteAsync(db, null, $"ALTER TABLE {table} ADD COLUMN AcademicYear VARCHAR(45) NULL").ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number == 1060) { }
        return true;
    }

    private static async Task EnsureAuditAsync(MySqlConnection db)
    {
        if (await LocalQuery.HasColumnAsync(db, "attendance_audit_log", "id").ConfigureAwait(false)) return;
        await ExecuteAsync(db, null, """
            CREATE TABLE IF NOT EXISTS attendance_audit_log (
                id INT AUTO_INCREMENT PRIMARY KEY, acted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                actor VARCHAR(120) NOT NULL DEFAULT '', actor_ip VARCHAR(64) NOT NULL DEFAULT '',
                course VARCHAR(80) NOT NULL DEFAULT '', section VARCHAR(80) NOT NULL DEFAULT '',
                on_date VARCHAR(20) NOT NULL DEFAULT '', is_working_day TINYINT(1) NOT NULL DEFAULT 0,
                hours INT NOT NULL DEFAULT 0, absent_students INT NOT NULL DEFAULT 0,
                absent_period_marks INT NOT NULL DEFAULT 0, notes TEXT
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """).ConfigureAwait(false);
    }

    private static async Task<int> DefaultHoursAsync(MySqlConnection db)
    {
        if (await LocalQuery.HasColumnAsync(db, "student_attendance_defaults", "hours").ConfigureAwait(false))
        {
            var preset = await ScalarAsync(db, null,
                "SELECT hours FROM student_attendance_defaults WHERE course=@scope AND section=@scope LIMIT 1", ("scope", Institute))
                .ConfigureAwait(false);
            if (preset != null && preset != DBNull.Value && Convert.ToInt32(preset, CultureInfo.InvariantCulture) != 0)
                return ReadHours(preset, 8);
        }
        return await LocalQuery.HasColumnAsync(db, "totalperiods", "id").ConfigureAwait(false)
            ? ReadHours(await ScalarAsync(db, null, "SELECT MAX(id) FROM totalperiods").ConfigureAwait(false), 8) : 8;
    }

    private static int ReadHours(object? value, int fallback)
    {
        int hours = value == null || value == DBNull.Value ? fallback : Convert.ToInt32(value, CultureInfo.InvariantCulture);
        return hours == 0 ? fallback : Math.Min(12, Math.Max(1, hours));
    }

    private static void HoursInRange(int hours)
    {
        if (hours is < 1 or > 12) throw new InvalidOperationException("Working periods must be between 1 and 12.");
    }

    private static void ValidateScope(Scope scope)
    {
        if (string.IsNullOrWhiteSpace(scope.Course) || string.IsNullOrWhiteSpace(scope.Year))
            throw new InvalidOperationException("Select a class and set the current academic year first.");
    }

    private static string DateText(DateTime value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Active(Schema schema) => schema.ActiveFlag ? "AND COALESCE(s.Deactive,0)=0" : "";
    private static string YearFilter(string alias, bool hasYear)
    {
        if (!hasYear) return "";
        string field = alias.Length == 0 ? "AcademicYear" : $"{alias}.AcademicYear";
        return $"AND ({field}=@year OR {field} IS NULL OR {field}='')";
    }

    private static (string Name, object Value)[] Parameters(Scope scope) =>
        [("course", scope.Course), ("section", scope.Section), ("year", scope.Year), ("date", DateText(scope.Date))];

    private static async Task<int> NextIdAsync(MySqlConnection db, MySqlTransaction tx, string table) =>
        Convert.ToInt32(await ScalarAsync(db, tx, $"SELECT COALESCE(MAX(id),0)+1 FROM {table}").ConfigureAwait(false));

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = Command(db, tx, sql, values);
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var data = new DataTable();
        data.Load(reader);
        return data;
    }

    private static async Task<object?> ScalarAsync(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = Command(db, tx, sql, values);
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = Command(db, tx, sql, values);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] values)
    {
        var command = LocalQuery.Command(db, sql, values);
        command.Transaction = tx;
        return command;
    }
}
