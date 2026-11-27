extern alias TelerikCharts;

using BarSeries = TelerikCharts::Telerik.WinControls.UI.BarSeries;
using CategoricalDataPoint = TelerikCharts::Telerik.Charting.CategoricalDataPoint;
﻿using System.Data;
using System.Globalization;
using System.Text;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeIntelligenceData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

public sealed partial class FeeIntelligence : RadForm
{
    private static readonly CultureInfo Indian = CultureInfo.GetCultureInfo("en-IN");
    private readonly Dictionary<RadGridView, DataTable> reports = new();
    private Snapshot? snapshot;
    private Ledger? visible;
    private FeeIntelligencePreset? appliedFilters;
    private string appliedStructure = "Standard";
    private bool loading;
    private bool refreshingChoices;

    public FeeIntelligence()
    {
        InitializeComponent();
        Shown += FormShown;
        FormClosing += DashboardClosing;
        refresh.Click += RefreshClick;
        year.SelectedIndexChanged += YearChanged;
        courses.ItemCheckedChanged += CourseSelectionChanged;
        apply.Click += ApplyClick;
        reset.Click += ResetClick;
        search.KeyDown += SearchKeyDown;
        savePreset.Click += SavePresetClick;
        loadPreset.Click += LoadPresetClick;
        tabs.SelectedPageChanged += TabChanged;
        forecastDetails.Click += ForecastClick;
        recoveryBalances.Click += RecoveryBalancesClick;
        headContribution.MouseClick += HeadContributionClick;
        headSupporting.Click += HeadSupportingClick;
        auditView.SelectedIndexChanged += AuditViewChanged;
        auditPageSize.SelectedIndexChanged += AuditPageSizeChanged;
        auditGrid.SelectionChanged += AuditSelectionChanged;
        auditGrid.FilterChanged += AuditFilterChanged;
        auditGrid.KeyDown += AuditGridKeyDown;
        auditColumns.Click += AuditColumnsClick;
        resetAuditGrid.Click += ResetAuditGridClick;
        inspectTransaction.Click += InspectTransactionClick;
        foreach (var grid in new[] { recoveryGrid, headsGrid, auditGrid })
            grid.CellDoubleClick += GridDrill;
        foreach (var button in new[] { csv, xlsx, pdf, print, exportAuditSelection })
            button.Click += ExportClick;
        scheduled.Click += ScheduledClick;
        analysis.Click += AnalysisClick;
    }

    private async void FormShown(object? sender, EventArgs e)
    {
        if (DesignMode) return;
        DefaultFilters();
        SetChoices(auditView, AuditViewNames, AuditViewNames[0], false);
        SetChoices(auditPageSize, ["10", "25", "50", "100"], "25", false);
        await LoadAsync("", ReadRememberedFilters());
    }

    private async void RefreshClick(object? sender, EventArgs e) => await LoadAsync(Choice(year));

    private async void YearChanged(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e)
    {
        if (!refreshingChoices && snapshot != null) await LoadAsync(Choice(year));
    }

    private void ApplyClick(object? sender, EventArgs e) => ApplyFilters();

    private void ResetClick(object? sender, EventArgs e)
    {
        DefaultFilters();
        if (snapshot != null) UpdateAccountChoices(snapshot.Current);
        bindingAuditGrid = true;
        try { auditView.SelectedIndex = 0; }
        finally { bindingAuditGrid = false; }
        ApplyFilters();
    }

