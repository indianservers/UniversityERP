using System.Globalization;
using Telerik.WinControls.UI;
using static Institute_Management_Software.FeeData;
using FeeRow = System.Collections.Generic.Dictionary<string, object>;

namespace Institute_Management_Software;

internal sealed partial class FeeRowEdit : RadForm
{
    private readonly Func<Task> saveRecord;
    private bool saving;

    internal FeeRowEdit(FeeService service, FeeRow row, bool transaction, IEnumerable<string> types)
    {
        InitializeComponent();
        string originalType = Value(row, "Type");
        FeeUi.SetOptions(feeType, types.Append(originalType), selected: originalType);
        feeType.Text = originalType;
        amount.Value = Math.Max(0, Amount(row, transaction ? "Amount_Paid" : "Amount"));
        int id = FeeUi.Id(row, "ID");
        string year = Value(row, "AcademicYear");
        Text = transaction ? "Edit Fee Transaction" : "Edit Individual Student Fee";
        if (transaction)
        {
            onDate.Value = PaymentDate(row) ?? DateTime.Today;
            if (DateTime.TryParse(Value(row, "Time"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
                atTime.Value = time;
            else
                atTime.Value = DateTime.Now;
            receipt.Value = Math.Max(0, Amount(row, "Fee_Reciept_No"));
            paidBy.Text = Value(row, "PaidBy");
            details.Text = Value(row, "Details");
            saveRecord = () => service.UpdateTransactionAsync(id, year, feeType.Text, amount.Value,
                onDate.Value, atTime.Value, paidBy.Text, details.Text, receipt.Value > 0 ? (int)receipt.Value : null);
        }
        else
        {
            onDate.Visible = onDateLabel.Visible = atTime.Visible = atTimeLabel.Visible = false;
            receipt.Visible = receiptLabel.Visible = paidBy.Visible = paidByLabel.Visible = false;
            details.Visible = detailsLabel.Visible = false;
            status.Top = 74;
            save.Top = cancel.Top = 105;
            ClientSize = new Size(ClientSize.Width, 151);
            saveRecord = () => service.UpdateStudentFeeAsync(id, year, feeType.Text, amount.Value);
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        e.Cancel = saving;
        base.OnFormClosing(e);
    }

    private async void SaveClick(object? sender, EventArgs e)
    {
        if (saving)
            return;
        saving = true;
        save.Enabled = cancel.Enabled = feeType.Enabled = amount.Enabled = onDate.Enabled = atTime.Enabled
            = receipt.Enabled = paidBy.Enabled = details.Enabled = false;
        try
        {
            await saveRecord();
            saving = false;
            DialogResult = DialogResult.OK;
        }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        {
            status.Text = error.Message;
        }
        finally
        {
            saving = false;
            save.Enabled = cancel.Enabled = feeType.Enabled = amount.Enabled = onDate.Enabled = atTime.Enabled
                = receipt.Enabled = paidBy.Enabled = details.Enabled = true;
        }
    }
}
