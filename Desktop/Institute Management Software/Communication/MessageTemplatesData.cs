using MySql.Data.MySqlClient;
using System.Data;

namespace Institute_Management_Software;

internal static class MessageTemplatesData
{
    internal sealed record Template(long Id, string Name, string Channel, string Subject, string Body,
        string PlaceholderNotes, string Notes, bool Active, DateTime? UpdatedAt)
    {
        public string Status => Active ? "Active" : "Inactive";
    }

    internal static Task<Template[]> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        await EnsureTableAsync(db).ConfigureAwait(false);
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT id, template_name, channel_type, subject_line, body_text, placeholders_text, notes, is_active, updated_at
            FROM message_templates ORDER BY updated_at DESC, created_at DESC, id DESC, template_name ASC
            """).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new Template(Convert.ToInt64(row["id"]),
            LocalQuery.Text(row, "template_name"), Channel(LocalQuery.Text(row, "channel_type")),
            LocalQuery.Text(row, "subject_line"), LocalQuery.Text(row, "body_text"),
            LocalQuery.Text(row, "placeholders_text"), LocalQuery.Text(row, "notes"),
            !row.IsNull("is_active") && Convert.ToBoolean(row["is_active"]),
            row["updated_at"] as DateTime?)).ToArray();
    });

    internal static Task<long> SaveAsync(Template template)
    {
        if (string.IsNullOrWhiteSpace(template.Name))
            throw new InvalidOperationException("Template name is required.");
        return LocalQuery.RunAsync(async db =>
        {
            await EnsureTableAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction();
            if (template.Id > 0)
            {
                using var exists = LocalQuery.Command(db, "SELECT id FROM message_templates WHERE id=@id FOR UPDATE", ("id", template.Id));
                exists.Transaction = transaction;
                if (await exists.ExecuteScalarAsync().ConfigureAwait(false) == null)
                    throw new InvalidOperationException("Message template not found.");
            }

            const string insert = """
                INSERT INTO message_templates
                    (template_name, channel_type, subject_line, body_text, placeholders_text, notes, is_active)
                VALUES (@name,@channel,@subject,@body,@placeholders,@notes,@active)
                """;
            const string update = """
                UPDATE message_templates
                SET template_name=@name, channel_type=@channel, subject_line=@subject, body_text=@body,
                    placeholders_text=@placeholders, notes=@notes, is_active=@active
                WHERE id=@id
                """;
            using var command = LocalQuery.Command(db, template.Id > 0 ? update : insert,
                ("id", template.Id), ("name", template.Name.Trim()), ("channel", Channel(template.Channel)),
                ("subject", template.Subject.Trim()), ("body", template.Body),
                ("placeholders", template.PlaceholderNotes.Trim()), ("notes", template.Notes.Trim()), ("active", template.Active));
            command.Transaction = transaction;
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            long savedId = template.Id > 0 ? template.Id : command.LastInsertedId;
            transaction.Commit();
            return savedId;
        });
    }

    internal static Task DeleteAsync(long id) => LocalQuery.RunAsync(async db =>
    {
        using var command = LocalQuery.Command(db, "DELETE FROM message_templates WHERE id=@id", ("id", id));
        if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) == 0)
            throw new InvalidOperationException("Message template not found.");
        return true;
    });

    private static string Channel(string value) => string.IsNullOrWhiteSpace(value) ? "multichannel" : value.Trim();

    private static async Task EnsureTableAsync(MySqlConnection db)
    {
        const string metadata = """
            SELECT COLUMN_NAME, CHARACTER_SET_NAME FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_templates'
            """;
        var columns = await LocalQuery.ReadAsync(db, metadata).ConfigureAwait(false);
        if (columns.Rows.Count == 0)
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS message_templates (
                    id INT NOT NULL AUTO_INCREMENT, template_name VARCHAR(180) NOT NULL,
                    channel_type VARCHAR(40) DEFAULT 'multichannel', subject_line VARCHAR(255) DEFAULT NULL,
                    body_text MEDIUMTEXT, placeholders_text TEXT, notes VARCHAR(500) DEFAULT NULL,
                    is_active TINYINT(1) DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
            columns = await LocalQuery.ReadAsync(db, metadata).ConfigureAwait(false);
        }

        if (columns.Rows.Cast<DataRow>().Any(row => !row.IsNull("CHARACTER_SET_NAME") &&
            !string.Equals(LocalQuery.Text(row, "CHARACTER_SET_NAME"), "utf8mb4", StringComparison.OrdinalIgnoreCase)))
        {
            using var unicode = LocalQuery.Command(db,
                "ALTER TABLE message_templates CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            await unicode.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        var installed = new HashSet<string>(columns.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "COLUMN_NAME")),
            StringComparer.OrdinalIgnoreCase);
        foreach (var (column, definition) in new (string, string)[]
        {
            ("template_name", "VARCHAR(180) NOT NULL"), ("channel_type", "VARCHAR(40) DEFAULT 'multichannel'"),
            ("subject_line", "VARCHAR(255) DEFAULT NULL"), ("body_text", "MEDIUMTEXT"), ("placeholders_text", "TEXT"),
            ("notes", "VARCHAR(500) DEFAULT NULL"), ("is_active", "TINYINT(1) DEFAULT 1"),
            ("created_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP"),
            ("updated_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP")
        })
        {
            if (installed.Contains(column)) continue;
            using var add = LocalQuery.Command(db, $"ALTER TABLE message_templates ADD COLUMN `{column}` {definition}");
            try
            {
                await add.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            catch (MySqlException error) when (error.Number == 1060)
            {
                // A concurrent template editor already added this column.
            }
        }
    }
}
