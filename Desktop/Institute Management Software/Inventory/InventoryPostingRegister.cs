using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public abstract class InventoryPostingRegister : RadForm
{
    private readonly bool purchase;
    private readonly bool canPost;
    private readonly bool outstandingOnly;
    private readonly bool postedOnly;
    private readonly RadButton payment = new() { Text = "Record payment", Width = 140 };
    private readonly RadButton add = new() { Width = 130 };
    private readonly RadButton refresh = new() { Text = "Refresh" };
    private readonly RadButton view = new() { Text = "View lines" };
    private readonly RadTextBox search = new() { NullText = "Search number or party", Width = 220, AccessibleName = "Search records" };
    private readonly RadGridView grid = NewGrid();
    private readonly Label status = new() { Dock = DockStyle.Bottom, Height = 28 };
    private DataTable records = new();
    private bool busy;

    protected InventoryPostingRegister(bool purchase, string? title = null, bool outstandingOnly = false)
    {
        this.purchase = purchase;
        canPost = title == null;
        this.outstandingOnly = outstandingOnly;
        postedOnly = title != null;
        Text = title ?? (purchase ? "Inventory Purchases" : "Inventory Sales");
        if (!purchase) payment.Text = "Record collection";
        add.Text = purchase ? "New purchase" : "New invoice";
        ClientSize = new Size(1050, 540);
        MinimumSize = new Size(650, 380);
        var top = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top, Padding = new Padding(8) };
        top.Controls.AddRange([search, refresh, view, payment]);
        if (canPost) top.Controls.Add(add);
        Controls.Add(grid);
        Controls.Add(status);
        Controls.Add(top);
        Shown += async (_, _) => await LoadAsync();
        refresh.Click += async (_, _) => await LoadAsync();
        add.Click += async (_, _) => await AddAsync();
        view.Click += async (_, _) => await ViewAsync();
        payment.Click += async (_, _) => await PayAsync();
        search.TextChanged += (_, _) => Render();
        grid.CurrentRowChanged += (_, _) => UpdateActions();
        add.Enabled = refresh.Enabled = view.Enabled = payment.Enabled = false;
    }

    internal static RadGridView NewGrid() => new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, AllowDeleteRow = false, ShowGroupPanel = false,
        AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
    };

    private async Task LoadAsync(string? feedback = null)
    {
        SetBusy(true);
        try
        {
            records = await InventoryPostingData.ListAsync(purchase);
            if (IsDisposed) return;
            Render();
            status.Text = feedback ?? $"{records.Rows.Count} records";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private void SetBusy(bool value)
    {
        busy = value;
        add.Enabled = refresh.Enabled = !busy;
        UpdateActions();
    }

    private void UpdateActions()
    {
        var row = grid.CurrentRow?.DataBoundItem as DataRowView;
        view.Enabled = !busy && row != null;
        payment.Enabled = view.Enabled && Convert.ToString(row!["State"]) == "posted" && Convert.ToDecimal(row["Outstanding"]) > 0;
    }

    private void Render()
    {
        var rows = records.Clone();
        foreach (DataRow row in records.Rows)
            if ((!postedOnly || Convert.ToString(row["State"]) == "posted") &&
                (!outstandingOnly || Convert.ToDecimal(row["Outstanding"]) > 0) &&
                $"{row["Number"]} {row["Party"]}".IndexOf(search.Text, StringComparison.OrdinalIgnoreCase) >= 0)
                rows.ImportRow(row);
        grid.DataSource = rows;
    }

    private async Task AddAsync()
    {
        SetBusy(true);
        try
        {
            var catalog = await InventoryCatalogData.LoadAsync();
            if (IsDisposed) return;
            if (catalog.Items.Length == 0)
            {
                status.Text = "Add an inventory item before posting.";
                return;
            }
            using var editor = new InventoryPostingEditor(purchase, catalog.Items);
            if (editor.ShowDialog(this) == DialogResult.OK)
                await LoadAsync($"Posted {editor.Posted!.Number}. Total {editor.Posted.Total:N2}, paid {editor.Posted.Paid:N2}.");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) SetBusy(false); }
    }

    private async Task PayAsync()
    {
        if (grid.CurrentRow?.DataBoundItem is not DataRowView row) return;
        using var dialog = new InventoryPaymentEditor(purchase, Convert.ToInt32(row["Id"]), Convert.ToDecimal(row["Outstanding"]));
        if (dialog.ShowDialog(this) == DialogResult.OK)
            await LoadAsync(purchase ? "Payment recorded." : "Collection recorded.");
    }

    private async Task ViewAsync()
    {
        if (grid.CurrentRow?.DataBoundItem is not DataRowView row) return;
        SetBusy(true);
        try
        {
            var lines = await InventoryPostingData.LinesAsync(purchase, Convert.ToInt32(row["Id"]));
            if (IsDisposed) return;
            using var dialog = new RadForm { Text = Convert.ToString(row["Number"]), ClientSize = new Size(800, 350),
                StartPosition = FormStartPosition.CenterParent };
            var details = NewGrid();
            details.DataSource = lines;
            var close = new RadButton { Text = "Close", Dock = DockStyle.Bottom, DialogResult = DialogResult.Cancel };
            dialog.Controls.Add(details);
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
}

internal sealed class InventoryPostingEditor : RadForm
{
    private readonly bool purchase;
    private readonly string request = "desktop:" + Guid.NewGuid().ToString("N");
    private readonly List<InventoryPostingData.Line> lines = [];
    private readonly InventoryCatalogData.Item[] items;
    private readonly DateTimePicker date = new() { Format = DateTimePickerFormat.Short };
    private readonly TextBox party = new() { MaxLength = 180 };
    private readonly TextBox phone = new() { MaxLength = 40 };
    private readonly TextBox gstin = new() { MaxLength = 40 };
    private readonly TextBox invoice = new() { MaxLength = 100 };
    private readonly TextBox notes = new() { MaxLength = 1000 };
    private readonly ComboBox mode = Choice("Cash", "UPI", "Bank Transfer", "Cheque", "Card");
    private readonly ComboBox paymentStatus = Choice("Paid", "Pending", "Part Paid");
    private readonly NumericUpDown paid = Number(2, 999999999999.99m);
    private readonly RadGridView grid = InventoryPostingRegister.NewGrid();
    private readonly RadButton addLine = new() { Text = "Add line" };
    private readonly RadButton editLine = new() { Text = "Edit line" };
    private readonly RadButton remove = new() { Text = "Remove line" };
    private readonly RadButton post = new() { Text = "Post" };
    private readonly RadButton cancel = new() { Text = "Cancel", DialogResult = DialogResult.Cancel };
    private readonly Label status = new() { Dock = DockStyle.Bottom, Height = 28 };
    private readonly Label totals = new() { Dock = DockStyle.Bottom, Height = 25 };
    private bool posting;
    internal InventoryPostingData.Result? Posted { get; private set; }

    internal InventoryPostingEditor(bool purchase, InventoryCatalogData.Item[] items)
    {
        this.purchase = purchase;
        this.items = items;
        grid.EnableSorting = false;
        if (purchase)
        {
            paymentStatus.SelectedItem = "Pending";
            mode.SelectedItem = "Bank Transfer";
        }
        Text = purchase ? "New inventory purchase" : "New sales invoice";
        ClientSize = new Size(940, 620);
        MinimumSize = new Size(720, 480);
        StartPosition = FormStartPosition.CenterParent;
        var header = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 4, Padding = new Padding(8) };
        for (int column = 0; column < 4; column++)
            header.ColumnStyles.Add(new ColumnStyle(column % 2 == 0 ? SizeType.Absolute : SizeType.Percent, column % 2 == 0 ? 120 : 50));
        (string, Control)[] fields = [("Date", date), (purchase ? "Supplier" : "Customer", party), ("Phone", phone),
            ("GSTIN", gstin), ("Payment mode", mode), ("Payment status", paymentStatus), ("Amount paid", paid), ("Notes", notes)];
        if (purchase) fields = [.. fields, ("Supplier invoice", invoice)];
        for (int i = 0; i < fields.Length; i++)
            AddField(header, fields[i].Item1, fields[i].Item2, i % 2 * 2, i / 2);

        var lineActions = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8, 3, 8, 3) };
        lineActions.Controls.AddRange([addLine, editLine, remove]);
        var bottom = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 43, FlowDirection = FlowDirection.RightToLeft };
        bottom.Controls.AddRange([cancel, post]);
        Controls.Add(grid);
        Controls.Add(totals);
        Controls.Add(status);
        Controls.Add(bottom);
        Controls.Add(lineActions);
        Controls.Add(header);
        CancelButton = cancel;
        paymentStatus.SelectedIndexChanged += (_, _) => paid.Enabled = paymentStatus.Text == "Part Paid";
        paid.Enabled = false;
        addLine.Click += (_, _) => EditLine(-1);
        editLine.Click += (_, _) => EditLine(grid.CurrentRow?.Index ?? -1);
        remove.Click += (_, _) =>
        {
            int index = grid.CurrentRow?.Index ?? -1;
            if (index < 0 || index >= lines.Count) return;
            lines.RemoveAt(index);
            Render();
        };
        post.Click += async (_, _) => await PostAsync(header);
        FormClosing += (_, e) => { if (posting) e.Cancel = true; };
        Render();
    }

    private void EditLine(int index)
    {
        if (index >= lines.Count) return;
        using var dialog = new InventoryPostingLineEditor(purchase, items, index < 0 ? null : lines[index]);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        var line = dialog.Line!;
        if (lines.Where((_, number) => index != number).Any(existing => existing.ItemId == line.ItemId))
        {
            status.Text = "Use one line per item.";
            return;
        }
        if (index < 0) lines.Add(line); else lines[index] = line;
        status.Text = "";
        Render();
    }

    private void Render()
    {
        grid.DataSource = lines.Select(line =>
        {
            var amount = InventoryPostingData.Calculate(line);
            return new { Item = items.First(item => item.Id == line.ItemId).Name, line.Quantity, line.Price, line.Tax, line.Discount, amount.Total };
        }).ToArray();
        editLine.Enabled = remove.Enabled = lines.Count > 0;
        totals.Text = $"Total {lines.Sum(line => InventoryPostingData.Calculate(line).Total):N2}";
    }

    private async Task PostAsync(Control header)
    {
        if (posting) return;
        var draft = new InventoryPostingData.Draft(date.Value, party.Text, phone.Text, gstin.Text, invoice.Text,
            mode.Text, paymentStatus.Text, paymentStatus.Text == "Part Paid" ? paid.Value : null, notes.Text, request, lines.ToArray());
        posting = true;
        header.Enabled = addLine.Enabled = editLine.Enabled = remove.Enabled = post.Enabled = cancel.Enabled = false;
        status.Text = "Posting…";
        try
        {
            Posted = await InventoryPostingData.PostAsync(purchase, draft);
            posting = false;
            DialogResult = DialogResult.OK;
            Close();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { status.Text = error.Message; }
        finally
        {
            posting = false;
            if (!IsDisposed)
            {
                header.Enabled = addLine.Enabled = post.Enabled = cancel.Enabled = true;
                editLine.Enabled = remove.Enabled = lines.Count > 0;
            }
        }
    }

    internal static ComboBox Choice(params string[] values)
    {
        var choice = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
        choice.Items.AddRange(values);
        choice.SelectedIndex = 0;
        return choice;
    }

    internal static NumericUpDown Number(int places, decimal max) => new()
    {
        DecimalPlaces = places, Maximum = max, Increment = places == 3 ? 0.001m : 0.01m
    };

    internal static void AddField(TableLayoutPanel table, string label, Control control, int column, int row)
    {
        if (row >= table.RowCount)
        {
            table.RowCount = row + 1;
            table.RowStyles.Add(new RowStyle(SizeType.Absolute, 33));
        }
        table.Controls.Add(new Label { Text = label, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft }, column, row);
        control.AccessibleName = label;
        control.Dock = DockStyle.Fill;
        table.Controls.Add(control, column + 1, row);
    }
}

