extern alias TelerikCharts;

using System.Data;
using System.Globalization;
using Telerik.WinControls.UI;
using BarSeries = TelerikCharts::Telerik.WinControls.UI.BarSeries;
using CategoricalDataPoint = TelerikCharts::Telerik.Charting.CategoricalDataPoint;

namespace Institute_Management_Software;

public sealed partial class StudentOperationsDashboard : RadForm
{
    private int attendanceVersion;
    private static readonly CultureInfo NumberFormat = CultureInfo.GetCultureInfo("en-IN");

    public StudentOperationsDashboard() => InitializeComponent();

    private async void OperationsShown(object? sender, EventArgs e)
    {
        InitializeShortcuts();
        Task fees = RefreshFeesAsync();
        Task daily = RefreshDailyAsync();
        if (attendanceDate.Value.Date != DateTime.Today) attendanceDate.Value = DateTime.Today;
        else await RefreshAttendanceAsync();
        await Task.WhenAll(fees, daily);
    }

    private async void AttendanceDateChanged(object? sender, EventArgs e) => await RefreshAttendanceAsync();

    private async Task RefreshAttendanceAsync()
    {
        int request = ++attendanceVersion;
        DateTime date = attendanceDate.Value.Date;
        string dateText = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        attendanceChart.Series.Clear();
        attendanceNote.Text = "Loading attendance…";
        try
        {
            var snapshot = await LocalQuery.RunAsync(async db =>
            {
                using var count = LocalQuery.Command(db, "SELECT COUNT(*) FROM studfulldetails");
                int total = Convert.ToInt32(await count.ExecuteScalarAsync().ConfigureAwait(false));
                bool hasInactive = await LocalQuery.HasColumnAsync(db, "studfulldetails", "Deactive").ConfigureAwait(false);
                if (hasInactive)
                {
                    using var activeCount = LocalQuery.Command(db, "SELECT COUNT(*) FROM studfulldetails WHERE COALESCE(Deactive,0)=0");
                    if (Convert.ToInt32(await activeCount.ExecuteScalarAsync().ConfigureAwait(false)) >= 5000)
                        return (Total: total, LimitReached: true, Rows: new DataTable());
                }
                else if (total >= 5000) return (Total: total, LimitReached: true, Rows: new DataTable());

                string year = "";
                if (await LocalQuery.HasColumnAsync(db, "academicyear", "AcademicYear").ConfigureAwait(false))
                {
                    using var current = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
                    year = Convert.ToString(await current.ExecuteScalarAsync().ConfigureAwait(false))?.Trim() ?? "";
                }
                if (!await LocalQuery.HasColumnAsync(db, "stud_attendance_course", "Hours").ConfigureAwait(false) ||
                    !await LocalQuery.HasColumnAsync(db, "stud_attendance_abscents", "On_Date").ConfigureAwait(false))
                    return (Total: total, LimitReached: false, Rows: new DataTable());
                var records = await DashboardData.ReadAttendanceRecordsAsync(db, year, dateText).ConfigureAwait(false);
                return (Total: total, LimitReached: false, Rows: records);
            });
            using var rows = snapshot.Rows;
            if (IsDisposed || request != attendanceVersion) return;
            students.Text = snapshot.Total.ToString("N0", NumberFormat);
            if (snapshot.LimitReached)
            {
                attendanceNote.Text = "Register exceeds the dashboard limit. Open Attendance Analysis for full results.";
                if (date == DateTime.Today) todayAttendance.Text = "—";
                return;
            }
            var groups = rows.Rows.Cast<DataRow>()
                .GroupBy(row => LocalQuery.Text(row, "Course"))
                .Select(group => (Course: group.Key.Length == 0 ? "Unassigned" : group.Key,
                    Working: group.Count(), Present: group.Count(row => LocalQuery.Amount(row, "Absent periods") == 0)))
                .ToArray();
            if (date == DateTime.Today)
                todayAttendance.Text = groups.Length == 0 ? "—" : $"{Percent(groups.Sum(group => group.Present), groups.Sum(group => group.Working))}%";

            attendanceNote.Text = groups.Length == 0 ? "No recorded working-day attendance for this date." :
                "Fully present students / working-day students. Partial attendance is excluded from present.";
            if (groups.Length == 0) return;
            var series = new BarSeries { LegendTitle = "Fully present (%)" };
            foreach (var group in groups)
                series.DataPoints.Add(new CategoricalDataPoint(Percent(group.Present, group.Working), group.Course));
            attendanceChart.Series.Add(series);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed && request == attendanceVersion) attendanceNote.Text = "Attendance unavailable. " + error.Message;
        }
    }

    private static int Percent(int present, int working) => (int)Math.Round(100.0 * present / working, MidpointRounding.AwayFromZero);

    private async Task RefreshFeesAsync()
    {
        feeNote.Text = "Loading fee totals…";
        try
        {
            var (paid, dues, collectedToday) = await StudentDashboardData.ReadOperationsFeesAsync();
            if (IsDisposed) return;
            static string Money(decimal value) => "₹" + Math.Round(value, 0, MidpointRounding.AwayFromZero).ToString("N0", NumberFormat);
            todayFees.Text = Money(collectedToday);
            pendingDues.Text = Money(dues);
            annualFees.Text = $"Collected · academic year  {Money(paid)}";
            decimal total = paid + dues;
            decimal rate = total <= 0 ? 0 : Math.Max(0, Math.Min(100, 100 * (paid / total)));
            collectionProgress.Value1 = (int)Math.Round(rate, 0, MidpointRounding.AwayFromZero);
            collectionProgress.Text = total > 0 ? $"{collectionProgress.Value1}%" : "—";
            feeNote.Text = "";
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) feeNote.Text = "Fee totals unavailable. " + error.Message;
        }
    }

    private void OpenAttendanceClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace) workspace.OpenPage(typeof(AttendanceAnalysis));
    }

    private async Task RefreshDailyAsync()
    {
        try
        {
            var (active, present, titles) = await StudentDashboardData.ReadOperationsDailyAsync(DateTime.Today);
            if (IsDisposed) return;
            facultyToday.Text = present.HasValue && active.HasValue
                ? $"{present.Value.ToString("N0", NumberFormat)} of {active.Value.ToString("N0", NumberFormat)}"
                : "—";
            events.Items.Clear();
            foreach (string title in titles) events.Items.Add(new RadListDataItem(title));
            if (titles.Length == 0) events.Items.Add(new RadListDataItem("No events scheduled today.") { Enabled = false });
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) events.Items.Add(new RadListDataItem("Events unavailable.") { Enabled = false });
        }
    }

    private void OpenEventsClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && (sender != events || events.SelectedItem is { Enabled: true }))
            workspace.OpenPage(typeof(SchoolEventPlanner));
    }
}
