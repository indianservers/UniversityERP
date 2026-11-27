using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

internal static class CertificateIssueHistoryData
{
    internal sealed record Record(string Id, string Student, string Type, string Year, string Status, string IssuedAt);
    internal sealed record Snapshot(Dictionary<string, object> Design, Dictionary<string, string> Fields);

    internal static Task<Record[]> ListAsync(string search) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "student_certificate_log", "certificate_id").ConfigureAwait(false))
            return Array.Empty<Record>();
        using var rows = await LocalQuery.ReadAsync(db, """
            SELECT certificate_id,stud_name,certificate_type,academic_year,status,issued_at
            FROM student_certificate_log
            WHERE @search = '' OR LOCATE(@search,certificate_id) > 0 OR LOCATE(@search,stud_name) > 0
                OR LOCATE(@search,certificate_type) > 0 OR LOCATE(@search,academic_year) > 0
            ORDER BY issued_at DESC,id DESC LIMIT 100
            """, ("search", search)).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(row => new Record(LocalQuery.Text(row, "certificate_id"),
            LocalQuery.Text(row, "stud_name"), LocalQuery.Text(row, "certificate_type"), LocalQuery.Text(row, "academic_year"),
            LocalQuery.Text(row, "status"), row["issued_at"] is DateTime date ? date.ToString("g") : LocalQuery.Text(row, "issued_at"))).ToArray();
    });

    internal static Task<Snapshot> ReadAsync(string id) => LocalQuery.RunAsync(async db =>
    {
        bool hasDesign = await LocalQuery.HasColumnAsync(db, "student_certificate_log", "design_snapshot").ConfigureAwait(false);
        bool hasMerged = await LocalQuery.HasColumnAsync(db, "student_certificate_log", "merged_snapshot").ConfigureAwait(false);
        using var rows = await LocalQuery.ReadAsync(db, $"""
            SELECT {(hasDesign ? "design_snapshot" : "NULL")} AS design, {(hasMerged ? "merged_snapshot" : "NULL")} AS merged
            FROM student_certificate_log WHERE certificate_id=@id LIMIT 1
            """, ("id", id)).ConfigureAwait(false);
        if (rows.Rows.Count == 0) throw new InvalidOperationException("Certificate not found.");
        var row = rows.Rows[0];
        string design = LocalQuery.Text(row, "design"), merged = LocalQuery.Text(row, "merged");
        if (design.Length == 0 || string.Equals(design, "null", StringComparison.Ordinal))
            throw new InvalidOperationException("This legacy record has no saved design snapshot. Use its original issuance workflow.");
        var reader = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 };
        if (reader.DeserializeObject(design) is not Dictionary<string, object> document)
            throw new InvalidOperationException("The saved design snapshot is invalid.");
        if (merged.Length == 0 || reader.DeserializeObject(merged) is not Dictionary<string, object> fields)
            throw new InvalidOperationException("This certificate has no saved student data.");
        var values = fields.ToDictionary(field => field.Key,
            field => Convert.ToString(field.Value, CultureInfo.InvariantCulture) ?? "", StringComparer.Ordinal);
        return new Snapshot(document, values);
    });
}
