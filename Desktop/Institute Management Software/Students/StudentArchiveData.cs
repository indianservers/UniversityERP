using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentArchiveData
{
    private const string ArchiveTable = "deleted_student_archive";
    private const string StudentTable = "studfulldetails";
    private static readonly string[] MarksTables = ["marks_entry_state", "marks_entry_history", "marks_correction_requests"];
    private sealed record Table(string Name, string Engine, string[] Columns, string[] StudentKeys);
    internal sealed record Archive(long Id, string StudentId);
    internal sealed record Recovery(long Id, string StudentId, string Name, DateTime DeletedAt);

    internal static Task<Recovery?> FindRecoveryAsync(string studentId) => LocalQuery.RunAsync<Recovery?>(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, ArchiveTable, "Archive_ID").ConfigureAwait(false)) return null;
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT Archive_ID, Stud_ID, Stud_Name, Deleted_At
            FROM deleted_student_archive WHERE Stud_ID=@id AND Is_Restored=0
            ORDER BY Archive_ID DESC LIMIT 1
            """, ("@id", studentId)).ConfigureAwait(false);
        if (rows.Rows.Count == 0) return null;
        var row = rows.Rows[0];
        return new Recovery(Convert.ToInt64(row["Archive_ID"]), LocalQuery.Text(row, "Stud_ID"), LocalQuery.Text(row, "Stud_Name"),
            Convert.ToDateTime(row["Deleted_At"]));
    });

    internal static Task<Archive> ArchiveAsync(string id) => LocalQuery.RunAsync(async db =>
    {
        await EnsureArchiveAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        using var student = Command(db, tx, "SELECT Stud_Name FROM studfulldetails WHERE Stud_ID=@id FOR UPDATE", ("@id", id));
        object? name = await student.ExecuteScalarAsync().ConfigureAwait(false);
        if (name == null) throw new InvalidOperationException("Student not found.");
        var tables = await DiscoverAsync(db, tx).ConfigureAwait(false);
        var payload = new Dictionary<string, object>();
        var affected = new Dictionary<string, (string Predicate, int Count)>();
        string? marks = tables.Keys.FirstOrDefault(key => key.Equals("exams_marks", StringComparison.OrdinalIgnoreCase));
        foreach (var table in tables.Values)
        {
            string? predicate = table.StudentKeys.Length == 0 ? null : string.Join(" OR ", table.StudentKeys.Select(key => $"{Quote(key)}=@id"));
            if (marks != null && MarksTables.Contains(table.Name, StringComparer.OrdinalIgnoreCase))
            {
                string dependency = $"marks_id IN (SELECT ID FROM {Quote(marks)} WHERE Stud_ID=@id)";
                predicate = predicate == null ? dependency : $"({predicate}) OR {dependency}";
            }
            if (predicate == null) continue;
            using var read = Command(db, tx, $"SELECT * FROM {Quote(table.Name)} WHERE {predicate} FOR UPDATE", ("@id", id));
            var rows = await ReadAsync(read).ConfigureAwait(false);
            if (rows.Rows.Count == 0) continue;
            RequireTransactional(table);
            var snapshot = rows.Rows.Cast<DataRow>().Select(row => table.Columns.ToDictionary(column => column, column => Encode(row[column]))).ToArray();
            payload.Add(table.Name, snapshot);
            affected.Add(table.Name, (predicate, rows.Rows.Count));
            if (table.Name.Equals(StudentTable, StringComparison.OrdinalIgnoreCase)) payload.Add("student", snapshot[0]);
        }
        if (!payload.ContainsKey("student")) throw new InvalidOperationException("Student not found.");
        string[] ordered = await DependencyOrderAsync(db, tx, affected.Keys).ConfigureAwait(false);
        await VerifyCascadeCoverageAsync(db, tx, affected.ToDictionary(pair => pair.Key, pair => pair.Value.Predicate), id).ConfigureAwait(false);
        using var archive = Command(db, tx, """
            INSERT INTO deleted_student_archive (Stud_ID, Stud_Name, Payload_JSON)
            VALUES (@id, @name, @payload)
            """, ("@id", id), ("@name", name), ("@payload", Serializer().Serialize(payload)));
        await archive.ExecuteNonQueryAsync().ConfigureAwait(false);
        foreach (string table in ordered.Reverse())
        {
            var affectedRows = affected[table];
            using var delete = Command(db, tx, $"DELETE FROM {Quote(table)} WHERE {affectedRows.Predicate}", ("@id", id));
            if (await delete.ExecuteNonQueryAsync().ConfigureAwait(false) != affectedRows.Count)
                throw new InvalidOperationException($"Linked records in {table} changed during the archive. Try again.");
        }
        tx.Commit();
        return new Archive(archive.LastInsertedId, id);
    });

    internal static Task<string> RestoreAsync(long archiveId) => LocalQuery.RunAsync(async db =>
    {
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        RequireArchiveEngine(await ArchiveEngineAsync(db, tx).ConfigureAwait(false));
        using var lookup = Command(db, tx, """
            SELECT Stud_ID, Payload_JSON, Is_Restored FROM deleted_student_archive WHERE Archive_ID=@archive FOR UPDATE
            """, ("@archive", archiveId));
        var archived = await ReadAsync(lookup).ConfigureAwait(false);
        if (archived.Rows.Count != 1) throw new InvalidOperationException("Archive entry not found.");
        var entry = archived.Rows[0];
        if (Convert.ToBoolean(entry["Is_Restored"])) throw new InvalidOperationException("This student has already been restored.");
        string studentId = LocalQuery.Text(entry, "Stud_ID");
        var payload = Serializer().DeserializeObject(LocalQuery.Text(entry, "Payload_JSON")) as Dictionary<string, object>
            ?? throw new InvalidOperationException("The archive payload is incomplete.");
        var data = payload.Where(pair => pair.Key != "student" && pair.Value is object[] { Length: > 0 })
            .ToDictionary(pair => pair.Key, pair => (object[])pair.Value);
        string? master = data.Keys.FirstOrDefault(table => table.Equals(StudentTable, StringComparison.OrdinalIgnoreCase));
        if (master == null || data[master].Length != 1)
            throw new InvalidOperationException("The archive is missing the student record.");
        using var live = Command(db, tx, "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@id FOR UPDATE", ("@id", studentId));
        if (await live.ExecuteScalarAsync().ConfigureAwait(false) != null)
            throw new InvalidOperationException("This student ID already exists in live records.");
        var tables = await DiscoverAsync(db, tx).ConfigureAwait(false);
        foreach (string table in await DependencyOrderAsync(db, tx, data.Keys).ConfigureAwait(false))
        {
            if (!tables.TryGetValue(table, out var target))
                throw new InvalidOperationException($"The archived table {table} is unavailable. The student was not restored.");
            RequireTransactional(target);
            foreach (object item in data[table])
            {
                if (item is not Dictionary<string, object> row || row.Count == 0 || row.Keys.Except(target.Columns).Any())
                    throw new InvalidOperationException($"The archived columns for {table} no longer match the local table.");
                var args = row.Select((pair, index) => (Name: $"@v{index}", Value: Decode(pair.Value))).ToArray();
                if (table == master && !row.Any(pair => pair.Key.Equals("Stud_ID", StringComparison.OrdinalIgnoreCase) &&
                    Convert.ToString(pair.Value, CultureInfo.InvariantCulture) == studentId))
                    throw new InvalidOperationException("The archived student ID does not match the archive entry.");
                using var insert = Command(db, tx,
                    $"INSERT INTO {Quote(table)} ({string.Join(", ", row.Keys.Select(Quote))}) VALUES ({string.Join(", ", args.Select(arg => arg.Name))})", args);
                await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
        }
        using var complete = Command(db, tx, """
            UPDATE deleted_student_archive SET Is_Restored=1, Restored_At=CURRENT_TIMESTAMP WHERE Archive_ID=@archive
            """, ("@archive", archiveId));
        await complete.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return studentId;
    });

    private static async Task EnsureArchiveAsync(MySqlConnection db)
    {
        string? engine = await ArchiveEngineAsync(db, null).ConfigureAwait(false);
        if (engine != null)
        {
            RequireArchiveEngine(engine);
            return;
        }
        using var schema = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS deleted_student_archive (
                Archive_ID BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                Stud_ID VARCHAR(100) NOT NULL, Stud_Name VARCHAR(255) NULL,
                Deleted_At TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, Restored_At TIMESTAMP NULL DEFAULT NULL,
                Is_Restored TINYINT(1) NOT NULL DEFAULT 0, Payload_JSON LONGTEXT NOT NULL,
                KEY idx_deleted_student_archive_stud_id (Stud_ID),
                KEY idx_deleted_student_archive_restored (Is_Restored, Deleted_At)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        RequireArchiveEngine(await ArchiveEngineAsync(db, null).ConfigureAwait(false));
    }

    private static async Task<string?> ArchiveEngineAsync(MySqlConnection db, MySqlTransaction? tx)
    {
        using var command = LocalQuery.Command(db, """
            SELECT ENGINE FROM information_schema.TABLES
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='deleted_student_archive'
            """);
        command.Transaction = tx;
        return await command.ExecuteScalarAsync().ConfigureAwait(false) as string;
    }

    private static void RequireArchiveEngine(string? engine)
    {
        if (!string.Equals(engine, "InnoDB", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("The archive table does not support transactional archive and restore.");
    }

    private static async Task<Dictionary<string, Table>> DiscoverAsync(MySqlConnection db, MySqlTransaction tx)
    {
        using var command = Command(db, tx, """
            SELECT c.TABLE_NAME, c.COLUMN_NAME, t.ENGINE
            FROM information_schema.COLUMNS c JOIN information_schema.TABLES t
              ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME
            WHERE c.TABLE_SCHEMA=DATABASE() AND t.TABLE_TYPE='BASE TABLE'
              AND LOWER(c.TABLE_NAME)<>'deleted_student_archive' AND c.GENERATION_EXPRESSION=''
            ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
            """);
        var rows = await ReadAsync(command).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "TABLE_NAME"))
            .Select(group =>
            {
                string[] columns = group.Select(row => LocalQuery.Text(row, "COLUMN_NAME")).ToArray();
                string[] keys = columns.Where(column => column.ToLowerInvariant() is "stud_id" or "studid" or "student_id" or "stud id").ToArray();
                return new Table(group.Key, LocalQuery.Text(group.First(), "ENGINE"), columns, keys);
            }).Where(table => table.StudentKeys.Length != 0 || MarksTables.Contains(table.Name, StringComparer.OrdinalIgnoreCase))
            .ToDictionary(table => table.Name, StringComparer.Ordinal);
    }

    private static async Task<string[]> DependencyOrderAsync(MySqlConnection db, MySqlTransaction tx, IEnumerable<string> names)
    {
        using var command = Command(db, tx, """
            SELECT TABLE_NAME, REFERENCED_TABLE_NAME FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
            """);
        var data = await ReadAsync(command).ConfigureAwait(false);
        var remaining = names.ToHashSet(StringComparer.Ordinal);
        var dependencies = data.Rows.Cast<DataRow>().Select(row => (Child: LocalQuery.Text(row, "TABLE_NAME"),
            Parent: LocalQuery.Text(row, "REFERENCED_TABLE_NAME"))).Where(pair => pair.Child != pair.Parent).ToList();
        string? marks = remaining.FirstOrDefault(name => name.Equals("exams_marks", StringComparison.OrdinalIgnoreCase));
        if (marks != null)
            dependencies.AddRange(remaining.Where(name => MarksTables.Contains(name, StringComparer.OrdinalIgnoreCase))
                .Select(name => (Child: name, Parent: marks)));
        var ordered = new List<string>();
        while (remaining.Count > 0)
        {
            string? next = remaining.OrderBy(name => !name.Equals(StudentTable, StringComparison.OrdinalIgnoreCase))
                .ThenBy(name => name, StringComparer.Ordinal)
                .FirstOrDefault(name => !dependencies.Any(pair => pair.Child == name && remaining.Contains(pair.Parent)));
            if (next == null) throw new InvalidOperationException("The linked student tables contain a circular dependency.");
            ordered.Add(next);
            remaining.Remove(next);
        }
        return ordered.ToArray();
    }

    private static async Task VerifyCascadeCoverageAsync(MySqlConnection db, MySqlTransaction tx,
        Dictionary<string, string> affected, string id)
    {
        using var read = Command(db, tx, """
            SELECT k.TABLE_SCHEMA, k.TABLE_SCHEMA=DATABASE() AS IsLocal, k.TABLE_NAME, k.REFERENCED_TABLE_NAME,
                   k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_COLUMN_NAME
            FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r
              ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME
            WHERE k.REFERENCED_TABLE_SCHEMA=DATABASE()
              AND r.DELETE_RULE IN ('CASCADE','SET NULL','SET DEFAULT')
            """);
        var keys = await ReadAsync(read).ConfigureAwait(false);
        foreach (var group in keys.Rows.Cast<DataRow>().GroupBy(row => (
            Schema: LocalQuery.Text(row, "TABLE_SCHEMA"), Child: LocalQuery.Text(row, "TABLE_NAME"),
            Parent: LocalQuery.Text(row, "REFERENCED_TABLE_NAME"),
            Constraint: LocalQuery.Text(row, "CONSTRAINT_NAME"))))
        {
            if (!affected.TryGetValue(group.Key.Parent, out string? parent)) continue;
            if (!Convert.ToBoolean(group.First()["IsLocal"]))
                throw new InvalidOperationException($"The linked table {group.Key.Parent} has a dependency in another database.");
            string omit = affected.TryGetValue(group.Key.Child, out string? child) ? $"NOT COALESCE(({child}), 0) AND " : "";
            string links = string.Join(" AND ", group.Select(row =>
                $"c.{Quote(LocalQuery.Text(row, "COLUMN_NAME"))}=p.{Quote(LocalQuery.Text(row, "REFERENCED_COLUMN_NAME"))}"));
            using var uncovered = Command(db, tx, $"""
                SELECT 1 FROM {Quote(group.Key.Child)} c WHERE {omit}EXISTS (
                    SELECT 1 FROM (SELECT * FROM {Quote(group.Key.Parent)} WHERE {parent}) p WHERE {links}
                ) LIMIT 1 FOR UPDATE
                """, ("@id", id));
            if (await uncovered.ExecuteScalarAsync().ConfigureAwait(false) != null)
                throw new InvalidOperationException($"The student has linked rows in {group.Key.Child} outside the archive snapshot.");
        }
    }

    private static void RequireTransactional(Table table)
    {
        if (!table.Engine.Equals("InnoDB", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException($"The linked table {table.Name} does not support transactional archive and restore.");
    }

    private static object? Encode(object value) => value switch
    {
        DBNull => null,
        byte[] bytes => new Dictionary<string, string> { ["__type__"] = "bytes", ["base64"] = Convert.ToBase64String(bytes) },
        DateTime date => date.ToString("yyyy-MM-dd HH:mm:ss.ffffff", CultureInfo.InvariantCulture),
        TimeSpan time => time.ToString("c", CultureInfo.InvariantCulture),
        decimal amount => amount.ToString(CultureInfo.InvariantCulture),
        _ => value
    };
    private static object Decode(object? value) => value switch
    {
        null => DBNull.Value,
        Dictionary<string, object> tag when Equals(tag["__type__"], "bytes") => Convert.FromBase64String((string)tag["base64"]),
        _ => value
    };

    private static JavaScriptSerializer Serializer() => new() { MaxJsonLength = int.MaxValue };
    private static string Quote(string identifier) => "`" + identifier.Replace("`", "``") + "`";
    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        return command;
    }
    private static async Task<DataTable> ReadAsync(MySqlCommand command)
    {
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var data = new DataTable();
        data.Load(reader);
        return data;
    }
}
