using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

// Coordinates with the faculty leave, payroll and attendance writers used by the web app.
internal static class FacultyAttendanceWrite
{
    internal sealed record FaceApplyResult(int Written, int Corrections);

    internal static async Task<FaceApplyResult> ApplyFaceAttendanceAsync(DateTime date, string expectedSnapshot,
        string[] facultyIds, string reason)
    {
        if (facultyIds.Distinct(StringComparer.Ordinal).Count() != facultyIds.Length)
            throw new InvalidOperationException("Duplicate faculty in attendance payload.");
        int written = 0, corrections = 0;
        await RunCheckedAsync(date, expectedSnapshot, async (db, transaction) =>
        {
            foreach (string facultyId in facultyIds)
            {
                var state = await ReadFaceApplyStateAsync(db, transaction, date, facultyId).ConfigureAwait(false);
                if (!state.HasSyncedFace || state.CurrentStatus == "Present") continue;
                if (state.NeedsCorrection)
                {
                    string status = state.StoredStatus ?? (state.ApprovedLeave.Length > 0 ? state.ApprovedLeave :
                        await UnmarkedCalendarStatusAsync(db, transaction, date, facultyId).ConfigureAwait(false));
                    var times = await CorrectionTimesAsync(db, transaction, date, facultyId).ConfigureAwait(false);
                    string original = await CorrectionSnapshotAsync(db, transaction, date, facultyId, status,
                        state.StoredStatus, times.First, times.Last, times.Remarks, times.Override).ConfigureAwait(false);
                    await QueueFaceCorrectionAsync(db, transaction, date, facultyId, original, state.PayrollFinalized, reason).ConfigureAwait(false);
                    corrections++;
                }
                else
                {
                    if (date.Date < FacultyAttendanceData.Today && string.IsNullOrWhiteSpace(reason))
                        throw new InvalidOperationException("A reason is required for backdated attendance.");
                    await InsertInitialFaceMarkAsync(db, transaction, date, facultyId,
                        string.IsNullOrWhiteSpace(reason) ? "Initial daily submission" : reason).ConfigureAwait(false);
                    written++;
                }
            }
        }).ConfigureAwait(false);
        return new FaceApplyResult(written, corrections);
    }

    internal sealed record FaceApplyState(bool HasSyncedFace, string? StoredStatus, string ApprovedLeave, bool PayrollFinalized)
    {
        internal string CurrentStatus => StoredStatus ?? (ApprovedLeave.Length > 0 ? ApprovedLeave : "Unmarked");
        internal bool NeedsCorrection => StoredStatus != null || ApprovedLeave.Length > 0 || PayrollFinalized;
    }

    private static async Task<string> UnmarkedCalendarStatusAsync(MySqlConnection db, MySqlTransaction transaction,
        DateTime date, string facultyId)
    {
        async Task<DataTable> Read(string sql, params (string Name, object Value)[] args)
        {
            using var command = LocalQuery.Command(db, sql, args);
            command.Transaction = transaction;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var result = new DataTable();
            result.Load(reader);
            return result;
        }
        var overrides = await Read("SELECT SettingsJSON FROM faculty_attendance_schedule_overrides WHERE FacultyID=@id AND OnDate=@day",
            ("id", facultyId), ("day", date.Date)).ConfigureAwait(false);
        if (overrides.Rows.Count > 0 && !overrides.Rows[0].IsNull("SettingsJSON"))
        {
            var settings = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(LocalQuery.Text(overrides.Rows[0], "SettingsJSON"));
            if (settings.TryGetValue("working_day", out var working) && working is bool value) return value ? "Unmarked" : "Holiday";
        }
        var people = await Read("SELECT department,Designation FROM faculty WHERE Facultyid=@id", ("id", facultyId)).ConfigureAwait(false);
        if (people.Rows.Count == 0) throw new InvalidOperationException("Faculty not found.");
        string department = LocalQuery.Text(people.Rows[0], "department"), designation = LocalQuery.Text(people.Rows[0], "Designation");
        var holidays = await Read("""
            SELECT HolidayType FROM faculty_holidays WHERE HolidayDate=@day AND AppliesTo IN ('All Faculty','All',@id,@department)
            """, ("day", date.Date), ("id", facultyId), ("department", department)).ConfigureAwait(false);
        if (holidays.Rows.Count > 0)
            return holidays.Rows.Cast<DataRow>().Any(row => LocalQuery.Text(row, "HolidayType") == "Working Day") ? "Unmarked" : "Holiday";
        var policies = await Read("""
            SELECT PolicyJSON FROM faculty_leave_policies WHERE LeaveType='*' AND Department IN ('',@department)
                AND Designation IN ('',@designation) AND EffectiveFrom<=@day AND (EffectiveTo IS NULL OR EffectiveTo>=@day)
            ORDER BY (Department<>'') DESC,(Designation<>'') DESC,EffectiveFrom DESC,id DESC LIMIT 1
            """, ("department", department), ("designation", designation), ("day", date.Date)).ConfigureAwait(false);
        if (policies.Rows.Count == 0 || policies.Rows[0].IsNull("PolicyJSON")) return "Unmarked";
        var policy = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(LocalQuery.Text(policies.Rows[0], "PolicyJSON"));
        if (policy.TryGetValue("weekly_off", out var off) && off is System.Collections.IEnumerable days)
            return days.Cast<object>().Any(value => Convert.ToInt32(value, CultureInfo.InvariantCulture) == ((int)date.DayOfWeek + 6) % 7)
                ? "Holiday" : "Unmarked";
        return "Unmarked";
    }

