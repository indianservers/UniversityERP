using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateDesignEditor
{
    private sealed class CertificateCanvasPanel : Panel
    {
        public CertificateCanvasPanel() => SetStyle(ControlStyles.Selectable | ControlStyles.OptimizedDoubleBuffer, true);

        protected override bool IsInputKey(Keys keyData) =>
            (keyData & Keys.KeyCode) is Keys.Left or Keys.Right or Keys.Up or Keys.Down || base.IsInputKey(keyData);
    }

    private sealed record EditFrame(int Page, Dictionary<string, object>[] Objects, int Selected);
    private readonly List<EditFrame> undo = [];
    private readonly List<EditFrame> redo = [];
    private EditFrame? gestureStart;
    private string[] lastLayerInputs = [];
    private RadButton undoEdit = null!, redoEdit = null!;
    private RadDropDownButton arrange = null!;
    private Panel canvasViewport = null!;
    private RadDropDownList zoom = null!;
    private CheckBox margins = null!;
    private RadMenuItem hideLayer = null!, lockLayer = null!;
    private CheckBox snap = null!, boldText = null!, italicText = null!;
    private RadButton pickTextColor = null!;
    private int initialAlignment;
    private RadTextBox fontName = null!, textColor = null!;
    private RadDropDownList textAlignment = null!;
    private RadMenuItem front = null!, back = null!, duplicate = null!, centerX = null!, centerY = null!;

    private void ConfigureDesignTools(FlowLayoutPanel commands, FlowLayoutPanel typography)
    {
        undoEdit = new RadButton { Text = "Undo", Width = 62, Enabled = false, AccessibleName = "Undo edit" };
        redoEdit = new RadButton { Text = "Redo", Width = 62, Enabled = false, AccessibleName = "Redo edit" };
        arrange = new RadDropDownButton { Text = "Arrange", Width = 100, Enabled = false };
        snap = new CheckBox { Text = "Snap to grid", AutoSize = true, Margin = new Padding(10, 7, 2, 0) };
        undoEdit.Click += (_, _) => RestoreHistory(undo, redo, "Edit undone.");
        redoEdit.Click += (_, _) => RestoreHistory(redo, undo, "Edit redone.");
        duplicate = Add("Duplicate layer", DuplicateLayer);
        front = Add("Bring to front", () => ReorderLayer(true));
        back = Add("Send to back", () => ReorderLayer(false));
        centerX = Add("Center horizontally on page", () => CenterLayer(true));
        centerY = Add("Center vertically on page", () => CenterLayer(false));
        hideLayer = Add("Hide layer", () => ToggleLayer(false));
        lockLayer = Add("Lock layer", () => ToggleLayer(true));
        margins = new CheckBox { Text = "Print margins", AutoSize = true, Margin = new Padding(6, 7, 2, 0) };
        margins.CheckedChanged += (_, _) => designCanvas.Invalidate();
        zoom = new RadDropDownList { AccessibleName = "Canvas zoom", Width = 87,
            DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        zoom.Items.AddRange(new[] { "Fit", "125%", "150%", "200%" });
        zoom.SelectedIndex = 0;
        zoom.SelectedIndexChanged += (_, _) => UpdateCanvasSize();
        commands.Controls.AddRange([undoEdit, redoEdit, arrange, snap, zoom, margins]);

        fontName = new RadTextBox { NullText = "Font family", AccessibleName = "Font family", Width = 125, MaxLength = 100 };
        textColor = new RadTextBox { NullText = "Text color", AccessibleName = "Text color", Width = 84, MaxLength = 40 };
        textAlignment = new RadDropDownList { Width = 84, AccessibleName = "Text alignment", DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        textAlignment.Items.AddRange(new[] { "Left", "Center", "Right" });
        boldText = new CheckBox { Text = "Bold", AutoSize = true, Margin = new Padding(7, 6, 0, 0) };
        italicText = new CheckBox { Text = "Italic", AutoSize = true, Margin = new Padding(7, 6, 0, 0) };
        pickTextColor = new RadButton { Text = "Pick color", Width = 83 };
        pickTextColor.Click += (_, _) =>
        {
            using var picker = new ColorDialog { FullOpen = true };
            if (picker.ShowDialog(this) == DialogResult.OK)
                textColor.Text = $"#{picker.Color.R:X2}{picker.Color.G:X2}{picker.Color.B:X2}";
        };
        typography.Controls.AddRange([fontName, textColor, pickTextColor, textAlignment, boldText, italicText]);

        RadMenuItem Add(string label, Action action)
        {
            var item = new RadMenuItem(label);
            item.Click += (_, _) => action();
            arrange.Items.Add(item);
            return item;
        }
    }

    private void ConfigureCanvasViewport()
    {
        canvasViewport = new Panel { Dock = DockStyle.Fill, AutoScroll = true, BackColor = designCanvas.BackColor };
        designCanvas.Dock = DockStyle.None;
        designCanvas.TabStop = true;
        canvasViewport.Controls.Add(designCanvas);
        canvasViewport.Resize += (_, _) => UpdateCanvasSize();
        canvasPage.Controls.Add(canvasViewport);
    }

    private void UpdateCanvasSize()
    {
        if (zoom == null || canvasViewport == null) return;
        float scale = zoom.SelectedIndex switch { 1 => 1.25f, 2 => 1.5f, 3 => 2f, _ => 1f };
        var view = canvasViewport.ClientSize;
        canvasViewport.AutoScrollPosition = Point.Empty;
        designCanvas.Size = new Size(Math.Max(1, (int)(view.Width * scale)), Math.Max(1, (int)(view.Height * scale)));
        designCanvas.Invalidate();
    }

    private void DesignKeys(object? sender, KeyEventArgs e)
    {
        if (e.Alt || new Control[] { documentName, wording, xPosition, yPosition, fontSize, fontName,
            textColor, shapeWidth, shapeHeight, shapeFill, shapeStroke, strokeSize, cropPercentage, layers, zoom }.Any(control => control.ContainsFocus))
            return;
        if (e.Control && e.KeyCode == Keys.Z && !e.Shift) RestoreHistory(undo, redo, "Edit undone.");
        else if (e.Control && (e.KeyCode == Keys.Y || e.KeyCode == Keys.Z && e.Shift)) RestoreHistory(redo, undo, "Edit redone.");
        else if (!e.Control && designCanvas.ContainsFocus && e.KeyCode is Keys.Left or Keys.Right or Keys.Up or Keys.Down)
            NudgeLayer(e.KeyCode, e.Shift ? 10 : 1);
        else return;
        e.SuppressKeyPress = true;
    }

    private void NudgeLayer(Keys key, int distance)
    {
        if (!ApplyCurrentLayer() || IsEditingLocked()) return;
        var layer = (Dictionary<string, object>)layers.CurrentRow.Tag;
        bool horizontal = key is Keys.Left or Keys.Right;
        if (PositionLocked(layer, horizontal ? "X" : "Y")) return;
        var before = CaptureEdit();
        string field = horizontal ? "left" : "top";
        layer[field] = DragNumber(ShapeNumber(layer, field), key is Keys.Left or Keys.Up ? -distance : distance);
        RecordEdit(before);
        RefreshLayers(layer);
    }

    private bool IsEditingLocked() => layers.CurrentRow?.Tag is not Dictionary<string, object> layer ||
        layer.TryGetValue("studioLocked", out var value) && value is true;

    private void ToggleLayer(bool locking)
    {
        if (!ApplyCurrentLayer() || layers.CurrentRow?.Tag is not Dictionary<string, object> layer) return;
        if (!locking && IsEditingLocked()) return;
        var before = CaptureEdit();
        if (locking) layer["studioLocked"] = !IsEditingLocked();
        else layer["visible"] = layer.TryGetValue("visible", out var visibility) && visibility is false;
        RecordEdit(before);
        RefreshLayers(layer);
    }

    private string[] LayerInputs() => [wording.Text, xPosition.Text, yPosition.Text, fontSize.Text,
        shapeWidth.Text, shapeHeight.Text, shapeFill.Text, shapeStroke.Text, strokeSize.Text,
        fontName.Text, textColor.Text, textAlignment.Text, boldText.Checked.ToString(), italicText.Checked.ToString()];

    private void RememberLayerInputs() => lastLayerInputs = LayerInputs();

    private void LoadTypography(Dictionary<string, object>? layer)
    {
        bool isText = layer != null && IsText(layer);
        fontName.Enabled = textColor.Enabled = pickTextColor.Enabled = textAlignment.Enabled = boldText.Enabled = italicText.Enabled = isText;
        fontName.Text = isText ? Value(layer!, "fontFamily") : "";
        textColor.Text = isText ? Value(layer!, "fill") : "";
        string alignment = isText ? Value(layer!, "textAlign") : "";
        textAlignment.SelectedIndex = initialAlignment = !isText ? -1 : alignment switch { "center" => 1, "right" => 2, _ => 0 };
        boldText.Checked = isText && IsBold(layer!);
        italicText.Checked = isText && Value(layer!, "fontStyle") == "italic";
        UpdateDesignTools();
    }

    private bool ApplyTypography(Dictionary<string, object> layer)
    {
        string color = textColor.Text.Trim();
        if (!ValidShapeColor(color, Value(layer, "fill")))
        {
            status.Text = "Use a hex text color such as #203B65.";
            return false;
        }
        string family = fontName.Text.Trim();
        if (family.Length > 0) layer["fontFamily"] = family;
        if (color.Length > 0) layer["fill"] = color;
        string alignment = textAlignment.SelectedItem?.Text.ToLowerInvariant() ?? "left";
        if (textAlignment.SelectedIndex != initialAlignment)
            layer["textAlign"] = alignment;
        if (IsBold(layer) != boldText.Checked)
            layer["fontWeight"] = boldText.Checked ? "bold" : "normal";
        if ((Value(layer, "fontStyle") == "italic") != italicText.Checked)
            layer["fontStyle"] = italicText.Checked ? "italic" : "normal";
        initialAlignment = textAlignment.SelectedIndex;
        return true;
    }

    private static bool IsBold(Dictionary<string, object> layer) =>
        Value(layer, "fontWeight") is "bold" or "600" or "700" or "800" or "900";

    private void UpdateDesignTools()
    {
        undoEdit.Enabled = undo.Count > 0;
        redoEdit.Enabled = redo.Count > 0;
        arrange.Enabled = pageChoice.SelectedIndex >= 0 && layers.CurrentRow?.Tag is Dictionary<string, object>;
        if (!arrange.Enabled) return;
        var layer = (Dictionary<string, object>)layers.CurrentRow.Tag;
        var objects = Items(CurrentPage, "objects").ToArray();
        int index = Array.IndexOf(objects, layer);
        bool locked = IsEditingLocked();
        hideLayer.Text = layer.TryGetValue("visible", out var visible) && visible is false ? "Show layer" : "Hide layer";
        lockLayer.Text = locked ? "Unlock layer" : "Lock layer";
        hideLayer.Enabled = !locked;
        front.Enabled = !locked && index >= 0 && index < objects.Length - 1;
        back.Enabled = !locked && index > 0;
        centerX.Enabled = !locked && !PositionLocked(layer, "X");
        centerY.Enabled = !locked && !PositionLocked(layer, "Y");
        duplicate.Enabled = true;
    }

    private EditFrame CaptureEdit()
    {
        var objects = Items(CurrentPage, "objects").ToArray();
        return new EditFrame(pageChoice.SelectedIndex, objects.Select(CloneLayer).ToArray(),
            Array.FindIndex(objects, item => ReferenceEquals(item, layers.CurrentRow?.Tag)));
    }

    private static Dictionary<string, object> CloneLayer(Dictionary<string, object> layer) => new(layer);

    private void RecordEdit(EditFrame before)
    {
        var after = Items(designPages[before.Page], "objects").ToArray();
        if (before.Objects.Length == after.Length && before.Objects.Zip(after, SameLayer).All(equal => equal))
            return;
        Push(undo, before);
        redo.Clear();
        UpdateDesignTools();
    }

    private static bool SameLayer(Dictionary<string, object> left, Dictionary<string, object> right) =>
        left.Count == right.Count && left.All(field => right.TryGetValue(field.Key, out var value) &&
            (Equals(field.Value, value) || field.Value is IConvertible && value is IConvertible &&
                field.Value is not (string or bool) && value is not (string or bool) &&
                Convert.ToString(field.Value, CultureInfo.InvariantCulture) == Convert.ToString(value, CultureInfo.InvariantCulture)));

    private static void Push(List<EditFrame> stack, EditFrame frame)
    {
        const int limit = 30;
        if (stack.Count == limit) stack.RemoveAt(0);
        stack.Add(frame);
    }

    private void RestoreHistory(List<EditFrame> source, List<EditFrame> destination, string message)
    {
        if (source.Count == 0 || gestureStart != null || saving) return;
        var frame = source[source.Count - 1];
        source.RemoveAt(source.Count - 1);
        var current = Items(designPages[frame.Page], "objects").ToArray();
        int selected = frame.Page == pageChoice.SelectedIndex
            ? Array.FindIndex(current, item => ReferenceEquals(item, layers.CurrentRow?.Tag)) : -1;
        Push(destination, new EditFrame(frame.Page, current.Select(CloneLayer).ToArray(), selected));
        var restored = frame.Objects.Select(CloneLayer).ToArray();
        designPages[frame.Page]["objects"] = restored;
        pageChoice.SelectedIndex = frame.Page;
        RefreshLayers(frame.Selected >= 0 && frame.Selected < restored.Length ? restored[frame.Selected] : null);
        status.Text = message;
    }

    private void DuplicateLayer()
    {
        if (!CanAddLayer() || layers.CurrentRow?.Tag is not Dictionary<string, object> layer) return;
        var copy = CloneLayer(layer);
        copy["left"] = Math.Min(5000, ShapeNumber(layer, "left") + 12);
        copy["top"] = Math.Min(5000, ShapeNumber(layer, "top") + 12);
        AppendLayer(copy);
        status.Text = "Layer duplicated.";
    }

    private void ReorderLayer(bool toFront)
    {
        if (!ApplyCurrentLayer() || IsEditingLocked() || layers.CurrentRow?.Tag is not Dictionary<string, object> layer) return;
        var before = CaptureEdit();
        var objects = Items(CurrentPage, "objects").Where(item => !ReferenceEquals(item, layer)).ToList();
        objects.Insert(toFront ? objects.Count : 0, layer);
        CurrentPage["objects"] = objects.ToArray();
        RecordEdit(before);
        RefreshLayers(layer);
        status.Text = toFront ? "Layer brought to front." : "Layer sent to back.";
    }

    private static bool PositionLocked(Dictionary<string, object> layer, string axis) =>
        layer.TryGetValue("lockMovement" + axis, out var locked) && locked is true;

    private void CenterLayer(bool horizontal)
    {
        if (!ApplyCurrentLayer() || layers.CurrentRow?.Tag is not Dictionary<string, object> layer ||
            IsEditingLocked() || PositionLocked(layer, horizontal ? "X" : "Y")) return;
        var before = CaptureEdit();
        float width = (float)ShapeNumber(layer, "width"), height = (float)ShapeNumber(layer, "height");
        var midpoint = ToPage(layer, new PointF(width / 2, height / 2));
        string axis = horizontal ? "left" : "top";
        decimal canvasMid = ShapeNumber(document, horizontal ? "width" : "height") / 2;
        layer[axis] = Math.Round(ShapeNumber(layer, axis) + canvasMid - (decimal)(horizontal ? midpoint.X : midpoint.Y), 2);
        RecordEdit(before);
        RefreshLayers(layer);
        status.Text = horizontal ? "Layer centered horizontally." : "Layer centered vertically.";
    }

    private decimal SnapPosition(decimal position) => snap.Checked ? Math.Round(position / 10, MidpointRounding.AwayFromZero) * 10 : position;

    private void FinishCanvasEdit()
    {
        var before = gestureStart;
        gestureStart = null;
        drag = null;
        resize = null;
        if (before != null)
        {
            RecordEdit(before);
            RememberLayerInputs();
        }
    }
}
