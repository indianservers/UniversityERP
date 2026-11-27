using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using static Institute_Management_Software.FeeUi;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

public partial class FeeReports : RadForm
{
    private readonly string requestedYear;
    private readonly bool requestedDues;
    private string currentYear = "";
    private string chosenSeat = "";
    private string contactFilter = "";
    private decimal? minimumBalance;
    private decimal? maximumBalance;
    private decimal maximum;
    private string[] seatOptions = [];
    private bool busy;
    private bool expanded;
    private readonly Dictionary<RadGridView, (string Description, FeeReportFilter? Scope)> reportContexts = new();

    public FeeReports() : this("", false) { }

    internal FeeReports(string academicYear, bool outstandingOnly)
    {
        requestedYear = academicYear;
        requestedDues = outstandingOnly;
        InitializeComponent();
        ReportResize(this, EventArgs.Empty);
        dateFrom.Value = dateTo.Value = DateTime.Today;
        SetOptions(mode, ["Cash", "UPI", "Bank Transfer", "Card", "Cheque", "Other"], "All");
        SetOptions(concession, ["With concession", "Without concession"], "All");
        SetOptions(basis, ["Paid amount", "Unpaid amount"]);
        SetOptions(condition, ["Equal to", "Greater than", "Less than", "Between"], "All");
        RefreshVisibleReport();
        WireReportActions();
    }

    private void ReportResize(object? sender, EventArgs e)
    {
        int width = ClientSize.Width - (ClientSize.Height < 740 ? SystemInformation.VerticalScrollBarWidth : 0);
        int height = ClientSize.Height - (ClientSize.Width < 1100 ? SystemInformation.HorizontalScrollBarHeight : 0);
        canvas.Size = new Size(Math.Max(1100, width), Math.Max(740, height));
    }

    private void BackClick(object? sender, EventArgs e) => Close();

