using Telerik.WinControls.UI;

namespace Institute_Management_Software;

internal sealed partial class ClassAttendanceHistory
{
    private RadTextBox search = null!;
    private RadLabel summary = null!;
    private RadGridView results = null!;
    private RadTextBox before = null!;
    private RadTextBox after = null!;

    private void InitializeComponent()
    {
        var layout = new TableLayoutPanel();
        var searchLabel = new RadLabel();
        var beforeLabel = new RadLabel();
        var afterLabel = new RadLabel();
        var close = new RadButton();
        search = new RadTextBox();
        summary = new RadLabel();
        results = new RadGridView();
        before = new RadTextBox();
        after = new RadTextBox();
        SuspendLayout();
        layout.SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(12);
        layout.ColumnCount = 2;
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50F));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50F));
        layout.RowCount = 7;
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 70F));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 30F));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        searchLabel.Text = "Search actor, class, date or reason";
        search.Dock = DockStyle.Fill;
        search.TextChanged += FilterChanged;
        results.Dock = DockStyle.Fill;
        results.ReadOnly = true;
        results.ShowGroupPanel = false;
        results.AutoGenerateColumns = false;
        results.AllowAddNewRow = false;
        results.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        results.Columns.AddRange(
            new GridViewTextBoxColumn("Kind") { FieldName = "Kind", HeaderText = "Change", Width = 80 },
            new GridViewTextBoxColumn("Scope") { FieldName = "Scope", HeaderText = "Class / Section", Width = 150 },
            new GridViewTextBoxColumn("Period") { FieldName = "Period", HeaderText = "Date / Month", Width = 110 },
            new GridViewTextBoxColumn("At") { FieldName = "At", HeaderText = "Time", Width = 130 },
            new GridViewTextBoxColumn("Actor") { FieldName = "Actor", HeaderText = "Actor", Width = 90 },
            new GridViewTextBoxColumn("Reason") { FieldName = "Reason", HeaderText = "Reason", Width = 220 });
        results.CurrentRowChanged += SelectedEntryChanged;
        beforeLabel.Text = "Before";
        afterLabel.Text = "After";
        before.Dock = DockStyle.Fill;
        after.Dock = DockStyle.Fill;
        before.Multiline = true;
        after.Multiline = true;
        before.ReadOnly = true;
        before.ScrollBars = ScrollBars.Both;
        after.ReadOnly = true;
        after.ScrollBars = ScrollBars.Both;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        close.Anchor = AnchorStyles.Right;
        layout.Controls.Add(searchLabel, 0, 0);
        layout.Controls.Add(search, 0, 1);
        layout.Controls.Add(summary, 0, 2);
        layout.Controls.Add(results, 0, 3);
        layout.Controls.Add(beforeLabel, 0, 4);
        layout.Controls.Add(afterLabel, 1, 4);
        layout.Controls.Add(before, 0, 5);
        layout.Controls.Add(after, 1, 5);
        layout.Controls.Add(close, 1, 6);
        layout.SetColumnSpan(search, 2);
        layout.SetColumnSpan(summary, 2);
        layout.SetColumnSpan(results, 2);
        ClientSize = new Size(920, 540);
        MinimumSize = new Size(640, 420);
        StartPosition = FormStartPosition.CenterParent;
        Text = "Working-day Change History";
        CancelButton = close;
        Controls.Add(layout);
        layout.ResumeLayout(false);
        ResumeLayout(false);
    }
}
