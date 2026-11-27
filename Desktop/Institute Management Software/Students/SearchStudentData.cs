using System.Data;
using System.Text;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class SearchStudentData
{
    internal sealed record Options(string Year, string[] Years, string[] Courses, string[] Sections, string[] Seats, string[] Categories,
        string[] Subcategories, string[] BloodGroups);

    internal static Task<Options> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        async Task<string[]> ReadChoices(string sql) =>
            (await LocalQuery.ReadAsync(db, sql).ConfigureAwait(false)).Rows.Cast<DataRow>()
            .Select(row => Convert.ToString(row[0]) ?? "").Where(value => value.Length != 0).ToArray();

        string year = (await ReadChoices("SELECT AcademicYear FROM academicyear LIMIT 1")).FirstOrDefault() ?? "";
        var fields = await ReadFieldsAsync(db).ConfigureAwait(false);
        var years = fields.Contains("AcademicYear")
            ? await ReadChoices("SELECT DISTINCT AcademicYear FROM studfulldetails WHERE COALESCE(AcademicYear,'')<>'' ORDER BY AcademicYear DESC")
            : [];
        years = new[] { year }.Concat(years).Where(value => value.Length > 0).Distinct().ToArray();
        var courses = await ReadChoices("SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course");
        var sections = await ReadChoices("SELECT DISTINCT Section FROM primarydata_sections ORDER BY Section");
        var seats = await ReadChoices("SELECT DISTINCT SeatType FROM primarydata_seattype ORDER BY SeatType");
        var categories = await ReadChoices("SELECT DISTINCT Catogery FROM primarydata_category ORDER BY Catogery");
        var subcategories = await ReadChoices("SELECT DISTINCT SubCategery FROM primarydata_subcat ORDER BY SubCategery");
        var bloodGroups = await ReadChoices("SELECT DISTINCT BloodGroup FROM studfulldetails WHERE BloodGroup IS NOT NULL AND BloodGroup <> '' ORDER BY BloodGroup");
        return new Options(year, years, courses, sections, seats, categories, subcategories, bloodGroups);
    });

    internal static Task<DataTable> SearchAsync(string quick, IReadOnlyDictionary<string, string> inputs,
        IReadOnlyDictionary<string, string[]> choices, bool includeInactive = false) =>
        LocalQuery.RunAsync(db => SearchAsync(db, quick, inputs, choices, includeInactive: includeInactive));

    internal static Task<DataTable> LookupAsync(string query) => LocalQuery.RunAsync(async db =>
    {
        var keys = new List<string>();
        bool digits = query.All(char.IsDigit);
        if (digits || query.StartsWith("st", StringComparison.OrdinalIgnoreCase)) keys.Add("Stud_ID");
        if (query.StartsWith("adm", StringComparison.OrdinalIgnoreCase)) keys.Add("AdmnNo");
        if (digits && query.Length >= 10) keys.AddRange(["Phone", "Student_Aadhar_Number"]);
        keys.AddRange(["Stud_ID", "AdmnNo", "Phone", "Stud_Name", "Father_Name"]);
        var choices = new Dictionary<string, string[]>();
        var fields = await ReadFieldsAsync(db).ConfigureAwait(false);
        foreach (string key in keys.Distinct())
        {
            var rows = await SearchAsync(db, "", new Dictionary<string, string> { [key] = query }, choices, fields).ConfigureAwait(false);
            if (rows.Rows.Count > 0) return rows;
        }
        return new DataTable();
    });

    private static async Task<HashSet<string>> ReadFieldsAsync(MySqlConnection db)
    {
        var schema = await LocalQuery.ReadAsync(db, "SHOW COLUMNS FROM studfulldetails").ConfigureAwait(false);
        return new HashSet<string>(schema.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Field")),
            StringComparer.OrdinalIgnoreCase);
    }

    private static async Task<DataTable> SearchAsync(MySqlConnection db, string quick, IReadOnlyDictionary<string, string> inputs,
        IReadOnlyDictionary<string, string[]> choices, HashSet<string>? fields = null, bool includeInactive = false)
    {
        fields ??= await ReadFieldsAsync(db).ConfigureAwait(false);
        string Column(string name) => fields.Contains(name) ? name : "NULL";
        string[] projection = ["Stud_ID", "AdmnNo", "Stud_Name", "Father_Name", "Mother_Name", "Course", "Section", "Sex",
            "Category", "Seattype", "SubCategory", "BloodGroup", "MobileNumber", "Dob", "Doj"];
        var addressFields = new[] { "Res_Door_no", "Res_Street", "Res_City", "Res_State" }
            .Select(name => $"NULLIF(TRIM({Column(name)}),'')");
        var sql = new StringBuilder("SELECT ").Append(string.Join(", ", projection.Select(name => $"{Column(name)} AS {name}")))
            .Append($", IF(COALESCE({Column("Hostler")},0)<>0,'Yes','No') AS Hostel, {Column("Res_Phone_Number")} AS Landline")
            .Append($", CONCAT_WS(', ', {string.Join(", ", addressFields)}) AS Address");
        if (includeInactive)
        {
            string active = $"COALESCE({Column("Deactive")},0)=0";
            var pendingChecks = new List<string>();
            if (fields.Contains("Student_Aadhar_Number"))
                pendingChecks.Add("TRIM(COALESCE(Student_Aadhar_Number,''))=''");
            if (fields.Contains("PEN") || fields.Contains("APAAR_Number"))
                pendingChecks.Add($"(TRIM(COALESCE({Column("PEN")},''))='' AND TRIM(COALESCE({Column("APAAR_Number")},''))='')");
            string pending = pendingChecks.Count == 0 ? "FALSE" : string.Join(" OR ", pendingChecks);
            sql.Append($", CASE WHEN NOT ({active}) THEN 'Inactive' " +
                $"WHEN {pending} THEN 'Pending' ELSE 'Active' END AS RosterStatus");
        }
        sql.Append(" FROM studfulldetails WHERE 1=1");
        if (!includeInactive && fields.Contains("Deactive"))
            sql.Append(" AND COALESCE(Deactive,0)=0");
        var parameters = new List<(string Name, object Value)>();
        string Parameter(object value)
        {
            string name = $"@p{parameters.Count}";
            parameters.Add((name, value));
            return name;
        }
        string Find(string key) => inputs.TryGetValue(key, out string? value) ? value : "";
        if (fields.Contains("AcademicYear") && Find("AcademicYear") is { Length: > 0 } year)
        {
            string parameter = Parameter(year);
            sql.Append($" AND (AcademicYear={parameter} OR (COALESCE(AcademicYear,'')='' AND " +
                $"(SELECT AcademicYear FROM academicyear LIMIT 1)={parameter}))");
        }
        if (quick.Length != 0)
        {
            string exact = Parameter(quick);
            string part = Parameter($"%{quick}%");
            string[] searchable = ["Stud_Name", "SecondName", "SurName", "Father_Name", "Mother_Name", "MobileNumber",
                "Res_Phone_Number", "OfficePhone_Number", "PEN", "APAAR_Number", "Student_Aadhar_Number"];
            sql.Append($" AND ({Column("Stud_ID")}={exact} OR {Column("AdmnNo")}={exact} OR ")
                .Append(string.Join(" OR ", searchable.Select(field => $"{Column(field)} LIKE {part}"))).Append(')');
        }
        foreach (string field in new[] { "AdmnNo", "Stud_ID" })
            if (Find(field) is { Length: > 0 } value) sql.Append($" AND {Column(field)}={Parameter(value)}");
        foreach (string field in new[] { "Stud_Name", "SecondName", "SurName", "Father_Name", "Mother_Name", "PEN",
            "APAAR_Number", "Student_Aadhar_Number", "Father_Aadhar_Number", "Mother_Aadhar_Number", "Batch", "Res_City" })
            if (Find(field) is { Length: > 0 } value) sql.Append($" AND {Column(field)} LIKE {Parameter($"%{value}%")}");
        if (Find("Phone") is { Length: > 0 } phone)
        {
            string match = Parameter($"%{phone}%");
            sql.Append($" AND ({Column("OfficePhone_Number")} LIKE {match} OR {Column("Res_Phone_Number")} LIKE {match} OR {Column("MobileNumber")} LIKE {match})");
        }
        foreach (string field in new[] { "Course", "Section", "Sex", "Category", "SubCategory", "Seattype", "BloodGroup", "Hostler" })
        {
            if (!choices.TryGetValue(field, out var values) || values.Length == 0) continue;
            string items = string.Join(", ", values.Distinct().Select(value => Parameter(field == "Hostler" ? (object)(value == "Yes" ? 1 : 0) : value)));
            string valueColumn = Column(field);
            if (field == "Sex")
                valueColumn = $"CASE UPPER(TRIM({valueColumn})) WHEN 'M' THEN 'Male' WHEN 'F' THEN 'Female' ELSE {valueColumn} END";
            sql.Append($" AND {valueColumn} IN ({items})");
        }
        sql.Append(" ORDER BY Stud_Name, Stud_ID");
        return await LocalQuery.ReadAsync(db, sql.ToString(), parameters.ToArray()).ConfigureAwait(false);
    }
}
