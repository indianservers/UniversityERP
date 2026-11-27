using System.Text.RegularExpressions;

namespace Institute_Management_Software;

internal static class AttendanceAbsenteesShareData
{
    internal sealed record Contact(string Name, string Role, string Mobile, string ParentUsername = "");
    internal sealed record Snapshot(StudentAttendancePeriodData.CalendarStudent[] Students, ILookup<string, Contact> Parents,
        string SchoolName, string SchoolPhone);

    internal static async Task<Snapshot> LoadAsync(string year, DateTime date, string[] courses, string section)
    {
        const int limit = 5000;
        var rows = new List<StudentAttendancePeriodData.CalendarStudent>();
        foreach (string course in courses)
        {
            var scope = new StudentAttendancePeriodData.Scope(course, section, year, date);
            var students = await StudentAttendancePeriodData.LoadCalendarDayAsync(scope, limit).ConfigureAwait(false);
            if (students.Length >= limit)
                throw new InvalidOperationException("This scope exceeds the attendance limit. Select fewer classes.");
            rows.AddRange(students);
        }

        var studentsById = rows.GroupBy(student => student.Id).Select(group => group.Last()).ToArray();
        var ids = studentsById.Where(student => student.Working && student.AbsentCount > 0)
            .Select(student => student.Id).ToArray();
        var school = await LoadSchoolAsync().ConfigureAwait(false);
        return new Snapshot(studentsById, await LoadParentsAsync(ids).ConfigureAwait(false), school.Name, school.Phone);
    }

    private static Task<(string Name, string Phone)> LoadSchoolAsync() => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "school_profile", "school_name").ConfigureAwait(false))
            return ("Institute ERP", "");
        var rows = await LocalQuery.ReadAsync(db, "SELECT * FROM school_profile ORDER BY id LIMIT 1").ConfigureAwait(false);
        if (rows.Rows.Count == 0) return ("Institute ERP", "");
        string name = LocalQuery.Text(rows.Rows[0], "school_name");
        string phone = rows.Columns.Contains("contact_info") ? LocalQuery.Text(rows.Rows[0], "contact_info") : "";
        return (name.Length == 0 ? "Institute ERP" : name, phone);
    });

    private static Task<ILookup<string, Contact>> LoadParentsAsync(string[] ids) => LocalQuery.RunAsync(async db =>
    {
        var contacts = new List<(string Student, Contact Contact)>();
        if (ids.Length == 0 || !await LocalQuery.HasColumnAsync(db, "parent_student_map", "stud_id").ConfigureAwait(false) ||
            !await LocalQuery.HasColumnAsync(db, "parent_details", "username").ConfigureAwait(false))
            return contacts.ToLookup(entry => entry.Student, entry => entry.Contact);

        foreach (var batch in Enumerable.Range(0, (ids.Length + 499) / 500).Select(index => ids.Skip(index * 500).Take(500)))
        {
            var parameters = batch.Select((id, index) => ($"@id{index}", (object)id)).ToArray();
            var records = await LocalQuery.ReadAsync(db, $"""
                SELECT m.stud_id AS MappedStudent, p.* FROM parent_student_map m
                JOIN parent_details p ON p.username=m.parent_username
                WHERE m.stud_id IN ({string.Join(",", parameters.Select(parameter => parameter.Item1))})
                ORDER BY p.username
                """, parameters).ConfigureAwait(false);
            foreach (System.Data.DataRow record in records.Rows)
            {
                string Read(string column) => record.Table.Columns.Contains(column) ? LocalQuery.Text(record, column).Trim() : "";
                bool True(string column) => Read(column) is "1" or "True" or "true";
                bool False(string column) => Read(column) is "0" or "False" or "false";
                if (False("is_active") || True("opt_out") || True("communication_opt_out") ||
                    True("whatsapp_opt_out") || False("whatsapp_consent")) continue;
                string name = string.Join(" ", new[] { Read("first_name"), Read("last_name") }.Where(part => part.Length > 0));
                string role = Read("relationship_type").ToLowerInvariant();
                foreach (string mobile in new[] { Read("mobile1"), Read("mobile2") }.Where(number => number.Length > 0))
                    contacts.Add((Read("MappedStudent"), new Contact(name.Length == 0 ? "Parent" : name,
                        role.Length == 0 ? "parent" : role, mobile, Read("username"))));
            }
        }
        return contacts.ToLookup(entry => entry.Student, entry => entry.Contact);
    });

    internal sealed record HistoryEntry(string StudentId, string Student, string Recipient, string Mobile,
        string Message, string Date, string Status, string CreatedAt, string CreatedBy, string Error);

    internal static Task<HistoryEntry[]> LoadHistoryAsync() => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "mega_communication_queue", "id").ConfigureAwait(false))
            return Array.Empty<HistoryEntry>();
        var recent = await LocalQuery.ReadAsync(db,
            "SELECT * FROM mega_communication_queue ORDER BY id DESC LIMIT 500").ConfigureAwait(false);
        var history = new List<HistoryEntry>();
        foreach (System.Data.DataRow row in recent.Rows)
        {
            string Read(string field) => recent.Columns.Contains(field) ? LocalQuery.Text(row, field) : "";
            if (Read("source_type") != "attendance" && Read("campaign_type") != "attendance") continue;
            history.Add(new HistoryEntry(Read("stud_id"), Read("stud_name"), Read("recipient_name"),
                Read("mobile_number"), Read("rendered_message"), Read("source_ref"), Read("status"),
                Read("created_at"), Read("created_by"), Read("error_message")));
        }
        return history.ToArray();
    });

    internal static Task<DateTime?> LastWorkingDateAsync(DateTime today) => LocalQuery.RunAsync<DateTime?>(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "institute_working_days", "on_date").ConfigureAwait(false)) return null;
        bool scoped = await LocalQuery.HasColumnAsync(db, "institute_working_days", "course").ConfigureAwait(false) &&
            await LocalQuery.HasColumnAsync(db, "institute_working_days", "section").ConfigureAwait(false);
        string scope = scoped ? "AND course='' AND section=''" : "";
        using var query = LocalQuery.Command(db, $"""
            SELECT MAX(on_date) FROM institute_working_days
            WHERE status='working' AND on_date>=@first AND on_date<@today {scope}
            """, ("@first", new DateTime(today.Year, 1, 1)), ("@today", today));
        object? result = await query.ExecuteScalarAsync().ConfigureAwait(false);
        return result is DateTime date ? date : null;
    });

    internal static string NormalizePhone(string raw)
    {
        string phone = Regex.Replace(raw.Trim(), @"[\s().-]", "");
        if (phone.StartsWith("00", StringComparison.Ordinal)) phone = "+" + phone.Substring(2);
        if (!phone.StartsWith("+", StringComparison.Ordinal) && phone.Length == 10) phone = "91" + phone;
        return Regex.IsMatch(phone, @"^\+?[1-9][0-9]{9,14}$") ? phone.TrimStart('+') : "";
    }
}
