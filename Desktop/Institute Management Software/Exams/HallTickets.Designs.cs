using System.Data;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed record HallTicketDesign(int Id, string Name, bool IsDefault, Dictionary<string, object> Document)
{
    internal Dictionary<string, object>[] Pages => Layers(Document, "pages").ToArray();
    internal float Width => Number(Document, "width");
    internal float Height => Number(Document, "height");
    internal int RecommendedDensity => Number(Document, "recommendedTicketsPerPage") == 2 ? 2 : 1;
    internal int Capacity => (int)Number(Document, "hallSubjectCapacity");

    internal static Task<HallTicketDesign[]> ReadAsync() => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "certificate_templates", "certificate_type").ConfigureAwait(false)) return [];
        var rows = await LocalQuery.ReadAsync(db, """
            SELECT id,template_name,is_default,body_html FROM certificate_templates
            WHERE is_active=1 AND LOWER(TRIM(certificate_type)) IN ('hall ticket','hall_ticket','hall-ticket','hallticket')
            ORDER BY is_default DESC,template_name,id
            """).ConfigureAwait(false);
        return rows.Rows.Cast<DataRow>().Select(Parse).OfType<HallTicketDesign>().ToArray();
    });

    private static HallTicketDesign? Parse(DataRow row)
    {
        const string prefix = "<!--CERTIFICATE_STUDIO_V1:";
        string body = LocalQuery.Text(row, "body_html");
        int end = body.IndexOf("-->", StringComparison.Ordinal);
        if (!body.StartsWith(prefix, StringComparison.Ordinal) || end <= prefix.Length || end > 15_000_000) return null;
        try
        {
            var json = new JavaScriptSerializer { MaxJsonLength = 12_000_000, RecursionLimit = 64 };
            if (json.DeserializeObject(Encoding.UTF8.GetString(Convert.FromBase64String(body.Substring(prefix.Length, end - prefix.Length))))
                is not Dictionary<string, object> document || Value(document, "schema") != "certificate-studio" ||
                Number(document, "version") != 1) return null;
            var design = new HallTicketDesign(Convert.ToInt32(row["id"]), LocalQuery.Text(row, "template_name"),
                LocalQuery.Amount(row, "is_default") != 0, document);
            return design.Pages.Length is >= 1 and <= 30 && design.Width is >= 1 and <= 6000 &&
                design.Height is >= 1 and <= 6000 ? design : null;
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or FormatException) { return null; }
    }

    internal Dictionary<string, object> WithTimetable(int subjects)
    {
        if (Capacity <= 0) return Document;
        if (subjects > Capacity)
            throw new InvalidOperationException($"This design fits {Capacity} subjects. Add rows in the maker before printing.");
        return new Dictionary<string, object>(Document)
        {
            ["pages"] = Pages.Select(page => new Dictionary<string, object>(page) { ["objects"] = Layout(Layers(page, "objects")) }).ToArray()
        };

        object[] Layout(IEnumerable<Dictionary<string, object>> layers)
        {
            var items = layers.Select(layer => (Item: layer, Row: RowNumber(layer))).ToArray();
            var header = items.FirstOrDefault(item => item.Row == 0 && Value(item.Item, "type").Equals("rect", StringComparison.OrdinalIgnoreCase)).Item;
            float top = header == null ? 0 : Number(header, "top");
            float rowHeight = header == null ? 0 : Math.Min(Number(header, "height") * (Capacity + 1) / (subjects + 1), Width > Height ? 33 : 37);
            return items.Where(entry => header == null || entry.Row <= subjects).Select(entry =>
            {
                var item = new Dictionary<string, object>(entry.Item);
                if (header != null && entry.Row >= 0)
                {
                    bool rect = Value(item, "type").Equals("rect", StringComparison.OrdinalIgnoreCase);
                    item["top"] = top + entry.Row * rowHeight + (rect ? 0 : Math.Max(2, (rowHeight - Number(item, "fontSize", 13) * 1.15f) / 2));
                    if (rect) item["height"] = rowHeight;
                }
                if (item.ContainsKey("objects")) item["objects"] = Layout(Layers(item, "objects"));
                return item;
            }).ToArray();
        }
    }

    private static int RowNumber(Dictionary<string, object> item)
    {
        var match = Regex.Match(Value(item, "label"), @"^Timetable (?:row|cell) (\d+) ");
        return match.Success && int.TryParse(match.Groups[1].Value, out int row) ? row : -1;
    }

    private static string Value(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out object? value) ? Convert.ToString(value, CultureInfo.InvariantCulture) ?? "" : "";

    private static float Number(Dictionary<string, object> item, string key, float fallback = 0) =>
        float.TryParse(Value(item, key), NumberStyles.Float, CultureInfo.InvariantCulture, out float value) &&
            !float.IsInfinity(value) && !float.IsNaN(value) ? value : fallback;

    private static IEnumerable<Dictionary<string, object>> Layers(Dictionary<string, object> item, string key) =>
        item.TryGetValue(key, out object? value) && value is IEnumerable<object> layers
            ? layers.OfType<Dictionary<string, object>>() : [];
}

