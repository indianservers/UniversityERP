using System.Data;

namespace Institute_Management_Software;

internal static class StudentFees
{
    private const string Query = """
        WITH eligible_defaults AS (
            SELECT st.Stud_ID, f.AcademicYear, f.Type, f.Amount,
                   ROW_NUMBER() OVER (PARTITION BY st.Stud_ID, f.AcademicYear, f.Type ORDER BY f.ID) AS priority
            FROM studfulldetails st
            JOIN fees_feestructure f ON f.Course = st.Course
            WHERE f.AddToDue = 1
              AND (
                  UPPER(COALESCE(NULLIF(TRIM(f.StudSeatType), ''), 'ALL')) = 'ALL'
                  OR (LOWER(TRIM(f.StudSeatType)) = 'hostel'
                      AND LOWER(TRIM(st.Hostler)) IN ('1', 'true', 'yes'))
                  OR TRIM(f.StudSeatType) = NULLIF(st.Seattype, '')
              )
        ),
        eligible_overrides AS (
            SELECT sf.Stud_ID, sf.AcademicYear, sf.Type, sf.Amount,
                   ROW_NUMBER() OVER (PARTITION BY sf.Stud_ID, sf.AcademicYear, sf.Type ORDER BY sf.ID DESC) AS priority
            FROM fees_studentfeesstructure sf
            JOIN studfulldetails st ON st.Stud_ID = sf.Stud_ID
            WHERE EXISTS (
                  SELECT 1 FROM fees_feestructure f
                  WHERE f.Course = sf.Course AND f.Type = sf.Type
                    AND f.AcademicYear = sf.AcademicYear AND f.AddToDue = 1
                    AND (
                        UPPER(COALESCE(NULLIF(TRIM(f.StudSeatType), ''), 'ALL')) = 'ALL'
                        OR (LOWER(TRIM(f.StudSeatType)) = 'hostel'
                            AND LOWER(TRIM(st.Hostler)) IN ('1', 'true', 'yes'))
                        OR TRIM(f.StudSeatType) = NULLIF(st.Seattype, '')
                    )
              )
        ),
        fee_heads AS (
            SELECT Stud_ID, AcademicYear, Type FROM eligible_defaults
            UNION
            SELECT Stud_ID, AcademicYear, Type FROM eligible_overrides
        ),
        payments AS (
            SELECT Stud_ID, AcademicYear, Type, SUM(Amount_Paid) AS Amount
            FROM fees_feestransactions GROUP BY Stud_ID, AcademicYear, Type
        ),
        concessions AS (
            SELECT Stud_ID, AcademicYear, Feetype, SUM(Amount) AS Amount
            FROM fee_consessions
            WHERE 1=1 /* active-concessions */
            GROUP BY Stud_ID, AcademicYear, Feetype
        ),
        totals AS (
            SELECT h.Stud_ID, st.Stud_Name, st.Course, st.Section, h.AcademicYear, h.Type,
                   CAST(CASE WHEN o.priority IS NOT NULL THEN COALESCE(o.Amount, 0)
                             ELSE COALESCE(d.Amount, 0) END AS DECIMAL(18, 2)) AS Assigned,
                   CAST(COALESCE(p.Amount, 0) AS DECIMAL(18, 2)) AS Paid,
                   CAST(COALESCE(c.Amount, 0) AS DECIMAL(18, 2)) AS Concession
            FROM fee_heads h
            JOIN studfulldetails st ON st.Stud_ID = h.Stud_ID
            LEFT JOIN eligible_defaults d ON d.Stud_ID = h.Stud_ID AND d.AcademicYear = h.AcademicYear
                AND d.Type = h.Type AND d.priority = 1
            LEFT JOIN eligible_overrides o ON o.Stud_ID = h.Stud_ID AND o.AcademicYear = h.AcademicYear
                AND o.Type = h.Type AND o.priority = 1
            LEFT JOIN payments p ON p.Stud_ID = h.Stud_ID AND p.AcademicYear = h.AcademicYear AND p.Type = h.Type
            LEFT JOIN concessions c ON c.Stud_ID = h.Stud_ID AND c.AcademicYear = h.AcademicYear AND c.Feetype = h.Type
            WHERE @assignedOnly=0 OR o.priority IS NOT NULL
        )
        SELECT Stud_ID AS 'Student ID', Stud_Name AS 'Student', Course, Section,
               AcademicYear AS 'Academic year', Type AS 'Fee type', Assigned, Paid, Concession,
               Assigned - Paid - Concession AS Balance
        FROM totals
        WHERE AcademicYear IS NOT NULL AND Type IS NOT NULL
          AND (@year='' OR AcademicYear=@year)
          AND (@outstanding=0 OR Assigned - Paid - Concession > 0)
        ORDER BY AcademicYear DESC, Course, Section, Stud_Name, Stud_ID, Type;
        """;

    public static async Task<DataTable> LoadAsync(string year = "", bool outstandingOnly = false)
    {
        using var connection = DatabaseSettings.Load().CreateConnection();
        await connection.OpenAsync().ConfigureAwait(false);
        return await LoadAsync(connection, year, outstandingOnly).ConfigureAwait(false);
    }

    internal static async Task<DataTable> LoadAsync(MySql.Data.MySqlClient.MySqlConnection connection, string year, bool outstandingOnly, bool assignedOnly = false)
    {
        string concessionPredicate = await ActiveConcessionPredicateAsync(connection).ConfigureAwait(false);
        using var command = LocalQuery.Command(connection, Query.Replace("/* active-concessions */", concessionPredicate),
            ("year", year), ("outstanding", outstandingOnly ? 1 : 0), ("assignedOnly", assignedOnly ? 1 : 0));
        using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        var fees = new DataTable();
        fees.Load(reader);
        return fees;
    }

    internal static async Task<string> ActiveConcessionPredicateAsync(MySql.Data.MySqlClient.MySqlConnection connection)
    {
        bool approval = await LocalQuery.HasColumnAsync(connection, "fee_consessions", "ApprovalStatus").ConfigureAwait(false);
        bool validFrom = await LocalQuery.HasColumnAsync(connection, "fee_consessions", "ValidFrom").ConfigureAwait(false);
        bool validTo = await LocalQuery.HasColumnAsync(connection, "fee_consessions", "ValidTo").ConfigureAwait(false);
        return (approval ? "AND ApprovalStatus='approved' " : "") +
            (validFrom ? "AND (ValidFrom IS NULL OR ValidFrom <= CURRENT_DATE) " : "") +
            (validTo ? "AND (ValidTo IS NULL OR ValidTo >= CURRENT_DATE)" : "");
    }
}
