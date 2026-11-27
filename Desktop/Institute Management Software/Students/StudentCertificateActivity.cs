using System.Data;

namespace Institute_Management_Software;

internal static class StudentCertificateActivity
{
    internal static Task<DataTable> LoadAsync(string studentId) => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "student_certificate_log", "certificate_id").ConfigureAwait(false))
            return new DataTable();
        return await LocalQuery.ReadAsync(db, """
            SELECT certificate_id AS `Certificate ID`, certificate_type AS `Certificate Type`,
                academic_year AS `Academic Year`, issued_at AS `Issued At`, status AS Status
            FROM student_certificate_log WHERE stud_id=@id ORDER BY issued_at DESC, id DESC LIMIT 50
            """, ("@id", studentId)).ConfigureAwait(false);
    });
}
