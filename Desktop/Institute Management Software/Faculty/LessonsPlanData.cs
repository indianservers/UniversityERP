using System.Data;
using System.Globalization;

namespace Institute_Management_Software;

internal static partial class LessonsPlanData
{
    internal sealed record Person(string Id, string Name, string Designation);
    internal sealed record Assignment(string Faculty, string Course, string Section);
    internal sealed record Reference(string Year, Person[] Faculty, string[] Courses,
        Assignment[] Assignments, Dictionary<string, string[]> Sections, Dictionary<string, string[]> Subjects, DataTable Timetable);
    internal sealed record Filters(string Faculty, string Course, string Section, string Status, DateTime? From, DateTime? To);
    internal sealed record Board(DataTable Plans, int Today, int Pending, int InProgress, int Complete, int Overdue);

    internal static Task<Reference> ReferenceAsync() => LocalQuery.RunAsync(async db =>
    {
        var faculty = await FacultyManagementData.LoadAsync().ConfigureAwait(false);
        var courses = await LocalQuery.ReadAsync(db, "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course").ConfigureAwait(false);
        var sections = await LocalQuery.ReadAsync(db, "SELECT Course,Section FROM primarydata_sections ORDER BY Course,Section").ConfigureAwait(false);
        var sectionsByCourse = sections.Rows.Cast<DataRow>().Where(row => Text(row, "Course").Length > 0 && Text(row, "Section").Length > 0)
            .GroupBy(row => Text(row, "Course")).ToDictionary(group => group.Key, group => group.Select(row => Text(row, "Section")).Distinct().ToArray());
        using var current = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
        string year = Convert.ToString(await current.ExecuteScalarAsync().ConfigureAwait(false), CultureInfo.InvariantCulture) ?? "";
        var assigned = new List<Assignment>();
        async Task AddAssignments(string table, string key)
        {
            if (!await LocalQuery.HasColumnAsync(db, table, key).ConfigureAwait(false)) return;
            var rows = await LocalQuery.ReadAsync(db, $"""
                SELECT DISTINCT {key} AS FacultyID,Course,Section FROM {table}
                WHERE COALESCE({key},'')<>'' AND COALESCE(Course,'')<>'' AND COALESCE(Section,'')<>''
                """).ConfigureAwait(false);
            assigned.AddRange(rows.Rows.Cast<DataRow>().Select(row => new Assignment(Text(row, "FacultyID"), Text(row, "Course").Trim(), Text(row, "Section").Trim())));
        }
        await AddAssignments("faculty_performance", "FacultyID").ConfigureAwait(false);
        await AddAssignments("courseheads", "Faculty_ID").ConfigureAwait(false);
        var subjects = new List<(string Faculty, string Subject)>();
        foreach (DataRow row in faculty.Rows)
            foreach (string field in new[] { "PrimarySubject", "SecondarySubject", "SubjectSpecialization" })
                subjects.AddRange(Text(row, field).Split(',', ';', '|', '/').Select(subject => (Text(row, "Facultyid"), subject.Trim())));
        if (await LocalQuery.HasColumnAsync(db, "faculty_performance", "SubjectTitle").ConfigureAwait(false))
        {
            var performance = await LocalQuery.ReadAsync(db, "SELECT DISTINCT FacultyID,SubjectTitle FROM faculty_performance").ConfigureAwait(false);
            subjects.AddRange(performance.Rows.Cast<DataRow>().Select(row => (Text(row, "FacultyID"), Text(row, "SubjectTitle").Trim())));
        }
        var byFaculty = subjects.Where(item => item.Faculty.Length > 0 && item.Subject.Length > 0).GroupBy(item => item.Faculty)
            .ToDictionary(group => group.Key, group => group.Select(item => item.Subject).Distinct().OrderBy(subject => subject).ToArray());

        var schedule = new DataTable();
        bool slots = await LocalQuery.HasColumnAsync(db, "timetable2_saved_slots", "class_client_id").ConfigureAwait(false);
        bool classes = await LocalQuery.HasColumnAsync(db, "timetable2_classes", "client_id").ConfigureAwait(false);
        if (slots && classes)
        {
            bool teachers = await LocalQuery.HasColumnAsync(db, "timetable2_teachers", "faculty_ref_id").ConfigureAwait(false);
            string teachersJoin = teachers ? "LEFT JOIN timetable2_teachers t ON t.client_id=s.teacher_id" : "";
            string member = teachers ? "COALESCE(NULLIF(t.faculty_ref_id,''),s.teacher_id)" : "s.teacher_id";
            schedule = await LocalQuery.ReadAsync(db, $"""
                SELECT c.class_name AS Course,c.section_name AS Section,s.day_label AS Day,
                    COALESCE(s.period_index,0)+1 AS Period,s.subject_name AS Subject,s.teacher_name AS Faculty,
                    s.room_name AS Room,{member} AS FacultyID
                FROM timetable2_saved_slots s LEFT JOIN timetable2_classes c ON c.client_id=s.class_client_id
                {teachersJoin} ORDER BY c.class_name,c.section_name,s.day_label,s.period_index LIMIT 300
                """).ConfigureAwait(false);
        }
        return new Reference(year, faculty.Rows.Cast<DataRow>().Select(row =>
                new Person(Text(row, "Facultyid"), Text(row, "FullName"), Text(row, "Designation"))).Where(person => person.Id.Length > 0).ToArray(),
            courses.Rows.Cast<DataRow>().Select(row => Text(row, "Course")).Where(value => value.Length > 0).ToArray(),
            assigned.Distinct().ToArray(), sectionsByCourse, byFaculty, schedule);
    });

