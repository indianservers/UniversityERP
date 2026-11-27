using System.Data;
using System.Text.RegularExpressions;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static partial class FacultyRegistrationData
{
    internal sealed record Profile(string Id, FacultyManagementData.CoreProfile Core, string BirthDate,
        string BloodGroup, string MaritalStatus, string ReportingTo, bool Active, string AlternateMobile,
        string CurrentAddress, string PermanentAddress, string City, string State, string PostalCode, string Country,
        string PrimarySubject, string SecondarySubject, string Specialization, string Biography, string Website,
        Dictionary<string, string> Academic, Education[] EducationRecords, WorkHistory[] WorkHistoryRecords,
        Publication[] Publications, Credential[] Credentials, Skill[] Skills);

    internal sealed record Choices(string[] Departments, string[] Designations, string[] Qualifications, string[] Subjects);
    internal sealed record Skill(string Name, string Category, string Level, string Years, string Notes);

    internal static Task<Choices> LoadChoicesAsync() => RunAsync(async db =>
    {
        var faculty = await ReadAsync(db, "SELECT DISTINCT department, Designation, Qualification FROM faculty").ConfigureAwait(false);
        var subjects = await HasColumnAsync(db, "faculty_profile_extended", "PrimarySubject").ConfigureAwait(false)
            ? await ReadAsync(db, "SELECT DISTINCT PrimarySubject FROM faculty_profile_extended").ConfigureAwait(false)
            : new DataTable();
        var rows = faculty.Rows.Cast<DataRow>();
        return new Choices(
            Distinct(rows.Select(row => Text(row, "department"))),
            Distinct(rows.Select(row => Text(row, "Designation"))),
            Distinct(rows.Select(row => Text(row, "Qualification"))),
            Distinct(subjects.Rows.Cast<DataRow>().Select(row => Text(row, "PrimarySubject"))));
    });

    internal static Task<string> CreateAsync(Profile profile) => RunAsync(async db =>
    {
        var core = profile.Core;
        if (core.Qualification.Length == 0)
            core = core with { Qualification = HighestQualification(profile.EducationRecords) };
        if (profile.WorkHistoryRecords.Length > 0)
            core = core with { Experience = ExperienceYears(profile.WorkHistoryRecords, DateTime.Today) };
        FacultyManagementData.ValidateCore(core);
        await FacultyImportData.EnsureExtendedAsync(db).ConfigureAwait(false);
        await EnsureAcademicColumnAsync(db).ConfigureAwait(false);
        if (profile.EducationRecords.Length > 0)
            await EnsureEducationTableAsync(db).ConfigureAwait(false);
        if (profile.Publications.Length > 0)
            await EnsurePublicationTableAsync(db).ConfigureAwait(false);
        bool hasStudentRegistry = await HasColumnAsync(db, "studfulldetails", "Stud_ID").ConfigureAwait(false);
        using var tx = db.BeginTransaction(IsolationLevel.Serializable);

        using (var conflict = Command(db, "SELECT Facultyid FROM faculty WHERE Facultyid=@id FOR UPDATE", ("@id", profile.Id)))
        {
            conflict.Transaction = tx;
            if (await conflict.ExecuteScalarAsync().ConfigureAwait(false) is not null)
                throw new InvalidOperationException("Faculty ID already exists.");
        }

        if (hasStudentRegistry)
        {
            using var conflict = Command(db, "SELECT Stud_ID FROM studfulldetails WHERE Stud_ID=@id FOR UPDATE", ("@id", profile.Id));
            conflict.Transaction = tx;
            if (await conflict.ExecuteScalarAsync().ConfigureAwait(false) is not null)
                throw new InvalidOperationException($"Faculty ID {profile.Id} is already used as a Student ID.");
        }
        await FacultyManagementData.EnsureUniqueCoreAsync(db, tx, null, core, normalizeMobile: true).ConfigureAwait(false);

        await ExecuteAsync(db, tx, """
            INSERT INTO faculty (Facultyid, Faculty_Name, Last_Name, Designation, department, Qualification, Experience,
                Gender, DOB, doj, MobileNo, website, Teaching_Nonteaching, BloodGroup, Employment_Type, Remarks, email, Active)
            VALUES (@id, @first, @last, @designation, @department, @qualification, @experience, @gender, @dob, @joined,
                @mobile, @website, @type, @blood, @employment, @bio, @email, @active)
            """,
            ("@id", profile.Id), ("@first", core.FirstName), ("@last", Blank(core.LastName)), ("@designation", core.Designation),
            ("@department", core.Department), ("@qualification", Blank(core.Qualification)), ("@experience", Blank(core.Experience)),
            ("@gender", Blank(core.Gender)), ("@dob", Blank(profile.BirthDate)), ("@joined", Blank(core.JoiningDate)),
            ("@mobile", core.Mobile), ("@website", Blank(profile.Website)),
            ("@type", core.FacultyType), ("@blood", Blank(profile.BloodGroup)), ("@employment", Blank(core.Employment)),
            ("@bio", Blank(profile.Biography)), ("@email", core.Email), ("@active", profile.Active ? 1 : 0)).ConfigureAwait(false);

        string academic = SerializeAcademic(profile);
        await ExecuteAsync(db, tx, """
            INSERT INTO faculty_profile_extended (FacultyID, MaritalStatus, AlternateMobile, CurrentAddress, PermanentAddress,
                City, State, Pincode, Country, ReportingTo, SubjectSpecialization, PrimarySubject, SecondarySubject, AcademicData)
            VALUES (@id, @marital, @alternate, @current, @permanent, @city, @state, @postal, @country,
                @reporting, @specialization, @primary, @secondary, @academic)
            """, ("@id", profile.Id), ("@marital", Blank(profile.MaritalStatus)), ("@alternate", Blank(profile.AlternateMobile)),
            ("@current", Blank(profile.CurrentAddress)), ("@permanent", Blank(profile.PermanentAddress)),
            ("@city", Blank(profile.City)), ("@state", Blank(profile.State)), ("@postal", Blank(profile.PostalCode)),
            ("@country", Blank(profile.Country)), ("@reporting", Blank(profile.ReportingTo)),
            ("@specialization", Blank(profile.Specialization)), ("@primary", Blank(profile.PrimarySubject)),
            ("@secondary", Blank(profile.SecondarySubject)), ("@academic", academic)).ConfigureAwait(false);
        await InsertEducationAsync(db, tx, profile.Id, profile.EducationRecords).ConfigureAwait(false);
        await InsertPublicationsAsync(db, tx, profile.Id, profile.Publications).ConfigureAwait(false);
        tx.Commit();
        return profile.Id;
    });

    internal static bool IsEmail(string value) => Regex.IsMatch(value, @"\A[^\s@]+@[^\s@]+\.[^\s@]+\z");

    internal static bool IsPhone(string value, string country)
    {
        string compact = Regex.Replace(value, @"[\s()-]", "");
        return Regex.IsMatch(compact, country == "India" ? @"\A(?:\+91|91)?[6-9][0-9]{9}\z" : @"\A\+?[0-9]{7,15}\z");
    }

    internal static bool IsWebAddress(string value) => Regex.IsMatch(value, @"\Ahttps?://\S+\z", RegexOptions.IgnoreCase);

    private static string[] Distinct(IEnumerable<string> values) => values.Where(value => value.Length > 0)
        .Distinct(StringComparer.CurrentCultureIgnoreCase).OrderBy(value => value, StringComparer.CurrentCultureIgnoreCase).ToArray();

    private static object Blank(string value) => value.Length == 0 ? DBNull.Value : value;

    private static async Task EnsureAcademicColumnAsync(MySqlConnection db)
    {
        if (await HasColumnAsync(db, "faculty_profile_extended", "AcademicData").ConfigureAwait(false))
            return;
        using var migration = Command(db, "ALTER TABLE faculty_profile_extended ADD COLUMN AcademicData LONGTEXT CHARACTER SET utf8mb4 NULL");
        try
        {
            await migration.ExecuteNonQueryAsync().ConfigureAwait(false);
        }
        catch (MySqlException ex) when (ex.Number == 1060)
        {
            // Another desktop session completed the same migration.
        }
    }

    private static async Task ExecuteAsync(MySqlConnection db, MySqlTransaction tx, string sql, params (string, object)[] values)
    {
        using var command = Command(db, sql, values);
        command.Transaction = tx;
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
