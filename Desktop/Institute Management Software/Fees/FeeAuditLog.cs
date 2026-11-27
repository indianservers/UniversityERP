using System.Data;
using System.Globalization;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeAuditLogData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

public sealed partial class FeeAuditLog : RadForm
{
    private static readonly string[] Categories = ["payments", "edits", "refunds", "concessions", "master", "other"];
    private static readonly string[] CategoryNames =
        ["Payments processed", "Edits / modifications", "Refunds", "Concessions", "Master changes", "Other actions"];
    private static readonly Color[] CategoryColors =
        [Color.DodgerBlue, Color.MediumSlateBlue, Color.Orange, Color.HotPink, Color.BlueViolet, Color.SlateGray];
    private static readonly Dictionary<string, string> RuleLabels = new()
    {
        ["high_edit"] = "High-value transaction edits", ["cancellation"] = "Cancellation / deletion events",
        ["missing"] = "Incomplete actor, IP or record reference", ["repeat_edit"] = "Transactions edited more than once",
        ["outside_hours"] = "Activity outside your review hours"
    };
    private static readonly Dictionary<string, string> FieldAliases = new(StringComparer.OrdinalIgnoreCase)
    {
        ["amount_paid"] = "Amount_Paid", ["on_date"] = "On_Date", ["fee_type"] = "Type", ["details"] = "Details",
        ["time"] = "Time", ["paid_by"] = "PaidBy", ["academic_year"] = "AcademicYear", ["fee_receipt_no"] = "Fee_Reciept_No"
    };
    private static readonly CultureInfo Indian = CultureInfo.GetCultureInfo("en-IN");
    private Filters applied = new();
    private Snapshot? snapshot;
    private string category = "", reviewRule = "", sort = "created_at";
    private bool descending = true, busy, initializing = true, stale;
    private int limit = 50, offset;
    private decimal threshold = 5000;
    private int? businessStart, businessEnd;

    public FeeAuditLog() => InitializeComponent();

    private async void AuditLoaded(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        SetChoices(groupBy, ["Daily", "Weekly", "Monthly"], "Daily");
        SetChoices(pageSize, ["25", "50", "100", "200"], "50");
        SetChoices(risk, ["", "High", "Medium", "Informational"], "");
        SetDateRange(30);
        initializing = false;
        await CaptureAndLoadAsync();
    }

    private static void SetChoices(RadDropDownList list, IEnumerable<string> values, string selected, bool editable = false)
    {
        list.Items.Clear();
        foreach (string value in values.Distinct())
            list.Items.Add(new RadListDataItem(value.Length == 0 ? "All levels" : value) { Value = value });
        list.SelectedItem = list.Items.FirstOrDefault(item => Equals(item.Value, selected));
        if (editable) list.Text = selected;
    }

    private void SetDateRange(int days)
    {
        DateTime today = DateTime.Today;
        startDate.Value = today.AddDays(1 - days);
        endDate.Value = today;
        startDate.Checked = endDate.Checked = true;
    }

    private Filters ReadFilters() => new(
        startDate.Checked ? startDate.Value.Date : null, endDate.Checked ? endDate.Value.Date : null,
        action.Text.Trim(), entity.Text.Trim(), feeType.Text.Trim(), actor.Text.Trim(), course.Text.Trim(),
        academicYear.Text.Trim(), studentId.Text.Trim(), fullText.Text.Trim(), section.Text.Trim(), receipt.Text.Trim(),
        OptionalAmount(minimumAmount.Text, "Minimum amount"), OptionalAmount(maximumAmount.Text, "Maximum amount"), address.Text.Trim(),
        risk.SelectedItem?.Value as string ?? "", category, reviewRule, tabs.SelectedPage == exceptionsPage,
        threshold, businessStart, businessEnd);

    private static decimal? OptionalAmount(string text, string caption)
    {
        if (text.Trim().Length == 0) return null;
        if (decimal.TryParse(text, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
            CultureInfo.CurrentCulture, out decimal result)) return result;
        throw new InvalidOperationException($"Enter a valid {caption.ToLowerInvariant()}.");
    }

