using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class MasteringExamsData
{
    internal sealed record Setup(string Year, string[] Courses);
    internal sealed record Selection(string Year, string Course);
    internal sealed record ExamInfo(string Name, bool Configured);
    internal sealed record CourseWorkspace(int Count, ExamInfo[] Exams);
    internal sealed record Paper(int Index, string Name, int Maximum, int Pass);
    internal sealed record EditorSnapshot(int Count, Paper[] Papers);
    internal sealed record Version(long Id, int Count, string SavedAt, string Action, string SavedBy)
    {
        public string Display => $"{SavedAt} · {Action} · {SavedBy}";
    }

    internal static Task<Setup> LoadAsync() => LocalQuery.RunAsync(async db =>
    {
        using var year = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
        var courses = await LocalQuery.ReadAsync(db,
            "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course").ConfigureAwait(false);
        return new Setup(Convert.ToString(await year.ExecuteScalarAsync().ConfigureAwait(false)) ?? "",
            courses.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Course")).Where(name => name.Length > 0).ToArray());
    });

    internal static Task<CourseWorkspace> LoadCourseAsync(Selection scope) => LocalQuery.RunAsync(async db =>
    {
        int count = await ReadCountAsync(db, null, scope).ConfigureAwait(false);
        if (count < 0)
            count = await WriteAsync(async (connection, tx) =>
            {
                int existing = await ReadCountAsync(connection, tx, scope).ConfigureAwait(false);
                if (existing >= 0) return existing;
                await WriteCountAsync(connection, tx, scope, 0).ConfigureAwait(false);
                return 0;
            }).ConfigureAwait(false);
        var exams = await ExamListData.ReadAsync(db, scope.Course, scope.Year).ConfigureAwait(false);
        var definitions = await ReadAsync(db, null,
            "SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year ORDER BY ID",
            ScopeArgs(scope)).ConfigureAwait(false);
        var configured = definitions.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Exam"))
            .ToDictionary(group => group.Key, group => IsConfigured(ToPapers(group.First()), count));
        return new CourseWorkspace(count, exams.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Exam")).Distinct()
            .Select(name => new ExamInfo(name, configured.TryGetValue(name, out bool set) && set)).ToArray());
    });

    internal static Task<Paper[]> LoadPapersAsync(Selection scope, string exam) =>
        LocalQuery.RunAsync(db => ReadPapersAsync(db, null, scope, exam));

    internal static Task<EditorSnapshot> LoadEditorAsync(Selection scope, string exam) => LocalQuery.RunAsync(async db =>
    {
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        int count = Math.Max(0, await ReadCountAsync(db, tx, scope).ConfigureAwait(false));
        var papers = await ReadPapersAsync(db, tx, scope, exam).ConfigureAwait(false);
        tx.Commit();
        return new EditorSnapshot(count, papers);
    });

    internal static Task<Dictionary<string, Paper[]>> LoadPaperSetsAsync(Selection scope) => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT * FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year ORDER BY ID
            """, ScopeArgs(scope)).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Exam"))
            .ToDictionary(group => group.Key, group => ToPapers(group.First()));
    });

    internal static Task SetCountAsync(Selection scope, int count)
    {
        if (count is < 1 or > 12) throw new InvalidOperationException("Total papers must be between 1 and 12.");
        return WriteAsync((db, tx) => WriteCountAsync(db, tx, scope, count));
    }

    internal static Task AddAsync(Selection scope, string exam) => WriteAsync((db, tx) =>
        AddRecordAsync(db, tx, scope, ValidName(exam)));

    internal static Task DuplicateAsync(Selection scope, string source, string target) => WriteAsync(async (db, tx) =>
    {
        await EnsureExamAsync(db, tx, scope, source).ConfigureAwait(false);
        target = ValidName(target);
        var papers = await ReadPapersAsync(db, tx, scope, source).ConfigureAwait(false);
        await AddRecordAsync(db, tx, scope, target).ConfigureAwait(false);
        await StorePapersAsync(db, tx, scope, target, papers).ConfigureAwait(false);
        int count = Math.Max(0, await ReadCountAsync(db, tx, scope).ConfigureAwait(false));
        await SnapshotAsync(db, tx, scope, target, count, papers, "save").ConfigureAwait(false);
    }, history: true);

    internal static Task<long> SaveAsync(Selection scope, string source, string[] targets, Paper[] papers, EditorSnapshot expected) =>
        WriteAsync(async (db, tx) =>
        {
            await EnsureExamAsync(db, tx, scope, source).ConfigureAwait(false);
            int count = Math.Max(0, await ReadCountAsync(db, tx, scope).ConfigureAwait(false));
            var current = await ReadPapersAsync(db, tx, scope, source).ConfigureAwait(false);
            if (count != expected.Count || !current.SequenceEqual(expected.Papers))
                throw new InvalidOperationException("The saved configuration changed after you opened this draft. Reopen the exam to review the saved version.");
            return await SaveVersionsAsync(db, tx, scope, targets, papers, count).ConfigureAwait(false);
        }, history: true);

    internal static Task<Version[]> HistoryAsync(Selection scope, string exam) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "exam_configuration_history", "id").ConfigureAwait(false)) return [];
        var rows = await ReadAsync(db, null, """
            SELECT id,total_papers,saved_at,action,saved_by FROM exam_configuration_history
            WHERE course=@course AND academic_year=@year AND exam=@exam ORDER BY id DESC LIMIT 50
            """, ScopeArgs(scope, exam)).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new Version(
            Convert.ToInt64(row["id"]), Convert.ToInt32(row["total_papers"]),
            Convert.ToString(row["saved_at"], CultureInfo.CurrentCulture) ?? "",
            LocalQuery.Text(row, "action"), LocalQuery.Text(row, "saved_by"))).ToArray();
    });

    internal static Task RestoreAsync(Selection scope, string exam, long version) => WriteAsync(async (db, tx) =>
    {
        var rows = await ReadAsync(db, tx, """
            SELECT total_papers,papers_json FROM exam_configuration_history
            WHERE id=@id AND course=@course AND academic_year=@year AND exam=@exam
            """, [.. ScopeArgs(scope, exam), ("id", version)]).ConfigureAwait(false);
        if (rows.Rows.Count == 0) throw new InvalidOperationException("Configuration version not found for this exam.");
        int count = Convert.ToInt32(rows.Rows[0]["total_papers"]);
        int previous = Math.Max(0, await ReadCountAsync(db, tx, scope).ConfigureAwait(false));
        var serialized = new JavaScriptSerializer().Deserialize<Dictionary<string, object>[]>(LocalQuery.Text(rows.Rows[0], "papers_json"));
        var papers = serialized.Select(row => new Paper(Convert.ToInt32(row["index"]), Convert.ToString(row["name"]) ?? "",
            Convert.ToInt32(row["max"]), Convert.ToInt32(row["pass_mark"]))).ToArray();
        await SaveVersionsAsync(db, tx, scope, [exam], papers, previous, count).ConfigureAwait(false);
        await WriteCountAsync(db, tx, scope, count).ConfigureAwait(false);
    }, history: true);

    internal static Task RenameAsync(Selection scope, string exam, string proposed) => WriteAsync(async (db, tx) =>
    {
        string target = ValidName(proposed);
        await EnsureExamAsync(db, tx, scope, exam).ConfigureAwait(false);
        if (!string.Equals(exam, target, StringComparison.OrdinalIgnoreCase) &&
            await ExamExistsAsync(db, tx, scope, target).ConfigureAwait(false))
            throw new InvalidOperationException("An exam with that name already exists for this class and academic year.");
        var tables = await MetadataTablesAsync(db, tx).ConfigureAwait(false);
        foreach (string section in await SectionsAsync(db, tx, scope, exam).ConfigureAwait(false))
        {
            string oldKey = ScopeKey(scope, section, exam), newKey = ScopeKey(scope, section, target);
            if (oldKey == newKey) continue;
            if (tables.Contains("marks_workspace") &&
                await ScalarAsync(db, tx, "SELECT scope FROM marks_workspace WHERE scope=@target FOR UPDATE", ("target", newKey)).ConfigureAwait(false) != null)
                throw new InvalidOperationException("A marks workspace already uses the target exam name.");
            foreach (string table in new[] { "marks_workspace", "marks_entry_history", "marks_correction_requests" }.Where(tables.Contains))
                await ExecuteAsync(db, tx, $"UPDATE {table} SET scope=@target WHERE scope=@source", ("target", newKey), ("source", oldKey)).ConfigureAwait(false);
        }
        foreach (string table in ScopedTables)
            await ExecuteAsync(db, tx, $"UPDATE {table} SET Exam=@target WHERE Course=@course AND AcademicYear=@year AND Exam=@exam",
                [.. ScopeArgs(scope, exam), ("target", target)]).ConfigureAwait(false);
        await ExecuteAsync(db, tx, """
            UPDATE exam_configuration_history SET exam=@target WHERE course=@course AND academic_year=@year AND exam=@exam
            """, [.. ScopeArgs(scope, exam), ("target", target)]).ConfigureAwait(false);
    }, history: true);

    internal static Task DeleteAsync(Selection scope, string exam) => WriteAsync(async (db, tx) =>
    {
        await EnsureExamAsync(db, tx, scope, exam).ConfigureAwait(false);
        var tables = await MetadataTablesAsync(db, tx).ConfigureAwait(false);
        if (tables.Contains("marks_entry_state"))
            await ExecuteAsync(db, tx, """
                DELETE s FROM marks_entry_state s INNER JOIN exams_marks m ON m.ID=s.marks_id
                WHERE m.Course=@course AND m.AcademicYear=@year AND m.Exam=@exam
                """, ScopeArgs(scope, exam)).ConfigureAwait(false);
        foreach (string section in await SectionsAsync(db, tx, scope, exam).ConfigureAwait(false))
            foreach (string table in new[] { "marks_workspace", "marks_entry_history", "marks_correction_requests" }.Where(tables.Contains))
                await ExecuteAsync(db, tx, $"DELETE FROM {table} WHERE scope=@scope", ("scope", ScopeKey(scope, section, exam))).ConfigureAwait(false);
        foreach (string table in ScopedTables)
            await ExecuteAsync(db, tx, $"DELETE FROM {table} WHERE Course=@course AND AcademicYear=@year AND Exam=@exam",
                ScopeArgs(scope, exam)).ConfigureAwait(false);
        await ExecuteAsync(db, tx, """
            DELETE FROM exam_configuration_history WHERE course=@course AND academic_year=@year AND exam=@exam
            """, ScopeArgs(scope, exam)).ConfigureAwait(false);
    }, history: true);

    private static readonly string[] ScopedTables =
        ["exams_pd_exams_list", "exams_pd_papernamesandmaxpassmarks", "exams_marks", "exams_absents"];

    private static async Task AddRecordAsync(MySqlConnection db, MySqlTransaction tx, Selection scope, string exam)
    {
        if (await ExamExistsAsync(db, tx, scope, exam).ConfigureAwait(false))
            throw new InvalidOperationException("Exam already exists for this course and academic year.");
        await ExecuteAsync(db, tx, """
            INSERT INTO exams_pd_exams_list (ID,Course,AcademicYear,Exam)
            SELECT COALESCE(MAX(ID),0)+1,@course,@year,@exam FROM exams_pd_exams_list
            """, ScopeArgs(scope, exam)).ConfigureAwait(false);
        await StorePapersAsync(db, tx, scope, exam, ToPapers(null)).ConfigureAwait(false);
    }

    private static async Task<long> SaveVersionsAsync(MySqlConnection db, MySqlTransaction tx, Selection scope,
        string[] targets, Paper[] papers, int previousCount, int? newCount = null)
    {
        if (targets.Length == 0) throw new InvalidOperationException("Select valid target exams in this class and year.");
        ValidatePapers(papers);
        long firstUndo = 0;
        foreach (string exam in targets.Distinct())
        {
            await EnsureExamAsync(db, tx, scope, exam).ConfigureAwait(false);
            var previous = await ReadPapersAsync(db, tx, scope, exam).ConfigureAwait(false);
            bool baseline = await ScalarAsync(db, tx, """
                SELECT id FROM exam_configuration_history WHERE course=@course AND academic_year=@year AND exam=@exam LIMIT 1
                """, ScopeArgs(scope, exam)).ConfigureAwait(false) == null;
            long undo = await SnapshotAsync(db, tx, scope, exam, previousCount, previous, baseline ? "baseline" : "before_save").ConfigureAwait(false);
            if (firstUndo == 0) firstUndo = undo;
            await StorePapersAsync(db, tx, scope, exam, papers).ConfigureAwait(false);
            var saved = await ReadPapersAsync(db, tx, scope, exam).ConfigureAwait(false);
            await SnapshotAsync(db, tx, scope, exam, newCount ?? previousCount, saved, "save").ConfigureAwait(false);
        }
        return firstUndo;
    }

    private static void ValidatePapers(Paper[] papers)
    {
        if (papers.Length is < 1 or > 12 || papers.Select(paper => paper.Index).Distinct().Count() != papers.Length ||
            papers.Any(paper => paper.Index is < 1 or > 12 || paper.Name.Length > 45))
            throw new InvalidOperationException("Use at most 12 distinct paper rows. Subject names can contain up to 45 characters.");
        if (papers.Any(paper => paper.Maximum < 0 || paper.Pass < 0 || paper.Pass > paper.Maximum))
            throw new InvalidOperationException("Pass marks must be between zero and max marks.");
    }

    private static async Task<long> SnapshotAsync(MySqlConnection db, MySqlTransaction tx, Selection scope,
        string exam, int count, Paper[] papers, string action)
    {
        string json = new JavaScriptSerializer().Serialize(papers.Select(paper => new
            { index = paper.Index, name = paper.Name, max = paper.Maximum, pass_mark = paper.Pass }));
        using var command = LocalQuery.Command(db, """
            INSERT INTO exam_configuration_history (course,academic_year,exam,total_papers,papers_json,saved_by,action)
            VALUES (@course,@year,@exam,@count,@json,'Desktop operator',@action)
            """, [.. ScopeArgs(scope, exam), ("count", count), ("json", json), ("action", action)]);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        return command.LastInsertedId;
    }

    private static async Task StorePapersAsync(MySqlConnection db, MySqlTransaction tx, Selection scope, string exam, Paper[] papers)
    {
        var args = new List<(string, object)>(ScopeArgs(scope, exam));
        var assignments = new List<string>();
        foreach (var paper in papers)
        {
            int i = paper.Index;
            assignments.Add($"Paper{i}=@paper{i},MaxMark{i}=@max{i},PassMark{i}=@pass{i}");
            args.AddRange([($"paper{i}", paper.Name.Length == 0 ? " " : paper.Name), ($"max{i}", paper.Maximum), ($"pass{i}", paper.Pass)]);
        }
        if (await ScalarAsync(db, tx, """
            SELECT ID FROM exams_pd_papernamesandmaxpassmarks WHERE Course=@course AND AcademicYear=@year AND Exam=@exam LIMIT 1
            """, ScopeArgs(scope, exam)).ConfigureAwait(false) == null)
            await ExecuteAsync(db, tx, """
                INSERT INTO exams_pd_papernamesandmaxpassmarks (ID,Course,AcademicYear,Exam)
                SELECT COALESCE(MAX(ID),0)+1,@course,@year,@exam FROM exams_pd_papernamesandmaxpassmarks
                """, ScopeArgs(scope, exam)).ConfigureAwait(false);
        await ExecuteAsync(db, tx, $"""
            UPDATE exams_pd_papernamesandmaxpassmarks SET {string.Join(",", assignments)}
            WHERE Course=@course AND AcademicYear=@year AND Exam=@exam
            """, args.ToArray()).ConfigureAwait(false);
    }

    private static async Task<int> ReadCountAsync(MySqlConnection db, MySqlTransaction? tx, Selection scope) =>
        await ScalarAsync(db, tx, "SELECT COALESCE(Total_Papers,0) FROM exams_pd_total_papers WHERE Course=@course AND AcademicYear=@year ORDER BY ID LIMIT 1",
            ScopeArgs(scope)).ConfigureAwait(false) is { } count ? Math.Min(12, Math.Max(0, Convert.ToInt32(count))) : -1;

    private static async Task WriteCountAsync(MySqlConnection db, MySqlTransaction tx, Selection scope, int count)
    {
        bool exists = await ReadCountAsync(db, tx, scope).ConfigureAwait(false) >= 0;
        string sql = exists
            ? "UPDATE exams_pd_total_papers SET Total_Papers=@count WHERE Course=@course AND AcademicYear=@year"
            : "INSERT INTO exams_pd_total_papers (ID,Course,AcademicYear,Total_Papers) SELECT COALESCE(MAX(ID),0)+1,@course,@year,@count FROM exams_pd_total_papers";
        await ExecuteAsync(db, tx, sql, [.. ScopeArgs(scope), ("count", count)]).ConfigureAwait(false);
    }

    private static async Task<Paper[]> ReadPapersAsync(MySqlConnection db, MySqlTransaction? tx, Selection scope, string exam)
    {
        var rows = await ReadAsync(db, tx, """
            SELECT * FROM exams_pd_papernamesandmaxpassmarks
            WHERE Course=@course AND AcademicYear=@year AND Exam=@exam ORDER BY ID LIMIT 1
            """, ScopeArgs(scope, exam)).ConfigureAwait(false);
        return ToPapers(rows.Rows.Cast<DataRow>().FirstOrDefault());
    }

    private static Paper[] ToPapers(DataRow? row) => Enumerable.Range(1, 12).Select(i => row == null
        ? new Paper(i, "", 0, 0)
        : new Paper(i, LocalQuery.Text(row, $"Paper{i}").Trim(), (int)LocalQuery.Amount(row, $"MaxMark{i}"),
            (int)LocalQuery.Amount(row, $"PassMark{i}"))).ToArray();

    private static bool IsConfigured(Paper[] papers, int count)
    {
        if (count == 0)
            count = papers.Where(paper => paper.Name.Length > 0 && paper.Name != "0" && paper.Maximum > 0)
                .Select(paper => paper.Index).DefaultIfEmpty().Max();
        return count > 0 && papers.Take(count).All(paper => paper.Name.Length > 0 && paper.Name != "0" &&
            paper.Maximum > 0 && paper.Pass >= 0 && paper.Pass <= paper.Maximum);
    }

    private static async Task EnsureExamAsync(MySqlConnection db, MySqlTransaction tx, Selection scope, string exam)
    {
        if (!await ExamExistsAsync(db, tx, scope, exam).ConfigureAwait(false))
            throw new InvalidOperationException("Exam not found for this class and academic year.");
    }

    private static async Task<bool> ExamExistsAsync(MySqlConnection db, MySqlTransaction tx, Selection scope, string exam) =>
        await ScalarAsync(db, tx, """
            SELECT ID FROM exams_pd_exams_list WHERE Course=@course AND AcademicYear=@year AND Exam=@exam LIMIT 1 FOR UPDATE
            """, ScopeArgs(scope, exam)).ConfigureAwait(false) != null;

    private static async Task<HashSet<string>> MetadataTablesAsync(MySqlConnection db, MySqlTransaction tx) =>
        (await ReadAsync(db, tx, """
            SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
            AND TABLE_NAME IN ('marks_workspace','marks_entry_state','marks_entry_history','marks_correction_requests')
            """).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "TABLE_NAME"))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

    private static async Task<string[]> SectionsAsync(MySqlConnection db, MySqlTransaction tx, Selection scope, string exam) =>
        (await ReadAsync(db, tx, """
            SELECT Section FROM exams_marks WHERE Course=@course AND AcademicYear=@year AND Exam=@exam
            UNION SELECT Section FROM exams_absents WHERE Course=@course AND AcademicYear=@year AND Exam=@exam
            UNION SELECT Section FROM primarydata_sections WHERE Course=@course UNION SELECT ''
            """, ScopeArgs(scope, exam)).ConfigureAwait(false)).Rows.Cast<DataRow>()
            .Select(row => LocalQuery.Text(row, "Section")).Distinct().ToArray();

    private static string ScopeKey(Selection scope, string section, string exam)
    {
        string Encode(string value) => "\"" + string.Concat(value.Select(ch => ch switch
        {
            '"' => "\\\"", '\\' => "\\\\", '\b' => "\\b", '\f' => "\\f", '\n' => "\\n", '\r' => "\\r", '\t' => "\\t",
            < ' ' => "\\u" + ((int)ch).ToString("x4", CultureInfo.InvariantCulture), _ => ch.ToString()
        })) + "\"";
        string json = "[" + string.Join(", ", new[] { scope.Course, section, scope.Year, exam }.Select(Encode)) + "]";
        using var hash = SHA256.Create();
        return string.Concat(hash.ComputeHash(Encoding.UTF8.GetBytes(json)).Select(value => value.ToString("x2", CultureInfo.InvariantCulture)));
    }

    private static string ValidName(string name) => name.Trim() is { Length: >= 1 and <= 45 } valid
        ? valid : throw new InvalidOperationException("Exam name must contain 1 to 45 characters.");

    private static (string, object)[] ScopeArgs(Selection scope, string? exam = null) => exam == null
        ? [("course", scope.Course), ("year", scope.Year)]
        : [("course", scope.Course), ("year", scope.Year), ("exam", exam)];

    private static async Task<DataTable> ReadAsync(MySqlConnection db, MySqlTransaction? tx, string sql, params (string, object)[] args)
    {
        using var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var rows = new DataTable();
        rows.Load(reader);
        return rows;
    }

    private static async Task<object?> ScalarAsync(MySqlConnection db, MySqlTransaction? tx, string sql, params (string, object)[] args)
    {
        using var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        object? value = await command.ExecuteScalarAsync().ConfigureAwait(false);
        return value == DBNull.Value ? null : value;
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction? tx, string sql, params (string, object)[] args)
    {
        using var command = LocalQuery.Command(db, sql, args);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static Task WriteAsync(Func<MySqlConnection, MySqlTransaction, Task> action, bool history = false) =>
        WriteAsync(async (db, tx) => { await action(db, tx).ConfigureAwait(false); return true; }, history);

    private static Task<T> WriteAsync<T>(Func<MySqlConnection, MySqlTransaction, Task<T>> operation, bool history = false) =>
        LocalQuery.RunAsync(async db =>
        {
            const string name = "CONCAT('ims-exams-',LEFT(SHA2(DATABASE(),256),50))";
            if (Convert.ToInt32(await ScalarAsync(db, null, $"SELECT GET_LOCK({name},10)").ConfigureAwait(false)) != 1)
                throw new InvalidOperationException("Exam configuration is being changed. Retry in a moment.");
            try
            {
                if (history) await ExecuteAsync(db, null, """
                    CREATE TABLE IF NOT EXISTS exam_configuration_history (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY, course VARCHAR(45) NOT NULL, academic_year VARCHAR(45) NOT NULL,
                    exam VARCHAR(45) NOT NULL, total_papers INT NOT NULL, papers_json LONGTEXT NOT NULL,
                    saved_by VARCHAR(100) NOT NULL, saved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    action VARCHAR(40) NOT NULL DEFAULT 'save', INDEX history_scope (course,academic_year,exam,id)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                    """).ConfigureAwait(false);
                using var tx = db.BeginTransaction();
                var result = await operation(db, tx).ConfigureAwait(false);
                tx.Commit();
                return result;
            }
            finally { await ScalarAsync(db, null, $"SELECT RELEASE_LOCK({name})").ConfigureAwait(false); }
        });
}
