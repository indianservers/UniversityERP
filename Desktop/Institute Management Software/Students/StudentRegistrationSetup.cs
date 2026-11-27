using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal static class StudentRegistrationSetup
{
    internal sealed record Configuration(string Year, string[] Courses, Dictionary<string, string[]> Sections, string[] SeatTypes, string[] Missing);

    internal static Task<Configuration> LoadAsync() => LocalQuery.RunAsync(LoadAsync);

    internal static async Task<Configuration> LoadAsync(MySqlConnection db)
    {
        var courseRows = await LocalQuery.ReadAsync(db, """
            SELECT Course FROM primarydata_courses WHERE COALESCE(`Show`,1)=1 AND COALESCE(Course,'')<>'' ORDER BY Course
            """).ConfigureAwait(false);
        var sectionRows = await LocalQuery.ReadAsync(db, """
            SELECT Course, Section FROM primarydata_sections ORDER BY Course, Section
            """).ConfigureAwait(false);
        var yearRows = await LocalQuery.ReadAsync(db, """
            SELECT AcademicYears FROM academicyears ORDER BY AcademicYears DESC
            """).ConfigureAwait(false);
        var seatRows = await LocalQuery.ReadAsync(db, "SELECT Seattype FROM primarydata_seattype ORDER BY Seattype").ConfigureAwait(false);
        using var current = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
        string year = Convert.ToString(await current.ExecuteScalarAsync().ConfigureAwait(false))?.Trim() ?? "";
        var years = Values(yearRows.Rows.Cast<DataRow>(), "AcademicYears");
        var courses = Values(courseRows.Rows.Cast<DataRow>(), "Course");
        var sections = sectionRows.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Course").Trim())
            .ToDictionary(group => group.Key, group => Values(group, "Section"));
        var missing = new List<string>();
        if (courses.Length == 0) missing.Add("Add at least one visible class in Administration.");
        var incomplete = courses.Where(course => !sections.TryGetValue(course, out var options) || options.Length == 0).ToArray();
        if (incomplete.Length > 0) missing.Add($"Add sections for these classes: {string.Join(", ", incomplete)}.");
        if (years.Length == 0) missing.Add("Add an academic year in Administration.");
        if (year.Length == 0) missing.Add("Set the Current Academic Year in Administration.");
        else if (years.Length > 0 && !years.Contains(year)) missing.Add($"Add {year} to Academic Years or select a listed year.");
        return new Configuration(year, courses, sections, Values(seatRows.Rows.Cast<DataRow>(), "Seattype"), missing.ToArray());
    }

    private static string[] Values(IEnumerable<DataRow> rows, string column) => rows.Select(row => LocalQuery.Text(row, column).Trim())
        .Where(value => value.Length != 0).Distinct().ToArray();
}
