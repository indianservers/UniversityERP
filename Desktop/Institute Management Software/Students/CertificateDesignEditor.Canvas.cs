using System.Globalization;

namespace Institute_Management_Software;

internal sealed partial class CertificateDesignEditor
{
    private sealed record DraggedLayer(Dictionary<string, object> Layer, PointF Pointer, decimal Left, decimal Top);
    private sealed record ResizedLayer(Dictionary<string, object> Layer, PointF Pointer, PointF Radius, decimal ScaleX, decimal ScaleY);
    private CertificateTemplatePreview? canvasRenderer;
    private DraggedLayer? drag;
    private ResizedLayer? resize;

    private void PrepareCanvas()
    {
        canvasRenderer = new();
        if (!canvasRenderer.LoadDesign("", document, school, kind, 0, false))
        {
            canvasRenderer.Dispose();
            canvasRenderer = null;
        }
        layerEditor.SelectedPage = canvasPage;
    }

    private RectangleF CanvasArea() => RectangleF.Inflate(designCanvas.ClientRectangle, -12, -12);

    private void CanvasResized(object? sender, EventArgs e) => designCanvas.Invalidate();

    private void CanvasPaint(object? sender, PaintEventArgs e)
    {
        if (canvasRenderer == null || pageChoice.SelectedIndex < 0) return;
        var area = CanvasArea();
        canvasRenderer.PaintEditorCanvas(e.Graphics, pageChoice.SelectedIndex, area);
        var page = canvasRenderer.CanvasPageBounds(area);
        if (!page.IsEmpty && margins.Checked)
        {
            using var marginPen = new Pen(Color.SteelBlue) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dot };
            // The certificate PDF uses A4. The preview guide shows a 5 mm inset.
            float x = page.Width * 5f / (page.Width > page.Height ? 297 : 210);
            float y = page.Height * 5f / (page.Width > page.Height ? 210 : 297);
            e.Graphics.DrawRectangle(marginPen, page.Left + x, page.Top + y, page.Width - 2 * x, page.Height - 2 * y);
        }
        if (page.IsEmpty || layers.CurrentRow?.Tag is not Dictionary<string, object> layer) return;
        float scale = page.Width / (float)ShapeNumber(document, "width");
        float width = (float)ShapeNumber(layer, "width");
        float height = Math.Max(2 / scale, (float)ShapeNumber(layer, "height"));
        using var pen = new Pen(Color.RoyalBlue, 1) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dash };
        PointF[] corners = [new(0, 0), new(width, 0), new(width, height), new(0, height)];
        e.Graphics.DrawPolygon(pen, corners.Select(corner =>
        {
            var world = ToPage(layer, corner);
            return new PointF(page.Left + world.X * scale, page.Top + world.Y * scale);
        }).ToArray());
        if (!IsEditingLocked() && (CanResize(layer, "X") || CanResize(layer, "Y")))
        {
            PointF handle = CanvasHandle(layer, page, scale);
            var grip = new RectangleF(handle.X - 4, handle.Y - 4, 8, 8);
            e.Graphics.FillRectangle(Brushes.White, grip);
            e.Graphics.DrawRectangle(Pens.RoyalBlue, grip.X, grip.Y, grip.Width, grip.Height);
        }
    }

    private void CanvasMouseDown(object? sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left || canvasRenderer == null || pageChoice.SelectedIndex < 0) return;
        designCanvas.Focus();
        var page = canvasRenderer.CanvasPageBounds(CanvasArea());
        if (!page.Contains(e.Location) || !ApplyCurrentLayer()) return;
        float scale = page.Width / (float)ShapeNumber(document, "width");
        var design = ToDesign(page, scale, e.Location);
        if (!IsEditingLocked() && layers.CurrentRow?.Tag is Dictionary<string, object> active &&
            (CanResize(active, "X") || CanResize(active, "Y")))
        {
            var handle = CanvasHandle(active, page, scale);
            if (Math.Abs(handle.X - e.X) <= 7 && Math.Abs(handle.Y - e.Y) <= 7)
            {
                PointF corner = ResizeCorner(active), origin = LayerOrigin(active);
                gestureStart = CaptureEdit();
                resize = new ResizedLayer(active, design, new PointF(corner.X - origin.X, corner.Y - origin.Y),
                    ShapeNumber(active, "scaleX", 1), ShapeNumber(active, "scaleY", 1));
                designCanvas.Capture = true;
                return;
            }
        }
        var row = layers.Rows.Reverse().FirstOrDefault(entry => entry.Tag is Dictionary<string, object> layer &&
            (!layer.TryGetValue("visible", out object? visible) || visible is not false) && Contains(layer, design, 6f / scale));
        layers.CurrentRow = row;
        if (IsEditingLocked() || row?.Tag is not Dictionary<string, object> selected) return;
        gestureStart = CaptureEdit();
        drag = new DraggedLayer(selected, design, ShapeNumber(selected, "left"), ShapeNumber(selected, "top"));
        designCanvas.Capture = true;
    }

    private void CanvasMouseMove(object? sender, MouseEventArgs e)
    {
        if ((drag == null && resize == null) || canvasRenderer == null) return;
        var page = canvasRenderer.CanvasPageBounds(CanvasArea());
        if (page.IsEmpty) return;
        float scale = page.Width / (float)ShapeNumber(document, "width");
        var design = ToDesign(page, scale, e.Location);
        if (resize is { } sizing)
        {
            ApplyCanvasResize(sizing, design);
            return;
        }
        if (drag == null) return;
        decimal left = drag.Layer.TryGetValue("lockMovementX", out object? lockX) && lockX is true
            ? drag.Left : SnapPosition(DragNumber(drag.Left, design.X - drag.Pointer.X));
        decimal top = drag.Layer.TryGetValue("lockMovementY", out object? lockY) && lockY is true
            ? drag.Top : SnapPosition(DragNumber(drag.Top, design.Y - drag.Pointer.Y));
        drag.Layer["left"] = left;
        drag.Layer["top"] = top;
        xPosition.Text = left.ToString(CultureInfo.InvariantCulture);
        yPosition.Text = top.ToString(CultureInfo.InvariantCulture);
        if (layers.CurrentRow is { } row && ReferenceEquals(row.Tag, drag.Layer))
        {
            row.Cells[1].Value = xPosition.Text;
            row.Cells[2].Value = yPosition.Text;
        }
        designCanvas.Invalidate();
    }

    private void CanvasMouseUp(object? sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        FinishCanvasEdit();
        designCanvas.Capture = false;
    }

    private void CanvasCaptureChanged(object? sender, EventArgs e)
    {
        if (designCanvas.Capture) return;
        FinishCanvasEdit();
    }

    private void ApplyCanvasResize(ResizedLayer sizing, PointF design)
    {
        var layer = sizing.Layer;
        var delta = Rotate(new PointF(design.X - sizing.Pointer.X, design.Y - sizing.Pointer.Y),
            -(float)ShapeNumber(layer, "angle"));
        bool changeX = CanResize(layer, "X") && Math.Abs(sizing.Radius.X) > 0.001;
        bool changeY = CanResize(layer, "Y") && Math.Abs(sizing.Radius.Y) > 0.001;
        decimal scaleX = changeX ? ResizeNumber(sizing.ScaleX, delta.X / sizing.Radius.X) : sizing.ScaleX;
        decimal scaleY = changeY ? ResizeNumber(sizing.ScaleY, delta.Y / sizing.Radius.Y) : sizing.ScaleY;
        if (changeX && changeY && Value(layer, "type").Equals("circle", StringComparison.OrdinalIgnoreCase) &&
            sizing.ScaleX != 0 && sizing.ScaleY != 0)
        {
            decimal xRatio = scaleX / sizing.ScaleX, yRatio = scaleY / sizing.ScaleY;
            decimal ratio = Math.Abs(xRatio - 1) >= Math.Abs(yRatio - 1) ? xRatio : yRatio;
            scaleX = ResizeNumber(sizing.ScaleX, (float)(sizing.ScaleX * (ratio - 1)));
            scaleY = ResizeNumber(sizing.ScaleY, (float)(sizing.ScaleY * (ratio - 1)));
        }
        layer["scaleX"] = scaleX;
        layer["scaleY"] = scaleY;
        if (IsImage(layer)) LoadShapeFields(layer);
        designCanvas.Invalidate();
    }

    private static bool CanResize(Dictionary<string, object> layer, string axis) =>
        (!layer.TryGetValue("visible", out object? visible) || visible is not false) &&
        (!layer.TryGetValue("lockScaling" + axis, out object? locked) || locked is not true) &&
        ShapeNumber(layer, axis == "X" ? "width" : "height") > 0;

    private static decimal ResizeNumber(decimal start, float delta)
    {
        decimal sign = start < 0 ? -1 : 1;
        decimal magnitude = Math.Max(.005m, Math.Min(50m, (start + (decimal)delta) * sign));
        return sign * Math.Round(magnitude, 4);
    }

    private static PointF CanvasHandle(Dictionary<string, object> layer, RectangleF page, float scale)
    {
        PointF position = ToPage(layer, ResizeCorner(layer));
        return new PointF(page.Left + position.X * scale, page.Top + position.Y * scale);
    }

    private static PointF ResizeCorner(Dictionary<string, object> layer) => new(
        Value(layer, "originX") == "right" ? 0 : (float)ShapeNumber(layer, "width"),
        Value(layer, "originY") == "bottom" ? 0 : (float)ShapeNumber(layer, "height"));

    private static PointF ToDesign(RectangleF page, float scale, Point point) =>
        new((point.X - page.Left) / scale, (point.Y - page.Top) / scale);

    private static decimal DragNumber(decimal start, float delta) =>
        Math.Max(-5000, Math.Min(5000, Math.Round(start + (decimal)delta, 2)));

    private static PointF ToPage(Dictionary<string, object> layer, PointF local)
    {
        var origin = LayerOrigin(layer);
        float sx = (float)ShapeNumber(layer, "scaleX", 1), sy = (float)ShapeNumber(layer, "scaleY", 1);
        var vector = Rotate(new((local.X - origin.X) * sx, (local.Y - origin.Y) * sy), (float)ShapeNumber(layer, "angle"));
        return new PointF(vector.X + (float)ShapeNumber(layer, "left"), vector.Y + (float)ShapeNumber(layer, "top"));
    }

    private static bool Contains(Dictionary<string, object> layer, PointF point, float tolerance)
    {
        float sx = (float)ShapeNumber(layer, "scaleX", 1), sy = (float)ShapeNumber(layer, "scaleY", 1);
        if (Math.Abs(sx) < 0.0001 || Math.Abs(sy) < 0.0001) return false;
        var origin = LayerOrigin(layer);
        var offset = Rotate(new(point.X - (float)ShapeNumber(layer, "left"), point.Y - (float)ShapeNumber(layer, "top")),
            -(float)ShapeNumber(layer, "angle"));
        float x = offset.X / sx + origin.X, y = offset.Y / sy + origin.Y;
        float limit = tolerance / Math.Min(Math.Abs(sx), Math.Abs(sy));
        float width = (float)ShapeNumber(layer, "width"), height = (float)ShapeNumber(layer, "height");
        if (x < -limit || y < -limit || x > width + limit || y > height + limit) return false;
        string type = Value(layer, "type").ToLowerInvariant();
        if (type == "line")
        {
            bool falling = (ShapeNumber(layer, "x2") - ShapeNumber(layer, "x1")) *
                (ShapeNumber(layer, "y2") - ShapeNumber(layer, "y1")) < 0;
            float rise = falling ? -height : height;
            float length = (float)Math.Sqrt(width * width + rise * rise);
            return length > 0 && Math.Abs(width * (y - (falling ? height : 0)) - rise * x) <= limit * length;
        }
        if (type == "circle")
        {
            float radius = (float)ShapeNumber(layer, "radius");
            float dx = x - radius, dy = y - radius;
            return dx * dx + dy * dy <= (radius + limit) * (radius + limit);
        }
        string fill = Value(layer, "fill");
        if (type == "rect" && (fill.Length == 0 || fill is "rgba(0,0,0,0)" ||
            fill.Equals("transparent", StringComparison.OrdinalIgnoreCase) || fill.Equals("none", StringComparison.OrdinalIgnoreCase)))
            return Math.Min(Math.Min(Math.Abs(x), Math.Abs(width - x)), Math.Min(Math.Abs(y), Math.Abs(height - y))) <= limit;
        return true;
    }

    private static PointF LayerOrigin(Dictionary<string, object> layer) => new(
        OriginOffset(Value(layer, "originX"), (float)ShapeNumber(layer, "width")),
        OriginOffset(Value(layer, "originY"), (float)ShapeNumber(layer, "height")));

    private static float OriginOffset(string origin, float length) => origin switch
    {
        "center" => length / 2, "right" or "bottom" => length, _ => 0
    };

    private static PointF Rotate(PointF point, float degrees)
    {
        double radians = degrees * Math.PI / 180;
        float cosine = (float)Math.Cos(radians), sine = (float)Math.Sin(radians);
        return new(point.X * cosine - point.Y * sine, point.X * sine + point.Y * cosine);
    }
}
