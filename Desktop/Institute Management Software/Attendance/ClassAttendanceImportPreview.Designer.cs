using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceImportPreview
{
    private RadLabel summary = null!;
    private RadTextBox errors = null!;
    private RadGridView entries = null!;
    private RadCheckBox preserve = null!;
    private RadButton apply = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var actions = new FlowLayoutPanel();
        var cancel = new RadButton();
        summary = new RadLabel();
        errors = new RadTextBox();
        entries = new RadGridView();
        preserve = new RadCheckBox();
        apply = new RadButton();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(12);
        layout.ColumnCount = 1;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 5;
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        errors.Dock = DockStyle.Fill;
        errors.Multiline = true;
        errors.ReadOnly = true;
        errors.ScrollBars = ScrollBars.Vertical;
        errors.Height = 100;
        entries.Dock = DockStyle.Fill;
        entries.ReadOnly = true;
        entries.AllowAddNewRow = false;
        entries.AutoGenerateColumns = false;
        entries.ShowGroupPanel = false;
        entries.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        entries.Columns.AddRange(
            new GridViewTextBoxColumn("Row") { FieldName = "Row", HeaderText = "File row", Width = 65 },
            new GridViewTextBoxColumn("Scope") { FieldName = "Scope", HeaderText = "Scope", Width = 180 },
            new GridViewTextBoxColumn("Period") { FieldName = "Period", HeaderText = "Entry", Width = 110 },
            new GridViewTextBoxColumn("Existing") { FieldName = "Existing", HeaderText = "Existing", Width = 130 },
            new GridViewTextBoxColumn("Imported") { FieldName = "Imported", HeaderText = "Imported", Width = 130 });
        preserve.Text = "Preserve existing holidays when importing working dates";
        preserve.IsChecked = true;
        preserve.AutoSize = true;
        apply.Text = "Import to Draft";
        apply.DialogResult = DialogResult.OK;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        actions.Dock = DockStyle.Fill;
        actions.AutoSize = true;
        actions.FlowDirection = FlowDirection.RightToLeft;
        actions.Controls.Add(cancel);
        actions.Controls.Add(apply);
        layout.Controls.Add(summary, 0, 0);
        layout.Controls.Add(errors, 0, 1);
        layout.Controls.Add(entries, 0, 2);
        layout.Controls.Add(preserve, 0, 3);
        layout.Controls.Add(actions, 0, 4);
        ClientSize = new Size(810, 480);
        MinimumSize = new Size(590, 330);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Validate Import";
        AcceptButton = apply;
        CancelButton = cancel;
        Controls.Add(layout);
        ResumeLayout(false);
    }
}