    internal static async Task<FaceApplyState> ReadFaceApplyStateAsync(MySqlConnection db, MySqlTransaction transaction,
        DateTime date, string facultyId)
    {
        async Task<DataTable> Read(string sql, params (string Name, object Value)[] args)
        {
            using var command = LocalQuery.Command(db, sql, args);
            command.Transaction = transaction;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var result = new DataTable();
            result.Load(reader);
            return result;
        }
        var scans = await Read("""
            SELECT r.student_id FROM face_attendance_records r INNER JOIN faculty f ON f.Facultyid=r.student_id
            WHERE r.student_id=@id AND r.attendance_date=@day AND r.sync_status='synced' LIMIT 1
            """, ("id", facultyId), ("day", date.Date)).ConfigureAwait(false);
        var marks = await Read("""
            SELECT `Leave` FROM facultyattendance WHERE FacultyID=@id AND OnDate=@day ORDER BY ID
            """, ("id", facultyId), ("day", date.Date)).ConfigureAwait(false);
        string? stored = marks.Rows.Count == 0 ? null : LocalQuery.Text(marks.Rows[marks.Rows.Count - 1], "Leave");
        var leaves = await Read("""
            SELECT a.ToDate,a.SessionMode,a.LeaveType,s.DaysJSON FROM faculty_leave_applications a
            LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id
            WHERE a.FacultyID=@id AND a.Status='Approved' AND a.FromDate<=@day AND a.ToDate>=@day ORDER BY a.id
            """, ("id", facultyId), ("day", date.Date)).ConfigureAwait(false);
        string approved = "";
        foreach (DataRow row in leaves.Rows)
        {
            string status = FacultyAttendanceData.ApprovedLeaveStatus(row, date);
            if (status.Length > 0) approved = status;
        }
        var slips = await Read("""
            SELECT IsLocked,PayrollStatus FROM faculty_salary_slips WHERE FacultyID=@id AND SalaryMonth=@month FOR UPDATE
            """, ("id", facultyId), ("month", date.ToString("yyyy-MM", CultureInfo.InvariantCulture))).ConfigureAwait(false);
        bool finalized = slips.Rows.Cast<DataRow>().Any(row => (!row.IsNull("IsLocked") && Convert.ToBoolean(row["IsLocked"], CultureInfo.InvariantCulture)) ||
            LocalQuery.Text(row, "PayrollStatus") is "Approved" or "Paid");
        return new FaceApplyState(scans.Rows.Count != 0, stored, approved, finalized);
    }

