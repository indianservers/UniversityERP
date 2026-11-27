using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal sealed class VisitorEntry
{
    public int Id { get; init; }
    public string Name { get; init; } = "";
    public string Mobile { get; init; } = "";
    public DateTime? Date { get; init; } = DateTime.Today;
    public string InTime { get; init; } = "";
    public string OutTime { get; init; } = "";
    public string Purpose { get; init; } = "";
    public string Host { get; init; } = "";
    public string Department { get; init; } = "";
    public string IdType { get; init; } = "";
    public string IdNumber { get; init; } = "";
    public string Vehicle { get; init; } = "";
    public string Badge { get; init; } = "";
    public string Status { get; init; } = "expected";
    public string Notes { get; init; } = "";
    public string Visitor => Combine(Name, Mobile);
    public string Visit => Combine(Date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "--",
        string.Join(" – ", new[] { InTime, OutTime }.Where(value => value.Length > 0)));
    public string HostAndDepartment => Combine(Host, Department);
    private static string Combine(string first, string second) => string.Join(" · ", new[] { first, second }.Where(value => value.Length > 0));
}

internal static class VisitorManagementData
{
    internal sealed record Register(VisitorEntry[] Entries, int Total, int Today, int Inside, int Expected);

    internal static Task<Register> LoadAsync(string query, string status, DateTime? date) =>
        LocalQuery.RunAsync(async db =>
        {
            var rows = await ReadRegisterAsync(db, query.Trim(), status, date).ConfigureAwait(false);
            var counts = await LocalQuery.ReadAsync(db, """
                SELECT COUNT(*) AS Total, COALESCE(SUM(visitor_date=CURDATE()),0) AS Today,
                    COALESCE(SUM(status='inside'),0) AS Inside,
                    COALESCE(SUM(status='expected' AND visitor_date>=CURDATE()),0) AS Expected
                FROM school_visitors
                """).ConfigureAwait(false);
            var row = counts.Rows[0];
            return new Register(rows.Rows.Cast<DataRow>().Select(ReadEntry).ToArray(),
                Convert.ToInt32(row["Total"]), Convert.ToInt32(row["Today"]),
                Convert.ToInt32(row["Inside"]), Convert.ToInt32(row["Expected"]));
        });

    private static async Task<DataTable> ReadRegisterAsync(MySqlConnection db, string query, string status, DateTime? date)
    {
        const string sql = """
            SELECT * FROM school_visitors
            WHERE (@query='' OR visitor_name LIKE @pattern OR mobile_number LIKE @pattern
                OR person_to_meet LIKE @pattern OR purpose LIKE @pattern)
            AND (@status='' OR status=@status)
            AND (@day IS NULL OR visitor_date=@day)
            ORDER BY visitor_date DESC, COALESCE(in_time,'') DESC, id DESC
            """;
        (string, object)[] args = [("query", query), ("pattern", $"%{query}%"), ("status", status), ("day", (object?)date?.Date ?? DBNull.Value)];
        try { return await LocalQuery.ReadAsync(db, sql, args).ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number == 1146)
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS school_visitors (
                    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    visitor_name VARCHAR(180) NOT NULL, mobile_number VARCHAR(20), visitor_date DATE,
                    in_time VARCHAR(10), out_time VARCHAR(10), purpose VARCHAR(120), person_to_meet VARCHAR(180),
                    department VARCHAR(120), id_type VARCHAR(60), id_number VARCHAR(120),
                    vehicle_number VARCHAR(40), badge_number VARCHAR(40), status VARCHAR(30) DEFAULT 'expected', notes TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    KEY idx_visitors_date (visitor_date,status), KEY idx_visitors_host (person_to_meet,department)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
            return await LocalQuery.ReadAsync(db, sql, args).ConfigureAwait(false);
        }
    }