    private async Task CaptureAndLoadAsync()
    {
        if (busy) return;
        try
        {
            Filters filter = ReadFilters();
            FeeAuditLogData.Validate(filter);
            applied = filter;
            offset = 0;
            await ReloadAuditAsync();
        }
        catch (InvalidOperationException error)
        {
            stale = true;
            Status(error.Message, true);
            UpdateControls();
        }
    }

    private async Task ReloadAuditAsync()
    {
        await RunAsync(async () =>
        {
            var result = await LoadAsync(applied, limit, offset, groupBy.Text, sort, descending);
            if (offset > 0 && offset >= result.Total)
            {
                offset = 0;
                result = await LoadAsync(applied, limit, offset, groupBy.Text, sort, descending);
            }
            if (IsDisposed) return;
            snapshot = result;
            stale = false;
            DisplaySnapshot(result);
            Status(result.Unavailable ? "Audit storage is unavailable. Check database readiness." :
                result.Total == 0 ? "No matching events. Widen the date range or reset filters." : "");
        }, markStale: true);
    }

    private async void LoadClick(object? sender, EventArgs e) => await CaptureAndLoadAsync();

    private async void ResetClick(object? sender, EventArgs e)
    {
        foreach (var list in new[] { action, entity, feeType, actor, course, academicYear, section }) list.Text = "";
        foreach (var box in new[] { studentId, fullText, receipt, minimumAmount, maximumAmount, address }) box.Clear();
        risk.SelectedIndex = 0;
        category = reviewRule = "";
        SetDateRange(30);
        await CaptureAndLoadAsync();
    }

    private async void ViewChanged(object? sender, EventArgs e)
    {
        bool overview = tabs.SelectedPage == overviewPage;
        bool actors = tabs.SelectedPage == actorsPage;
        overviewPanel.Visible = overview;
        actorPanel.Visible = actors;
        layout.RowStyles[3].Height = overview ? 178 : actors ? 142 : 0;
        SizeAuditLayout();
        if (initializing || DesignMode || busy) return;
        reviewRule = "";
        applied = applied with { Exceptions = tabs.SelectedPage == exceptionsPage, Rule = "" };
        offset = 0;
        await ReloadAuditAsync();
    }

    private void ToggleAdvancedClick(object? sender, EventArgs e)
    {
        advancedFilters.Visible = !advancedFilters.Visible;
        filtersLayout.RowStyles[3].Height = advancedFilters.Visible ? 48 : 0;
        layout.RowStyles[4].Height = advancedFilters.Visible ? 160 : 112;
        advancedButton.Text = advancedFilters.Visible ? "Hide advanced filters" : "Advanced filters & search";
        SizeAuditLayout();
    }

    private void SizeAuditLayout()
    {
        int contextHeight = (int)layout.RowStyles[3].Height;
        int filtersHeight = (int)layout.RowStyles[4].Height;
        layout.MinimumSize = new Size(0, 426 + contextHeight + filtersHeight);
    }

    private async void GroupChanged(object? sender, EventArgs e)
    {
        if (!initializing && !busy) await ReloadAuditAsync();
    }

    private async void PageSizeChanged(object? sender, EventArgs e)
    {
        if (initializing || busy || !int.TryParse(pageSize.Text, out limit)) return;
        offset = 0;
        await ReloadAuditAsync();
    }

    private async void PrevClick(object? sender, EventArgs e)
    {
        offset = Math.Max(0, offset - limit);
        await ReloadAuditAsync();
    }

    private async void NextClick(object? sender, EventArgs e)
    {
        offset += limit;
        await ReloadAuditAsync();
    }

    private async void DateQuickClick(object? sender, EventArgs e)
    {
        category = reviewRule = "";
        risk.SelectedIndex = sender == quickHigh ? 1 : 0;
        if (sender != quickHigh) SetDateRange(sender == quickWeek ? 7 : 1);
        await CaptureAndLoadAsync();
    }

    private async void CategoryClick(object? sender, EventArgs e)
    {
        if (sender is RadButton button && button.Tag is string key) await FilterCategoryAsync(key);
    }

