using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

public sealed partial class StudentSupport
{
    private async void ArchiveClicked(object? sender, EventArgs e) => await ChangeLifecycle("archived");

    private async void RestoreClicked(object? sender, EventArgs e) => await ChangeLifecycle("restored");

    private async void TrashClicked(object? sender, EventArgs e)
    {
        if (loading || SelectedRecord() == null) return;
        if (MessageBox.Show(this, "Move this record to trash? It will disappear from Student 360 and can be restored.",
            Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
            await ChangeLifecycle("deleted");
    }

    private Task ChangeLifecycle(string action) => RunAsync(async () =>
    {
        var record = SelectedRecord();
        if (record == null || record.Version == 0) return;
        await LocalQuery.RunAsync(async db =>
        {
            using var transaction = db.BeginTransaction(IsolationLevel.ReadCommitted);
            using var lockRecord = LifecycleCommand(transaction,
                "SELECT * FROM student_support_records WHERE id=@id FOR UPDATE", ("id", record.Id));
            var rows = new DataTable();
            using (var reader = await lockRecord.ExecuteReaderAsync().ConfigureAwait(false))
                rows.Load(reader);
            if (rows.Rows.Count == 0) throw new InvalidOperationException("Support record not found");
            var existing = rows.Rows[0];
            if (Convert.ToInt32(existing["version"]) != record.Version)
                throw new InvalidOperationException("Record changed. Reload it before saving to preserve the latest changes.");

            bool archived = !existing.IsNull("archived_at");
            bool deleted = !existing.IsNull("deleted_at");
            if (deleted && action != "restored") throw new InvalidOperationException("Record is already deleted");
            if (archived && action == "archived") throw new InvalidOperationException("Record is already archived");
            if (action == "restored")
            {
                if (!archived && !deleted) throw new InvalidOperationException("Record is already active");
                await CheckRestoreSlot(transaction, existing).ConfigureAwait(false);
            }

            const string actor = "Desktop operator";
            string clause = action switch
            {
                "archived" => "archived_at=CURRENT_TIMESTAMP",
                "restored" => "archived_at=NULL, deleted_at=NULL",
                _ => "deleted_at=CURRENT_TIMESTAMP"
            };
            using var update = LifecycleCommand(transaction,
                $"UPDATE student_support_records SET {clause}, version=version+1, updated_by=@actor WHERE id=@id",
                ("id", record.Id), ("actor", actor));
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            using (var reader = await lockRecord.ExecuteReaderAsync().ConfigureAwait(false))
            {
                rows.Clear();
                rows.Load(reader);
            }

            var row = rows.Rows[0];
            var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            var snapshot = json.Deserialize<Dictionary<string, object>>(LocalQuery.Text(row, "details"));
            foreach (DataColumn column in rows.Columns)
            {
                if (column.ColumnName is "details" or "start_at" or "end_at") continue;
                snapshot[column.ColumnName] = row[column] switch
                {
                    DBNull => null!,
                    DateTime value => value.ToString(column.ColumnName == "meeting_date" ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                    var value => value
                };
            }
            using var historyEntry = LifecycleCommand(transaction, """
                INSERT INTO student_support_history (record_id,action,actor,snapshot)
                VALUES (@id,@action,@actor,@snapshot)
                """, ("id", record.Id), ("action", action), ("actor", actor), ("snapshot", json.Serialize(snapshot)));
            await historyEntry.ExecuteNonQueryAsync().ConfigureAwait(false);
            transaction.Commit();
            return true;
        });
        await LoadRecords();
        feedback.Text = action == "deleted" ? "Record moved to trash. History is preserved." : $"Record {action}.";
    });

    private static async Task CheckRestoreSlot(MySqlTransaction transaction, DataRow record)
    {
        using var student = LifecycleCommand(transaction, "SELECT 1 FROM studfulldetails WHERE Stud_ID=@student LIMIT 1",
            ("student", record["stud_id"]));
        if (await student.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("Student not found");
        if (LocalQuery.Text(record, "kind") != "meeting" ||
            LocalQuery.Text(record, "status") is not ("scheduled" or "rescheduled") ||
            record.IsNull("start_at") || record.IsNull("end_at")) return;

        using var day = LifecycleCommand(transaction, """
            INSERT IGNORE INTO student_support_day_locks (teacher,meeting_date) VALUES (@teacher,@date)
            """, ("teacher", record["teacher"]), ("date", record["meeting_date"]));
        await day.ExecuteNonQueryAsync().ConfigureAwait(false);
        day.CommandText = "SELECT teacher FROM student_support_day_locks WHERE teacher=@teacher AND meeting_date=@date FOR UPDATE";
        await day.ExecuteScalarAsync().ConfigureAwait(false);

        using var overlap = LifecycleCommand(transaction, """
            SELECT 1 FROM student_support_records WHERE teacher=@teacher AND meeting_date=@date
              AND kind='meeting' AND status IN ('scheduled','rescheduled')
              AND deleted_at IS NULL AND archived_at IS NULL
              AND start_at < @end AND end_at > @start AND id <> @id LIMIT 1
            """, ("teacher", record["teacher"]), ("date", record["meeting_date"]),
            ("end", record["end_at"]), ("start", record["start_at"]), ("id", record["id"]));
        if (await overlap.ExecuteScalarAsync().ConfigureAwait(false) != null)
            throw new InvalidOperationException("Teacher already has a meeting in this time slot");
    }

    private static MySqlCommand LifecycleCommand(MySqlTransaction transaction, string sql, params (string Name, object Value)[] values)
    {
        var command = LocalQuery.Command(transaction.Connection, sql, values);
        command.Transaction = transaction;
        return command;
    }
}
