using System.Data;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed class FeeReportFilter
{
    internal string Year = "", Course = "", Section = "", Fee = "", Mode = "", Seat = "";
    internal string Concession = "", Condition = "", Basis = "", Layout = "", Contact = "";
    internal decimal Amount, Maximum;
    internal decimal? MinimumBalance, MaximumBalance;
    internal string Receipt = "";
    internal DateTime? From, To;
    internal bool TransportOnly, OutstandingOnly;
}

internal static partial class FeeReportData
{
    internal const string FeeHeadColumnPrefix = "FeeHead:";
    internal static Task<(string Name, string Current, string[] Years)> MetadataAsync() =>
        LocalQuery.RunAsync(async db =>
        {
            var years = await LocalQuery.ReadAsync(db, """
                SELECT AcademicYear AS YearName,1 AS IsCurrent FROM academicyear
                UNION ALL SELECT AcademicYears,0 FROM academicyears ORDER BY IsCurrent DESC,YearName DESC
                """).ConfigureAwait(false);
            var profile = await LocalQuery.ReadAsync(db, "SELECT school_name FROM school_profile WHERE id=1").ConfigureAwait(false);
            var entries = years.Rows.Cast<DataRow>().ToArray();
            return (profile.Rows.Count == 0 ? "Institute Management Software" : LocalQuery.Text(profile.Rows[0], "school_name"),
                entries.Where(row => LocalQuery.Amount(row, "IsCurrent") == 1).Select(row => LocalQuery.Text(row, "YearName")).FirstOrDefault() ?? "",
                entries.Select(row => LocalQuery.Text(row, "YearName")).Distinct().ToArray());
        });

    internal static Task<(string[] Courses, string[] Sections, string[] Heads, string[] Seats)> FiltersAsync(string year, string course) =>
        LocalQuery.RunAsync(async db =>
        {
            async Task<string[]> Read(string sql, string field, params (string Name, object Value)[] args) =>
                (await LocalQuery.ReadAsync(db, sql, args).ConfigureAwait(false)).Rows.Cast<DataRow>()
                    .Select(row => LocalQuery.Text(row, field)).Where(text => text.Length > 0).Distinct().ToArray();

            var courses = await Read("SELECT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course", "Course").ConfigureAwait(false);
            var sections = await Read("SELECT DISTINCT Section FROM primarydata_sections WHERE Course=@course ORDER BY Section",
                "Section", ("course", course)).ConfigureAwait(false);
            var heads = await Read("SELECT DISTINCT Type FROM fees_feestructure WHERE AcademicYear=@year AND AddToDue=1 AND (@course='' OR Course=@course) ORDER BY Type",
                "Type", ("year", year), ("course", course)).ConfigureAwait(false);
            var seats = await Read("SELECT DISTINCT Seattype FROM studfulldetails ORDER BY Seattype", "Seattype").ConfigureAwait(false);
            return (courses, sections, heads, seats);
        });

