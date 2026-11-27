using static Institute_Management_Software.HallTicketsData;

namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    private Func<Graphics, Dictionary<string, object>, float, bool>? paintHallTicketBinding;

    internal static void DrawHallTicket(Graphics graphics, RectangleF area, HallTicketDesign design, int page, Ticket ticket, School school,
        HallTicketsOutput.Options options)
    {
        using var renderer = new CertificateTemplatePreview();
        if (!renderer.LoadDesign(design.Name, design.WithTimetable(ticket.Subjects.Length), null, "hall ticket", design.Id, true))
            throw new InvalidOperationException("This Hall Ticket design could not be loaded.");
        var fields = new Dictionary<string, string>
        {
            ["name"] = ticket.Student.Name, ["student_id"] = ticket.Student.Id, ["father_name"] = ticket.Student.Father,
            ["roll_no"] = ticket.Seat, ["admission_no"] = ticket.Student.Id, ["course"] = ticket.Course,
            ["section"] = ticket.Student.Section, ["academic_year"] = ticket.Year,
            ["school_name"] = school.Name, ["school_address"] = school.Address,
            ["exam_name"] = ticket.Exam, ["hall_ticket_number"] = ticket.Number, ["seat_number"] = ticket.Seat,
            ["exam_center"] = ticket.Centre,
            ["exam_timetable"] = string.Join("\n", ticket.Subjects.Select(subject =>
                $"{subject.Name}   |   {(subject.Date.Length == 0 ? "Not set" : subject.Date)}   |   {subject.From} \u2013 {EndTime(subject)}")),
            ["instructions"] = options.Instructions ? ticket.Instructions.Length == 0 ? "No additional instructions configured."
                : string.Join("\n", ticket.Instructions) : ""
        };
        for (int index = 0; index < 20; index++)
        {
            var row = ticket.Subjects.ElementAtOrDefault(index);
            char suffix = (char)('a' + index);
            fields[$"subject_{suffix}"] = row?.Name ?? "";
            fields[$"date_{suffix}"] = row?.Date ?? "";
            fields[$"start_{suffix}"] = row?.From ?? "";
            fields[$"end_{suffix}"] = row == null ? "" : EndTime(row);
        }
        renderer.mergedFields = fields;
        renderer.paintHallTicketBinding = (canvas, item, width) =>
        {
            if (width <= 0) width = 100;
            string text = Value(item, "text").Trim();
            if (text.StartsWith("{{", StringComparison.Ordinal) && text.EndsWith("}}", StringComparison.Ordinal))
                text = text.Substring(2, text.Length - 4).Trim();
            else return false;
            switch (text)
            {
                case "student_photo":
                    if (options.Photo) DrawImage(canvas, ticket.Student.Photo, width, width * 1.3f);
                    return true;
                case "school_logo":
                    DrawImage(canvas, school.Logo, width, width);
                    return true;
                case "qr_code":
                    if (options.Qr) HallTicketQr.Draw(canvas, new RectangleF(0, 0, width, width), ticket, school, studio: true);
                    return true;
                default:
                    return false;
            }
        };
        renderer.DrawPage(graphics, page, area);

        static string EndTime(Subject subject) => subject.To.Length != 0 ? subject.To : subject.Timing;
    }
}
