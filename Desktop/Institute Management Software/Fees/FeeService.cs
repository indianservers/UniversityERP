using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed class FeePaymentCommitException(Exception cause)
    : InvalidOperationException("MySQL did not confirm the payment. Check payment history before retrying.", cause);

internal sealed partial class FeeService(DatabaseSettings settings, string actor, string role)
{
    private const string ActiveConcession = """
        ApprovalStatus='approved' AND (ValidFrom IS NULL OR ValidFrom<=CURRENT_DATE)
        AND (ValidTo IS NULL OR ValidTo>=CURRENT_DATE)
        """;
    private const string SeatMatches = """
        (UPPER(COALESCE(NULLIF(TRIM(@seat), ''), 'ALL'))='ALL'
            OR (LOWER(@seat)='hostel' AND LOWER(TRIM(s.Hostler)) IN ('1','true','yes','y'))
            OR (LOWER(@seat)<>'hostel' AND s.Seattype=@seat))
        """;
    private readonly JavaScriptSerializer json = new();
    private bool localAccess;
    internal string Username => actor;
    internal bool CanApprove => localAccess || role == "admin";

    internal static Task<FeeService> OpenLocalAsync(DatabaseSettings settings) =>
        ReadAsync(settings, connection => WithLock(connection, () =>
        {
            RequireBaseSchema(connection);
            EnsureSchema(connection);
            return new FeeService(settings, "Desktop operator", "desktop") { localAccess = true };
        }));

    private static Task<T> ReadAsync<T>(DatabaseSettings database, Func<MySqlConnection, T> action) => Task.Run(() =>
    {
        using var connection = database.CreateConnection();
        connection.Open();
        return action(connection);
    });

    private Task<T> ReadAsync<T>(Func<MySqlConnection, T> action) => ReadAsync(settings, action);

    private Task<T> WriteAsync<T>(Func<MySqlConnection, MySqlTransaction, T> action, bool payment = false,
        bool qualificationWrite = false) => ReadAsync(connection =>
        WithLock(connection, () =>
        {
            if (!qualificationWrite) return Commit();
            return StudentEditData.WithQualificationLockAsync(connection, () => Task.FromResult(Commit())).GetAwaiter().GetResult();

            T Commit()
            {
                using var transaction = connection.BeginTransaction(IsolationLevel.ReadCommitted);
                if (!localAccess)
                {
                    var account = Read(connection, transaction, "SELECT * FROM ERP_Users WHERE username=@actor LIMIT 1",
                        ("actor", actor)).FirstOrDefault();
                    if (account == null || !Value(account, "role").Equals(role, StringComparison.OrdinalIgnoreCase)
                        || (account.ContainsKey("is_active") && !Flag(account, "is_active")))
                        throw new InvalidOperationException("Your fee account access changed. Sign in again.");
                }
                var result = action(connection, transaction);
                try
                {
                    transaction.Commit();
                }
                catch (Exception error) when (payment && error is MySqlException or IOException or InvalidOperationException)
                {
                    throw new FeePaymentCommitException(error);
                }
                return result;
            }
        }));

    private static T WithLock<T>(MySqlConnection connection, Func<T> action)
    {
        const string name = "SHA2(CONCAT('desktop-fees:', DATABASE()), 256)";
        if (Convert.ToInt32(Scalar(connection, null, $"SELECT GET_LOCK({name}, 10)")) != 1)
            throw new InvalidOperationException("The fee database is busy. Try again shortly.");
        try
        {
            return action();
        }
        finally
        {
            if (connection.State == ConnectionState.Open)
            {
                try { Scalar(connection, null, $"SELECT RELEASE_LOCK({name})"); }
                catch (MySqlException) { MySqlConnection.ClearPool(connection); }
            }
        }
    }