    internal static Task<int> SaveAsync(VisitorEntry visitor)
    {
        if (string.IsNullOrWhiteSpace(visitor.Name)) throw new InvalidOperationException("Visitor name is required.");
        if (visitor.Status is not ("expected" or "inside" or "completed" or "cancelled"))
            throw new InvalidOperationException("Choose a visitor status.");
        string inTime = NormalizeTime(visitor.InTime), outTime = NormalizeTime(visitor.OutTime);
        return LocalQuery.RunAsync(async db =>
        {
            using var transaction = db.BeginTransaction();
            string sql = visitor.Id == 0 ? """
                INSERT INTO school_visitors (visitor_name,mobile_number,visitor_date,in_time,out_time,purpose,
                    person_to_meet,department,id_type,id_number,vehicle_number,badge_number,status,notes)
                VALUES (@name,@mobile,@day,@in,@out,@purpose,@host,@department,@idType,@idNumber,@vehicle,@badge,@status,@notes)
                """ : """
                UPDATE school_visitors SET visitor_name=@name,mobile_number=@mobile,visitor_date=@day,
                    in_time=@in,out_time=@out,purpose=@purpose,person_to_meet=@host,department=@department,
                    id_type=@idType,id_number=@idNumber,vehicle_number=@vehicle,badge_number=@badge,status=@status,notes=@notes
                WHERE id=@id
                """;
            if (visitor.Id != 0)
                await RequireVisitorAsync(db, transaction, visitor.Id).ConfigureAwait(false);
            using var command = LocalQuery.Command(db, sql,
                ("name", visitor.Name.Trim()), ("mobile", visitor.Mobile.Trim()), ("day", visitor.Date?.Date ?? DateTime.Today),
                ("in", SqlTime(inTime)), ("out", SqlTime(outTime)), ("purpose", visitor.Purpose.Trim()), ("host", visitor.Host.Trim()),
                ("department", visitor.Department.Trim()), ("idType", visitor.IdType.Trim()), ("idNumber", visitor.IdNumber.Trim()),
                ("vehicle", visitor.Vehicle.Trim()), ("badge", visitor.Badge.Trim()), ("status", visitor.Status), ("notes", visitor.Notes.Trim()));
            command.Transaction = transaction;
            if (visitor.Id != 0) command.Parameters.AddWithValue("id", visitor.Id);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            int savedId = visitor.Id == 0 ? checked((int)command.LastInsertedId) : visitor.Id;
            transaction.Commit();
            return savedId;
        });
    }

    internal static Task DeleteAsync(int id) => LocalQuery.RunAsync(async db =>
    {
        using var command = LocalQuery.Command(db, "DELETE FROM school_visitors WHERE id=@id", ("id", id));
        if (await command.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
            throw new InvalidOperationException("Visitor record not found.");
        return true;
    });

    private static async Task RequireVisitorAsync(MySqlConnection db, MySqlTransaction transaction, int id)
    {
        using var check = LocalQuery.Command(db, "SELECT id FROM school_visitors WHERE id=@id FOR UPDATE", ("id", id));
        check.Transaction = transaction;
        if (await check.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("Visitor record not found.");
    }

    private static object SqlTime(string value) => value.Length == 0 ? DBNull.Value : value;
    private static string NormalizeTime(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        if (DateTime.TryParseExact(value.Trim(), ["H:mm", "HH:mm", "HH:mm:ss", "h:mm tt", "hh:mm tt", "h:mmtt", "hh:mmtt"], CultureInfo.InvariantCulture,
                DateTimeStyles.None, out DateTime time))
            return time.ToString("HH:mm", CultureInfo.InvariantCulture);
        throw new InvalidOperationException("Enter visit times in HH:mm format.");
    }

    private static VisitorEntry ReadEntry(DataRow row) => new()
    {
        Id = Convert.ToInt32(row["id"]), Name = LocalQuery.Text(row, "visitor_name"),
        Mobile = LocalQuery.Text(row, "mobile_number"),
        Date = row.IsNull("visitor_date") ? null : Convert.ToDateTime(row["visitor_date"]),
        InTime = LocalQuery.Text(row, "in_time"), OutTime = LocalQuery.Text(row, "out_time"),
        Purpose = LocalQuery.Text(row, "purpose"), Host = LocalQuery.Text(row, "person_to_meet"),
        Department = LocalQuery.Text(row, "department"), IdType = LocalQuery.Text(row, "id_type"),
        IdNumber = LocalQuery.Text(row, "id_number"), Vehicle = LocalQuery.Text(row, "vehicle_number"),
        Badge = LocalQuery.Text(row, "badge_number"),
        Status = row.IsNull("status") ? "expected" : LocalQuery.Text(row, "status"), Notes = LocalQuery.Text(row, "notes")
    };
}
