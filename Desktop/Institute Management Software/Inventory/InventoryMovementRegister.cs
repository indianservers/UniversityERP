using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public abstract class InventoryMovementRegister : RadForm
{
    private const int PageSize = 6;
    private readonly string[] operations;
    private readonly RadTextBox search = new() { Width = 235, NullText = "Search records", AccessibleName = "Search records" };
    private readonly RadButton refresh = new() { Text = "Refresh" };
    private readonly RadLabel status = new() { Dock = DockStyle.Fill, Text = "Loading stock records…" };
    private readonly RadLabel pageLabel = new() { Text = "Page 1 of 1" };
    private readonly RadButton previous = new() { Text = "Previous", Enabled = false };
    private readonly RadButton next = new() { Text = "Next", Enabled = false };
    private readonly RadGridView grid = new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AutoGenerateColumns = false, AllowAddNewRow = false,
        AllowDeleteRow = false, ShowGroupPanel = false, EnableSorting = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
    };

    private InventoryMovementData.Register snapshot = new([], []);
    private readonly List<RadButton> actionButtons = [];
    private int page;
    private bool busy;

    protected InventoryMovementRegister(string title, params string[] operations)
    {
        this.operations = operations;
        Text = title;
        ClientSize = new Size(1040, 540);
        MinimumSize = new Size(650, 310);
        var header = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        header.Controls.AddRange([search, refresh]);
        foreach (string kind in operations)
        {
            string caption = kind switch
            {
                "issue" => "Issue stock", "return" => "Return", "count" => "New count", _ => "Record movement"
            };
            var action = new RadButton { Text = caption, Width = 150, Enabled = false };
            action.Click += async (_, _) => await EditAsync(kind);
            actionButtons.Add(action);
            header.Controls.Add(action);
        }

        foreach (var (name, label) in new[]
        {
            ("Date", "Date"), ("ItemName", "Item"), ("Kind", "Operation"), ("Quantity", "Quantity change"),
            ("Recipient", "Student / Staff / Department"), ("Reason", "Reason")
        })
            grid.Columns.Add(new GridViewTextBoxColumn(name) { FieldName = name, HeaderText = label });

        var controls = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        controls.Controls.AddRange([previous, pageLabel, next]);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4, Padding = new Padding(12) };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(header, 0, 0);
        layout.Controls.Add(grid, 0, 1);
        layout.Controls.Add(controls, 0, 2);
        layout.Controls.Add(status, 0, 3);
        Controls.Add(layout);
        Shown += async (_, _) => await RefreshAsync();
        refresh.Click += async (_, _) => await RefreshAsync();
        search.TextChanged += (_, _) => { page = 0; Render(); };
        previous.Click += (_, _) => { page--; Render(); };
        next.Click += (_, _) => { page++; Render(); };
    }

    private async Task RefreshAsync()
    {
        if (busy) return;
        busy = true;
        refresh.Enabled = false;
        foreach (var button in actionButtons) button.Enabled = false;
        status.Text = "Loading stock records…";
        try
        {
            snapshot = await InventoryMovementData.LoadAsync();
            if (!IsDisposed) Render();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally
        {
            busy = false;
            if (!IsDisposed)
            {
                refresh.Enabled = true;
                for (int i = 0; i < actionButtons.Count; i++)
                    actionButtons[i].Enabled = snapshot.Items.Length > 0 &&
                        (operations[i] != "return" || snapshot.Movements.Any(row => row.Kind == "issue"));
            }
        }
    }

    private async Task EditAsync(string kind)
    {
        using var editor = new InventoryMovementEditor(kind, snapshot);
        if (editor.ShowDialog(this) == DialogResult.OK)
            await RefreshAsync();
    }

    private void Render()
    {
        string needle = search.Text;
        var rows = snapshot.Movements.Where(row =>
            (operations[0] == "adjustment" || operations.Contains(row.Kind)) &&
            $"{row.Id} {row.ItemId} {row.ItemName} {row.Date} {row.Kind} {row.Quantity} {row.Recipient} {row.Reason}"
                .IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0).ToArray();
        int pages = Math.Max(1, (rows.Length + PageSize - 1) / PageSize);
        page = Math.Max(0, Math.Min(page, pages - 1));
        var visible = rows.Skip(page * PageSize).Take(PageSize).ToArray();
        grid.DataSource = visible;
        previous.Enabled = page > 0;
        next.Enabled = page + 1 < pages;
        pageLabel.Text = $"Page {page + 1} of {pages}";
        status.Text = rows.Length == 0
            ? snapshot.Items.Length == 0 ? "No active inventory items or matching records." : "No matching records."
            : $"{page * PageSize + 1}–{page * PageSize + visible.Length} of {rows.Length} records";
    }
}