    internal static async Task<(string? First, string? Last, string Remarks, bool Override)> CorrectionTimesAsync(
        MySqlConnection db, MySqlTransaction transaction, DateTime date, string facultyId)
    {
        date = date.Date;
        async Task<DataTable> Read(string sql, params (string Name, object Value)[] args)
        {
            using var command = LocalQuery.Command(db, sql, args);
            command.Transaction = transaction;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            var result = new DataTable();
            result.Load(reader);
            return result;
        }
        var policy = await Read("SELECT ShiftStart,ShiftEnd,EffectiveFrom FROM faculty_hr_policies WHERE FacultyID=@id",
            ("id", facultyId)).ConfigureAwait(false);
        var overrides = await Read("""
            SELECT OnDate,SettingsJSON FROM faculty_attendance_schedule_overrides
            WHERE FacultyID=@id AND OnDate BETWEEN @start AND @end
            """, ("id", facultyId), ("start", date.AddDays(-1)), ("end", date)).ConfigureAwait(false);
        (TimeSpan? Start, TimeSpan? End) Shift(DateTime target)
        {
            string? start = "09:00", end = "16:00";
            if (policy.Rows.Count > 0 && (policy.Rows[0].IsNull("EffectiveFrom") ||
                    Convert.ToDateTime(policy.Rows[0]["EffectiveFrom"], CultureInfo.InvariantCulture).Date <= target))
            {
                var row = policy.Rows[0];
                if (!row.IsNull("ShiftStart") && LocalQuery.Text(row, "ShiftStart").Length > 0) start = LocalQuery.Text(row, "ShiftStart");
                if (!row.IsNull("ShiftEnd") && LocalQuery.Text(row, "ShiftEnd").Length > 0) end = LocalQuery.Text(row, "ShiftEnd");
            }
            var extra = overrides.Rows.Cast<DataRow>().FirstOrDefault(row => ((DateTime)row["OnDate"]).Date == target);
            if (extra != null && !extra.IsNull("SettingsJSON"))
            {
                var settings = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(LocalQuery.Text(extra, "SettingsJSON"));
                if (settings.TryGetValue("shift_start", out var value)) start = Convert.ToString(value, CultureInfo.InvariantCulture);
                if (settings.TryGetValue("shift_end", out value)) end = Convert.ToString(value, CultureInfo.InvariantCulture);
            }
            return (TimeSpan.TryParse(start, CultureInfo.InvariantCulture, out var a) && a < TimeSpan.FromDays(1) && a >= TimeSpan.Zero ? a : null,
                TimeSpan.TryParse(end, CultureInfo.InvariantCulture, out var b) && b < TimeSpan.FromDays(1) && b >= TimeSpan.Zero ? b : null);
        }
        var current = Shift(date);
        var previous = Shift(date.AddDays(-1));
        var punches = await Read("""
            SELECT OnDate,OnTime FROM biofacultyattendance WHERE FacultyID=@id AND OnDate BETWEEN @start AND @end
            ORDER BY OnDate,OnTime
            """, ("id", facultyId), ("start", date.AddDays(-1)), ("end", date.AddDays(1))).ConfigureAwait(false);
        var times = ResolvePunchTimes(date, punches, current.Start, current.End, previous.Start, previous.End);
        var corrections = await Read("""
            SELECT ProposedJSON FROM faculty_attendance_corrections
            WHERE FacultyID=@id AND OnDate=@day AND Status='Approved' ORDER BY id DESC LIMIT 1
            """, ("id", facultyId), ("day", date)).ConfigureAwait(false);
        if (corrections.Rows.Count == 0) return (times.First, times.Last, "", false);
        var proposal = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(LocalQuery.Text(corrections.Rows[0], "ProposedJSON"));
        bool timeOverride = proposal.TryGetValue("time_override", out var flag) && flag is bool enabled && enabled;
        string? Value(string key) => proposal.TryGetValue(key, out var value) && value != null ? Convert.ToString(value, CultureInfo.InvariantCulture) : null;
        return (timeOverride ? Value("in_time") : times.First, timeOverride ? Value("out_time") : times.Last,
            Value("remarks") ?? "", timeOverride);
    }

