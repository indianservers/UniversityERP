using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class WhatsAppInboxData
{
    private const string Actor = "Desktop operator";
    internal const int PageSize = 50;
    internal sealed record Conversation(long Id, string Name, string Phone, string LastMessage, long Unread, bool Local);
    internal sealed record Student(string Id, string Name, string Course, string Section);
    internal sealed record Message(long Id, DateTime Date, string Direction, string Body, string Status, string Attachment, bool Cached);
    internal sealed record Inbox(Conversation[] Conversations, long TotalUnread);
    internal sealed record Page(Message[] Messages, bool HasMore, Student[] Students);

    internal static Task<Inbox> LoadAsync(string search, bool unreadOnly) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "wa_conversations", "id").ConfigureAwait(false))
            throw new InvalidOperationException("The WhatsApp inbox database migration has not been applied.");
        using var total = LocalQuery.Command(db, """
            SELECT COUNT(*) FROM wa_inbox_messages m
            LEFT JOIN wa_conversation_reads r ON r.conversation_id=m.conversation_id AND r.username=@actor
            WHERE m.direction='inbound' AND m.id>COALESCE(r.last_read_id,0)
            """, ("actor", Actor));
        long totalUnread = Convert.ToInt64(await total.ExecuteScalarAsync().ConfigureAwait(false), CultureInfo.InvariantCulture);
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT c.id,c.display_name,c.phone,c.is_local_test,
              (SELECT COUNT(*) FROM wa_inbox_messages m
               WHERE m.conversation_id=c.id AND m.direction='inbound' AND m.id>COALESCE(r.last_read_id,0)) AS unread_count,
              (SELECT m.body FROM wa_inbox_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_body
            FROM wa_conversations c LEFT JOIN wa_conversation_reads r ON r.conversation_id=c.id AND r.username=@actor
            WHERE @q='' OR c.phone LIKE @pattern OR c.display_name LIKE @pattern
               OR EXISTS(SELECT 1 FROM wa_inbox_messages m WHERE m.conversation_id=c.id AND m.body LIKE @pattern)
               OR EXISTS(SELECT 1 FROM wa_conversation_students l JOIN studfulldetails s ON s.Stud_ID=l.stud_id
                         WHERE l.conversation_id=c.id AND (s.Stud_Name LIKE @pattern OR s.Stud_ID LIKE @pattern))
            HAVING @unread=0 OR unread_count>0
            ORDER BY c.last_message_at DESC,c.id DESC LIMIT 100
            """, ("actor", Actor), ("q", search), ("pattern", $"%{search}%"), ("unread", unreadOnly ? 1 : 0)).ConfigureAwait(false);
        return new Inbox(rows.Rows.Cast<DataRow>().Select(row =>
            new Conversation(Long(row, "id"), Text(row, "display_name"), Text(row, "phone"), Text(row, "last_body"),
                Long(row, "unread_count"), Long(row, "is_local_test") != 0)).ToArray(), totalUnread);
    });

    internal static Task<Page> ThreadAsync(long conversation, Message? before) => LocalQuery.RunAsync(async db =>
    {
        bool hasEvents = await LocalQuery.HasColumnAsync(db, "whatsapp_delivery_events", "message_id").ConfigureAwait(false);
        string status = hasEvents ? """
            COALESCE((SELECT e.status FROM whatsapp_delivery_events e
                      WHERE BINARY e.message_id=BINARY m.provider_message_id ORDER BY e.received_at DESC LIMIT 1),m.status)
            """ : "m.status";
        var table = await LocalQuery.ReadAsync(db, $"""
            SELECT m.id,m.created_at,m.direction,m.body,{status} AS message_status,m.media_filename,m.media_id,
                   (m.media_content IS NOT NULL) AS cached
            FROM wa_inbox_messages m
            WHERE m.conversation_id=@conversation AND (@beforeId=0 OR m.created_at<@date OR (m.created_at=@date AND m.id<@beforeId))
            ORDER BY m.created_at DESC,m.id DESC LIMIT {PageSize + 1}
            """, ("conversation", conversation), ("beforeId", before?.Id ?? 0), ("date", before?.Date ?? new DateTime(2000,1,1))).ConfigureAwait(false);
        var links = await LocalQuery.ReadAsync(db, """
            SELECT l.stud_id,s.Stud_Name,s.Course,s.Section
            FROM wa_conversation_students l JOIN studfulldetails s ON s.Stud_ID=l.stud_id
            WHERE l.conversation_id=@conversation ORDER BY s.Stud_Name,l.stud_id
            """, ("conversation", conversation)).ConfigureAwait(false);
        var messages = table.Rows.Cast<DataRow>().Take(PageSize).Reverse().Select(row =>
            new Message(Long(row, "id"), Convert.ToDateTime(row["created_at"], CultureInfo.InvariantCulture),
                Text(row, "direction"), Text(row, "body"), Text(row, "message_status"),
                Text(row, "media_filename") is { Length: > 0 } name ? name : Text(row, "media_id"), Long(row, "cached") != 0)).ToArray();
        return new Page(messages, table.Rows.Count > PageSize, links.Rows.Cast<DataRow>()
            .Select(row => new Student(Text(row, "stud_id"), Text(row, "Stud_Name"), Text(row, "Course"), Text(row, "Section"))).ToArray());
    });

    internal static Task MarkReadAsync(long conversation, long through) => LocalQuery.RunAsync(async db =>
    {
        using MySqlCommand command = LocalQuery.Command(db, """
            INSERT INTO wa_conversation_reads(conversation_id,username,last_read_id)
            SELECT @conversation,@actor,COALESCE(MAX(id),0)
            FROM wa_inbox_messages WHERE conversation_id=@conversation AND direction='inbound' AND id<=@through
            ON DUPLICATE KEY UPDATE last_read_id=GREATEST(last_read_id,VALUES(last_read_id))
            """, ("conversation", conversation), ("actor", Actor), ("through", through));
        return await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    });

    internal static Task<byte[]?> AttachmentAsync(long conversation, long message) => LocalQuery.RunAsync(async db =>
    {
        using var reader = LocalQuery.Command(db, "SELECT media_content FROM wa_inbox_messages WHERE conversation_id=@thread AND id=@id",
            ("thread", conversation), ("id", message));
        return await reader.ExecuteScalarAsync().ConfigureAwait(false) as byte[];
    });

    private static string Text(DataRow row, string name) => LocalQuery.Text(row, name);
    private static long Long(DataRow row, string name) => Convert.ToInt64(row[name], CultureInfo.InvariantCulture);
}
