using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FeeIntelligenceHeadAccounts
{
    private TableLayoutPanel layout = null!;
    private FlowLayoutPanel actions = null!;
    private RadLabel summary = null!;
    private RadGridView accountsGrid = null!;
    private RadButton exportAccounts = null!;
    private RadButton applySegment = null!;
    private RadButton close = null!;

    private void InitializeComponent()
    {
        layout = new TableLayoutPanel();
        actions = new FlowLayoutPanel();
        summary = new RadLabel();
        accountsGrid = new RadGridView();
        exportAccounts = new RadButton();
        applySegment = new RadButton();
        close = new RadButton();
        SuspendLayout();
        layout.Dock = DockStyle.Fill;
        layout.Padding = new Padding(10);
        layout.ColumnCount = 1;
        layout.RowCount = 3;
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34F));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34F));
        summary.Dock = DockStyle.Fill;
        accountsGrid.Dock = DockStyle.Fill;
        accountsGrid.ReadOnly = true;
        accountsGrid.AllowAddNewRow = false;
        accountsGrid.AllowDeleteRow = false;
        accountsGrid.ShowGroupPanel = false;
        accountsGrid.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.None;
        actions.Dock = DockStyle.Fill;
        actions.FlowDirection = FlowDirection.RightToLeft;
        close.Text = "Close";
        close.DialogResult = DialogResult.Cancel;
        applySegment.Text = "Apply this fee head to all views";
        applySegment.Width = 188;
        applySegment.DialogResult = DialogResult.OK;
        exportAccounts.Text = "Export all supporting CSV";
        exportAccounts.Width = 158;
        exportAccounts.Click += ExportAccountsClick;
        actions.Controls.Add(close);
        actions.Controls.Add(applySegment);
        actions.Controls.Add(exportAccounts);
        layout.Controls.Add(summary, 0, 0);
        layout.Controls.Add(accountsGrid, 0, 1);
        layout.Controls.Add(actions, 0, 2);
        Controls.Add(layout);
        CancelButton = close;
        StartPosition = FormStartPosition.CenterParent;
        ShowInTaskbar = false;
        ClientSize = new Size(870, 426);
        MinimumSize = new Size(550, 290);
        Text = "Supporting accounts";
        ResumeLayout(false);
    }
}