    internal static (string? First, string? Last) ResolvePunchTimes(DateTime day, DataTable punches,
        TimeSpan? shiftStart, TimeSpan? shiftEnd, TimeSpan? previousStart, TimeSpan? previousEnd)
    {
        if (shiftStart == null || shiftEnd == null) return (null, null);
        day = day.Date;
        bool overnight = shiftEnd <= shiftStart;
        DateTime begin = day.Add(shiftStart.Value);
        DateTime finish = day.AddDays(overnight ? 1 : 0).Add(shiftEnd.Value);
        var accepted = new SortedSet<DateTime>();
        foreach (DataRow row in punches.Rows)
        {
            if (row["OnDate"] is not DateTime recorded || row.IsNull("OnTime")) continue;
            if (!TimeSpan.TryParse(Convert.ToString(row["OnTime"], CultureInfo.InvariantCulture),
                    CultureInfo.InvariantCulture, out var time) || time < TimeSpan.Zero || time >= TimeSpan.FromDays(1)) continue;
            var previousShiftStart = recorded.Date == day ? previousStart : recorded.Date == day.AddDays(1) ? shiftStart : null;
            var previousShiftEnd = recorded.Date == day ? previousEnd : recorded.Date == day.AddDays(1) ? shiftEnd : null;
            bool belongsToPrevious = previousShiftStart != null && previousShiftEnd != null &&
                previousShiftEnd <= previousShiftStart && time.TotalMinutes <
                (previousShiftStart.Value.TotalMinutes + previousShiftEnd.Value.TotalMinutes) / 2;
            DateTime shiftDate = recorded.Date.AddDays(belongsToPrevious ? -1 : 0);
            if (shiftDate != day) continue;
            var stamp = recorded.Date.Add(time);
            if (stamp >= begin.AddHours(-12) && stamp <= finish.AddHours(12)) accepted.Add(stamp);
        }
        if (accepted.Count == 0) return (null, null);
        return (accepted.Min.ToString("HH:mm:ss", CultureInfo.InvariantCulture), accepted.Count > 1 ?
            accepted.Max.ToString("HH:mm:ss", CultureInfo.InvariantCulture) : null);
    }

    internal static async Task<string> CorrectionSnapshotAsync(MySqlConnection db, MySqlTransaction transaction,
        DateTime date, string facultyId, string status, string? storedStatus, string? inTime, string? outTime,
        string remarks, bool timeOverride)
    {
        var periods = new List<Dictionary<string, object?>>();
        using (var command = LocalQuery.Command(db, """
            SELECT PeriodNo,Status,Remarks FROM faculty_attendance_periods
            WHERE FacultyID=@id AND OnDate=@day ORDER BY PeriodNo
            """, ("id", facultyId), ("day", date.Date)))
        {
            command.Transaction = transaction;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            while (await reader.ReadAsync().ConfigureAwait(false))
                periods.Add(new Dictionary<string, object?>
                {
                    ["PeriodNo"] = reader.IsDBNull(0) ? null : reader.GetValue(0),
                    ["Status"] = reader.IsDBNull(1) ? null : reader.GetValue(1),
                    ["Remarks"] = reader.IsDBNull(2) ? null : reader.GetValue(2)
                });
        }
        return new JavaScriptSerializer().Serialize(new Dictionary<string, object?>
        {
            ["status"] = status, ["stored_status"] = storedStatus, ["periods"] = periods,
            ["in_time"] = inTime, ["out_time"] = outTime, ["remarks"] = remarks, ["time_override"] = timeOverride
        });
    }

