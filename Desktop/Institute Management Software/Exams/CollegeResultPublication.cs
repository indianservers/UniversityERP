using System.Data;
using System.Web.Script.Serialization;

namespace Institute_Management_Software;

public sealed partial class CollegeResultPublication : CollegeExamAnalysis
{
    public CollegeResultPublication() => InitializeComponent();

    internal static Task<string> ReadCoeRosterAsync(long offeringId) => LocalQuery.RunAsync(async db =>
    {
        var papers = await LocalQuery.ReadAsync(db, """
            SELECT o.name,o.academic_year,o.attempt_type,o.exam_authority,s.code,s.semester,
                   c.department,c.programme,c.batch,c.regulation
            FROM college_exam_offerings o JOIN college_subjects s ON s.id=o.subject_id
            JOIN college_curricula c ON c.id=s.curriculum_id
            JOIN school_profile p ON p.id=1 WHERE o.id=@offering
            """, ("offering", offeringId)).ConfigureAwait(false);
        if (papers.Rows.Count == 0)
            throw new InvalidOperationException("Exam offering not found.");
        if (LocalQuery.Text(papers.Rows[0], "exam_authority") != "autonomous")
            throw new InvalidOperationException("COE roster transfer requires an autonomous offering.");

        var candidates = await LocalQuery.ReadAsync(db, """
            SELECT e.student_id,e.academic_year AS enrolment_year,e.semester AS enrolment_term,
                   a.eligibility_at_registration AS eligibility,a.seat_number
            FROM college_exam_attempts a JOIN college_enrolments e ON e.id=a.enrolment_id
            WHERE a.offering_id=@offering ORDER BY e.student_id,e.academic_year,e.semester LIMIT 10001
            """, ("offering", offeringId)).ConfigureAwait(false);
        if (candidates.Rows.Count > 10000)
            throw new InvalidOperationException("This roster exceeds the transfer limit of 10,000 candidates.");

        var paper = JsonRow(papers.Rows[0]);
        paper.Remove("exam_authority");
        return new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Serialize(new
        {
            version = 1,
            paper,
            candidates = candidates.Rows.Cast<DataRow>().Select(JsonRow).ToArray()
        });
    });

    private static Dictionary<string, object?> JsonRow(DataRow row) =>
        row.Table.Columns.Cast<DataColumn>().ToDictionary(column => column.ColumnName,
            column => row.IsNull(column) ? null : row[column]);

    internal static Task<string> TransitionAsync(long versionId, string action, string reason)
    {
        reason = reason.Trim();
        if (reason.Length is < 1 or > 255)
            throw new InvalidOperationException("Enter a reason of 1 to 255 characters.");

        return LocalQuery.RunAsync(async db =>
        {
            bool hasCoe = await LocalQuery.HasColumnAsync(db, "coe_marks_batches", "offering_id").ConfigureAwait(false);
            using var transaction = db.BeginTransaction();
            using var read = LocalQuery.Command(db, """
                SELECT v.status,v.source_reference,a.id AS attempt_id,o.id AS offering_id,
                       o.exam_authority,o.academic_year,o.fee_type,o.fee_amount,e.student_id
                FROM college_exam_result_versions v JOIN college_exam_attempts a ON a.id=v.attempt_id
                JOIN college_exam_offerings o ON o.id=a.offering_id
                JOIN college_enrolments e ON e.id=a.enrolment_id
                WHERE v.id=@version FOR UPDATE
                """, ("version", versionId));
            read.Transaction = transaction;
            var result = new DataTable();
            using (var reader = await read.ExecuteReaderAsync().ConfigureAwait(false))
                result.Load(reader);
            if (result.Rows.Count == 0)
                throw new InvalidOperationException("Result version not found.");

            var row = result.Rows[0];
            string reference = LocalQuery.Text(row, "source_reference");
            if (LocalQuery.Text(row, "exam_authority") == "autonomous" ||
                reference.StartsWith("COE:", StringComparison.Ordinal) || reference.StartsWith("COE ", StringComparison.Ordinal))
                throw new InvalidOperationException("Manage this result in the COE workspace.");

            if (hasCoe)
            {
                using var ownership = LocalQuery.Command(db,
                    "SELECT 1 FROM coe_marks_batches WHERE offering_id=@offering LIMIT 1 FOR UPDATE",
                    ("offering", row["offering_id"]));
                ownership.Transaction = transaction;
                if (await ownership.ExecuteScalarAsync().ConfigureAwait(false) != null)
                    throw new InvalidOperationException("Manage this result in the COE workspace.");
            }

            string before = LocalQuery.Text(row, "status");
            var (after, assignment) = (action, before) switch
            {
                ("review", "draft") => ("reviewed", "reviewed_by=@actor"),
                ("approve", "reviewed") => ("approved", "approved_by=@actor"),
                ("publish", "approved") => ("published", "published_by=@actor,published_at=CURRENT_TIMESTAMP"),
                ("return_to_draft", "reviewed" or "approved") => ("draft", "reviewed_by=NULL,approved_by=NULL"),
                _ => throw new InvalidOperationException("This action is unavailable for the current result status.")
            };

            decimal fee = LocalQuery.Amount(row, "fee_amount");
            if (after == "published" && fee != 0)
            {
                using var receipt = LocalQuery.Command(db, """
                    SELECT COALESCE(SUM(f.Amount_Paid),0) FROM college_exam_receipts r
                    JOIN fees_feestransactions f ON f.Fee_Reciept_No=r.receipt_no
                    WHERE r.attempt_id=@attempt AND f.Stud_ID=@student
                      AND f.AcademicYear=@year AND f.Type=@feeType
                    """, ("attempt", row["attempt_id"]), ("student", row["student_id"]),
                    ("year", row["academic_year"]), ("feeType", row["fee_type"]));
                receipt.Transaction = transaction;
                decimal paid = Convert.ToDecimal(await receipt.ExecuteScalarAsync().ConfigureAwait(false));
                if (Math.Round(paid, 2, MidpointRounding.AwayFromZero) < fee)
                    throw new InvalidOperationException("Reconcile a valid exam fee receipt first.");
            }

            string actor = Environment.UserName;
            if (actor.Length > 50) actor = actor.Substring(0, 50);
            using var update = LocalQuery.Command(db, $"""
                UPDATE college_exam_result_versions SET status=@after,{assignment} WHERE id=@version
                """, ("after", after), ("actor", actor), ("version", versionId));
            update.Transaction = transaction;
            await update.ExecuteNonQueryAsync().ConfigureAwait(false);

            string details = new JavaScriptSerializer().Serialize(new { before, after });
            using var audit = LocalQuery.Command(db, """
                INSERT INTO college_teaching_audit(event,target_id,actor,reason,details)
                VALUES('exam_result_transition',@version,@actor,@reason,@details)
                """, ("version", versionId), ("actor", actor), ("reason", reason), ("details", details));
            audit.Transaction = transaction;
            await audit.ExecuteNonQueryAsync().ConfigureAwait(false);
            transaction.Commit();
            return after;
        });
    }
}
