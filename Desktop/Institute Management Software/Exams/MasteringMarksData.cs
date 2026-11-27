using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class MasteringMarksData
{
    private static readonly int[] PaperNumbers = Enumerable.Range(1, 12).ToArray();
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
    private const string ExamFilter = "Course=@course AND AcademicYear=@year AND Exam=@exam";
    private const string SheetFilter = ExamFilter + " AND Section=@section";
    internal sealed record Context(string Year, string[] Courses);
    internal sealed record SheetKey(string Course, string Section, string Exam, string Year);
    internal sealed record Paper(int Index, string Name, decimal Maximum, decimal Pass);
    internal sealed record GradeRule(decimal From, decimal To, string Grade, string Remark);
    internal sealed record Row(long Id, string StudentId, string Name, string AdmissionNo, string?[] Values)
    {
        internal string Version { get; init; } = "";
    }
    internal sealed record Sheet(SheetKey Key, Paper[] Papers, Row[] Rows, GradeRule[] Grades, string Status, long Revision);
    internal sealed record Edit(Row Original, IReadOnlyDictionary<int, string?> Values);
    internal sealed record HistoryEntry(long Id, string Student, string Action, string Actor, string Created, string Before, string After);

    internal static Task<Context> LoadContextAsync() => LocalQuery.RunAsync(async db =>
    {
        var yearRows = await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false);
        string year = yearRows.Rows.Count == 0 ? "" : LocalQuery.Text(yearRows.Rows[0], "AcademicYear");
        var courses = await ChoicesAsync(db, "Course",
            "SELECT Course FROM primarydata_courses WHERE COALESCE(`Show`,1)=1 ORDER BY Course",
            "SELECT Course FROM primarydata_courses ORDER BY Course",
            "SELECT DISTINCT Course FROM studfulldetails ORDER BY Course").ConfigureAwait(false);
        return new Context(year, courses);
    });

    internal static Task<string[]> LoadSectionsAsync(string course) => LocalQuery.RunAsync(async db =>
    {
        var args = new[] { ("course", (object)course) };
        var sections = await OptionalReadAsync(db,
            "SELECT Section FROM primarydata_sections WHERE Course=@course ORDER BY Section", args).ConfigureAwait(false);
        var choices = ChoiceValues(sections, "Section");
        if (choices.Length > 0) return choices;
        string active = await ActiveStudentCondition(db).ConfigureAwait(false);
        return ChoiceValues(await LocalQuery.ReadAsync(db, $"""
            SELECT DISTINCT TRIM(Section) Section FROM studfulldetails
            WHERE Course=@course AND {active} ORDER BY Section
            """, args).ConfigureAwait(false), "Section");
    });

    internal static Task<string[]> LoadExamsAsync(string course, string year) => LocalQuery.RunAsync(async db =>
    {
        try { return ChoiceValues(await ExamListData.ReadAsync(db, course, year).ConfigureAwait(false), "Exam"); }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { return []; }
    });

    internal static Task<Sheet> LoadSheetAsync(SheetKey key) => InWorkspaceAsync(async (store, active) =>
    {
        var workspace = await LockWorkspaceAsync(store, key).ConfigureAwait(false);
        return await ReadSheetAsync(store, key, workspace.Status, workspace.Revision, active, provision: true).ConfigureAwait(false);
    });

    internal static Task<Sheet> LoadCopySourceAsync(SheetKey key) => InWorkspaceAsync((store, active) =>
        ReadSheetAsync(store, key, "draft", 0, active, provision: false));

    internal static Task<HistoryEntry[]> LoadHistoryAsync(SheetKey key, long before) => InWorkspaceAsync(async (store, _) =>
    {
        var data = await store.ReadAsync("""
            SELECT h.*, m.Stud_Name AS student FROM marks_entry_history h
            LEFT JOIN exams_marks m ON m.ID=h.marks_id
            WHERE h.scope=@scope AND (@before=0 OR h.id<@before)
            ORDER BY h.id DESC LIMIT 100
            """, ("scope", Scope(key)), ("before", before)).ConfigureAwait(false);
        return data.Rows.Cast<DataRow>().Select(row => new HistoryEntry(Id(row, "id"),
            LocalQuery.Text(row, "student"), LocalQuery.Text(row, "action"), LocalQuery.Text(row, "actor"),
            LocalQuery.Text(row, "created_at"), LocalQuery.Text(row, "before_json"), LocalQuery.Text(row, "after_json"))).ToArray();
    });

    internal static Task<Sheet> SubmitAsync(Sheet sheet, string actor) => InWorkspaceAsync(async (store, active) =>
    {
        var key = sheet.Key;
        var scope = Scope(key);
        var version = await LockWorkspaceAsync(store, key).ConfigureAwait(false);
        if (version.Status != "draft" || version.Revision != sheet.Revision)
            throw new InvalidOperationException("The marksheet changed. Reload before changing review status.");
        var current = await ReadSheetAsync(store, key, version.Status, version.Revision, active, provision: true).ConfigureAwait(false);
        if (current.Revision != sheet.Revision || current.Rows.Length != sheet.Rows.Length)
            throw new InvalidOperationException("The marksheet roster changed. Reload before changing review status.");
        if (current.Rows.Length == 0 || current.Grades.Length == 0 || current.Papers.Length == 0 ||
            current.Rows.Any(row =>
            {
                if (current.Papers.Any(p => row.Values[p.Index - 1] == null)) return true;
                var scored = current.Papers.Where(p => row.Values[p.Index - 1] != "EX").ToArray();
                if (scored.Length == 0) return false;
                decimal maximum = scored.Sum(p => p.Maximum);
                if (maximum == 0) return true;
                decimal percentage = Math.Round(scored.Sum(p => Numeric(row.Values[p.Index - 1])) * 100 / maximum, 1, MidpointRounding.AwayFromZero);
                return !current.Grades.Any(rule => percentage >= rule.From && percentage <= rule.To);
            }))
            throw new InvalidOperationException("Complete all entries and configure grade rules before submitting.");
        string name = string.IsNullOrWhiteSpace(actor) ? "Staff" : actor.Substring(0, Math.Min(100, actor.Length));
        await store.ExecuteAsync("""
            UPDATE marks_workspace SET status='submitted', revision=revision+1, updated_by=@actor WHERE scope=@scope
            """, ("scope", scope), ("actor", name)).ConfigureAwait(false);
        await store.ExecuteAsync("""
            INSERT INTO marks_entry_history(scope,marks_id,actor,action,before_json,after_json)
            VALUES (@scope,NULL,@actor,'submit','{"status":"draft"}','{"status":"submitted"}')
            """, ("scope", scope), ("actor", name)).ConfigureAwait(false);
        return current with { Status = "submitted", Revision = current.Revision + 1 };
    });

    internal static Task<Sheet> SaveAsync(Sheet sheet, IReadOnlyCollection<Edit> edits, string actor) =>
        InWorkspaceAsync(async (store, active) =>
        {
            var key = sheet.Key;
            var workspace = await LockWorkspaceAsync(store, key).ConfigureAwait(false);
            if (workspace.Status != "draft")
                throw new InvalidOperationException("This marksheet is submitted, approved or locked. Return it to draft before editing.");
            var configured = await GetPapersAsync(store, key).ConfigureAwait(false);
            var papers = configured.ToDictionary(paper => paper.Index);

            var stored = await ReadSheetAsync(store, key, workspace.Status, workspace.Revision, active, provision: false).ConfigureAwait(false);
            var rows = stored.Rows.ToDictionary(row => row.Id);
            actor = string.IsNullOrWhiteSpace(actor) ? "Staff" : actor;
            if (actor.Length > 100) actor = actor.Substring(0, 100);
            string scope = Scope(key);
            foreach (var edit in edits.OrderBy(edit => edit.Original.Id))
            {
                if (!rows.TryGetValue(edit.Original.Id, out var current) || current.Version != edit.Original.Version)
                    throw new InvalidOperationException($"{edit.Original.Name}: marks changed since loading. Reload and review your changes.");
                if (edit.Values.Count == 0) continue;

                var after = (string?[])current.Values.Clone();
                foreach (var pair in edit.Values)
                {
                    if (!papers.TryGetValue(pair.Key, out var paper))
                        throw new InvalidOperationException("The exam paper configuration changed. Reload the marksheet.");
                    after[pair.Key - 1] = Normalize(pair.Value, paper.Maximum > 0 ? paper.Maximum : 100);
                }

                var args = Arguments(key).Concat(new[] { ("student", (object)current.StudentId) }).ToArray();
                var absent = await store.ReadAsync($"SELECT * FROM exams_absents WHERE {SheetFilter} AND Stud_ID=@student FOR UPDATE", args).ConfigureAwait(false);
                long absentId = absent.Rows.Count > 0
                    ? Id(absent.Rows[absent.Rows.Count - 1], "ID")
                    : await InsertStudentAsync(store, "exams_absents", key, current.StudentId, current.Name).ConfigureAwait(false);
                var set = string.Join(", ", edit.Values.Keys.Select(index => $"`Paper-{index}`=@mark{index}"));
                await store.ExecuteAsync($"UPDATE exams_marks SET {set} WHERE ID=@id",
                    edit.Values.Keys.Select(index => ($"mark{index}", (object)Numeric(after[index - 1])))
                        .Concat(new[] { ("id", (object)current.Id) }).ToArray()).ConfigureAwait(false);
                await store.ExecuteAsync($"UPDATE exams_absents SET {set} WHERE ID=@id",
                    edit.Values.Keys.Select(index => ($"mark{index}", (object)(after[index - 1] == "AB" ? 1 : 0)))
                        .Concat(new[] { ("id", (object)absentId) }).ToArray()).ConfigureAwait(false);
                await WriteStateAsync(store, current.Id, after).ConfigureAwait(false);
                await store.ExecuteAsync("""
                    INSERT INTO marks_entry_history(scope, marks_id, actor, action, before_json, after_json)
                    VALUES (@scope, @id, @actor, 'edit', @before, @after)
                    """, ("scope", scope), ("id", current.Id), ("actor", actor),
                    ("before", StateJson(current.Values)), ("after", StateJson(after))).ConfigureAwait(false);
            }

            long revision = workspace.Revision;
            if (edits.Any(edit => edit.Values.Count > 0))
            {
                await store.ExecuteAsync("""
                    UPDATE marks_workspace SET revision=revision+1, updated_by=@actor WHERE scope=@scope
                    """, ("scope", scope), ("actor", actor)).ConfigureAwait(false);
                revision++;
            }
            return await ReadSheetAsync(store, key, workspace.Status, revision, active, provision: false).ConfigureAwait(false);
        });

    internal static string? Normalize(string? text, decimal maximum)
    {
        string value = (text ?? "").Trim().ToUpperInvariant();
        if (value.Length == 0) return null;
        if (value is "A" or "AB" or "ABSENT") return "AB";
        if (value is "EX" or "EXEMPT") return "EX";
        if (!Regex.IsMatch(value, @"\A[0-9]+(?:\.[0-9]+)?\z") ||
            !decimal.TryParse(value, NumberStyles.AllowDecimalPoint, Invariant, out decimal number) || number > maximum)
            throw new FormatException($"Enter 0–{maximum.ToString(Invariant)}, AB (absent), EX (exempt), or leave blank.");
        return number.ToString("G29", Invariant);
    }

    internal static decimal Numeric(string? value) =>
        decimal.TryParse(value, NumberStyles.Float, Invariant, out decimal number) ? number : 0;

    private static async Task<Sheet> ReadSheetAsync(Store store, SheetKey key, string status, long revision, string active, bool provision)
    {
        var papers = await GetPapersAsync(store, key).ConfigureAwait(false);
        var args = Arguments(key);
        var students = await store.ReadAsync($"""
            SELECT Stud_ID, Stud_Name, AdmnNo FROM studfulldetails
            WHERE Course=@course AND Section=@section AND {active}
            """, args).ConfigureAwait(false);
        var marks = IndexByStudent(await store.ReadAsync($"""
            SELECT m.*, s.values_json FROM exams_marks m LEFT JOIN marks_entry_state s ON s.marks_id=m.ID
            WHERE m.Course=@course AND m.AcademicYear=@year AND m.Exam=@exam AND m.Section=@section ORDER BY m.ID
            """, args).ConfigureAwait(false));
        var absents = IndexByStudent(await store.ReadAsync($"""
            SELECT * FROM exams_absents WHERE {SheetFilter} ORDER BY ID
            """, args).ConfigureAwait(false));
        var rows = new List<Row>();
        bool inserted = false;
        foreach (DataRow student in students.Rows.Cast<DataRow>().OrderBy(row => LocalQuery.Text(row, "Stud_Name"), StringComparer.Ordinal))
        {
            string studentId = LocalQuery.Text(student, "Stud_ID");
            string name = LocalQuery.Text(student, "Stud_Name");
            marks.TryGetValue(studentId, out var markRow);
            absents.TryGetValue(studentId, out var absent);
            if (markRow is null && (!provision || status != "draft")) continue;
            if (absent is null && provision && status == "draft")
            {
                long id = await InsertStudentAsync(store, "exams_absents", key, studentId, name).ConfigureAwait(false);
                absent = (await store.ReadAsync("SELECT * FROM exams_absents WHERE ID=@id", ("id", id)).ConfigureAwait(false)).Rows[0];
                absents[studentId] = absent;
            }
            if (markRow is null)
            {
                long id = await InsertStudentAsync(store, "exams_marks", key, studentId, name).ConfigureAwait(false);
                await WriteStateAsync(store, id, new string?[PaperNumbers.Length]).ConfigureAwait(false);
                markRow = (await store.ReadAsync("""
                    SELECT m.*, s.values_json FROM exams_marks m JOIN marks_entry_state s ON s.marks_id=m.ID WHERE m.ID=@id
                    """, ("id", id)).ConfigureAwait(false)).Rows[0];
                marks[studentId] = markRow;
                inserted = true;
            }
            var values = GetValues(markRow, absent);
            rows.Add(new Row(Id(markRow, "ID"), studentId, name, LocalQuery.Text(student, "AdmnNo"), values)
            {
                Version = new JavaScriptSerializer().Serialize(new object?[]
                {
                    PaperNumbers.Select(index => LocalQuery.Text(markRow, $"Paper-{index}")).ToArray(),
                    PaperNumbers.Select(index => absent == null ? "" : LocalQuery.Text(absent, $"Paper-{index}")).ToArray(),
                    values
                })
            });
        }
        if (inserted)
        {
            await store.ExecuteAsync("UPDATE marks_workspace SET revision=revision+1 WHERE scope=@scope", ("scope", Scope(key))).ConfigureAwait(false);
            revision++;
        }
        var grades = await store.ReadAsync($"""
            SELECT Grade, Min, Max, Remark FROM exams_grades WHERE {ExamFilter} ORDER BY Max DESC, Min DESC, Grade
            """, args).ConfigureAwait(false);
        return new Sheet(key, papers, rows.ToArray(), grades.Rows.Cast<DataRow>().Select(row =>
            new GradeRule(LocalQuery.Amount(row, "Min"), LocalQuery.Amount(row, "Max"),
                LocalQuery.Text(row, "Grade"), LocalQuery.Text(row, "Remark"))).ToArray(), status, revision);
    }

    private static async Task<Paper[]> GetPapersAsync(Store store, SheetKey key)
    {
        var args = Arguments(key);
        var config = await store.ReadAsync($"SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE {ExamFilter} LIMIT 1", args).ConfigureAwait(false);
        var counts = await store.ReadAsync("""
            SELECT Total_Papers FROM exams_pd_total_papers WHERE Course=@course AND AcademicYear=@year LIMIT 1
            """, args).ConfigureAwait(false);
        int count = counts.Rows.Count == 0 ? 12 : Convert.ToInt32(LocalQuery.Amount(counts.Rows[0], "Total_Papers"));
        if (config.Rows.Count == 0) return [];
        var row = config.Rows[0];
        return PaperNumbers.Take(count).Select(index => new Paper(index, LocalQuery.Text(row, $"Paper{index}").Trim(),
            LocalQuery.Amount(row, $"MaxMark{index}"), LocalQuery.Amount(row, $"PassMark{index}"))).ToArray();
    }

    private static string?[] GetValues(DataRow row, DataRow? absent)
    {
        string json = LocalQuery.Text(row, "values_json");
        var metadata = json.Length == 0 ? new Dictionary<string, object?>() :
            new JavaScriptSerializer().Deserialize<Dictionary<string, object?>>(json);
        return PaperNumbers.Select(index =>
        {
            if (metadata.TryGetValue($"mark{index}", out var explicitValue) && (explicitValue == null || explicitValue is "EX"))
                return (string?)explicitValue;
            if (absent != null && LocalQuery.Amount(absent, $"Paper-{index}") != 0) return "AB";
            return LocalQuery.Amount(row, $"Paper-{index}").ToString("G29", Invariant);
        }).ToArray();
    }

    private static Task<int> WriteStateAsync(Store store, long id, string?[] values) => store.ExecuteAsync("""
        INSERT INTO marks_entry_state(marks_id, values_json) VALUES (@id, @json)
        ON DUPLICATE KEY UPDATE values_json=VALUES(values_json)
        """, ("id", id), ("json", StateJson(values)));

    private static string StateJson(string?[] values) => new JavaScriptSerializer().Serialize(
        PaperNumbers.ToDictionary(index => $"mark{index}", index =>
        {
            var value = values[index - 1];
            return value is null or "AB" or "EX" ? (object?)value : Numeric(value);
        }));

    private static async Task<string> ActiveStudentCondition(MySqlConnection db) =>
        await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false) ? "COALESCE(Deactive,0)=0" : "1=1";

    private static async Task<long> InsertStudentAsync(Store store, string table, SheetKey key, string student, string name)
    {
        var highest = await store.ReadAsync($"SELECT ID FROM {table} ORDER BY ID DESC LIMIT 1 FOR UPDATE").ConfigureAwait(false);
        long id = highest.Rows.Count == 0 ? 1 : checked(Id(highest.Rows[0], "ID") + 1);
        await store.ExecuteAsync($"""
            INSERT INTO {table}(ID, Stud_ID, Stud_Name, Course, Section, AcademicYear, Exam)
            VALUES (@id, @student, @name, @course, @section, @year, @exam)
            """, Arguments(key).Concat(new[] { ("id", (object)id), ("student", (object)student), ("name", (object)name) }).ToArray())
            .ConfigureAwait(false);
        return id;
    }

    private static Task<T> InWorkspaceAsync<T>(Func<Store, string, Task<T>> operation) => LocalQuery.RunAsync(async db =>
    {
        string active = await ActiveStudentCondition(db).ConfigureAwait(false);
        await EnsureWorkspaceAsync(db).ConfigureAwait(false);
        for (int attempt = 0; ; attempt++)
        {
            using var transaction = db.BeginTransaction(IsolationLevel.RepeatableRead);
            try
            {
                var result = await operation(new Store(db, transaction), active).ConfigureAwait(false);
                transaction.Commit();
                return result;
            }
            catch (MySqlException error) when (attempt < 2 && error.Number is 1062 or 1213)
            {
                // The web allocates the same legacy numeric IDs. Retry the whole transaction after a collision.
                transaction.Rollback();
            }
        }
    });

    private static async Task<(string Status, long Revision)> LockWorkspaceAsync(Store store, SheetKey key)
    {
        string scope = Scope(key);
        await store.ExecuteAsync("""
            INSERT INTO marks_workspace(scope) VALUES (@scope) ON DUPLICATE KEY UPDATE scope=VALUES(scope)
            """, ("scope", scope)).ConfigureAwait(false);
        var row = (await store.ReadAsync("""
            SELECT status, revision FROM marks_workspace WHERE scope=@scope FOR UPDATE
            """, ("scope", scope)).ConfigureAwait(false)).Rows[0];
        return (LocalQuery.Text(row, "status"), Id(row, "revision"));
    }

    private static async Task EnsureWorkspaceAsync(MySqlConnection db)
    {
        string[] statements =
        [
            """
            CREATE TABLE IF NOT EXISTS marks_workspace (
                scope CHAR(64) PRIMARY KEY, status VARCHAR(20) NOT NULL DEFAULT 'draft',
                revision BIGINT NOT NULL DEFAULT 0, updated_by VARCHAR(100),
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB
            """,
            """
            CREATE TABLE IF NOT EXISTS marks_entry_state (
                marks_id BIGINT PRIMARY KEY, values_json LONGTEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB
            """,
            """
            CREATE TABLE IF NOT EXISTS marks_entry_history (
                id BIGINT AUTO_INCREMENT PRIMARY KEY, scope CHAR(64) NOT NULL,
                marks_id BIGINT NULL, actor VARCHAR(100) NOT NULL, action VARCHAR(30) NOT NULL,
                before_json LONGTEXT, after_json LONGTEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX marks_history_scope (scope, id)
            ) ENGINE=InnoDB
            """
        ];
        foreach (string statement in statements)
        {
            using var command = LocalQuery.Command(db, statement);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }

    private static string Scope(SheetKey key)
    {
        string json = "[" + string.Join(", ", new[] { key.Course, key.Section, key.Year, key.Exam }.Select(PythonJsonString)) + "]";
        using var hash = SHA256.Create();
        return string.Concat(hash.ComputeHash(Encoding.UTF8.GetBytes(json)).Select(value => value.ToString("x2", Invariant)));
    }

    // Python uses ensure_ascii=False and comma-space separators when hashing workspace keys.
    private static string PythonJsonString(string value)
    {
        var result = new StringBuilder("\"");
        foreach (char character in value)
        {
            result.Append(character switch
            {
                '"' => "\\\"", '\\' => "\\\\", '\b' => "\\b", '\f' => "\\f",
                '\n' => "\\n", '\r' => "\\r", '\t' => "\\t",
                < ' ' => "\\u" + ((int)character).ToString("x4", Invariant), _ => character.ToString()
            });
        }
        return result.Append('"').ToString();
    }

    private static (string Name, object Value)[] Arguments(SheetKey key) =>
        [("course", key.Course), ("section", key.Section), ("year", key.Year), ("exam", key.Exam)];

    private static long Id(DataRow row, string column) => Convert.ToInt64(row[column], Invariant);

    private static Dictionary<string, DataRow> IndexByStudent(DataTable data) => data.Rows.Cast<DataRow>()
        .GroupBy(row => LocalQuery.Text(row, "Stud_ID")).ToDictionary(group => group.Key, group => group.Last());

    private static async Task<DataTable> OptionalReadAsync(MySqlConnection db, string sql, params (string Name, object Value)[] args)
    {
        try { return await LocalQuery.ReadAsync(db, sql, args).ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { return new DataTable(); }
    }

    private static async Task<string[]> ChoicesAsync(MySqlConnection db, string field, params string[] queries)
    {
        foreach (string query in queries)
        {
            var values = ChoiceValues(await OptionalReadAsync(db, query).ConfigureAwait(false), field);
            if (values.Length > 0) return values;
        }
        return [];
    }

    private static string[] ChoiceValues(DataTable rows, string field) =>
        rows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, field)).Where(value => value.Length > 0)
            .Distinct(StringComparer.Ordinal).ToArray();

    private sealed class Store(MySqlConnection connection, MySqlTransaction transaction)
    {
        internal async Task<DataTable> ReadAsync(string sql, params (string Name, object Value)[] args)
        {
            using var command = LocalQuery.Command(connection, sql, args);
            command.Transaction = transaction;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var table = new DataTable();
            table.Load(reader);
            return table;
        }

        internal async Task<int> ExecuteAsync(string sql, params (string Name, object Value)[] args)
        {
            using var command = LocalQuery.Command(connection, sql, args);
            command.Transaction = transaction;
            return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
    }
}