    private async Task FilterCategoryAsync(string key, DateTime? period = null)
    {
        category = category == key && !period.HasValue ? "" : key;
        reviewRule = "";
        if (period.HasValue)
        {
            DateTime start = period.Value.Date;
            DateTime end = groupBy.Text == "Weekly" ? start.AddDays(6) :
                groupBy.Text == "Monthly" ? start.AddMonths(1).AddDays(-1) : start;
            if (applied.From.HasValue && applied.From > start) start = applied.From.Value.Date;
            if (applied.Through.HasValue && applied.Through < end) end = applied.Through.Value.Date;
            startDate.Value = start;
            endDate.Value = end;
            startDate.Checked = endDate.Checked = true;
            applied = applied with { From = start, Through = end };
        }
        applied = applied with { Category = category, Rule = "" };
        offset = 0;
        await ReloadAuditAsync();
    }

    private async void InsightClick(object? sender, GridViewCellEventArgs e)
    {
        if (busy || e.Row?.DataBoundItem is not DataRowView row) return;
        string rule = LocalQuery.Text(row.Row, "rule");
        reviewRule = reviewRule == rule ? "" : rule;
        applied = applied with { Rule = reviewRule };
        offset = 0;
        await ReloadAuditAsync();
    }

    private async void ActorClick(object? sender, GridViewCellEventArgs e)
    {
        if (busy || e.Row?.DataBoundItem is not DataRowView row) return;
        string value = LocalQuery.Text(row.Row, "actor_username");
        if (value.Length == 0) return;
        actor.Text = value;
        await CaptureAndLoadAsync();
    }

    private async void AuditGridClick(object? sender, GridViewCellEventArgs e)
    {
        if (busy || e.Column == null) return;
        if (e.RowIndex < 0 && Columns.Contains(e.Column.Name))
        {
            descending = !(sort == e.Column.Name && descending);
            sort = e.Column.Name;
            offset = 0;
            await ReloadAuditAsync();
        }
    }

    private async void AuditGridDetails(object? sender, GridViewCellEventArgs e)
    {
        if (busy || e.Row?.DataBoundItem is not DataRowView row) return;
        await OpenDetailsAsync(Convert.ToInt32(row["id"], CultureInfo.InvariantCulture));
    }

    private void InspectClick(object? sender, EventArgs e)
    {
        if (auditGrid.CurrentRow?.DataBoundItem is DataRowView row)
            _ = OpenDetailsAsync(Convert.ToInt32(row["id"], CultureInfo.InvariantCulture));
    }

    private void OpenMasteringClick(object? sender, EventArgs e) => OpenPage(typeof(FeeMastering));
    private void OpenPaymentClick(object? sender, EventArgs e) => OpenPage(typeof(FeePayment));

    private void OpenPage(Type type)
    {
        if (MdiParent is MainWindow window) window.OpenPage(type);
    }

    private void DisplaySnapshot(Snapshot result)
    {
        auditGrid.DataSource = result.Rows;
        actorGrid.DataSource = result.Actors;
        if (result.Insights.Columns.Contains("caption"))
            result.Insights.Columns.Remove("caption");
        result.Insights.Columns.Add("caption", typeof(string));
        foreach (DataRow row in result.Insights.Rows)
            row["caption"] = RuleLabels[LocalQuery.Text(row, "rule")];
        insightGrid.DataSource = result.Insights;
        foreach (var (key, list) in new[]
        {
            ("action", action), ("entity_type", entity), ("fee_type", feeType), ("actor_username", actor),
            ("course", course), ("academic_year", academicYear), ("section", section)
        })
            SetChoices(list, result.Options.TryGetValue(key, out var values) ? values : [], list.Text, editable: true);

        var cards = new[] { totalCard, paymentCard, editCard, refundCard, concessionCard, masterCard };
        int previousTotal = result.Previous.Rows.Cast<DataRow>().Sum(row => Count(row, "count"));
        cards[0].Text = $"Total actions\n{result.Total:N0}\n{Delta(result.Total, previousTotal, result.Comparison)}";
        for (int index = 0; index < cards.Length - 1; index++)
        {
            string key = Categories[index];
            DataRow? current = CategoryRow(result.Categories, key);
            int count = Count(current, "count");
            int previous = Count(CategoryRow(result.Previous, key), "count");
            string caption = $"{CategoryNames[index]}\n{count:N0}\n{Delta(count, previous, result.Comparison)}";
            if (key is "payments" or "refunds" or "concessions")
            {
                decimal amount = current == null ? 0 : LocalQuery.Amount(current, "amount");
                int missing = Count(current, "missing_amount");
                caption += $"\n{Money(amount)} {(key == "concessions" ? "added" : "logged")}";
                if (missing != 0) caption += $" · {missing:N0} missing";
            }
            cards[index + 1].Text = caption;
        }

        auditCount.Text = $"Audit Trail ({result.Total:N0} records)";
        filterState.Text = string.Join(" · ", new[] { CategoryLabel(category), reviewRule.Length == 0 ? "" : RuleLabels[reviewRule],
            applied.Exceptions ? "Changes & exceptions" : "", $"Sort: {sort} {(descending ? "↓" : "↑")}" }.Where(text => text.Length > 0));
        paging.Text = result.Rows.Rows.Count == 0 ? "0 matching events" : $"{offset + 1:N0}–{offset + result.Rows.Rows.Count:N0} of {result.Total:N0}";
        DrawCharts(result);
    }

