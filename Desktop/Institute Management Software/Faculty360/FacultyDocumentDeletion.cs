using System.Data;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyDocumentDeletion
{
    internal static Task DeleteAsync(IReadOnlyList<DataRow> selection) => RunAsync(async db =>
    {
        bool hasVersions = await HasColumnAsync(db, "faculty_document_versions", "DocumentID").ConfigureAwait(false);
        string updated = await HasColumnAsync(db, "faculty_document_vault", "UpdatedOn").ConfigureAwait(false)
            ? "UpdatedOn" : "NULL";
        using var transaction = db.BeginTransaction();
        foreach (var expected in selection.OrderBy(row => Convert.ToInt32(row["DocumentId"])))
        {
            int id = Convert.ToInt32(expected["DocumentId"]);
            string faculty = Text(expected, "FacultyId");
            using (var check = Command(db, $"""
                SELECT FileName,{updated} AS UpdatedOn FROM faculty_document_vault
                WHERE id=@id AND FacultyID=@faculty FOR UPDATE
                """, ("id", id), ("faculty", faculty)))
            {
                check.Transaction = transaction;
                using var reader = await check.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                    throw new InvalidOperationException("The document no longer exists.");
                if (!Equals(reader["UpdatedOn"], expected["Updated"]) || !Equals(reader["FileName"], expected["Filename"]))
                    throw new InvalidOperationException("This document changed. Refresh the Vault before deleting it.");
            }
            if (hasVersions)
            {
                using var versions = Command(db, "DELETE FROM faculty_document_versions WHERE DocumentID=@id", ("id", id));
                versions.Transaction = transaction;
                await versions.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
            using var delete = Command(db, "DELETE FROM faculty_document_vault WHERE id=@id AND FacultyID=@faculty",
                ("id", id), ("faculty", faculty));
            delete.Transaction = transaction;
            if (await delete.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                throw new InvalidOperationException("The document no longer exists.");
        }
        transaction.Commit();
        return true;
    });
}
