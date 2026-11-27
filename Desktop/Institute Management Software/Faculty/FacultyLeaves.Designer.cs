using Telerik.WinControls.UI;

namespace Institute_Management_Software;

public sealed partial class FacultyLeaves
{
    private RadPageView tabs = null!;
    private FlowLayoutPanel holidayEditor = null!;
    private RadDateTimePicker holidayDate = null!;
    private RadTextBox holidayTitle = null!, holidayType = null!, holidayApplies = null!, holidayRemarks = null!;
    private RadPageViewPage approvalsPage = null!, holidayPage = null!;
    private FlowLayoutPanel filters = null!;
    private TableLayoutPanel applicationPane = null!;
    private RadTextBox search = null!;
    private RadDropDownList statusFilter = null!, department = null!, designation = null!, leaveType = null!, year = null!, sort = null!, pageSize = null!;
    private RadDateTimePicker from = null!, to = null!;
    private RadButton apply = null!, previous = null!, next = null!, reviewButton = null!, refresh = null!;
    private RadGridView grid = null!, review = null!, overlaps = null!, holidays = null!;
    private RadLabel footer = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.RadListDataItem radListDataItem1 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem2 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem3 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem4 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem5 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem6 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem7 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem8 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem9 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem10 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.RadListDataItem radListDataItem11 = new Telerik.WinControls.UI.RadListDataItem();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn1 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.tabs = new Telerik.WinControls.UI.RadPageView();
            this.applications = new Telerik.WinControls.UI.RadPageViewPage();
            this.approvalsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.holidayPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.filters = new System.Windows.Forms.FlowLayoutPanel();
            this.search = new Telerik.WinControls.UI.RadTextBox();
            this.statusFilter = new Telerik.WinControls.UI.RadDropDownList();
            this.department = new Telerik.WinControls.UI.RadDropDownList();
            this.designation = new Telerik.WinControls.UI.RadDropDownList();
            this.leaveType = new Telerik.WinControls.UI.RadDropDownList();
            this.year = new Telerik.WinControls.UI.RadDropDownList();
            this.fromLabel = new Telerik.WinControls.UI.RadLabel();
            this.from = new Telerik.WinControls.UI.RadDateTimePicker();
            this.toLabel = new Telerik.WinControls.UI.RadLabel();
            this.to = new Telerik.WinControls.UI.RadDateTimePicker();
            this.sort = new Telerik.WinControls.UI.RadDropDownList();
            this.pageSize = new Telerik.WinControls.UI.RadDropDownList();
            this.apply = new Telerik.WinControls.UI.RadButton();
            this.reset = new Telerik.WinControls.UI.RadButton();
            this.body = new System.Windows.Forms.Panel();
            this.applicationPane = new System.Windows.Forms.TableLayoutPanel();
            this.grid = new Telerik.WinControls.UI.RadGridView();
            this.reviewTitle = new Telerik.WinControls.UI.RadLabel();
            this.overlapsTitle = new Telerik.WinControls.UI.RadLabel();
            this.review = new Telerik.WinControls.UI.RadGridView();
            this.overlaps = new Telerik.WinControls.UI.RadGridView();
            this.holidays = new Telerik.WinControls.UI.RadGridView();
            this.actions = new System.Windows.Forms.FlowLayoutPanel();
            this.previous = new Telerik.WinControls.UI.RadButton();
            this.next = new Telerik.WinControls.UI.RadButton();
            this.reviewButton = new Telerik.WinControls.UI.RadButton();
            this.refresh = new Telerik.WinControls.UI.RadButton();
            this.footer = new Telerik.WinControls.UI.RadLabel();
            this.layout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).BeginInit();
            this.tabs.SuspendLayout();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusFilter)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.department)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.designation)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.leaveType)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.fromLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.from)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.toLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.to)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sort)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.pageSize)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.apply)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reset)).BeginInit();
            this.body.SuspendLayout();
            this.applicationPane.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.grid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.grid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reviewTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.overlapsTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.review)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.review.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.overlaps)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.overlaps.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidays)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidays.MasterTemplate)).BeginInit();
            this.actions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.previous)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.next)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reviewButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.footer)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            //
            // layout
            //
            this.layout.ColumnCount = 1;
            this.layout.Controls.Add(this.heading, 0, 0);
            this.layout.Controls.Add(this.tabs, 0, 1);
            holidayEditor = new FlowLayoutPanel();
            var holidayDateLabel = new RadLabel();
            var holidayTitleLabel = new RadLabel();
            var holidayTypeLabel = new RadLabel();
            var holidayAppliesLabel = new RadLabel();
            var holidayRemarksLabel = new RadLabel();
            holidayDate = new RadDateTimePicker();
            holidayTitle = new RadTextBox();
            holidayType = new RadTextBox();
            holidayApplies = new RadTextBox();
            holidayRemarks = new RadTextBox();
            var saveHoliday = new RadButton();
            holidayEditor.Dock = DockStyle.Fill;
            holidayEditor.Visible = false;
            holidayDateLabel.Text = "Holiday date";
            holidayDate.AccessibleName = "Holiday date";
            holidayDate.Width = 100;
            holidayDate.Format = DateTimePickerFormat.Short;
            holidayDate.NullText = "Select date";
            holidayTitleLabel.Text = "Title";
            holidayTitle.AccessibleName = "Holiday title";
            holidayTitle.Width = 190;
            holidayTitle.MaxLength = 120;
            holidayTypeLabel.Text = "Holiday type";
            holidayType.AccessibleName = "Holiday type";
            holidayType.Width = 125;
            holidayType.MaxLength = 45;
            holidayType.Text = "Holiday";
            holidayAppliesLabel.Text = "Applies to";
            holidayApplies.AccessibleName = "Applies to";
            holidayApplies.Width = 140;
            holidayApplies.MaxLength = 80;
            holidayApplies.Text = "All Faculty";
            holidayRemarksLabel.Text = "Remarks";
            holidayRemarks.AccessibleName = "Holiday remarks";
            holidayRemarks.Width = 170;
            holidayRemarks.MaxLength = 250;
            saveHoliday.Text = "Save Holiday";
            saveHoliday.Width = 103;
            saveHoliday.Click += SaveHolidayClick;
            holidayEditor.Controls.Add(holidayDateLabel);
            holidayEditor.Controls.Add(holidayDate);
            holidayEditor.Controls.Add(holidayTitleLabel);
            holidayEditor.Controls.Add(holidayTitle);
            holidayEditor.Controls.Add(holidayTypeLabel);
            holidayEditor.Controls.Add(holidayType);
            holidayEditor.Controls.Add(holidayAppliesLabel);
            holidayEditor.Controls.Add(holidayApplies);
            holidayEditor.Controls.Add(holidayRemarksLabel);
            holidayEditor.Controls.Add(holidayRemarks);
            holidayEditor.Controls.Add(saveHoliday);
            var filterArea = new Panel();
            filterArea.Dock = DockStyle.Fill;
            filterArea.Controls.Add(this.filters);
            filterArea.Controls.Add(holidayEditor);
            this.layout.Controls.Add(filterArea, 0, 2);
            this.layout.Controls.Add(this.body, 0, 3);
            this.layout.Controls.Add(this.actions, 0, 4);
            this.layout.Controls.Add(this.footer, 0, 5);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Name = "layout";
            this.layout.Padding = new System.Windows.Forms.Padding(8);
            this.layout.RowCount = 6;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 71F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.layout.Size = new System.Drawing.Size(1175, 675);
            this.layout.TabIndex = 0;
            //
            // heading
            //
            this.heading.Font = new System.Drawing.Font("Segoe UI", 14F, System.Drawing.FontStyle.Bold);
            this.heading.Location = new System.Drawing.Point(11, 11);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(100, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Faculty Leave Management";
            //
            // tabs
            //
            this.tabs.Controls.Add(this.applications);
            this.tabs.Controls.Add(this.approvalsPage);
            this.tabs.Controls.Add(this.holidayPage);
            this.tabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.tabs.Location = new System.Drawing.Point(11, 45);
            this.tabs.Name = "tabs";
            this.tabs.SelectedPage = this.applications;
            this.tabs.Size = new System.Drawing.Size(1153, 30);
            this.tabs.TabIndex = 1;
            //
            // applications
            //
            this.applications.ItemSize = new System.Drawing.SizeF(78F, 28F);
            this.applications.Location = new System.Drawing.Point(10, 37);
            this.applications.Name = "applications";
            this.applications.Size = new System.Drawing.Size(1132, 0);
            this.applications.Text = "Applications";
            //
            // approvalsPage
            //
            this.approvalsPage.ItemSize = new System.Drawing.SizeF(66F, 28F);
            this.approvalsPage.Location = new System.Drawing.Point(0, 0);
            this.approvalsPage.Name = "approvalsPage";
            this.approvalsPage.Size = new System.Drawing.Size(200, 100);
            this.approvalsPage.Text = "Approvals";
            //
            // holidayPage
            //
            this.holidayPage.ItemSize = new System.Drawing.SizeF(59F, 28F);
            this.holidayPage.Location = new System.Drawing.Point(0, 0);
            this.holidayPage.Name = "holidayPage";
            this.holidayPage.Size = new System.Drawing.Size(200, 100);
            this.holidayPage.Text = "Holidays";
            //
            // filters
            //
            this.filters.Controls.Add(this.search);
            this.filters.Controls.Add(this.statusFilter);
            this.filters.Controls.Add(this.department);
            this.filters.Controls.Add(this.designation);
            this.filters.Controls.Add(this.leaveType);
            this.filters.Controls.Add(this.year);
            this.filters.Controls.Add(this.fromLabel);
            this.filters.Controls.Add(this.from);
            this.filters.Controls.Add(this.toLabel);
            this.filters.Controls.Add(this.to);
            this.filters.Controls.Add(this.sort);
            this.filters.Controls.Add(this.pageSize);
            this.filters.Controls.Add(this.apply);
            this.filters.Controls.Add(this.reset);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(11, 81);
            this.filters.Name = "filters";
            this.filters.Size = new System.Drawing.Size(1153, 65);
            this.filters.TabIndex = 2;
            //
            // search
            //
            this.search.AccessibleName = "Search applications";
            this.search.Location = new System.Drawing.Point(3, 3);
            this.search.MaxLength = 200;
            this.search.Name = "search";
            this.search.NullText = "Faculty, ID or reason";
            this.search.Size = new System.Drawing.Size(163, 20);
            this.search.TabIndex = 0;
            //
            // statusFilter
            //
            this.statusFilter.AccessibleName = "Status";
            this.statusFilter.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem1.Selected = true;
            radListDataItem1.Text = "All Statuses";
            radListDataItem2.Text = "Pending";
            radListDataItem3.Text = "Approved";
            radListDataItem4.Text = "Rejected";
            radListDataItem5.Text = "Cancelled";
            this.statusFilter.Items.Add(radListDataItem1);
            this.statusFilter.Items.Add(radListDataItem2);
            this.statusFilter.Items.Add(radListDataItem3);
            this.statusFilter.Items.Add(radListDataItem4);
            this.statusFilter.Items.Add(radListDataItem5);
            this.statusFilter.Location = new System.Drawing.Point(172, 3);
            this.statusFilter.Name = "statusFilter";
            this.statusFilter.Size = new System.Drawing.Size(107, 20);
            this.statusFilter.TabIndex = 1;
            this.statusFilter.Text = "All Statuses";
            //
            // department
            //
            this.department.AccessibleName = "Department";
            this.department.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.department.Location = new System.Drawing.Point(285, 3);
            this.department.Name = "department";
            this.department.Size = new System.Drawing.Size(126, 20);
            this.department.TabIndex = 2;
            //
            // designation
            //
            this.designation.AccessibleName = "Designation";
            this.designation.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.designation.Location = new System.Drawing.Point(417, 3);
            this.designation.Name = "designation";
            this.designation.Size = new System.Drawing.Size(126, 20);
            this.designation.TabIndex = 3;
            //
            // leaveType
            //
            this.leaveType.AccessibleName = "Leave type";
            this.leaveType.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.leaveType.Location = new System.Drawing.Point(549, 3);
            this.leaveType.Name = "leaveType";
            this.leaveType.Size = new System.Drawing.Size(116, 20);
            this.leaveType.TabIndex = 4;
            //
            // year
            //
            this.year.AccessibleName = "Academic year";
            this.year.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.year.Location = new System.Drawing.Point(671, 3);
            this.year.Name = "year";
            this.year.Size = new System.Drawing.Size(123, 20);
            this.year.TabIndex = 5;
            //
            // fromLabel
            //
            this.fromLabel.Location = new System.Drawing.Point(800, 3);
            this.fromLabel.Name = "fromLabel";
            this.fromLabel.Size = new System.Drawing.Size(32, 18);
            this.fromLabel.TabIndex = 6;
            this.fromLabel.Text = "From";
            //
            // from
            //
            this.from.AccessibleName = "From date";
            this.from.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.from.Location = new System.Drawing.Point(838, 3);
            this.from.Name = "from";
            this.from.NullText = "Any date";
            this.from.Size = new System.Drawing.Size(95, 20);
            this.from.TabIndex = 7;
            this.from.TabStop = false;
            this.from.Value = new System.DateTime(((long)(0)));
            //
            // toLabel
            //
            this.toLabel.Location = new System.Drawing.Point(939, 3);
            this.toLabel.Name = "toLabel";
            this.toLabel.Size = new System.Drawing.Size(19, 18);
            this.toLabel.TabIndex = 8;
            this.toLabel.Text = "To";
            //
            // to
            //
            this.to.AccessibleName = "To date";
            this.to.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.to.Location = new System.Drawing.Point(964, 3);
            this.to.Name = "to";
            this.to.NullText = "Any date";
            this.to.Size = new System.Drawing.Size(95, 20);
            this.to.TabIndex = 9;
            this.to.TabStop = false;
            this.to.Value = new System.DateTime(((long)(0)));
            //
            // sort
            //
            this.sort.AccessibleName = "Sort";
            this.sort.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem6.Selected = true;
            radListDataItem6.Text = "Most recent";
            radListDataItem7.Text = "Leave start date";
            radListDataItem8.Text = "Faculty name";
            this.sort.Items.Add(radListDataItem6);
            this.sort.Items.Add(radListDataItem7);
            this.sort.Items.Add(radListDataItem8);
            this.sort.Location = new System.Drawing.Point(3, 29);
            this.sort.Name = "sort";
            this.sort.Size = new System.Drawing.Size(110, 20);
            this.sort.TabIndex = 10;
            this.sort.Text = "Most recent";
            //
            // pageSize
            //
            this.pageSize.AccessibleName = "Rows per page";
            this.pageSize.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            radListDataItem9.Selected = true;
            radListDataItem9.Text = "10 rows";
            radListDataItem10.Text = "25 rows";
            radListDataItem11.Text = "50 rows";
            this.pageSize.Items.Add(radListDataItem9);
            this.pageSize.Items.Add(radListDataItem10);
            this.pageSize.Items.Add(radListDataItem11);
            this.pageSize.Location = new System.Drawing.Point(119, 29);
            this.pageSize.Name = "pageSize";
            this.pageSize.Size = new System.Drawing.Size(70, 20);
            this.pageSize.TabIndex = 11;
            this.pageSize.Text = "10 rows";
            //
            // apply
            //
            this.apply.Location = new System.Drawing.Point(195, 29);
            this.apply.Name = "apply";
            this.apply.Size = new System.Drawing.Size(92, 24);
            this.apply.TabIndex = 12;
            this.apply.Text = "Apply filters";
            //
            // reset
            //
            this.reset.Location = new System.Drawing.Point(293, 29);
            this.reset.Name = "reset";
            this.reset.Size = new System.Drawing.Size(64, 24);
            this.reset.TabIndex = 13;
            this.reset.Text = "Reset";
            //
            // body
            //
            this.body.Controls.Add(this.applicationPane);
            this.body.Controls.Add(this.holidays);
            this.body.Dock = System.Windows.Forms.DockStyle.Fill;
            this.body.Location = new System.Drawing.Point(11, 152);
            this.body.Name = "body";
            this.body.Size = new System.Drawing.Size(1153, 451);
            this.body.TabIndex = 3;
            //
            // applicationPane
            //
            this.applicationPane.ColumnCount = 2;
            this.applicationPane.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 56F));
            this.applicationPane.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 44F));
            this.applicationPane.Controls.Add(this.grid, 0, 0);
            this.applicationPane.Controls.Add(this.reviewTitle, 0, 1);
            this.applicationPane.Controls.Add(this.overlapsTitle, 1, 1);
            this.applicationPane.Controls.Add(this.review, 0, 2);
            this.applicationPane.Controls.Add(this.overlaps, 1, 2);
            this.applicationPane.Dock = System.Windows.Forms.DockStyle.Fill;
            this.applicationPane.Location = new System.Drawing.Point(0, 0);
            this.applicationPane.Name = "applicationPane";
            this.applicationPane.RowCount = 3;
            this.applicationPane.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 65F));
            this.applicationPane.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.applicationPane.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 35F));
            this.applicationPane.Size = new System.Drawing.Size(1153, 451);
            this.applicationPane.TabIndex = 0;
            //
            // grid
            //
            this.applicationPane.SetColumnSpan(this.grid, 2);
            this.grid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.grid.Location = new System.Drawing.Point(3, 3);
            //
            //
            //
            this.grid.MasterTemplate.AllowAddNewRow = false;
            this.grid.MasterTemplate.AutoGenerateColumns = false;
            this.grid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "FacultyName";
            gridViewTextBoxColumn1.HeaderText = "FacultyName";
            gridViewTextBoxColumn1.Name = "FacultyName";
            gridViewTextBoxColumn1.Width = 126;
            gridViewTextBoxColumn2.FieldName = "LeaveType";
            gridViewTextBoxColumn2.HeaderText = "LeaveType";
            gridViewTextBoxColumn2.Name = "LeaveType";
            gridViewTextBoxColumn2.Width = 126;
            gridViewTextBoxColumn3.FieldName = "FromDate";
            gridViewTextBoxColumn3.HeaderText = "FromDate";
            gridViewTextBoxColumn3.Name = "FromDate";
            gridViewTextBoxColumn3.Width = 126;
            gridViewTextBoxColumn4.FieldName = "ToDate";
            gridViewTextBoxColumn4.HeaderText = "ToDate";
            gridViewTextBoxColumn4.Name = "ToDate";
            gridViewTextBoxColumn4.Width = 126;
            gridViewDecimalColumn1.FieldName = "TotalDays";
            gridViewDecimalColumn1.HeaderText = "TotalDays";
            gridViewDecimalColumn1.Name = "TotalDays";
            gridViewDecimalColumn1.Width = 126;
            gridViewTextBoxColumn5.FieldName = "SessionMode";
            gridViewTextBoxColumn5.HeaderText = "SessionMode";
            gridViewTextBoxColumn5.Name = "SessionMode";
            gridViewTextBoxColumn5.Width = 126;
            gridViewTextBoxColumn6.FieldName = "Status";
            gridViewTextBoxColumn6.HeaderText = "Status";
            gridViewTextBoxColumn6.Name = "Status";
            gridViewTextBoxColumn6.Width = 126;
            gridViewTextBoxColumn7.FieldName = "Reason";
            gridViewTextBoxColumn7.HeaderText = "Reason";
            gridViewTextBoxColumn7.Name = "Reason";
            gridViewTextBoxColumn7.Width = 126;
            gridViewTextBoxColumn8.FieldName = "Revision";
            gridViewTextBoxColumn8.HeaderText = "Revision";
            gridViewTextBoxColumn8.Name = "Revision";
            gridViewTextBoxColumn8.Width = 126;
            this.grid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4,
            gridViewDecimalColumn1,
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6,
            gridViewTextBoxColumn7,
            gridViewTextBoxColumn8});
            this.grid.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.grid.Name = "grid";
            this.grid.ReadOnly = true;
            this.grid.ShowGroupPanel = false;
            this.grid.Size = new System.Drawing.Size(1147, 270);
            this.grid.TabIndex = 0;
            //
            // reviewTitle
            //
            this.reviewTitle.Location = new System.Drawing.Point(3, 279);
            this.reviewTitle.Name = "reviewTitle";
            this.reviewTitle.Size = new System.Drawing.Size(112, 18);
            this.reviewTitle.TabIndex = 1;
            this.reviewTitle.Text = "Request audit history";
            //
            // overlapsTitle
            //
            this.overlapsTitle.Location = new System.Drawing.Point(648, 279);
            this.overlapsTitle.Name = "overlapsTitle";
            this.overlapsTitle.Size = new System.Drawing.Size(111, 18);
            this.overlapsTitle.TabIndex = 2;
            this.overlapsTitle.Text = "Department overlaps";
            //
            // review
            //
            this.review.Dock = System.Windows.Forms.DockStyle.Fill;
            this.review.Location = new System.Drawing.Point(3, 305);
            //
            //
            //
            this.review.MasterTemplate.AllowAddNewRow = false;
            this.review.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.review.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.review.Name = "review";
            this.review.ReadOnly = true;
            this.review.ShowGroupPanel = false;
            this.review.Size = new System.Drawing.Size(639, 143);
            this.review.TabIndex = 3;
            //
            // overlaps
            //
            this.overlaps.Dock = System.Windows.Forms.DockStyle.Fill;
            this.overlaps.Location = new System.Drawing.Point(648, 305);
            //
            //
            //
            this.overlaps.MasterTemplate.AllowAddNewRow = false;
            this.overlaps.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.overlaps.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.overlaps.Name = "overlaps";
            this.overlaps.ReadOnly = true;
            this.overlaps.ShowGroupPanel = false;
            this.overlaps.Size = new System.Drawing.Size(502, 143);
            this.overlaps.TabIndex = 4;
            //
            // holidays
            //
            this.holidays.Dock = System.Windows.Forms.DockStyle.Fill;
            this.holidays.Location = new System.Drawing.Point(0, 0);
            //
            //
            //
            this.holidays.MasterTemplate.AllowAddNewRow = false;
            this.holidays.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.holidays.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.holidays.Name = "holidays";
            this.holidays.ReadOnly = true;
            this.holidays.ShowGroupPanel = false;
            this.holidays.Size = new System.Drawing.Size(1153, 451);
            this.holidays.TabIndex = 1;
            this.holidays.Visible = false;
            //
            // actions
            //
            this.actions.Controls.Add(this.previous);
            this.actions.Controls.Add(this.next);
            this.actions.Controls.Add(this.reviewButton);
            this.actions.Controls.Add(this.refresh);
            this.actions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.actions.Location = new System.Drawing.Point(11, 609);
            this.actions.Name = "actions";
            this.actions.Size = new System.Drawing.Size(1153, 28);
            this.actions.TabIndex = 4;
            //
            // previous
            //
            this.previous.Enabled = false;
            this.previous.Location = new System.Drawing.Point(3, 3);
            this.previous.Name = "previous";
            this.previous.Size = new System.Drawing.Size(77, 24);
            this.previous.TabIndex = 0;
            this.previous.Text = "Previous";
            //
            // next
            //
            this.next.Enabled = false;
            this.next.Location = new System.Drawing.Point(86, 3);
            this.next.Name = "next";
            this.next.Size = new System.Drawing.Size(68, 24);
            this.next.TabIndex = 1;
            this.next.Text = "Next";
            //
            // reviewButton
            //
            this.reviewButton.Enabled = false;
            this.reviewButton.Location = new System.Drawing.Point(160, 3);
            this.reviewButton.Name = "reviewButton";
            this.reviewButton.Size = new System.Drawing.Size(150, 24);
            this.reviewButton.TabIndex = 2;
            this.reviewButton.Text = "Review selected request";
            //
            // refresh
            //
            this.refresh.Location = new System.Drawing.Point(316, 3);
            this.refresh.Name = "refresh";
            this.refresh.Size = new System.Drawing.Size(72, 24);
            this.refresh.TabIndex = 3;
            this.refresh.Text = "Refresh";
            //
            // footer
            //
            this.footer.Dock = System.Windows.Forms.DockStyle.Fill;
            this.footer.Location = new System.Drawing.Point(11, 643);
            this.footer.Name = "footer";
            this.footer.Size = new System.Drawing.Size(160, 18);
            this.footer.TabIndex = 5;
            this.footer.Text = "Loading faculty leave records…";
            //
            // FacultyLeaves
            //
            this.ClientSize = new System.Drawing.Size(1175, 675);
            this.Controls.Add(this.layout);
            this.MinimumSize = new System.Drawing.Size(895, 590);
            this.Name = "FacultyLeaves";
            //
            //
            //
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Faculty Leave Management";
            this.layout.ResumeLayout(false);
            this.layout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).EndInit();
            this.tabs.ResumeLayout(false);
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusFilter)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.department)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.designation)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.leaveType)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.fromLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.from)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.toLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.to)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sort)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.pageSize)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.apply)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reset)).EndInit();
            this.body.ResumeLayout(false);
            this.applicationPane.ResumeLayout(false);
            this.applicationPane.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.grid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.grid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reviewTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.overlapsTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.review.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.review)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.overlaps.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.overlaps)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidays.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidays)).EndInit();
            this.actions.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.previous)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.next)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reviewButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.footer)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }

    private TableLayoutPanel layout;
    private RadLabel heading;
    private RadPageViewPage applications;
    private RadLabel fromLabel;
    private RadLabel toLabel;
    private RadButton reset;
    private Panel body;
    private RadLabel reviewTitle;
    private RadLabel overlapsTitle;
    private FlowLayoutPanel actions;
}
