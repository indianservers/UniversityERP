using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentOperationsDashboard
{
    private MainWindow? shortcutOwner;
    private const int ShortcutLimit = 4;

    private void InitializeShortcuts()
    {
        if (MdiParent is not MainWindow workspace) return;
        shortcutOwner = workspace;
        workspace.RecentChanged += ShortcutsChanged;
        ShortcutsChanged(workspace, EventArgs.Empty);
    }

    private void ShortcutsDisposed(object? sender, EventArgs e)
    {
        if (shortcutOwner != null) shortcutOwner.RecentChanged -= ShortcutsChanged;
    }

    private void ShortcutsChanged(object? sender, EventArgs e)
    {
        if (shortcutOwner is not MainWindow workspace || IsDisposed) return;
        var pages = workspace.Destinations.GroupBy(page => page.FormType.Name)
            .ToDictionary(group => group.Key, group => group.First().Label);
        FillShortcuts(pinnedPages, (workspace.Preferences.StudentOperationsPins ?? [])
            .Where(pages.ContainsKey).Select(key => new DashboardLink { Kind = "screen", Value = key, Caption = pages[key] }),
            "No pinned pages.");
        FillShortcuts(recentPages, (workspace.Preferences.Recent ?? [])
            .Where(link => link.Kind != "screen" || link.Value != nameof(StudentOperationsDashboard)),
            "Open a page to add a recent shortcut.");
    }

    private static void FillShortcuts(RadListControl list, IEnumerable<DashboardLink> shortcuts, string empty)
    {
        list.Items.Clear();
        foreach (var link in shortcuts.Take(ShortcutLimit))
            list.Items.Add(new RadListDataItem(link.Caption) { Tag = link });
        if (list.Items.Count == 0) list.Items.Add(new RadListDataItem(empty) { Enabled = false });
        list.SelectedIndex = -1;
    }

    private void ShortcutSelectionChanged(object? sender, EventArgs e)
    {
        openPinned.Enabled = pinnedPages.SelectedItem?.Tag is DashboardLink;
        openRecent.Enabled = recentPages.SelectedItem?.Tag is DashboardLink;
    }

    private void OpenPinnedClicked(object? sender, EventArgs e) => OpenShortcut(pinnedPages);
    private void OpenRecentClicked(object? sender, EventArgs e) => OpenShortcut(recentPages);

    private void OpenShortcut(RadListControl list)
    {
        if (list.SelectedItem?.Tag is DashboardLink link) shortcutOwner?.OpenLink(link);
    }

    private void ViewModulesClicked(object? sender, EventArgs e) => shortcutOwner?.FindScreen();

    private void EditPinnedClicked(object? sender, EventArgs e)
    {
        if (shortcutOwner is not MainWindow workspace) return;
        using var editor = new QuickActionEditor(workspace.Destinations.Where(page => page.FormType != typeof(StudentOperationsDashboard)),
            workspace.Preferences.StudentOperationsPins ?? [], ShortcutLimit);
        if (editor.ShowDialog(this) != DialogResult.OK) return;
        var preferences = workspace.Preferences;
        string[] previous = preferences.StudentOperationsPins ?? [];
        preferences.StudentOperationsPins = editor.Pins;
        try
        {
            preferences.Save();
            shortcutNote.Text = "";
            ShortcutsChanged(workspace, EventArgs.Empty);
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            preferences.StudentOperationsPins = previous;
            shortcutNote.Text = "Could not save pinned pages.";
        }
    }
}
