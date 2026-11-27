using System.Data;
using System.Globalization;
using System.IO.Compression;
using System.Text;
using ExcelDataReader;

namespace Institute_Management_Software;

internal static partial class StudentWorkbookPreview
{
    internal sealed record Result(DataTable Rows, FeeService.Registration[] Drafts);
    internal static readonly string[] Headers =
    [
        "StudCourse", "StudSection", "StudId", "StudAdmno", "StudName", "StudFatherName",
        "StudMotherName", "StudSex", "Student_Aadhar_Number", "PEN", "APAAR_Number", "Father_Aadhar_Number",
        "Mother_Aadhar_Number", "StudSecondName", "StudSurName", "Studdobst", "Studdojst", "Studbloodgroup",
        "StudFatherQualification", "StudFatherOccupation", "StudMotherQualification", "StudMotherOccupation", "StudAnnIncome", "Studmothertongue",
        "Studnationality", "Studreligion", "Studcaste", "Studcategory", "Studsubcategory", "Studresdorno",
        "StudresStreet", "Studrescity", "Studresdist", "Studresphonenumber", "StudOffdorno", "StudOffStreet",
        "StudOffcity", "StudOffdist", "StudOffphonenumber", "StudMobile", "Studemail", "Studemrgname",
        "Studemrgnamenumber", "Studemrgphysician", "Studemrgphysiciannumber", "StudFirstLang", "StudSecondLang", "Studmedium",
        "StudprevInstituteName", "StudPrevInstitueclassstudied", "Studidtmarks1", "Studidmarks2", "Studprivate", "StudHostler",
        "Studrating", "StudRemarks", "StudSeatType", "Studattexam", "StudRank", "DOL",
        "Batch", "AcademicDetailsJson", "PhotoBase64",
    ];

    private static readonly string[] Required = ["StudId", "StudAdmno", "StudName", "StudCourse", "StudSection", "StudSex"];

    internal static void SaveTemplate(string path) =>
        File.WriteAllText(path, string.Join(",", Headers) + "\n" + new string(',', Headers.Length - 1), new UTF8Encoding(false));

    internal static Task<Result> PreviewAsync(string path) => LocalQuery.RunAsync(async db =>
    {
        if (!Path.GetExtension(path).Equals(".xlsx", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Only .xlsx Excel files are supported.");
        using var stream = File.OpenRead(path);
        if (stream.Length == 0)
            throw new InvalidOperationException("Uploaded file is empty.");
        if (stream.Length > 8 * 1024 * 1024)
            throw new InvalidOperationException("Excel upload exceeds the 8 MB limit.");
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true))
        {
            const long expandedLimit = 32L * 1024 * 1024;
            long remaining = expandedLimit;
            if (archive.Entries.Count > 2000)
                throw new InvalidOperationException("Excel workbook exceeds the expanded size limit.");
            foreach (var entry in archive.Entries)
            {
                if (entry.Length > remaining)
                    throw new InvalidOperationException("Excel workbook exceeds the expanded size limit.");
                remaining -= entry.Length;
            }
        }
        stream.Position = 0;
        using var reader = ExcelReaderFactory.CreateOpenXmlReader(stream);
        if (!reader.Read()) throw new InvalidOperationException("Excel file does not contain any rows.");
        string[] header = ReadRow(reader);
        int length = Array.FindLastIndex(header, value => value.Length > 0) + 1;
        if (!header.Take(length).SequenceEqual(Headers))
            throw new InvalidOperationException("Excel headers must match exactly, in the same order.");

        var result = new DataTable();
        result.Columns.Add("Row", typeof(int));
        foreach (string name in new[] { "Status", "Student ID", "Admission No", "Name", "Class", "Section", "Errors" })
            result.Columns.Add(name);
        var studentIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var admissions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var drafts = new List<FeeService.Registration>();
        var setup = await StudentRegistrationSetup.LoadAsync(db).ConfigureAwait(false);
        if (setup.Missing.Length > 0)
            throw new InvalidOperationException(string.Join(" ", setup.Missing));
        int rowNumber = 1;
        while (reader.Read())
        {
            rowNumber++;
            string[] values = ReadRow(reader);
            if (!values.Take(Headers.Length).Any(value => value.Length != 0)) continue;
            if (result.Rows.Count >= 10000)
                throw new InvalidOperationException("Import at most 10000 student rows at a time.");
            string Value(string field)
            {
                int index = Array.IndexOf(Headers, field);
                return index < values.Length ? values[index] : "";
            }
            var errors = Required.Where(field => Value(field).Length == 0).Select(field => field + " is required.").ToList();
            string course = Value("StudCourse");
            string section = Value("StudSection");
            string? configuredCourse = setup.Courses.FirstOrDefault(value => value.Equals(course, StringComparison.OrdinalIgnoreCase));
            if (course.Length != 0 && configuredCourse == null)
                errors.Add("StudCourse must be a visible class.");
            else if (configuredCourse != null && section.Length != 0 &&
                !setup.Sections[configuredCourse].Contains(section, StringComparer.OrdinalIgnoreCase))
                errors.Add("StudSection must belong to the selected class.");
            string studentId = Value("StudId");
            string admission = Value("StudAdmno");
            if (studentId.Length != 0)
            {
                if (!studentIds.Add(studentId)) errors.Add("Duplicate StudId in this workbook.");
                using var check = LocalQuery.Command(db, "SELECT 1 FROM studfulldetails WHERE Stud_ID=@id LIMIT 1", ("@id", studentId));
                if (await check.ExecuteScalarAsync().ConfigureAwait(false) != null) errors.Add("StudId already exists in MySQL.");
                using var faculty = LocalQuery.Command(db, "SELECT 1 FROM faculty WHERE Facultyid=@id LIMIT 1", ("@id", studentId));
                if (await faculty.ExecuteScalarAsync().ConfigureAwait(false) != null) errors.Add("StudId is already used as a Faculty ID.");
            }
            if (admission.Length != 0)
            {
                if (!admissions.Add(admission)) errors.Add("Duplicate StudAdmno in this workbook.");
                using var check = LocalQuery.Command(db, "SELECT 1 FROM studfulldetails WHERE AdmnNo=@id LIMIT 1", ("@id", admission));
                if (await check.ExecuteScalarAsync().ConfigureAwait(false) != null) errors.Add("StudAdmno already exists in MySQL.");
            }
            try
            {
                var draft = BuildDraft(Value, setup.Year);
                if (errors.Count == 0) drafts.Add(draft);
            }
            catch (Exception error) when (error is FormatException or ArgumentException or InvalidOperationException or OverflowException)
            { errors.Add(error.Message); }
            result.Rows.Add(rowNumber, errors.Count == 0 ? "Ready" : "Error", studentId, admission, Value("StudName"),
                Value("StudCourse"), Value("StudSection"), string.Join(" ", errors));
        }
        return new Result(result, drafts.ToArray());
    });

    private static string[] ReadRow(IExcelDataReader reader) => Enumerable.Range(0, reader.FieldCount)
        .Select(index => reader.GetValue(index) is DateTime date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : Convert.ToString(reader.GetValue(index), CultureInfo.InvariantCulture)?.Trim() ?? "").ToArray();
}
