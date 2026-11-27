using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class CollegeFacultyAttendanceAccess : RadForm
{
    public CollegeFacultyAttendanceAccess() => InitializeComponent();

    private async void RefreshPermissions(object? sender, EventArgs e)
    {
        refresh.Enabled = false;
        status.Text = "Loading faculty attendance permissions...";
        try
        {
            var rows = await CollegeFacultyAttendanceAccessData.LoadAsync();
            if (IsDisposed || Disposing)
                return;
            permissionsGrid.DataSource = rows;
            status.Text = rows.Length switch
            {
                0 => "No faculty attendance permissions assigned.",
                1 => "1 faculty attendance permission",
                _ => $"{rows.Length} faculty attendance permissions"
            };
        }
        catch (Exception ex)
        {
            if (!IsDisposed && !Disposing)
                status.Text = "Could not load faculty attendance permissions. " + ex.Message;
        }
        finally
        {
            if (!IsDisposed && !Disposing)
                refresh.Enabled = true;
        }
    }

    private void OpenMarkAttendance(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell)
            shell.OpenPage(typeof(CollegeSubjectAttendance));
    }

    private void OpenRoleMappings(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell)
            shell.OpenPage(typeof(CollegeAttendanceMappings));
    }
}