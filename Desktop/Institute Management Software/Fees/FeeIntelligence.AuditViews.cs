using System.Data;
using Telerik.WinControls.UI.Data;
using static Institute_Management_Software.FeeIntelligenceData;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligence
{
    private void AuditViewChanged(object? sender, PositionChangedEventArgs e)
    {
        if (visible == null || loading || bindingAuditGrid) return;
        string name = Choice(auditView);
        try
        {
            RebindAuditGrid(AuditViewRows(visible, name, appliedStructure), name, appliedStructure);
            UpdateActions();
        }
        catch (Exception error) when (error is InvalidOperationException or OverflowException)
        {
            status.Text = error.Message;
            int last = Array.IndexOf(AuditViewNames, auditGridView);
            bindingAuditGrid = true;
            try { auditView.SelectedIndex = Math.Max(0, last); }
            finally { bindingAuditGrid = false; }
        }
    }

    private static DataTable AuditViewRows(Ledger ledger, string view, string structure) => view switch
    {
        ExceptionsOnly => BuildAudit(ledger.Entries.Where(entry => entry.Review.Any()).ToArray()),
        RefundsOnly => BuildAudit(ledger.Entries.Where(entry => entry.Refund).ToArray()),
        FeeBalances => BuildAuditBalances(ledger.Accounts, structure == "All in one row"),
        _ => BuildAudit(ledger.Entries)
    };

    internal static DataTable BuildAuditBalances(Account[] accounts, bool byStudent)
    {
        var data = Table(("Student ID", typeof(string)), ("Student", typeof(string)), ("Course", typeof(string)),
            ("Section", typeof(string)), ("Mobile", typeof(string)));
        if (!byStudent)
            data.Columns.Add("Fee head");
        string[] heads = byStudent ? accounts.Select(account => account.Head).Distinct().OrderBy(value => value).ToArray() : [];
        foreach (string label in heads) data.Columns.Add($"Fee head: {label}", typeof(decimal));
        foreach (string caption in new[] { "Gross demand", "Concessions", "Net demand", "Received", "Refunds", "Net collected", "Outstanding", "Advance" })
            data.Columns.Add(caption, typeof(decimal));
        data.Columns.Add("Status");
        data.Columns.Add("Review flags");

        var groups = byStudent ? accounts.GroupBy(account => account.Id).Select(group => group.ToArray()) :
            accounts.Select(account => new[] { account });
        foreach (var group in groups)
        {
            var account = group[0];
            var totals = new Totals(group);
            var row = data.NewRow();
            row["Student ID"] = account.Id;
            row["Student"] = account.Name;
            row["Course"] = account.Course;
            row["Section"] = account.Section;
            row["Mobile"] = account.Mobile;
            if (byStudent)
            {
                var values = group.ToDictionary(item => item.Head, item => item.Net);
                foreach (string label in heads)
                    row[$"Fee head: {label}"] = values.TryGetValue(label, out long amount) ? Rupees(amount) : 0m;
            }
            else row["Fee head"] = account.Head;
            row["Gross demand"] = Rupees(totals.Gross);
            row["Concessions"] = Rupees(totals.Concession);
            row["Net demand"] = Rupees(totals.Net);
            row["Received"] = Rupees(totals.Received);
            row["Refunds"] = Rupees(totals.Refunds);
            row["Net collected"] = Rupees(totals.Paid);
            row["Outstanding"] = Rupees(totals.Outstanding);
            row["Advance"] = Rupees(totals.Advance);
            row["Status"] = totals.Advance > 0 ? "Advance" : totals.Outstanding == 0 ? "Settled" :
                totals.Paid > 0 ? "Partial" : "Unpaid";
            row["Review flags"] = string.Join("; ", group.SelectMany(item => item.Flags).Distinct());
            data.Rows.Add(row);
        }
        return data;
    }

    private static string AuditGridAmount(DataRowView[] rows)
    {
        if (rows.Length == 0) return "";
        bool balance = rows[0].DataView.Table?.Columns.Contains("Net collected") == true;
        decimal total = balance ? rows.Sum(row => (decimal)row["Net collected"]) :
            rows.Sum(row => Equals(row["Type"], "Refund") ? -(decimal)row["Amount"] : (decimal)row["Amount"]);
        string label = balance ? "Session net collected" : "Net cash flow";
        return $"  •  {label} ₹{total.ToString("N2", Indian)}";
    }
}
