using System.Data;
using MySql.Data.MySqlClient;

namespace Institute_Management_Software;

internal sealed record PromotionOptions(string[] Years, string CurrentYear, DataTable Classes);
internal sealed record PromotionCohort(string SourceYear, string TargetYear, string Course, string Section);
internal sealed record PromotionReview(DataTable Roster, DataTable History);

internal static partial class SchoolPromotionData
{
    private const string HistorySchema = """
        CREATE TABLE IF NOT EXISTS school_student_promotions (
            student_id VARCHAR(45) NOT NULL, source_year VARCHAR(45) NOT NULL, target_year VARCHAR(45) NOT NULL,
            source_course VARCHAR(45) NOT NULL, source_section VARCHAR(45) NOT NULL,
            target_course VARCHAR(45) DEFAULT NULL, target_section VARCHAR(45) DEFAULT NULL,
            decision VARCHAR(16) NOT NULL, reason VARCHAR(255) NOT NULL, leaving_date DATE DEFAULT NULL,
            decided_by VARCHAR(50) NOT NULL, decided_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (student_id, source_year),
            UNIQUE KEY school_promotion_target (student_id,target_year),
            KEY school_promotion_source_roster (source_year,source_course,source_section)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        """;

    internal static Task<PromotionOptions> LoadOptionsAsync() => LocalQuery.RunAsync(async db =>
    {
        await PrepareAsync(db).ConfigureAwait(false);
        var years = await LocalQuery.ReadAsync(db, "SELECT DISTINCT AcademicYears AS year FROM academicyears ORDER BY year DESC").ConfigureAwait(false);
        var current = await LocalQuery.ReadAsync(db, "SELECT AcademicYear AS year FROM academicyear LIMIT 1").ConfigureAwait(false);
        var classes = await LocalQuery.ReadAsync(db, """
            SELECT DISTINCT Course AS course,Section AS section FROM primarydata_sections
            WHERE Course<>'' AND Section<>'' ORDER BY course,section
            """).ConfigureAwait(false);
        return new PromotionOptions(years.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "year")).ToArray(),
            current.Rows.Count == 0 ? "" : LocalQuery.Text(current.Rows[0], "year"), classes);
    });

    internal static Task<PromotionReview> LoadReviewAsync(PromotionCohort cohort) => LocalQuery.RunAsync(async db =>
    {
        await PrepareAsync(db).ConfigureAwait(false);
        var roster = await LocalQuery.ReadAsync(db, """
            SELECT s.Stud_ID AS student_id,s.Stud_Name AS student_name,s.AdmnNo AS admission_no
            FROM studfulldetails s WHERE s.Course=@course AND s.Section=@section AND COALESCE(s.Deactive,0)=0
            AND NOT EXISTS (SELECT 1 FROM school_student_promotions p
                WHERE CAST(p.student_id AS BINARY)=CAST(s.Stud_ID AS BINARY)
                AND (p.source_year=@source OR p.target_year=@target))
            ORDER BY s.Stud_Name,s.Stud_ID
            """, ("course", cohort.Course), ("section", cohort.Section),
            ("source", cohort.SourceYear), ("target", cohort.TargetYear)).ConfigureAwait(false);
        var history = await LocalQuery.ReadAsync(db, """
            SELECT p.*,s.Stud_Name AS student_name FROM school_student_promotions p
            JOIN studfulldetails s ON CAST(p.student_id AS BINARY)=CAST(s.Stud_ID AS BINARY)
            WHERE p.target_year=@target ORDER BY p.decided_at DESC,p.student_id
            """, ("target", cohort.TargetYear)).ConfigureAwait(false);
        return new PromotionReview(roster, history);
    });

    private static async Task PrepareAsync(MySqlConnection db)
    {
        const string profileSql = "SELECT institution_profile FROM school_profile WHERE id=1";
        var rows = await LocalQuery.HasColumnAsync(db, "school_profile", "institution_profile").ConfigureAwait(false)
            ? await LocalQuery.ReadAsync(db, profileSql).ConfigureAwait(false)
            : null;
        if (rows == null || rows.Rows.Count == 0 ||
            LocalQuery.Text(rows.Rows[0], "institution_profile") is "affiliated_degree" or "affiliated_engineering"
                or "autonomous_degree" or "autonomous_engineering")
            throw new InvalidOperationException("School promotion is available in the school setup.");
        if (await LocalQuery.HasColumnAsync(db, "school_student_promotions", "student_id").ConfigureAwait(false)) return;
        using var create = LocalQuery.Command(db, HistorySchema);
        await create.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
