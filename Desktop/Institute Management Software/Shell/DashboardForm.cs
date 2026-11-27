using System.Data;
using Telerik.WinControls.UI;
using System.Windows.Forms.DataVisualization.Charting;
using System.Globalization;

namespace Institute_Management_Software;

public partial class DashboardForm : Form
{
    private DashboardData.Snapshot? snapshot;
    private bool refreshing;
    private bool selectingYear;
    private MainWindow? recentOwner;
    private MainWindow? Workspace => MdiParent as MainWindow;
    private string Year => snapshot?.Year ?? "";

    public DashboardForm()
    {
        InitializeComponent();
        ConfigureChart(feeChart, "Monthly Fee Collections", "Fees", Color.FromArgb(52, 112, 213));
        ConfigureChart(attendanceChart, "Attendance by Class · Today", "Periods present", Color.FromArgb(27, 157, 123));
        Resize += (_, _) => FitDashboard();
        feeChart.MouseClick += (_, args) => OpenChartPoint(feeChart, args);
        attendanceChart.MouseClick += (_, args) => OpenChartPoint(attendanceChart, args);
        WireList(todayList);
        WireList(recentList);
        studentsCard.Click += (_, _) => Open("students", "Current Student Roster");
        facultyCard.Click += (_, _) => Open("faculty", "Faculty Directory");
        collectedCard.Click += (_, _) => Open("receipts", $"Fee Collections · {Year}");
        outstandingCard.Click += (_, _) => Open("outstanding", $"Outstanding Fees · {Year}");
        attendanceCard.Click += (_, _) => Open("attendance", $"Attendance Today · {Year}");
        retry.Click += async (_, _) => await RefreshDashboardAsync(Year);
        databaseSettings.Click += (_, _) => Workspace?.OpenPage(typeof(DatabaseSettingsForm));
        find.Click += (_, _) => Workspace?.FindScreen();
        customize.Click += (_, _) => CustomizePins();
        yearPicker.SelectedIndexChanged += async (_, _) =>
        {
            if (!selectingYear && yearPicker.SelectedItem?.Tag is string year)
                await RefreshDashboardAsync(year);
        };
        Shown += async (_, _) =>
        {
            recentOwner = Workspace;
            if (recentOwner != null) recentOwner.RecentChanged += UpdateRecents;
            UpdatePins();
            UpdateRecents(this, EventArgs.Empty);
            await RefreshDashboardAsync(Workspace?.Preferences.Year);
        };
        FormClosed += (_, _) =>
        {
            if (recentOwner != null) recentOwner.RecentChanged -= UpdateRecents;
            recentOwner = null;
            instituteLogo.Image?.Dispose();
        };
    }

    internal async Task RefreshDashboardAsync(string? year)
    {
        if (refreshing) return;
        if (Workspace is MainWindow workspace && workspace.SyncPreferences())
        {
            year = workspace.Preferences.Year;
            UpdatePins();
        }
        refreshing = true;
        retry.Enabled = yearPicker.Enabled = false;
        connectionStatus.Text = "Refreshing local data…";
        try
        {
            var data = Workspace is MainWindow owner
                ? await owner.WithProgressAsync("Refreshing dashboard…", () => DashboardData.LoadAsync(year))
                : await DashboardData.LoadAsync(year);
            if (IsDisposed) return;
            snapshot = data;
            Render(data);
            if (Workspace is MainWindow main && main.Preferences.Year != data.Year)
            {
                main.Preferences.Year = data.Year;
                SavePreferences(main);
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed)
            {
                snapshot = null;
                connectionStatus.ForeColor = Color.Firebrick;
                connectionStatus.Text = "Local database unavailable. Use Retry or Database Settings.";
                SetMetrics(null);
                todayList.Items.Clear();
                todayList.Items.Add(new RadListDataItem("Today’s records are unavailable."));
                feeChart.Series[0].Points.Clear();
                attendanceChart.Series[0].Points.Clear();
                layout.RowStyles[4].Height = 0;
                FitDashboard();
            }
        }
        finally
        {
            refreshing = false;
            if (!IsDisposed)
            {
                retry.Enabled = true;
                yearPicker.Enabled = snapshot?.Years.Length > 0;
            }
        }
    }

