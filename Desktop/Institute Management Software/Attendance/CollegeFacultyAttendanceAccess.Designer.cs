using System.Drawing;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class CollegeFacultyAttendanceAccess
{
    private TableLayoutPanel layout = null!;
    private FlowLayoutPanel header = null!;
    private RadLabel heading = null!;
    private RadButton refresh = null!;
    private RadButton markAttendance = null!;
    private RadButton roleMappings = null!;
    private RadLabel notice = null!;
    private RadGridView permissionsGrid = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
        this.layout = new TableLayoutPanel();
        this.header = new FlowLayoutPanel();
        this.heading = new RadLabel();
        this.refresh = new RadButton();
        this.markAttendance = new RadButton();
        this.roleMappings = new RadButton();
        this.notice = new RadLabel();
        this.permissionsGrid = new RadGridView();
        this.status = new RadLabel();
        var account = new GridViewTextBoxColumn("Account");
        var department = new GridViewTextBoxColumn("Department");
        var academicYear = new GridViewTextBoxColumn("AcademicYear");
        var section = new GridViewTextBoxColumn("Section");
        var subject = new GridViewTextBoxColumn("Subject");

        this.SuspendLayout();
        this.layout.Dock = DockStyle.Fill;
        this.layout.Padding = new Padding(10);
        this.layout.ColumnCount = 1;
        this.layout.RowCount = 4;
        this.layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 45F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 32F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        this.layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 32F));

        this.header.Dock = DockStyle.Fill;
        this.header.WrapContents = false;
        this.heading.Text = "Faculty Attendance Permissions";
        this.heading.Font = new Font("Segoe UI", 14F, FontStyle.Bold);
        this.heading.AutoSize = false;
        this.heading.Size = new Size(310, 34);
        this.heading.TextAlignment = ContentAlignment.MiddleLeft;
        this.refresh.Text = "Refresh";
        this.refresh.Name = "refresh";
        this.refresh.Size = new Size(86, 28);
        this.refresh.Click += RefreshPermissions;
        this.markAttendance.Text = "Mark attendance";
        this.markAttendance.Name = "markAttendance";
        this.markAttendance.Size = new Size(125, 28);
        this.markAttendance.Click += OpenMarkAttendance;
        this.header.Controls.Add(this.heading);
        this.header.Controls.Add(this.refresh);
        this.header.Controls.Add(this.markAttendance);
        this.roleMappings.Text = "Attendance role mappings";
        this.roleMappings.Name = "roleMappings";
        this.roleMappings.Size = new Size(160, 28);
        this.roleMappings.Click += OpenRoleMappings;
        this.header.Controls.Add(this.roleMappings);
        this.notice.Dock = DockStyle.Fill;
        this.notice.AutoSize = false;
        this.notice.TextAlignment = ContentAlignment.MiddleLeft;
        this.notice.Text = "Current permissions · Read-only in the standalone desktop app";

        this.permissionsGrid.Name = "permissionsGrid";
        this.permissionsGrid.Dock = DockStyle.Fill;
        this.permissionsGrid.ReadOnly = true;
        this.permissionsGrid.ShowGroupPanel = false;
        this.permissionsGrid.MasterTemplate.AutoGenerateColumns = false;
        this.permissionsGrid.MasterTemplate.EnableGrouping = false;
        this.permissionsGrid.MasterTemplate.AllowAddNewRow = false;
        this.permissionsGrid.MasterTemplate.AutoSizeColumnsMode = GridViewAutoSizeColumnsMode.Fill;
        account.FieldName = "Account";
        account.HeaderText = "Faculty account";
        account.Width = 180;
        department.FieldName = "Department";
        department.HeaderText = "Department";
        department.Width = 175;
        academicYear.FieldName = "AcademicYear";
        academicYear.HeaderText = "Academic year";
        academicYear.Width = 115;
        section.FieldName = "Section";
        section.HeaderText = "Section";
        section.Width = 90;
        subject.FieldName = "Subject";
        subject.HeaderText = "Subject";
        subject.Width = 350;
        this.permissionsGrid.Columns.Add(account);
        this.permissionsGrid.Columns.Add(department);
        this.permissionsGrid.Columns.Add(academicYear);
        this.permissionsGrid.Columns.Add(section);
        this.permissionsGrid.Columns.Add(subject);

        this.status.Dock = DockStyle.Fill;
        this.status.Name = "status";
        this.status.AutoSize = false;
        this.status.TextAlignment = ContentAlignment.MiddleLeft;
        this.layout.Controls.Add(this.header, 0, 0);
        this.layout.Controls.Add(this.notice, 0, 1);
        this.layout.Controls.Add(this.permissionsGrid, 0, 2);
        this.layout.Controls.Add(this.status, 0, 3);
        this.ClientSize = new Size(940, 570);
        this.MinimumSize = new Size(760, 360);
        this.Controls.Add(this.layout);
        this.Text = "Faculty Attendance Permissions";
        this.Shown += RefreshPermissions;
        this.ResumeLayout(false);
    }
}
