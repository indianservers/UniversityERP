using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class LibraryReturnDialog : RadForm
{
    internal LibraryReturnDialog(string loan)
    {
        InitializeComponent();
        details.Text = loan;
    }

    internal string Condition => condition.SelectedValue as string ?? "Good";
}

internal sealed partial class LibraryReceiptDialog : RadForm
{
    internal LibraryReceiptDialog(string text)
    {
        InitializeComponent();
        receipt.Text = text;
    }

    private void PrintClick(object? sender, EventArgs e)
    {
        try { FeeUi.PrintText(this, "Library lending receipt", receipt.Text); }
        catch (Exception error) when (FeeUi.IsExpectedError(error))
        { MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error); }
    }
}
