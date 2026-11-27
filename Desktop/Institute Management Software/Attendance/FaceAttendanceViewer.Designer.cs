using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FaceAttendanceViewer
{
    private FlowLayoutPanel filters = null!;
    private RadDateTimePicker from = null!;
    private RadDateTimePicker to = null!;
    private RadCheckBox enableTime = null!;
    private RadDateTimePicker timeFrom = null!;
    private RadDateTimePicker timeTo = null!;
    private RadTextBox person = null!;
    private RadTextBox device = null!;
    private RadDropDownList personType = null!;
    private RadTextBox group = null!;
    private RadDropDownList limit = null!;
    private RadGridView records = null!;
    private RadGridView daily = null!;
    private RadGridView exceptions = null!;
    private RadLabel exceptionSummary = null!;
    private RadGridView deviceGrid = null!;
    private RadLabel deviceSummary = null!;
    private RadLabel rawTotal = null!;
    private RadLabel dailyTotal = null!;
    private RadLabel pendingTotal = null!;
    private RadLabel multipleTotal = null!;
    private RadLabel issueTotal = null!;
    private RadLabel confidenceTotal = null!;
    private RadLabel payrollReadyTotal = null!;
    private RadLabel payrollReviewTotal = null!;
    private RadGridView payrollGrid = null!;
    private RadLabel payrollSummary = null!;
    private RadTextBox ruleName = null!;
    private RadDropDownList ruleType = null!;
    private RadTextBox ruleGroup = null!;
    private RadSpinEditor fullDay = null!;
    private RadSpinEditor hourlyRate = null!;
    private RadSpinEditor lateDeduction = null!;
    private RadDropDownList missingOutPolicy = null!;
    private RadCheckBox overtimeEnabled = null!;
    private RadGridView savedRulesGrid = null!;
    private RadLabel savedRulesSummary = null!;
    private RadPageViewPage postingPage = null!;
    private RadGridView postingHistory = null!;
    private RadLabel postingFeedback = null!;
    private RadLabel postingSummary = null!;
    private RadGridView postingPreview = null!;
    private RadButton refreshPostingHistory = null!;
    private RadButton advancePostingBatch = null!;
    private RadPageViewPage auditPage = null!;
    private RadGridView auditGrid = null!;
    private RadLabel auditFeedback = null!;
    private RadButton refreshAudit = null!;
    private RadTextBox workflowPerson = null!;
    private RadDropDownList workflowType = null!;
    private RadDropDownList workflowStage = null!;
    private RadTextBox workflowNotes = null!;
    private RadLabel workflowFeedback = null!;
    private RadGridView workflowGrid = null!;
    private RadPageViewPage conflictsPage = null!;
    private RadGridView conflictsGrid = null!;
    private RadLabel conflictsFeedback = null!;
    private RadButton refreshConflicts = null!;
    private RadGridView scanReviewGrid = null!;
    private RadDropDownList scanReviewFilter = null!;
    private RadLabel scanReviewStatus = null!;
    private RadGridView liveGrid = null!;
    private RadLabel liveSummary = null!;
    private RadLabel liveHealth = null!;
    private RadLabel dashboardMetrics = null!;
    private RadLabel scanPreview = null!;
    private RadPageViewPage registryPage = null!;
    private RadGridView registryGrid = null!;
    private RadLabel registryStatus = null!;
    private RadButton refreshRegistry = null!;
    private RadGridView faceDuplicatesGrid = null!;
    private RadLabel faceDuplicatesStatus = null!;
    private RadButton refreshFaceDuplicates = null!;
    private RadLabel correctionEvent = null!;
    private RadTextBox correctionIn = null!;
    private RadTextBox correctionOut = null!;
    private RadTextBox correctionStatus = null!;
    private RadTextBox correctionLate = null!;
    private RadTextBox correctionReason = null!;
    private RadPageView views = null!;
    private RadDateTimePicker shiftStart = null!;
    private RadDateTimePicker shiftEnd = null!;
    private RadSpinEditor grace = null!;
    private RadSpinEditor halfDay = null!;
    private RadLabel rulesFeedback = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
        filters = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8) };
        from = new RadDateTimePicker { Width = 122, NullText = "From date", AccessibleName = "From date" };
        to = new RadDateTimePicker { Width = 122, NullText = "To date", AccessibleName = "To date" };
        enableTime = new RadCheckBox { Text = "Time range", Width = 95 };
        timeFrom = new RadDateTimePicker { Width = 94, Format = DateTimePickerFormat.Custom,
            CustomFormat = "HH:mm:ss", ShowUpDown = true, AccessibleName = "Scan time from" };
        timeTo = new RadDateTimePicker { Width = 94, Format = DateTimePickerFormat.Custom,
            CustomFormat = "HH:mm:ss", ShowUpDown = true, AccessibleName = "Scan time to" };
        person = new RadTextBox { Width = 120, NullText = "Person ID", AccessibleName = "Person ID" };
        device = new RadTextBox { Width = 120, NullText = "Device ID", AccessibleName = "Device ID" };
        personType = new RadDropDownList { Width = 125, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList,
            AccessibleName = "Person type" };
        personType.Items.Add(new RadListDataItem("All types", ""));
        personType.Items.Add(new RadListDataItem("Students", "Student"));
        personType.Items.Add(new RadListDataItem("Teachers", "Teacher"));
        personType.Items.Add(new RadListDataItem("Staff", "Staff"));
        personType.Items.Add(new RadListDataItem("Unmatched IDs", "Unmatched"));
        group = new RadTextBox { Width = 150, NullText = "Class / department", AccessibleName = "Class, department or group" };
        limit = new RadDropDownList { Width = 95, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList,
            AccessibleName = "Record limit" };
        limit.Items.Add(new RadListDataItem("25 rows", 25));
        limit.Items.Add(new RadListDataItem("50 rows", 50));
        limit.Items.Add(new RadListDataItem("100 rows", 100));
        limit.Items.Add(new RadListDataItem("250 rows", 250));
        limit.Items.Add(new RadListDataItem("500 rows", 500));
        var load = new RadButton { Text = "Load Records", Width = 100 };
        var clear = new RadButton { Text = "Clear Filters", Width = 95 };
        var export = new RadButton { Text = "Export CSV", Width = 95 };
        var exportDaily = new RadButton { Text = "Export Daily In/Out", Width = 130 };
        var copyVisible = new RadButton { Text = "Copy Visible", Width = 95 };
        filters.Controls.AddRange([from, to, enableTime, timeFrom, timeTo, person, personType, group, device, limit, load, clear, copyVisible, export, exportDaily]);
        records = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        daily = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        views = new RadPageView { Dock = DockStyle.Fill };
        var all = new RadPageViewPage { Text = "All scans" };
        var inOut = new RadPageViewPage { Text = "In/Out Register" };
        var selectCorrection = new RadButton { Text = "Correct Selected Scan", Dock = DockStyle.Bottom };
        var previewPanel = new Panel { Dock = DockStyle.Right, Width = 230, AutoScroll = true };
        scanPreview = new RadLabel { Dock = DockStyle.Top, AutoSize = true, MaximumSize = new Size(220, 0),
            Text = "Select a scan to see its details." };
        previewPanel.Controls.Add(scanPreview);
        all.Controls.AddRange([records, previewPanel, selectCorrection]);
        records.CurrentRowChanged += ScanSelectionChanged;
        selectCorrection.Click += SelectCorrection;
        inOut.Controls.Add(daily);
        views.Pages.Add(all);
        views.Pages.Add(inOut);
        var rules = new RadPageViewPage { Text = "Rules" };
        var ruleFields = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8) };
        shiftStart = new RadDateTimePicker { Width = 78, Format = DateTimePickerFormat.Custom,
            CustomFormat = "HH:mm", ShowUpDown = true, AccessibleName = "Shift start" };
        shiftEnd = new RadDateTimePicker { Width = 78, Format = DateTimePickerFormat.Custom,
            CustomFormat = "HH:mm", ShowUpDown = true, AccessibleName = "Shift end" };
        grace = new RadSpinEditor { Width = 65, Minimum = 0, Maximum = 240, AccessibleName = "Grace minutes" };
        halfDay = new RadSpinEditor { Width = 65, Minimum = 0.5m, Maximum = 24, DecimalPlaces = 2, Increment = 0.25m,
            AccessibleName = "Half-day hours" };
        var apply = new RadButton { Text = "Apply Rules", Width = 95 };
        var reset = new RadButton { Text = "Reset Rules", Width = 95 };
        rulesFeedback = new RadLabel { Dock = DockStyle.Top, Height = 32, AutoSize = false };
        ruleFields.Controls.AddRange([new RadLabel { Text = "Shift start" }, shiftStart,
            new RadLabel { Text = "Shift end" }, shiftEnd, new RadLabel { Text = "Grace minutes" }, grace,
            new RadLabel { Text = "Half-day hours" }, halfDay, apply, reset]);
        var payrollFields = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8) };
        ruleName = new RadTextBox { Width = 110, Text = "Default", MaxLength = 80, AccessibleName = "Rule name" };
        ruleType = new RadDropDownList { Width = 90, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        ruleType.Items.Add(new RadListDataItem("All", ""));
        ruleType.Items.Add(new RadListDataItem("Teachers", "teacher"));
        ruleType.Items.Add(new RadListDataItem("Staff", "staff"));
        ruleType.Items.Add(new RadListDataItem("Students", "student"));
        ruleGroup = new RadTextBox { Width = 120, MaxLength = 120, AccessibleName = "Rule group" };
        fullDay = new RadSpinEditor { Width = 65, Minimum = 1, Maximum = 24, DecimalPlaces = 2, Value = 7 };
        hourlyRate = new RadSpinEditor { Width = 95, Minimum = 0, Maximum = 99999999.99m, DecimalPlaces = 2 };
        lateDeduction = new RadSpinEditor { Width = 95, Minimum = 0, Maximum = 99999999.99m, DecimalPlaces = 2 };
        missingOutPolicy = new RadDropDownList { Width = 115, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        missingOutPolicy.Items.Add(new RadListDataItem("Review", "review"));
        missingOutPolicy.Items.Add(new RadListDataItem("Half Day", "half_day"));
        missingOutPolicy.Items.Add(new RadListDataItem("Absent", "absent"));
        missingOutPolicy.Items.Add(new RadListDataItem("Use Shift End", "use_shift_end"));
        overtimeEnabled = new RadCheckBox { Text = "Overtime Enabled", IsChecked = true, Width = 125 };
        var saveRule = new RadButton { Text = "Save Shift / Payroll Rule", Width = 155 };
        payrollFields.Controls.AddRange([new RadLabel { Text = "Rule Name" }, ruleName,
            new RadLabel { Text = "Person Type" }, ruleType, new RadLabel { Text = "Group / Department" }, ruleGroup,
            new RadLabel { Text = "Full-day hours" }, fullDay, new RadLabel { Text = "Hourly rate" }, hourlyRate,
            new RadLabel { Text = "Late deduction / minute" }, lateDeduction,
            new RadLabel { Text = "Missing Out Policy" }, missingOutPolicy, overtimeEnabled, saveRule]);
        savedRulesGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        savedRulesSummary = new RadLabel { Dock = DockStyle.Top, Height = 28, AutoSize = false };
        rules.Controls.AddRange([savedRulesGrid, savedRulesSummary, rulesFeedback, payrollFields, ruleFields]);
        saveRule.Click += SavePayrollRule;
        views.Pages.Add(rules);
        var review = new RadPageViewPage { Text = "Exceptions" };
        exceptionSummary = new RadLabel { Dock = DockStyle.Top, Height = 32, AutoSize = false };
        exceptions = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        var exportExceptions = new RadButton { Text = "Export Exceptions", Dock = DockStyle.Bottom };
        review.Controls.AddRange([exceptions, exceptionSummary, exportExceptions]);
        views.Pages.Add(review);
        exportExceptions.Click += ExportExceptionsCsv;
        var devicePage = new RadPageViewPage { Text = "Devices" };
        deviceSummary = new RadLabel { Dock = DockStyle.Top, Height = 32, AutoSize = false };
        deviceGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        var refreshDevices = new RadButton { Text = "Refresh Devices", Dock = DockStyle.Bottom };
        devicePage.Controls.AddRange([deviceGrid, deviceSummary, refreshDevices]);
        views.Pages.Add(devicePage);
        refreshDevices.Click += LoadRecords;
        var reports = new RadPageViewPage { Text = "Reports" };
        var reportCards = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, Padding = new Padding(8) };
        rawTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        dailyTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        pendingTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        multipleTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        issueTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        confidenceTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        payrollReadyTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        payrollReviewTotal = new RadLabel { AutoSize = false, Width = 205, Height = 48 };
        reportCards.Controls.AddRange([rawTotal, dailyTotal, pendingTotal, multipleTotal, payrollReadyTotal,
            payrollReviewTotal, issueTotal, confidenceTotal]);
        var reportHelp = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 32,
            Text = "Summary for the current filters. Export CSV for detailed records." };
        var printReport = new RadButton { Text = "Print Report", Dock = DockStyle.Bottom };
        reports.Controls.AddRange([reportCards, reportHelp, printReport]);
        printReport.Click += PrintReport;
        views.Pages.Add(reports);
        var payroll = new RadPageViewPage { Text = "Payroll" };
        payrollSummary = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 36 };
        payrollGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        var exportPayroll = new RadButton { Text = "Export Payroll", Dock = DockStyle.Bottom };
        payroll.Controls.AddRange([payrollGrid, payrollSummary, exportPayroll]);
        views.Pages.Add(payroll);
        exportPayroll.Click += ExportPayrollCsv;
        postingPage = new RadPageViewPage { Text = "Posting Center" };
        postingFeedback = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 30 };
        postingSummary = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 30,
            Text = "Faculty Ready: 0 | Student Packet Rows: 0 | Payroll Ready: 0 | Needs Review: 0" };
        postingHistory = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        postingPreview = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        var postingGrids = new SplitContainer { Dock = DockStyle.Fill, Orientation = Orientation.Horizontal,
            Panel1MinSize = 35, Panel2MinSize = 35, SplitterWidth = 5 };
        postingGrids.Panel1.Controls.Add(postingPreview);
        postingGrids.Panel2.Controls.Add(postingHistory);
        refreshPostingHistory = new RadButton { Text = "Refresh Posting History", Width = 145 };
        advancePostingBatch = new RadButton { Text = "Approve", Width = 110, Enabled = false };
        var postingActions = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true };
        var saveFacultyBatch = new RadButton { Text = "Save Faculty Batch", Width = 122, Tag = "faculty_attendance" };
        var applyFaculty = new RadButton { Text = "Apply Faculty Attendance", Width = 165 };
        var saveStudentBatch = new RadButton { Text = "Save Student Batch", Width = 122, Tag = "student_attendance" };
        var savePayrollBatch = new RadButton { Text = "Save Payroll Batch", Width = 122, Tag = "payroll" };
        var copyStudentPacket = new RadButton { Text = "Copy Student Packet", Width = 135 };
        var exportStudentPacket = new RadButton { Text = "Export Student Packet", Width = 135 };
        var copyPayrollSummary = new RadButton { Text = "Copy Payroll Summary", Width = 140 };
        postingActions.Controls.AddRange([refreshPostingHistory, advancePostingBatch, saveFacultyBatch, applyFaculty, saveStudentBatch,
            savePayrollBatch, copyStudentPacket, exportStudentPacket, copyPayrollSummary]);
        copyPayrollSummary.Click += CopyPayrollPostingSummary;
        copyStudentPacket.Click += CopyStudentPacket;
        exportStudentPacket.Click += ExportStudentPacket;
        saveFacultyBatch.Click += SavePostingBatch;
        applyFaculty.Click += ApplyFacultyAttendance;
        saveStudentBatch.Click += SavePostingBatch;
        savePayrollBatch.Click += SavePostingBatch;
        postingPage.Controls.AddRange([postingGrids, postingFeedback, postingSummary, postingActions]);
        views.Pages.Add(postingPage);
        views.SelectedPageChanged += PostingPageChanged;
        refreshPostingHistory.Click += LoadPostingHistory;
        advancePostingBatch.Click += AdvancePostingBatch;
        postingHistory.CurrentRowChanged += PostingSelectionChanged;
        auditPage = new RadPageViewPage { Text = "Audit" };
        auditGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        auditFeedback = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 30 };
        refreshAudit = new RadButton { Text = "Refresh Audit", Dock = DockStyle.Bottom };
        var correctionFields = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8) };
        correctionEvent = new RadLabel { Text = "No event selected", Dock = DockStyle.Top, AutoSize = false, Height = 28 };
        correctionIn = new RadTextBox { NullText = "HH:mm", Width = 70, MaxLength = 30, AccessibleName = "Corrected in time" };
        correctionOut = new RadTextBox { NullText = "HH:mm", Width = 70, MaxLength = 30, AccessibleName = "Corrected out time" };
        correctionStatus = new RadTextBox { Width = 100, MaxLength = 40, AccessibleName = "Corrected status" };
        correctionLate = new RadTextBox { Width = 55, AccessibleName = "Corrected late minutes" };
        correctionReason = new RadTextBox { Width = 180, MaxLength = 500, AccessibleName = "Correction reason" };
        var saveCorrection = new RadButton { Text = "Save Correction", Width = 110 };
        correctionFields.Controls.AddRange([new RadLabel { Text = "In Time" }, correctionIn, new RadLabel { Text = "Out Time" },
            correctionOut, new RadLabel { Text = "Corrected Status" }, correctionStatus, new RadLabel { Text = "Late Minutes" },
            correctionLate, new RadLabel { Text = "Reason" }, correctionReason, saveCorrection]);
        auditPage.Controls.AddRange([auditGrid, auditFeedback, correctionFields, correctionEvent, refreshAudit]);
        saveCorrection.Click += SaveCorrection;
        views.Pages.Add(auditPage);
        views.SelectedPageChanged += AuditPageChanged;
        refreshAudit.Click += LoadAudit;
        var workflowPage = new RadPageViewPage { Text = "Workflow" };
        var workflowFields = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(8) };
        workflowPerson = new RadTextBox { Width = 140, MaxLength = 45, NullText = "Person ID (optional)" };
        workflowType = new RadDropDownList { Width = 100, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        foreach (string type in new[] { "", "student", "teacher", "staff" })
            workflowType.Items.Add(new RadListDataItem(type.Length == 0 ? "All types" : type, type));
        workflowStage = new RadDropDownList { Width = 130, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        foreach (string stage in new[] { "raw_logs", "reviewed", "approved", "payroll_locked", "posted" })
            workflowStage.Items.Add(new RadListDataItem(stage.Replace('_', ' '), stage));
        workflowType.SelectedIndex = workflowStage.SelectedIndex = 0;
        workflowNotes = new RadTextBox { Width = 200, MaxLength = 500, NullText = "Notes" };
        var saveWorkflow = new RadButton { Text = "Save Stage", Width = 100 };
        var refreshWorkflow = new RadButton { Text = "Refresh Workflow", Width = 120 };
        var reviewDay = new RadButton { Text = "Review Day", Width = 100, Tag = "reviewed" };
        var approveDay = new RadButton { Text = "Approve Day", Width = 100, Tag = "approved" };
        var lockDay = new RadButton { Text = "Payroll Lock", Width = 100, Tag = "payroll_locked" };
        var postDay = new RadButton { Text = "Mark Posted", Width = 100, Tag = "posted" };
        workflowFields.Controls.AddRange([new RadLabel { Text = "Stage" }, workflowStage,
            new RadLabel { Text = "Person Type" }, workflowType, new RadLabel { Text = "Person ID" }, workflowPerson,
            new RadLabel { Text = "Notes" }, workflowNotes, saveWorkflow, refreshWorkflow,
            reviewDay, approveDay, lockDay, postDay]);
        refreshWorkflow.Click += RefreshWorkflow;
        reviewDay.Click += QuickWorkflow;
        approveDay.Click += QuickWorkflow;
        lockDay.Click += QuickWorkflow;
        postDay.Click += QuickWorkflow;
        workflowFeedback = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 30 };
        workflowGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        workflowPage.Controls.AddRange([workflowGrid, workflowFeedback, workflowFields]);
        views.Pages.Add(workflowPage);
        saveWorkflow.Click += SaveWorkflow;
        conflictsPage = new RadPageViewPage { Text = "Conflicts" };
        conflictsGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        conflictsFeedback = new RadLabel { Dock = DockStyle.Top, AutoSize = false, Height = 30 };
        refreshConflicts = new RadButton { Text = "Refresh Conflicts", Dock = DockStyle.Bottom };
        conflictsPage.Controls.AddRange([conflictsGrid, conflictsFeedback, refreshConflicts]);
        views.Pages.Add(conflictsPage);
        refreshConflicts.Click += RefreshConflicts;
        views.SelectedPageChanged += ConflictsPageChanged;
        var scanReview = new RadPageViewPage { Text = "Scan Review" };
        scanReviewFilter = new RadDropDownList { Dock = DockStyle.Top, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        scanReviewFilter.Items.Add(new RadListDataItem("Low Confidence", "low"));
        scanReviewFilter.Items.Add(new RadListDataItem("Duplicate Scans", "duplicates"));
        scanReviewGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        scanReviewStatus = new RadLabel { Dock = DockStyle.Bottom, Height = 28, AutoSize = false };
        var correctReviewScan = new RadButton { Text = "Correct Selected Scan", Dock = DockStyle.Bottom };
        scanReview.Controls.AddRange([scanReviewGrid, scanReviewFilter, scanReviewStatus, correctReviewScan]);
        correctReviewScan.Click += SelectCorrection;
        views.Pages.Add(scanReview);
        scanReviewFilter.SelectedIndex = 0;
        scanReviewFilter.SelectedIndexChanged += ScanReviewChanged;
        var livePage = new RadPageViewPage { Text = "Live Ops" };
        liveSummary = new RadLabel { Dock = DockStyle.Top, Height = 32, AutoSize = false };
        liveHealth = new RadLabel { Dock = DockStyle.Bottom, Height = 32, AutoSize = false };
        liveGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        livePage.Controls.AddRange([liveGrid, liveSummary, liveHealth]);
        views.Pages.Add(livePage);
        var dashboardPage = new RadPageViewPage { Text = "Dashboard" };
        dashboardMetrics = new RadLabel { Dock = DockStyle.Top, Height = 125, AutoSize = false,
            Text = "No attendance records loaded." };
        dashboardPage.Controls.Add(dashboardMetrics);
        views.Pages.Add(dashboardPage);
        registryPage = new RadPageViewPage { Text = "Face Registry" };
        registryGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        registryStatus = new RadLabel { Dock = DockStyle.Top, Height = 30, AutoSize = false };
        refreshRegistry = new RadButton { Text = "Refresh Registry", Dock = DockStyle.Bottom };
        var removeFace = new RadButton { Text = "Remove Selected Face", Dock = DockStyle.Bottom };
        registryPage.Controls.AddRange([registryGrid, registryStatus, removeFace, refreshRegistry]);
        removeFace.Click += RemoveFace;
        views.Pages.Add(registryPage);
        refreshRegistry.Click += RefreshRegistry;
        views.SelectedPageChanged += RegistryPageChanged;
        var faceDuplicatesPage = new RadPageViewPage { Text = "Duplicate Faces" };
        faceDuplicatesGrid = new RadGridView { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false,
            ShowGroupPanel = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill };
        faceDuplicatesStatus = new RadLabel { Dock = DockStyle.Top, Height = 30, AutoSize = false };
        refreshFaceDuplicates = new RadButton { Text = "Find Duplicate Faces", Dock = DockStyle.Bottom };
        faceDuplicatesPage.Controls.AddRange([faceDuplicatesGrid, faceDuplicatesStatus, refreshFaceDuplicates]);
        views.Pages.Add(faceDuplicatesPage);
        refreshFaceDuplicates.Click += RefreshFaceDuplicates;
        apply.Click += ApplyShiftRules;
        reset.Click += ResetShiftRules;
        status = new RadLabel { Dock = DockStyle.Bottom, AutoSize = false, Height = 32 };
        Controls.AddRange([views, status, filters]);
        Text = "Facial Attendance Center";
        MinimumSize = new Size(720, 430);
        Size = new Size(1100, 650);
        Shown += LoadRecords;
        enableTime.ToggleStateChanged += TimeFilterChanged;
        load.Click += LoadRecords;
        clear.Click += ClearFilters;
        export.Click += ExportCsv;
        exportDaily.Click += ExportDailyCsv;
        copyVisible.Click += CopyVisible;
    }
}
