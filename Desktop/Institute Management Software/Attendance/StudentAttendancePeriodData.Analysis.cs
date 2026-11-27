using System.Data;
using System.Globalization;

namespace Institute_Management_Software;

internal static partial class StudentAttendancePeriodData
{
    internal sealed record PeriodAbsence(string Date, string Month, string Periods, int Marks, int Working);

    internal static Task<(DataTable Classes, DataTable Students, DataTable? Daily, string Quality)> AnalyzeAsync(
        string year, string course, string section, int startMonth, int first, int last) => LocalQuery.RunAsync(async db =>
    {
        var months = StudentAttendanceMonthlyData.GetMonths(year, startMonth).Skip(first).Take(last - first + 1).ToArray();
        DateTime start = DateTime.ParseExact(months[0].Label, "MMM yyyy", CultureInfo.InvariantCulture);
        DateTime end = start.AddMonths(months.Length);
        var args = new (string Name, object Value)[]
        {
            ("year", year), ("course", course), ("section", section), ("first", DateText(start)), ("next", DateText(end))
        };
        var schema = await ReadSchemaAsync(db, false).ConfigureAwait(false);
        int fallback = await DefaultHoursAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var roster = await ReadAsync(db, tx, $"""
            SELECT s.Stud_ID,s.Stud_Name,s.Course,s.Section FROM studfulldetails s
            WHERE (@course='' OR s.Course=@course) AND (@section='' OR s.Section=@section) {Active(schema)}
            ORDER BY s.Course,s.Section,s.Stud_Name,s.Stud_ID
            """, args).ConfigureAwait(false);
        var working = await ReadAsync(db, tx, $"""
            SELECT ID,Course,Section,LEFT(On_Date,10) AS DateKey,Hours FROM stud_attendance_course
            WHERE On_Date>=@first AND On_Date<@next {YearFilter("", schema.CourseYear)}
            ORDER BY ID
            """, args).ConfigureAwait(false);
        var absences = await ReadAsync(db, tx, $"""
            SELECT a.ID,a.Stud_Id,LEFT(a.On_Date,10) AS DateKey,{string.Join(",", Periods.Select(period => $"a.`{period}`"))}
            FROM stud_attendance_abscents a JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
            WHERE a.On_Date>=@first AND a.On_Date<@next {YearFilter("a", schema.AbsenceYear)} {Active(schema)}
            ORDER BY a.ID
            """, args).ConfigureAwait(false);
        tx.Commit();

        var dates = working.Rows.Cast<DataRow>().Concat(absences.Rows.Cast<DataRow>())
            .Select(row => LocalQuery.Text(row, "DateKey")).Distinct().OrderBy(date => date).ToArray();
        var saved = working.Rows.Cast<DataRow>().ToLookup(row => (LocalQuery.Text(row, "Course"),
            LocalQuery.Text(row, "Section"), LocalQuery.Text(row, "DateKey")));
        var marked = absences.Rows.Cast<DataRow>().ToLookup(row => (LocalQuery.Text(row, "Stud_Id"), LocalQuery.Text(row, "DateKey")));
        int duplicateRegisters = saved.Count(group => group.Skip(1).Any());
        int duplicateAbsences = marked.Count(group => group.Skip(1).Any());
        var classes = new DataTable();
        classes.Columns.Add("Class");
        classes.Columns.Add("Section");
        classes.Columns.Add("Students", typeof(int));
        classes.Columns.Add("Working days", typeof(int));
        classes.Columns.Add("Working periods", typeof(int));
        classes.Columns.Add("Present marks", typeof(int));
        classes.Columns.Add("Absent marks", typeof(int));
        foreach (var month in months)
            classes.Columns.Add(month.Label, typeof(int));
        var students = new DataTable();
        students.Columns.Add("ID");
        students.Columns.Add("Student");
        students.Columns.Add("Class");
        students.Columns.Add("Section");
        foreach (var month in months) students.Columns.Add(month.Label, typeof(int));
        students.Columns.Add("Period absence details", typeof(PeriodAbsence[]));
        students.Columns.Add("Present periods", typeof(int));
        students.Columns.Add("Absent periods", typeof(int));
        students.Columns.Add("Working periods", typeof(int));
        students.Columns.Add("Attendance %", typeof(decimal));
        var daily = new DataTable();
        daily.Columns.Add("Date");
        daily.Columns.Add("Class");
        daily.Columns.Add("Section");
        daily.Columns.Add("Hours", typeof(int));
        daily.Columns.Add("Students", typeof(int));
        daily.Columns.Add("Eligible periods", typeof(int));
        daily.Columns.Add("Present marks", typeof(int));
        daily.Columns.Add("Absent marks", typeof(int));
        daily.Columns.Add("Absent students", typeof(int));
        daily.Columns.Add("Attendance %", typeof(decimal));
        daily.Columns.Add("Source");

        foreach (var group in roster.Rows.Cast<DataRow>().GroupBy(row =>
                     (Course: LocalQuery.Text(row, "Course"), Section: LocalQuery.Text(row, "Section"))))
        {
            var groupStudents = group.ToArray();
            var days = dates.Select(date =>
            {
                var entry = saved[(group.Key.Course, group.Key.Section, date)].LastOrDefault();
                return (Date: date, Hours: ReadHours(entry?["Hours"], fallback), Saved: entry != null);
            }).ToArray();
            int workingPeriods = days.Sum(day => day.Hours);
            var daysByMonth = days.ToLookup(day => day.Date.Substring(0, 7));
            var absentByDay = new int[days.Length];
            var absentStudentsByDay = new int[days.Length];
            foreach (var person in groupStudents)
            {
                string id = LocalQuery.Text(person, "Stud_ID");
                var presentByMonth = new int[months.Length];
                var details = new List<PeriodAbsence>();
                int totalAbsent = 0;
                for (int index = 0; index < days.Length; index++)
                {
                    var day = days[index];
                    var record = marked[(id, day.Date)].LastOrDefault();
                    int count = record == null ? 0 : CountPeriods(Mask(record), day.Hours);
                    int monthIndex = (int.Parse(day.Date.Substring(5, 2), CultureInfo.InvariantCulture) - start.Month + 12) % 12;
                    if (count > 0)
                    {
                        absentStudentsByDay[index]++;
                        details.Add(new PeriodAbsence(day.Date, months[monthIndex].Label,
                            string.Join(", ", PeriodNames(Mask(record!) & ((1 << day.Hours) - 1))), count, day.Hours));
                    }
                    presentByMonth[monthIndex] += day.Hours - count;
                    absentByDay[index] += count;
                    totalAbsent += count;
                }
                int present = workingPeriods - totalAbsent;
                students.Rows.Add(new object[] { id, LocalQuery.Text(person, "Stud_Name"), group.Key.Course, group.Key.Section }
                    .Concat(presentByMonth.Cast<object>()).Concat(new object[] { details.ToArray(), present, totalAbsent, workingPeriods,
                        workingPeriods == 0 ? DBNull.Value : (object)Math.Round(100m * present / workingPeriods, 2) }).ToArray());
            }
            int totalMarks = absentByDay.Sum();
            classes.Rows.Add(new object[] { group.Key.Course, group.Key.Section, groupStudents.Length, days.Length,
                workingPeriods, groupStudents.Length * workingPeriods - totalMarks, totalMarks }
                .Concat(Enumerable.Range(0, months.Length).Select(index =>
                    (object)daysByMonth[start.AddMonths(index).ToString("yyyy-MM", CultureInfo.InvariantCulture)].Count()))
                .ToArray());
            for (int index = 0; index < days.Length; index++)
            {
                var day = days[index];
                int eligible = groupStudents.Length * day.Hours;
                int present = eligible - absentByDay[index];
                daily.Rows.Add(day.Date, group.Key.Course, group.Key.Section, day.Hours, groupStudents.Length,
                    eligible, present, absentByDay[index], absentStudentsByDay[index],
                    Math.Round(100m * present / eligible, 2), day.Saved ? "Saved register" : "Default periods");
            }
        }
        string quality = duplicateRegisters + duplicateAbsences == 0 ? ""
            : $"Latest saved rows used: {duplicateRegisters:N0} duplicate register groups, {duplicateAbsences:N0} duplicate absence groups";
        daily.DefaultView.Sort = "Date DESC, Class DESC, Section DESC";
        return (classes, students, (DataTable?)daily.DefaultView.ToTable(), quality);
    });
}