    internal static async Task<FeeRow[]> GenerateAsync(FeeReportFilter filter, DatabaseSettings? settings = null)
    {
        if (filter.Year.Length == 0)
            throw new InvalidOperationException("Select an academic year.");
        if (filter.From?.Date > filter.To?.Date)
            throw new InvalidOperationException("The start date must be on or before the end date.");
        using var connection = (settings ?? DatabaseSettings.Load()).CreateConnection();
        await connection.OpenAsync().ConfigureAwait(false);
        return filter.Receipt.Length > 0 || (filter.From.HasValue && filter.To.HasValue)
            ? await ReadTransactionReportAsync(connection, filter).ConfigureAwait(false)
            : await ReadReportAsync().ConfigureAwait(false);

        async Task<FeeRow[]> ReadReportAsync()
        {
            var db = connection;
            var baseRows = await StudentFees.LoadAsync(db, filter.Year, false, assignedOnly: true).ConfigureAwait(false);
            var contact = await StudentContactColumnsAsync(db).ConfigureAwait(false);
            string activeOnly = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false)
                ? "AND COALESCE(d.Deactive,0)=0" : "";
            string studentName = await LocalQuery.HasColumnAsync(db, "studfulldetails", "SurName").ConfigureAwait(false)
                ? "TRIM(CONCAT_WS(' ', NULLIF(TRIM(d.Stud_Name),''), NULLIF(TRIM(d.SurName),'')))" : "d.Stud_Name";
            var students = await LocalQuery.ReadAsync(db, $"""
                SELECT d.Stud_ID,{studentName} AS Stud_Name,d.Course,d.Section,d.Seattype,{contact}
                FROM studfulldetails d
                WHERE ((@course<>'' AND d.Course=@course) OR (@course='' AND EXISTS (
                    SELECT 1 FROM primarydata_courses c WHERE c.Course=d.Course AND c.`Show`=1
                ))) AND (@section='' OR d.Section=@section) {activeOnly}
                """, ("course", filter.Course), ("section", filter.Section)).ConfigureAwait(false);
            var roster = students.Rows.Cast<DataRow>().ToLookup(row => LocalQuery.Text(row, "Stud_ID"), StringComparer.OrdinalIgnoreCase);
            bool paymentMode = await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Payment_Mode").ConfigureAwait(false);
            bool acknowledgement = await LocalQuery.HasColumnAsync(db, "fees_feestransactions", "Ack_Number").ConfigureAwait(false);
            var transactions = await LocalQuery.ReadAsync(db, $"""
                SELECT ID,Stud_ID,Type,Amount_Paid,On_Date,Time,Fee_Reciept_No,PaidBy,
                       {(paymentMode ? "Payment_Mode" : "NULL")} AS PaymentMode,
                       {(acknowledgement ? "Ack_Number" : "NULL")} AS Acknowledgement
                FROM fees_feestransactions WHERE AcademicYear=@year
                """, ("year", filter.Year)).ConfigureAwait(false);
            bool restrictedPayments = filter.From.HasValue || filter.To.HasValue || filter.Mode.Length > 0;
            var sessionPayments = transactions.Rows.Cast<DataRow>().Select(row => row.Table.Columns.Cast<DataColumn>()
                .ToDictionary(column => column.ColumnName, column => row[column])).ToArray();
            var matchingPayments = sessionPayments.Where(row =>
                {
                    var date = PaymentDate(row);
                    return (filter.Mode.Length == 0
                            || string.Equals(Value(row, "PaymentMode"), filter.Mode, StringComparison.OrdinalIgnoreCase)
                            || Value(row, "PaidBy").IndexOf(filter.Mode, StringComparison.OrdinalIgnoreCase) >= 0)
                        && (!filter.From.HasValue || date >= filter.From.Value.Date)
                        && (!filter.To.HasValue || date <= filter.To.Value.Date);
                }).ToArray();
            var matching = matchingPayments.ToLookup(row => Key(Value(row, "Stud_ID"), Value(row, "Type")), StringComparer.OrdinalIgnoreCase);
            bool allFeeHeads = filter.Layout is "All Fees-1" or "All In 1 Row";
            var credits = new DataTable();
            if (allFeeHeads)
            {
                string activeConcession = await StudentFees.ActiveConcessionPredicateAsync(db).ConfigureAwait(false);
                credits = await LocalQuery.ReadAsync(db, $"""
                    SELECT Stud_ID,Feetype,SUM(Amount) AS Total FROM fee_consessions
                    WHERE AcademicYear=@year {activeConcession}
                    GROUP BY Stud_ID,Feetype
                    """, ("year", filter.Year)).ConfigureAwait(false);
            }
            var creditByFee = credits.Rows.Cast<DataRow>().ToLookup(
                row => Key(LocalQuery.Text(row, "Stud_ID"), LocalQuery.Text(row, "Feetype")), StringComparer.OrdinalIgnoreCase);

            var rows = new List<FeeRow>();
            var represented = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (DataRow record in baseRows.Rows)
            {
                string id = LocalQuery.Text(record, "Student ID");
                var person = roster[id].FirstOrDefault();
                if (person == null)
                    continue;
                string fee = LocalQuery.Text(record, "Fee type");
                string seat = LocalQuery.Text(person, "Seattype");
                if (!MatchesHead(filter, fee) || (filter.Seat.Length > 0 && !string.Equals(seat, filter.Seat, StringComparison.OrdinalIgnoreCase)))
                    continue;
                var payments = matching[Key(id, fee)].ToArray();
                if (restrictedPayments && payments.Length == 0)
                    continue;
                represented.Add(Key(id, fee));
                var latest = LatestPayment(payments);
                decimal concession = LocalQuery.Amount(record, "Concession");
                rows.Add(new FeeRow
                {
                    ["Id"] = id, ["Student"] = LocalQuery.Text(person, "Stud_Name"),
                    ["Course"] = LocalQuery.Text(person, "Course"), ["Section"] = LocalQuery.Text(person, "Section"),
                    ["Head"] = fee, ["Seat"] = seat,
                    ["Mobile"] = LocalQuery.Text(person, "Mobile"), ["Email"] = LocalQuery.Text(person, "Email"),
                    ["Paid"] = restrictedPayments ? payments.Sum(row => Amount(row, "Amount_Paid")) : LocalQuery.Amount(record, "Paid"),
                    ["Unpaid"] = LocalQuery.Amount(record, "Balance"),
                    ["Concession"] = concession, ["Required"] = LocalQuery.Amount(record, "Assigned") - concession,
                    ["Date"] = latest != null ? PaymentDate(latest)?.ToString("yyyy-MM-dd") ?? Value(latest, "On_Date") : "",
                    ["Time"] = latest != null ? Value(latest, "Time") : "",
                    ["ReceiptNumber"] = latest != null ? Value(latest, "Fee_Reciept_No") : "",
                    ["PaymentMode"] = latest != null ? ReportPaymentMode(latest) : "",
                    ["Acknowledgement"] = latest != null ? Value(latest, "Acknowledgement") : ""
                });
            }
            if (restrictedPayments)
            {
                var paidByFee = sessionPayments.ToLookup(row => Key(Value(row, "Stud_ID"), Value(row, "Type")), StringComparer.OrdinalIgnoreCase);
                var studentsWithFees = baseRows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Student ID"))
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);
                foreach (var group in matching.Where(group => !represented.Contains(group.Key)))
                {
                    var latest = LatestPayment(group)!;
                    string id = Value(latest, "Stud_ID");
                    string fee = Value(latest, "Type");
                    var person = roster[id].FirstOrDefault();
                    if (person == null || !MatchesHead(filter, fee) || (allFeeHeads && !studentsWithFees.Contains(id)))
                        continue;
                    string seat = LocalQuery.Text(person, "Seattype");
                    if (filter.Seat.Length > 0 && !string.Equals(seat, filter.Seat, StringComparison.OrdinalIgnoreCase))
                        continue;
                    decimal concession = creditByFee[group.Key].Sum(row => LocalQuery.Amount(row, "Total"));
                    decimal sessionPaid = allFeeHeads ? paidByFee[group.Key].Sum(row => Amount(row, "Amount_Paid")) : 0m;
                    rows.Add(new FeeRow
                    {
                        ["Id"] = id, ["Student"] = LocalQuery.Text(person, "Stud_Name"),
                        ["Course"] = LocalQuery.Text(person, "Course"), ["Section"] = LocalQuery.Text(person, "Section"),
                        ["Head"] = fee, ["Seat"] = seat, ["Paid"] = group.Sum(row => Amount(row, "Amount_Paid")),
                        ["Mobile"] = LocalQuery.Text(person, "Mobile"), ["Email"] = LocalQuery.Text(person, "Email"),
                        ["Unpaid"] = -sessionPaid - concession, ["Concession"] = concession, ["Required"] = -concession,
                        ["Date"] = PaymentDate(latest)?.ToString("yyyy-MM-dd") ?? Value(latest, "On_Date"),
                        ["Time"] = Value(latest, "Time"),
                        ["ReceiptNumber"] = Value(latest, "Fee_Reciept_No"),
                        ["PaymentMode"] = ReportPaymentMode(latest),
                        ["Acknowledgement"] = Value(latest, "Acknowledgement")
                    });
                }
            }