    private static string CategoryLabel(string key)
    {
        int index = Array.IndexOf(Categories, key);
        return index < 0 ? "" : CategoryNames[index];
    }

    private static int Count(DataRow? row, string field) => row == null || row.IsNull(field) ? 0 : Convert.ToInt32(row[field]);

    private static string Money(decimal amount) => amount.ToString("C", Indian);

    private static DataRow? CategoryRow(DataTable table, string key) =>
        table.Rows.Cast<DataRow>().FirstOrDefault(row => LocalQuery.Text(row, "category") == key);

    private static string Delta(int current, int previous, bool available) =>
        !available ? "Choose bounded dates to compare" :
        previous == 0 ? current > 0 ? "No events in previous period" : "No change vs previous period" :
        ((current - previous) * 100m / previous).ToString("+0.0;-0.0;0.0", CultureInfo.InvariantCulture) + "% vs previous period";

    private void DrawCharts(Snapshot result)
    {
        trendChart.Series.Clear();
        donutChart.Series.Clear();
        var slices = new Series("Actions") { ChartType = SeriesChartType.Doughnut, IsValueShownAsLabel = true };
        var periods = result.Trend.Rows.Cast<DataRow>().Select(row => Convert.ToDateTime(row["period"], CultureInfo.InvariantCulture).Date)
            .Distinct().OrderBy(date => date).ToArray();
        var points = result.Trend.Rows.Cast<DataRow>().ToDictionary(row =>
            (Convert.ToDateTime(row["period"], CultureInfo.InvariantCulture).Date, LocalQuery.Text(row, "category")),
            row => Count(row, "count"));
        for (int index = 0; index < Categories.Length; index++)
        {
            string key = Categories[index];
            var line = new Series(key)
            {
                ChartType = SeriesChartType.Line, LegendText = CategoryNames[index], Color = CategoryColors[index],
                BorderWidth = 2, MarkerStyle = MarkerStyle.Circle, MarkerSize = 5,
                XValueType = ChartValueType.Date, IsVisibleInLegend = false
            };
            foreach (DateTime period in periods)
            {
                int point = line.Points.AddXY(period, points.TryGetValue((period, key), out int count) ? count : 0);
                line.Points[point].Tag = period;
                line.Points[point].ToolTip = $"{period:dd MMM yyyy} · {CategoryNames[index]} · {line.Points[point].YValues[0]:N0}";
            }
            trendChart.Series.Add(line);

            int size = Count(CategoryRow(result.Categories, key), "count");
            if (size == 0) continue;
            int slice = slices.Points.AddY(size);
            var item = slices.Points[slice];
            item.Tag = key;
            item.Color = CategoryColors[index];
            item.ToolTip = $"{CategoryNames[index]} · {size:N0}";
            item.Label = size.ToString("N0");
            item.LegendText = CategoryNames[index];
        }
        donutChart.Series.Add(slices);
    }

