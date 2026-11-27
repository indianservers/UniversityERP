using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FacultyExportDialog
{
    private CheckedListBox checklist = null!;
    private RadLabel countLabel = null!;
    private RadButton excel = null!, pdf = null!, cancel = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var buttons = new FlowLayoutPanel();
        countLabel = new RadLabel();
        checklist = new CheckedListBox();
        excel = new RadButton();
        pdf = new RadButton();
        cancel = new RadButton();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 1;
        layout.RowCount = 3;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 29F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38F));
        countLabel.Dock = DockStyle.Fill;
        countLabel.Text = "Visible records";
        checklist.Dock = DockStyle.Fill;
        checklist.AccessibleName = "Faculty export columns";
        checklist.CheckOnClick = true;
        buttons.Dock = DockStyle.Fill;
        buttons.FlowDirection = FlowDirection.RightToLeft;
        excel.Text = "Excel";
        excel.DialogResult = DialogResult.OK;
        pdf.Text = "PDF";
        pdf.DialogResult = DialogResult.Yes;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        buttons.Controls.Add(cancel);
        buttons.Controls.Add(excel);
        buttons.Controls.Add(pdf);
        layout.Controls.Add(countLabel, 0, 0);
        layout.Controls.Add(checklist, 0, 1);
        layout.Controls.Add(buttons, 0, 2);
        Controls.Add(layout);
        AcceptButton = excel;
        CancelButton = cancel;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        ShowInTaskbar = false;
        ClientSize = new Size(410, 485);
        Text = "Export Faculty";
        ResumeLayout(false);
    }
}
