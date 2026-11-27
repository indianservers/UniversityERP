using System.Globalization;
using System.Text;

namespace Institute_Management_Software;

public sealed partial class StudentSupport
{
    private static string SupportField(Dictionary<string, object> fields, string name) =>
        fields.TryGetValue(name, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private void ParentSummaryClicked(object? sender, EventArgs e)
    {
        if (loading || SelectedRecord() is not SupportRecord record) return;
        using var dialog = new StudentSupportParentSummary(BuildParentSummary(record));
        dialog.ShowDialog(this);
    }

    private static string BuildParentSummary(SupportRecord record)
    {
        string Field(string name) => SupportField(record.Fields, name);
        string time = Field("start_time");
        string location = Field("location");
        var summary = new StringBuilder()
            .AppendLine(record.Title)
            .AppendLine($"{(record.Student.Length == 0 ? record.StudentId : record.Student)} · {record.Date:yyyy-MM-dd} {time.Substring(0, Math.Min(time.Length, 5))}".TrimEnd())
            .AppendLine($"Teacher: {record.Teacher} · Location: {(location.Length == 0 ? Field("mode") : location)}");

        foreach (var (label, name) in new[] { ("Summary", "parent_summary"), ("Strengths", "strengths"), ("Concerns", "concerns"), ("Next review", "next_review") })
        {
            string content = Field(name);
            if (content.Length != 0) summary.AppendLine().AppendLine(label).AppendLine(content);
        }
        summary.AppendLine().AppendLine("Agreed actions");
        if (record.Fields.TryGetValue("actions", out var raw) && raw is System.Collections.IEnumerable actions)
        {
            foreach (var action in actions.OfType<Dictionary<string, object>>())
            {
                string Value(string name) => SupportField(action, name);
                summary.AppendLine($"{Value("text")} — {Value("owner")}, due {Value("due_date")} · {Value("status")} {Value("outcome")}".TrimEnd());
            }
        }
        if (Field("acknowledged_on").Length != 0)
            summary.AppendLine().AppendLine($"Parent acknowledgement recorded by staff: {Field("acknowledged_by")} on {Field("acknowledged_on")}");
        return summary.ToString().TrimEnd();
    }

    private void CalendarClicked(object? sender, EventArgs e)
    {
        if (loading || !calendar.Enabled || SelectedRecord() is not SupportRecord record) return;
        using var dialog = new SaveFileDialog { Filter = "iCalendar (*.ics)|*.ics", FileName = $"meeting-{record.Id}.ics" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            File.WriteAllText(dialog.FileName, BuildCalendar(record, DateTime.UtcNow), new UTF8Encoding(false));
            feedback.Text = "Calendar entry saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = error.Message;
        }
    }

    private static string BuildCalendar(SupportRecord record, DateTime utcNow)
    {
        string Field(string name) => SupportField(record.Fields, name);
        string parentNotes = Field("parent_summary");
        string start = Field("start_time").Substring(0, 5).Replace(":", "");
        int duration = int.TryParse(Field("duration_minutes"), out var minutes) && minutes > 0 ? minutes : 15;
        string[] lines =
        [
            "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//School ERP//Parent Teacher Meetings//EN", "BEGIN:VEVENT",
            $"UID:student-support-{record.Id}@school.local",
            $"DTSTAMP:{utcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture)}",
            $"DTSTART:{record.Date.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}T{start}00",
            $"DURATION:PT{duration}M",
            $"SUMMARY:{EscapeCalendar(record.Title)}", $"LOCATION:{EscapeCalendar(Field("location"))}",
            $"DESCRIPTION:{EscapeCalendar(parentNotes.Length == 0 ? Field("agenda") : parentNotes)}",
            record.Status == "cancelled" ? "STATUS:CANCELLED" : "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR"
        ];

        var output = new StringBuilder();
        foreach (string line in lines)
        {
            int bytes = 0;
            for (int i = 0; i < line.Length;)
            {
                int length = i + 1 < line.Length && char.IsSurrogatePair(line, i) ? 2 : 1;
                string character = line.Substring(i, length);
                int size = Encoding.UTF8.GetByteCount(character);
                if (bytes + size > 75)
                {
                    output.Append("\r\n ");
                    bytes = 1;
                }
                output.Append(character);
                bytes += size;
                i += length;
            }
            output.Append("\r\n");
        }
        return output.ToString();
    }

    private static string EscapeCalendar(string text) => text.Replace("\\", "\\\\")
        .Replace("\r\n", "\n").Replace("\r", "\n").Replace("\n", "\\n").Replace(",", "\\,").Replace(";", "\\;");
}
