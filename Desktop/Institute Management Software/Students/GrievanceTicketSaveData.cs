using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class GrievanceTicketSaveData
{
    internal static Task SaveAsync(int? id, Dictionary<string, string> values) =>
        LocalQuery.RunAsync(async db =>
        {
            string Field(string name, string fallback = "") =>
                values.TryGetValue(name, out var value) && !string.IsNullOrWhiteSpace(value) ? value.Trim() : fallback;

            string title = Field("title");
            if (title.Length is 0 or > 180)
                throw new InvalidOperationException("Enter a title of 1 to 180 characters.");
            string student = Field("stud_id");
            string parent = Field("parent_username");
            string assignee = Field("assigned_to");
            string resolution = Field("resolution_notes");
            string status = Field("status", "open");
            if (status is not ("open" or "in_progress" or "resolved" or "closed"))
                throw new InvalidOperationException("Select an active ticket status.");

            object followUp = NormalizeDate(Field("follow_up_date"));
            object due = NormalizeDate(Field("due_date"));
            object filed = NormalizeDate(Field("date_filed"));

            await EnsureSchemaAsync(db).ConfigureAwait(false);
            await EnsureGrievanceNotificationTables(db, parent.Length != 0).ConfigureAwait(false);
            using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);

            if (id.HasValue)
            {
                using var lookup = LocalQuery.Command(db,
                    "SELECT stud_id,status FROM grievance_tickets WHERE id=@id FOR UPDATE", ("id", id.Value));
                lookup.Transaction = tx;
                using var current = await lookup.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await current.ReadAsync().ConfigureAwait(false))
                    throw new InvalidOperationException("Ticket not found.");
                if (!current.IsDBNull(1) && current.GetString(1) == "archived")
                    throw new InvalidOperationException("Restore this ticket before editing.");
                if (student.Length == 0 && !current.IsDBNull(0)) student = current.GetString(0).Trim();
            }

            string course = "", section = "";
            if (student.Length != 0)
            {
                using var lookup = LocalQuery.Command(db,
                    "SELECT Course,Section FROM studfulldetails WHERE Stud_ID=@student LIMIT 1", ("student", student));
                lookup.Transaction = tx;
                using var studentRow = await lookup.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await studentRow.ReadAsync().ConfigureAwait(false))
                    throw new InvalidOperationException("Student not found.");
                course = studentRow.IsDBNull(0) ? "" : studentRow.GetString(0);
                section = studentRow.IsDBNull(1) ? "" : studentRow.GetString(1);
            }

            (string Name, object Value)[] fields =
            [
                ("stud_id", student), ("parent_username", parent), ("course", course), ("section", section),
                ("complainant_name", Field("complainant_name")), ("complainant_type", Field("complainant_type", "student")),
                ("category", Field("category")), ("priority", Field("priority", "medium")), ("title", title),
                ("description", Field("description")), ("assigned_to", assignee), ("status", status),
                ("source_channel", Field("source_channel", "manual")), ("resolution_notes", resolution),
                ("resolved_at", status is "resolved" or "closed" ? DateTime.Now : DBNull.Value),
                ("sub_category", Field("sub_category")), ("department", Field("department")),
                ("internal_notes", Field("internal_notes")), ("follow_up_date", followUp), ("due_date", due), ("date_filed", filed),
                ("escalation_level", Field("escalation_level")), ("closure_reason", Field("closure_reason"))
            ];
            string sql = id.HasValue
                ? $"UPDATE grievance_tickets SET {string.Join(",", fields.Select(field => $"{field.Name}=@{field.Name}"))} WHERE id=@id"
                : $"INSERT INTO grievance_tickets ({string.Join(",", fields.Select(field => field.Name))}) VALUES ({string.Join(",", fields.Select(field => "@" + field.Name))})";
            using var save = LocalQuery.Command(db, sql, id.HasValue ? [.. fields, ("id", id.Value)] : fields);
            save.Transaction = tx;
            await save.ExecuteNonQueryAsync().ConfigureAwait(false);
            await AddGrievanceNotifications(tx, student, parent, title, status, assignee,
                id.HasValue && status == "resolved" ? resolution : "").ConfigureAwait(false);
            tx.Commit();
            return true;
        });

    internal static async Task EnsureGrievanceNotificationTables(MySqlConnection db, bool hasParent)
    {
        using var school = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS School_Notifications (
                id INT AUTO_INCREMENT PRIMARY KEY, sender_id INT DEFAULT 1, message TEXT,
                target_type ENUM('all','class','section','student','category') DEFAULT 'all',
                target_value VARCHAR(255), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                is_active BOOLEAN DEFAULT 1, parent_username VARCHAR(50), stud_id VARCHAR(50)
            ) ENGINE=InnoDB
            """);
        await school.ExecuteNonQueryAsync().ConfigureAwait(false);
        if (!hasParent) return;

        using var parent = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS Parent_Notifications (
                id INT AUTO_INCREMENT PRIMARY KEY, sender_id INT DEFAULT 1, message TEXT,
                recipient_type VARCHAR(50), recipient_value VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, is_active BOOLEAN DEFAULT 1
            ) ENGINE=InnoDB
            """);
        await parent.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    internal static async Task AddGrievanceNotifications(MySqlTransaction tx, string student, string parent,
        string title, string status, string assignee, string resolution)
    {
        string message = $"Grievance '{title}' is now {status}.";
        if (assignee.Length > 0) message += $" Assigned to {assignee}.";
        if (resolution.Length > 0) message += $" Resolution: {resolution.Substring(0, Math.Min(resolution.Length, 180))}";

        if (student.Length > 0)
        {
            using var notice = LocalQuery.Command(tx.Connection, """
                INSERT INTO School_Notifications (sender_id,stud_id,message,target_type,target_value,is_active)
                VALUES (1,@student,@message,'student',@student,1)
                """, ("student", student), ("message", message));
            notice.Transaction = tx;
            await notice.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        if (parent.Length > 0)
        {
            using var notice = LocalQuery.Command(tx.Connection, """
                INSERT INTO Parent_Notifications (sender_id,message,recipient_type,recipient_value,is_active)
                VALUES (1,@message,'parent_username',@parent,1)
                """, ("parent", parent), ("message", message));
            notice.Transaction = tx;
            await notice.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    private static object NormalizeDate(string value)
    {
        if (value.Length == 0) return DBNull.Value;
        if (DateTime.TryParseExact(value, ["yyyy-MM-dd", "yyyy-M-d", "d-M-yyyy", "d/M/yyyy"],
            CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            return date.Date;
        throw new InvalidOperationException($"Invalid date '{value}'. Use YYYY-MM-DD.");
    }

    internal static async Task EnsureSchemaAsync(MySqlConnection db)
    {
        if (!await LocalQuery.HasColumnAsync(db, "grievance_tickets", "id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS grievance_tickets (
                    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    stud_id VARCHAR(45) DEFAULT NULL,
                    parent_username VARCHAR(90) DEFAULT NULL,
                    course VARCHAR(60) DEFAULT NULL,
                    section VARCHAR(30) DEFAULT NULL,
                    complainant_name VARCHAR(180) DEFAULT NULL,
                    complainant_type VARCHAR(40) DEFAULT 'student',
                    category VARCHAR(90) DEFAULT NULL,
                    priority VARCHAR(30) DEFAULT 'medium',
                    title VARCHAR(180) NOT NULL,
                    description TEXT,
                    assigned_to VARCHAR(180) DEFAULT NULL,
                    status VARCHAR(40) DEFAULT 'open',
                    source_channel VARCHAR(40) DEFAULT 'manual',
                    resolution_notes TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    resolved_at TIMESTAMP NULL DEFAULT NULL,
                    sub_category VARCHAR(90) DEFAULT NULL,
                    department VARCHAR(90) DEFAULT NULL,
                    internal_notes TEXT,
                    follow_up_date DATE DEFAULT NULL,
                    due_date DATE DEFAULT NULL,
                    date_filed DATE DEFAULT NULL,
                    escalation_level VARCHAR(40) DEFAULT NULL,
                    closure_reason VARCHAR(120) DEFAULT NULL,
                    archived_at TIMESTAMP NULL DEFAULT NULL,
                    KEY idx_grievance_student (stud_id,status),
                    KEY idx_grievance_status (status,priority,category),
                    KEY idx_grievance_assignee (assigned_to,status)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        foreach (var (column, definition) in new[]
        {
            ("sub_category", "VARCHAR(90) DEFAULT NULL"), ("department", "VARCHAR(90) DEFAULT NULL"),
            ("internal_notes", "TEXT"), ("follow_up_date", "DATE DEFAULT NULL"), ("due_date", "DATE DEFAULT NULL"),
            ("date_filed", "DATE DEFAULT NULL"), ("escalation_level", "VARCHAR(40) DEFAULT NULL"),
            ("closure_reason", "VARCHAR(120) DEFAULT NULL"), ("archived_at", "TIMESTAMP NULL DEFAULT NULL")
        })
        {
            if (await LocalQuery.HasColumnAsync(db, "grievance_tickets", column).ConfigureAwait(false)) continue;
            using var alter = LocalQuery.Command(db, $"ALTER TABLE grievance_tickets ADD COLUMN {column} {definition}");
            try { await alter.ExecuteNonQueryAsync().ConfigureAwait(false); }
            catch (MySqlException error) when (error.Number == 1060) { }
        }
    }
}
