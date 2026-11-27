using System.Globalization;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static partial class StudentWorkbookPreview
{
    private static FeeService.Registration BuildDraft(Func<string, string> v, string year)
    {
        if (v("StudSex") is not ("Male" or "Female"))
            throw new InvalidOperationException("StudSex must be Male or Female.");
        decimal income = v("StudAnnIncome").Length == 0 ? 0 :
            decimal.TryParse(v("StudAnnIncome"), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed)
                ? parsed : throw new InvalidOperationException("StudAnnIncome must be numeric.");
        var identity = new FeeService.Identity(v("PEN"), v("APAAR_Number"), v("Student_Aadhar_Number"), v("Father_Aadhar_Number"),
            v("Mother_Aadhar_Number"), Date(v("Studdobst"), "Studdobst"), Date(v("Studdojst"), "Studdojst"),
            v("Studbloodgroup"), v("Studidtmarks1"), v("Studidmarks2"));
        var contact = new FeeService.Contact(v("Studresdorno"), v("StudresStreet"), v("Studrescity"), v("Studresdist"), v("Studresphonenumber"),
            v("StudOffdorno"), v("StudOffStreet"), v("StudOffcity"), v("StudOffdist"), v("StudOffphonenumber"), v("StudMobile"), v("Studemail"),
            v("Studemrgname"), v("Studemrgnamenumber"), v("Studemrgphysician"), v("Studemrgphysiciannumber"));
        var family = new FeeService.Family(v("StudFatherName"), v("StudFatherQualification"), v("StudFatherOccupation"), v("StudMotherName"),
            v("StudMotherQualification"), v("StudMotherOccupation"), income.ToString(CultureInfo.CurrentCulture), v("Studnationality"),
            v("Studreligion"), v("Studcaste"), v("Studcategory"), v("Studsubcategory"), v("Studmothertongue"));
        var academic = new FeeService.Academic(v("Studmedium"), v("StudFirstLang"), v("StudSecondLang"), Number(v("Studprivate"), "Studprivate") != 0,
            v("Studattexam"), v("StudRank"), v("Batch"), v("StudprevInstituteName"), v("StudPrevInstitueclassstudied"), v("StudRemarks"),
            Number(v("Studrating"), "Studrating"), Date(v("DOL"), "DOL")?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "");
        return new FeeService.Registration(v("StudId"), v("StudAdmno"), v("StudName"), v("StudSecondName"), v("StudSurName"), v("StudSex"),
            v("StudCourse"), v("StudSection"), year, v("StudSeatType"), Number(v("StudHostler"), "StudHostler") != 0,
            identity, contact, family, academic, Qualifications(v("AcademicDetailsJson")), Photo(v("PhotoBase64")), new StudentEditData.Insurance(null, null));
    }

    private static int Number(string value, string column) => value.ToLowerInvariant() switch
    {
        "" or "false" or "no" or "n" => 0,
        "true" or "yes" or "y" => 1,
        _ when decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal number) => checked((int)number),
        _ => throw new InvalidOperationException($"{column} must be numeric.")
    };

    private static DateTime? Date(string value, string column)
    {
        if (value.Length == 0) return null;
        if (double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out double serial))
        {
            if (serial <= 0) return null;
            if (serial < 2958466) return DateTime.FromOADate(serial).Date;
        }
        if (DateTime.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) return date.Date;
        throw new InvalidOperationException($"{column} must be an Excel date or an ISO date.");
    }

    private static StudentEditData.Qualification[] Qualifications(string value)
    {
        if (value.Length == 0) return [];
        try
        {
            if (new JavaScriptSerializer().DeserializeObject(value) is object[] rows &&
                rows.All(row => row is Dictionary<string, object>))
            {
                return rows.Cast<Dictionary<string, object>>().Select(row =>
                {
                    string Get(string key) => row.TryGetValue(key, out var item) ? Convert.ToString(item, CultureInfo.InvariantCulture) ?? "" : "";
                    return new StudentEditData.Qualification(Get("Qualification"), Get("Board"), Get("YearOfPassing"), Get("TotalMarks"), Get("ClassObtained"));
                }).ToArray();
            }
        }
        catch (ArgumentException) { throw new InvalidOperationException("AcademicDetailsJson is invalid JSON."); }
        throw new InvalidOperationException("AcademicDetailsJson must contain an array of qualification objects.");
    }

    private static byte[]? Photo(string value)
    {
        if (value.Length == 0) return null;
        int comma = value.StartsWith("data:", StringComparison.OrdinalIgnoreCase) ? value.IndexOf(',') : -1;
        byte[] bytes;
        try { bytes = Convert.FromBase64String(value.Substring(comma + 1)); }
        catch (FormatException) { throw new InvalidOperationException("PhotoBase64 is invalid."); }
        if (bytes.Length > 2 * 1024 * 1024) throw new InvalidOperationException("PhotoBase64 exceeds 2 MB.");
        using var preview = StudentPhotoImage.Decode(bytes);
        if (preview == null) throw new InvalidOperationException("PhotoBase64 is not a readable photo.");
        return bytes;
    }
}
