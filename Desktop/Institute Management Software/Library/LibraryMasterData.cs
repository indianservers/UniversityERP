using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal enum LibraryMaster { Rack, Title, Copy }

internal static class LibraryMasterData
{
    internal sealed class Snapshot(DataTable racks, DataTable titles, DataTable copies, int available)
    {
        internal DataTable Racks { get; } = racks;
        internal DataTable Titles { get; } = titles;
        internal DataTable Copies { get; } = copies;
        internal int Available { get; } = available;
    }

    private static string Table(LibraryMaster kind) => kind switch
    {
        LibraryMaster.Rack => "library_v2_racks",
        LibraryMaster.Title => "library_v2_titles",
        LibraryMaster.Copy => "library_v2_copies",
        _ => throw new ArgumentOutOfRangeException(nameof(kind))
    };

    internal static Task<Snapshot> ReadAsync() => ReadAsync(false);

    internal static Task<Snapshot> ReadAsync(bool includeArchived) => LocalQuery.RunAsync(async db =>
    {
        try
        {
            var racks = await LocalQuery.ReadAsync(db, """
                SELECT r.*, (SELECT COUNT(*) FROM library_v2_copies c WHERE c.rack_id=r.id) AS copies
                FROM library_v2_racks r ORDER BY r.code,r.id
                """).ConfigureAwait(false);
            var titles = await LocalQuery.ReadAsync(db, """
                SELECT t.*, (SELECT COUNT(*) FROM library_v2_copies c WHERE c.title_id=t.id AND c.status<>'Archived') AS copies,
                    (SELECT COUNT(*) FROM library_v2_copies c LEFT JOIN library_v2_loans l ON l.active_copy_id=c.id
                        WHERE c.title_id=t.id AND c.status='Available' AND l.id IS NULL) AS available
                FROM library_v2_titles t ORDER BY t.title,t.id
                """).ConfigureAwait(false);
            var copies = await LocalQuery.ReadAsync(db, """
                SELECT c.*,t.title,t.authors,t.isbn,t.edition,t.publication_year,t.volume,t.language,t.publisher,t.category,
                       COALESCE(r.code,'Needs a rack') AS rack_code,l.id AS loan_id,
                       CASE WHEN l.id IS NOT NULL THEN 'On loan' ELSE c.status END AS availability
                FROM library_v2_copies c JOIN library_v2_titles t ON t.id=c.title_id
                LEFT JOIN library_v2_racks r ON r.id=c.rack_id
                LEFT JOIN library_v2_loans l ON l.active_copy_id=c.id
                WHERE (@archived=1 OR c.status<>'Archived') ORDER BY t.title,c.accession
                """, ("archived", includeArchived ? 1 : 0)).ConfigureAwait(false);
            return new Snapshot(racks, titles, copies,
                copies.Rows.Cast<DataRow>().Count(row => LocalQuery.Text(row, "availability") == "Available"));
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146)
        {
            throw MigrationRequired(error);
        }
    });

    internal static Task<int> SaveAsync(LibraryMaster kind, int id, Dictionary<string, object> values) =>
        WriteAsync(async (db, transaction) =>
        {
            string table = Table(kind);
            Dictionary<string, object>? previous = id == 0 ? null : await ReadRecordAsync(db, transaction, table, id).ConfigureAwait(false);
            var fields = kind switch
            {
                LibraryMaster.Rack => new[] { "code", "name", "location" },
                LibraryMaster.Title => new[] { "title", "authors", "isbn", "publisher", "category", "edition", "publication_year", "volume", "language", "pages", "description" },
                LibraryMaster.Copy => new[] { "title_id", "accession", "rack_id", "price", "condition_name", "status" },
                _ => throw new ArgumentOutOfRangeException(nameof(kind))
            };
            if (kind == LibraryMaster.Copy)
            {
                int rack = Convert.ToInt32(values["rack_id"], CultureInfo.InvariantCulture);
                int title = Convert.ToInt32(values["title_id"], CultureInfo.InvariantCulture);
                if (rack <= 0 || title <= 0) throw new InvalidOperationException("Select a book title and a rack.");
                string status = (string)values["status"];
                string condition = (string)values["condition_name"];
                if (condition is not ("Good" or "Worn" or "Damaged" or "Lost") ||
                    status is not ("Available" or "Damaged" or "Lost" or "Archived"))
                    throw new InvalidOperationException("Invalid copy status or condition.");
                if (status == "Available" && condition is "Damaged" or "Lost")
                    throw new InvalidOperationException("Damaged or lost copies cannot be available.");
                await ReadRecordAsync(db, transaction, Table(LibraryMaster.Title), title).ConfigureAwait(false);
                await ReadRecordAsync(db, transaction, Table(LibraryMaster.Rack), rack).ConfigureAwait(false);
                if (previous != null)
                {
                    await RequireNone(db, transaction, "SELECT id FROM library_v2_loans WHERE active_copy_id=@id",
                        id, "Return this copy before editing it.").ConfigureAwait(false);
                    if (Convert.ToInt32(previous["title_id"], CultureInfo.InvariantCulture) != title)
                        await RequireNone(db, transaction, "SELECT id FROM library_v2_loans WHERE copy_id=@id LIMIT 1",
                            id, "A copy with loan history cannot be reassigned to another title.").ConfigureAwait(false);
                }
            }
            var args = fields.Select(field => (field, values[field])).ToArray();
            string sql = previous == null
                ? $"INSERT INTO {table} ({string.Join(",", fields)}) VALUES ({string.Join(",", fields.Select(field => "@" + field))})"
                : $"UPDATE {table} SET {string.Join(",", fields.Select(field => field + "=@" + field))} WHERE id=@id";
            using var command = LocalQuery.Command(db, sql, args);
            command.Transaction = transaction;
            if (previous != null) command.Parameters.AddWithValue("id", id);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            int savedId = previous == null ? checked((int)command.LastInsertedId) : id;
            await AuditAsync(db, transaction, kind, previous == null ? "created" : "updated", savedId,
                previous == null ? (object)values : new { previous, current = values }).ConfigureAwait(false);
            return savedId;
        });

