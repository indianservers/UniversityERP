using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentProfileAttendance
{
    internal sealed record Month(string Name, decimal Working, decimal Present, decimal Absent, decimal Percentage);
    internal sealed record Absence(string Date, string Periods, int Count);
    internal sealed record View(string Summary, Month[] Months, Absence[]? Absences = null);
    private static readonly string[] PeriodLabels = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
    private static readonly string[] DateFormats = ["yyyy-M-d", "d-M-yyyy", "d/M/yyyy", "yyyy/M/d", "d-MMM-yyyy",
        "d MMM yyyy", "d MMMM yyyy", "M/d/yyyy"];

    internal static async Task<string> ResolveProfileYearAsync(MySqlConnection db, string id, string course, string section)
    {
        if (await LocalQuery.HasColumnAsync(db, "academicyear", "AcademicYear").ConfigureAwait(false))
        {
            using var current = await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false);
            string year = current.Rows.Count == 0 ? "" : LocalQuery.Text(current.Rows[0], "AcademicYear");
            if (year.Length > 0) return year;
        }

        var scope = new (string, object)[] { ("@id", id), ("@course", course), ("@section", section) };
        foreach (string sql in new[]
        {
            "SELECT MAX(NULLIF(AcademicYear,'')) FROM attendance_monthlyattendance_student WHERE Course=@course AND Section=@section AND Stud_ID=@id",
            "SELECT MAX(NULLIF(AcademicYear,'')) FROM attendance_monthlyattendance_course WHERE Course=@course AND Section=@section"
        })
        {
            try
            {
                using var command = LocalQuery.Command(db, sql, scope);
                string year = Convert.ToString(await command.ExecuteScalarAsync().ConfigureAwait(false)) ?? "";
                if (year.Length > 0) return year;
            }
            catch (MySqlException error) when (error.Number is 1146 or 1054) { }
        }
        return "";
    }

    internal static async Task<View> ReadAsync(MySqlConnection db, string id, string course, string section, string? year = null)
    {
        try
        {
            bool monthly = false;
            if (await LocalQuery.HasColumnAsync(db, "school_profile", "attendance_mode").ConfigureAwait(false))
            {
                var mode = await LocalQuery.ReadAsync(db, "SELECT attendance_mode FROM school_profile WHERE id=1 LIMIT 1").ConfigureAwait(false);
                monthly = mode.Rows.Count > 0 && LocalQuery.Text(mode.Rows[0], "attendance_mode") == "month_wise";
            }
            if (year == null)
            {
                var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false);
                year = years.Rows.Count == 0 ? "" : LocalQuery.Text(years.Rows[0], "AcademicYear");
            }
            if (!monthly) return await ReadPeriodsAsync(db, id, course, section, year).ConfigureAwait(false);
            if (year.Length == 0) return new View("No current academic year is configured.", []);
            var parameters = new (string Name, object Value)[] { ("@course", course), ("@section", section), ("@year", year) };
            var working = await LocalQuery.ReadAsync(db, """
                SELECT * FROM attendance_monthlyattendance_course WHERE Course=@course AND Section=@section AND AcademicYear=@year LIMIT 1
                """, parameters).ConfigureAwait(false);
            var present = await LocalQuery.ReadAsync(db, """
                SELECT * FROM attendance_monthlyattendance_student
                WHERE Course=@course AND Section=@section AND AcademicYear=@year AND Stud_ID=@id LIMIT 1
                """, [.. parameters, ("@id", id)]).ConfigureAwait(false);
            var months = CultureInfo.InvariantCulture.DateTimeFormat.MonthNames.Take(12).Select(month =>
            {
                decimal days = Value(working, month), attended = Value(present, month);
                return new Month(month, days, attended, Math.Max(0, days - attended), Rate(attended, days));
            }).ToArray();
            return new View(Summary(year, months, Math.Max(0, months.Sum(month => month.Working - month.Present))), months);
        }
        catch (MySqlException error) when (error.Number is 1146 or 1054)
        {
            return new View("Attendance data is unavailable in this database.", []);
        }
    }

    private static async Task<View> ReadPeriodsAsync(MySqlConnection db, string id, string course, string section, string year)
    {
        string dailyYear = year.Length > 0 && await LocalQuery.HasColumnAsync(db, "stud_attendance_course", "AcademicYear").ConfigureAwait(false)
            ? " AND (AcademicYear=@year OR AcademicYear IS NULL OR AcademicYear='')" : "";
        string absenceYear = year.Length > 0 && await LocalQuery.HasColumnAsync(db, "stud_attendance_abscents", "AcademicYear").ConfigureAwait(false)
            ? " AND (AcademicYear=@year OR AcademicYear IS NULL OR AcademicYear='')" : "";
        var days = await LocalQuery.ReadAsync(db, "SELECT On_Date, Hours FROM stud_attendance_course WHERE Course=@course AND Section=@section" +
            dailyYear + " ORDER BY On_Date", ("@course", course), ("@section", section), ("@year", year)).ConfigureAwait(false);
        var absent = await LocalQuery.ReadAsync(db, "SELECT * FROM stud_attendance_abscents WHERE Stud_Id=@id" + absenceYear +
            " ORDER BY On_Date", ("@id", id), ("@year", year)).ConfigureAwait(false);
        var startYears = year.Split('-');
        int first = 0, last = 0;
        bool knownYear = startYears.Length == 2 && int.TryParse(startYears[0], out first) && int.TryParse(startYears[1], out last);
        if (knownYear && startYears[1].Length == 2)
        {
            last += first / 100 * 100;
            if (last < first) last += 100;
        }
        bool Matches(DateTime date) => !knownYear || date.Year == first || date.Year == last;
        var absences = new Dictionary<DateTime, string[]>();
        foreach (DataRow row in absent.Rows)
            if (ReadDate(row) is DateTime date && Matches(date))
                absences[date] = PeriodLabels.Where(period => row.Table.Columns.Contains(period) && IsMarked(row[period])).ToArray();
        var working = new decimal[12];
        var missed = new decimal[12];
        foreach (DataRow row in days.Rows)
        {
            if (ReadDate(row) is not DateTime date || !Matches(date)) continue;
            int index = date.Month - 1;
            working[index]++;
            int count = absences.TryGetValue(date, out var periods) ? periods.Length : 0;
            decimal.TryParse(Convert.ToString(row["Hours"], CultureInfo.InvariantCulture),
                NumberStyles.Number, CultureInfo.InvariantCulture, out decimal hours);
            missed[index] += hours > 0 ? Math.Min(count / hours, 1) : count > 0 ? 1 : 0;
        }
        var months = CultureInfo.InvariantCulture.DateTimeFormat.MonthNames.Take(12).Select((name, index) =>
        {
            decimal present = Math.Round(working[index] - missed[index], 2);
            return new Month(name, working[index], present, Math.Round(missed[index], 2), Rate(present, working[index]));
        }).ToArray();
        var details = absences.Where(pair => pair.Value.Length > 0).OrderBy(pair => pair.Key)
            .Select(pair => new Absence(pair.Key.ToString("dd MMM yyyy", CultureInfo.InvariantCulture), string.Join(", ", pair.Value), pair.Value.Length))
            .ToArray();
        return new View(Summary(year, months, months.Sum(month => month.Absent)), months, details);
    }

    private static string Summary(string year, Month[] months, decimal absent)
    {
        decimal working = months.Sum(month => month.Working), present = months.Sum(month => month.Present);
        return $"{year} · {working:0.##} working · {present:0.##} present · {absent:0.##} absent · {Rate(present, working):0.##}%";
    }

    private static DateTime? ReadDate(DataRow row) => row["On_Date"] is DateTime date ? date.Date
        : DateTime.TryParseExact(LocalQuery.Text(row, "On_Date").Trim(), DateFormats, CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var parsed) ? parsed.Date : null;

    private static bool IsMarked(object value) => value is bool marked ? marked :
        decimal.TryParse(Convert.ToString(value, CultureInfo.InvariantCulture), NumberStyles.Number,
            CultureInfo.InvariantCulture, out decimal number) && number != 0;

    private static decimal Rate(decimal present, decimal working) => working > 0 ? Math.Round(present / working * 100, 2) : 0;

    private static decimal Value(DataTable table, string month) =>
        table.Rows.Count > 0 && table.Columns.Contains(month) &&
        decimal.TryParse(Convert.ToString(table.Rows[0][month], CultureInfo.InvariantCulture),
            NumberStyles.Number, CultureInfo.InvariantCulture, out decimal amount) ? Math.Round(amount, 2) : 0;
}
