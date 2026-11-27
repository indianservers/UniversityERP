#nullable enable

using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class MasteringExamsNameDialog
{
    private RadLabel caption = null!;
    private RadTextBox name = null!;
    private RadDropDownList versions = null!;
    private RadLabel error = null!;
    private RadButton accept = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var input = new Panel();
        var actions = new FlowLayoutPanel();
        var cancel = new RadButton();
        caption = new RadLabel();
        name = new RadTextBox();
        versions = new RadDropDownList();
        error = new RadLabel();
        accept = new RadButton();
        Text = "Exam";
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MinimizeBox = false;
        MaximizeBox = false;
        ShowInTaskbar = false;
        ClientSize = new Size(405, 140);
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 1;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 4;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 22F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 27F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        caption.Text = "Exam name";
        input.Dock = DockStyle.Fill;
        name.Dock = DockStyle.Fill;
        name.MaxLength = 45;
        name.AccessibleName = "Exam name";
        versions.Dock = DockStyle.Fill;
        versions.DropDownStyle = RadDropDownStyle.DropDownList;
        versions.AccessibleName = "Saved version";
        input.Controls.Add(name);
        input.Controls.Add(versions);
        error.Dock = DockStyle.Fill;
        accept.Text = "Apply";
        accept.AutoSize = true;
        accept.Click += ConfirmClick;
        cancel.Text = "Cancel";
        cancel.AutoSize = true;
        cancel.DialogResult = DialogResult.Cancel;
        AcceptButton = accept;
        CancelButton = cancel;
        actions.Dock = DockStyle.Fill;
        actions.FlowDirection = FlowDirection.RightToLeft;
        actions.Controls.Add(cancel);
        actions.Controls.Add(accept);
        layout.Controls.Add(caption, 0, 0);
        layout.Controls.Add(input, 0, 1);
        layout.Controls.Add(error, 0, 2);
        layout.Controls.Add(actions, 0, 3);
        Controls.Add(layout);
    }
}