    private void Render(DashboardData.Snapshot data)
    {
        instituteNameLabel.Text = data.Name.Length == 0 ? "Institute Dashboard" : data.Name;
        Image? logo = null;
        if (data.Logo is { Length: > 0 })
        {
            try
            {
                using var stream = new MemoryStream(data.Logo);
                using var image = Image.FromStream(stream);
                logo = new Bitmap(image);
            }
            catch (ArgumentException) { }
        }

        if (logo == null && Workspace?.GetDestinationImage(typeof(DashboardForm)) is Image fallback)
            logo = new Bitmap(fallback);
        var previousLogo = instituteLogo.Image;
        instituteLogo.Image = logo;
        previousLogo?.Dispose();
        selectingYear = true;
        try
        {
            yearPicker.Items.Clear();
            foreach (string year in data.Years) yearPicker.Items.Add(new RadListDataItem(year) { Tag = year });
            if (data.Years.Length == 0)
            {
                yearPicker.Items.Add(new RadListDataItem("No academic year configured"));
                yearPicker.SelectedIndex = 0;
            }
            else
            {
                yearPicker.SelectedIndex = Array.IndexOf(data.Years, data.Year);
            }
        }
        finally { selectingYear = false; }

        connectionStatus.ForeColor = Color.DarkGreen;
        connectionStatus.Text = $"{data.Connection} · Refreshed {DateTime.Now:t}";
        SetMetrics(data);
        RenderToday(data);
        RenderCharts(data);
        RenderSetup(data);
        FitDashboard();
    }

    private void FitDashboard()
    {
        int contentHeight = feeChart.Series[0].Points.Count == 0 && attendanceChart.Series[0].Points.Count == 0 ? 485 : 775;
        layout.Height = Math.Max(contentHeight, ClientSize.Height);
    }

    private void SetMetrics(DashboardData.Snapshot? data)
    {
        int marked = data?.Attendance.Rows.Cast<DataRow>().Count(row => LocalQuery.Text(row, "Status") == "Marked") ?? 0;
        studentsCard.Text = data == null ? "Students\nUnavailable" : $"Current students\n{data.Students:N0}";
        facultyCard.Text = data == null ? "Faculty\nUnavailable" : $"Faculty roster\n{data.Faculty:N0}";
        collectedCard.Text = data?.Year.Length > 0 ? $"Fees collected\n₹ {data.Collected:N2}" : "Fees collected\nYear required";
        outstandingCard.Text = data?.Outstanding is decimal outstanding ? $"Outstanding fees\n₹ {outstanding:N2}" : "Outstanding fees\nFee setup required";
        attendanceCard.Text = data?.Year.Length > 0 ? $"Attendance today\n{marked}/{data.Attendance.Rows.Count} sections marked" : "Attendance today\nYear required";
        studentsCard.Enabled = facultyCard.Enabled = data != null;
        collectedCard.Enabled = attendanceCard.Enabled = data?.Year.Length > 0;
        outstandingCard.Enabled = data?.Outstanding.HasValue == true;
    }