    private async void ReportShown(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var metadata = await FeeReportData.MetadataAsync();
        school.Text = string.IsNullOrWhiteSpace(metadata.Name) ? "Institute Management Software" : metadata.Name;
        currentYear = metadata.Current;
        string startingYear = requestedYear.Length > 0 ? requestedYear : currentYear;
        SetOptions(year, new[] { startingYear }.Concat(metadata.Years), "Select year", startingYear);
        if (requestedDues)
            SelectScope(whole);
        await LoadFiltersAsync();
        if (ScopedToCourse && course.Items.Count > 1)
        {
            course.SelectedIndex = 1;
            await LoadFiltersAsync();
        }

        if (Selected(year).Length > 0 && (!ScopedToCourse || Selected(course).Length > 0))
            await GenerateAsync(requestedDues);
        else
            status.Text = "Select an academic year and report scope.";
    });

    private async Task RunAsync(Func<Task> action, bool clearReportOnError = false)
    {
        if (busy || IsDisposed)
            return;
        busy = true;
        filterTabs.Enabled = generate.Enabled = dues.Enabled = actions.Enabled = exportButton.Enabled = false;
        try
        {
            await action();
        }
        catch (Exception error) when (IsExpectedError(error) || LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed)
            {
                if (clearReportOnError)
                    Present([], "");
                status.Text = error.Message;
            }
        }
        finally
        {
            if (!IsDisposed)
            {
                filterTabs.Enabled = generate.Enabled = dues.Enabled = actions.Enabled = true;
                UpdateButtons();
            }
            busy = false;
            if (!IsDisposed) UpdateExportButtons(VisibleRows().Length);
        }
    }

    private bool ScopedToCourse => queryCourse.IsChecked && !whole.IsChecked;

    private void UpdateButtons()
    {
        UpdateExportButtons(VisibleRows().Length);
        course.Enabled = ScopedToCourse;
        section.Enabled = ScopedToCourse && bySection.IsChecked;
        generate.Text = filterTabs.SelectedPage == receiptPage ? "Search Receipt"
            : filterTabs.SelectedPage == datePage ? "Load Transactions" : "Generate Report";
    }

    private void UpdateExportButtons(int visibleCount)
    {
        exportButton.Enabled = excel.Enabled = print.Enabled = pdf.Enabled = visibleCount > 0 && !busy;
    }

    private async Task LoadFiltersAsync()
    {
        string oldCourse = Selected(course);
        string oldSection = Selected(section);
        string oldFee = Selected(feeType);
        var choices = await FeeReportData.FiltersAsync(Selected(year), ScopedToCourse ? oldCourse : "");
        if (IsDisposed)
            return;
        seatOptions = choices.Seats;
        SetOptions(course, choices.Courses, "Select class", oldCourse);
        SetOptions(section, choices.Sections, "Select section", oldSection);
        SetOptions(feeType, choices.Heads, "All", oldFee);
        UpdateButtons();
    }

    private async void YearChanged(object? sender, EventArgs e) => await RunAsync(LoadFiltersAsync);
    private async void CourseChanged(object? sender, EventArgs e) => await RunAsync(LoadFiltersAsync);
    private async void ResetClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        section.SelectedIndex = 0;
        feeType.SelectedIndex = mode.SelectedIndex = concession.SelectedIndex = condition.SelectedIndex = 0;
        basis.SelectedIndex = 0;
        amount.Value = 0;
        receipt.Clear();
        dateFrom.Checked = dateTo.Checked = transport.IsChecked = false;
        SelectScope(byCourse);
        standard.IsChecked = true;
        chosenSeat = contactFilter = "";
        maximum = 0m;
        minimumBalance = maximumBalance = null;
        advancedCaption.Text = "";
        await LoadFiltersAsync();
        if (!IsDisposed)
        {
            foreach (var grid in new[] { report, receiptReport, collectionReport })
                Present([], "", target: grid);
            status.Text = "Filters reset.";
        }
    });

    private void AdvancedClick(object? sender, EventArgs e)
    {
        using var form = new FeeReportAdvanced(seatOptions, chosenSeat, minimumBalance, maximum, contactFilter, maximumBalance);
        if (form.ShowDialog(this) != DialogResult.OK)
            return;
        chosenSeat = form.SelectedSeat;
        contactFilter = form.ContactFilter;
        minimumBalance = form.MinimumBalance;
        maximumBalance = form.MaximumBalance;
        maximum = form.MaximumAmount;
        advancedCaption.Text = $"{(chosenSeat.Length > 0 ? $"Seat: {chosenSeat}   " : "")}"
            + (contactFilter.Length > 0 ? $"Contact: {contactFilter}   " : "")
            + (minimumBalance.HasValue ? $"Minimum balance ₹{minimumBalance:N2}   " : "")
            + (maximumBalance.HasValue ? $"Maximum balance ₹{maximumBalance:N2}   " : "")
            + $"Maximum condition amount ₹{maximum:N2}";
    }

    private async void GenerateClick(object? sender, EventArgs e) => await RunAsync(() =>
        filterTabs.SelectedPage == receiptPage ? SearchReceiptAsync() : GenerateAsync(false, collectionDates: filterTabs.SelectedPage == datePage),
        clearReportOnError: true);
    private async void DuesClick(object? sender, EventArgs e)
    {
        if (filterTabs.SelectedPage == receiptPage || filterTabs.SelectedPage == datePage)
            filterTabs.SelectedPage = filterPage;
        await RunAsync(() => GenerateAsync(true), clearReportOnError: true);
    }

    private async void FindReceiptClick(object? sender, EventArgs e) => await RunAsync(SearchReceiptAsync, clearReportOnError: true);

    private async void ReceiptKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode != Keys.Enter) return;
        e.SuppressKeyPress = true;
        await RunAsync(SearchReceiptAsync, clearReportOnError: true);
    }

    private Task SearchReceiptAsync()
    {
        string number = receipt.Text.Trim();
        if (number.Length == 0)
        {
            receipt.Focus();
            throw new InvalidOperationException("Enter a receipt number first.");
        }
        return GenerateAsync(false, number);
    }

    private async Task GenerateAsync(bool onlyDues, string receiptNumber = "", bool collectionDates = false)
    {
        bool receiptSearch = receiptNumber.Length > 0;
        bool transactionReport = receiptSearch || collectionDates;
        if (collectionDates && (!dateFrom.Checked || !dateTo.Checked))
            throw new InvalidOperationException("Select both collection dates.");
        if (collectionDates && dateFrom.Value.Date > dateTo.Value.Date)
            throw new InvalidOperationException("From date cannot be later than to date.");
        string selectedCourse = ScopedToCourse && !transactionReport ? Selected(course) : "";
        string selectedSection = ScopedToCourse && bySection.IsChecked && !transactionReport ? Selected(section) : "";
        if (ScopedToCourse && !transactionReport && selectedCourse.Length == 0)
            throw new InvalidOperationException("Choose a class or select Whole Institute.");
        if (ScopedToCourse && bySection.IsChecked && !transactionReport && selectedSection.Length == 0)
            throw new InvalidOperationException("Choose a section.");
        if (!transactionReport && Selected(condition) == "Between" && maximum < amount.Value)
            throw new InvalidOperationException("Set a maximum amount at least as large as the minimum in More filters.");
        if (!transactionReport && maximumBalance < minimumBalance)
            throw new InvalidOperationException("Minimum balance cannot exceed maximum balance.");

        var filter = new FeeReportFilter
        {
            Year = Selected(year), Course = selectedCourse, Section = selectedSection,
            Fee = transactionReport ? "" : Selected(feeType), Mode = transactionReport ? "" : Selected(mode),
            Seat = transactionReport ? "" : chosenSeat, Concession = transactionReport ? "" : Selected(concession),
            Contact = transactionReport ? "" : contactFilter,
            Basis = transactionReport ? "Paid amount" : Selected(basis), Condition = transactionReport ? "" : Selected(condition),
            Layout = transactionReport ? "Standard Filter" : allFees.IsChecked ? "All Fees-1" : allTotal.IsChecked
                ? "All Fees Total" : allOne.IsChecked ? "All In 1 Row" : "Standard Filter",
            Amount = amount.Value, Maximum = maximum, MinimumBalance = transactionReport ? null : minimumBalance,
            MaximumBalance = transactionReport ? null : maximumBalance,
            TransportOnly = !transactionReport && transport.IsChecked, OutstandingOnly = onlyDues,
            Receipt = receiptNumber,
            From = collectionDates ? dateFrom.Value : null,
            To = collectionDates ? dateTo.Value : null
        };
        if (onlyDues)
            filter.Mode = "";

        status.Text = "Generating report…";
        var rows = await FeeReportData.GenerateAsync(filter);
        if (IsDisposed)
            return;
        string context = filter.Course.Length == 0 ? "Whole institute" : filter.Section.Length == 0
            ? filter.Course : $"{filter.Course} · Section {filter.Section}";
        string description = $"{filter.Year}  ·  {context}  ·  {filter.Layout}"
            + (receiptSearch ? $"  ·  Receipt #{receiptNumber}" : "")
            + (collectionDates ? $"  ·  Collection dates {filter.From:yyyy-MM-dd} to {filter.To:yyyy-MM-dd}" : "")
            + (onlyDues ? "  ·  Outstanding only" : "");
        bool unpaidBasis = filter.Basis == "Unpaid amount";
        string[]? feeHeads = null;
        if (filter.Layout == "All In 1 Row")
        {
            var candidates = filter.Fee.Length > 0
                ? new[] { filter.Fee }
                : feeType.Items.Skip(1).Select(item => item.Text).Append("Other");
            feeHeads = candidates.Where(head => FeeReportData.MatchesHead(filter, head))
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        }
        var target = collectionDates ? collectionReport : receiptSearch ? receiptReport : ActiveReport;
        Present(rows, description, feeHeads, unpaidBasis,
            showTransactionTime: filter.Layout == "Standard Filter" && !unpaidBasis, target: target, scope: filter);
        status.Text = rows.Length == 0
            ? receiptSearch ? "No matching receipt in the selected academic year." : "No transactions or dues match the selected filters."
            : $"{rows.Length:N0} rows generated.";
    }

    private RadGridView ActiveReport => filterTabs.SelectedPage == receiptPage ? receiptReport
        : filterTabs.SelectedPage == datePage ? collectionReport : report;

    private void Present(FeeRow[] rows, string description, string[]? feeHeads = null,
        bool unpaidBasis = false, bool showTransactionTime = true, RadGridView? target = null, FeeReportFilter? scope = null)
    {
        target ??= ActiveReport;
        reportContexts[target] = (description, scope);
        if (target == report)
            ConfigureReportColumns(target, rows, feeHeads, unpaidBasis, showTransactionTime);
        ShowRows(target, rows);
        if (target == ActiveReport) RefreshVisibleReport();
    }

    private static void ConfigureReportColumns(RadGridView grid, FeeRow[] rows, string[]? feeHeads, bool unpaidBasis, bool showTransactionTime)
    {
        bool splitFeeHeads = feeHeads != null;
        grid.Columns["ReceiptNumber"].IsVisible = grid.Columns["PaymentMode"].IsVisible = true;
        foreach (var column in grid.Columns.Where(column => column.Name.StartsWith(FeeReportData.FeeHeadColumnPrefix, StringComparison.Ordinal)).ToArray())
            grid.Columns.Remove(column);
        foreach (string field in new[] { "Head", "Required", "Seat", "Acknowledgement" })
            grid.Columns[field].IsVisible = !splitFeeHeads;
        grid.Columns["Date"].IsVisible = grid.Columns["Time"].IsVisible = showTransactionTime;
        var paidColumn = grid.Columns["Paid"];
        var unpaidColumn = grid.Columns["Unpaid"];
        paidColumn.IsVisible = !splitFeeHeads || !unpaidBasis;
        unpaidColumn.IsVisible = !splitFeeHeads || unpaidBasis;
        paidColumn.HeaderText = splitFeeHeads ? "TOTAL PAID" : "Paid (₹)";
        unpaidColumn.HeaderText = splitFeeHeads ? "TOTAL UNPAID (BALANCE)" : "Unpaid (₹)";
        if (feeHeads != null)
        {
            int index = grid.Columns["Head"].Index + 1;
            foreach (string head in feeHeads)
            {
                string field = FeeReportData.FeeHeadColumnPrefix + head;
                grid.Columns.Insert(index++, new GridViewDecimalColumn
                {
                    Name = field, FieldName = field, HeaderText = $"{head} {(unpaidBasis ? "Unpaid" : "Paid")}",
                    FormatString = "{0:N2}", DecimalPlaces = 2, MinWidth = 100, Width = 135, ReadOnly = true
                });
                foreach (var row in rows)
                    if (!row.ContainsKey(field))
                        row[field] = 0m;
            }
        }
    }

    private void ExpandClick(object? sender, EventArgs e)
    {
        expanded = !expanded;
        foreach (var (index, height) in new[] { (0, 37), (1, 69), (3, 74), (6, 46) })
            layout.RowStyles[index].Height = expanded ? 0 : height;
        filterPanels.Visible = receiptInputs.Visible = dateInputs.Visible = !expanded;
        expand.Text = expanded ? "Restore" : "Expand";
    }

    private void ReportTabChanged(object? sender, EventArgs e)
    {
        if (expanded) ExpandClick(sender, e);
        RefreshVisibleReport();
        status.Text = "";
    }

    private void ReportFilterChanged(object? sender, EventArgs e)
    {
        if (ReferenceEquals(sender, ActiveReport)) RefreshVisibleReport();
    }

    private void RefreshVisibleReport()
    {
        var visible = VisibleRows();
        reportContexts.TryGetValue(ActiveReport, out var context);
        applied.Text = context.Description ?? "";
        reportTitle.Text = $"{filterTabs.SelectedPage?.Text ?? "Fee Reports"} ({visible.Length:N0} {(visible.Length == 1 ? "row" : "rows")})";
        int count = visible.Select(row => Value(row, "Id")).Distinct(StringComparer.OrdinalIgnoreCase).Count();
        decimal paid = visible.Sum(row => Amount(row, "Paid"));
        decimal due = visible.Sum(row => Amount(row, "Unpaid"));
        studentTotal.Text = count.ToString("N0");
        paidTotal.Text = $"₹{paid:N2}";
        dueTotal.Text = $"₹{due:N2}";
        decimal collected = Math.Abs(paid);
        decimal total = collected + Math.Abs(due);
        collectionRate.Text = total == 0 ? "—" : $"{Math.Round(100 * collected / total, MidpointRounding.AwayFromZero):N0}%";
        UpdateCashierClosing(visible);
        UpdateDataQuality(visible);
        layout.RowStyles[4].Height = 66 + reportRows.RowStyles[2].Height + reportRows.RowStyles[3].Height;
        UpdateButtons();
    }

    private void UpdateDataQuality(FeeRow[] visible)
    {
        bool show = visible.Length > 0;
        dataQuality.Visible = show;
        reportRows.RowStyles[3].Height = show ? 24 : 0;
        if (!show)
        {
            dataQuality.Text = "";
            return;
        }

        var (missingMobile, repeatedStudents, missingClass) = DataQualityCounts(visible);
        bool hasIssues = missingMobile > 0 || missingClass > 0 || repeatedStudents > 0;
        dataQuality.ForeColor = hasIssues ? Color.DarkGoldenrod : Color.DarkGreen;
        dataQuality.Text = $"Data quality   |   Missing mobile: {missingMobile:N0}   |   "
            + $"Repeated students: {repeatedStudents:N0}   |   Without class mapping: {missingClass:N0}";
    }

    private static (int MissingMobile, int RepeatedStudents, int MissingClass) DataQualityCounts(FeeRow[] rows)
    {
        int missingMobile = 0, missingClass = 0;
        var students = new HashSet<string>(StringComparer.Ordinal);
        var repeated = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            if (string.IsNullOrWhiteSpace(Value(row, "Mobile"))) missingMobile++;
            string course = Value(row, "Course").Trim();
            if (course.Length == 0 || course.Equals("ALL", StringComparison.OrdinalIgnoreCase)) missingClass++;
            string key = Value(row, "Id");
            if (key.Length == 0) key = Value(row, "Student");
            key = key.Trim();
            if (key.Length > 0 && !students.Add(key)) repeated.Add(key);
        }

        return (missingMobile, repeated.Count, missingClass);
    }

    private async void ReminderSmsClick(object? sender, EventArgs e) => await PrepareReminderDraftsAsync("sms");
    private async void ReminderWhatsAppClick(object? sender, EventArgs e) => await PrepareReminderDraftsAsync("whatsapp");
    private async void ReminderEmailClick(object? sender, EventArgs e) => await PrepareReminderDraftsAsync("email");

    private Task PrepareReminderDraftsAsync(string channel) => RunAsync(async () =>
    {
        var selected = ActiveReport.SelectedRows.Where(row => row.IsVisible).Select(row => row.Tag).OfType<FeeRow>().ToArray();
        if (selected.Length == 0 || !reportContexts.TryGetValue(ActiveReport, out var context) || context.Scope is not { } scope)
            throw new InvalidOperationException("Select at least one report row to prepare fee reminders.");
        var due = selected.Where(row => Amount(row, "Unpaid") > 0).ToArray();
        if (due.Length == 0)
            throw new InvalidOperationException("Selected records do not have pending fee balances.");
        if (due.Length > 500)
            throw new InvalidOperationException("Review no more than 500 recipients at once.");

        var (missingMobile, repeated, missingClass) = DataQualityCounts(due);
        string destination = channel == "email" ? "email" : "mobile";
        int missingDestination = due.Count(row => string.IsNullOrWhiteSpace(Value(row, channel == "email" ? "Email" : "Mobile")));
        if (missingMobile + repeated + missingClass + missingDestination > 0 &&
            MessageBox.Show(this,
                $"Selected rows include {missingMobile:N0} missing mobile numbers, {repeated:N0} repeated students and {missingClass:N0} without class mapping. "
                + $"{missingDestination:N0} rows are missing the selected {destination} destination. Continue saving local drafts?",
                "Review fee reminder data", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2) != DialogResult.Yes)
        {
            status.Text = "Reminder draft preparation canceled.";
            return;
        }

        string reportType = scope.Layout switch
        {
            "All In 1 Row" => "AllInOneRow",
            "All Fees-1" => "AllFees1",
            "All Fees Total" => "AllFeesTotal",
            _ => "Standard"
        };
        int count = await FeeReportReminders.SaveDraftsAsync(channel, scope.Year, reportType, scope.Fee, due);
        if (!IsDisposed)
            status.Text = $"Saved {count:N0} reminder draft(s). Review them in Message Queue."
                + (missingDestination > 0 ? $" {missingDestination:N0} missing {destination}." : "");
    });

    private void UpdateCashierClosing(FeeRow[] visible)
    {
        var rows = filterTabs.SelectedPage == datePage ? visible : [];
        bool show = rows.Length > 0;
        cashierClosing.Visible = show;
        reportRows.RowStyles[2].Height = show ? 28 : 0;
        if (!show)
        {
            cashierClosing.Text = "";
            return;
        }

        decimal cash = 0, upi = 0, other = 0;
        var receipts = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            string mode = Value(row, "PaymentMode");
            decimal paid = Amount(row, "Paid");
            string receiptNumber = Value(row, "ReceiptNumber").Trim();
            if (receiptNumber.Length > 0) receipts.Add(receiptNumber);
            if (System.Text.RegularExpressions.Regex.IsMatch(mode, "upi|gpay|phonepe|paytm|qr", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
                upi += paid;
            else if (mode.IndexOf("cash", StringComparison.OrdinalIgnoreCase) >= 0)
                cash += paid;
            else
                other += paid;
        }
        cashierClosing.Text = $"End-of-day collection snapshot   |   Cash collected ₹{cash:N2}   |   UPI collected ₹{upi:N2}"
            + $"   |   Receipts count {(receipts.Count == 0 ? rows.Length : receipts.Count):N0}"
            + (other == 0 ? "" : $"   |   Other ₹{other:N2}");
    }

    private void ReportCellFormatting(object? sender, CellFormattingEventArgs e)
    {
        e.CellElement.ForeColor = e.CellElement.ColumnInfo.Name switch
        {
            "Paid" => Color.FromArgb(0, 112, 54),
            "Unpaid" => Color.FromArgb(184, 22, 59),
            _ => Color.FromArgb(35, 30, 70)
        };
    }

    private FeeRow[] VisibleRows() => ActiveReport.ChildRows.OfType<GridViewDataRowInfo>()
        .Where(row => row.IsVisible).Select(row => row.Tag).OfType<FeeRow>().ToArray();

    private void ExcelClick(object? sender, EventArgs e) => Export(() =>
    {
        using var dialog = new SaveFileDialog { Filter = "Excel workbook|*.xlsx", FileName = "Fee Reports.xlsx" };
        if (dialog.ShowDialog(this) == DialogResult.OK)
        {
            FeeReportExport.Excel(dialog.FileName, ActiveReport.Columns.Where(column => column.IsVisible)
                .Select(column => (column.FieldName, column.HeaderText)).ToArray(), VisibleRows());
            status.Text = "Excel workbook saved.";
        }
    });

    private void PrintClick(object? sender, EventArgs e) => Export(PrintCurrent);

    private void PdfClick(object? sender, EventArgs e) => Export(() =>
    {
        using var dialog = new SaveFileDialog { Filter = "PDF document|*.pdf", FileName = "Fee Report.pdf" };
        if (dialog.ShowDialog(this) == DialogResult.OK)
        {
            FeeReportExport.PdfTable(dialog.FileName, school.Text, applied.Text, ReportTableColumns(), VisibleRows());
            status.Text = "PDF exported.";
        }
    });

    private void PrintCurrent() =>
        FeeReportExport.PrintTable(this, school.Text, applied.Text, ReportTableColumns(), VisibleRows());

    private FeeReportExport.PdfColumn[] ReportTableColumns() => ActiveReport.Columns.Where(column => column.IsVisible)
        .Select(column => new FeeReportExport.PdfColumn(column.FieldName, column.HeaderText, column.Width,
            column is GridViewDecimalColumn)).ToArray();

    private void Export(Action action)
    {
        try
        {
            if (VisibleRows().Length == 0)
                throw new InvalidOperationException("Generate a report with rows before printing or exporting.");
            action();
        }
        catch (Exception error) when (IsExpectedError(error))
        {
            status.Text = error.Message;
        }
    }
}
