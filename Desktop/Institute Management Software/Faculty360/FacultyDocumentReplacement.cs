using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyDocumentReplacement
{
    internal static async Task ReplaceAsync(DataRow expected, string path)
    {
        var (filename, mime, bytes) = await FacultyDocumentUpload.ReadFileAsync(path, verifyContent: true).ConfigureAwait(false);
        filename = FacultyDocumentBackup.SafeName(filename, "document");
        await RunAsync(async db =>
        {
            await FacultyDocumentRestore.EnsureRestoreTablesAsync(db).ConfigureAwait(false);
            int id = Convert.ToInt32(expected["DocumentId"], CultureInfo.InvariantCulture);
            string faculty = Text(expected, "FacultyId");
            using var transaction = db.BeginTransaction();
            var current = new DataTable();
            using (var select = Command(db, """
                SELECT FileName,UpdatedOn,HistoryJSON FROM faculty_document_vault
                WHERE id=@id AND FacultyID=@faculty FOR UPDATE
                """, ("id", id), ("faculty", faculty)))
            {
                select.Transaction = transaction;
                using var reader = await select.ExecuteReaderAsync().ConfigureAwait(false);
                current.Load(reader);
            }
            if (current.Rows.Count == 0) throw new InvalidOperationException("The document no longer exists.");
            var saved = current.Rows[0];
            if (!Equals(saved["UpdatedOn"], expected["Updated"]) || Text(saved, "FileName") != Text(expected, "Filename"))
                throw new InvalidOperationException("This document changed. Refresh the Vault before replacing it.");

            using var retain = Command(db, """
                INSERT INTO faculty_document_versions (DocumentID,FileName,MimeType,ActualFile,ReplacedBy)
                SELECT id,FileName,MimeType,ActualFile,'Desktop'
                FROM faculty_document_vault WHERE id=@id AND FacultyID=@faculty
                """, ("id", id), ("faculty", faculty));
            retain.Transaction = transaction;
            if (await retain.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("The original document could not be retained.");

            var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            string savedHistory = Text(saved, "HistoryJSON");
            var history = savedHistory.Length == 0 ? new List<Dictionary<string, object>>() :
                json.Deserialize<List<Dictionary<string, object>>>(savedHistory) ?? [];
            history.Add(new Dictionary<string, object>
            {
                ["at"] = DateTime.Now.ToString("s", CultureInfo.InvariantCulture), ["by"] = "Desktop",
                ["action"] = "File replaced; original retained in version history", ["version_id"] = retain.LastInsertedId
            });
            using var update = Command(db, """
                UPDATE faculty_document_vault SET FileName=@name,MimeType=@mime,FileSize=@size,ActualFile=@file,
                    VerificationStatus='Pending',VerifiedBy=NULL,UpdatedOn=CURRENT_TIMESTAMP,HistoryJSON=@history
                WHERE id=@id AND FacultyID=@faculty
                """, ("id", id), ("faculty", faculty), ("name", filename), ("mime", mime),
                ("size", bytes.Length), ("file", bytes), ("history", json.Serialize(history)));
            update.Transaction = transaction;
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            transaction.Commit();
            return true;
        }).ConfigureAwait(false);
    }
}
