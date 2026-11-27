using System.Globalization;
using MySql.Data.MySqlClient;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using static Institute_Management_Software.FeeUi;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

public sealed partial class FeePayment : RadForm
{
    private FeeService service = null!;
    private string year = "";
    private FeeRow[] students = [];
    private FeeRow? activeStudent;
    private bool busy;
    private bool updatingDues;
    private bool paymentNeedsReview;

    public FeePayment()
    {
        InitializeComponent();
        FeeResize(this, EventArgs.Empty);
        SetOptions(mode, ["Cash", "UPI", "Bank Transfer", "Card", "Cheque", "Other"]);
        ResetPayment();
        UpdateActions();
    }

    private async void FormShown(object? sender, EventArgs e)
    {
        if (service != null)
            return;
        await RunAsync(async () =>
        {
            status.Text = "Connecting to MySQL…";
            var local = await FeeService.OpenLocalAsync(DatabaseSettings.Load());
            var metadata = await local.GetMetadataAsync();
            service = local;
            year = Value(metadata, "current_academic_year");
            SetOptions(academicYear, Options(metadata, "academic_years"), "Select year", year);
            SetOptions(course, Options(metadata, "courses"), "Select class");
            SetOptions(section, [], "Select section");
            SetStudents(student, [], "");
            status.Text = year.Length == 0 ? "Set the current academic year in Administration." : "Select a class and section.";
        }, initializing: true);
    }

    private async Task RunAsync(Func<Task> action, bool initializing = false, bool showError = false)
    {
        if (busy || (!initializing && service == null))
            return;
        busy = true;
        sidebar.Enabled = workspace.Enabled = false;
        try
        {
            await action();
        }
        catch (Exception error) when (IsExpectedError(error))
        {
            status.Text = error.Message;
            if (showError)
                MessageBox.Show(MdiParent ?? this, error.Message, "Fee Payment", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            busy = false;
            sidebar.Enabled = workspace.Enabled = true;
            UpdateActions();
        }
    }

    private void UpdateActions()
    {
        course.Enabled = year.Length > 0;
        section.Enabled = Selected(course).Length > 0 && section.Items.Count > 1;
        search.Enabled = student.Enabled = students.Length > 0;
        process.Enabled = activeStudent != null && !paymentNeedsReview;
        refresh.Enabled = activeStudent != null || Selected(student).Length > 0;
        viewHistory.Enabled = printHistory.Enabled = history.Rows.Count > 0;
    }

    private void FeeClosing(object? sender, FormClosingEventArgs e) => e.Cancel = busy;

    private void FeeResize(object? sender, EventArgs e)
    {
        int width = ClientSize.Width - (ClientSize.Height < 760 ? SystemInformation.VerticalScrollBarWidth : 0);
        int height = ClientSize.Height - (ClientSize.Width < 1120 ? SystemInformation.HorizontalScrollBarHeight : 0);
        canvas.Size = new Size(Math.Max(1120, width), Math.Max(760, height));
    }
    private void FeeClosed(object? sender, FormClosedEventArgs e) => ClearPhoto();

    private void BackClick(object? sender, EventArgs e) => Close();

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        switch (keyData)
        {
            case Keys.Alt | Keys.S:
                if (search.Focus()) search.SelectAll();
                return true;
            case Keys.Alt | Keys.B:
                if (paidBy.Focus()) paidBy.SelectAll();
                return true;
            case Keys.Alt | Keys.R:
                receiptNumber.Focus();
                return true;
            case Keys.Alt | Keys.A:
                if (!busy) SelectDueRowsForShortcut();
                return true;
            case Keys.Alt | Keys.P:
                if (process.Enabled) process.PerformClick();
                return true;
            default:
                return base.ProcessCmdKey(ref msg, keyData);
        }
    }

