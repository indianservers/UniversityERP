using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class AttendanceAnalysis
{
    private RadDropDownList course = null!, section = null!, year = null!, month = null!;
    private RadDropDownList fromMonth = null!;
    private RadDropDownList toMonth = null!;
    private RadDropDownList model = null!;
    private RadPageViewPage dailyPage = null!;
    private RadPageViewPage studentPage = null!;
    private RadGridView daily = null!;
    private RadLabel appliedScope = null!;
    private RadDropDownList monthRangePreset = null!;
    private RadButton exportCsv = null!, exportPdf = null!, print = null!;
    private RadTextBox dailySearch = null!;
    private RadGridView dailyStudentDetails = null!;
    private RadButton exportDayDetail = null!;
    private RadTextBox studentSearch = null!;
    private RadDropDownList studentBand = null!, studentDensity = null!;
    private RadDropDownList studentClass = null!, studentSection = null!;
    private RadGridView periodDetails = null!;
    private RadLabel status = null!;
    private RadLabel monthDetail = null!;
    private RadButton analyze = null!;
    private RadButton export = null!;
    private RadButton exportDetail = null!;
    private RadGridView summary = null!, students = null!;
    private RadTextBox overviewSearch = null!;
    private RadDropDownList overviewSort = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.filters = new System.Windows.Forms.TableLayoutPanel();
            this.courseLabel = new Telerik.WinControls.UI.RadLabel();
            this.course = new Telerik.WinControls.UI.RadDropDownList();
            this.sectionLabel = new Telerik.WinControls.UI.RadLabel();
            this.section = new Telerik.WinControls.UI.RadDropDownList();
            this.yearLabel = new Telerik.WinControls.UI.RadLabel();
            this.year = new Telerik.WinControls.UI.RadDropDownList();
            this.monthLabel = new Telerik.WinControls.UI.RadLabel();
            this.month = new Telerik.WinControls.UI.RadDropDownList();
            this.modelLabel = new Telerik.WinControls.UI.RadLabel();
            this.model = new Telerik.WinControls.UI.RadDropDownList();
            this.fromMonthLabel = new Telerik.WinControls.UI.RadLabel();
            this.fromMonth = new Telerik.WinControls.UI.RadDropDownList();
            this.toMonthLabel = new Telerik.WinControls.UI.RadLabel();
            this.toMonth = new Telerik.WinControls.UI.RadDropDownList();
            this.actions = new System.Windows.Forms.FlowLayoutPanel();
            this.analyze = new Telerik.WinControls.UI.RadButton();
            this.export = new Telerik.WinControls.UI.RadButton();
            this.exportDetail = new Telerik.WinControls.UI.RadButton();
            this.status = new Telerik.WinControls.UI.RadLabel();
            this.tabs = new Telerik.WinControls.UI.RadPageView();
            this.overview = new Telerik.WinControls.UI.RadPageViewPage();
            this.summary = new Telerik.WinControls.UI.RadGridView();
            FlowLayoutPanel overviewTools = new FlowLayoutPanel();
            this.overviewSearch = new RadTextBox();
            this.overviewSort = new RadDropDownList();
            this.studentPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.students = new Telerik.WinControls.UI.RadGridView();
            this.periodDetails = new Telerik.WinControls.UI.RadGridView();
            this.monthDetail = new Telerik.WinControls.UI.RadLabel();
            this.dailyPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.daily = new Telerik.WinControls.UI.RadGridView();
            this.appliedScope = new RadLabel();
            this.monthRangePreset = new RadDropDownList();
            this.exportCsv = new RadButton();
            this.exportPdf = new RadButton();
            this.print = new RadButton();
            this.dailySearch = new RadTextBox();
            this.dailyStudentDetails = new RadGridView();
            this.exportDayDetail = new RadButton();
            this.studentSearch = new RadTextBox();
            this.studentBand = new RadDropDownList();
            this.studentDensity = new RadDropDownList();
            this.studentClass = new RadDropDownList();
            this.studentSection = new RadDropDownList();
            FlowLayoutPanel studentTools = new FlowLayoutPanel();
            RadButton resetStudentSearch = new RadButton();
            this.layout.SuspendLayout();
            this.filters.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.courseLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.month)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.modelLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.model)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.fromMonthLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.fromMonth)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.toMonthLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.toMonth)).BeginInit();
            this.actions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.analyze)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.export)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportDetail)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).BeginInit();
            this.tabs.SuspendLayout();
            this.overview.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.summary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.summary.MasterTemplate)).BeginInit();
            this.studentPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.students)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.students.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodDetails)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodDetails.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthDetail)).BeginInit();
            this.dailyPage.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.daily)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.daily.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // layout
            // 
            this.layout.ColumnCount = 1;
            this.layout.Controls.Add(this.filters, 0, 0);
            this.layout.Controls.Add(this.actions, 0, 1);
            this.layout.Controls.Add(this.status, 0, 2);
            this.layout.Controls.Add(this.appliedScope, 0, 3);
            this.layout.Controls.Add(this.tabs, 0, 4);
            this.appliedScope.Dock = DockStyle.Fill;
            this.appliedScope.Text = "No attendance report loaded.";
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Name = "layout";
            this.layout.RowCount = 5;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 60F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 33F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.Size = new System.Drawing.Size(960, 560);
            this.layout.TabIndex = 0;
            // 
            // filters
            // 
            this.filters.AutoScroll = true;
            this.filters.ColumnCount = 7;
            this.filters.Controls.Add(this.courseLabel, 0, 0);
            this.filters.Controls.Add(this.course, 0, 1);
            this.filters.Controls.Add(this.sectionLabel, 1, 0);
            this.filters.Controls.Add(this.section, 1, 1);
            this.filters.Controls.Add(this.yearLabel, 2, 0);
            this.filters.Controls.Add(this.year, 2, 1);
            this.filters.Controls.Add(this.monthLabel, 3, 0);
            this.filters.Controls.Add(this.month, 3, 1);
            this.filters.Controls.Add(this.modelLabel, 4, 0);
            this.filters.Controls.Add(this.model, 4, 1);
            this.filters.Controls.Add(this.fromMonthLabel, 5, 0);
            this.filters.Controls.Add(this.fromMonth, 5, 1);
            this.filters.Controls.Add(this.toMonthLabel, 6, 0);
            this.filters.Controls.Add(this.toMonth, 6, 1);
            this.filters.Dock = System.Windows.Forms.DockStyle.Fill;
            this.filters.Location = new System.Drawing.Point(3, 3);
            this.filters.Name = "filters";
            this.filters.Padding = new System.Windows.Forms.Padding(6);
            this.filters.RowCount = 2;
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.filters.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.filters.Size = new System.Drawing.Size(954, 54);
            this.filters.TabIndex = 0;
            // 
            // courseLabel
            // 
            this.courseLabel.Location = new System.Drawing.Point(9, 9);
            this.courseLabel.Name = "courseLabel";
            this.courseLabel.Size = new System.Drawing.Size(100, 16);
            this.courseLabel.TabIndex = 0;
            this.courseLabel.Text = "Class";
            // 
            // course
            // 
            this.course.AccessibleName = "Class";
            this.course.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.course.Location = new System.Drawing.Point(9, 31);
            this.course.Name = "course";
            this.course.Size = new System.Drawing.Size(150, 16);
            this.course.TabIndex = 1;
            // 
            // sectionLabel
            // 
            this.sectionLabel.Location = new System.Drawing.Point(165, 9);
            this.sectionLabel.Name = "sectionLabel";
            this.sectionLabel.Size = new System.Drawing.Size(100, 16);
            this.sectionLabel.TabIndex = 2;
            this.sectionLabel.Text = "Section";
            // 
            // section
            // 
            this.section.AccessibleName = "Section";
            this.section.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.section.Location = new System.Drawing.Point(165, 31);
            this.section.Name = "section";
            this.section.Size = new System.Drawing.Size(125, 16);
            this.section.TabIndex = 3;
            // 
            // yearLabel
            // 
            this.yearLabel.Location = new System.Drawing.Point(296, 9);
            this.yearLabel.Name = "yearLabel";
            this.yearLabel.Size = new System.Drawing.Size(100, 16);
            this.yearLabel.TabIndex = 4;
            this.yearLabel.Text = "Academic year";
            // 
            // year
            // 
            this.year.AccessibleName = "Academic year";
            this.year.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.year.Location = new System.Drawing.Point(296, 31);
            this.year.Name = "year";
            this.year.Size = new System.Drawing.Size(125, 16);
            this.year.TabIndex = 5;
            // 
            // monthLabel
            // 
            this.monthLabel.Location = new System.Drawing.Point(427, 9);
            this.monthLabel.Name = "monthLabel";
            this.monthLabel.Size = new System.Drawing.Size(100, 16);
            this.monthLabel.TabIndex = 6;
            this.monthLabel.Text = "Start month";
            // 
            // month
            // 
            this.month.AccessibleName = "Start month";
            this.month.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.month.Location = new System.Drawing.Point(427, 31);
            this.month.Name = "month";
            this.month.Size = new System.Drawing.Size(140, 16);
            this.month.TabIndex = 7;
            // 
            // modelLabel
            // 
            this.modelLabel.Location = new System.Drawing.Point(573, 9);
            this.modelLabel.Name = "modelLabel";
            this.modelLabel.Size = new System.Drawing.Size(100, 16);
            this.modelLabel.TabIndex = 8;
            this.modelLabel.Text = "Attendance model";
            // 
            // model
            // 
            this.model.AccessibleName = "Attendance model";
            this.model.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.model.Location = new System.Drawing.Point(573, 31);
            this.model.Name = "model";
            this.model.Size = new System.Drawing.Size(150, 16);
            this.model.TabIndex = 9;
            // 
            // fromMonthLabel
            // 
            this.fromMonthLabel.Location = new System.Drawing.Point(729, 9);
            this.fromMonthLabel.Name = "fromMonthLabel";
            this.fromMonthLabel.Size = new System.Drawing.Size(100, 16);
            this.fromMonthLabel.TabIndex = 10;
            this.fromMonthLabel.Text = "From month";
            // 
            // fromMonth
            // 
            this.fromMonth.AccessibleName = "From month";
            this.fromMonth.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.fromMonth.Location = new System.Drawing.Point(729, 31);
            this.fromMonth.Name = "fromMonth";
            this.fromMonth.Size = new System.Drawing.Size(125, 16);
            this.fromMonth.TabIndex = 11;
            // 
            // toMonthLabel
            // 
            this.toMonthLabel.Location = new System.Drawing.Point(860, 9);
            this.toMonthLabel.Name = "toMonthLabel";
            this.toMonthLabel.Size = new System.Drawing.Size(100, 16);
            this.toMonthLabel.TabIndex = 12;
            this.toMonthLabel.Text = "To month";
            // 
            // toMonth
            // 
            this.toMonth.AccessibleName = "To month";
            this.toMonth.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.toMonth.Location = new System.Drawing.Point(860, 31);
            this.toMonth.Name = "toMonth";
            this.toMonth.Size = new System.Drawing.Size(125, 20);
            this.toMonth.TabIndex = 13;
            // 
            // actions
            // 
            this.actions.Controls.Add(this.analyze);
            this.actions.Controls.Add(this.export);
            this.actions.Controls.Add(this.exportDetail);
            this.actions.Controls.Add(this.monthRangePreset);
            this.actions.Controls.Add(this.exportCsv);
            this.actions.Controls.Add(this.exportPdf);
            this.actions.Controls.Add(this.print);
            this.exportCsv.Text = "Export CSV";
            this.exportCsv.Width = 85;
            this.exportCsv.Enabled = false;
            this.exportCsv.Click += this.ExportActiveView;
            this.exportPdf.Text = "Export PDF";
            this.exportPdf.Width = 85;
            this.exportPdf.Enabled = false;
            this.exportPdf.Click += this.ExportActiveView;
            this.print.Text = "Print";
            this.print.Width = 55;
            this.print.Enabled = false;
            this.print.Click += this.ExportActiveView;
            this.monthRangePreset.Width = 178;
            this.monthRangePreset.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.monthRangePreset.AccessibleName = "Month range preset";
            this.monthRangePreset.SelectedValueChanged += this.MonthRangePresetChanged;
            this.actions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.actions.Location = new System.Drawing.Point(3, 63);
            this.actions.Name = "actions";
            this.actions.Size = new System.Drawing.Size(954, 27);
            this.actions.TabIndex = 1;
            // 
            // analyze
            // 
            this.analyze.Enabled = false;
            this.analyze.Location = new System.Drawing.Point(3, 3);
            this.analyze.Name = "analyze";
            this.analyze.Size = new System.Drawing.Size(110, 24);
            this.analyze.TabIndex = 0;
            this.analyze.Text = "Analyze";
            // 
            // export
            // 
            this.export.Enabled = false;
            this.export.Location = new System.Drawing.Point(119, 3);
            this.export.Name = "export";
            this.export.Size = new System.Drawing.Size(130, 24);
            this.export.TabIndex = 1;
            this.export.Text = "Export Main Grid";
            // 
            // exportDetail
            // 
            this.exportDetail.Enabled = false;
            this.exportDetail.Location = new System.Drawing.Point(255, 3);
            this.exportDetail.Name = "exportDetail";
            this.exportDetail.Size = new System.Drawing.Size(135, 24);
            this.exportDetail.TabIndex = 2;
            this.exportDetail.Text = "Export Month Detail";
            // 
            // status
            // 
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(3, 96);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(189, 18);
            this.status.TabIndex = 2;
            this.status.Text = "Loading monthly attendance filters…";
            // 
            // tabs
            // 
            this.tabs.Controls.Add(this.overview);
            this.tabs.Controls.Add(this.dailyPage);
            this.tabs.Controls.Add(this.studentPage);
            this.tabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.tabs.Location = new System.Drawing.Point(3, 126);
            this.tabs.Name = "tabs";
            this.tabs.SelectedPage = this.overview;
            this.tabs.Size = new System.Drawing.Size(954, 431);
            this.tabs.TabIndex = 3;
            // 
            // overview
            // 
            this.overview.Controls.Add(this.summary);
            this.overview.Controls.Add(overviewTools);
            overviewTools.Dock = DockStyle.Top;
            overviewTools.Height = 34;
            overviewTools.WrapContents = false;
            this.overviewSearch.Width = 265;
            this.overviewSearch.NullText = "Filter class, section, working days";
            this.overviewSearch.TextChanged += this.OverviewToolsChanged;
            this.overviewSort.Width = 180;
            this.overviewSort.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.overviewSort.AccessibleName = "Sort classwise summary";
            this.overviewSort.SelectedValueChanged += this.OverviewToolsChanged;
            overviewTools.Controls.Add(this.overviewSearch);
            overviewTools.Controls.Add(this.overviewSort);
            this.overview.ItemSize = new System.Drawing.SizeF(62F, 28F);
            this.overview.Location = new System.Drawing.Point(10, 37);
            this.overview.Name = "overview";
            this.overview.Size = new System.Drawing.Size(933, 383);
            this.overview.Text = "Overview";
            // 
            // summary
            // 
            this.summary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.summary.Location = new System.Drawing.Point(0, 0);
            // 
            // 
            // 
            this.summary.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.summary.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.summary.Name = "summary";
            this.summary.ReadOnly = true;
            this.summary.Size = new System.Drawing.Size(933, 383);
            this.summary.TabIndex = 0;
            // 
            // studentPage
            // 
            this.studentPage.Controls.Add(this.students);
            this.studentPage.Controls.Add(this.periodDetails);
            this.studentPage.Controls.Add(this.monthDetail);
            this.studentPage.Controls.Add(studentTools);
            studentTools.Dock = DockStyle.Top;
            studentTools.Height = 34;
            studentTools.WrapContents = false;
            this.studentSearch.Width = 265;
            this.studentSearch.NullText = "Search name or student ID";
            this.studentSearch.AccessibleName = "Find a student";
            this.studentSearch.TextChanged += this.StudentSearchChanged;
            resetStudentSearch.Text = "Reset filters";
            resetStudentSearch.Width = 105;
            resetStudentSearch.Click += this.ResetStudentSearchClick;
            this.studentClass.Width = 118;
            this.studentClass.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.studentClass.AccessibleName = "Filter students by class";
            this.studentClass.SelectedValueChanged += this.StudentClassChanged;
            this.studentSection.Width = 105;
            this.studentSection.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.studentSection.AccessibleName = "Filter students by section";
            this.studentSection.SelectedValueChanged += this.StudentSearchChanged;
            studentTools.Controls.Add(this.studentClass);
            studentTools.Controls.Add(this.studentSection);
            studentTools.Controls.Add(this.studentSearch);
            this.studentBand.Width = 164;
            this.studentBand.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.studentBand.AccessibleName = "Attendance range";
            this.studentBand.SelectedValueChanged += this.StudentSearchChanged;
            this.studentDensity.Width = 110;
            this.studentDensity.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.studentDensity.AccessibleName = "Row spacing";
            this.studentDensity.SelectedValueChanged += this.StudentDensityChanged;
            studentTools.Controls.Add(this.studentBand);
            studentTools.Controls.Add(resetStudentSearch);
            studentTools.Controls.Add(this.studentDensity);
            this.studentPage.ItemSize = new System.Drawing.SizeF(76F, 28F);
            this.studentPage.Location = new System.Drawing.Point(0, 0);
            this.studentPage.Name = "studentPage";
            this.studentPage.Size = new System.Drawing.Size(200, 100);
            this.studentPage.Text = "Month-wise";
            // 
            // students
            // 
            this.students.Dock = System.Windows.Forms.DockStyle.Fill;
            this.students.Location = new System.Drawing.Point(0, 0);
            // 
            // 
            // 
            this.students.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.students.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.students.Name = "students";
            this.students.ReadOnly = true;
            this.students.Size = new System.Drawing.Size(200, -58);
            this.students.TabIndex = 0;
            // 
            // periodDetails
            // 
            this.periodDetails.Dock = System.Windows.Forms.DockStyle.Bottom;
            this.periodDetails.Location = new System.Drawing.Point(0, -58);
            // 
            // 
            // 
            this.periodDetails.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.periodDetails.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.periodDetails.Name = "periodDetails";
            this.periodDetails.ReadOnly = true;
            this.periodDetails.Size = new System.Drawing.Size(200, 130);
            this.periodDetails.TabIndex = 1;
            this.periodDetails.Visible = false;
            // 
            // monthDetail
            // 
            this.monthDetail.AutoSize = false;
            this.monthDetail.Dock = System.Windows.Forms.DockStyle.Bottom;
            this.monthDetail.Location = new System.Drawing.Point(0, 72);
            this.monthDetail.Name = "monthDetail";
            this.monthDetail.Size = new System.Drawing.Size(200, 28);
            this.monthDetail.TabIndex = 2;
            this.monthDetail.Text = "Select a month cell to view attendance details.";
            // 
            // dailyPage
            // 
            this.dailyPage.Controls.Add(this.daily);
            this.dailyPage.Controls.Add(this.exportDayDetail);
            this.dailyPage.Controls.Add(this.dailyStudentDetails);
            this.dailyPage.Controls.Add(this.dailySearch);
            this.dailyStudentDetails.Dock = DockStyle.Bottom;
            this.dailyStudentDetails.Height = 125;
            this.dailyStudentDetails.ReadOnly = true;
            this.dailyStudentDetails.ShowGroupPanel = false;
            this.dailyStudentDetails.AllowAddNewRow = false;
            this.dailyStudentDetails.Visible = false;
            this.exportDayDetail.Dock = DockStyle.Bottom;
            this.exportDayDetail.Text = "Export Day Detail";
            this.exportDayDetail.Enabled = false;
            this.exportDayDetail.Click += this.ExportDayDetailClick;
            this.daily.DoubleClick += this.DailyRowOpen;
            this.daily.CurrentRowChanged += this.DailySelectionChanged;
            this.dailySearch.Dock = DockStyle.Top;
            this.dailySearch.NullText = "Filter date, class, section, hours, absentees";
            this.dailySearch.AccessibleName = "Filter daily attendance register";
            this.dailySearch.TextChanged += this.DailySearchChanged;
            this.dailyPage.ItemSize = new System.Drawing.SizeF(102F, 28F);
            this.dailyPage.Location = new System.Drawing.Point(0, 0);
            this.dailyPage.Name = "dailyPage";
            this.dailyPage.Size = new System.Drawing.Size(200, 100);
            this.dailyPage.Text = "Period-wise Daily";
            // 
            // daily
            // 
            this.daily.Dock = System.Windows.Forms.DockStyle.Fill;
            this.daily.Location = new System.Drawing.Point(0, 0);
            // 
            // 
            // 
            this.daily.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            this.daily.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.daily.Name = "daily";
            this.daily.ReadOnly = true;
            this.daily.Size = new System.Drawing.Size(200, 100);
            this.daily.TabIndex = 0;
            // 
            // AttendanceAnalysis
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(6F, 13F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(960, 560);
            this.Controls.Add(this.layout);
            this.Name = "AttendanceAnalysis";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.StartPosition = System.Windows.Forms.FormStartPosition.CenterScreen;
            this.Text = "Attendance Analysis";
            this.layout.ResumeLayout(false);
            this.layout.PerformLayout();
            this.filters.ResumeLayout(false);
            this.filters.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.courseLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.course)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.month)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.modelLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.model)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.fromMonthLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.fromMonth)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.toMonthLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.toMonth)).EndInit();
            this.actions.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.analyze)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.export)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportDetail)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).EndInit();
            this.tabs.ResumeLayout(false);
            this.overview.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.summary.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.summary)).EndInit();
            this.studentPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.students.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.students)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodDetails.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodDetails)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthDetail)).EndInit();
            this.dailyPage.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.daily.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.daily)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.Shown += this.LoadFilters;
            this.course.SelectedValueChanged += this.CourseChanged;
            this.year.SelectedValueChanged += this.AcademicCalendarChanged;
            this.month.SelectedValueChanged += this.AcademicCalendarChanged;
            this.course.SelectedValueChanged += this.ScopeChanged;
            this.section.SelectedValueChanged += this.ScopeChanged;
            this.year.SelectedValueChanged += this.ScopeChanged;
            this.month.SelectedValueChanged += this.ScopeChanged;
            this.fromMonth.SelectedValueChanged += this.ScopeChanged;
            this.toMonth.SelectedValueChanged += this.ScopeChanged;
            this.model.SelectedValueChanged += this.ScopeChanged;
            this.analyze.Click += this.AnalyzeClick;
            this.export.Click += this.ExportClick;
            this.exportDetail.Click += this.ExportDetailClick;
            this.students.FilterChanged += this.StudentFilterChanged;
            this.students.CurrentCellChanged += this.StudentCellChanged;
            this.tabs.SelectedPageChanged += this.ActiveViewChanged;
            this.summary.FilterChanged += this.ActiveViewChanged;
            this.students.FilterChanged += this.ActiveViewChanged;
            this.daily.FilterChanged += this.ActiveViewChanged;
            this.ResumeLayout(false);

    }

    private TableLayoutPanel layout;
    private TableLayoutPanel filters;
    private RadLabel courseLabel;
    private RadLabel sectionLabel;
    private RadLabel yearLabel;
    private RadLabel monthLabel;
    private RadLabel modelLabel;
    private RadLabel fromMonthLabel;
    private RadLabel toMonthLabel;
    private FlowLayoutPanel actions;
    private RadPageView tabs;
    private RadPageViewPage overview;
}