    private async void TrendClick(object? sender, MouseEventArgs e)
    {
        if (busy) return;
        var hit = trendChart.HitTest(e.X, e.Y);
        if (hit.ChartElementType == ChartElementType.DataPoint && hit.Series != null &&
            hit.PointIndex >= 0 && hit.Series.Points[hit.PointIndex].Tag is DateTime date)
            await FilterCategoryAsync(hit.Series.Name, date);
    }

    private async void DonutClick(object? sender, MouseEventArgs e)
    {
        if (busy) return;
        var hit = donutChart.HitTest(e.X, e.Y);
        if (hit.ChartElementType == ChartElementType.DataPoint && hit.Series != null &&
            hit.PointIndex >= 0 && hit.Series.Points[hit.PointIndex].Tag is string key)
            await FilterCategoryAsync(key);
    }

    private void ColumnsClick(object? sender, EventArgs e)
    {
        var columns = auditGrid.Columns.Where(column => column.Name != "Inspect").ToArray();
        using var dialog = new RadForm
        {
            Text = "Columns", ClientSize = new Size(290, 340), StartPosition = FormStartPosition.CenterParent,
            ShowInTaskbar = false, MaximizeBox = false, MinimizeBox = false
        };
        var checklist = new CheckedListBox { Dock = DockStyle.Fill, CheckOnClick = true };
        foreach (var column in columns) checklist.Items.Add(column.HeaderText, column.IsVisible);
        var close = new RadButton { Text = "Apply", DialogResult = DialogResult.OK, Dock = DockStyle.Bottom };
        dialog.AcceptButton = close;
        dialog.Controls.Add(checklist);
        dialog.Controls.Add(close);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        if (checklist.CheckedItems.Count == 0)
        {
            Status("Keep at least one audit column visible.", true);
            return;
        }
        for (int index = 0; index < columns.Length; index++) columns[index].IsVisible = checklist.GetItemChecked(index);
    }

