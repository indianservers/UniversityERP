#nullable enable

using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public partial class Administration
{
    private abstract class HostelEditDialog : RadForm
    {
        private readonly RadButton save;
        private readonly RadButton cancel;
        private readonly RadLabel error;
        private readonly TableLayoutPanel layout;
        private bool busy;

        protected HostelEditDialog(string title, string saveCaption, int height)
        {
            Text = title;
            StartPosition = FormStartPosition.CenterParent;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = ShowInTaskbar = false;
            ClientSize = new Size(500, height);
            layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(15), ColumnCount = 1 };
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            Controls.Add(layout);
            error = new RadLabel { Dock = DockStyle.Fill, AutoSize = false, Height = 52, ForeColor = Color.Firebrick };
            save = new RadButton { Text = saveCaption, AutoSize = true };
            cancel = new RadButton { Text = "Cancel", DialogResult = DialogResult.Cancel, AutoSize = true };
            AcceptButton = save;
            CancelButton = cancel;
            FormClosing += (_, e) => { if (busy) e.Cancel = true; };
        }

        protected void AddField(string caption, Control input)
        {
            AddRow(new RadLabel { Text = caption });
            input.Dock = DockStyle.Top;
            input.AccessibleName = caption;
            AddRow(input);
        }

        protected void AddRow(Control control)
        {
            int row = layout.RowCount++;
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.Controls.Add(control, 0, row);
        }

        protected void Finish()
        {
            AddRow(error);
            var buttons = new FlowLayoutPanel
            {
                AutoSize = true, Dock = DockStyle.Fill, FlowDirection = FlowDirection.RightToLeft
            };
            buttons.Controls.AddRange(new Control[] { save, cancel });
            AddRow(buttons);
        }

        internal void ConfigureSave(Func<Task> persist)
        {
            save.Click += async (_, _) =>
            {
                bool saved = await RunAsync(persist);
                if (saved && !IsDisposed) DialogResult = DialogResult.OK;
            };
        }

        internal async Task<bool> RunAsync(Func<Task> action)
        {
            if (busy) return false;
            busy = true;
            layout.Enabled = false;
            error.Text = "";
            try
            {
                await action();
                return true;
            }
            catch (Exception exception) when (LocalQuery.IsConnectionError(exception))
            {
                if (!IsDisposed) error.Text = exception.Message;
                return false;
            }
            finally
            {
                busy = false;
                if (!IsDisposed) layout.Enabled = true;
            }
        }
    }

    private sealed class HostelRoomDialog : HostelEditDialog
    {
        private readonly RadDropDownList hostel;
        private readonly RadDropDownList block;
        private readonly RadTextBox number;
        private readonly RadTextBox beds;
        private readonly RadTextBox blocked;

        internal HostelRoomDialog(HostelRoomData.Room[] rooms, HostelRoomData.Room? existing)
            : base(existing is { Id: > 0 } ? "Edit room" : "Add room", "Save room", 355)
        {
            hostel = CreateSuggestions(120, rooms.Select(room => room.Key.Hostel), existing?.Key.Hostel);
            block = CreateSuggestions(120, rooms.Select(room => room.Key.Block), existing?.Key.Block);
            number = new RadTextBox { MaxLength = 50, Text = existing?.Key.Number ?? "" };
            beds = new RadTextBox { Text = string.Join(", ", existing?.Beds ?? []), NullText = "1, 2, 3" };
            blocked = new RadTextBox { Text = string.Join(", ", existing?.Blocked ?? []) };
            AddField("Hostel name *", hostel);
            AddField("Block", block);
            AddField("Room number *", number);
            AddField("Bed labels (comma separated) *", beds);
            AddField("Blocked bed labels", blocked);
            Finish();
        }

        internal HostelRoomData.RoomKey Key => new(hostel.Text.Trim(), block.Text.Trim(), number.Text.Trim());
        internal string[] Beds => SplitLabels(beds.Text);
        internal string[] Blocked => SplitLabels(blocked.Text);

        private static string[] SplitLabels(string text) =>
            text.Split(',').Select(value => value.Trim()).Where(value => value.Length > 0).ToArray();

        private static RadDropDownList CreateSuggestions(int maxLength, IEnumerable<string> choices, string? initial)
        {
            var picker = new RadDropDownList { DropDownStyle = RadDropDownStyle.DropDown, AutoCompleteMode = AutoCompleteMode.SuggestAppend };
            picker.MaxLength = maxLength;
            foreach (string choice in choices.Where(value => value.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase))
                picker.Items.Add(choice);
            picker.Text = initial ?? "";
            return picker;
        }
    }

    private sealed class HostelBedDialog : HostelEditDialog
    {
        private readonly RadDropDownList room;
        private readonly RadTextBox label;
        private readonly RadCheckBox blocked;
        internal event EventHandler? AddRoomRequested;

        internal HostelBedDialog(HostelRoomData.Room[] rooms) : base("Add bed", "Save bed", 280)
        {
            room = new RadDropDownList { DropDownStyle = RadDropDownStyle.DropDownList, NullText = "Select a room" };
            var addRoom = new RadButton { Text = "+ Add new room", AutoSize = true };
            addRoom.Click += (_, e) => AddRoomRequested?.Invoke(this, e);
            label = new RadTextBox { MaxLength = 50 };
            blocked = new RadCheckBox { Text = "Block this bed for maintenance", AutoSize = true };
            AddField("Room *", room);
            AddRow(addRoom);
            AddField("Bed label *", label);
            AddRow(blocked);
            Finish();
            PopulateRooms(rooms);
        }

        internal int? RoomId => room.SelectedItem?.Value as int?;
        internal string BedLabel => label.Text.Trim();
        internal bool Blocked => blocked.IsChecked;

        internal void PopulateRooms(HostelRoomData.Room[] rooms, HostelRoomData.RoomKey? selected = null)
        {
            room.Items.Clear();
            room.SelectedIndex = -1;
            foreach (var record in rooms.Where(item => item.Id != 0))
            {
                var choice = new RadListDataItem(record.Key.Name) { Value = record.Id };
                room.Items.Add(choice);
                if (selected != null && record.Key.Equals(selected))
                    room.SelectedItem = choice;
            }
        }
    }
}
