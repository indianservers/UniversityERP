using System.Data;

namespace Institute_Management_Software;

internal static class AttendanceAnalysisData
{
    internal const string RecordedPrefix = "Recorded:";
    internal const string WorkingPrefix = "Working:";
    internal static Task<(DataTable Classes, DataTable Students)> LoadMonthlyAsync(
        string year, string course, string section, int startMonth, int first, int last) => LocalQuery.RunAsync(async db =>
    {
        var months = StudentAttendanceMonthlyData.GetMonths(year, startMonth).Skip(first).Take(last - first + 1).ToArray();
        string workingColumns = string.Join(", ", months.Select(month =>
            $"MAX(COALESCE(`{month.Column}`,0)) AS `{month.Column}`"));
        string classTotal = string.Join(" + ", months.Select(month => $"COALESCE(w.`{month.Column}`,0)"));
        string workingTotal = string.Join(" + ", months.Select(month =>
            $"CASE WHEN a.`{month.Column}` IS NULL THEN 0 ELSE COALESCE(w.`{month.Column}`,0) END"));
        string presentTotal = string.Join(" + ", months.Select(month =>
            $"LEAST(COALESCE(a.`{month.Column}`,0),COALESCE(w.`{month.Column}`,0))"));
        string classMonths = string.Join(", ", months.Select(month => $"w.`{month.Column}` AS `{month.Label}`"));
        string studentMonths = string.Join(", ", months.Select(month =>
            $"LEAST(a.`{month.Column}`,COALESCE(w.`{month.Column}`,0)) AS `{month.Label}`, "
            + $"a.`{month.Column}` AS `{RecordedPrefix}{month.Label}`, w.`{month.Column}` AS `{WorkingPrefix}{month.Label}`"));
        string working = $"""
            SELECT Course,Section,{workingColumns}
            FROM attendance_monthlyattendance_course
            WHERE AcademicYear=@year AND Course<>'__INSTITUTE__'
            GROUP BY Course,Section
            """;
        var args = new (string Name, object Value)[] { ("year", year), ("course", course), ("section", section) };
        var classes = await LocalQuery.ReadAsync(db, $"""
            SELECT w.Course AS Class,w.Section,{classMonths},ROUND({classTotal},2) AS `Working days`
            FROM ({working}) w
            WHERE (@course='' OR w.Course=@course) AND (@section='' OR w.Section=@section)
            ORDER BY w.Course,w.Section
            """, args).ConfigureAwait(false);
        var students = await LocalQuery.ReadAsync(db, $"""
            SELECT a.Stud_ID AS ID,COALESCE(s.Stud_Name,CAST(a.Stud_ID AS CHAR)) AS Student,
                   a.Course AS Class,a.Section,{studentMonths},ROUND({presentTotal},2) AS Present,
                   ROUND(GREATEST(({workingTotal}) - ({presentTotal}),0),2) AS Absent,
                   ROUND({workingTotal},2) AS `Working days`,
                   ROUND(100 * ({presentTotal}) / NULLIF(({workingTotal}),0),2) AS `Attendance %`
            FROM attendance_monthlyattendance_student a
            LEFT JOIN studfulldetails s ON s.Stud_ID=a.Stud_ID
            LEFT JOIN ({working}) w ON w.Course=a.Course AND w.Section=a.Section
            WHERE a.AcademicYear=@year AND (@course='' OR a.Course=@course) AND (@section='' OR a.Section=@section)
            ORDER BY Present,Student,ID
            """, args).ConfigureAwait(false);
        return (classes, students);
    });
}
