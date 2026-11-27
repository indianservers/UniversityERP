using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class CollegeSubjectAttendanceData
{
    internal sealed record Session(long Id, long Curriculum, long Subject, string Year, DateTime Date, int Period, long? Lab,
        string? Section, string Faculty, string Status, string Code, string BatchName, string FacultyName)
    {
        internal string Label => string.Join(" · ", new[] { Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            $"Period {Period}", Code, Section, BatchName.Length == 0 ? FacultyName : BatchName, Status }
            .Where(value => !string.IsNullOrEmpty(value)));
        internal bool Matches(Session current) => (Id, Curriculum, Subject, Year, Date, Period, Lab, Section, Faculty, Status) ==
            (current.Id, current.Curriculum, current.Subject, current.Year, current.Date, current.Period, current.Lab,
                current.Section, current.Faculty, current.Status);
    }

    internal sealed record Student(long Id, string StudentId, string Name, string Section, string Mark);
    internal sealed record Audit(string Date, string Actor, string Event, string Reason);
    internal sealed record Roster(Session Session, Student[] Students, Audit[] History);
    internal static readonly (string Label, string Value)[] Marks = [("Unmarked", ""), ("Present", "present"), ("Absent", "absent"), ("Duty leave", "duty_leave")];

    private const string SessionFields = """
        SELECT t.id,s.curriculum_id,t.subject_id,t.academic_year,t.session_date,t.period,t.lab_batch_id,t.target_section,
            t.faculty_id,t.status,s.code,b.name AS batch_name,f.Faculty_Name AS faculty_name
        FROM college_teaching_sessions t JOIN college_subjects s ON s.id=t.subject_id
        LEFT JOIN college_lab_batches b ON b.id=t.lab_batch_id
        LEFT JOIN faculty f ON CAST(CONVERT(f.Facultyid USING utf8mb4) AS BINARY)=CAST(t.faculty_id AS BINARY)
        """;

    internal static Task<Session[]> LoadSessionsAsync(string year, DateTime? date) => LocalQuery.RunAsync(async db =>
    {
        var args = new (string, object)[] { ("@year", year), ("@date", (object?)date ?? DBNull.Value) };
        string limit = date.HasValue ? "" : " LIMIT 500";
        return (await LocalQuery.ReadAsync(db, SessionFields + """
            
            WHERE t.academic_year=@year AND (@date IS NULL OR t.session_date=@date)
            ORDER BY t.session_date DESC,t.period,t.id
            """ + limit, args).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(ReadSession).ToArray();
    });

    internal static Task<Roster> LoadRosterAsync(Session selected) => LocalQuery.RunAsync(async db =>
    {
        var session = await FindSessionAsync(db, null, selected.Id).ConfigureAwait(false);
        if (!selected.Matches(session)) throw new InvalidOperationException("The teaching session changed. Reload the session before continuing.");
        var students = await ReadStudentsAsync(db, null, session).ConfigureAwait(false);
        var history = (await LocalQuery.ReadAsync(db, """
            SELECT created_at,actor,event,reason FROM college_teaching_audit WHERE target_id=@id
                AND event IN ('session_change','attendance_correction','teaching_links','faculty_attendance')
            ORDER BY id DESC LIMIT 100
            """, ("@id", session.Id)).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row =>
                new Audit(Text(row, "created_at"), Text(row, "actor"), Text(row, "event").Replace('_', ' '), Text(row, "reason"))).ToArray();
        return new Roster(session, students, history);
    });

    internal static Task<Session> SaveAsync(Roster snapshot, IReadOnlyDictionary<long, string> marks, string reason, bool cancel) =>
        LocalQuery.RunAsync(async db =>
        {
            using var transaction = db.BeginTransaction(IsolationLevel.Serializable);
            var session = await FindSessionAsync(db, transaction, snapshot.Session.Id).ConfigureAwait(false);
            if (!snapshot.Session.Matches(session) || (session.Status != "scheduled" && session.Status != "held"))
                throw new InvalidOperationException("The teaching session changed. Reload it before saving attendance.");
            bool correction = session.Status == "held";
            if (cancel && (correction || marks.Count > 0))
                throw new InvalidOperationException("Only a scheduled session can be cancelled.");
            var current = await ReadStudentsAsync(db, transaction, session).ConfigureAwait(false);
            if (!current.SequenceEqual(snapshot.Students))
                throw new InvalidOperationException("The session roster changed. Reload it before saving attendance.");
            if (!cancel && (current.Length == 0 || marks.Count != current.Length ||
                current.Any(student => !marks.TryGetValue(student.Id, out string? mark) || !ValidMark(mark))))
                throw new InvalidOperationException("Mark every registered student in the session roster.");
            reason = reason.Trim();
            if (correction && (reason.Length == 0 || reason.Length > 255))
                throw new InvalidOperationException("Enter a correction reason of up to 255 characters.");

            if (cancel)
                await WriteAsync(db, transaction, "DELETE FROM college_session_attendance WHERE session_id=@id", ("@id", session.Id)).ConfigureAwait(false);
            else if (correction)
                await ApplyCorrectionAsync(db, transaction, session.Id, current, marks, reason).ConfigureAwait(false);
            else
            {
                foreach (var mark in marks)
                    await WriteAsync(db, transaction, """
                        INSERT INTO college_session_attendance(session_id,enrolment_id,status) VALUES (@id,@student,@mark)
                        ON DUPLICATE KEY UPDATE status=@mark
                        """, ("@id", session.Id), ("@student", mark.Key), ("@mark", mark.Value)).ConfigureAwait(false);
            }
            string status = cancel ? "cancelled" : "held";
            if (!correction)
                await WriteAsync(db, transaction, "UPDATE college_teaching_sessions SET status=@status WHERE id=@id",
                    ("@status", status), ("@id", session.Id)).ConfigureAwait(false);
            transaction.Commit();
            return session with { Status = status };
        });

    private static bool ValidMark(string? mark) => mark is "present" or "absent" or "duty_leave";

    private static async Task ApplyCorrectionAsync(MySqlConnection db, MySqlTransaction transaction, long session,
        Student[] current, IReadOnlyDictionary<long, string> marks, string reason)
    {
        var changed = current.Where(student => student.Mark != marks[student.Id]).ToArray();
        if (changed.Length == 0) return;
        foreach (var student in changed)
            await WriteAsync(db, transaction, """
                UPDATE college_session_attendance SET status=@mark WHERE session_id=@id AND enrolment_id=@student
                """, ("@id", session), ("@student", student.Id), ("@mark", marks[student.Id])).ConfigureAwait(false);
        var serializer = new JavaScriptSerializer();
        string details = serializer.Serialize(new
        {
            before = changed.ToDictionary(student => student.Id.ToString(CultureInfo.InvariantCulture), student => student.Mark),
            after = changed.ToDictionary(student => student.Id.ToString(CultureInfo.InvariantCulture), student => marks[student.Id])
        });
        await WriteAsync(db, transaction, """
            INSERT INTO college_teaching_audit(event,target_id,actor,reason,details)
            VALUES ('attendance_correction',@id,@actor,@reason,@details)
            """, ("@id", session), ("@actor", Environment.UserName), ("@reason", reason), ("@details", details)).ConfigureAwait(false);
    }

    private static async Task<Session> FindSessionAsync(MySqlConnection db, MySqlTransaction? transaction, long id)
    {
        string sql = SessionFields + "\nWHERE t.id=@id" + (transaction == null ? "" : " FOR UPDATE");
        var table = await ReadAsync(db, transaction, sql, ("@id", id)).ConfigureAwait(false);
        if (table.Rows.Count == 0) throw new InvalidOperationException("Teaching session no longer exists.");
        return ReadSession(table.Rows[0]);
    }

    private static async Task<Student[]> ReadStudentsAsync(MySqlConnection db, MySqlTransaction? transaction, Session session)
    {
        if (session.Status != "scheduled" && session.Status != "held") return [];
        DataTable records;
        if (session.Status == "held")
            records = await ReadAsync(db, transaction, """
                SELECT e.id,e.student_id,student.Stud_Name,student.Section,a.status FROM college_session_attendance a
                JOIN college_enrolments e ON e.id=a.enrolment_id
                LEFT JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
                WHERE a.session_id=@id ORDER BY e.student_id,e.id
                """, ("@id", session.Id)).ConfigureAwait(false);
        else
            records = await ReadAsync(db, transaction, """
                SELECT e.id,e.student_id,student.Stud_Name,student.Section,a.status FROM college_registrations r
                JOIN college_enrolments e ON e.id=r.enrolment_id
                JOIN studfulldetails student ON CAST(CONVERT(student.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
                LEFT JOIN college_session_attendance a ON a.session_id=@id AND a.enrolment_id=e.id
                WHERE r.subject_id=@subject AND e.academic_year=@year AND e.curriculum_id=@curriculum
                    AND (@lab IS NULL OR r.lab_batch_id=@lab)
                    AND (@section IS NULL OR CAST(student.Section AS BINARY)=CAST(@section AS BINARY))
                ORDER BY e.student_id,e.id
                """, ("@id", session.Id), ("@subject", session.Subject), ("@year", session.Year), ("@curriculum", session.Curriculum),
                ("@lab", (object?)session.Lab ?? DBNull.Value), ("@section", (object?)session.Section ?? DBNull.Value)).ConfigureAwait(false);
        return records.Rows.Cast<DataRow>().Select(row => new Student(Number(row, "id"), Text(row, "student_id"), Text(row, "Stud_Name"),
            Text(row, "Section"), Text(row, "status"))).ToArray();
    }

    private static Session ReadSession(DataRow row) => new(Number(row, "id"), Number(row, "curriculum_id"), Number(row, "subject_id"),
        Text(row, "academic_year"), Convert.ToDateTime(row["session_date"], CultureInfo.InvariantCulture).Date, (int)Number(row, "period"),
        row.IsNull("lab_batch_id") ? null : Number(row, "lab_batch_id"), row.IsNull("target_section") ? null : Text(row, "target_section"),
        Text(row, "faculty_id"), Text(row, "status"), Text(row, "code"), Text(row, "batch_name"), Text(row, "faculty_name"));

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction? transaction, string sql,
        params (string, object)[] args)
    {
        using var command = LocalQuery.Command(db, sql, args);
        command.Transaction = transaction;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var table = new DataTable();
        table.Load(reader);
        return table;
    }

    private static async Task WriteAsync(MySqlConnection db, MySqlTransaction transaction, string sql, params (string, object)[] args)
    {
        using var command = LocalQuery.Command(db, sql, args);
        command.Transaction = transaction;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static string Text(DataRow row, string field) => LocalQuery.Text(row, field);
    private static long Number(DataRow row, string field) => Convert.ToInt64(row[field], CultureInfo.InvariantCulture);
}
