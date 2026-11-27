#nullable enable

using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class MasteringGradesCopyDialog
{
    private RadDropDownList targetExam = null!;
    private RadButton copy = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var instruction = new RadLabel();
        var label = new RadLabel();
        targetExam = new RadDropDownList();
        var actions = new FlowLayoutPanel();
        copy = new RadButton();
        var cancel = new RadButton();
        Text = "Duplicate Rules";
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        ShowInTaskbar = false;
        MinimizeBox = false;
        MaximizeBox = false;
        ClientSize = new Size(420, 144);
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 1;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 4;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 22F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        instruction.Text = "Copy the displayed rules to another exam in this academic year.";
        instruction.Dock = DockStyle.Fill;
        label.Text = "Target Exam";
        label.Dock = DockStyle.Fill;
        targetExam.Dock = DockStyle.Fill;
        targetExam.DropDownStyle = RadDropDownStyle.DropDownList;
        targetExam.AccessibleName = "Target Exam";
        copy.Text = "Copy Rules";
        copy.AutoSize = true;
        copy.DialogResult = DialogResult.OK;
        cancel.Text = "Cancel";
        cancel.AutoSize = true;
        cancel.DialogResult = DialogResult.Cancel;
        AcceptButton = copy;
        CancelButton = cancel;
        actions.Dock = DockStyle.Fill;
        actions.FlowDirection = FlowDirection.RightToLeft;
        actions.Controls.Add(cancel);
        actions.Controls.Add(copy);
        layout.Controls.Add(instruction, 0, 0);
        layout.Controls.Add(label, 0, 1);
        layout.Controls.Add(targetExam, 0, 2);
        layout.Controls.Add(actions, 0, 3);
        Controls.Add(layout);
    }
}
