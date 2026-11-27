using System.Globalization;

namespace Institute_Management_Software;

public partial class Administration
{
    private async Task RefreshFinanceAsync()
    {
        var data = await AdministrationData.LoadFinanceAsync();
        if (IsDisposed) return;

        bankGrid.DataSource = data.Banks;
        miscFeeGroupGrid.DataSource = data.Groups;
        miscFeeSubgroupGrid.DataSource = data.Subgroups;
        UpdateChoices(miscFeeSubgroupGroup, data.Groups, "GroupName", miscFeeSubgroupGroup.SelectedItem?.Text, false);
        addMiscFeeSubgroup.Enabled = miscFeeSubgroupGroup.Items.Count > 0;
    }

    private async void AddBankClick(object? sender, EventArgs e)
    {
        string bank = bankName.Text.Trim();
        if (bank.Length == 0)
        {
            feedback.Text = "Enter a bank.";
            bankName.Focus();
            return;
        }

        await SaveAsync(() => AdministrationData.AddBankAsync(bank), bankName);
    }

    private async void AddMiscFeeGroupClick(object? sender, EventArgs e)
    {
        string group = miscFeeGroupName.Text.Trim();
        if (group.Length == 0)
        {
            feedback.Text = "Enter a misc fee group.";
            miscFeeGroupName.Focus();
            return;
        }

        await SaveAsync(() => AdministrationData.AddMiscFeeGroupAsync(group), miscFeeGroupName);
    }

    private async void AddMiscFeeSubgroupClick(object? sender, EventArgs e)
    {
        string? group = miscFeeSubgroupGroup.SelectedItem?.Text;
        string subgroup = miscFeeSubgroupName.Text.Trim();
        if (group is null || group.Length == 0 || subgroup.Length == 0)
        {
            feedback.Text = "Select a misc fee group and enter a subgroup.";
            return;
        }

        string input = miscFeeSubgroupAmount.Text.Trim();
        if (!decimal.TryParse(input, NumberStyles.Float, CultureInfo.CurrentCulture, out decimal amount) &&
            !decimal.TryParse(input, NumberStyles.Float, CultureInfo.InvariantCulture, out amount))
        {
            feedback.Text = "Enter a valid amount.";
            miscFeeSubgroupAmount.Focus();
            return;
        }

        await SaveAsync(async () =>
        {
            await AdministrationData.AddMiscFeeSubgroupAsync(group, subgroup, amount.ToString(CultureInfo.InvariantCulture));
            if (!IsDisposed) miscFeeSubgroupAmount.Clear();
        }, miscFeeSubgroupName);
    }
}
