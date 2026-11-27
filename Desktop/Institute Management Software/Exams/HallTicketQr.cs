using System.Drawing.Drawing2D;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;
using Telerik.WinControls.UI.Barcode.Symbology;
using static Institute_Management_Software.HallTicketsData;

namespace Institute_Management_Software;

internal static class HallTicketQr
{
    internal static void Draw(Graphics graphics, RectangleF area, Ticket ticket, School school, bool studio = false)
    {
        var fields = new Dictionary<string, string>();
        if (!studio) fields.Add("institution", school.Name);
        fields.Add("student", ticket.Student.Id);
        fields.Add("ticket", ticket.Number);
        fields.Add("exam", ticket.Exam);
        fields.Add("year", ticket.Year);

        var code = new QRCode { Version = 0, CodeMode = CodeMode.Byte,
            ErrorCorrectionLevel = ErrorCorrectionLevel.M, ECIMode = ECIMode.UTF8 };
        // Escape non-ASCII code units so scanners recover the original JSON text
        // regardless of the byte encoding used by the barcode renderer.
        string payload = Regex.Replace(new JavaScriptSerializer().Serialize(fields), "[^\\x00-\\x7f]",
            match => $"\\u{(int)match.Value[0]:x4}");
        using var encoder = new RadBarcode { Symbology = code, Value = payload };
        bool[,] modules = code.BinaryMatrix;
        int size = modules.GetLength(0);
        // A four-module clear border keeps the symbol readable against the ticket artwork.
        float scale = Math.Min(area.Width, area.Height) / (size + 8);
        float left = area.Left + (area.Width - size * scale) / 2;
        float top = area.Top + (area.Height - size * scale) / 2;
        var state = graphics.Save();
        graphics.SmoothingMode = SmoothingMode.None;
        graphics.FillRectangle(Brushes.White, area);
        for (int row = 0; row < size; row++)
            for (int column = 0; column < size; column++)
                if (modules[row, column])
                    graphics.FillRectangle(Brushes.Black, left + column * scale, top + row * scale, scale, scale);
        graphics.Restore(state);
    }
}

