using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class StudentSupportHistory
{
    private RadLabel heading = null!;
    private RadGridView historyRows = null!;
    private RadTextBox snapshotText = null!;
    private RadLabel feedback = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        heading = new RadLabel();
        historyRows = new RadGridView();
        snapshotText = new RadTextBox();
        feedback = new RadLabel();
        var close = new RadButton();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(16);
        layout.RowCount = 5;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 55));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 45));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 30));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        heading.Text = "Recorded changes";
        heading.Dock = DockStyle.Fill;
        historyRows.Dock = DockStyle.Fill;
        historyRows.ReadOnly = true;
        historyRows.AllowAddNewRow = false;
        historyRows.AllowDeleteRow = false;
        historyRows.ShowGroupPanel = false;
        historyRows.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        historyRows.CurrentRowChanged += ShowSnapshot;
        snapshotText.Dock = DockStyle.Fill;
        snapshotText.Multiline = true;
        snapshotText.ReadOnly = true;
        feedback.Dock = DockStyle.Fill;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        layout.Controls.Add(heading, 0, 0);
        layout.Controls.Add(historyRows, 0, 1);
        layout.Controls.Add(snapshotText, 0, 2);
        layout.Controls.Add(feedback, 0, 3);
        layout.Controls.Add(close, 0, 4);
        Controls.Add(layout);
        CancelButton = close;
        ClientSize = new Size(800, 500);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Record history";
        Shown += HistoryShown;
        ResumeLayout(false);
    }
}
