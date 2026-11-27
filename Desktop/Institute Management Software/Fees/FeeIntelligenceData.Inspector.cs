using System.Data;

namespace Institute_Management_Software;

internal static partial class FeeIntelligenceData
{
    internal static Task<DataTable> LoadInspectorAuditAsync(string student, string year) => LocalQuery.RunAsync(async db =>
    {
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        async Task<DataTable> Read(string sql, params (string Name, object Value)[] args)
        {
            using var command = LocalQuery.Command(db, sql, args);
            command.Transaction = tx;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var result = new DataTable();
            result.Load(reader);
            return result;
        }
        var schema = await Read("""
            SELECT COLUMN_NAME FROM information_schema.columns
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='fees_audit_log'
            """).ConfigureAwait(false);
        DataTable rows;
        if (schema.Rows.Count == 0 || student.Length == 0)
            rows = new DataTable();
        else
            rows = await Read("""
                SELECT created_at AS Date, action AS Action,
                    COALESCE(NULLIF(actor_username, ''), NULLIF(actor_role, ''), 'Not recorded') AS Actor,
                    amount AS Amount, remarks AS Reason
                FROM fees_audit_log
                WHERE stud_id=@student AND academic_year=@year
                ORDER BY id DESC LIMIT 200
                """, ("@student", student), ("@year", year)).ConfigureAwait(false);
        tx.Rollback();
        return rows;
    });
}
