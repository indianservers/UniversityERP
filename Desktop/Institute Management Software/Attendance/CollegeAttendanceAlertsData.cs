using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.CollegeSubjectAttendanceReportData;

namespace Institute_Management_Software;

internal static class CollegeAttendanceAlertsData
{
    internal sealed record Case(string Year,long Curriculum,long Enrolment,long Subject,string Id,string Student,string Code,string Title,
        int Held,decimal Attendance,decimal Minimum,bool Aggregate,string Alert,string State,string Followup);
    internal sealed record Note(string Recorded,string Staff,string Text,string Status,string Followup);
    internal sealed record CaseDetails(Note[] Notes,string Summary);
    private const string MasterJoin = """
        JOIN studfulldetails s ON CAST(CONVERT(s.Stud_ID USING utf8mb4) AS BINARY)=CAST(e.student_id AS BINARY)
        """;

    internal static async Task<Case[]> LoadAlertsAsync(string year,long curriculum,int margin)
    {
        if(margin is <0 or >25) throw new InvalidOperationException("Enter a warning margin between 0 and 25 percentage points.");
        var snapshot=await LoadAsync(year,curriculum).ConfigureAwait(false);
        var alerts=Analyze(snapshot,null,null,null,DateTime.Today).Select(item=>
        {
            var row=item.Registration;
            decimal? rate=item.EligibilityPercent.HasValue ? Math.Round(item.EligibilityPercent.Value,2):null;
            string flag="";
            if(rate.HasValue && row.Minimum.HasValue)
                flag=item.Decision is "shortage" or "detained"?item.Decision:
                    item.Decision=="eligible" && rate<=row.Minimum+margin?"approaching":"";
            return (Registration:row,Rate:rate,Flag:flag,Held:item.WindowTotals.Held);
        }).Where(item=>item.Flag.Length>0).ToArray();
        if(alerts.Length==0)return [];

        return await LocalQuery.RunAsync(async db=>
        {
            var scope=new (string,object)[]{("@year",year),("@curriculum",curriculum)};
            var current=await LocalQuery.ReadAsync(db,"""
                SELECT e.id FROM college_enrolments e
                """+"\n"+MasterJoin+"\n"+"""
                WHERE e.academic_year=@year AND e.curriculum_id=@curriculum
                """,scope).ConfigureAwait(false);
            var enrolments=current.Rows.Cast<DataRow>().Select(row=>Long(row,"id")).ToHashSet();
            var notes=new Dictionary<(long Enrolment,long Subject),(string State,string Date)>();
            if(await LocalQuery.HasColumnAsync(db,"college_teaching_audit","details").ConfigureAwait(false))
            {
                var latest=await LocalQuery.ReadAsync(db,"""
                    SELECT audit.target_id,JSON_UNQUOTE(JSON_EXTRACT(audit.details,'$.subject_id')) AS subject_id,
                        JSON_UNQUOTE(JSON_EXTRACT(audit.details,'$.state')) AS state,
                        NULLIF(JSON_UNQUOTE(JSON_EXTRACT(audit.details,'$.follow_up')),'null') AS follow_up
                    FROM college_teaching_audit audit
                    JOIN (SELECT MAX(a.id) AS id FROM college_teaching_audit a JOIN college_enrolments e ON e.id=a.target_id
                        WHERE a.event='mentor_follow_up' AND e.academic_year=@year AND e.curriculum_id=@curriculum
                        GROUP BY a.target_id,JSON_UNQUOTE(JSON_EXTRACT(a.details,'$.subject_id'))) latest ON latest.id=audit.id
                    """,scope).ConfigureAwait(false);
                foreach(DataRow row in latest.Rows)
                    if(long.TryParse(Text(row,"subject_id"),NumberStyles.Integer,CultureInfo.InvariantCulture,out long subject))
                        notes[(Long(row,"target_id"),subject)]=(Text(row,"state"),Text(row,"follow_up"));
            }
            return alerts.Where(item=>enrolments.Contains(item.Registration.Id)).Select(item=>
            {
                var row=item.Registration;
                notes.TryGetValue((row.Id,row.SubjectId),out var note);
                return new Case(year,curriculum,row.Id,row.SubjectId,row.StudentId,row.Name.Length==0?row.StudentId:row.Name,
                    row.Code,row.Title,item.Held,item.Rate!.Value,row.Minimum!.Value,row.Aggregate,item.Flag,note.State ?? "",note.Date ?? "");
            }).ToArray();
        }).ConfigureAwait(false);
    }

