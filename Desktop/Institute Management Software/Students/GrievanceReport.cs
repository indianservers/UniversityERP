using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceReport : RadForm
{
    public GrievanceReport() => InitializeComponent();

    internal GrievanceReport(DataTable summary) : this()
    {
        breakdown.DataSource = summary;
        printReport.Enabled = summary.Rows.Count > 0;
    }

    private void PrintReportClicked(object? sender, EventArgs e)
    {
        if (!printReport.Enabled) return;
        feedback.Text = "";
        try
        {
            using var document = new RadPrintDocument { DocumentName = Text, MiddleHeader = Text, HeaderHeight = 32 };
            breakdown.PrintPreview(document);
        }
        catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or
            System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            feedback.Text = error.Message;
        }
    }
}
