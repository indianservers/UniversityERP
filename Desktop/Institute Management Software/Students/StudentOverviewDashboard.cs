using System.Globalization;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentOverviewDashboard : RadForm
{
    private static readonly CultureInfo NumberFormat = CultureInfo.GetCultureInfo("en-IN");

    public StudentOverviewDashboard() => InitializeComponent();

    private async void OverviewShown(object? sender, EventArgs e)
    {
        await RefreshAlertsAsync();
        if (IsDisposed) return;
        try
        {
            var branding = await LocalQuery.RunAsync(async db =>
            {
                bool hasLogo = await LocalQuery.HasColumnAsync(db, "school_profile", "logo").ConfigureAwait(false);
                string logoColumn = hasLogo ? "logo" : "NULL AS logo";
                using var rows = await LocalQuery.ReadAsync(db,
                    $"SELECT school_name, {logoColumn} FROM school_profile WHERE id=1").ConfigureAwait(false);
                return rows.Rows.Count == 0 ? (Name: "", Logo: (byte[]?)null) :
                    (Name: LocalQuery.Text(rows.Rows[0], "school_name"), Logo: rows.Rows[0]["logo"] as byte[]);
            });
            if (IsDisposed) return;
            if (!string.IsNullOrWhiteSpace(branding.Name)) school.Text = branding.Name;
            if (branding.Logo is { Length: > 0 } bytes)
            {
                using var stream = new MemoryStream(bytes);
                using var source = Image.FromStream(stream);
                schoolLogo.Image = new Bitmap(source);
            }
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error) || error is ArgumentException)
        {
            // The alerts and workflow links remain available without profile data.
        }
    }

    private void OverviewDisposed(object? sender, EventArgs e) => schoolLogo.Image?.Dispose();

    private async void RefreshClicked(object? sender, EventArgs e) => await RefreshAlertsAsync();

    private async Task RefreshAlertsAsync()
    {
        if (!refresh.Enabled) return;
        refresh.Enabled = false;
        SetAlertMessage("Checking records…");
        try
        {
            var items = await LocalQuery.RunAsync(StudentDashboardData.ReadOverviewAlertsAsync);
            if (IsDisposed) return;
            alerts.Items.Clear();
            foreach (var alert in items)
                alerts.Items.Add(new RadListDataItem($"{alert.Count.ToString("N0", NumberFormat)}  ·  {alert.Label}  ·  {alert.Detail}"));
            if (items.Length == 0) SetAlertMessage("All clear · No open student data alerts");
        }
        catch (Exception error) when (LocalQuery.IsConnectionError(error))
        {
            if (!IsDisposed) SetAlertMessage("Could not load student data alerts");
        }
        finally
        {
            if (!IsDisposed) refresh.Enabled = true;
        }
    }

    private void SetAlertMessage(string message)
    {
        alerts.Items.Clear();
        alerts.Items.Add(new RadListDataItem(message) { Enabled = false });
    }

    private void SearchChanged(object? sender, EventArgs e)
    {
        string query = search.Text.Trim();
        bool hasMatches = false;
        foreach (RadGroupBox card in cards.Controls)
        {
            bool match = ((string)card.Tag).IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
            card.Visible = match;
            hasMatches |= match;
        }
        empty.Visible = !hasMatches;
    }

    private void OpenClicked(object? sender, EventArgs e)
    {
        if (MdiParent is MainWindow workspace && sender is RadButton { Tag: string destination } button)
            workspace.OpenLink(new DashboardLink { Kind = "screen", Value = destination, Caption = button.Text });
    }
}
