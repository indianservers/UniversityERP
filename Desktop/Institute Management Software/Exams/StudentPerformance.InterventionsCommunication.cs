using System.Globalization;
using static Institute_Management_Software.MegaCommunicationData;

namespace Institute_Management_Software;

public sealed partial class StudentPerformanceInterventionView
{
    private async void ReviewParentMessageClicked(object? sender, EventArgs e) => await RunAsync(async scope =>
    {
        var latest = exams.Last();
        var parent = await LoadPerformanceParentAsync(scope, latest.Name);
        if (!IsCurrent(scope)) return;
        if (parent == null || parent is { Username.Length: 0, Mobile.Length: 0, Email.Length: 0 })
            throw new InvalidOperationException("No registered parent contact is available for this assessment.");

        var lines = new List<string>
        {
            $"Academic performance summary: {studentName}",
            $"Academic year: {scope.Year}. Selected exams: {string.Join(", ", exams.Select(exam => exam.Name))}."
        };
        static string Format(decimal? number) => number?.ToString("0.0", CultureInfo.InvariantCulture) ?? "—";
        lines.AddRange(exams.Select(exam => $"{exam.Name}: {Format(exam.Score)}{(exam.Score.HasValue ? "%" : "")}" +
            (exam.Incomplete ? " (partial recorded marks)" : "")));
        var scores = exams.Where(exam => exam.Score.HasValue).Select(exam => exam.Score).ToArray();
        decimal? delta = scores.Length > 1 ? scores.Last() - scores.First() : null;
        lines.Add($"Change: {Format(delta)} percentage points.");
        if (Goal?.Plan is { } goal)
            lines.Add($"Goal: {goal.overall_target.ToString("0.##", CultureInfo.InvariantCulture)}% in {goal.target_exam}; review {goal.review_date}.");
        lines.AddRange(tasks.Where(task => task.Plan?.kind != "goal").Select(task =>
            $"{task.Title}: {task.Status}; due {(task.Due.Length == 0 ? "not set" : task.Due)}."));

        string message = string.Join(Environment.NewLine, lines);
        using var dialog = new StudentPerformanceParentMessage(scope, studentName, latest.Name, parent, message);
        if (dialog.ShowDialog(this) == DialogResult.OK && IsCurrent(scope)) feedback.Text = "Saved one parent draft in Message Queue.";
    });
}
