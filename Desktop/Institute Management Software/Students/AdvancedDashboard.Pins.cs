using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class AdvancedDashboard
{
    private const int PinLimit = 18;

    private void RenderPins()
    {
        var preferences = (MdiParent as MainWindow)?.Preferences;
        var pins = preferences?.AdvancedDashboardPins ?? [];
        var items = DirectoryGroups.SelectMany(group => group.Items).ToArray();
        pinnedLinks.Items.Clear();
        foreach (string key in pins)
        {
            var item = items.FirstOrDefault(candidate => candidate.Destination?.Name == key);
            if (item != null) pinnedLinks.Items.Add(new RadListDataItem(item.Caption) { Tag = item.Destination });
        }
        if (pinnedLinks.Items.Count == 0)
            pinnedLinks.Items.Add(new RadListDataItem("No pinned links") { Enabled = false });
        pinnedLinks.SelectedIndex = -1;
        clearPins.Enabled = pins.Length > 0;
        UpdatePinButtons();
    }

    private void UpdatePinButtons()
    {
        var selectedType = (directory.SelectedNode?.Tag as DirectoryItem)?.Destination;
        var pins = (MdiParent as MainWindow)?.Preferences.AdvancedDashboardPins ?? [];
        togglePin.Enabled = selectedType != null && MdiParent is MainWindow;
        togglePin.Text = selectedType != null && pins.Contains(selectedType.Name) ? "Unpin module" : "Pin module";
        openPin.Enabled = removePin.Enabled = pinnedLinks.SelectedItem?.Tag is Type;
        foreach (var (button, caption) in new[] { (profilePin, "Student Profile"), (coreAttendancePin, "Attendance"),
                     (examsPin, "Exams"), (feePin, "Fee") })
        {
            button.Enabled = MdiParent is MainWindow;
            button.Text = button.Tag is Type destination && pins.Contains(destination.Name) ? "Unpin" : "Pin";
            button.AccessibleName = $"{button.Text} {caption}";
        }
    }

    private void PinSelectionChanged(object? sender, EventArgs e) => UpdatePinButtons();

    private void TogglePinClicked(object? sender, EventArgs e)
    {
        if (MdiParent is not MainWindow workspace ||
            directory.SelectedNode?.Tag is not DirectoryItem { Destination: Type destination }) return;
        TogglePin(workspace, destination);
    }

    private void CorePinClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && sender is RadButton { Tag: Type destination })
            TogglePin(workspace, destination);
    }

    private void TogglePin(MainWindow workspace, Type destination)
    {
        string key = destination.Name;
        string[] pins = workspace.Preferences.AdvancedDashboardPins ?? [];
        string[] next = pins.Contains(key) ? pins.Where(pin => pin != key).ToArray() :
            new[] { key }.Concat(pins).Take(PinLimit).ToArray();
        SavePins(workspace, next);
    }

    private void OpenPinClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && pinnedLinks.SelectedItem?.Tag is Type destination)
            workspace.OpenPage(destination);
    }

    private void RemovePinClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && pinnedLinks.SelectedItem?.Tag is Type destination)
            SavePins(workspace, (workspace.Preferences.AdvancedDashboardPins ?? []).Where(pin => pin != destination.Name).ToArray());
    }

    private void ClearPinsClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace) SavePins(workspace, []);
    }

    private void SavePins(MainWindow workspace, string[] pins)
    {
        var preferences = workspace.Preferences;
        string[] previous = preferences.AdvancedDashboardPins ?? [];
        preferences.AdvancedDashboardPins = pins;
        try { preferences.Save(); }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            preferences.AdvancedDashboardPins = previous;
            feedback.Text = "Could not save pinned links. " + error.Message;
        }
        RenderPins();
    }
}