internal sealed class InventoryPostingLineEditor : RadForm
{
    private readonly ComboBox item = new() { DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly NumericUpDown quantity = InventoryPostingEditor.Number(3, 99999999999.999m);
    private readonly NumericUpDown price = InventoryPostingEditor.Number(2, 999999999999.99m);
    private readonly NumericUpDown tax = InventoryPostingEditor.Number(2, 100m);
    private readonly NumericUpDown discount = InventoryPostingEditor.Number(2, 999999999999.99m);
    private readonly TextBox batch = new() { MaxLength = 100 };
    private readonly DateTimePicker expiry = new() { Format = DateTimePickerFormat.Short, ShowCheckBox = true, Checked = false };
    private readonly RadButton save = new() { Text = "Save line" };
    private readonly Label status = new() { Dock = DockStyle.Bottom, Height = 33 };
    internal InventoryPostingData.Line? Line { get; private set; }

    internal InventoryPostingLineEditor(bool purchase, InventoryCatalogData.Item[] items, InventoryPostingData.Line? line)
    {
        Text = "Inventory document line";
        ClientSize = new Size(600, 355);
        StartPosition = FormStartPosition.CenterParent;
        var fields = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(8) };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 150));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        (string, Control)[] controls = [("Item", item), ("Quantity", quantity), (purchase ? "Unit cost" : "Unit price", price),
            ("Tax %", tax), ("Discount", discount)];
        if (purchase) controls = [.. controls, ("Batch number", batch), ("Expiry date", expiry)];
        for (int i = 0; i < controls.Length; i++)
            InventoryPostingEditor.AddField(fields, controls[i].Item1, controls[i].Item2, 0, i);
        item.DisplayMember = "Name";
        item.Items.AddRange(items);
        item.SelectedIndexChanged += (_, _) =>
        {
            if (item.SelectedItem is InventoryCatalogData.Item selected)
                price.Value = purchase ? selected.Cost : selected.Price;
        };
        item.SelectedIndex = Math.Max(0, Array.FindIndex(items, row => row.Id == line?.ItemId));
        quantity.Value = line?.Quantity ?? 1;
        if (line != null)
        {
            price.Value = line.Price;
            tax.Value = line.Tax;
            discount.Value = line.Discount;
            batch.Text = line.Batch;
            if (line.Expiry is DateTime day) { expiry.Value = day; expiry.Checked = true; }
        }
        var cancel = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel };
        var footer = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 42, FlowDirection = FlowDirection.RightToLeft };
        footer.Controls.AddRange([cancel, save]);
        Controls.Add(fields);
        Controls.Add(status);
        Controls.Add(footer);
        CancelButton = cancel;
        save.Click += (_, _) =>
        {
            if (item.SelectedItem is not InventoryCatalogData.Item selected) return;
            var draft = new InventoryPostingData.Line(selected.Id, quantity.Value, price.Value, tax.Value, discount.Value,
                batch.Text, purchase && expiry.Checked ? expiry.Value.Date : null);
            try
            {
                InventoryPostingData.Calculate(draft);
                Line = draft;
                DialogResult = DialogResult.OK;
            }
            catch (InvalidOperationException error) { status.Text = error.Message; }
        };
    }
}


