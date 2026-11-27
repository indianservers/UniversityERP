using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class CollegeAttendanceMappings : RadForm
{
    public CollegeAttendanceMappings() => InitializeComponent();

    private async void RefreshMappings(object? sender, EventArgs e)
    {
        refresh.Enabled = false;
        status.Text = "Loading attendance mappings...";
        try
        {
            var rows = await CollegeAttendanceMappingsData.LoadAsync();
            if (IsDisposed || Disposing)
                return;
            mappingsGrid.DataSource = rows;
            status.Text = rows.Length switch
            {
                0 => "No attendance mappings assigned.",
                1 => "1 attendance mapping",
                _ => $"{rows.Length} attendance mappings"
            };
        }
        catch (Exception ex)
        {
            if (!IsDisposed && !Disposing)
                status.Text = "Could not load attendance mappings. " + ex.Message;
        }
        finally
        {
            if (!IsDisposed && !Disposing)
                refresh.Enabled = true;
        }
    }

    private void OpenMarkingPermissions(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow shell)
            shell.OpenPage(typeof(CollegeFacultyAttendanceAccess));
    }
}