    private async void SettingsClick(object? sender, EventArgs e)
    {
        using var dialog = new RadForm
        {
            Text = "Investigation settings", ClientSize = new Size(540, 250), StartPosition = FormStartPosition.CenterParent,
            ShowInTaskbar = false, MaximizeBox = false, MinimizeBox = false
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12), ColumnCount = 2, RowCount = 6 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 63));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 37));
        foreach (float height in new[] { 32f, 31f, 31f, 31f, 60f, 36f }) layout.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        var heading = new Label { Text = "Review thresholds apply to this investigation only.", Dock = DockStyle.Fill };
        layout.Controls.Add(heading, 0, 0);
        layout.SetColumnSpan(heading, 2);
        var amount = AddInput(1, "High-value edit threshold (₹)", threshold.ToString(CultureInfo.CurrentCulture));
        var from = AddInput(2, "Business day starts (0–23, optional)", businessStart?.ToString() ?? "");
        var to = AddInput(3, "Business day ends (1–24, optional)", businessEnd?.ToString() ?? "");
        var help = new Label
        {
            Text = "Hours use stored database timestamps. Leave both blank to disable time-based review. Repeated edits compare history by entity, student and academic year.",
            Dock = DockStyle.Fill
        };
        layout.Controls.Add(help, 0, 4);
        layout.SetColumnSpan(help, 2);
        var ok = new RadButton { Text = "Apply & reload", AutoSize = true };
        ok.Click += (_, _) =>
        {
            try
            {
                var pending = applied with
                {
                    Threshold = OptionalAmount(amount.Text, "High-value edit threshold") ?? throw new InvalidOperationException("Enter a nonnegative threshold."),
                    BusinessStart = OptionalHour(from.Text), BusinessEnd = OptionalHour(to.Text)
                };
                FeeAuditLogData.Validate(pending);
                threshold = pending.Threshold;
                businessStart = pending.BusinessStart;
                businessEnd = pending.BusinessEnd;
                applied = pending;
                dialog.DialogResult = DialogResult.OK;
            }
            catch (InvalidOperationException error) { help.ForeColor = Color.Firebrick; help.Text = error.Message; }
        };
        dialog.AcceptButton = ok;
        layout.Controls.Add(ok, 1, 5);
        dialog.Controls.Add(layout);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        offset = 0;
        await ReloadAuditAsync();

        RadTextBox AddInput(int row, string label, string value)
        {
            var input = new RadTextBox { Text = value, Dock = DockStyle.Top, AccessibleName = label };
            layout.Controls.Add(new RadLabel { Text = label }, 0, row);
            layout.Controls.Add(input, 1, row);
            return input;
        }
    }

    private static int? OptionalHour(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (int.TryParse(value, out int hour)) return hour;
        throw new InvalidOperationException("Use whole-number business hours.");
    }

    private async Task OpenDetailsAsync(int id)
    {
        while (!busy && !IsDisposed)
        {
            Detail? result = null;
            await RunAsync(async () => { result = await DetailAsync(id); });
            if (result == null || IsDisposed) return;
            var relatedId = ShowDetailDialog(result);
            if (!relatedId.HasValue) return;
            id = relatedId.Value;
        }
    }

    private int? ShowDetailDialog(Detail detail)
    {
        using var dialog = new RadForm
        {
            Text = "Audit Details", ClientSize = new Size(850, 560), StartPosition = FormStartPosition.CenterParent,
            ShowInTaskbar = false, MinimizeBox = false
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, Padding = new Padding(10) };
        foreach (var style in new[] { new RowStyle(SizeType.Absolute, 30), new RowStyle(SizeType.Percent, 100), new RowStyle(SizeType.Absolute, 35) })
            layout.RowStyles.Add(style);
        var title = new RadLabel { Text = $"{Value(detail.Event, "action")} · Event {Value(detail.Event, "id")}", Dock = DockStyle.Fill };
        var detailTabs = new RadPageView { Dock = DockStyle.Fill };
        var fieldsPage = new RadPageViewPage { Text = "Transaction & actor" };
        var fields = new DataTable();
        fields.Columns.Add("Field", typeof(string));
        fields.Columns.Add("Value", typeof(string));
        string payloadText = LocalQuery.Text(detail.Event, "payload_json");
        var payload = ParsePayload(payloadText);
        var before = PayloadPart(payload, "before");
        string loggedName = payload.TryGetValue("student_name", out var name) ? Display(name) :
            before.TryGetValue("ST_Name", out var beforeName) ? Display(beforeName) : "Not logged";
        foreach (var (key, caption) in new[] { ("id", "Event ID"), ("created_at", "Exact timestamp"), ("action", "Action"),
            ("entity_type", "Entity"), ("entity_id", "Record reference"), ("stud_id", "Student ID"), ("course", "Class"),
            ("section", "Section"), ("academic_year", "Academic year"), ("fee_type", "Fee type"), ("amount", "Logged amount"),
            ("receipt_no", "Receipt"), ("remarks", "Remarks"), ("actor_username", "Actor"), ("actor_role", "Role"), ("actor_ip", "IP address") })
            fields.Rows.Add(caption, key == "amount" && !detail.Event.IsNull(key) ? Money(LocalQuery.Amount(detail.Event, key)) : Value(detail.Event, key));
        fields.Rows.Add("Student name", loggedName);
        fields.Rows.Add("Device / session", "Historical records do not reliably log device or session.");
        var fieldGrid = ReadOnlyGrid(fields, ("Field", "Field"), ("Value", "Value as logged"));
        fieldsPage.Controls.Add(fieldGrid);
        detailTabs.Pages.Add(fieldsPage);

        var changesPage = new RadPageViewPage { Text = "Before & after" };
        var edits = new DataTable();
        foreach (string nameKey in new[] { "Field", "Before", "After" }) edits.Columns.Add(nameKey, typeof(string));
        foreach (var change in PayloadPart(payload, "after"))
        {
            bool available = before.TryGetValue(change.Key, out var prior) ||
                FieldAliases.TryGetValue(change.Key, out var alias) && before.TryGetValue(alias, out prior);
            edits.Rows.Add(change.Key, available ? Display(prior) : "Not logged", Display(change.Value));
        }
        var editGrid = ReadOnlyGrid(edits, ("Field", "Field"), ("Before", "Logged before"), ("After", "Update payload"));
        changesPage.Controls.Add(editGrid);
        var changeNote = new RadLabel
        {
            Dock = DockStyle.Top, AutoSize = false, Height = 34,
            Text = edits.Rows.Count == 0 ? "Comparable before-and-after values were not logged for this event."
                : "Logged before values and update request fields. Null inputs may retain existing values."
        };
        changesPage.Controls.Add(changeNote);
        detailTabs.Pages.Add(changesPage);

        var rawPage = new RadPageViewPage { Text = "All logged fields & payload" };
        string raw = string.Join(Environment.NewLine, detail.Event.Table.Columns.Cast<DataColumn>()
            .Select(column => $"{column.ColumnName}: {Value(detail.Event, column.ColumnName)}"));
        rawPage.Controls.Add(new RadTextBoxControl { Text = raw, Dock = DockStyle.Fill, Multiline = true, IsReadOnly = true });
        detailTabs.Pages.Add(rawPage);

        var relatedPage = new RadPageViewPage { Text = "Related activity" };
        var related = ReadOnlyGrid(detail.Related, ("id", "Event ID"), ("created_at", "Timestamp"), ("action", "Action"),
            ("stud_id", "Student ID"), ("receipt_no", "Receipt"));
        relatedPage.Controls.Add(related);
        var relatedNote = new RadLabel
        {
            Text = detail.Related.Rows.Count == 0 ? "No reliably linked events were found."
                : detail.More ? "First 50 related events. Double-click to inspect; use the explorer for more."
                : "Double-click to inspect. Links use entity/student and academic year.",
            Dock = DockStyle.Top, AutoSize = false, Height = 30
        };
        relatedPage.Controls.Add(relatedNote);
        int? relatedId = null;
        related.CellDoubleClick += (_, e) =>
        {
            if (e.Row?.DataBoundItem is not DataRowView item) return;
            relatedId = Convert.ToInt32(item["id"], CultureInfo.InvariantCulture);
            dialog.DialogResult = DialogResult.OK;
        };
        detailTabs.Pages.Add(relatedPage);

        var close = new RadButton { Text = "Close", DialogResult = DialogResult.Cancel, AutoSize = true };
        var payment = new RadButton { Text = "Open Fee Payment", AutoSize = true };
        payment.Click += (_, _) => { dialog.Close(); OpenPage(typeof(FeePayment)); };
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.RightToLeft };
        actions.Controls.Add(close);
        actions.Controls.Add(payment);
        dialog.CancelButton = close;
        layout.Controls.Add(title, 0, 0);
        layout.Controls.Add(detailTabs, 0, 1);
        layout.Controls.Add(actions, 0, 2);
        dialog.Controls.Add(layout);
        dialog.ShowDialog(this);
        return relatedId;
    }

    private static RadGridView ReadOnlyGrid(DataTable rows, params (string Key, string Caption)[] columns)
    {
        var grid = new RadGridView
        {
            Dock = DockStyle.Fill, ReadOnly = true, AutoGenerateColumns = false, AllowAddNewRow = false,
            AllowDeleteRow = false, ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
        };
        foreach (var (key, caption) in columns)
            grid.Columns.Add(new GridViewTextBoxColumn { Name = key, FieldName = key, HeaderText = caption, WrapText = true });
        grid.DataSource = rows;
        return grid;
    }

    private static Dictionary<string, object> ParsePayload(string text)
    {
        try { return new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string, object> ?? new(); }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException) { return new(); }
    }

    private static Dictionary<string, object> PayloadPart(Dictionary<string, object> payload, string part) =>
        payload.TryGetValue(part, out var value) && value is Dictionary<string, object> fields ? fields : new();

    private static string Display(object? value) =>
        value == null ? "null" : value is string text ? text : new JavaScriptSerializer().Serialize(value);

    private static string Value(DataRow row, string field)
    {
        if (row.IsNull(field)) return "Not logged";
        return row[field] is DateTime timestamp ? timestamp.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)
            : Convert.ToString(row[field], CultureInfo.InvariantCulture) ?? "Not logged";
    }

    private async void ExportCsvClick(object? sender, EventArgs e) => await ExportFileAsync(false);
    private async void ExportExcelClick(object? sender, EventArgs e) => await ExportFileAsync(true);

    private async Task ExportFileAsync(bool excel)
    {
        using var file = new SaveFileDialog
        {
            Filter = excel ? "Excel workbook|*.xlsx" : "CSV file|*.csv",
            FileName = excel ? "fee-audit.xlsx" : "fee-audit.csv", AddExtension = true
        };
        if (file.ShowDialog(this) != DialogResult.OK) return;

        await RunAsync(async () =>
        {
            var data = await ExportAsync(applied);
            if (excel)
            {
                var columns = data.Columns.Cast<DataColumn>().Select(column => (column.ColumnName, column.ColumnName)).ToArray();
                var rows = data.Rows.Cast<DataRow>().Select(row => columns.ToDictionary(pair => pair.Item1,
                    pair => (object)ToFileText(row[pair.Item1]))).ToArray();
                FeeReportExport.Excel(file.FileName, columns, rows);
            }
            else
            {
                using var writer = new StreamWriter(file.FileName, false, new UTF8Encoding(true));
                writer.WriteLine(string.Join(",", data.Columns.Cast<DataColumn>().Select(column => CsvValue(column.ColumnName))));
                foreach (DataRow row in data.Rows) writer.WriteLine(string.Join(",", row.ItemArray.Select(value => CsvValue(ToFileText(value)))));
            }
            Status($"Exported {data.Rows.Count:N0} audit events.");
        });
    }

    private static string ToFileText(object? value) => value is DateTime date
        ? date.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)
        : value is DBNull ? "" : (Convert.ToString(value, CultureInfo.InvariantCulture) ?? "");

    internal static string CsvValue(string text) => FeeReportExport.CsvCell(text);

    private void PrintClick(object? sender, EventArgs e)
    {
        if (snapshot == null || stale) return;
        try
        {
            var text = new StringBuilder().AppendLine("Fee Audit Log").AppendLine(paging.Text)
                .AppendLine("Logged amounts and database-session timestamps.").AppendLine();
            var columns = auditGrid.Columns.Where(column => column.IsVisible && column.Name != "Inspect").ToArray();
            foreach (DataRow row in snapshot.Rows.Rows)
            {
                foreach (var column in columns) text.AppendLine($"{column.HeaderText}: {Value(row, column.FieldName)}");
                text.AppendLine();
            }
            FeeUi.PrintText(this, "Fee Audit Log", text.ToString());
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) ||
            error is System.Drawing.Printing.InvalidPrinterException)
        { Status(error.Message, true); }
    }

    private async Task RunAsync(Func<Task> action, bool markStale = false)
    {
        if (busy) return;
        busy = true;
        Status("Loading…");
        UpdateControls();
        try
        {
            await action();
            if (!IsDisposed && feedback.Text == "Loading…") Status("");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed)
            {
                if (markStale) stale = true;
                Status((markStale && snapshot != null ? "Refresh failed. Previous results are stale. " : "") + error.Message, true);
            }
        }
        finally
        {
            busy = false;
            if (!IsDisposed) UpdateControls();
        }
    }

    private void UpdateControls()
    {
        tabs.Enabled = filtersLayout.Enabled = overviewPanel.Enabled = actorPanel.Enabled = auditGrid.Enabled = !busy;
        settings.Enabled = !busy;
        bool ready = !busy && snapshot is { Unavailable: false } && !stale;
        exportCsv.Enabled = exportExcel.Enabled = printPage.Enabled = ready;
        inspect.Enabled = ready && snapshot!.Rows.Rows.Count != 0;
        previousPage.Enabled = ready && offset > 0;
        nextPage.Enabled = ready && offset + limit < snapshot!.Total;
        pageSize.Enabled = !busy;
    }

    private void Status(string text, bool error = false)
    {
        feedback.Text = text;
        feedback.ForeColor = error ? Color.Firebrick : SystemColors.ControlText;
    }

    private void GridSelectionChanged(object? sender, EventArgs e) =>
        selectionCount.Text = auditGrid.SelectedRows.Count == 0 ? "" : $"{auditGrid.SelectedRows.Count:N0} selected on this page";
}
