using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static partial class FaceAttendanceViewerData
{
    internal sealed record Filter(DateTime? From, DateTime? To, TimeSpan? TimeFrom, TimeSpan? TimeTo,
        string PersonId, string DeviceId, string PersonType, string Group, int Limit);
    internal sealed record ShiftRules(int StartMinute, int EndMinute, int GraceMinutes, decimal HalfDayHours)
    {
        internal static ShiftRules Default { get; } = new(9 * 60, 16 * 60 + 30, 10, 3.5m);
    }
    private sealed record Person(string Name, string Type, string Group);
    private static readonly string[] StaffMarkers = ["non teaching", "non-teaching", "staff", "admin", "account", "office",
        "clerk", "driver", "helper", "attender", "security", "warden", "librarian", "lab assistant", "peon", "ayah", "nurse"];

    internal static Task<DataTable> LoadAsync(Filter filter) => RunAsync(async db =>
    {
        if (filter.From > filter.To) throw new InvalidOperationException("From date cannot be after to date.");
        if (filter.TimeFrom > filter.TimeTo) throw new InvalidOperationException("From time cannot be after to time.");
        if (!await HasColumnAsync(db, "face_attendance_records", "attendance_time").ConfigureAwait(false))
            return new DataTable();
        int limit = Math.Max(1, Math.Min(1000, filter.Limit));
        int fetchLimit = filter.PersonType.Length == 0 ? limit : Math.Min(1000, limit * 3);
        bool hasDaily = await HasColumnAsync(db, "face_attendance_daily_marks", "first_seen_at").ConfigureAwait(false);
        string dailyFields = hasDaily ? "d.first_seen_at,d.last_seen_at,d.scan_count" :
            "NULL AS first_seen_at,NULL AS last_seen_at,NULL AS scan_count";
        string dailyJoin = hasDaily ? """
            LEFT JOIN face_attendance_daily_marks d ON d.student_id=r.student_id AND d.attendance_date=r.attendance_date
            """ : "";
        var scans = await ReadAsync(db, $"""
            SELECT r.student_id AS `Person ID`, r.student_name AS `Recorded Name`, r.attendance_date AS Date,
                   r.attendance_time AS `Scan Time`, r.device_id AS `Device ID`, r.device_name AS Device,
                   r.confidence_score AS Confidence, r.sync_status AS `Sync Status`, r.remarks AS Remarks,
                   r.location_text AS Location, r.latitude AS Latitude, r.longitude AS Longitude,
                   r.gps_accuracy_meters AS `GPS Accuracy`, r.event_key AS `Event Key`, {dailyFields}
            FROM face_attendance_records r {dailyJoin}
            WHERE (@from IS NULL OR r.attendance_date>=@from)
              AND (@to IS NULL OR r.attendance_date<=@to)
              AND (@timeFrom IS NULL OR TIME(r.attendance_time)>=CAST(@timeFrom AS TIME))
              AND (@timeTo IS NULL OR TIME(r.attendance_time)<=CAST(@timeTo AS TIME))
              AND (@person='' OR r.student_id=@person)
              AND (@device='' OR r.device_id=@device)
            ORDER BY r.attendance_time DESC,r.id DESC LIMIT @limit
            """, ("from", (object?)filter.From ?? DBNull.Value), ("to", (object?)filter.To ?? DBNull.Value),
            ("timeFrom", (object?)filter.TimeFrom?.ToString("c", CultureInfo.InvariantCulture) ?? DBNull.Value),
            ("timeTo", (object?)filter.TimeTo?.ToString("c", CultureInfo.InvariantCulture) ?? DBNull.Value),
            ("person", filter.PersonId), ("device", filter.DeviceId), ("limit", fetchLimit))
            .ConfigureAwait(false);
        scans.Columns.Add("Person Name").SetOrdinal(1);
        scans.Columns.Add("Person Type").SetOrdinal(2);
        scans.Columns.Add("Group").SetOrdinal(3);
        var ids = scans.Rows.Cast<DataRow>().Select(row => Text(row, "Person ID").Trim())
            .Where(id => id.Length > 0).Distinct(StringComparer.Ordinal).ToArray();
        var people = await LookupPeopleAsync(db, ids).ConfigureAwait(false);
        var results = scans.Clone();
        foreach (DataRow row in scans.Rows)
        {
            string id = Text(row, "Person ID").Trim();
            if (!people.TryGetValue(id, out var person)) person = new Person(Text(row, "Recorded Name"), "Unmatched", "");
            if (filter.PersonType.Length > 0 && person.Type != filter.PersonType) continue;
            if (filter.Group.Length > 0 && person.Group.IndexOf(filter.Group, StringComparison.OrdinalIgnoreCase) < 0) continue;
            row["Person Name"] = person.Name.Length > 0 ? person.Name : id;
            row["Person Type"] = person.Type;
            row["Group"] = person.Group;
            results.ImportRow(row);
            if (results.Rows.Count == limit) break;
        }
        return results;
    });

    private static async Task<Dictionary<string, Person>> LookupPeopleAsync(MySqlConnection db, string[] ids)
    {
        var people = new Dictionary<string, Person>(StringComparer.Ordinal);
        if (ids.Length > 0)
        {
            async Task<DataTable> Lookup(string table, string key, string fields)
            {
                if (!await HasColumnAsync(db, table, key).ConfigureAwait(false)) return new DataTable();
                var values = ids.Select((id, index) => (Name: $"person{index}", Value: (object)id)).ToArray();
                return await ReadAsync(db, $"SELECT {fields} FROM {table} WHERE {key} IN ({string.Join(",", values.Select(value => "@" + value.Name))})",
                    values).ConfigureAwait(false);
            }
            var students = await Lookup("studfulldetails", "Stud_ID", "Stud_ID,Stud_Name,Course,Section").ConfigureAwait(false);
            foreach (DataRow row in students.Rows)
                people[Text(row, "Stud_ID").Trim()] = new Person(Text(row, "Stud_Name"), "Student",
                    Join(" ", Text(row, "Course"), Text(row, "Section")));
            var faculty = await Lookup("faculty", "Facultyid", "Facultyid,Faculty_Name,Last_Name,Designation,department").ConfigureAwait(false);
            foreach (DataRow row in faculty.Rows)
            {
                string id = Text(row, "Facultyid").Trim();
                if (people.ContainsKey(id)) continue;
                string role = Text(row, "Designation"), department = Text(row, "department");
                string group = Join(" / ", department, role);
                string type = StaffMarkers.Any(marker => group.IndexOf(marker, StringComparison.OrdinalIgnoreCase) >= 0) ? "Staff" : "Teacher";
                people[id] = new Person(Join(" ", Text(row, "Faculty_Name"), Text(row, "Last_Name")), type, group);
            }
        }
        return people;
    }

    private static string Join(string separator, params string[] values) =>
        string.Join(separator, values.Select(value => value.Trim()).Where(value => value.Length > 0));

    internal static Task<DataTable> LoadDevicesAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "face_attendance_devices", "last_seen_at").ConfigureAwait(false))
            return new DataTable();
        bool hasScans = await HasColumnAsync(db, "face_attendance_records", "sync_status").ConfigureAwait(false);
        bool hasPayload = hasScans && await HasColumnAsync(db, "face_attendance_records", "payload_json").ConfigureAwait(false);
        bool hasIp = await HasColumnAsync(db, "face_attendance_devices", "last_sync_ip").ConfigureAwait(false);
        string counts = hasScans ? """
            LEFT JOIN (
                SELECT device_id, COUNT(*) AS total_logs,
                       SUM(attendance_date = CURDATE()) AS today_scans,
                       SUM(sync_status = 'pending') AS pending_logs,
                       SUM(sync_status NOT IN ('synced','pending')) AS failed_logs
                FROM face_attendance_records GROUP BY device_id
            ) c ON c.device_id = d.device_id
            """ : """
            LEFT JOIN (SELECT NULL AS device_id, 0 AS total_logs, 0 AS today_scans,
                0 AS pending_logs, 0 AS failed_logs) c ON 1=0
            """;
        string payload = hasPayload ? """
            LEFT JOIN face_attendance_records r ON r.id = (
                SELECT recent.id FROM face_attendance_records recent WHERE recent.device_id = d.device_id
                ORDER BY recent.attendance_time DESC, recent.id DESC LIMIT 1
            )
            """ : "";
        string Field(string name) => hasPayload
            ? $"NULLIF(JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(r.payload_json),r.payload_json,'{{}}'),'$.{name}')), 'null')"
            : "NULL";
        var devices = await ReadAsync(db, $"""
            SELECT d.device_id, d.device_name, d.last_seen_at,
                   {(hasIp ? "d.last_sync_ip" : "NULL")} AS `Last sync IP`,
                   CONCAT_WS(' ', {Field("device_manufacturer")}, {Field("device_model")}) AS Model,
                   {Field("android_version")} AS Android, {Field("app_version")} AS App,
                   COALESCE(c.today_scans,0) AS `Today scans`, COALESCE(c.total_logs,0) AS `Total logs`,
                   COALESCE(c.pending_logs,0) AS Pending, COALESCE(c.failed_logs,0) AS Failed
            FROM face_attendance_devices d {counts} {payload}
            ORDER BY d.last_seen_at DESC, d.device_name
            """).ConfigureAwait(false);
        devices.Columns.Add("Health").SetOrdinal(2);
        devices.Columns.Add("Hours since seen", typeof(double));
        string DeviceName(DataRow row) => Text(row, "device_name") is { Length: > 0 } name ? name : Text(row, "device_id");
        var names = devices.Rows.Cast<DataRow>().ToLookup(DeviceName, StringComparer.Ordinal);
        var now = DateTime.Now;
        foreach (DataRow device in devices.Rows)
        {
            double? hours = device["last_seen_at"] is DateTime seen ? Math.Round((now - seen).TotalHours, 1) : null;
            device["Hours since seen"] = (object?)hours ?? DBNull.Value;
            device["Health"] = names[DeviceName(device)].Count() > 1 ? "Duplicate Device Name" :
                Amount(device, "Failed") > 0 ? "Failed Logs" : hours is null or > 24 ? "Stale" : "Healthy";
        }
        return devices;
    });

    internal static DataTable Exceptions(DataTable scans, DataTable register, DataTable devices, DateTime now)
    {
        var issues = new DataTable();
        foreach (string name in new[] { "Severity", "Issue", "Date", "ID", "Name", "Type", "Details", "Suggested Action" })
            issues.Columns.Add(name);
        var scansByDay = scans.Rows.Cast<DataRow>().Where(row => row["Date"] is DateTime)
            .ToLookup(row => (((DateTime)row["Date"]).Date, Text(row, "Person ID")));
        foreach (DataRow row in register.Rows)
        {
            var date = (DateTime)row["Date"];
            string id = Text(row, "Person ID"), type = Text(row, "Person Type");
            var punches = scansByDay[(date, id)];
            var times = PunchTimes(punches);
            string outTime = row["Out time"] is DateTime last ? last.ToString("HH:mm:ss") : "Pending";
            string details = $"{row["Scan count"]} scan(s), In {row["In time"]:HH:mm:ss}, Out {outTime}, {row["Duration"]}";
            void Add(string severity, string issue, string action) => issues.Rows.Add(severity, issue,
                date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), id, Text(row, "Person Name"), type, details, action);

            if (type == "Unmatched") Add("High", "Unmatched ID", "Create/fix ERP master data before posting attendance.");
            if (row.IsNull("Out time")) Add("High", "Missing Out Time", "Ask user to check out or approve single-scan attendance.");
            if (punches.Any(IsLowConfidence))
                Add("Medium", "Low Confidence", "Review face match before payroll/student attendance posting.");
            if (times.Zip(times.Skip(1), (first, next) => next - first).Any(gap => gap < TimeSpan.FromSeconds(150)))
                Add("Medium", "Rapid Repeat Scan", "Multiple scans within 2 minutes. Keep first as in-time and latest for audit.");
            if (punches.Any(punch => punch.IsNull("Latitude") || punch.IsNull("Longitude")))
                Add("Low", "Missing GPS", "Check device permissions/location settings.");
            if (Text(row, "Decision") == "Late")
                Add("Medium", "Late Arrival", "ERP can mark late minutes for HR/payroll review.");
            if (Text(row, "Decision") == "Early Exit")
                Add("Medium", "Early Exit", "Review early exit before payroll lock.");
        }
        foreach (DataRow device in devices.Rows)
        {
            if (device["last_seen_at"] is DateTime seen && now - seen <= TimeSpan.FromDays(1)) continue;
            string lastSeen = device["last_seen_at"] is DateTime time ? time.ToString("yyyy-MM-dd HH:mm:ss") : "-";
            issues.Rows.Add("Medium", "Stale Device", "-", Text(device, "device_id"),
                Text(device, "device_name"), "Device", $"Last seen {lastSeen}", "Open Android app and sync attendance logs.");
        }
        return issues;
    }

    private static DateTime[] PunchTimes(IEnumerable<DataRow> rows) =>
        rows.SelectMany(row => new[] { row["Scan Time"], row["first_seen_at"], row["last_seen_at"] })
            .OfType<DateTime>().Distinct().OrderBy(time => time).ToArray();

    internal static bool IsLowConfidence(DataRow row) => Amount(row, "Confidence") < 0.6m;

    internal static Task<int> FaceRegistryCountAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "face_attendance_users", "student_id").ConfigureAwait(false)) return 0;
        using var query = Command(db, "SELECT LEAST(COUNT(*),500) FROM face_attendance_users");
        return Convert.ToInt32(await query.ExecuteScalarAsync().ConfigureAwait(false));
    });

    internal static Task<DataTable> LoadFaceRegistryAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "face_attendance_users", "student_id").ConfigureAwait(false)) return new DataTable();
        var registry = await ReadAsync(db, """
            SELECT student_id AS ID, student_name AS Name, embedding_length AS `Embedding Length`,
                   source_device_id AS `Device ID`, source_device_name AS Device, last_synced_at AS `Last Synced`
            FROM face_attendance_users ORDER BY student_name ASC, student_id ASC LIMIT 100
            """).ConfigureAwait(false);
        registry.Columns.Add("Type").SetOrdinal(2);
        registry.Columns.Add("Group").SetOrdinal(3);
        var ids = registry.Rows.Cast<DataRow>().Select(row => Text(row, "ID").Trim()).Where(id => id.Length > 0).ToArray();
        var people = await LookupPeopleAsync(db, ids).ConfigureAwait(false);
        foreach (DataRow row in registry.Rows)
        {
            string id = Text(row, "ID").Trim();
            if (people.TryGetValue(id, out var person))
            {
                if (person.Name.Length > 0) row["Name"] = person.Name;
                row["Type"] = person.Type;
                row["Group"] = person.Group;
            }
            else row["Type"] = "Unmatched";
        }
        return registry;
    });

    internal static Task<DataTable> LoadFaceDuplicatesAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "face_attendance_users", "face_hash").ConfigureAwait(false)) return new DataTable();
        var rows = await ReadAsync(db, """
            SELECT u.face_hash AS `Face Hash`, d.duplicate_count AS `Shared IDs`, u.student_id AS ID,
                   u.student_name AS Name, u.source_device_id AS `Device ID`, u.source_device_name AS Device,
                   u.last_synced_at AS `Last Synced`
            FROM face_attendance_users u JOIN (
                SELECT face_hash,COUNT(*) AS duplicate_count FROM face_attendance_users
                WHERE face_hash <> '' GROUP BY face_hash HAVING COUNT(*) > 1
            ) d ON d.face_hash=u.face_hash
            ORDER BY d.duplicate_count DESC,u.face_hash,u.last_synced_at DESC
            """).ConfigureAwait(false);
        rows.Columns.Add("Type").SetOrdinal(4);
        rows.Columns.Add("Group").SetOrdinal(5);
        var ids = rows.Rows.Cast<DataRow>().Select(row => Text(row, "ID").Trim()).Where(id => id.Length > 0).Distinct().ToArray();
        var people = await LookupPeopleAsync(db, ids).ConfigureAwait(false);
        foreach (DataRow row in rows.Rows)
        {
            if (people.TryGetValue(Text(row, "ID").Trim(), out var person))
            {
                if (person.Name.Length > 0) row["Name"] = person.Name;
                row["Type"] = person.Type;
                row["Group"] = person.Group;
            }
            else row["Type"] = "Unmatched";
        }
        return rows;
    });

    internal static Task<int> RemoveFaceAsync(string id) => RunAsync(async db =>
    {
        using (var schema = Command(db, AuditTableSql)) await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        using var audit = Command(db, """
            INSERT INTO face_attendance_audit_log (action,entity_type,entity_id,changed_by,before_json,details_json)
            SELECT 'face_registry_removed','face_registry',student_id,'Desktop',
                JSON_OBJECT('student_id',student_id,'student_name',student_name,'embedding_length',embedding_length,
                    'face_hash',face_hash,'source_device_id',source_device_id,'source_device_name',source_device_name,
                    'last_synced_at',last_synced_at), JSON_OBJECT('attendance_history_retained',true,
                    'face_template_removed_from_server',true)
            FROM face_attendance_users WHERE student_id=@id FOR UPDATE
            """, ("id", id));
        audit.Transaction = tx;
        if (await audit.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
            throw new InvalidOperationException("Registered face not found. Refresh the registry.");
        using var delete = Command(db, "DELETE FROM face_attendance_users WHERE student_id=@id", ("id", id));
        delete.Transaction = tx;
        await delete.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return 1;
    });

    internal static Task<(DateTime? UserSync, DateTime? DeviceActivity)> FaceSyncTimesAsync() => RunAsync(async db =>
    {
        async Task<DateTime?> Latest(string table, string column)
        {
            if (!await HasColumnAsync(db, table, column).ConfigureAwait(false)) return null;
            using var query = Command(db, $"SELECT MAX(`{column}`) FROM `{table}`");
            return await query.ExecuteScalarAsync().ConfigureAwait(false) is DateTime value ? value : null;
        }
        return (await Latest("face_attendance_users", "last_synced_at").ConfigureAwait(false),
            await Latest("face_attendance_records", "attendance_time").ConfigureAwait(false));
    });

    internal static async Task<DataTable> LoadConflictsAsync(DateTime? from, DateTime? to)
    {
        var scans = await LoadAsync(new Filter(from, to, null, null, "", "", "", "", 500)).ConfigureAwait(false);
        var conflicts = new DataTable();
        foreach (string field in new[] { "Severity", "Type", "Message", "Date", "ID", "Name", "Device / Time", "Event Key" }) conflicts.Columns.Add(field);
        if (scans.Columns.Contains("Date"))
        {
            foreach (var group in scans.Rows.Cast<DataRow>().Where(row => row["Date"] is DateTime)
                         .GroupBy(row => (((DateTime)row["Date"]).Date, Text(row, "Person ID"))))
            {
                var rows = group.OrderBy(row => row["Scan Time"]).ToArray();
                void Add(string severity, string type, string message, DataRow row) => conflicts.Rows.Add(severity, type, message,
                    group.Key.Item1.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), group.Key.Item2,
                    Text(row, "Person Name"), Text(row, "Device") is { Length: > 0 } device ? device : Text(row, "Device ID"), Text(row, "Event Key"));
                if (Text(rows[0], "Person Type") == "Unmatched") Add("High", "Student/Faculty ID Mismatch", "ERP cannot resolve this scanned ID.", rows[0]);
                if (rows.Length == 1) Add("High", "Missing Out-Time", "Only one scan found for the day.", rows[0]);
                if (rows.Length > 2) Add("Medium", "Duplicate In/Out", $"{rows.Length} scans found. Review first/last pairing.", rows[0]);
                foreach (var row in rows.Where(row => !row.IsNull("Confidence") && IsLowConfidence(row)))
                    Add("Medium", "Low Confidence Scan", "Face confidence below 60%.", row);
            }
        }
        var others = await RunAsync(async db =>
        {
            var result = conflicts.Clone();
            if (await HasColumnAsync(db, "face_attendance_corrections", "corrected_status").ConfigureAwait(false))
            {
                var corrections = await ReadAsync(db, """
                    SELECT c.attendance_date,c.student_id,c.event_key,c.reason FROM face_attendance_corrections c
                    JOIN face_attendance_records r ON r.event_key=c.event_key
                    WHERE LOWER(c.corrected_status) IN ('absent','on leave','leave') ORDER BY c.changed_at DESC LIMIT 200
                    """).ConfigureAwait(false);
                foreach (DataRow row in corrections.Rows) result.Rows.Add("High", "Face Scan Exists But Marked Absent",
                    Text(row, "reason") is { Length: > 0 } reason ? reason : "Correction conflicts with raw scan.",
                    row["attendance_date"] is DateTime date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                    Text(row, "student_id"), "", "", Text(row, "event_key"));
            }
            if (await HasColumnAsync(db, "biofacultyattendance", "OnTime").ConfigureAwait(false))
            {
                var biometric = await ReadAsync(db, """
                    SELECT b.FacultyID,b.OnDate,MIN(b.OnTime) AS first_punch FROM biofacultyattendance b
                    LEFT JOIN face_attendance_records r ON r.student_id=b.FacultyID AND r.attendance_date=b.OnDate
                    WHERE r.event_key IS NULL GROUP BY b.FacultyID,b.OnDate ORDER BY b.OnDate DESC LIMIT 200
                    """).ConfigureAwait(false);
                foreach (DataRow row in biometric.Rows) result.Rows.Add("Medium", "Biometric Present But No Face Scan",
                    "Faculty biometric punch exists without Android face scan.",
                    row["OnDate"] is DateTime date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                    Text(row, "FacultyID"), "", Text(row, "first_punch"), "");
            }
            return result;
        }).ConfigureAwait(false);
        foreach (DataRow row in others.Rows) conflicts.ImportRow(row);
        while (conflicts.Rows.Count > 500) conflicts.Rows.RemoveAt(conflicts.Rows.Count - 1);
        return conflicts;
    }

    internal static Task<int> SaveWorkflowAsync(DateTime day, string person, string type, string stage, string notes) => RunAsync(async db =>
    {
        using (var schema = Command(db, """
            CREATE TABLE IF NOT EXISTS face_attendance_workflow (
                id BIGINT AUTO_INCREMENT PRIMARY KEY, workflow_key VARCHAR(140) NOT NULL,
                attendance_date DATE NOT NULL, student_id VARCHAR(45) NOT NULL DEFAULT '',
                person_type VARCHAR(30) NOT NULL DEFAULT '', stage VARCHAR(30) NOT NULL DEFAULT 'raw_logs',
                notes VARCHAR(500) NOT NULL DEFAULT '', changed_by VARCHAR(80) NOT NULL DEFAULT '',
                reviewed_at DATETIME NULL, approved_at DATETIME NULL, payroll_locked_at DATETIME NULL, posted_at DATETIME NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_face_workflow_key (workflow_key)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """)) await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        using (var schema = Command(db, AuditTableSql)) await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        string key = $"{day:yyyy-MM-dd}|{(type.Length == 0 ? "all" : type)}|{(person.Length == 0 ? "ALL" : person)}";
        using var tx = db.BeginTransaction();
        using var audit = Command(db, """
            INSERT INTO face_attendance_audit_log (action,entity_type,entity_id,changed_by,before_json,after_json)
            SELECT 'workflow_stage_changed','attendance_workflow',@key,'Desktop',
                COALESCE((SELECT JSON_OBJECT('stage',stage,'notes',notes) FROM face_attendance_workflow WHERE workflow_key=@key),'{}'),
                JSON_OBJECT('stage',@stage,'notes',@notes)
            """, ("key", key), ("stage", stage), ("notes", notes));
        audit.Transaction = tx;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var save = Command(db, """
            INSERT INTO face_attendance_workflow (workflow_key,attendance_date,student_id,person_type,stage,notes,changed_by,
                reviewed_at,approved_at,payroll_locked_at,posted_at)
            VALUES (@key,@day,@person,@type,@stage,@notes,'Desktop',
                IF(@stage IN ('reviewed','approved','payroll_locked','posted'),NOW(),NULL),
                IF(@stage IN ('approved','payroll_locked','posted'),NOW(),NULL),
                IF(@stage IN ('payroll_locked','posted'),NOW(),NULL),IF(@stage='posted',NOW(),NULL))
            ON DUPLICATE KEY UPDATE stage=VALUES(stage),notes=VALUES(notes),changed_by=VALUES(changed_by),
                reviewed_at=COALESCE(reviewed_at,VALUES(reviewed_at)),approved_at=COALESCE(approved_at,VALUES(approved_at)),
                payroll_locked_at=COALESCE(payroll_locked_at,VALUES(payroll_locked_at)),posted_at=COALESCE(posted_at,VALUES(posted_at))
            """, ("key", key), ("day", day), ("person", person), ("type", type), ("stage", stage), ("notes", notes));
        save.Transaction = tx;
        await save.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return 1;
    });

    internal static Task<DataTable> LoadPostingHistoryAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "face_attendance_posting_batches", "id").ConfigureAwait(false))
            return new DataTable();
        return await ReadAsync(db, """
            SELECT id AS `Batch ID`, batch_type AS `Batch Type`, status AS Status,
                   date_from AS `From`, date_to AS `To`, row_count AS `Rows`, ready_count AS Ready,
                   review_count AS Review, total_payable_hours AS `Payable Hours`, total_amount AS Amount,
                   created_by AS `Created By`, created_at AS Created, approved_at AS Approved,
                   locked_at AS Locked, posted_at AS Posted
            FROM face_attendance_posting_batches ORDER BY id DESC LIMIT 20
            """).ConfigureAwait(false);
    });

    internal static Task<DataTable> LoadAuditAsync() => RunAsync(async db =>
    {
        if (!await HasColumnAsync(db, "face_attendance_audit_log", "id").ConfigureAwait(false))
            return new DataTable();
        return await ReadAsync(db, """
            SELECT action AS Action, entity_type AS `Entity Type`, entity_id AS `Entity ID`,
                   changed_by AS `Changed By`, changed_at AS `Changed At`,
                   COALESCE(NULLIF(details_json,''), NULLIF(after_json,''), '-') AS Details
            FROM face_attendance_audit_log
            ORDER BY changed_at DESC,id DESC LIMIT 100
            """).ConfigureAwait(false);
    });

    internal static Task<int> SaveCorrectionAsync(string key, DateTime scanTime, string inTime, string outTime,
        string status, int? late, string reason) =>
        RunAsync(async db =>
        {
            foreach (string sql in new[] { AuditTableSql, """
                CREATE TABLE IF NOT EXISTS face_attendance_corrections (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY, event_key VARCHAR(128) NOT NULL,
                    student_id VARCHAR(45) NOT NULL DEFAULT '', attendance_date DATE NULL, original_json LONGTEXT,
                    corrected_in_time VARCHAR(30) NOT NULL DEFAULT '', corrected_out_time VARCHAR(30) NOT NULL DEFAULT '',
                    corrected_status VARCHAR(40) NOT NULL DEFAULT '', corrected_late_minutes INT NULL,
                    reason VARCHAR(500) NOT NULL, changed_by VARCHAR(80) NOT NULL DEFAULT '',
                    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    KEY idx_face_correction_event (event_key), KEY idx_face_correction_date (attendance_date,student_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """ })
            {
                using var schema = Command(db, sql);
                await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            using var tx = db.BeginTransaction();
            using var insert = Command(db, """
                INSERT INTO face_attendance_corrections (event_key,student_id,attendance_date,original_json,corrected_in_time,
                    corrected_out_time,corrected_status,corrected_late_minutes,reason,changed_by)
                SELECT event_key,COALESCE(student_id,''),attendance_date,
                    JSON_OBJECT('id',id,'event_key',event_key,'student_id',student_id,'student_name',student_name,
                        'attendance_time',attendance_time,'attendance_date',attendance_date,'device_id',device_id,
                        'device_name',device_name,'confidence_score',confidence_score,'remarks',remarks,'sync_status',sync_status),
                    @inTime,@outTime,@status,@late,@reason,'Desktop'
                FROM face_attendance_records WHERE event_key=@key AND attendance_time=@scanTime LIMIT 1
                """, ("key", key), ("scanTime", scanTime), ("inTime", inTime), ("outTime", outTime), ("status", status),
                ("late", (object?)late ?? DBNull.Value), ("reason", reason));
            insert.Transaction = tx;
            if (await insert.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("The attendance scan changed or was removed. Reload and select it again.");
            using var audit = Command(db, """
                INSERT INTO face_attendance_audit_log (action,entity_type,entity_id,changed_by,before_json,after_json,details_json)
                SELECT 'attendance_corrected','attendance_event',event_key,changed_by,original_json,
                    JSON_OBJECT('corrected_in_time',corrected_in_time,'corrected_out_time',corrected_out_time,
                        'corrected_status',corrected_status,'corrected_late_minutes',corrected_late_minutes,'reason',reason),
                    JSON_OBJECT('correction_id',id)
                FROM face_attendance_corrections WHERE id=@id
                """, ("id", insert.LastInsertedId));
            audit.Transaction = tx;
            await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
            tx.Commit();
            return 1;
        });

    internal static Task<int> AdvancePostingBatchAsync(long id, string previous, string next) => RunAsync(async db =>
    {
        using (var schema = Command(db, AuditTableSql))
            await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        string notes = $"Marked {next} from Face Attendance Posting Center.";
        using (var audit = Command(db, """
            INSERT INTO face_attendance_audit_log (action,entity_type,entity_id,changed_by,before_json,after_json)
            SELECT 'posting_batch_status_changed','posting_batch',id,'Desktop',
                JSON_OBJECT('id',id,'status',status,'notes',notes), JSON_OBJECT('status',@next,'notes',@notes)
            FROM face_attendance_posting_batches WHERE id=@id AND status=@previous FOR UPDATE
            """, ("id", id), ("previous", previous), ("next", next), ("notes", notes)))
        {
            audit.Transaction = tx;
            if (await audit.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("The posting batch changed. Refresh history and try again.");
        }
        using var update = Command(db, """
            UPDATE face_attendance_posting_batches SET status=@next, notes=@notes, approved_by='Desktop',
                approved_at=COALESCE(approved_at,NOW()),
                locked_at=IF(@next IN ('locked','posted'),COALESCE(locked_at,NOW()),locked_at),
                posted_at=IF(@next='posted',COALESCE(posted_at,NOW()),posted_at)
            WHERE id=@id AND status=@previous
            """, ("id", id), ("previous", previous), ("next", next), ("notes", notes));
        update.Transaction = tx;
        if (await update.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
            throw new InvalidOperationException("The posting batch changed. Refresh history and try again.");
        tx.Commit();
        return 1;
    });

    private const string AuditTableSql = """
        CREATE TABLE IF NOT EXISTS face_attendance_audit_log (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, action VARCHAR(80) NOT NULL, entity_type VARCHAR(60) NOT NULL,
            entity_id VARCHAR(160) NOT NULL DEFAULT '', changed_by VARCHAR(80) NOT NULL DEFAULT '',
            before_json LONGTEXT, after_json LONGTEXT, details_json LONGTEXT,
            changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_face_audit_entity (entity_type, entity_id), KEY idx_face_audit_action_time (action, changed_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """;

    internal sealed record PayrollRule(string Name, string Type, string Group, int Start, int End, int Grace,
        decimal FullDay, decimal HalfDay, decimal Rate, bool Overtime, decimal Deduction, string Policy);

    internal static Task<int> SavePayrollRuleAsync(PayrollRule rule) => RunAsync(async db =>
    {
        async Task ExecuteAsync(MySqlTransaction? transaction, string sql, params (string, object)[] parameters)
        {
            using var command = Command(db, sql, parameters);
            command.Transaction = transaction;
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        await ExecuteAsync(null, """
            CREATE TABLE IF NOT EXISTS face_attendance_payroll_rules (
                id BIGINT AUTO_INCREMENT PRIMARY KEY, rule_name VARCHAR(80) NOT NULL DEFAULT 'Default',
                person_type VARCHAR(30) NOT NULL DEFAULT '', group_label VARCHAR(120) NOT NULL DEFAULT '',
                shift_start VARCHAR(8) NOT NULL DEFAULT '09:00', shift_end VARCHAR(8) NOT NULL DEFAULT '16:30',
                grace_minutes INT NOT NULL DEFAULT 10, full_day_hours DECIMAL(6,2) NOT NULL DEFAULT 7,
                half_day_hours DECIMAL(6,2) NOT NULL DEFAULT 3.5, hourly_rate DECIMAL(10,2) NOT NULL DEFAULT 0,
                overtime_enabled TINYINT(1) NOT NULL DEFAULT 1, late_deduction_per_minute DECIMAL(10,2) NOT NULL DEFAULT 0,
                missing_out_policy VARCHAR(40) NOT NULL DEFAULT 'review', is_active TINYINT(1) NOT NULL DEFAULT 1,
                created_by VARCHAR(80) NOT NULL DEFAULT '', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                KEY idx_face_rules_active (is_active, person_type, group_label)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """).ConfigureAwait(false);
        await ExecuteAsync(null, AuditTableSql).ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        string Clock(int minutes) => TimeSpan.FromMinutes(minutes).ToString(@"hh\:mm", CultureInfo.InvariantCulture);
        var values = new (string, object)[] { ("name", rule.Name), ("type", rule.Type), ("group", rule.Group),
            ("start", Clock(rule.Start)), ("end", Clock(rule.End)), ("grace", rule.Grace), ("full", rule.FullDay),
            ("half", rule.HalfDay), ("rate", rule.Rate), ("ot", rule.Overtime ? 1 : 0), ("deduction", rule.Deduction),
            ("policy", rule.Policy) };
        await ExecuteAsync(tx, """
            INSERT INTO face_attendance_payroll_rules (rule_name,person_type,group_label,shift_start,shift_end,grace_minutes,
                full_day_hours,half_day_hours,hourly_rate,overtime_enabled,late_deduction_per_minute,missing_out_policy,
                is_active,created_by)
            VALUES (@name,@type,@group,@start,@end,@grace,@full,@half,@rate,@ot,@deduction,@policy,1,'Desktop')
            """, values).ConfigureAwait(false);
        await ExecuteAsync(tx, """
            INSERT INTO face_attendance_audit_log (action,entity_type,entity_id,changed_by,after_json)
            VALUES ('payroll_rule_saved','payroll_rule',LAST_INSERT_ID(),'Desktop',
                JSON_OBJECT('rule_name',@name,'person_type',@type,'group_label',@group,'shift_start',@start,'shift_end',@end,
                    'grace_minutes',@grace,'full_day_hours',@full,'half_day_hours',@half,'hourly_rate',@rate,
                    'overtime_enabled',@ot,'late_deduction_per_minute',@deduction,'missing_out_policy',@policy,'is_active',1))
            """, values).ConfigureAwait(false);
        tx.Commit();
        return 1;
    });

    internal static Task<(DataTable Workflow, DataTable Rules)> LoadPayrollReviewAsync(DateTime? from) => RunAsync(async db =>
    {
        var workflow = await HasColumnAsync(db, "face_attendance_workflow", "stage").ConfigureAwait(false)
            ? await ReadAsync(db, """
                SELECT attendance_date, student_id, person_type, stage, notes, changed_by, updated_at FROM face_attendance_workflow
                WHERE @date IS NULL OR attendance_date = @date
                ORDER BY updated_at DESC, id DESC LIMIT 100
                """, ("date", (object?)from ?? DBNull.Value)).ConfigureAwait(false) : new DataTable();
        var rules = await HasColumnAsync(db, "face_attendance_payroll_rules", "missing_out_policy").ConfigureAwait(false)
            ? await ReadAsync(db, """
                SELECT rule_name, person_type, group_label, shift_start, shift_end, grace_minutes,
                       full_day_hours, half_day_hours, hourly_rate, overtime_enabled, late_deduction_per_minute,
                       missing_out_policy, is_active
                FROM face_attendance_payroll_rules
                ORDER BY is_active DESC, person_type, group_label, id DESC
                """).ConfigureAwait(false) : new DataTable();
        return (workflow, rules);
    });

    internal static DataTable PayrollRegister(DataTable register, DataTable issues,
        DataTable workflow, DataTable rules, ShiftRules fallback, decimal defaultFullDay, decimal defaultRate,
        decimal defaultDeduction, string defaultMissingOutPolicy)
    {
        var result = new DataTable();
        result.Columns.Add("Date", typeof(DateTime));
        foreach (string column in new[] { "ID", "Name", "Type", "Group" }) result.Columns.Add(column);
        result.Columns.Add("In Time", typeof(DateTime));
        result.Columns.Add("Out Time", typeof(DateTime));
        foreach (string column in new[] { "Worked Hours", "Payable Hours", "Overtime Hours", "Shortfall Hours" })
            result.Columns.Add(column, typeof(decimal));
        result.Columns.Add("Late Minutes", typeof(int));
        result.Columns.Add("Early Exit Minutes", typeof(int));
        result.Columns.Add("Amount Preview", typeof(decimal));
        result.Columns.Add("Status");
        result.Columns.Add("Approval Stage");
        var blocked = issues.Rows.Cast<DataRow>().Where(row => Text(row, "Issue") is "Low Confidence" or "Rapid Repeat Scan")
            .Select(row => (Text(row, "Date"), Text(row, "ID"))).ToHashSet();
        var stagesByDate = workflow.Rows.Cast<DataRow>().Where(row => row["attendance_date"] is DateTime)
            .ToLookup(row => ((DateTime)row["attendance_date"]).Date);
        var activeRules = rules.Rows.Cast<DataRow>().Where(rule => Convert.ToBoolean(rule["is_active"], CultureInfo.InvariantCulture)).ToArray();
        foreach (DataRow row in register.Rows)
        {
            string type = Text(row, "Person Type").ToLowerInvariant();
            if (type is not ("teacher" or "staff")) continue;
            string id = Text(row, "Person ID");
            var date = (DateTime)row["Date"];
            var stages = stagesByDate[date];
            var stage = stages.FirstOrDefault(item => Text(item, "student_id") == id) ??
                stages.FirstOrDefault(item => Text(item, "student_id").Length == 0 &&
                    (Text(item, "person_type") is "" || Text(item, "person_type") == type));
            var rule = activeRules.FirstOrDefault(item =>
                (Text(item, "person_type") is "" || Text(item, "person_type") == type) &&
                Text(row, "Group").IndexOf(Text(item, "group_label"), StringComparison.OrdinalIgnoreCase) >= 0);
            string missingPolicy = rule == null ? defaultMissingOutPolicy : Text(rule, "missing_out_policy");
            bool missingOutReview = row.IsNull("Out time") && missingPolicy is "" or "review";
            string approval = stage == null ? "raw_logs" : Text(stage, "stage");
            bool ready = approval is ("approved" or "payroll_locked" or "posted") &&
                !missingOutReview && !blocked.Contains((date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), id));
            decimal Value(string column, decimal defaultValue) =>
                rule == null || rule.IsNull(column) ? defaultValue : Amount(rule, column);
            int Clock(string column, int defaultValue) =>
                rule != null && TimeSpan.TryParse(Text(rule, column), CultureInfo.InvariantCulture, out var time)
                    ? (int)time.TotalMinutes : defaultValue;
            decimal worked = Amount(row, "Duration Minutes") / 60m;
            decimal fullDay = Value("full_day_hours", defaultFullDay);
            decimal payable = Math.Min(fullDay, worked);
            decimal overtime = Value("overtime_enabled", 1) != 0 ? Math.Max(0, worked - fullDay) : 0;
            int late = Math.Max(0, (int)((DateTime)row["In time"]).TimeOfDay.TotalMinutes -
                Clock("shift_start", fallback.StartMinute) - (int)Value("grace_minutes", fallback.GraceMinutes));
            int early = row["Out time"] is DateTime last
                ? Math.Max(0, Clock("shift_end", fallback.EndMinute) - (int)last.TimeOfDay.TotalMinutes) : 0;
            decimal amount = Math.Max(0, (payable + overtime) * Value("hourly_rate", defaultRate) -
                late * Value("late_deduction_per_minute", defaultDeduction));
            result.Rows.Add(date, id, Text(row, "Person Name"), Text(row, "Person Type"), Text(row, "Group"),
                row["In time"], row["Out time"], worked, payable, overtime, Math.Max(0, fullDay - worked),
                late, early, amount, ready ? "Ready" : "Review", approval.Replace('_', ' '));
        }
        return result;
    }

    internal static DataTable DailyRegister(DataTable scans, ShiftRules rules)
    {
        var register = new DataTable();
        register.Columns.Add("Date", typeof(DateTime));
        foreach (string name in new[] { "Person ID", "Person Name", "Person Type", "Group" }) register.Columns.Add(name);
        register.Columns.Add("In time", typeof(DateTime));
        register.Columns.Add("Out time", typeof(DateTime));
        register.Columns.Add("Duration");
        register.Columns.Add("Duration Minutes", typeof(int));
        register.Columns.Add("Scan count", typeof(int));
        register.Columns.Add("Devices");
        register.Columns.Add("Decision");
        register.Columns.Add("Remark");

        var people = scans.Rows.Cast<DataRow>().Where(row => row["Date"] is DateTime)
            .GroupBy(row => (Date: ((DateTime)row["Date"]).Date, Id: Text(row, "Person ID")));
        var days = people.Select(day =>
        {
            var chronological = day.OrderBy(row => row["Scan Time"]).ToArray();
            var times = PunchTimes(chronological);
            int count = Math.Max(Math.Max(chronological.Length, times.Length), (int)Amount(chronological[0], "scan_count"));
            return (day.Key, First: chronological[0], Times: times, Count: count,
                Devices: string.Join(" | ", chronological.Select(row => Text(row, "Device") is { Length: > 0 } name ? name : Text(row, "Device ID"))
                    .Where(value => value.Length > 0).Distinct()));
        });
        foreach (var day in days.Where(day => day.Times.Length > 0).OrderByDescending(day => day.Key.Date)
                     .ThenByDescending(day => day.Times[0]))
        {
            bool complete = day.Times.Length > 1;
            var minutes = complete ? (int)Math.Round((day.Times[day.Times.Length - 1] - day.Times[0]).TotalMinutes,
                MidpointRounding.AwayFromZero) : 0;
            string decision = !complete ? "Out Pending" : minutes < rules.HalfDayHours * 60 ? "Short Day" :
                (int)day.Times[0].TimeOfDay.TotalMinutes > rules.StartMinute + rules.GraceMinutes ? "Late" :
                (int)day.Times[day.Times.Length - 1].TimeOfDay.TotalMinutes < rules.EndMinute ? "Early Exit" : "On Time";
            register.Rows.Add(day.Key.Date, day.Key.Id, Text(day.First, "Person Name"), Text(day.First, "Person Type"),
                Text(day.First, "Group"), day.Times[0], complete ? (object)day.Times[day.Times.Length - 1] : DBNull.Value,
                complete ? $"{minutes / 60}h {minutes % 60:00}m" : "", minutes, day.Count, day.Devices, decision,
                complete ? "" : "Single scan - Out time missing");
        }
        return register;
    }
}
