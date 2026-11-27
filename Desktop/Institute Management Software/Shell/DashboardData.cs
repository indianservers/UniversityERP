using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class LocalQuery
{
    public static async Task<T> RunAsync<T>(Func<MySqlConnection, Task<T>> operation)
    {
        using var connection = DatabaseSettings.Load().CreateConnection();
        await connection.OpenAsync().ConfigureAwait(false);
        return await operation(connection).ConfigureAwait(false);
    }

    internal static MySqlCommand Command(MySqlConnection connection, string sql, params (string Name, object Value)[] values)
    {
        var command = connection.CreateCommand();
        command.CommandText = sql;
        foreach (var (name, value) in values)
        {
            command.Parameters.AddWithValue(name, value);
        }
        return command;
    }

    internal static async Task<DataTable> ReadAsync(MySqlConnection connection, string sql, params (string Name, object Value)[] values)
    {
        using var command = Command(connection, sql, values);
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var data = new DataTable();
        data.Load(reader);
        return data;
    }

    internal static async Task<bool> HasColumnAsync(MySqlConnection connection, string table, string column)
    {
        using var command = Command(connection, """
            SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name=@table AND column_name=@column
            """, ("table", table), ("column", column));
        return Convert.ToInt32(await command.ExecuteScalarAsync().ConfigureAwait(false)) > 0;
    }

    internal static string Text(DataRow row, string field) => Convert.ToString(row[field], CultureInfo.InvariantCulture) ?? "";
    internal static decimal Amount(DataRow row, string field) => row.IsNull(field) ? 0 : Convert.ToDecimal(row[field]);
    internal static bool IsConnectionError(Exception error) =>
        error is MySqlException or IOException or UnauthorizedAccessException or FormatException or InvalidOperationException;
}

internal static class DashboardData
{
    internal sealed class Snapshot
    {
        public string Name { get; set; } = "";
        public byte[]? Logo { get; set; }
        public string CurrentYear { get; set; } = "";
        public string Year { get; set; } = "";
        public string[] Years { get; set; } = [];
        public int Students { get; set; }
        public int Faculty { get; set; }
        public int Classes { get; set; }
        public bool HasFeeSetup { get; set; }
        public decimal Collected { get; set; }
        public decimal? Outstanding { get; set; }
        public DataTable Attendance { get; set; } = new();
        public DataTable AttendanceRecords { get; set; } = new();
        public DataTable Events { get; set; } = new();
        public DataTable Exams { get; set; } = new();
        public (DateTime Month, decimal Amount)[] MonthlyFees { get; set; } = [];
        public string Connection { get; set; } = "";
    }

    internal static Task<Snapshot> LoadAsync(string? selected) =>
        LocalQuery.RunAsync(connection => ReadSnapshotAsync(connection, selected));

