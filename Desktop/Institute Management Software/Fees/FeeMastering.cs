using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using static Institute_Management_Software.FeeUi;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

public sealed partial class FeeMastering : RadForm
{
    private FeeService service = null!;
    private string[] courses = [];
    private string currentYear = "";
    private bool busy;
    private bool allClasses;
    private FeeRow[] feeRows = [];
    private readonly Dictionary<int, (decimal Original, decimal Amount)> pendingAmounts = new();
    private bool renderingFeeRows;
    private FeeRow[] students = [];
    private FeeRow? editingFee;
    private FeeRow? editingConcession;
    private bool canApprove;
    private bool loadingConcessionTerms;
    private string approverUsername = "";

    public FeeMastering()
    {
        InitializeComponent();
        feeGrid.CellValueChanged += FeeAmountChanged;
        SetOptions(applyMode, ["Selected Class Only", "All Classes"], selected: "All Classes");
        SetOptions(frequency, ["Per Academic Year"]);
        txFrom.Value = txTo.Value = DateTime.Today;
        txDateFilter.ToggleStateChanged += (_, _) => UpdateTransactionDateFields();
        UpdateTransactionDateFields();
        ResetFee();
        ResetConcession();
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
            currentYear = Value(metadata, "current_academic_year");
            canApprove = IsTrue(metadata, "can_approve_concessions");
            approverUsername = Value(metadata, "username");
            courses = Options(metadata, "courses");
            var years = Options(metadata, "academic_years");
            foreach (var list in new[] { feeYear, txYear, ccYear })
                SetOptions(list, years, "Select academic year", currentYear);
            SetOptions(feeCourse, courses, "Select class");
            SetOptions(txCourse, courses, "All classes");
            SetOptions(ccCourse, courses, "Select class");
            SetOptions(seat, Options(metadata, "seat_types"), selected: "ALL");
            SetOptions(ccSection, [], "Select section");
            SetOptions(ccType, [], "Select fee type");
            SetStudents(ccStudent, [], "");
            await LoadFeeTypesAsync();
        }, initializing: true);
    }

    private async Task RunAsync(Func<Task> action, bool initializing = false)
    {
        if (busy || (!initializing && service == null))
            return;
        busy = true;
        masterTabs.Enabled = false;
        try
        {
            await action();
        }
        catch (Exception error) when (IsExpectedError(error))
        {
            status.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) masterTabs.Enabled = true;
            busy = false;
        }
    }

    private async Task ReloadAsync(Func<Task> reload, string message)
    {
        try
        {
            await reload();
            status.Text = message;
        }
        catch (Exception error) when (IsExpectedError(error))
        {
            status.Text = $"{message} Refresh failed. {error.Message}";
        }
    }

    private void FeeClosing(object? sender, FormClosingEventArgs e)
    {
        if (busy) { e.Cancel = true; return; }
        feeGrid.EndEdit();
        if (pendingAmounts.Count > 0)
            e.Cancel = !Confirm("Discard the unsaved fee amount changes?");
    }

    private void FeeResize(object? sender, EventArgs e)
    {
        int width = ClientSize.Width - (ClientSize.Height < 790 ? SystemInformation.VerticalScrollBarWidth : 0);
        int height = ClientSize.Height - (ClientSize.Width < 1284 ? SystemInformation.HorizontalScrollBarHeight : 0);
        canvas.Size = new Size(Math.Max(1284, width), Math.Max(790, height));
    }
    private void TabChanged(object? sender, EventArgs e)
    {
        if (!busy && service != null)
            status.Text = "Choose filters to load the corresponding fee records.";
    }

    private async void ApplyModeChanged(object? sender, EventArgs e)
    {
        bool all = Selected(applyMode) == "All Classes";
        feeCourse.Enabled = editingFee == null && !all;
        if (ReferenceEquals(sender, applyMode)) await RunAsync(LoadFeeTypesAsync);
    }

    private async void MasterScopeChanged(object? sender, EventArgs e) => await RunAsync(LoadFeeTypesAsync);
    private async void RefreshFeeClick(object? sender, EventArgs e) => await RunAsync(LoadFeeTypesAsync);

    private async Task LoadFeeTypesAsync()
    {
        bool all = Selected(applyMode) == "All Classes";
        string course = all ? "" : Selected(feeCourse);
        string year = Selected(feeYear);
        if (year.Length == 0 || (!all && course.Length == 0))
        {
            feeRows = [];
            RenderFeeTypes();
            status.Text = year.Length == 0 ? "Select an academic year." : "Select a class to view fee types.";
            return;
        }

        feeRows = await service.GetStructureAsync(course, year);
        if (IsDisposed) return;
        RenderFeeTypes();
        status.Text = $"{feeRows.Length:N0} fee types loaded.";
    }

    private void RenderFeeTypes()
    {
        string query = feeSearch.Text.Trim();
        var rows = feeRows.Where(row => new[] { "Type", "StudSeatType", "Course" }.Any(key =>
            Value(row, key).IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0)).ToArray();
        renderingFeeRows = true;
        try
        {
            ShowRows(feeGrid, rows);
            foreach (var row in feeGrid.Rows)
                if (row.Tag is FeeRow data && pendingAmounts.TryGetValue(Id(data, "ID"), out var pending))
                    row.Cells["Amount"].Value = pending.Amount;
        }
        finally { renderingFeeRows = false; }
        feeCount.Text = $"Fee Types ({rows.Length:N0})";
    }

    private void FeeSearchChanged(object? sender, EventArgs e) => RenderFeeTypes();
    private void FilterClick(object? sender, EventArgs e)
    {
        feeGrid.ShowFilteringRow = !feeGrid.ShowFilteringRow;
        if (!feeGrid.ShowFilteringRow) feeGrid.FilterDescriptors.Clear();
    }

    private void ResetFee()
    {
        editingFee = null;
        feeName.ReadOnly = false;
        applyMode.Enabled = feeYear.Enabled = seat.Enabled = addFee.Enabled = true;
        updateFee.Enabled = false;
        ApplyModeChanged(null, EventArgs.Empty);
        feeName.Clear();
        feeAmount.Value = 0;
        installments.Value = 1;
        addDue.IsChecked = true;
    }

    private void CancelFeeClick(object? sender, EventArgs e)
    {
        feeGrid.CancelEdit();
        pendingAmounts.Clear();
        ResetFee();
        RenderFeeTypes();
    }

    private void FeeAmountChanged(object? sender, GridViewCellEventArgs e)
    {
        if (renderingFeeRows || e.Column?.Name != "Amount" || e.Row?.Tag is not FeeRow data) return;
        int id = Id(data, "ID");
        decimal original = Amount(data, "Amount");
        decimal amount = Convert.ToDecimal(e.Row.Cells["Amount"].Value);
        if (amount == original) pendingAmounts.Remove(id);
        else pendingAmounts[id] = (original, amount);
        status.Text = pendingAmounts.Count == 0 ? "No unsaved amount changes."
            : $"{pendingAmounts.Count:N0} fee amount change(s). Click Save to apply.";
    }

    private async void SaveFeeClick(object? sender, EventArgs e)
    {
        feeGrid.EndEdit();
        if (pendingAmounts.Count == 0)
        {
            status.Text = "Edit an Amount cell, then click Save. Use Add Fee Type or Update for the form above.";
            return;
        }
        await RunAsync(async () =>
        {
            var changes = pendingAmounts.Select(entry => (entry.Key, entry.Value.Original, entry.Value.Amount)).ToArray();
            var result = await service.UpdateStructureAmountsAsync(changes);
            pendingAmounts.Clear();
            ResetFee();
            await ReloadAsync(LoadFeeTypesAsync, Value(result, "message"));
        });
    }
    private async void AddFeeClick(object? sender, EventArgs e) => await RunAsync(AddFeeAsync);
    private async void UpdateFeeClick(object? sender, EventArgs e) => await RunAsync(UpdateFeeAsync);

    private async Task AddFeeAsync()
    {
        string year = Selected(feeYear);
        var result = Selected(applyMode) == "All Classes"
            ? await service.AddStructureForClassesAsync(courses, year, feeName.Text, Selected(seat), feeAmount.Value,
                addDue.IsChecked, (int)installments.Value)
            : await service.AddStructureAsync(Selected(feeCourse), year, feeName.Text, Selected(seat), feeAmount.Value,
                addDue.IsChecked, (int)installments.Value);
        var failed = Rows(result, "failed");
        string message = Value(result, "message");
        if (failed.Length > 0)
            message += " Failed classes: " + string.Join(", ", failed.Select(row => Value(row, "course")))
                + $". {Value(failed[0], "error")}";
        bool added = Selected(applyMode) != "All Classes" || failed.Length < courses.Distinct().Count();
        if (added)
        {
            feeSearch.Clear();
            feeGrid.FilterDescriptors.Clear();
            ResetFee();
        }
        await ReloadAsync(LoadFeeTypesAsync, message);
    }

    private async Task UpdateFeeAsync()
    {
        var row = editingFee ?? throw new InvalidOperationException("Select Edit before updating a fee type.");
        var result = await service.UpdateStructureAsync(Value(row, "Course"), Value(row, "AcademicYear"), Value(row, "Type"),
            Seat(row), feeAmount.Value, addDue.IsChecked, (int)installments.Value);
        ResetFee();
        await ReloadAsync(LoadFeeTypesAsync, Value(result, "message"));
    }

    private static string Seat(FeeRow row) => Value(row, "StudSeatType") is { Length: > 0 } value ? value : "ALL";

    private async void EditFeeClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        editingFee = RequireRow(feeGrid);
        PopulateFee(editingFee);
        feeName.ReadOnly = true;
        applyMode.Enabled = feeYear.Enabled = feeCourse.Enabled = seat.Enabled = addFee.Enabled = false;
        updateFee.Enabled = true;
        status.Text = "Update the amount, installment count or Add to Due for the selected fee type.";
        return Task.CompletedTask;
    });

    private void FeeDoubleClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo && e.Column?.Name != "Amount")
            EditFeeClick(sender, e);
    }

    private async void DuplicateFeeClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var row = RequireRow(feeGrid);
        ResetFee();
        applyMode.SelectedIndex = 0;
        SetOptions(feeYear, feeYear.Items.Select(item => item.Value as string ?? "").ToArray(),
            "Select academic year", Value(row, "AcademicYear"));
        SetOptions(feeCourse, courses, "Select class", Value(row, "Course"));
        PopulateFee(row);
        feeName.SelectAll();
        await LoadFeeTypesAsync();
        status.Text = "Enter a new fee type name, then select Add Fee Type.";
    });

    private void PopulateFee(FeeRow row)
    {
        feeName.Text = Value(row, "Type");
        feeAmount.Value = Math.Max(0, Amount(row, "Amount"));
        installments.Value = Math.Min(24, Math.Max(1, Amount(row, "Installments")));
        addDue.IsChecked = string.Equals(Value(row, "AddToDue"), "true", StringComparison.OrdinalIgnoreCase)
            || Amount(row, "AddToDue") != 0;
        var item = seat.Items.FirstOrDefault(option => Equals(option.Value, Seat(row)));
        if (item != null)
            seat.SelectedItem = item;
    }

    private async void DeleteFeeClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var row = RequireRow(feeGrid);
        if (!Confirm($"Delete {Value(row, "Type")} for {Value(row, "Course")} in {Value(row, "AcademicYear")}? "
            + "This covers all seat types and deletes the related student fee assignments, account entries and payment transactions."))
            return;
        await service.DeleteStructureAsync(Value(row, "Course"), Value(row, "AcademicYear"), Value(row, "Type"));
        ResetFee();
        await ReloadAsync(LoadFeeTypesAsync, "Fee type deleted.");
    });

    private void UpdateTransactionDateFields() => txFrom.Enabled = txTo.Enabled = txDateFilter.IsChecked;

    private async Task LoadTransactionsAsync()
    {
        var rows = await service.GetTransactionsAsync(Selected(txYear), Selected(txCourse), txStudent.Text,
            txDateFilter.IsChecked ? txFrom.Value : null, txDateFilter.IsChecked ? txTo.Value : null);
        ShowRows(txGrid, rows);
        txCount.Text = $"Fee Transactions ({rows.Length:N0})";
        status.Text = $"{rows.Length:N0} transactions loaded.";
    }

    private async void LoadTxClick(object? sender, EventArgs e) => await RunAsync(LoadTransactionsAsync);
    private async void EditTxClick(object? sender, EventArgs e) => await RunAsync(() =>
        EditRecordAsync(txGrid, true, LoadTransactionsAsync));
    private void TxDoubleClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo)
            EditTxClick(sender, e);
    }

    private async void DeleteTxClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var row = RequireRow(txGrid);
        if (!Confirm($"Delete this payment transaction for {Value(row, "ST_Name")}?"))
            return;
        await service.DeleteTransactionAsync(Id(row, "ID"));
        await ReloadAsync(LoadTransactionsAsync, "Transaction deleted.");
    });

    private async Task EditRecordAsync(RadGridView grid, bool transaction, Func<Task> reload)
    {
        var row = RequireRow(grid);
        var filters = await service.GetDependentFiltersAsync(Value(row, "Course"), Value(row, "AcademicYear"));
        using var editor = new FeeRowEdit(service, row, transaction, Options(filters, "fee_types"));
        if (editor.ShowDialog(this) == DialogResult.OK)
            await ReloadAsync(reload, "Changes saved.");
    }

    private async void CcCourseChanged(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        ResetConcession();
        students = [];
        SetStudents(ccStudent, [], "");
        SetOptions(ccSection, [], "Select section");
        SetOptions(ccType, [], "Select fee type");
        ccGrid.Rows.Clear();
        sfGrid.Rows.Clear();
        string course = Selected(ccCourse);
        if (course.Length == 0)
            return;
        var filters = await service.GetDependentFiltersAsync(course, Selected(ccYear));
        SetOptions(ccSection, Options(filters, "sections"), "Select section");
        SetOptions(ccType, Options(filters, "fee_types"), "Select fee type");
    });

    private void CcYearChanged(object? sender, EventArgs e) => CcCourseChanged(sender, e);
    private async void CcSectionChanged(object? sender, EventArgs e) => await RunAsync(LoadStudentsAsync);

    private async Task LoadStudentsAsync()
    {
        students = [];
        SetStudents(ccStudent, [], "");
        string section = Selected(ccSection);
        if (section.Length > 0)
            students = await service.GetStudentsAsync(Selected(ccCourse), section);
        SetStudents(ccStudent, students, ccSearch.Text);
    }

    private async void LookupClick(object? sender, EventArgs e)
    {
        await RunAsync(LoadStudentsAsync);
        if (!IsDisposed && ccStudent.EditorControl.Rows.Count > 1)
            ccStudent.MultiColumnComboBoxElement.ShowPopup();
    }

    private void CcSearchChanged(object? sender, EventArgs e)
    {
        if (editingConcession == null)
            SetStudents(ccStudent, students, ccSearch.Text);
    }

    private void CcStudentChanged(object? sender, EventArgs e)
    {
        if (editingConcession == null)
            studentCard.Text = Selected(ccStudent) is { Length: > 0 } id
                ? $"{id} - {ccStudent.Text}" : "Select a student";
    }

    private void ResetConcession()
    {
        editingConcession = null;
        ccSearch.Enabled = lookup.Enabled = ccStudent.Enabled = ccCourse.Enabled = ccSection.Enabled =
            ccYear.Enabled = ccType.Enabled = saveCc.Enabled = true;
        updateCc.Enabled = false;
        ccAmount.Value = 0;
        ccReason.Clear();
        ccReference.Clear();
        LoadConcessionTerms(null);
        CcStudentChanged(null, EventArgs.Empty);
    }

    private static bool IsTrue(FeeRow row, string key) =>
        Value(row, key).Equals("true", StringComparison.OrdinalIgnoreCase) || Amount(row, key) != 0;

    private void LoadConcessionTerms(FeeRow? row)
    {
        loadingConcessionTerms = true;
        try
        {
            bool isPercentage = row != null && Value(row, "ConcessionMode") == "percentage";
            percentage.IsChecked = isPercentage;
            fixedAmount.IsChecked = !isPercentage;
            UpdateConcessionMode();
            if (row != null)
                ccAmount.Value = Math.Min(ccAmount.Maximum, Math.Max(0, Amount(row,
                    row.ContainsKey("ConcessionValue") ? "ConcessionValue" : "Amount")));

            SetDate(validFrom, row, "ValidFrom");
            SetDate(validTo, row, "ValidTo");
            approvalRequired.IsChecked = row != null && IsTrue(row, "ApprovalRequired");
            approvalRequired.Enabled = !approvalRequired.IsChecked;
            UpdateApprovalOptions();
        }
        finally
        {
            loadingConcessionTerms = false;
        }
    }

    private static void SetDate(RadDateTimePicker picker, FeeRow? row, string field)
    {
        if (row != null && DateTime.TryParse(Value(row, field), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var date))
        {
            picker.Value = date;
            picker.Checked = true;
        }
        else
        {
            picker.Value = DateTime.Today;
            picker.Checked = false;
        }
    }

    private void ConcessionModeChanged(object? sender, EventArgs e)
    {
        if (!loadingConcessionTerms)
            UpdateConcessionMode();
    }

    private void UpdateConcessionMode()
    {
        ccAmountLabel.Text = percentage.IsChecked ? "Concession value (%)" : "Concession value (₹)";
        ccAmount.Maximum = percentage.IsChecked ? 100m : 1_000_000_000m;
    }

    private void ApprovalRequiredChanged(object? sender, EventArgs e)
    {
        if (!loadingConcessionTerms)
            UpdateApprovalOptions();
    }

    private void UpdateApprovalOptions()
    {
        string existing = editingConcession == null ? "" : Value(editingConcession, "ApprovalStatus");
        string selected = existing switch { "approved" => "Approved", "rejected" => "Rejected", _ => "Pending" };
        if (approvalRequired.IsChecked)
            SetOptions(approvalStatus, ["Pending", "Approved", "Rejected"], selected: selected);
        else
            SetOptions(approvalStatus, ["Automatic"]);
        approvalStatus.Enabled = approvalRequired.IsChecked && canApprove;
        ApprovalStatusChanged(null, EventArgs.Empty);
    }

    private void ApprovalStatusChanged(object? sender, EventArgs e)
    {
        string existing = editingConcession == null ? "" : Value(editingConcession, "ApprovedBy");
        string name = Selected(approvalStatus) == "Approved"
            ? (existing.Length > 0 ? existing : approverUsername) : "";
        SetOptions(approvedBy, name.Length > 0 ? [name] : [], "—", name);
    }

    private FeeRow ConcessionTerms()
    {
        string selected = Selected(approvalStatus).ToLowerInvariant();
        string? decision = canApprove && approvalRequired.IsChecked
            && (editingConcession == null || selected != Value(editingConcession, "ApprovalStatus"))
                ? selected : null;
        return FeeService.Concession(ccAmount.Value, percentage.IsChecked, ccReason.Text, ccReference.Text,
            validFrom.Checked ? validFrom.Value : null, validTo.Checked ? validTo.Value : null,
            approvalRequired.IsChecked, decision);
    }

    private static string SavedConcessionStatus(FeeRow result) => Value(result, "approval_status") switch
    {
        "pending" => "Concession saved and awaiting administrator approval.",
        "rejected" => "Concession rejected.",
        _ => "Concession saved."
    };

    private void CancelCcClick(object? sender, EventArgs e) => ResetConcession();

    private async void SaveCcClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var result = await service.AddConcessionAsync(Selected(ccStudent), Selected(ccCourse), Selected(ccYear),
            Selected(ccType), ConcessionTerms());
        allClasses = false;
        ResetConcession();
        await ReloadAsync(LoadConcessionsAsync, SavedConcessionStatus(result));
    });

    private async void UpdateCcClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var row = editingConcession ?? throw new InvalidOperationException("Select Edit before updating a concession.");
        var result = await service.UpdateConcessionAsync(Id(row, "id"), ConcessionTerms());
        ResetConcession();
        await ReloadAsync(LoadConcessionsAsync, SavedConcessionStatus(result));
    });

    private async void EditCcClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        var row = RequireRow(ccGrid);
        editingConcession = row;
        ccSearch.Enabled = lookup.Enabled = ccStudent.Enabled = ccCourse.Enabled = ccSection.Enabled =
            ccYear.Enabled = ccType.Enabled = saveCc.Enabled = false;
        updateCc.Enabled = true;
        studentCard.Text = $"{Value(row, "Stud_ID")} - {Value(row, "Stud_Name")}";
        LoadConcessionTerms(row);
        ccReason.Text = Value(row, "Remarks1");
        ccReference.Text = Value(row, "Remarks2");
        status.Text = $"Editing {Value(row, "Feetype")} for {studentCard.Text}.";
        return Task.CompletedTask;
    });

    private void CcDoubleClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo)
            EditCcClick(sender, e);
    }

    private async void DeleteCcClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        var row = RequireRow(ccGrid);
        if (!Confirm($"Delete the {Value(row, "Feetype")} concession for {Value(row, "Stud_Name")}?"))
            return;
        await service.DeleteConcessionAsync(Id(row, "id"));
        ResetConcession();
        await ReloadAsync(LoadConcessionsAsync, "Concession deleted.");
    });

    private async void LoadClassClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        allClasses = false;
        await LoadConcessionsAsync();
    });

    private async void LoadAllClick(object? sender, EventArgs e) => await RunAsync(async () =>
    {
        allClasses = true;
        await LoadConcessionsAsync();
    });

    private async Task LoadConcessionsAsync()
    {
        string year = Selected(ccYear);
        if (year.Length == 0)
            throw new InvalidOperationException("Academic year is required for concession lookup.");
        string course = Selected(ccCourse);
        if (!allClasses && course.Length == 0)
            throw new InvalidOperationException("Select a class first.");
        var rows = allClasses
            ? await service.GetConcessionsAsync(year)
            : await service.GetConcessionsAsync(year, course, Selected(ccSection));
        ShowRows(ccGrid, rows);
        status.Text = $"{rows.Length:N0} concessions loaded.";
    }

    private async Task LoadStudentFeesAsync()
    {
        string year = Selected(ccYear);
        if (year.Length == 0)
            throw new InvalidOperationException("Academic year is required for student fee lookup.");
        var rows = await service.GetStudentFeesAsync(year, Selected(ccCourse), Selected(ccSection),
            Selected(ccStudent), Selected(ccType));
        ShowRows(sfGrid, rows);
        status.Text = $"{rows.Length:N0} individual student fees loaded.";
    }

    private async void LoadStudentFeesClick(object? sender, EventArgs e) => await RunAsync(LoadStudentFeesAsync);
    private async void EditStudentFeeClick(object? sender, EventArgs e) => await RunAsync(() =>
        EditRecordAsync(sfGrid, false, LoadStudentFeesAsync));
    private void SfDoubleClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row is GridViewDataRowInfo)
            EditStudentFeeClick(sender, e);
    }

    private async void ExportClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        if (masterTabs.SelectedPage == typePage)
            ExportGrid(this, feeGrid, "Fee Types");
        else if (masterTabs.SelectedPage == transactionPage)
            ExportGrid(this, txGrid, "Fee Transactions");
        else
            ExportGrid(this, ccGrid, "Fee Concessions");
        return Task.CompletedTask;
    });

    private async void PrintClick(object? sender, EventArgs e) => await RunAsync(() =>
    {
        var rows = ccGrid.ChildRows.OfType<GridViewDataRowInfo>().Select(row => row.Tag).OfType<FeeRow>().ToArray();
        if (rows.Length == 0)
            throw new InvalidOperationException("Load concessions before printing.");
        string text = "Fee Concessions\r\n\r\n" + string.Join("\r\n", rows.Select(row =>
            $"{Value(row, "Stud_ID")}  {Value(row, "Stud_Name")}  {Value(row, "Feetype")}  ₹{Amount(row, "Amount"):N2}  {Value(row, "AcademicYear")}"));
        PrintText(this, "Fee Concessions", text);
        return Task.CompletedTask;
    });

    private bool Confirm(string message) => MessageBox.Show(this, message, Text, MessageBoxButtons.YesNo,
        MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
}
