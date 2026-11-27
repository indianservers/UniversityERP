using System.Data;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeIntelligenceData;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligenceInspector : RadForm
{
    private static readonly CultureInfo Indian = CultureInfo.GetCultureInfo("en-IN");
    private Entry? entry;
    private Account? inspectedAccount;
    private Ledger? ledger;
    private string year = "";
    private Entry[] accountEntries = [];
    private bool auditLoaded;
    private bool readingAudit;
    private string? receiptNumber;

    public FeeIntelligenceInspector() => InitializeComponent();

    internal FeeIntelligenceInspector(Account account, Entry? selected, Snapshot snapshot) : this()
    {
        entry = selected;
        inspectedAccount = account;
        ledger = snapshot.Current;
        year = snapshot.Year;
        student.Text = $"{account.Name}\n{account.Id} · {account.Course} {account.Section} · {year}";
        accountEntries = ledger.Entries.Where(row => row.Account.Key == account.Key)
            .OrderBy(row => row.Date).ThenBy(row => row.Time).ToArray();
        string details = selected == null
            ? "Account balance. No matching transaction in the selected scope."
            : $"Record: {selected.Id} · {selected.Kind}\r\nTransaction amount: {Money(selected.Amount)}\r\nTransaction date: {DateLabel(selected)}\r\n" +
                $"Payment mode: {selected.Mode}\r\nReceipt: {Present(selected.Receipt)}\r\nReference: {Present(selected.Reference)}\r\n" +
                $"Payer: {Present(selected.Payer)}";
        IEnumerable<string> findings = selected?.Review ?? account.Flags;
        detailText.Text = $"Fee head: {account.Head}\r\n{details}\r\n\r\nSession net demand: {Money(account.Net)}\r\n" +
            $"Session net collected: {Money(account.Paid)}\r\nAccount pending: {Money(account.Outstanding)}\r\n" +
            $"Advance: {Money(account.Advance)}\r\n\r\nReview findings\r\n" +
            $"{(findings.Any() ? string.Join("\r\n", findings) : "No configured rule triggered.")}\r\n{selected?.Details}";
        timeline.DataSource = Rows(accountEntries);
        ShowReceiptList();
        tabs.SelectedPage = detailsPage;
    }

    private static string DateLabel(Entry row) =>
        $"{Present(row.Date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? row.RawDate)} {row.Time}".TrimEnd();
    private static string Present(string value) => value.Length == 0 ? "Not recorded" : value;
    private static string Money(long paise) => "₹" + (paise / 100m).ToString("N2", Indian);

    private static DataTable Rows(IEnumerable<Entry> entries)
    {
        var data = new DataTable();
        data.Columns.Add("Record");
        data.Columns.Add("Student ID");
        data.Columns.Add("Student");
        data.Columns.Add("Fee head");
        data.Columns.Add("Kind");
        data.Columns.Add("Date");
        data.Columns.Add("Mode");
        data.Columns.Add("Receipt");
        data.Columns.Add("Amount (INR)", typeof(decimal));
        data.Columns.Add("Flags");
        foreach (var row in entries)
            data.Rows.Add(row.Id, row.Account.Id, row.Account.Name, row.Account.Head, row.Kind, DateLabel(row),
                row.Mode, row.Receipt, row.Amount / 100m, string.Join("; ", row.Review));
        return data;
    }

    private void ShowReceiptList()
    {
        receiptNumber = null;
        var source = Rows(accountEntries.Where(row => row.Receipt.Length > 0));
        receipts.DataSource = source;
        viewReceipt.Text = "View receipt lines";
        viewReceipt.Enabled = source.Rows.Count > 0;
        receiptStatus.Text = viewReceipt.Enabled ? "Receipts recorded for this fee account" : "No receipt recorded for this fee account.";
        download.Text = "Download record";
    }

    private Entry[] ReceiptEntries(string number) =>
        ledger?.Entries.Where(row => row.Receipt == number).ToArray() ?? [];

    private void ViewReceiptClick(object? sender, EventArgs e)
    {
        if (receiptNumber != null)
        {
            ShowReceiptList();
            return;
        }
        OpenReceipt(receipts.CurrentRow);
    }

    private void ReceiptDoubleClick(object? sender, GridViewCellEventArgs e) => OpenReceipt(e.Row);

    private void OpenReceipt(GridViewRowInfo? gridRow)
    {
        if (receiptNumber != null || gridRow?.DataBoundItem is not DataRowView row) return;
        var number = (string)row["Receipt"];
        if (number.Length == 0) return;
        var lines = ReceiptEntries(number);
        try
        {
            long total = Sum(lines.Select(line => line.Amount));
            receiptStatus.Text = $"Receipt {number} · {lines.Length:N0} lines · {Money(total)}";
        }
        catch (InvalidOperationException error)
        {
            receiptStatus.Text = error.Message;
            return;
        }
        receiptNumber = number;
        receipts.DataSource = Rows(lines);
        viewReceipt.Text = "Back to receipts";
        download.Text = "Download receipt";
    }

    private async void InspectorTabChanged(object? sender, EventArgs e)
    {
        if (download == null) return;
        download.Text = tabs.SelectedPage == receiptsPage && receiptNumber != null ? "Download receipt" : "Download record";
        if (tabs.SelectedPage != auditPage || inspectedAccount == null || auditLoaded || readingAudit) return;
        readingAudit = true;
        auditStatus.Text = "Reading existing fee audit records…";
        try
        {
            var rows = await LoadInspectorAuditAsync(inspectedAccount.Id, year);
            if (IsDisposed) return;
            audit.DataSource = rows;
            auditLoaded = true;
            auditStatus.Text = rows.Rows.Count == 0 ? "No stored audit events for this student and session." :
                $"{rows.Rows.Count:N0} stored audit events, latest first (up to 200).";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) auditStatus.Text = "Audit history is unavailable. Reopen this tab to retry.";
        }
        finally { readingAudit = false; }
    }

    private void DownloadClick(object? sender, EventArgs e)
    {
        if (inspectedAccount == null) return;
        using var dialog = new SaveFileDialog { Filter = "CSV files|*.csv", FileName = "FeeIntelligence-record.csv" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var data = tabs.SelectedPage == receiptsPage && receiptNumber != null ? Rows(ReceiptEntries(receiptNumber)) :
            entry != null ? Rows([entry]) : FeeIntelligence.BuildAuditBalances([inspectedAccount], false);
        try
        {
            using var writer = new StreamWriter(dialog.FileName, false, new UTF8Encoding(true));
            writer.WriteLine(string.Join(",", data.Columns.Cast<DataColumn>().Select(column => FeeAuditLog.CsvValue(column.ColumnName))));
            foreach (DataRow row in data.Rows)
                writer.WriteLine(string.Join(",", row.ItemArray.Select(value => value is decimal amount
                    ? amount.ToString("F2", CultureInfo.InvariantCulture)
                    : FeeAuditLog.CsvValue(Convert.ToString(value, CultureInfo.InvariantCulture) ?? ""))));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, error.Message, "Download record", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
