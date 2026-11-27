using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyAttendance : RadForm
{
    private FacultyAttendanceData.Row[] rows = [];
    private DateTime? loadedDate;
    private bool loading;

    public FacultyAttendance() => InitializeComponent();

    private async void AttendanceShown(object? sender, EventArgs e)
    {
        date.NullableValue = FacultyAttendanceData.Today;
        await ReloadAsync();
    }

    private async void LoadClick(object? sender, EventArgs e) => await ReloadAsync();

    private async void ResetClick(object? sender, EventArgs e)
    {
        search.Clear();
        date.NullableValue = FacultyAttendanceData.Today;
        await ReloadAsync();
    }

    private void FiltersChanged(object? sender, EventArgs e) => Display();

    private void DateChanged(object? sender, EventArgs e)
    {
        if (date.NullableValue?.Date == loadedDate) return;
        rows = [];
        loadedDate = null;
        Display();
        status.Text = "Load the selected attendance date.";
    }

    private async Task ReloadAsync()
    {
        if (loading || date.NullableValue is not DateTime picked) return;
        loading = true;
        controls.Enabled = false;
        status.Text = "Loading daily attendance…";
        try
        {
            var data = await FacultyAttendanceData.DailyAsync(picked.Date);
            if (IsDisposed) return;
            rows = data;
            loadedDate = picked.Date;
            Display();
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed)
            {
                rows = [];
                loadedDate = null;
                Display();
                status.Text = error.Message;
            }
        }
        finally
        {
            loading = false;
            if (!IsDisposed) controls.Enabled = true;
        }
    }

    private void Display()
    {
        string query = search.Text.Trim();
        var visible = rows.Where(row => string.Join(" ", row.Id, row.Name, row.Department, row.Designation)
            .IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0).ToArray();
        register.BeginUpdate();
        try
        {
            register.Rows.Clear();
            foreach (var row in visible)
                register.Rows.Add(row.Id, row.Name, row.Department, row.Designation, row.FaceFirst, row.FaceLast,
                    row.FaceScans, row.FaceDevices, row.Status, row.Source, row.ApprovedLeave, row.PendingCorrections,
                    row.LeaveConflict ? "Leave conflict" : row.Eligible ? "" : "Outside roster", row.Remarks);
        }
        finally { register.EndUpdate(); }
        var eligible = visible.Where(row => row.Eligible).ToArray();
        int scanned = eligible.Count(row => row.FaceScans > 0);
        int review = eligible.Count(row => row.LeaveConflict || row.PendingCorrections > 0 ||
            row.FaceScans > 0 && row.Status is "Absent" or "On Leave");
        int present = eligible.Count(row => row.Status is "Present" or "On Duty" or "Work From Home");
        int count = eligible.Length;
        metrics.Text = $"Faculty  {count:N0}    Present  {present:N0}    Absent  {eligible.Count(row => row.Status == "Absent"):N0}    " +
            $"Unmarked  {eligible.Count(row => row.Status == "Unmarked"):N0}    Face scans  {scanned:N0}    Review  {review:N0}";
        export.Enabled = loadedDate.HasValue && visible.Length > 0;
        if (loadedDate.HasValue)
            status.Text = visible.Length == 0 ? "No faculty rows match the current date and search." :
                $"{visible.Length:N0} faculty row(s) for {loadedDate:dd MMM yyyy}.";
    }

    private void ExportClick(object? sender, EventArgs e)
    {
        if (loadedDate is not DateTime day || register.Rows.Count == 0) return;
        try { FeeUi.ExportGrid(this, register, $"faculty-daily-attendance-{day:yyyy-MM-dd}"); }
        catch (Exception error) when (FeeUi.IsExpectedError(error)) { status.Text = error.Message; }
    }
}
