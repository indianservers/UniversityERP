using System.Globalization;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static partial class FacultyRegistrationData
{
    internal sealed record Education(string Degree, string Specialization, string Board, string College,
        string StartYear, string CompletionYear, string Grade, string Percentage, string StudyMode,
        string CertificateNumber, bool InProgress);

    private static string SerializeAcademic(Profile profile)
    {
        var academic = profile.Academic.ToDictionary(item => item.Key, item => (object)item.Value);
        var details = new Dictionary<string, object>();
        foreach (var row in profile.EducationRecords)
        {
            details[$"{row.Degree}|{row.Board}|{row.CompletionYear}"] = new
            {
                qualify_exam = row.Degree, specialization = row.Specialization, board_institute = row.Board,
                institution = row.College, start_year = row.StartYear, year_of_passing = row.CompletionYear,
                class_division = row.Grade, percentage = row.Percentage, study_mode = row.StudyMode,
                certificate_number = row.CertificateNumber, in_progress = row.InProgress
            };
        }
        academic["education_details"] = details;
        academic["publication_details"] = PublicationMetadata(profile.Publications);
        academic["credentials"] = CredentialMetadata(profile.Credentials);
        academic["skills"] = profile.Skills.Select(row => new
        {
            name = row.Name, category = row.Category, level = row.Level, years = row.Years, notes = row.Notes
        }).ToArray();
        academic["experience_records"] = profile.WorkHistoryRecords.Select(row => new
        {
            organization = row.Organization, designation = row.Designation, department = row.Department,
            start_date = row.Start, end_date = row.End, current = row.Current, engagement = row.Engagement,
            subjects = row.Subjects, responsibilities = row.Responsibilities, achievements = row.Achievements
        }).ToArray();
        return new JavaScriptSerializer().Serialize(academic);
    }

    private static async Task EnsureEducationTableAsync(MySqlConnection db)
    {
        if (await HasColumnAsync(db, "facultyacademicdetails", "ID").ConfigureAwait(false))
            return;
        using var migration = Command(db, """
            CREATE TABLE IF NOT EXISTS facultyacademicdetails (
                ID VARCHAR(45) NOT NULL PRIMARY KEY, Faculty_ID VARCHAR(45),
                Qualify_Exam VARCHAR(45), Year_Of_Passing VARCHAR(45), Board_Institute VARCHAR(45),
                Class_Division VARCHAR(45), Percentage VARCHAR(45)
            ) ENGINE=InnoDB DEFAULT CHARSET=latin1
            """);
        await migration.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task InsertEducationAsync(MySqlConnection db, MySqlTransaction tx, string facultyId, Education[] records)
    {
        foreach (var row in records)
        {
            string key = $"{facultyId.Substring(0, Math.Min(20, facultyId.Length))}-{Guid.NewGuid().ToString("N").Substring(0, 20)}";
            await ExecuteAsync(db, tx, """
                INSERT INTO facultyacademicdetails (ID, Faculty_ID, Qualify_Exam, Year_Of_Passing, Board_Institute, Class_Division, Percentage)
                VALUES (@key, @faculty, @degree, @year, @board, @grade, @percentage)
                """, ("@key", key), ("@faculty", facultyId), ("@degree", row.Degree),
                ("@year", Blank(row.CompletionYear)), ("@board", Blank(row.Board)), ("@grade", Blank(row.Grade)),
                ("@percentage", Blank(row.Percentage))).ConfigureAwait(false);
        }
    }

    private static string HighestQualification(Education[] rows) => rows
        .Where(row => !row.InProgress)
        .OrderByDescending(row => RankQualification(row.Degree))
        .ThenByDescending(row => int.TryParse(row.CompletionYear, NumberStyles.None, CultureInfo.InvariantCulture, out int year) ? year : 0)
        .FirstOrDefault()?.Degree ?? "";

    private static int RankQualification(string value)
    {
        string name = Regex.Replace(value, @"[.\s]", "").ToLowerInvariant();
        if (Regex.IsMatch(name, "phd|doctor")) return 5;
        if (name.Contains("mphil")) return 4;
        if (Regex.IsMatch(name, "^(mtech|me|msc|ma|mba|med|master)")) return 3;
        return Regex.IsMatch(name, "^(btech|be|bsc|ba|bcom|bed|bachelor)") ? 2 : 1;
    }

    internal static string? EducationError(Education row)
    {
        if (row.Degree.Length == 0) return "Degree / Qualification is required.";
        if (!ValidYear(row.StartYear, out int start) || !ValidYear(row.CompletionYear, out int end))
            return "Enter a whole start or completion year.";
        if (start > 0 && end > 0 && start > end)
            return "Completion year must follow start year.";
        if (row.Percentage.Length > 0 &&
            (!decimal.TryParse(row.Percentage, NumberStyles.Number, CultureInfo.InvariantCulture, out decimal percentage) || percentage is < 0 or > 100))
            return "Enter a percentage between 0 and 100.";
        return null;
    }

    private static bool ValidYear(string value, out int year)
    {
        year = 0;
        return value.Length == 0 || int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out year) && year > 0;
    }
}