    private async void YearChanged(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        year = Selected(academicYear);
        if (year.Length == 0)
        {
            students = [];
            course.SelectedIndex = 0;
            SetOptions(section, [], "Select section");
            SetStudents(student, [], "");
            ClearLedger();
            return;
        }
        await LoadStudentAsync();
    });

    private async void CourseChanged(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        students = [];
        search.Clear();
        SetOptions(section, [], "Select section");
        SetStudents(student, [], "");
        ClearLedger();
        string selected = Selected(course);
        if (selected.Length == 0)
            return;
        var filters = await service.GetDependentFiltersAsync(selected, year);
        SetOptions(section, Options(filters, "sections"), "Select section");
        status.Text = "Select a section.";
    });

    private async void SectionChanged(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        students = [];
        search.Clear();
        SetStudents(student, [], "");
        ClearLedger();
        if (Selected(section).Length == 0)
            return;
        students = await service.GetStudentsAsync(Selected(course), Selected(section));
        SetStudents(student, students, "");
        status.Text = students.Length == 0 ? "No active students in this section." : "Select or search for a student.";
    });

    private async void SearchChanged(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        SetStudents(student, students, search.Text);
        await LoadStudentAsync();
    });

    private async void StudentChanged(object? sender, EventArgs e) => await RunAsync(LoadStudentAsync);

    private async void RefreshClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        string id = Selected(student);
        if (id.Length == 0 || year.Length == 0)
            return;
        await LoadLedgerAsync(id);
        status.Text = paymentNeedsReview ? "Review the last attempted payment in history before collecting again." : "Fee dues refreshed.";
    });

    private async Task LoadStudentAsync()
    {
        ClearLedger();
        string studentId = Selected(student);
        if (studentId.Length == 0 || year.Length == 0)
            return;

        await LoadLedgerAsync(studentId);
        status.Text = paymentNeedsReview
            ? "Confirm the last payment in history before proceeding. Reopen this form after verifying the outcome."
            : "Select outstanding fees to collect.";
        if (showPhoto.IsChecked)
            await LoadPhotoAsync();
    }

    private void ClearLedger()
    {
        activeStudent = null;
        ClearPhoto();
        ResetPayment();
        dues.Rows.Clear();
        history.Rows.Clear();
        studentCard.Text = "Select a student";
        studentMeta.Text = "";
        mobile.Clear();
        duesTitle.Text = "Fee Dues";
        historyTitle.Text = "Previous Transactions";
        UpdateSelectedTotal();
    }

    private async Task LoadLedgerAsync(string studentId)
    {
        var data = await service.GetLedgerAsync(studentId, year);
        var summary = Record(data, "student");
        if (Value(summary, "stud_id") != studentId)
            throw new InvalidOperationException("The ERP returned an unexpected student record.");

        var balances = Rows(data, "fee_data");
        var transactions = Rows(data, "transaction_history");
        updatingDues = true;
        try
        {
            ShowRows(dues, balances);
            ShowRows(history, transactions);
        }
        finally
        {
            updatingDues = false;
        }
        activeStudent = summary;
        studentCard.Text = $"{Value(summary, "name")}\r\nID {studentId}";
        studentMeta.Text = string.Join("\r\n\r\n",
            $"Father  {Value(summary, "father_name")}", $"Mother  {Value(summary, "mother_name")}",
            $"Course  {Value(summary, "course")}", $"Section  {Value(summary, "section")}",
            $"Admission no.  {Value(summary, "admn_no")}");
        mobile.Text = Value(summary, "mobile");
        duesTitle.Text = $"Fee Dues   ·   {balances.Count(row => Amount(row, "Balance") > 0):N0} pending";
        historyTitle.Text = $"Previous Transactions   ·   {transactions.Length:N0}";
        ApplyAutomaticSelection();
    }

    private void ClearPhoto()
    {
        var previous = studentPhoto.Image;
        studentPhoto.Image = null;
        previous?.Dispose();
    }

    private async void PhotoChanged(object? sender, EventArgs e) => await RunAsync(LoadPhotoAsync);

    private async Task LoadPhotoAsync()
    {
        ClearPhoto();
        if (!showPhoto.IsChecked || activeStudent == null)
            return;
        var bytes = await service.GetStudentPhotoAsync(Value(activeStudent, "stud_id"));
        if (bytes == null)
            return;
        studentPhoto.Image = StudentPhotoImage.Decode(bytes);
        if (studentPhoto.Image == null)
            status.Text = "The student photo could not be displayed.";
    }

    private void ModeChanged(object? sender, EventArgs e)
    {
        ack.Enabled = Selected(mode) != "Cash";
        if (!ack.Enabled)
            ack.Clear();
    }

    private void FineChanged(object? sender, EventArgs e) => UpdateSelectedTotal();

    private void DueChanged(object? sender, GridViewCellEventArgs e)
    {
        if (updatingDues || e.Row is not GridViewDataRowInfo row || row.Tag is not FeeRow fee)
            return;
        updatingDues = true;
        try
        {
            if (e.Column.Name == "Pay")
            {
                SelectDue(row, fee, Equals(row.Cells["Pay"].Value, true));
            }
            else if (e.Column.Name == "PayingAmount")
            {
                row.Cells["Pay"].Value = PayingAmount(row) > 0;
            }
            row.Cells["BalanceAfter"].Value = Math.Max(0, Amount(fee, "Balance") - PayingAmount(row));
        }
        finally
        {
            updatingDues = false;
        }

        UpdateSelectedTotal();
    }

    private static void SelectDue(GridViewRowInfo row, FeeRow fee, bool select)
    {
        decimal balance = Math.Max(0, Amount(fee, "Balance"));
        decimal installment = Amount(fee, "NextInstallmentAmount");
        bool selected = select && balance > 0;
        row.Cells["Pay"].Value = selected;
        row.Cells["PayingAmount"].Value = selected
            ? decimal.Round(installment > 0 ? Math.Min(installment, balance) : balance, 2) : 0m;
    }

    private void AutoSelectChanged(object? sender, EventArgs e) => ApplyAutomaticSelection();

    private void ApplyAutomaticSelection() => ApplyDueSelection(autoSelect.IsChecked);

    private void SelectDueRowsForShortcut()
    {
        dues.EndEdit();
        int count = ApplyDueSelection(true, preserveSelectedAmounts: true);
        status.Text = count > 0 ? $"{count:N0} due row(s) selected." : "No due rows available to select.";
    }

    private int ApplyDueSelection(bool select, bool preserveSelectedAmounts = false)
    {
        int count = 0;
        updatingDues = true;
        try
        {
            foreach (var row in dues.Rows)
            {
                if (row.Tag is not FeeRow fee)
                    continue;
                decimal balance = Amount(fee, "Balance");
                if (!preserveSelectedAmounts || !Equals(row.Cells["Pay"].Value, true) || balance <= 0)
                    SelectDue(row, fee, select);
                if (Equals(row.Cells["Pay"].Value, true)) count++;
                row.Cells["BalanceAfter"].Value = Math.Max(0, Amount(fee, "Balance") - PayingAmount(row));
            }
        }
        finally
        {
            updatingDues = false;
        }
        UpdateSelectedTotal();
        return count;
    }

    private static decimal PayingAmount(GridViewRowInfo row) =>
        decimal.TryParse(Convert.ToString(row.Cells["PayingAmount"].Value, CultureInfo.CurrentCulture),
            out decimal value) ? value : 0;

    private void UpdateSelectedTotal()
    {
        decimal total = dues.Rows.Where(row => Equals(row.Cells["Pay"].Value, true)).Sum(PayingAmount) + fine.Value;
        var records = dues.Rows.Select(row => row.Tag).OfType<FeeRow>().ToArray();
        outstanding.Text = $"Total due: ₹{records.Sum(row => Math.Max(0, Amount(row, "Balance"))):N2}";
        totalConcession.Text = $"Concession: ₹{records.Sum(row => Amount(row, "Concession")):N2}";
        selectedTotal.Text = $"Amount to pay: ₹{total:N2}";
    }

    private void ResetPayment()
    {
        updatingDues = true;
        try
        {
            foreach (var row in dues.Rows)
            {
                row.Cells["Pay"].Value = false;
                row.Cells["PayingAmount"].Value = 0m;
                row.Cells["BalanceAfter"].Value = row.Tag is FeeRow fee ? Math.Max(0, Amount(fee, "Balance")) : 0m;
            }
            paymentDate.Value = paymentTime.Value = DateTime.Now;
            paidBy.Clear();
            mode.SelectedIndex = 0;
            ack.Clear();
            remarks.Clear();
            fine.Value = 0;
        }
        finally
        {
            updatingDues = false;
        }
        UpdateSelectedTotal();
    }

    private void ClearClick(object? sender, EventArgs e)
    {
        autoSelect.IsChecked = false;
        ResetPayment();
    }

    private async void ProcessClick(object? sender, EventArgs e) =>
        await RunAsync(() => ProcessAsync(Confirm, OpenPaymentReceipt), showError: true);

    private async Task ProcessAsync(Func<string, bool> confirmPayment, Action<FeeRow> openReceipt)
    {
        dues.EndEdit();
        var current = activeStudent ?? throw new InvalidOperationException("Select a student first.");
        if (paymentNeedsReview)
            throw new InvalidOperationException("Verify the previous payment in history before collecting again.");

        var selected = new List<(string Type, decimal Amount)>();
        foreach (var row in dues.Rows.Where(row => Equals(row.Cells["Pay"].Value, true)))
        {
            if (row.Tag is not FeeRow fee)
                continue;
            decimal balance = Amount(fee, "Balance");
            decimal paying = PayingAmount(row);
            string type = Value(fee, "FeeType");
            if (paying <= 0 || paying > balance)
                throw new InvalidOperationException($"Enter a positive amount within the balance for {type}.");
            selected.Add((type, paying));
        }

        decimal fineAmount = fine.Value;
        string currentMode = Selected(mode);
        decimal total = selected.Sum(item => item.Amount) + fineAmount;
        if (total <= 0)
            throw new InvalidOperationException("Tick Pay next to a fee in Fee Dues, or enter a late fee, before processing the payment.");
        if (currentMode != "Cash" && string.IsNullOrWhiteSpace(ack.Text))
        {
            status.Text = "Enter the acknowledgement or UTR number.";
            return;
        }
        string review = $"{Value(current, "name")} ({Value(current, "stud_id")})\r\n\r\n"
            + string.Join("\r\n", selected.Select(item => $"{item.Type}: ₹{item.Amount:N2}"))
            + (fineAmount > 0 ? $"\r\nLate fee: ₹{fineAmount:N2}" : "")
            + $"\r\n\r\nCollect ₹{total:N2} via {currentMode}"
            + (currentMode == "Cash" ? "." : $" ({ack.Text.Trim()}).");
        if (!confirmPayment(review))
        {
            status.Text = "Payment cancelled.";
            return;
        }

        status.Text = "Recording payment…";
        FeeRow result;
        try
        {
            result = await service.ProcessPaymentAsync(current, year, paymentDate.Value, paymentTime.Value,
                paidBy.Text, currentMode, ack.Text, remarks.Text, fineAmount, selected);
        }
        catch (FeePaymentCommitException)
        {
            paymentNeedsReview = true;
            ResetPayment();
            throw;
        }

        ResetPayment();
        activeStudent = null;
        int number;
        try
        {
            number = Id(result, "receipt_no");
        }
        catch (InvalidOperationException)
        {
            paymentNeedsReview = true;
            throw new InvalidOperationException("Payment returned without a receipt number. Verify payment history before collecting again.");
        }

        string paymentStatus = $"Payment saved. Receipt #{number}.";
        status.Text = paymentStatus;
        receiptNumber.Value = number;
        try
        {
            await LoadLedgerAsync(Value(current, "stud_id"));
        }
        catch (Exception error) when (IsExpectedError(error))
        {
            paymentStatus += $" Fee dues could not be refreshed. {error.Message}";
        }

        try
        {
            var receipt = await service.GetReceiptAsync(number, year);
            status.Text = paymentStatus;
            openReceipt(receipt);
        }
        catch (Exception error) when (IsExpectedError(error))
        {
            paymentStatus += $" Reopen the receipt from Receipt Tools. {error.Message}";
        }
        status.Text = paymentStatus;
    }

    private async Task ShowReceiptAsync(int number)
    {
        var receipt = await service.GetReceiptAsync(number, year);
        OpenPaymentReceipt(receipt);
    }

    private void OpenPaymentReceipt(FeeRow receipt)
    {
        using var preview = new FeeReceipt(receipt);
        preview.ShowDialog(MdiParent ?? this);
    }

    private async void ReprintClick(object? sender, EventArgs e) =>
        await RunAsync(() => ShowReceiptAsync((int)receiptNumber.Value));

    private async void HistoryDoubleClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.Tag is FeeRow row)
            await RunAsync(() => ShowReceiptAsync(Id(row, "Fee_Reciept_No")));
    }

    private async void ViewHistoryClick(object? sender, EventArgs e) =>
        await RunAsync(() => ShowReceiptAsync(Id(RequireRow(history), "Fee_Reciept_No")));

    private async void PrintHistoryClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var receipt = await service.GetReceiptAsync(Id(RequireRow(history), "Fee_Reciept_No"), year);
        using var preview = new FeeReceipt(receipt);
        preview.Print(this);
    });

    private void ReportsClick(object? sender, EventArgs e)
    {
        using var reports = new FeeReports();
        reports.ShowDialog(this);
    }

    private bool Confirm(string message) => MessageBox.Show(MdiParent ?? this, message, Text, MessageBoxButtons.YesNo,
        MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
}
