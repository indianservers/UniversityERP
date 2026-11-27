using System.Data;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class CollegeFacultyAttendanceAccessData
{
    internal sealed record Permission(string Account, string Department, string AcademicYear, string Section, string Subject);

    internal static Task<Permission[]> LoadAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "college_faculty_attendance_access", "user_id").ConfigureAwait(false) ||
            !await HasColumnAsync(db, "ERP_Users", "id").ConfigureAwait(false) ||
            !await HasColumnAsync(db, "college_subjects", "id").ConfigureAwait(false) ||
            !await HasColumnAsync(db, "college_curricula", "id").ConfigureAwait(false))
        {
            return Array.Empty<Permission>();
        }

        var rows = await ReadAsync(db, """
            SELECT u.username, c.department, g.academic_year, g.section, s.code, s.title
            FROM college_faculty_attendance_access g
            JOIN ERP_Users u ON u.id = g.user_id AND u.role = 'faculty'
            JOIN college_subjects s ON s.id = g.subject_id
            JOIN college_curricula c ON c.id = s.curriculum_id
            ORDER BY u.username, c.department, g.academic_year, g.section, s.code
            """).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new Permission(
            Text(row, "username"), Text(row, "department"), Text(row, "academic_year"),
            Text(row, "section"), $"{Text(row, "code")} · {Text(row, "title")}")).ToArray();
    });
}