    private void SearchKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        ApplyFilters();
    }

    private void DefaultFilters()
    {
        SetChoices(structure, ["Standard", "All in one row"], "Standard", false);
        SetChoices(group, ["Course", "Section", "Seat type", "Category"], "Course", false);
        SetChoices(population, ["Active + orphan records", "All", "Inactive only"], "Active + orphan records", false);
        SetChoices(balance, ["Advance", "Settled", "Partial", "Unpaid"], "");
        foreach (var list in new[] { courses, section, head, seat, category, modes }) list.Items.Clear();
        from.Checked = false;
        through.Checked = false;
        search.Clear();
        exceptions.Checked = false;
    }

    private static void SetChoices(RadDropDownList control, IEnumerable<string> choices, string selected, bool all = true)
    {
        control.Items.Clear();
        if (all) control.Items.Add(new RadListDataItem("All") { Value = "" });
        foreach (string value in choices.Where(value => value.Length > 0).Distinct())
            control.Items.Add(new RadListDataItem(value) { Value = value });
        control.SelectedItem = control.Items.FirstOrDefault(item => Equals(item.Value, selected)) ?? control.Items.FirstOrDefault();
    }

    private static string Choice(RadDropDownList control) => control.SelectedItem?.Value?.ToString() ?? "";
    private static string[] Checks(RadCheckedDropDownList control) =>
        control.CheckedItems.Cast<RadCheckedListDataItem>().Select(item => item.Text).ToArray();

    private static void SetChecks(RadCheckedDropDownList control, IEnumerable<string> values, string[]? requested = null)
    {
        var selected = new HashSet<string>(requested ?? Checks(control));
        control.Items.Clear();
        foreach (string value in values.Where(value => value.Length > 0).Distinct().OrderBy(value => value))
        {
            var option = new RadCheckedListDataItem(value);
            control.Items.Add(option);
            option.Checked = selected.Contains(value);
        }
    }

    private void UpdateAccountChoices(Ledger ledger, FeeIntelligencePreset? preset = null)
    {
        SetChecks(courses, ledger.Accounts.Select(account => account.Course), preset?.Courses);
        UpdateCourseChoices(ledger, preset?.Sections, preset?.Heads);
        SetChecks(category, ledger.Accounts.Select(account => account.Category), preset?.Categories);
        SetChecks(seat, ledger.Accounts.Select(account => account.Seat), preset?.Seats);
        SetChecks(modes, ledger.Entries.Select(entry => entry.Mode), preset?.Modes);
    }

    private void CourseSelectionChanged(object? sender, EventArgs e)
    {
        if (snapshot != null && !loading && !refreshingChoices)
            UpdateCourseChoices(snapshot.Current, [], []);
    }

    private void UpdateCourseChoices(Ledger ledger, string[]? selectedSections, string[]? selectedHeads)
    {
        var selected = Checks(courses);
        var scoped = ledger.Accounts.Where(account => selected.Length == 0 || selected.Contains(account.Course)).ToArray();
        SetChecks(section, scoped.Select(account => account.Section), selectedSections);
        SetChecks(head, scoped.Select(account => account.Head), selectedHeads);
    }

    private async Task LoadAsync(string selected, FeeIntelligencePreset? preset = null)
    {
        if (loading) return;
        SaveAuditGrid();
        loading = true;
        bool loaded = false;
        refresh.Enabled = basic.Enabled = advanced.Enabled = false;
        UpdateActions();
        status.Text = "Reading the local fee ledger…";
        try
        {
            Snapshot result = await FeeIntelligenceData.LoadAsync(selected);
            if (IsDisposed) return;
            snapshot = result;
            refreshingChoices = true;
            SetChoices(year, result.Years, result.Year, false);
            UpdateAccountChoices(result.Current, preset);
            if (preset != null) RestorePresetFields(preset);
            loaded = true;
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is OverflowException)
        {
            if (IsDisposed) return;
            string reason = error is InvalidOperationException ? error.Message :
                "Unable to read a complete fee ledger snapshot.";
            if (snapshot == null)
            {
                ClearReports();
                status.Text = reason + " Use Refresh Data to retry.";
            }
            else
            {
                refreshingChoices = true;
                SetChoices(year, snapshot.Years, snapshot.Year, false);
                status.Text = reason + " The previous snapshot remains visible.";
            }
        }
        finally
        {
            loading = refreshingChoices = false;
            if (!IsDisposed) refresh.Enabled = basic.Enabled = advanced.Enabled = true;
        }
        if (IsDisposed) return;
        if (loaded) ApplyFilters();
        else UpdateActions();
    }

    private void ClearReports()
    {
        auditGridStructure = auditGridView = null;
        foreach (var grid in reports.Keys) grid.DataSource = null;
        reports.Clear();
        ClearTrends();
        recoveryChart.Series.Clear();
        recoveryChart.Title = "Course-wise recovery opportunity";
        ClearRealization();
        headContribution.Series.Clear();
        headChartStatus.Text = "";
        demand.Text = collected.Text = outstanding.Text = concessions.Text = credits.Text = students.Text = periodInfo.Text = "";
    }

    private void ApplyFilters()
    {
        if (loading || snapshot == null || IsDisposed || Disposing) return;
        DateTime? first = from.Checked ? from.Value.Date : null;
        DateTime? last = through.Checked ? through.Value.Date : null;
        if (first > last)
        {
            status.Text = "The receipt start date must be on or before the end date.";
            UpdateActions();
            return;
        }
        try
        {
            var scope = new Scope(Checks(courses), Checks(section), Checks(head), Checks(category), Checks(seat),
                Choice(balance), Choice(population), Checks(modes), first, last, search.Text.Trim(), exceptions.Checked);
            var filtered = Filter(snapshot.Current, scope);
            var totals = new Totals(filtered.Accounts);
            var prior = snapshot.Previous == null ? null : new Totals(Filter(snapshot.Previous, scope).Accounts);
            long periodCash = Sum(filtered.Entries.Select(entry => entry.Cash));
            var groups = BuildGroups(filtered.Accounts, GroupLabel, "Group");
            var headTable = BuildGroups(filtered.Accounts, account => account.Head, "Fee head");
            var monthly = BuildMonthly(filtered.Entries);
            CollectionTrends trends = Trends(snapshot.Current, filtered, ReportingDay);
            var recoveryTable = BuildRecovery(filtered.Accounts);
            string reportStructure = Choice(structure);
            var auditTable = AuditViewRows(filtered, Choice(auditView), reportStructure);
            Bind(executiveGrid, groups);
            Bind(headsGrid, headTable);
            BindHeadContribution(headTable);
            Bind(revenueGrid, monthly);
            Bind(recoveryGrid, recoveryTable);
            int owingStudents = filtered.Accounts.Where(account => account.Outstanding > 0)
                .Select(account => account.Id).Distinct().Count();
            recoveryHeading.Text = $"Prioritized student balances · {recoveryTable.Rows.Count:N0} of {owingStudents:N0} with open balances";
            recoveryGrid.Columns["Student ID"].IsVisible = false;
            BindRecoveryChart(filtered.Accounts);
            RebindAuditGrid(auditTable, Choice(auditView), reportStructure);
            appliedStructure = reportStructure;
            BindTrends(monthly, trends);
            BindRevenueBridge(totals);
            BindRealization(filtered.Accounts, totals);
            visible = filtered;
            appliedFilters = CaptureFilters(snapshot.Year);
            demand.Text = $"Net demand\n{Money(totals.Net)}";
            collected.Text = $"Net collected\n{Money(totals.Paid)}";
            outstanding.Text = $"Outstanding\n{Money(totals.Outstanding)}";
            concessions.Text = $"Concessions\n{Money(totals.Concession)}";
            credits.Text = $"Advance\n{Money(totals.Advance)}";
            students.Text = $"Students\n{totals.Students:N0}";
            string comparison = prior?.Net > 0 ? $"   Demand vs {snapshot.PreviousYear}: {(decimal)(totals.Net - prior.Net) / prior.Net:+0.0%;-0.0%;0.0%}" : "";
            periodInfo.Text = $"Scoped receipts (net): {Money(periodCash)}{comparison}";
            int flagged = filtered.Entries.Count(entry => entry.Review.Any());
            status.Text = filtered.Accounts.Length == 0 ? "No accounts match the selected filters." :
                $"{snapshot.Year}  •  {filtered.Accounts.Length:N0} accounts  •  {filtered.Entries.Length:N0} transactions  •  {flagged:N0} flagged transaction lines";
            RememberAppliedFilters();
        }
        catch (Exception error) when (error is InvalidOperationException or OverflowException)
        {
            visible = null;
            ClearReports();
            status.Text = error.Message;
        }
        UpdateActions();
    }

    private string GroupLabel(Account account) => Choice(group) switch
    {
        "Section" => $"{account.Course} · {(account.Section.Length > 0 ? account.Section : "Unassigned")}",
        "Seat type" => account.Seat,
        "Category" => account.Category,
        _ => account.Course
    };

    private sealed class Totals(Account[] accounts)
    {
        internal int Students => accounts.Select(a => a.Id).Distinct().Count();
        internal long Gross => Sum(accounts.Select(a => a.Gross));
        internal long Concession => Sum(accounts.Select(a => a.Concession));
        internal long Net => Sum(accounts.Select(a => a.Net));
        internal long Received => Sum(accounts.Select(a => a.Received));
        internal long Refunds => Sum(accounts.Select(a => a.Refunds));
        internal long Paid => Sum(accounts.Select(a => a.Paid));
        internal long Outstanding => Sum(accounts.Select(a => a.Outstanding));
        internal long Advance => Sum(accounts.Select(a => a.Advance));
        internal string Percentage => Net > 0 ? ((decimal)Paid / Net).ToString("P1", Indian) : "—";
    }

    private static decimal Rupees(long paise) => paise / 100m;
    private static string Money(long paise) => "₹" + Rupees(paise).ToString("N2", Indian);

    private static DataTable Table(params (string Caption, Type Type)[] columns)
    {
        var data = new DataTable();
        foreach (var column in columns) data.Columns.Add(column.Caption, column.Type);
        return data;
    }

    private static DataTable BuildGroups(Account[] accounts, Func<Account, string> label, string title)
    {
        var data = Table((title, typeof(string)), ("Students", typeof(int)), ("Gross demand", typeof(decimal)), ("Concessions", typeof(decimal)),
            ("Net demand", typeof(decimal)), ("Receipts", typeof(decimal)), ("Refunds", typeof(decimal)), ("Net collected", typeof(decimal)),
            ("Outstanding", typeof(decimal)), ("Advance", typeof(decimal)), ("Realization", typeof(string)));
        foreach (var row in accounts.GroupBy(label).Select(bucket => (bucket.Key, Total: new Totals(bucket.ToArray())))
            .OrderByDescending(row => row.Total.Net).ThenBy(row => row.Key))
        {
            var total = row.Total;
            data.Rows.Add(row.Key, total.Students, Rupees(total.Gross), Rupees(total.Concession), Rupees(total.Net),
                Rupees(total.Received), Rupees(total.Refunds), Rupees(total.Paid), Rupees(total.Outstanding), Rupees(total.Advance), total.Percentage);
        }
        return data;
    }

    private static DataTable BuildMonthly(Entry[] entries)
    {
        var data = Table(("Month", typeof(string)), ("Receipts", typeof(decimal)), ("Refunds", typeof(decimal)),
            ("Net receipts", typeof(decimal)), ("Transaction lines", typeof(int)));
        foreach (var month in entries.Where(entry => entry.Date.HasValue)
            .GroupBy(entry => entry.Date!.Value.ToString("yyyy-MM", CultureInfo.InvariantCulture)).OrderBy(bucket => bucket.Key))
        {
            data.Rows.Add(month.Key, Rupees(Sum(month.Where(e => !e.Refund).Select(e => e.Amount))),
                Rupees(Sum(month.Where(e => e.Refund).Select(e => e.Amount))), Rupees(Sum(month.Select(e => e.Cash))), month.Count());
        }
        return data;
    }

    private void BindRecoveryChart(Account[] accounts)
    {
        const string title = "Course-wise recovery opportunity";
        recoveryChart.Series.Clear();
        var courses = accounts.GroupBy(account => account.Course.Length == 0 ? "Not recorded" : account.Course)
            .Select(course => (course.Key, Total: new Totals(course.ToArray())))
            .OrderByDescending(course => course.Total.Outstanding)
            .ThenByDescending(course => course.Total.Net)
            .ThenBy(course => course.Key, StringComparer.Create(Indian, false))
            .Take(10)
            .ToArray();
        if (!courses.Any(course => course.Total.Outstanding != 0))
        {
            recoveryChart.Title = title + " · No chartable values";
            return;
        }

        recoveryChart.Title = title;
        var series = new BarSeries { LegendTitle = "Outstanding" };
        foreach (var course in courses)
            series.DataPoints.Add(new CategoricalDataPoint((double)Rupees(course.Total.Outstanding), course.Key));
        recoveryChart.Series.Add(series);
    }

    private void RecoveryBalancesClick(object? sender, EventArgs e)
    {
        if (visible == null || loading) return;
        ShowSupportingAccounts(visible.Accounts.Where(account => account.Outstanding > 0).ToArray(), "Supporting fee accounts");
    }

    private static DataTable BuildRecovery(Account[] accounts)
    {
        var data = Table(("Student", typeof(string)), ("Class", typeof(string)),
            ("Outstanding", typeof(decimal)), ("Review priority", typeof(string)), ("Student ID", typeof(string)));
        var students = accounts.GroupBy(account => account.Id)
            .Select(group => (Account: group.First(), Total: new Totals(group.ToArray()), HasFlags: group.Any(account => account.Flags.Count > 0)))
            .Where(student => student.Total.Outstanding > 0)
            .Select(student => (student.Account, student.Total.Outstanding,
                Priority: student.HasFlags || student.Total.Net > 0 && (decimal)student.Total.Paid / student.Total.Net < .25m))
            .OrderByDescending(student => student.Priority)
            .ThenByDescending(student => student.Outstanding)
            .ThenBy(student => student.Account.Id, StringComparer.Create(Indian, false));
        foreach (var student in students.Take(25))
            data.Rows.Add(student.Account.Name, student.Account.Course, Rupees(student.Outstanding),
                student.Priority ? "Low realization / exception" : "Balance review", student.Account.Id);
        return data;
    }

    private static DataTable BuildAudit(Entry[] entries)
    {
        var data = Table(("Reference ID", typeof(string)), ("Receipt", typeof(string)), ("Student ID", typeof(string)), ("Student", typeof(string)),
            ("Course", typeof(string)), ("Section", typeof(string)), ("Fee head", typeof(string)), ("Type", typeof(string)), ("Date", typeof(string)),
            ("Amount", typeof(decimal)), ("Mode", typeof(string)), ("Acknowledgement", typeof(string)), ("Payer", typeof(string)),
            ("Status", typeof(string)), ("Review flags", typeof(string)));
        foreach (var entry in entries.OrderByDescending(e => e.Date).ThenByDescending(e => e.Time).ThenBy(e => e.Id))
        {
            var a = entry.Account;
            data.Rows.Add(entry.Id, entry.Receipt, a.Id, a.Name, a.Course, a.Section, a.Head, entry.Kind,
                entry.Date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "", Rupees(entry.Amount), entry.Mode,
                entry.Reference, entry.Payer, a.Status, string.Join("; ", entry.Review));
        }
        return data;
    }

    private void Bind(RadGridView grid, DataTable data)
    {
        reports[grid] = data;
        grid.DataSource = data;
        foreach (GridViewDataColumn column in grid.Columns)
        {
            column.Width = Math.Max(105, Math.Min(220, column.HeaderText.Length * 8 + 22));
            if (column.DataType == typeof(decimal))
            {
                column.FormatString = "{0:N2}";
                column.TextAlignment = ContentAlignment.MiddleRight;
            }
        }
    }

    private void TabChanged(object? sender, EventArgs e) => UpdateActions();

    private void UpdateActions()
    {
        if (csv == null || inspectTransaction == null) return;
        bool ready = !loading && visible != null;
        analysis.Enabled = forecastDetails.Enabled = recoveryBalances.Enabled = ready;
        headSupporting.Enabled = ready && headsGrid.ChildRows.Count > 0;
        UpdateAuditSelectionActions(ready);
        auditView.Enabled = auditColumns.Enabled = resetAuditGrid.Enabled = auditPageSize.Enabled = ready;
        savePreset.Enabled = !loading && snapshot != null;
        loadPreset.Enabled = !loading;
        csv.Enabled = xlsx.Enabled = pdf.Enabled = print.Enabled = ready;
    }

    private void InspectTransactionClick(object? sender, EventArgs e) => InspectTransaction(SelectedAuditRows().FirstOrDefault());

    private void InspectTransaction(GridViewRowInfo? gridRow)
    {
        if (visible == null || snapshot == null || gridRow?.DataBoundItem is not DataRowView row) return;
        var item = row.Row.Table.Columns.Contains("Reference ID")
            ? visible.Entries.FirstOrDefault(entry => entry.Id == Convert.ToString(row["Reference ID"]))
            : null;
        var account = item?.Account;
        if (account == null && Choice(auditView) == FeeBalances)
        {
            string id = Convert.ToString(row["Student ID"]) ?? "";
            string? selectedHead = appliedStructure == "Standard" ? Convert.ToString(row["Fee head"]) : null;
            account = visible.Accounts.FirstOrDefault(candidate => candidate.Id == id &&
                (selectedHead == null || candidate.Head == selectedHead));
            if (account != null)
                item = visible.Entries.FirstOrDefault(entry => entry.Account.Key == account.Key);
        }
        if (account == null) return;
        using var inspector = new FeeIntelligenceInspector(account, item, snapshot);
        inspector.ShowDialog(this);
    }

    private void GridDrill(object? sender, GridViewCellEventArgs e)
    {
        if (sender == auditGrid)
        {
            InspectTransaction(e.Row);
            return;
        }
        if (visible == null || e.Row?.DataBoundItem is not DataRowView row) return;
        if (sender == recoveryGrid)
        {
            string id = Convert.ToString(row["Student ID"]) ?? "";
            ShowSupportingAccounts(visible.Accounts.Where(account => account.Id == id).ToArray(), $"Student balances · {row["Student"]}");
        }
        else if (sender == headsGrid)
            ShowHeadAccounts((string)row["Fee head"]);
    }

    private void ScheduledClick(object? sender, EventArgs e) => MessageBox.Show(this,
        "Scheduled delivery requires a configured scheduler and delivery provider. Manual exports are available from the toolbar.",
        "Scheduled Reports", MessageBoxButtons.OK, MessageBoxIcon.Information);

    private void AnalysisClick(object? sender, EventArgs e)
    {
        if (visible == null) return;
        if (visible.Accounts.Length == 0)
        {
            MessageBox.Show(this, "No matching accounts. Adjust the selected scope.", "Fee Intelligence Analysis");
            return;
        }
        var total = new Totals(visible.Accounts);
        var focus = visible.Accounts.GroupBy(a => a.Course).Select(bucket => (bucket.Key, Due: Sum(bucket.Select(a => a.Outstanding))))
            .OrderByDescending(bucket => bucket.Due).First();
        int flagged = visible.Entries.Count(entry => entry.Review.Any());
        MessageBox.Show(this, $"Session realization {total.Percentage} across {total.Students:N0} students. Refunds of {Money(total.Refunds)} are deducted.\n\n" +
            $"Largest open course balance: {focus.Key}, {Money(focus.Due)}.\n" +
            $"{flagged:N0} transaction lines triggered data-quality rules. Their amounts remain in totals.\n\n" +
            CollectionInsight() + "\n\nContractual due dates, repayment promises, collector assignments and bank settlement data are unavailable.",
            "Fee Intelligence Analysis", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        if (visible == null || snapshot == null || loading) return;
        bool selection = sender == exportAuditSelection;
        bool auditExport = tabs.SelectedPage == audit;
        bool transactions = auditExport && auditGridView != FeeBalances;
        (string Key, string Header)[] columns;
        DataRow[] rows;
        if (auditExport)
        {
            if (!reports.TryGetValue(auditGrid, out var data)) return;
            columns = auditGrid.Columns.Where(column => column.IsVisible && data.Columns.Contains(column.FieldName))
                .Select(column => (column.FieldName, column.HeaderText)).ToArray();
            var exportRows = selection ? SelectedAuditRows() :
                FilteredAuditRows().OrderBy(row => row, auditGrid.MasterTemplate.DataView.Comparer);
            rows = exportRows.Select(row => row.DataBoundItem).OfType<DataRowView>().Select(row => row.Row).ToArray();
        }
        else
        {
            var data = BuildAuditBalances(visible.Accounts, appliedStructure == "All in one row");
            columns = AccountExportColumns(data);
            rows = data.Rows.Cast<DataRow>().ToArray();
        }
        if (columns.Length == 0 || selection && rows.Length == 0) return;

        string title = (tabs.SelectedPage?.Text ?? "Fee Intelligence").Replace("&&", "&");
        string tab = tabs.SelectedPage == executive ? "executive" : tabs.SelectedPage == revenue ? "revenue" :
            tabs.SelectedPage == recovery ? "recovery" : tabs.SelectedPage == heads ? "heads" : "audit";
        decimal total = transactions ? rows.Sum(row => Equals(row["Type"], "Refund") ? -(decimal)row["Amount"] : (decimal)row["Amount"]) :
            rows.Sum(row => (decimal)row["Net collected"]);
        string generatedIst = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "India Standard Time").ToString("g", Indian);
        var metadata = ExportMetadata(title, generatedIst, rows.Length, transactions, total);
        string TextReport() => string.Join("\r\n", metadata.Select(item =>
            $"{item.Key}: {Convert.ToString(item.Value, CultureInfo.InvariantCulture)}")) + "\r\n\r\n" +
            string.Join("\r\n\r\n", rows.Select(row => string.Join("\r\n", columns.Select(column =>
                $"{column.Header}: {Convert.ToString(row[column.Key], CultureInfo.InvariantCulture)}"))));
        FeeReportExport.PdfColumn[] TableColumns() => columns.Select(column =>
            new FeeReportExport.PdfColumn(column.Key, column.Header, 120,
                rows[0].Table.Columns[column.Key].DataType == typeof(decimal))).ToArray();
        FeeRow[] TableRows() => rows.Select(row =>
            columns.ToDictionary(column => column.Key, column => row[column.Key])).ToArray();
        string TableDescription() => string.Join("\r\n", metadata.Where(item => item.Key is not ("Institution" or "Report" or "Generated (IST)"))
            .Select(item => $"{item.Key}: {Convert.ToString(item.Value, CultureInfo.InvariantCulture)}"));
        try
        {
            if (sender == print)
            {
                if (rows.Length == 0)
                    FeeUi.PrintText(this, title, TextReport());
                else
                    FeeReportExport.PrintTable(this, snapshot.Institution, TableDescription(), TableColumns(), TableRows(), title, $"Generated (IST): {generatedIst}");
                return;
            }
            string extension = sender == csv || selection ? "csv" : sender == xlsx ? "xlsx" : "pdf";
            using var dialog = new SaveFileDialog { Filter = $"{extension.ToUpperInvariant()} files|*.{extension}",
                DefaultExt = extension, FileName = $"fee-intelligence-{snapshot.Year}-{tab}.{extension}" };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            if (sender == xlsx)
                FeeReportExport.Excel(dialog.FileName, new FeeReportExport.Worksheet("Ledger",
                    columns, rows.Select(row => columns.ToDictionary(column => column.Key, column => row[column.Key])).ToArray()),
                    new FeeReportExport.Worksheet("Scope & policy", [("Key", ""), ("Value", "")],
                        metadata.Select(item => new FeeRow { ["Key"] = item.Key, ["Value"] = item.Value }).ToArray()));
            else if (sender == pdf)
            {
                if (rows.Length == 0)
                    FeeReportExport.Pdf(dialog.FileName, TextReport());
                else
                    FeeReportExport.PdfTable(dialog.FileName, snapshot.Institution, TableDescription(), TableColumns(), TableRows(), title, $"Generated (IST): {generatedIst}");
            }
            else
            {
                using var writer = new StreamWriter(dialog.FileName, false, new UTF8Encoding(true));
                foreach (var item in metadata)
                    writer.WriteLine($"{FeeReportExport.CsvCell(item.Key)},{ExportCell(item.Value)}");
                writer.WriteLine();
                writer.WriteLine(string.Join(",", columns.Select(column => FeeReportExport.CsvCell(column.Header))));
                foreach (var row in rows)
                {
                    writer.WriteLine(string.Join(",", columns.Select(column => ExportCell(row[column.Key]))));
                }
            }
            status.Text = $"Exported {rows.Length:N0} rows from {title}.";
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            MessageBox.Show(this, error.Message, "Fee Intelligence Report", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private (string Key, object Value)[] ExportMetadata(string title, string generatedIst, int rowCount, bool transactions, decimal total)
    {
        return new (string Key, object Value)[]
        {
            ("Institution", snapshot?.Institution ?? "Institution"), ("Report", title), ("Academic session", snapshot?.Year ?? ""),
            ("Generated (IST)", generatedIst),
            ("Filters", new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(appliedFilters)),
            ("Policy", "fee-ledger-paise-v1"), ("Currency", "INR; monetary columns in rupees"),
            ("Rows", rowCount), (transactions ? "Exported net cash flow" : "Exported net collected", total),
            ("Balance policy", "Account pending / demand columns repeat across receipt lines; do not sum them. Session balances include all session receipts and recorded refunds.")
        };
    }

    private void OpenFeeAuditLogClick(object? sender, EventArgs e) =>
        (MdiParent as MainWindow)?.OpenPage(typeof(FeeAuditLog));

    private void RecoveryRemindersClick(object? sender, EventArgs e) =>
        (MdiParent as MainWindow)?.OpenPage(typeof(FeeReports));

    private void RecoveryCommunicationClick(object? sender, EventArgs e) =>
        (MdiParent as MainWindow)?.OpenPage(typeof(MegaCommunication));

    private void RecoveryHistoryClick(object? sender, EventArgs e) =>
        (MdiParent as MainWindow)?.OpenPage(typeof(MessageQueue));

    internal static (string Key, string Header)[] AccountExportColumns(DataTable data)
    {
        var columns = new (string Key, string Header)[]
        {
            ("Student ID", "Student ID"), ("Student", "Name"), ("Course", "Course"), ("Section", "Section"),
            ("Fee head", "Fee head"), ("Gross demand", "Gross (INR)"), ("Concessions", "Concessions (INR)"),
            ("Net demand", "Net demand (INR)"), ("Received", "Received (INR)"), ("Refunds", "Refunds (INR)"),
            ("Net collected", "Net collected (INR)"), ("Outstanding", "Outstanding (INR)"), ("Advance", "Advance / credit (INR)")
        };
        return columns.Where(column => data.Columns.Contains(column.Key))
            .Concat(data.Columns.Cast<DataColumn>().Where(column => column.ColumnName.StartsWith("Fee head: ", StringComparison.Ordinal))
                .Select(column => (column.ColumnName, column.ColumnName.Substring("Fee head: ".Length) + " net demand (INR)"))).ToArray();
    }

    internal static string ExportCell(object value) => value is decimal or int
        ? "\"" + Convert.ToString(value, CultureInfo.InvariantCulture) + "\""
        : FeeReportExport.CsvCell(Convert.ToString(value, CultureInfo.InvariantCulture) ?? "");
}
