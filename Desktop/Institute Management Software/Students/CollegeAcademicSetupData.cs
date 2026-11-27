using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class CollegeAcademicSetupData
{
    internal sealed record Curriculum(long Id, string Department, string Programme, string Batch, string Regulation, string Calendar)
    {
        public string Label => $"{Department} / {Programme} · {Batch} · {Regulation}";
    }

    internal sealed record Subject(long Id, long CurriculumId, int Term, string Code, string Title,
        string Category, decimal Credits, string Component, string ElectiveGroup, string Prerequisite);

    internal sealed record Workspace(string CurrentYear, string[] Years, Curriculum[] Curricula, Subject[] Subjects);

    private static readonly string[] CollegeProfiles =
        ["affiliated_degree", "affiliated_engineering", "autonomous_degree", "autonomous_engineering"];

    internal static Task<Workspace> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        await RequireCollegeAsync(db, null).ConfigureAwait(false);
        await EnsureSchemaAsync(db).ConfigureAwait(false);
        var curricula = await LocalQuery.ReadAsync(db, "SELECT * FROM college_curricula ORDER BY department,programme,batch,regulation").ConfigureAwait(false);
        var subjects = await LocalQuery.ReadAsync(db, "SELECT * FROM college_subjects ORDER BY curriculum_id,semester,code").ConfigureAwait(false);
        var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false);
        string current = Convert.ToString(await ScalarAsync(db, null, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false)) ?? "";
        return new Workspace(current, years.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "AcademicYears")).Where(year => year.Length > 0).ToArray(),
            curricula.Rows.Cast<DataRow>().Select(row => new Curriculum(Convert.ToInt64(row["id"]), LocalQuery.Text(row,"department"),
                LocalQuery.Text(row,"programme"), LocalQuery.Text(row,"batch"), LocalQuery.Text(row,"regulation"), LocalQuery.Text(row,"term_type"))).ToArray(),
            subjects.Rows.Cast<DataRow>().Select(row => new Subject(Convert.ToInt64(row["id"]), Convert.ToInt64(row["curriculum_id"]),
                Convert.ToInt32(row["semester"]), LocalQuery.Text(row,"code"), LocalQuery.Text(row,"title"), LocalQuery.Text(row,"subject_category"),
                LocalQuery.Amount(row,"credits"), LocalQuery.Text(row,"component"), LocalQuery.Text(row,"elective_group"), LocalQuery.Text(row,"prerequisite_code"))).ToArray());
    });

    internal static Task<long> AddCurriculumAsync(string department, string programme, string batch, string regulation, string calendar) =>
        WriteAsync((db, tx) => InsertAsync(db, tx, """
            INSERT INTO college_curricula (department,programme,batch,regulation,term_type)
            VALUES (@department,@programme,@batch,@regulation,@calendar)
            """, ("department", Required(department,80,"Department")), ("programme", Required(programme,100,"Programme / branch")),
            ("batch", Required(batch,20,"Admission batch")), ("regulation", Required(regulation,45,"University regulation")),
            ("calendar", ValidChoice(calendar, ["annual","semester"], "calendar"))));

    internal static Task<long> AddSubjectAsync(Subject subject) => WriteAsync(async (db, tx) =>
    {
        if (subject.Term is < 1 or > 20 || subject.Credits < 0 || subject.Credits > 99.99m || decimal.Round(subject.Credits, 2) != subject.Credits)
            throw new InvalidOperationException("Use term 1–20 and credits between 0 and 99.99 (up to two decimal places).");
        if (await ScalarAsync(db, tx, "SELECT id FROM college_curricula WHERE id=@id", ("id",subject.CurriculumId)).ConfigureAwait(false) == null)
            throw new InvalidOperationException("Curriculum not found.");
        if (subject.Prerequisite.Length > 0 && await ScalarAsync(db, tx, """
            SELECT id FROM college_subjects WHERE curriculum_id=@id AND semester<@term AND code=@code LIMIT 1
            """, ("id",subject.CurriculumId), ("term",subject.Term), ("code",subject.Prerequisite)).ConfigureAwait(false) == null)
            throw new InvalidOperationException("Prerequisite must be a subject in an earlier term of this curriculum.");

        return await InsertAsync(db, tx, """
            INSERT INTO college_subjects (curriculum_id,semester,code,title,credits,component,elective_group,prerequisite_code,subject_category)
            VALUES (@id,@term,@code,@title,@credits,@component,@group,@prerequisite,@category)
            """, ("id",subject.CurriculumId), ("term",subject.Term), ("code",Required(subject.Code,32,"University subject code")),
            ("title",Required(subject.Title,120,"Subject title")), ("credits",subject.Credits),
            ("component",ValidChoice(subject.Component,["theory","practical","project","viva"],"component")),
            ("group",subject.ElectiveGroup), ("prerequisite",subject.Prerequisite),
            ("category",ValidChoice(subject.Category,["core","major","minor","multidisciplinary","skill","elective"],"subject category"))).ConfigureAwait(false);
    });

    internal static Task<long> AddLabBatchAsync(long subject, string year, string name) => WriteAsync(async (db, tx) =>
    {
        if (await ScalarAsync(db, tx, "SELECT id FROM college_subjects WHERE id=@id AND component='practical'", ("id",subject)).ConfigureAwait(false) == null)
            throw new InvalidOperationException("Select a practical subject.");
        if (await ScalarAsync(db, tx, "SELECT 1 FROM academicyears WHERE AcademicYears=@year LIMIT 1", ("year",year)).ConfigureAwait(false) == null)
            throw new InvalidOperationException("Add this academic year in Administration first.");
        return await InsertAsync(db, tx, """
            INSERT INTO college_lab_batches (subject_id,academic_year,name) VALUES (@subject,@year,@name)
            """, ("subject",subject), ("year",year), ("name",Required(name,60,"Batch name"))).ConfigureAwait(false);
    });

    private static async Task RequireCollegeAsync(MySqlConnection db, MySqlTransaction? tx)
    {
        if (tx == null && !await LocalQuery.HasColumnAsync(db,"school_profile","institution_profile").ConfigureAwait(false))
            throw new InvalidOperationException("Select a college profile in Institute Setup.");
        string sql = tx == null ? "SELECT institution_profile FROM school_profile WHERE id=1" :
            "SELECT institution_profile FROM school_profile WHERE id=1 FOR UPDATE";
        string profile = Convert.ToString(await ScalarAsync(db,tx,sql).ConfigureAwait(false)) ?? "";
        if (!CollegeProfiles.Contains(profile,StringComparer.Ordinal))
            throw new InvalidOperationException("Select a college profile in Institute Setup.");
    }

    private static Task<long> WriteAsync(Func<MySqlConnection,MySqlTransaction,Task<long>> operation) => LocalQuery.RunAsync(async db =>
    {
        await RequireCollegeAsync(db,null).ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        await RequireCollegeAsync(db,tx).ConfigureAwait(false);
        long id = await operation(db,tx).ConfigureAwait(false);
        tx.Commit();
        return id;
    });

    private static async Task EnsureSchemaAsync(MySqlConnection db)
    {
        foreach (string sql in new[]
        {
            """
            CREATE TABLE IF NOT EXISTS college_curricula (
                id BIGINT PRIMARY KEY AUTO_INCREMENT, department VARCHAR(80) NOT NULL, programme VARCHAR(100) NOT NULL,
                batch VARCHAR(20) NOT NULL, regulation VARCHAR(45) NOT NULL, term_type VARCHAR(12) NOT NULL DEFAULT 'semester',
                UNIQUE KEY (department,programme,batch,regulation)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS college_subjects (
                id BIGINT PRIMARY KEY AUTO_INCREMENT, curriculum_id BIGINT NOT NULL, semester SMALLINT NOT NULL, code VARCHAR(32) NOT NULL,
                title VARCHAR(120) NOT NULL, credits DECIMAL(5,2) NOT NULL, component VARCHAR(12) NOT NULL, elective_group VARCHAR(45) NOT NULL,
                prerequisite_code VARCHAR(32) NOT NULL DEFAULT '', subject_category VARCHAR(20) NOT NULL DEFAULT 'core',
                UNIQUE KEY (curriculum_id,semester,code), FOREIGN KEY (curriculum_id) REFERENCES college_curricula(id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """,
            """
            CREATE TABLE IF NOT EXISTS college_lab_batches (
                id BIGINT PRIMARY KEY AUTO_INCREMENT, subject_id BIGINT NOT NULL, academic_year VARCHAR(45) NOT NULL, name VARCHAR(60) NOT NULL,
                UNIQUE KEY (subject_id,academic_year,name), FOREIGN KEY (subject_id) REFERENCES college_subjects(id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        })
        {
            using var command = LocalQuery.Command(db,sql);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        foreach (var definition in new[]
        {
            ("college_curricula","term_type","VARCHAR(12) NOT NULL DEFAULT 'semester'"),
            ("college_subjects","prerequisite_code","VARCHAR(32) NOT NULL DEFAULT ''"),
            ("college_subjects","subject_category","VARCHAR(20) NOT NULL DEFAULT 'core'")
        })
        {
            if (await LocalQuery.HasColumnAsync(db,definition.Item1,definition.Item2).ConfigureAwait(false)) continue;
            using var command = LocalQuery.Command(db,$"ALTER TABLE {definition.Item1} ADD COLUMN {definition.Item2} {definition.Item3}");
            try { await command.ExecuteNonQueryAsync().ConfigureAwait(false); }
            catch (MySqlException error) when (error.Number == 1060) { }
        }
    }

    private static async Task<long> InsertAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string,object)[] values)
    {
        using var command = LocalQuery.Command(db,sql,values);
        command.Transaction = tx;
        try { await command.ExecuteNonQueryAsync().ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number == 1062) { throw new InvalidOperationException("This record already exists.",error); }
        return command.LastInsertedId;
    }

    private static async Task<object?> ScalarAsync(MySqlConnection db,MySqlTransaction? tx,string sql,params (string,object)[] values)
    {
        using var command = LocalQuery.Command(db,sql,values);
        command.Transaction = tx;
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }

    private static string Required(string value,int length,string label)
    {
        string input = value.Trim();
        if (input.Length == 0 || input.Length > length)
            throw new InvalidOperationException($"{label} must contain 1 to {length} characters.");
        return input;
    }

    private static string ValidChoice(string value,string[] options,string name) =>
        options.Contains(value,StringComparer.Ordinal) ? value : throw new InvalidOperationException("Select a valid "+name+".");
}
