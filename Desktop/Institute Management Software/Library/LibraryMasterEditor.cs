using System.Data;
using System.Globalization;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed class LibraryMasterEditor : RadForm
{
    private readonly LibraryMaster kind;
    private readonly DataRow? existing;
    private readonly TableLayoutPanel fields = new() { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(12), ColumnCount = 2 };
    private readonly RadLabel error = new() { Dock = DockStyle.Bottom, AutoSize = false, Height = 40 };
    private readonly RadButton save = new() { Text = "Save", AutoSize = true };
    private readonly Dictionary<string, Func<object>> values = new();
    private bool saving;

    internal LibraryMasterEditor(LibraryMaster kind, LibraryMasterData.Snapshot data, DataRow? existing = null, int selectedTitleId = 0)
    {
        this.kind = kind;
        this.existing = existing;
        Text = (existing == null ? "Add " : "Edit ") + (kind switch
        {
            LibraryMaster.Rack => "rack",
            LibraryMaster.Title => "book title",
            _ => "physical book copy"
        });
        StartPosition = FormStartPosition.CenterParent;
        MinimumSize = new Size(450, 340);
        Size = new Size(590, kind == LibraryMaster.Title ? 650 : 465);
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 34F));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 66F));
        var body = new Panel { Dock = DockStyle.Fill, AutoScroll = true };
        body.Controls.Add(fields);
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, FlowDirection = FlowDirection.RightToLeft, Padding = new Padding(8) };
        var cancel = new RadButton { Text = "Cancel", AutoSize = true, DialogResult = DialogResult.Cancel };
        buttons.Controls.Add(save);
        buttons.Controls.Add(cancel);
        Controls.Add(body);
        Controls.Add(error);
        Controls.Add(buttons);
        CancelButton = cancel;
        save.Click += SaveClick;
        FormClosing += EditorClosing;

        switch (kind)
        {
            case LibraryMaster.Rack:
                AddText("code", "Rack code", 50, true);
                AddText("name", "Rack name", 180, true);
                AddText("location", "Location", 180);
                break;
            case LibraryMaster.Title:
                AddText("title", "Book title", 255, true);
                AddText("authors", "Authors", 255);
                AddText("isbn", "ISBN", 32);
                AddText("publisher", "Publisher", 180);
                AddText("category", "Category", 100);
                AddText("edition", "Edition", 80);
                AddNumber("publication_year", "Publication year", 9999);
                AddText("volume", "Volume", 80);
                AddText("language", "Language", 80);
                AddNumber("pages", "Pages", 100000);
                AddText("description", "Description", 10000);
                break;
            default:
                var titles = AddMasterChoice("title_id", "Book title", data.Titles, row => LocalQuery.Text(row, "title"), selectedTitleId);
                AddNested("Add new book title", LibraryMaster.Title, titles, row => LocalQuery.Text(row, "title"), data);
                AddText("accession", "Accession / barcode", 80, true);
                Func<DataRow, string> rackLabel = row => $"{LocalQuery.Text(row, "code")} · {LocalQuery.Text(row, "name")}";
                var racks = AddMasterChoice("rack_id", "Rack", data.Racks, rackLabel);
                AddNested("Add new rack", LibraryMaster.Rack, racks, rackLabel, data);
                AddPrice();
                AddChoice("condition_name", "Condition", ["Good", "Worn", "Damaged", "Lost"]);
                AddChoice("status", "Copy status", ["Available", "Damaged", "Lost", "Archived"]);
                break;
        }
    }

    internal int SavedId { get; private set; }

    private string Initial(string key) => existing == null ? "" : LocalQuery.Text(existing, key);

    private void Add(string label, Control control)
    {
        int row = fields.RowCount++;
        fields.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        if (label.Length > 0) fields.Controls.Add(new RadLabel { Text = label }, 0, row);
        fields.Controls.Add(control, 1, row);
    }

    private void AddText(string key, string label, int max, bool required = false)
    {
        var input = new RadTextBox { Dock = DockStyle.Top, MaxLength = max, Text = Initial(key), AccessibleName = label };
        Add(required ? label + " *" : label, input);
        values[key] = () =>
        {
            string text = input.Text.Trim();
            if (required && text.Length == 0) throw new InvalidOperationException($"Enter {label.ToLowerInvariant()}.");
            return text;
        };
    }

    private void AddNumber(string key, string label, int max)
    {
        var input = new RadTextBox { Dock = DockStyle.Top, MaxLength = 6, Text = Initial(key), AccessibleName = label };
        Add(label, input);
        values[key] = () =>
        {
            string text = input.Text.Trim();
            if (text.Length == 0) return DBNull.Value;
            if (!int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out int number) || number < 1 || number > max)
                throw new InvalidOperationException($"{label} must be a whole number from 1 to {max}.");
            return number;
        };
    }

    private void AddPrice()
    {
        var input = new RadSpinEditor
        {
            Dock = DockStyle.Top, Minimum = 0, Maximum = 9999999999.99m, DecimalPlaces = 2,
            AccessibleName = "Purchase price", Value = existing == null ? 0 : LocalQuery.Amount(existing, "price")
        };
        Add("Purchase price", input);
        values["price"] = () => input.Value;
    }

    private void AddChoice(string key, string label, string[] options)
    {
        var input = new RadDropDownList { Dock = DockStyle.Top, DropDownStyle = RadDropDownStyle.DropDownList, AccessibleName = label };
        foreach (string option in options) input.Items.Add(new RadListDataItem(option, option));
        input.SelectedValue = options.Contains(Initial(key)) ? Initial(key) : options[0];
        Add(label, input);
        values[key] = () => input.SelectedValue ?? options[0];
    }

    private RadDropDownList AddMasterChoice(string key, string label, DataTable records, Func<DataRow, string> describe, int preselected = 0)
    {
        var input = new RadDropDownList
        {
            Dock = DockStyle.Top, DropDownStyle = RadDropDownStyle.DropDownList, NullText = $"Select {label.ToLowerInvariant()}",
            AccessibleName = label
        };
        Populate(input, records, describe, existing == null || existing.IsNull(key) ? preselected : Convert.ToInt32(existing[key]));
        Add(label + " *", input);
        values[key] = () => input.SelectedValue is int id && id > 0 ? id :
            throw new InvalidOperationException($"Select {label.ToLowerInvariant()}.");
        return input;
    }

    private void AddNested(string label, LibraryMaster nestedKind, RadDropDownList input, Func<DataRow, string> describe,
        LibraryMasterData.Snapshot data)
    {
        var add = new RadButton { Text = label, AutoSize = true };
        add.Click += async (_, _) =>
        {
            using var editor = new LibraryMasterEditor(nestedKind, data);
            if (editor.ShowDialog(this) != DialogResult.OK) return;
            try
            {
                var refreshed = await LibraryMasterData.ReadAsync();
                if (!IsDisposed)
                    Populate(input, nestedKind == LibraryMaster.Title ? refreshed.Titles : refreshed.Racks, describe, editor.SavedId);
            }
            catch (Exception problem) when (LocalQuery.IsConnectionError(problem))
            {
                if (!IsDisposed) error.Text = problem.Message;
            }
        };
        Add("", add);
    }

    private static void Populate(RadDropDownList input, DataTable records, Func<DataRow, string> describe, int id)
    {
        input.Items.Clear();
        foreach (DataRow row in records.Rows) input.Items.Add(new RadListDataItem(describe(row), Convert.ToInt32(row["id"])));
        input.SelectedIndex = -1;
        if (id > 0) input.SelectedValue = id;
    }

    private void EditorClosing(object? sender, FormClosingEventArgs e) => e.Cancel = saving;

    private async void SaveClick(object? sender, EventArgs e)
    {
        if (saving) return;
        saving = true;
        save.Enabled = false;
        error.Text = "";
        try
        {
            var data = values.ToDictionary(pair => pair.Key, pair => pair.Value());
            SavedId = await LibraryMasterData.SaveAsync(kind, existing == null ? 0 : Convert.ToInt32(existing["id"]), data);
            saving = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception problem) when (LocalQuery.IsConnectionError(problem)) { error.Text = problem.Message; }
        finally
        {
            saving = false;
            if (!IsDisposed) save.Enabled = true;
        }
    }
}