            if (allFeeHeads && !restrictedPayments)
            {
                var scope = rows.ToArray();
                var configured = await LocalQuery.ReadAsync(db, """
                    SELECT DISTINCT Type FROM fees_feestructure
                    WHERE AcademicYear=@year AND AddToDue=1 AND (@course='' OR Course=@course)
                    """, ("year", filter.Year), ("course", filter.Course)).ConfigureAwait(false);
                var heads = configured.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Type"))
                    .Append("Other").Where(head => head.Length > 0 && MatchesHead(filter, head))
                    .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
                foreach (var byStudent in scope.GroupBy(row => Value(row, "Id"), StringComparer.OrdinalIgnoreCase))
                {
                    var assigned = byStudent.Select(row => Value(row, "Head")).ToHashSet(StringComparer.OrdinalIgnoreCase);
                    foreach (string head in heads.Where(head => !assigned.Contains(head)))
                    {
                        var payments = matching[Key(byStudent.Key, head)].ToArray();
                        var latest = LatestPayment(payments);
                        decimal paid = payments.Sum(row => Amount(row, "Amount_Paid"));
                        decimal concession = creditByFee[Key(byStudent.Key, head)].Sum(row => LocalQuery.Amount(row, "Total"));
                        rows.Add(new FeeRow(byStudent.First())
                        {
                            ["Head"] = head, ["Paid"] = paid, ["Unpaid"] = -paid - concession,
                            ["Concession"] = concession, ["Required"] = -concession,
                            ["Date"] = latest != null ? PaymentDate(latest)?.ToString("yyyy-MM-dd") ?? Value(latest, "On_Date") : "",
                            ["Time"] = latest != null ? Value(latest, "Time") : "",
                            ["ReceiptNumber"] = latest != null ? Value(latest, "Fee_Reciept_No") : "",
                            ["PaymentMode"] = latest != null ? ReportPaymentMode(latest) : "",
                            ["Acknowledgement"] = latest != null ? Value(latest, "Acknowledgement") : ""
                        });
                    }
                }
            }

