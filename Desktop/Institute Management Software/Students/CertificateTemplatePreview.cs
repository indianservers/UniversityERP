using System.Drawing.Drawing2D;
using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview : RadForm
{
    private Dictionary<string, object>[] pages = [];
    private float width;
    private float height;
    private DataRow? linkedSchool;
    private bool linkBranding;
    private Dictionary<string, object>? savedBranding;
    private Dictionary<string, byte[]>? savedBrandingImages;
    private string? historicalCertificateId;

    public CertificateTemplatePreview() => InitializeComponent();

    internal bool LoadDesign(string title, Dictionary<string, object> document, DataRow? school, string kind, int id, bool active)
    {
        width = Number(document, "width");
        height = Number(document, "height");
        pages = List(document, "pages").ToArray();
        if (width < 1 || height < 1 || pages.Length == 0) return false;
        linkedSchool = school;
        templateDocument = document;
        templateKind = kind;
        templateId = id > 0 ? id : null;
        templateName = title;
        activeTemplate = active;
        linkBranding = !document.TryGetValue("linkedBranding", out object? linked) || linked is not false;
        previewIssueDate.NullableValue = DateTime.Today;
        previewSignatory.Text = BoundText("principal_designation", "Principal");
        previewPlace.Text = SchoolText("place_of_issue");
        fieldRules = document.TryGetValue("fieldRules", out object? rules) && rules is Dictionary<string, object> mapped
            ? mapped : new();
        Text = $"Template Preview — {title}";
        for (int index = 0; index < pages.Length; index++) pageChoice.Items.Add($"Page {index + 1}");
        pageChoice.SelectedIndex = 0;
        pageChoice.Enabled = pages.Length > 1;
        return true;
    }

    private void PageChanged(object? sender, EventArgs e) => surface.Invalidate();

    private void PaintDesign(object? sender, PaintEventArgs e)
    {
        int index = pageChoice.SelectedIndex;
        if (index < 0 || index >= pages.Length || surface.Width <= 32 || surface.Height <= 32) return;
        DrawPage(e.Graphics, index, new RectangleF(16, 16, surface.Width - 32, surface.Height - 32));
    }

    private void DrawPage(Graphics graphics, int index, RectangleF area)
    {
        var page = pages[index];
        float scale = Math.Min(area.Width / width, area.Height / height);
        var state = graphics.Save();
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        graphics.TranslateTransform(area.Left + (area.Width - width * scale) / 2, area.Top + (area.Height - height * scale) / 2);
        graphics.ScaleTransform(scale, scale);
        graphics.SetClip(new RectangleF(0, 0, width, height));
        using var background = new SolidBrush(PaintColor(Value(page, "background"), Color.White));
        graphics.FillRectangle(background, 0, 0, width, height);
        PaintObjects(graphics, List(page, "objects"), 0);
        graphics.Restore(state);
    }

    private void ExportPdfClicked(object? sender, EventArgs e)
    {
        if (mergedFields == null || pages.Length == 0) return;
        ExportCertificates(historicalCertificateId == null ? "certificate-preview.pdf" :
            string.Concat(historicalCertificateId.Select(character => Path.GetInvalidFileNameChars().Contains(character) ? '_' : character)) + ".pdf", [mergedFields]);
    }

    private void ExportCertificates(string fileName, Dictionary<string, string>[] recipients)
    {
        using var dialog = new SaveFileDialog
        {
            Filter = "PDF files|*.pdf", DefaultExt = "pdf", AddExtension = true, FileName = fileName
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            WriteCertificates(dialog.FileName, recipients);
            lookupStatus.Text = $"{pages.Length * recipients.Length:N0} page(s) saved to PDF.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Runtime.InteropServices.ExternalException)
        {
            lookupStatus.Text = "PDF export failed. " + error.Message;
        }
    }

    private void WriteCertificates(string path, Dictionary<string, string>[] recipients)
    {
        var priorFields = mergedFields;
        try
        {
            int paperWidth = height > width ? 595 : 842, paperHeight = height > width ? 842 : 595;
            int marginMm = outputMargin.SelectedValue is int selectedMargin ? selectedMargin : 5;
            float margin = marginMm * 72f / 25.4f * 2f;
            var content = RectangleF.Inflate(new RectangleF(0, 0, paperWidth * 2, paperHeight * 2), -margin, -margin);
            int totalPages = pages.Length * recipients.Length;
            FeeReportExport.PdfPages(path, paperWidth, paperHeight, (index, graphics, _) =>
            {
                if (index >= totalPages) return false;
                mergedFields = recipients[index / pages.Length];
                graphics.PageUnit = GraphicsUnit.Pixel;
                DrawPage(graphics, index % pages.Length, content);
                return true;
            });
        }
        finally { mergedFields = priorFields; }
    }

    private void PaintObjects(Graphics graphics, IEnumerable<Dictionary<string, object>> items, int depth, string? initials = null)
    {
        float collapsed = 0;
        foreach (var item in items)
        {
            bool collapsible = Value(item, "collapseGroup").Length > 0;
            if (mergedFields != null && Value(item, "optionalField") is { Length: > 0 } fields)
            {
                string[] keys = fields.Split(',');
                string[] values = keys.Select(key => mergedFields.TryGetValue(key, out string? value) ? value : "").ToArray();
                bool missing = values.Any(string.IsNullOrWhiteSpace);
                if (!missing && keys.Length == 2 && keys.All(key => key.StartsWith("date_", StringComparison.Ordinal)))
                    missing = !DateTime.TryParseExact(values[0], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) ||
                        !DateTime.TryParseExact(values[1], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) || start > end;
                if (missing)
                {
                    if (collapsible) collapsed += Number(item, "height", 24) * Number(item, "scaleY", 1) + 4;
                    continue;
                }
            }
            PaintObject(graphics, item, depth, initials, collapsible ? collapsed : 0);
        }
    }

    private void PaintObject(Graphics graphics, Dictionary<string, object> item, int depth, string? fallbackInitials, float collapsed)
    {
        if (depth >= 16 || item.TryGetValue("visible", out object? visible) && visible is false) return;
        float width = Math.Max(0, Number(item, "width")), height = Math.Max(0, Number(item, "height"));
        var state = graphics.Save();
        graphics.TranslateTransform(Number(item, "left"), Number(item, "top") - collapsed);
        graphics.RotateTransform(Number(item, "angle"));
        graphics.ScaleTransform(Number(item, "scaleX", 1), Number(item, "scaleY", 1));
        graphics.TranslateTransform(-Offset(Value(item, "originX"), width), -Offset(Value(item, "originY"), height));
        using var fill = new SolidBrush(PaintColor(Value(item, "fill"), Color.Transparent));
        using var stroke = new Pen(PaintColor(Value(item, "stroke"), Color.Transparent), Math.Max(.1f, Number(item, "strokeWidth", 1)));
        string binding = Value(item, "binding");
        if (linkBranding && (binding is "logo" or "logo-fallback" or "signature" or "seal") &&
            DrawImage(graphics, SchoolImage(binding == "logo-fallback" ? "logo" : binding), width, height))
        {
            graphics.Restore(state);
            return;
        }
        switch (Value(item, "type").ToLowerInvariant())
        {
            case "group":
                graphics.TranslateTransform(width / 2, height / 2);
                string? initials = linkBranding && binding == "logo-fallback" && SchoolText("school_name") is { Length: > 0 } name
                    ? string.Concat(name.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).Take(2).Select(word => char.ToUpperInvariant(word[0])))
                    : null;
                PaintObjects(graphics, List(item, "objects"), depth + 1, initials);
                break;
            case "rect":
                graphics.FillRectangle(fill, 0, 0, width, height);
                graphics.DrawRectangle(stroke, 0, 0, width, height);
                break;
            case "circle":
                float diameter = Number(item, "radius") * 2;
                if (diameter > 0)
                {
                    graphics.FillEllipse(fill, 0, 0, diameter, diameter);
                    graphics.DrawEllipse(stroke, 0, 0, diameter, diameter);
                }
                break;
            case "line":
                bool falling = (Number(item, "x2") - Number(item, "x1")) * (Number(item, "y2") - Number(item, "y1")) < 0;
                graphics.DrawLine(stroke, 0, falling ? height : 0, width, falling ? 0 : height);
                break;
            case "textbox":
            case "text":
            case "i-text":
                if (paintHallTicketBinding?.Invoke(graphics, item, width) == true) break;
                string family = Value(item, "fontFamily");
                var fontStyle = Value(item, "fontWeight") is "bold" or "600" or "700" or "800" or "900" ? FontStyle.Bold : FontStyle.Regular;
                if (Value(item, "fontStyle") == "italic") fontStyle |= FontStyle.Italic;
                using (var font = new Font(string.IsNullOrWhiteSpace(family) ? "Segoe UI" : family,
                    Math.Min(300, Math.Max(1, Number(item, "fontSize", 18))), fontStyle, GraphicsUnit.Pixel))
                using (var format = new StringFormat { Alignment = Value(item, "textAlign") switch
                    { "center" => StringAlignment.Center, "right" => StringAlignment.Far, _ => StringAlignment.Near } })
                    graphics.DrawString(fallbackInitials ?? MergePreviewText(BoundText(binding, Value(item, "text"))), font, fill,
                        new RectangleF(0, 0, Math.Max(1, width), Math.Max(height, font.Height) + font.Height), format);
                break;
            case "image":
                if (!linkBranding || binding is not ("logo" or "signature" or "seal"))
                    DrawImage(graphics, EmbeddedImage(Value(item, "src")), width, height,
                        Number(item, "cropX"), Number(item, "cropY"));
                break;
        }
        graphics.Restore(state);
    }

    private string BoundText(string binding, string fallback)
    {
        if (!linkBranding || binding.Length == 0 || linkedSchool == null && savedBranding == null) return fallback;
        string value = binding switch
        {
            "school_address" => string.Join(", ", new[] { "address_line1", "address_line2", "address_line3" }
                .Select(SchoolText).Where(address => address.Length > 0)),
            "school_contact" => SchoolText("contact_info"),
            "school_subtitle" => SchoolText("sub_line"),
            "principal_designation" => SchoolText("principal_designation") is { Length: > 0 } designation
                ? designation : SchoolText("signature_center"),
            _ => SchoolText(binding)
        };
        return value.Length > 0 ? value : fallback;
    }

    private string SchoolText(string field) => savedBranding != null
        ? Value(savedBranding, field)
        : linkedSchool != null && linkedSchool.Table.Columns.Contains(field) ? LocalQuery.Text(linkedSchool, field).Trim() : "";

    private byte[]? SchoolImage(string field)
    {
        if (savedBrandingImages != null) return savedBrandingImages.TryGetValue(field, out var image) ? image : null;
        return linkedSchool != null && linkedSchool.Table.Columns.Contains(field) ? linkedSchool[field] as byte[] : null;
    }

    private static byte[]? EmbeddedImage(string source)
    {
        int separator = source.IndexOf(',');
        if (separator == -1 || source.Length > 7_000_000 ||
            source.Substring(0, separator) is not ("data:image/png;base64" or "data:image/jpeg;base64")) return null;
        try { return Convert.FromBase64String(source.Substring(separator + 1)); }
        catch (FormatException) { return null; }
    }

    private static bool DrawImage(Graphics graphics, byte[]? bytes, float width, float height, float cropX = 0, float cropY = 0)
    {
        if (bytes is not { Length: > 0 } || width <= 0 || height <= 0) return false;
        try
        {
            using var stream = new MemoryStream(bytes);
            using var image = Image.FromStream(stream);
            if (cropX > 0 || cropY > 0)
            {
                cropX = Math.Max(0, cropX);
                cropY = Math.Max(0, cropY);
                float sourceWidth = Math.Min(width, image.Width - cropX), sourceHeight = Math.Min(height, image.Height - cropY);
                if (sourceWidth <= 0 || sourceHeight <= 0) return false;
                graphics.DrawImage(image, new RectangleF(0, 0, sourceWidth, sourceHeight),
                    new RectangleF(cropX, cropY, sourceWidth, sourceHeight), GraphicsUnit.Pixel);
                return true;
            }
            float scale = Math.Min(width / image.Width, height / image.Height);
            float w = image.Width * scale, h = image.Height * scale;
            graphics.DrawImage(image, (width - w) / 2, (height - h) / 2, w, h);
            return true;
        }
        catch (ArgumentException) { return false; }
    }

    private static float Offset(string origin, float length) => origin switch
    {
        "center" => length / 2, "right" or "bottom" => length, _ => 0
    };

    private static string Value(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out object? value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private static float Number(Dictionary<string, object> item, string key, float fallback = 0) =>
        float.TryParse(Value(item, key), NumberStyles.Float, CultureInfo.InvariantCulture, out float value) &&
            !float.IsNaN(value) && !float.IsInfinity(value) ? value : fallback;

    private static IEnumerable<Dictionary<string, object>> List(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out object? value) && value is System.Collections.IEnumerable list
            ? list.Cast<object>().OfType<Dictionary<string, object>>()
            : Enumerable.Empty<Dictionary<string, object>>();

    private static Color PaintColor(string text, Color fallback)
    {
        if (text.StartsWith("rgb(", StringComparison.Ordinal) && text.EndsWith(")", StringComparison.Ordinal))
        {
            var components = text.Substring(4, text.Length - 5).Split(',');
            if (components.Length == 3 && byte.TryParse(components[0], out byte red) &&
                byte.TryParse(components[1], out byte green) && byte.TryParse(components[2], out byte blue))
                return Color.FromArgb(red, green, blue);
        }
        if (text.Length == 0) return fallback;
        try { return ColorTranslator.FromHtml(text); }
        catch (ArgumentException) { return fallback; }
    }
}
