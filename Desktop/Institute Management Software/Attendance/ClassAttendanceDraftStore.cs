using System.Globalization;
using System.Web.Script.Serialization;
using static Institute_Management_Software.ClassAttendanceData;

namespace Institute_Management_Software;

internal static class ClassAttendanceDraftStore
{
    internal sealed class SavedDraft
    {
        public SavedDraft() { }
        public string Revision { get; set; } = "";
        public DateTime SavedAt { get; set; }
        public DateTime? SelectedDate { get; set; }
        public string? SelectedDay { get; set; }
        internal DateTime? CalendarDate => ReadDay(SelectedDay, SelectedDate);
        public bool MonthlyView { get; set; }
        public Entry[] Entries { get; set; } = [];
        public EditorDraft? Editor { get; set; }
    }

    internal sealed class EditorDraft
    {
        public EditorDraft() { }
        public string Day { get; set; } = "";
        public string Course { get; set; } = "";
        public string Section { get; set; } = "";
        public string[] Fields { get; set; } = [];
    }

    internal sealed class Entry
    {
        public Entry() { }
        public string Course { get; set; } = "";
        public string Section { get; set; } = "";
        public DateTime? Period { get; set; }
        public string? CalendarDay { get; set; }
        public bool IsMonthly { get; set; }
        public bool Restore { get; set; }
        public string Status { get; set; } = "";
        public decimal? Hours { get; set; }
        public int? Periods { get; set; }
        public string Note { get; set; } = "";
        public string HolidayType { get; set; } = "Institute";
        public string? Start { get; set; }
        public string? End { get; set; }
        public decimal Working { get; set; }
        public decimal? Holidays { get; set; }
        public string Source { get; set; } = "";

        internal static Entry From(DateChange change) => new()
        {
            Course = change.Scope.Course, Section = change.Scope.Section, CalendarDay = FormatDay(change.Date), Restore = change.Restore,
            Status = change.Value.Status, Hours = change.Value.Hours, Periods = change.Value.Periods, Note = change.Value.Note,
            HolidayType = change.Value.HolidayType, Start = change.Value.Start, End = change.Value.End
        };

        internal static Entry From(MonthChange change) => new()
        {
            IsMonthly = true, Course = change.Scope.Course, Section = change.Scope.Section, CalendarDay = FormatDay(change.Month),
            Restore = change.Restore, Working = change.Value.Working, Holidays = change.Value.Holidays,
            Hours = change.Value.Hours, Source = change.Value.Source, Note = change.Value.Review
        };

        internal Scope Scope => new(Course, Section);
        internal DateTime Date => ReadDay(CalendarDay, Period) ?? throw new FormatException("A recovered draft entry has no date.");
        internal DateChange ToDate() => new(Scope, Date, new DateValue(Status, Hours, Periods, Note, HolidayType, Start, End), Restore);
        internal MonthChange ToMonth() => new(Scope, MonthOf(Date), new MonthValue(Working, Holidays, Hours, Source, Note), Restore);
    }

    internal static string FormatDay(DateTime value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static DateTime? ReadDay(string? value, DateTime? legacy) =>
        value != null ? DateTime.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture)
        : legacy is DateTime date ? (date.Kind == DateTimeKind.Utc ? date.ToLocalTime() : date).Date : null;

    internal static string? PathFor(string year)
    {
        string? scope = WorkspacePreferences.CurrentScope();
        if (scope == null) return null;
        string period = SchoolMonths(year)[0].ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture);
        return Path.Combine(Path.GetDirectoryName(scope)!, "ClassAttendance", $"{Path.GetFileNameWithoutExtension(scope)}-{period}.json");
    }

    internal static SavedDraft? Load(string path) => File.Exists(path)
        ? Serializer().Deserialize<SavedDraft>(File.ReadAllText(path)) : null;

    internal static void Save(string path, SavedDraft draft)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temporary, Serializer().Serialize(draft));
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
        }
        finally { File.Delete(temporary); }
    }

    private static JavaScriptSerializer Serializer() => new() { MaxJsonLength = int.MaxValue };
}