            IEnumerable<FeeRow> output = rows;
            if (filter.Layout is "All Fees Total" or "All In 1 Row")
            {
                var byStudent = matchingPayments.ToLookup(row => Value(row, "Stud_ID"), StringComparer.OrdinalIgnoreCase);
                output = rows.GroupBy(row => Value(row, "Id"), StringComparer.OrdinalIgnoreCase).Select(group =>
                {
                    var summary = new FeeRow(group.First());
                    foreach (string field in new[] { "Paid", "Unpaid", "Concession", "Required" })
                        summary[field] = group.Sum(row => Amount(row, field));
                    summary["Head"] = filter.Layout == "All In 1 Row"
                        ? string.Join(" | ", group.Select(row => $"{Value(row, "Head")}: ₹{Amount(row, "Paid"):N2} paid / ₹{Amount(row, "Unpaid"):N2} due"))
                        : "TOTAL ALL FEES";
                    if (filter.Layout == "All In 1 Row")
                    {
                        string amountField = filter.Basis == "Unpaid amount" ? "Unpaid" : "Paid";
                        foreach (var fee in group.GroupBy(row => Value(row, "Head"), StringComparer.OrdinalIgnoreCase))
                            summary[FeeHeadColumnPrefix + fee.Key] = fee.Sum(row => Amount(row, amountField));
                    }
                    var latest = LatestPayment(byStudent[group.Key]);
                    summary["Date"] = latest != null ? PaymentDate(latest)?.ToString("yyyy-MM-dd") ?? Value(latest, "On_Date") : "";
                    summary["Time"] = latest != null ? Value(latest, "Time") : "";
                    summary["ReceiptNumber"] = latest != null ? Value(latest, "Fee_Reciept_No") : "";
                    summary["PaymentMode"] = latest != null ? ReportPaymentMode(latest) : "";
                    summary["Acknowledgement"] = latest != null ? Value(latest, "Acknowledgement") : "";
                    return summary;
                });
            }

            return output.Where(row => Includes(filter, row)).OrderBy(row => Value(row, "Course"))
                .ThenBy(row => Value(row, "Section")).ThenBy(row => Value(row, "Student"))
                .ThenBy(row => Value(row, "Id")).ThenBy(row => Value(row, "Head")).ToArray();
        }
    }

    private static string Key(string id, string head) => id + "\u001F" + head;

    private static string ReportPaymentMode(FeeRow payment) =>
        Value(payment, "PaymentMode") is { Length: > 0 } mode ? mode : Value(payment, "PaidBy");

    internal static bool MatchesHead(FeeReportFilter filter, string head) =>
        (filter.Fee.Length == 0 || string.Equals(filter.Fee, head, StringComparison.OrdinalIgnoreCase))
        && (!filter.TransportOnly || new[] { "transport", "van", "bus" }.Any(word =>
            head.IndexOf(word, StringComparison.OrdinalIgnoreCase) >= 0));

    private static bool Includes(FeeReportFilter filter, FeeRow row)
    {
        decimal due = Amount(row, "Unpaid");
        decimal credit = Amount(row, "Concession");
        if ((filter.OutstandingOnly && due <= 0) || due < filter.MinimumBalance
            || due > filter.MaximumBalance
            || (filter.Concession == "With concession" && credit <= 0)
            || (filter.Concession == "Without concession" && credit > 0))
            return false;
        bool mobileMissing = string.IsNullOrWhiteSpace(Value(row, "Mobile"));
        bool emailMissing = string.IsNullOrWhiteSpace(Value(row, "Email"));
        bool contactMatches = filter.Contact switch
        {
            "Missing mobile" => mobileMissing,
            "Missing email" => emailMissing,
            "Either missing" => mobileMissing || emailMissing,
            "Both missing" => mobileMissing && emailMissing,
            _ => true
        };
        if (!contactMatches)
            return false;
        decimal target = Amount(row, filter.Basis == "Unpaid amount" ? "Unpaid" : "Paid");
        return filter.Condition switch
        {
            "Equal to" => target == filter.Amount,
            "Greater than" => target > filter.Amount,
            "Less than" => target < filter.Amount,
            "Between" => target >= filter.Amount && target <= filter.Maximum,
            _ => true
        };
    }
}
