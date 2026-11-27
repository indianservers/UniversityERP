namespace Institute_Management_Software;

internal sealed partial class CertificateTemplatePreview
{
    internal RectangleF CanvasPageBounds(RectangleF area)
    {
        if (width <= 0 || height <= 0 || area.Width <= 0 || area.Height <= 0) return RectangleF.Empty;
        float scale = Math.Min(area.Width / width, area.Height / height);
        return new RectangleF(area.Left + (area.Width - width * scale) / 2,
            area.Top + (area.Height - height * scale) / 2, width * scale, height * scale);
    }

    internal void PaintEditorCanvas(Graphics graphics, int index, RectangleF area)
    {
        if (index >= 0 && index < pages.Length && area.Width > 0 && area.Height > 0)
            DrawPage(graphics, index, area);
    }
}
