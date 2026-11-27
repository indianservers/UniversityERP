using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class StudentEditData
{
    internal sealed record Policy(string Company, string Number, string MemberId, DateTime? ValidUntil);
    internal sealed record Insurance(Policy? Life, Policy? Health);

    private static async Task<bool> HasInsuranceAsync(MySqlConnection db, MySqlTransaction? tx)
    {
        using var command = LocalQuery.Command(db, """
            SELECT COUNT(*) FROM information_schema.tables
            WHERE table_schema=DATABASE() AND table_name='student_insurance'
            """);
        command.Transaction = tx;
        return Convert.ToInt32(await command.ExecuteScalarAsync().ConfigureAwait(false)) != 0;
    }

    internal static async Task EnsureInsuranceAsync(MySqlConnection db)
    {
        if (await HasInsuranceAsync(db, null).ConfigureAwait(false)) return;
        using var command = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS student_insurance (
                Stud_ID VARCHAR(45) NOT NULL, insurance_type VARCHAR(12) NOT NULL,
                company VARCHAR(150) NOT NULL DEFAULT '', policy_number VARCHAR(100) NOT NULL DEFAULT '',
                member_id VARCHAR(100) NOT NULL DEFAULT '', valid_until DATE NULL,
                PRIMARY KEY (Stud_ID, insurance_type)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task<Insurance> ReadInsuranceAsync(MySqlConnection db, MySqlTransaction? tx, string id)
    {
        if (!await HasInsuranceAsync(db, tx).ConfigureAwait(false)) return new Insurance(null, null);
        using var command = LocalQuery.Command(db, """
            SELECT insurance_type, company, policy_number, member_id, valid_until
            FROM student_insurance WHERE Stud_ID=@id AND insurance_type IN ('life','health')
            """ + (tx == null ? "" : " FOR UPDATE"), ("@id", id));
        command.Transaction = tx;
        var rows = new DataTable();
        using (var reader = await command.ExecuteReaderAsync().ConfigureAwait(false)) rows.Load(reader);
        var policies = rows.Rows.Cast<DataRow>().ToDictionary(row => LocalQuery.Text(row, "insurance_type"), row =>
            PolicyDetails(LocalQuery.Text(row, "company"), LocalQuery.Text(row, "policy_number"), LocalQuery.Text(row, "member_id"),
                row["valid_until"] is DateTime expiry ? expiry : null), StringComparer.OrdinalIgnoreCase);
        return new Insurance(policies.TryGetValue("life", out var life) ? life : null,
            policies.TryGetValue("health", out var health) ? health : null);
    }

    internal static Policy? PolicyDetails(string company, string number, string member, DateTime? expiry)
    {
        var policy = new Policy(company.Trim(), number.Trim(), member.Trim(), expiry);
        return policy.Company.Length != 0 || policy.Number.Length != 0 || policy.MemberId.Length != 0 || expiry.HasValue ? policy : null;
    }

    internal static async Task SavePolicyAsync(MySqlConnection db, MySqlTransaction tx, string id, string type,
        Policy? original, Policy? current, Policy? proposed)
    {
        if (original == proposed) return;
        if (original != current)
            throw new InvalidOperationException("Another user changed this insurance policy. Reload the student before saving.");
        if (proposed == null)
        {
            await ExecuteAsync(db, tx, "DELETE FROM student_insurance WHERE Stud_ID=@id AND insurance_type=@type",
                ("@id", id), ("@type", type)).ConfigureAwait(false);
            return;
        }
        await ExecuteAsync(db, tx, """
            INSERT INTO student_insurance (Stud_ID, insurance_type, company, policy_number, member_id, valid_until)
            VALUES (@id, @type, @company, @number, @member, @expiry)
            ON DUPLICATE KEY UPDATE company=@company, policy_number=@number, member_id=@member, valid_until=@expiry
            """, ("@id", id), ("@type", type), ("@company", proposed.Company), ("@number", proposed.Number),
            ("@member", proposed.MemberId), ("@expiry", (object?)proposed.ValidUntil ?? DBNull.Value)).ConfigureAwait(false);
    }
}
