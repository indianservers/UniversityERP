using Telerik.WinControls.UI;
using Telerik.WinControls;

namespace Institute_Management_Software;

internal sealed class QuickActionEditor : RadForm
{
    private readonly RadDropDownList pages = new() { Dock = DockStyle.Top, DropDownStyle = RadDropDownStyle.DropDownList };
    private readonly RadListControl pinned = new() { Dock = DockStyle.Fill };
    private readonly RadLabel hint = new() { Dock = DockStyle.Bottom, Text = "Pin up to eight screens." };
    private readonly int limit;
    private string LimitHint => $"Pin up to {limit} screens.";

    public string[] Pins => pinned.Items.Cast<RadListDataItem>().Select(item => (string)item.Tag).ToArray();

    public QuickActionEditor(IEnumerable<(string Label, Type FormType)> destinations, string[] pins, int limit = 8)
    {
        this.limit = limit;
        hint.Text = LimitHint;
        Text = "Customize Quick Actions";
        ClientSize = new Size(470, 340);
        StartPosition = FormStartPosition.CenterParent;
        foreach (var page in destinations.Where(item => item.FormType != typeof(DashboardForm)).OrderBy(item => item.Label))
            pages.Items.Add(new RadListDataItem(page.Label) { Tag = page.FormType.Name });
        foreach (string name in pins.Distinct().Take(limit))
        {
            var match = pages.Items.Cast<RadListDataItem>().FirstOrDefault(item => item.Tag as string == name);
            if (match != null) pinned.Items.Add(Copy(match));
        }

        var actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 44, WrapContents = false, AutoScroll = true };
        actions.Controls.AddRange([
            Button("Pin", AddPin), Button("Remove", RemovePin), Button("Move up", () => MovePin(-1)),
            Button("Move down", () => MovePin(1)), Button("Save", () => DialogResult = DialogResult.OK)
        ]);
        Controls.Add(pinned);
        Controls.Add(hint);
        Controls.Add(actions);
        Controls.Add(pages);
    }

    private static RadButton Button(string title, Action action)
    {
        var button = new RadButton { Text = title, AutoSize = true };
        button.Click += (_, _) => action();
        return button;
    }

    private static RadListDataItem Copy(RadListDataItem item) => new(item.Text) { Tag = item.Tag };

    private void AddPin()
    {
        var selected = pages.SelectedItem;
        if (selected == null) return;
        if (pinned.Items.Count >= limit) { hint.Text = "Remove a pin before adding another."; return; }
        if (Pins.Contains((string)selected.Tag)) { hint.Text = "This screen is already pinned."; return; }
        pinned.Items.Add(Copy(selected));
        pinned.SelectedIndex = pinned.Items.Count - 1;
        hint.Text = LimitHint;
    }

    private void RemovePin()
    {
        int index = pinned.SelectedIndex;
        if (index >= 0) pinned.Items.RemoveAt(index);
        hint.Text = LimitHint;
    }

    private void MovePin(int direction)
    {
        int index = pinned.SelectedIndex;
        int destination = index + direction;
        if (index < 0 || destination < 0 || destination >= pinned.Items.Count) return;
        var item = pinned.Items[index];
        pinned.Items.RemoveAt(index);
        pinned.Items.Insert(destination, item);
        pinned.SelectedIndex = destination;
    }
}
