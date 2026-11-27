using System.Data;
using System.Web.Script.Serialization;
using static Institute_Management_Software.LocalQuery;

namespace Institute_Management_Software;

internal static class FacultyProfile360Data
{
    internal sealed record AcademicProfile(
        DataRow Identity, Dictionary<string, object> Academic, DataTable Education, DataTable Publications, DataTable Documents);

    internal static Task<AcademicProfile?> LoadAsync(string facultyId) => RunAsync<AcademicProfile?>(async db =>
    {
        var registry = await FacultyManagementData.ReadRegistryAsync(db, facultyId: facultyId).ConfigureAwait(false);
        if (registry.Rows.Count == 0) return null;

        var identity = registry.Rows[0];
        string metadata = Text(identity, "AcademicData");
        var academic = metadata.Length == 0
            ? new Dictionary<string, object>()
            : new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.DeserializeObject(metadata)
                as Dictionary<string, object> ?? throw new InvalidOperationException("The saved academic profile is invalid.");

        var education = await HasColumnAsync(db, "facultyacademicdetails", "Faculty_ID").ConfigureAwait(false)
            ? await ReadAsync(db, """
                SELECT ID, Qualify_Exam, Year_Of_Passing, Board_Institute, Class_Division, Percentage
                FROM facultyacademicdetails WHERE Faculty_ID=@id ORDER BY ID
                """, ("id", facultyId)).ConfigureAwait(false)
            : new DataTable();
        var publications = await HasColumnAsync(db, "faculty_publications", "FacultyID").ConfigureAwait(false)
            ? await ReadAsync(db, """
                SELECT id, PublicationType, Title, PublisherOrJournal, PublicationYear, ISBN_ISSN, IndexedIn, Remarks
                FROM faculty_publications WHERE FacultyID=@id ORDER BY id
                """, ("id", facultyId)).ConfigureAwait(false)
            : new DataTable();

        var documents = await ListDocumentsAsync(db, facultyId).ConfigureAwait(false);
        return new AcademicProfile(identity, academic, education, publications, documents);
    });

    internal static Task<DataTable> ListDocumentsAsync(string facultyId) =>
        RunAsync(db => ListDocumentsAsync(db, facultyId));

    private static async Task<DataTable> ListDocumentsAsync(MySql.Data.MySqlClient.MySqlConnection db, string facultyId)
    {
        if (await HasColumnAsync(db, "faculty_document_vault", "FacultyID").ConfigureAwait(false))
        {
            string verification = await HasColumnAsync(db, "faculty_document_vault", "VerificationStatus").ConfigureAwait(false)
                ? "COALESCE(NULLIF(VerificationStatus,''),'Pending')" : "'Pending'";
            string remarks = await HasColumnAsync(db, "faculty_document_vault", "Remarks").ConfigureAwait(false)
                ? "d.Remarks" : "NULL";
            string issue = await HasColumnAsync(db, "faculty_document_vault", "IssueDate").ConfigureAwait(false)
                ? "d.IssueDate" : "NULL";
            string updated = await HasColumnAsync(db, "faculty_document_vault", "UpdatedOn").ConfigureAwait(false)
                ? "d.UpdatedOn" : "NULL";
            string size = await HasColumnAsync(db, "faculty_document_vault", "FileSize").ConfigureAwait(false)
                ? "d.FileSize" : "NULL";
            return await ReadAsync(db, $"""
                SELECT d.id AS DocumentId, CONCAT('FCERT-', LPAD(d.id,GREATEST(5,CHAR_LENGTH(d.id)),'0')) AS CertificateId,
                       d.FacultyID AS FacultyId, TRIM(CONCAT_WS(' ',f.Faculty_Name,f.Last_Name)) AS FacultyName,
                       f.department AS Department, f.Designation, COALESCE(NULLIF(d.Title,''),d.FileName) AS Title,
                       d.DocumentType AS Type, d.FileName AS Filename, {verification} AS Verification,
                       {issue} AS Issued, d.ExpiryDate AS Expires, d.RenewalReminderDate AS Reminder,
                       d.UploadedOn AS Uploaded, {remarks} AS Remarks, {updated} AS Updated, {size} AS FileSize
                FROM faculty_document_vault d LEFT JOIN faculty f ON f.Facultyid=d.FacultyID
                WHERE (@id='' OR d.FacultyID=@id) ORDER BY d.UploadedOn DESC,d.id DESC
                """, ("id", facultyId)).ConfigureAwait(false);
        }

        return new DataTable();
    }

    internal static Task<byte[]?> ReadDocumentAsync(string facultyId, int documentId) => RunAsync<byte[]?>(async db =>
    {
        if (!await HasColumnAsync(db, "faculty_document_vault", "ActualFile").ConfigureAwait(false)) return null;
        using var command = Command(db, """
            SELECT ActualFile FROM faculty_document_vault WHERE FacultyID=@faculty AND id=@id LIMIT 1
            """, ("faculty", facultyId), ("id", documentId));
        return await command.ExecuteScalarAsync().ConfigureAwait(false) as byte[];
    });
}
