using System.Drawing.Printing;
using System.Text;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed partial class FeeReceipt : RadForm
{
    private readonly string receiptName;
    private readonly string receiptText;
    private readonly string schoolName;
    private static readonly Color Ink = Color.FromArgb(15, 23, 42);
    private static readonly Color Blue = Color.FromArgb(29, 78, 216);
    private static readonly Color PaleBlue = Color.FromArgb(239, 246, 255);
    private static readonly Color TotalBlue = Color.FromArgb(219, 234, 254);
    private enum LineKind { Body, School, Title, TableHeader, Item, Total }

    internal FeeReceipt(FeeRow receipt)
    {
        InitializeComponent();
        receiptName = $"Fee Receipt {Value(receipt, "receipt_no")}";
        Text = receiptName;
        var profile = Record(receipt, "profile");
        var student = Record(receipt, "student");
        var payment = Record(receipt, "payment");
        var text = new StringBuilder();
        foreach (string field in new[] { "school_name", "sub_line", "address_line1", "address_line2", "address_line3", "contact_info" })
        {
            string line = Value(profile, field);
            if (line.Length > 0)
                text.AppendLine(line);
        }
        text.AppendLine().AppendLine(receiptName)
            .AppendLine($"Student: {Value(student, "name")} ({Value(student, "stud_id")})")
            .AppendLine($"Admission no.: {Value(student, "admn_no")}")
            .AppendLine($"Class: {Value(student, "course")}  Section: {Value(student, "section")}  Year: {Value(student, "academic_year")}")
            .AppendLine($"Received: {Value(payment, "date")} {Value(payment, "time")}  By: {Value(payment, "paid_by")}")
            .AppendLine($"Payment mode: {Value(payment, "payment_mode")}  Reference: {Value(payment, "ack_number")}")
            .AppendLine().AppendLine($"{"Fee type",-26} {"Before",12} {"Paid now",12} {"After",12}");
        foreach (var item in Rows(receipt, "items"))
        {
            var nameLines = FeeTypeLines(Value(item, "fee_type")).ToArray();
            text.AppendLine($"{nameLines[0],-26} {Amount(item, "before_balance"),12:N2} {Amount(item, "paid_now"),12:N2} {Amount(item, "after_balance"),12:N2}");
            foreach (string continuation in nameLines.Skip(1))
                text.AppendLine(continuation);
        }
        text.AppendLine().AppendLine($"Fees paid: ₹{Amount(payment, "fee_paid"):N2}    Fine: ₹{Amount(payment, "fine_amount"):N2}")
            .AppendLine($"Total collected: ₹{Amount(payment, "total_collected"):N2}")
            .AppendLine($"Balance due: ₹{Amount(payment, "after_outstanding"):N2}")
            .AppendLine($"Status: {Value(payment, "status")}")
            .AppendLine(Value(payment, "remarks"))
            .AppendLine(Value(profile, "receipt_note"));
        receiptText = text.ToString();
        schoolName = Value(profile, "school_name");
        if (profile.TryGetValue("logo", out var logoBytes))
            logoPreview.Image = StudentPhotoImage.Decode(logoBytes as byte[]);
        if (logoPreview.Image != null)
        {
            logoPreview.Visible = true;
            int inset = logoPreview.Height + 8;
            preview.SetBounds(preview.Left, preview.Top + inset, preview.Width, preview.Height - inset);
        }
        ShowReceiptPreview();
    }

    private static IEnumerable<string> FeeTypeLines(string name)
    {
        const int nameWidth = 26;
        string remaining = name.Replace('\r', ' ').Replace('\n', ' ').Trim();
        while (remaining.Length > nameWidth)
        {
            int length = remaining.LastIndexOf(' ', nameWidth);
            if (length <= 0) length = nameWidth;
            if (char.IsHighSurrogate(remaining[length - 1])) length--;
            yield return remaining.Substring(0, length);
            remaining = remaining.Substring(length).TrimStart();
        }
        yield return remaining;
    }

    private IEnumerable<(string Text, LineKind Kind)> ReceiptLines(string content)
    {
        bool itemRows = false;
        foreach (string line in content.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None))
        {
            LineKind kind = LineKind.Body;
            if (line.Length > 0 && line == schoolName) kind = LineKind.School;
            else if (line == receiptName) kind = LineKind.Title;
            else if (line.StartsWith("Fee type ", StringComparison.Ordinal))
            {
                itemRows = true;
                kind = LineKind.TableHeader;
            }
            else if (line.StartsWith("Total collected:", StringComparison.Ordinal)) kind = LineKind.Total;
            else if (itemRows && line.Length > 0) kind = LineKind.Item;
            else if (line.Length == 0) itemRows = false;
            yield return (line, kind);
        }
    }

    private static Font ReceiptFont(LineKind kind, float scale = 1) => kind switch
    {
        LineKind.School => new Font("Segoe UI", 20F * scale, FontStyle.Bold),
        LineKind.Title => new Font("Segoe UI", 14F * scale, FontStyle.Bold),
        LineKind.Total => new Font("Segoe UI", 11F * scale, FontStyle.Bold),
        LineKind.TableHeader => new Font("Consolas", 10F * scale, FontStyle.Bold),
        LineKind.Item => new Font("Consolas", 10F * scale),
        _ => new Font("Segoe UI", 10F * scale)
    };

    private static Color Foreground(LineKind kind) =>
        kind is LineKind.Title or LineKind.TableHeader ? Blue : Ink;

    private static Color Background(LineKind kind) => kind switch
    {
        LineKind.TableHeader => PaleBlue,
        LineKind.Total => TotalBlue,
        _ => Color.White
    };

    private void ShowReceiptPreview()
    {
        foreach (var (line, kind) in ReceiptLines(receiptText))
        {
            using var font = ReceiptFont(kind);
            preview.Select(preview.TextLength, 0);
            preview.SelectionIndent = 16;
            preview.SelectionFont = font;
            preview.SelectionColor = Foreground(kind);
            preview.SelectionBackColor = Background(kind);
            preview.SelectedText = line + "\n";
        }
        preview.Select(0, 0);
        preview.ScrollToCaret();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && logoPreview?.Image != null)
        {
            logoPreview.Image.Dispose();
            logoPreview.Image = null;
        }
        base.Dispose(disposing);
    }

    private bool DrawReceiptPage(Graphics graphics, RectangleF area, (string Text, LineKind Kind)[] lines,
        ref int index, ref int offset, float scale)
    {
        float y = area.Top;
        float inset = 6 * scale;
        if (index == 0 && offset == 0 && logoPreview.Image is Image logo && area.Height >= 150 * scale)
        {
            float ratio = Math.Min(72 * scale / logo.Width, 56 * scale / logo.Height);
            graphics.DrawImage(logo, area.Left + inset, y, logo.Width * ratio, logo.Height * ratio);
            y += logo.Height * ratio + inset;
        }
        using var format = new StringFormat { FormatFlags = StringFormatFlags.LineLimit };
        while (index < lines.Length)
        {
            var (line, kind) = lines[index];
            using var font = ReceiptFont(kind, scale);
            float width = area.Width - inset * 2;
            float availableHeight = area.Bottom - y - inset;
            int characters = 0;
            float textHeight = font.GetHeight(graphics);
            if (line.Length > 0 && width > 0 && availableHeight >= textHeight)
            {
                string remaining = line.Substring(offset);
                textHeight = graphics.MeasureString(remaining, font, new SizeF(width, availableHeight),
                    format, out characters, out _).Height;
                if (characters > 0 && characters < remaining.Length &&
                    !char.IsWhiteSpace(remaining[characters]) && !char.IsWhiteSpace(remaining[characters - 1]))
                {
                    int boundary = remaining.LastIndexOf(' ', characters - 1);
                    if (boundary > 0) characters = boundary + 1;
                }
            }
            if (availableHeight < textHeight || (line.Length > 0 && characters == 0))
            {
                if (y == area.Top) throw new InvalidOperationException("The page is too small for this receipt.");
                break;
            }
            if (line.Length > 0)
            {
                using var background = new SolidBrush(Background(kind));
                using var foreground = new SolidBrush(Foreground(kind));
                graphics.FillRectangle(background, area.Left, y, area.Width, textHeight + inset);
                graphics.DrawString(line.Substring(offset, characters), font, foreground,
                    new RectangleF(area.Left + inset, y + inset / 2, width, textHeight + inset / 2), format);
            }
            y += textHeight + inset;
            offset += characters;
            if (offset < line.Length) break;
            offset = 0;
            index++;
        }
        return index < lines.Length;
    }

    internal void Print(IWin32Window owner) => PrintStyled(owner, receiptText, false);

    private void PrintStyled(IWin32Window owner, string content, bool halfPage)
    {
        using var document = new PrintDocument { DocumentName = receiptName };
        using var dialog = new PrintDialog { Document = document, UseEXDialog = true };
        if (dialog.ShowDialog(owner) != DialogResult.OK) return;
        var lines = ReceiptLines(content).ToArray();
        int index = 0;
        int offset = 0;
        document.BeginPrint += (_, _) => { index = 0; offset = 0; };
        document.PrintPage += (_, page) =>
        {
            RectangleF area = page.MarginBounds;
            if (halfPage) area.Height /= 2;
            page.HasMorePages = DrawReceiptPage(page.Graphics, area, lines, ref index, ref offset, halfPage ? 0.8F : 1F);
        };
        document.Print();
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData != (Keys.Control | Keys.P))
            return base.ProcessCmdKey(ref msg, keyData);
        print.PerformClick();
        return true;
    }

    private void PrintClick(object? sender, EventArgs e) => PrintReceipt(receiptText);
    private void DuplicateClick(object? sender, EventArgs e) =>
        PrintReceipt("ORIGINAL\r\n" + receiptText + "\r\nDUPLICATE\r\n" + receiptText);
    private void HalfClick(object? sender, EventArgs e) => PrintReceipt(receiptText, halfPage: true);
    private void PdfClick(object? sender, EventArgs e)
    {
        using var dialog = new SaveFileDialog { Filter = "PDF document|*.pdf", FileName = receiptName + ".pdf" };
        if (dialog.ShowDialog(this) != DialogResult.OK)
            return;
        try { SaveReceiptPdf(dialog.FileName); }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void SaveReceiptPdf(string path)
    {
        var lines = ReceiptLines(receiptText).ToArray();
        int index = 0;
        int offset = 0;
        FeeReportExport.PdfPages(path, 612, 792, (_, graphics, area) =>
        {
            if (index == lines.Length) return false;
            DrawReceiptPage(graphics, area, lines, ref index, ref offset, 1F);
            return true;
        });
    }

    private void PrintReceipt(string content, bool halfPage = false)
    {
        try
        {
            PrintStyled(this, content, halfPage);
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
