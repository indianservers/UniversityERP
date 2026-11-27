using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.ClassAttendanceData;

namespace Institute_Management_Software;

public sealed partial class ClassAttendance : RadForm
{
    private Metadata? metadata;
    private Workspace? workspace;
    private string? draftPath;
    private string? draftRevision;
    private bool ownsDraft;
    private ClassAttendanceDraftStore.EditorDraft? editorDraft;
    private string[] editorBaseline = [];
    private bool rejectingDateChange;
    private int renderedScopeIndex;
    private bool rejectingScopeChange;
    private DateTime[] months = [];
    private DateTime selectedDate;
    private int monthIndex;
    private bool busy;
    private bool rendering;
    private bool renderingQueued;
    private readonly HashSet<DateTime> selectedMonths = [];
    private readonly Dictionary<(Scope, DateTime), DateChange> dateDraft = new();
    private readonly List<MonthChange> monthDraft = [];
    private Dictionary<(Scope, DateTime), DateValue> dates = new();
    private Dictionary<(Scope, DateTime), MonthValue> monthly = new();
    private readonly List<Draft> undo = [], redo = [];

    private sealed record Choice(string Title, Scope? Scope);
    private sealed record Draft(DateChange[] Dates, MonthChange[] Months);
    private sealed record CalendarWeek(string Sun, string Mon, string Tue, string Wed, string Thu, string Fri, string Sat);
    private sealed record SummaryRow(Scope Scope, decimal Working, decimal Holidays, string Hours)
    {
        public string Class => Scope.Title;
    }
    private sealed class MonthRow(DateTime month, MonthValue value, MonthValue actual, bool selected)
    {
        public DateTime Month { get; } = month;
        public string Name => Month.ToString("MMMM yyyy");
        public int CalendarDays => DateTime.DaysInMonth(Month.Year, Month.Month);
        public bool Pick { get; set; } = selected;
        public string Working { get; set; } = Fmt(value.Working);
        public string Holidays { get; set; } = Fmt(value.Holidays);
        public string Hours { get; set; } = value.Hours.HasValue ? Fmt(value.Hours) : "";
        public decimal Unmarked => CalendarDays - value.Working - (value.Holidays ?? 0);
        public string Source => value.Source == "calendar" ? "Calendar" :
            actual.Working == value.Working ? value.Source : $"{value.Source} · Calendar {Fmt(actual.Working)}";
    }

    public ClassAttendance()
    {
        InitializeComponent();
        ArrangeAttendanceWorkspace();
    }

