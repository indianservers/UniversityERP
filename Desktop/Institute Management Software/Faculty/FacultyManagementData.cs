using System.Data;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class FacultyManagementData
{
    internal sealed record CoreProfile(string FirstName, string LastName, string Department, string Designation,
        string Qualification, string Experience, string Gender, string JoiningDate, string Mobile, string Email,
        string FacultyType, string Employment);

    internal static Task<DataTable> LoadAsync() => LocalQuery.RunAsync(db => ReadRegistryAsync(db));

    internal static async Task<DataTable> ReadRegistryAsync(MySqlConnection db, MySqlTransaction? transaction = null,
        string? facultyId = null)
    {
        var extendedFields = new[] { "PrimarySubject", "SecondarySubject", "SubjectSpecialization", "ReportingTo",
            "AadhaarNo", "PanNo", "BankAccountNo", "BankName", "IFSCCode", "SalaryGrade", "UANNo", "PFNo",
            "ESINo", "BiometricEnrollID", "AcademicData", "EmergencyContactName", "EmergencyContactNo",
            "AlternateMobile", "CurrentAddress", "PermanentAddress", "City", "State", "Pincode", "Country" };
        var schema = await ReadAsync(db, transaction, """
            SELECT COLUMN_NAME FROM information_schema.columns
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='faculty_profile_extended'
            """).ConfigureAwait(false);
        var columns = schema.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "COLUMN_NAME"))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        bool hasExtended = columns.Contains("FacultyID");
        string join = hasExtended ? "LEFT JOIN faculty_profile_extended e ON e.FacultyID = f.Facultyid" : "";
        string projection = string.Join(", ", extendedFields.Select(field =>
            hasExtended && columns.Contains(field) ? $"e.`{field}`" : $"NULL AS `{field}`"));
        string scope = facultyId == null
            ? "ORDER BY f.Faculty_Name, f.Last_Name, f.Facultyid"
            : transaction == null ? "WHERE f.Facultyid=@facultyId" : "WHERE f.Facultyid=@facultyId FOR UPDATE";
        return await ReadAsync(db, transaction, $"""
            SELECT f.Facultyid, f.Faculty_Name, f.Last_Name,
                   TRIM(CONCAT(COALESCE(f.Faculty_Name,''),' ',COALESCE(f.Last_Name,''))) AS FullName,
                   f.Designation, f.department, f.Qualification, f.Experience, f.Gender, f.doj, f.MobileNo, f.email,
                   f.Employment_Type, f.Teaching_Nonteaching, COALESCE(CAST(f.Active AS UNSIGNED),1) AS ActiveFlag,
                   {projection}
            FROM faculty f
            {join}
            {scope}
            """, ("facultyId", facultyId ?? "")).ConfigureAwait(false);
    }

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction? transaction,
        string sql, params (string Name, object Value)[] values)
    {
        using var command = LocalQuery.Command(db, sql, values);
        command.Transaction = transaction;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var table = new DataTable();
        table.Load(reader);
        return table;
    }

    internal static Task<int> SetStatusAsync(DataRow expected, bool active, string reason, string actor) =>
        LocalQuery.RunAsync(async db =>
        {
            reason = reason.Trim();
            if (reason.Length is 0 or > 300) throw new InvalidOperationException("Enter a reason of 1 to 300 characters.");
            await EnsureStatusHistoryAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction();
            string facultyId = LocalQuery.Text(expected, "Facultyid");
            DataRow current = await LockCurrentAsync(db, transaction, facultyId, expected).ConfigureAwait(false);
            bool previous = LocalQuery.Amount(current, "ActiveFlag") != 0;
            if (previous == active) throw new InvalidOperationException("Faculty already has this status. Refresh the registry.");

            using var set = LocalQuery.Command(db, "UPDATE faculty SET Active=@active WHERE Facultyid=@id",
                ("active", active ? 1 : 0), ("id", facultyId));
            set.Transaction = transaction;
            int rows = await set.ExecuteNonQueryAsync().ConfigureAwait(false);
            await AddStatusHistoryAsync(db, transaction, facultyId, previous, active, reason, actor).ConfigureAwait(false);
            transaction.Commit();
            return rows;
        });

    internal static Task<int> BulkUpdateAsync(DataRow[] expected, string department, string designation, bool? active, string actor) =>
        LocalQuery.RunAsync(async db =>
        {
            if (department.Length == 0 && designation.Length == 0 && active == null)
                throw new InvalidOperationException("Choose at least one bulk value.");
            if (expected.Length == 0) throw new InvalidOperationException("No faculty records to update.");
            if (active != null) await EnsureStatusHistoryAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction();
            foreach (DataRow row in expected.OrderBy(row => LocalQuery.Text(row, "Facultyid"), StringComparer.Ordinal))
            {
                string id = LocalQuery.Text(row, "Facultyid");
                DataRow current = await LockCurrentAsync(db, transaction, id, row).ConfigureAwait(false);
                bool previous = LocalQuery.Amount(current, "ActiveFlag") != 0;
                using var command = LocalQuery.Command(db, """
                    UPDATE faculty SET department=COALESCE(@department,department), Designation=COALESCE(@designation,Designation),
                        Active=COALESCE(@active,Active)
                    WHERE Facultyid=@id
                    """, ("id", id), ("department", Blank(department)), ("designation", Blank(designation)),
                    ("active", active != null && active.Value != previous ? (object)(active.Value ? 1 : 0) : DBNull.Value));
                command.Transaction = transaction;
                await command.ExecuteNonQueryAsync().ConfigureAwait(false);
                if (active != null && previous != active.Value)
                    await AddStatusHistoryAsync(db, transaction, id, previous, active.Value,
                        "Status changed in profile editor", actor).ConfigureAwait(false);
            }
            transaction.Commit();
            return expected.Length;
        });

    private static async Task EnsureStatusHistoryAsync(MySqlConnection db)
    {
        if (await LocalQuery.HasColumnAsync(db, "faculty_status_history", "id").ConfigureAwait(false)) return;
        using var schema = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS faculty_status_history (
                id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                FacultyID VARCHAR(45) NOT NULL,
                PreviousActive TINYINT(1) NOT NULL,
                NextActive TINYINT(1) NOT NULL,
                Reason VARCHAR(300) NOT NULL,
                ChangedBy VARCHAR(100) NOT NULL,
                ChangedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                KEY idx_faculty_status_history (FacultyID, id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task AddStatusHistoryAsync(MySqlConnection db, MySqlTransaction transaction,
        string id, bool previous, bool active, string reason, string actor)
    {
        using var history = LocalQuery.Command(db, """
            INSERT INTO faculty_status_history (FacultyID,PreviousActive,NextActive,Reason,ChangedBy)
            VALUES (@id,@previous,@active,@reason,@actor)
            """, ("id", id), ("previous", previous ? 1 : 0), ("active", active ? 1 : 0),
            ("reason", reason), ("actor", actor));
        history.Transaction = transaction;
        await history.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    internal static async Task<int> UpdateCoreAsync(DataRow expected, CoreProfile profile)
    {
        ValidateCore(profile);
        return await LocalQuery.RunAsync(async db =>
        {
            using var transaction = db.BeginTransaction();
            string id = LocalQuery.Text(expected, "Facultyid");
            await LockCurrentAsync(db, transaction, id, expected).ConfigureAwait(false);
            await EnsureUniqueCoreAsync(db, transaction, id, profile).ConfigureAwait(false);
            using var command = LocalQuery.Command(db, """
                UPDATE faculty SET Faculty_Name=@first, Last_Name=@last, department=@department, Designation=@designation,
                    Qualification=@qualification, Experience=@experience, Gender=@gender, doj=@joined, MobileNo=@mobile,
                    email=@email, Teaching_Nonteaching=@type, Employment_Type=@employment
                WHERE Facultyid=@id
                """, ("id", id), ("first", profile.FirstName), ("last", Blank(profile.LastName)),
                ("department", Blank(profile.Department)), ("designation", Blank(profile.Designation)),
                ("qualification", Blank(profile.Qualification)), ("experience", Blank(profile.Experience)),
                ("gender", Blank(profile.Gender)), ("joined", Blank(profile.JoiningDate)),
                ("mobile", Blank(profile.Mobile)), ("email", Blank(profile.Email)),
                ("type", Blank(profile.FacultyType)), ("employment", Blank(profile.Employment)));
            command.Transaction = transaction;
            int updated = await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            transaction.Commit();
            return updated;
        }).ConfigureAwait(false);
    }

    internal static void ValidateCore(CoreProfile profile)
    {
        if (profile.FirstName.Length == 0) throw new InvalidOperationException("First name is required.");
        if (profile.Email.Length > 0 && !Regex.IsMatch(profile.Email, @"\A[^\s@]+@[^\s@]+\.[^\s@]+\z"))
            throw new InvalidOperationException("Enter a valid official email address.");
    }

    internal static async Task EnsureUniqueCoreAsync(MySqlConnection db, MySqlTransaction transaction, string? id,
        CoreProfile profile, bool normalizeMobile = false)
    {
        string mobileSql = normalizeMobile
            ? "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(MobileNo,''),' ',''),'-',''),'(',''),')',''),'+','')"
            : "LOWER(TRIM(COALESCE(MobileNo,'')))";
        string normalizedMobile = normalizeMobile ? Regex.Replace(profile.Mobile, @"\D", "") : profile.Mobile;
        var duplicate = await ReadAsync(db, transaction, $"""
            SELECT Facultyid,
                   LOWER(TRIM(COALESCE(Faculty_Name,''))) = LOWER(@first)
                       AND LOWER(TRIM(COALESCE(Last_Name,''))) = LOWER(@last) AS SameName,
                   @mobile <> '' AND {mobileSql} = LOWER(@mobile) AS SameMobile,
                   @email <> '' AND LOWER(TRIM(COALESCE(email,''))) = LOWER(@email) AS SameEmail
            FROM faculty WHERE (@id IS NULL OR Facultyid <> @id) AND (
                (LOWER(TRIM(COALESCE(Faculty_Name,''))) = LOWER(@first) AND LOWER(TRIM(COALESCE(Last_Name,''))) = LOWER(@last)) OR
                (@mobile <> '' AND {mobileSql} = LOWER(@mobile)) OR
                (@email <> '' AND LOWER(TRIM(COALESCE(email,''))) = LOWER(@email)))
            ORDER BY Facultyid LIMIT 1
            """, ("id", (object?)id ?? DBNull.Value), ("first", profile.FirstName), ("last", profile.LastName),
            ("mobile", normalizedMobile), ("email", profile.Email)).ConfigureAwait(false);
        if (duplicate.Rows.Count != 0)
        {
            DataRow conflict = duplicate.Rows[0];
            string field = LocalQuery.Amount(conflict, "SameName") != 0 ? "Faculty name" :
                LocalQuery.Amount(conflict, "SameMobile") != 0 ? "Mobile number" : "Email";
            throw new InvalidOperationException($"{field} already used by Faculty ID {LocalQuery.Text(conflict, "Facultyid")}.");
        }
    }

    private static object Blank(string value) => value.Length == 0 ? DBNull.Value : value;

    private static async Task<DataRow> LockCurrentAsync(MySqlConnection db, MySqlTransaction transaction, string id, DataRow expected)
    {
        var saved = await ReadRegistryAsync(db, transaction, id).ConfigureAwait(false);
        if (saved.Rows.Count == 0) throw new InvalidOperationException("Faculty not found. Refresh the registry.");
        DataRow current = saved.Rows[0];
        if (saved.Columns.Cast<DataColumn>().Any(column => !Equals(current[column], expected[column.ColumnName])))
            throw new InvalidOperationException("Profile changed in another session. Refresh the registry before saving.");
        return current;
    }

    internal static string Skills(string academicData)
    {
        if (academicData.Length == 0) return "";
        try
        {
            var serializer = new JavaScriptSerializer();
            if (serializer.DeserializeObject(academicData) is not Dictionary<string, object> document ||
                !document.TryGetValue("skills", out var value) || value is not object[] entries) return "";
            return string.Join(", ", entries.OfType<Dictionary<string, object>>()
                .Select(entry => entry.TryGetValue("name", out var name) ? (name as string)?.Trim() : null)
                .Where(name => !string.IsNullOrEmpty(name)));
        }
        catch (ArgumentException) { return ""; }
        catch (InvalidOperationException) { return ""; }
    }
}
