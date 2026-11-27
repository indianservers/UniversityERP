using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class FeeReportAdvanced : RadForm
{
    internal FeeReportAdvanced(string[] seats, string selectedSeat, decimal? minimumBalance, decimal maximumAmount,
        string contactFilter, decimal? maximumBalance)
    {
        InitializeComponent();
        FeeUi.SetOptions(seat, seats, "All", selectedSeat);
        FeeUi.SetOptions(contact, ["Missing mobile", "Missing email", "Either missing", "Both missing"], "All", contactFilter);
        balance.Value = minimumBalance ?? 0;
        useMinimumBalance.IsChecked = minimumBalance.HasValue;
        maximum.Value = maximumAmount;
        balanceMaximum.Value = maximumBalance ?? 0;
        limitBalance.IsChecked = maximumBalance.HasValue;
    }

    internal string SelectedSeat => FeeUi.Selected(seat);
    internal decimal? MinimumBalance => useMinimumBalance.IsChecked ? balance.Value : null;
    internal decimal MaximumAmount => maximum.Value;
    internal string ContactFilter => FeeUi.Selected(contact);
    internal decimal? MaximumBalance => limitBalance.IsChecked ? balanceMaximum.Value : null;

    private void MinimumBalanceChanged(object? sender, StateChangedEventArgs e) =>
        balance.Enabled = useMinimumBalance.IsChecked;

    private void LimitBalanceChanged(object? sender, Telerik.WinControls.UI.StateChangedEventArgs e) =>
        balanceMaximum.Enabled = limitBalance.IsChecked;
}
