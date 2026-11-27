using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateDesignEditor
{
    private const string ComponentFormat = "IMS.CertificateDesigner.Component";
    private PointF? toolboxDrop;
    private Button? dragTool;
    private Point dragOrigin;
    private bool draggedTool;

    private void ConfigureStudioLayout(FlowLayoutPanel header, FlowLayoutPanel commands, FlowLayoutPanel typography, FlowLayoutPanel footer)
    {
        editorLayout.Controls.Clear();
        editorLayout.RowStyles.Clear();
        editorLayout.ColumnStyles.Clear();
        editorLayout.ColumnCount = 3;
        editorLayout.RowCount = 3;
        editorLayout.Padding = new Padding(10);
        editorLayout.BackColor = Color.FromArgb(231, 235, 241);
        editorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 145));
        editorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        editorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 290));
        editorLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
        editorLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        editorLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 39));

        var toolbox = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, FlowDirection = FlowDirection.TopDown,
            WrapContents = false, Padding = new Padding(8), BackColor = Color.FromArgb(28, 36, 50) };
        toolbox.Controls.Add(new Label { Text = "Components", Width = 116, Height = 28, ForeColor = Color.White,
            Font = new Font(Font, FontStyle.Bold) });
        foreach (var (key, title) in new[] { ("text", "Text"), ("field", "Merge field"), ("rect", "Rectangle"),
            ("circle", "Circle"), ("line", "Line"), ("frame", "Page frame"), ("image", "Image") })
        {
            var tool = new Button { Text = title, Tag = key, AccessibleName = $"Add or drag {title.ToLowerInvariant()}",
                Width = 111, Height = 34, TextAlign = ContentAlignment.MiddleLeft, Padding = new Padding(8, 0, 0, 0),
                FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(45, 56, 74), ForeColor = Color.White,
                Cursor = Cursors.Hand, UseVisualStyleBackColor = false };
            tool.FlatAppearance.BorderColor = Color.FromArgb(72, 86, 105);
            tool.FlatAppearance.MouseOverBackColor = Color.FromArgb(55, 93, 150);
            tool.MouseDown += ToolboxMouseDown;
            tool.MouseMove += ToolboxMouseMove;
            tool.KeyDown += (_, _) => draggedTool = false;
            tool.Click += (_, _) => { if (!draggedTool) InsertComponent(key); draggedTool = false; };
            toolbox.Controls.Add(tool);
        }
        toolbox.Controls.Add(new Label { Text = "Field for next drop", Width = 118, Height = 24, ForeColor = Color.White,
            Margin = new Padding(3, 13, 0, 0) });
        placeholder.Width = 110;
        toolbox.Controls.Add(placeholder);
        toolbox.Controls.Add(new Label { Text = "Drag onto the page or click to insert.", Width = 112, Height = 51,
            ForeColor = Color.FromArgb(201, 211, 226), Margin = new Padding(4, 10, 0, 0) });

        var workspace = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2, Margin = new Padding(7, 3, 7, 3) };
        workspace.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        workspace.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
        workspace.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        workspace.Controls.Add(commands, 0, 0);
        workspace.Controls.Add(layerEditor, 0, 1);

        var inspector = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4, BackColor = Color.White,
            Padding = new Padding(7) };
        inspector.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        inspector.RowStyles.Add(new RowStyle(SizeType.Absolute, 25));
        inspector.RowStyles.Add(new RowStyle(SizeType.Percent, 45));
        inspector.RowStyles.Add(new RowStyle(SizeType.Absolute, 25));
        inspector.RowStyles.Add(new RowStyle(SizeType.Percent, 55));
        inspector.Controls.Add(InspectorLabel("Layers"), 0, 0);
        inspector.Controls.Add(layers, 0, 1);
        inspector.Controls.Add(InspectorLabel("Layer properties"), 0, 2);

        var properties = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.LeftToRight,
            WrapContents = true, AutoScroll = true, Padding = new Padding(1) };
        AddProperties([xPosition, yPosition, fontSize, apply, removeLayer]);
        properties.Controls.Add(InspectorLabel("Typography"));
        AddProperties(typography.Controls.Cast<Control>().ToArray());
        insertField.Text = "Insert field in text";
        insertField.Width = 120;
        properties.Controls.Add(insertField);
        properties.Controls.Add(InspectorLabel("Shape and image"));
        AddProperties([shapeWidth, shapeHeight, shapeFill, shapeStroke, strokeSize, replaceImage, cropPercentage, cropImage]);
        inspector.Controls.Add(properties, 0, 3);

        editorLayout.Controls.Add(header, 0, 0);
        editorLayout.SetColumnSpan(header, 3);
        editorLayout.Controls.Add(toolbox, 0, 1);
        editorLayout.Controls.Add(workspace, 1, 1);
        editorLayout.Controls.Add(inspector, 2, 1);
        editorLayout.Controls.Add(footer, 0, 2);
        editorLayout.SetColumnSpan(footer, 3);

        designCanvas.AllowDrop = true;
        designCanvas.DragEnter += CanvasComponentDragOver;
        designCanvas.DragOver += CanvasComponentDragOver;
        designCanvas.DragDrop += CanvasComponentDrop;

        Label InspectorLabel(string text) => new() { Text = text, Width = 231, Height = 23,
            ForeColor = Color.FromArgb(37, 52, 76), Font = new Font(Font, FontStyle.Bold),
            TextAlign = ContentAlignment.MiddleLeft };
        void AddProperties(Control[] items)
        {
            foreach (var control in items) properties.Controls.Add(control);
        }
    }

    private void ToolboxMouseDown(object? sender, MouseEventArgs e)
    {
        dragTool = e.Button == MouseButtons.Left ? sender as Button : null;
        dragOrigin = e.Location;
        draggedTool = false;
    }

    private void ToolboxMouseMove(object? sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left || sender is not Button tool || tool != dragTool || tool.Tag is not string component) return;
        var threshold = SystemInformation.DragSize;
        var local = new Rectangle(dragOrigin.X - threshold.Width / 2, dragOrigin.Y - threshold.Height / 2, threshold.Width, threshold.Height);
        if (local.Contains(e.Location)) return;
        dragTool = null;
        draggedTool = true;
        tool.DoDragDrop(new DataObject(ComponentFormat, component), DragDropEffects.Copy);
    }

    private void CanvasComponentDragOver(object? sender, DragEventArgs e) =>
        e.Effect = e.Data?.GetDataPresent(ComponentFormat, false) == true &&
            TryCanvasPosition(new Point(e.X, e.Y), out _) ? DragDropEffects.Copy : DragDropEffects.None;

    private void CanvasComponentDrop(object? sender, DragEventArgs e)
    {
        if (e.Data?.GetData(ComponentFormat, false) is string component &&
            TryCanvasPosition(new Point(e.X, e.Y), out var position))
            InsertComponent(component, position);
    }

    private bool TryCanvasPosition(Point screen, out PointF position)
    {
        position = PointF.Empty;
        if (canvasRenderer == null || pageChoice.SelectedIndex < 0) return false;
        RectangleF page = canvasRenderer.CanvasPageBounds(CanvasArea());
        Point point = designCanvas.PointToClient(screen);
        if (!page.Contains(point)) return false;
        position = ToDesign(page, page.Width / (float)ShapeNumber(document, "width"), point);
        return true;
    }

    private void InsertComponent(string kind, PointF? position = null)
    {
        if (saving || pageChoice.SelectedIndex < 0) return;
        toolboxDrop = position;
        try
        {
            switch (kind)
            {
                case "text": AddTextLayer("Certificate text"); break;
                case "field":
                    if (placeholder.SelectedItem != null) AddTextLayer("{{" + placeholder.SelectedItem.Text + "}}");
                    break;
                case "image": AddImageClicked(this, EventArgs.Empty); break;
                case "rect": AddToolShape(0); break;
                case "circle": AddToolShape(1); break;
                case "line": AddToolShape(2); break;
                case "frame": AddToolShape(3); break;
            }
            if (position.HasValue) layerEditor.SelectedPage = canvasPage;
        }
        finally { toolboxDrop = null; }
    }

    private void AddToolShape(int index)
    {
        shapeKind.SelectedIndex = index;
        AddShapeClicked(this, EventArgs.Empty);
    }

    private void ApplyDropPosition(Dictionary<string, object> layer)
    {
        if (toolboxDrop is not PointF point) return;
        if (Value(layer, "label") == "Page frame") return;
        decimal maxX = Math.Min(5000m, ShapeNumber(document, "width"));
        decimal maxY = Math.Min(5000m, ShapeNumber(document, "height"));
        if (IsText(layer))
            layer["width"] = Math.Max(1m, Math.Min(220m, maxX - (decimal)point.X));
        layer["left"] = Math.Min(maxX, SnapPosition(Math.Round((decimal)point.X, 2)));
        layer["top"] = Math.Min(maxY, SnapPosition(Math.Round((decimal)point.Y, 2)));
    }
}