    private void RenderToday(DashboardData.Snapshot data)
    {
        todayList.Items.Clear();
        todayList.Items.Add(new RadListDataItem("Today · " + DateTime.Today.ToString("ddd, dd MMM")) { Enabled = false });
        int pending = data.Attendance.Rows.Cast<DataRow>().Count(row => LocalQuery.Text(row, "Status") == "Pending");
        if (data.Attendance.Rows.Count > 0)
            AddItem(todayList, $"{pending} sections without attendance marks", "attendance-pending", "Attendance Still to Mark");
        foreach (DataRow exam in data.Exams.Rows.Cast<DataRow>().Take(5))
        {
            AddItem(todayList, $"{LocalQuery.Text(exam, "Time")} · {LocalQuery.Text(exam, "Exam")} · {LocalQuery.Text(exam, "Course")}",
                "exams", "Today's Exams");
        }
        if (data.Year.Length > 0 && data.Exams.Rows.Count == 0)
            todayList.Items.Add(new RadListDataItem("No exams scheduled in the local records today.") { Enabled = false });
        todayList.Items.Add(new RadListDataItem("Upcoming events") { Enabled = false });
        foreach (DataRow item in data.Events.Rows.Cast<DataRow>().Take(6))
        {
            var date = DashboardData.ParseDate(LocalQuery.Text(item, "Date"));
            AddItem(todayList, $"{date:dd MMM} · {LocalQuery.Text(item, "Event")}", "events", "Upcoming Events");
        }
        if (data.Events.Rows.Count == 0)
            todayList.Items.Add(new RadListDataItem("No upcoming events") { Enabled = false });
    }

    private void AddItem(RadListControl list, string label, string kind, string caption)
        => list.Items.Add(new RadListDataItem(label) { Tag = Link(kind, caption) });

    private DashboardLink Link(string kind, string caption, string value = "")
        => new() { Kind = kind, Value = value, Caption = caption, Year = Year };

    private void Open(string kind, string caption) => Workspace?.OpenLink(Link(kind, caption));

    private void WireList(RadListControl list)
    {
        list.MouseClick += (_, args) =>
        {
            var element = list.ElementTree.GetElementAtPoint(args.Location);
            while (element != null && element is not RadListVisualItem) element = element.Parent;
            if (args.Button == MouseButtons.Left && element is RadListVisualItem)
                OpenListItem(list);
        };
        list.KeyDown += (_, args) =>
        {
            if (args.KeyCode == Keys.Enter) OpenListItem(list);
        };
    }

    private void OpenListItem(RadListControl list)
    {
        if (list.SelectedItem?.Tag is DashboardLink link) Workspace?.OpenLink(link);
    }

    private static void ConfigureChart(Chart chart, string title, string legend, Color color)
    {
        var area = new ChartArea();
        area.AxisX.MajorGrid.Enabled = false;
        area.AxisX.Interval = 1;
        area.AxisY.IsStartedFromZero = true;
        area.AxisY.MajorGrid.LineColor = Color.Gainsboro;
        chart.ChartAreas.Add(area);
        chart.Series.Add(new Series(legend) { ChartType = SeriesChartType.Column, Color = color, IsValueShownAsLabel = true });
        chart.Titles.Add(title);
    }

    private void RenderCharts(DashboardData.Snapshot data)
    {
        var fees = feeChart.Series[0].Points;
        fees.Clear();
        foreach (var (month, amount) in data.MonthlyFees)
        {
            int index = fees.AddXY(month.ToString("MMM yy", CultureInfo.CurrentCulture), amount);
            fees[index].Tag = Link("fee-month", $"Fee Collections · {month:MMM yyyy}", month.ToString("yyyy-MM", CultureInfo.InvariantCulture));
            fees[index].ToolTip = $"₹ {amount:N2}";
        }
        feeChart.Titles[0].Text = fees.Count == 0 ? "Monthly Fee Collections · no dated payments" : "Monthly Fee Collections";
        var attendance = attendanceChart.Series[0].Points;
        attendance.Clear();
        foreach (var course in data.AttendanceRecords.Rows.Cast<DataRow>().GroupBy(row => LocalQuery.Text(row, "Course")))
        {
            decimal periods = course.Sum(row => LocalQuery.Amount(row, "Periods recorded"));
            decimal present = periods - course.Sum(row => LocalQuery.Amount(row, "Absent periods"));
            decimal percent = periods <= 0 ? 0 : 100m * present / periods;
            int index = attendance.AddXY(course.Key, percent);
            attendance[index].Tag = Link("attendance", $"Attendance Today · {course.Key}", course.Key);
            attendance[index].Label = $"{percent:N0}%";
            attendance[index].ToolTip = $"{present:N0} of {periods:N0} recorded student periods present";
        }
        attendanceChart.ChartAreas[0].AxisY.Maximum = 100;
        attendanceChart.ChartAreas[0].AxisY.LabelStyle.Format = "0'%'";
        attendanceChart.Titles[0].Text = attendance.Count == 0 ? "Attendance · no marked class periods today" : "Attendance by Class · Recorded Periods Today";
    }