    internal static Task<CaseDetails> ReadCaseAsync(Case selected,DateTime today)=>LocalQuery.RunAsync(async db=>
    {
        await RequireCaseAsync(db,null,selected).ConfigureAwait(false);
        Note[] notes=[];
        if(await LocalQuery.HasColumnAsync(db,"college_teaching_audit","details").ConfigureAwait(false))
        {
            var history=await LocalQuery.ReadAsync(db,"""
                SELECT created_at,actor,reason,JSON_UNQUOTE(JSON_EXTRACT(details,'$.state')) AS state,
                    NULLIF(JSON_UNQUOTE(JSON_EXTRACT(details,'$.follow_up')),'null') AS follow_up
                FROM college_teaching_audit WHERE event='mentor_follow_up' AND target_id=@enrolment
                  AND JSON_UNQUOTE(JSON_EXTRACT(details,'$.subject_id'))=@subject
                ORDER BY id DESC LIMIT 50
                """,("@enrolment",selected.Enrolment),("@subject",selected.Subject.ToString(CultureInfo.InvariantCulture))).ConfigureAwait(false);
            notes=history.Rows.Cast<DataRow>().Select(row=>new Note(Text(row,"created_at"),Text(row,"actor"),Text(row,"reason"),
                Text(row,"state"),Text(row,"follow_up"))).ToArray();
        }
        bool activeColumn=await LocalQuery.HasColumnAsync(db,"studfulldetails","Deactive").ConfigureAwait(false);
        string active=activeColumn?" AND COALESCE(s.Deactive,0)=0":"";
        var held=await LocalQuery.ReadAsync(db,"""
            SELECT b.code,b.title,a.status FROM college_enrolments e
            """+"\n"+MasterJoin+"\n"+"""
            JOIN college_session_attendance a ON a.enrolment_id=e.id
            JOIN college_teaching_sessions t ON t.id=a.session_id
            JOIN college_subjects b ON b.id=t.subject_id
            WHERE e.id=@enrolment AND t.academic_year=e.academic_year AND t.status='held'
              AND t.session_date BETWEEN @from AND @through
            """+active+" ORDER BY t.session_date,t.period,b.code",("@enrolment",selected.Enrolment),
            ("@from",today.AddDays(-6)),("@through",today)).ConfigureAwait(false);
        string summary=string.Join(Environment.NewLine,held.Rows.Cast<DataRow>().GroupBy(row=>(Code:Text(row,"code"),Title:Text(row,"title")))
            .Select(group=>
            {
                int present=group.Count(row=>Text(row,"status")=="present"), count=group.Count();
                return $"{group.Key.Title} ({group.Key.Code}): {present}/{count} ({(decimal)present/count:P1})".Replace(" %","%");
            }));
        return new CaseDetails(notes,summary.Length==0?"No held sessions in the last seven days.":summary);
    });

    internal static Task SaveNoteAsync(Case selected,string state,DateTime? followup,string note)=>LocalQuery.RunAsync(async db=>
    {
        note=note.Trim();
        if(note.Length is <1 or >255)throw new InvalidOperationException("Enter a note of up to 255 characters.");
        if(state is not ("open" or "resolved"))throw new InvalidOperationException("Select a case status.");
        if(!await LocalQuery.HasColumnAsync(db,"college_teaching_audit","details").ConfigureAwait(false))
            throw new InvalidOperationException("College teaching audit must be provisioned before saving a mentor note.");
        using var transaction=db.BeginTransaction(IsolationLevel.Serializable);
        await RequireCaseAsync(db,transaction,selected).ConfigureAwait(false);
        string details=new JavaScriptSerializer().Serialize(new
        {
            subject_id=selected.Subject,state,follow_up=followup.HasValue?Iso(followup.Value):null
        });
        using var command=LocalQuery.Command(db,"""
            INSERT INTO college_teaching_audit(event,target_id,actor,reason,details)
            VALUES ('mentor_follow_up',@id,@actor,@note,@details)
            """,("@id",selected.Enrolment),("@actor",Environment.UserName),("@note",note),("@details",details));
        command.Transaction=transaction;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        transaction.Commit();
        return true;
    });

    private static async Task RequireCaseAsync(MySqlConnection db,MySqlTransaction? transaction,Case selected)
    {
        using var command=LocalQuery.Command(db,"""
            SELECT 1 FROM college_enrolments e
            """+"\n"+MasterJoin+"\n"+"""
            JOIN college_registrations r ON r.enrolment_id=e.id
            WHERE e.id=@id AND e.academic_year=@year AND e.curriculum_id=@curriculum AND r.subject_id=@subject
                AND CAST(e.student_id AS BINARY)=CAST(@student AS BINARY)
            """+(transaction==null?"":" FOR UPDATE"),("@id",selected.Enrolment),("@year",selected.Year),
            ("@curriculum",selected.Curriculum),("@subject",selected.Subject),("@student",selected.Id));
        command.Transaction=transaction;
        if(await command.ExecuteScalarAsync().ConfigureAwait(false)==null)
            throw new InvalidOperationException("This attendance case has changed. Reload the alerts.");
    }
    private static string Text(DataRow row,string name)=>LocalQuery.Text(row,name);
    private static long Long(DataRow row,string name)=>Convert.ToInt64(row[name],CultureInfo.InvariantCulture);
}