    private static MySqlCommand Command(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object? Value)[] parameters)
    {
        var command = db.CreateCommand();
        command.Transaction = tx;
        command.CommandText = sql;
        foreach (var (name, value) in parameters)
            command.Parameters.AddWithValue("@" + name, value ?? DBNull.Value);
        return command;
    }

    private static FeeRow[] Read(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object? Value)[] parameters)
    {
        using var command = Command(db, tx, sql, parameters);
        using var reader = command.ExecuteReader();
        var rows = new List<FeeRow>();
        while (reader.Read())
        {
            var row = new FeeRow(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < reader.FieldCount; i++)
                row[reader.GetName(i)] = reader.IsDBNull(i) ? null! : reader.GetValue(i);
            rows.Add(row);
        }
        return rows.ToArray();
    }

    private static int Execute(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object? Value)[] parameters)
    {
        using var command = Command(db, tx, sql, parameters);
        return command.ExecuteNonQuery();
    }

    private static object? Scalar(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object? Value)[] parameters)
    {
        using var command = Command(db, tx, sql, parameters);
        return command.ExecuteScalar();
    }

    private static bool Exists(MySqlConnection db, string table) => Scalar(db, null, """
        SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@table LIMIT 1
        """, ("table", table)) != null;

    private static void EnsureUsers(MySqlConnection db)
    {
        if (Exists(db, "ERP_Users"))
            return;
        Execute(db, null, """
            CREATE TABLE IF NOT EXISTS ERP_Users (
                id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL, is_active TINYINT(1) NOT NULL DEFAULT 1
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
    }

    internal static Task<bool> NeedsSetupAsync(DatabaseSettings settings) => ReadAsync(settings, db =>
        !Exists(db, "ERP_Users") || Scalar(db, null, "SELECT 1 FROM ERP_Users LIMIT 1") == null);

    internal static Task<FeeService> SignInAsync(DatabaseSettings settings, string username, string password, bool setup) =>
        ReadAsync(settings, db => WithLock(db, () =>
        {
            RequireBaseSchema(db);
            if (setup)
            {
                EnsureUsers(db);
                if (Scalar(db, null, "SELECT 1 FROM ERP_Users LIMIT 1") != null)
                    throw new InvalidOperationException("The first account already exists. Reopen Fee Sign In.");
                if (password.Length < 12)
                    throw new InvalidOperationException("Use at least 12 characters for the first administrator password.");
                Execute(db, null, "INSERT INTO ERP_Users (username,password,role) VALUES (@user,@password,'admin')",
                    ("user", username), ("password", HashPassword(password)));
            }

            var account = Read(db, null, "SELECT * FROM ERP_Users WHERE username=@user LIMIT 1", ("user", username))
                .FirstOrDefault();
            if (account == null || !MatchesPassword(password, Value(account, "password")))
                throw new InvalidOperationException("Invalid username or password.");
            if (account.ContainsKey("is_active") && !Flag(account, "is_active"))
                throw new InvalidOperationException("This account is disabled.");
            string role = Value(account, "role").Trim().ToLowerInvariant();
            if (role is not ("admin" or "cashier"))
                throw new InvalidOperationException("Fee forms require an administrator or cashier account.");

            if (!Value(account, "password").StartsWith("pbkdf2_sha256$", StringComparison.Ordinal))
                Execute(db, null, "UPDATE ERP_Users SET password=@password WHERE username=@user",
                    ("password", HashPassword(password)), ("user", Value(account, "username")));
            EnsureSchema(db);
            return new FeeService(settings, Value(account, "username"), role);
        }));

    internal Task<bool> CreateCashierAsync(string username, string password) => WriteAsync((db, tx) =>
    {
        if (role != "admin")
            throw new InvalidOperationException("Only a fee administrator can create a cashier account.");
        string name = Required(username, "cashier username");
        if (name.Length > 50 || password.Length < 12)
            throw new InvalidOperationException("Use a username up to 50 characters and a password of at least 12 characters.");
        if (Scalar(db, tx, "SELECT 1 FROM ERP_Users WHERE username=@user LIMIT 1", ("user", name)) != null)
            throw new InvalidOperationException("That username already exists.");
        Execute(db, tx, "INSERT INTO ERP_Users (username,password,role) VALUES (@user,@password,'cashier')",
            ("user", name), ("password", HashPassword(password)));
        Audit(db, tx, "CREATE_FEE_CASHIER", "fee_account", name, new FeeRow(), after: new { username = name });
        return true;
    });

    private static string HashPassword(string password)
    {
        const int iterations = 390_000;
        using var hash = new Rfc2898DeriveBytes(password, 16, iterations, HashAlgorithmName.SHA256);
        return $"pbkdf2_sha256${iterations}${Convert.ToBase64String(hash.Salt)}${Convert.ToBase64String(hash.GetBytes(32))}";
    }

    private static bool MatchesPassword(string password, string stored)
    {
        if (stored.Length == 0)
            return false;
        if (!stored.StartsWith("pbkdf2_sha256$", StringComparison.Ordinal))
            return EqualBytes(Encoding.UTF8.GetBytes(stored), Encoding.UTF8.GetBytes(password));

        string[] parts = stored.Split('$');
        if (parts.Length != 4 || !int.TryParse(parts[1], out int iterations) || iterations is < 1 or > 2_000_000)
            return false;
        try
        {
            byte[] digest = Convert.FromBase64String(parts[3]);
            using var hash = new Rfc2898DeriveBytes(password, Convert.FromBase64String(parts[2]), iterations,
                HashAlgorithmName.SHA256);
            return EqualBytes(digest, hash.GetBytes(32));
        }
        catch (Exception error) when (error is FormatException or ArgumentException)
        {
            return false;
        }
    }

    private static bool EqualBytes(byte[] left, byte[] right)
    {
        if (left.Length != right.Length)
            return false;
        int difference = 0;
        for (int i = 0; i < left.Length; i++)
            difference |= left[i] ^ right[i];
        return difference == 0;
    }

    private static void RequireBaseSchema(MySqlConnection db)
    {
        if (!Exists(db, "fees_feestructure") || !Exists(db, "studfulldetails"))
            throw new InvalidOperationException("Install the school database before opening the fee forms.");
    }

    private static void EnsureSchema(MySqlConnection db)
    {
        var additions = new (string Table, string Column, string Definition)[]
        {
            ("fees_feestructure", "Installments", "SMALLINT UNSIGNED NOT NULL DEFAULT 1"),
            ("fees_feestransactions", "Payment_Mode", "VARCHAR(40) NULL"),
            ("fees_feestransactions", "Ack_Number", "VARCHAR(120) NULL"),
            ("fees_feestransactions", "ConcessionSnapshot", "JSON NULL"),
            ("studfulldetails", "Deactive", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("fee_consessions", "ConcessionMode", "VARCHAR(12) NOT NULL DEFAULT 'amount'"),
            ("fee_consessions", "ConcessionValue", "DECIMAL(18,2) NULL"),
            ("fee_consessions", "ValidFrom", "DATE NULL"),
            ("fee_consessions", "ValidTo", "DATE NULL"),
            ("fee_consessions", "ApprovalRequired", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("fee_consessions", "ApprovalStatus", "VARCHAR(12) NOT NULL DEFAULT 'approved'"),
            ("fee_consessions", "ApprovedBy", "VARCHAR(50) NULL"),
            ("fee_consessions", "ApprovedAt", "DATETIME NULL")
        };
        var columns = Read(db, null, """
            SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
              AND TABLE_NAME IN ('fees_feestructure','fees_feestransactions','fee_consessions','studfulldetails')
            """).Select(row => Value(row, "TABLE_NAME") + "." + Value(row, "COLUMN_NAME"))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (table, column, definition) in additions)
        {
            if (!columns.Contains(table + "." + column))
                Execute(db, null, $"ALTER TABLE `{table}` ADD COLUMN `{column}` {definition}");
        }

        if (!Exists(db, "fee_counters"))
            Execute(db, null, """
                CREATE TABLE IF NOT EXISTS fee_counters (
                    name VARCHAR(50) PRIMARY KEY, value INT NOT NULL
                ) ENGINE=InnoDB
                """);
        if (!Exists(db, "fees_audit_log"))
            Execute(db, null, """
                CREATE TABLE IF NOT EXISTS fees_audit_log (
                    id INT AUTO_INCREMENT PRIMARY KEY, action VARCHAR(60) NOT NULL, entity_type VARCHAR(60) NOT NULL,
                    entity_id VARCHAR(80), stud_id VARCHAR(45), course VARCHAR(45), section VARCHAR(45),
                    academic_year VARCHAR(45), fee_type VARCHAR(80), amount DOUBLE, receipt_no VARCHAR(45),
                    remarks VARCHAR(300), actor_username VARCHAR(60), actor_role VARCHAR(30), payload_json LONGTEXT,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
    }

    private static int NextId(MySqlConnection db, MySqlTransaction tx, string table, string column = "ID") =>
        checked(Convert.ToInt32(Scalar(db, tx, $"SELECT COALESCE(MAX(`{column}`),0) FROM `{table}`")) + 1);

    private static int NextPaymentNumber(MySqlConnection db, MySqlTransaction tx, string name, string column)
    {
        int next = NextId(db, tx, "fees_feestransactions", column);
        Execute(db, tx, """
            INSERT INTO fee_counters (name,value) VALUES (@name,@next)
            ON DUPLICATE KEY UPDATE value=GREATEST(value+1,@next)
            """, ("name", name), ("next", next));
        return Convert.ToInt32(Scalar(db, tx, "SELECT value FROM fee_counters WHERE name=@name", ("name", name)));
    }

    private void Audit(MySqlConnection db, MySqlTransaction tx, string action, string entity, object id, FeeRow entry,
        object? before = null, object? after = null, string? remarks = null)
    {
        Execute(db, tx, """
            INSERT INTO fees_audit_log (action,entity_type,entity_id,stud_id,course,section,academic_year,
                fee_type,amount,receipt_no,actor_username,actor_role,payload_json,remarks)
            VALUES (@action,@entity,@id,@student,@course,@section,@year,@type,@amount,@receipt,@actor,@role,@payload,@remarks)
            """, ("action", action), ("entity", entity), ("id", Convert.ToString(id, CultureInfo.InvariantCulture)),
            ("student", Value(entry, "Stud_ID")), ("course", Value(entry, "Course")), ("section", Value(entry, "Section")),
            ("year", Value(entry, "AcademicYear")), ("type", entry.ContainsKey("Feetype") ? Value(entry, "Feetype") : Value(entry, "Type")),
            ("amount", entry.ContainsKey("Amount_Paid") ? Amount(entry, "Amount_Paid") : Amount(entry, "Amount")),
            ("receipt", Value(entry, "Fee_Reciept_No")), ("actor", actor), ("role", role),
            ("payload", json.Serialize(new { before, after })), ("remarks", remarks));
    }

    private static FeeRow Success(string message) => new() { ["message"] = message };

    private static string Required(string value, string field) => string.IsNullOrWhiteSpace(value)
        ? throw new InvalidOperationException($"Provide a value for {field}.") : value.Trim();

    private static decimal Money(decimal amount, bool positive = false)
    {
        if (amount < 0 || decimal.Round(amount, 2) != amount || (positive && amount == 0))
            throw new InvalidOperationException(positive
                ? "Enter a positive amount with up to two decimal places."
                : "Enter a nonnegative amount with up to two decimal places.");
        return amount;
    }

    private static decimal Round(decimal amount) => decimal.Round(amount, 2, MidpointRounding.AwayFromZero);
    private static string Date(DateTime value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Time(DateTime value) => value.ToString("HH:mm", CultureInfo.InvariantCulture);

}
