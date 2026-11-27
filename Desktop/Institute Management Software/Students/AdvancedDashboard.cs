using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdvancedDashboard : RadForm
{
    private static readonly CultureInfo NumberFormat = CultureInfo.GetCultureInfo("en-IN");

    public AdvancedDashboard()
    {
        InitializeComponent();
        foreach (var (button, destination) in new (RadButton Button, Type Destination)[]
        {
            (addStudent, typeof(AddStudent)),
            (feePayment, typeof(FeePayment)),
            (attendance, typeof(StudentAttendance)),
            (smsBridge, typeof(SmsBridgeConsole)),
            (progressReport, typeof(ProgressReport)),
            (searchStudent, typeof(SearchStudent)),
            (feeReports, typeof(FeeReports)),
            (profile, typeof(StudentDetailedView)),
            (coreAttendance, typeof(StudentAttendance)),
            (exams, typeof(MasteringExams)),
            (fee, typeof(FeePayment)),
            (profilePin, typeof(StudentDetailedView)),
            (coreAttendancePin, typeof(StudentAttendance)),
            (examsPin, typeof(MasteringExams)),
            (feePin, typeof(FeePayment)),
            (reviewStudents, typeof(SearchStudent))
        })
            button.Tag = destination;
    }

    private async void RefreshClicked(object? sender, EventArgs e)
    {
        if (!refresh.Enabled) return;
        refresh.Enabled = false;
        feedback.Text = "";
        try
        {
            var totals = await LocalQuery.RunAsync(async db =>
            {
                string year = "";
                if (await LocalQuery.HasColumnAsync(db, "academicyear", "AcademicYear").ConfigureAwait(false))
                {
                    using var current = LocalQuery.Command(db, "SELECT AcademicYear FROM academicyear LIMIT 1");
                    year = Convert.ToString(await current.ExecuteScalarAsync().ConfigureAwait(false)) ?? "";
                }
                using var studentCount = LocalQuery.Command(db, "SELECT COUNT(*) FROM studfulldetails");
                int studentTotal = Convert.ToInt32(await studentCount.ExecuteScalarAsync().ConfigureAwait(false));

                using var payments = LocalQuery.Command(db, """
                    SELECT COALESCE(SUM(t.Amount_Paid),0)
                    FROM fees_feestransactions t
                    WHERE (@year='' OR t.AcademicYear=@year)
                      AND EXISTS (SELECT 1 FROM studfulldetails s WHERE s.Stud_ID=t.Stud_ID)
                    """, ("year", year));
                decimal paid = Convert.ToDecimal(await payments.ExecuteScalarAsync().ConfigureAwait(false));

                int open = 0;
                if (await LocalQuery.HasColumnAsync(db, "complaints", "Resolved").ConfigureAwait(false))
                {
                    using var unresolved = LocalQuery.Command(db, "SELECT COUNT(*) FROM complaints WHERE COALESCE(Resolved,0)=0");
                    open = Convert.ToInt32(await unresolved.ExecuteScalarAsync().ConfigureAwait(false));
                }

                int unread = 0;
                if (await LocalQuery.HasColumnAsync(db, "School_Notifications", "is_active").ConfigureAwait(false))
                {
                    bool hasReadStatus = await LocalQuery.HasColumnAsync(db, "Notification_Read_Status", "is_read").ConfigureAwait(false);
                    using var pending = LocalQuery.Command(db, hasReadStatus ? """
                        SELECT COUNT(*) FROM (
                            SELECT n.id FROM School_Notifications n
                            LEFT JOIN Notification_Read_Status r ON n.id=r.notification_id
                            WHERE n.is_active=1 GROUP BY n.id
                            HAVING COUNT(r.id)=0 OR SUM(CASE WHEN COALESCE(r.is_read,0)=0 THEN 1 ELSE 0 END)>0
                        ) AS pending
                        """ : "SELECT COUNT(*) FROM School_Notifications WHERE is_active=1");
                    unread = Convert.ToInt32(await pending.ExecuteScalarAsync().ConfigureAwait(false));
                }
                return (studentTotal, paid, open, unread);
            });
            if (IsDisposed) return;
            students.Text = totals.studentTotal.ToString("N0", NumberFormat);
            decimal roundedPaid = Math.Round(totals.paid, 0, MidpointRounding.AwayFromZero);
            realized.Text = $"Rs. {roundedPaid.ToString("N0", NumberFormat)}";
            tickets.Text = totals.open.ToString("N0", NumberFormat);
            notices.Text = totals.unread.ToString("N0", NumberFormat);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (IsDisposed) return;
            students.Text = realized.Text = tickets.Text = notices.Text = "N/A";
            feedback.Text = error.Message;
        }
        finally
        {
            if (!IsDisposed) await RefreshSignalsAsync();
            if (!IsDisposed) refresh.Enabled = true;
        }
    }

    private async Task RefreshSignalsAsync()
    {
        try
        {
            var (quality, actions) = await LocalQuery.RunAsync(StudentDashboardData.ReadAdvancedAlertsAsync);
            if (IsDisposed) return;
            ShowSignals(qualityList, quality, "All clear · No open student data alerts");
            ShowSignals(actionList, actions, "No urgent actions · Core queues look clear right now");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (IsDisposed) return;
            ShowSignals(qualityList, [], "Could not load student data alerts");
            ShowSignals(actionList, [], "Could not load action priorities");
        }
    }

    private static void ShowSignals(RadListControl list, StudentDashboardData.Alert[] alerts, string empty)
    {
        list.Items.Clear();
        foreach (var alert in alerts)
            list.Items.Add(new RadListDataItem($"{alert.Count.ToString("N0", NumberFormat)}  ·  {alert.Label}  ·  {alert.Detail}")
                { Tag = alert.Destination });
        if (alerts.Length == 0) list.Items.Add(new RadListDataItem(empty) { Enabled = false });
        list.SelectedIndex = -1;
    }

    private void ActionSelectionChanged(object? sender, EventArgs e) =>
        openAction.Enabled = actionList.SelectedItem?.Tag is Type;

    private void OpenActionClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && actionList.SelectedItem?.Tag is Type destination)
            workspace.OpenPage(destination);
    }

    private void OpenClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && sender is RadButton { Tag: Type destination })
            workspace.OpenPage(destination);
    }
}
