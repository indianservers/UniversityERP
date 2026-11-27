using System.Data;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class AttendanceIntelligenceData
{
    internal static readonly string[] Periods = ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"];
    private static readonly string[] DateFormats = ["yyyy-M-d","d-M-yyyy","d/M/yyyy","yyyy/M/d"];
    internal sealed record Choice(string Course, string Section);
    internal sealed record Options(string Year, string[] Years, Choice[] Choices, bool Monthly);
    internal sealed record Scope(string Year, string Course, string Section, int Month, DateTime? From, DateTime? Through, bool Monthly);
    internal sealed record Evidence(DateTime Date, decimal Working, decimal Present, string[] Periods, string[] Missed);
    internal sealed record Student(string Id,string Name,string Course,string Section,Evidence[] Evidence,string Followup)
    {
        internal decimal Working => Evidence.Sum(item => item.Working);
        internal decimal Present => Evidence.Sum(item => item.Present);
        internal decimal Absent => Working - Present;
        internal decimal? Rate => Percent(Present, Working);
    }
    internal sealed record Thresholds(decimal Regular,decimal Watch,decimal Critical)
    {
        internal string Risk(decimal? rate) => !rate.HasValue ? "Unrecorded" : rate >= Regular ? "Regular"
            : rate >= Watch ? "Watchlist" : rate >= Critical ? "At risk" : "Critical";
    }
    internal sealed record Point(string Label,decimal Working,decimal Present)
    {
        internal decimal Absent => Working - Present;
        internal decimal? Rate => Percent(Present,Working);
    }
    internal sealed record Snapshot(Scope Scope, Student[] Students, Thresholds Thresholds, string[] Notes,
        int Expected, int Submitted)
    {
        internal Point Overall => Summarize("Overall", Students.SelectMany(student => student.Evidence));
    }

    internal static Task<Options> LoadOptionsAsync() => LocalQuery.RunAsync(async db =>
    {
        var years = (await LocalQuery.ReadAsync(db, "SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC").ConfigureAwait(false))
            .Rows.Cast<DataRow>().Select(row => Text(row,"AcademicYears")).Where(value => value.Length > 0).ToArray();
        var current = (await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false))
            .Rows.Cast<DataRow>().Select(row => Text(row,"AcademicYear")).FirstOrDefault() ?? "";
        var choices = (await LocalQuery.ReadAsync(db, """
            SELECT DISTINCT c.Course,COALESCE(s.Section,'') AS Section FROM primarydata_courses c
            LEFT JOIN primarydata_sections s ON s.Course=c.Course WHERE c.`Show`=1 ORDER BY c.Course,Section
            """).ConfigureAwait(false)).Rows.Cast<DataRow>().Select(row => new Choice(Text(row,"Course"),Text(row,"Section"))).ToArray();
        bool monthly = false;
        if (await LocalQuery.HasColumnAsync(db,"school_profile","attendance_mode").ConfigureAwait(false))
            monthly = (await LocalQuery.ReadAsync(db,"SELECT attendance_mode FROM school_profile WHERE id=1").ConfigureAwait(false))
                .Rows.Cast<DataRow>().Any(row => Text(row,"attendance_mode") == "month_wise");
        return new Options(current, years.Concat(new[] {current}).Where(value => value.Length > 0).Distinct().ToArray(), choices, monthly);
    });

    internal static DateTime Validate(Scope scope)
    {
        if (!Regex.IsMatch(scope.Year, @"^\d{4}[-/]\d{2}(?:\d{2})?$") ||
            !int.TryParse(scope.Year.Substring(0, 4), out int start) || start < 1900 || start > 9998)
            throw new InvalidOperationException("Use a configured academic year such as 2026-27.");
        if (scope.From > scope.Through) throw new InvalidOperationException("Choose a start date before the end date.");
        if (scope.Monthly && (scope.From is { Day: not 1 } ||
            scope.Through is { } end && end.Day != DateTime.DaysInMonth(end.Year,end.Month)))
            throw new InvalidOperationException("Monthly day totals require whole-month date boundaries.");
        return new DateTime(start,6,1);
    }

    internal static async Task<Snapshot> LoadAsync(Scope scope)
    {
        DateTime first = Validate(scope);
        var notes = new HashSet<string>(StringComparer.Ordinal)
        {
            "Historical class transfers are not recorded. Current class placement is used."
        };
        return await LocalQuery.RunAsync(async db =>
        {
            var args = new (string,object)[] { ("@year",scope.Year),("@course",scope.Course),("@section",scope.Section),
                ("@first",Iso(first)),("@next",Iso(first.AddYears(1))),("@from",(object?)scope.From ?? DBNull.Value),
                ("@through",(object?)scope.Through ?? DBNull.Value) };
            var thresholds = new Thresholds(95,90,75);
            var settings = await OptionalAsync(db,"attendance_intelligence_settings","id",
                "SELECT regular,watch,critical FROM attendance_intelligence_settings WHERE id=1").ConfigureAwait(false);
            if (settings.Rows.Count > 0)
            {
                var row = settings.Rows[0];
                thresholds = new Thresholds(Amount(row,"regular"),Amount(row,"watch"),Amount(row,"critical"));
            }
            var followups = (await OptionalAsync(db,"attendance_intelligence_followups","id","""
                SELECT student_id,status FROM attendance_intelligence_followups
                WHERE academic_year=@year AND (@course='' OR course=@course) AND (@section='' OR section=@section)
                ORDER BY id DESC
                """,args).ConfigureAwait(false)).Rows.Cast<DataRow>().ToLookup(row => Text(row,"student_id"),row => Text(row,"status"));
            string Followup(string id) => followups[id].FirstOrDefault() ?? "Not started";
            if (scope.Monthly)
                return new Snapshot(scope,await MonthlyAsync(scope,first,notes,Followup).ConfigureAwait(false),
                    thresholds,notes.OrderBy(note=>note).ToArray(),0,0);
            var configured = await OptionalAsync(db,"attendance_intelligence_calendar","periods_json","""
                SELECT course,section,on_date,periods_json FROM attendance_intelligence_calendar
                WHERE academic_year=@year AND (@course='' OR course=@course) AND (@section='' OR section=@section)
                    AND (@from IS NULL OR on_date>=@from) AND (@through IS NULL OR on_date<=@through)
                """,args).ConfigureAwait(false);
            var serializer = new JavaScriptSerializer();
            var calendar = configured.Rows.Cast<DataRow>().Where(row => ReadDate(row["on_date"]) is { } date && InRange(scope,date))
                .ToDictionary(row => (Text(row,"course"),Text(row,"section"),ReadDate(row["on_date"])!.Value),
                    row => CalendarMask(serializer,Text(row,"periods_json")));

            bool courseYear = await LocalQuery.HasColumnAsync(db,"stud_attendance_course","AcademicYear").ConfigureAwait(false);
            bool absenceYear = await LocalQuery.HasColumnAsync(db,"stud_attendance_abscents","AcademicYear").ConfigureAwait(false);
            string yearClause(bool present) => present ? " AND (AcademicYear=@year OR AcademicYear IS NULL OR AcademicYear='')" : "";
            var working = (await LocalQuery.ReadAsync(db,"""
                SELECT ID,Course,Section,On_Date,Hours FROM stud_attendance_course
                WHERE On_Date>=@first AND On_Date<@next AND (@course='' OR Course=@course) AND (@section='' OR Section=@section)
                """ + yearClause(courseYear) + " ORDER BY ID",args).ConfigureAwait(false)).Rows.Cast<DataRow>()
                .Where(row => ReadDate(row["On_Date"]) is { } day && InRange(scope,day))
                .GroupBy(row => (Text(row,"Course"),Text(row,"Section"),ReadDate(row["On_Date"])!.Value)).ToArray();
            if (working.Any(group=>group.Count()>1)) notes.Add("Duplicate class/date records. The latest saved period configuration was used.");
            var registers = working.ToDictionary(group=>group.Key,group=>Convert.ToInt32(Amount(group.Last(),"Hours")));
            foreach (var pair in registers.Where(item=>item.Value<1 || item.Value>Periods.Length))
                notes.Add($"{pair.Key.Item1} / {pair.Key.Item2} / {Iso(pair.Key.Item3)} has an invalid or missing saved period count.");
            var days = registers.Where(pair=>pair.Value>=1 && pair.Value<=Periods.Length).Select(pair =>
            {
                int mask = (1<<pair.Value)-1;
                if (calendar.TryGetValue(pair.Key,out int explicitMask)) mask &= explicitMask;
                return (pair.Key,Mask:mask);
            }).Where(item=>item.Mask>0).ToLookup(item=>(item.Key.Item1,item.Key.Item2));
            var absences = (await LocalQuery.ReadAsync(db,$"""
                SELECT ID,Stud_Id,On_Date,{string.Join(",",Periods.Select(period=>$"`{period}`"))} FROM stud_attendance_abscents
                WHERE On_Date>=@first AND On_Date<@next {yearClause(absenceYear)} ORDER BY ID
                """,args).ConfigureAwait(false)).Rows.Cast<DataRow>()
                .Where(row=>ReadDate(row["On_Date"]) is { } day && InRange(scope,day))
                .GroupBy(row=>(Text(row,"Stud_Id"),ReadDate(row["On_Date"])!.Value)).ToArray();
            if (absences.Any(group=>group.Count()>1)) notes.Add("Duplicate student/date records. The latest saved absence record was used.");
            var missed = absences.ToDictionary(group=>group.Key,group => Periods.Select((period,index) =>
                Amount(group.Last(),period)==1 ? 1<<index : 0).Sum());
            var roster = await LocalQuery.ReadAsync(db,"""
                SELECT Stud_ID,COALESCE(NULLIF(Stud_Name,''),Stud_ID) AS Stud_Name,Course,Section,Doj,Date_Of_Leaving
                FROM studfulldetails WHERE (@course='' OR Course=@course) AND (@section='' OR Section=@section)
                ORDER BY Course,Section,Stud_Name,Stud_ID
                """,args).ConfigureAwait(false);
            var students = roster.Rows.Cast<DataRow>().Select(row =>
            {
                string id = Text(row,"Stud_ID"), course=Text(row,"Course"), section=Text(row,"Section");
                var joined=ReadDate(row["Doj"]);
                var left=ReadDate(row["Date_Of_Leaving"]);
                if (!joined.HasValue && Text(row,"Doj").Length>0) notes.Add($"{id} has an unrecognized joining date.");
                if (!left.HasValue && Text(row,"Date_Of_Leaving").Length>0) notes.Add($"{id} has an unrecognized leaving date.");
                var evidence=days[(course,section)].Where(item=>(!joined.HasValue || item.Key.Item3>=joined) &&
                    (!left.HasValue || item.Key.Item3<=left)).OrderBy(item=>item.Key.Item3).Select(item=>
                {
                    missed.TryGetValue((id,item.Key.Item3),out int absent);
                    var periods=Names(item.Mask);
                    var missedPeriods=Names(absent & item.Mask);
                    return new Evidence(item.Key.Item3,periods.Length,periods.Length-missedPeriods.Length,periods,missedPeriods);
                }).ToArray();
                return new Student(id,Text(row,"Stud_Name"),course,section,evidence,Followup(id));
            }).ToArray();
            var past=calendar.Where(item=>item.Key.Item3<DateTime.UtcNow.AddMinutes(330).Date).ToArray();
            int expected=past.Sum(item=>Names(item.Value).Length);
            int submitted=past.Sum(item=>registers.TryGetValue(item.Key,out int hours) && hours>=1 && hours<=Periods.Length
                ? Names(item.Value & ((1<<hours)-1)).Length : 0);
            return new Snapshot(scope,students,thresholds,notes.OrderBy(note=>note).ToArray(),expected,submitted);
        }).ConfigureAwait(false);
    }

    private static async Task<Student[]> MonthlyAsync(Scope scope, DateTime first, HashSet<string> notes, Func<string,string> followup)
    {
        var months=StudentAttendanceMonthlyData.GetMonths(scope.Year,6);
        var (_,rows)=await AttendanceAnalysisData.LoadMonthlyAsync(scope.Year,scope.Course,scope.Section,6,0,11).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row=>
        {
            string id=Text(row,"ID");
            var entries=new List<Evidence>();
            for (int index=0;index<months.Length;index++)
            {
                var date=first.AddMonths(index);
                if (!InRange(scope,date)) continue;
                string label=months[index].Label;
                decimal working=Amount(row,AttendanceAnalysisData.WorkingPrefix+label);
                string recorded=AttendanceAnalysisData.RecordedPrefix+label;
                if (row.IsNull(recorded))
                {
                    if (working>0) notes.Add($"{id} / {label} has no saved present count.");
                    continue;
                }
                decimal present=Amount(row,label);
                decimal raw=Amount(row,recorded);
                if (raw<0 || raw>working) notes.Add($"{id} / {label} has an invalid present count.");
                if (working>months[index].Days) notes.Add($"{id} / {label} has more working days than calendar days.");
                entries.Add(new Evidence(date,working,present,[],[]));
            }
            return new Student(id,Text(row,"Student"),Text(row,"Class"),Text(row,"Section"),entries.ToArray(),followup(id));
        }).ToArray();
    }

    private static async Task<DataTable> OptionalAsync(MySqlConnection db,string table,string column,string sql,params (string,object)[] args) =>
        await LocalQuery.HasColumnAsync(db,table,column).ConfigureAwait(false)
            ? await LocalQuery.ReadAsync(db,sql,args).ConfigureAwait(false) : new DataTable();

    private static int CalendarMask(JavaScriptSerializer serializer,string raw)
    {
        try { return serializer.Deserialize<string[]>(raw).Distinct().Select(value=>Array.IndexOf(Periods,value))
            .Where(index=>index>=0).Sum(index=>1<<index); }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException)
        { throw new FormatException("An explicit attendance calendar contains an invalid period list.",error); }
    }
    private static string[] Names(int mask) => Periods.Where((period,index)=>(mask & (1<<index))!=0).ToArray();
    private static bool InRange(Scope scope,DateTime date) => (scope.Month==0 || date.Month==scope.Month) &&
        (!scope.From.HasValue || date>=scope.From) && (!scope.Through.HasValue || date<=scope.Through);
    private static DateTime? ReadDate(object value)
    {
        if (value is DateTime date) return date.Date;
        string text=Convert.ToString(value,CultureInfo.InvariantCulture)?.Trim() ?? "";
        if (text.Length>10) text=text.Substring(0,10);
        return DateTime.TryParseExact(text,DateFormats,CultureInfo.InvariantCulture,DateTimeStyles.None,out date) ? date : null;
    }
    internal static string Iso(DateTime date)=>date.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture);
    internal static decimal? Percent(decimal present,decimal working)=>working==0 ? null : present*100/working;
    internal static Point Summarize(string label,IEnumerable<Evidence> entries)
    {
        var rows=entries.ToArray();
        return new Point(label,rows.Sum(item=>item.Working),rows.Sum(item=>item.Present));
    }
    private static string Text(DataRow row,string column)=>LocalQuery.Text(row,column);
    private static decimal Amount(DataRow row,string column)=>LocalQuery.Amount(row,column);
}
