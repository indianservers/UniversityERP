using System.Data;
using System.Globalization;

namespace Institute_Management_Software;

internal static partial class StudentAttendancePeriodData
{
    internal sealed record CalendarDay(DateTime Date, int Registers, int Classes, int Sections, int Hours, int Absent, int Marks)
    {
        public bool Working => Registers > 0;
    }

    internal sealed record CalendarStudent(string Id, string Name, string Course, string Section, string Admission,
        string Mobile, int Hours, bool Working, string Status, int AbsentCount, string AbsentPeriods);
    internal sealed record OverviewRow(string Course, string Section, int Absent);
    internal sealed record DayOverview(int InstituteAbsent, OverviewRow[] Classes, OverviewRow[] Sections);

    internal static Task<CalendarDay[]> LoadCalendarAsync(Scope scope, DateTime month) => LocalQuery.RunAsync(async db =>
    {
        var schema = await ReadSchemaAsync(db, false).ConfigureAwait(false);
        var first = new DateTime(month.Year, month.Month, 1);
        var args = Parameters(scope).Concat(new[]
        {
            ("first", (object)DateText(first)), ("next", (object)DateText(first.AddMonths(1)))
        }).ToArray();
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var working = await ReadAsync(db, tx, $"""
            SELECT On_Date, COUNT(*) Registers, COUNT(DISTINCT Course) Classes,
                COUNT(DISTINCT COALESCE(Course,''), COALESCE(Section,'')) Sections, MAX(COALESCE(Hours,0)) Hours
            FROM stud_attendance_course
            WHERE On_Date>=@first AND On_Date<@next AND (@course='' OR Course=@course)
                AND (@section='' OR Section=@section) {OverviewYearFilter("", schema.CourseYear, scope.Year)}
            GROUP BY On_Date
            """, args).ConfigureAwait(false);
        string marks = string.Join("+", Periods.Select(period => $"COALESCE(a.`{period}`,0)"));
        var absent = await ReadAsync(db, tx, $"""
            SELECT a.On_Date, COUNT(DISTINCT a.Stud_Id) Absent, COALESCE(SUM({marks}),0) Marks
            FROM stud_attendance_abscents a INNER JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
            WHERE a.On_Date>=@first AND a.On_Date<@next AND (@course='' OR s.Course=@course)
                AND (@section='' OR s.Section=@section) {OverviewYearFilter("a", schema.AbsenceYear, scope.Year)} {Active(schema)}
            GROUP BY a.On_Date
            """, args).ConfigureAwait(false);
        tx.Commit();

        var registers = working.Rows.Cast<DataRow>().ToDictionary(row => LocalQuery.Text(row, "On_Date"));
        var absences = absent.Rows.Cast<DataRow>().ToDictionary(row => LocalQuery.Text(row, "On_Date"));
        return Enumerable.Range(0, DateTime.DaysInMonth(first.Year, first.Month)).Select(offset =>
        {
            var date = first.AddDays(offset);
            registers.TryGetValue(DateText(date), out var entered);
            absences.TryGetValue(DateText(date), out var marksRow);
            return new CalendarDay(date, ReadCount(entered, "Registers"), ReadCount(entered, "Classes"), ReadCount(entered, "Sections"),
                ReadCount(entered, "Hours"), ReadCount(marksRow, "Absent"), ReadCount(marksRow, "Marks"));
        }).ToArray();
    });

