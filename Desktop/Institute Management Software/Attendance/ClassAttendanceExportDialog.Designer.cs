using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceExportDialog
{
    private RadDropDownList format = null!;
    private RadCheckBox draft = null!;
    private RadLabel context = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var formatLabel = new RadLabel();
        var actions = new FlowLayoutPanel();
        var export = new RadButton();
        var cancel = new RadButton();
        context = new RadLabel();
        format = new RadDropDownList();
        draft = new RadCheckBox();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(12);
        layout.ColumnCount = 1;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 5;
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        context.Dock = DockStyle.Fill;
        formatLabel.Text = "Format";
        format.Dock = DockStyle.Fill;
        format.DropDownStyle = RadDropDownStyle.DropDownList;
        format.Items.Add("Excel workbook — dates and monthly totals");
        format.Items.Add("CSV — current view");
        format.Items.Add("Calendar file (.ics)");
        format.Items.Add("Printable PDF — current view");
        format.Items.Add("Print — current view");
        format.SelectedIndex = 0;
        draft.AutoSize = true;
        draft.Text = "Include unsaved drafts (otherwise last saved records)";
        actions.AutoSize = true;
        actions.Dock = DockStyle.Fill;
        actions.FlowDirection = FlowDirection.RightToLeft;
        export.Text = "Export";
        export.DialogResult = DialogResult.OK;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        actions.Controls.Add(cancel);
        actions.Controls.Add(export);
        layout.Controls.Add(context, 0, 0);
        layout.Controls.Add(formatLabel, 0, 1);
        layout.Controls.Add(format, 0, 2);
        layout.Controls.Add(draft, 0, 3);
        layout.Controls.Add(actions, 0, 4);
        ClientSize = new Size(530, 220);
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        Text = "Export / Print Calendar";
        AcceptButton = export;
        CancelButton = cancel;
        Controls.Add(layout);
        ResumeLayout(false);
    }
}
