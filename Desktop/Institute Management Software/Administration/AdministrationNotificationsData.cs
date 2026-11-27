using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class AdministrationNotificationsData
{
    internal sealed record Lists(DataTable Classes, DataTable Categories, DataTable Students, DataTable History);

    internal static Task<Lists> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        string active = await ActiveFilterAsync(db).ConfigureAwait(false);
        var classes = await LocalQuery.ReadAsync(db, $"""
            SELECT DISTINCT Course, Section FROM studfulldetails WHERE 1=1 {active} ORDER BY Course, Section
            """).ConfigureAwait(false);
        var categories = await LocalQuery.ReadAsync(db,
            "SELECT DISTINCT category_name FROM student_categories ORDER BY category_name").ConfigureAwait(false);
        var students = await LocalQuery.ReadAsync(db, $"""
            SELECT Stud_ID, Stud_Name, Father_Name, AdmnNo FROM studfulldetails
            WHERE 1=1 {active} ORDER BY Stud_Name, Stud_ID
            """).ConfigureAwait(false);
        var history = await LocalQuery.ReadAsync(db, """
            SELECT n.id, n.message, n.target_type, n.target_value, n.created_at,
                COUNT(r.id) AS target_count, SUM(CASE WHEN r.is_read = 1 THEN 1 ELSE 0 END) AS read_count,
                COALESCE(ROUND(100 * SUM(CASE WHEN r.is_read = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(r.id), 0)), 0) AS read_percent
            FROM school_notifications n LEFT JOIN notification_read_status r ON n.id = r.notification_id
            WHERE n.is_active = 1 GROUP BY n.id ORDER BY n.created_at DESC, n.id DESC LIMIT 50
            """).ConfigureAwait(false);
        return new Lists(classes, categories, students, history);
    });

    internal static Task<int> SaveAsync(long? editingId, string message, string type, string? value)
        => LocalQuery.RunAsync(async db =>
    {
        string active = await ActiveFilterAsync(db).ConfigureAwait(false);
        string[] section = value?.Split('|') ?? [];
        string source = type switch
        {
            "all" => $"SELECT DISTINCT Stud_ID FROM studfulldetails WHERE 1=1 {active}",
            "class" => $"SELECT DISTINCT Stud_ID FROM studfulldetails WHERE Course = @value {active}",
            "section" when section.Length == 2 =>
                $"SELECT DISTINCT Stud_ID FROM studfulldetails WHERE Course = @course AND Section = @section {active}",
            "student" => $"SELECT DISTINCT Stud_ID FROM studfulldetails WHERE Stud_ID = @value {active}",
            "category" => "SELECT DISTINCT stud_id AS Stud_ID FROM student_categories WHERE category_name = @value",
            _ => throw new InvalidOperationException("Choose a valid target.")
        };

        using var transaction = db.BeginTransaction();
        long id;
        if (editingId is long existing)
        {
            id = existing;
            using var existingNotification = LocalQuery.Command(db,
                "SELECT id FROM school_notifications WHERE id = @id AND is_active = 1 FOR UPDATE", ("id", id));
            existingNotification.Transaction = transaction;
            if (await existingNotification.ExecuteScalarAsync().ConfigureAwait(false) == null)
                throw new InvalidOperationException("Notification not found.");

            using var update = LocalQuery.Command(db, """
                UPDATE school_notifications SET message = @message, target_type = @type, target_value = @value,
                    updated_at = CURRENT_TIMESTAMP WHERE id = @id AND is_active = 1
                """, ("message", message), ("type", type), ("value", (object?)value ?? DBNull.Value), ("id", id));
            update.Transaction = transaction;
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            using var clear = LocalQuery.Command(db, "DELETE FROM notification_read_status WHERE notification_id = @id", ("id", id));
            clear.Transaction = transaction;
            await clear.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        else
        {
            using var insert = LocalQuery.Command(db, """
                INSERT INTO school_notifications (sender_id, message, target_type, target_value, is_active)
                VALUES (1, @message, @type, @value, 1)
                """, ("message", message), ("type", type), ("value", (object?)value ?? DBNull.Value));
            insert.Transaction = transaction;
            await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            id = insert.LastInsertedId;
        }

        using var recipients = LocalQuery.Command(db, $"""
            INSERT INTO notification_read_status (notification_id, stud_id, is_read)
            SELECT @id, targets.Stud_ID, 0 FROM ({source}) targets
            """, ("id", id), ("value", (object?)value ?? DBNull.Value),
            ("course", section.ElementAtOrDefault(0) ?? ""), ("section", section.ElementAtOrDefault(1) ?? ""));
        recipients.Transaction = transaction;
        int count = await recipients.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return count;
    });

    internal static Task DeleteAsync(long id) => LocalQuery.RunAsync(async db =>
    {
        using var command = LocalQuery.Command(db, "UPDATE school_notifications SET is_active = 0 WHERE id = @id", ("id", id));
        return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    });

    private static async Task<string> ActiveFilterAsync(MySqlConnection db) =>
        await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false)
            ? "AND COALESCE(Deactive, 0) = 0" : "";
}
