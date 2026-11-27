using System.Globalization;

namespace Institute_Management_Software;

internal static partial class FacultyRegistrationData
{
    internal sealed record WorkHistory(string Organization, string Designation, string Department,
        string Start, string End, bool Current, string Engagement, string Subjects, string Responsibilities,
        string Achievements);

    internal static string? ValidateExperience(WorkHistory row, DateTime today)
    {
        if (row.Organization.Length == 0) return "Organization / Institution is required.";
        if (row.Designation.Length == 0) return "Designation is required.";
        if (!DateTime.TryParseExact(row.Start, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start))
            return "Start Date is required.";
        if (row.Current)
            return start <= today ? null : "Choose a valid start date.";
        if (!DateTime.TryParseExact(row.End, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) ||
            start > end || start > today)
            return "Choose a valid start and end date.";
        return null;
    }

    internal static string ExperienceYears(IEnumerable<WorkHistory> records, DateTime today)
    {
        var periods = records.Select(row =>
            (Start: DateTime.ParseExact(row.Start, "yyyy-MM-dd", CultureInfo.InvariantCulture),
             End: row.Current ? today : DateTime.ParseExact(row.End, "yyyy-MM-dd", CultureInfo.InvariantCulture)))
            .OrderBy(row => row.Start);
        DateTime? from = null;
        DateTime through = default;
        double days = 0;
        foreach (var period in periods)
        {
            if (from.HasValue && period.Start > through)
            {
                days += (through - from.Value).TotalDays;
                from = null;
            }
            from ??= period.Start;
            if (period.End > through)
                through = period.End;
        }
        if (from.HasValue)
            days += (through - from.Value).TotalDays;
        return Math.Round(days / 365.25, 1, MidpointRounding.AwayFromZero).ToString("0.#", CultureInfo.InvariantCulture);
    }
}
