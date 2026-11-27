using System.Data;
using System.Globalization;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentDashboard : RadForm
{
    private sealed record Module(string Name, string Category, string Description, Type Destination);

    private static readonly Module[] Modules =
    [
        new("Students", "Academic", "Admissions, records, and student lifecycle", typeof(SearchStudent)),
        new("Fee", "Finance", "Collections, receipts, and fee intelligence", typeof(FeePayment)),
        new("Exams", "Academic", "Exam setup, marks entry, and results", typeof(MasteringExams)),
        new("Attendance", "Academic", "Daily attendance, reports, and analysis", typeof(StudentAttendance)),
        new("Inventory", "Administration", "Stock, purchases, and sales", typeof(InventoryOverview)),
        new("Petty Cash Book", "Finance", "Cash-in, cash-out, and daily balance", typeof(PettyCashbook)),
        new("Faculty", "Administration", "Profiles, HR, leave, and payroll", typeof(FacultyHRM)),
        new("Reports", "Reports", "Academic, financial, and MIS reports", typeof(StudentStatistics))
    ];

    private static readonly CultureInfo NumberFormat = CultureInfo.GetCultureInfo("en-IN");
    private StudentDashboardData.Snapshot? snapshot;
    private MainWindow? shortcutOwner;
    private MainWindow? Workspace => MdiParent as MainWindow;

    public StudentDashboard() => InitializeComponent();

    private async void DashboardShown(object? sender, EventArgs e)
    {
        if (Workspace is { } owner)
        {
            WindowState = FormWindowState.Maximized;
            shortcutOwner = owner;
            owner.RecentChanged += ShortcutsChanged;
            ShortcutsChanged(owner, EventArgs.Empty);
        }
        category.Items.AddRange(["All modules", "Academic", "Administration", "Finance", "Reports"]);
        category.SelectedIndex = 0;
        RenderModules();
        SetLinks(academics, ("Academic Insights", typeof(AIAcademicIntelligence)),
            ("3D Insights", typeof(AcademicIntelligence3D)), ("Progress Reports", typeof(ProgressReport)),
            ("Lesson Plans", typeof(LessonsPlan)));
        SetLinks(shortcuts, ("Fee Payment", typeof(FeePayment)), ("Add Student", typeof(AddStudent)),
            ("Take Attendance", typeof(StudentAttendance)), ("View Reports", typeof(FeeReports)));
        registered.Click += async (_, _) => await OpenRosterAsync();
        collections.Click += (_, _) => OpenRecords("Today’s Fee", snapshot?.Receipts);
        attendance.Click += (_, _) => OpenRecords("Today’s Attendance", snapshot?.Attendance);
        dues.Click += (_, _) =>
        {
            if (snapshot?.Year is { Length: > 0 } year)
                Workspace?.OpenLink(new DashboardLink { Kind = "outstanding", Year = year, Caption = $"Outstanding Fees · {year}" });
        };
        faculty.Click += (_, _) => Open(typeof(FacultyHRM));
        await RefreshAsync();
    }

    private async void RefreshClicked(object? sender, EventArgs e) => await RefreshAsync();
    private void ModuleCategoryChanged(object? sender, EventArgs e) => RenderModules();
    private void ModuleSearchChanged(object? sender, EventArgs e) => RenderModules();

    private async Task RefreshAsync()
    {
        if (!refresh.Enabled) return;
        refresh.Enabled = false;
        status.Text = "Refreshing local MySQL data…";
        try
        {
            var data = await StudentDashboardData.LoadAsync();
            if (IsDisposed)
            {
                data.Receipts.Dispose();
                data.Attendance.Dispose();
                return;
            }
            ReleaseSnapshot();
            snapshot = data;
            Render(data);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (IsDisposed) return;
            ReleaseSnapshot();
            status.Text = $"Dashboard data unavailable. {error.Message}";
            foreach (var button in new[] { registered, collections, attendance, dues, faculty })
            {
                button.Text = button.Text.Split('\n')[0] + "\n—";
                button.Enabled = false;
            }
            foreach (var panel in new[] { events, operations, readiness, actions, quality, activity, notices, charts })
                Clear(panel);
        }
        finally
        {
            if (!IsDisposed) refresh.Enabled = true;
        }
    }

    private void Render(StudentDashboardData.Snapshot data)
    {
        school.Text = data.School.Length == 0 ? "Student Dashboard" : $"{data.School}  ·  Student Dashboard";
        status.Text = $"Local MySQL  ·  {DateTime.Today:ddd, dd MMM yyyy}  ·  Academic year {Show(data.Year)}";
        var recorded = data.Attendance.Rows.Cast<DataRow>().ToArray();
        int present = recorded.Count(row => LocalQuery.Amount(row, "Absent periods") == 0);
        decimal receiptTotal = data.Receipts.Rows.Cast<DataRow>().Sum(row => LocalQuery.Amount(row, "Amount"));
        int receiptCount = data.Receipts.Rows.Cast<DataRow>()
            .Select(row => (Student: LocalQuery.Text(row, "Student ID"), Receipt: LocalQuery.Text(row, "Receipt").Trim()))
            .Where(row => row.Receipt.Length > 0).Distinct().Count();
        registered.Text = $"Registered Students\n{Count(data.Students)}";
        collections.Text = $"Today’s Fee · {Count(receiptCount)} receipts\n{(data.Receipts.Columns.Count == 0 ? "—" : StudentDashboardData.Money(receiptTotal))}";
        attendance.Text = $"Attendance · {Count(present)} / {Count(recorded.Length)}\n{AttendanceRate(present, recorded.Length)}";
        dues.Text = $"Pending Dues\n{(data.Dues is decimal pending ? StudentDashboardData.Money(pending) : "—")}";
        faculty.Text = $"Faculty Present\n{Count(data.FacultyPresent)} / {Count(data.Faculty)}";
        registered.Enabled = collections.Enabled = attendance.Enabled = faculty.Enabled = true;
        dues.Enabled = data.Year.Length > 0;

        SetLines(events, data.Events, "No events scheduled today.");
        AddLink(events, "Event Planner", () => Open(typeof(SchoolEventPlanner)));
        SetLinks(operations, ("Local database connected", typeof(DatabaseSettingsForm)),
            ("School Registry", typeof(SearchStudent)), ("Core Setup", typeof(Administration)),
            ($"Academic Year · {Show(data.Year)}", typeof(Administration)));

        int setupComplete = data.Readiness.Count(item => item.Complete);
        SetLines(readiness, new[] { $"{setupComplete} / {data.Readiness.Length} setup checks complete" }
            .Concat(data.Readiness.Select(item => $"{(item.Complete ? "✓" : "○")}  {item.Label}")), "");
        Clear(actions);
        foreach (var action in data.Actions)
            if (action.Destination is Type destination)
                AddLink(actions, $"{action.Label} · {Count(action.Count)}", () => Open(destination), action.Detail);
        if (data.Actions.Length == 0) AddLine(actions, "No urgent actions.");
        AddLink(actions, "View All", () => Open(typeof(StudentStatistics)));

        SetLines(quality, new[] { $"{Count(data.Quality.Sum(item => item.Count))} open field alerts · updated {DateTime.Now:t}" }
            .Concat(data.Quality.Take(8).Select(item => $"{Count(item.Count)}  {item.Label} · {item.Detail}")), "");
        AddLink(quality, "Review & Fix", () => Open(typeof(SearchStudent)));

        Clear(charts);
        foreach (var group in recorded.GroupBy(row => $"{row["Course"]} · {row["Section"]}").Take(4))
        {
            decimal fraction = (decimal)group.Count(row => LocalQuery.Amount(row, "Absent periods") == 0) / group.Count();
            AddProgress(charts, $"{group.Key}  {fraction:P1}", fraction);
        }
        if (recorded.Length == 0) AddLine(charts, "No attendance recorded today.");
        decimal expected = data.Paid.GetValueOrDefault() + data.Dues.GetValueOrDefault();
        if (expected > 0)
        {
            decimal fraction = Math.Max(0m, Math.Min(1m, data.Paid.GetValueOrDefault() / expected));
            AddProgress(charts, $"Fee collection progress  {fraction:P0}", fraction);
        }
        else AddLine(charts, "No fee collection progress available.");
        SetLines(activity, data.Activity, "No recent activity found.");
        SetLines(notices, data.Notices, "No saved announcements.");
        AddLink(notices, "Open Communication", () => Open(typeof(MegaCommunication)));
    }

    private static string AttendanceRate(int present, int total) =>
        total == 0 ? "—" : ((decimal)present / total).ToString("P1", NumberFormat);

    private static string Count(int? count) => count?.ToString("N0", NumberFormat) ?? "—";
    private static string Show(string value) => value.Length == 0 ? "—" : value;

    private void RenderModules()
    {
        string selected = category.SelectedItem?.Text ?? "All modules";
        string search = moduleSearch.Text.Trim();
        var matches = Modules.Where(module => (selected == "All modules" || module.Category == selected)
            && $"{module.Name} {module.Description}".IndexOf(search, StringComparison.CurrentCultureIgnoreCase) >= 0).ToArray();
        moduleLinks.SuspendLayout();
        Clear(moduleLinks);
        foreach (var module in matches)
        {
            var button = AddLink(moduleLinks, module.Name, () => Open(module.Destination), module.Description);
            if (Workspace is not MainWindow owner) continue;
            var menu = new ContextMenuStrip();
            var pin = menu.Items.Add("");
            menu.Opening += (_, _) => pin.Text = owner.Preferences.Pins.Contains(module.Destination.Name) ? "Unpin page" : "Pin page";
            pin.Click += (_, _) => TogglePin(owner, module);
            button.ContextMenuStrip = menu;
            button.Disposed += (_, _) => menu.Dispose();
        }
        noModules.Text = matches.Length == 0 ? "No matching modules found." : "";
        moduleLinks.ResumeLayout();
    }

    private void SetLinks(FlowLayoutPanel panel, params (string Label, Type Destination)[] links)
    {
        Clear(panel);
        foreach (var (label, destination) in links) AddLink(panel, label, () => Open(destination));
    }

    private static void SetLines(FlowLayoutPanel panel, IEnumerable<string> lines, string fallback)
    {
        Clear(panel);
        foreach (string line in lines.DefaultIfEmpty(fallback)) AddLine(panel, line);
    }

    private static void Clear(FlowLayoutPanel panel)
    {
        while (panel.Controls.Count > 0) panel.Controls[0].Dispose();
    }

    private static void AddLine(FlowLayoutPanel panel, string label) =>
        panel.Controls.Add(new RadLabel { AutoSize = true, Text = label, Margin = new Padding(3, 2, 3, 2) });

    private static RadButton AddLink(FlowLayoutPanel panel, string label, Action open, string? description = null)
    {
        var link = new RadButton { Text = label, AutoSize = true, MinimumSize = new Size(118, 26) };
        if (description != null) link.ButtonElement.ToolTipText = description;
        link.Click += (_, _) => open();
        panel.Controls.Add(link);
        return link;
    }

    private static void AddProgress(FlowLayoutPanel panel, string label, decimal fraction) =>
        panel.Controls.Add(new RadProgressBar
        {
            Text = label, AccessibleName = label, ShowProgressIndicators = true,
            Value1 = (int)Math.Round(fraction * 100m), Size = new Size(310, 22)
        });

    private void ShortcutsChanged(object? sender, EventArgs e)
    {
        if (shortcutOwner is not MainWindow owner) return;
        Clear(pinned);
        Clear(recent);
        foreach (string pin in owner.Preferences.Pins)
        {
            var link = owner.Destinations.FirstOrDefault(destination => destination.FormType.Name == pin);
            if (link.FormType != null) AddLink(pinned, link.Label, () => Open(link.FormType));
        }
        foreach (var link in owner.Preferences.Recent.Where(link => link.Value != nameof(StudentDashboard)))
            AddLink(recent, link.Caption, () => owner.OpenLink(link));
        if (pinned.Controls.Count == 0) AddLine(pinned, "Right-click a module to pin it.");
        if (recent.Controls.Count == 0) AddLine(recent, "No recent shortcuts.");
    }

    private void TogglePin(MainWindow owner, Module module)
    {
        string key = module.Destination.Name;
        var previous = owner.Preferences.Pins;
        owner.Preferences.Pins = previous.Contains(key)
            ? previous.Where(pin => pin != key).ToArray()
            : previous.Concat([key]).ToArray();
        try
        {
            owner.Preferences.Save();
            ShortcutsChanged(owner, EventArgs.Empty);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            owner.Preferences.Pins = previous;
            status.Text = $"Could not save pinned pages. {error.Message}";
        }
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData != (Keys.Control | Keys.K)) return base.ProcessCmdKey(ref msg, keyData);
        moduleSearch.Focus();
        return true;
    }

    private void Open(Type destination) => Workspace?.OpenPage(destination);

    private void OpenStudent(RadGridView grid, Form window)
    {
        if (grid.CurrentRow?.DataBoundItem is not DataRowView row) return;
        string column = row.Row.Table.Columns.Contains("Stud_ID") ? "Stud_ID" : "Student ID";
        string id = LocalQuery.Text(row.Row, column);
        if (id.Length == 0 || Workspace is not MainWindow workspace) return;
        window.Close();
        workspace.OpenStudentDetails(id);
    }

    private void OpenRecords(string title, DataTable? rows)
    {
        using var window = new Form { Text = title, StartPosition = FormStartPosition.CenterParent, Size = new Size(800, 480) };
        using var copy = rows?.Copy();
        var grid = CreateGrid();
        grid.DataSource = copy;
        grid.CellDoubleClick += (_, _) => OpenStudent(grid, window);
        var open = new RadButton { Text = "Open Student Detailed View", Dock = DockStyle.Bottom, Height = 34 };
        open.Enabled = copy?.Rows.Count > 0;
        open.Click += (_, _) => OpenStudent(grid, window);
        var note = new RadLabel { Text = copy?.Rows.Count > 0 ? $"{Count(copy.Rows.Count)} records" : "No records found.",
            Dock = DockStyle.Top, Height = 28, AutoSize = false };
        window.Controls.Add(grid);
        window.Controls.Add(note);
        window.Controls.Add(open);
        window.ShowDialog(this);
    }

    private async Task OpenRosterAsync()
    {
        registered.Enabled = false;
        try
        {
            var options = await LocalQuery.RunAsync(async db =>
            {
                var classes = await LocalQuery.ReadAsync(db,
                    "SELECT DISTINCT Course FROM primarydata_courses WHERE `Show`=1 ORDER BY Course").ConfigureAwait(false);
                var sections = await LocalQuery.ReadAsync(db,
                    "SELECT DISTINCT Section FROM primarydata_sections ORDER BY Section").ConfigureAwait(false);
                return (Courses: classes.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Course")).ToArray(),
                    Sections: sections.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Section")).ToArray());
            });
            if (IsDisposed) return;
            using var window = new Form { Text = "Registered Students", StartPosition = FormStartPosition.CenterParent, Size = new Size(900, 550) };
            var filters = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 42, Padding = new Padding(6) };
            var course = new RadDropDownList { DropDownStyle = RadDropDownStyle.DropDownList, Width = 145, AccessibleName = "Class" };
            var section = new RadDropDownList { DropDownStyle = RadDropDownStyle.DropDownList, Width = 145, AccessibleName = "Section" };
            var search = new RadTextBox { Width = 215, NullText = "Student name, ID or admission", AccessibleName = "Find student" };
            var apply = new RadButton { Text = "Apply filters", Width = 110, Enabled = false };
            var note = new RadLabel { Text = "Loading active students…", AutoSize = false, Dock = DockStyle.Bottom, Height = 27 };
            var open = new RadButton { Text = "Open Student Detailed View", Dock = DockStyle.Bottom, Height = 34, Enabled = false };
            var grid = CreateGrid();
            filters.Controls.AddRange([course, section, search, apply]);
            window.Controls.Add(grid);
            window.Controls.Add(filters);
            window.Controls.Add(note);
            window.Controls.Add(open);

            SetOptions(course, "All classes", options.Courses);
            SetOptions(section, "All sections", options.Sections);

            async Task ApplyAsync()
            {
                apply.Enabled = course.Enabled = section.Enabled = search.Enabled = open.Enabled = false;
                try
                {
                    var choices = new Dictionary<string, string[]>();
                    if (Choice(course) is { Length: > 0 } selectedCourse) choices["Course"] = [selectedCourse];
                    if (Choice(section) is { Length: > 0 } selectedSection) choices["Section"] = [selectedSection];
                    string term = search.Text.Trim();
                    using var result = await SearchStudentData.SearchAsync(term, new Dictionary<string, string>(), choices);
                    if (window.IsDisposed) return;
                    if (term.Length > 0)
                    {
                        foreach (DataRow row in result.Rows.Cast<DataRow>().ToArray())
                        {
                            if (!LocalQuery.Text(row, "Stud_ID").Equals(term, StringComparison.OrdinalIgnoreCase)
                                && !LocalQuery.Text(row, "AdmnNo").Equals(term, StringComparison.OrdinalIgnoreCase)
                                && LocalQuery.Text(row, "Stud_Name").IndexOf(term, StringComparison.CurrentCultureIgnoreCase) < 0)
                                result.Rows.Remove(row);
                        }
                    }
                    ReplaceRows(result.DefaultView.ToTable(false, "Stud_ID", "AdmnNo", "Stud_Name", "Course", "Section"));
                    note.Text = result.Rows.Count == 0 ? "No matching students." : $"{Count(result.Rows.Count)} active students";
                    open.Enabled = result.Rows.Count > 0;
                }
                catch (Exception error) when (LocalQuery.IsConnectionError(error))
                {
                    if (window.IsDisposed) return;
                    ReplaceRows(null);
                    note.Text = $"Students unavailable. {error.Message}";
                }
                finally
                {
                    if (!window.IsDisposed) apply.Enabled = course.Enabled = section.Enabled = search.Enabled = true;
                }
            }

            void ReplaceRows(DataTable? rows)
            {
                var previous = grid.DataSource as DataTable;
                grid.DataSource = rows;
                previous?.Dispose();
            }

            course.SelectedIndexChanged += async (_, _) =>
            {
                string current = Choice(course);
                apply.Enabled = course.Enabled = section.Enabled = open.Enabled = false;
                try
                {
                    var sections = current.Length == 0 ? options.Sections : await StudentStatisticsData.LoadSectionsAsync(current);
                    if (!window.IsDisposed) SetOptions(section, "All sections", sections);
                }
                catch (Exception error) when (LocalQuery.IsConnectionError(error))
                {
                    if (!window.IsDisposed) note.Text = $"Sections unavailable. {error.Message}";
                }
                finally
                {
                    if (!window.IsDisposed) apply.Enabled = course.Enabled = section.Enabled = true;
                }
            };
            window.Shown += async (_, _) => await ApplyAsync();
            apply.Click += async (_, _) => await ApplyAsync();
            window.AcceptButton = apply;
            open.Click += (_, _) => OpenStudent(grid, window);
            grid.CellDoubleClick += (_, _) => OpenStudent(grid, window);
            window.ShowDialog(this);
            ReplaceRows(null);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) status.Text = $"Student filters unavailable. {error.Message}";
        }
        finally
        {
            if (!IsDisposed) registered.Enabled = true;
        }
    }

    private static void SetOptions(RadDropDownList picker, string all, IEnumerable<string> items)
    {
        picker.Items.Clear();
        picker.Items.Add(all);
        foreach (string item in items) picker.Items.Add(item);
        picker.SelectedIndex = 0;
    }

    private static string Choice(RadDropDownList picker) => picker.SelectedIndex > 0 ? picker.SelectedItem.Text : "";

    private static RadGridView CreateGrid() => new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false,
        AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill, EnableFiltering = false
    };

    private void ReleaseSnapshot()
    {
        snapshot?.Receipts.Dispose();
        snapshot?.Attendance.Dispose();
        snapshot = null;
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (shortcutOwner != null) shortcutOwner.RecentChanged -= ShortcutsChanged;
        ReleaseSnapshot();
        base.OnFormClosed(e);
    }
}
