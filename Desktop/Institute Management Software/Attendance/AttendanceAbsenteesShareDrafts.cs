using System.Globalization;

namespace Institute_Management_Software;

internal static class AttendanceAbsenteesShareDrafts
{
    internal sealed record Draft(StudentAttendancePeriodData.CalendarStudent Student,
        AttendanceAbsenteesShareData.Contact Contact, string Phone, string Message);

    internal static Task<int> SaveAsync(DateTime date, string channel, string template, Draft[] drafts) =>
        LocalQuery.RunAsync(async db =>
        {
            if (channel is not ("sms" or "whatsapp") || drafts.Length is < 1 or > 500)
                throw new InvalidOperationException("Choose SMS or WhatsApp and review 1 to 500 recipient messages.");
            await CommunicationQueueSchema.EnsureAsync(db).ConfigureAwait(false);

            using var acquire = LocalQuery.Command(db, "SELECT GET_LOCK(SHA2(CONCAT(DATABASE(),':attendance-draft'),256),5)");
            if (Convert.ToInt32(await acquire.ExecuteScalarAsync().ConfigureAwait(false)) != 1)
                throw new InvalidOperationException("Another attendance draft is being saved. Try again.");
            try
            {
                using var transaction = db.BeginTransaction();
                string dateText = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                string channels = channel == "sms" ? "[\"sms\"]" : "[\"whatsapp\"]";
                string batch = Guid.NewGuid().ToString("N");
                int inserted = 0;
                foreach (var draft in drafts)
                {
                    using var insert = LocalQuery.Command(db, """
                        INSERT INTO mega_communication_queue
                            (batch_id,campaign_type,audience,channel,delivery_channels_json,subject,template_message,rendered_message,
                             workspace_mode,source_type,source_ref,stud_id,stud_name,course,section,
                             recipient_name,recipient_role,parent_username,mobile_number,status,created_by)
                        SELECT @batch,'attendance','parent',@channel,@channels,'Student Absence Notification',@template,@message,
                            'wa_web_style','attendance',@source,@id,@student,@course,@section,@recipient,@role,@username,@phone,'draft',@operator
                        FROM DUAL WHERE NOT EXISTS (
                            SELECT 1 FROM mega_communication_queue AS existing
                            WHERE existing.source_type='attendance' AND existing.source_ref=@source
                                AND existing.stud_id=@id AND TRIM(LEADING '+' FROM existing.mobile_number)=@phone
                                AND (existing.status NOT IN ('draft','failed') OR
                                    (existing.status='draft' AND existing.channel=@channel AND existing.rendered_message=@message))
                        )
                        """, ("batch", batch), ("channel", channel), ("channels", channels), ("template", template),
                        ("message", draft.Message), ("source", dateText), ("id", draft.Student.Id), ("student", draft.Student.Name),
                        ("course", draft.Student.Course), ("section", draft.Student.Section), ("recipient", draft.Contact.Name),
                        ("role", draft.Contact.Role), ("username", draft.Contact.ParentUsername), ("phone", draft.Phone),
                        ("operator", Environment.UserName));
                    insert.Transaction = transaction;
                    inserted += await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
                }
                transaction.Commit();
                return inserted;
            }
            finally
            {
                using var release = LocalQuery.Command(db, "SELECT RELEASE_LOCK(SHA2(CONCAT(DATABASE(),':attendance-draft'),256))");
                await release.ExecuteScalarAsync().ConfigureAwait(false);
            }
        });
}
