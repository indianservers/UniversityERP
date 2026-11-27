using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class StudentEditData
{
    internal sealed record Qualification(string Exam, string Board, string Year, string Marks, string Division);
    internal sealed record Student(string Id, string Course, string Section, string Admission, Dictionary<string, string> Fields,
        Qualification[] Qualifications, Insurance Insurance);
    internal sealed record Demographics(string[] Nationalities, string[] Religions, string[] MotherTongues, string[] Categories,
        Dictionary<string, string[]> Subcategories);

    private static readonly string[] Editable =
    [
        "Stud_Name", "SecondName", "SurName", "Identification_Marks_1", "Identification_Marks_2",
        "Father_Name", "Father_Qualification", "Father_Occupation", "Mother_Name", "Mother_Qualification", "Mother_Occupation",
        "Res_Door_no", "Res_Street", "Res_City", "Res_Dist", "Res_Phone_Number", "Office_Door_no", "Office_Street", "Office_City", "Office_Dist", "OfficePhone_Number", "MobileNumber", "EmailId", "EmegencyName", "EmegencyNameNumber", "EmegencyPhysician", "EmegencyPhysicianNum",
        "Sex", "BloodGroup", "DOB", "Doj", "AdmnNo", "APAAR_Number", "Student_Aadhar_Number", "PEN", "Father_Aadhar_Number", "Mother_Aadhar_Number",
        "Nationality", "Religion", "Caste", "Category", "SubCategory", "Mother_Tongue", "Annual_Income", "Course", "Section",
        "Seattype", "Medium", "First_Language", "Second_Language", "Hostler", "Pvt", "Attended_Exam", "Secured_Rank",
        "Batch", "Deactive", "Prev_Institute_Name", "Prev_Institute_classStudied", "Remarks"
    ];
    private static readonly string[] IdColumns = ["stud_id", "studid", "student_id", "stud id"];
    private static readonly string[] NameColumns = ["stud_name", "student_name", "st_name", "stname", "name", "studname", "studentname", "sname"];
    private static readonly string[] MobileColumns = ["mobilenumber", "mobile", "mobile_no", "mobileno", "mobile_number"];

    internal static Task<Student?> LoadAsync(string id) => LocalQuery.RunAsync(db => ReadAsync(db, null, id));
    internal static Task<byte[]?> LoadPhotoAsync(string id) => LocalQuery.RunAsync(db => Task.FromResult(FeeService.ReadStudentPhoto(db, id)));

    internal static Task<Dictionary<string, string[]>> LoadAcademicChoicesAsync() => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT 'Seattype' AS Field, Seattype AS Choice FROM primarydata_seattype
            UNION ALL SELECT 'Medium', Medium FROM primarydata_medium
            UNION ALL SELECT 'First_Language', FL FROM primarydata_firstlanguage
            UNION ALL SELECT 'Second_Language', SL FROM primarydata_secondlanguage
            UNION ALL SELECT 'Attended_Exam', Attended_Exam FROM primarydata_attended_exams
            UNION ALL SELECT 'Batch', Batch FROM batcheslist
            ORDER BY Choice
            """).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Field"))
            .ToDictionary(group => group.Key, group => group.Select(row => LocalQuery.Text(row, "Choice"))
                .Where(value => value.Length > 0).Distinct().ToArray());
    });

    internal static Task<Demographics> LoadDemographicsAsync() => LocalQuery.RunAsync(async db =>
    {
        var options = await LocalQuery.ReadAsync(db, """
            SELECT 'Nationality' AS Field, Nation AS Choice FROM primarydata_nationality
            UNION ALL SELECT 'Religion', Religion FROM primarydata_religion
            UNION ALL SELECT 'Mother_Tongue', MT FROM primarydata_mothertongue
            UNION ALL SELECT 'Category', Catogery FROM primarydata_category
            ORDER BY Choice
            """).ConfigureAwait(false);
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT Category, SubCategery FROM primarydata_subcat ORDER BY SubCategery
            """).ConfigureAwait(false);
        string[] Values(string field) => options.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "Field") == field)
            .Select(row => LocalQuery.Text(row, "Choice")).Where(value => value.Length > 0).Distinct().ToArray();
        var subcategories = rows.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Category"))
            .ToDictionary(group => group.Key, group => group.Select(row => LocalQuery.Text(row, "SubCategery"))
                .Where(value => value.Length > 0).Distinct().ToArray());
        return new Demographics(Values("Nationality"), Values("Religion"), Values("Mother_Tongue"), Values("Category"), subcategories);
    });

    internal static Task<Student> SaveAsync(Student original, IReadOnlyDictionary<string, string> draft, byte[]? newPhoto = null,
        Qualification[]? qualifications = null, Insurance? insurance = null)
    {
        if (!draft.TryGetValue("Stud_Name", out string? name) || string.IsNullOrWhiteSpace(name))
            throw new InvalidOperationException("First name is required.");
        if (draft.TryGetValue("AdmnNo", out string? admission) && string.IsNullOrWhiteSpace(admission) &&
            admission != original.Admission)
            throw new InvalidOperationException("Admission number is required.");
        bool replaceQualifications = qualifications != null && !qualifications.SequenceEqual(original.Qualifications);
        return LocalQuery.RunAsync(async db =>
        {
            if (insurance != null && insurance != original.Insurance && (insurance.Life != null || insurance.Health != null))
                await EnsureInsuranceAsync(db).ConfigureAwait(false);
            if (!replaceQualifications)
                return await SaveTransactionAsync(db, original, draft, newPhoto, null, insurance).ConfigureAwait(false);
            return await WithQualificationLockAsync(db,
                () => SaveTransactionAsync(db, original, draft, newPhoto, qualifications, insurance)).ConfigureAwait(false);
        });
    }

    internal static async Task<T> WithQualificationLockAsync<T>(MySqlConnection db, Func<Task<T>> action)
    {
        const string name = "SHA2(CONCAT(DATABASE(), '/student-qualification-id'), 256)";
        using var acquire = LocalQuery.Command(db, $"SELECT GET_LOCK({name}, 5)");
        if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
            throw new InvalidOperationException("Another student qualification save is in progress. Try again.");
        try
        {
            return await action().ConfigureAwait(false);
        }
        finally
        {
            if (db.State == ConnectionState.Open)
            {
                using var release = LocalQuery.Command(db, $"SELECT RELEASE_LOCK({name})");
                try { await release.ExecuteScalarAsync().ConfigureAwait(false); }
                catch (MySqlException) { MySqlConnection.ClearPool(db); }
            }
        }
    }

    private static async Task<Student> SaveTransactionAsync(MySqlConnection db, Student original,
        IReadOnlyDictionary<string, string> draft, byte[]? newPhoto, Qualification[]? qualifications, Insurance? insurance)
    {
        using var tx = db.BeginTransaction(IsolationLevel.ReadCommitted);
        var current = await ReadAsync(db, tx, original.Id).ConfigureAwait(false)
            ?? throw new InvalidOperationException("Student not found.");
        if (qualifications != null && !current.Qualifications.SequenceEqual(original.Qualifications))
            throw new InvalidOperationException("Another user changed these qualifications. Reload the student before saving.");
        var changes = Editable.Where(field => draft.TryGetValue(field, out string? value) && value != original.Fields[field]).ToArray();
        if (changes.Any(field => current.Fields[field] != original.Fields[field]))
            throw new InvalidOperationException("Another user changed these details. Reload the student before saving.");
        if ((changes.Contains("Category") || changes.Contains("SubCategory")) &&
            (current.Fields["Category"] != original.Fields["Category"] || current.Fields["SubCategory"] != original.Fields["SubCategory"]))
            throw new InvalidOperationException("Another user changed the category. Reload the student before saving.");
        bool enrollmentChanged = changes.Contains("Course") || changes.Contains("Section");
        if (enrollmentChanged)
        {
            if (current.Course != original.Course || current.Section != original.Section)
                throw new InvalidOperationException("Another user changed enrollment. Reload the student before saving.");
            using var check = LocalQuery.Command(db, """
                SELECT COUNT(*) FROM primarydata_sections s JOIN primarydata_courses c ON c.Course=s.Course
                WHERE c.`Show`=1 AND s.Course=@course AND s.Section=@section
                """, ("@course", draft["Course"]), ("@section", draft["Section"]));
            check.Transaction = tx;
            if (Convert.ToInt32(await check.ExecuteScalarAsync().ConfigureAwait(false)) == 0)
                throw new InvalidOperationException("Select a visible class and a section that belongs to it.");
        }
        if (newPhoto != null)
        {
            await ExecuteAsync(db, tx, "INSERT INTO studentimages (Stud_ID,Photo,Relation) VALUES (@id,@photo,'Self')",
                ("@id", original.Id), ("@photo", newPhoto)).ConfigureAwait(false);
        }
        if (changes.Length != 0)
        {
            var columns = changes.Select((field, index) => (Name: $"@value{index}", Value: field == "Annual_Income"
                ? (object)ParseIncome(draft[field]) : draft[field])).ToArray();
            string assignments = string.Join(", ", changes.Select((field, index) => $"{Quote(field)}={columns[index].Name}"));
            await ExecuteAsync(db, tx, $"UPDATE studfulldetails SET {assignments} WHERE Stud_ID=@id",
                [.. columns, ("@id", original.Id)]).ConfigureAwait(false);
            bool statusChanged = changes.Contains("Deactive");
            if (changes.Contains("Stud_Name") || changes.Contains("MobileNumber") || enrollmentChanged || statusChanged)
                await UpdateReferencesAsync(db, tx, original.Id, changes.Contains("Stud_Name") ? draft["Stud_Name"] : null,
                    changes.Contains("MobileNumber") ? draft["MobileNumber"] : null,
                    enrollmentChanged ? draft["Course"] : null, enrollmentChanged ? draft["Section"] : null,
                    statusChanged ? draft["Deactive"] : null).ConfigureAwait(false);
        }
        if (qualifications != null)
        {
            await ExecuteAsync(db, tx, "DELETE FROM studacademicdetails WHERE Stud_ID=@student", ("@student", original.Id)).ConfigureAwait(false);
            await InsertQualificationsAsync(db, tx, original.Id, qualifications).ConfigureAwait(false);
        }
        if (insurance != null)
        {
            await SavePolicyAsync(db, tx, original.Id, "life", original.Insurance.Life, current.Insurance.Life, insurance.Life).ConfigureAwait(false);
            await SavePolicyAsync(db, tx, original.Id, "health", original.Insurance.Health, current.Insurance.Health, insurance.Health).ConfigureAwait(false);
        }
        var saved = await ReadAsync(db, tx, original.Id).ConfigureAwait(false)
            ?? throw new InvalidOperationException("Student not found.");
        tx.Commit();
        return saved;
    }

    internal static async Task InsertQualificationsAsync(MySqlConnection db, MySqlTransaction tx, string studentId, Qualification[] qualifications)
    {
        if (qualifications.Length == 0) return;
        using var counter = LocalQuery.Command(db,
            "SELECT COALESCE(MAX(CAST(ID AS UNSIGNED)), 0) FROM studacademicdetails WHERE ID REGEXP '^[0-9]{1,18}$'");
        counter.Transaction = tx;
        long nextId = Convert.ToInt64(await counter.ExecuteScalarAsync().ConfigureAwait(false));
        foreach (var row in qualifications)
        {
            await ExecuteAsync(db, tx, """
                INSERT INTO studacademicdetails (ID, Stud_ID, Qualify_Exam, Board_Institute, Year_Of_Passing, Percentage, Class_Division)
                VALUES (@id, @student, @exam, @board, @year, @marks, @division)
                """, ("@id", (++nextId).ToString(CultureInfo.InvariantCulture)), ("@student", studentId), ("@exam", row.Exam),
                ("@board", row.Board), ("@year", row.Year), ("@marks", row.Marks), ("@division", row.Division)).ConfigureAwait(false);
        }
    }

    internal static double ParseIncome(string value)
    {
        if (value.Length == 0) return 0;
        if (double.TryParse(value, NumberStyles.Float, CultureInfo.CurrentCulture, out double amount) && !double.IsInfinity(amount) && !double.IsNaN(amount))
            return amount;
        throw new InvalidOperationException("Enter a valid annual income.");
    }

    private static async Task<Student?> ReadAsync(MySqlConnection db, MySqlTransaction? tx, string id)
    {
        using var command = LocalQuery.Command(db, "SELECT * FROM studfulldetails WHERE Stud_ID=@id LIMIT 1" +
            (tx == null ? "" : " FOR UPDATE"), ("@id", id));
        command.Transaction = tx;
        var table = new DataTable();
        using (var reader = await command.ExecuteReaderAsync().ConfigureAwait(false)) table.Load(reader);
        if (table.Rows.Count == 0) return null;
        DataRow row = table.Rows[0];
        using var academic = LocalQuery.Command(db, """
            SELECT Qualify_Exam, Board_Institute, Year_Of_Passing, Percentage, Class_Division
            FROM studacademicdetails WHERE Stud_ID=@id ORDER BY LENGTH(ID), ID
            """, ("@id", id));
        academic.Transaction = tx;
        var qualifications = new DataTable();
        using (var reader = await academic.ExecuteReaderAsync().ConfigureAwait(false)) qualifications.Load(reader);
        return new Student(LocalQuery.Text(row, "Stud_ID"), LocalQuery.Text(row, "Course"), LocalQuery.Text(row, "Section"),
            LocalQuery.Text(row, "AdmnNo"), Editable.ToDictionary(field => field, field => LocalQuery.Text(row, field)),
            qualifications.Rows.Cast<DataRow>().Select(item => new Qualification(LocalQuery.Text(item, "Qualify_Exam"),
                LocalQuery.Text(item, "Board_Institute"), LocalQuery.Text(item, "Year_Of_Passing"),
                LocalQuery.Text(item, "Percentage"), LocalQuery.Text(item, "Class_Division"))).ToArray(),
            await ReadInsuranceAsync(db, tx, id).ConfigureAwait(false));
    }

    private static async Task UpdateReferencesAsync(MySqlConnection db, MySqlTransaction tx, string id, string? name, string? mobile,
        string? course, string? section, string? deactive)
    {
        using var command = LocalQuery.Command(db, """
            SELECT c.TABLE_NAME,c.COLUMN_NAME
            FROM information_schema.COLUMNS c JOIN information_schema.TABLES t
              ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME AND t.TABLE_TYPE='BASE TABLE'
            WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME NOT IN ('studfulldetails','deleted_student_archive')
            ORDER BY c.TABLE_NAME,c.ORDINAL_POSITION
            """);
        command.Transaction = tx;
        var schema = new DataTable();
        using (var reader = await command.ExecuteReaderAsync().ConfigureAwait(false)) schema.Load(reader);
        foreach (var table in schema.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "TABLE_NAME")))
        {
            var actual = table.Select(row => LocalQuery.Text(row, "COLUMN_NAME")).ToDictionary(column => column, StringComparer.OrdinalIgnoreCase);
            string? idColumn = IdColumns.Select(alias => actual.TryGetValue(alias, out string? value) ? value : null).FirstOrDefault(value => value != null);
            if (idColumn == null) continue;
            var assignments = new List<string>();
            if (name != null) assignments.AddRange(NameColumns.Where(actual.ContainsKey).Select(alias => $"{Quote(actual[alias])}=@name"));
            if (mobile != null) assignments.AddRange(MobileColumns.Where(actual.ContainsKey).Select(alias => $"{Quote(actual[alias])}=@mobile"));
            if (course != null && actual.TryGetValue("course", out string? courseColumn)) assignments.Add($"{Quote(courseColumn)}=@course");
            if (section != null && actual.TryGetValue("section", out string? sectionColumn)) assignments.Add($"{Quote(sectionColumn)}=@section");
            if (deactive != null && actual.TryGetValue("deactive", out string? deactiveColumn)) assignments.Add($"{Quote(deactiveColumn)}=@deactive");
            if (assignments.Count == 0) continue;
            await ExecuteAsync(db, tx, $"UPDATE {Quote(table.Key)} SET {string.Join(", ", assignments)} WHERE CAST({Quote(idColumn)} AS CHAR)=@id",
                [("@name", (object?)name ?? DBNull.Value), ("@mobile", (object?)mobile ?? DBNull.Value),
                    ("@course", (object?)course ?? DBNull.Value), ("@section", (object?)section ?? DBNull.Value),
                    ("@deactive", (object?)deactive ?? DBNull.Value), ("@id", id)]).ConfigureAwait(false);
        }
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string Name, object Value)[] args)
    {
        using var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static string Quote(string identifier) => "`" + identifier.Replace("`", "``") + "`";
}