    // The original snapshot must be built inside the same coordinated transaction.
    internal static async Task<long> QueueFaceCorrectionAsync(MySqlConnection db, MySqlTransaction transaction,
        DateTime date, string facultyId, string originalJson, bool payrollReview, string reason)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw new InvalidOperationException("A correction reason is required.");
        using (var pending = LocalQuery.Command(db, """
            SELECT id FROM faculty_attendance_corrections
            WHERE FacultyID=@id AND OnDate=@day AND Status='Pending' LIMIT 1
            """, ("id", facultyId), ("day", date.Date)))
        {
            pending.Transaction = transaction;
            if (await pending.ExecuteScalarAsync().ConfigureAwait(false) != null)
                throw new InvalidOperationException("A correction for this faculty/date is already pending.");
        }
        long correctionId;
        using (var insert = LocalQuery.Command(db, """
            INSERT INTO faculty_attendance_corrections
                (FacultyID,OnDate,OriginalJSON,ProposedJSON,Reason,RequestedBy,ClientKey,PayrollReview)
            VALUES (@id,@day,@original,JSON_SET(@original,'$.status','Present'),@reason,'Desktop',@key,@payroll)
            """, ("id", facultyId), ("day", date.Date), ("original", originalJson), ("reason", reason),
            ("key", Guid.NewGuid().ToString("N")), ("payroll", payrollReview)))
        {
            insert.Transaction = transaction;
            await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            correctionId = insert.LastInsertedId;
        }
        using var audit = LocalQuery.Command(db, """
            INSERT INTO faculty_leave_audit (ApplicationID,FacultyID,Actor,Action,Reason,PreviousJSON,UpdatedJSON)
            VALUES (NULL,@id,'Desktop','attendance_correction_requested',@reason,@original,
                JSON_SET(@original,'$.status','Present','$.id',@correction,'$.on_date',@day,
                    '$.payroll_review',JSON_EXTRACT(IF(@payroll=1,'true','false'),'$')))
            """, ("id", facultyId), ("reason", reason), ("original", originalJson), ("correction", correctionId),
            ("day", date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)), ("payroll", payrollReview ? 1 : 0));
        audit.Transaction = transaction;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        return correctionId;
    }

    // Caller must hold the coordinated attendance transaction and have checked leave and payroll conflicts.
    internal static async Task InsertInitialFaceMarkAsync(MySqlConnection db, MySqlTransaction transaction,
        DateTime date, string facultyId, string reason)
    {
        using (var existing = LocalQuery.Command(db, "SELECT COUNT(*) FROM facultyattendance WHERE FacultyID=@id AND OnDate=@day",
            ("id", facultyId), ("day", date.Date)))
        {
            existing.Transaction = transaction;
            if (Convert.ToInt32(await existing.ExecuteScalarAsync().ConfigureAwait(false), CultureInfo.InvariantCulture) != 0)
                throw new InvalidOperationException("Attendance already exists; request a correction instead.");
        }
        using (var insert = LocalQuery.Command(db, """
            INSERT INTO facultyattendance (ID,FacultyID,OnDate,`Leave`)
            SELECT COALESCE(MAX(ID),0)+1,@id,@day,'Present' FROM facultyattendance
            """, ("id", facultyId), ("day", date.Date)))
        {
            insert.Transaction = transaction;
            await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        string day = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        using var audit = LocalQuery.Command(db, """
            INSERT INTO faculty_leave_audit (ApplicationID,FacultyID,Actor,Action,Reason,PreviousJSON,UpdatedJSON)
            VALUES (NULL,@id,'Desktop','attendance_face_applied',@reason,
                JSON_OBJECT('on_date',@day,'status','Unmarked'),JSON_OBJECT('on_date',@day,'status','Present'))
            """, ("id", facultyId), ("reason", reason), ("day", day));
        audit.Transaction = transaction;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    internal static Task<string> CaptureSnapshotAsync(DateTime date) => LocalQuery.RunAsync(async db =>
    {
        using (var timezone = LocalQuery.Command(db, "SET time_zone = '+00:00'"))
            await timezone.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var transaction = db.BeginTransaction(IsolationLevel.RepeatableRead);
        string snapshot = await SnapshotAsync(db, transaction, date).ConfigureAwait(false);
        transaction.Commit();
        return snapshot;
    });

    internal static Task RunCheckedAsync(DateTime date, string expectedSnapshot,
        Func<MySqlConnection, MySqlTransaction, Task> action)
    {
        if (string.IsNullOrWhiteSpace(expectedSnapshot))
            throw new InvalidOperationException("Load this register first; an attendance revision is required.");
        return RunAsync(async (db, transaction) =>
        {
            string current = await SnapshotAsync(db, transaction, date).ConfigureAwait(false);
            if (!string.Equals(expectedSnapshot, current, StringComparison.Ordinal))
                throw new InvalidOperationException("Attendance changed since this register was loaded. Refresh and review before saving.");
            await action(db, transaction).ConfigureAwait(false);
        });
    }

    internal static async Task<string> SnapshotAsync(MySqlConnection db, MySqlTransaction? transaction, DateTime date)
    {
        var day = date.Date;
        string[] queries = [
            "SELECT FacultyID,OnDate,`Leave` FROM facultyattendance WHERE OnDate BETWEEN @start AND @end ORDER BY FacultyID,OnDate,ID",
            "SELECT FacultyID,OnDate,PeriodNo,Status,Remarks FROM faculty_attendance_periods WHERE OnDate BETWEEN @start AND @end ORDER BY FacultyID,OnDate,PeriodNo",
            "SELECT FacultyID,OnDate,SettingsJSON FROM faculty_attendance_schedule_overrides WHERE OnDate BETWEEN @start AND @end ORDER BY FacultyID,OnDate",
            "SELECT id,FacultyID,Revision,Status,ProposedJSON FROM faculty_attendance_corrections WHERE OnDate BETWEEN @start AND @end ORDER BY id",
            "SELECT FacultyID,OnDate,OnTime FROM biofacultyattendance WHERE OnDate BETWEEN @previous AND @next ORDER BY FacultyID,OnDate,OnTime",
            "SELECT * FROM faculty_hr_policies ORDER BY FacultyID",
            "SELECT * FROM faculty_holidays WHERE HolidayDate BETWEEN @start AND @end ORDER BY id",
            "SELECT id,PolicyJSON FROM faculty_leave_policies ORDER BY id",
            "SELECT a.FacultyID,a.FromDate,a.ToDate,a.SessionMode,a.LeaveType,s.DaysJSON FROM faculty_leave_applications a LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id WHERE a.Status='Approved' AND a.FromDate<=@end AND a.ToDate>=@start ORDER BY a.id"
        ];
        var snapshot = new StringBuilder(day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        foreach (string sql in queries)
        {
            using var command = LocalQuery.Command(db, sql, ("start", day), ("end", day),
                ("previous", day.AddDays(-1)), ("next", day.AddDays(1)));
            command.Transaction = transaction;
            using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            snapshot.Append('|');
            while (await reader.ReadAsync().ConfigureAwait(false))
            {
                snapshot.Append('[');
                for (int i = 0; i < reader.FieldCount; i++)
                {
                    if (reader.IsDBNull(i)) { snapshot.Append("-1:"); continue; }
                    object value = reader.GetValue(i);
                    string text = value is byte[] bytes ? Convert.ToBase64String(bytes) :
                        Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
                    snapshot.Append(text.Length).Append(':').Append(text);
                }
                snapshot.Append(']');
            }
        }
        using var sha = SHA256.Create();
        return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(snapshot.ToString())));
    }

    internal static Task RunAsync(Func<MySqlConnection, MySqlTransaction, Task> action) => LocalQuery.RunAsync(async db =>
    {
        using (var timezone = LocalQuery.Command(db, "SET time_zone = '+00:00'"))
            await timezone.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var transaction = db.BeginTransaction(IsolationLevel.ReadCommitted);
        using (var faculty = LocalQuery.Command(db, "SELECT Facultyid FROM faculty ORDER BY Facultyid FOR UPDATE"))
        {
            faculty.Transaction = transaction;
            using var reader = await faculty.ExecuteReaderAsync().ConfigureAwait(false);
            while (await reader.ReadAsync().ConfigureAwait(false)) { }
        }
        using (var coordinator = LocalQuery.Command(db, "SELECT Revision FROM faculty_attendance_write_lock WHERE id=1 FOR UPDATE"))
        {
            coordinator.Transaction = transaction;
            if (await coordinator.ExecuteScalarAsync().ConfigureAwait(false) is null)
                throw new InvalidOperationException("Attendance workflow migration is required.");
        }
        await action(db, transaction).ConfigureAwait(false);
        using (var update = LocalQuery.Command(db, "UPDATE faculty_attendance_write_lock SET Revision=Revision+1 WHERE id=1"))
        {
            update.Transaction = transaction;
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        transaction.Commit();
        return true;
    });
}
