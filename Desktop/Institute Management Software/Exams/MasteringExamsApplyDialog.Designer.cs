#nullable enable

using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class MasteringExamsApplyDialog
{
    private RadLabel context = null!;
    private RadListView targets = null!;
    private RadGridView preview = null!;
    private RadLabel summary = null!;
    private RadButton apply = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        context = new RadLabel();
        var targetCaption = new RadLabel();
        var previewCaption = new RadLabel();
        targets = new RadListView();
        preview = new RadGridView();
        var examColumn = new GridViewTextBoxColumn();
        var paperColumn = new GridViewTextBoxColumn();
        var beforeColumn = new GridViewTextBoxColumn();
        var afterColumn = new GridViewTextBoxColumn();
        summary = new RadLabel();
        var actions = new FlowLayoutPanel();
        apply = new RadButton();
        var cancel = new RadButton();
        Text = "Preview Paper Changes";
        StartPosition = FormStartPosition.CenterParent;
        MinimumSize = new Size(620, 400);
        ClientSize = new Size(820, 485);
        MinimizeBox = false;
        ShowInTaskbar = false;
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 2;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 200F));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 5;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 26F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 25F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 36F));
        context.Dock = DockStyle.Fill;
        targetCaption.Text = "Target Exams";
        previewCaption.Text = "Before and After (name, max/pass)";
        targets.Dock = DockStyle.Fill;
        targets.AccessibleName = "Target Exams";
        targets.ShowCheckBoxes = true;
        targets.ItemCheckedChanged += TargetsChanged;
        preview.Dock = DockStyle.Fill;
        preview.AccessibleName = "Paper Change Preview";
        preview.ReadOnly = true;
        preview.AllowAddNewRow = false;
        preview.ShowGroupPanel = false;
        preview.AutoGenerateColumns = false;
        preview.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        examColumn.Name = "Exam";
        examColumn.FieldName = "Exam";
        examColumn.HeaderText = "Exam";
        preview.Columns.Add(examColumn);
        paperColumn.Name = "Paper";
        paperColumn.FieldName = "Paper";
        paperColumn.HeaderText = "Paper";
        preview.Columns.Add(paperColumn);
        beforeColumn.Name = "Before";
        beforeColumn.FieldName = "Before";
        beforeColumn.HeaderText = "Before";
        preview.Columns.Add(beforeColumn);
        afterColumn.Name = "After";
        afterColumn.FieldName = "After";
        afterColumn.HeaderText = "After";
        preview.Columns.Add(afterColumn);
        summary.Dock = DockStyle.Fill;
        actions.Dock = DockStyle.Fill;
        actions.FlowDirection = FlowDirection.RightToLeft;
        cancel.Text = "Cancel";
        cancel.DialogResult = DialogResult.Cancel;
        cancel.AutoSize = true;
        apply.Text = "Apply Changes";
        apply.DialogResult = DialogResult.OK;
        apply.AutoSize = true;
        apply.Enabled = false;
        AcceptButton = apply;
        CancelButton = cancel;
        actions.Controls.Add(cancel);
        actions.Controls.Add(apply);
        layout.Controls.Add(context, 0, 0);
        layout.SetColumnSpan(context, 2);
        layout.Controls.Add(targetCaption, 0, 1);
        layout.Controls.Add(previewCaption, 1, 1);
        layout.Controls.Add(targets, 0, 2);
        layout.Controls.Add(preview, 1, 2);
        layout.Controls.Add(summary, 0, 3);
        layout.SetColumnSpan(summary, 2);
        layout.Controls.Add(actions, 0, 4);
        layout.SetColumnSpan(actions, 2);
        Controls.Add(layout);
    }
}
