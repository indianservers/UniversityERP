using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FaceAttendanceViewer : RadForm
{
    private FaceAttendanceViewerData.ShiftRules shiftRules = FaceAttendanceViewerData.ShiftRules.Default;
    private DataTable devices = new();
    private int faceRegistryCount;
    private (DateTime? UserSync, DateTime? DeviceActivity) syncTimes;
    private DataTable workflow = new();
    private DataTable payrollRules = new();
    private FaceAttendanceViewerData.Filter? loadedFilter;
    private string correctionKey = "";
    private DateTime correctionScanTime;
    private bool duplicateRefreshPending;
    private bool auditRefreshPending;

    private async void RefreshFaceDuplicates(object? sender, EventArgs e)
    {
        if (!refreshFaceDuplicates.Enabled) { duplicateRefreshPending = true; return; }
        refreshFaceDuplicates.Enabled = false;
        DataTable? duplicates = null;
        string? failure = null;
        try { duplicates = await FaceAttendanceViewerData.LoadFaceDuplicatesAsync(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { failure = error.Message; }
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(() =>
        {
            if (IsDisposed) return;
            try
            {
                if (duplicates == null) { faceDuplicatesStatus.Text = failure ?? "Unable to load duplicate faces."; return; }
                faceDuplicatesGrid.DataSource = duplicates;
                faceDuplicatesStatus.Text = duplicates.Rows.Count == 0 ? "No duplicate face hashes detected." :
                    $"{duplicates.Rows.Count} registered face(s) share a hash.";
            }
            finally
            {
                refreshFaceDuplicates.Enabled = true;
                if (duplicateRefreshPending)
                {
                    duplicateRefreshPending = false;
                    RefreshFaceDuplicates(sender, EventArgs.Empty);
                }
            }
        }));
    }

    private void RegistryPageChanged(object? sender, EventArgs e)
    {
        if (views.SelectedPage == registryPage) RefreshRegistry(sender, e);
    }

    private async void RemoveFace(object? sender, EventArgs e)
    {
        if (sender is not RadButton button || !button.Enabled || !refreshRegistry.Enabled) return;
        if (registryGrid.CurrentRow?.DataBoundItem is not DataRowView selected)
        {
            registryStatus.Text = "Select a registered face.";
            return;
        }
        string id = LocalQuery.Text(selected.Row, "ID");
        string name = LocalQuery.Text(selected.Row, "Name");
        if (MessageBox.Show(this, $"Remove the registered face for {name} ({id})? Attendance history will be kept. " +
                "The person must register their face again.", "Remove registered face", MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning) != DialogResult.Yes) return;
        button.Enabled = refreshRegistry.Enabled = false;
        string? failure = null;
        try { await FaceAttendanceViewerData.RemoveFaceAsync(id); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { failure = error.Message; }
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(() =>
        {
            if (IsDisposed) return;
            button.Enabled = refreshRegistry.Enabled = true;
            if (failure != null) { registryStatus.Text = failure; return; }
            RefreshRegistry(sender, EventArgs.Empty);
            RefreshFaceDuplicates(sender, EventArgs.Empty);
            LoadAudit(sender, EventArgs.Empty);
            RefreshRegistrySummary();
        }));
    }

    private async void RefreshRegistrySummary()
    {
        try
        {
            int count = await FaceAttendanceViewerData.FaceRegistryCountAsync();
            var times = await FaceAttendanceViewerData.FaceSyncTimesAsync();
            if (IsDisposed || !IsHandleCreated) return;
            BeginInvoke(new Action(() =>
            {
                if (IsDisposed) return;
                faceRegistryCount = count;
                syncTimes = times;
                RefreshDailyRegister();
            }));
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && IsHandleCreated)
                BeginInvoke(new Action(() => { if (!IsDisposed) registryStatus.Text = error.Message; }));
        }
    }

    private async void RefreshRegistry(object? sender, EventArgs e)
    {
        if (!refreshRegistry.Enabled) return;
        refreshRegistry.Enabled = false;
        DataTable? registry = null;
        string? failure = null;
        try { registry = await FaceAttendanceViewerData.LoadFaceRegistryAsync(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error)) { failure = error.Message; }
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(() =>
        {
            if (IsDisposed) return;
            try
            {
                if (registry == null) { registryStatus.Text = failure ?? "Unable to load face registry."; return; }
                registryGrid.DataSource = registry;
                if (registryGrid.Columns["Last Synced"] is { } synced) synced.FormatString = "{0:yyyy-MM-dd HH:mm:ss}";
                registryStatus.Text = registry.Rows.Count == 0 ? "No registered faces." : $"{registry.Rows.Count} registered face(s).";
            }
            finally { refreshRegistry.Enabled = true; }
        }));
    }

    private void ScanSelectionChanged(object? sender, CurrentRowChangedEventArgs e) => UpdateScanPreview();

    private void UpdateScanPreview()
    {
        if (records.CurrentRow?.DataBoundItem is not DataRowView view)
        {
            scanPreview.Text = "Select a scan to see its details.";
            return;
        }
        var row = view.Row;
        string Value(string field) => LocalQuery.Text(row, field);
        string scan = row["Scan Time"] is DateTime timestamp ? timestamp.ToString("yyyy-MM-dd HH:mm:ss") : "-";
        var day = (daily.DataSource as DataTable)?.Rows.Cast<DataRow>().FirstOrDefault(item =>
            item["Date"] is DateTime date && row["Date"] is DateTime scanDate && date.Date == scanDate.Date &&
            LocalQuery.Text(item, "Person ID") == Value("Person ID"));
        string Time(string field) => day?[field] is DateTime value ? value.ToString("HH:mm:ss") : field == "Out time" ? "Pending" : "-";
        string confidence = row.IsNull("Confidence") ? "-" :
            $"{Math.Round(LocalQuery.Amount(row, "Confidence") * 100, MidpointRounding.AwayFromZero):0}%";
        string gps = row.IsNull("Latitude") || row.IsNull("Longitude") ? "-" :
            $"{LocalQuery.Amount(row, "Latitude"):F5}, {LocalQuery.Amount(row, "Longitude"):F5}";
        string deviceName = Value("Device") is { Length: > 0 } device ? device : Value("Device ID");
        scanPreview.Text = $"{Value("Person Name")}\nID: {Value("Person ID")}\nType: {Value("Person Type")}\n" +
            $"Group: {Value("Group")}\nScan: {scan}\n\nDaily In/Out\nIn: {Time("In time")}\nOut: {Time("Out time")}\n" +
            $"Duration: {(day == null ? "-" : LocalQuery.Text(day, "Duration"))}\nDecision: {(day == null ? "-" : LocalQuery.Text(day, "Decision"))}\n\n" +
            $"Device: {deviceName}\nConfidence: {confidence}\nGPS: {gps}\nERP Match: {(Value("Person Type") == "Unmatched" ? "No" : "Yes")}";
    }

    private void ScanReviewChanged(object? sender, Telerik.WinControls.UI.Data.PositionChangedEventArgs e) => RefreshScanReview();

    private void RefreshScanReview()
    {
        if (records.DataSource is not DataTable scans)
        {
            scanReviewGrid.DataSource = null;
            scanReviewStatus.Text = "No attendance records loaded.";
            return;
        }
        var rows = scans.Rows.Cast<DataRow>().ToArray();
        var repeated = rows.Where(row => row["Date"] is DateTime)
            .GroupBy(row => (((DateTime)row["Date"]).Date, LocalQuery.Text(row, "Person ID")))
            .Where(group => group.Count() > 1).Select(group => group.Key).ToHashSet();
        var result = scans.Clone();
        foreach (var row in rows)
        {
            bool include = scanReviewFilter.SelectedValue as string == "low" ? FaceAttendanceViewerData.IsLowConfidence(row) :
                row["Date"] is DateTime date && repeated.Contains((date.Date, LocalQuery.Text(row, "Person ID")));
            if (include) result.ImportRow(row);
        }
        scanReviewGrid.DataSource = result;
        foreach (string field in new[] { "first_seen_at", "last_seen_at", "scan_count" })
            if (scanReviewGrid.Columns[field] is { } column) column.IsVisible = false;
        scanReviewStatus.Text = result.Rows.Count == 0 ? "No scans match this view." : $"{result.Rows.Count} scan(s).";
    }

    private void ConflictsPageChanged(object? sender, EventArgs e)
    {
        if (views.SelectedPage == conflictsPage) RefreshConflicts(sender, e);
    }

    private async void RefreshConflicts(object? sender, EventArgs e)
    {
        if (!refreshConflicts.Enabled) return;
        refreshConflicts.Enabled = false;
        DataTable? results = null;
        string? failure = null;
        try
        {
            results = await FaceAttendanceViewerData.LoadConflictsAsync(from.NullableValue?.Date, to.NullableValue?.Date);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            failure = error.Message;
        }
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(() =>
        {
            if (IsDisposed) return;
            try
            {
                if (results == null) { conflictsFeedback.Text = failure ?? "Unable to load conflicts."; return; }
                conflictsGrid.DataSource = results;
                conflictsFeedback.Text = results.Rows.Count == 0 ? "No conflicts found for the selected date range." :
                    $"{results.Rows.Count} conflict(s) | High: {results.Select("Severity = 'High'").Length} | " +
                    $"Medium: {results.Select("Severity = 'Medium'").Length} | Low: {results.Select("Severity = 'Low'").Length}";
            }
            finally { refreshConflicts.Enabled = true; }
        }));
    }

    private async void RefreshWorkflow(object? sender, EventArgs e)
    {
        if (sender is not RadButton button || !filters.Enabled) return;
        button.Enabled = filters.Enabled = false;
        try
        {
            var (stages, _) = await FaceAttendanceViewerData.LoadPayrollReviewAsync(from.NullableValue?.Date);
            if (IsDisposed) return;
            await UpdateWorkflowUiAsync(stages, false);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            FinishWorkflow(button, error.Message);
            return;
        }
        FinishWorkflow(button, null);
    }

    private Task UpdateWorkflowUiAsync(DataTable stages, bool saved)
    {
        var completion = new TaskCompletionSource<bool>();
        if (IsDisposed || !IsHandleCreated) { completion.SetResult(false); return completion.Task; }
        BeginInvoke(new Action(() =>
        {
            try
            {
                if (!IsDisposed)
                {
                    workflow = stages;
                    workflowGrid.DataSource = workflow;
                    RefreshDailyRegister();
                    workflowFeedback.Text = saved ? "Attendance workflow stage saved." :
                        workflow.Rows.Count == 0 ? "No workflow transitions saved yet." :
                        $"{workflow.Rows.Count} workflow transition(s).";
                }
                completion.SetResult(true);
            }
            catch (Exception error) { completion.SetException(error); }
        }));
        return completion.Task;
    }

    private void FinishWorkflow(RadButton button, string? error)
    {
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(() =>
        {
            if (IsDisposed) return;
            if (error != null) workflowFeedback.Text = error;
            button.Enabled = filters.Enabled = true;
        }));
    }
    private void QuickWorkflow(object? sender, EventArgs e)
    {
        if (sender is not RadButton { Tag: string stage } button || !filters.Enabled) return;
        workflowStage.SelectedValue = stage;
        workflowPerson.Clear();
        SaveWorkflow(button, e);
    }

    private async void SaveWorkflow(object? sender, EventArgs e)
    {
        if (sender is not RadButton button || !button.Enabled || !filters.Enabled) return;
        button.Enabled = false;
        filters.Enabled = false;
        try
        {
            DateTime day = from.NullableValue?.Date ?? DateTime.Today;
            await FaceAttendanceViewerData.SaveWorkflowAsync(day, workflowPerson.Text.Trim(),
                workflowType.SelectedValue as string ?? "", workflowStage.SelectedValue as string ?? "raw_logs",
                workflowNotes.Text.Trim());
            var (stages, _) = await FaceAttendanceViewerData.LoadPayrollReviewAsync(from.NullableValue?.Date);
            if (IsDisposed) return;
            await UpdateWorkflowUiAsync(stages, true);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            FinishWorkflow(button, error.Message);
            return;
        }
        FinishWorkflow(button, null);
    }

    public FaceAttendanceViewer()
    {
        InitializeComponent();
        ResetFilters();
        SetRuleFields(shiftRules);
        ruleType.SelectedIndex = missingOutPolicy.SelectedIndex = 0;
        ShowSavedRules();
        UpdateReportTotals(null, null, 0);
    }

    private void ResetFilters()
    {
        from.NullableValue = to.NullableValue = DateTime.Today;
        enableTime.IsChecked = false;
        timeFrom.Value = DateTime.Today;
        timeTo.Value = DateTime.Today.AddDays(1).AddSeconds(-1);
        SetTimeFilterEnabled();
        person.Clear();
        device.Clear();
        personType.SelectedIndex = 0;
        group.Clear();
        limit.SelectedIndex = 2;
    }

    private void TimeFilterChanged(object? sender, EventArgs e) => SetTimeFilterEnabled();

    private void SetTimeFilterEnabled() => timeFrom.Enabled = timeTo.Enabled = enableTime.IsChecked;

    private async void ClearFilters(object? sender, EventArgs e)
    {
        ResetFilters();
        await RefreshRecordsAsync();
    }

    private async void LoadRecords(object? sender, EventArgs e) => await RefreshRecordsAsync();

    private void SetRuleFields(FaceAttendanceViewerData.ShiftRules rules)
    {
        shiftStart.Value = DateTime.Today.AddMinutes(rules.StartMinute);
        shiftEnd.Value = DateTime.Today.AddMinutes(rules.EndMinute);
        grace.Value = rules.GraceMinutes;
        halfDay.Value = rules.HalfDayHours;
    }

    private void ApplyShiftRules(object? sender, EventArgs e)
    {
        int start = (int)shiftStart.Value.TimeOfDay.TotalMinutes;
        int end = (int)shiftEnd.Value.TimeOfDay.TotalMinutes;
        if (end <= start)
        {
            rulesFeedback.Text = "Shift end must be after shift start.";
            return;
        }
        shiftRules = new FaceAttendanceViewerData.ShiftRules(start, end, (int)grace.Value, halfDay.Value);
        RefreshDailyRegister();
        rulesFeedback.Text = "Daily decisions updated.";
    }

    private void ResetShiftRules(object? sender, EventArgs e)
    {
        SetRuleFields(FaceAttendanceViewerData.ShiftRules.Default);
        ApplyShiftRules(sender, e);
    }

    private async void SavePayrollRule(object? sender, EventArgs e)
    {
        if (!filters.Enabled || sender is not RadButton button) return;
        int start = (int)shiftStart.Value.TimeOfDay.TotalMinutes;
        int end = (int)shiftEnd.Value.TimeOfDay.TotalMinutes;
        if (end <= start)
        {
            rulesFeedback.Text = "Shift end must be after shift start.";
            return;
        }
        button.Enabled = false;
        filters.Enabled = false;
        try
        {
            string name = ruleName.Text.Trim();
            await FaceAttendanceViewerData.SavePayrollRuleAsync(new FaceAttendanceViewerData.PayrollRule(
                name.Length == 0 ? "Default" : name, ruleType.SelectedValue as string ?? "", ruleGroup.Text.Trim(),
                start, end, (int)grace.Value, fullDay.Value, halfDay.Value, hourlyRate.Value, overtimeEnabled.IsChecked,
                lateDeduction.Value, missingOutPolicy.SelectedValue as string ?? "review"));
            if (IsDisposed) return;
            var (_, savedRules) = await FaceAttendanceViewerData.LoadPayrollReviewAsync(loadedFilter?.From);
            if (IsDisposed) return;
            payrollRules = savedRules;
            ShowSavedRules();
            RefreshDailyRegister();
            rulesFeedback.Text = "Shift/payroll rule saved.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) rulesFeedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) button.Enabled = filters.Enabled = true;
        }
    }

    private void ShowSavedRules()
    {
        savedRulesGrid.DataSource = payrollRules;
        savedRulesSummary.Text = payrollRules.Rows.Count == 0
            ? "No saved payroll rules yet. Current shift settings are used as the default."
            : $"Saved payroll rules ({payrollRules.Rows.Count:N0})";
        if (payrollRules.Columns.Count == 0) return;
        foreach (var (field, title) in new[] { ("rule_name", "Rule Name"), ("person_type", "Person Type"),
            ("group_label", "Group / Department"), ("shift_start", "Shift Start"), ("shift_end", "Shift End"),
            ("grace_minutes", "Grace Minutes"), ("full_day_hours", "Full-day Hours"), ("half_day_hours", "Half-day Hours"),
            ("hourly_rate", "Hourly Rate"), ("overtime_enabled", "Overtime Enabled"),
            ("late_deduction_per_minute", "Late Deduction / Minute"), ("missing_out_policy", "Missing Out Policy"),
            ("is_active", "Active") })
            savedRulesGrid.Columns[field].HeaderText = title;
    }

    private void PostingPageChanged(object? sender, EventArgs e)
    {
        if (views.SelectedPage == postingPage) LoadPostingHistory(sender, e);
    }

    private void AuditPageChanged(object? sender, EventArgs e)
    {
        if (views.SelectedPage == auditPage) LoadAudit(sender, e);
    }

    private async void LoadAudit(object? sender, EventArgs e)
        => await RefreshAuditAsync();

    private async Task RefreshAuditAsync()
    {
        if (!refreshAudit.Enabled) { auditRefreshPending = true; return; }
        refreshAudit.Enabled = false;
        auditFeedback.Text = "Loading audit events…";
        try
        {
            var events = await FaceAttendanceViewerData.LoadAuditAsync();
            if (IsDisposed) return;
            auditGrid.DataSource = events;
            if (auditGrid.Columns["Changed At"] is { } changed) changed.FormatString = "{0:yyyy-MM-dd HH:mm:ss}";
            if (auditGrid.Columns["Details"] is { } details) details.WrapText = true;
            auditGrid.AutoSizeRows = true;
            auditFeedback.Text = events.Rows.Count == 0 ? "No audit events yet." : $"Recent audit events ({events.Rows.Count:N0})";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) auditFeedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refreshAudit.Enabled = true;
                if (auditRefreshPending)
                {
                    auditRefreshPending = false;
                    _ = RefreshAuditAsync();
                }
            }
        }
    }

    private void SelectCorrection(object? sender, EventArgs e)
    {
        var source = views.SelectedPage?.Controls.Contains(scanReviewGrid) == true ? scanReviewGrid : records;
        if (source.CurrentRow?.DataBoundItem is not DataRowView row ||
            LocalQuery.Text(row.Row, "Event Key") is not { Length: > 0 } key || row["Scan Time"] is not DateTime scan)
        {
            status.Text = "Select an attendance scan with an event key.";
            return;
        }
        correctionKey = key;
        correctionScanTime = scan;
        correctionEvent.Text = $"{row["Person Name"]} | {key}";
        correctionIn.Text = scan.ToString("HH:mm");
        correctionOut.Clear();
        correctionStatus.Clear();
        correctionLate.Clear();
        correctionReason.Clear();
        views.SelectedPage = auditPage;
    }

    private async void SaveCorrection(object? sender, EventArgs e)
    {
        if (sender is not RadButton button || !button.Enabled || !refreshAudit.Enabled) return;
        if (correctionKey.Length == 0)
        {
            auditFeedback.Text = "Select an attendance event first.";
            return;
        }
        string reason = correctionReason.Text.Trim();
        int? late = null;
        if (correctionLate.Text.Trim().Length > 0)
        {
            if (!int.TryParse(correctionLate.Text, out int minutes) || minutes is < 0 or > 1440)
            {
                auditFeedback.Text = "Enter late minutes from 0 to 1440.";
                return;
            }
            late = minutes;
        }
        if (reason.Length < 3)
        {
            auditFeedback.Text = "Enter a correction reason of at least three characters.";
            return;
        }
        button.Enabled = false;
        try
        {
            await FaceAttendanceViewerData.SaveCorrectionAsync(correctionKey, correctionScanTime,
                correctionIn.Text.Trim(), correctionOut.Text.Trim(),
                correctionStatus.Text.Trim(), late, reason);
            if (IsDisposed) return;
            await RefreshAuditAsync();
            if (!IsDisposed) auditFeedback.Text = "Correction saved with audit trail.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) auditFeedback.Text = error.Message;
        }
        finally { if (!IsDisposed) button.Enabled = true; }
    }

    private async void LoadPostingHistory(object? sender, EventArgs e)
        => await RefreshPostingHistoryAsync();

    private async void ApplyFacultyAttendance(object? sender, EventArgs e)
    {
        if (sender is not RadButton button || !button.Enabled || !filters.Enabled) return;
        if (loadedFilter == null || daily.DataSource is not DataTable register)
        {
            postingFeedback.Text = "Load attendance before applying faculty attendance.";
            return;
        }
        var groups = register.Rows.Cast<DataRow>().Where(FaceAttendanceViewerData.IsFacultyPostingRow)
            .GroupBy(row => ((DateTime)row["Date"]).Date)
            .Select(group => (Date: group.Key, Ids: group.Select(row => LocalQuery.Text(row, "Person ID"))
                .Distinct(StringComparer.Ordinal).ToArray())).ToArray();
        if (groups.Length == 0)
        {
            postingFeedback.Text = "No faculty/staff face attendance rows are ready to apply.";
            return;
        }
        button.Enabled = filters.Enabled = false;
        int written = 0, corrections = 0, completed = 0;
        try
        {
            foreach (var group in groups)
            {
                postingFeedback.Text = $"Applying faculty attendance for {group.Date:yyyy-MM-dd}…";
                string snapshot = await FacultyAttendanceWrite.CaptureSnapshotAsync(group.Date);
                var result = await FacultyAttendanceWrite.ApplyFaceAttendanceAsync(group.Date, snapshot, group.Ids,
                    "Apply recorded faculty face attendance evidence");
                written += result.Written;
                corrections += result.Corrections;
                completed++;
                if (IsDisposed) return;
            }
            postingFeedback.Text = $"Applied {written} faculty attendance record(s); {corrections} conflict(s) require correction approval.";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) postingFeedback.Text = $"{error.Message} Completed {completed} of {groups.Length} date(s); {written} saved, {corrections} correction(s) queued.";
        }
        finally { if (!IsDisposed) button.Enabled = filters.Enabled = true; }
    }

    private async void SavePostingBatch(object? sender, EventArgs e)
    {
        if (!refreshPostingHistory.Enabled || sender is not RadButton { Tag: string type }) return;
        if (loadedFilter == null || daily.DataSource is not DataTable attendance ||
            payrollGrid.DataSource is not DataTable payroll || exceptions.DataSource is not DataTable issues)
        {
            postingFeedback.Text = "Load attendance before saving a posting batch.";
            return;
        }
        refreshPostingHistory.Enabled = advancePostingBatch.Enabled = false;
        try
        {
            long id = await FaceAttendanceViewerData.SavePostingBatchAsync(type, loadedFilter, attendance, payroll, issues);
            if (IsDisposed) return;
            refreshPostingHistory.Enabled = true;
            await RefreshPostingHistoryAsync(id);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) postingFeedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refreshPostingHistory.Enabled = true;
                UpdatePostingAction();
            }
        }
    }

    private string PostingStatus => postingHistory.CurrentRow?.DataBoundItem is DataRowView row
        ? LocalQuery.Text(row.Row, "Status") : "";

    private void PostingSelectionChanged(object? sender, CurrentRowChangedEventArgs e) => UpdatePostingAction();

    private void UpdatePostingAction()
    {
        string action = PostingStatus switch
        {
            "draft" or "review" => "Approve",
            "approved" => "Lock",
            "locked" => "Mark Posted",
            _ => ""
        };
        advancePostingBatch.Text = action.Length == 0 ? "Advance Batch" : action;
        advancePostingBatch.Enabled = refreshPostingHistory.Enabled && action.Length > 0;
    }

    private async void AdvancePostingBatch(object? sender, EventArgs e)
    {
        if (!advancePostingBatch.Enabled || postingHistory.CurrentRow?.DataBoundItem is not DataRowView row) return;
        string previous = PostingStatus;
        string next = previous switch { "draft" or "review" => "approved", "approved" => "locked", "locked" => "posted", _ => "" };
        if (next.Length == 0) return;
        long id = Convert.ToInt64(row["Batch ID"]);
        refreshPostingHistory.Enabled = advancePostingBatch.Enabled = false;
        try
        {
            await FaceAttendanceViewerData.AdvancePostingBatchAsync(id, previous, next);
            if (IsDisposed) return;
            refreshPostingHistory.Enabled = true;
            await RefreshPostingHistoryAsync(id);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) postingFeedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refreshPostingHistory.Enabled = true;
                UpdatePostingAction();
            }
        }
    }

    private async Task RefreshPostingHistoryAsync(long? selectedBatch = null)
    {
        if (!refreshPostingHistory.Enabled) return;
        refreshPostingHistory.Enabled = advancePostingBatch.Enabled = false;
        postingFeedback.Text = "Loading posting history…";
        try
        {
            var batches = await FaceAttendanceViewerData.LoadPostingHistoryAsync();
            if (IsDisposed) return;
            postingHistory.DataSource = batches;
            if (selectedBatch.HasValue)
                postingHistory.CurrentRow = postingHistory.Rows.FirstOrDefault(row =>
                    Convert.ToInt64(row.Cells["Batch ID"].Value) == selectedBatch.Value);
            foreach (string field in new[] { "From", "To" })
                if (postingHistory.Columns[field] is { } column) column.FormatString = "{0:yyyy-MM-dd}";
            foreach (string field in new[] { "Created", "Approved", "Locked", "Posted" })
                if (postingHistory.Columns[field] is { } column) column.FormatString = "{0:yyyy-MM-dd HH:mm}";
            foreach (string field in new[] { "Payable Hours", "Amount" })
                if (postingHistory.Columns[field] is { } column) column.FormatString = "{0:N2}";
            postingFeedback.Text = batches.Rows.Count == 0 ? "No saved posting batches yet." :
                $"Recent posting batches ({batches.Rows.Count:N0})";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) postingFeedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed)
            {
                refreshPostingHistory.Enabled = true;
                UpdatePostingAction();
            }
        }
    }

    private void RefreshDailyRegister()
    {
        if (records.DataSource is not DataTable rows) return;
        var register = FaceAttendanceViewerData.DailyRegister(rows, shiftRules);
        daily.DataSource = register;
        if (daily.Columns["Duration Minutes"] is { } duration) duration.IsVisible = false;
        if (daily.Columns["Date"] is { } date) date.FormatString = "{0:yyyy-MM-dd}";
        if (daily.Columns["In time"] is { } first) first.FormatString = "{0:HH:mm:ss}";
        if (daily.Columns["Out time"] is { } last) last.FormatString = "{0:HH:mm:ss}";
        UpdateScanPreview();
        var issues = FaceAttendanceViewerData.Exceptions(rows, register, devices, DateTime.Now);
        exceptions.DataSource = issues;
        int high = issues.Select("Severity = 'High'").Length;
        int medium = issues.Select("Severity = 'Medium'").Length;
        exceptionSummary.Text = issues.Rows.Count == 0 ? "No exceptions in the loaded result set."
            : $"{issues.Rows.Count} issue(s) | {high} High Priority | {medium} Medium Priority";
        var inside = register.Clone();
        foreach (var row in register.Rows.Cast<DataRow>().Where(row => row.IsNull("Out time")).Take(30)) inside.ImportRow(row);
        liveGrid.DataSource = inside;
        foreach (string column in new[] { "Out time", "Duration Minutes" })
            if (liveGrid.Columns[column] is { } hidden) hidden.IsVisible = false;
        if (liveGrid.Columns["Date"] is { } liveDate) liveDate.FormatString = "{0:yyyy-MM-dd}";
        if (liveGrid.Columns["In time"] is { } liveTime) liveTime.FormatString = "{0:HH:mm:ss}";
        liveSummary.Text = $"Inside Campus: {register.Select("[Out time] IS NULL").Length} | " +
            $"Checked Out: {register.Select("[Out time] IS NOT NULL").Length} | " +
            $"Late: {register.Select("Decision = 'Late'").Length} | Exceptions: {issues.Rows.Count}";
        var latest = rows.Rows.Cast<DataRow>().Select(row => row["Scan Time"]).OfType<DateTime>()
            .OrderByDescending(value => value).FirstOrDefault();
        int usedDevices = rows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Device ID"))
            .Where(value => value.Length > 0).Distinct().Count();
        liveHealth.Text = $"Latest Scan: {(latest == default ? "-" : latest.ToString("yyyy-MM-dd HH:mm:ss"))} | " +
            $"Devices Used: {usedDevices} | Registered Devices: {devices.Rows.Count} | Face Registry: {faceRegistryCount}";
        int CountType(string type) => rows.Rows.Cast<DataRow>().Count(row => LocalQuery.Text(row, "Person Type") == type);
        int people = rows.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Person ID"))
            .Where(id => id.Length > 0).Distinct().Count();
        dashboardMetrics.Text = $"Records: {rows.Rows.Count} | People: {people} | Students: {CountType("Student")} | " +
            $"Teachers: {CountType("Teacher")} | Staff: {CountType("Staff")} | Unmatched: {CountType("Unmatched")}\n" +
            $"Devices: {usedDevices} | Latest Scan: {(latest == default ? "--" : latest.ToString("yyyy-MM-dd HH:mm:ss"))}\n" +
            $"Daily In/Out Rows: {register.Rows.Count} | Face Registry: {faceRegistryCount} | Registered Devices: {devices.Rows.Count}\n" +
            $"Last Face Sync: {syncTimes.UserSync?.ToString("yyyy-MM-dd HH:mm:ss") ?? "--"} | " +
            $"Last Device Activity: {syncTimes.DeviceActivity?.ToString("yyyy-MM-dd HH:mm:ss") ?? "--"}";
        var payroll = FaceAttendanceViewerData.PayrollRegister(register, issues, workflow, payrollRules, shiftRules,
            fullDay.Value, hourlyRate.Value, lateDeduction.Value, missingOutPolicy.SelectedValue as string ?? "review");
        payrollGrid.DataSource = payroll;
        payrollGrid.Columns["Date"].FormatString = "{0:yyyy-MM-dd}";
        payrollGrid.Columns["In Time"].FormatString = payrollGrid.Columns["Out Time"].FormatString = "{0:HH:mm:ss}";
        foreach (string column in new[] { "Worked Hours", "Payable Hours", "Overtime Hours", "Shortfall Hours", "Amount Preview" })
            payrollGrid.Columns[column].FormatString = "{0:N2}";
        int review = payroll.Select("Status = 'Review'").Length;
        decimal Sum(string column) => payroll.Rows.Cast<DataRow>().Sum(row => LocalQuery.Amount(row, column));
        payrollSummary.Text = payroll.Rows.Count == 0 ? "No teacher/staff payroll rows available in this result set." :
            $"Payable Hours: {Sum("Payable Hours"):N2} | OT Hours: {Sum("Overtime Hours"):N2} | " +
            $"Shortfall Hours: {Sum("Shortfall Hours"):N2} | Review Rows: {review:N0} | Amount Preview: {Sum("Amount Preview"):N2}";
        var dailyRows = register.Rows.Cast<DataRow>().ToArray();
        int facultyReady = dailyRows.Count(FaceAttendanceViewerData.IsFacultyPostingRow);
        int studentPackets = dailyRows.Count(row => LocalQuery.Text(row, "Person ID").Length > 0 &&
            LocalQuery.Text(row, "Person Type") == "Student");
        int payrollReady = payroll.Rows.Cast<DataRow>().Count(FaceAttendanceViewerData.IsPayrollPostingReady);
        int needsReview = dailyRows.Count(row => LocalQuery.Text(row, "Decision") == "Short Day" ||
            row.IsNull("Out time") || LocalQuery.Text(row, "Person Type") == "Unmatched") + review;
        postingSummary.Text = $"Faculty Ready: {facultyReady:N0} | Student Packet Rows: {studentPackets:N0} | " +
            $"Payroll Ready: {payrollReady:N0} | Needs Review: {needsReview:N0}";
        UpdatePostingPreview(dailyRows, payroll, issues, payrollReady, review);
        UpdateReportTotals(rows, register, issues.Rows.Count, (payroll.Rows.Count - review, review));
    }

    private void UpdatePostingPreview(DataRow[] dailyRows, DataTable payroll, DataTable issues, int payrollReady, int payrollReview)
    {
        var preview = new DataTable();
        foreach (string column in new[] { "Type", "Date", "Rows", "Ready", "Review", "Target", "Status" })
            preview.Columns.Add(column);
        var lowConfidence = issues.Rows.Cast<DataRow>().Where(row => LocalQuery.Text(row, "Issue") == "Low Confidence")
            .Select(row => (LocalQuery.Text(row, "Date"), LocalQuery.Text(row, "ID"))).ToHashSet();
        var faculty = dailyRows.Where(FaceAttendanceViewerData.IsFacultyPostingRow);
        foreach (var group in faculty.GroupBy(row => ((DateTime)row["Date"]).Date))
        {
            string date = group.Key.ToString("yyyy-MM-dd");
            int count = group.Count();
            int review = group.Count(row => row.IsNull("Out time") || lowConfidence.Contains((date, LocalQuery.Text(row, "Person ID"))));
            preview.Rows.Add("Faculty Attendance", date, count, count, review, "Faculty Attendance", "Direct apply available");
        }
        var students = dailyRows.Where(row => LocalQuery.Text(row, "Person ID").Length > 0 &&
            LocalQuery.Text(row, "Person Type") == "Student").ToArray();
        string range = $"{from.NullableValue?.ToString("yyyy-MM-dd") ?? "-"} to {to.NullableValue?.ToString("yyyy-MM-dd") ?? "-"}";
        preview.Rows.Add("Student Attendance Packet", range, students.Length,
            students.Count(row => LocalQuery.Text(row, "Decision") != "Short Day"),
            students.Count(row => LocalQuery.Text(row, "Decision") == "Short Day" || row.IsNull("Out time")),
            "Student Attendance", "Export / Review");
        preview.Rows.Add("Payroll Packet", range, payroll.Rows.Count, payrollReady, payrollReview, "Faculty Payroll", "Export / Review");
        postingPreview.DataSource = preview;
    }

    private void UpdateReportTotals(DataTable? rows, DataTable? register, int issues, (int Ready, int Review) payroll = default)
    {
        rawTotal.Text = $"Visible Raw Records\n{rows?.Rows.Count ?? 0:N0}";
        dailyTotal.Text = $"Daily In/Out Rows\n{register?.Rows.Count ?? 0:N0}";
        pendingTotal.Text = $"Inside / Out Pending\n{register?.Select("[Out time] IS NULL").Length ?? 0:N0}";
        multipleTotal.Text = $"Multiple Scan Days\n{register?.Select("[Scan count] > 1").Length ?? 0:N0}";
        issueTotal.Text = $"Exceptions\n{issues:N0}";
        int lowConfidence = rows?.Rows.Cast<DataRow>().Count(FaceAttendanceViewerData.IsLowConfidence) ?? 0;
        confidenceTotal.Text = $"Low Confidence Scans\n{lowConfidence:N0}";
        payrollReadyTotal.Text = $"Payroll Ready Rows\n{payroll.Ready:N0}";
        payrollReviewTotal.Text = $"Payroll Review Rows\n{payroll.Review:N0}";
    }

    private async Task RefreshRecordsAsync()
    {
        if (!filters.Enabled) return;
        filters.Enabled = false;
        status.Text = "Loading attendance records…";
        records.DataSource = null;
        scanPreview.Text = "Select a scan to see its details.";
        scanReviewGrid.DataSource = null;
        scanReviewStatus.Text = "No attendance records loaded.";
        liveGrid.DataSource = null;
        liveSummary.Text = "No attendance records loaded.";
        liveHealth.Text = "";
        dashboardMetrics.Text = "No attendance records loaded.";
        daily.DataSource = null;
        exceptions.DataSource = null;
        exceptionSummary.Text = "";
        deviceGrid.DataSource = null;
        deviceSummary.Text = "";
        payrollGrid.DataSource = null;
        payrollSummary.Text = "";
        postingPreview.DataSource = null;
        postingSummary.Text = "Faculty Ready: 0 | Student Packet Rows: 0 | Payroll Ready: 0 | Needs Review: 0";
        UpdateReportTotals(null, null, 0);
        loadedFilter = null;
        try
        {
            var filter = new FaceAttendanceViewerData.Filter(
                from.NullableValue?.Date, to.NullableValue?.Date,
                enableTime.IsChecked ? timeFrom.Value.TimeOfDay : null,
                enableTime.IsChecked ? timeTo.Value.TimeOfDay : null,
                person.Text.Trim(), device.Text.Trim(), personType.SelectedValue as string ?? "", group.Text.Trim(),
                (int)(limit.SelectedValue ?? 100));
            var rows = await FaceAttendanceViewerData.LoadAsync(filter);
            devices = await FaceAttendanceViewerData.LoadDevicesAsync();
            faceRegistryCount = await FaceAttendanceViewerData.FaceRegistryCountAsync();
            syncTimes = await FaceAttendanceViewerData.FaceSyncTimesAsync();
            (workflow, payrollRules) = await FaceAttendanceViewerData.LoadPayrollReviewAsync(filter.From);
            if (IsDisposed) return;
            workflowGrid.DataSource = workflow;
            ShowSavedRules();
            loadedFilter = filter;
            deviceGrid.DataSource = devices;
            deviceSummary.Text = devices.Rows.Count == 0 ? "No synced devices yet." : $"{devices.Rows.Count} device(s)";
            if (deviceGrid.Columns["device_id"] is { } id) id.HeaderText = "Device ID";
            if (deviceGrid.Columns["device_name"] is { } name) name.HeaderText = "Device name";
            if (deviceGrid.Columns["last_seen_at"] is { } seen)
            {
                seen.HeaderText = "Last seen";
                seen.FormatString = "{0:yyyy-MM-dd HH:mm:ss}";
            }
            records.DataSource = rows;
            RefreshScanReview();
            foreach (string field in new[] { "first_seen_at", "last_seen_at", "scan_count" })
                if (records.Columns[field] is { } column) column.IsVisible = false;
            RefreshDailyRegister();
            status.Text = rows.Rows.Count == 0 ? "No attendance records match the filters." : $"{rows.Rows.Count} attendance record(s).";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = error.Message;
        }
        finally { if (!IsDisposed) filters.Enabled = true; }
    }
}
