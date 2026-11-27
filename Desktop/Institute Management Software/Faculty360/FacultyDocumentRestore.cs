using System.Collections;
using System.Data;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyDocumentRestore
{
    internal sealed record Preview(int Ready, int Duplicates, int MissingFaculty, int Invalid);

    internal static Task<Preview> PreviewAsync(string path, bool skipDuplicates) => ProcessAsync(path, skipDuplicates, false);

    internal static Task<Preview> RestoreAsync(string path, bool skipDuplicates) => ProcessAsync(path, skipDuplicates, true);

    private static async Task<Preview> ProcessAsync(string path, bool skipDuplicates, bool restore)
    {
        const long maxArchive = 500L * 1024 * 1024;
        using var stream = File.OpenRead(path);
        if (stream.Length == 0 || stream.Length > maxArchive)
            throw new InvalidDataException("Choose a non-empty backup ZIP within 500 MB.");
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
        if (archive.Entries.Any(entry => entry.Length > 25L * 1024 * 1024) ||
            archive.Entries.Sum(entry => entry.Length) > maxArchive)
            throw new InvalidDataException("Uncompressed backup exceeds the Vault size limits.");
        if (archive.Entries.GroupBy(entry => entry.FullName, StringComparer.Ordinal).Any(group => group.Count() != 1))
            throw new InvalidDataException("The backup contains duplicate ZIP entry names.");
        var manifestEntry = archive.GetEntry("manifest.json");
        if (manifestEntry == null || manifestEntry.Length > 5L * 1024 * 1024)
            throw new InvalidDataException("The backup needs a manifest.json file within 5 MB.");
        using var manifestReader = new StreamReader(manifestEntry.Open());
        var json = new JavaScriptSerializer { MaxJsonLength = 5 * 1024 * 1024 };
        if (json.DeserializeObject(await manifestReader.ReadToEndAsync().ConfigureAwait(false)) is not Dictionary<string, object> manifest ||
            TextValue(manifest, "format") != "faculty-document-vault-backup")
            throw new InvalidDataException("This is not a Faculty Document Vault backup.");
        if (!List(manifest, "documents", out var documents) || documents.Count > 2000 ||
            documents.Cast<object>().Any(item => item is not Dictionary<string, object>))
            throw new InvalidDataException("The manifest must contain at most 2000 document objects.");

        return await RunAsync(async db =>
        {
            int ready = 0, duplicates = 0, missing = 0, invalid = 0;
            if (restore) await EnsureRestoreTablesAsync(db).ConfigureAwait(false);
            bool hasFiles = skipDuplicates && await HasColumnAsync(db, "faculty_document_vault", "ActualFile").ConfigureAwait(false)
                && await HasColumnAsync(db, "faculty_document_vault", "FileSize").ConfigureAwait(false);
            using var transaction = restore ? db.BeginTransaction(IsolationLevel.Serializable) : null;
            foreach (Dictionary<string, object> item in documents)
            {
                string faculty = TextValue(item, "faculty_id");
                var entry = FindEntry(archive, item);
                if (faculty.Length == 0 || entry == null) { invalid++; continue; }
                using (var facultyQuery = Command(db, "SELECT 1 FROM faculty WHERE Facultyid=@faculty LIMIT 1", ("faculty", faculty)))
                {
                    facultyQuery.Transaction = transaction;
                    if (await facultyQuery.ExecuteScalarAsync().ConfigureAwait(false) == null) { missing++; continue; }
                }

                string type = TextValue(item, "document_type");
                if (!FacultyDocumentUpload.Types.Contains(type)) type = "Other";
                string filename = TextValue(item, "file_name");
                if (filename.Length == 0) filename = entry.Name;
                if (hasFiles)
                {
                    using var file = entry.Open();
                    using var sha = SHA256.Create();
                    string hash = BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
                    using var duplicate = Command(db, """
                        SELECT id FROM faculty_document_vault
                        WHERE FacultyID=@faculty AND DocumentType=@type AND FileName=@name AND FileSize=@size
                          AND SHA2(ActualFile,256)=@hash LIMIT 1
                        """, ("faculty", faculty), ("type", type), ("name", filename), ("size", entry.Length), ("hash", hash));
                    duplicate.Transaction = transaction;
                    if (await duplicate.ExecuteScalarAsync().ConfigureAwait(false) != null) { duplicates++; continue; }
                }

                if (!ValidDates(item) ||
                    !List(item, "history", out var history) || history.Cast<object>().Any(value => value is not Dictionary<string, object>) ||
                    !List(item, "versions", out var versions) || versions.Count > 1000 ||
                    versions.Cast<object>().Any(value => value is not Dictionary<string, object> version || FindEntry(archive, version) == null) ||
                    TextValue(item, "verification_status") is not ("" or "Pending" or "Verified" or "Rejected" or "Requires correction"))
                { invalid++; continue; }
                if (transaction != null)
                    await RestoreDocumentAsync(db, transaction, archive, item, entry, faculty, type, filename,
                        versions.Cast<Dictionary<string, object>>(), history.Cast<Dictionary<string, object>>().ToList(), json).ConfigureAwait(false);
                ready++;
            }
            transaction?.Commit();
            return new Preview(ready, duplicates, missing, invalid);
        }).ConfigureAwait(false);
    }

    internal static async Task EnsureRestoreTablesAsync(MySqlConnection db)
    {
        await EnsureMetadataAsync(db).ConfigureAwait(false);
        using var create = Command(db, """
            CREATE TABLE IF NOT EXISTS faculty_document_versions (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, DocumentID INT NOT NULL, FileName VARCHAR(255),
                MimeType VARCHAR(120), ActualFile LONGBLOB, ReplacedBy VARCHAR(60),
                ReplacedOn TIMESTAMP DEFAULT CURRENT_TIMESTAMP, KEY idx_vault_version_document (DocumentID)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """);
        await create.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    internal static async Task EnsureMetadataAsync(MySqlConnection db)
    {
        await FacultyDocumentUpload.EnsureLibraryAsync(db).ConfigureAwait(false);
        foreach (var (name, definition) in new[] { ("VerificationStatus", "VARCHAR(30) DEFAULT 'Pending'"),
                     ("VerifiedBy", "VARCHAR(60)"), ("UpdatedOn", "DATETIME"), ("HistoryJSON", "LONGTEXT") })
        {
            if (await HasColumnAsync(db, "faculty_document_vault", name).ConfigureAwait(false)) continue;
            using var alter = Command(db, $"ALTER TABLE faculty_document_vault ADD COLUMN {name} {definition}");
            try { await alter.ExecuteNonQueryAsync().ConfigureAwait(false); }
            catch (MySqlException error) when (error.Number == 1060) { }
        }
    }

    private static async Task RestoreDocumentAsync(MySqlConnection db, MySqlTransaction transaction, ZipArchive archive,
        Dictionary<string, object> item, ZipArchiveEntry entry, string faculty, string type, string filename,
        IEnumerable<Dictionary<string, object>> versions, List<Dictionary<string, object>> history, JavaScriptSerializer json)
    {
        static object Field(Dictionary<string, object> data, string key, int max, string? fallback = null)
        {
            string value = TextValue(data, key);
            if (value.Length == 0) value = fallback ?? "";
            return value.Length == 0 ? DBNull.Value : value.Substring(0, Math.Min(value.Length, max));
        }
        static object Timestamp(Dictionary<string, object> data, string key) =>
            DateTime.TryParse(TextValue(data, key), CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
                ? date : DBNull.Value;
        static byte[] Bytes(ZipArchiveEntry source)
        {
            using var input = source.Open();
            var bytes = new byte[checked((int)source.Length)];
            int offset = 0;
            while (offset < bytes.Length)
            {
                int read = input.Read(bytes, offset, bytes.Length - offset);
                if (read == 0) throw new InvalidDataException("A backup file ended before its stated length.");
                offset += read;
            }
            if (input.ReadByte() != -1) throw new InvalidDataException("A backup file exceeds its stated length.");
            return bytes;
        }
        async Task<long> Execute(string sql, params (string Name, object Value)[] values)
        {
            using var command = Command(db, sql, values);
            command.Transaction = transaction;
            await command.ExecuteNonQueryAsync().ConfigureAwait(false);
            return command.LastInsertedId;
        }

        string verification = TextValue(item, "verification_status");
        if (verification.Length == 0 || TextValue(item, "verified_by").Length == 0) verification = "Pending";
        long id = await Execute("""
            INSERT INTO faculty_document_vault
                (FacultyID,DocumentType,Title,FileName,MimeType,FileSize,IssueDate,ExpiryDate,RenewalReminderDate,
                 Remarks,UploadedBy,UploadedOn,ActualFile,VerificationStatus,VerifiedBy,UpdatedOn)
            VALUES (@faculty,@type,@title,@file,@mime,@size,@issue,@expiry,@reminder,@remarks,@by,
                    COALESCE(@uploaded,CURRENT_TIMESTAMP),@data,@verification,@verifiedBy,@updated)
            """, ("faculty", faculty), ("type", type), ("title", Field(item, "title", 180)),
            ("file", filename.Substring(0, Math.Min(filename.Length, 255))),
            ("mime", Field(item, "mime_type", 120, "application/octet-stream")), ("size", entry.Length),
            ("issue", Field(item, "issue_date", 20)), ("expiry", Field(item, "expiry_date", 20)),
            ("reminder", Field(item, "renewal_reminder_date", 20)), ("remarks", Field(item, "remarks", 300)),
            ("by", Field(item, "uploaded_by", 60, "Desktop")), ("uploaded", Timestamp(item, "uploaded_on")),
            ("data", Bytes(entry)), ("verification", verification), ("verifiedBy", Field(item, "verified_by", 60)),
            ("updated", Timestamp(item, "updated_on"))).ConfigureAwait(false);

        var versionIds = new Dictionary<string, long>();
        foreach (var version in versions)
        {
            long versionId = await Execute("""
                INSERT INTO faculty_document_versions (DocumentID,FileName,MimeType,ActualFile,ReplacedBy,ReplacedOn)
                VALUES (@document,@file,@mime,@data,@by,COALESCE(@date,CURRENT_TIMESTAMP))
                """, ("document", id), ("file", Field(version, "file_name", 255, "original")),
                ("mime", Field(version, "mime_type", 120, "application/octet-stream")),
                ("data", Bytes(FindEntry(archive, version)!)), ("by", Field(version, "replaced_by", 60)),
                ("date", Timestamp(version, "replaced_on"))).ConfigureAwait(false);
            versionIds[TextValue(version, "original_version_id")] = versionId;
        }
        foreach (var change in history)
        {
            if (!change.TryGetValue("version_id", out var previous)) continue;
            if (versionIds.TryGetValue(TextValue(change, "version_id"), out long replacement))
                change["version_id"] = replacement;
            else
            {
                change.Remove("version_id");
                change["source_version_id"] = previous;
            }
        }
        history.Add(new Dictionary<string, object>
        {
            ["at"] = DateTime.Now.ToString("s", CultureInfo.InvariantCulture), ["by"] = "Desktop",
            ["action"] = "Restored certificate backup", ["source_certificate_id"] = TextValue(item, "certificate_id"),
            ["source_document_id"] = TextValue(item, "original_db_id")
        });
        await Execute("UPDATE faculty_document_vault SET HistoryJSON=@history WHERE id=@id",
            ("history", json.Serialize(history)), ("id", id)).ConfigureAwait(false);
    }

    private static string TextValue(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture)?.Trim() ?? "" : "";

    private static bool List(Dictionary<string, object> item, string key, out IList list)
    {
        if (!item.TryGetValue(key, out var value) || value == null)
        {
            list = Array.Empty<object>();
            return true;
        }
        list = value as IList ?? Array.Empty<object>();
        return value is IList;
    }

    private static ZipArchiveEntry? FindEntry(ZipArchive archive, Dictionary<string, object> item)
    {
        string path = TextValue(item, "backup_path").Replace('\\', '/');
        if (path.Length == 0 || path.StartsWith("/") || path.Contains(":") || path.Split('/').Contains("..")) return null;
        var entry = archive.GetEntry(path);
        return entry is { Length: > 0 } && entry.Name.Length > 0 ? entry : null;
    }

    private static bool ValidDates(Dictionary<string, object> item)
    {
        bool Date(string key, out DateTime? date)
        {
            date = null;
            string text = TextValue(item, key);
            if (text.Length == 0) return true;
            if (!DateTime.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var value))
                return false;
            date = value;
            return true;
        }
        return Date("issue_date", out var issue) && Date("expiry_date", out var expiry) &&
            Date("renewal_reminder_date", out var reminder) && !(expiry < issue || reminder > expiry);
    }
}
