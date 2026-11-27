using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class TransferCertificateAttendance
{
    internal sealed record Totals(decimal Working, decimal Present, decimal Absent)
    {
        internal decimal Percentage => Working == 0 ? 0 : Math.Round(Present * 100 / Working, 1);
    }

    internal static async Task<Totals?> LoadAsync(MySqlConnection db, string id, string course, string section)
    {
        bool monthly = false;
        if (await LocalQuery.HasColumnAsync(db, "school_profile", "attendance_mode").ConfigureAwait(false))
        {
            using var mode = LocalQuery.Command(db, "SELECT attendance_mode FROM school_profile WHERE id=1 LIMIT 1");
            monthly = Equals(await mode.ExecuteScalarAsync().ConfigureAwait(false), "month_wise");
        }

        if (monthly)
        {
            if (!await LocalQuery.HasColumnAsync(db, "attendance_monthlyattendance_student", "Stud_ID").ConfigureAwait(false) ||
                !await LocalQuery.HasColumnAsync(db, "attendance_monthlyattendance_course", "Course").ConfigureAwait(false))
                return null;
            var student = await LocalQuery.ReadAsync(db, """
                SELECT * FROM attendance_monthlyattendance_student
                WHERE Course=@course AND Section=@section AND Stud_ID=@id
                ORDER BY AcademicYear DESC LIMIT 1
                """, ("course", course), ("section", section), ("id", id)).ConfigureAwait(false);
            if (student.Rows.Count == 0) return new(0, 0, 0);
            string year = LocalQuery.Text(student.Rows[0], "AcademicYear");
            var register = await LocalQuery.ReadAsync(db, """
                SELECT * FROM attendance_monthlyattendance_course
                WHERE Course=@course AND Section=@section AND AcademicYear=@year LIMIT 1
                """, ("course", course), ("section", section), ("year", year)).ConfigureAwait(false);
            decimal working = SumMonths(register);
            decimal present = SumMonths(student);
            return new(working, present, Math.Max(0, working - present));
        }

        if (!await LocalQuery.HasColumnAsync(db, "stud_attendance_course", "On_Date").ConfigureAwait(false) ||
            !await LocalQuery.HasColumnAsync(db, "stud_attendance_abscents", "On_Date").ConfigureAwait(false))
            return null;
        var periods = await LocalQuery.ReadAsync(db, """
            SELECT
                (SELECT COUNT(DISTINCT On_Date) FROM stud_attendance_course WHERE Course=@course AND Section=@section) AS working,
                (SELECT COUNT(DISTINCT On_Date) FROM stud_attendance_abscents WHERE Stud_Id=@id) AS absent
            """, ("course", course), ("section", section), ("id", id)).ConfigureAwait(false);
        decimal days = LocalQuery.Amount(periods.Rows[0], "working");
        decimal absent = LocalQuery.Amount(periods.Rows[0], "absent");
        return new(days, Math.Max(0, days - absent), absent);
    }

    private static decimal SumMonths(DataTable table) => table.Rows.Count == 0 ? 0 : Math.Round(
        CultureInfo.InvariantCulture.DateTimeFormat.MonthNames.Where(month => month.Length > 0 && table.Columns.Contains(month))
            .Sum(month => LocalQuery.Amount(table.Rows[0], month)), 2);
}
