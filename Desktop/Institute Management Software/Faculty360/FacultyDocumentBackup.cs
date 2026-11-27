using System.Data;
using System.Globalization;
using System.IO.Compression;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyDocumentBackup
{
    internal static string SafeName(string value, string fallback)
    {
        string name = Regex.Replace(value.Trim(), "[^A-Za-z0-9._-]+", "-").Trim('.', '-');
        return name.Length == 0 ? fallback : name.Substring(0, Math.Min(name.Length, 120));
    }

    internal static async Task<int> ExportAsync(string facultyId, string path)
    {
        string temporary = Path.Combine(Path.GetDirectoryName(path)!, $".faculty-backup-{Guid.NewGuid():N}.tmp");
        try
        {
            int count = await RunAsync(async db =>
            {
                using var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                using var archive = new ZipArchive(stream, ZipArchiveMode.Create);
                var records = new Dictionary<int, Dictionary<string, object?>>();
                var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
                if (await HasColumnAsync(db, "faculty_document_vault", "FacultyID").ConfigureAwait(false))
                {
                    bool hasVersions = await HasColumnAsync(db, "faculty_document_versions", "DocumentID").ConfigureAwait(false);
                    using var snapshot = db.BeginTransaction(IsolationLevel.RepeatableRead);
                    using (var command = Command(db, """
                        SELECT d.*,TRIM(CONCAT_WS(' ',f.Faculty_Name,f.Last_Name)) AS FacultyName,
                               f.department AS FacultyDepartment,f.Designation AS FacultyDesignation
                        FROM faculty_document_vault d LEFT JOIN faculty f ON f.Facultyid=d.FacultyID
                        WHERE @faculty='' OR d.FacultyID=@faculty ORDER BY d.FacultyID,d.DocumentType,d.id
                        """, ("faculty", facultyId)))
                    {
                        command.Transaction = snapshot;
                        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
                        var columns = Columns(reader);
                        while (await reader.ReadAsync().ConfigureAwait(false))
                        {
                            object? Get(string column) => Value(reader, columns, column);
                            int id = Convert.ToInt32(Get("id"));
                            string certificate = $"FCERT-{id:D5}";
                            string folder = SafeName(Convert.ToString(Get("FacultyID")) ?? "", "unknown-faculty");
                            string name = SafeName(Convert.ToString(Get("FileName")) ?? "", $"document-{id}");
                            string entry = $"files/{folder}/{certificate}-{name}";
                            WriteFile(archive, entry, Get("ActualFile") as byte[]);
                            string history = Convert.ToString(Get("HistoryJSON")) ?? "";
                            records.Add(id, new Dictionary<string, object?>
                            {
                                ["certificate_id"] = certificate, ["original_db_id"] = id, ["faculty_id"] = Get("FacultyID"),
                                ["faculty_name"] = Get("FacultyName"), ["department"] = Get("FacultyDepartment"),
                                ["designation"] = Get("FacultyDesignation"), ["document_type"] = Get("DocumentType"),
                                ["title"] = Get("Title"), ["file_name"] = Get("FileName"),
                                ["mime_type"] = Get("MimeType") ?? "application/octet-stream", ["file_size"] = Get("FileSize") ?? 0,
                                ["issue_date"] = Value(reader, columns, "IssueDate", dateOnly: true),
                                ["expiry_date"] = Value(reader, columns, "ExpiryDate", dateOnly: true),
                                ["renewal_reminder_date"] = Value(reader, columns, "RenewalReminderDate", dateOnly: true),
                                ["remarks"] = Get("Remarks"),
                                ["uploaded_by"] = Get("UploadedBy"), ["uploaded_on"] = Get("UploadedOn"),
                                ["verification_status"] = Get("VerificationStatus") ?? "Pending", ["verified_by"] = Get("VerifiedBy"),
                                ["updated_on"] = Get("UpdatedOn"), ["history"] = history.Length == 0 ? Array.Empty<object>() : json.DeserializeObject(history),
                                ["backup_path"] = entry, ["versions"] = new List<object>()
                            });
                        }
                    }

                    if (records.Count > 0 && hasVersions)
                    {
                        using var command = Command(db, """
                            SELECT v.* FROM faculty_document_versions v
                            JOIN faculty_document_vault d ON d.id=v.DocumentID
                            WHERE @faculty='' OR d.FacultyID=@faculty ORDER BY v.DocumentID,v.id
                            """, ("faculty", facultyId));
                        command.Transaction = snapshot;
                        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
                        var columns = Columns(reader);
                        while (await reader.ReadAsync().ConfigureAwait(false))
                        {
                            object? Get(string column) => Value(reader, columns, column);
                            int documentId = Convert.ToInt32(Get("DocumentID"));
                            if (!records.TryGetValue(documentId, out var document)) continue;
                            int id = Convert.ToInt32(Get("id"));
                            string name = SafeName(Convert.ToString(Get("FileName")) ?? "", "document");
                            string entry = $"versions/{documentId}/{id}-{name}";
                            WriteFile(archive, entry, Get("ActualFile") as byte[]);
                            ((List<object>)document["versions"]!).Add(new
                            {
                                original_version_id = id, backup_path = entry, file_name = Get("FileName"),
                                mime_type = Get("MimeType"), replaced_by = Get("ReplacedBy"), replaced_on = Get("ReplacedOn") ?? ""
                            });
                        }
                    }
                    snapshot.Commit();
                }
                var manifest = new
                {
                    format = "faculty-document-vault-backup", version = 1,
                    exported_at = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                    exported_by = "Desktop", faculty_id = facultyId, document_count = records.Count, documents = records.Values.ToArray()
                };
                using (var writer = new StreamWriter(archive.CreateEntry("manifest.json").Open()))
                    writer.Write(json.Serialize(manifest));
                using (var writer = new StreamWriter(archive.CreateEntry("README.txt").Open()))
                    writer.WriteLine("Faculty Document Vault backup. Restore using Faculty Document Vault Import Backup.");
                return records.Count;
            }).ConfigureAwait(false);
            if (File.Exists(path)) File.Replace(temporary, path, null);
            else File.Move(temporary, path);
            return count;
        }
        finally
        {
            if (File.Exists(temporary)) File.Delete(temporary);
        }
    }

    private static Dictionary<string, int> Columns(IDataRecord row) => Enumerable.Range(0, row.FieldCount)
        .ToDictionary(row.GetName, index => index, StringComparer.OrdinalIgnoreCase);

    private static object? Value(IDataRecord row, Dictionary<string, int> columns, string name, bool dateOnly = false)
    {
        if (!columns.TryGetValue(name, out int ordinal) || row.IsDBNull(ordinal)) return null;
        var value = row.GetValue(ordinal);
        return value is DateTime date ? date.ToString(dateOnly ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) : value;
    }

    private static void WriteFile(ZipArchive archive, string path, byte[]? data)
    {
        using var entry = archive.CreateEntry(path).Open();
        if (data != null) entry.Write(data, 0, data.Length);
    }
}
