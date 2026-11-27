using static Institute_Management_Software.FeeUi;

namespace Institute_Management_Software;

public sealed partial class ProgressReport
{
    private static readonly (string Name, string Text)[] RemarksLibrary =
    [
        ("Custom Remarks", ""),
        ("Excellent progress", "Excellent progress. Shows strong understanding, consistent effort, and positive classroom participation."),
        ("Good performance", "Good performance. With regular revision and focused practice, the student can improve further."),
        ("Steady progress", "Steady progress observed. Needs more regular practice in the identified support areas."),
        ("Needs improvement", "Needs improvement. Parent support, daily revision, and timely homework completion are recommended."),
        ("Good participation", "Very good participation and learning attitude. Continue strengthening accuracy and presentation."),
        ("Attendance focus", "Attendance and consistency need attention. Regular presence will improve academic confidence.")
    ];

    private void RemarksPresetChanged(object? sender, EventArgs e)
    {
        if (remarksPreset.SelectedIndex > 0) remarks.Text = RemarksLibrary[remarksPreset.SelectedIndex].Text;
    }

    private void TeacherRemarksChanged(object? sender, EventArgs e)
    {
        remarksPreset.Enabled = remarks.Enabled = teacherRemarks.IsChecked;
    }

    private ReportSchool OutputSchool => reportSchool with
    {
        Teacher = Caption(leftSignature.Text, reportSchool.Teacher),
        Principal = Caption(centerSignature.Text, reportSchool.Principal),
        Guardian = Caption(rightSignature.Text, reportSchool.Guardian)
    };

    private static string Caption(string text, string fallback) =>
        string.IsNullOrWhiteSpace(text) ? fallback : text.Trim();

    private void SignatureAreaChanged(object? sender, EventArgs e) =>
        leftSignature.Enabled = centerSignature.Enabled = rightSignature.Enabled = signatureArea.IsChecked;

    private void AppendAnalytics(List<PrintTable> tables, GeneratedReport item)
    {
        var exams = item.Exams;
        if (exams.Length == 0) return;
        bool showMarks = Selected(display) != "Grades only";
        if (showMarks && termComparison.IsChecked && exams.Length > 1)
        {
            var rows = exams.Select((exam, index) => new[]
            {
                exam.Name, Share(exam.Percentage), index == 0 ? "Base exam" : Change(exam.Percentage, exams[index - 1].Percentage)
            }).ToArray();
            tables.Add(new PrintTable("Term / Exam Comparison", "Selected exam trend", ["Exam", "Student", "Change"], rows));
        }

        if (showMarks && subjectImprovement.IsChecked && exams.Length > 1)
        {
            var rows = exams.SelectMany(exam => exam.Subjects.Where(paper => paper.Status is "Pass" or "Fail" && paper.Maximum > 0)
                    .Select(paper => (Exam: exam.Name, Paper: paper)))
                .GroupBy(item => item.Paper.Name.Trim(), StringComparer.OrdinalIgnoreCase)
                .Where(group => group.Count() > 1)
                .Select(group =>
                {
                    var first = group.First();
                    var latest = group.Last();
                    return new[] { group.Key, $"{first.Paper.StudentMark:0.##} · {first.Exam}", $"{latest.Paper.StudentMark:0.##} · {latest.Exam}",
                        Change(latest.Paper.StudentMark * 100 / latest.Paper.Maximum, first.Paper.StudentMark * 100 / first.Paper.Maximum) };
                }).ToArray();
            if (rows.Length > 0)
                tables.Add(new PrintTable("Subject-wise Improvement", "First to latest selected exam with comparable marks",
                    ["Subject", "First", "Latest", "Change"], rows));
        }

        if (showMarks && topperComparison.IsChecked)
        {
            bool average = includeClassAverage.IsChecked;
            string[] columns = ["Exam", "Student", .. average ? new[] { "Class Avg" } : [], "Topper / Highest"];
            string[][] rows = exams.Select<ClasswiseExamComparison.Exam, string[]>(exam =>
                [exam.Name, Share(exam.Percentage), .. average ? new[] { Share(exam.ClassAverage) } : [], "Not available"]).ToArray();
            tables.Add(new PrintTable("Student vs Class Avg vs Topper", "Highest scores are unavailable in the report data.", columns, rows));
        }

        if (gradeDistribution.IsChecked && Selected(display) != "Marks only")
        {
            var rows = exams.SelectMany(exam => exam.Subjects)
                .GroupBy(paper => paper.Status switch
                {
                    "Incomplete" => "Missing",
                    "Absent" => "Absent",
                    "Exempt" => "Exempt",
                    _ => paper.Grade.Length == 0 ? "Not graded" : paper.Grade
                }).Select(group => new[] { group.Key, group.Count().ToString() }).ToArray();
            if (rows.Length > 0)
                tables.Add(new PrintTable("Grade Distribution", "Selected subjects", ["Grade / Status", "Count"], rows));
        }
    }

