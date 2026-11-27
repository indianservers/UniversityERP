using System.Data;
using System.Text.RegularExpressions;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class FacultyImportData
{
    internal sealed record Entry(int Number, Dictionary<string, string> Values)
    {
        internal string Value(string key) => Values.TryGetValue(key, out var value) ? value : "";
        internal string Id => Value("faculty_id");
        internal string Name => (Value("first_name") + " " + Value("last_name")).Trim();
        internal bool Active => Value("active").ToLowerInvariant() is not ("0" or "false" or "inactive" or "no");
    }

    internal sealed record PreviewRow(Entry Entry, string[] Errors);

    private static readonly (string Key, string Column, int Length)[] Core =
    {
        ("faculty_id","Facultyid",45), ("first_name","Faculty_Name",45), ("last_name","Last_Name",45),
        ("designation","Designation",45), ("department","department",45), ("qualification","Qualification",45),
        ("experience","Experience",45), ("gender","Gender",45), ("dob","DOB",45), ("doj","doj",45),
        ("mobile_no","MobileNo",45), ("email","email",45), ("teaching_nonteaching","Teaching_Nonteaching",45),
        ("employment_type","Employment_Type",45)
    };

    private static readonly (string Key, string Column, int Length)[] Extended =
    {
        ("faculty_id","FacultyID",45), ("primary_subject","PrimarySubject",80), ("aadhaar_no","AadhaarNo",45),
        ("pan_no","PanNo",45), ("bank_account_no","BankAccountNo",60), ("ifsc_code","IFSCCode",30)
    };

    private static readonly (string Key, string Table, string Column, string Label)[] Identity =
    {
        ("mobile_no","faculty","MobileNo","Mobile No"), ("email","faculty","email","Email"),
        ("aadhaar_no","faculty_profile_extended","AadhaarNo","Aadhaar No"),
        ("pan_no","faculty_profile_extended","PanNo","PAN No"),
        ("bank_account_no","faculty_profile_extended","BankAccountNo","Bank Account No")
    };

    internal static Task<PreviewRow[]> PreviewAsync(Entry[] entries) =>
        LocalQuery.RunAsync(db => ValidateAsync(db, null, entries));

    internal static Task<int> SaveAsync(Entry[] entries) => LocalQuery.RunAsync(async db =>
    {
        await EnsureExtendedAsync(db).ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.Serializable);
        var validation = await ValidateAsync(db, tx, entries).ConfigureAwait(false);
        var invalid = validation.FirstOrDefault(row => row.Errors.Length > 0);
        if (invalid != null)
            throw new InvalidOperationException($"Row {invalid.Entry.Number}: {string.Join(" ", invalid.Errors)}");

        foreach (var entry in entries)
        {
            foreach (var field in Identity.Where(field => entry.Value(field.Key).Length > 0))
            {
                string? holder = await ScalarAsync(db, tx, $"""
                    SELECT TRIM(CONCAT_WS(' ', f.Faculty_Name, f.Last_Name))
                    FROM {field.Table} x JOIN faculty f ON f.Facultyid=x.Facultyid
                    WHERE LOWER(TRIM(x.{field.Column}))=LOWER(@value) LIMIT 1
                    """, ("value", entry.Value(field.Key))).ConfigureAwait(false);
                if (holder != null)
                    throw new InvalidOperationException($"Row {entry.Number}: {field.Label} already used by {holder}.");
            }
            await InsertAsync(db, tx, "faculty", Core, entry, includeStatus: true).ConfigureAwait(false);
            await InsertAsync(db, tx, "faculty_profile_extended", Extended, entry, includeStatus: false).ConfigureAwait(false);
        }
        tx.Commit();
        return entries.Length;
    });

    private static async Task<PreviewRow[]> ValidateAsync(MySqlConnection db, MySqlTransaction? tx, Entry[] entries)
    {
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<PreviewRow>();
        foreach (var entry in entries)
        {
            var errors = new List<string>();
            if (entry.Id.Length == 0) errors.Add("Faculty ID is required.");
            else
            {
                if (!ids.Add(entry.Id)) errors.Add("Duplicate Faculty ID inside import file.");
                if (await ScalarAsync(db, tx, "SELECT Facultyid FROM faculty WHERE Facultyid=@id LIMIT 1",
                    ("id", entry.Id)).ConfigureAwait(false) != null)
                    errors.Add("Faculty ID already exists in live records.");
                if (await ScalarAsync(db, tx, "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@id LIMIT 1",
                    ("id", entry.Id)).ConfigureAwait(false) != null)
                    errors.Add("Faculty ID is already used as a Student ID.");
            }
            if (entry.Name.Length > 0 && !names.Add(entry.Name)) errors.Add("Duplicate faculty name inside import file.");
            if (entry.Value("first_name").Length == 0) errors.Add("First name is required.");
            else
            {
                string? duplicate = await ScalarAsync(db, tx, """
                    SELECT Facultyid FROM faculty
                    WHERE LOWER(TRIM(Faculty_Name))=LOWER(@first)
                      AND LOWER(TRIM(COALESCE(Last_Name,'')))=LOWER(@last) LIMIT 1
                    """, ("first", entry.Value("first_name")), ("last", entry.Value("last_name"))).ConfigureAwait(false);
                if (duplicate != null) errors.Add($"Faculty name already exists for Faculty ID {duplicate}.");
            }

            foreach (var field in Core.Concat(Extended.Skip(1)))
                if (entry.Value(field.Key).Length > field.Length)
                    errors.Add($"{field.Key.Replace('_', ' ')} exceeds {field.Length} characters.");
            string email = entry.Value("email");
            if (email.Length > 0 && !Regex.IsMatch(email, @"\A[^\s@]+@[^\s@]+\.[^\s@]+\z"))
                errors.Add("Enter a valid official email address.");
            result.Add(new PreviewRow(entry, errors.ToArray()));
        }
        return result.ToArray();
    }

    private static async Task<string?> ScalarAsync(MySqlConnection db, MySqlTransaction? tx, string sql,
        params (string Name, object Value)[] values)
    {
        using var command = LocalQuery.Command(db, sql, values);
        command.Transaction = tx;
        return (await command.ExecuteScalarAsync().ConfigureAwait(false))?.ToString();
    }

    private static async Task InsertAsync(MySqlConnection db, MySqlTransaction tx, string table,
        (string Key, string Column, int Length)[] fields, Entry entry, bool includeStatus)
    {
        string columns = string.Join(", ", fields.Select(field => field.Column));
        var values = fields.Select(field => (field.Key, (object)(entry.Value(field.Key).Length > 0
            ? entry.Value(field.Key) : DBNull.Value))).ToList();
        if (includeStatus)
        {
            columns += ", Active";
            values.Add(("active", entry.Active ? 1 : 0));
        }
        string placeholders = string.Join(", ", values.Select(value => "@" + value.Item1));
        using var command = LocalQuery.Command(db, $"INSERT INTO {table} ({columns}) VALUES ({placeholders})", values.ToArray());
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    internal static async Task EnsureExtendedAsync(MySqlConnection db)
    {
        using var command = LocalQuery.Command(db, """
            CREATE TABLE IF NOT EXISTS faculty_profile_extended (
                FacultyID VARCHAR(45) NOT NULL PRIMARY KEY, MaritalStatus VARCHAR(45), AadhaarNo VARCHAR(45),
                PanNo VARCHAR(45), EmergencyContactName VARCHAR(80), EmergencyContactNo VARCHAR(45),
                AlternateMobile VARCHAR(45), CurrentAddress VARCHAR(200), PermanentAddress VARCHAR(200),
                City VARCHAR(60), State VARCHAR(60), Pincode VARCHAR(20), Country VARCHAR(60),
                BankName VARCHAR(80), BankAccountNo VARCHAR(60), IFSCCode VARCHAR(30), BranchName VARCHAR(80),
                UANNo VARCHAR(45), PFNo VARCHAR(45), ESINo VARCHAR(45), SalaryGrade VARCHAR(45),
                ReportingTo VARCHAR(80), SubjectSpecialization VARCHAR(200), PrimarySubject VARCHAR(80),
                SecondarySubject VARCHAR(80), ShiftName VARCHAR(45), JoiningSource VARCHAR(80),
                TransportRequired VARCHAR(20), HostelIncharge VARCHAR(20), BiometricEnrollID VARCHAR(45),
                AcademicData LONGTEXT CHARACTER SET utf8mb4
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
