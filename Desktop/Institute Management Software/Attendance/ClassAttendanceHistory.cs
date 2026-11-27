using Telerik.WinControls.UI;
using static Institute_Management_Software.ClassAttendanceData;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceHistory : RadForm
{
    private readonly HistoryEntry[] entries = [];

    public ClassAttendanceHistory() => InitializeComponent();

    internal ClassAttendanceHistory(HistoryEntry[] entries) : this()
    {
        this.entries = entries;
        FilterChanged(this, EventArgs.Empty);
    }

    private void FilterChanged(object? sender, EventArgs e)
    {
        string query = search.Text.Trim();
        var matches = entries.Where(entry =>
            entry.SearchText.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0 ||
            entry.At.IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0).ToArray();
        results.DataSource = matches;
        summary.Text = matches.Length == 0 ? "No matching changes recorded for this academic year." : $"{matches.Length} changes";
        if (results.Rows.Count > 0) results.CurrentRow = results.Rows[0];
        ShowDetails(matches.FirstOrDefault());
    }

    private void SelectedEntryChanged(object? sender, EventArgs e) =>
        ShowDetails(results.CurrentRow?.DataBoundItem as HistoryEntry);

    private void ShowDetails(HistoryEntry? entry)
    {
        before.Text = entry?.Before ?? "";
        after.Text = entry?.After ?? "";
    }
}
