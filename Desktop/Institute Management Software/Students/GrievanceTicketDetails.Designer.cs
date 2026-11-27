using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class GrievanceTicketDetails
{
    private RadTextBox details = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(16);
        layout.RowCount = 2;
        var close = new RadButton();
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        details = new RadTextBox();
        details.Dock = DockStyle.Fill;
        details.Multiline = true;
        details.ReadOnly = true;
        details.ScrollBars = ScrollBars.Vertical;
        SuspendLayout();
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        layout.Controls.Add(details, 0, 0);
        layout.Controls.Add(close, 0, 1);
        Controls.Add(layout);
        CancelButton = close;
        ClientSize = new Size(690, 550);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Grievance details";
        ResumeLayout(false);
    }
}
