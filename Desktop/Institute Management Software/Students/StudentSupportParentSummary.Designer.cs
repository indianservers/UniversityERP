using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentSupportParentSummary
{
    private RadTextBox summaryText = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var actions = new FlowLayoutPanel();
        var print = new RadButton();
        var close = new RadButton();
        summaryText = new RadTextBox();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(16);
        layout.RowCount = 2;
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        summaryText.Dock = DockStyle.Fill;
        summaryText.Multiline = true;
        summaryText.ReadOnly = true;
        summaryText.ScrollBars = ScrollBars.Vertical;
        actions.Dock = DockStyle.Fill;
        print.Text = "Print summary";
        print.Click += PrintSummaryClicked;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        layout.Controls.Add(summaryText, 0, 0);
        actions.Controls.Add(print);
        actions.Controls.Add(close);
        layout.Controls.Add(actions, 0, 1);
        Controls.Add(layout);
        CancelButton = close;
        ClientSize = new Size(720, 500);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Parent summary";
        ResumeLayout(false);
    }
}
