using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class AdministrationCourseWipe
{
    private static readonly string[] StudentTables =
    [
        "Certificates", "complaints", "Enquiry", "exams_marks", "exams_absents", "exams_grades",
        "fees_studentfeesstructure", "fees_account2", "fees_feestransactions", "fees_feestructure",
        "studacademicdetails", "fee_consessions", "studentimages", "StudentImages"
    ];

    internal static Task<int> DeleteAsync(string course) => LocalQuery.RunAsync(async db =>
    {
        if (string.IsNullOrWhiteSpace(course))
            throw new InvalidOperationException("Please select a course first.");

        using var transaction = db.BeginTransaction(System.Data.IsolationLevel.Serializable);

        using var roster = LocalQuery.Command(db,
            "SELECT Stud_ID FROM studfulldetails WHERE Course = @course FOR UPDATE", ("course", course));
        roster.Transaction = transaction;
        var ids = new List<string>();
        using (var reader = await roster.ExecuteReaderAsync().ConfigureAwait(false))
        {
            while (await reader.ReadAsync().ConfigureAwait(false))
                ids.Add(reader.GetString(0));
        }

        if (ids.Count > 0)
        {
            var handledTables = new HashSet<string>(StringComparer.Ordinal);
            foreach (string configuredTable in StudentTables)
            {
                string studentColumn = configuredTable == "fees_account2" ? "Student_Id" : "Stud_id";
                using var find = LocalQuery.Command(db, """
                    SELECT TABLE_NAME FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE()
                      AND LOWER(TABLE_NAME) = LOWER(@table) AND LOWER(COLUMN_NAME) = LOWER(@column)
                    ORDER BY BINARY TABLE_NAME = BINARY @table DESC LIMIT 1
                    """, ("table", configuredTable), ("column", studentColumn));
                find.Transaction = transaction;
                if (await find.ExecuteScalarAsync().ConfigureAwait(false) is not string table || !handledTables.Add(table))
                    continue;

                string safeTable = table.Replace("`", "``");
                await DeleteRowsAsync(db, transaction, safeTable, studentColumn, ids).ConfigureAwait(false);
            }
            await DeleteRowsAsync(db, transaction, "studfulldetails", "Stud_ID", ids).ConfigureAwait(false);
        }
        transaction.Commit();
        return ids.Count;
    });

    private static async Task DeleteRowsAsync(MySqlConnection db, MySqlTransaction transaction,
        string table, string column, List<string> ids)
    {
        const int batchSize = 500;
        for (int offset = 0; offset < ids.Count; offset += batchSize)
        {
            var parameters = ids.Skip(offset).Take(batchSize).Select((id, i) => ($"student{i}", (object)id)).ToArray();
            string placeholders = string.Join(", ", parameters.Select(parameter => "@" + parameter.Item1));
            using var command = LocalQuery.Command(db, $"DELETE FROM `{table}` WHERE `{column}` IN ({placeholders})", parameters);
            command.Transaction = transaction;
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }
}