    private void OpenChartPoint(Chart chart, MouseEventArgs args)
    {
        var hit = chart.HitTest(args.X, args.Y);
        if (hit.PointIndex >= 0 && hit.Series?.Points[hit.PointIndex].Tag is DashboardLink link)
            Workspace?.OpenLink(link);
    }

    private void RenderSetup(DashboardData.Snapshot data)
    {
        ClearControls(setupActions);
        if (data.CurrentYear.Length == 0) AddSetupButton("Set Academic Year", "setup-year");
        if (data.Classes == 0) AddSetupButton("Add Classes", "setup-class");
        if (data.Students == 0) AddSetupButton("Import Students", "setup-import");
        if (!data.HasFeeSetup)
        {
            var fees = new RadButton { Text = "Configure Fees", AutoSize = true, Height = 31 };
            fees.Click += (_, _) => Workspace?.OpenPage(typeof(FeeMastering));
            setupActions.Controls.Add(fees);
        }
        if (setupActions.Controls.Count > 0)
            setupActions.Controls.Add(new Label { Text = "Set up your institute", AutoSize = true, Padding = new Padding(8) });
        layout.RowStyles[4].Height = setupActions.Controls.Count == 0 ? 0 : 42;
    }

    private void AddSetupButton(string text, string kind)
    {
        var button = new RadButton { Text = text, AutoSize = true, Height = 31 };
        button.Click += (_, _) => Open(kind, text);
        setupActions.Controls.Add(button);
    }

    private void UpdateRecents(object? sender, EventArgs args)
    {
        recentList.Items.Clear();
        recentList.Items.Add(new RadListDataItem("Recently Used") { Enabled = false });
        foreach (var recent in Workspace?.Preferences.Recent ?? [])
            recentList.Items.Add(new RadListDataItem(recent.Caption) { Tag = recent });
        if (recentList.Items.Count == 1)
            recentList.Items.Add(new RadListDataItem("Open a screen or record to see it here.") { Enabled = false });
    }

    private void UpdatePins()
    {
        ClearControls(quickActions);
        if (Workspace is not MainWindow main) return;
        foreach (string name in main.Preferences.Pins ?? [])
        {
            var page = main.Destinations.FirstOrDefault(item => item.FormType.Name == name);
            if (page.FormType == null) continue;
            bool studentSearch = page.FormType == typeof(SearchStudent);
            string caption = name switch
            {
                nameof(SearchStudent) => "Find Student",
                nameof(FeePayment) => "Collect Fee",
                nameof(ClassAttendance) => "Mark Attendance",
                nameof(MasteringMarks) => "Enter Marks",
                _ => page.Label
            };
            var button = new RadButton { Text = caption, AutoSize = true, Height = 42,
                Image = main.GetDestinationImage(page.FormType), TextImageRelation = TextImageRelation.ImageBeforeText };
            button.Click += (_, _) =>
            {
                if (studentSearch) main.FindScreen();
                else main.OpenPage(page.FormType);
            };
            quickActions.Controls.Add(button);
        }
    }

    private static void ClearControls(Control container)
    {
        while (container.Controls.Count > 0) container.Controls[0].Dispose();
    }

    private void CustomizePins()
    {
        if (Workspace is not MainWindow main) return;
        using var editor = new QuickActionEditor(main.Destinations, main.Preferences.Pins ?? []);
        if (editor.ShowDialog(this) != DialogResult.OK) return;
        main.Preferences.Pins = editor.Pins;
        SavePreferences(main);
        UpdatePins();
    }

    private void SavePreferences(MainWindow main)
    {
        try { main.Preferences.Save(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            connectionStatus.Text += " · Could not save preferences.";
        }
    }
}
