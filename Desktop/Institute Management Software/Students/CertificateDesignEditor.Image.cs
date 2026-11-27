using System.Globalization;
using System.Drawing.Imaging;

namespace Institute_Management_Software;

internal sealed partial class CertificateDesignEditor
{
    private sealed record ImageAsset(string Name, string Source, int Width, int Height);

    private static bool IsImage(Dictionary<string, object> layer) =>
        Value(layer, "type").Equals("image", StringComparison.OrdinalIgnoreCase);

    private static decimal ImageSize(Dictionary<string, object> layer, string axis, string scale) =>
        Math.Round(ShapeNumber(layer, axis) * Math.Abs(ShapeNumber(layer, scale, 1)), 3);

    private bool ApplyImageFields(Dictionary<string, object> layer)
    {
        if (!Number(shapeWidth.Text, .001m, 5000, out var displayWidth) ||
            !Number(shapeHeight.Text, .001m, 5000, out var displayHeight) ||
            ShapeNumber(layer, "width") <= 0 || ShapeNumber(layer, "height") <= 0)
        {
            status.Text = "Enter a valid image width and height.";
            return false;
        }
        if (displayWidth != ImageSize(layer, "width", "scaleX"))
            layer["scaleX"] = (ShapeNumber(layer, "scaleX", 1) < 0 ? -displayWidth : displayWidth) / ShapeNumber(layer, "width");
        if (displayHeight != ImageSize(layer, "height", "scaleY"))
            layer["scaleY"] = (ShapeNumber(layer, "scaleY", 1) < 0 ? -displayHeight : displayHeight) / ShapeNumber(layer, "height");
        return true;
    }

    private void AddImageClicked(object? sender, EventArgs e)
    {
        if (!CanAddLayer() || PickImage("Add certificate image") is not { } image) return;
        decimal pageWidth = ShapeNumber(document, "width");
        decimal pageHeight = ShapeNumber(document, "height");
        decimal scale = Math.Min(1, Math.Min(250m / image.Width, Math.Min(pageWidth / (2 * image.Width), pageHeight / (2 * image.Height))));
        var layer = new Dictionary<string, object>
        {
            ["type"] = "Image", ["originX"] = "left", ["originY"] = "top",
            ["left"] = Math.Min(100, pageWidth / 4), ["top"] = Math.Min(100, pageHeight / 4),
            ["scaleX"] = scale, ["scaleY"] = scale
        };
        SetImageSource(layer, image);
        AppendLayer(layer);
        layerEditor.SelectedPage = canvasPage;
        status.Text = "Image added.";
    }

    private void ReplaceImageClicked(object? sender, EventArgs e)
    {
        if (layers.CurrentRow?.Tag is not Dictionary<string, object> layer || !IsImage(layer) ||
            !ApplyCurrentLayer() || PickImage("Replace certificate image") is not { } image) return;
        var before = CaptureEdit();
        decimal width = ImageSize(layer, "width", "scaleX"), height = ImageSize(layer, "height", "scaleY");
        layer["scaleX"] = (ShapeNumber(layer, "scaleX", 1) < 0 ? -width : width) / image.Width;
        layer["scaleY"] = (ShapeNumber(layer, "scaleY", 1) < 0 ? -height : height) / image.Height;
        layer.Remove("binding");
        layer.Remove("filters");
        layer.Remove("resizeFilter");
        layer.Remove("cropX");
        layer.Remove("cropY");
        SetImageSource(layer, image);
        RecordEdit(before);
        RefreshLayers(layer);
        layerEditor.SelectedPage = canvasPage;
        status.Text = "Image replaced.";
    }

    private void CropImageClicked(object? sender, EventArgs e)
    {
        if (layers.CurrentRow?.Tag is not Dictionary<string, object> layer || !IsImage(layer) || !ApplyCurrentLayer()) return;
        if (!Number(cropPercentage.Text.Trim(), 0, 40, out var percent))
        {
            status.Text = "Enter a crop percentage from 0 to 40.";
            return;
        }
        if (percent == 0) return;
        decimal width = ShapeNumber(layer, "width"), height = ShapeNumber(layer, "height");
        decimal x = width * percent / 100, y = height * percent / 100;
        if (width - 2 * x < 1 || height - 2 * y < 1)
        {
            status.Text = "The image crop must leave at least one pixel on each axis.";
            return;
        }
        var before = CaptureEdit();
        layer["cropX"] = ShapeNumber(layer, "cropX") + x;
        layer["cropY"] = ShapeNumber(layer, "cropY") + y;
        layer["width"] = width - 2 * x;
        layer["height"] = height - 2 * y;
        RecordEdit(before);
        LoadShapeFields(layer);
        RememberLayerInputs();
        designCanvas.Invalidate();
        status.Text = "Image cropped.";
    }

    private static void SetImageSource(Dictionary<string, object> layer, ImageAsset image)
    {
        layer["label"] = image.Name;
        layer["src"] = image.Source;
        layer["width"] = image.Width;
        layer["height"] = image.Height;
    }

    private ImageAsset? PickImage(string title)
    {
        using var dialog = new OpenFileDialog
        {
            Title = title,
            Filter = "PNG and JPEG images|*.png;*.jpg;*.jpeg|All files|*.*",
            CheckFileExists = true
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return null;
        try
        {
            using var stream = File.OpenRead(dialog.FileName);
            if (stream.Length is <= 0 or > 5 * 1024 * 1024)
                throw new InvalidOperationException("Choose a PNG or JPEG image up to 5 MB.");
            using var content = new MemoryStream();
            stream.CopyTo(content);
            content.Position = 0;
            using var image = Image.FromStream(content, useEmbeddedColorManagement: false, validateImageData: true);
            string mime = image.RawFormat.Guid == ImageFormat.Png.Guid ? "png" :
                image.RawFormat.Guid == ImageFormat.Jpeg.Guid ? "jpeg" : "";
            if (mime.Length == 0) throw new InvalidOperationException("Choose a PNG or JPEG image.");
            if ((long)image.Width * image.Height > 24_000_000)
                throw new InvalidOperationException("The image exceeds 24 megapixels.");
            return new(Path.GetFileName(dialog.FileName), $"data:image/{mime};base64,{Convert.ToBase64String(content.ToArray())}", image.Width, image.Height);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException or ArgumentException)
        {
            status.Text = error is ArgumentException ? "Choose a valid PNG or JPEG image." : error.Message;
            return null;
        }
    }
}
