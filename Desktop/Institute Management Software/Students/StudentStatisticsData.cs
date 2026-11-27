using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentStatisticsData
{
    internal sealed record Metric(string MetricName, string Value);
    internal sealed record Distribution(string Group, string Label, int Count);
    internal sealed record Birthday(string Id, string Name, string Course, string Section, string DateOfBirth);
    internal sealed record Overview(Metric[] Metrics, Distribution[] Distributions, string[] Courses, string[] Categories,
        string CurrentYear);
    internal sealed record Segment(Metric[] Metrics, Distribution[] Distributions);
    internal sealed record Activity(string Area, string Label, string Value);
    internal sealed record RawMetric(string Section, string Metric, string Value);
    internal sealed record Operations(Metric[] Metrics, Distribution[] ClassStrength, Distribution[] PaymentModes, Activity[] Activity, Metric[] Quality,
        decimal PendingFees, decimal QualityFraction, decimal DuplicateStudents, decimal DuplicateParents, RawMetric[] Raw,
        decimal TotalStudents, decimal MaleStudents, decimal FemaleStudents, decimal SectionsActive, decimal AssignedFees);
    internal sealed record Academics(Metric[] Metrics, Metric[] Insights, decimal AttendancePercent, decimal AverageMarks, decimal NeedsAttention,
        RawMetric[] Raw);
    internal sealed record Admissions(Metric[] Metrics, Distribution[] LeadStages, Distribution[] LeadSources,
        Metric[] LostReasons, Metric[] ParentCommunication, decimal Overdue, decimal Unread, decimal Failed, RawMetric[] Raw);
    internal sealed record CampusSystem(Metric[] Metrics, Metric[] Details,
        (string Label, decimal Count)[] Campus, (string Label, decimal Count)[] Disk, RawMetric[] Raw);

    private const string StudentScope = " FROM studfulldetails WHERE (@course='' OR Course=@course) AND (@section='' OR Section=@section)";

    private static readonly string[] DateFormats =
        ["yyyy-M-d", "d-M-yyyy", "d/M/yyyy", "yyyy/M/d", "d-MMM-yyyy", "d MMM yyyy", "d MMMM yyyy", "M/d/yyyy"];

    internal static Task<Overview> LoadOverviewAsync() => LocalQuery.RunAsync(async db =>
    {
        var rows = await ReadStudentGroupsAsync(db, "", "").ConfigureAwait(false);
        var segment = Summarize(rows, false);
        string year = await OptionalValueAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false);
        decimal collected = await OptionalAmountAsync(db, """
            SELECT COALESCE(SUM(t.Amount_Paid), 0) FROM fees_feestransactions t
            WHERE (@year='' OR t.AcademicYear=@year)
              AND EXISTS (SELECT 1 FROM studfulldetails s WHERE s.Stud_ID=t.Stud_ID)
            """, ("@year", year)).ConfigureAwait(false);
        decimal complaints = await OptionalAmountAsync(db,
            "SELECT COUNT(*) FROM complaints WHERE COALESCE(Resolved, 0) = 0").ConfigureAwait(false);
        decimal notices = await OptionalAmountAsync(db, """
            SELECT COUNT(*) FROM (
                SELECT n.id FROM school_notifications n
                LEFT JOIN notification_read_status r ON n.id=r.notification_id
                WHERE n.is_active=1 GROUP BY n.id
                HAVING COUNT(r.id)=0 OR SUM(CASE WHEN COALESCE(r.is_read,0)=0 THEN 1 ELSE 0 END)>0
            ) pending_notices
            """).ConfigureAwait(false);
        string lastId = await OptionalValueAsync(db, "SELECT * FROM stats_laststudentid ORDER BY 1 DESC LIMIT 1").ConfigureAwait(false);
        string lastAdmission = await OptionalValueAsync(db, "SELECT * FROM stats_lastadmno LIMIT 1").ConfigureAwait(false);
        var metrics = segment.Metrics.Concat(new[]
        {
            new Metric("Academic Year", year.Length == 0 ? "Unavailable" : year),
            new Metric("Last Student ID", lastId.Length == 0 ? "N/A" : lastId),
            new Metric("Last Admission No.", lastAdmission.Length == 0 ? "N/A" : lastAdmission),
            new Metric("Fee Realized", $"₹{collected:N2}"),
            new Metric("Open Tickets", complaints.ToString("N0")),
            new Metric("Unread Notices", notices.ToString("N0")),
            new Metric("Courses", segment.Distributions.Count(item => item.Group == "Course").ToString("N0"))
        }).ToArray();
        var courses = await ReadOptionsAsync(db, "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course").ConfigureAwait(false);
        var categories = await ReadOptionsAsync(db, "SELECT DISTINCT Catogery FROM primarydata_category ORDER BY Catogery").ConfigureAwait(false);
        return new Overview(metrics, segment.Distributions, courses, categories, year);
    });

    internal static Task<string[]> LoadSectionsAsync(string course) => LocalQuery.RunAsync(db =>
        ReadOptionsAsync(db, "SELECT DISTINCT Section FROM primarydata_sections WHERE Course=@course ORDER BY Section",
            ("@course", course)));

    internal static Task<Segment> LoadSegmentAsync(string course, string section) => LocalQuery.RunAsync(async db =>
        Summarize(await ReadStudentGroupsAsync(db, course, section).ConfigureAwait(false), true));

    internal static Task<Operations> LoadOperationsAsync(string course, string section, string year) => LocalQuery.RunAsync(async db =>
    {
        var scope = new (string, object)[] { ("@course", course), ("@section", section) };
        decimal total = await OptionalAmountAsync(db, "SELECT COUNT(*)" + StudentScope, scope).ConfigureAwait(false);
        decimal male = await OptionalAmountAsync(db, "SELECT COUNT(*)" + StudentScope + " AND Sex='Male'", scope).ConfigureAwait(false);
        decimal female = await OptionalAmountAsync(db, "SELECT COUNT(*)" + StudentScope + " AND Sex='Female'", scope).ConfigureAwait(false);
        decimal sectionsActive = await OptionalAmountAsync(db,
            "SELECT LEAST(COUNT(DISTINCT COALESCE(NULLIF(TRIM(Section),''),'Unknown')),18)" + StudentScope, scope).ConfigureAwait(false);
        decimal archived = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM deleted_student_archive").ConfigureAwait(false);
        decimal collected = await OptionalAmountAsync(db, """
            SELECT COALESCE(SUM(Amount_Paid),0) FROM fees_feestransactions
            WHERE (@year='' OR AcademicYear=@year)
            """, ("@year", year)).ConfigureAwait(false);
        decimal assigned = await OptionalAmountAsync(db, """
            SELECT COALESCE(SUM(Amount),0) FROM fees_studentfeesstructure
            WHERE (@year='' OR AcademicYear=@year)
            """, ("@year", year)).ConfigureAwait(false);
        decimal absent = await CountTodayAbsentAsync(db, year).ConfigureAwait(false);
        var quality = new List<Metric>();
        decimal missing = 0;
        var studentFields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM studfulldetails").ConfigureAwait(false);
        string mobile = MatchColumn(studentFields, "Mobile", "MobileNo", "FatherMobile", "Phone");
        foreach (var (label, field) in new[]
        {
            ("Missing Mobile", mobile),
            ("Missing DOB", MatchColumn(studentFields, "DOB", "DateOfBirth")),
            ("Missing Aadhaar", MatchColumn(studentFields, "Aadhaar", "Aadhar", "AadhaarNo", "AadharNo")),
            ("Missing Class", MatchColumn(studentFields, "Course", "Class")),
            ("Missing Section", MatchColumn(studentFields, "Section"))
        })
        {
            decimal count = field.Length == 0 ? 0 : await OptionalAmountAsync(db, "SELECT COUNT(*)" + StudentScope +
                $" AND (`{field}` IS NULL OR TRIM(`{field}`)='')", scope).ConfigureAwait(false);
            missing += count;
            quality.Add(new(label, count.ToString("N0")));
        }
        decimal duplicateStudents = await CountDuplicatesAsync(db, "studfulldetails", mobile).ConfigureAwait(false);
        decimal duplicateParents = await CountDuplicateParentsAsync(db).ConfigureAwait(false);
        quality.Add(new("Duplicate student phones", duplicateStudents.ToString("N0")));
        quality.Add(new("Duplicate parent contacts", duplicateParents.ToString("N0")));
        decimal pending = Math.Max(assigned - collected, 0);
        decimal qualityFraction = Math.Max(1 - missing / Math.Max(total * 5, 1), 0);
        Metric[] metrics =
        [
            new("Student Strength", total.ToString("N0")),
            new("Male Students", male.ToString("N0")),
            new("Female Students", female.ToString("N0")),
            new("Archived / Withdrawn", archived.ToString("N0")),
            new("Fee Collected", $"₹{collected:N2}"),
            new("Fee Pending", $"₹{pending:N2}"),
            new("Collection Rate", assigned == 0 ? "0.00%" : $"{collected / assigned:P2}"),
            new("Today Absent", absent.ToString("N0")),
            new("Attendance %", $"{AttendancePercent(total, absent) / 100:P2}"),
            new("Data Quality Score", $"{qualityFraction:P2}")
        ];
        const string classLabel = "COALESCE(NULLIF(TRIM(Course),''),'Unknown')";
        var strength = await ReadChartAsync(db, $"SELECT {classLabel} AS Label, COUNT(*) AS Total" + StudentScope +
            $" GROUP BY {classLabel} ORDER BY Total DESC LIMIT 18", scope).ConfigureAwait(false);
        var feeFields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM fees_feestransactions").ConfigureAwait(false);
        string mode = MatchColumn(feeFields, "Payment_Mode", "PaymentMode", "Mode", "PayMode");
        string paymentLabel = $"COALESCE(NULLIF(TRIM(`{mode}`),''),'Unknown')";
        var paymentModes = mode.Length == 0 ? [] : await ReadChartAsync(db, $"""
            SELECT {paymentLabel} AS Label, COUNT(*) AS Total FROM fees_feestransactions
            WHERE (@year='' OR AcademicYear=@year)
            GROUP BY {paymentLabel} ORDER BY Total DESC LIMIT 10
            """, ("@year", year)).ConfigureAwait(false);
        var leads = await CountLeadsAsync(db).ConfigureAwait(false);
        decimal grievances = await CountOpenGrievancesAsync(db).ConfigureAwait(false);
        Activity[] activity =
        [
            new("Students", "Students in master", total.ToString("N0")),
            new("Fees", "Fee collected", collected.ToString("N2")),
            new("Admissions", "Open leads", leads.Open.ToString("N0")),
            new("Campus", "Open grievances", grievances.ToString("N0")),
            new("System", "Failed API calls in logs", "Web logs unavailable")
        ];
        RawMetric[] raw =
        [
            .. Fields("students", ("total", total), ("active", total), ("inactive", 0), ("archived", archived),
                ("withdrawn", archived), ("male", male), ("female", female), ("duplicates", duplicateStudents)),
            .. Fields("fees", ("collected", collected), ("assigned", assigned), ("pending", pending),
                ("collection_rate", assigned == 0 ? 0 : Math.Round(collected / assigned * 100, 2))),
            .. Fields("quality", ("score", Math.Round(qualityFraction * 100, 2)), ("duplicate_students", duplicateStudents),
                ("duplicate_parents", duplicateParents))
        ];
        return new Operations(metrics, strength, paymentModes, activity, quality.ToArray(), pending, qualityFraction,
            duplicateStudents, duplicateParents, raw, total, male, female, sectionsActive, assigned);
    });

    internal static Task<Academics> LoadAcademicsAsync(string course, string section, string year) => LocalQuery.RunAsync(async db =>
    {
        decimal students = await OptionalAmountAsync(db, "SELECT COUNT(*)" + StudentScope,
            ("@course", course), ("@section", section)).ConfigureAwait(false);
        decimal absent = await CountTodayAbsentAsync(db, year).ConfigureAwait(false);
        decimal records = await AcademicValueAsync(db, "stud_attendance_course", year, allowUnspecifiedYear: true).ConfigureAwait(false);
        var markFields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM exams_marks").ConfigureAwait(false);
        string marks = MatchColumn(markFields, "Marks", "Mark", "ObtainedMarks", "MarksObtained");
        decimal markCount = await AcademicValueAsync(db, "exams_marks", year, columns: markFields).ConfigureAwait(false);
        decimal average = marks.Length == 0 ? 0 : Math.Round(await AcademicValueAsync(db, "exams_marks", year,
            $"COALESCE(AVG(`{marks}`),0)", columns: markFields).ConfigureAwait(false), 2);
        decimal grades = await AcademicValueAsync(db, "exams_grades", year).ConfigureAwait(false);
        decimal attention = await AcademicValueAsync(db, "exams_absents", year).ConfigureAwait(false);
        return new Academics(
        [
            new("Average Marks", average.ToString("0.##")),
            new("Marks Records", markCount.ToString("N0")),
            new("Grade Records", grades.ToString("N0")),
            new("Needs Attention", attention.ToString("N0")),
            new("Attendance Records", records.ToString("N0")),
            new("Low Attendance Warning", absent.ToString("N0"))
        ],
        [
            new("Class-wise average marks", average.ToString("0.##")),
            new("Subject-wise weak performance", $"{attention:N0} attention rows"),
            new("Top performers list", "Use Marks Analysis drilldown"),
            new("Needs-attention list", "Review absents and low scores"),
            new("Monthly attendance trend", $"{records:N0} records"),
            new("Low attendance warning list", $"{absent:N0} warning rows")
        ], AttendancePercent(students, absent), average, attention,
        [
            .. Fields("attendance", ("today_absent", absent), ("overall_percentage", AttendancePercent(students, absent)),
                ("records", records), ("low_attendance", absent)),
            .. Fields("exams", ("average_marks", average), ("marks_records", markCount), ("grade_records", grades), ("needs_attention", attention))
        ]);
    });

    private static async Task<decimal> AcademicValueAsync(MySqlConnection db, string table, string year,
        string aggregate = "COUNT(*)", bool allowUnspecifiedYear = false, string[]? columns = null)
    {
        columns ??= await ReadOptionsAsync(db, $"SHOW COLUMNS FROM `{table}`").ConfigureAwait(false);
        if (columns.Length == 0) return 0;
        string sql = $"SELECT {aggregate} FROM `{table}`";
        if (year.Length == 0 || MatchColumn(columns, "AcademicYear").Length == 0)
            return await OptionalAmountAsync(db, sql).ConfigureAwait(false);
        sql += " WHERE AcademicYear=@year";
        if (allowUnspecifiedYear) sql += " OR AcademicYear IS NULL OR AcademicYear=''";
        return await OptionalAmountAsync(db, sql, ("@year", year)).ConfigureAwait(false);
    }

    private static async Task<decimal> CountTodayAbsentAsync(MySqlConnection db, string year)
    {
        var fields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM stud_attendance_abscents").ConfigureAwait(false);
        string dateField = MatchColumn(fields, "On_Date", "OnDate", "Date", "AttendanceDate", "AbsentDate");
        if (dateField.Length == 0) return 0;
        string today = DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        string sql = $"SELECT COUNT(*) FROM stud_attendance_abscents WHERE `{dateField}`=@today";
        if (year.Length == 0 || MatchColumn(fields, "AcademicYear").Length == 0)
            return await OptionalAmountAsync(db, sql, ("@today", today)).ConfigureAwait(false);
        sql += " AND (AcademicYear=@year OR AcademicYear IS NULL OR AcademicYear='')";
        return await OptionalAmountAsync(db, sql, ("@today", today), ("@year", year)).ConfigureAwait(false);
    }

    private static decimal AttendancePercent(decimal students, decimal absent) =>
        students == 0 ? 0 : Math.Round(Math.Max(100 - absent / students * 100, 0), 2);

    internal static Task<Admissions> LoadAdmissionsAsync() => LocalQuery.RunAsync(async db =>
    {
        var leads = await CountLeadsAsync(db).ConfigureAwait(false);
        var leadFields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM admissions_pipeline_leads").ConfigureAwait(false);
        string stage = MatchColumn(leadFields, "stage");
        string source = MatchColumn(leadFields, "source");
        string reason = MatchColumn(leadFields, "lost_reason", "LostReason", "reason");
        string status = MatchColumn(leadFields, "status");
        var stages = await ReadLeadGroupsAsync(db, stage).ConfigureAwait(false);
        var sources = await ReadLeadGroupsAsync(db, source).ConfigureAwait(false);
        string lostScope = status.Length == 0 ? "" : $"WHERE `{status}` IN ('lost','Lost')";
        var reasons = await ReadLeadGroupsAsync(db, reason, lostScope).ConfigureAwait(false);
        var followFields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM admissions_pipeline_followups").ConfigureAwait(false);
        string followDate = MatchColumn(followFields, "next_followup_date", "next_date", "followup_date", "due_date");
        decimal overdue = followDate.Length == 0 ? 0 : await OptionalAmountAsync(db,
            $"SELECT COUNT(*) FROM admissions_pipeline_followups WHERE `{followDate}` < @today",
            ("@today", DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))).ConfigureAwait(false);
        decimal parentLogins = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM ERP_Users WHERE role='parent'").ConfigureAwait(false);
        decimal unread = await OptionalAmountAsync(db,
            "SELECT COUNT(*) FROM Parent_Notification_Read_Status WHERE COALESCE(is_read,0)=0").ConfigureAwait(false);
        decimal failedComm = await OptionalAmountAsync(db, """
            SELECT COUNT(*) FROM mega_communication_queue WHERE LOWER(COALESCE(status,'')) IN ('failed','error')
            """).ConfigureAwait(false);
        decimal failedSms = await OptionalAmountAsync(db, """
            SELECT COUNT(*) FROM sms_bridge_messages WHERE LOWER(COALESCE(status,'')) IN ('failed','error')
            """).ConfigureAwait(false);
        decimal duplicateParents = await CountDuplicateParentsAsync(db).ConfigureAwait(false);
        return new Admissions(
        [
            new("Total Leads", leads.Total.ToString("N0")),
            new("Open Leads", leads.Open.ToString("N0")),
            new("Won", leads.Won.ToString("N0")),
            new("Lost", leads.Lost.ToString("N0")),
            new("Conversion Rate", $"{(leads.Total == 0 ? 0 : leads.Won / leads.Total):P2}"),
            new("Overdue Follow-ups", overdue.ToString("N0"))
        ], stages, sources, reasons.Select(item => new Metric(item.Label, item.Count.ToString("N0"))).ToArray(),
        [
            new("Parent logins", parentLogins.ToString("N0")),
            new("Unread parent notifications", unread.ToString("N0")),
            new("Failed messages retry queue", (failedComm + failedSms).ToString("N0")),
            new("Duplicate parent contacts", duplicateParents.ToString("N0"))
        ], overdue, unread, failedComm + failedSms,
        [
            .. Fields("admissions", ("total_leads", leads.Total), ("open", leads.Open), ("won", leads.Won), ("lost", leads.Lost),
                ("conversion_rate", leads.Total == 0 ? 0 : Math.Round(leads.Won / leads.Total * 100, 2)), ("overdue_followups", overdue)),
            .. Fields("parents", ("parent_logins", parentLogins), ("unread_notifications", unread),
                ("duplicate_parents", duplicateParents), ("failed_messages", failedComm + failedSms))
        ]);
    });

    internal static Metric[] DescribeActions(Operations operations, Admissions admissions) =>
    [
        new("Export statistics to PDF/Excel", "Use the PDF and Excel buttons."),
        new("Date range / class / section filters", "Use the filter strip above the tabs."),
        new("Saved dashboard layout", "Save the compact view for this workspace."),
        new("Fee pending drilldown", $"{Math.Round(operations.PendingFees, 0, MidpointRounding.AwayFromZero)
            .ToString("N0", CultureInfo.GetCultureInfo("en-IN"))} pending"),
        new("Admissions follow-up queue", $"{admissions.Overdue:N0} overdue follow-ups"),
        new("Parent notification tracking", $"{admissions.Unread:N0} unread"),
        new("Failed message retry dashboard", $"{admissions.Failed:N0} failed"),
        new("Student duplicate detection", $"{operations.DuplicateStudents:N0} duplicate contact groups"),
        new("Parent duplicate detection", $"{operations.DuplicateParents:N0} duplicate contact groups"),
        new("Data quality dashboard", $"{operations.QualityFraction * 100:0.0}% score"),
        new("Recent activity panel", "Shown in Operations."),
        new("System permission test page", "User Management is available in the web app.")
    ];

    private static async Task<(decimal Total, decimal Open, decimal Won, decimal Lost)> CountLeadsAsync(MySqlConnection db)
    {
        decimal total = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM admissions_pipeline_leads").ConfigureAwait(false);
        decimal won = await OptionalAmountAsync(db,
            "SELECT COUNT(*) FROM admissions_pipeline_leads WHERE status IN ('won','Won')").ConfigureAwait(false);
        decimal lost = await OptionalAmountAsync(db,
            "SELECT COUNT(*) FROM admissions_pipeline_leads WHERE status IN ('lost','Lost')").ConfigureAwait(false);
        return (total, Math.Max(total - won - lost, 0), won, lost);
    }

    private static Task<Distribution[]> ReadLeadGroupsAsync(MySqlConnection db, string field, string filter = "")
    {
        if (field.Length == 0) return Task.FromResult(Array.Empty<Distribution>());
        string label = $"COALESCE(NULLIF(TRIM(`{field}`),''),'Unknown')";
        return ReadChartAsync(db, $"""
            SELECT {label} AS Label, COUNT(*) AS Total FROM admissions_pipeline_leads {filter}
            GROUP BY {label} ORDER BY Total DESC LIMIT 10
            """);
    }

    private static async Task<decimal> CountDuplicateParentsAsync(MySqlConnection db)
    {
        var fields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM Parent_Details").ConfigureAwait(false);
        string contact = MatchColumn(fields, "mobile", "phone", "email");
        return await CountDuplicatesAsync(db, "Parent_Details", contact).ConfigureAwait(false);
    }

    internal static Task<CampusSystem> LoadCampusSystemAsync() => LocalQuery.RunAsync(async db =>
    {
        decimal faculty = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM faculty").ConfigureAwait(false);
        decimal facultyAttendance = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM facultyattendance").ConfigureAwait(false);
        decimal leave = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM faculty_leave_applications").ConfigureAwait(false);
        decimal routes = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM transport_routeno").ConfigureAwait(false);
        decimal hostel = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM hostel_profiles").ConfigureAwait(false);
        decimal hostelIncidents = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM hostel_incidents").ConfigureAwait(false);
        decimal grievances = await CountOpenGrievancesAsync(db).ConfigureAwait(false);
        decimal events = await OptionalAmountAsync(db, "SELECT COUNT(*) FROM school_event_planner").ConfigureAwait(false);
        var visitorFields = await ReadOptionsAsync(db, "SHOW COLUMNS FROM school_visitors").ConfigureAwait(false);
        string visitorDate = MatchColumn(visitorFields, "visitor_date", "visit_date", "created_at");
        decimal visitors = visitorDate.Length == 0 ? 0 : await OptionalAmountAsync(db,
            $"SELECT COUNT(*) FROM school_visitors WHERE DATE(`{visitorDate}`)=@today",
            ("@today", DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))).ConfigureAwait(false);
        var disk = ReadDesktopDisk();
        const string webLogs = "Web logs unavailable";
        const string backup = "No desktop backup status";
        const string backend = "Standalone desktop";
        return new CampusSystem(
        [
            new("Faculty", faculty.ToString("N0")),
            new("Faculty Leaves", leave.ToString("N0")),
            new("Transport Routes", routes.ToString("N0")),
            new("Hostel Occupancy", hostel.ToString("N0")),
            new("Open Grievances", grievances.ToString("N0")),
            new("Visitors Today", visitors.ToString("N0")),
            new("Backend", backend),
            new("DB", "Connected"),
            new("Last Backup", backup),
            new("Disk Free", disk.Length == 0 ? "Unavailable" : $"{disk[0].Count:N2} GB"),
            new("Log Errors", webLogs),
            new("Failed API Calls", webLogs)
        ],
        [
            new("Backend status", backend),
            new("DB connection", "Connected"),
            new("Backup status", backup),
            new("Last restore", "No restore recorded"),
            new("Log errors", webLogs),
            new("Failed API calls", webLogs)
        ],
        [("Faculty", faculty), ("Routes", routes), ("Hostel", hostel), ("Grievances", grievances), ("Events", events)],
        disk,
        [
            .. Fields("campus", ("faculty", faculty), ("faculty_attendance_records", facultyAttendance), ("faculty_leaves", leave),
                ("transport_routes", routes), ("hostel_occupancy", hostel), ("hostel_incidents", hostelIncidents),
                ("open_grievances", grievances), ("visitors_today", visitors), ("events", events)),
            .. Fields("system", ("backend_status", backend), ("db_status", "Connected"), ("backup_status", null), ("last_restore", null),
                ("disk_free_gb", disk.Length == 0 ? null : disk[0].Count),
                ("disk_total_gb", disk.Length == 0 ? null : disk.Sum(point => point.Count)),
                ("backend_errors", null), ("frontend_errors", null), ("failed_api_calls", null))
        ]);
    });

    private static RawMetric[] Fields(string section, params (string Key, object? Value)[] entries) =>
        entries.Select(entry => new RawMetric(section, entry.Key, entry.Value is decimal number
            ? number.ToString("G29", CultureInfo.InvariantCulture)
            : Convert.ToString(entry.Value, CultureInfo.InvariantCulture) ?? "")).ToArray();

    private static Task<decimal> CountOpenGrievancesAsync(MySqlConnection db) => OptionalAmountAsync(db, """
        SELECT COUNT(*) FROM grievance_tickets WHERE LOWER(COALESCE(status,'')) NOT IN ('closed','resolved')
        """);

    private static (string Label, decimal Count)[] ReadDesktopDisk()
    {
        try
        {
            string? root = Path.GetPathRoot(AppDomain.CurrentDomain.BaseDirectory);
            if (string.IsNullOrEmpty(root)) return [];
            var drive = new DriveInfo(root);
            if (!drive.IsReady) return [];
            const decimal gigabyte = 1024m * 1024 * 1024;
            decimal free = drive.TotalFreeSpace / gigabyte;
            decimal used = drive.TotalSize / gigabyte - free;
            return [("Disk Free", Math.Round(free, 2)), ("Disk Used", Math.Round(Math.Max(used, 0), 2))];
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return [];
        }
    }

    private static string MatchColumn(string[] columns, params string[] candidates) =>
        candidates.Select(candidate => columns.FirstOrDefault(column => column.Equals(candidate, StringComparison.OrdinalIgnoreCase)))
            .FirstOrDefault(column => column != null) ?? "";

    private static Task<decimal> CountDuplicatesAsync(MySqlConnection db, string table, string field) =>
        field.Length == 0 ? Task.FromResult(0m) : OptionalAmountAsync(db, $"""
            SELECT COUNT(*) FROM (
                SELECT `{field}` FROM `{table}` WHERE `{field}` IS NOT NULL AND TRIM(`{field}`)<>''
                GROUP BY `{field}` HAVING COUNT(*)>1
            ) duplicates
            """);

    private static async Task<Distribution[]> ReadChartAsync(MySqlConnection db, string sql, params (string, object)[] parameters)
    {
        var rows = await LocalQuery.ReadAsync(db, sql, parameters).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>()
            .Select(row => new Distribution("", Text(row, "Label"), Convert.ToInt32(row["Total"], CultureInfo.InvariantCulture)))
            .ToArray();
    }

    internal static Task<Birthday[]> LoadBirthdaysAsync(DateTime date) => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT Stud_ID,Stud_Name,Course,Section,DOB FROM studfulldetails
            WHERE DOB IS NOT NULL AND DOB<>'' ORDER BY Stud_Name,Stud_ID
            """).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Where(row => ParseBirthdate(row["DOB"]) is { } birth &&
            birth.Month == date.Month && birth.Day == date.Day)
            .Select(row => new Birthday(Text(row, "Stud_ID"), Text(row, "Stud_Name"), Text(row, "Course"),
                Text(row, "Section"), Text(row, "DOB"))).ToArray();
    });

    internal static Task<DataTable> LoadMatrixAsync(int start, int end, DateTime date, string category) =>
        LocalQuery.RunAsync(async db =>
        {
            var courses = await ReadOptionsAsync(db, "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course")
                .ConfigureAwait(false);
            var students = await LocalQuery.ReadAsync(db, """
                SELECT Course,Sex,DOB FROM studfulldetails WHERE (@category='' OR Category=@category)
                """, ("@category", category)).ConfigureAwait(false);
            var counts = new int[end - start + 1, courses.Length, 2];
            var courseIndexes = courses.Select((name, index) => (name, index))
                .ToDictionary(item => item.name, item => item.index, StringComparer.OrdinalIgnoreCase);
            foreach (DataRow student in students.Rows)
            {
                if (ParseBirthdate(student["DOB"]) is not { } dob || !courseIndexes.TryGetValue(Text(student, "Course"), out int col))
                    continue;
                int age = date.Year - dob.Year - ((date.Month, date.Day).CompareTo((dob.Month, dob.Day)) < 0 ? 1 : 0);
                if (age >= start && age <= end)
                    counts[age - start, col, Text(student, "Sex") == "Male" ? 0 : 1]++;
            }

            var table = new DataTable();
            table.Columns.Add("Age");
            foreach (string course in courses) table.Columns.Add(course == "Age" ? "Age (Course)" : course);
            var total = table.NewRow();
            total[0] = "TOTAL";
            for (int age = start; age <= end; age++)
            {
                var row = table.NewRow();
                row[0] = age.ToString(CultureInfo.InvariantCulture);
                bool hasData = false;
                for (int col = 0; col < courses.Length; col++)
                {
                    int male = counts[age - start, col, 0], female = counts[age - start, col, 1];
                    row[col + 1] = $"M:{male} F:{female}";
                    hasData |= male != 0 || female != 0;
                }
                if (hasData) table.Rows.Add(row);
            }
            for (int col = 0; col < courses.Length; col++)
            {
                int male = 0, female = 0;
                for (int age = start; age <= end; age++)
                {
                    male += counts[age - start, col, 0];
                    female += counts[age - start, col, 1];
                }
                total[col + 1] = $"M:{male} F:{female}";
            }
            table.Rows.Add(total);
            return table;
        });

    private static Task<DataTable> ReadStudentGroupsAsync(MySqlConnection db, string course, string section) =>
        LocalQuery.ReadAsync(db, """
            SELECT Sex, Hostler, Category, SubCategory, Seattype, Religion, Course, Section, COUNT(*) AS StudentCount
            FROM studfulldetails
            WHERE (@course='' OR Course=@course) AND (@section='' OR Section=@section)
            GROUP BY Sex,Hostler,Category,SubCategory,Seattype,Religion,Course,Section
            """, ("@course", course), ("@section", section));

    private static Segment Summarize(DataTable rows, bool scoped)
    {
        var groups = rows.Rows.Cast<DataRow>().ToArray();
        int total = groups.Sum(Count);
        int male = groups.Where(row => Text(row, "Sex").Equals("Male", StringComparison.OrdinalIgnoreCase)).Sum(Count);
        int female = groups.Where(row => Text(row, "Sex").Equals("Female", StringComparison.OrdinalIgnoreCase)).Sum(Count);
        int hostlers = groups.Where(row => row["Hostler"] is bool bit ? bit :
            decimal.TryParse(Text(row, "Hostler"), NumberStyles.Number, CultureInfo.InvariantCulture, out var value) &&
            (scoped ? value != 0 : value == 1)).Sum(Count);
        var metrics = new[]
        {
            new Metric("Total Students", total.ToString("N0")),
            new Metric("Male", male.ToString("N0")),
            new Metric("Female", female.ToString("N0")),
            new Metric("Hostlers", hostlers.ToString("N0")),
            new Metric("Day Scholars", (total-hostlers).ToString("N0"))
        };
        var distributions = new List<Distribution>();
        void Group(string group, Func<DataRow, string> select) => distributions.AddRange(groups.GroupBy(select, StringComparer.OrdinalIgnoreCase)
            .Where(item => item.Key.Length > 0)
            .Select(item => new Distribution(group, item.Key, item.Sum(Count)))
            .OrderByDescending(item => item.Count).ThenBy(item => item.Label));
        Group("Category", row => Text(row, "Category"));
        Group("Subcategory", row =>
        {
            string subcategory = Text(row, "SubCategory");
            string category = Text(row, "Category");
            return subcategory.Length == 0 ? "" : $"{(category.Length == 0 ? "Uncategorised" : category)} - {subcategory}";
        });
        Group("Seat Type", row => Text(row, "Seattype"));
        Group("Religion", row => Text(row, "Religion"));
        Group("Gender", row => Text(row, "Sex"));
        if (!scoped)
        {
            Group("Course", row => Text(row, "Course"));
            Group("Section", row => Text(row, "Section"));
            Group("Course + Section", row =>
            {
                string label = $"{Text(row, "Course")} - {Text(row, "Section")}";
                return label == " - " ? "" : label;
            });
            distributions.Add(new Distribution("Boarding", "Day Scholar", total-hostlers));
            distributions.Add(new Distribution("Boarding", "Hostler", hostlers));
        }
        return new Segment(metrics, distributions.ToArray());
    }

    private static int Count(DataRow row) => Convert.ToInt32(row["StudentCount"]);
    private static string Text(DataRow row, string column) => LocalQuery.Text(row, column).Trim();

    private static DateTime? ParseBirthdate(object value) => value is DateTime date ? date :
        DateTime.TryParseExact(Convert.ToString(value, CultureInfo.InvariantCulture)?.Trim(), DateFormats,
            CultureInfo.InvariantCulture, DateTimeStyles.AllowWhiteSpaces, out date) ? date : null;

    private static async Task<string[]> ReadOptionsAsync(MySqlConnection db, string sql, params (string, object)[] values)
    {
        try
        {
            var options = await LocalQuery.ReadAsync(db, sql, values).ConfigureAwait(false);
            return options.Rows.Cast<DataRow>().Select(row => Text(row, options.Columns[0].ColumnName))
                .Where(option => option.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { return []; }
    }

    private static async Task<string> OptionalValueAsync(MySqlConnection db, string sql)
    {
        var values = await ReadOptionsAsync(db, sql).ConfigureAwait(false);
        return values.FirstOrDefault() ?? "";
    }

    private static async Task<decimal> OptionalAmountAsync(MySqlConnection db, string sql, params (string, object)[] values)
    {
        try
        {
            using var command = LocalQuery.Command(db, sql, values);
            return Convert.ToDecimal(await command.ExecuteScalarAsync().ConfigureAwait(false), CultureInfo.InvariantCulture);
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146) { return 0; }
    }
}
