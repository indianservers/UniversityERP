using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.AttendanceIntelligenceData;

namespace Institute_Management_Software;

internal static class AttendanceIntelligenceWorkflowData
{
    internal static readonly string[] FollowupStatuses = ["pending","monitoring","counselling","completed"];
    internal sealed record Target(string Year,string Course,string Section,string StudentId);
    internal sealed record Followup(string Date,string Status,string Assignee,string Due,string Actor,string Note);
    internal sealed record Correction(long Id,string Day,string Student,string Course,string Section,string Before,string After,
        string Status,string Requester,string Reason,string Reviewer,string ReviewNote);
    internal sealed record AuditEvent(long Id,string Date,string Day,string Student,string Course,string Section,
        string Action,string Actor,string Before,string After,string Reason);
    internal sealed record AuditPage<T>(T[] Rows,bool HasNext);
    private const int AuditPageSize=50;

    internal static Task<Followup[]> FollowupsAsync(Target target)=>LocalQuery.RunAsync(async db=>
    {
        if(!await LocalQuery.HasColumnAsync(db,"attendance_intelligence_followups","id").ConfigureAwait(false)) return Array.Empty<Followup>();
        var records=await LocalQuery.ReadAsync(db,"""
            SELECT created_at,status,assigned_to,due_date,actor,note FROM attendance_intelligence_followups
            WHERE academic_year=@year AND course=@course AND section=@section AND student_id=@student
            ORDER BY id DESC LIMIT 100
            """,Parameters(target)).ConfigureAwait(false);
        return records.Rows.Cast<DataRow>().Select(row=>new Followup(Text(row,"created_at"),Text(row,"status"),Text(row,"assigned_to"),
            DateText(row,"due_date"),Text(row,"actor"),Text(row,"note"))).ToArray();
    });

    internal static async Task AddFollowupAsync(Target target,string status,string note,string assignee,DateTime? due)
    {
        note=ValidateNote(note,"A meaningful note of at least 3 characters is required.");
        if(!FollowupStatuses.Contains(status)) throw new InvalidOperationException("Select a follow-up status.");
        assignee=assignee.Trim();
        await LocalQuery.RunAsync(async db=>
        {
            await RequireProvisionedAsync(db,"attendance_intelligence_followups").ConfigureAwait(false);
            using var tx=db.BeginTransaction(IsolationLevel.Serializable);
            await RequireStudentAsync(db,tx,target).ConfigureAwait(false);
            if(assignee.Length>0) await ValidateAssigneeAsync(db,tx,target,assignee).ConfigureAwait(false);
            var payload=Parameters(target).Concat(new (string,object)[]
            {
                ("@status",status),("@note",note),("@assigned",assignee),("@due",(object?)due ?? DBNull.Value),("@actor",Environment.UserName)
            }).ToArray();
            using var command=Command(db,tx,"""
                INSERT INTO attendance_intelligence_followups(student_id,academic_year,course,section,status,note,assigned_to,due_date,actor)
                VALUES(@student,@year,@course,@section,@status,@note,@assigned,@due,@actor)
                """,payload);
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            var detail=Object(("academic_year",target.Year),("course",target.Course),("section",target.Section),("student_id",target.StudentId),
                ("status",status),("note",note),("assigned_to",assignee),("due_date",due.HasValue?Iso(due.Value):null));
            await AddEventAsync(db,tx,target,"followup_added",note,command.LastInsertedId,null,null,Json(detail)).ConfigureAwait(false);
            tx.Commit();
            return true;
        }).ConfigureAwait(false);
    }

