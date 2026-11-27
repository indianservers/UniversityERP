using System.Globalization;
using System.Text.RegularExpressions;

namespace Institute_Management_Software;

internal sealed partial class CertificateDesignEditor
{
    private static bool IsShape(Dictionary<string, object> layer) =>
        Value(layer, "type").ToLowerInvariant() is "rect" or "circle" or "line";

    private void LoadShapeFields(Dictionary<string, object>? layer)
    {
        bool isShape = layer != null && IsShape(layer);
        bool isImage = layer != null && IsImage(layer);
        string type = isShape ? Value(layer!, "type").ToLowerInvariant() : "";
        shapeStroke.Enabled = strokeSize.Enabled = isShape;
        shapeWidth.Enabled = isShape || isImage;
        shapeHeight.Enabled = isImage || isShape && type != "circle";
        shapeFill.Enabled = isShape && type != "line";
        shapeWidth.AccessibleName = isImage ? "Image width" : type == "circle" ? "Circle diameter" : "Shape width";
        shapeHeight.AccessibleName = isImage ? "Image height" : "Shape height";
        shapeWidth.NullText = type == "circle" ? "Diameter" : "Width";
        shapeWidth.Text = isShape ? ShapeNumber(layer!, "width", type == "circle" ? ShapeNumber(layer!, "radius") * 2 : 0).ToString(CultureInfo.InvariantCulture) :
            isImage ? ImageSize(layer!, "width", "scaleX").ToString(CultureInfo.InvariantCulture) : "";
        shapeHeight.Text = isImage ? ImageSize(layer!, "height", "scaleY").ToString(CultureInfo.InvariantCulture) :
            shapeHeight.Enabled ? ShapeNumber(layer!, "height").ToString(CultureInfo.InvariantCulture) : "";
        shapeFill.Text = shapeFill.Enabled ? Value(layer!, "fill") : "";
        shapeStroke.Text = isShape ? Value(layer!, "stroke") : "";
        strokeSize.Text = isShape ? ShapeNumber(layer!, "strokeWidth", 1).ToString(CultureInfo.InvariantCulture) : "";
        replaceImage.Enabled = cropImage.Enabled = cropPercentage.Enabled = isImage;
    }

    private bool ApplyShapeFields(Dictionary<string, object> layer)
    {
        string type = Value(layer, "type").ToLowerInvariant();
        bool line = type == "line", circle = type == "circle";
        decimal height = 0;
        if (!Number(shapeWidth.Text, line ? 0 : 1, 5000, out var width) ||
            !circle && !Number(shapeHeight.Text, line ? 0 : 1, 5000, out height) ||
            !Number(strokeSize.Text, 0, 100, out var strokeWidth) || (line && width == 0 && height == 0))
        {
            status.Text = "Enter valid shape dimensions and outline width.";
            return false;
        }

        string fill = shapeFill.Text.Trim(), stroke = shapeStroke.Text.Trim();
        if ((!line && !ValidShapeColor(fill, Value(layer, "fill"))) || !ValidShapeColor(stroke, Value(layer, "stroke")))
        {
            status.Text = "Use hex colors such as #203B65, or transparent.";
            return false;
        }

        if (circle)
        {
            layer["radius"] = width / 2;
            height = width;
        }

        if (line && (width != ShapeNumber(layer, "width") || height != ShapeNumber(layer, "height")))
        {
            bool reverseX = ShapeNumber(layer, "x2") < ShapeNumber(layer, "x1");
            bool reverseY = ShapeNumber(layer, "y2") < ShapeNumber(layer, "y1");
            layer["x1"] = reverseX ? width / 2 : -width / 2;
            layer["x2"] = reverseX ? -width / 2 : width / 2;
            layer["y1"] = reverseY ? height / 2 : -height / 2;
            layer["y2"] = reverseY ? -height / 2 : height / 2;
        }

        layer["width"] = width;
        layer["height"] = height;
        if (!line) layer["fill"] = fill.Length == 0 ? "transparent" : fill;
        layer["stroke"] = stroke.Length == 0 ? null! : stroke;
        layer["strokeWidth"] = strokeWidth;
        return true;
    }

    private void AddShapeClicked(object? sender, EventArgs e)
    {
        if (!CanAddLayer()) return;
        float pageWidth = Convert.ToSingle(document["width"], CultureInfo.InvariantCulture);
        float pageHeight = Convert.ToSingle(document["height"], CultureInfo.InvariantCulture);
        var layer = new Dictionary<string, object>
        {
            ["type"] = "Rect", ["originX"] = "left", ["originY"] = "top", ["scaleX"] = 1, ["scaleY"] = 1,
            ["label"] = shapeKind.SelectedItem?.Text ?? "Rectangle",
            ["left"] = Math.Min(300, pageWidth / 3), ["top"] = Math.Min(300, pageHeight / 3),
            ["width"] = Math.Min(250, pageWidth / 2), ["height"] = Math.Min(100, pageHeight / 3),
            ["fill"] = "#e8dcfb", ["strokeWidth"] = 1, ["rx"] = 5, ["ry"] = 5
        };
        switch (shapeKind.SelectedIndex)
        {
            case 1:
                float radius = Math.Min(65, Math.Min(pageWidth, pageHeight) / 4);
                layer["type"] = "Circle";
                layer["left"] = Math.Min(400, pageWidth / 3);
                layer["radius"] = radius;
                layer["width"] = layer["height"] = radius * 2;
                break;
            case 2:
                float width = Math.Min(700, pageWidth * 0.65f);
                layer["type"] = "Line";
                layer["left"] = Math.Min(200, pageWidth * 0.15f);
                layer["top"] = Math.Min(400, pageHeight / 2);
                layer["width"] = width;
                layer["height"] = 0;
                layer["fill"] = "transparent";
                layer["stroke"] = "#c69c42";
                layer["strokeWidth"] = 2;
                layer["x1"] = -width / 2;
                layer["x2"] = width / 2;
                layer["y1"] = layer["y2"] = 0;
                break;
            case 3:
                layer["left"] = layer["top"] = 25;
                layer["width"] = pageWidth - 50;
                layer["height"] = pageHeight - 50;
                layer["fill"] = "transparent";
                layer["stroke"] = "#c69c42";
                layer["strokeWidth"] = 3;
                layer["rx"] = layer["ry"] = 0;
                break;
        }
        AppendLayer(layer);
        layerEditor.SelectedPage = canvasPage;
        status.Text = "Shape added.";
    }

    private static bool ValidShapeColor(string value, string original) =>
        value == original || value.Length == 0 || value.Equals("transparent", StringComparison.OrdinalIgnoreCase) ||
        Regex.IsMatch(value, @"^#(?:[A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$");

    private static decimal ShapeNumber(Dictionary<string, object> layer, string key, decimal fallback = 0) =>
        decimal.TryParse(Value(layer, key), NumberStyles.Float, CultureInfo.InvariantCulture, out decimal number) ? number : fallback;
}
