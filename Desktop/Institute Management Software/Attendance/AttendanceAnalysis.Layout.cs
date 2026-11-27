using System.Data;
using System.Globalization;
using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class AttendanceAnalysis
{
    private readonly RadPageViewPage monthPage = new() { Text = "Month-wise" };
    private readonly RadGridView monthlyGrid = new() { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false };
    private readonly RadGridView classRollup = new() { Dock = DockStyle.Fill, ReadOnly = true, AllowAddNewRow = false, ShowGroupPanel = false };
    private readonly Label[] metrics = new Label[6];
    private readonly Label monthlyNote = new() { Dock = DockStyle.Fill, Padding = new Padding(12) };
    private Chart trend = null!, monthlyChart = null!, distribution = null!;
    private DateTime periodDate = DateTime.Today;
    private DateTime periodMonth = DateTime.Today;
    private readonly TableLayoutPanel periodCalendar = new() { Dock = DockStyle.Top, Height = 235, ColumnCount = 7, RowCount = 8, BackColor = AnalysisCard };
    private DataTable timetable = new();
    private bool filterDailyDate = true;
    private readonly Label dailyHeading = new() { Dock = DockStyle.Top, Height = 28, ForeColor = AnalysisInk };
    private readonly Label dailyMetrics = new() { Dock = DockStyle.Bottom, Height = 46, BackColor = AnalysisCard, ForeColor = AnalysisInk, TextAlign = ContentAlignment.MiddleCenter };
    private static readonly Color AnalysisInk = Color.FromArgb(15, 46, 92);
    private static readonly Color AnalysisCard = Color.FromArgb(246, 250, 255);

    private void ArrangeAnalysis()
    {
        layout.SuspendLayout();
        layout.BackColor = Color.FromArgb(226, 237, 252);
        layout.RowStyles[1].Height = 20;
        layout.RowStyles[2].Height = 20;
        layout.RowStyles[3].SizeType = SizeType.Percent;
        layout.RowStyles[3].Height = 100;
        layout.RowStyles[4].SizeType = SizeType.AutoSize;
        layout.Height = ClientSize.Height;
        layout.SetRow(status, 1);
        layout.SetRow(appliedScope, 2);
        layout.SetRow(tabs, 3);
        layout.SetRow(actions, 4);
        actions.AutoSize = true;
        actions.WrapContents = true;
        actions.AutoScroll = false;
        filters.AutoScroll = false;
        filters.ColumnCount = 8;
        filters.ColumnStyles.Clear();
        for (int i = 0; i < 7; i++) filters.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / 7));
        filters.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 103));
        filters.Controls.Add(analyze, 7, 1);
        analyze.Dock = DockStyle.Fill;
        var reset = new RadButton { Text = "Reset Filters", AutoSize = true };
        reset.Click += (_, _) =>
        {
            if (!analyze.Enabled) return;
            course.SelectedIndex = section.SelectedIndex = model.SelectedIndex = 0;
            month.SelectedIndex = 5;
            fromMonth.SelectedIndex = toMonth.SelectedIndex = monthRangePreset.SelectedIndex = 0;
            filterDailyDate = false;
            DailySearchChanged(this, EventArgs.Empty);
            AnalyzeClick(this, EventArgs.Empty);
        };
        actions.Controls.Add(reset);
        foreach (var button in actions.Controls.OfType<RadButton>().Append(analyze))
        {
            bool primary = button == analyze;
            button.MinimumSize = new Size(0, 25);
            button.ForeColor = primary ? Color.White : AnalysisInk;
            var fill = button.ButtonElement.ButtonFillElement;
            fill.BackColor = primary ? Color.FromArgb(44, 128, 234) : Color.White;
            fill.BackColor2 = primary ? Color.FromArgb(1, 69, 170) : Color.FromArgb(210, 228, 252);
            fill.NumberOfColors = 2;
            fill.GradientStyle = Telerik.WinControls.GradientStyles.Linear;
        }

        tabs.Pages.Insert(1, monthPage);
        dailyPage.Text = "◷  Period-wise (Daily)";
        dailyPage.ItemSize = new SizeF(145, 28);
        overview.Text = "▥  Overview";
        monthPage.Text = "▦  Month-wise";
        studentPage.Text = "Student Detail";
        var overviewLayout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2 };
        overviewLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 82));
        overviewLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        var cards = Split(17, 17, 16, 17, 16, 17);
        string[] captions = ["♟  Total Students", "✓  Present", "✕  Absent", "▦  Working Days", "☀  Holidays", "◷  Total Periods"];
        for (int i = 0; i < metrics.Length; i++)
        {
            metrics[i] = new Label
            {
                Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, BackColor = AnalysisCard,
                ForeColor = AnalysisInk, Font = new Font("Segoe UI", 12, FontStyle.Bold), Text = captions[i] + "\n—"
            };
            cards.Controls.Add(metrics[i], i, 0);
        }
        overviewLayout.Controls.Add(cards, 0, 0);
        var charts = Split(49, 24, 27);
        trend = MakeChart();
        distribution = MakeChart();
        charts.Controls.Add(Card("Monthly Attendance Trend", trend), 0, 0);
        charts.Controls.Add(Card("Attendance Distribution", distribution), 1, 0);
        charts.Controls.Add(Card("Class-wise Summary", classRollup), 2, 0);
        overviewLayout.Controls.Add(charts, 0, 1);
        // Keep the original class/section grid and search available for drill-down.
        var classDetail = new RadPageViewPage { Text = "Class Detail" };
        foreach (Control control in overview.Controls.Cast<Control>().ToArray()) classDetail.Controls.Add(control);
        tabs.Pages.Add(classDetail);
        overview.Controls.Add(overviewLayout);

        var monthLayout = Split(60, 40);
        monthLayout.Controls.Add(Card("Month-wise Attendance", monthlyGrid), 0, 0);
        var monthSide = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 2 };
        monthSide.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        monthSide.RowStyles.Add(new RowStyle(SizeType.Absolute, 120));
        monthlyChart = MakeChart();
        monthSide.Controls.Add(Card("Monthly Attendance Trend", monthlyChart), 0, 0);
        monthSide.Controls.Add(Card("Summary (Selected Period)", monthlyNote), 0, 1);
        monthLayout.Controls.Add(monthSide, 1, 0);
        monthPage.Controls.Add(monthLayout);

        var calendarPanel = new Panel { Width = 245, Dock = DockStyle.Left, Padding = new Padding(8), BackColor = AnalysisCard };
        calendarPanel.Controls.Add(periodCalendar);
        DrawPeriodCalendar();
        var allDates = new RadButton { Text = "Show Daily Register", Dock = DockStyle.Bottom };
        allDates.Click += (_, _) =>
        {
            filterDailyDate = !filterDailyDate;
            allDates.Text = filterDailyDate ? "Show Daily Register" : "Show Period Breakdown";
            DailySearchChanged(this, EventArgs.Empty);
        };
        calendarPanel.Controls.Add(allDates);
        var dailyContent = new Panel { Dock = DockStyle.Fill, Padding = new Padding(6), BackColor = AnalysisCard };
        foreach (Control control in dailyPage.Controls.Cast<Control>().ToArray()) dailyContent.Controls.Add(control);
        dailyContent.Controls.Add(dailyHeading);
        daily.ShowGroupPanel = false;
        daily.EnableGrouping = false;
        daily.ShowRowHeaderColumn = false;
        dailyPage.Controls.Add(dailyContent);
        dailyPage.Controls.Add(calendarPanel);
        dailyPage.Controls.Add(dailyMetrics);
        foreach (var grid in new[] { summary, students, daily, monthlyGrid, classRollup })
        {
            grid.EnableAlternatingRowColor = true;
            grid.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
            grid.CellFormatting += (_, e) =>
            {
                if (e.CellElement is not GridDataCellElement cell ||
                    cell.ColumnInfo.Name is not ("Attendance %" or "Attendance") || cell.IsSelected) return;
                cell.DrawFill = true;
                cell.BackColor = Color.FromArgb(213, 246, 219);
                cell.GradientStyle = Telerik.WinControls.GradientStyles.Solid;
            };
        }
        void StyleTabs()
        {
            foreach (var tab in tabs.Pages.OfType<RadPageViewPage>())
            {
                if (tab.Item == null) continue;
                bool selected = tab == tabs.SelectedPage;
                tab.Item.DrawFill = true;
                tab.Item.GradientStyle = Telerik.WinControls.GradientStyles.Solid;
                tab.Item.BackColor = selected ? Color.FromArgb(16, 82, 175) : AnalysisCard;
                tab.Item.ForeColor = selected ? Color.White : AnalysisInk;
            }
        }
        tabs.SelectedPageChanged += (_, _) => StyleTabs();
        StyleTabs();
        layout.ResumeLayout();
    }

    private void DrawPeriodCalendar()
    {
        periodCalendar.SuspendLayout();
        while (periodCalendar.Controls.Count > 0) periodCalendar.Controls[0].Dispose();
        periodCalendar.ColumnStyles.Clear();
        periodCalendar.RowStyles.Clear();
        for (int index = 0; index < 7; index++) periodCalendar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / 7));
        for (int index = 0; index < 8; index++) periodCalendar.RowStyles.Add(new RowStyle(SizeType.Percent, 12.5f));
        void Move(int delta) { periodMonth = periodMonth.AddMonths(delta); DrawPeriodCalendar(); }
        var previous = new Button { Text = "‹", Dock = DockStyle.Fill, BackColor = Color.FromArgb(218, 234, 254), FlatStyle = FlatStyle.Flat };
        previous.Click += (_, _) => Move(-1);
        var next = new Button { Text = "›", Dock = DockStyle.Fill, BackColor = previous.BackColor, FlatStyle = FlatStyle.Flat };
        next.Click += (_, _) => Move(1);
        periodCalendar.Controls.Add(previous, 0, 0);
        periodCalendar.Controls.Add(next, 6, 0);
        var title = new Label { Text = periodMonth.ToString("MMMM yyyy"), Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, ForeColor = AnalysisInk };
        periodCalendar.Controls.Add(title, 1, 0);
        periodCalendar.SetColumnSpan(title, 5);
        var start = new DateTime(periodMonth.Year, periodMonth.Month, 1);
        for (int index = 0; index < 7; index++)
            periodCalendar.Controls.Add(new Label { Text = CultureInfo.CurrentCulture.DateTimeFormat.AbbreviatedDayNames[index],
                Dock = DockStyle.Fill, Margin = Padding.Empty, AutoEllipsis = true,
                TextAlign = ContentAlignment.MiddleCenter, ForeColor = AnalysisInk }, index, 1);
        var recorded = (dailyRows?.Rows.Cast<DataRow>() ?? Enumerable.Empty<DataRow>())
            .Where(row => LocalQuery.Text(row, "Source") == "Saved register")
            .Select(row => LocalQuery.Text(row, "Date")).ToHashSet();
        for (var date = start; date.Month == start.Month; date = date.AddDays(1))
        {
            var selected = date;
            int position = (int)start.DayOfWeek + date.Day - 1;
            bool active = date == periodDate.Date;
            var day = new Button { Text = date.Day.ToString(), Dock = DockStyle.Fill, Margin = new Padding(1),
                FlatStyle = FlatStyle.Flat, ForeColor = active ? Color.White : AnalysisInk,
                BackColor = active ? Color.FromArgb(72, 171, 67) :
                    recorded.Contains(date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)) ? Color.FromArgb(215, 243, 218) : AnalysisCard };
            day.FlatAppearance.BorderSize = 0;
            day.AccessibleName = date.ToString("D");
            day.Click += (_, _) =>
            {
                periodDate = selected;
                filterDailyDate = true;
                DailySearchChanged(this, EventArgs.Empty);
                DrawPeriodCalendar();
            };
            periodCalendar.Controls.Add(day, position % 7, 2 + position / 7);
        }
        periodCalendar.ResumeLayout();
    }

    private static Task<DataTable> ReadPeriodTimetableAsync() => LocalQuery.RunAsync(async db =>
    {
        if (!await LocalQuery.HasColumnAsync(db, "timetable2_saved_slots", "class_client_id").ConfigureAwait(false) ||
            !await LocalQuery.HasColumnAsync(db, "timetable2_classes", "client_id").ConfigureAwait(false)) return new DataTable();
        return await LocalQuery.ReadAsync(db, """
            SELECT c.class_name AS Course, c.section_name AS Section, s.day_label AS Weekday,
                   s.period_index + 1 AS Period, s.subject_name AS Subject
            FROM timetable2_saved_slots s JOIN timetable2_classes c ON c.client_id=s.class_client_id
            """).ConfigureAwait(false);
    });

    private static TableLayoutPanel Split(params int[] widths)
    {
        var panel = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = widths.Length, RowCount = 1 };
        foreach (int width in widths) panel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, width));
        return panel;
    }

    private static Panel Card(string title, Control content)
    {
        var panel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(8), BackColor = AnalysisCard };
        panel.Controls.Add(content);
        panel.Controls.Add(new Label
        {
            Text = title, Dock = DockStyle.Top, Height = 27, ForeColor = AnalysisInk,
            Font = new Font("Segoe UI", 10, FontStyle.Bold)
        });
        return panel;
    }

    private static Chart MakeChart()
    {
        var chart = new Chart { Dock = DockStyle.Fill, MinimumSize = new Size(1, 1), BackColor = AnalysisCard };
        var area = new ChartArea { BackColor = AnalysisCard };
        area.AxisX.Interval = 1;
        area.AxisX.MajorGrid.Enabled = false;
        area.AxisY.Maximum = 100;
        area.AxisY.Minimum = 0;
        area.AxisY.LabelStyle.Format = "0'%'";
        area.AxisY.MajorGrid.LineColor = Color.FromArgb(220, 232, 248);
        chart.ChartAreas.Add(area);
        return chart;
    }

    private void ShowPeriodRows(DataTable dates)
    {
        var rows = dates.Rows.Cast<DataRow>().ToArray();
        var groups = rows.Select(row => (LocalQuery.Text(row, "Class"), LocalQuery.Text(row, "Section"))).ToHashSet();
        int periods = Math.Min(StudentAttendancePeriodData.Periods.Length,
            rows.Select(row => (int)LocalQuery.Amount(row, "Hours")).DefaultIfEmpty().Max());
        var absences = (studentRows?.Rows.Cast<DataRow>() ?? Enumerable.Empty<DataRow>())
            .Where(row => studentRows!.Columns.Contains("Period absence details") &&
                groups.Contains((LocalQuery.Text(row, "Class"), LocalQuery.Text(row, "Section"))))
            .SelectMany(row => row["Period absence details"] as StudentAttendancePeriodData.PeriodAbsence[] ?? [])
            .Where(item => DateTime.TryParse(item.Date, out var date) && date.Date == periodDate.Date)
            .SelectMany(item => item.Periods.Split(',').Select(period => period.Trim()))
            .ToLookup(period => period, StringComparer.OrdinalIgnoreCase);
        var table = new DataTable();
        table.Columns.Add("Period");
        table.Columns.Add("Time");
        table.Columns.Add("Subject");
        table.Columns.Add("Present", typeof(int));
        table.Columns.Add("Absent", typeof(int));
        table.Columns.Add("Attendance %");
        int presentTotal = 0, absentTotal = 0;
        for (int period = 1; period <= periods; period++)
        {
            int eligible = rows.Where(row => LocalQuery.Amount(row, "Hours") >= period)
                .Sum(row => (int)LocalQuery.Amount(row, "Students"));
            int absent = absences[StudentAttendancePeriodData.Periods[period - 1]].Count();
            int present = Math.Max(0, eligible - absent);
            var subjects = timetable.Rows.Cast<DataRow>().Where(slot =>
                LocalQuery.Amount(slot, "Period") == period &&
                string.Equals(LocalQuery.Text(slot, "Weekday"), periodDate.DayOfWeek.ToString(), StringComparison.OrdinalIgnoreCase) &&
                groups.Contains((LocalQuery.Text(slot, "Course"), LocalQuery.Text(slot, "Section"))))
                .Select(slot => LocalQuery.Text(slot, "Subject")).Where(subject => subject.Length > 0).Distinct().ToArray();
            table.Rows.Add($"P{period}", "—", subjects.Length == 0 ? "—" : string.Join(", ", subjects),
                present, absent, eligible > 0 ? $"{100m * present / eligible:0.00}%" : "—");
            presentTotal += present;
            absentTotal += absent;
        }
        daily.DataSource = table;
        dailyHeading.Text = $"{periodDate:dd-MMM-yyyy (dddd)}    |    Periods: {periods}";
        int total = presentTotal + absentTotal;
        dailyMetrics.Text = total == 0 ? "No period attendance is available for this date."
            : $"Students   {rows.Sum(row => LocalQuery.Amount(row, "Students")):N0}          ✓ Present (Avg.)   {100m * presentTotal / total:0.00}%          ✕ Absent (Avg.)   {100m * absentTotal / total:0.00}%          ◷ Total Periods   {periods}";
    }

    private void RefreshAnalysisDashboard(IEnumerable<string> months, bool periodWise)
    {
        if (studentRows == null || overviewRows == null) return;
        var rows = studentRows.Rows.Cast<DataRow>().ToArray();
        string presentColumn = periodWise ? "Present periods" : "Present";
        string absentColumn = periodWise ? "Absent periods" : "Absent";
        decimal present = rows.Sum(row => LocalQuery.Amount(row, presentColumn));
        decimal absent = rows.Sum(row => LocalQuery.Amount(row, absentColumn));
        string Rate(decimal p, decimal a) => p + a > 0 ? $"{100 * p / (p + a):0.0}%" : "—";
        var classes = overviewRows.Rows.Cast<DataRow>().ToArray();
        decimal working = classes.Select(row => LocalQuery.Amount(row, "Working days")).DefaultIfEmpty().Max();
        metrics[0].Text = $"♟  Total Students\n{rows.Select(row => LocalQuery.Text(row, "ID")).Distinct().Count():N0}";
        metrics[1].Text = $"✓  Present\n{present:N0}";
        metrics[2].Text = $"✕  Absent\n{absent:N0}";
        metrics[3].Text = $"▦  Working Days (max.)\n{working:N0}";
        metrics[4].Text = "☀  Holidays\n—";
        metrics[5].Text = periodWise ? $"◷  Recorded Periods\n{present + absent:N0}" : "◷  Total Periods\n—";
        classRollup.DataSource = rows.GroupBy(row => LocalQuery.Text(row, "Class")).OrderBy(group => group.Key)
            .Select(group => new { Class = group.Key, Students = group.Count(),
                Attendance = Rate(group.Sum(row => LocalQuery.Amount(row, presentColumn)), group.Sum(row => LocalQuery.Amount(row, absentColumn))) }).ToArray();
        if (classRollup.Columns["Attendance"] is { } attendance) attendance.HeaderText = "Present %";

        var monthly = new DataTable();
        monthly.Columns.Add("Month");
        monthly.Columns.Add("Working Days", typeof(decimal));
        monthly.Columns.Add("Holidays");
        monthly.Columns.Add("Calendar Days", typeof(int));
        monthly.Columns.Add("Present", typeof(decimal));
        monthly.Columns.Add("Absent", typeof(decimal));
        monthly.Columns.Add("Attendance %");
        var values = new List<(string Label, decimal Percent)>();
        foreach (string label in months)
        {
            string key = AttendanceAnalysisData.RecordedPrefix + label;
            if (!studentRows.Columns.Contains(key)) continue;
            var recorded = rows.Where(row => !row.IsNull(key)).ToArray();
            decimal p = recorded.Sum(row => LocalQuery.Amount(row, label));
            decimal total = recorded.Sum(row => LocalQuery.Amount(row, AttendanceAnalysisData.WorkingPrefix + label));
            decimal days = classes.Select(row => LocalQuery.Amount(row, label)).DefaultIfEmpty().Max();
            bool dated = DateTime.TryParseExact(label, new[] { "MMM yyyy", "MMMM yyyy" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date);
            monthly.Rows.Add(label, days, "—", dated ? (object)DateTime.DaysInMonth(date.Year, date.Month) : DBNull.Value,
                p, Math.Max(0, total - p), Rate(p, total - p));
            if (total > 0) values.Add((dated ? date.ToString("MMM", CultureInfo.CurrentCulture) : label, 100 * p / total));
        }
        monthlyGrid.DataSource = monthly;
        monthlyNote.Text = periodWise ? "Select Direct Monthly to view monthly totals."
            : $"Average attendance   {Rate(present, absent)}\n\nWorking days (maximum across classes)   {working:N0}";
        foreach (var chart in new[] { trend, monthlyChart })
        {
            chart.Series.Clear();
            var series = new Series("Attendance") { ChartType = SeriesChartType.Column, Color = Color.FromArgb(37, 126, 230) };
            chart.Series.Add(series);
            foreach (var point in values) series.Points.AddXY(point.Label, (double)point.Percent);
        }
        distribution.Series.Clear();
        if (present + absent <= 0) return;
        var donut = new Series("Distribution") { ChartType = SeriesChartType.Doughnut };
        distribution.Series.Add(donut);
        donut.Points.Add(new DataPoint(0, (double)present) { Color = Color.FromArgb(77, 188, 76), Label = Rate(present, absent) });
        donut.Points.Add(new DataPoint(0, (double)absent) { Color = Color.FromArgb(235, 74, 76) });
    }
}
