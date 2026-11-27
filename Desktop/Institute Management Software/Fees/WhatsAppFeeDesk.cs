using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using static Institute_Management_Software.FeeUi;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

public sealed partial class WhatsAppFeeDesk : RadForm
{
    private FeeService? fees;
    private string year = "", course = "", section = "";
    private string[] courses = [], sections = [];
    private FeeRow[] students = [];
    private int step, transactionCount;
    private decimal balance;
    private bool busy, paymentMode, hasLedger;

    public WhatsAppFeeDesk() => InitializeComponent();

    private async void DeskShown(object? sender, EventArgs e) => await RunAsync(LoadClassesAsync);
    private async void BrowseBack(object? sender, EventArgs e) => await MoveAsync(Math.Max(0, step - 1));
    private async void ClassesClick(object? sender, EventArgs e) => await MoveAsync(0);
    private async void SectionsClick(object? sender, EventArgs e) => await MoveAsync(1);
    private async void StudentsClick(object? sender, EventArgs e) => await MoveAsync(2);
    private void CloseClick(object? sender, EventArgs e) => Close();
    private void ReportsClick(object? sender, EventArgs e) => (MdiParent as MainWindow)?.OpenPage(typeof(FeeReports));
    private void PaymentClick(object? sender, EventArgs e) => (MdiParent as MainWindow)?.OpenPage(typeof(FeePayment));
    private void ReportModeClick(object? sender, EventArgs e) { paymentMode = false; ShowMode(); }
    private void PaymentModeClick(object? sender, EventArgs e) { paymentMode = true; ShowMode(); }
    private void DeskClosing(object? sender, FormClosingEventArgs e) => e.Cancel = busy;
    private void DeskClosed(object? sender, FormClosedEventArgs e) => SetPhoto(null);

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        directory.Enabled = refresh.Enabled = false;
        try { await action(); }
        catch (Exception error) when (IsExpectedError(error)) { status.Text = error.Message; }
        finally
        {
            directory.Enabled = refresh.Enabled = true;
            busy = false;
            back.Enabled = step > 0;
            sectionsButton.Enabled = course.Length > 0;
            studentsButton.Enabled = section.Length > 0;
        }
    }

    private async Task LoadClassesAsync()
    {
        fees ??= await FeeService.OpenLocalAsync(DatabaseSettings.Load());
        var metadata = await fees.GetMetadataAsync();
        year = Value(metadata, "current_academic_year");
        courses = Options(metadata, "courses");
        yearBadge.Text = year.Length > 0 ? $"AY {year}" : "Set the current academic year in Administration.";
        await EnterStepAsync(0);
    }

    private async Task MoveAsync(int target)
    {
        if (fees is null) return;
        await RunAsync(() => EnterStepAsync(target));
    }

    private async Task EnterStepAsync(int target)
    {
        ClearLedger();
        if (target == 1)
            sections = Options(await fees!.GetDependentFiltersAsync(course, year), "sections");
        else if (target == 2)
            students = await fees!.GetStudentsAsync(course, section);
        step = target;
        stepTitle.Text = target == 0 ? "Classes" : target == 1 ? "Sections" : "Students";
        search.NullText = $"Search {stepTitle.Text.ToLowerInvariant()}";
        search.Clear();
        RenderDirectory();
    }

    private void SearchChanged(object? sender, EventArgs e)
    {
        if (busy) return;
        if (step == 2) ClearLedger();
        RenderDirectory();
    }

    private void RenderDirectory()
    {
        string term = search.Text.Trim();
        directoryList.Rows.Clear();
        directoryList.Visible = step != 2;
        student.Visible = step == 2;
        if (step == 2)
        {
            bool wasBusy = busy;
            busy = true;
            try
            {
                SetStudents(student, students.Where(row => term.Length == 0 ||
                    new[] { "Stud_ID", "Stud_Name", "Father_Name", "AdmnNo", "MobileNumber" }.Any(field =>
                        Value(row, field).IndexOf(term, StringComparison.CurrentCultureIgnoreCase) >= 0)), "");
            }
            finally { busy = wasBusy; }
            status.Text = student.EditorControl.Rows.Count == 0 ? "No students found." : "Select a student.";
            return;
        }

        foreach (string item in (step == 0 ? courses : sections).Where(item =>
            item.IndexOf(term, StringComparison.CurrentCultureIgnoreCase) >= 0))
            directoryList.Rows.Add(item);
        status.Text = directoryList.Rows.Count == 0 ? $"No {stepTitle.Text.ToLowerInvariant()} found." : $"Select a {(step == 0 ? "class" : "section")}.";
    }

    private async void DirectorySelected(object? sender, GridViewCellEventArgs e)
    {
        if (busy || fees is null || e.Row is not GridViewDataRowInfo current) return;
        string name = Convert.ToString(current.Cells[0].Value) ?? "";
        if (name.Length == 0) return;
        if (step == 0) { course = name; section = ""; await MoveAsync(1); }
        else if (step == 1) { section = name; await MoveAsync(2); }
    }

    private async void StudentChanged(object? sender, EventArgs e)
    {
        if (!busy) await RunAsync(() => LoadLedgerAsync(Selected(student)));
    }

    private async void RefreshClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        if (step == 0) { await LoadClassesAsync(); return; }
        string id = Selected(student);
        await EnterStepAsync(step);
        if (step == 2 && id.Length > 0)
        {
            student.SelectedValue = id;
            await LoadLedgerAsync(Selected(student));
        }
    });

    private async Task LoadLedgerAsync(string id)
    {
        ClearLedger();
        if (id.Length == 0 || year.Length == 0) return;
        status.Text = "Loading fee transactions…";
        var data = await fees!.GetLedgerAsync(id, year);
        var identity = Record(data, "student");
        var heads = Rows(data, "fee_data");
        var payments = Rows(data, "transaction_history");
        foreach (var payment in payments)
        {
            if (Value(payment, "Payment_Mode").Length == 0) payment["Payment_Mode"] = Value(payment, "PaidBy");
            if (Value(payment, "Fee_Reciept_No").Length == 0) payment["Fee_Reciept_No"] = Value(payment, "ID");
        }
        ShowRows(ledger, heads);
        ShowRows(transactions, payments);
        balance = heads.Sum(row => Amount(row, "Balance"));
        totals.Text = $"Total fee  ₹{heads.Sum(row => Amount(row, "TotalFee")):N2}    Paid  ₹{heads.Sum(row => Amount(row, "Paid")):N2}    " +
            $"Concession  ₹{heads.Sum(row => Amount(row, "Concession")):N2}    Balance  ₹{balance:N2}";
        title.Text = Value(identity, "name");
        context.Text = $"{course} · {section} · Student ID {id}";
        transactionCount = payments.Length;
        hasLedger = true;
        ShowMode();
        status.Text = heads.Length == 0 ? "No fee heads found for this student." : "";
        SetPhoto(StudentPhotoImage.Decode(await fees.GetStudentPhotoAsync(id)));
    }

    private void SetPhoto(Image? image)
    {
        var previous = photo.Image;
        photo.Image = image;
        previous?.Dispose();
    }

    private void ClearLedger()
    {
        hasLedger = false;
        title.Text = "Fee Reports and Fee Payment";
        context.Text = "Choose class, section, and student to check fee transactions.";
        totals.Text = "";
        ledger.Rows.Clear();
        transactions.Rows.Clear();
        SetPhoto(null);
        ShowMode();
    }

    private void ShowMode()
    {
        reportMode.IsChecked = !paymentMode;
        paymentCheck.IsChecked = paymentMode;
        modeNote.Text = !hasLedger ? "" : paymentMode
            ? balance > 0 ? $"Fee Payment Check · Balance due is ₹{balance:N2}. Existing Fee Payment can collect against this ledger."
                : "Fee Payment Check · No balance due is showing for this academic year."
            : $"Fee Report Check · Showing fee report ledger and {transactionCount:N0} transaction(s).";
    }
}
