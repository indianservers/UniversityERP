using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class TransferCertificateCancellation
{
    internal sealed record Placement(string Course, string Section);

    internal static Task<int> ApplyAsync(string[] ids, string reason, Placement? placement) => LocalQuery.RunAsync(async db =>
    {
        if (ids.Length is 0 or > 5000 || ids.Any(string.IsNullOrWhiteSpace))
            throw new InvalidOperationException("Select between 1 and 5,000 certificates.");
        reason = reason.Trim();
        if (reason.Length is 0 or > 255) throw new InvalidOperationException("Enter a reason of up to 255 characters.");
        if (placement is { } requested &&
            (string.IsNullOrWhiteSpace(requested.Course) || string.IsNullOrWhiteSpace(requested.Section)))
            throw new InvalidOperationException("Review the restoration class and section.");

        using var tx = db.BeginTransaction();
        const string actor = "Desktop operator";
        using (var settings = Command("SELECT id FROM transfer_certificate_settings WHERE id=1 FOR UPDATE"))
            await settings.ExecuteScalarAsync().ConfigureAwait(false);
        var uniqueIds = ids.Distinct(StringComparer.Ordinal).OrderBy(id => id, StringComparer.Ordinal).ToArray();
        foreach (string id in uniqueIds)
            await ApplyRecordAsync(id).ConfigureAwait(false);
        tx.Commit();
        return uniqueIds.Length;

        async Task ApplyRecordAsync(string id)
        {
            var before = await ReadAsync("SELECT * FROM transfer_certificate_records WHERE certificate_id=@id FOR UPDATE", ("id", id))
                .ConfigureAwait(false);
            if (before.Rows.Count == 0) throw new InvalidOperationException("Transfer certificate not found.");
            var previous = before.Rows[0];
            string studentId = LocalQuery.Text(previous, "stud_id");
            var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            string auditReason = reason;
            if (placement is { } target)
            {
                if (LocalQuery.Amount(previous, "is_duplicate") != 0)
                    throw new InvalidOperationException("Restore using the original TC.");
                if ((await ReadAsync("""
                    SELECT certificate_id FROM transfer_certificate_records
                    WHERE stud_id=@student AND status='issued' AND COALESCE(is_duplicate,0)=0 AND certificate_id<>@id FOR UPDATE
                    """, ("student", studentId), ("id", id)).ConfigureAwait(false)).Rows.Count != 0)
                    throw new InvalidOperationException("Another original TC is issued for this student.");
                var student = await ReadAsync("""
                    SELECT Stud_ID, Course, Section, Deactive, Date_Of_Leaving
                    FROM studfulldetails WHERE Stud_ID=@student FOR UPDATE
                    """, ("student", studentId)).ConfigureAwait(false);
                if (student.Rows.Count == 0) throw new InvalidOperationException("Student record no longer exists.");
                if (LocalQuery.Text(previous, "status") == "cancelled" &&
                    (await ReadAsync("SELECT id FROM transfer_certificate_history WHERE certificate_id=@id AND action='restored' LIMIT 1",
                        ("id", id)).ConfigureAwait(false)).Rows.Count != 0)
                    throw new InvalidOperationException("This TC has already been restored.");
                await WriteAsync("""
                    UPDATE studfulldetails SET Deactive=0, Course=@course, Section=@section, Date_Of_Leaving=NULL WHERE Stud_ID=@student
                    """, ("course", target.Course), ("section", target.Section), ("student", studentId)).ConfigureAwait(false);
                string snapshot = serializer.Serialize(Snapshot(student.Rows[0]));
                auditReason += $" | Restore to {target.Course} / {target.Section} | Previous student: {snapshot}";
            }
    
            var copies = await ReadAsync("""
                SELECT * FROM transfer_certificate_records WHERE original_certificate_id=@id AND status='issued' FOR UPDATE
                """, ("id", id)).ConfigureAwait(false);
            foreach (DataRow record in before.Rows.Cast<DataRow>().Concat(copies.Rows.Cast<DataRow>()))
            {
                string certificateId = LocalQuery.Text(record, "certificate_id");
                await WriteAsync("""
                    UPDATE transfer_certificate_records SET status='cancelled', cancel_reason=@reason,
                        cancelled_by=@actor, cancelled_at=NOW() WHERE certificate_id=@id
                    """, ("reason", reason), ("actor", actor), ("id", certificateId)).ConfigureAwait(false);
                await WriteAsync("UPDATE student_certificate_log SET status='cancelled' WHERE certificate_id=@id",
                    ("id", certificateId)).ConfigureAwait(false);
                var after = await ReadAsync("SELECT * FROM transfer_certificate_records WHERE certificate_id=@id",
                    ("id", certificateId)).ConfigureAwait(false);
                var oldValues = Snapshot(record);
                var newValues = Snapshot(after.Rows[0]);
                var ignored = new HashSet<string> { "updated_at", "verification_token", "print_count", "last_printed_at", "issued_at" };
                var changes = newValues.Where(pair => !ignored.Contains(pair.Key) && !Equals(oldValues[pair.Key], pair.Value))
                    .ToDictionary(pair => pair.Key, pair => new { before = oldValues[pair.Key], after = pair.Value });
                await WriteAsync("""
                    INSERT INTO transfer_certificate_history(certificate_id,action,reason,changed_by,changes_json,snapshot_json)
                    VALUES (@id,@action,@reason,@actor,@changes,@snapshot)
                    """, ("id", certificateId), ("action", placement != null && certificateId == id ? "restored" : "cancelled"),
                    ("reason", auditReason), ("actor", actor), ("changes", serializer.Serialize(changes)),
                    ("snapshot", serializer.Serialize(newValues))).ConfigureAwait(false);
            }
        }

        MySql.Data.MySqlClient.MySqlCommand Command(string sql, params (string Name, object Value)[] args)
        {
            var command = LocalQuery.Command(db, sql, args);
            command.Transaction = tx;
            return command;
        }

        async Task<DataTable> ReadAsync(string sql, params (string Name, object Value)[] args)
        {
            using var command = Command(sql, args);
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var result = new DataTable();
            result.Load(reader);
            return result;
        }

        async Task WriteAsync(string sql, params (string Name, object Value)[] args)
        {
            using var command = Command(sql, args);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    });

    private static Dictionary<string, object?> Snapshot(DataRow row) => row.Table.Columns.Cast<DataColumn>()
        .ToDictionary(column => column.ColumnName, column => row[column] switch
        {
            DBNull => null,
            DateTime date => date.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
            var value => value
        });
}