    internal static Task<Board> PlansAsync(Filters filter, DateTime date) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "lesson_plan_master", "id").ConfigureAwait(false))
            return new Board(new DataTable(), 0, 0, 0, 0, 0);
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT * FROM lesson_plan_master
            WHERE (@faculty='' OR FacultyID=@faculty) AND (@course='' OR Course=@course) AND (@section='' OR Section=@section)
              AND (@state='' OR ExecutionStatus=@state) AND (@first='' OR LessonDate>=@first) AND (@last='' OR LessonDate<=@last)
            ORDER BY LessonDate DESC,Course,Section,PeriodNo,id DESC
            """, ("faculty", filter.Faculty), ("course", filter.Course), ("section", filter.Section), ("state", filter.Status),
            ("first", DateKey(filter.From)), ("last", DateKey(filter.To))).ConfigureAwait(false);
        string today = DateKey(date);
        var data = rows.Rows.Cast<DataRow>().ToArray();
        string Status(DataRow row) => Text(row, "ExecutionStatus") is { Length: > 0 } state ? state : "pending";
        return new Board(rows, data.Count(row => Text(row, "LessonDate") == today), data.Count(row => Status(row) == "pending"),
            data.Count(row => Status(row) == "in_progress"), data.Count(row => Status(row) == "completed"),
            data.Count(row => string.CompareOrdinal(Text(row, "LessonDate"), today) < 0 && Status(row) is not ("completed" or "skipped" or "cancelled")));
    });

    internal static Task<DataTable> HistoryAsync(int id) => LocalQuery.RunAsync(async db =>
        await LocalQuery.HasColumnAsync(db, "lesson_plan_execution_log", "LessonPlanID").ConfigureAwait(false)
            ? await LocalQuery.ReadAsync(db, "SELECT * FROM lesson_plan_execution_log WHERE LessonPlanID=@id ORDER BY LoggedAt DESC,id DESC",
                ("id", id)).ConfigureAwait(false) : new DataTable());

    internal static string Text(DataRow row, string column) => row.Table.Columns.Contains(column) ? LocalQuery.Text(row, column) : "";
    private static string DateKey(DateTime? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
}
