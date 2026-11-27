using System.Data;
using System.Globalization;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class CertificateDesignEditor : RadForm
{
    private Dictionary<string, object> document = null!;
    private Dictionary<string, object>[] designPages = [];
    private DataRow? school;
    private Func<string, Dictionary<string, object>, Task> saveDesign = null!;
    private string kind = "";
    private bool populating;
    private bool saving;

    public CertificateDesignEditor() => InitializeComponent();

    internal void LoadEditor(string name, string certificateKind, Dictionary<string, object> source, DataRow? branding,
        Func<string, Dictionary<string, object>, Task> persist)
    {
        var serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 };
        document = serializer.Deserialize<Dictionary<string, object>>(serializer.Serialize(source));
        designPages = Items(document, "pages").ToArray();
        kind = certificateKind;
        school = branding;
        saveDesign = persist;
        PrepareCanvas();
        documentName.Text = name;
        for (int index = 0; index < designPages.Length; index++) pageChoice.Items.Add($"Page {index + 1}");
        pageChoice.SelectedIndex = 0;
        if (designPages.Length == 0)
            save.Enabled = preview.Enabled = addText.Enabled = addShape.Enabled = addImage.Enabled = insertField.Enabled = false;
    }

    private void PageChanged(object? sender, EventArgs e)
    {
        if (pageChoice.SelectedIndex >= 0) RefreshLayers();
    }

    private Dictionary<string, object> CurrentPage => designPages[pageChoice.SelectedIndex];

    private void RefreshLayers(Dictionary<string, object>? select = null)
    {
        populating = true;
        layers.Rows.Clear();
        GridViewRowInfo? selectedRow = null;
        foreach (var layer in Items(CurrentPage, "objects"))
        {
            if (!IsText(layer) && !IsShape(layer) && !IsImage(layer)) continue;
            int index = layers.Rows.Add(LayerCaption(layer), Value(layer, "left"), Value(layer, "top"), Value(layer, "fontSize"));
            layers.Rows[index].Tag = layer;
            if (ReferenceEquals(select, layer)) selectedRow = layers.Rows[index];
        }
        layers.CurrentRow = selectedRow ?? layers.Rows.FirstOrDefault();
        populating = false;
        LayerChanged(this, EventArgs.Empty);
    }

    private void LayerChanged(object? sender, EventArgs e)
    {
        if (populating) return;
        var layer = layers.CurrentRow?.Tag as Dictionary<string, object>;
        bool text = layer != null && IsText(layer);
        wording.Enabled = fontSize.Enabled = text;
        xPosition.Enabled = yPosition.Enabled = apply.Enabled = removeLayer.Enabled = layer != null;
        wording.Text = text ? Value(layer!, "text") : "";
        xPosition.Text = layer != null ? Value(layer, "left") : "";
        yPosition.Text = layer != null ? Value(layer, "top") : "";
        fontSize.Text = text ? Value(layer!, "fontSize") : "";
        if (layer != null)
        {
            xPosition.Enabled = !PositionLocked(layer, "X");
            yPosition.Enabled = !PositionLocked(layer, "Y");
        }
        LoadShapeFields(layer);
        LoadTypography(layer);
        if (IsEditingLocked())
        {
            foreach (var input in new Control[] { wording, fontSize, xPosition, yPosition, apply, removeLayer,
                shapeWidth, shapeHeight, shapeFill, shapeStroke, strokeSize, replaceImage, cropImage, cropPercentage,
                fontName, textColor, pickTextColor, textAlignment, boldText, italicText }) input.Enabled = false;
        }
        RememberLayerInputs();
        designCanvas.Invalidate();
    }

    private bool ApplyCurrentLayer()
    {
        if (IsEditingLocked() || layers.CurrentRow?.Tag is not Dictionary<string, object> layer || LayerInputs().SequenceEqual(lastLayerInputs)) return true;
        if (!Number(xPosition.Text, -5000, 5000, out var left) || !Number(yPosition.Text, -5000, 5000, out var top))
        {
            status.Text = "Enter valid X and Y positions.";
            return false;
        }
        var before = CaptureEdit();
        if (IsText(layer))
        {
            if (string.IsNullOrWhiteSpace(wording.Text))
            {
                status.Text = "Enter text for the selected layer.";
                return false;
            }
            if (!Number(fontSize.Text, 1, 500, out var size))
            {
                status.Text = "Enter valid X, Y and font size values.";
                return false;
            }
            if (!ApplyTypography(layer)) return false;
            layer["text"] = wording.Text;
            layer["fontSize"] = size;
        }
        else if (IsImage(layer))
        {
            if (!ApplyImageFields(layer)) return false;
        }
        else if (!ApplyShapeFields(layer)) return false;
        if (!PositionLocked(layer, "X")) layer["left"] = left;
        if (!PositionLocked(layer, "Y")) layer["top"] = top;
        RecordEdit(before);
        RememberLayerInputs();
        var row = layers.CurrentRow;
        row.Cells[0].Value = LayerCaption(layer);
        row.Cells[1].Value = xPosition.Text;
        row.Cells[2].Value = yPosition.Text;
        row.Cells[3].Value = Value(layer, "fontSize");
        designCanvas.Invalidate();
        return true;
    }

    private void ApplyClicked(object? sender, EventArgs e)
    {
        if (ApplyCurrentLayer()) status.Text = "Layer updated.";
    }

    private void AddTextClicked(object? sender, EventArgs e) => AddTextLayer("Certificate text");

    private void InsertFieldClicked(object? sender, EventArgs e)
    {
        if (placeholder.SelectedItem == null) return;
        string token = "{{" + placeholder.SelectedItem.Text + "}}";
        if (layers.CurrentRow?.Tag is not Dictionary<string, object> current || !IsText(current))
        {
            AddTextLayer(token);
            return;
        }
        int caret = wording.SelectionStart;
        int length = wording.SelectionLength;
        wording.Text = wording.Text.Remove(caret, length).Insert(caret, token);
        wording.SelectionStart = caret + token.Length;
        ApplyClicked(sender, e);
    }

    private void AddTextLayer(string text)
    {
        if (!CanAddLayer()) return;
        var layer = new Dictionary<string, object>
        {
            ["type"] = "Textbox", ["originX"] = "left", ["originY"] = "top",
            ["left"] = 100, ["top"] = 330, ["width"] = Math.Min(920, Convert.ToInt32(document["width"]) - 35),
            ["height"] = 36, ["fontFamily"] = "Georgia", ["fontSize"] = 25,
            ["fill"] = "#14254d", ["textAlign"] = "center", ["lineHeight"] = 1.6,
            ["scaleX"] = 1, ["scaleY"] = 1, ["text"] = text
        };
        AppendLayer(layer);
        layerEditor.SelectedPage = textPage;
        wording.Focus();
        wording.SelectAll();
    }

    private void RemoveLayerClicked(object? sender, EventArgs e)
    {
        if (IsEditingLocked() || layers.CurrentRow?.Tag is not Dictionary<string, object> layer) return;
        var before = CaptureEdit();
        CurrentPage["objects"] = Items(CurrentPage, "objects").Where(item => !ReferenceEquals(item, layer)).ToArray();
        RecordEdit(before);
        RefreshLayers();
        status.Text = "Layer removed.";
    }

    private void PreviewClicked(object? sender, EventArgs e)
    {
        if (!ApplyCurrentLayer()) return;
        using var dialog = new CertificateTemplatePreview();
        if (dialog.LoadDesign(documentName.Text.Trim(), document, school, kind, 0, false)) dialog.ShowDialog(this);
    }

    private async void SaveClicked(object? sender, EventArgs e)
    {
        if (saving || !ApplyCurrentLayer()) return;
        string name = documentName.Text.Trim();
        if (name.Length == 0) name = "Untitled certificate";
        saving = true;
        editorLayout.Enabled = save.Enabled = cancel.Enabled = false;
        try
        {
            await saveDesign(name, document);
            if (!IsDisposed) DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) editorLayout.Enabled = save.Enabled = cancel.Enabled = true;
        }
    }

    private void EditorClosing(object? sender, FormClosingEventArgs e)
    {
        if (saving && DialogResult != DialogResult.OK && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    }

    private void EditorClosed(object? sender, FormClosedEventArgs e)
    {
        canvasRenderer?.Dispose();
        canvasRenderer = null;
    }

    private bool CanAddLayer()
    {
        if (pageChoice.SelectedIndex < 0 || !ApplyCurrentLayer()) return false;
        if (designPages.Sum(CountLayers) < 2000) return true;
        status.Text = "The design already has 2,000 layers.";
        return false;
    }

    private void AppendLayer(Dictionary<string, object> layer)
    {
        ApplyDropPosition(layer);
        var before = CaptureEdit();
        CurrentPage["objects"] = Items(CurrentPage, "objects").Append(layer).ToArray();
        RecordEdit(before);
        RefreshLayers(layer);
    }

    private static string LayerCaption(Dictionary<string, object> layer)
    {
        string tag = layer.TryGetValue("studioLocked", out var locked) && locked is true ? "[Locked] " : "";
        if (layer.TryGetValue("visible", out var visible) && visible is false) tag += "[Hidden] ";
        return tag + LayerName(layer);
    }

    private static string LayerName(Dictionary<string, object> layer)
    {
        if (IsText(layer)) return Value(layer, "text").Replace("\r", " ").Replace("\n", " ");
        string label = Value(layer, "label");
        return label.Length > 0 ? label :
            Value(layer, "type").ToLowerInvariant() switch
            {
                "rect" => "Rectangle", "circle" => "Circle", "image" => "Image", _ => "Line"
            };
    }

    private static int CountLayers(Dictionary<string, object> owner) =>
        Items(owner, "objects").Sum(item => 1 + CountLayers(item));

    private static IEnumerable<Dictionary<string, object>> Items(Dictionary<string, object> root, string key) =>
        root.TryGetValue(key, out object? raw) && raw is System.Collections.IEnumerable list
            ? list.Cast<object>().OfType<Dictionary<string, object>>() : [];

    private static bool IsText(Dictionary<string, object> item) =>
        Value(item, "type").ToLowerInvariant() is "textbox" or "text" or "itext" or "i-text";

    private static string Value(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out object? value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private static bool Number(string text, decimal minimum, decimal maximum, out decimal value) =>
        decimal.TryParse(text, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out value) &&
        value >= minimum && value <= maximum;
}

