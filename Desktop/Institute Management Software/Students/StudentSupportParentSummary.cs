using System.Drawing.Printing;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentSupportParentSummary : RadForm
{
    public StudentSupportParentSummary() => InitializeComponent();

    internal StudentSupportParentSummary(string summary) : this() => summaryText.Text = summary;

    private void PrintSummaryClicked(object? sender, EventArgs e)
    {
        if (summaryText.TextLength == 0) return;
        using var document = CreatePrintDocument(summaryText.Text);
        using var preview = new PrintPreviewDialog { Document = document, Width = 950, Height = 740 };
        try
        {
            preview.ShowDialog(this);
        }
        catch (InvalidPrinterException error)
        {
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private static PrintDocument CreatePrintDocument(string summary)
    {
        var document = new PrintDocument { DocumentName = "Parent meeting summary" };
        int offset = 0;
        document.BeginPrint += (_, _) => offset = 0;
        document.PrintPage += (sender, page) =>
        {
            using var font = new Font("Segoe UI", 11);
            using var format = new StringFormat { FormatFlags = StringFormatFlags.LineLimit };
            var bounds = new RectangleF(page.MarginBounds.X, page.MarginBounds.Y,
                page.MarginBounds.Width, page.MarginBounds.Height);
            string remaining = summary.Substring(offset);
            page.Graphics.MeasureString(remaining, font, bounds.Size, format, out int fitted, out _);
            if (fitted == 0) return;
            page.Graphics.DrawString(remaining.Substring(0, fitted), font, Brushes.Black, bounds, format);
            offset += fitted;
            page.HasMorePages = offset < summary.Length;
        };
        return document;
    }
}
