using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class Administration
{
    private HostelRoomData.Room[] hostelRoomRecords = [];

    private sealed record HostelRoomRow(HostelRoomData.Room Record)
    {
        public string Location => string.Join(" / ", new[] { Record.Key.Hostel, Record.Key.Block }.Where(name => name.Length > 0));
        public string Number => Record.Key.Number;
        public string Capacity => Record.Id == 0 ? "Setup required" : Record.Beds.Length.ToString();
        public int Occupants => Record.Occupants.Count;
    }

    private sealed record HostelBedRow(HostelRoomData.Room Record, string Label)
    {
        public string Room => Record.Key.Name;
        public bool Occupied => Record.Occupants.Any(person => string.Equals(person.Bed, Label, StringComparison.OrdinalIgnoreCase));
        public bool Blocked => Record.Blocked.Contains(Label, StringComparer.OrdinalIgnoreCase);
        public string State => Occupied ? "Occupied" : Blocked ? "Blocked" : "Available";
    }

    private async void HostelPageChanged(object? sender, EventArgs e)
    {
        if (!DesignMode && pages.SelectedPage == hostelPane)
            await RunAsync(RefreshHostelAsync);
    }

    private async void RefreshHostelClick(object? sender, EventArgs e) => await RunAsync(RefreshHostelAsync);

    private void HostelModuleClick(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow window)
            window.OpenPage(typeof(HostelManagement));
    }

    private void HostelFilterChanged(object? sender, EventArgs e) => DisplayHostelRecords();

    private async Task RefreshHostelAsync()
    {
        var rooms = await HostelRoomData.LoadAsync();
        if (IsDisposed) return;

        hostelRoomRecords = rooms;
        var configured = rooms.Where(room => room.Id != 0).ToArray();
        int beds = configured.Sum(room => room.Beds.Length);
        int unblocked = configured.Sum(room => room.Beds.Count(label => !room.Blocked.Contains(label, StringComparer.OrdinalIgnoreCase)));
        int steps = (configured.Length > 0 ? 1 : 0) + (beds > 0 ? 1 : 0);
        hostelSetupSummary.Text = $"Hostel setup guide  ·  {steps} of 2 required steps complete";
        hostelSetupCounts.Text = $"Configured rooms: {configured.Length}    ·    Beds: {beds}    ·    Unblocked beds: {unblocked}";
        DisplayHostelRecords();
    }

    private void DisplayHostelRecords()
    {
        if (hostelRooms == null || hostelBeds == null) return;

        string query = hostelSearch.Text.Trim();
        bool Matches(string text) => text.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
        var rooms = hostelRoomRecords.Where(room => Matches(room.Key.Name)).Select(room => new HostelRoomRow(room)).ToArray();
        var beds = hostelRoomRecords.SelectMany(room => room.Beds.Select(label => new HostelBedRow(room, label)))
            .Where(bed => Matches($"{bed.Room} {bed.Label}")).ToArray();
        hostelRooms.DataSource = rooms.Take(50).ToArray();
        hostelBeds.DataSource = beds.Take(50).ToArray();
        hostelMatchCount.Text = $"Showing {Math.Min(50, rooms.Length)} of {rooms.Length} rooms and {Math.Min(50, beds.Length)} of {beds.Length} beds";
    }

    private void FormatHostelCommand(object? sender, CellFormattingEventArgs e)
    {
        if (e.CellElement is not GridCommandCellElement command) return;

        if (e.CellElement.RowInfo.DataBoundItem is HostelBedRow bed)
        {
            command.CommandButton.Enabled = !bed.Occupied;
            command.CommandButton.Text = e.CellElement.ColumnInfo.Name == "ToggleBlock"
                ? (bed.Blocked ? "Unblock" : "Block")
                : "Delete bed";
            command.CommandButton.ToolTipText = bed.Occupied ? "Transfer the occupant before changes." : "";
        }
        else if (e.CellElement.RowInfo.DataBoundItem is HostelRoomRow room)
        {
            bool configure = e.CellElement.ColumnInfo.Name == "Configure";
            command.CommandButton.Enabled = configure || room.Record.Id != 0;
            command.CommandButton.Text = configure ? "Configure" : "Delete";
        }
    }

    private async void AddHostelRoomClick(object? sender, EventArgs e)
    {
        if (ShowHostelRoomDialog(this) != null)
            await RunAsync(RefreshHostelAsync);
    }

    private async void AddHostelBedClick(object? sender, EventArgs e)
    {
        using var dialog = new HostelBedDialog(hostelRoomRecords);
        bool addedRoom = false;
        dialog.ConfigureSave(async () =>
        {
            if (dialog.RoomId is not int roomId)
                throw new InvalidOperationException("Select an existing room.");
            await HostelRoomData.ChangeBedAsync(roomId, HostelRoomData.BedAction.Add, dialog.BedLabel, dialog.Blocked);
        });
        dialog.AddRoomRequested += async (_, _) =>
        {
            var key = ShowHostelRoomDialog(dialog);
            if (key == null) return;
            addedRoom = true;
            await dialog.RunAsync(async () =>
            {
                var rooms = await HostelRoomData.LoadAsync();
                if (!dialog.IsDisposed) dialog.PopulateRooms(rooms, key);
            });
        };
        var result = dialog.ShowDialog(this);
        if (result == DialogResult.OK || addedRoom)
            await RunAsync(RefreshHostelAsync);
    }

    private HostelRoomData.RoomKey? ShowHostelRoomDialog(IWin32Window owner, HostelRoomData.Room? existing = null)
    {
        using var dialog = new HostelRoomDialog(hostelRoomRecords, existing);
        dialog.ConfigureSave(() => HostelRoomData.SaveRoomAsync(dialog.Key, dialog.Beds, dialog.Blocked));
        return dialog.ShowDialog(owner) == DialogResult.OK ? dialog.Key : null;
    }

    private async void HostelRoomCommand(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not HostelRoomRow row) return;
        if (e.Column.Name == "Configure")
        {
            if (ShowHostelRoomDialog(this, row.Record) != null)
                await RunAsync(RefreshHostelAsync);
        }
        else if (e.Column.Name == "Delete" && row.Record.Id != 0 && ConfirmHostelDelete("room"))
        {
            await RunAsync(async () =>
            {
                await HostelRoomData.DeleteRoomAsync(row.Record.Id);
                await RefreshHostelAsync();
            });
        }
    }

    private async void HostelBedCommand(object? sender, GridViewCellEventArgs e)
    {
        if (e.Row?.DataBoundItem is not HostelBedRow bed || bed.Occupied) return;
        HostelRoomData.BedAction action;
        if (e.Column.Name == "ToggleBlock")
            action = bed.Blocked ? HostelRoomData.BedAction.Unblock : HostelRoomData.BedAction.Block;
        else if (e.Column.Name == "Delete" && ConfirmHostelDelete("bed"))
            action = HostelRoomData.BedAction.Delete;
        else
            return;

        await RunAsync(async () =>
        {
            await HostelRoomData.ChangeBedAsync(bed.Record.Id, action, bed.Label);
            await RefreshHostelAsync();
        });
    }

    private bool ConfirmHostelDelete(string record) => MessageBox.Show(this,
        $"Delete this {record}? Occupied or referenced records cannot be deleted.",
        Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
}
