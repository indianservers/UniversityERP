using System.Data;
using System.Text;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligenceHeadAccounts : RadForm
{
    private DataTable? rows;
    private (string Key, object Value)[] exportMetadata = [];

    public FeeIntelligenceHeadAccounts() => InitializeComponent();

    internal FeeIntelligenceHeadAccounts(string title, DataTable accounts, string totals,
        bool canApplySegment, (string Key, object Value)[] metadata) : this()
    {
        Text = title;
        applySegment.Visible = canApplySegment;
        summary.Text = totals + (accounts.Rows.Count > 250 ? " · Showing the first 250 accounts" : "");
        rows = accounts;
        exportMetadata = metadata;
        var shown = accounts.Clone();
        foreach (DataRow row in accounts.Rows.Cast<DataRow>().Take(250)) shown.ImportRow(row);
        accountsGrid.DataSource = shown;
        foreach (var column in accountsGrid.Columns)
        {
            column.Width = Math.Max(105, column.HeaderText.Length * 8 + 20);
            if (column.DataType == typeof(decimal)) column.FormatString = "{0:N2}";
        }
    }

    private void ExportAccountsClick(object? sender, EventArgs e)
    {
        if (rows == null || rows.Rows.Count == 0) return;
        using var dialog = new SaveFileDialog
        {
            FileName = "FeeIntelligence-supporting-accounts.csv",
            DefaultExt = "csv",
            Filter = "CSV files|*.csv"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            using var writer = new StreamWriter(dialog.FileName, false, new UTF8Encoding(true));
            foreach (var item in exportMetadata)
                writer.WriteLine($"{FeeReportExport.CsvCell(item.Key)},{FeeIntelligence.ExportCell(item.Value)}");
            writer.WriteLine();
            var columns = FeeIntelligence.AccountExportColumns(rows);
            writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell(column.Header))));
            foreach (DataRow row in rows.Rows)
                writer.WriteLine(string.Join(",", columns.Select(column =>
                    FeeIntelligence.ExportCell(row[column.Key]))));
            summary.Text += $"    •    Exported {rows.Rows.Count:N0} accounts.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, error.Message, "Supporting accounts", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
