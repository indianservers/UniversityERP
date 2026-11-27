using System.Data;
using System.Globalization;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static partial class FeeReportData
{
    private static async Task<FeeRow[]> ReadTransactionReportAsync(MySqlConnection db, FeeReportFilter filter)
    {
        var schema = await LocalQuery.ReadAsync(db, """
            SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('fees_feestransactions', 'fee_consessions')
            """).ConfigureAwait(false);
        var columns = schema.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "TABLE_NAME"), row => LocalQuery.Text(row, "COLUMN_NAME"));
        var txColumns = new HashSet<string>(columns["fees_feestransactions"], StringComparer.OrdinalIgnoreCase);
        var creditColumns = new HashSet<string>(columns["fee_consessions"], StringComparer.OrdinalIgnoreCase);
        var contact = await StudentContactColumnsAsync(db).ConfigureAwait(false);
        string studentName = txColumns.Contains("ST_Name") ? "NULLIF(t.ST_Name,'')" : "NULL";
        string course = txColumns.Contains("Course") ? "COALESCE(NULLIF(t.Course,''), d.Course)" : "d.Course";
        string section = txColumns.Contains("Section") ? "COALESCE(NULLIF(t.Section,''), d.Section)" : "d.Section";
        string mode = txColumns.Contains("Payment_Mode") ? "NULLIF(t.Payment_Mode, '')" : "NULL";
        string acknowledgement = txColumns.Contains("Ack_Number") ? "t.Ack_Number" : "NULL";
        string approval = creditColumns.Contains("ApprovalStatus") ? "AND c.ApprovalStatus='approved'" : "";
        string validFrom = creditColumns.Contains("ValidFrom") ? "AND (c.ValidFrom IS NULL OR c.ValidFrom <= CURRENT_DATE)" : "";
        string validTo = creditColumns.Contains("ValidTo") ? "AND (c.ValidTo IS NULL OR c.ValidTo >= CURRENT_DATE)" : "";

        string concession = txColumns.Contains("ConcessionSnapshot")
            ? """
                CASE WHEN JSON_VALID(t.ConcessionSnapshot)
                     THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(t.ConcessionSnapshot, CONCAT('$.', JSON_QUOTE(t.Type)))), 0)
                     ELSE COALESCE(c.Amount,0) END
                """
            : "COALESCE(c.Amount,0)";
        string match = filter.Receipt.Length > 0 ? "CAST(t.Fee_Reciept_No AS CHAR)=@receipt"
            : """
                COALESCE(STR_TO_DATE(t.On_Date, '%Y-%m-%d'), STR_TO_DATE(t.On_Date, '%d-%m-%Y'),
                         STR_TO_DATE(t.On_Date, '%d/%m/%Y')) BETWEEN @from AND @to
                """;
        var transactions = await LocalQuery.ReadAsync(db, $"""
            WITH concessions AS (
                SELECT c.Stud_ID,c.Feetype,SUM(c.Amount) AS Amount
                FROM fee_consessions c
                WHERE c.AcademicYear=@year {approval} {validFrom} {validTo}
                GROUP BY c.Stud_ID,c.Feetype
            )
            SELECT t.Stud_ID AS Id,COALESCE({studentName}, d.Stud_Name, '') AS Student,
                   {course} AS Course,{section} AS Section,t.Type AS Head,t.Amount_Paid AS Paid,{concession} AS Concession,
                   DATE_FORMAT(COALESCE(STR_TO_DATE(t.On_Date, '%Y-%m-%d'), STR_TO_DATE(t.On_Date, '%d-%m-%Y'),
                                        STR_TO_DATE(t.On_Date, '%d/%m/%Y')), '%Y-%m-%d') AS Date,
                   t.Time,t.Fee_Reciept_No AS ReceiptNumber,COALESCE({mode}, t.PaidBy, '') AS PaymentMode,
                   {acknowledgement} AS Acknowledgement,{contact}
            FROM fees_feestransactions t
            LEFT JOIN studfulldetails d ON d.Stud_ID=t.Stud_ID
            LEFT JOIN concessions c ON c.Stud_ID=t.Stud_ID AND c.Feetype=t.Type
            WHERE t.AcademicYear=@year
              AND {match}
            ORDER BY Date,t.Time,t.ID
            """, ("year", filter.Year), ("receipt", filter.Receipt),
            ("from", (object?)filter.From?.Date ?? DBNull.Value), ("to", (object?)filter.To?.Date ?? DBNull.Value)).ConfigureAwait(false);
        return transactions.Rows.Cast<DataRow>().Select(row => row.Table.Columns.Cast<DataColumn>()
            .ToDictionary(column => column.ColumnName, column => row[column])).ToArray();
    }

    private static async Task<string> StudentContactColumnsAsync(MySqlConnection db)
    {
        var schema = await LocalQuery.ReadAsync(db, """
            SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='studfulldetails'
            """).ConfigureAwait(false);
        var columns = new HashSet<string>(schema.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "COLUMN_NAME")),
            StringComparer.OrdinalIgnoreCase);
        string Field(params string[] candidates) =>
            candidates.FirstOrDefault(columns.Contains) is { } name ? $"d.`{name}`" : "NULL";
        return $"{Field("MobileNumber")} AS Mobile,{Field("EmailId", "Email")} AS Email";
    }

    private static FeeRow? LatestPayment(IEnumerable<FeeRow> rows) =>
        rows.OrderByDescending(PaymentDate)
            .ThenByDescending(row => Value(row, "Time") is { Length: > 0 } time ? time : "00:00", StringComparer.Ordinal)
            .ThenByDescending(row => Amount(row, "ID"))
            .FirstOrDefault();
}
