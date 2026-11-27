using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyHRMProfile360
{
    private RadDropDownList faculty = null!;
    private RadButton load = null!;
    private RadLabel metrics = null!, feedback = null!;
    private RadTextBox identity = null!, roles = null!, payroll = null!;
    private RadGridView attendance = null!, leave = null!, documents = null!, timeline = null!, performance = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.RadListDataItem radListDataItem1 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition5 = new Telerik.WinControls.UI.TableViewDefinition();
            this.header = new System.Windows.Forms.FlowLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.faculty = new Telerik.WinControls.UI.RadDropDownList();
            this.load = new Telerik.WinControls.UI.RadButton();
            this.metrics = new Telerik.WinControls.UI.RadLabel();
            this.feedback = new Telerik.WinControls.UI.RadLabel();
            this.tabs = new Telerik.WinControls.UI.RadPageView();
            this.profilePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.profileLayout = new System.Windows.Forms.TableLayoutPanel();
            this.identityTitle = new Telerik.WinControls.UI.RadLabel();
            this.rolesTitle = new Telerik.WinControls.UI.RadLabel();
            this.identity = new Telerik.WinControls.UI.RadTextBox();
            this.roles = new Telerik.WinControls.UI.RadTextBox();
            this.attendancePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.attendanceLayout = new System.Windows.Forms.TableLayoutPanel();
            this.attendanceTitle = new Telerik.WinControls.UI.RadLabel();
            this.leaveTitle = new Telerik.WinControls.UI.RadLabel();
            this.attendance = new Telerik.WinControls.UI.RadGridView();
            this.leave = new Telerik.WinControls.UI.RadGridView();
            this.documentsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.documentLayout = new System.Windows.Forms.TableLayoutPanel();
            this.payrollTitle = new Telerik.WinControls.UI.RadLabel();
            this.payroll = new Telerik.WinControls.UI.RadTextBox();
            this.documentsTitle = new Telerik.WinControls.UI.RadLabel();
            this.documents = new Telerik.WinControls.UI.RadGridView();
            this.activityPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.activityLayout = new System.Windows.Forms.TableLayoutPanel();
            this.timelineTitle = new Telerik.WinControls.UI.RadLabel();
            this.performanceTitle = new Telerik.WinControls.UI.RadLabel();
            this.timeline = new Telerik.WinControls.UI.RadGridView();
            this.performance = new Telerik.WinControls.UI.RadGridView();
            this.header.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.faculty)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.load)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.metrics)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).BeginInit();
            this.tabs.SuspendLayout();
            this.profilePage.SuspendLayout();
            this.profileLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.identityTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.rolesTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.identity)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.roles)).BeginInit();
            this.attendancePage.SuspendLayout();
            this.attendanceLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.leaveTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendance)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendance.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.leave)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.leave.MasterTemplate)).BeginInit();
            this.documentsPage.SuspendLayout();
            this.documentLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.payrollTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.payroll)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.documentsTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.documents)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.documents.MasterTemplate)).BeginInit();
            this.activityPage.SuspendLayout();
            this.activityLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.timelineTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.performanceTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.timeline)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.timeline.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.performance)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.performance.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // header
            // 
            this.header.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(228)))), ((int)(((byte)(239)))), ((int)(((byte)(248)))));
            this.header.Controls.Add(this.heading);
            this.header.Controls.Add(this.faculty);
            this.header.Controls.Add(this.load);
            this.header.Dock = System.Windows.Forms.DockStyle.Top;
            this.header.Location = new System.Drawing.Point(0, 0);
            this.header.Name = "header";
            this.header.Padding = new System.Windows.Forms.Padding(8, 8, 0, 0);
            this.header.Size = new System.Drawing.Size(1080, 47);
            this.header.TabIndex = 3;
            // 
            // heading
            // 
            this.heading.Location = new System.Drawing.Point(12, 15);
            this.heading.Margin = new System.Windows.Forms.Padding(4, 7, 12, 0);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(100, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Faculty";
            // 
            // faculty
            // 
            this.faculty.AccessibleName = "Faculty";
            this.faculty.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem1.Selected = true;
            radListDataItem1.Text = "Select Faculty";
            this.faculty.Items.Add(radListDataItem1);
            this.faculty.Location = new System.Drawing.Point(127, 11);
            this.faculty.Name = "faculty";
            this.faculty.Size = new System.Drawing.Size(300, 20);
            this.faculty.TabIndex = 1;
            this.faculty.Text = "Select Faculty";
            // 
            // load
            // 
            this.load.Enabled = false;
            this.load.Location = new System.Drawing.Point(433, 11);
            this.load.Name = "load";
            this.load.Size = new System.Drawing.Size(148, 24);
            this.load.TabIndex = 2;
            this.load.Text = "Load Profile 360";
            // 
            // metrics
            // 
            this.metrics.Dock = System.Windows.Forms.DockStyle.Top;
            this.metrics.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.metrics.Location = new System.Drawing.Point(0, 47);
            this.metrics.Name = "metrics";
            this.metrics.Padding = new System.Windows.Forms.Padding(10, 7, 0, 0);
            this.metrics.Size = new System.Drawing.Size(12, 9);
            this.metrics.TabIndex = 1;
            // 
            // feedback
            // 
            this.feedback.Dock = System.Windows.Forms.DockStyle.Bottom;
            this.feedback.Location = new System.Drawing.Point(0, 623);
            this.feedback.Name = "feedback";
            this.feedback.Padding = new System.Windows.Forms.Padding(10, 4, 0, 0);
            this.feedback.Size = new System.Drawing.Size(101, 22);
            this.feedback.TabIndex = 2;
            this.feedback.Text = "Loading faculty…";
            // 
            // tabs
            // 
            this.tabs.Controls.Add(this.profilePage);
            this.tabs.Controls.Add(this.attendancePage);
            this.tabs.Controls.Add(this.documentsPage);
            this.tabs.Controls.Add(this.activityPage);
            this.tabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.tabs.Location = new System.Drawing.Point(0, 56);
            this.tabs.Name = "tabs";
            this.tabs.SelectedPage = this.profilePage;
            this.tabs.Size = new System.Drawing.Size(1080, 567);
            this.tabs.TabIndex = 0;
            // 
            // profilePage
            // 
            this.profilePage.Controls.Add(this.profileLayout);
            this.profilePage.ItemSize = new System.Drawing.SizeF(96F, 28F);
            this.profilePage.Location = new System.Drawing.Point(10, 37);
            this.profilePage.Name = "profilePage";
            this.profilePage.Size = new System.Drawing.Size(1059, 519);
            this.profilePage.Text = "Identity & Roles";
            // 
            // profileLayout
            // 
            this.profileLayout.ColumnCount = 2;
            this.profileLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.profileLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.profileLayout.Controls.Add(this.identityTitle, 0, 0);
            this.profileLayout.Controls.Add(this.rolesTitle, 1, 0);
            this.profileLayout.Controls.Add(this.identity, 0, 1);
            this.profileLayout.Controls.Add(this.roles, 1, 1);
            this.profileLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.profileLayout.Location = new System.Drawing.Point(0, 0);
            this.profileLayout.Name = "profileLayout";
            this.profileLayout.RowCount = 2;
            this.profileLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.profileLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.profileLayout.Size = new System.Drawing.Size(1059, 519);
            this.profileLayout.TabIndex = 0;
            // 
            // identityTitle
            // 
            this.identityTitle.Location = new System.Drawing.Point(3, 3);
            this.identityTitle.Name = "identityTitle";
            this.identityTitle.Size = new System.Drawing.Size(94, 18);
            this.identityTitle.TabIndex = 0;
            this.identityTitle.Text = "Identity & Employment";
            // 
            // rolesTitle
            // 
            this.rolesTitle.Location = new System.Drawing.Point(532, 3);
            this.rolesTitle.Name = "rolesTitle";
            this.rolesTitle.Size = new System.Drawing.Size(81, 18);
            this.rolesTitle.TabIndex = 1;
            this.rolesTitle.Text = "Subjects & Roles";
            // 
            // identity
            // 
            this.identity.Dock = System.Windows.Forms.DockStyle.Fill;
            this.identity.Location = new System.Drawing.Point(3, 30);
            this.identity.Multiline = true;
            this.identity.Name = "identity";
            this.identity.ReadOnly = true;
            // 
            // 
            // 
            this.identity.RootElement.StretchVertically = true;
            this.identity.Size = new System.Drawing.Size(523, 486);
            this.identity.TabIndex = 2;
            // 
            // roles
            // 
            this.roles.Dock = System.Windows.Forms.DockStyle.Fill;
            this.roles.Location = new System.Drawing.Point(532, 30);
            this.roles.Multiline = true;
            this.roles.Name = "roles";
            this.roles.ReadOnly = true;
            // 
            // 
            // 
            this.roles.RootElement.StretchVertically = true;
            this.roles.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.roles.Size = new System.Drawing.Size(524, 486);
            this.roles.TabIndex = 3;
            // 
            // attendancePage
            // 
            this.attendancePage.Controls.Add(this.attendanceLayout);
            this.attendancePage.ItemSize = new System.Drawing.SizeF(117F, 28F);
            this.attendancePage.Location = new System.Drawing.Point(0, 0);
            this.attendancePage.Name = "attendancePage";
            this.attendancePage.Size = new System.Drawing.Size(200, 100);
            this.attendancePage.Text = "Attendance & Leave";
            // 
            // attendanceLayout
            // 
            this.attendanceLayout.ColumnCount = 2;
            this.attendanceLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 42F));
            this.attendanceLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 58F));
            this.attendanceLayout.Controls.Add(this.attendanceTitle, 0, 0);
            this.attendanceLayout.Controls.Add(this.leaveTitle, 1, 0);
            this.attendanceLayout.Controls.Add(this.attendance, 0, 1);
            this.attendanceLayout.Controls.Add(this.leave, 1, 1);
            this.attendanceLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.attendanceLayout.Location = new System.Drawing.Point(0, 0);
            this.attendanceLayout.Name = "attendanceLayout";
            this.attendanceLayout.RowCount = 2;
            this.attendanceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.attendanceLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.attendanceLayout.Size = new System.Drawing.Size(200, 100);
            this.attendanceLayout.TabIndex = 0;
            // 
            // attendanceTitle
            // 
            this.attendanceTitle.Location = new System.Drawing.Point(3, 3);
            this.attendanceTitle.Name = "attendanceTitle";
            this.attendanceTitle.Size = new System.Drawing.Size(78, 18);
            this.attendanceTitle.TabIndex = 0;
            this.attendanceTitle.Text = "Recent Attendance";
            // 
            // leaveTitle
            // 
            this.leaveTitle.Location = new System.Drawing.Point(87, 3);
            this.leaveTitle.Name = "leaveTitle";
            this.leaveTitle.Size = new System.Drawing.Size(100, 18);
            this.leaveTitle.TabIndex = 1;
            this.leaveTitle.Text = "Leave Applications";
            // 
            // attendance
            // 
            this.attendance.Dock = System.Windows.Forms.DockStyle.Fill;
            this.attendance.Location = new System.Drawing.Point(3, 30);
            // 
            // 
            // 
            this.attendance.MasterTemplate.AllowAddNewRow = false;
            this.attendance.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.attendance.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.attendance.Name = "attendance";
            this.attendance.ReadOnly = true;
            this.attendance.ShowGroupPanel = false;
            this.attendance.Size = new System.Drawing.Size(78, 67);
            this.attendance.TabIndex = 2;
            // 
            // leave
            // 
            this.leave.Dock = System.Windows.Forms.DockStyle.Fill;
            this.leave.Location = new System.Drawing.Point(87, 30);
            // 
            // 
            // 
            this.leave.MasterTemplate.AllowAddNewRow = false;
            this.leave.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.leave.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.leave.Name = "leave";
            this.leave.ReadOnly = true;
            this.leave.ShowGroupPanel = false;
            this.leave.Size = new System.Drawing.Size(110, 67);
            this.leave.TabIndex = 3;
            // 
            // documentsPage
            // 
            this.documentsPage.Controls.Add(this.documentLayout);
            this.documentsPage.ItemSize = new System.Drawing.SizeF(122F, 28F);
            this.documentsPage.Location = new System.Drawing.Point(0, 0);
            this.documentsPage.Name = "documentsPage";
            this.documentsPage.Size = new System.Drawing.Size(200, 100);
            this.documentsPage.Text = "Payroll & Documents";
            // 
            // documentLayout
            // 
            this.documentLayout.ColumnCount = 1;
            this.documentLayout.Controls.Add(this.payrollTitle, 0, 0);
            this.documentLayout.Controls.Add(this.payroll, 0, 1);
            this.documentLayout.Controls.Add(this.documentsTitle, 0, 2);
            this.documentLayout.Controls.Add(this.documents, 0, 3);
            this.documentLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.documentLayout.Location = new System.Drawing.Point(0, 0);
            this.documentLayout.Name = "documentLayout";
            this.documentLayout.RowCount = 4;
            this.documentLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.documentLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 67F));
            this.documentLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.documentLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.documentLayout.Size = new System.Drawing.Size(200, 100);
            this.documentLayout.TabIndex = 0;
            // 
            // payrollTitle
            // 
            this.payrollTitle.Location = new System.Drawing.Point(3, 3);
            this.payrollTitle.Name = "payrollTitle";
            this.payrollTitle.Size = new System.Drawing.Size(100, 18);
            this.payrollTitle.TabIndex = 0;
            this.payrollTitle.Text = "Payroll Snapshot";
            // 
            // payroll
            // 
            this.payroll.Dock = System.Windows.Forms.DockStyle.Fill;
            this.payroll.Location = new System.Drawing.Point(3, 30);
            this.payroll.Multiline = true;
            this.payroll.Name = "payroll";
            this.payroll.ReadOnly = true;
            // 
            // 
            // 
            this.payroll.RootElement.StretchVertically = true;
            this.payroll.Size = new System.Drawing.Size(240, 61);
            this.payroll.TabIndex = 1;
            // 
            // documentsTitle
            // 
            this.documentsTitle.Location = new System.Drawing.Point(3, 97);
            this.documentsTitle.Name = "documentsTitle";
            this.documentsTitle.Size = new System.Drawing.Size(100, 18);
            this.documentsTitle.TabIndex = 2;
            this.documentsTitle.Text = "Document Snapshot";
            // 
            // documents
            // 
            this.documents.Dock = System.Windows.Forms.DockStyle.Fill;
            this.documents.Location = new System.Drawing.Point(3, 124);
            // 
            // 
            // 
            this.documents.MasterTemplate.AllowAddNewRow = false;
            this.documents.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.documents.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.documents.Name = "documents";
            this.documents.ReadOnly = true;
            this.documents.ShowGroupPanel = false;
            this.documents.Size = new System.Drawing.Size(240, 1);
            this.documents.TabIndex = 3;
            // 
            // activityPage
            // 
            this.activityPage.Controls.Add(this.activityLayout);
            this.activityPage.ItemSize = new System.Drawing.SizeF(137F, 28F);
            this.activityPage.Location = new System.Drawing.Point(0, 0);
            this.activityPage.Name = "activityPage";
            this.activityPage.Size = new System.Drawing.Size(200, 100);
            this.activityPage.Text = "Timeline & Performance";
            // 
            // activityLayout
            // 
            this.activityLayout.ColumnCount = 2;
            this.activityLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 52F));
            this.activityLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 48F));
            this.activityLayout.Controls.Add(this.timelineTitle, 0, 0);
            this.activityLayout.Controls.Add(this.performanceTitle, 1, 0);
            this.activityLayout.Controls.Add(this.timeline, 0, 1);
            this.activityLayout.Controls.Add(this.performance, 1, 1);
            this.activityLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.activityLayout.Location = new System.Drawing.Point(0, 0);
            this.activityLayout.Name = "activityLayout";
            this.activityLayout.RowCount = 2;
            this.activityLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.activityLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.activityLayout.Size = new System.Drawing.Size(200, 100);
            this.activityLayout.TabIndex = 0;
            // 
            // timelineTitle
            // 
            this.timelineTitle.Location = new System.Drawing.Point(3, 3);
            this.timelineTitle.Name = "timelineTitle";
            this.timelineTitle.Size = new System.Drawing.Size(98, 18);
            this.timelineTitle.TabIndex = 0;
            this.timelineTitle.Text = "Faculty 360 Timeline";
            // 
            // performanceTitle
            // 
            this.performanceTitle.Location = new System.Drawing.Point(107, 3);
            this.performanceTitle.Name = "performanceTitle";
            this.performanceTitle.Size = new System.Drawing.Size(90, 18);
            this.performanceTitle.TabIndex = 1;
            this.performanceTitle.Text = "Performance Records";
            // 
            // timeline
            // 
            this.timeline.Dock = System.Windows.Forms.DockStyle.Fill;
            this.timeline.Location = new System.Drawing.Point(3, 30);
            // 
            // 
            // 
            this.timeline.MasterTemplate.AllowAddNewRow = false;
            this.timeline.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.timeline.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.timeline.Name = "timeline";
            this.timeline.ReadOnly = true;
            this.timeline.ShowGroupPanel = false;
            this.timeline.Size = new System.Drawing.Size(98, 67);
            this.timeline.TabIndex = 2;
            // 
            // performance
            // 
            this.performance.Dock = System.Windows.Forms.DockStyle.Fill;
            this.performance.Location = new System.Drawing.Point(107, 30);
            // 
            // 
            // 
            this.performance.MasterTemplate.AllowAddNewRow = false;
            this.performance.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.performance.MasterTemplate.ViewDefinition = tableViewDefinition5;
            this.performance.Name = "performance";
            this.performance.ReadOnly = true;
            this.performance.ShowGroupPanel = false;
            this.performance.Size = new System.Drawing.Size(90, 67);
            this.performance.TabIndex = 3;
            // 
            // FacultyHRMProfile360
            // 
            this.ClientSize = new System.Drawing.Size(1080, 645);
            this.Controls.Add(this.tabs);
            this.Controls.Add(this.metrics);
            this.Controls.Add(this.feedback);
            this.Controls.Add(this.header);
            this.MinimumSize = new System.Drawing.Size(780, 510);
            this.Name = "FacultyHRMProfile360";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Faculty HRM Profile 360";
            this.header.ResumeLayout(false);
            this.header.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.faculty)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.load)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.metrics)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).EndInit();
            this.tabs.ResumeLayout(false);
            this.profilePage.ResumeLayout(false);
            this.profileLayout.ResumeLayout(false);
            this.profileLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.identityTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.rolesTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.identity)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.roles)).EndInit();
            this.attendancePage.ResumeLayout(false);
            this.attendanceLayout.ResumeLayout(false);
            this.attendanceLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.attendanceTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.leaveTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendance.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.attendance)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.leave.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.leave)).EndInit();
            this.documentsPage.ResumeLayout(false);
            this.documentLayout.ResumeLayout(false);
            this.documentLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.payrollTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.payroll)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.documentsTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.documents.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.documents)).EndInit();
            this.activityPage.ResumeLayout(false);
            this.activityLayout.ResumeLayout(false);
            this.activityLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.timelineTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.performanceTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.timeline.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.timeline)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.performance.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.performance)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);
            this.PerformLayout();

    }

    private FlowLayoutPanel header;
    private RadLabel heading;
    private RadPageView tabs;
    private RadPageViewPage profilePage;
    private TableLayoutPanel profileLayout;
    private RadLabel identityTitle;
    private RadLabel rolesTitle;
    private RadPageViewPage attendancePage;
    private TableLayoutPanel attendanceLayout;
    private RadLabel attendanceTitle;
    private RadLabel leaveTitle;
    private RadPageViewPage documentsPage;
    private TableLayoutPanel documentLayout;
    private RadLabel payrollTitle;
    private RadLabel documentsTitle;
    private RadPageViewPage activityPage;
    private TableLayoutPanel activityLayout;
    private RadLabel timelineTitle;
    private RadLabel performanceTitle;
}
