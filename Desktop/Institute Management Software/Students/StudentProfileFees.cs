using MySql.Data.MySqlClient;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static class StudentProfileFees
{
    internal sealed record Due(string Type, decimal Expected, decimal Paid, decimal Concession, decimal Balance);
    internal sealed record Payment(string Date, string Receipt, string Type, decimal Amount, string Mode);
    internal sealed record View(string Summary, Due[] Dues, Payment[] Payments);

    internal static async Task<View> ReadAsync(MySqlConnection db, string id, string? year = null)
    {
        try
        {
            if (year == null)
            {
                using var years = await LocalQuery.ReadAsync(db, "SELECT AcademicYear FROM academicyear LIMIT 1").ConfigureAwait(false);
                year = years.Rows.Count == 0 ? "" : LocalQuery.Text(years.Rows[0], "AcademicYear");
            }
            if (year.Length == 0) return new View("No current academic year is configured.", [], []);
            var ledger = FeeService.ReadLedger(db, id, year);
            var dues = ((FeeRow[])ledger["fee_data"]).Select(row => new Due(Value(row, "FeeType"),
                Amount(row, "TotalFee"), Amount(row, "Paid"), Amount(row, "Concession"), Amount(row, "Balance"))).ToArray();
            var payments = ((FeeRow[])ledger["transaction_history"]).Select(row => new Payment(Value(row, "On_Date"),
                Value(row, "Fee_Reciept_No"), Value(row, "Type"), Amount(row, "Amount_Paid"), Value(row, "Payment_Mode"))).ToArray();
            string summary = $"{year} · Expected {dues.Sum(item => item.Expected):N2} · Paid {dues.Sum(item => item.Paid):N2}" +
                $" · Concession {dues.Sum(item => item.Concession):N2} · Balance {dues.Sum(item => item.Balance):N2}";
            return new View(summary, dues, payments);
        }
        catch (MySqlException error) when (error.Number is 1054 or 1146)
        {
            return new View("Fee data is unavailable in this database.", [], []);
        }
    }
}
