using System.Data;
using System.Drawing.Printing;
using System.Globalization;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class CollegeIssuedDocument
{
    private sealed record Memo(string[] Lines, Dictionary<int, string[]> Tables, HashSet<int> TableHeaders, int ClearedTableStart);

    internal static PrintDocument Create(DataRow issued)
    {
        var memo = ReadMemo(issued);
        var document = new PrintDocument { DocumentName = memo.Lines[2] };
        var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(paper => paper.Kind == PaperKind.A4);
        if (a4 != null) document.DefaultPageSettings.PaperSize = a4;
        document.DefaultPageSettings.Margins = new Margins(55, 55, 51, 51);
        int next = 0;
        int pageNumber = 0;
        document.BeginPrint += (_, _) => { next = 0; pageNumber = 0; };
        document.PrintPage += (_, page) =>
        {
            var graphics = page.Graphics;
            if (graphics == null) return;
            using var body = new Font("Arial", 10);
            using var heading = new Font("Georgia", 18, FontStyle.Bold);
            using var small = new Font("Arial", 9);
            using var bold = new Font("Arial", 9, FontStyle.Bold);
            using var ink = new SolidBrush(Color.FromArgb(25, 54, 72));
            using var fill = new SolidBrush(Color.FromArgb(233, 241, 244));
            using var rule = new Pen(Color.FromArgb(204, 218, 225));
            float y = page.MarginBounds.Top;
            if (next == 0) graphics.FillRectangle(ink, page.MarginBounds.Left, y - 5, page.MarginBounds.Width, 3);
            int pageStart = next;
            if (memo.Tables.ContainsKey(next) && !memo.TableHeaders.Contains(next))
            {
                int headerIndex = next - 1;
                while (memo.Tables.ContainsKey(headerIndex) && !memo.TableHeaders.Contains(headerIndex)) headerIndex--;
                if (memo.TableHeaders.Contains(headerIndex)) DrawRow(memo.Tables[headerIndex], true, repeat: true);
            }
            while (next < memo.Lines.Length)
            {
                if (memo.Tables.TryGetValue(next, out var cells))
                {
                    if (!DrawRow(cells, memo.TableHeaders.Contains(next), repeat: false)) break;
                    next++;
                    continue;
                }
                var font = next == 2 ? heading : body;
                string line = memo.Lines[next].Length == 0 ? " " : memo.Lines[next];
                float height = graphics.MeasureString(line, font, page.MarginBounds.Width).Height + 4;
                if (y + height > page.MarginBounds.Bottom && y > page.MarginBounds.Top) break;
                graphics.DrawString(line, font, ink, new RectangleF(page.MarginBounds.Left, y, page.MarginBounds.Width, height));
                y += height;
                next++;
            }
            graphics.DrawString($"Page {++pageNumber}", small, ink, page.MarginBounds.Right - 48, page.MarginBounds.Bottom + 8);
            page.HasMorePages = next < memo.Lines.Length;

            bool DrawRow(string[] cells, bool header, bool repeat)
            {
                var tableFont = header ? bold : small;
                float[] proportions = next >= memo.ClearedTableStart
                    ? new[] { .14f, .09f, .19f, .08f, .16f, .17f, .17f }
                    : cells.Length == 8
                    ? new[] { .09f, .24f, .10f, .09f, .10f, .10f, .12f, .16f }
                    : new[] { .10f, .28f, .10f, .12f, .11f, .13f, .16f };
                float[] widths = proportions.Select(part => part * page.MarginBounds.Width).ToArray();
                float rowHeight = cells.Select((cell, index) =>
                    graphics.MeasureString(cell.Length == 0 ? " " : cell, tableFont, Math.Max(1, (int)widths[index] - 8)).Height).Max() + 8;
                if (y + rowHeight > page.MarginBounds.Bottom && next != pageStart && !repeat) return false;
                float x = page.MarginBounds.Left;
                if (header) graphics.FillRectangle(fill, x, y, page.MarginBounds.Width, rowHeight);
                for (int column = 0; column < cells.Length; column++)
                {
                    graphics.DrawString(cells[column], tableFont, ink, new RectangleF(x + 4, y + 4, Math.Max(1, widths[column] - 8), rowHeight - 4));
                    x += widths[column];
                }
                y += rowHeight;
                graphics.DrawLine(rule, page.MarginBounds.Left, y, page.MarginBounds.Right, y);
                return true;
            }
        };
        return document;
    }

    private static Memo ReadMemo(DataRow issued)
    {
        var snapshot = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }
            .Deserialize<Dictionary<string, object>>(LocalQuery.Text(issued, "snapshot"));
        var statement = Child(snapshot, "statement") ?? throw new InvalidOperationException("The issued document is incomplete.");
        var student = Child(statement, "student");
        var terms = Children(statement, "terms").ToArray();
        string kind = Text(snapshot, "kind");
        string attemptId = Text(snapshot, "attemptId");
        var context = terms.FirstOrDefault(term => Text(term, "id") == Text(snapshot, "enrolment_id")) ?? terms.LastOrDefault();
        var attempt = terms.SelectMany(term => Children(term, "subjects"))
            .SelectMany(subject => Children(subject, "attempts")).FirstOrDefault(row => Text(row, "attempt_id") == attemptId);
        if (kind == "attempt" && attempt == null)
            throw new InvalidOperationException("The issued document has no selected attempt.");
        string title = kind switch
        {
            "regular" => Text(context, "term_type") == "annual" ? "Annual Grade Memorandum" : "Semester Grade Memorandum",
            "attempt" => $"{CultureInfo.InvariantCulture.TextInfo.ToTitleCase(Text(attempt, "attempt_type"))} Examination Memorandum",
            "consolidated" => "Consolidated Marks Memorandum",
            "provisional" => "Provisional Certificate",
            _ => throw new InvalidOperationException("This issued document type is unavailable.")
        };
        long id = Convert.ToInt64(issued["id"], CultureInfo.InvariantCulture);
        var lines = new List<string>
        {
            "Office of Examinations", Text(snapshot, "institution"), title,
            $"Document EX-{id:D7}  ·  Issued {Convert.ToDateTime(issued["issued_at"]):yyyy-MM-dd}",
            $"Student: {Text(student, "Stud_Name")}  ·  Register / Hall Ticket No.: {First(Text(context, "university_number"), Text(student, "Stud_ID"))}",
            $"Programme: {Text(context, "programme")}  ·  Regulation: {Text(context, "regulation")}  ·  Batch: {Text(context, "batch")}",
            ""
        };
        string coverage = kind switch
        {
            "provisional" => "Programme completion",
            "consolidated" => "All recorded terms",
            _ => context != null ? TermName(context) : "—"
        };
        lines.Insert(6, $"Coverage: {coverage}");
        var tables = new Dictionary<int, string[]>();
        var headers = new HashSet<int>();
        int clearedTableStart = int.MaxValue;
        void TableRow(string[] cells, bool header = false)
        {
            if (header) headers.Add(lines.Count);
            tables.Add(lines.Count, cells);
            lines.Add("");
        }
        if (kind == "provisional")
        {
            var completion = Child(snapshot, "completion");
            lines.Add($"This certifies that {Text(student, "Stud_Name")} fulfilled the approved academic requirements for {Text(completion, "programme")}.");
            lines.Add($"Completion date: {Date(completion, "completed_on")}  ·  Credits: {Text(completion, "earned_credits")}  ·  CGPA: {Text(completion, "gpa")}");
        }
        else
        {
            if (attempt != null)
                lines.Add($"Examination: {Text(attempt, "exam_name")}  ·  Published: {Date(attempt, "published_at")}  ·  Attempt: {attemptId}");
            if (kind == "consolidated")
            {
                var total = Child(statement, "cumulative");
                bool cleared = terms.All(term => Children(term, "subjects").Any() &&
                    Children(term, "subjects").All(subject => Flag(Child(Child(subject, "result"), "result_data"), "passed")));
                lines.Add($"Credits earned: {Text(total, "earned_credits")}  ·  CGPA: {(cleared ? Text(total, "gpa") : "Pending clearance")}");
            }
            foreach (var term in terms)
            {
                string period = Text(term, "term_type") == "annual" ? "Year" : "Semester";
                lines.Add($"{TermName(term)} · {Text(term, "academic_year")}");
                bool showMarks = Flag(snapshot, "showMarks");
                TableRow(showMarks
                    ? ["Code", "Course", "Marks %", "Grade", "Credits", "Earned", "Result", "Exam date"]
                    : ["Code", "Course", "Grade", "Credits", "Earned", "Result", "Exam date"], header: true);
                decimal credits = 0, earned = 0, points = 0;
                bool allPassed = true;
                foreach (var subject in Children(term, "subjects"))
                {
                    var selected = kind switch
                    {
                        "regular" => Children(subject, "attempts").FirstOrDefault(row => Text(row, "attempt_type") == "regular"),
                        "attempt" => Children(subject, "attempts").FirstOrDefault(row => Text(row, "attempt_id") == attemptId),
                        _ => Child(subject, "result")
                    };
                    var grade = Child(selected, "result_data");
                    var summaryGrade = grade;
                    if (kind == "attempt")
                    {
                        summaryGrade = Children(subject, "attempts")
                            .Where(row => string.CompareOrdinal(Text(row, "published_at"), Text(attempt, "published_at")) <= 0)
                            .Select(row => Child(row, "result_data")).Where(row => Flag(row, "passed"))
                            .OrderByDescending(row => Number(row, "points")).FirstOrDefault();
                    }
                    decimal subjectCredits = summaryGrade == null ? Number(subject, "credits") : Number(summaryGrade, "subject_credits");
                    credits += subjectCredits;
                    earned += Number(summaryGrade, "earned_credits");
                    points += subjectCredits * Number(summaryGrade, "points");
                    allPassed &= Flag(summaryGrade, "passed");
                    if (kind == "attempt" && selected == null) continue;
                    string status = grade == null ? "Pending" : Text(grade, "result_status") == "absent" ? "Absent" :
                        Flag(grade, "passed") ? "Pass" : "Fail";
                    var cells = new List<string> { Text(subject, "code"), Text(subject, "title") };
                    if (showMarks) cells.Add(First(Text(grade, "percent"), "—"));
                    cells.AddRange([First(Text(grade, "grade"), "—"),
                        First(Text(grade, "subject_credits"), Text(subject, "credits")), First(Text(grade, "earned_credits"), "—"),
                        status, Date(selected, "exam_date")]);
                    TableRow(cells.ToArray());
                }
                bool cleared = allPassed && credits > 0 && (kind != "attempt" || Flag(Child(attempt, "result_data"), "passed"));
                string gpa = cleared ? Math.Round(points / credits, 2, MidpointRounding.AwayFromZero).ToString("0.00") : "Pending clearance";
                string summary = kind == "attempt" ? $"Semester status: {(cleared ? "Cleared" : "Pending clearance")}" :
                    $"Credits earned: {earned:0.##} of {credits:0.##}";
                lines.Add($"{summary}   ·   {(period == "Year" ? "Year GPA" : "SGPA")}: {gpa}");
                lines.Add("");
            }
            if (kind == "consolidated")
            {
                var history = terms.SelectMany(term => Children(term, "subjects").SelectMany(subject =>
                {
                    var cleared = Child(subject, "result");
                    return !Flag(Child(cleared, "result_data"), "passed") ? Enumerable.Empty<string[]>() :
                        Children(subject, "attempts").Where(previous => !Flag(Child(previous, "result_data"), "passed"))
                            .Select(previous => new[] { TermName(term), Text(subject, "code"),
                                AttemptType(previous), Text(Child(previous, "result_data"), "grade"), Date(previous, "exam_date"),
                                AttemptType(cleared), Date(cleared, "exam_date") });
                })).ToArray();
                if (history.Length != 0)
                {
                    lines.Add("Previous attempts cleared");
                    clearedTableStart = lines.Count;
                    TableRow(["Term", "Code", "Previous sitting", "Grade", "Exam date", "Cleared in", "Clearance date"], header: true);
                    foreach (var row in history) TableRow(row);
                    lines.Add("");
                }
            }
            lines.Add("AB = Absent. An absent attempt carries zero earned credits. Exam dates identify the sitting.");
        }
        lines.Add("Controller of Examinations");
        return new Memo(lines.ToArray(), tables, headers, clearedTableStart);
    }

    private static Dictionary<string, object>? Child(Dictionary<string, object>? row, string key) =>
        row != null && row.TryGetValue(key, out var value) ? value as Dictionary<string, object> : null;

    private static IEnumerable<Dictionary<string, object>> Children(Dictionary<string, object>? row, string key) =>
        row != null && row.TryGetValue(key, out var value) && value is System.Collections.IEnumerable sequence
            ? sequence.OfType<Dictionary<string, object>>() : Enumerable.Empty<Dictionary<string, object>>();

    private static string Text(Dictionary<string, object>? row, string key) =>
        row != null && row.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private static bool Flag(Dictionary<string, object>? row, string key) =>
        bool.TryParse(Text(row, key), out bool value) && value;

    private static decimal Number(Dictionary<string, object>? row, string key) =>
        decimal.TryParse(Text(row, key), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal value) ? value : 0;

    private static string Date(Dictionary<string, object>? row, string key)
    {
        string value = Text(row, key);
        return value.Length >= 10 ? value.Substring(0, 10) : First(value, "—");
    }

    private static string First(string value, string fallback) => value.Length == 0 ? fallback : value;

    private static string TermName(Dictionary<string, object> term) =>
        $"{(Text(term, "term_type") == "annual" ? "Year" : "Semester")} {Text(term, "semester")}";

    private static string AttemptType(Dictionary<string, object>? attempt) =>
        CultureInfo.InvariantCulture.TextInfo.ToTitleCase(Text(attempt, "attempt_type"));
}