internal sealed class InventoryPaymentEditor : RadForm
{
    private readonly DateTimePicker date = new() { Format = DateTimePickerFormat.Short };
    private readonly NumericUpDown amount = InventoryPostingEditor.Number(2, 999999999999.99m);
    private readonly ComboBox mode = InventoryPostingEditor.Choice("Cash", "Bank", "UPI", "Cheque", "Card");
    private readonly RadButton save = new() { Text = "Save" };
    private readonly RadButton cancel = new() { Text = "Cancel", DialogResult = DialogResult.Cancel };
    private readonly Label feedback = new() { Dock = DockStyle.Bottom, Height = 31 };
    private readonly string request = "desktop:payment:" + Guid.NewGuid().ToString("N");
    private bool saving;

    internal InventoryPaymentEditor(bool purchase, int id, decimal outstanding)
    {
        Text = purchase ? "Record supplier payment" : "Record customer collection";
        StartPosition = FormStartPosition.CenterParent;
        ClientSize = new Size(540, 245);
        amount.Value = Math.Min(amount.Maximum, outstanding);
        var fields = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(12) };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 155));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        InventoryPostingEditor.AddField(fields, "Outstanding", new Label { Text = outstanding.ToString("N2") }, 0, 0);
        InventoryPostingEditor.AddField(fields, "Payment date", date, 0, 1);
        InventoryPostingEditor.AddField(fields, "Amount", amount, 0, 2);
        InventoryPostingEditor.AddField(fields, "Payment mode", mode, 0, 3);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 42, FlowDirection = FlowDirection.RightToLeft };
        actions.Controls.AddRange([cancel, save]);
        Controls.Add(fields);
        Controls.Add(feedback);
        Controls.Add(actions);
        CancelButton = cancel;
        FormClosing += (_, e) => { if (saving) e.Cancel = true; };
        save.Click += async (_, _) =>
        {
            if (saving) return;
            saving = true;
            fields.Enabled = save.Enabled = cancel.Enabled = false;
            try
            {
                await InventoryPostingData.PayAsync(purchase, id, date.Value, amount.Value, mode.Text, request);
                saving = false;
                DialogResult = DialogResult.OK;
                Close();
            }
            catch (Exception error) when (LocalQuery.IsConnectionError(error)) { feedback.Text = error.Message; }
            finally
            {
                saving = false;
                if (!IsDisposed) fields.Enabled = save.Enabled = cancel.Enabled = true;
            }
        };
    }
}
