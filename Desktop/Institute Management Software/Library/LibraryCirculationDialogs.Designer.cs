using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class LibraryReturnDialog
{
    private RadLabel details = null!;
    private RadDropDownList condition = null!;

    private void InitializeComponent()
    {
        details = new RadLabel();
        condition = new RadDropDownList();
        var warning = new RadLabel();
        var apply = new RadButton();
        var cancel = new RadButton();
        var body = new TableLayoutPanel();
        var buttons = new FlowLayoutPanel();
        SuspendLayout();
        body.Dock = DockStyle.Fill;
        body.Padding = new Padding(12);
        body.ColumnCount = 1;
        body.RowCount = 5;
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 30F));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 26F));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 30F));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 25F));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 35F));
        condition.Dock = DockStyle.Fill;
        condition.DropDownStyle = RadDropDownStyle.DropDownList;
        condition.AccessibleName = "Condition on return";
        condition.Items.Add(new RadListDataItem("Good", "Good"));
        condition.Items.Add(new RadListDataItem("Worn", "Worn"));
        condition.Items.Add(new RadListDataItem("Damaged", "Damaged"));
        condition.Items.Add(new RadListDataItem("Lost", "Lost"));
        condition.SelectedIndex = 0;
        warning.Text = "Damaged and lost copies remain unavailable for lending.";
        apply.Text = "Confirm return";
        apply.DialogResult = DialogResult.OK;
        apply.AutoSize = true;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        buttons.Dock = DockStyle.Fill;
        buttons.Controls.Add(apply);
        buttons.Controls.Add(cancel);
        body.Controls.Add(details, 0, 0);
        body.Controls.Add(new RadLabel { Text = "Condition on return" }, 0, 1);
        body.Controls.Add(condition, 0, 2);
        body.Controls.Add(warning, 0, 3);
        body.Controls.Add(buttons, 0, 4);
        Controls.Add(body);
        CancelButton = cancel;
        ClientSize = new Size(520, 180);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Return book";
        ResumeLayout(false);
    }
}

internal sealed partial class LibraryReceiptDialog
{
    private RichTextBox receipt = null!;

    private void InitializeComponent()
    {
        receipt = new RichTextBox();
        var print = new RadButton();
        var close = new RadButton();
        var buttons = new FlowLayoutPanel();
        SuspendLayout();
        receipt.Dock = DockStyle.Fill;
        receipt.ReadOnly = true;
        receipt.AccessibleName = "Lending receipt preview";
        print.Text = "Print receipt";
        print.Click += PrintClick;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        buttons.Dock = DockStyle.Bottom;
        buttons.Height = 37;
        buttons.Controls.Add(print);
        buttons.Controls.Add(close);
        Controls.Add(receipt);
        Controls.Add(buttons);
        CancelButton = close;
        ClientSize = new Size(530, 430);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Library lending receipt";
        ResumeLayout(false);
    }
}
