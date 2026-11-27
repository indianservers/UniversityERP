using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public abstract class InventoryCatalogRegister : RadForm
{
    private readonly bool categoriesOnly;
    private readonly RadTextBox search = new() { Width = 225, NullText = "Search records", AccessibleName = "Search records" };
    private readonly RadButton refresh = new() { Text = "Refresh" };
    private readonly RadButton addCategory = new() { Text = "Add category", Width = 120 };
    private readonly RadButton addItem = new() { Text = "Add item", Width = 100 };
    private readonly RadButton edit = new() { Text = "Edit" };
    private readonly RadButton history = new() { Text = "Item history" };
    private readonly RadDropDownButton operations = new() { Text = "Stock operations", Width = 140 };
    private readonly RadButton archive = new() { Text = "Archive" };
    private readonly RadButton viewItems = new() { Text = "View items" };
    private readonly RadButton previous = new() { Text = "Previous" };
    private readonly RadButton next = new() { Text = "Next" };
    private readonly RadLabel status = new() { Dock = DockStyle.Fill, Text = "Loading inventory…" };
    private readonly RadLabel pageLabel = new() { Text = "Page 1 of 1" };
    private readonly ComboBox category = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 155, AccessibleName = "Category filter" };
    private readonly ComboBox location = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 155, AccessibleName = "Location filter" };
    private readonly RadGridView grid = new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AutoGenerateColumns = false, AllowAddNewRow = false,
        AllowDeleteRow = false, ShowGroupPanel = false, EnableSorting = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
    };

    private InventoryCatalogData.Catalog snapshot = new([], []);
    private int? requestedCategory;
    private int page;
    private bool busy;

    protected InventoryCatalogRegister(bool categoriesOnly)
    {
        this.categoriesOnly = categoriesOnly;
        Text = categoriesOnly ? "Inventory Categories" : "Inventory Overview";
        ClientSize = new Size(1130, 560);
        MinimumSize = new Size(680, 360);
        var header = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        header.Controls.AddRange([search, refresh, addCategory]);
        if (categoriesOnly) header.Controls.Add(viewItems);
        else header.Controls.AddRange([category, location, addItem, edit, history, archive, operations]);
        if (!categoriesOnly)
            foreach (var (kind, caption) in new[] { ("opening", "Opening stock"), ("adjustment", "Adjust stock"),
                ("issue", "Issue stock"), ("return", "Return from issue"), ("count", "Physical stock count"),
                ("damage", "Damage"), ("loss", "Loss") })
            {
                var option = new RadMenuItem(caption);
                option.Click += async (_, _) => await PostMovementAsync(kind);
                operations.Items.Add(option);
            }
        var columns = categoriesOnly
            ? new[] { ("Name", "Category"), ("Description", "Description"), ("Items", "Items") }
            : new[] { ("Name", "Item"), ("Sku", "SKU"), ("Category", "Category"), ("Unit", "Unit"), ("Available", "Available"),
                ("Reorder", "Reorder level"), ("Price", "Sale price"), ("Location", "Location"), ("Status", "Stock status") };
        foreach (var (name, label) in columns)
            grid.Columns.Add(new GridViewTextBoxColumn(name) { FieldName = name, HeaderText = label });

        var paging = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        paging.Controls.AddRange([previous, pageLabel, next]);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4, Padding = new Padding(12) };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(header, 0, 0);
        layout.Controls.Add(grid, 0, 1);
        layout.Controls.Add(paging, 0, 2);
        layout.Controls.Add(status, 0, 3);
        Controls.Add(layout);

        Shown += async (_, _) => await RefreshAsync();
        refresh.Click += async (_, _) => await RefreshAsync();
        addCategory.Click += async (_, _) => await AddCategoryAsync();
        addItem.Click += async (_, _) => await EditAsync(null);
        edit.Click += async (_, _) => await EditAsync(grid.CurrentRow?.DataBoundItem as InventoryCatalogData.Item);
        history.Click += async (_, _) => await ShowHistoryAsync();
        archive.Click += async (_, _) => await ArchiveAsync();
        viewItems.Click += (_, _) => OpenCategory();
        search.TextChanged += (_, _) => ResetPage();
        category.SelectedIndexChanged += (_, _) => ResetPage();
        location.SelectedIndexChanged += (_, _) => ResetPage();
        previous.Click += (_, _) => { page--; Render(); };
        next.Click += (_, _) => { page++; Render(); };
        grid.CurrentRowChanged += (_, _) => UpdateActions();
        SetBusy(true);
    }

    internal void SelectCategory(int id)
    {
        requestedCategory = id;
        if (!busy && category.Items.Count > 0)
        {
            search.Clear();
            location.SelectedIndex = 0;
            BindFilters();
            ResetPage();
        }
    }

    private void OpenCategory()
    {
        if (grid.CurrentRow?.DataBoundItem is not InventoryCatalogData.Category selected || MdiParent is not MainWindow main) return;
        main.OpenPage(typeof(InventoryOverview));
        if (main.ActiveMdiChild is InventoryOverview overview) overview.SelectCategory(selected.Id);
    }

    private async Task RefreshAsync(string? success = null)
    {
        SetBusy(true);
        status.Text = "Loading inventory…";
        try
        {
            snapshot = await InventoryCatalogData.LoadAsync();
            if (IsDisposed) return;
            BindFilters();
            Render();
            if (success != null) status.Text = $"{success} {status.Text}";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private void BindFilters()
    {
        if (categoriesOnly) return;
        int? selected = requestedCategory ?? (category.SelectedItem as InventoryCatalogData.Category)?.Id;
        requestedCategory = null;
        string? selectedLocation = location.SelectedItem as string;
        category.Items.Clear();
        category.Items.Add("All categories");
        category.Items.AddRange(snapshot.Categories);
        category.SelectedIndex = Array.FindIndex(snapshot.Categories, item => item.Id == selected) + 1;
        location.Items.Clear();
        location.Items.Add("All locations");
        location.Items.AddRange(snapshot.Items.Select(item => item.Location).Where(name => name.Length > 0).Distinct().OrderBy(name => name).ToArray());
        int locationIndex = location.Items.IndexOf(selectedLocation ?? "");
        location.SelectedIndex = Math.Max(0, locationIndex);
    }

    private async Task AddCategoryAsync()
    {
        using var editor = InventoryCatalogEditor.Category();
        if (editor.ShowDialog(this) == DialogResult.OK) await RefreshAsync("Category added.");
    }

    private async Task EditAsync(InventoryCatalogData.Item? item)
    {
        if (snapshot.Categories.Length == 0)
        {
            status.Text = "Add a category before creating an item.";
            return;
        }
        using var editor = InventoryCatalogEditor.Item(snapshot, item, (category.SelectedItem as InventoryCatalogData.Category)?.Id);
        if (editor.ShowDialog(this) == DialogResult.OK)
            await RefreshAsync(item == null ? "Inventory item added." : "Item updated.");
    }

    private async Task ShowHistoryAsync()
    {
        if (grid.CurrentRow?.DataBoundItem is not InventoryCatalogData.Item item) return;
        SetBusy(true);
        try
        {
            var rows = await InventoryCatalogData.HistoryAsync(item.Id);
            if (IsDisposed) return;
            using var dialog = new RadForm { Text = $"Item history · {item.Name}", ClientSize = new Size(720, 365),
                StartPosition = FormStartPosition.CenterParent };
            var historyRows = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
                AllowDeleteRow = false, ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill, DataSource = rows };
            var close = new RadButton { Text = "Close", Dock = DockStyle.Bottom, DialogResult = DialogResult.Cancel };
            dialog.Controls.Add(historyRows);
            dialog.Controls.Add(close);
            dialog.CancelButton = close;
            dialog.ShowDialog(this);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private async Task PostMovementAsync(string kind)
    {
        int? selected = (grid.CurrentRow?.DataBoundItem as InventoryCatalogData.Item)?.Id;
        SetBusy(true);
        try
        {
            var stock = await InventoryMovementData.LoadAsync();
            if (IsDisposed || stock.Items.Length == 0) return;
            using var dialog = new InventoryMovementEditor(kind, stock, selected);
            if (dialog.ShowDialog(this) == DialogResult.OK) await RefreshAsync("Stock operation saved.");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private async Task ArchiveAsync()
    {
        if (grid.CurrentRow?.DataBoundItem is not InventoryCatalogData.Item item) return;
        using var editor = InventoryCatalogEditor.Archive(item);
        if (editor.ShowDialog(this) == DialogResult.OK) await RefreshAsync("Item archived. Transaction history retained.");
    }

    private void ResetPage()
    {
        if (busy) return;
        page = 0;
        Render();
    }

    private void Render()
    {
        string query = search.Text;
        int? selectedCategory = (category.SelectedItem as InventoryCatalogData.Category)?.Id;
        string? selectedLocation = location.SelectedIndex > 0 ? location.SelectedItem as string : null;
        object[] rows = categoriesOnly
            ? snapshot.Categories.Where(row => Matches($"{row.Id} {row.Name} {row.Description}", query)).ToArray()
            : snapshot.Items.Where(row => Matches($"{row.Name} {row.Sku} {row.Barcode}", query) &&
                (!selectedCategory.HasValue || row.CategoryId == selectedCategory) &&
                (selectedLocation == null || row.Location == selectedLocation)).ToArray();
        const int pageSize = 6;
        int pages = Math.Max(1, (rows.Length + pageSize - 1) / pageSize);
        page = Math.Max(0, Math.Min(page, pages - 1));
        // Keep the element type for grid property binding, including empty results.
        grid.DataSource = categoriesOnly
            ? (object)rows.Cast<InventoryCatalogData.Category>().Skip(page * pageSize).Take(pageSize).ToArray()
            : rows.Cast<InventoryCatalogData.Item>().Skip(page * pageSize).Take(pageSize).ToArray();
        previous.Enabled = page > 0;
        next.Enabled = page + 1 < pages;
        pageLabel.Text = $"Page {page + 1} of {pages}";
        status.Text = rows.Length == 0 ? "No matching records." : $"{rows.Length} matching records";
        UpdateActions();
    }

    private static bool Matches(string text, string query) => text.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;

    private void SetBusy(bool enabled)
    {
        busy = enabled;
        refresh.Enabled = addCategory.Enabled = addItem.Enabled = !busy;
        UpdateActions();
    }

    private void UpdateActions()
    {
        operations.Enabled = !busy && snapshot.Items.Length > 0;
        edit.Enabled = history.Enabled = archive.Enabled = !busy && grid.CurrentRow?.DataBoundItem is InventoryCatalogData.Item;
        viewItems.Enabled = !busy && grid.CurrentRow?.DataBoundItem is InventoryCatalogData.Category;
    }
}

internal sealed class InventoryCatalogEditor : RadForm
{
    private readonly TableLayoutPanel fields = new() { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(12), AutoScroll = true };
    private readonly Label feedback = new() { Dock = DockStyle.Bottom, Height = 38, ForeColor = Color.Firebrick, Padding = new Padding(12, 4, 12, 0) };
    private readonly RadButton save = new() { Text = "Save" };
    private readonly RadButton cancel = new() { Text = "Cancel", DialogResult = DialogResult.Cancel };
    private Func<Task> submit = null!;
    private bool saving;

    private InventoryCatalogEditor(string title, int height)
    {
        Text = title;
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new Size(650, height);
        MinimizeBox = MaximizeBox = false;
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 155));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 43, FlowDirection = FlowDirection.RightToLeft,
            Padding = new Padding(8, 3, 8, 0) };
        actions.Controls.AddRange([cancel, save]);
        Controls.Add(fields);
        Controls.Add(feedback);
        Controls.Add(actions);
        CancelButton = cancel;
        save.Click += async (_, _) => await SubmitAsync();
        FormClosing += (_, e) => { if (saving) e.Cancel = true; };
    }

    internal static InventoryCatalogEditor Category()
    {
        var dialog = new InventoryCatalogEditor("Add category", 220);
        var name = dialog.TextField("Category name", 120);
        var description = dialog.TextField("Description", 500);
        dialog.submit = async () => { await InventoryCatalogData.AddCategoryAsync(name.Text, description.Text); };
        return dialog;
    }

    internal static InventoryCatalogEditor Supplier(System.Data.DataRowView? row)
    {
        var dialog = new InventoryCatalogEditor(row == null ? "Add supplier" : "Edit supplier", 250);
        var name = dialog.TextField("Supplier name", 180, Convert.ToString(row?["Supplier"]));
        var phone = dialog.TextField("Phone", 40, Convert.ToString(row?["Phone"]));
        var gstin = dialog.TextField("GSTIN", 40, Convert.ToString(row?["GSTIN"]));
        dialog.submit = () => InventorySupplierData.SaveAsync(row == null ? null : Convert.ToInt32(row["Id"]),
            name.Text, phone.Text, gstin.Text);
        return dialog;
    }

    internal static InventoryCatalogEditor Item(InventoryCatalogData.Catalog catalog, InventoryCatalogData.Item? item, int? selectedCategory)
    {
        var dialog = new InventoryCatalogEditor(item == null ? "Add inventory item" : "Edit inventory item", 515);
        var name = dialog.TextField("Item name", 180, item?.Name);
        var sku = dialog.TextField("SKU", 80, item?.Sku);
        var barcode = dialog.TextField("Barcode", 100, item?.Barcode);
        var category = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
        category.Items.AddRange(catalog.Categories);
        category.SelectedIndex = Array.FindIndex(catalog.Categories, row => row.Id == (item?.CategoryId ?? selectedCategory));
        dialog.Add("Category", category);
        var unit = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
        unit.Items.AddRange(["Nos", "Pieces", "Ream", "Box", "Packet", "Kg", "Litre", "Metre", "Set"]);
        string currentUnit = item?.Unit ?? "Nos";
        if (!unit.Items.Contains(currentUnit)) unit.Items.Add(currentUnit);
        unit.SelectedItem = currentUnit;
        dialog.Add("Unit", unit);
        var reorder = dialog.Number("Reorder level", 3, 99999999999.999m, item?.Reorder ?? 0);
        var cost = dialog.Number("Cost price", 2, 999999999999.99m, item?.Cost ?? 0);
        var price = dialog.Number("Sale price", 2, 999999999999.99m, item?.Price ?? 0);
        var locations = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
        locations.Items.AddRange(new[] { "Main Store" }.Concat(catalog.Items.Select(row => row.Location)).Where(text => text.Length > 0).Distinct().ToArray());
        locations.SelectedItem = item?.Location is { Length: > 0 } existingLocation ? existingLocation : "Main Store";
        dialog.Add("Location", locations);
        var variants = dialog.TextField("Variants", 200, item?.Variants);
        var description = dialog.TextField("Description", 500, item?.Description);
        dialog.submit = async () =>
        {
            if (category.SelectedItem is not InventoryCatalogData.Category selected) throw new InvalidOperationException("Select a category.");
            await InventoryCatalogData.SaveItemAsync(item?.Id, new InventoryCatalogData.Draft(name.Text, sku.Text, selected.Id, unit.Text,
                reorder.Value, cost.Value, price.Value, barcode.Text, locations.Text, variants.Text, description.Text));
        };
        return dialog;
    }

    internal static InventoryCatalogEditor Archive(InventoryCatalogData.Item item)
    {
        var dialog = new InventoryCatalogEditor("Archive inventory item", 190);
        var confirm = dialog.TextField("Type ARCHIVE to confirm", 7);
        dialog.save.Text = "Archive";
        dialog.submit = async () =>
        {
            if (confirm.Text != "ARCHIVE") throw new InvalidOperationException("Type ARCHIVE to confirm.");
            await InventoryCatalogData.ArchiveAsync(item.Id);
        };
        return dialog;
    }

    private TextBox TextField(string label, int length, string? value = null)
    {
        var field = new TextBox { MaxLength = length, Text = value ?? "" };
        Add(label, field);
        return field;
    }

    private NumericUpDown Number(string label, int places, decimal maximum, decimal value)
    {
        var field = new NumericUpDown { DecimalPlaces = places, Maximum = maximum,
            Increment = places == 3 ? 0.001m : 0.01m, Value = value };
        Add(label, field);
        return field;
    }

    private void Add(string label, Control field)
    {
        int row = fields.RowCount++;
        fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
        fields.Controls.Add(new Label { Text = label, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft }, 0, row);
        field.Dock = DockStyle.Fill;
        field.AccessibleName = label;
        fields.Controls.Add(field, 1, row);
    }

    private async Task SubmitAsync()
    {
        if (saving) return;
        saving = true;
        fields.Enabled = save.Enabled = cancel.Enabled = false;
        try
        {
            await submit();
            saving = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            feedback.Text = error.Message;
        }
        finally
        {
            saving = false;
            if (!IsDisposed) fields.Enabled = save.Enabled = cancel.Enabled = true;
        }
    }
}
