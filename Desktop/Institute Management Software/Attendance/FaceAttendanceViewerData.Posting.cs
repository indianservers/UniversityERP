using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static partial class FaceAttendanceViewerData
{
    internal static bool IsPayrollPostingReady(DataRow row) =>
        Text(row, "Status") == "Ready" && Text(row, "Approval Stage") is ("payroll locked" or "posted");

    internal static bool IsFacultyPostingRow(DataRow row) => Text(row, "Person ID").Length > 0 &&
        Text(row, "Person Type") is "Teacher" or "Staff" && Text(row, "Decision") != "Short Day";

    internal static Task<long> SavePostingBatchAsync(string type, Filter filter, DataTable daily, DataTable payroll,
        DataTable issues) => RunAsync(async db =>
    {
        bool isPayroll = type == "payroll";
        bool isFaculty = type == "faculty_attendance";
        var rows = daily.Rows.Cast<DataRow>().Where(row => Text(row, "Person ID").Length > 0 &&
            (isPayroll ? Text(row, "Person Type") is "Teacher" or "Staff" :
                isFaculty ? IsFacultyPostingRow(row) :
                Text(row, "Person Type") == "Student")).ToArray();
        if (rows.Length == 0) throw new InvalidOperationException("No rows available for this batch.");
        var payrollByPersonDay = payroll.Rows.Cast<DataRow>().ToDictionary(row => ((DateTime)row["Date"], Text(row, "ID")));
        var lowConfidence = issues.Rows.Cast<DataRow>().Where(row => Text(row, "Issue") == "Low Confidence")
            .Select(row => (Text(row, "Date"), Text(row, "ID"))).ToHashSet();
        int ready = 0, review = 0;
        decimal hours = 0, amount = 0;
        var payload = new List<Dictionary<string, object?>>();
        foreach (var row in rows)
        {
            var date = (DateTime)row["Date"];
            string dateText = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            string id = Text(row, "Person ID");
            string decision = Text(row, "Decision");
            var item = new Dictionary<string, object?>
            {
                ["date"] = dateText, ["person_id"] = id, ["person_name"] = Text(row, "Person Name"),
                ["person_type"] = Text(row, "Person Type").ToLowerInvariant(), ["group"] = Text(row, "Group"),
                ["in_time"] = ((DateTime)row["In time"]).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                ["out_time"] = row["Out time"] is DateTime last ? last.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) : null,
                ["duration_minutes"] = row["Duration Minutes"], ["scan_count"] = row["Scan count"],
                ["decision"] = decision, ["devices"] = Text(row, "Devices").Split([" | "], StringSplitOptions.RemoveEmptyEntries)
            };
            if (isPayroll)
            {
                var pay = payrollByPersonDay[(date, id)];
                string status = Text(pay, "Status");
                if (status == "Review") review++;
                else if (IsPayrollPostingReady(pay)) ready++;
                hours += Amount(pay, "Payable Hours");
                amount += Amount(pay, "Amount Preview");
                foreach (var (key, column) in new[] { ("worked_hours", "Worked Hours"), ("payable_hours", "Payable Hours"),
                    ("overtime_hours", "Overtime Hours"), ("shortfall_hours", "Shortfall Hours"), ("amount", "Amount Preview") })
                    item[key] = Math.Round(Amount(pay, column), 2);
                item["late_minutes"] = pay["Late Minutes"];
                item["early_exit_minutes"] = pay["Early Exit Minutes"];
                item["payroll_status"] = status;
            }
            else
            {
                if (isFaculty || decision != "Short Day") ready++;
                if (row.IsNull("Out time") || (isFaculty ? lowConfidence.Contains((dateText, id)) : decision == "Short Day"))
                    review++;
            }
            payload.Add(item);
        }
        var from = filter.From ?? rows.Min(row => (DateTime)row["Date"]);
        var to = filter.To ?? rows.Max(row => (DateTime)row["Date"]);
        string batchStatus = review > 0 ? "review" : isPayroll ? "locked" : "approved";
        string notes = type switch
        {
            "faculty_attendance" => "Faculty face attendance batch prepared from Face Attendance Viewer.",
            "student_attendance" => "Student face attendance packet prepared for Student Attendance review.",
            _ => "Payroll-ready face attendance batch prepared for Faculty Payroll."
        };
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        string summary = json.Serialize(new { row_count = rows.Length, ready_count = ready, review_count = review,
            total_payable_hours = hours, total_amount = amount, source = "FaceAttendanceViewer", generated_at = DateTime.UtcNow.ToString("O") });
        using (var schema = Command(db, PostingTableSql))
            await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        using (var schema = Command(db, AuditTableSql))
            await schema.ExecuteNonQueryAsync().ConfigureAwait(false);
        using var tx = db.BeginTransaction();
        using var insert = Command(db, """
            INSERT INTO face_attendance_posting_batches (batch_type,date_from,date_to,status,row_count,ready_count,review_count,
                total_payable_hours,total_amount,notes,summary_json,rows_json,created_by,approved_by,approved_at,locked_at)
            VALUES (@type,@from,@to,@status,@rows,@ready,@review,@hours,@amount,@notes,@summary,@payload,'Desktop',
                IF(@status='review','','Desktop'),IF(@status='review',NULL,NOW()),IF(@status='locked',NOW(),NULL))
            """, ("type", type), ("from", from), ("to", to), ("status", batchStatus), ("rows", rows.Length),
            ("ready", ready), ("review", review), ("hours", Math.Round(hours, 2)), ("amount", Math.Round(amount, 2)),
            ("notes", notes), ("summary", summary), ("payload", json.Serialize(payload)));
        insert.Transaction = tx;
        await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        long batchId = insert.LastInsertedId;
        using var audit = Command(db, """
            INSERT INTO face_attendance_audit_log (action,entity_type,entity_id,changed_by,after_json,details_json)
            VALUES ('posting_batch_created','posting_batch',@id,'Desktop',
                JSON_OBJECT('batch_type',@type,'status',@status,'row_count',@rows),
                JSON_OBJECT('date_from',@from,'date_to',@to))
            """, ("id", batchId), ("type", type), ("status", batchStatus), ("rows", rows.Length),
            ("from", from.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)), ("to", to.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
        audit.Transaction = tx;
        await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
        tx.Commit();
        return batchId;
    });

    private const string PostingTableSql = """
        CREATE TABLE IF NOT EXISTS face_attendance_posting_batches (
            id BIGINT AUTO_INCREMENT PRIMARY KEY, batch_type VARCHAR(40) NOT NULL, date_from DATE NULL, date_to DATE NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'draft', row_count INT NOT NULL DEFAULT 0, ready_count INT NOT NULL DEFAULT 0,
            review_count INT NOT NULL DEFAULT 0, total_payable_hours DECIMAL(10,2) NOT NULL DEFAULT 0,
            total_amount DECIMAL(12,2) NOT NULL DEFAULT 0, notes VARCHAR(500) NOT NULL DEFAULT '',
            summary_json LONGTEXT, rows_json LONGTEXT, created_by VARCHAR(80) NOT NULL DEFAULT '',
            approved_by VARCHAR(80) NOT NULL DEFAULT '', approved_at DATETIME NULL, locked_at DATETIME NULL, posted_at DATETIME NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_face_posting_type_status (batch_type,status), KEY idx_face_posting_dates (date_from,date_to)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """;
}
