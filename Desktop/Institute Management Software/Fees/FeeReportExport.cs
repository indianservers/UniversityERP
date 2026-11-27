using System.Globalization;
using System.Drawing.Imaging;
using System.IO.Compression;
using System.Text;
using System.Xml;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal static partial class FeeReportExport
{
    internal sealed record Worksheet(string Name, (string Key, string Header)[] Columns, FeeRow[] Rows);

    internal static string CsvCell(string text)
    {
        string trimmed = text.TrimStart();
        if ((trimmed.Length > 0 && "=+-@".Contains(trimmed[0])) ||
            (text.Length > 0 && text[0] is '\t' or '\r' or '\n'))
            text = "'" + text;
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }

    internal static void Excel(string path, (string Key, string Header)[] columns, FeeRow[] rows) =>
        Excel(path, new Worksheet("Fee Reports", columns, rows));

    internal static void Excel(string path, params Worksheet[] sheets)
    {
        const string sheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        const string rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
        const string package = "http://schemas.openxmlformats.org/package/2006/relationships";
        using var file = File.Create(path);
        using var workbook = new ZipArchive(file, ZipArchiveMode.Create);
        string overrides = string.Concat(sheets.Select((_, index) =>
            $"""<Override PartName="/xl/worksheets/sheet{index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>"""));
        WritePart(workbook, "[Content_Types].xml", $$"""
            <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
              <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
              <Default Extension="xml" ContentType="application/xml"/>
              <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
              {{overrides}}
            </Types>
            """);
        WritePart(workbook, "_rels/.rels", $"""<Relationships xmlns="{package}"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>""");
        string relationships = string.Concat(sheets.Select((_, index) =>
            $"""<Relationship Id="rId{index + 1}" Type="{rel}/worksheet" Target="worksheets/sheet{index + 1}.xml"/>"""));
        WritePart(workbook, "xl/_rels/workbook.xml.rels", $"""<Relationships xmlns="{package}">{relationships}</Relationships>""");
        string entries = string.Concat(sheets.Select((item, index) =>
            $"""<sheet name="{System.Security.SecurityElement.Escape(item.Name)}" sheetId="{index + 1}" r:id="rId{index + 1}"/>"""));
        WritePart(workbook, "xl/workbook.xml", $"""<workbook xmlns="{sheet}" xmlns:r="{rel}"><sheets>{entries}</sheets></workbook>""");
        for (int index = 0; index < sheets.Length; index++)
            WriteSheet(workbook, sheet, index + 1, sheets[index]);
    }

    private static void WriteSheet(ZipArchive workbook, string sheet, int index, Worksheet data)
    {
        using var entry = workbook.CreateEntry($"xl/worksheets/sheet{index}.xml").Open();
        using var writer = XmlWriter.Create(entry, new XmlWriterSettings { Encoding = new UTF8Encoding(false) });
        writer.WriteStartElement("worksheet", sheet);
        writer.WriteStartElement("sheetData");
        writer.WriteStartElement("row");
        foreach (var column in data.Columns)
            WriteCell(writer, column.Header);
        writer.WriteEndElement();
        foreach (var row in data.Rows)
        {
            writer.WriteStartElement("row");
            foreach (var column in data.Columns)
                WriteCell(writer, row.TryGetValue(column.Key, out object? value) ? value : null);
            writer.WriteEndElement();
        }
        writer.WriteEndElement();
        writer.WriteEndElement();
    }

    private static void WritePart(ZipArchive archive, string name, string xml)
    {
        using var output = new StreamWriter(archive.CreateEntry(name).Open(), new UTF8Encoding(false));
        output.Write(xml);
    }

    internal static void Pdf(string path, string text)
    {
        using var font = new Font("Segoe UI", 10F);
        using var format = new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.None };
        int consumed = 0;
        PdfPages(path, 612, 792, (_, graphics, area) =>
        {
            if (consumed >= text.Length) return false;
            string remaining = text.Substring(consumed);
            graphics.MeasureString(remaining, font, area.Size, format, out int count, out _);
            if (count == 0)
                throw new InvalidOperationException("The report text could not fit on the PDF page.");
            graphics.DrawString(remaining.Substring(0, count), font, Brushes.Black, area, format);
            consumed += count;
            return true;
        });
    }

    internal static void PdfPages(string path, int pageWidth, int pageHeight, Func<int, Graphics, RectangleF, bool> render)
    {
        int pixelsWide = pageWidth * 2;
        int pixelsHigh = pageHeight * 2;
        using var output = File.Create(path);
        using var bitmap = new Bitmap(pixelsWide, pixelsHigh, PixelFormat.Format24bppRgb);
        bitmap.SetResolution(144, 144);
        using var graphics = Graphics.FromImage(bitmap);
        var printArea = new RectangleF(72, 72, pixelsWide - 144, pixelsHigh - 144);
        var offsets = new List<long> { 0, 0, 0 };
        var pages = new List<int>();

        void Write(string value)
        {
            byte[] data = Encoding.ASCII.GetBytes(value);
            output.Write(data, 0, data.Length);
        }

        void Begin(int id)
        {
            while (offsets.Count <= id)
                offsets.Add(0);
            offsets[id] = output.Position;
            Write($"{id} 0 obj\n");
        }

        Write("%PDF-1.4\n");
        for (int page = 0; ; page++)
        {
            graphics.Clear(Color.White);
            if (!render(page, graphics, printArea)) break;

            int pageId = 3 + page * 3;
            int imageId = pageId + 1;
            int contentId = pageId + 2;
            pages.Add(pageId);
            Begin(pageId);
            Write($"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pageWidth} {pageHeight}] /Resources << /XObject << /Image0 {imageId} 0 R >> >> /Contents {contentId} 0 R >>\nendobj\n");
            using var image = new MemoryStream();
            bitmap.Save(image, ImageFormat.Jpeg);
            Begin(imageId);
            Write($"<< /Type /XObject /Subtype /Image /Width {pixelsWide} /Height {pixelsHigh} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {image.Length} >>\nstream\n");
            image.Position = 0;
            image.CopyTo(output);
            Write("\nendstream\nendobj\n");

            string drawing = $"q {pageWidth} 0 0 {pageHeight} 0 0 cm /Image0 Do Q\n";
            Begin(contentId);
            Write($"<< /Length {drawing.Length} >>\nstream\n{drawing}endstream\nendobj\n");
        }
        Begin(1);
        Write("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
        Begin(2);
        Write($"<< /Type /Pages /Count {pages.Count} /Kids [{string.Join(" ", pages.Select(id => $"{id} 0 R"))}] >>\nendobj\n");
        long xref = output.Position;
        Write($"xref\n0 {offsets.Count}\n0000000000 65535 f \n");
        foreach (long offset in offsets.Skip(1))
            Write(offset.ToString("D10", CultureInfo.InvariantCulture) + " 00000 n \n");
        Write($"trailer\n<< /Size {offsets.Count} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n");
    }

    private static void WriteCell(XmlWriter writer, object? value)
    {
        writer.WriteStartElement("c");
        if (value is decimal or int or long or short or byte)
            writer.WriteElementString("v", Convert.ToString(value, CultureInfo.InvariantCulture));
        else
        {
            writer.WriteAttributeString("t", "inlineStr");
            writer.WriteStartElement("is");
            string text = Convert.ToString(value, CultureInfo.CurrentCulture) ?? "";
            writer.WriteElementString("t", new string(text.Where(character => XmlConvert.IsXmlChar(character)).ToArray()));
            writer.WriteEndElement();
        }
        writer.WriteEndElement();
    }

}
