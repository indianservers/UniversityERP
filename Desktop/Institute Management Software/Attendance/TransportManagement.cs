using System.Data;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class TransportManagement : RadForm
{
    private int? editingStop;
    private string? editingStudent;
    private DataTable classSections = new();
    private bool updatingStudentFilters;

    public TransportManagement() => InitializeComponent();

    private async void RefreshTransport(object? sender, EventArgs e) => await ReloadAsync();

    private Task ReloadAsync(string? completion = null) => RunAsync(async () =>
    {
        string course = Selection(classFilter);
        string section = Selection(sectionFilter);
        var records = await TransportManagementData.LoadAsync(studentSearch.Text.Trim(), course, section);
        if (IsDisposed || Disposing)
            return;
        routesGrid.DataSource = records.Routes;
        stopsGrid.DataSource = records.Stops;
        busesGrid.DataSource = records.Buses;
        assignmentsGrid.DataSource = records.Assignments;
        string selectedRoute = stopRoute.Text;
        string[] routeNames = records.Routes.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Route")).ToArray();
        stopRoute.DataSource = routeNames;
        stopRoute.SelectedIndex = -1;
        if (selectedRoute.Length > 0)
            stopRoute.SelectedIndex = stopRoute.FindStringExact(selectedRoute);
        SetOptions(busRoute, "Route (optional)", Selection(busRoute), routeNames);
        classSections = records.ClassSections;
        updatingStudentFilters = true;
        SetOptions(classFilter, "All Classes", course,
            classSections.Rows.Cast<DataRow>().Select(row => LocalQuery.Text(row, "Course")));
        SetSectionOptions(course, section);
        updatingStudentFilters = false;
        totals.Text = $"{records.Routes.Rows.Count} routes  ·  {records.Stops.Rows.Count} stops  ·  " +
            $"{records.Buses.Rows.Count} buses  ·  {records.AssignedCount} assigned students";
        status.Text = completion ?? (records.Assignments.Rows.Count == 0 ? "No students match the search." : "Transport records loaded.");
    });

    private async void StudentClassChanged(object? sender, EventArgs e)
    {
        if (updatingStudentFilters || !toolbar.Enabled)
            return;
        updatingStudentFilters = true;
        SetSectionOptions(Selection(classFilter), Selection(sectionFilter));
        updatingStudentFilters = false;
        await ReloadAsync();
    }

    private async void StudentSectionChanged(object? sender, EventArgs e)
    {
        if (!updatingStudentFilters && toolbar.Enabled)
            await ReloadAsync();
    }

    private void SetSectionOptions(string course, string selection) =>
        SetOptions(sectionFilter, "All Sections", selection, classSections.Rows.Cast<DataRow>()
            .Where(row => course.Length == 0 || LocalQuery.Text(row, "Course") == course)
            .Select(row => LocalQuery.Text(row, "Section")));

    private static string Selection(RadDropDownList input) => input.SelectedIndex <= 0 ? "" : input.Text;

    private static void SetOptions(RadDropDownList input, string all, string selection, IEnumerable<string> values)
    {
        input.DataSource = new[] { all }.Concat(values.Where(value => value.Length > 0)
            .Distinct().OrderBy(value => value, StringComparer.CurrentCultureIgnoreCase)).ToArray();
        input.SelectedIndex = selection.Length == 0 ? 0 : Math.Max(0, input.FindStringExact(selection));
    }

    private async void AddRoute(object? sender, EventArgs e)
    {
        string route = routeName.Text.Trim();
        if (!await RunAsync(() => TransportManagementData.AddRouteAsync(route)))
            return;
        routeName.Clear();
        await ReloadAsync("Route added.");
    }

    private async void DeleteRoute(object? sender, EventArgs e)
    {
        if (routesGrid.CurrentRow is not GridViewDataRowInfo row)
        {
            status.Text = "Select a route to delete.";
            return;
        }
        string route = Convert.ToString(row.Cells["Route"].Value) ?? "";
        if (MessageBox.Show(this, $"Delete route “{route}”?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes)
            return;
        if (await RunAsync(() => TransportManagementData.DeleteRouteAsync(route)))
            await ReloadAsync("Route deleted.");
    }

    private void EditStop(object? sender, EventArgs e)
    {
        if (stopsGrid.CurrentRow?.DataBoundItem is not DataRowView stop)
        {
            status.Text = "Select a stop to edit.";
            return;
        }
        editingStop = Convert.ToInt32(stop["ID"]);
        stopRoute.SelectedIndex = stopRoute.FindStringExact(Convert.ToString(stop["Route"]) ?? "");
        stopName.Text = Convert.ToString(stop["Stop"]) ?? "";
        stopOrder.Value = Convert.ToInt32(stop["Order"]);
        pickupTime.Text = Convert.ToString(stop["Pickup"]) ?? "";
        dropTime.Text = Convert.ToString(stop["Drop"]) ?? "";
        status.Text = $"Editing {stopName.Text}.";
    }

    private async void SaveStop(object? sender, EventArgs e)
    {
        bool updating = editingStop.HasValue;
        if (!await RunAsync(() => TransportManagementStops.SaveAsync(editingStop, stopRoute.Text,
            stopName.Text.Trim(), (int)stopOrder.Value, pickupTime.Text, dropTime.Text)))
            return;
        ResetStop(sender, e);
        await ReloadAsync(updating ? "Stop updated." : "Stop added.");
    }

    private void ResetStop(object? sender, EventArgs e)
    {
        editingStop = null;
        stopName.Clear();
        stopOrder.Value = 0;
        pickupTime.Clear();
        dropTime.Clear();
        status.Text = "";
    }

    private async void DeleteStop(object? sender, EventArgs e)
    {
        if (stopsGrid.CurrentRow?.DataBoundItem is not DataRowView selected)
        {
            status.Text = "Select a stop to delete.";
            return;
        }
        int id = Convert.ToInt32(selected["ID"]);
        if (MessageBox.Show(this, $"Delete stop “{selected["Stop"]}”?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes)
            return;
        if (!await RunAsync(() => TransportManagementStops.DeleteAsync(id)))
            return;
        if (editingStop == id)
            ResetStop(sender, e);
        await ReloadAsync("Stop deleted.");
    }

    private void EditAssignment(object? sender, EventArgs e)
    {
        if (assignmentsGrid.CurrentRow?.DataBoundItem is not DataRowView selected)
        {
            status.Text = "Select a student to edit.";
            return;
        }
        editingStudent = LocalQuery.Text(selected.Row, "Student ID");
        assignmentStudent.Text = $"{editingStudent} · {selected["Name"]}";
        string[] routeNames = routesGrid.Rows
            .Select(row => Convert.ToString(row.Cells["Route"].Value) ?? "").ToArray();
        SetOptions(pickupRoute, "Pickup route", LocalQuery.Text(selected.Row, "Pickup Route"), routeNames);
        SetOptions(dropRoute, "Drop route", LocalQuery.Text(selected.Row, "Drop Route"), routeNames);
        SetAssignmentStops(pickupRoute, pickupStop, "Pickup stop", LocalQuery.Text(selected.Row, "Pickup Stop"), true);
        SetAssignmentStops(dropRoute, dropStop, "Drop stop", LocalQuery.Text(selected.Row, "Drop Stop"), true);
        saveAssignment.Enabled = true;
    }

    private void PickupRouteChanged(object? sender, EventArgs e) =>
        SetAssignmentStops(pickupRoute, pickupStop, "Pickup stop", Selection(pickupStop));

    private void DropRouteChanged(object? sender, EventArgs e) =>
        SetAssignmentStops(dropRoute, dropStop, "Drop stop", Selection(dropStop));

    private void SetAssignmentStops(RadDropDownList route, RadDropDownList stop, string empty, string selected,
        bool includeSavedStop = false)
    {
        string routeName = Selection(route);
        var names = stopsGrid.Rows.Where(row => string.Equals(Convert.ToString(row.Cells["Route"].Value),
            routeName, StringComparison.Ordinal)).Select(row => Convert.ToString(row.Cells["Stop"].Value) ?? "");
        if (includeSavedStop && routeName.Length > 0)
            names = names.Append(selected);
        SetOptions(stop, empty, selected, names);
        stop.Enabled = routeName.Length > 0;
    }

    private async void SaveAssignment(object? sender, EventArgs e)
    {
        if (editingStudent is not { } student)
            return;
        var pickup = new TransportManagementAssignments.Journey(Selection(pickupRoute), Selection(pickupStop));
        var drop = new TransportManagementAssignments.Journey(Selection(dropRoute), Selection(dropStop));
        if (await RunAsync(() => TransportManagementAssignments.SaveAsync(student, pickup, drop)))
        {
            ResetAssignment();
            await ReloadAsync("Student transport saved.");
        }
    }

    private async void ClearAssignment(object? sender, EventArgs e)
    {
        if (assignmentsGrid.CurrentRow?.DataBoundItem is not DataRowView selected)
        {
            status.Text = "Select a student to clear.";
            return;
        }
        string student = LocalQuery.Text(selected.Row, "Student ID");
        if (MessageBox.Show(this, $"Clear the transport assignment for {student}?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes)
            return;
        if (await RunAsync(() => TransportManagementAssignments.ClearAsync(student)))
        {
            if (editingStudent == student)
                ResetAssignment();
            await ReloadAsync("Student transport cleared.");
        }
    }

    private void ResetAssignment()
    {
        editingStudent = null;
        assignmentStudent.Text = "Select a student, then choose Edit assignment";
        foreach (var input in new[] { pickupRoute, pickupStop, dropRoute, dropStop })
            input.SelectedIndex = input.Items.Count > 0 ? 0 : -1;
        saveAssignment.Enabled = false;
    }

    private void EditBus(object? sender, EventArgs e)
    {
        if (busesGrid.CurrentRow?.DataBoundItem is not DataRowView selected)
        {
            status.Text = "Select a bus to edit.";
            return;
        }
        busId.Text = LocalQuery.Text(selected.Row, "Bus ID");
        busPlate.Text = LocalQuery.Text(selected.Row, "Vehicle No");
        busRoute.SelectedIndex = Math.Max(0, busRoute.FindStringExact(LocalQuery.Text(selected.Row, "Route")));
        busCapacity.Text = LocalQuery.Text(selected.Row, "Capacity");
        busModel.Text = LocalQuery.Text(selected.Row, "Model");
        busYear.Text = LocalQuery.Text(selected.Row, "Model_Year");
        busMake.Text = LocalQuery.Text(selected.Row, "Make");
        busColor.Text = LocalQuery.Text(selected.Row, "Color");
        busType.Text = LocalQuery.Text(selected.Row, "Type");
        busDriver.Text = LocalQuery.Text(selected.Row, "Driver");
        busMobile.Text = LocalQuery.Text(selected.Row, "Mobile");
        busNotes.Text = LocalQuery.Text(selected.Row, "Notes");
        status.Text = $"Editing bus {busId.Text}.";
    }

    private async void SaveBus(object? sender, EventArgs e)
    {
        var bus = new TransportManagementBuses.Bus(busId.Text.Trim(), busPlate.Text.Trim(), Selection(busRoute),
            busCapacity.Text.Trim(), busModel.Text.Trim(), busYear.Text.Trim(), busMake.Text.Trim(), busColor.Text.Trim(),
            busType.Text.Trim(), busDriver.Text.Trim(), busMobile.Text.Trim(), busNotes.Text.Trim());
        if (await RunAsync(() => TransportManagementBuses.SaveAsync(bus)))
        {
            ResetBus(sender, e);
            await ReloadAsync("Bus saved.");
        }
    }

    private void ResetBus(object? sender, EventArgs e)
    {
        foreach (var input in new[] { busId, busPlate, busCapacity, busModel, busYear, busMake,
            busColor, busType, busDriver, busMobile, busNotes })
            input.Clear();
        busRoute.SelectedIndex = busRoute.Items.Count == 0 ? -1 : 0;
        status.Text = "";
    }

    private async void DeleteBus(object? sender, EventArgs e)
    {
        if (busesGrid.CurrentRow?.DataBoundItem is not DataRowView row)
        {
            status.Text = "Select a bus to delete.";
            return;
        }
        string id = LocalQuery.Text(row.Row, "Bus ID");
        if (MessageBox.Show(this, $"Delete bus “{id}”?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes)
            return;
        if (await RunAsync(() => TransportManagementBuses.DeleteAsync(id)))
        {
            if (busId.Text == id)
                ResetBus(sender, e);
            await ReloadAsync("Bus deleted.");
        }
    }

    private async Task<bool> RunAsync(Func<Task> operation)
    {
        if (!toolbar.Enabled)
            return false;
        toolbar.Enabled = false;
        tabs.Enabled = false;
        status.Text = "Working with local transport records...";
        try
        {
            await operation();
            return !IsDisposed && !Disposing;
        }
        catch (Exception ex)
        {
            if (!IsDisposed && !Disposing)
                status.Text = ex.Message;
            return false;
        }
        finally
        {
            if (!IsDisposed && !Disposing)
            {
                tabs.Enabled = true;
                toolbar.Enabled = true;
            }
        }
    }
}
