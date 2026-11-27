using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class FacultyAttendanceData
{
    internal sealed record Row(string Id, string Name, string Department, string Designation,
        string Status, string Source, bool Eligible, string ApprovedLeave, bool LeaveConflict,
        int PendingCorrections, string Remarks, int FaceScans, string FaceFirst, string FaceLast, string FaceDevices);

    internal static DateTime Today => DateTime.UtcNow.AddHours(5.5).Date;
    internal static Task<Row[]> DailyAsync(DateTime date) => LocalQuery.RunAsync(async db =>
    {
        string day = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        Task<bool> Has(string table, string field) => LocalQuery.HasColumnAsync(db, table, field);
        async Task<DataRow[]> Optional(string table, string field, string sql)
        {
            if (!await Has(table, field).ConfigureAwait(false)) return [];
            var result = await LocalQuery.ReadAsync(db, sql, ("day", day)).ConfigureAwait(false);
            return result.Rows.Cast<DataRow>().ToArray();
        }

        var people = await LocalQuery.ReadAsync(db, """
            SELECT Facultyid,TRIM(CONCAT_WS(' ',Faculty_Name,Last_Name)) AS FacultyName,department,Designation,doj,
                   COALESCE(CAST(Active AS UNSIGNED),1) AS ActiveFlag
            FROM faculty ORDER BY Faculty_Name,Last_Name,Facultyid
            """).ConfigureAwait(false);
        var saved = Group(await Optional("facultyattendance", "FacultyID", """
            SELECT FacultyID,`Leave` AS SavedStatus FROM facultyattendance WHERE OnDate=@day ORDER BY FacultyID,ID
            """).ConfigureAwait(false));
        var history = Group(await Optional("faculty_status_history", "FacultyID", """
            SELECT FacultyID,PreviousActive,NextActive,DATE(DATE_ADD(ChangedOn,INTERVAL 330 MINUTE)) AS EffectiveDate
            FROM faculty_status_history ORDER BY ChangedOn,id
            """).ConfigureAwait(false));
        bool hasLeaveState = await Has("faculty_leave_request_state", "DaysJSON").ConfigureAwait(false);
        string snapshot = hasLeaveState ? "s.DaysJSON" : "NULL";
        string leaveJoin = hasLeaveState ? "LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id" : "";
        var leave = Group(await Optional("faculty_leave_applications", "FacultyID", $"""
            SELECT a.FacultyID,a.ToDate,a.LeaveType,a.SessionMode,{snapshot} AS DaysJSON
            FROM faculty_leave_applications a {leaveJoin} WHERE a.Status='Approved' AND a.FromDate<=@day AND a.ToDate>=@day ORDER BY a.id
            """).ConfigureAwait(false));
        var holidays = await Optional("faculty_holidays", "HolidayDate", """
            SELECT HolidayType,AppliesTo FROM faculty_holidays WHERE HolidayDate=@day
            """).ConfigureAwait(false);
        var policies = await Optional("faculty_leave_policies", "PolicyJSON", """
            SELECT Department,Designation,PolicyJSON FROM faculty_leave_policies
            WHERE LeaveType='*' AND EffectiveFrom<=@day AND (EffectiveTo IS NULL OR EffectiveTo>=@day)
            ORDER BY (Department<>'') DESC,(Designation<>'') DESC,EffectiveFrom DESC,id DESC
            """).ConfigureAwait(false);
        var overrides = Group(await Optional("faculty_attendance_schedule_overrides", "SettingsJSON", """
            SELECT FacultyID,SettingsJSON FROM faculty_attendance_schedule_overrides WHERE OnDate=@day
            """).ConfigureAwait(false));
        var corrections = Group(await Optional("faculty_attendance_corrections", "ProposedJSON", """
            SELECT FacultyID,Status,ProposedJSON FROM faculty_attendance_corrections
            WHERE OnDate=@day AND Status IN ('Pending','Approved') ORDER BY id
            """).ConfigureAwait(false));
        var origins = Group(await Optional("faculty_leave_audit", "UpdatedJSON", """
            SELECT FacultyID,Action FROM faculty_leave_audit
            WHERE Action IN ('attendance_marked','attendance_face_applied','attendance_period_marked','attendance_correction_approved')
              AND JSON_UNQUOTE(JSON_EXTRACT(UpdatedJSON,'$.on_date'))=@day ORDER BY id
            """).ConfigureAwait(false));
        var faces = Group(await Optional("face_attendance_records", "student_id", """
            SELECT student_id AS FacultyID,MIN(TIME(attendance_time)) AS FirstScan,MAX(TIME(attendance_time)) AS LastScan,
                   COUNT(*) AS Scans,GROUP_CONCAT(DISTINCT NULLIF(device_name,'') ORDER BY device_name SEPARATOR ', ') AS Devices
            FROM face_attendance_records WHERE attendance_date=@day AND sync_status='synced' GROUP BY student_id
            """).ConfigureAwait(false));
        var rows = new List<Row>();
        var json = new JavaScriptSerializer();
        Dictionary<string, object>? Decode(string text) => text.Length == 0 ? null :
            json.Deserialize<Dictionary<string, object>>(text);
        foreach (DataRow person in people.Rows)
        {
            string id = Text(person, "Facultyid"), department = Text(person, "department"), designation = Text(person, "Designation");
            var transitions = People(history, id);
            bool eligible = transitions.Length == 0 ? LocalQuery.Amount(person, "ActiveFlag") != 0 :
                LocalQuery.Amount(transitions[0], "PreviousActive") != 0;
            foreach (var transition in transitions)
                if (Date(transition, "EffectiveDate") is DateTime effective && effective.Date <= date.Date)
                    eligible = LocalQuery.Amount(transition, "NextActive") != 0;
            if (Date(person, "doj") is DateTime joined && joined.Date > date.Date) eligible = false;
            var stored = People(saved, id).LastOrDefault();
            if (!eligible && stored is null) continue;

            string approved = "";
            foreach (var item in People(leave, id))
            {
                string leaveStatus = ApprovedLeaveStatus(item, date);
                if (leaveStatus.Length > 0) approved = leaveStatus;
            }
            bool? working = null;
            var schedule = People(overrides, id).LastOrDefault();
            if (schedule != null && Decode(Text(schedule, "SettingsJSON")) is { } settings &&
                settings.TryGetValue("working_day", out var configured) && configured is bool isWorking) working = isWorking;
            if (working == null)
            {
                var matching = holidays.Where(row => Text(row, "AppliesTo") is "All Faculty" or "All" ||
                    Text(row, "AppliesTo") == department || Text(row, "AppliesTo") == id).ToArray();
                if (matching.Length > 0) working = matching.Any(row => Text(row, "HolidayType") == "Working Day");
            }
            if (working == null)
            {
                var policy = policies.FirstOrDefault(row => (Text(row, "Department") is "" || Text(row, "Department") == department) &&
                    (Text(row, "Designation") is "" || Text(row, "Designation") == designation));
                if (policy != null && Decode(Text(policy, "PolicyJSON")) is { } policySettings &&
                    policySettings.TryGetValue("weekly_off", out var off) && off is System.Collections.IEnumerable days)
                    working = !days.Cast<object>().Any(value => Convert.ToInt32(value, CultureInfo.InvariantCulture) == ((int)date.DayOfWeek + 6) % 7);
            }

            string savedStatus = stored == null ? "" : Text(stored, "SavedStatus");
            string status = stored != null ? (savedStatus.Length > 0 ? savedStatus : "Unmarked") :
                approved.Length > 0 ? approved : working == false ? "Holiday" : "Unmarked";
            var origin = People(origins, id).LastOrDefault();
            string source = stored != null ? (origin == null ? "manual" : Text(origin, "Action") switch
            {
                "attendance_face_applied" => "face", "attendance_period_marked" => "period",
                "attendance_correction_approved" => "correction", _ => "manual"
            }) : approved.Length > 0 ? "approved_leave" : working == false ? "calendar" : "unmarked";
            var edits = People(corrections, id);
            var lastEdit = edits.LastOrDefault(row => Text(row, "Status") == "Approved");
            string remarks = lastEdit != null && Decode(Text(lastEdit, "ProposedJSON")) is { } proposal &&
                proposal.TryGetValue("remarks", out object? note) ? Convert.ToString(note) ?? "" : "";
            var face = People(faces, id).LastOrDefault();
            rows.Add(new Row(id, Text(person, "FacultyName"), department, designation, status, source, eligible, approved,
                stored != null && approved.Length > 0 && savedStatus != approved, edits.Count(row => Text(row, "Status") == "Pending"),
                remarks, face == null ? 0 : (int)LocalQuery.Amount(face, "Scans"), face == null ? "" : Text(face, "FirstScan"),
                face == null ? "" : Text(face, "LastScan"), face == null ? "" : Text(face, "Devices")));
        }
        return rows.ToArray();
    });

    private static ILookup<string, DataRow> Group(DataRow[] rows) => rows.ToLookup(row => Text(row, "FacultyID"), StringComparer.OrdinalIgnoreCase);
    private static DataRow[] People(ILookup<string, DataRow> rows, string id) => rows[id].ToArray();
    private static string Text(DataRow row, string column) => LocalQuery.Text(row, column);
    internal static string ApprovedLeaveStatus(DataRow row, DateTime date)
    {
        string json = Text(row, "DaysJSON");
        var days = json.Length == 0 ? null : new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
        if (days != null)
        {
            if (!days.TryGetValue(date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), out object? amount) ||
                Convert.ToDecimal(amount, CultureInfo.InvariantCulture) == 0) return "";
            if (Convert.ToDecimal(amount, CultureInfo.InvariantCulture) == 0.5m) return "Half Day";
        }
        if (Text(row, "SessionMode") == "Half Day" && Date(row, "ToDate")?.Date == date.Date) return "Half Day";
        return Text(row, "LeaveType").Trim().ToLowerInvariant() switch
        {
            "on duty" => "On Duty", "work from home" => "Work From Home", _ => "On Leave"
        };
    }
    private static DateTime? Date(DataRow row, string column)
    {
        if (row[column] is DateTime date) return date.Date;
        return DateTime.TryParse(Text(row, column), CultureInfo.InvariantCulture, DateTimeStyles.None, out date) ? date.Date : null;
    }
}
