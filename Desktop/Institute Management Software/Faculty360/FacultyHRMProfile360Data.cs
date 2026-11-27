using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class FacultyHRMProfile360Data
{
    internal sealed record Snapshot(DataTable Attendance, DataTable Leave, DataTable Documents, DataTable Roles,
        DataTable Performance, DataTable Timetable, decimal Present, decimal Percent, decimal LeaveBalance,
        decimal Additions, decimal Deductions, decimal Increments, int AttentionDocuments,
        decimal PaidLeaveDays, decimal LossOfPayDays, int WorkingDays, decimal AttendanceLeaveDays);
    internal static Task<Snapshot> ReadAsync(string facultyId, DateTime today) => LocalQuery.RunAsync(async db =>
    {
        string month = today.ToString("yyyy-MM", CultureInfo.InvariantCulture);
        async Task<DataTable> Read(string table, string key, string sql) =>
            await LocalQuery.HasColumnAsync(db, table, key).ConfigureAwait(false)
                ? await LocalQuery.ReadAsync(db, sql, ("faculty", facultyId), ("month", month + "%")).ConfigureAwait(false)
                : new DataTable();

        var attendance = await Read("facultyattendance", "FacultyID", """
            SELECT OnDate AS Date, COALESCE(NULLIF(`Leave`,''),'Unmarked') AS Status FROM facultyattendance
            WHERE FacultyID=@faculty AND OnDate LIKE @month ORDER BY OnDate DESC
            """).ConfigureAwait(false);
        decimal present = attendance.Rows.Cast<DataRow>().Sum(row => LocalQuery.Text(row, "Status") switch
        {
            "Present" or "On Duty" or "Work From Home" => 1m,
            "Half Day" => 0.5m,
            _ => 0m
        });
        decimal percent = attendance.Rows.Count == 0 ? 0 : Math.Round(present * 100 / attendance.Rows.Count, 2);
        decimal attendanceLeave = attendance.Rows.Cast<DataRow>().Sum(row => LocalQuery.Text(row, "Status") switch
        {
            "On Leave" or "Absent" or "Holiday" => 1m,
            "Half Day" => 0.5m,
            _ => 0m
        });
        var recent = attendance.Clone();
        foreach (DataRow row in attendance.Rows.Cast<DataRow>().Take(12)) recent.ImportRow(row);

        var leave = await Read("faculty_leave_applications", "FacultyID", """
            SELECT LeaveType AS Type, FromDate, ToDate, TotalDays AS Days, Status, AppliedOn, Reason
            FROM faculty_leave_applications WHERE FacultyID=@faculty ORDER BY AppliedOn DESC,id DESC LIMIT 8
            """).ConfigureAwait(false);
        var used = await Read("faculty_leave_applications", "FacultyID", """
            SELECT LeaveType, SUM(TotalDays) AS Days FROM faculty_leave_applications
            WHERE FacultyID=@faculty AND Status='Approved' AND LeaveType IN ('Casual Leave','Sick Leave','Earned Leave')
            GROUP BY LeaveType
            """).ConfigureAwait(false);
        var allotment = await Read("faculty_leave_settings", "FacultyID", """
            SELECT Casual_Leaves,Sick_Leaves,Earned_Leaves FROM faculty_leave_settings WHERE FacultyID=@faculty LIMIT 1
            """).ConfigureAwait(false);
        decimal leaveBalance = -used.Rows.Cast<DataRow>().Sum(row => LocalQuery.Amount(row, "Days"));
        if (allotment.Rows.Count != 0)
            leaveBalance += new[] { "Casual_Leaves", "Sick_Leaves", "Earned_Leaves" }
                .Sum(field => LocalQuery.Amount(allotment.Rows[0], field));

        async Task<decimal> Total(string table, string key)
        {
            var rows = await Read(table, key, $"SELECT SUM(Amount) AS Total FROM {table} WHERE {key}=@faculty").ConfigureAwait(false);
            return rows.Rows.Count == 0 ? 0m : Math.Round(LocalQuery.Amount(rows.Rows[0], "Total"), 2);
        }
        decimal additions = await Total("payroll_faculty_additions", "Faculty_ID").ConfigureAwait(false);
        decimal deductions = await Total("payroll_faculty_deductions", "Faculty_ID").ConfigureAwait(false);
        decimal increments = await Total("facultyincrements", "Faculty_Id").ConfigureAwait(false);
        var documents = await Read("faculty_document_vault", "FacultyID", """
            SELECT DocumentType AS Type, Title, FileName, UploadedOn, ExpiryDate, RenewalReminderDate
            FROM faculty_document_vault WHERE FacultyID=@faculty ORDER BY UploadedOn DESC,id DESC
            """).ConfigureAwait(false);
        int attention = documents.Rows.Cast<DataRow>().Count(row =>
            Date(row, "ExpiryDate") is DateTime expiry && expiry.Date <= today.Date.AddDays(30) ||
            Date(row, "RenewalReminderDate") is DateTime reminder && reminder.Date <= today.Date);

        var roles = await Read("courseheads", "Faculty_ID", """
            SELECT Course,Section FROM courseheads WHERE Faculty_ID=@faculty AND COALESCE(Course,'')<>'' ORDER BY Course,Section
            """).ConfigureAwait(false);
        var performance = new DataTable();
        const string performanceTable = "faculty_performance";
        if (await LocalQuery.HasColumnAsync(db, performanceTable, "FacultyID").ConfigureAwait(false))
        {
            string created = await LocalQuery.HasColumnAsync(db, performanceTable, "CreatedOn").ConfigureAwait(false)
                ? "CreatedOn" : "NULL";
            string updated = await LocalQuery.HasColumnAsync(db, performanceTable, "UpdatedOn").ConfigureAwait(false)
                ? "UpdatedOn" : "NULL";
            performance = await LocalQuery.ReadAsync(db, $"""
                SELECT Course,Section,Exam,SubjectTitle,COALESCE({created},{updated}) AS RecordedOn
                FROM faculty_performance WHERE FacultyID=@faculty
                ORDER BY Exam DESC,Course,Section,SubjectTitle LIMIT 24
                """, ("faculty", facultyId)).ConfigureAwait(false);
        }
        var timetable = new DataTable();
        if (roles.Rows.Count > 0 && await LocalQuery.HasColumnAsync(db, "academiccalenderschedule", "AcademicYear").ConfigureAwait(false))
        {
            string year = "";
            if (await LocalQuery.HasColumnAsync(db, "academicyear", "AcademicYear").ConfigureAwait(false))
            {
                using var query = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
                year = Convert.ToString(await query.ExecuteScalarAsync().ConfigureAwait(false), CultureInfo.InvariantCulture) ?? "";
            }

            timetable = await LocalQuery.ReadAsync(db, """
                SELECT a.Course,a.Section,a.Day,a.Period,a.Subject,a.Semester
                FROM academiccalenderschedule a
                WHERE (@year='' OR COALESCE(a.AcademicYear,'') IN ('',@year))
                  AND EXISTS(SELECT 1 FROM courseheads c WHERE c.Faculty_ID=@faculty AND c.Course=a.Course AND c.Section<=>a.Section)
                ORDER BY a.Course,a.Section,a.Day,a.Period LIMIT 6
                """, ("faculty", facultyId), ("year", year)).ConfigureAwait(false);
        }
        var (paid, unpaid) = await ReadLeaveClassificationAsync(db, facultyId, today).ConfigureAwait(false);
        return new Snapshot(recent, leave, documents, roles, performance, timetable, present, percent,
            leaveBalance, additions, deductions, increments, attention, paid, unpaid, attendance.Rows.Count, attendanceLeave);
    });

    private static async Task<(decimal Paid, decimal Unpaid)> ReadLeaveClassificationAsync(
        MySqlConnection db, string facultyId, DateTime today)
    {
        async Task<bool> Has(string table, string column) =>
            await LocalQuery.HasColumnAsync(db, table, column).ConfigureAwait(false);

        if (!await Has("faculty_leave_applications", "FacultyID").ConfigureAwait(false)) return (0, 0);
        const string state = "faculty_leave_request_state";
        const string types = "faculty_leave_types";
        bool hasState = await Has(state, "ApplicationID").ConfigureAwait(false);
        bool hasTypes = await Has(types, "LeaveType").ConfigureAwait(false) && await Has(types, "IsPaid").ConfigureAwait(false);
        string stateJoin = hasState ? "LEFT JOIN faculty_leave_request_state s ON s.ApplicationID=a.id" : "";
        string typeJoin = hasTypes ? "LEFT JOIN faculty_leave_types t ON t.LeaveType=a.LeaveType" : "";
        string days = hasState && await Has(state, "DaysJSON").ConfigureAwait(false) ? "s.DaysJSON" : "NULL";
        string policy = hasState && await Has(state, "PolicyJSON").ConfigureAwait(false) ? "s.PolicyJSON" : "NULL";
        string mode = await Has("faculty_leave_applications", "SessionMode").ConfigureAwait(false) ? "a.SessionMode" : "NULL";
        string isPaid = hasTypes ? "t.IsPaid" : "NULL";
        var first = new DateTime(today.Year, today.Month, 1);
        var last = first.AddMonths(1).AddDays(-1);
        var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT a.LeaveType,a.FromDate,a.ToDate,{mode} AS SessionMode,{days} AS DaysJSON,
                   {policy} AS PolicyJSON,{isPaid} AS IsPaid
            FROM faculty_leave_applications a {stateJoin} {typeJoin}
            WHERE a.FacultyID=@faculty AND a.Status='Approved' AND a.FromDate<=@last AND a.ToDate>=@first
            """, ("faculty", facultyId), ("first", first), ("last", last)).ConfigureAwait(false);

        decimal paid = 0, unpaid = 0;
        var json = new JavaScriptSerializer();
        Dictionary<string, object>? ReadJson(DataRow row, string column) =>
            LocalQuery.Text(row, column) is { Length: > 0 } value
                ? json.DeserializeObject(value) as Dictionary<string, object> : null;
        foreach (DataRow row in rows.Rows)
        {
            string type = LocalQuery.Text(row, "LeaveType");
            var policySnapshot = ReadJson(row, "PolicyJSON");
            string? classification = policySnapshot != null && policySnapshot.TryGetValue("classification", out var kind)
                ? kind as string : null;
            if (string.IsNullOrEmpty(classification))
                classification = type is "Loss Of Pay" or "LOP" || (!row.IsNull("IsPaid") && LocalQuery.Amount(row, "IsPaid") == 0)
                    ? "unpaid" : type is "On Duty" or "Work From Home" ? "attendance" : "paid";
            if (classification is not ("paid" or "unpaid")) continue;

            var daySnapshot = ReadJson(row, "DaysJSON");
            decimal count;
            if (daySnapshot != null)
                count = daySnapshot.Where(day => DateTime.TryParseExact(day.Key, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out DateTime value) && value >= first && value <= last)
                    .Sum(day => Convert.ToDecimal(day.Value, CultureInfo.InvariantCulture));
            else if (Date(row, "FromDate") is DateTime start && Date(row, "ToDate") is DateTime end)
            {
                var from = start.Date > first ? start.Date : first;
                var through = end.Date < last ? end.Date : last;
                count = Math.Max(0, (through - from).Days + 1);
                if (count > 0 && through == end.Date && LocalQuery.Text(row, "SessionMode") == "Half Day") count -= 0.5m;
            }
            else continue;

            if (classification == "paid") paid += count;
            else unpaid += count;
        }
        return (paid, unpaid);
    }

    internal static DateTime? Date(DataRow row, string key)
    {
        if (row[key] is DateTime value) return value;
        return DateTime.TryParse(LocalQuery.Text(row, key), CultureInfo.InvariantCulture, DateTimeStyles.None, out value)
            ? value : null;
    }
}
