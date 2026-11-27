using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static partial class LessonsPlanData
{
    internal static readonly string[] PlanStatuses = ["approved", "cancelled", "carried_forward", "draft", "planned"];
    internal static readonly string[] ExecutionStatuses = ["cancelled", "completed", "in_progress", "partially_completed", "pending", "skipped"];
    internal static readonly string[] Methods = ["Lecture", "Discussion", "Activity Based", "Demonstration", "Group Work", "Smart Class", "Lab Practice", "Project Based", "Revision"];
    internal static readonly string[] Modes = ["Offline", "Online", "Hybrid", "Lab", "Field Work"];
    private const string Actor = "Desktop operator";
    internal sealed record Plan(string Faculty, DateTime Date, string Course, string Section, string Subject, string Topic,
        string Chapter, int? Period, string Start, string End, string Status, string Method, string Mode, string Objective,
        string Activity, string Aids, string Assessment, string Homework, string Remarks, string NextAction);
    internal sealed record Execution(string Status, decimal? Coverage, string Note, string? Homework, string? Remarks, string? NextAction);

    internal static Task<int> SaveAsync(int? id, Plan plan) => LocalQuery.RunAsync(async db =>
    {
        if (new[] { plan.Faculty, plan.Course, plan.Section, plan.Subject, plan.Topic }.Any(string.IsNullOrWhiteSpace))
            throw new InvalidOperationException("Select faculty, class and section, and enter a subject and topic.");
        if (!PlanStatuses.Contains(plan.Status) || plan.Period is < 1 or > 20)
            throw new InvalidOperationException("Choose a plan status and a period from 1 to 20.");
        await EnsureAsync(db).ConfigureAwait(false);
        using var transaction = db.BeginTransaction();
        if (id.HasValue) await LoadLockedAsync(db, transaction, id.Value).ConfigureAwait(false);
        using var member = LocalQuery.Command(db, """
            SELECT TRIM(CONCAT_WS(' ',Faculty_Name,Last_Name)) FROM faculty WHERE Facultyid=@id LIMIT 1
            """, ("id", plan.Faculty));
        member.Transaction = transaction;
        var faculty = await member.ExecuteScalarAsync().ConfigureAwait(false);
        if (faculty == null) throw new InvalidOperationException("Faculty not found.");

        string sql = id.HasValue ? """
            UPDATE lesson_plan_master SET FacultyID=@faculty,FacultyName=@name,LessonDate=@date,Course=@course,Section=@section,
                SubjectName=@subject,ChapterName=@chapter,Topic=@topic,PeriodNo=@period,PlannedStartTime=@start,PlannedEndTime=@end,
                PlanStatus=@status,TeachingMethod=@method,DeliveryMode=@mode,LearningObjective=@objective,PlannedActivity=@activity,
                TeachingAids=@aids,AssessmentMode=@assessment,Homework=@homework,Remarks=@remarks,NextAction=@next,UpdatedBy=@actor
            WHERE id=@id
            """ : """
            INSERT INTO lesson_plan_master(FacultyID,FacultyName,AcademicYear,LessonDate,Course,Section,SubjectName,ChapterName,Topic,
                PeriodNo,PlannedStartTime,PlannedEndTime,PlanStatus,ExecutionStatus,TeachingMethod,DeliveryMode,LearningObjective,
                PlannedActivity,TeachingAids,AssessmentMode,Homework,CoveragePercent,Remarks,NextAction,CreatedBy,UpdatedBy)
            VALUES(@faculty,@name,(SELECT AcademicYear FROM academicyear LIMIT 1),@date,@course,@section,@subject,@chapter,@topic,
                @period,@start,@end,@status,'pending',@method,@mode,@objective,@activity,@aids,@assessment,@homework,0,@remarks,@next,@actor,@actor)
            """;
        string name = Convert.ToString(faculty) ?? "";
        using var save = LocalQuery.Command(db, sql, ("id", (object?)id ?? DBNull.Value), ("faculty", plan.Faculty),
            ("name", name.Length > 0 ? name : plan.Faculty), ("date", DateKey(plan.Date)), ("course", plan.Course),
            ("section", plan.Section), ("subject", plan.Subject.Trim()), ("chapter", NullIfBlank(plan.Chapter)), ("topic", plan.Topic.Trim()),
            ("period", (object?)plan.Period ?? DBNull.Value), ("start", NullIfBlank(plan.Start)), ("end", NullIfBlank(plan.End)),
            ("status", plan.Status), ("method", NullIfBlank(plan.Method)), ("mode", NullIfBlank(plan.Mode)),
            ("objective", NullIfBlank(plan.Objective)), ("activity", NullIfBlank(plan.Activity)),
            ("aids", NullIfBlank(plan.Aids)), ("assessment", NullIfBlank(plan.Assessment)),
            ("homework", NullIfBlank(plan.Homework)), ("remarks", NullIfBlank(plan.Remarks)),
            ("next", NullIfBlank(plan.NextAction)), ("actor", Actor));
        save.Transaction = transaction;
        await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        int result = id ?? checked((int)save.LastInsertedId);
        transaction.Commit();
        return result;
    });

    internal static Task ExecuteAsync(int id, Execution change) => LocalQuery.RunAsync(async db =>
    {
        if (!ExecutionStatuses.Contains(change.Status) || change.Coverage is < 0 or > 100)
            throw new InvalidOperationException("Choose an execution status and coverage from 0 to 100.");
        await EnsureAsync(db).ConfigureAwait(false);
        using var transaction = db.BeginTransaction();
        var current = await LoadLockedAsync(db, transaction, id).ConfigureAwait(false);
        object start = current["ActualStartTime"], end = current["ActualEndTime"];
        DateTime now = DateTime.Now;
        if (start == DBNull.Value && change.Status is "in_progress" or "completed" or "partially_completed") start = now;
        if (change.Status is "completed" or "partially_completed" or "skipped" or "cancelled") end = now;
        decimal coverage = change.Coverage ?? (change.Status == "completed" ? 100 : LocalQuery.Amount(current, "CoveragePercent"));
        object Retain(string? value, string field) => (object?)value ?? current[field];
        var args = new (string Name, object Value)[]
        {
            ("id", id), ("status", change.Status), ("coverage", coverage), ("note", change.Note),
            ("homework", Retain(change.Homework, "Homework")), ("remarks", Retain(change.Remarks, "Remarks")),
            ("next", Retain(change.NextAction, "NextAction")), ("actor", Actor)
        };
        using var update = LocalQuery.Command(db, """
            UPDATE lesson_plan_master SET ExecutionStatus=@status,CoveragePercent=@coverage,Homework=@homework,
                Remarks=@remarks,NextAction=@next,LastExecutionNote=@note,ActualStartTime=@start,ActualEndTime=@end,UpdatedBy=@actor
            WHERE id=@id
            """, args.Concat(new[] { ("start", start), ("end", end) }).ToArray());
        update.Transaction = transaction;
        await update.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var log = LocalQuery.Command(db, """
            INSERT INTO lesson_plan_execution_log(LessonPlanID,ExecutionStatus,CoveragePercent,ProgressNote,
                HomeworkSnapshot,RemarksSnapshot,NextActionSnapshot,UpdatedBy)
            VALUES(@id,@status,@coverage,@note,@homework,@remarks,@next,@actor)
            """, args);
        log.Transaction = transaction;
        await log.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return true;
    });

    internal static Task DeleteAsync(int id) => LocalQuery.RunAsync(async db =>
    {
        bool hasLogs = await LocalQuery.HasColumnAsync(db, "lesson_plan_execution_log", "LessonPlanID").ConfigureAwait(false);
        using var transaction = db.BeginTransaction();
        await LoadLockedAsync(db, transaction, id).ConfigureAwait(false);
        if (hasLogs)
        {
            using var logs = LocalQuery.Command(db, "DELETE FROM lesson_plan_execution_log WHERE LessonPlanID=@id", ("id", id));
            logs.Transaction = transaction;
            await logs.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        using var plan = LocalQuery.Command(db, "DELETE FROM lesson_plan_master WHERE id=@id", ("id", id));
        plan.Transaction = transaction;
        await plan.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return true;
    });

    private static async Task<DataRow> LoadLockedAsync(MySqlConnection db, MySqlTransaction tx, int id)
    {
        using var get = LocalQuery.Command(db, "SELECT * FROM lesson_plan_master WHERE id=@id FOR UPDATE", ("id", id));
        get.Transaction = tx;
        using var reader = await get.ExecuteReaderAsync().ConfigureAwait(false);
        var table = new DataTable();
        table.Load(reader);
        return table.Rows.Count == 0 ? throw new InvalidOperationException("Lesson plan not found. Refresh the register.") : table.Rows[0];
    }

    private static object NullIfBlank(string text) => text.Trim() is { Length: > 0 } value ? value : DBNull.Value;
}