internal sealed class InventoryMovementEditor : RadForm
{
    private readonly string kind;
    private readonly InventoryMovementData.Movement[] issues;
    private readonly ComboBox item = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly ComboBox original = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly DateTimePicker date = new() { Format = DateTimePickerFormat.Short, Dock = DockStyle.Fill };
    private readonly NumericUpDown quantity = new() { DecimalPlaces = 3, Maximum = 99999999999.999m, Dock = DockStyle.Fill };
    private readonly NumericUpDown cost = new() { DecimalPlaces = 2, Maximum = 999999999999.99m, Dock = DockStyle.Fill };
    private readonly TextBox recipient = new() { MaxLength = 180, Dock = DockStyle.Fill };
    private readonly TextBox reason = new() { MaxLength = 500, Dock = DockStyle.Fill };
    private readonly Label feedback = new() { AutoSize = true, Dock = DockStyle.Fill, ForeColor = Color.Firebrick };
    private readonly RadButton save = new() { Text = "Save" };
    private readonly RadButton cancel = new() { Text = "Cancel", DialogResult = DialogResult.Cancel };
    private bool saving;

    internal InventoryMovementEditor(string kind, InventoryMovementData.Register snapshot, int? selectedItem = null)
    {
        this.kind = kind;
        issues = snapshot.Movements.Where(row => row.Kind == "issue").ToArray();
        Text = kind switch { "issue" => "Issue stock", "return" => "Return from issue", "count" => "Physical stock count", "opening" => "Opening stock",
            "damage" => "Record damage", "loss" => "Record loss", _ => "Adjust stock" };
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new Size(610, 380);
        MinimizeBox = MaximizeBox = false;
        var fields = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(12), AutoScroll = true };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 220));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        void Add(string caption, Control field)
        {
            int row = fields.RowCount++;
            fields.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
            fields.Controls.Add(new Label { Text = caption, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft }, 0, row);
            field.AccessibleName = caption;
            fields.Controls.Add(field, 1, row);
        }

        Add("Item", item);
        Add("Date", date);
        quantity.Increment = 0.001m;
        if (kind == "adjustment") quantity.Minimum = -quantity.Maximum;
        if (kind != "count") quantity.Value = 1;
        Add(kind == "count" ? "Counted total" : kind == "adjustment" ? "Quantity change (+ / −)" : "Quantity", quantity);
        if (kind is "opening" or "adjustment" or "count") Add("Unit cost for incoming stock", cost);
        Add("Student / Staff / Department", recipient);
        if (kind == "return") Add("Original issue", original);
        Add("Reason", reason);
        fields.Controls.Add(feedback, 0, fields.RowCount++);
        fields.SetColumnSpan(feedback, 2);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 42, FlowDirection = FlowDirection.RightToLeft, Padding = new Padding(9, 2, 9, 0) };
        actions.Controls.AddRange([cancel, save]);
        Controls.Add(fields);
        Controls.Add(actions);
        CancelButton = cancel;
        item.SelectedIndexChanged += (_, _) => BindIssues();
        item.Items.AddRange(snapshot.Items);
        item.SelectedIndex = Math.Max(0, Array.FindIndex(snapshot.Items, row => row.Id == selectedItem));
        save.Click += async (_, _) => await SaveAsync(fields);
        FormClosing += (_, e) => { if (saving) e.Cancel = true; };
    }

    private void BindIssues()
    {
        if (kind != "return") return;
        original.Items.Clear();
        if (item.SelectedItem is InventoryMovementData.Item selected)
            original.Items.AddRange(issues.Where(row => row.ItemId == selected.Id).ToArray());
        if (original.Items.Count > 0) original.SelectedIndex = 0;
    }

    private async Task SaveAsync(Control fields)
    {
        if (saving || item.SelectedItem is not InventoryMovementData.Item selected) return;
        var draft = new InventoryMovementData.Draft(selected.Id, date.Value, kind, quantity.Value,
            cost.Value, recipient.Text, reason.Text, (original.SelectedItem as InventoryMovementData.Movement)?.Id);
        saving = true;
        fields.Enabled = save.Enabled = cancel.Enabled = false;
        feedback.Text = "Saving…";
        try
        {
            await InventoryMovementData.SaveAsync(draft);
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

