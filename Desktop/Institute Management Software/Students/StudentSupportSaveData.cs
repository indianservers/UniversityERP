using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentSupportSaveData
{
    internal static Task SaveAsync(int? recordId, int? version, Dictionary<string, object> fields) =>
        LocalQuery.RunAsync(async db =>
        {
            string student = Required(fields, "stud_id", "Student", 45);
            Required(fields, "title", "Title", 180);
            string teacher = Required(fields, "teacher", "Teacher", 180);
            string kind = Value(fields, "kind");
            string status = Value(fields, "status");
            string? localTime = null;
            string? start = null;
            string? end = null;
            DateTime date = DateTime.ParseExact(Value(fields, "meeting_date"), "yyyy-MM-dd", CultureInfo.InvariantCulture);
            string timeText = Value(fields, "start_time");
            if (timeText.Length != 0)
            {
                if (!TimeSpan.TryParseExact(timeText, new[] { @"hh\:mm", @"hh\:mm\:ss" }, CultureInfo.InvariantCulture, out var time)
                    || time.Seconds != 0)
                    throw new InvalidOperationException("Use school local time in HH:MM format");
                if (!int.TryParse(Value(fields, "duration_minutes"), out int duration) || duration < 5 || duration > 240)
                    throw new InvalidOperationException("Duration must be 5 to 240 minutes");
                var finish = time.Add(TimeSpan.FromMinutes(duration));
                if (finish >= TimeSpan.FromDays(1))
                    throw new InvalidOperationException("Meeting must finish before midnight");
                localTime = time.ToString(@"hh\:mm\:ss", CultureInfo.InvariantCulture);
                if (kind == "meeting")
                {
                    start = localTime;
                    end = finish.ToString(@"hh\:mm\:ss", CultureInfo.InvariantCulture);
                }
            }
            if (string.IsNullOrWhiteSpace(Value(fields, "acknowledged_by")) != (Value(fields, "acknowledged_on").Length == 0))
                throw new InvalidOperationException("Parent acknowledgement requires both a name and date");
            if (status == "absent" && Value(fields, "attendance") == "present")
                throw new InvalidOperationException("Absent meetings cannot have present attendance");

            await EnsureSchemaAsync(db).ConfigureAwait(false);
            using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
            if (!await HasRowAsync(tx, "SELECT 1 FROM studfulldetails WHERE Stud_ID=@student LIMIT 1", ("student", student)).ConfigureAwait(false))
                throw new InvalidOperationException("Student not found");

            int nextVersion = 1;
            int? existingGrievance = null;
            if (recordId.HasValue)
            {
                using var read = Command(tx, "SELECT version, archived_at, deleted_at, grievance_id FROM student_support_records WHERE id=@id FOR UPDATE", ("id", recordId.Value));
                using var reader = await read.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                    throw new InvalidOperationException("Support record not found");
                nextVersion = reader.GetInt32(0) + 1;
                if (version != nextVersion - 1)
                    throw new InvalidOperationException("Record changed. Reload it before saving to preserve the latest changes.");
                if (!reader.IsDBNull(1) || !reader.IsDBNull(2))
                    throw new InvalidOperationException("Restore this record before editing");
                existingGrievance = reader.IsDBNull(3) ? null : reader.GetInt32(3);
            }

            object grievance = DBNull.Value;
            string grievanceText = Value(fields, "grievance_id");
            if (grievanceText.Length != 0)
            {
                if (!int.TryParse(grievanceText, out int grievanceId) || grievanceId <= 0 ||
                    !await HasTableAsync(tx, "grievance_tickets").ConfigureAwait(false))
                    throw new InvalidOperationException("Linked grievance must belong to this student");
                using var ticket = Command(tx, """
                    SELECT COALESCE(status,'open') FROM grievance_tickets
                    WHERE id=@id AND stud_id=@student FOR UPDATE
                    """, ("id", grievanceId), ("student", student));
                var ticketStatus = await ticket.ExecuteScalarAsync().ConfigureAwait(false);
                if (ticketStatus == null)
                    throw new InvalidOperationException("Linked grievance must belong to this student");
                if (Convert.ToString(ticketStatus) == "archived" && existingGrievance != grievanceId)
                    throw new InvalidOperationException("The selected grievance was archived. Choose an active grievance.");
                grievance = grievanceId;
            }

            foreach (var action in Entries(fields, "actions", 50))
            {
                Required(action, "text", "Action", 1000);
                Required(action, "owner", "Owner", 180);
                if (Value(action, "status") == "completed" && string.IsNullOrWhiteSpace(Value(action, "outcome")))
                    throw new InvalidOperationException("Completed actions require an outcome");
                string target = Value(action, "owner_username").Trim();
                if (target.Length == 0) continue;
                string role = Value(action, "owner_role");
                if (role == "teacher" && !target.Equals(teacher, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Teacher actions must be assigned to the meeting teacher");
                if (role == "parent" && (!await HasTableAsync(tx, "Parent_Student_Map").ConfigureAwait(false) ||
                    !await HasRowAsync(tx, "SELECT 1 FROM Parent_Student_Map WHERE parent_username=@username AND stud_id=@student LIMIT 1",
                    ("username", target), ("student", student)).ConfigureAwait(false)))
                    throw new InvalidOperationException("Parent action owner must be linked to this student");
            }
            foreach (var contact in Entries(fields, "contacts", 100))
                Required(contact, "notes", "Contact notes", 4000);

            if (start != null && end != null && status is ("scheduled" or "rescheduled"))
                await CheckSlotAsync(tx, teacher, date, start, end, recordId).ConfigureAwait(false);

            var details = new Dictionary<string, object>(fields);
            details.Remove("version");
            details["start_time"] = localTime!;
            var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            const string actor = "Desktop operator";
            string sql = recordId.HasValue ? """
                UPDATE student_support_records SET stud_id=@student,kind=@kind,teacher=@teacher,meeting_date=@date,
                    status=@status,grievance_id=@grievance,details=@details,updated_by=@actor,start_at=@start,end_at=@end,
                    version=version+1,notes_revision=notes_revision+1 WHERE id=@id
                """ : """
                INSERT INTO student_support_records
                    (stud_id,kind,teacher,meeting_date,status,grievance_id,details,updated_by,start_at,end_at,created_by)
                VALUES (@student,@kind,@teacher,@date,@status,@grievance,@details,@actor,@start,@end,@actor)
                """;
            using var write = Command(tx, sql, ("student", student), ("kind", kind), ("teacher", teacher),
                ("date", date), ("status", status), ("grievance", grievance), ("details", json.Serialize(details)),
                ("actor", actor), ("start", (object?)start ?? DBNull.Value), ("end", (object?)end ?? DBNull.Value),
                ("id", recordId ?? 0));
            await write.ExecuteNonQueryAsync().ConfigureAwait(false);

            details["version"] = nextVersion;
            using var history = Command(tx, """
                INSERT INTO student_support_history (record_id,action,actor,snapshot)
                VALUES (@id,@action,@actor,@snapshot)
                """, ("id", recordId ?? write.LastInsertedId), ("action", recordId.HasValue ? "updated" : "created"),
                ("actor", actor), ("snapshot", json.Serialize(details)));
            await history.ExecuteNonQueryAsync().ConfigureAwait(false);
            tx.Commit();
            return true;
        });

    internal static async Task CheckSlotAsync(MySqlTransaction tx, string teacher, DateTime date, string start, string end, int? recordId)
    {
        using var day = Command(tx, """
            INSERT IGNORE INTO student_support_day_locks (teacher,meeting_date) VALUES (@teacher,@date)
            """, ("teacher", teacher), ("date", date));
        await day.ExecuteNonQueryAsync().ConfigureAwait(false);
        day.CommandText = "SELECT teacher FROM student_support_day_locks WHERE teacher=@teacher AND meeting_date=@date FOR UPDATE";
        await day.ExecuteScalarAsync().ConfigureAwait(false);

        if (await HasRowAsync(tx, """
            SELECT 1 FROM student_support_records WHERE teacher=@teacher AND meeting_date=@date
              AND kind='meeting' AND status IN ('scheduled','rescheduled')
              AND deleted_at IS NULL AND archived_at IS NULL
              AND start_at < @end AND end_at > @start AND id <> @id LIMIT 1
            """, ("teacher", teacher), ("date", date), ("end", end), ("start", start), ("id", recordId ?? 0)).ConfigureAwait(false))
            throw new InvalidOperationException("Teacher already has a meeting in this time slot");
    }

    internal static async Task EnsureSchemaAsync(MySqlConnection db)
    {
        using var records = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS student_support_records (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                stud_id VARCHAR(45) NOT NULL,
                kind VARCHAR(20) NOT NULL,
                teacher VARCHAR(180) NOT NULL,
                meeting_date DATE NOT NULL,
                status VARCHAR(30) NOT NULL,
                grievance_id INT DEFAULT NULL,
                details LONGTEXT NOT NULL,
                created_by VARCHAR(180) NOT NULL,
                updated_by VARCHAR(180) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                version INT NOT NULL DEFAULT 1,
                start_at TIME DEFAULT NULL,
                end_at TIME DEFAULT NULL,
                archived_at TIMESTAMP NULL DEFAULT NULL,
                deleted_at TIMESTAMP NULL DEFAULT NULL,
                notes_revision INT NOT NULL DEFAULT 1,
                KEY idx_support_student (stud_id, meeting_date),
                KEY idx_support_teacher (teacher, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await records.ExecuteNonQueryAsync().ConfigureAwait(false);

        foreach (var (column, definition) in new[]
        {
            ("version", "INT NOT NULL DEFAULT 1"), ("start_at", "TIME DEFAULT NULL"),
            ("end_at", "TIME DEFAULT NULL"), ("archived_at", "TIMESTAMP NULL DEFAULT NULL"),
            ("deleted_at", "TIMESTAMP NULL DEFAULT NULL"), ("notes_revision", "INT NOT NULL DEFAULT 1")
        })
        {
            if (await LocalQuery.HasColumnAsync(db, "student_support_records", column).ConfigureAwait(false)) continue;
            using var alter = LocalQuery.Command(db, $"ALTER TABLE student_support_records ADD COLUMN {column} {definition}");
            try { await alter.ExecuteNonQueryAsync().ConfigureAwait(false); }
            catch (MySqlException error) when (error.Number == 1060) { }
        }

        using var history = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS student_support_history (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                record_id INT NOT NULL,
                action VARCHAR(30) NOT NULL,
                actor VARCHAR(180) NOT NULL,
                snapshot LONGTEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                KEY idx_support_history (record_id, id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await history.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var slots = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS student_support_day_locks (
                teacher VARCHAR(180) NOT NULL,
                meeting_date DATE NOT NULL,
                PRIMARY KEY (teacher, meeting_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await slots.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static IEnumerable<Dictionary<string, object>> Entries(Dictionary<string, object> fields, string key, int limit)
    {
        if (!fields.TryGetValue(key, out var raw) || raw is not IEnumerable<Dictionary<string, object>> entries) return [];
        var result = entries.ToArray();
        if (result.Length > limit) throw new InvalidOperationException($"Add at most {limit} {key}");
        return result;
    }

    private static string Required(Dictionary<string, object> fields, string key, string label, int maximum)
    {
        string value = Value(fields, key).Trim();
        if (value.Length == 0 || value.Length > maximum)
            throw new InvalidOperationException($"{label} requires 1 to {maximum} characters");
        return value;
    }

    private static string Value(Dictionary<string, object> fields, string key) =>
        fields.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private static MySqlCommand Command(MySqlTransaction tx, string sql, params (string Name, object Value)[] values)
    {
        var command = LocalQuery.Command(tx.Connection, sql, values);
        command.Transaction = tx;
        return command;
    }

    private static Task<bool> HasTableAsync(MySqlTransaction tx, string name) => HasRowAsync(tx, """
        SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=@name LIMIT 1
        """, ("name", name));

    private static async Task<bool> HasRowAsync(MySqlTransaction tx, string sql, params (string Name, object Value)[] values)
    {
        using var command = Command(tx, sql, values);
        return await command.ExecuteScalarAsync().ConfigureAwait(false) != null;
    }
}
