using System.Data;
using System.Globalization;
using System.Xml.Linq;

namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    private static readonly XNamespace Svg = "http://www.w3.org/2000/svg";
    private static readonly XNamespace SvgLink = "http://www.w3.org/1999/xlink";

    internal static string BuildEditorSvg(Dictionary<string, object> document, DataRow? school)
    {
        using var preview = new CertificateTemplatePreview();
        if (!preview.LoadDesign("", document, school, "", 0, false))
            throw new InvalidOperationException("The design has no valid page to save.");
        return preview.FirstPageSvg();
    }

    private string FirstPageSvg()
    {
        var page = pages[0];
        using var sample = new Bitmap(1, 1);
        using var measuring = Graphics.FromImage(sample);
        var svg = new XElement(Svg + "svg",
            new XAttribute(XNamespace.Xmlns + "xlink", SvgLink.NamespaceName),
            new XAttribute("width", FormatSvg(width)), new XAttribute("height", FormatSvg(height)),
            new XAttribute("viewBox", $"0 0 {FormatSvg(width)} {FormatSvg(height)}"),
            new XElement(Svg + "rect", new XAttribute("width", "100%"), new XAttribute("height", "100%"),
                new XAttribute("fill", SvgPaint(Value(page, "background"), Color.White))));
        foreach (var item in List(page, "objects"))
            if (SvgObject(item, measuring, 0, null) is { } layer) svg.Add(layer);
        return svg.ToString(SaveOptions.DisableFormatting);
    }

    private XElement? SvgObject(Dictionary<string, object> item, Graphics measuring, int depth, string? initials)
    {
        if (depth >= 16 || item.TryGetValue("visible", out var visible) && visible is false) return null;
        float w = Math.Max(0, Number(item, "width")), h = Math.Max(0, Number(item, "height"));
        float sx = Number(item, "scaleX", 1), sy = Number(item, "scaleY", 1);
        bool flipX = item.TryGetValue("flipX", out var x) && x is true, flipY = item.TryGetValue("flipY", out var y) && y is true;
        string transform = $"translate({FormatSvg(Number(item, "left"))} {FormatSvg(Number(item, "top"))}) " +
            $"rotate({FormatSvg(Number(item, "angle"))}) scale({FormatSvg(flipX ? -sx : sx)} {FormatSvg(flipY ? -sy : sy)}) " +
            $"translate({FormatSvg(-Offset(Value(item, "originX"), w))} {FormatSvg(-Offset(Value(item, "originY"), h))})";
        string binding = Value(item, "binding");
        string source = linkBranding && binding is "logo" or "logo-fallback" or "signature" or "seal"
            ? SvgSchoolImage(binding == "logo-fallback" ? "logo" : binding) : "";
        var group = new XElement(Svg + "g", new XAttribute("transform", transform),
            new XAttribute("opacity", FormatSvg(Math.Max(0, Math.Min(1, Number(item, "opacity", 1))))));
        if (source.Length > 0)
        {
            group.Add(SvgImage(source, w, h));
            return group;
        }

        string fill = SvgPaint(Value(item, "fill"), Color.Transparent);
        string stroke = SvgPaint(Value(item, "stroke"), Color.Transparent);
        XElement? shape;
        switch (Value(item, "type").ToLowerInvariant())
        {
            case "group":
                shape = new XElement(Svg + "g", new XAttribute("transform", $"translate({FormatSvg(w / 2)} {FormatSvg(h / 2)})"));
                string? brandInitials = linkBranding && binding == "logo-fallback" && SchoolText("school_name") is { Length: > 0 } name
                    ? string.Concat(name.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).Take(2).Select(word => char.ToUpperInvariant(word[0])))
                    : null;
                foreach (var child in List(item, "objects"))
                    if (SvgObject(child, measuring, depth + 1, brandInitials) is { } nested) shape.Add(nested);
                break;
            case "rect":
                shape = new XElement(Svg + "rect", SvgNumber("width", w), SvgNumber("height", h),
                    SvgNumber("rx", Math.Max(0, Number(item, "rx"))), SvgNumber("ry", Math.Max(0, Number(item, "ry"))));
                break;
            case "circle":
                float r = Math.Max(0, Number(item, "radius"));
                shape = new XElement(Svg + "circle", SvgNumber("cx", r), SvgNumber("cy", r), SvgNumber("r", r));
                break;
            case "line":
                bool falling = (Number(item, "x2") - Number(item, "x1")) * (Number(item, "y2") - Number(item, "y1")) < 0;
                shape = new XElement(Svg + "line", SvgNumber("x1", 0), SvgNumber("y1", falling ? h : 0),
                    SvgNumber("x2", w), SvgNumber("y2", falling ? 0 : h));
                break;
            case "text":
            case "i-text":
            case "textbox":
                shape = SvgText(item, measuring, w, initials ?? BoundText(binding, Value(item, "text")), fill);
                break;
            case "image":
                source = Value(item, "src");
                shape = IsInlineSvgImage(source) ? SvgImageLayer(source, item, w, h) : null;
                break;
            default:
                shape = null;
                break;
        }
        if (shape == null) return null;
        if (shape.Name.LocalName is "rect" or "circle" or "line")
        {
            shape.Add(new XAttribute("fill", fill), new XAttribute("stroke", stroke),
                SvgNumber("stroke-width", Math.Max(0, Number(item, "strokeWidth", 1))));
        }
        group.Add(shape);
        return group;
    }

    private static XElement SvgText(Dictionary<string, object> item, Graphics measuring, float width, string text, string fill)
    {
        float size = Math.Min(300, Math.Max(1, Number(item, "fontSize", 18)));
        string family = Value(item, "fontFamily");
        if (family.Length == 0) family = "Segoe UI";
        string weight = Value(item, "fontWeight") is "bold" or "600" or "700" or "800" or "900" ? "bold" : "normal";
        string slant = Value(item, "fontStyle") == "italic" ? "italic" : "normal";
        var (anchor, pin) = Value(item, "textAlign") switch
        {
            "center" => ("middle", width / 2), "right" => ("end", width), _ => ("start", 0f)
        };
        var element = new XElement(Svg + "text", new XAttribute("fill", fill), new XAttribute("font-family", family),
            SvgNumber("font-size", size), new XAttribute("font-weight", weight), new XAttribute("font-style", slant),
            new XAttribute("text-anchor", anchor), new XAttribute(XNamespace.Xml + "space", "preserve"));
        var style = weight == "bold" ? FontStyle.Bold : FontStyle.Regular;
        if (slant == "italic") style |= FontStyle.Italic;
        using var font = new Font(family, size, style, GraphicsUnit.Pixel);
        float lineHeight = size * Math.Max(1, Number(item, "lineHeight", 1.16f));
        int index = 0;
        foreach (string line in text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            string row = "";
            foreach (string word in line.Split(' '))
            {
                string next = row.Length > 0 ? row + " " + word : word;
                if (row.Length > 0 && width > 0 && measuring.MeasureString(next, font).Width > width)
                {
                    AddRow(row);
                    row = word;
                }
                else row = next;
            }
            AddRow(row);
        }
        return element;

        void AddRow(string row) => element.Add(new XElement(Svg + "tspan",
            SvgNumber("x", pin), SvgNumber("y", size + index++ * lineHeight), row));
    }

    private string SvgSchoolImage(string field)
    {
        byte[]? bytes = SchoolImage(field);
        if (bytes is not { Length: > 0 }) return "";
        using var input = new MemoryStream(bytes);
        try
        {
            using var image = Image.FromStream(input);
            using var encoded = new MemoryStream();
            image.Save(encoded, System.Drawing.Imaging.ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(encoded.ToArray());
        }
        catch (ArgumentException) { return ""; }
    }

    private static bool IsInlineSvgImage(string source) =>
        source.StartsWith("data:image/png;base64,", StringComparison.Ordinal) ||
        source.StartsWith("data:image/jpeg;base64,", StringComparison.Ordinal) ||
        source.StartsWith("data:image/webp;base64,", StringComparison.Ordinal);

    private static XElement SvgImage(string source, float width, float height) =>
        new(Svg + "image", SvgNumber("width", width), SvgNumber("height", height), new XAttribute(SvgLink + "href", source));

    private static XElement SvgImageLayer(string source, Dictionary<string, object> layer, float width, float height)
    {
        float x = Math.Max(0, Number(layer, "cropX")), y = Math.Max(0, Number(layer, "cropY"));
        if ((x > 0 || y > 0) && EmbeddedImage(source) is { Length: > 0 } bytes)
        {
            try
            {
                using var stream = new MemoryStream(bytes);
                using var image = Image.FromStream(stream);
                return new XElement(Svg + "svg", SvgNumber("width", width), SvgNumber("height", height),
                    new XAttribute("viewBox", $"{FormatSvg(x)} {FormatSvg(y)} {FormatSvg(width)} {FormatSvg(height)}"),
                    new XAttribute("overflow", "hidden"), SvgImage(source, image.Width, image.Height));
            }
            catch (ArgumentException) { }
        }
        return SvgImage(source, width, height);
    }

    private static string SvgPaint(string value, Color fallback)
    {
        Color paint = PaintColor(value, fallback);
        return paint.A == 0 ? "none" : $"#{paint.R:X2}{paint.G:X2}{paint.B:X2}";
    }

    private static XAttribute SvgNumber(string name, float number) => new(name, FormatSvg(number));
    private static string FormatSvg(float number) => number.ToString("0.###", CultureInfo.InvariantCulture);
}
