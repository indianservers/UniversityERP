#nullable enable

using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class MasteringExamsPasteDialog
{
    private RadTextBox pastedRows = null!;
    private RadLabel feedback = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var caption = new RadLabel();
        pastedRows = new RadTextBox();
        feedback = new RadLabel();
        var actions = new FlowLayoutPanel();
        var import = new RadButton();
        var cancel = new RadButton();
        Text = "Paste from Excel";
        StartPosition = FormStartPosition.CenterParent;
        MinimumSize = new Size(550, 280);
        ClientSize = new Size(620, 320);
        MinimizeBox = false;
        ShowInTaskbar = false;
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 1;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 4;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 43F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 36F));
        caption.Text = "Paste subject names or three Excel columns: Subject, Max Marks, Pass Marks.";
        caption.Dock = DockStyle.Fill;
        pastedRows.AccessibleName = "Subject rows";
        pastedRows.Dock = DockStyle.Fill;
        pastedRows.Multiline = true;
        pastedRows.ScrollBars = ScrollBars.Vertical;
        pastedRows.MaxLength = 10000;
        feedback.Dock = DockStyle.Fill;
        feedback.ForeColor = Color.Firebrick;
        actions.Dock = DockStyle.Fill;
        actions.FlowDirection = FlowDirection.RightToLeft;
        import.Text = "Import Rows";
        import.AutoSize = true;
        import.Click += ImportClick;
        cancel.Text = "Cancel";
        cancel.AutoSize = true;
        cancel.DialogResult = DialogResult.Cancel;
        AcceptButton = import;
        CancelButton = cancel;
        actions.Controls.Add(cancel);
        actions.Controls.Add(import);
        layout.Controls.Add(caption, 0, 0);
        layout.Controls.Add(pastedRows, 0, 1);
        layout.Controls.Add(feedback, 0, 2);
        layout.Controls.Add(actions, 0, 3);
        Controls.Add(layout);
    }
}
