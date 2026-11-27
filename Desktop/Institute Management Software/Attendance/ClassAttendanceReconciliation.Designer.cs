using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceReconciliation
{
    private RadGridView differences = null!;
    private RadLabel summary = null!;
    private RadLabel validation = null!;
    private RadDropDownList resolution = null!;
    private RadTextBox reason = null!;
    private RadButton apply = null!;
    private RadButton review = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var resolutionLabel = new RadLabel();
        var reasonLabel = new RadLabel();
        var actions = new FlowLayoutPanel();
        var cancel = new RadButton();
        differences = new RadGridView();
        summary = new RadLabel();
        validation = new RadLabel();
        resolution = new RadDropDownList();
        reason = new RadTextBox();
        apply = new RadButton();
        review = new RadButton();
        SuspendLayout();
        layout.SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(12);
        layout.ColumnCount = 1;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowCount = 8;
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        differences.Dock = DockStyle.Fill;
        differences.ShowGroupPanel = false;
        differences.AutoGenerateColumns = false;
        differences.AllowAddNewRow = false;
        differences.AllowDeleteRow = false;
        differences.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        differences.Columns.AddRange(
            new GridViewCheckBoxColumn("Pick") { FieldName = "Pick", HeaderText = "Select", Width = 55, EditMode = EditMode.OnValueChange },
            new GridViewTextBoxColumn("Name") { FieldName = "Name", HeaderText = "Class / Month", Width = 210, ReadOnly = true },
            new GridViewTextBoxColumn("Monthly") { FieldName = "Monthly", HeaderText = "Monthly", Width = 150, ReadOnly = true },
            new GridViewTextBoxColumn("Daily") { FieldName = "Daily", HeaderText = "Calendar", Width = 150, ReadOnly = true },
            new GridViewDecimalColumn("Days") { FieldName = "Days", HeaderText = "Difference (days)", Width = 110, ReadOnly = true },
            new GridViewTextBoxColumn("PreviousReview") { FieldName = "PreviousReview", HeaderText = "Previous review", Width = 180, ReadOnly = true });
        resolutionLabel.Text = "Resolution";
        resolution.Dock = DockStyle.Fill;
        resolution.DropDownStyle = RadDropDownStyle.DropDownList;
        resolution.Items.Add("Recalculate selected rows from calendar");
        resolution.Items.Add("Keep monthly override and record review");
        resolution.SelectedIndex = 0;
        resolution.SelectedIndexChanged += ResolutionChanged;
        reasonLabel.Text = "Review Reason";
        reason.Dock = DockStyle.Fill;
        reason.MaxLength = 250;
        reason.Enabled = false;
        validation.ForeColor = Color.Firebrick;
        actions.AutoSize = true;
        actions.Dock = DockStyle.Fill;
        actions.WrapContents = false;
        actions.FlowDirection = FlowDirection.RightToLeft;
        apply.Text = "Apply to Draft";
        apply.AutoSize = true;
        apply.Click += ApplyClick;
        review.Text = "Review in Calendar";
        review.AutoSize = true;
        review.Click += ReviewClick;
        cancel.Text = "Cancel";
        cancel.AutoSize = true;
        cancel.DialogResult = DialogResult.Cancel;
        actions.Controls.Add(cancel);
        actions.Controls.Add(apply);
        actions.Controls.Add(review);
        layout.Controls.Add(summary, 0, 0);
        layout.Controls.Add(differences, 0, 1);
        layout.Controls.Add(resolutionLabel, 0, 2);
        layout.Controls.Add(resolution, 0, 3);
        layout.Controls.Add(reasonLabel, 0, 4);
        layout.Controls.Add(reason, 0, 5);
        layout.Controls.Add(validation, 0, 6);
        layout.Controls.Add(actions, 0, 7);
        ClientSize = new Size(900, 525);
        MinimumSize = new Size(650, 350);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Calendar / Monthly Reconciliation";
        CancelButton = cancel;
        Controls.Add(layout);
        layout.ResumeLayout(false);
        ResumeLayout(false);
    }
}
