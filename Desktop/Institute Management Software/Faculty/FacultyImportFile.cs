using System.Globalization;
using System.Text.RegularExpressions;
using ExcelDataReader;
using Microsoft.VisualBasic.FileIO;

namespace Institute_Management_Software;

internal static class FacultyImportFile
{
    private static readonly Dictionary<string, string> Aliases = new()
    {
        ["facultyid"]="faculty_id", ["id"]="faculty_id", ["firstname"]="first_name",
        ["faculty_name"]="first_name", ["name"]="first_name", ["lastname"]="last_name",
        ["surname"]="last_name", ["highest_qualification"]="qualification", ["date_of_birth"]="dob",
        ["date_of_joining"]="doj", ["mobile"]="mobile_no", ["mobileno"]="mobile_no",
        ["type"]="teaching_nonteaching", ["subject"]="primary_subject",
        ["aadhaar"]="aadhaar_no", ["pan"]="pan_no"
    };

    internal const string Template = "faculty_id,first_name,last_name,designation,department,qualification,experience,gender,dob,doj,mobile_no,email,teaching_nonteaching,employment_type,primary_subject\r\n" +
        "\"FAC0001\",\"First\",\"Last\",\"Teacher\",\"Academics\",\"M.Sc\",\"5 years\",\"Female\",\"1990-01-01\",\"2024-06-01\",\"9999999999\",\"faculty@example.com\",\"Teaching\",\"Permanent\",\"Mathematics\"\r\n";

    internal static FacultyImportData.Entry[] Read(string path)
    {
        IEnumerable<string[]> raw = Path.GetExtension(path).Equals(".csv", StringComparison.OrdinalIgnoreCase)
            ? CsvRows(path) : WorkbookRows(path);
        using var records = raw.Where(fields => fields.Any(value => !string.IsNullOrWhiteSpace(value))).GetEnumerator();
        if (!records.MoveNext()) return Array.Empty<FacultyImportData.Entry>();
        string[] headers = records.Current.Select(value =>
        {
            var key = Regex.Replace(value.Trim().ToLowerInvariant(), @"[^a-z0-9]+", "_").Trim('_');
            return Aliases.TryGetValue(key, out string mapped) ? mapped : key;
        }).ToArray();
        var entries = new List<FacultyImportData.Entry>();
        while (records.MoveNext())
        {
            var values = new Dictionary<string, string>();
            for (int i = 0; i < headers.Length; i++)
                if (headers[i].Length > 0)
                    values[headers[i]] = i < records.Current.Length ? records.Current[i].Trim() : "";
            entries.Add(new FacultyImportData.Entry(entries.Count + 1, values));
        }
        return entries.ToArray();
    }

    private static IEnumerable<string[]> CsvRows(string path)
    {
        using var parser = new TextFieldParser(path) { HasFieldsEnclosedInQuotes = true };
        parser.SetDelimiters(",");
        while (!parser.EndOfData)
            yield return parser.ReadFields() ?? Array.Empty<string>();
    }

    private static IEnumerable<string[]> WorkbookRows(string path)
    {
        using var stream = File.OpenRead(path);
        using var reader = ExcelReaderFactory.CreateReader(stream);
        while (reader.Read())
            yield return Enumerable.Range(0, reader.FieldCount).Select(i => reader.GetValue(i) switch
            {
                DateTime date => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                object value => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "",
                _ => ""
            }).ToArray();
    }
}
