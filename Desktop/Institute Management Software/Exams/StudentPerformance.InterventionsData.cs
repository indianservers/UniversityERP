using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentPerformanceInterventionData
{
    internal static readonly string[] Priorities = ["Normal", "High", "Urgent", "Low"];
    internal static readonly string[] Statuses = ["Open", "In Progress", "Waiting", "Done", "Cancelled"];
    internal static readonly string[] Frequencies = ["Weekly", "Fortnightly", "Monthly"];

    internal sealed record Scope(string Student, string Year, string Course, string Section)
    {
        internal string Source
        {
            get
            {
                string legacy = $"StudentPerformance:{Student}:{Year}";
                if (legacy.Length <= 60) return legacy;
                using var sha = SHA256.Create();
                return "SP:" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Student + "\0" + Year)))
                    .Replace("-", "").ToLowerInvariant().Substring(0, 48);
            }
        }
    }

    internal sealed class Plan
    {
        public Plan() { }

        public int version { get; set; } = 1;
        public string kind { get; set; } = "";
        public string student_id { get; set; } = "";
        public string academic_year { get; set; } = "";
        public string course { get; set; } = "";
        public string section { get; set; } = "";
        public decimal overall_target { get; set; } = 90;
        public Dictionary<string, decimal> subject_targets { get; set; } = new(StringComparer.Ordinal);
        public string baseline_exam { get; set; } = "";
        public decimal? baseline_score { get; set; }
        public string target_exam { get; set; } = "";
        public string start_date { get; set; } = "";
        public string target_date { get; set; } = "";
        public string review_date { get; set; } = "";
        public string review_frequency { get; set; } = "Weekly";
        public string evidence { get; set; } = "";
    }

    internal sealed record WorkflowTask(int Id, string Title, string Owner, string Due, string Priority, string Status,
        string Notes, Plan? Plan);

    internal static Task<WorkflowTask[]> LoadAsync(Scope scope) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "faculty_hrm_tasks", "id").ConfigureAwait(false)) return [];
        bool hasPlan = await LocalQuery.HasColumnAsync(db, "faculty_hrm_tasks", "PerformancePlanJSON").ConfigureAwait(false);
        return await ReadTasksAsync(db, scope, hasPlan).ConfigureAwait(false);
    });

    internal static Task SavePlanAsync(Scope scope, string title, string owner, string priority, string notes, Plan plan) =>
        LocalQuery.RunAsync(async db =>
        {
            ValidateTask(title, owner, plan.target_date, priority, notes);
            ValidatePlan(plan);
            await EnsureSchemaAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction();
            await RequireStudentAsync(db, transaction, scope).ConfigureAwait(false);
            plan.student_id = scope.Student;
            plan.academic_year = scope.Year;
            plan.course = scope.Course;
            plan.section = scope.Section;
            string json = new JavaScriptSerializer().Serialize(plan);
            var existing = plan.kind == "goal"
                ? (await ReadTasksAsync(db, scope, true, transaction).ConfigureAwait(false))
                    .FirstOrDefault(task => task.Plan?.kind == "goal" && task.Status != "Cancelled")
                : null;
            if (existing == null)
            {
                string actor = Environment.UserName;
                using var insert = LocalQuery.Command(db, """
                    INSERT INTO faculty_hrm_tasks
                        (TaskType,TaskTitle,OwnerName,DueDate,Priority,Status,Source,Notes,CreatedBy,PerformancePlanJSON)
                    VALUES('General',@title,@owner,@due,@priority,'Open',@source,@notes,@actor,@plan)
                    """, ("title", title.Trim()), ("owner", owner), ("due", plan.target_date),
                    ("priority", priority), ("source", scope.Source), ("notes", notes),
                    ("actor", actor.Substring(0, Math.Min(60, actor.Length))), ("plan", json));
                insert.Transaction = transaction;
                await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            else
            {
                using var update = LocalQuery.Command(db, """
                    UPDATE faculty_hrm_tasks SET TaskTitle=@title,OwnerName=@owner,DueDate=@due,Notes=@notes,PerformancePlanJSON=@plan
                    WHERE id=@id AND BINARY Source=BINARY @source
                    """, ("title", title.Trim()), ("owner", owner), ("due", plan.target_date), ("notes", notes),
                    ("plan", json), ("id", existing.Id), ("source", scope.Source));
                update.Transaction = transaction;
                await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            transaction.Commit();
            return true;
        });

    internal static Task UpdateStatusAsync(Scope scope, int id, string status) => EditAsync(scope, id, async (db, transaction, _) =>
    {
        if (!Statuses.Contains(status, StringComparer.Ordinal)) throw new InvalidOperationException("Select a valid status.");
        using var update = LocalQuery.Command(db, "UPDATE faculty_hrm_tasks SET Status=@status WHERE id=@id",
            ("status", status), ("id", id));
        update.Transaction = transaction;
        await update.ExecuteNonQueryAsync().ConfigureAwait(false);
    });

    internal static Task UpdateTaskAsync(Scope scope, int id, string owner, string due, string priority, string notes, string evidence) =>
        EditAsync(scope, id, async (db, transaction, task) =>
        {
            ValidateTask(task.Title, owner, due, priority, notes);
            var serializer = new JavaScriptSerializer();
            object planJson = DBNull.Value;
            if (task.Plan is Plan plan)
            {
                plan.target_date = due;
                if (StringComparer.Ordinal.Compare(plan.review_date, due) > 0) plan.review_date = due;
                plan.evidence = evidence;
                ValidatePlan(plan);
                planJson = serializer.Serialize(plan);
            }
            using var update = LocalQuery.Command(db, """
                UPDATE faculty_hrm_tasks SET OwnerName=@owner,DueDate=@due,Priority=@priority,Notes=@notes,
                    PerformancePlanJSON=COALESCE(@plan,PerformancePlanJSON) WHERE id=@id
                """, ("owner", owner), ("due", due), ("priority", priority), ("notes", notes), ("plan", planJson), ("id", id));
            update.Transaction = transaction;
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
        });

    private static Task EditAsync(Scope scope, int id, Func<MySqlConnection, MySqlTransaction, WorkflowTask, Task> edit) =>
        LocalQuery.RunAsync(async db =>
        {
            await EnsureSchemaAsync(db).ConfigureAwait(false);
            using var transaction = db.BeginTransaction();
            await RequireStudentAsync(db, transaction, scope).ConfigureAwait(false);
            var task = (await ReadTasksAsync(db, scope, true, transaction, id).ConfigureAwait(false)).SingleOrDefault()
                ?? throw new InvalidOperationException("Task not found for this student and academic year.");
            if (task.Plan is Plan plan && (plan.student_id != scope.Student || plan.academic_year != scope.Year ||
                plan.course != scope.Course || plan.section != scope.Section))
                throw new InvalidOperationException("The student does not belong to this task's assigned class/section context.");
            await edit(db, transaction, task).ConfigureAwait(false);
            transaction.Commit();
            return true;
        });

    private static async Task RequireStudentAsync(MySqlConnection db, MySqlTransaction transaction, Scope scope)
    {
        using var student = LocalQuery.Command(db, """
            SELECT Stud_ID FROM studfulldetails WHERE BINARY Stud_ID=BINARY @id AND Course=@course AND Section=@section
                AND COALESCE(Deactive,0)=0 LIMIT 1 FOR UPDATE
            """, ("id", scope.Student), ("course", scope.Course), ("section", scope.Section));
        student.Transaction = transaction;
        if (await student.ExecuteScalarAsync().ConfigureAwait(false) == null)
            throw new InvalidOperationException("The student does not belong to this active class/section context.");
    }

    private static async Task<WorkflowTask[]> ReadTasksAsync(MySqlConnection db, Scope scope, bool hasPlan,
        MySqlTransaction? transaction = null, int? id = null)
    {
        string planColumn = hasPlan ? "PerformancePlanJSON" : "NULL AS PerformancePlanJSON";
        string idFilter = id.HasValue ? " AND id=@id" : "";
        string locking = transaction == null ? "" : " FOR UPDATE";
        using var query = LocalQuery.Command(db, $"""
            SELECT id,TaskTitle,OwnerName,DueDate,Priority,Status,Notes,{planColumn}
            FROM faculty_hrm_tasks WHERE BINARY Source=BINARY @source{idFilter} ORDER BY id DESC{locking}
            """, ("source", scope.Source));
        if (id.HasValue) query.Parameters.AddWithValue("@id", id.Value);
        query.Transaction = transaction;
        using var reader = await query.ExecuteReaderAsync().ConfigureAwait(false);
        var table = new DataTable();
        table.Load(reader);
        var serializer = new JavaScriptSerializer();
        return table.Rows.Cast<DataRow>().Select(row => new WorkflowTask(
            Convert.ToInt32(row["id"]), LocalQuery.Text(row, "TaskTitle"), LocalQuery.Text(row, "OwnerName"),
            LocalQuery.Text(row, "DueDate"), LocalQuery.Text(row, "Priority"), LocalQuery.Text(row, "Status"),
            LocalQuery.Text(row, "Notes"), Decode(serializer, LocalQuery.Text(row, "PerformancePlanJSON")))).ToArray();
    }

    private static Plan? Decode(JavaScriptSerializer serializer, string json)
    {
        if (json.Length == 0) return null;
        try
        {
            var plan = serializer.Deserialize<Plan>(json);
            if (plan == null || plan.version != 1) return null;
            ValidatePlan(plan);
            return plan;
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or FormatException or OverflowException)
        {
            return null;
        }
    }

    private static void ValidateTask(string title, string owner, string due, string priority, string notes)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Length > 180) throw new InvalidOperationException("Enter an action.");
        if (string.IsNullOrWhiteSpace(owner) || owner.Length > 120) throw new InvalidOperationException("Enter a responsible person.");
        if (!TryDate(due, out _)) throw new InvalidOperationException("Select a due date.");
        if (!Priorities.Contains(priority, StringComparer.Ordinal)) throw new InvalidOperationException("Select a valid priority.");
        if (notes.Length > 500) throw new InvalidOperationException("Use up to 500 characters for notes.");
    }

    private static void ValidatePlan(Plan plan)
    {
        if (plan.kind is not ("goal" or "intervention") || plan.baseline_exam is not { Length: > 0 and <= 45 } ||
            plan.target_exam is not { Length: > 0 and <= 45 })
            throw new InvalidOperationException("Select a baseline and a target exam.");
        if (!TryDate(plan.start_date, out DateTime start) || !TryDate(plan.review_date, out DateTime review) ||
            !TryDate(plan.target_date, out DateTime target) || start > review || review > target)
            throw new InvalidOperationException("Review date must be between start date and target date.");
        if (plan.overall_target is < 0 or > 100 || plan.baseline_score is < 0 or > 100 || plan.subject_targets == null ||
            plan.subject_targets.Count > 20 || plan.subject_targets.Any(pair =>
                string.IsNullOrWhiteSpace(pair.Key) || pair.Key.Length > 100 || pair.Value is < 0 or > 100))
            throw new InvalidOperationException("Enter valid targets from 0 to 100 for up to 20 subjects.");
        if (!Frequencies.Contains(plan.review_frequency, StringComparer.Ordinal))
            throw new InvalidOperationException("Select a review frequency.");
        if (plan.evidence is not { Length: <= 2000 })
            throw new InvalidOperationException("Use up to 2,000 characters for completion evidence.");
    }

    internal static bool TryDate(string value, out DateTime date) =>
        DateTime.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

    private static async Task EnsureSchemaAsync(MySqlConnection db)
    {
        if (!await LocalQuery.HasColumnAsync(db, "faculty_hrm_tasks", "id").ConfigureAwait(false))
        {
            using var create = LocalQuery.Command(db, """
                CREATE TABLE IF NOT EXISTS faculty_hrm_tasks (
                    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, FacultyID VARCHAR(45) NULL,
                    TaskType VARCHAR(45) NOT NULL DEFAULT 'General', TaskTitle VARCHAR(180) NOT NULL,
                    OwnerName VARCHAR(120) NULL, DueDate VARCHAR(20) NULL, Priority VARCHAR(20) NOT NULL DEFAULT 'Normal',
                    Status VARCHAR(30) NOT NULL DEFAULT 'Open', Source VARCHAR(60) NULL DEFAULT 'Manual',
                    Notes VARCHAR(500) NULL, CreatedBy VARCHAR(60) NULL,
                    CreatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UpdatedOn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PerformancePlanJSON MEDIUMTEXT CHARACTER SET utf8mb4 NULL,
                    KEY idx_faculty_hrm_tasks_faculty (FacultyID),
                    KEY idx_faculty_hrm_tasks_status (Status, DueDate), KEY idx_faculty_hrm_tasks_type (TaskType)
                ) ENGINE=InnoDB DEFAULT CHARSET=latin1
                """);
            await create.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        if (await LocalQuery.HasColumnAsync(db, "faculty_hrm_tasks", "PerformancePlanJSON").ConfigureAwait(false)) return;
        using var alter = LocalQuery.Command(db, "ALTER TABLE faculty_hrm_tasks ADD PerformancePlanJSON MEDIUMTEXT CHARACTER SET utf8mb4 NULL");
        try { await alter.ExecuteNonQueryAsync().ConfigureAwait(false); }
        catch (MySqlException error) when (error.Number == 1060) { }
    }
}