    internal static async Task<Snapshot> ReadSnapshotAsync(MySqlConnection connection, string? selected)
    {
        var result = new Snapshot();
        var accounts = await LocalQuery.ReadAsync(connection, """
            SELECT school_name, logo FROM school_profile WHERE id=1
            """).ConfigureAwait(false);
        if (accounts.Rows.Count > 0)
        {
            result.Name = LocalQuery.Text(accounts.Rows[0], "school_name");
            result.Logo = accounts.Rows[0]["logo"] as byte[];
        }

        var years = await LocalQuery.ReadAsync(connection, """
            SELECT AcademicYears AS YearName, 0 AS CurrentYear FROM academicyears
            UNION ALL SELECT AcademicYear, 1 FROM academicyear
            ORDER BY CurrentYear DESC, YearName DESC
            """).ConfigureAwait(false);
        result.Years = years.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "YearName"))
            .Where(year => year.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        result.CurrentYear = years.Rows.Cast<DataRow>().Where(row => LocalQuery.Amount(row, "CurrentYear") == 1)
            .Select(row => LocalQuery.Text(row, "YearName")).FirstOrDefault() ?? "";
        result.Year = result.Years.Contains(selected, StringComparer.OrdinalIgnoreCase)
            ? result.Years.First(year => string.Equals(year, selected, StringComparison.OrdinalIgnoreCase))
            : result.Years.FirstOrDefault() ?? "";

        bool statusColumn = await LocalQuery.HasColumnAsync(connection, "studfulldetails", "Deactive").ConfigureAwait(false);
        var counts = (await LocalQuery.ReadAsync(connection, $"""
            SELECT (SELECT COUNT(*) FROM studfulldetails WHERE {(statusColumn ? "COALESCE(Deactive,0)=0" : "1=1")}) AS Students,
                (SELECT COUNT(*) FROM faculty) AS Faculty,
                (SELECT COUNT(DISTINCT Course) FROM primarydata_courses WHERE Course <> '' AND `Show`=1) AS Classes,
                (SELECT COUNT(*) FROM fees_feestructure WHERE AcademicYear=@year) AS FeeSetup
            """, ("year", result.Year)).ConfigureAwait(false)).Rows[0];
        result.Students = Convert.ToInt32(counts["Students"]);
        result.Faculty = Convert.ToInt32(counts["Faculty"]);
        result.Classes = Convert.ToInt32(counts["Classes"]);
        result.HasFeeSetup = Convert.ToInt32(counts["FeeSetup"]) > 0;
        string today = DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        result.Events = await ReadEventsAsync(connection, today).ConfigureAwait(false);
        if (result.Year.Length > 0)
        {
            var fees = await LocalQuery.ReadAsync(connection, """
                SELECT COALESCE(On_Date,'') AS PaidOn, SUM(COALESCE(Amount_Paid,0)) AS Amount
                FROM fees_feestransactions WHERE AcademicYear=@year GROUP BY On_Date
                """, ("year", result.Year)).ConfigureAwait(false);
            result.Collected = fees.Rows.Cast<DataRow>().Sum(row => LocalQuery.Amount(row, "Amount"));
            result.MonthlyFees = fees.Rows.Cast<DataRow>().Select(row => (Date: ParseDate(LocalQuery.Text(row, "PaidOn")),
                    Amount: LocalQuery.Amount(row, "Amount")))
                .Where(item => item.Date.HasValue)
                .GroupBy(item => new DateTime(item.Date!.Value.Year, item.Date.Value.Month, 1))
                .OrderBy(group => group.Key).Select(group => (group.Key, group.Sum(item => item.Amount))).ToArray();
            result.Attendance = await ReadAttendanceAsync(connection, result.Year, today, statusColumn).ConfigureAwait(false);
            result.AttendanceRecords = await ReadAttendanceRecordsAsync(connection, result.Year, today).ConfigureAwait(false);
            result.Exams = await ReadExamsAsync(connection, result.Year, today).ConfigureAwait(false);
        }

        string host = connection.DataSource;
        bool local = host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || (System.Net.IPAddress.TryParse(host, out var address) && System.Net.IPAddress.IsLoopback(address));
        result.Connection = (local ? "Local database connected" : "MySQL connected") + $" · {connection.Database}";
        if (result.HasFeeSetup)
        {
            using var balances = await StudentFees.LoadAsync(connection, result.Year, outstandingOnly: true).ConfigureAwait(false);
            result.Outstanding = balances.Rows.Cast<DataRow>().Sum(row => LocalQuery.Amount(row, "Balance"));
        }
        return result;
    }

    internal static DateTime? ParseDate(string value)
    {
        string[] formats = ["yyyy-MM-dd", "yyyy-MM-dd HH:mm:ss", "dd-MM-yyyy", "dd/MM/yyyy"];
        return DateTime.TryParseExact(value.Trim(), formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime date)
            ? date.Date : null;
    }

    internal static Task<DataTable> ReadEventsAsync(MySqlConnection connection, string today) =>
        LocalQuery.ReadAsync(connection, """
            SELECT CAST(start_date AS CHAR) AS Date, title AS Event, COALESCE(venue,'') AS Venue
            FROM school_event_planner WHERE start_date >= @today AND LOWER(COALESCE(status,'')) <> 'cancelled'
            ORDER BY start_date, id LIMIT 100
            """, ("today", today));

    internal static Task<DataTable> ReadExamsAsync(MySqlConnection connection, string year, string today) =>
        LocalQuery.ReadAsync(connection, """
            SELECT DISTINCT exam_date AS Date, exam_name AS Exam, course AS Course, section AS Section, exam_time AS Time
            FROM hall_ticket_batches WHERE academic_year=@year AND LEFT(exam_date,10)=@today
              AND LOWER(COALESCE(status,'')) NOT IN ('cancelled','void')
            ORDER BY exam_time, exam_name, course
            """, ("year", year), ("today", today));

    internal static async Task<DataTable> ReadAttendanceAsync(MySqlConnection connection, string year, string today, bool? activeColumn = null)
    {
        bool active = activeColumn ?? await LocalQuery.HasColumnAsync(connection, "studfulldetails", "Deactive").ConfigureAwait(false);
        bool scoped = await LocalQuery.HasColumnAsync(connection, "stud_attendance_course", "AcademicYear").ConfigureAwait(false);
        return await LocalQuery.ReadAsync(connection, $"""
            WITH classes AS (
                SELECT Course, COALESCE(Section,'') AS Section FROM primarydata_sections WHERE Course <> ''
                UNION SELECT Course, COALESCE(Section,'') FROM studfulldetails
                WHERE Course <> '' {(active ? "AND COALESCE(Deactive,0)=0" : "")}
            ),
            marks AS (
                SELECT Course, COALESCE(Section,'') AS Section, MAX(Hours) AS Hours
                FROM stud_attendance_course WHERE On_Date=@today
                {(scoped ? "AND (AcademicYear=@year OR COALESCE(AcademicYear,'')='')" : "")}
                GROUP BY Course, COALESCE(Section,'')
            )
            SELECT c.Course, c.Section, CASE WHEN m.Course IS NULL THEN 'Pending' ELSE 'Marked' END AS Status, m.Hours
            FROM classes c LEFT JOIN marks m ON m.Course=c.Course AND m.Section=c.Section
            ORDER BY c.Course,c.Section
            """, ("today", today), ("year", year)).ConfigureAwait(false);
    }

    internal static async Task<DataTable> ReadAttendanceRecordsAsync(MySqlConnection connection, string year,
        string today, string course = "")
    {
        bool active = await LocalQuery.HasColumnAsync(connection, "studfulldetails", "Deactive").ConfigureAwait(false);
        bool scoped = await LocalQuery.HasColumnAsync(connection, "stud_attendance_course", "AcademicYear").ConfigureAwait(false);
        bool absenceScoped = await LocalQuery.HasColumnAsync(connection, "stud_attendance_abscents", "AcademicYear").ConfigureAwait(false);
        string[] periods = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
        var absenceColumns = await LocalQuery.ReadAsync(connection, "SHOW COLUMNS FROM stud_attendance_abscents").ConfigureAwait(false);
        var availablePeriods = new HashSet<string>(absenceColumns.Rows.Cast<DataRow>()
            .Select(row => LocalQuery.Text(row, "Field")), StringComparer.OrdinalIgnoreCase);
        string marks = string.Join(", ", periods.Select(period => availablePeriods.Contains(period)
            ? $"MAX(COALESCE(`{period}`,0)) AS `{period}`"
            : $"0 AS `{period}`"));
        string absent = string.Join(" + ", periods.Select((period, i) =>
            $"CASE WHEN Hours >= {i + 1} AND a.`{period}` = 1 THEN 1 ELSE 0 END"));
        return await LocalQuery.ReadAsync(connection, $"""
            WITH m AS (
                SELECT Course,COALESCE(Section,'') AS Section,
                    GREATEST(1,LEAST(12,COALESCE(MAX(Hours),1))) AS Hours
                FROM stud_attendance_course WHERE On_Date=@today AND (@course='' OR Course=@course)
                {(scoped ? "AND (AcademicYear=@year OR COALESCE(AcademicYear,'')='')" : "")}
                GROUP BY Course,COALESCE(Section,'')
            ),
            a AS (
                SELECT Stud_Id, {marks} FROM stud_attendance_abscents WHERE On_Date=@today
                {(absenceScoped ? "AND (AcademicYear=@year OR COALESCE(AcademicYear,'')='')" : "")}
                GROUP BY Stud_Id
            )
            SELECT s.Stud_ID AS 'Student ID', s.Stud_Name AS Student, s.Course, s.Section,
                   m.Hours AS 'Periods recorded', ({absent}) AS 'Absent periods'
            FROM studfulldetails s
            JOIN m ON s.Course=m.Course AND COALESCE(s.Section,'')=m.Section
            LEFT JOIN a ON a.Stud_Id=s.Stud_ID
            {(active ? "WHERE COALESCE(s.Deactive,0)=0" : "")}
            ORDER BY s.Course,s.Section,s.Stud_Name
            """, ("today", today), ("year", year), ("course", course)).ConfigureAwait(false);
    }
}
