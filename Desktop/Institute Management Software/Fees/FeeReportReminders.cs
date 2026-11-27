using System.Web.Script.Serialization;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static class FeeReportReminders
{
    internal static Task<int> SaveDraftsAsync(string channel, string year, string reportType, string fee, FeeRow[] rows) =>
        LocalQuery.RunAsync(async db =>
        {
            if (channel is not ("sms" or "whatsapp" or "email") || rows.Length is < 1 or > 500)
                throw new InvalidOperationException("Choose a supported channel and select 1 to 500 rows.");

            await CommunicationQueueSchema.EnsureAsync(db).ConfigureAwait(false);

            var json = new JavaScriptSerializer();
            string batch = Guid.NewGuid().ToString("N");
            string channels = json.Serialize(new[] { channel });
            string headFilter = fee.Length > 0 ? fee : "ALL";
            using var transaction = db.BeginTransaction();
            foreach (var row in rows)
            {
                string student = Value(row, "Student");
                if (student.Length == 0) student = "Student";
                string course = Value(row, "Course"), section = Value(row, "Section");
                string placement = string.Join(" - ", new[] { course, section }.Where(value => value.Length > 0));
                string head = reportType == "AllInOneRow"
                    ? (fee.Length > 0 ? fee : "all fee heads") : Value(row, "Head");
                if (head.Length == 0) head = fee.Length > 0 ? fee : "fee";
                decimal paid = Amount(row, "Paid"), balance = Amount(row, "Unpaid");
                string message = $"Dear Parent, fee reminder for {student} ({(placement.Length > 0 ? placement : "your class")}). "
                    + $"Academic Year: {(year.Length > 0 ? year : "Current")}. Fee Head: {head}. "
                    + $"Paid: {paid:N2}. Balance Due: {balance:N2}. "
                    + "Please clear the pending dues or contact the institute office if already paid.";
                string attachment = json.Serialize(new
                {
                    source = "FeeReports", academic_year = year, report_type = reportType, fee_type = head,
                    paid_amount = paid, balance_amount = balance
                });
                using var insert = LocalQuery.Command(db, """
                    INSERT INTO mega_communication_queue
                        (batch_id,campaign_type,audience,channel,delivery_channels_json,subject,template_message,rendered_message,
                         workspace_mode,source_type,source_ref,attachment_json,stud_id,stud_name,course,section,
                         recipient_name,recipient_role,mobile_number,email,info_note,status,created_by)
                    VALUES (@batch,'fee_reminder','parent',@channel,@channels,@subject,@template,@message,
                            'fee_reports','fee_reports',@source,@attachment,@id,@student,@course,@section,
                            @recipient,'parent',@mobile,@email,@note,'draft',@operator)
                    """, ("batch", batch), ("channel", channel), ("channels", channels), ("subject", $"Fee Reminder - {student}"),
                    ("template", "Personalized fee reminder generated from Fee Reports. See each queue row for the student-specific balance."),
                    ("message", message), ("source", $"{(year.Length > 0 ? year : "current")}:{reportType}:{headFilter}"),
                    ("attachment", attachment), ("id", Value(row, "Id")), ("student", student), ("course", course),
                    ("section", section), ("recipient", $"Parent of {student}"), ("mobile", Value(row, "Mobile").Trim()),
                    ("email", Value(row, "Email").Trim()), ("note", $"FeeReports queue | {head} | Balance {balance:N2}"),
                    ("operator", Environment.UserName));
                insert.Transaction = transaction;
                await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            transaction.Commit();
            return rows.Length;
        });
}