    internal static Task RemoveAsync(LibraryMaster kind, int id) => WriteAsync(async (db, transaction) =>
    {
        string table = Table(kind);
        var previous = await ReadRecordAsync(db, transaction, table, id).ConfigureAwait(false);
        switch (kind)
        {
            case LibraryMaster.Rack:
                await RequireNone(db, transaction, "SELECT id FROM library_v2_copies WHERE rack_id=@id LIMIT 1",
                    id, "Move copies to another rack before deleting this rack.").ConfigureAwait(false);
                break;
            case LibraryMaster.Title:
                await RequireNone(db, transaction, "SELECT id FROM library_v2_copies WHERE title_id=@id LIMIT 1",
                    id, "This title has copies. Retain the title to preserve their history.").ConfigureAwait(false);
                break;
            case LibraryMaster.Copy:
                await RequireNone(db, transaction, "SELECT id FROM library_v2_loans WHERE active_copy_id=@id",
                    id, "Return this copy before archiving it.").ConfigureAwait(false);
                break;
        }
        bool archive = kind == LibraryMaster.Copy;
        using var command = LocalQuery.Command(db, archive ? "UPDATE library_v2_copies SET status='Archived' WHERE id=@id" :
            $"DELETE FROM {table} WHERE id=@id", ("id", id));
        command.Transaction = transaction;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        await AuditAsync(db, transaction, kind, archive ? "archived" : "deleted", id, previous).ConfigureAwait(false);
        return id;
    });

    private static Task<T> WriteAsync<T>(Func<MySqlConnection, MySqlTransaction, Task<T>> operation) =>
        LocalQuery.RunAsync(async db =>
        {
            using var transaction = db.BeginTransaction();
            try
            {
                using var command = LocalQuery.Command(db, "SELECT id FROM library_v2_policy WHERE id=1 FOR UPDATE");
                command.Transaction = transaction;
                if (await command.ExecuteScalarAsync().ConfigureAwait(false) == null) throw MigrationRequired();
                T value = await operation(db, transaction).ConfigureAwait(false);
                transaction.Commit();
                return value;
            }
            catch (MySqlException error) when (error.Number is 1054 or 1146) { throw MigrationRequired(error); }
            catch (MySqlException error) when (error.Number is 1062 or 1451 or 1452)
            {
                throw new InvalidOperationException("Duplicate accession or rack code, or record is still referenced.", error);
            }
        });

    private static InvalidOperationException MigrationRequired(Exception? inner = null) =>
        new("Library migration is required. Apply 20261106_hostel_library.sql and then 20261106_library_metadata.sql to the selected local database.", inner);

    private static async Task<Dictionary<string, object>> ReadRecordAsync(MySqlConnection db, MySqlTransaction transaction, string table, int id)
    {
        using var command = LocalQuery.Command(db, $"SELECT * FROM {table} WHERE id=@id", ("id", id));
        command.Transaction = transaction;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await reader.ReadAsync().ConfigureAwait(false)) throw new InvalidOperationException("Record not found.");
        return Enumerable.Range(0, reader.FieldCount).ToDictionary(reader.GetName, i => reader.GetValue(i));
    }

    private static async Task RequireNone(MySqlConnection db, MySqlTransaction transaction, string sql, int id, string message)
    {
        using var command = LocalQuery.Command(db, sql, ("id", id));
        command.Transaction = transaction;
        if (await command.ExecuteScalarAsync().ConfigureAwait(false) != null) throw new InvalidOperationException(message);
    }

    private static async Task AuditAsync(MySqlConnection db, MySqlTransaction transaction, LibraryMaster kind,
        string action, int id, object details)
    {
        string json = new JavaScriptSerializer().Serialize(details);
        using var command = LocalQuery.Command(db,
            "INSERT INTO library_v2_audit(action,record_key,actor,details) VALUES (@action,@key,@actor,@details)",
            ("action", kind.ToString().ToLowerInvariant() + "_" + action),
            ("key", id.ToString(CultureInfo.InvariantCulture)), ("actor", Environment.UserName), ("details", json));
        command.Transaction = transaction;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
