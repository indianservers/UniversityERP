using System.Drawing;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class CollegeAttendanceMappings
{
    private TableLayoutPanel layout = null!;
    private FlowLayoutPanel header = null!;
    private RadLabel heading = null!;
    private RadButton refresh = null!;
    private RadButton markingPermissions = null!;
    private RadGridView mappingsGrid = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
        this.layout = new TableLayoutPanel();
        this.header = new FlowLayoutPanel();
        this.heading = new RadLabel();
        this.refresh = new RadButton();
        this.markingPermissions = new RadButton();
        this.mappingsGrid = new RadGridView();
        this.status = new RadLabel();
        var account = new GridViewTextBoxColumn("Account");
        var responsibility = new GridViewTextBoxColumn("Responsibility");
        var scope = new GridViewTextBoxColumn("Scope");
        var source = new GridViewTextBoxColumn("Source");

        this.SuspendLayout();
        this.layout.Dock = DockStyle.Fill;
        this.layout.Padding = new Padding(10);
        this.layout.ColumnCount = 1;
        this.layout.RowCount = 3;
        this.layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 45F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 32F));

        this.header.Dock = DockStyle.Fill;
        this.header.WrapContents = false;
        this.heading.Text = "Attendance Role Mappings";
        this.heading.Font = new Font("Segoe UI", 14F, FontStyle.Bold);
        this.heading.AutoSize = false;
        this.heading.Size = new Size(265, 34);
        this.heading.TextAlignment = ContentAlignment.MiddleLeft;
        this.refresh.Text = "Refresh";
        this.refresh.Name = "refresh";
        this.refresh.Size = new Size(86, 28);
        this.refresh.Click += RefreshMappings;
        this.markingPermissions.Text = "Subject marking permissions";
        this.markingPermissions.Name = "markingPermissions";
        this.markingPermissions.Size = new Size(186, 28);
        this.markingPermissions.Click += OpenMarkingPermissions;
        this.header.Controls.Add(this.heading);
        this.header.Controls.Add(this.refresh);
        this.header.Controls.Add(this.markingPermissions);

        this.mappingsGrid.Name = "mappingsGrid";
        this.mappingsGrid.Dock = DockStyle.Fill;
        this.mappingsGrid.ReadOnly = true;
        this.mappingsGrid.ShowGroupPanel = false;
        this.mappingsGrid.MasterTemplate.AutoGenerateColumns = false;
        this.mappingsGrid.MasterTemplate.EnableGrouping = false;
        this.mappingsGrid.MasterTemplate.AllowAddNewRow = false;
        this.mappingsGrid.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        account.FieldName = "Account";
        account.HeaderText = "Account";
        account.Width = 145;
        responsibility.FieldName = "Responsibility";
        responsibility.HeaderText = "Responsibility";
        responsibility.Width = 175;
        scope.FieldName = "Scope";
        scope.HeaderText = "Scope";
        scope.Width = 425;
        source.FieldName = "Source";
        source.HeaderText = "Source";
        source.Width = 180;
        this.mappingsGrid.Columns.Add(account);
        this.mappingsGrid.Columns.Add(responsibility);
        this.mappingsGrid.Columns.Add(scope);
        this.mappingsGrid.Columns.Add(source);

        this.status.Dock = DockStyle.Fill;
        this.status.Name = "status";
        this.status.AutoSize = false;
        this.status.TextAlignment = ContentAlignment.MiddleLeft;
        this.layout.Controls.Add(this.header, 0, 0);
        this.layout.Controls.Add(this.mappingsGrid, 0, 1);
        this.layout.Controls.Add(this.status, 0, 2);
        this.ClientSize = new Size(940, 570);
        this.MinimumSize = new Size(610, 360);
        this.Controls.Add(this.layout);
        this.Text = "Attendance Role Mappings";
        this.Shown += RefreshMappings;
        this.ResumeLayout(false);
    }
}