    private static string Share(decimal? value) => value.HasValue ? $"{value:0.##}%" : "—";

    private static string Change(decimal? current, decimal? previous) =>
        current.HasValue && previous.HasValue ? $"{current - previous:+0.0;-0.0;0.0} pp" : "—";

    private PrintTable BuildParentSummary(GeneratedReport item)
    {
        var lines = new List<string>();
        var exams = item.Exams;
        if (exams.Length == 0) lines.Add("No results for the selected exams.");
        bool showMarks = Selected(display) != "Grades only";
        decimal max = exams.Sum(exam => exam.Maximum);
        if (showMarks && max > 0)
        {
            decimal total = exams.Sum(exam => exam.Total);
            string overall = $"Overall: {total * 100 / max:0.0}% ({total:0.##}/{max:0.##})";
            if (includeClassAverage.IsChecked)
                overall += $"   ·   Class average: {exams.Sum(exam => (exam.ClassAverage ?? 0) * exam.Maximum) / max:0.0}%";
            lines.Add(overall);
        }
        if (IncludeAttendanceOutput && !ChartStyle)
        {
            decimal working = item.Attendance.Months.Sum(month => month.Working);
            decimal present = item.Attendance.Months.Sum(month => month.Present);
            lines.Add(working > 0
                ? $"Attendance: {present * 100 / working:0.##}% ({present:0.##} of {working:0.##} days)"
                : "Attendance: Not recorded");
        }
        var ranked = exams.Where(exam => exam.Rank.HasValue).OrderBy(exam => exam.Rank).FirstOrDefault();
        if (ranked != null) lines.Add($"Best rank: {ranked.Rank}/{ranked.ClassStrength} in {ranked.Name}");
        var papers = exams.SelectMany(exam => exam.Subjects);
        var strengths = papers.Where(paper => paper.Maximum > 0 && paper.StudentMark / paper.Maximum >= 0.8m)
            .Select(paper => paper.Name.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Take(5).ToArray();
        var support = SupportSubjects(exams);
        if (strengths.Length > 0) lines.Add("Strengths: " + string.Join(", ", strengths));
        if (support.Length > 0) lines.Add("Support areas: " + string.Join(", ", support));
        if (lines.Count == 0) lines.Add("Review the selected exam results.");
        return new PrintTable("Parent Summary", "", [], [], Notes: string.Join(Environment.NewLine, lines));
    }

    private void AppendTeacherRemarks(List<PrintTable> tables, GeneratedReport item)
    {
        if (!teacherRemarks.IsChecked) return;
        string note = remarks.Text.Trim();
        if (note.Length == 0)
        {
            var support = SupportSubjects(item.Exams);
            note = item.Exams.Length == 0 ? "No results are available for the selected exams." :
                support.Length > 0 ? $"Focus revision and practice on {string.Join(", ", support)}." :
                "Continue regular revision and practice to build on the selected exam results.";
        }
        tables.Add(new PrintTable("Teacher Remarks", "", [], [], Notes: note));
    }

    private static string[] SupportSubjects(ClasswiseExamComparison.Exam[] exams) =>
        exams.SelectMany(exam => exam.Subjects).Where(paper => paper.Status is "Fail" or "Absent" or "Incomplete")
            .Select(paper => paper.Name.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Take(5).ToArray();
}
