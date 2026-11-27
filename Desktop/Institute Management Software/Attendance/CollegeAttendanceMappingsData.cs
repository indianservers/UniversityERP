using System.Data;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class CollegeAttendanceMappingsData
{
    internal sealed record Mapping(string Account, string Responsibility, string Scope, string Source);

    internal static Task<Mapping[]> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        var mappings = new List<Mapping>();
        if (!await LocalQuery.HasColumnAsync(db, "ERP_Users", "id").ConfigureAwait(false))
            return mappings.ToArray();

        if (await LocalQuery.HasColumnAsync(db, "college_attendance_oversight", "user_id").ConfigureAwait(false))
        {
            bool hasCurricula = await LocalQuery.HasColumnAsync(db, "college_curricula", "id").ConfigureAwait(false);
            bool hasStudents = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Stud_Name").ConfigureAwait(false);
            string curriculumLabel = hasCurricula
                ? "CONCAT_WS(' · ', NULLIF(c.department, ''), NULLIF(c.programme, ''), NULLIF(c.batch, ''), NULLIF(c.regulation, ''))"
                : "NULL";
            string curriculumJoin = hasCurricula ? "LEFT JOIN college_curricula c ON c.id = g.curriculum_id" : "";
            string studentName = hasStudents ? "s.Stud_Name" : "NULL";
            string studentJoin = hasStudents
                ? """
                  LEFT JOIN studfulldetails s ON g.scope_type = 'mentor'
                    AND CAST(s.Stud_ID AS BINARY) = CAST(g.target AS BINARY)
                  """
                : "";
            var assigned = await LocalQuery.ReadAsync(db, $"""
                SELECT u.username, g.scope_type, g.academic_year, g.target,
                    {curriculumLabel} AS curriculum, {studentName} AS student_name
                FROM college_attendance_oversight g
                JOIN ERP_Users u ON u.id = g.user_id
                {curriculumJoin}
                {studentJoin}
                ORDER BY u.username, g.scope_type, g.academic_year, g.target
                """).ConfigureAwait(false);
            foreach (DataRow row in assigned.Rows)
            {
                string target = Text(row, "target");
                string curriculum = Text(row, "curriculum");
                string name = Text(row, "student_name");
                (string responsibility, string scope) = Text(row, "scope_type") switch
                {
                    "principal" => ("Principal", "All college students"),
                    "hod" => ("Head of department", target),
                    "class_teacher" => ("Class teacher", $"{(row.IsNull("curriculum") ? "—" : curriculum)} · {Text(row, "academic_year")} · Section {target}"),
                    "mentor" => ("Mentor", name.Length > 0 ? $"{target} · {name}" : target),
                    var kind => (kind, target)
                };
                mappings.Add(new Mapping(Text(row, "username"), responsibility, scope, "Attendance mapping"));
            }
        }

        if (await LocalQuery.HasColumnAsync(db, "college_portal_access", "user_id").ConfigureAwait(false))
        {
            var portal = await LocalQuery.ReadAsync(db, """
                SELECT u.username, p.scope AS department
                FROM college_portal_access p
                JOIN ERP_Users u ON u.id = p.user_id AND u.role = 'college_hod'
                WHERE p.role = 'college_hod'
                ORDER BY u.username, p.scope
                """).ConfigureAwait(false);
            foreach (DataRow row in portal.Rows)
                mappings.Add(new Mapping(Text(row, "username"), "Head of department",
                    Text(row, "department"), "College portal assignment"));
        }

        return mappings.ToArray();
    });
}
