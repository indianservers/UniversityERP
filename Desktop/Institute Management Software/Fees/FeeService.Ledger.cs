using System.Data;
using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed partial class FeeService
{
    private static FeeRow GetStudent(MySqlConnection db, MySqlTransaction? tx, string id) =>
        Read(db, tx, "SELECT * FROM studfulldetails WHERE Stud_ID=@student LIMIT 1", ("student", Required(id, "student")))
            .FirstOrDefault() ?? throw new InvalidOperationException("The student no longer exists.");

    private static Dictionary<string, (decimal Amount, int Installments)> ExpectedFees(
        MySqlConnection db, MySqlTransaction? tx, FeeRow student, string year, string? courseOverride = null)
    {
        string course = courseOverride ?? Value(student, "Course");
        string seat = Value(student, "Seattype").Trim();
        bool hostel = new[] { "1", "true", "yes", "y" }.Contains(Value(student, "Hostler").Trim(), StringComparer.OrdinalIgnoreCase);
        var result = new Dictionary<string, (decimal Amount, int Installments)>(StringComparer.OrdinalIgnoreCase);
        var masters = Read(db, tx, """
            SELECT Type,Amount,Installments,StudSeatType FROM fees_feestructure
            WHERE Course=@course AND AcademicYear=@year AND AddToDue=1 ORDER BY ID
            """, ("course", course), ("year", year));
        foreach (var master in masters)
        {
            string target = Value(master, "StudSeatType").Trim();
            bool eligible = target.Length == 0 || target.Equals("ALL", StringComparison.OrdinalIgnoreCase)
                || (target.Equals("Hostel", StringComparison.OrdinalIgnoreCase) ? hostel :
                    target.Equals(seat, StringComparison.OrdinalIgnoreCase));
            string type = Value(master, "Type");
            if (eligible && type.Length > 0 && !result.ContainsKey(type))
                result.Add(type, (Round(Amount(master, "Amount")), Math.Max(1, Math.Min(24, (int)Amount(master, "Installments")))));
        }

        foreach (var row in Read(db, tx, """
            SELECT Type,Amount FROM fees_studentfeesstructure
            WHERE Stud_ID=@student AND Course=@course AND AcademicYear=@year ORDER BY ID
            """, ("student", Value(student, "Stud_ID")), ("course", course), ("year", year)))
        {
            string type = Value(row, "Type");
            if (result.TryGetValue(type, out var fee))
                result[type] = (Round(Amount(row, "Amount")), fee.Installments);
        }
        return result;
    }

    private static Dictionary<string, decimal> ActiveCredits(MySqlConnection db, MySqlTransaction? tx, string id, string year) =>
        Read(db, tx, $"""
            SELECT Feetype,SUM(Amount) AS Total FROM fee_consessions WHERE Stud_ID=@student AND AcademicYear=@year
              AND {ActiveConcession} GROUP BY Feetype
            """, ("student", id), ("year", year)).Where(row => Value(row, "Feetype").Length > 0)
        .ToDictionary(row => Value(row, "Feetype"), row => Round(Amount(row, "Total")), StringComparer.OrdinalIgnoreCase);

    private static decimal TotalByType(IEnumerable<FeeRow> rows, string type) => Round(rows.Where(row =>
        Value(row, "Type").Equals(type, StringComparison.OrdinalIgnoreCase)).Sum(row => Amount(row, "Amount_Paid")));

    private static decimal Credit(Dictionary<string, decimal> credits, string type) =>
        credits.TryGetValue(type, out decimal amount) ? amount : 0m;

    private static (int? Number, decimal Amount) NextInstallment(decimal net, decimal paid, int count)
    {
        decimal cents = decimal.Round(Math.Max(0, net) * 100);
        decimal increment = Math.Floor(cents / count);
        decimal remainder = cents % count;
        decimal cumulative = 0;
        for (int number = 1; number <= count; number++)
        {
            cumulative += increment + (number <= remainder ? 1 : 0);
            if (paid * 100 < cumulative)
                return (number, Round(cumulative / 100 - paid));
        }
        return (null, 0);
    }

    private static FeeRow[] History(MySqlConnection db, MySqlTransaction? tx, string id, string year) => Read(db, tx, """
        SELECT * FROM fees_feestransactions WHERE Stud_ID=@student AND AcademicYear=@year ORDER BY ID DESC
        """, ("student", id), ("year", year));

    private static FeeRow StudentSummary(FeeRow student, string year) => new()
    {
        ["stud_id"] = Value(student, "Stud_ID"), ["name"] = Value(student, "Stud_Name"),
        ["course"] = Value(student, "Course"), ["section"] = Value(student, "Section"),
        ["admn_no"] = Value(student, "AdmnNo"), ["father_name"] = Value(student, "Father_Name"),
        ["mother_name"] = Value(student, "Mother_Name"), ["mobile"] = Value(student, "MobileNumber"),
        ["academic_year"] = year
    };

    internal Task<FeeRow> GetLedgerAsync(string studentId, string year) => ReadAsync(db => ReadLedger(db, studentId, year));

    internal static FeeRow ReadLedger(MySqlConnection db, string studentId, string year)
    {
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var student = GetStudent(db, tx, studentId);
        var history = History(db, tx, studentId, year);
        var credits = ActiveCredits(db, tx, studentId, year);
        var dues = new List<FeeRow>();
        foreach (var entry in ExpectedFees(db, tx, student, year).OrderBy(entry => entry.Key))
        {
            string type = entry.Key;
            var (expected, count) = entry.Value;
            decimal paid = TotalByType(history, type);
            decimal credit = Credit(credits, type);
            var (number, next) = NextInstallment(expected - credit, Math.Max(0, paid), count);
            dues.Add(new FeeRow
            {
                ["FeeType"] = type, ["TotalFee"] = expected, ["Paid"] = paid, ["Concession"] = credit,
                ["Balance"] = expected - credit - paid, ["Installments"] = count,
                ["NextInstallment"] = number!, ["NextInstallmentAmount"] = next
            });
        }
        return new FeeRow { ["student"] = StudentSummary(student, year), ["fee_data"] = dues.ToArray(),
            ["transaction_history"] = history };
    }

    internal Task<FeeRow> ProcessPaymentAsync(FeeRow student, string year, DateTime date, DateTime time,
        string paidBy, string mode, string acknowledgement, string details, decimal fine,
        IEnumerable<(string Type, decimal Amount)> selected)
    {
        var payments = selected.Select(item => (Type: Required(item.Type, "fee type"), Amount: Money(item.Amount)))
            .Where(item => item.Amount > 0)
            .GroupBy(item => item.Type, StringComparer.OrdinalIgnoreCase)
            .Select(group => (Type: group.Key, Amount: group.Sum(item => item.Amount))).ToList();
        Money(fine);
        if (payments.Count == 0 && fine == 0)
            throw new InvalidOperationException("Enter a positive payment amount or fine.");
        mode = string.IsNullOrWhiteSpace(mode) ? "Cash" : mode.Trim();
        if (!mode.Equals("Cash", StringComparison.OrdinalIgnoreCase) && string.IsNullOrWhiteSpace(acknowledgement))
            throw new InvalidOperationException("Enter the acknowledgement or UTR number for this payment.");
        string id = Required(Value(student, "stud_id"), "student");
        return WriteAsync((db, tx) =>
        {
            string resolvedYear = year.Trim();
            if (resolvedYear.Length == 0)
                resolvedYear = Convert.ToString(Scalar(db, tx, "SELECT AcademicYear FROM academicyear LIMIT 1"))?.Trim() ?? "";
            if (resolvedYear.Length == 0)
                throw new InvalidOperationException("The current academic year is not configured.");

            var current = Read(db, tx, "SELECT * FROM studfulldetails WHERE Stud_ID=@student LIMIT 1 FOR UPDATE", ("student", id))
                .FirstOrDefault() ?? throw new InvalidOperationException("The student no longer exists.");
            if (Flag(current, "Deactive") || Value(current, "Course") != Value(student, "course")
                || Value(current, "Section") != Value(student, "section"))
                throw new InvalidOperationException("The student's enrollment changed. Reload the student before collecting.");
            var expected = ExpectedFees(db, tx, current, resolvedYear);
            var history = History(db, tx, id, resolvedYear);
            var credits = ActiveCredits(db, tx, id, resolvedYear);
            foreach (var payment in payments)
            {
                if (!expected.TryGetValue(payment.Type, out var fee))
                    throw new InvalidOperationException($"No fee structure found for {payment.Type}.");
                decimal balance = Math.Max(0, fee.Amount - TotalByType(history, payment.Type) - Credit(credits, payment.Type));
                if (payment.Amount > balance)
                    throw new InvalidOperationException($"Payment exceeds the balance for {payment.Type}. Available: {balance:N2}.");
            }

            int receipt = NextPaymentNumber(db, tx, "receipt_no", "Fee_Reciept_No");
            string snapshot = json.Serialize(credits);
            const string fineLabel = "Late Fee";
            string payer = string.IsNullOrWhiteSpace(paidBy) ? "N/A" : paidBy.Trim();
            var lines = fine > 0 ? payments.Append(("Fine : " + fineLabel, fine)) : payments;
            foreach (var (type, amount) in lines)
            {
                int record = NextPaymentNumber(db, tx, "transaction_id", "ID");
                Execute(db, tx, """
                    INSERT INTO fees_feestransactions
                      (ID,Stud_ID,ST_Name,Course,Section,Amount_Paid,On_Date,Type,Details,Time,PaidBy,Payment_Mode,
                       Ack_Number,AcademicYear,Fee_Reciept_No,ConcessionSnapshot)
                    VALUES(@record,@student,@name,@course,@section,@amount,@date,@type,@details,@time,@paidBy,@mode,
                           @reference,@year,@receipt,@snapshot)
                    """, ("record", record), ("student", id), ("name", Value(current, "Stud_Name")),
                    ("course", Value(current, "Course")), ("section", Value(current, "Section")), ("amount", amount),
                    ("date", Date(date)), ("type", type), ("details", details.Trim()), ("time", Time(time)),
                    ("paidBy", payer), ("mode", mode),
                    ("reference", acknowledgement.Trim()), ("year", resolvedYear), ("receipt", receipt), ("snapshot", snapshot));
            }
            var audit = new FeeRow(current) { ["AcademicYear"] = resolvedYear, ["Fee_Reciept_No"] = receipt,
                ["Amount"] = payments.Sum(item => item.Amount) + fine };
            Audit(db, tx, "PROCESS_PAYMENT", "fees_receipt", receipt, audit,
                after: new
                {
                    payments = payments.Select(item => new { fee_type = item.Type, amount = item.Amount }).ToArray(),
                    fine_amount = fine, fine_type = fine > 0 ? fineLabel : "", paid_by = payer, payment_mode = mode,
                    ack_number = acknowledgement.Trim(), date = Date(date), time = Time(time)
                }, remarks: details.Trim());
            return new FeeRow { ["receipt_no"] = receipt };
        }, payment: true);
    }

    internal Task<FeeRow> GetReceiptAsync(int receiptNo, string year) => ReadAsync(db =>
    {
        using var tx = db.BeginTransaction(IsolationLevel.RepeatableRead);
        var rows = Read(db, tx, """
            SELECT * FROM fees_feestransactions WHERE Fee_Reciept_No=@receipt AND (@year='' OR AcademicYear=@year)
            ORDER BY ID
            """, ("receipt", receiptNo), ("year", year));
        var first = rows.FirstOrDefault() ?? throw new InvalidOperationException("The receipt was not found.");
        string studentId = Value(first, "Stud_ID");
        string receiptYear = Value(first, "AcademicYear");
        var student = Read(db, tx, "SELECT * FROM studfulldetails WHERE Stud_ID=@student LIMIT 1", ("student", studentId)).FirstOrDefault()
            ?? new FeeRow { ["Stud_ID"] = studentId, ["Stud_Name"] = Value(first, "ST_Name"), ["Course"] = Value(first, "Course"),
                ["Section"] = Value(first, "Section") };
        if (rows.Any(row => Value(row, "Stud_ID") != studentId || Value(row, "AcademicYear") != receiptYear))
            throw new InvalidOperationException("This receipt number belongs to more than one student or year.");
        string snapshot = Value(first, "ConcessionSnapshot");
        var credits = snapshot.Length == 0 ? ActiveCredits(db, tx, studentId, receiptYear)
            : new Dictionary<string, decimal>(json.Deserialize<Dictionary<string, decimal>>(snapshot), StringComparer.OrdinalIgnoreCase);
        var fees = ExpectedFees(db, tx, student, receiptYear, Value(first, "Course"));
        int firstId = Convert.ToInt32(first["ID"]);
        int lastId = Convert.ToInt32(rows[rows.Length - 1]["ID"]);
        var history = History(db, tx, studentId, receiptYear);
        var before = history.Where(row => Convert.ToInt32(row["ID"]) < firstId).ToArray();
        var through = history.Where(row => Convert.ToInt32(row["ID"]) <= lastId).ToArray();
        decimal Outstanding(FeeRow[] transactions) => fees.Sum(fee =>
            Math.Max(0, fee.Value.Amount - Credit(credits, fee.Key) - TotalByType(transactions, fee.Key)));
        decimal outstanding = Outstanding(through);
        var items = rows.GroupBy(row => Value(row, "Type"), StringComparer.OrdinalIgnoreCase).Select(group =>
        {
            decimal paid = TotalByType(group, group.Key);
            decimal balance = fees.TryGetValue(group.Key, out var fee)
                ? Math.Max(0, fee.Amount - Credit(credits, group.Key) - TotalByType(before, group.Key)) : 0m;
            return new FeeRow
            {
                ["fee_type"] = group.Key, ["paid_now"] = paid,
                ["before_balance"] = balance, ["after_balance"] = Math.Max(0, balance - paid)
            };
        }).ToArray();
        decimal total = items.Sum(item => Amount(item, "paid_now"));
        decimal fine = items.Where(item => Value(item, "fee_type").StartsWith("Fine", StringComparison.OrdinalIgnoreCase))
            .Sum(item => Amount(item, "paid_now"));
        var profile = Read(db, tx, "SELECT * FROM school_profile WHERE id=1 LIMIT 1").FirstOrDefault() ?? new FeeRow();
        return new FeeRow
        {
            ["receipt_no"] = receiptNo, ["student"] = StudentSummary(student, receiptYear), ["profile"] = profile, ["items"] = items,
            ["payment"] = new FeeRow
            {
                ["date"] = Value(first, "On_Date"), ["time"] = Value(first, "Time"), ["paid_by"] = Value(first, "PaidBy"),
                ["payment_mode"] = Value(first, "Payment_Mode") is { Length: > 0 } mode ? mode : Value(first, "PaidBy"),
                ["ack_number"] = Value(first, "Ack_Number"), ["remarks"] = Value(first, "Details"),
                ["total_collected"] = total, ["fee_paid"] = total - fine, ["fine_amount"] = fine,
                ["before_outstanding"] = Outstanding(before), ["after_outstanding"] = outstanding,
                ["status"] = outstanding > 0 ? "Partially Paid" : "Paid"
            }
        };
    });

}