    internal static Task<CalendarStudent[]> LoadCalendarDayAsync(Scope scope, int limit = 3000) => LocalQuery.RunAsync(async db =>
    {
        var schema = await ReadSchemaAsync(db, false).ConfigureAwait(false);
        int fallback = await DefaultHoursAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var rows = await ReadAsync(db, tx, $"""
            SELECT CAST(s.Stud_ID AS CHAR) AS Stud_ID, s.Stud_Name, s.Course, s.Section, s.AdmnNo, s.MobileNumber,
                c.ID WorkingId, c.Hours, {string.Join(",", Periods.Select(period => $"a.`{period}`"))}
            FROM studfulldetails s
            LEFT JOIN stud_attendance_course c ON c.ID=(
                SELECT MAX(candidate.ID) FROM stud_attendance_course candidate
                WHERE candidate.Course=s.Course AND candidate.Section <=> s.Section
                    AND candidate.On_Date=@date {OverviewYearFilter("candidate", schema.CourseYear, scope.Year)}
            )
            LEFT JOIN stud_attendance_abscents a ON a.ID=(
                SELECT MAX(candidate.ID) FROM stud_attendance_abscents candidate
                WHERE candidate.Stud_Id=s.Stud_ID AND candidate.On_Date=@date
                    {OverviewYearFilter("candidate", schema.AbsenceYear, scope.Year)}
            )
            WHERE (@course='' OR s.Course=@course) AND (@section='' OR s.Section=@section) {Active(schema)}
            ORDER BY s.Course,s.Section,s.Stud_Name,s.Stud_ID LIMIT @limit
            """, Parameters(scope).Append(("@limit", (object)limit)).ToArray()).ConfigureAwait(false);
        tx.Commit();

        return rows.Rows.Cast<DataRow>().Select(row =>
        {
            bool working = !row.IsNull("WorkingId");
            int hours = ReadHours(row["Hours"], fallback);
            int mask = Mask(row) & ((1 << hours) - 1);
            int absent = CountPeriods(mask, hours);
            string status = !working ? "Non-working" : absent == 0 ? "Present" : absent == hours ? "Absent" : "Partial";
            return new CalendarStudent(LocalQuery.Text(row, "Stud_ID"), LocalQuery.Text(row, "Stud_Name"),
                LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"), LocalQuery.Text(row, "AdmnNo"),
                LocalQuery.Text(row, "MobileNumber"), hours, working, status, absent, string.Join(", ", PeriodNames(mask)));
        }).ToArray();
    });

    internal static Task<DayOverview> LoadOverviewAsync(Scope scope) => LocalQuery.RunAsync(async db =>
    {
        bool hasYear = await LocalQuery.HasColumnAsync(db, AbsenceTable, "AcademicYear").ConfigureAwait(false);
        string filter = OverviewYearFilter("a", hasYear, scope.Year);
        var args = Parameters(scope);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        int total = Convert.ToInt32(await ScalarAsync(db, tx,
            $"SELECT COUNT(*) FROM stud_attendance_abscents a WHERE a.On_Date=@date {filter}", args).ConfigureAwait(false));
        var bySection = await ReadAsync(db, tx, $"""
            SELECT s.Course, s.Section, COUNT(DISTINCT a.Stud_Id) Absent
            FROM stud_attendance_abscents a INNER JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
            WHERE a.On_Date=@date {filter}
            GROUP BY s.Course,s.Section ORDER BY s.Course,s.Section
            """, args).ConfigureAwait(false);
        var byClass = await ReadAsync(db, tx, $"""
            SELECT s.Course, '' AS Section, COUNT(DISTINCT a.Stud_Id) Absent
            FROM stud_attendance_abscents a INNER JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
            WHERE a.On_Date=@date {filter} GROUP BY s.Course ORDER BY s.Course
            """, args).ConfigureAwait(false);
        tx.Commit();

        OverviewRow[] Groups(DataTable rows) => rows.Rows.Cast<DataRow>().Select(row =>
            new OverviewRow(LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"), ReadCount(row, "Absent"))).ToArray();
        return new DayOverview(total, Groups(byClass), Groups(bySection));
    });

    private static int ReadCount(DataRow? row, string column) =>
        row == null || row.IsNull(column) ? 0 : Convert.ToInt32(row[column], CultureInfo.InvariantCulture);

    private static string OverviewYearFilter(string alias, bool hasYear, string year) =>
        YearFilter(alias, hasYear && year.Length > 0);
}
