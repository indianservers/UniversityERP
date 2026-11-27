using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassExamMarksDrilldown
{
    private RadGridView details = null!;
    private RadButton close = null!;

    private void InitializeComponent()
    {
        details = new RadGridView();
        close = new RadButton();
        var subject = new GridViewTextBoxColumn();
        var mark = new GridViewTextBoxColumn();
        var maximum = new GridViewTextBoxColumn();
        var pass = new GridViewTextBoxColumn();
        var percentage = new GridViewTextBoxColumn();
        var grade = new GridViewTextBoxColumn();
        var status = new GridViewTextBoxColumn();
        SuspendLayout();
        subject.HeaderText = "Subject";
        subject.Width = 160;
        mark.HeaderText = "Mark";
        mark.Width = 65;
        maximum.HeaderText = "Maximum";
        maximum.Width = 85;
        pass.HeaderText = "Pass mark";
        pass.Width = 85;
        percentage.HeaderText = "Percentage";
        percentage.Width = 95;
        grade.HeaderText = "Grade";
        grade.Width = 65;
        status.HeaderText = "Status";
        status.Width = 105;
        details.Columns.AddRange(new GridViewDataColumn[] { subject, mark, maximum, pass, percentage, grade, status });
        details.Dock = DockStyle.Fill;
        details.ReadOnly = true;
        details.AutoGenerateColumns = false;
        details.AllowAddNewRow = false;
        details.ShowGroupPanel = false;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        close.Dock = DockStyle.Bottom;
        close.Height = 35;
        Controls.Add(details);
        Controls.Add(close);
        CancelButton = close;
        ClientSize = new Size(700, 430);
        MinimumSize = new Size(580, 310);
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.CenterParent;
        Text = "Exam Results";
        ResumeLayout(false);
    }
}