public sealed partial class HallTickets
{
    private HallTicketDesign[] savedDesigns = [];
    private bool loadingDesigns;
    private bool designChosen;
    private RadLabel savedDesignStatus = null!;

    private HallTicketDesign? SelectedDesign => template.SelectedItem?.Value as HallTicketDesign;

    private void InitializeSavedDesigns()
    {
        var layout = (TableLayoutPanel)templatePage.Controls[0];
        var tools = (FlowLayoutPanel)layout.GetControlFromPosition(0, 1)!;
        savedDesignStatus = (RadLabel)layout.GetControlFromPosition(0, 2)!;
        savedDesignStatus.Text = "Refresh to load active Hall Ticket designs from Certificate Templates Maker.";
        var refreshDesigns = new RadButton { Text = "Refresh designs", Width = 135 };
        refreshDesigns.Click += async (_, _) => await RunAsync(LoadSavedDesignsAsync);
        tools.Controls.Add(refreshDesigns);
        var maker = new RadButton { Text = "Open Templates Maker", Width = 160 };
        maker.Click += (_, _) =>
        {
            if (MdiParent is MainWindow shell) shell.OpenPage(typeof(CertificateTemplates));
            else using (var dialog = new CertificateTemplates()) dialog.ShowDialog(this);
        };
        tools.Controls.Add(maker);
        template.SelectedIndexChanged += (_, _) =>
        {
            if (loadingDesigns) return;
            designChosen = true;
            ApplyDesignDensity();
        };
    }

    private async Task LoadSavedDesignsAsync()
    {
        HallTicketDesign[] designs;
        try { designs = await HallTicketDesign.ReadAsync(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) savedDesignStatus.Text = "Could not load Maker designs. Use Refresh designs to retry.";
            return;
        }
        if (IsDisposed) return;
        int? previous = SelectedDesign?.Id;
        object? previousValue = template.SelectedItem?.Value;
        savedDesigns = designs;
        loadingDesigns = true;
        try
        {
            for (int index = template.Items.Count - 1; index >= 0; index--)
                if (template.Items[index].Value is HallTicketDesign) template.Items.RemoveAt(index);
            foreach (var design in savedDesigns)
                template.Items.Add(new RadListDataItem(design.Name + (design.IsDefault ? " (Default)" : ""), design));
            var chosen = previous.HasValue ? designs.FirstOrDefault(item => item.Id == previous) :
                !designChosen ? designs.FirstOrDefault(item => item.IsDefault) : null;
            template.SelectedItem = template.Items.FirstOrDefault(item => chosen != null
                ? Equals(item.Value, chosen) : Equals(item.Value, previousValue)) ?? template.Items[0];
        }
        finally { loadingDesigns = false; }
        if (SelectedDesign?.Id != previous) ApplyDesignDensity();
        savedDesignStatus.Text = savedDesigns.Length == 0 ? "No active Hall Ticket designs are saved in Certificate Templates Maker."
            : $"{savedDesigns.Length} active Maker design(s). Select a design to use it for preview, PDF and print.";
        RenderTicket();
    }

    private void ApplyDesignDensity()
    {
        if (SelectedDesign is { } design)
            density.SelectedItem = density.Items.FirstOrDefault(item => Equals(item.Value, design.RecommendedDensity.ToString(CultureInfo.InvariantCulture)))
                ?? density.SelectedItem;
    }
}
