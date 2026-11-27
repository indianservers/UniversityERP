using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceReport
{
    private RadGridView breakdown = null!;
    private RadButton printReport = null!;
    private RadLabel feedback = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(16);
        layout.RowCount = 3;
        var actions = new FlowLayoutPanel();
        actions.Dock = DockStyle.Fill;
        printReport = new RadButton();
        printReport.Text = "Print / PDF";
        printReport.Enabled = false;
        printReport.Click += PrintReportClicked;
        feedback = new RadLabel();
        feedback.Dock = DockStyle.Fill;
        var close = new RadButton();
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        breakdown = new RadGridView();
        SuspendLayout();
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        breakdown.Dock = DockStyle.Fill;
        breakdown.ReadOnly = true;
        breakdown.AllowAddNewRow = false;
        breakdown.ShowGroupPanel = false;
        breakdown.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        layout.Controls.Add(breakdown, 0, 0);
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 26));
        actions.Controls.Add(printReport);
        actions.Controls.Add(close);
        layout.Controls.Add(actions, 0, 1);
        layout.Controls.Add(feedback, 0, 2);
        Controls.Add(layout);
        CancelButton = close;
        ClientSize = new Size(720, 480);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Grievance report";
        ResumeLayout(false);
    }
}
