using System.Data;
using System.Drawing.Printing;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class StudyCertificatePrint
{
    internal sealed record Certificate(string Id, string Date, string Institute, string StudentId, string Name, string Father,
        string Admission, string Course, string Section, string Year, string Conduct, string Purpose, string Remarks);

    internal static Task<Certificate> LoadAsync(string id, string studentId) => LocalQuery.RunAsync(async db =>
    {
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT certificate_id, stud_id, stud_name, father_name, admn_no, course, section,
                   academic_year, conduct, reason, remarks, issued_at, merged_snapshot
            FROM student_certificate_log
            WHERE certificate_id=@id AND stud_id=@student AND certificate_type='study_certificate' AND status='issued'
            LIMIT 1
            """, ("@id", id), ("@student", studentId)).ConfigureAwait(false);
        if (rows.Rows.Count != 1) throw new InvalidOperationException("The issued study certificate is unavailable.");
        var row = rows.Rows[0];
        string raw = LocalQuery.Text(row, "merged_snapshot");
        Dictionary<string, object>? snapshot = null;
        if (raw.Length != 0)
        {
            try { snapshot = new JavaScriptSerializer().DeserializeObject(raw) as Dictionary<string, object>; }
            catch (ArgumentException) { throw new InvalidOperationException("The saved certificate snapshot could not be read."); }
        }
        string Saved(string key) => snapshot != null && snapshot.TryGetValue(key, out var value) ? Convert.ToString(value) ?? "" : "";
        string institute = Saved("school_name");
        string date = Saved("issue_date");
        return new Certificate(id, date.Length == 0 ? Convert.ToDateTime(row["issued_at"]).ToString("yyyy-MM-dd") : date,
            institute.Length == 0 ? "Institute" : institute, studentId, LocalQuery.Text(row, "stud_name"), LocalQuery.Text(row, "father_name"),
            LocalQuery.Text(row, "admn_no"), LocalQuery.Text(row, "course"), LocalQuery.Text(row, "section"),
            LocalQuery.Text(row, "academic_year"), LocalQuery.Text(row, "conduct"), LocalQuery.Text(row, "reason"), LocalQuery.Text(row, "remarks"));
    });

    internal static void ShowPreview(IWin32Window owner, Certificate certificate)
    {
        using var document = new PrintDocument { DocumentName = $"Study Certificate {certificate.Id}" };
        document.DefaultPageSettings.Landscape = false;
        document.DefaultPageSettings.Margins = new Margins(71, 71, 71, 71);
        var paper = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(size => size.Kind == PaperKind.A4);
        if (paper != null) document.DefaultPageSettings.PaperSize = paper;
        document.PrintPage += (_, e) => Draw(e.Graphics, e.MarginBounds, certificate);
        using var preview = new PrintPreviewDialog { Document = document, Width = 900, Height = 720 };
        preview.ShowDialog(owner);
    }

    private static void Draw(Graphics graphics, Rectangle bounds, Certificate certificate)
    {
        using var border = new Pen(Color.FromArgb(23, 32, 51), 2);
        using var ink = new SolidBrush(border.Color);
        using var title = new Font("Georgia", 21, FontStyle.Bold);
        using var heading = new Font("Georgia", 18, FontStyle.Underline);
        using var meta = new Font("Georgia", 10);
        using var centered = new StringFormat { Alignment = StringAlignment.Center };
        using var right = new StringFormat { Alignment = StringAlignment.Far };
        graphics.DrawRectangle(border, bounds.X, bounds.Y, bounds.Width - 1, bounds.Height - 1);
        var area = Rectangle.Inflate(bounds, -45, -45);
        float y = area.Top;
        void Block(string text, Font font, StringFormat? format, float after)
        {
            float height = graphics.MeasureString(text, font, area.Width).Height;
            graphics.DrawString(text, font, ink, new RectangleF(area.Left, y, area.Width, height + 4), format);
            y += height + after;
        }
        string OrDash(string value) => value.Length == 0 ? "—" : value;
        Block(certificate.Institute, title, centered, 22);
        Block("Study Certificate", heading, centered, 28);
        Block($"Certificate No: {certificate.Id}    Date: {certificate.Date}", meta, null, 33);
        string statement = $"This is to certify that {OrDash(certificate.Name)}, son/daughter of {OrDash(certificate.Father)}, " +
            $"bearing Student ID {certificate.StudentId} and Admission No {OrDash(certificate.Admission)}, " +
            $"is/was a student of {certificate.Institute} in {OrDash(certificate.Course)}" +
            (certificate.Section.Length == 0 ? "" : $", Section {certificate.Section}") +
            (certificate.Year.Length == 0 ? "" : $" during the academic year {certificate.Year}") + ".";
        string details = $"Conduct: {OrDash(certificate.Conduct)}" +
            (certificate.Purpose.Length == 0 ? "" : $"\nPurpose: {certificate.Purpose}") +
            (certificate.Remarks.Length == 0 ? "" : $"\nRemarks: {certificate.Remarks}");
        float pointSize = 13F;
        while (pointSize > 8F)
        {
            using var candidate = new Font("Georgia", pointSize);
            if (graphics.MeasureString(statement, candidate, area.Width).Height +
                graphics.MeasureString(details, candidate, area.Width).Height + 80 < area.Bottom - y) break;
            pointSize -= 0.5F;
        }
        using var body = new Font("Georgia", pointSize);
        Block(statement, body, null, 26);
        Block(details, body, null, 45);
        Block("Authorized Signature & Seal", meta, right, 0);
    }
}
