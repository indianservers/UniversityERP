using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentDashboardData
{
    internal sealed record Alert(string Label, string Detail, int Count, int Priority, Type? Destination = null);
    internal sealed record Snapshot(string School, string Year, int Students, DataTable Receipts, DataTable Attendance,
        decimal? Paid, decimal? Dues, int? Faculty, int? FacultyPresent, string[] Events, string[] Activity,
        string[] Notices, (string Label, bool Complete)[] Readiness, Alert[] Actions, Alert[] Quality);

    internal static async Task<Snapshot> LoadAsync()
    {
        var (school, year, _) = await FeeReportData.MetadataAsync().ConfigureAwait(false);
        return await LocalQuery.RunAsync(async db =>
        {
            string today = DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            var schema = new Schema(await LocalQuery.ReadAsync(db, """
                SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()
                """).ConfigureAwait(false));
            int students = await CountAsync(db, schema, "studfulldetails").ConfigureAwait(false);

            var receipts = await ReadReceiptsAsync(db, schema, year, today).ConfigureAwait(false);
            var attendance = schema.Has("stud_attendance_course", "Hours") && schema.Has("stud_attendance_abscents", "I")
                ? await DashboardData.ReadAttendanceRecordsAsync(db, year, today).ConfigureAwait(false)
                : new DataTable();

            decimal? paid = null, dues = null;
            if (year.Length > 0 && schema.Has("fees_feestructure", "AcademicYear"))
            {
                var totals = await ReadFeeTotalsAsync(db, schema, year).ConfigureAwait(false);
                (paid, dues) = (totals.Paid, totals.Dues);
            }

            var (faculty, present) = await ReadFacultyAsync(db, schema, today).ConfigureAwait(false);

            string[] events = schema.Has("school_event_planner", "end_date")
                ? await LinesAsync(db, """
                    SELECT CONCAT(title,' · ',start_date) FROM school_event_planner
                    WHERE start_date<=@today AND COALESCE(end_date,start_date)>=@today AND status='active'
                    ORDER BY start_date,id LIMIT 4
                    """, ("today", today)).ConfigureAwait(false) : [];
            var activity = receipts.Rows.Cast<DataRow>().Take(3).Select(row =>
                $"Receipt #{row["Receipt"]} · {row["Student"]} paid {Money(LocalQuery.Amount(row,"Amount"))}").ToList();
            if (schema.HasTable("stats_laststudentid"))
            {
                var latest = await LinesAsync(db, "SELECT * FROM stats_laststudentid LIMIT 1").ConfigureAwait(false);
                if (latest.FirstOrDefault() is { Length: > 0 } id && id != "N/A")
                    activity.Add($"Latest student ID {id}");
            }
            var notices = schema.Has("school_notifications", "message")
                ? await LinesAsync(db, """
                    SELECT message FROM school_notifications WHERE is_active=1 ORDER BY id DESC LIMIT 3
                    """).ConfigureAwait(false) : [];
            return new Snapshot(school, year, students, receipts, attendance, paid, dues, faculty, present,
                events, activity.ToArray(), notices,
                await ReadReadinessAsync(db, schema, year).ConfigureAwait(false),
                (await ReadActionsAsync(db, schema, today).ConfigureAwait(false)).Take(3).ToArray(),
                await ReadQualityAsync(db, schema).ConfigureAwait(false));
        }).ConfigureAwait(false);
    }

    internal static string Money(decimal value) => value.ToString("C2", CultureInfo.GetCultureInfo("en-IN"));

    internal static Task<(int? Active, int? Present, string[] Events)> ReadOperationsDailyAsync(DateTime date) =>
        LocalQuery.RunAsync(async db =>
        {
            using var columns = await LocalQuery.ReadAsync(db, """
                SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()
                """).ConfigureAwait(false);
            var schema = new Schema(columns);
            string today = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            var (active, present) = await ReadFacultyAsync(db, schema, today).ConfigureAwait(false);
            string[] events = schema.Has("school_event_planner", "end_date")
                ? await LinesAsync(db, """
                    SELECT title FROM school_event_planner
                    WHERE start_date>=@monthStart AND start_date<=@today AND COALESCE(end_date,start_date)>=@today
                    ORDER BY start_date,id DESC
                    """, ("monthStart", new DateTime(date.Year, date.Month, 1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)),
                    ("today", today)).ConfigureAwait(false) : [];
            return (active, present, events);
        });

    private static async Task<(int? Active, int? Present)> ReadFacultyAsync(MySqlConnection db, Schema schema, string today)
    {
        if (!schema.Has("faculty", "FacultyID")) return (null, null);
        string active = schema.Has("faculty", "Active") ? "COALESCE(f.Active,1)=1" : "1=1";
        int count = await ScalarAsync(db, $"SELECT COUNT(*) FROM faculty f WHERE {active}").ConfigureAwait(false);
        int? present = schema.Has("facultyattendance", "Leave") && schema.Has("facultyattendance", "OnDate")
            ? await ScalarAsync(db, """
                SELECT COUNT(*) FROM facultyattendance
                WHERE OnDate=@today AND `Leave` IN ('Present','On Duty','Work From Home','Half Day')
                """, ("today", today)).ConfigureAwait(false) : null;
        return (count, present);
    }

    private static Task<DataTable> ReadReceiptsAsync(MySqlConnection db, Schema schema, string year, string today) =>
        schema.Has("fees_feestransactions", "On_Date") ? LocalQuery.ReadAsync(db, $"""
            SELECT t.Fee_Reciept_No AS Receipt, t.Stud_ID AS 'Student ID', s.Stud_Name AS Student,
                   t.Amount_Paid AS Amount, t.Time AS Time
            FROM fees_feestransactions t JOIN studfulldetails s ON s.Stud_ID=t.Stud_ID
            WHERE LEFT(TRIM(t.On_Date),10) IN (
                @today, DATE_FORMAT(@today,'%d-%m-%Y'), DATE_FORMAT(@today,'%d/%m/%Y')
            ) AND (@year='' OR t.AcademicYear=@year)
              AND {ActiveStudents(schema)}
            ORDER BY t.Time DESC,t.ID DESC
            """, ("today", today), ("year", year)) : Task.FromResult(new DataTable());

    private static string ActiveStudents(Schema schema) =>
        schema.Has("studfulldetails", "Deactive") ? "COALESCE(s.Deactive,0)=0" : "1=1";

    internal static Task<(decimal Paid, decimal Dues, decimal TodayPaid)> ReadOperationsFeesAsync() =>
        LocalQuery.RunAsync(async db =>
        {
            using var columns = await LocalQuery.ReadAsync(db, """
                SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()
                """).ConfigureAwait(false);
            var schema = new Schema(columns);
            using var current = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
            string year = Convert.ToString(await current.ExecuteScalarAsync().ConfigureAwait(false))?.Trim() ?? "";
            return await ReadFeeTotalsAsync(db, schema, year, DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))
                .ConfigureAwait(false);
        });

    private static async Task<(decimal Paid, decimal Dues, decimal TodayPaid)> ReadFeeTotalsAsync(
        MySqlConnection db, Schema schema, string year, string today = "")
    {
        string approval = schema.Has("fee_consessions", "ApprovalStatus") ? "AND c.ApprovalStatus='approved'" : "";
        string validFrom = schema.Has("fee_consessions", "ValidFrom") ? "AND (c.ValidFrom IS NULL OR c.ValidFrom<=CURRENT_DATE)" : "";
        string validTo = schema.Has("fee_consessions", "ValidTo") ? "AND (c.ValidTo IS NULL OR c.ValidTo>=CURRENT_DATE)" : "";
        string concession = schema.HasTable("fee_consessions") ? $"""
            SELECT d.Stud_ID, SUM(c.Amount) AS Amount
            FROM due_heads d JOIN fee_consessions c ON c.Stud_ID=d.Stud_ID AND c.Feetype=d.Type
            WHERE c.AcademicYear=@year {approval} {validFrom} {validTo}
            GROUP BY d.Stud_ID
            """ : "SELECT NULL AS Stud_ID, 0 AS Amount WHERE 1=0";
        string datedPaid = today.Length == 0 ? "0" : """
            SUM(CASE WHEN LEFT(TRIM(t.On_Date),10) IN (@today, DATE_FORMAT(@today,'%d-%m-%Y'),
                DATE_FORMAT(@today,'%d/%m/%Y')) THEN t.Amount_Paid ELSE 0 END)
            """;
        using var totals = await LocalQuery.ReadAsync(db, $"""
            WITH assigned AS (
                SELECT a.Stud_ID, a.Course, a.Type, a.Amount
                FROM fees_studentfeesstructure a JOIN studfulldetails s ON s.Stud_ID=a.Stud_ID
                WHERE a.AcademicYear=@year AND {ActiveStudents(schema)} AND EXISTS (
                    SELECT 1 FROM fees_feestructure f
                    WHERE f.Course=a.Course AND f.Type=a.Type AND f.AcademicYear=@year
                      AND COALESCE(f.AddToDue,0)=1 AND (
                        COALESCE(NULLIF(TRIM(f.StudSeatType),''),'ALL')='ALL'
                        OR (LOWER(TRIM(f.StudSeatType))='hostel' AND COALESCE(s.Hostler,0)=1)
                        OR TRIM(f.StudSeatType)=COALESCE(s.Seattype,''))
                )
            ), eligible AS (
                SELECT DISTINCT a.Stud_ID FROM assigned a
                JOIN primarydata_courses c ON c.Course=a.Course AND c.`Show`=1
            ), due_heads AS (
                SELECT a.Stud_ID, a.Type, SUM(a.Amount) AS AssignedAmount
                FROM assigned a JOIN eligible e ON e.Stud_ID=a.Stud_ID
                WHERE COALESCE(a.Type,'')<>'' GROUP BY a.Stud_ID,a.Type
            ), required_fees AS (
                SELECT Stud_ID, SUM(AssignedAmount) AS Amount FROM due_heads GROUP BY Stud_ID
            ), payments AS (
                SELECT d.Stud_ID, SUM(t.Amount_Paid) AS Amount, {datedPaid} AS TodayAmount
                FROM due_heads d JOIN fees_feestransactions t ON t.Stud_ID=d.Stud_ID AND t.Type=d.Type
                WHERE t.AcademicYear=@year GROUP BY d.Stud_ID
            ), concessions AS ({concession})
            SELECT SUM(COALESCE(p.Amount,0)) AS Paid, SUM(COALESCE(p.TodayAmount,0)) AS TodayPaid,
                   SUM(GREATEST(0,COALESCE(r.Amount,0)-COALESCE(p.Amount,0)-COALESCE(c.Amount,0))) AS Dues
            FROM required_fees r LEFT JOIN payments p ON p.Stud_ID=r.Stud_ID
            LEFT JOIN concessions c ON c.Stud_ID=r.Stud_ID
            """, ("year", year), ("today", today)).ConfigureAwait(false);
        return (LocalQuery.Amount(totals.Rows[0], "Paid"), LocalQuery.Amount(totals.Rows[0], "Dues"),
            LocalQuery.Amount(totals.Rows[0], "TodayPaid"));
    }

    private static async Task<(string, bool)[]> ReadReadinessAsync(MySqlConnection db, Schema schema, string year)
    {
        const string visible = "COALESCE(`Show`,1)=1 AND TRIM(COALESCE(Course,''))<>''";
        int courses = await CountAsync(db, schema, "primarydata_courses", visible).ConfigureAwait(false);
        int missing = courses > 0 && schema.HasTable("primarydata_sections")
            ? await ScalarAsync(db, $"""
                SELECT COUNT(*) FROM primarydata_courses c WHERE {visible}
                AND NOT EXISTS (SELECT 1 FROM primarydata_sections s
                    WHERE s.Course=c.Course AND TRIM(COALESCE(s.Section,''))<>'')
                """).ConfigureAwait(false) : courses;
        int years = await CountAsync(db, schema, "academicyears", "TRIM(COALESCE(AcademicYears,''))<>''").ConfigureAwait(false);
        int current = await CountAsync(db, schema, "academicyears", "AcademicYears=@year", ("year", year)).ConfigureAwait(false);
        return
        [
            ("Add your classes", courses > 0),
            ("Add sections for every class", courses > 0 && missing == 0),
            ("Add an academic year", years > 0),
            ("Set the current academic year", year.Length > 0 && current > 0),
            ("Add mother tongues", await CountAsync(db,schema,"primarydata_mothertongue","TRIM(COALESCE(MT,''))<>''").ConfigureAwait(false) > 0),
            ("Add teaching mediums", await CountAsync(db,schema,"primarydata_medium","TRIM(COALESCE(Medium,''))<>''").ConfigureAwait(false) > 0),
            ("Add nationalities", await CountAsync(db,schema,"primarydata_nationality","TRIM(COALESCE(Nation,''))<>''").ConfigureAwait(false) > 0)
        ];
    }

    internal static async Task<(Alert[] Quality, Alert[] Actions)> ReadAdvancedAlertsAsync(MySqlConnection db)
    {
        using var columns = await LocalQuery.ReadAsync(db, """
            SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()
            """).ConfigureAwait(false);
        var schema = new Schema(columns);
        return ((await ReadQualityAsync(db, schema).ConfigureAwait(false)).Take(8).ToArray(),
            (await ReadActionsAsync(db, schema, DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))
                .ConfigureAwait(false)).Take(5).ToArray());
    }

    internal static async Task<Alert[]> ReadOverviewAlertsAsync(MySqlConnection db)
    {
        using var columns = await LocalQuery.ReadAsync(db, """
            SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()
            """).ConfigureAwait(false);
        return (await ReadQualityAsync(db, new Schema(columns)).ConfigureAwait(false)).Take(8).ToArray();
    }

    private static async Task<Alert[]> ReadActionsAsync(MySqlConnection db, Schema schema, string today)
    {
        Task<int> Count(string table, string where = "1=1", params (string, object)[] args) =>
            CountAsync(db, schema, table, where, args);

        async Task<int> Messages(string states)
        {
            string where = $"LOWER(COALESCE(status,'')) IN ({states})";
            int count = 0;
            foreach (string table in new[] { "mega_communication_queue", "sms_bridge_messages" })
                if (schema.Has(table, "status")) count += await Count(table, where).ConfigureAwait(false);
            return count;
        }

        string? attendanceDate = schema.Find("stud_attendance_course", ["On_Date", "OnDate", "Date", "AttendanceDate"]);
        string? followDate = schema.Find("admissions_pipeline_followups", ["next_followup_date", "next_date", "followup_date", "due_date"]);
        int attendance = attendanceDate == null ? 0 : await Count("stud_attendance_course", $"{attendanceDate}=@today", ("today", today)).ConfigureAwait(false);
        int follow = followDate == null ? 0 : await Count("admissions_pipeline_followups", $"{followDate}<@today", ("today", today)).ConfigureAwait(false);
        int setup = (await Count("academicyear").ConfigureAwait(false) == 0 ? 1 : 0)
            + (await Count("primarydata_courses").ConfigureAwait(false) == 0 ? 1 : 0);

        Alert[] actions =
        [
            new("Open complaints", "Operational issues still need closure", schema.Has("complaints", "Resolved") ? await Count("complaints", "COALESCE(Resolved,0)=0").ConfigureAwait(false) : 0, 1, typeof(GrievanceManagement)),
            new("Failed messages", "SMS or communication delivery failed", await Messages("'failed','error'").ConfigureAwait(false), 0, typeof(MessageQueue)),
            new("Pending messages", "Messages waiting in delivery queue", await Messages("'pending','queued','waiting_device'").ConfigureAwait(false), 2, typeof(MessageQueue)),
            new("Unread notices", "Recipients have not opened notices", schema.Has("notification_read_status", "is_read") ? await Count("notification_read_status", "COALESCE(is_read,0)=0").ConfigureAwait(false) : 0, 2, typeof(MegaCommunication)),
            new("Attendance not marked", "No class attendance records found for today", attendance == 0 ? 1 : 0, 0, typeof(StudentAttendance)),
            new("Overdue follow-ups", "Admission enquiries need follow-up", follow, 1, typeof(AdmissionsPipeline)),
            new("Setup checks", "Core setup data needs review", setup, 0, typeof(Administration))
        ];
        return actions.Where(row => row.Count > 0).OrderBy(row => row.Priority).ThenByDescending(row => row.Count).ToArray();
    }

    private static async Task<Alert[]> ReadQualityAsync(MySqlConnection db, Schema schema)
    {
        const string table = "studfulldetails";
        string active = schema.Has(table,"Deactive") ? "COALESCE(Deactive,0)=0" : "1=1";
        string[] mobile = ["MobileNumber","Mobile","MobileNo","FatherMobile","Phone"];
        string[] apaar = ["APAAR_Number","APAAR","APAR_Number","APAR"];
        string[] aadhaar = ["Student_Aadhar_Number","Student_Aadhaar_Number","Aadhaar","Aadhar","AadhaarNo","AadharNo"];
        var checks = new List<Alert>();
        async Task Missing(string label, string detail, int priority, params string[][] candidates)
        {
            var columns = candidates.Select(group => schema.Find(table, group)).Where(column => column != null).ToArray();
            if (columns.Length == 0) return;
            var checksSql = string.Join(" OR ", columns.Select(column => $"TRIM(COALESCE({column},''))=''"));
            int count = await CountAsync(db,schema,table,$"{active} AND ({checksSql})").ConfigureAwait(false);
            if (count > 0) checks.Add(new Alert(label,detail,count,priority));
        }

        async Task Duplicate(string label, string detail, int priority, string[] candidates)
        {
            string? column = schema.Find(table,candidates);
            if (column == null) return;
            int count = await ScalarAsync(db,$"""
                SELECT COUNT(*) FROM (
                    SELECT {column} FROM studfulldetails WHERE {active} AND TRIM(COALESCE({column},''))<>''
                    GROUP BY {column} HAVING COUNT(*) > 1
                ) duplicate_values
                """).ConfigureAwait(false);
            if (count > 0) checks.Add(new Alert(label,detail,count,priority));
        }

        await Missing("Missing mobile","Students without a guardian mobile number",0,mobile).ConfigureAwait(false);
        await Missing("Missing APAAR","Students without APAAR ID",1,apaar).ConfigureAwait(false);
        await Missing("Missing Aadhaar","Students without Aadhaar number",1,aadhaar).ConfigureAwait(false);
        await Missing("Missing identity","APAAR or Aadhaar not completed",0,apaar,aadhaar).ConfigureAwait(false);
        await Missing("Missing PEN","Students without permanent education number",1,["PEN","PenNumber","PEN_Number"]).ConfigureAwait(false);
        await Missing("Missing DOB","Date of birth not recorded",1,["DOB","DateOfBirth","Date_Of_Birth"]).ConfigureAwait(false);
        await Missing("Missing class","Class/course not assigned",0,["Course","Class"]).ConfigureAwait(false);
        await Missing("Missing section","Section not assigned",1,["Section","Sec"]).ConfigureAwait(false);
        await Missing("Missing gender","Gender/sex field is empty",2,["Sex","Gender"]).ConfigureAwait(false);
        await Missing("Parent Aadhaar missing","Father or mother Aadhaar not completed",2,
            ["Father_Aadhar_Number","Father_Aadhaar_Number"],["Mother_Aadhar_Number","Mother_Aadhaar_Number"]).ConfigureAwait(false);
        await Duplicate("Duplicate mobile","Mobile number shared by multiple student records",2,mobile).ConfigureAwait(false);
        await Duplicate("Duplicate Aadhaar","Aadhaar number appears on multiple student records",0,aadhaar).ConfigureAwait(false);
        return checks.OrderBy(row => row.Priority).ThenByDescending(row => row.Count).ThenBy(row => row.Label,StringComparer.Ordinal).ToArray();
    }

    private static Task<int> CountAsync(MySqlConnection db, Schema schema, string table, string where = "1=1",
        params (string, object)[] args) => schema.HasTable(table)
        ? ScalarAsync(db, $"SELECT COUNT(*) FROM {schema.Table(table)} WHERE {where}", args)
        : Task.FromResult(0);

    private static async Task<int> ScalarAsync(MySqlConnection db, string sql, params (string, object)[] args)
    {
        using var command = LocalQuery.Command(db,sql,args);
        return Convert.ToInt32(await command.ExecuteScalarAsync().ConfigureAwait(false),CultureInfo.InvariantCulture);
    }

    private static async Task<string[]> LinesAsync(MySqlConnection db, string sql, params (string, object)[] args)
    {
        using var rows = await LocalQuery.ReadAsync(db,sql,args).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => Convert.ToString(row[0]) ?? "").Where(text => text.Length > 0).ToArray();
    }

    private sealed class Schema(DataTable columns)
    {
        private readonly Dictionary<string, IGrouping<string, DataRow>> tables = columns.Rows.Cast<DataRow>()
            .GroupBy(row => LocalQuery.Text(row,"TABLE_NAME"),StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key,StringComparer.OrdinalIgnoreCase);

        internal bool HasTable(string table) => tables.ContainsKey(table);
        internal string Table(string table) => Quote(tables[table].Key);
        internal bool Has(string table, string column) => Find(table,[column]) != null;

        internal string? Find(string table, string[] candidates)
        {
            if (!tables.TryGetValue(table,out var group)) return null;
            foreach (string candidate in candidates)
            {
                var column = group.FirstOrDefault(row => LocalQuery.Text(row,"COLUMN_NAME").Equals(candidate,StringComparison.OrdinalIgnoreCase));
                if (column != null) return Quote(LocalQuery.Text(column,"COLUMN_NAME"));
            }
            return null;
        }

        private static string Quote(string identifier) => "`" + identifier.Replace("`","``") + "`";
    }
}
