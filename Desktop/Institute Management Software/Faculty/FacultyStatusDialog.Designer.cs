using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FacultyStatusDialog
{
    private RadLabel question = null!, reasonLabel = null!;
    private RadTextBox reason = null!;
    private RadButton confirm = null!, cancel = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var buttons = new FlowLayoutPanel();
        question = new RadLabel();
        reasonLabel = new RadLabel();
        reason = new RadTextBox();
        confirm = new RadButton();
        cancel = new RadButton();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 1;
        layout.RowCount = 4;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 32F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 25F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 35F));
        question.Dock = DockStyle.Fill;
        question.Text = "Change faculty status?";
        reasonLabel.Text = "Reason (optional)";
        reasonLabel.Dock = DockStyle.Fill;
        reason.Dock = DockStyle.Fill;
        reason.MaxLength = 300;
        reason.Multiline = true;
        reason.AccessibleName = "Reason for marking inactive";
        buttons.Dock = DockStyle.Fill;
        buttons.FlowDirection = FlowDirection.RightToLeft;
        confirm.Text = "Confirm";
        confirm.DialogResult = DialogResult.OK;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        buttons.Controls.Add(cancel);
        buttons.Controls.Add(confirm);
        layout.Controls.Add(question, 0, 0);
        layout.Controls.Add(reasonLabel, 0, 1);
        layout.Controls.Add(reason, 0, 2);
        layout.Controls.Add(buttons, 0, 3);
        Controls.Add(layout);
        AcceptButton = confirm;
        CancelButton = cancel;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        ShowInTaskbar = false;
        ClientSize = new Size(440, 180);
        Text = "Change Faculty Status";
        ResumeLayout(false);
    }
}