    private void ArrangeAttendanceWorkspace()
    {
        var ink = Color.FromArgb(15, 52, 103);
        var page = Color.FromArgb(224, 237, 252);
        var card = Color.FromArgb(244, 249, 255);
        layout.SuspendLayout();
        toolbar.SuspendLayout();
        layout.BackColor = page;
        layout.ColumnCount = 2;
        layout.ColumnStyles[0] = new ColumnStyle(SizeType.Percent, 26);
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 74));
        layout.SetCellPosition(toolbar, new TableLayoutPanelCellPosition(1, 0));
        layout.SetRowSpan(toolbar, 2);
        toolbar.Controls.Remove(toolbarFooter);
        toolbar.RowStyles.RemoveAt(2);
        toolbar.RowCount = 2;
        toolbar.ColumnStyles[0] = new ColumnStyle(SizeType.Percent, 18);
        toolbar.ColumnStyles[1] = new ColumnStyle(SizeType.Percent, 30);
        toolbar.ColumnStyles[2] = new ColumnStyle(SizeType.Percent, 25);
        toolbar.ColumnStyles[3] = new ColumnStyle(SizeType.Percent, 27);
        layout.Controls.Add(toolbarFooter, 0, 3);
        foreach (Control control in new Control[] { toolbarFooter, metrics, calendarTabs, pageNote })
            layout.SetColumnSpan(control, 2);
        layout.RowStyles[0].Height = 34;
        layout.RowStyles[1].Height = 23;
        layout.RowStyles[3].Height = 52;
        toolbarFooter.RowStyles[0].Height = 34;
        toolbarActions.WrapContents = true;
        toolbarActions.AutoScroll = false;
        approvals.Text = "More Tools";
        heading.Font = new Font("Segoe UI", 17, FontStyle.Bold);
        heading.ForeColor = ink;
        heading.Image = AttendanceIcon("\uE787", ink, 28);
        heading.TextImageRelation = TextImageRelation.ImageBeforeText;
        layout.Paint += (_, e) =>
        {
            var bounds = new Rectangle(0, 0, layout.ClientSize.Width, 130);
            if (bounds.Width == 0) return;
            using var gradient = new System.Drawing.Drawing2D.LinearGradientBrush(
                bounds, Color.FromArgb(248, 252, 255), Color.FromArgb(182, 212, 248), 12f);
            e.Graphics.FillRectangle(gradient, bounds);
        };
        subtitle.Text = "Daywise Attendance (Institute Calendar)";
        dayPage.Text = "Daywise Attendance";
        monthPage.Text = "Monthwise Attendance";
        void StyleTabs()
        {
            foreach (var tab in new[] { dayPage, monthPage })
            {
                bool active = calendarTabs.SelectedPage == tab;
                tab.Item.DrawFill = true;
                tab.Item.BackColor = active ? Color.FromArgb(17, 89, 177) : Color.FromArgb(235, 245, 255);
                tab.Item.ForeColor = active ? Color.White : ink;
                tab.Item.GradientStyle = Telerik.WinControls.GradientStyles.Solid;
            }
        }
        calendarTabs.SelectedPageChanged += (_, _) => StyleTabs();
        StyleTabs();
        dayLayout.ColumnStyles[0].Width = 57;
        dayLayout.ColumnStyles[1].Width = 43;
        monthLayout.ColumnStyles[0].Width = 65;
        monthLayout.ColumnStyles[1].Width = 35;
        calendarLayout.RowStyles[2].Height = 32;
        monthSidebar.RowStyles[4].Height = 66;
        quickActions.SetFlowBreak(resetMonths, true);
        foreach (var (button, glyph) in new[]
        {
            (copyPrevious, "\uE8C8"), (autoCalculate, "\uE8EF"), (saveCalendar, "\uE74E"),
            (undoButton, "\uE7A7"), (redoButton, "\uE7A6"), (reloadCalendar, "\uE72C"),
            (changeHistory, "\uE81C"), (reconcileTotals, "\uE9D9"), (applyDay, "\uE73E"),
            (sameDays, "\uE787"), (copyMonth, "\uE8C8"), (resetMonths, "\uE72C"),
            (clearMonths, "\uE74D"), (restoreMonths, "\uE7A7"), (autoMonths, "\uE8EF")
        })
        {
            bool primary = button == saveCalendar || button == applyDay;
            button.ForeColor = primary ? Color.White : ink;
            button.Font = new Font("Segoe UI", 9, FontStyle.Bold);
            button.MinimumSize = new Size(0, 25);
            button.Padding = new Padding(6, 0, 6, 0);
            button.Image = AttendanceIcon(glyph, button.ForeColor, 15);
            button.TextImageRelation = TextImageRelation.ImageBeforeText;
            var fill = button.ButtonElement.ButtonFillElement;
            fill.BackColor = primary ? Color.FromArgb(49, 133, 220) : Color.FromArgb(247, 251, 255);
            fill.BackColor2 = primary ? Color.FromArgb(0, 68, 153) : Color.FromArgb(198, 221, 250);
            fill.NumberOfColors = 2;
            fill.GradientStyle = Telerik.WinControls.GradientStyles.Linear;
        }
        calendarGrid.ShowRowHeaderColumn = false;
        calendarGrid.TableElement.RowHeight = 32;
        foreach (var grid in new[] { monthGrid, daySummary, monthSummary })
            grid.EnableAlternatingRowColor = true;
        monthGrid.Columns[0].Width = 42;
        monthGrid.Columns[1].Width = 125;
        monthGrid.Columns[7].Width = 155;
        foreach (var summary in new[] { daySummary, monthSummary })
        {
            summary.Columns[0].Width = 210;
            summary.Columns[1].Width = 75;
            summary.Columns[2].Width = 75;
            summary.Columns[3].Width = 65;
        }
        foreach (var panel in new[] { calendarLayout, daySidebar, monthMatrixLayout, monthSidebar })
        {
            panel.BackColor = card;
            panel.Padding = new Padding(8);
            panel.Margin = new Padding(4);
        }
        editorHeading.ForeColor = daySummaryTitle.ForeColor = monthSummaryTitle.ForeColor = ink;
        monthHeading.Font = new Font("Segoe UI", 11, FontStyle.Bold);
        var legend = new FlowLayoutPanel
        {
            AutoSize = true, Dock = DockStyle.Right, WrapContents = false
        };
        foreach (var (label, color) in new[]
        {
            ("Working Day", Color.FromArgb(221, 242, 215)),
            ("Holiday", Color.FromArgb(255, 205, 205)),
            ("Unmarked", Color.FromArgb(238, 242, 248))
        })
        {
            legend.Controls.Add(new Label
            {
                Text = label, AutoSize = true, BackColor = color, ForeColor = ink,
                Margin = new Padding(3), Padding = new Padding(5, 3, 5, 3)
            });
        }
        calendarHeader.Controls.Add(legend);
        toolbar.ResumeLayout();
        layout.ResumeLayout();
    }

    private Bitmap AttendanceIcon(string glyph, Color color, int size)
    {
        var icon = new Bitmap(size, size);
        using var graphics = Graphics.FromImage(icon);
        using var font = new Font("Segoe MDL2 Assets", size - 2, GraphicsUnit.Pixel);
        using var brush = new SolidBrush(color);
        using var alignment = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        graphics.DrawString(glyph, font, brush, new RectangleF(0, 0, size, size), alignment);
        Disposed += (_, _) => icon.Dispose();
        return icon;
    }

    private void ChangeHistoryClick(object? sender, EventArgs e)
    {
        if (workspace == null) return;
        using var dialog = new ClassAttendanceHistory(workspace.History);
        dialog.ShowDialog(this);
    }

    private async void ApproveMonthClick(object? sender, EventArgs e) => await ChangeApprovalAsync(true);
    private async void ReopenMonthClick(object? sender, EventArgs e) => await ChangeApprovalAsync(false);

    private void ImportCalendarClick(object? sender, EventArgs e)
    {
        var baseline = workspace;
        var allowed = metadata?.Scopes;
        if (!CanEdit || baseline == null || allowed == null || !ResolveUnappliedDate()) return;
        monthGrid.EndEdit();
        using var file = new OpenFileDialog { Filter = "CSV and Excel files|*.csv;*.xlsx;*.xls", CheckFileExists = true };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        TryDraft(() =>
        {
            var result = Path.GetExtension(file.FileName).ToLowerInvariant() switch
            {
                ".csv" => ClassAttendanceImport.ReadCsv(file.FileName, months, allowed, Targets),
                ".xlsx" or ".xls" => ClassAttendanceImport.ReadWorkbook(file.FileName, months, allowed, Targets),
                _ => throw new InvalidOperationException("Choose a CSV or Excel (.xlsx or .xls) file.")
            };
            var rows = result.Entries.Take(200).Select(item => new ClassAttendanceImportPreview.PreviewRow(
                item.Row, item.Scope.Title, item.Period.ToString(item.Month == null ? "yyyy-MM-dd" : "yyyy-MM", CultureInfo.InvariantCulture),
                item.Month == null ? EffectiveDate(dates, item.Scope, item.Period, out _).Status
                    : $"{Fmt(EffectiveMonth(monthly, dates, item.Scope, item.Period).Working)} days",
                item.Date?.Status ?? $"{Fmt(item.Month?.Working)} days")).ToArray();
            using var preview = new ClassAttendanceImportPreview(result, rows);
            if (preview.ShowDialog(this) != DialogResult.OK || result.Errors.Length != 0) return;
            var entries = result.Entries.Where(item => !preview.PreserveHolidays || item.Date?.Status != "working" ||
                EffectiveDate(dates, item.Scope, item.Period, out _).Status != "holiday").ToArray();
            foreach (var item in entries)
                if (FindApproval(baseline.Approvals, item.Scope, item.Period) != null)
                    throw new InvalidOperationException($"{item.Period:yyyy-MM} is approved and locked. Reopen it before importing.");
            if (entries.Length == 0)
            {
                Status("No entries staged. Existing holidays were preserved.");
                return;
            }
            RecordUndo();
            foreach (var item in entries)
            {
                if (item.Month is { } monthlyValue) StageMonth(new MonthChange(item.Scope, item.Period, monthlyValue));
                else if (item.Date is { } dateValue) StageDate(new DateChange(item.Scope, item.Period, dateValue));
            }
            Render();
            Status($"{entries.Length} entries imported to draft. Use Save All Changes to commit them.");
        });
    }

    private void DownloadImportTemplateClick(object? sender, EventArgs e)
    {
        if (!CanEdit) return;
        using var file = new SaveFileDialog
        {
            Filter = "CSV file|*.csv", FileName = "ClassAttendance-Import-Template.csv",
            AddExtension = true, DefaultExt = "csv"
        };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        TryDraft(() =>
        {
            ClassAttendanceExport.Csv(file.FileName,
                ClassAttendanceExport.CreateImportTemplate(IsMonthly, IsMonthly ? months[0] : CurrentMonth));
            Status("Working-day import template saved.");
        });
    }

    private async void ExportCalendarClick(object? sender, EventArgs e)
    {
        var baseline = workspace;
        var scopes = Targets;
        if (baseline == null || scopes.Length == 0 || busy || !ResolveUnappliedDate()) return;
        monthGrid.EndEdit();
        bool monthlyView = IsMonthly;
        string scopeLabel = ScopeTitle();
        using var options = new ClassAttendanceExportDialog
        {
            Context = $"{baseline.Year} · {scopeLabel}{Environment.NewLine}Exports contain working-day master data only."
        };
        if (options.ShowDialog(this) != DialogResult.OK) return;
        var format = options.Format;
        bool includeDraft = options.IncludeDraft;
        var exportDates = includeDraft ? dates : baseline.Dates;
        var exportMonths = includeDraft ? monthly : baseline.Monthly;
        var periods = months;
        if (format == ClassAttendanceExportDialog.Output.Print)
        {
            try
            {
                var sheet = monthlyView ? ClassAttendanceExport.CreateMonths(exportDates, exportMonths, scopes, periods)
                    : ClassAttendanceExport.CreateDates(exportDates, scopes, periods);
                if (ClassAttendanceExport.Print(this, sheet, baseline.Year, scopeLabel, monthlyView, includeDraft))
                    Status("Working-day calendar sent to the printer.");
            }
            catch (Exception error) when (error is System.Drawing.Printing.InvalidPrinterException or
                System.ComponentModel.Win32Exception or InvalidOperationException)
            {
                Status(error.Message, true);
            }
            return;
        }
        string extension = format switch
        {
            ClassAttendanceExportDialog.Output.Excel => "xlsx",
            ClassAttendanceExportDialog.Output.Csv => "csv",
            ClassAttendanceExportDialog.Output.Calendar => "ics",
            _ => "pdf"
        };
        string filename = System.Text.RegularExpressions.Regex.Replace($"ClassAttendance-{baseline.Year}-{scopeLabel}", "[^a-zA-Z0-9-]", "_");
        using var file = new SaveFileDialog
        {
            Filter = $"{extension.ToUpperInvariant()} file|*.{extension}", FileName = $"{filename}.{extension}",
            AddExtension = true, DefaultExt = extension
        };
        if (file.ShowDialog(this) != DialogResult.OK) return;
        string path = file.FileName;
        await RunAsync(async () =>
        {
            await Task.Run(() =>
            {
                bool both = format == ClassAttendanceExportDialog.Output.Excel;
                bool calendarFile = format == ClassAttendanceExportDialog.Output.Calendar;
                var dated = both || calendarFile || !monthlyView ? ClassAttendanceExport.CreateDates(exportDates, scopes, periods) : null;
                var totals = both || (!calendarFile && monthlyView) ? ClassAttendanceExport.CreateMonths(exportDates, exportMonths, scopes, periods) : null;
                switch (format)
                {
                    case ClassAttendanceExportDialog.Output.Excel: FeeReportExport.Excel(path, totals!, dated!); break;
                    case ClassAttendanceExportDialog.Output.Calendar: ClassAttendanceExport.CalendarFile(path, dated!, baseline.Year); break;
                    case ClassAttendanceExportDialog.Output.Csv: ClassAttendanceExport.Csv(path, (monthlyView ? totals : dated)!); break;
                    default: ClassAttendanceExport.Pdf(path, (monthlyView ? totals : dated)!, baseline.Year, scopeLabel, monthlyView, includeDraft); break;
                }
            });
            if (!IsDisposed) Status("Working-day export saved.");
        });
    }

    private async Task ChangeApprovalAsync(bool locked)
    {
        var baseline = workspace;
        if (!CanEdit || baseline == null || !ResolveUnappliedDate()) return;
        if (Dirty)
        {
            Status("Save or reset pending changes before approving or reopening months.", true);
            return;
        }
        var month = CurrentMonth;
        var scopes = Targets;
        string title = locked ? "Approve and Lock Month" : "Reopen Approved Month";
        string action = locked ? "Approve / Lock" : "Reopen Month";
        string explanation = locked ? "Editing will be blocked for this scope and inherited calendars until reopened."
            : "Reopening permits edits and records the reason in history.";
        var fields = Prompt(title, $"{month:MMMM yyyy} · {ScopeTitle()}{Environment.NewLine}{explanation}", action, ("Reason", ""));
        if (fields == null) return;
        await RunAsync(async () =>
        {
            var updated = await ChangeApprovalsAsync(baseline, scopes, month, locked, fields[0].Trim());
            if (IsDisposed) return;
            workspace = updated;
            draftRevision = updated.Revision;
            RebuildDraft();
            Status(locked ? $"{month:MMMM yyyy} approved and locked." : $"{month:MMMM yyyy} reopened.");
        });
    }

    private void ReconcileTotalsClick(object? sender, EventArgs e)
    {
        if (!CanEdit || !ResolveUnappliedDate()) return;
        var differences = from scope in Targets
                          from month in months
                          let total = EffectiveMonth(monthly, dates, scope, month)
                          let calendar = CalendarTotals(dates, scope, month)
                          where total.Source != "calendar" && (total.Working != calendar.Working ||
                              (total.Hours.HasValue && calendar.Hours.HasValue && total.Hours != calendar.Hours))
                          select new ClassAttendanceReconciliation.Difference(scope, month, total, calendar);
        using var dialog = new ClassAttendanceReconciliation(differences.ToArray());
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        if (dialog.Review is { } review)
        {
            var choices = applyScope.Items.Cast<RadListDataItem>();
            applyScope.SelectedItem = choices.First(item => item.Value is Choice choice && choice.Scope == review.Scope);
            calendarTabs.SelectedPage = dayPage;
            ShowMonth(Array.IndexOf(months, review.Period));
            return;
        }
        TryDraft(() =>
        {
            var changes = dialog.Selection.Select(item => new MonthChange(item.Scope, item.Period, dialog.KeepOverride
                ? item.Total with { Review = dialog.Reason } : item.Calendar)).ToArray();
            foreach (var change in changes) ValidateMonth(change.Month, change.Value);
            RecordUndo();
            foreach (var change in changes) StageMonth(change);
            Render();
        });
    }

    private Scope[] Targets => applyScope.SelectedItem?.Value is Choice choice
        ? choice.Scope is Scope scope ? [scope] : selectedClasses.CheckedItems.Cast<Scope>().ToArray()
        : [Institute];
    private Scope Primary => Targets.FirstOrDefault() is { Course: not null } scope ? scope : Institute;
    private DateTime CurrentMonth => months[monthIndex];
    private bool CanEdit => workspace != null && !busy && Targets.Length > 0;
    private bool Dirty => dateDraft.Count + monthDraft.Count > 0;
    private bool HasLocalDraft => Dirty || editorDraft != null;
    private bool IsMonthly => calendarTabs.SelectedPage == monthPage;
    private static string Fmt(decimal? value) => value?.ToString("0.##", CultureInfo.InvariantCulture) ?? "Not set";

    private async void CalendarLoaded(object? sender, EventArgs e)
    {
        if (!DesignMode) await OpenCalendarAsync();
    }

    private Task OpenCalendarAsync() => RunAsync(async () =>
    {
        var info = await LoadMetadataAsync();
        if (IsDisposed) return;
        metadata = info;
        rendering = true;
        try
        {
            academicYear.Items.Clear();
            foreach (string year in info.Years) academicYear.Items.Add(year);
            SelectText(academicYear, info.CurrentYear);
            applyScope.Items.Clear();
            applyScope.Items.Add(new RadListDataItem(Institute.Title) { Value = new Choice(Institute.Title, Institute) });
            applyScope.Items.Add(new RadListDataItem("Selected Classes…") { Value = new Choice("Selected Classes", null) });
            foreach (var scope in info.Scopes)
                applyScope.Items.Add(new RadListDataItem(scope.Title) { Value = new Choice(scope.Title, scope) });
            applyScope.SelectedIndex = 0;
            selectedClasses.Items.Clear();
            foreach (var scope in info.Scopes.Where(IsClass)) selectedClasses.Items.Add(scope);
            selectedClasses.DisplayMember = nameof(Scope.Title);
            holidayType.Items.Clear();
            foreach (var item in HolidayTypes) holidayType.Items.Add(item);
        }
        finally { rendering = false; }
        await LoadYearAsync(info.CurrentYear);
    });

    private async Task LoadYearAsync(string year)
    {
        var data = await LoadAsync(year);
        if (IsDisposed) return;

        workspace = data;
        draftPath = ClassAttendanceDraftStore.PathFor(year);
        draftRevision = data.Revision;
        ownsDraft = false;
        editorDraft = null;
        months = SchoolMonths(year);
        monthIndex = Math.Max(0, Array.IndexOf(months, MonthOf(DateTime.Today)));
        selectedDate = CurrentMonth;
        dateDraft.Clear();
        monthDraft.Clear();
        undo.Clear();
        redo.Clear();
        selectedMonths.Clear();
        RebuildDraft();
        rendering = true;
        try
        {
            monthChoice.Items.Clear();
            foreach (var month in months)
                monthChoice.Items.Add(new RadListDataItem(month.ToString("MMMM yyyy")) { Value = month });
            monthChoice.SelectedIndex = monthIndex;
            RecoverDraft(data);
        }
        finally { rendering = false; }
    }

    private void RecoverDraft(Workspace baseline)
    {
        if (draftPath == null) return;
        try
        {
            var saved = ClassAttendanceDraftStore.Load(draftPath);
            if (saved == null || (saved.Entries.Length == 0 && saved.Editor == null)) return;
            bool changed = saved.Revision != baseline.Revision;
            if (!Confirm($"A draft saved {saved.SavedAt.ToLocalTime():g} contains {saved.Entries.Length} changes. " +
                (saved.Editor != null ? "It also contains unapplied date editor values. " : "") +
                (changed ? "MySQL records changed since this draft was saved. Review before saving. " : "") +
                "Restore it now? Select No to discard the local draft.", "Restore Recovered Draft"))
            {
                File.Delete(draftPath);
                return;
            }
            var entries = saved.Entries.Where(item => months.Contains(MonthOf(item.Date))).ToArray();
            var recoveredDates = entries.Where(item => !item.IsMonthly).Select(item => item.ToDate()).ToArray();
            var recoveredMonths = entries.Where(item => item.IsMonthly).Select(item => item.ToMonth()).ToArray();
            var recoveredSelection = saved.CalendarDate;
            RecordUndo();
            foreach (var change in recoveredDates)
            {
                dateDraft[(change.Scope, change.Date)] = change;
            }
            monthDraft.AddRange(recoveredMonths);
            editorDraft = saved.Editor;
            if (editorDraft != null && DateTime.TryParseExact(editorDraft.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out DateTime editorDay))
            {
                recoveredSelection = editorDay;
                var editorScope = new Scope(editorDraft.Course, editorDraft.Section);
                var item = applyScope.Items.Cast<RadListDataItem>().FirstOrDefault(option =>
                    option.Value is Choice choice && choice.Scope == editorScope);
                if (item != null) applyScope.SelectedItem = item;
            }
            if (recoveredSelection is DateTime recoveredDay)
            {
                int index = Array.IndexOf(months, MonthOf(recoveredDay));
                if (index >= 0)
                {
                    monthIndex = index;
                    selectedDate = recoveredDay;
                }
            }
            calendarTabs.SelectedPage = saved.MonthlyView ? monthPage : dayPage;
            draftRevision = saved.Revision;
            ownsDraft = true;
            RebuildDraft();
            Status(changed ? "Draft recovered. Review against the latest records before saving." : "Unsaved changes recovered.");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            Status("Could not read the local working-day draft. " + error.Message, true);
        }
    }

    private void PersistDraft()
    {
        if (draftPath == null || draftRevision == null || busy) return;
        try
        {
            if (HasLocalDraft)
            {
                ClassAttendanceDraftStore.Save(draftPath, new ClassAttendanceDraftStore.SavedDraft
                {
                    Revision = draftRevision, SavedAt = DateTime.UtcNow, SelectedDay = ClassAttendanceDraftStore.FormatDay(selectedDate),
                    MonthlyView = IsMonthly,
                    Editor = editorDraft,
                    Entries = dateDraft.Values.Select(ClassAttendanceDraftStore.Entry.From)
                        .Concat(monthDraft.Select(ClassAttendanceDraftStore.Entry.From)).ToArray()
                });
                ownsDraft = true;
            }
            else if (ownsDraft)
            {
                File.Delete(draftPath);
                ownsDraft = false;
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            Status("Could not update local draft recovery. " + error.Message, true);
        }
    }

    private async void AcademicYearChanged(object? sender, EventArgs e)
    {
        if (rendering || busy || academicYear.SelectedItem?.Text is not string year || year == workspace?.Year) return;
        if (HasLocalDraft && !Confirm("Keep unsaved changes as a local draft and switch academic year?", "Switch Academic Year"))
        {
            rendering = true;
            try { SelectText(academicYear, workspace!.Year); }
            finally { rendering = false; }
            return;
        }
        PersistDraft();
        await RunAsync(() => LoadYearAsync(year));
        if (!IsDisposed && workspace?.Year is string current)
        {
            rendering = true;
            try { SelectText(academicYear, current); }
            finally { rendering = false; }
        }
    }

    private async void ReloadCalendarClick(object? sender, EventArgs e)
    {
        if (workspace == null) await OpenCalendarAsync();
        else if (!HasLocalDraft || Confirm("Keep unsaved changes as a local draft and reload saved records?", "Reload calendar"))
        {
            PersistDraft();
            await RunAsync(() => LoadYearAsync(workspace.Year));
        }
    }

    private void ScopeChanged(object? sender, EventArgs e)
    {
        if (rendering) return;
        int requested = applyScope.SelectedIndex;
        if (editorDraft == null || requested == renderedScopeIndex)
        {
            Render();
            return;
        }
        rendering = true;
        try { applyScope.SelectedIndex = renderedScopeIndex; }
        finally { rendering = false; }
        if (!rejectingScopeChange && ResolveUnappliedDate())
        {
            rendering = true;
            try { applyScope.SelectedIndex = requested; }
            finally { rendering = false; }
        }
        else if (!rejectingScopeChange)
        {
            rejectingScopeChange = true;
            BeginInvoke(new Action(() => rejectingScopeChange = false));
        }
        Render();
    }

    private void SelectedClassChanged(object? sender, ItemCheckEventArgs e)
    {
        if (rendering) return;
        if (!ResolveUnappliedDate())
        {
            e.NewValue = e.CurrentValue;
            return;
        }
        QueueRender();
    }

    private void TabChanged(object? sender, EventArgs e)
    {
        if (rendering) return;
        if (IsMonthly && !ResolveUnappliedDate())
        {
            rendering = true;
            try { calendarTabs.SelectedPage = dayPage; }
            finally { rendering = false; }
        }
        Render();
    }

    private void MonthChanged(object? sender, EventArgs e)
    {
        if (rendering || monthChoice.SelectedIndex < 0 || workspace == null) return;
        ShowMonth(monthChoice.SelectedIndex);
    }

    private void PrevMonthClick(object? sender, EventArgs e) => ShowMonth((monthIndex + 11) % 12);
    private void NextMonthClick(object? sender, EventArgs e) => ShowMonth((monthIndex + 1) % 12);
    private void TodayClick(object? sender, EventArgs e)
    {
        int index = Array.IndexOf(months, MonthOf(DateTime.Today));
        if (index < 0) { Status("Today is outside the selected academic year."); return; }
        if (!ShowMonth(index)) return;
        selectedDate = DateTime.Today;
        RenderEditor();
    }

    private bool ShowMonth(int index)
    {
        if (workspace == null) return false;
        if (months[index] != selectedDate && !ResolveUnappliedDate())
        {
            Render();
            return false;
        }
        monthIndex = index;
        selectedDate = CurrentMonth;
        Render();
        return true;
    }

    private void CalendarCellClick(object? sender, GridViewCellEventArgs e)
    {
        var date = DateAt(e.RowIndex, e.ColumnIndex);
        if (date == null || date == selectedDate || !ResolveUnappliedDate()) return;
        selectedDate = date.Value;
        RenderEditor();
    }

    private DateTime? DateAt(int row, int column)
    {
        if (workspace == null || row < 0 || column is < 0 or > 6) return null;
        var date = CurrentMonth.AddDays(row * 7 + column - (int)CurrentMonth.DayOfWeek);
        return date.Month == CurrentMonth.Month ? date : null;
    }

    private void FormatCalendarCell(object? sender, CellFormattingEventArgs e)
    {
        if (e.CellElement is not GridDataCellElement cell) return;
        var date = DateAt(cell.RowInfo.Index, cell.ColumnInfo.Index);
        string value = date == null ? "" : EffectiveDate(dates, Primary, date.Value, out _).Status;
        cell.DrawFill = true;
        cell.GradientStyle = Telerik.WinControls.GradientStyles.Solid;
        cell.BackColor = value == "working" ? Color.FromArgb(221, 242, 215)
            : value == "holiday" ? Color.FromArgb(255, 205, 205)
            : date.HasValue ? Color.FromArgb(238, 242, 248) : Color.FromArgb(229, 239, 251);
        cell.TextAlignment = ContentAlignment.MiddleCenter;
        cell.ToolTipText = Convert.ToString(cell.Value) ?? "";
        if (date.HasValue)
        {
            string text = cell.ToolTipText;
            cell.Text = text.Contains(" · Mixed") ? $"{date.Value.Day} · Mixed" : date.Value.Day.ToString();
        }
    }

    private void DateChanged(object? sender, EventArgs e)
    {
        if (rendering || workspace == null) return;
        var date = dayDate.Value.Date;
        if (rejectingDateChange)
        {
            RenderEditor();
            return;
        }
        if (MonthOf(date) != CurrentMonth)
        {
            Status("Choose a date in the selected month.", true);
            RenderEditor();
            return;
        }
        if (date == selectedDate) return;
        if (!ResolveUnappliedDate())
        {
            rejectingDateChange = true;
            RenderEditor();
            BeginInvoke(new Action(() => rejectingDateChange = false));
            return;
        }
        selectedDate = date;
        RenderEditor();
    }

    private void DayStatusChanged(object? sender, EventArgs e)
    {
        bool working = statusWorking.IsChecked;
        dayHours.Enabled = dayPeriods.Enabled = dayStart.Enabled = dayEnd.Enabled = working;
        holidayType.Enabled = statusHoliday.IsChecked;
        noteLabel.Text = statusHoliday.IsChecked ? "Holiday Name / Description" : "Remarks";
        EditorFieldChanged(sender, e);
    }

    private string[] CurrentEditorFields() =>
        [statusWorking.IsChecked ? "working" : statusHoliday.IsChecked ? "holiday" : "unmarked",
            dayHours.Text, dayPeriods.Text, dayStart.Text, dayEnd.Text, dayNote.Text, holidayType.SelectedItem?.Text ?? "Institute"];

    private void EditorFieldChanged(object? sender, EventArgs e)
    {
        if (rendering || !CanEdit || editorBaseline.Length == 0) return;
        string[] fields = CurrentEditorFields();
        if (!fields.SequenceEqual(editorBaseline))
            editorDraft = new ClassAttendanceDraftStore.EditorDraft
            {
                Day = ClassAttendanceDraftStore.FormatDay(selectedDate), Course = Primary.Course, Section = Primary.Section, Fields = fields
            };
        else if (EditorDraftMatchesSelection()) editorDraft = null;
        PersistDraft();
    }

    private bool EditorDraftMatchesSelection() => editorDraft is { Fields.Length: 7 } pending &&
        pending.Day == ClassAttendanceDraftStore.FormatDay(selectedDate) &&
        pending.Course == Primary.Course && pending.Section == Primary.Section;

    private bool ResolveUnappliedDate()
    {
        if (!EditorDraftMatchesSelection()) return true;
        var result = MessageBox.Show(this,
            "Apply the date editor values to the draft before continuing? Choose No to discard them or Cancel to stay.",
            "Unapplied Date Changes", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button3);
        if (result == DialogResult.Yes) return ApplyEditor([selectedDate]);
        if (result != DialogResult.No) return false;
        editorDraft = null;
        PersistDraft();
        return true;
    }

    private DateValue ReadEditor()
    {
        bool working = statusWorking.IsChecked;
        var result = new DateValue(working ? "working" : statusHoliday.IsChecked ? "holiday" : "unmarked",
            working ? DecimalInput(dayHours.Text, "Working hours") : 0,
            working ? IntegerInput(dayPeriods.Text, "Periods") : 0,
            dayNote.Text.Trim(), holidayType.SelectedItem?.Text ?? "Institute",
            working ? EmptyAsNull(dayStart.Text) : null, working ? EmptyAsNull(dayEnd.Text) : null);
        ValidateDate(result);
        return result;
    }

    private void ApplyDateClick(object? sender, EventArgs e) => ApplyEditor([dayDate.Value.Date]);

    private void ApplySelectedDatesClick(object? sender, EventArgs e)
    {
        var selected = calendarGrid.SelectedCells.Select(cell => DateAt(cell.RowInfo.Index, cell.ColumnInfo.Index))
            .Where(date => date.HasValue).Select(date => date!.Value).Distinct().ToArray();
        if (selected.Length == 0) { Status("Select one or more calendar dates first."); return; }
        ApplyEditor(selected);
    }

    private bool ApplyEditor(DateTime[] selected)
    {
        if (!CanEdit) return false;
        bool applied = false;
        TryDraft(() =>
        {
            if (selected.Any(date => MonthOf(date) != CurrentMonth))
                throw new InvalidOperationException("Choose a date in the selected month.");
            var value = ReadEditor();
            var targets = Targets;
            if (workspace is { } baseline && targets.Any(scope => selected.Any(date =>
                FindApproval(baseline.Approvals, scope, date) != null)))
                throw new InvalidOperationException("The selected month is approved and locked. Reopen it before editing.");
            if (value.Status == "working" && targets.Any(scope => selected.Any(date => EffectiveDate(dates, scope, date, out _).Status == "holiday"))
                && !Confirm("Replace the existing holidays with working days?", "Replace Existing Holiday")) return;
            RecordUndo();
            foreach (var scope in targets)
                foreach (var date in selected)
                    StageDate(new DateChange(scope, date, value));
            if (EditorDraftMatchesSelection()) editorDraft = null;
            Render();
            applied = true;
        });
        return applied;
    }

    private static string? EmptyAsNull(string value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static decimal? DecimalInput(string value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (decimal.TryParse(value, NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out decimal result)) return result;
        throw new InvalidOperationException($"{field} must be a number.");
    }

    private static int? IntegerInput(string value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out int result)) return result;
        throw new InvalidOperationException($"{field} must be a whole number.");
    }

    private void MarkWorkingClick(object? sender, EventArgs e) => BulkDates("working", _ => true);
    private void MarkHolidaysClick(object? sender, EventArgs e) => BulkDates("holiday", _ => true);
    private void MarkWeekdaysClick(object? sender, EventArgs e) => BulkDates("working", date => date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday));
    private void MarkWeekendsClick(object? sender, EventArgs e) => BulkDates("holiday", date => date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday);
    private void ClearDatesClick(object? sender, EventArgs e) => BulkDates("unmarked", _ => true);

    private void BulkDates(string status, Func<DateTime, bool> include)
    {
        if (!CanEdit) return;
        var chosen = MonthDates(CurrentMonth).Where(include).ToArray();
        var targets = Targets;
        int affectedHolidays = targets.Sum(scope => chosen.Count(date => EffectiveDate(dates, scope, date, out _).Status == "holiday"));
        string description = $"{chosen.Length} dates per scope will be marked {status} for {ScopeTitle()}.";
        if (affectedHolidays > 0) description += $" This replaces {affectedHolidays} holiday entries.";
        var fields = status == "working"
            ? Prompt("Apply Calendar Changes", description, "Apply to Draft", ("Working Hours (optional)", ""), ("Periods (optional)", ""))
            : Confirm(description, "Apply Calendar Changes") ? Array.Empty<string>() : null;
        if (fields == null) return;
        TryDraft(() =>
        {
            var value = new DateValue(status, fields.Length > 0 ? DecimalInput(fields[0], "Working hours") : 0,
                fields.Length > 0 ? IntegerInput(fields[1], "Periods") : 0);
            ValidateDate(value);
            RecordUndo();
            foreach (var scope in targets)
                foreach (var date in chosen)
                    StageDate(new DateChange(scope, date, value));
            Render();
        });
    }

    private void RestoreDatesClick(object? sender, EventArgs e)
    {
        if (!CanEdit) return;
        if (Primary == Institute)
        {
            Status("Choose a class or section to restore inherited values.");
            return;
        }
        if (!Confirm("Remove date overrides for this month and inherit defaults?", "Restore Institute Defaults")) return;
        RecordUndo();
        foreach (var scope in Targets)
            foreach (var date in MonthDates(CurrentMonth))
                StageDate(new DateChange(scope, date, Unmarked, true));
        Render();
    }

    private void WeeklyTemplateClick(object? sender, EventArgs e)
    {
        if (!CanEdit) return;
        using var dialog = new RadForm
        {
            Text = "Weekly Template", StartPosition = FormStartPosition.CenterParent, ClientSize = new Size(590, 390),
            MinimizeBox = false, MaximizeBox = false, ShowInTaskbar = false
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, Padding = new Padding(10) };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 31));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 31));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 35));
        var info = new RadLabel { Text = "Choose working weekdays, hours and periods. This updates the current month’s draft." };
        var template = Enumerable.Range(0, 7).Select(index => new WeekdayDraft((DayOfWeek)index)).ToArray();
        var grid = new RadGridView
        {
            Dock = DockStyle.Fill, AutoGenerateColumns = false, AllowAddNewRow = false, AllowDeleteRow = false,
            ShowGroupPanel = false, EnableGrouping = false, AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill
        };
        grid.Columns.Add(new GridViewTextBoxColumn { FieldName = "Name", HeaderText = "Day", ReadOnly = true });
        grid.Columns.Add(new GridViewCheckBoxColumn { FieldName = "Working", HeaderText = "Working" });
        grid.Columns.Add(new GridViewTextBoxColumn { FieldName = "Hours", HeaderText = "Hours (optional)" });
        grid.Columns.Add(new GridViewTextBoxColumn { FieldName = "Periods", HeaderText = "Periods (optional)" });
        grid.DataSource = template;
        var alternate = new RadCheckBox { Text = "Second and fourth Saturdays are holidays", AutoSize = true };
        var mode = new RadDropDownList { Dock = DockStyle.Top, DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList };
        mode.Items.AddRange(new[] { "Apply weekly template", "Set hours on existing working dates only", "Only mark Sundays as holidays", "Only mark alternate Saturdays as holidays" });
        mode.SelectedIndex = 0;
        layout.Controls.Add(info, 0, 0);
        layout.Controls.Add(grid, 0, 1);
        layout.Controls.Add(alternate, 0, 2);
        layout.Controls.Add(mode, 0, 3);
        AddDialogButtons(dialog, layout, 4, "Apply to Draft");
        dialog.Controls.Add(layout);
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        grid.EndEdit();
        if (mode.SelectedIndex == 2) { BulkDates("holiday", date => date.DayOfWeek == DayOfWeek.Sunday); return; }
        if (mode.SelectedIndex == 3) { BulkDates("holiday", date => date.DayOfWeek == DayOfWeek.Saturday && IsAlternateSaturday(date)); return; }
        TryDraft(() =>
        {
            var settings = template.Select(item =>
            {
                var row = new DateValue("working", DecimalInput(item.Hours, "Hours"), IntegerInput(item.Periods, "Periods"));
                ValidateDate(row);
                return row;
            }).ToArray();
            bool hoursOnly = mode.SelectedIndex == 1;
            RecordUndo();
            foreach (var scope in Targets)
            foreach (var date in MonthDates(CurrentMonth))
            {
                var previous = EffectiveDate(dates, scope, date, out _);
                if (hoursOnly && previous.Status != "working") continue;
                int day = (int)date.DayOfWeek;
                bool working = hoursOnly || template[day].Working && !(alternate.IsChecked && IsAlternateSaturday(date));
                var value = working ? settings[day] with { Note = hoursOnly ? previous.Note : "" } : new DateValue("holiday", 0, 0);
                StageDate(new DateChange(scope, date, value));
            }
            Render();
        });
    }

    private static bool IsAlternateSaturday(DateTime date) => date.DayOfWeek == DayOfWeek.Saturday && (date.Day - 1) / 7 is 1 or 3;

    private sealed class WeekdayDraft(DayOfWeek day)
    {
        public string Name { get; } = day.ToString();
        public bool Working { get; set; } = day is not (DayOfWeek.Sunday or DayOfWeek.Saturday);
        public string Hours { get; set; } = "";
        public string Periods { get; set; } = "";
    }

    private void MonthCellEdited(object? sender, GridViewCellEventArgs e)
    {
        if (rendering || busy || !CanEdit || e.Row?.DataBoundItem is not MonthRow row || e.Column == null) return;
        string field = e.Column.Name;
        if (field == "Pick")
        {
            if (row.Pick) selectedMonths.Add(row.Month);
            else selectedMonths.Remove(row.Month);
            return;
        }
        if (field is not ("Working" or "Holidays" or "Hours")) return;
        TryDraft(() =>
        {
            var changes = Targets.Select(scope =>
            {
                var old = EffectiveMonth(monthly, dates, scope, row.Month);
                var value = field switch
                {
                    "Working" => old with { Working = DecimalInput(row.Working, "Working days") ?? 0,
                        Hours = old.Source == "calendar" && old.Working == 0 ? null : old.Hours },
                    "Holidays" => old with { Holidays = DecimalInput(row.Holidays, "Holidays") ?? 0 },
                    _ => old with { Hours = DecimalInput(row.Hours, "Working hours") }
                };
                ValidateMonth(row.Month, value);
                return new MonthChange(scope, row.Month, value);
            }).ToArray();
            RecordUndo();
            foreach (var change in changes) StageMonth(change);
        });
        QueueRender();
    }

    private void SelectAllMonthsChanged(object? sender, EventArgs e)
    {
        if (rendering) return;
        selectedMonths.Clear();
        if (selectAllMonths.IsChecked) selectedMonths.UnionWith(months);
        Render();
    }

    private void SameDaysClick(object? sender, EventArgs e) => QuickMonths("same", false);
    private void CopyMonthClick(object? sender, EventArgs e) => QuickMonths("copy", false);
    private void ResetMonthsClick(object? sender, EventArgs e) => QuickMonths("reset", false);
    private void ClearMonthsClick(object? sender, EventArgs e) => QuickMonths("clear", false);
    private void RestoreMonthsClick(object? sender, EventArgs e) => QuickMonths("restore", false);
    private void AutoMonthsClick(object? sender, EventArgs e) => QuickMonths("auto", false);
    private void AutoToolbarClick(object? sender, EventArgs e) => QuickMonths("auto", true);
    private void InstituteScopeClick(object? sender, EventArgs e) => applyScope.SelectedIndex = 0;
    private void MultiScopeClick(object? sender, EventArgs e) => applyScope.SelectedIndex = 1;

    private void QuickMonths(string action, bool defaultAll)
    {
        if (!CanEdit) return;
        monthGrid.EndEdit();
        DateTime[] chosen = selectedMonths.Count == 0 && defaultAll ? months : selectedMonths.OrderBy(month => month).ToArray();
        if (chosen.Length == 0) { Status("Select one or more months in the matrix first."); return; }
        string description = $"{chosen.Length} selected months · {ScopeTitle()}. Detailed dates will stay unchanged.";
        string heading = action switch
        {
            "same" => "Set Same Working Days", "copy" => "Copy Month", "auto" => "Calculate From Calendar",
            "restore" => "Restore Institute Defaults", "reset" => "Reset Unsaved Monthly Changes",
            _ => "Clear Selected Monthly Totals"
        };
        string[]? values = action == "same"
            ? Prompt(heading, description, "Apply to Draft", ("Working Days", ""), ("Set Same Working Hours (optional)", ""))
            : action == "copy"
                ? Prompt(heading, description, "Apply to Draft", ("Copy from month (1–12 in academic year)", (monthIndex + 1).ToString()))
                : Confirm(description, heading) ? Array.Empty<string>() : null;
        if (values == null) return;
        TryDraft(() =>
        {
            var targets = Targets;
            if (action == "reset")
            {
                RecordUndo();
                monthDraft.RemoveAll(change => chosen.Contains(change.Month)
                    && targets.Any(scope => scope == change.Scope || IsClass(scope) && scope.Course == change.Scope.Course));
                RebuildDraft();
                Render();
                return;
            }
            int from = action == "copy" ? IntegerInput(values[0], "Source month") ?? 0 : 1;
            if (from is < 1 or > 12) throw new InvalidOperationException("Source month must be between 1 and 12.");
            var changes = new List<MonthChange>();
            foreach (var scope in targets)
            foreach (DateTime month in chosen)
            {
                var old = EffectiveMonth(monthly, dates, scope, month);
                var value = action switch
                {
                    "same" => old with { Working = DecimalInput(values[0], "Working days") ?? throw new InvalidOperationException("Enter working days."),
                        Hours = DecimalInput(values[1], "Working hours") ?? old.Hours },
                    "copy" => EffectiveMonth(monthly, dates, scope, months[from - 1]),
                    "auto" => CalendarTotals(dates, scope, month),
                    _ => new MonthValue(0, 0, null)
                };
                if (action != "restore") ValidateMonth(month, value);
                changes.Add(new MonthChange(scope, month, value, action == "restore"));
            }
            RecordUndo();
            foreach (var change in changes) StageMonth(change);
            Render();
        });
    }

    private async void CopyPreviousClick(object? sender, EventArgs e)
    {
        if (!CanEdit || workspace == null) return;
        bool monthMode = IsMonthly;
        string previousYear = PreviousYear(workspace.Year);
        if (!Confirm(monthMode ? $"Copy monthly totals from {previousYear} to this academic year?"
                : "Copy previous month’s status and details by day number? Existing holidays may be replaced.",
            monthMode ? "Copy Previous Academic Year" : "Copy Previous Month")) return;
        var targets = Targets;
        await RunAsync(async () =>
        {
            bool fromPreviousYear = monthMode || monthIndex == 0;
            var source = fromPreviousYear ? await LoadAsync(previousYear) : workspace;
            if (IsDisposed || source == null) return;
            var sourceDates = fromPreviousYear ? source.Dates : dates;
            var sourceMonths = SchoolMonths(source.Year);
            if (monthMode)
            {
                var selected = (selectedMonths.Count == 0 ? months : selectedMonths.OrderBy(month => month).ToArray());
                var changes = (from scope in targets
                               from month in selected
                               select new MonthChange(scope, month, EffectiveMonth(source.Monthly, sourceDates, scope,
                                   sourceMonths[Array.IndexOf(months, month)]))).ToArray();
                foreach (var change in changes) ValidateMonth(change.Month, change.Value);
                RecordUndo();
                foreach (var change in changes) StageMonth(change);
            }
            else
            {
                DateTime previous = sourceMonths[monthIndex == 0 ? 11 : monthIndex - 1];
                int previousDays = DateTime.DaysInMonth(previous.Year, previous.Month);
                RecordUndo();
                foreach (var scope in targets)
                foreach (var date in MonthDates(CurrentMonth))
                {
                    var value = date.Day > previousDays ? Unmarked : EffectiveDate(sourceDates, scope, previous.AddDays(date.Day - 1), out _);
                    StageDate(new DateChange(scope, date, value));
                }
            }
            Status("Copied into the draft.");
        });
    }

    private async void SaveCalendarClick(object? sender, EventArgs e)
    {
        monthGrid.EndEdit();
        var baseline = workspace;
        if (!CanEdit || baseline == null || !ResolveUnappliedDate() || !Dirty) return;
        if (draftRevision != baseline.Revision)
        {
            await RunAsync(() => ReviewLatestDraftAsync(baseline.Year));
            return;
        }
        var reason = Prompt("Save All Changes",
            $"Save {dateDraft.Count} date changes and {monthDraft.Count} monthly changes in one transaction?",
            "Save All Changes", ("Change reason", "Working-day master update"));
        if (reason == null) return;
        await RunAsync(async () =>
        {
            Workspace saved;
            try { saved = await SaveAsync(baseline, dateDraft.Values.ToArray(), monthDraft.ToArray(), reason[0].Trim()); }
            catch (RevisionConflictException)
            {
                await ReviewLatestDraftAsync(baseline.Year);
                return;
            }
            if (IsDisposed) return;
            workspace = saved;
            draftRevision = saved.Revision;
            dateDraft.Clear();
            monthDraft.Clear();
            undo.Clear();
            redo.Clear();
            RebuildDraft();
            Status("Working-day changes saved.");
        });
    }

    private async Task ReviewLatestDraftAsync(string year)
    {
        var latest = await LoadAsync(year);
        if (IsDisposed) return;
        string DateText(DateValue value) =>
            $"{value.Status} · {Fmt(value.Hours)} h · {value.Periods?.ToString(CultureInfo.InvariantCulture) ?? "Not set"} periods" +
            $"{Environment.NewLine}{value.HolidayType} · {value.Start ?? "—"}–{value.End ?? "—"}{Environment.NewLine}{value.Note}";
        string MonthText(MonthValue value) =>
            $"{Fmt(value.Working)} working · {Fmt(value.Holidays)} holidays · {Fmt(value.Hours)} h" +
            $"{Environment.NewLine}{value.Source}{Environment.NewLine}{value.Review}";
        var datesToReview = dateDraft.Values.OrderBy(item => item.Date).Select(item => new ClassAttendanceImportPreview.PreviewRow(
            0, item.Scope.Title, item.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            DateText(EffectiveDate(latest.Dates, item.Scope, item.Date, out _)),
            item.Restore ? "Restore inherited date" : DateText(item.Value)));
        var monthsToReview = monthDraft.Select(item => new ClassAttendanceImportPreview.PreviewRow(
            0, item.Scope.Title, item.Month.ToString("yyyy-MM", CultureInfo.InvariantCulture),
            MonthText(EffectiveMonth(latest.Monthly, latest.Dates, item.Scope, item.Month)),
            item.Restore ? "Restore inherited monthly total" : MonthText(item.Value)));
        using var comparison = new ClassAttendanceImportPreview();
        comparison.ConfigureConflictReview(datesToReview.Concat(monthsToReview).ToArray());
        if (comparison.ShowDialog(this) != DialogResult.OK)
        {
            Status("The draft was retained. Save again to reopen the comparison.");
            return;
        }
        workspace = latest;
        draftRevision = latest.Revision;
        RebuildDraft();
        Status("Draft merged with the latest records. Review it, then use Save All Changes.");
    }

    private void SummaryScopeClick(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not SummaryRow row) return;
        for (int index = 0; index < applyScope.Items.Count; index++)
        {
            if (applyScope.Items[index].Value is Choice choice && choice.Scope == row.Scope)
            {
                applyScope.SelectedIndex = index;
                return;
            }
        }
    }

    private void StageDate(DateChange change)
    {
        var key = (change.Scope, change.Date);
        dateDraft[key] = change;
        ApplyDateDraft(change);
    }

    private void ApplyDateDraft(DateChange change)
    {
        var key = (change.Scope, change.Date);
        if (change.Restore || (change.Scope == Institute && change.Value.Status == "unmarked")) dates.Remove(key);
        else dates[key] = change.Value;
    }

    private void StageMonth(MonthChange change)
    {
        monthDraft.RemoveAll(item => item.Month == change.Month &&
            (item.Scope == change.Scope || IsClass(change.Scope) && item.Scope.Course == change.Scope.Course));
        monthDraft.Add(change);
        ApplyMonthDraft(change);
    }

    private void ApplyMonthDraft(MonthChange change)
    {
        var (scope, month, value, restore) = change;
        var keys = IsClass(scope) ? monthly.Keys.Where(key => key.Item1.Course == scope.Course && key.Item2 == month)
            .Concat((metadata?.Scopes ?? []).Where(item => item.Course == scope.Course).Select(item => (item, month)))
            .Append((scope, month)).Distinct().ToArray() : new[] { (scope, month) };
        foreach (var key in keys)
        {
            if (restore) monthly.Remove(key);
            else monthly[key] = value with { Source = key.Item1 == scope && IsClass(scope) ? "draft-class" : "manual" };
        }
    }

    private void RebuildDraft()
    {
        if (workspace == null) return;
        dates = new(workspace.Dates);
        monthly = new(workspace.Monthly);
        foreach (var change in dateDraft.Values) ApplyDateDraft(change);
        foreach (var change in monthDraft) ApplyMonthDraft(change);
    }

    private Draft Snapshot() => new(dateDraft.Values.ToArray(), monthDraft.ToArray());

    private void RecordUndo()
    {
        undo.Add(Snapshot());
        if (undo.Count > 25) undo.RemoveAt(0);
        redo.Clear();
    }

    private void UndoClick(object? sender, EventArgs e) => Replay(undo, redo);
    private void RedoClick(object? sender, EventArgs e) => Replay(redo, undo);

    private void Replay(List<Draft> from, List<Draft> to)
    {
        if (from.Count == 0) return;
        Draft draft = from[from.Count - 1];
        from.RemoveAt(from.Count - 1);
        to.Add(Snapshot());
        dateDraft.Clear();
        monthDraft.Clear();
        foreach (var change in draft.Dates) dateDraft[(change.Scope, change.Date)] = change;
        monthDraft.AddRange(draft.Months);
        RebuildDraft();
        Render();
    }

    private void QueueRender()
    {
        if (rendering || renderingQueued || IsDisposed || !IsHandleCreated) return;
        renderingQueued = true;
        BeginInvoke((Action)(() =>
        {
            renderingQueued = false;
            if (!IsDisposed) Render();
        }));
    }

    private void Render()
    {
        if (rendering || IsDisposed) return;
        rendering = true;
        try
        {
            renderedScopeIndex = applyScope.SelectedIndex;
            selectedClasses.Visible = selectedClassesLabel.Visible = renderedScopeIndex == 1;
            monthNavigation.Visible = monthLabel.Visible = !IsMonthly;
            autoCalculate.Visible = IsMonthly;
            subtitle.Text = IsMonthly ? "Monthwise Working Day Totals" : "Daywise Attendance (Institute Calendar)";
            copyPrevious.Text = IsMonthly ? "Copy Previous Year" : "Copy Previous Month";
            calendarTabs.Enabled = workspace != null && !busy;
            toolbar.Enabled = !busy;
            academicYear.Enabled = applyScope.Enabled = monthNavigation.Enabled = selectedClasses.Enabled = workspace != null && !busy;
            copyPrevious.Enabled = autoCalculate.Enabled = CanEdit;
            reloadCalendar.Enabled = !busy;
            changeHistory.Enabled = workspace != null && !busy;
            reconcileTotals.Enabled = CanEdit;
            approvals.Enabled = CanEdit;
            saveCalendar.Enabled = CanEdit && Dirty;
            saveCalendar.Text = Dirty ? $"Save {dateDraft.Count + monthDraft.Count} changes" : "Save Changes";
            undoButton.Enabled = CanEdit && undo.Count > 0;
            redoButton.Enabled = CanEdit && redo.Count > 0;
            dayEditor.Enabled = monthGrid.Enabled = bulkActions.Enabled = quickActions.Enabled = CanEdit;
            if (workspace == null) return;
            monthChoice.SelectedIndex = monthIndex;
            stateLabel.Text = Dirty ? $"{dateDraft.Count} date changes · {monthDraft.Count} monthly changes · Unsaved" : "All changes saved";
            if (Targets.Any(scope => FindApproval(workspace.Approvals, scope, CurrentMonth) != null))
            {
                stateLabel.Text += $" · {CurrentMonth:MMM yyyy} locked";
                dayEditor.Enabled = false;
            }
            monthHeading.Text = CurrentMonth.ToString("MMMM yyyy");
            editorOrigin.Text = ScopeTitle();
            monthScope.Text = ScopeTitle();
            RefreshCalendar();
            RefreshMonthly();
            RefreshMetrics();
            daySummary.DataSource = SummaryRows(false);
            monthSummary.DataSource = SummaryRows(true);
            RenderEditorCore();
        }
        finally { rendering = false; }
        PersistDraft();
    }

    private void RefreshCalendar()
    {
        string Caption(int row, int column)
        {
            var date = DateAt(row, column);
            if (date == null) return "";
            var value = EffectiveDate(dates, Primary, date.Value, out var source);
            string status = value.Status == "working" ? "Working" : value.Status == "holiday" ? "Holiday" : "Unmarked";
            if (Targets.Skip(1).Any(scope => EffectiveDate(dates, scope, date.Value, out _) != value)) status = "Mixed";
            string note = value.Status == "working" ? (value.Hours.HasValue ? Fmt(value.Hours) + " h" : "Hours not set") : value.Note;
            if (note.Length > 20) note = note.Substring(0, 20) + "…";
            return $"{date.Value.Day} · {status}{(source.Course.Length > 0 ? " •" : "")}\n{note}";
        }
        calendarGrid.DataSource = Enumerable.Range(0, 6).Select(row =>
            new CalendarWeek(Caption(row, 0), Caption(row, 1), Caption(row, 2), Caption(row, 3),
                Caption(row, 4), Caption(row, 5), Caption(row, 6))).ToArray();
    }

    private void RefreshMonthly()
    {
        monthGrid.DataSource = months.Select(month => new MonthRow(month,
            EffectiveMonth(monthly, dates, Primary, month), CalendarTotals(dates, Primary, month), selectedMonths.Contains(month))).ToArray();
        selectAllMonths.IsChecked = selectedMonths.Count == months.Length;
    }

    private SummaryRow[] SummaryRows(bool annual)
    {
        Scope[] visible = (metadata?.Scopes ?? []).Where(scope => IsClass(scope) ||
            (annual ? monthly.Keys.Any(key => key.Item1 == scope) : dates.Keys.Any(key => key.Item1 == scope && MonthOf(key.Item2) == CurrentMonth)))
            .Append(Institute).ToArray();
        return visible.Select(scope =>
        {
            var sums = Totals(scope, annual);
            return new SummaryRow(scope, sums.Working, sums.Holidays, Fmt(sums.Hours));
        }).ToArray();
    }

    private (decimal Working, decimal Holidays, decimal Unmarked, decimal? Hours) Totals(Scope scope, bool annual)
    {
        var periods = annual ? months : new[] { CurrentMonth };
        var values = periods.Select(month => annual ? EffectiveMonth(monthly, dates, scope, month) : CalendarTotals(dates, scope, month)).ToArray();
        decimal working = values.Sum(value => value.Working), holidays = values.Sum(value => value.Holidays ?? 0);
        return (working, holidays, periods.Sum(month => DateTime.DaysInMonth(month.Year, month.Month)) - working - holidays,
            values.Any(value => !value.Hours.HasValue) ? null : values.Sum(value => value.Hours ?? 0));
    }

    private void RefreshMetrics()
    {
        var totals = Targets.Select(scope => Totals(scope, IsMonthly)).ToArray();
        string Range(Func<(decimal Working, decimal Holidays, decimal Unmarked, decimal? Hours), decimal> field) =>
            totals.Length == 0 ? "—" : totals.Min(field) == totals.Max(field) ? Fmt(totals.Min(field)) : $"{Fmt(totals.Min(field))}–{Fmt(totals.Max(field))}";
        int classCount = Primary == Institute ? (metadata?.Scopes ?? []).Count(IsClass) : Targets.Length;
        metrics.Text = $"Working Days: {Range(value => value.Working)}     Holidays: {Range(value => value.Holidays)}     Unmarked: {Range(value => value.Unmarked)}     Classes: {classCount}";
        var current = Totals(Primary, false);
        calendarTotals.Text = $"Working: {Fmt(current.Working)} · Holidays: {Fmt(current.Holidays)} · Unmarked: {Fmt(current.Unmarked)} · Hours: {Fmt(current.Hours)}";
        annualTotal.Text = $"Total Working Days: {Fmt(Totals(Primary, true).Working)}";
    }

    private void RenderEditor()
    {
        rendering = true;
        try { RenderEditorCore(); }
        finally { rendering = false; }
    }

    private void RenderEditorCore()
    {
        var value = EffectiveDate(dates, Primary, selectedDate, out Scope source);
        dayDate.Value = selectedDate;
        statusWorking.IsChecked = value.Status == "working";
        statusHoliday.IsChecked = value.Status == "holiday";
        statusUnmarked.IsChecked = value.Status == "unmarked";
        dayHours.Text = value.Hours.HasValue ? Fmt(value.Hours) : "";
        dayPeriods.Text = value.Periods?.ToString(CultureInfo.InvariantCulture) ?? "";
        dayStart.Text = value.Start ?? "";
        dayEnd.Text = value.End ?? "";
        dayNote.Text = value.Note;
        SelectText(holidayType, value.HolidayType);
        editorBaseline = CurrentEditorFields();
        if (EditorDraftMatchesSelection())
        {
            var fields = editorDraft!.Fields;
            statusWorking.IsChecked = fields[0] == "working";
            statusHoliday.IsChecked = fields[0] == "holiday";
            statusUnmarked.IsChecked = fields[0] == "unmarked";
            dayHours.Text = fields[1];
            dayPeriods.Text = fields[2];
            dayStart.Text = fields[3];
            dayEnd.Text = fields[4];
            dayNote.Text = fields[5];
            SelectText(holidayType, fields[6]);
        }
        editorOrigin.Text = ScopeTitle() + (source.Course.Length > 0 ? " · Override" : " · Institute default");
        DayStatusChanged(this, EventArgs.Empty);
    }

    private string ScopeTitle() => applyScope.SelectedIndex == 1 ? $"{Targets.Length} Selected Classes" : Primary.Title;

    private static void SelectText(RadDropDownList list, string text)
    {
        for (int index = 0; index < list.Items.Count; index++)
            if (list.Items[index].Text == text) { list.SelectedIndex = index; return; }
        list.SelectedIndex = -1;
    }

    private bool Confirm(string message, string title) =>
        MessageBox.Show(this, message, title, MessageBoxButtons.YesNo, MessageBoxIcon.Question,
            MessageBoxDefaultButton.Button2) == DialogResult.Yes;

    private string[]? Prompt(string title, string message, string accept, params (string Caption, string Default)[] fields)
    {
        using var dialog = new RadForm
        {
            Text = title, StartPosition = FormStartPosition.CenterParent, ClientSize = new Size(520, 138 + fields.Length * 50),
            MaximizeBox = false, MinimizeBox = false, ShowInTaskbar = false
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(10), ColumnCount = 1, RowCount = fields.Length * 2 + 2 };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 60));
        layout.Controls.Add(new Label { Text = message, Dock = DockStyle.Fill }, 0, 0);
        var inputs = new RadTextBox[fields.Length];
        for (int index = 0; index < fields.Length; index++)
        {
            var field = fields[index];
            var input = new RadTextBox { Text = field.Default, AccessibleName = field.Caption, Dock = DockStyle.Top, MaxLength = 250 };
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 22));
            layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
            layout.Controls.Add(new RadLabel { Text = field.Caption }, 0, 1 + index * 2);
            layout.Controls.Add(input, 0, 2 + index * 2);
            inputs[index] = input;
        }
        AddDialogButtons(dialog, layout, layout.RowCount - 1, accept);
        dialog.Controls.Add(layout);
        return dialog.ShowDialog(this) == DialogResult.OK ? inputs.Select(input => input.Text).ToArray() : null;
    }

    private static void AddDialogButtons(RadForm dialog, TableLayoutPanel layout, int row, string caption)
    {
        var accept = new RadButton { Text = caption, AutoSize = true, DialogResult = DialogResult.OK };
        var cancel = new RadButton { Text = "Cancel", AutoSize = true, DialogResult = DialogResult.Cancel };
        dialog.AcceptButton = accept;
        dialog.CancelButton = cancel;
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.RightToLeft };
        actions.Controls.Add(accept);
        actions.Controls.Add(cancel);
        layout.Controls.Add(actions, 0, row);
    }

    private async Task RunAsync(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        Render();
        try
        {
            Status("Loading / saving…");
            await action();
            if (!IsDisposed && feedback.Text == "Loading / saving…") Status(string.Empty);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) Status(error.Message, true);
        }
        finally
        {
            busy = false;
            if (!IsDisposed) Render();
        }
    }

    private void TryDraft(Action action)
    {
        try { action(); }
        catch (InvalidOperationException error) { Status(error.Message, true); }
    }

    private void Status(string message, bool error = false)
    {
        feedback.Text = message;
        feedback.ForeColor = error ? Color.Firebrick : SystemColors.ControlText;
    }

    private void CalendarClosing(object? sender, FormClosingEventArgs e)
    {
        if (busy || HasLocalDraft && !Confirm("Keep unsaved working-day changes as a local draft and close?", "Close calendar"))
            e.Cancel = true;
        else PersistDraft();
    }
}
