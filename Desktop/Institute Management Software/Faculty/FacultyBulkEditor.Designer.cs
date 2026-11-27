using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FacultyBulkEditor
{
    private RadTextBox department = null!, designation = null!;
    private RadDropDownList status = null!;
    private RadLabel scope = null!, feedback = null!;
    private RadButton apply = null!, cancel = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var buttons = new FlowLayoutPanel();
        var departmentLabel = new RadLabel();
        var designationLabel = new RadLabel();
        var statusLabel = new RadLabel();
        department = new RadTextBox();
        designation = new RadTextBox();
        status = new RadDropDownList();
        scope = new RadLabel();
        feedback = new RadLabel();
        apply = new RadButton();
        cancel = new RadButton();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 2;
        layout.RowCount = 6;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 115F));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 30F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 30F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 30F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 30F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 35F));
        scope.Dock = DockStyle.Fill;
        departmentLabel.Text = "Department";
        designationLabel.Text = "Designation";
        statusLabel.Text = "Status";
        department.Dock = DockStyle.Fill;
        department.NullText = "No change";
        department.AccessibleName = "Department";
        department.MaxLength = 45;
        designation.Dock = DockStyle.Fill;
        designation.NullText = "No change";
        designation.AccessibleName = "Designation";
        designation.MaxLength = 45;
        status.Dock = DockStyle.Fill;
        status.DropDownStyle = RadDropDownStyle.DropDownList;
        status.AccessibleName = "Status";
        feedback.Dock = DockStyle.Fill;
        feedback.AutoSize = false;
        buttons.Dock = DockStyle.Fill;
        buttons.FlowDirection = FlowDirection.RightToLeft;
        apply.Text = "Apply Bulk Update";
        apply.Width = 135;
        apply.Click += ApplyClick;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        buttons.Controls.Add(cancel);
        buttons.Controls.Add(apply);
        layout.Controls.Add(scope, 0, 0);
        layout.SetColumnSpan(scope, 2);
        layout.Controls.Add(departmentLabel, 0, 1);
        layout.Controls.Add(department, 1, 1);
        layout.Controls.Add(designationLabel, 0, 2);
        layout.Controls.Add(designation, 1, 2);
        layout.Controls.Add(statusLabel, 0, 3);
        layout.Controls.Add(status, 1, 3);
        layout.Controls.Add(feedback, 0, 4);
        layout.SetColumnSpan(feedback, 2);
        layout.Controls.Add(buttons, 0, 5);
        layout.SetColumnSpan(buttons, 2);
        Controls.Add(layout);
        AcceptButton = apply;
        CancelButton = cancel;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = false;
        MinimizeBox = false;
        ShowInTaskbar = false;
        ClientSize = new Size(500, 220);
        Text = "Bulk Update Faculty";
        ResumeLayout(false);
    }
}