    internal static async Task RequestCorrectionAsync(Target target,DateTime day,string[] absent,string reason)
    {
        reason=ValidateNote(reason,"A meaningful correction reason is required.");
        DateTime start=AttendanceIntelligenceData.Validate(new Scope(target.Year,target.Course,target.Section,0,null,null,false));
        if(day<start || day>=start.AddYears(1)) throw new InvalidOperationException("Date is outside the selected academic session (June–May).");
        await LocalQuery.RunAsync(async db=>
        {
            await RequireProvisionedAsync(db,"attendance_intelligence_corrections").ConfigureAwait(false);
            if(!await LocalQuery.HasColumnAsync(db,"stud_attendance_course","AcademicYear").ConfigureAwait(false) ||
               !await LocalQuery.HasColumnAsync(db,"stud_attendance_abscents","AcademicYear").ConfigureAwait(false))
                throw new InvalidOperationException("Provision attendance academic-year columns through schema maintenance first.");
            using var tx=db.BeginTransaction(IsolationLevel.Serializable);
            if(await ScalarAsync(db,tx,"SELECT id FROM attendance_intelligence_settings WHERE id=1 FOR UPDATE").ConfigureAwait(false)==null)
                throw new InvalidOperationException("Attendance workflow settings have not been provisioned.");
            await RequireStudentAsync(db,tx,target).ConfigureAwait(false);
            var scope=Parameters(target).Concat(new[]{("@day",(object)Iso(day))}).ToArray();
            var days=await ReadAsync(db,tx,"""
                SELECT ID,Hours,AcademicYear FROM stud_attendance_course
                WHERE (AcademicYear=@year OR AcademicYear IS NULL OR AcademicYear='')
                  AND Course=@course AND Section=@section AND On_Date=@day ORDER BY ID FOR UPDATE
                """,scope).ConfigureAwait(false);
            if(days.Rows.Count!=1 || Text(days.Rows[0],"AcademicYear")!=target.Year ||
                LocalQuery.Amount(days.Rows[0],"Hours")<1 || LocalQuery.Amount(days.Rows[0],"Hours")>12)
                throw new InvalidOperationException("Correction requires one explicitly saved class/date record in this academic year.");
            int hours=(int)LocalQuery.Amount(days.Rows[0],"Hours");
            var valid=Periods.Take(hours).ToArray();
            if(absent.Any(period=>!valid.Contains(period)))
                throw new InvalidOperationException("A selected period is outside this saved class schedule.");
            string fields=string.Join(",",Periods.Select(period=>$"a.`{period}`"));
            var entries=await ReadAsync(db,tx,$"""
                SELECT a.Stud_Id,a.AcademicYear,{fields}
                FROM stud_attendance_abscents a JOIN studfulldetails s ON s.Stud_ID=a.Stud_Id
                WHERE (a.AcademicYear=@year OR a.AcademicYear IS NULL OR a.AcademicYear='') AND a.On_Date=@day
                    AND s.Course=@course AND COALESCE(s.Section,'')=@section ORDER BY a.ID FOR UPDATE
                """,scope).ConfigureAwait(false);
            var marks=new SortedDictionary<string,object?>(StringComparer.Ordinal);
            foreach(DataRow row in entries.Rows)
            {
                if(Text(row,"AcademicYear")!=target.Year)
                    throw new InvalidOperationException("Legacy absence records have no academic year. Reconcile their year before correction.");
                string id=Text(row,"Stud_Id");
                if(marks.ContainsKey(id)) throw new InvalidOperationException("Duplicate student/date attendance must be reconciled before correction.");
                var periods=Periods.Where(period=>LocalQuery.Amount(row,period)==1).ToArray();
                if(periods.Any(period=>!valid.Contains(period)))
                    throw new InvalidOperationException("Out-of-schedule absence marks require source reconciliation before correction.");
                marks.Add(id,periods);
            }
            var roster=await ReadAsync(db,tx,"""
                SELECT Stud_ID FROM studfulldetails WHERE Course=@course AND COALESCE(Section,'')=@section ORDER BY Stud_ID FOR UPDATE
                """,scope).ConfigureAwait(false);
            var previous=marks.TryGetValue(target.StudentId,out var existing) ? (string[])existing! : [];
            var after=valid.Where(absent.Contains).ToArray();
            if(previous.SequenceEqual(after)) throw new InvalidOperationException("No attendance change requested.");
            var state=Object(("hours",hours),("marks",marks),("roster",roster.Rows.Cast<DataRow>().Select(row=>Text(row,"Stud_ID")).ToArray()),
                ("day_id",Convert.ToInt64(days.Rows[0]["ID"],CultureInfo.InvariantCulture)));
            string beforeJson=Json(previous),afterJson=Json(after);
            using var sha=SHA256.Create();
            string hash=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Json(state)))).Replace("-","").ToLowerInvariant();
            using var command=Command(db,tx,"""
                INSERT INTO attendance_intelligence_corrections(academic_year,course,section,on_date,student_id,before_json,after_json,fingerprint,reason,requested_by)
                VALUES(@year,@course,@section,@day,@student,@before,@after,@hash,@reason,@actor)
                """,scope.Concat(new (string,object)[]
                { ("@before",beforeJson),("@after",afterJson),("@hash",hash),("@reason",reason),("@actor",Environment.UserName) }).ToArray());
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            await AddEventAsync(db,tx,target,"correction_requested",reason,command.LastInsertedId,day,beforeJson,afterJson).ConfigureAwait(false);
            tx.Commit();
            return true;
        }).ConfigureAwait(false);
    }

    internal static Task<AuditPage<Correction>> CorrectionsAsync(Scope scope,string status,int page)=>LocalQuery.RunAsync(async db=>
    {
        if(!await LocalQuery.HasColumnAsync(db,"attendance_intelligence_corrections","id").ConfigureAwait(false))
            return new AuditPage<Correction>([],false);
        var table=await LocalQuery.ReadAsync(db,"""
            SELECT id,on_date,student_id,course,section,before_json,after_json,status,requested_by,reason,reviewed_by,review_note
            FROM attendance_intelligence_corrections WHERE academic_year=@year
            AND (@course='' OR course=@course) AND (@section='' OR section=@section) AND (@status='' OR status=@status)
            AND (@from IS NULL OR on_date>=@from) AND (@through IS NULL OR on_date<=@through)
            ORDER BY id DESC LIMIT @limit OFFSET @offset
            """,("@year",scope.Year),("@course",scope.Course),("@section",scope.Section),("@status",status),
            ("@from",(object?)scope.From ?? DBNull.Value),("@through",(object?)scope.Through ?? DBNull.Value),
            ("@limit",AuditPageSize+1),("@offset",Math.Max(0,page-1)*AuditPageSize)).ConfigureAwait(false);
        var rows=table.Rows.Cast<DataRow>().Take(AuditPageSize).Select(row=>new Correction(Convert.ToInt64(row["id"],CultureInfo.InvariantCulture),DateText(row,"on_date"),
            Text(row,"student_id"),Text(row,"course"),Text(row,"section"),Text(row,"before_json"),Text(row,"after_json"),
            Text(row,"status"),Text(row,"requested_by"),Text(row,"reason"),Text(row,"reviewed_by"),Text(row,"review_note"))).ToArray();
        return new AuditPage<Correction>(rows,table.Rows.Count>AuditPageSize);
    });

    internal static Task<AuditPage<AuditEvent>> AuditEventsAsync(Scope scope,int page)=>LocalQuery.RunAsync(async db=>
    {
        if(!await LocalQuery.HasColumnAsync(db,"attendance_intelligence_events","id").ConfigureAwait(false))
            return new AuditPage<AuditEvent>([],false);
        var table=await LocalQuery.ReadAsync(db,"""
            SELECT id,created_at,on_date,student_id,course,section,action,actor,before_json,after_json,reason
            FROM attendance_intelligence_events
            WHERE (academic_year=@year OR (@course='' AND @section='' AND academic_year=''))
              AND (@course='' OR course=@course) AND (@section='' OR section=@section)
              AND (@from IS NULL OR on_date>=@from) AND (@through IS NULL OR on_date<=@through)
            ORDER BY id DESC LIMIT @limit OFFSET @offset
            """,("@year",scope.Year),("@course",scope.Course),("@section",scope.Section),
            ("@from",(object?)scope.From ?? DBNull.Value),("@through",(object?)scope.Through ?? DBNull.Value),
            ("@limit",AuditPageSize+1),("@offset",Math.Max(0,page-1)*AuditPageSize)).ConfigureAwait(false);
        var rows=table.Rows.Cast<DataRow>().Take(AuditPageSize).Select(row=>new AuditEvent(
            Convert.ToInt64(row["id"],CultureInfo.InvariantCulture),Text(row,"created_at"),DateText(row,"on_date"),Text(row,"student_id"),
            Text(row,"course"),Text(row,"section"),Text(row,"action"),Text(row,"actor"),Text(row,"before_json"),Text(row,"after_json"),
            Text(row,"reason"))).ToArray();
        return new AuditPage<AuditEvent>(rows,table.Rows.Count>AuditPageSize);
    });

    private static async Task ValidateAssigneeAsync(MySqlConnection db,MySqlTransaction tx,Target target,string assignee)
    {
        if(assignee.Length>50) throw new InvalidOperationException("The assignee must be an existing faculty or admin account.");
        string? role=Convert.ToString(await ScalarAsync(db,tx,"SELECT role FROM erp_users WHERE username=@account",("@account",assignee))
            .ConfigureAwait(false),CultureInfo.InvariantCulture);
        if(role=="admin") return;
        if(role!="faculty") throw new InvalidOperationException("The assignee must be an existing faculty or admin account.");
        var scope=Parameters(target).Concat(new[]{("@account",(object)assignee)}).ToArray();
        if(await ScalarAsync(db,tx,"""
            SELECT 1 FROM attendance_intelligence_scopes WHERE username=@account AND academic_year=@year AND course=@course AND section=@section
            """,scope).ConfigureAwait(false)==null)
            throw new InvalidOperationException("The assignee is outside this class and section scope.");
    }

    private static async Task RequireStudentAsync(MySqlConnection db,MySqlTransaction tx,Target target)
    {
        if(await ScalarAsync(db,tx,"""
            SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@student AND Course=@course AND COALESCE(Section,'')=@section FOR UPDATE
            """,Parameters(target)).ConfigureAwait(false)==null)
            throw new InvalidOperationException("Student does not belong to this class and section. Reload the report.");
    }
    private static async Task RequireProvisionedAsync(MySqlConnection db,string table)
    {
        if(!await LocalQuery.HasColumnAsync(db,table,"id").ConfigureAwait(false) ||
            !await LocalQuery.HasColumnAsync(db,"attendance_intelligence_events","id").ConfigureAwait(false))
            throw new InvalidOperationException("Attendance workflows need administrator setup or company schema maintenance.");
    }
    private static string ValidateNote(string value,string message)
    {
        string trimmed=value.Trim();
        return trimmed.Length is >=3 and <=4000 ? trimmed : throw new InvalidOperationException(message);
    }
    private static (string,object)[] Parameters(Target target)=>
        [("@year",target.Year),("@course",target.Course),("@section",target.Section),("@student",target.StudentId)];
    private static async Task AddEventAsync(MySqlConnection db,MySqlTransaction tx,Target target,string action,string reason,long id,
        DateTime? day,string? before,string? after)
    {
        using var command=Command(db,tx,"""
            INSERT INTO attendance_intelligence_events(academic_year,course,section,student_id,action,actor,on_date,before_json,after_json,reason,reference_id)
            VALUES(@year,@course,@section,@student,@action,@actor,@day,@before,@after,@reason,@id)
            """,Parameters(target).Concat(new (string,object)[]
            {("@action",action),("@actor",Environment.UserName),("@day",(object?)day ?? DBNull.Value),("@before",(object?)before ?? DBNull.Value),
                ("@after",(object?)after ?? DBNull.Value),("@reason",reason),("@id",id)}).ToArray());
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
    private static MySqlCommand Command(MySqlConnection db,MySqlTransaction tx,string sql,params (string,object)[] args)
    {
        var command=LocalQuery.Command(db,sql,args);
        command.Transaction=tx;
        return command;
    }
    private static async Task<object?> ScalarAsync(MySqlConnection db,MySqlTransaction tx,string sql,params (string,object)[] args)
    {
        using var command=Command(db,tx,sql,args);
        return await command.ExecuteScalarAsync().ConfigureAwait(false);
    }
    private static async Task<DataTable> ReadAsync(MySqlConnection db,MySqlTransaction tx,string sql,params (string,object)[] args)
    {
        using var command=Command(db,tx,sql,args);
        using var reader=await command.ExecuteReaderAsync().ConfigureAwait(false);
        var data=new DataTable();
        data.Load(reader);
        return data;
    }

    private static SortedDictionary<string,object?> Object(params (string Key,object? Value)[] items)=>
        new(items.ToDictionary(item=>item.Key,item=>item.Value),StringComparer.Ordinal);
    private static string Json(object? value)=>value switch
    {
        null=>"null",
        string text=>Quote(text),
        string[] list=>"["+string.Join(",",list.Select(Quote))+"]",
        SortedDictionary<string,object?> map=>"{"+string.Join(",",map.Select(entry=>Quote(entry.Key)+":"+Json(entry.Value)))+"}",
        _=>Convert.ToString(value,CultureInfo.InvariantCulture) ?? "null"
    };
    private static string Quote(string value)
    {
        var text=new StringBuilder("\"");
        foreach(char character in value) text.Append(character switch
        {
            '"' => "\\\"", '\\' => "\\\\", '\b' => "\\b", '\f' => "\\f", '\n' => "\\n",
            '\r' => "\\r", '\t' => "\\t", <' ' or >'~' => "\\u"+((int)character).ToString("x4",CultureInfo.InvariantCulture),
            _=>character.ToString()
        });
        return text.Append('"').ToString();
    }
    private static string Text(DataRow row,string column)=>LocalQuery.Text(row,column);
    private static string DateText(DataRow row,string column)=>row[column] is DateTime date?Iso(date):Text(row,column);
}
