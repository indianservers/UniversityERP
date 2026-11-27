extern alias TelerikCharts;

using RadChartView = TelerikCharts::Telerik.WinControls.UI.RadChartView;
﻿using System.Windows.Forms.DataVisualization.Charting;
using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class FeeIntelligence
{
    private TableLayoutPanel layout = null!;
    private FlowLayoutPanel toolbar = null!;
    private FlowLayoutPanel basic = null!;
    private FlowLayoutPanel advanced = null!;
    private FlowLayoutPanel metrics = null!;
    private RadLabel heading = null!;
    private RadButton refresh = null!;
    private RadButton csv = null!;
    private RadButton xlsx = null!;
    private RadButton pdf = null!;
    private RadButton print = null!;
    private RadButton scheduled = null!;
    private RadButton analysis = null!;
    private RadPageView tabs = null!;
    private RadPageViewPage executive = null!;
    private RadGridView executiveGrid = null!;
    private TableLayoutPanel executiveLayout = null!;
    private TableLayoutPanel realizationLayout = null!;
    private RadLabel realizationHeading = null!;
    private RadLabel realizationSummary = null!;
    private Chart realizationChart = null!;
    private RadPageViewPage revenue = null!;
    private RadGridView revenueGrid = null!;
    private TableLayoutPanel revenueLayout = null!;
    private Chart monthlyChart = null!;
    private Chart revenueBridge = null!;
    private Chart concessionImpact = null!;
    private RadLabel trendSummary = null!;
    private RadButton forecastDetails = null!;
    private RadPageViewPage recovery = null!;
    private TableLayoutPanel recoveryLayout = null!;
    private RadLabel recoveryHeading = null!;
    private RadButton recoveryBalances = null!;
    private FlowLayoutPanel recoveryActions = null!;
    private RadButton recoveryReminders = null!;
    private RadButton recoveryCommunication = null!;
    private RadButton recoveryHistory = null!;
    private RadChartView recoveryChart = null!;
    private RadGridView recoveryGrid = null!;
    private RadPageViewPage heads = null!;
    private RadGridView headsGrid = null!;
    private TableLayoutPanel headsLayout = null!;
    private TableLayoutPanel headChartLayout = null!;
    private RadLabel headChartHeading = null!;
    private Chart headContribution = null!;
    private RadLabel headChartStatus = null!;
    private RadButton headSupporting = null!;
    private RadPageViewPage audit = null!;
    private RadGridView auditGrid = null!;
    private TableLayoutPanel auditLayout = null!;
    private FlowLayoutPanel auditActions = null!;
    private RadLabel auditViewLabel = null!;
    private RadDropDownList auditView = null!;
    private RadLabel auditPageSizeLabel = null!;
    private RadDropDownList auditPageSize = null!;
    private RadButton inspectTransaction = null!;
    private RadButton exportAuditSelection = null!;
    private RadButton openFeeAuditLog = null!;
    private RadButton auditColumns = null!;
    private RadButton resetAuditGrid = null!;
    private RadLabel auditGridSummary = null!;
    private RadLabel yearLabel = null!;
    private RadDropDownList year = null!;
    private RadLabel coursesLabel = null!;
    private RadCheckedDropDownList courses = null!;
    private RadLabel sectionLabel = null!;
    private RadCheckedDropDownList section = null!;
    private RadLabel headLabel = null!;
    private RadCheckedDropDownList head = null!;
    private RadLabel structureLabel = null!;
    private RadDropDownList structure = null!;
    private RadLabel groupLabel = null!;
    private RadDropDownList group = null!;
    private RadButton apply = null!;
    private RadButton reset = null!;
    private RadButton savePreset = null!;
    private RadButton loadPreset = null!;
    private RadLabel fromLabel = null!;
    private RadDateTimePicker from = null!;
    private RadLabel throughLabel = null!;
    private RadDateTimePicker through = null!;
    private RadLabel modesLabel = null!;
    private RadCheckedDropDownList modes = null!;
    private RadLabel balanceLabel = null!;
    private RadDropDownList balance = null!;
    private RadLabel categoryLabel = null!;
    private RadCheckedDropDownList category = null!;
    private RadLabel seatLabel = null!;
    private RadCheckedDropDownList seat = null!;
    private RadLabel populationLabel = null!;
    private RadDropDownList population = null!;
    private RadCheckBox exceptions = null!;
    private RadTextBox search = null!;
    private FlowLayoutPanel query = null!;
    private RadLabel periodInfo = null!;
    private RadLabel demand = null!;
    private RadLabel collected = null!;
    private RadLabel outstanding = null!;
    private RadLabel concessions = null!;
    private RadLabel credits = null!;
    private RadLabel students = null!;
    private RadLabel status = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition6 = new Telerik.WinControls.UI.TableViewDefinition();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea5 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            System.Windows.Forms.DataVisualization.Charting.Legend legend4 = new System.Windows.Forms.DataVisualization.Charting.Legend();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea6 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            System.Windows.Forms.DataVisualization.Charting.Legend legend5 = new System.Windows.Forms.DataVisualization.Charting.Legend();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea7 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            System.Windows.Forms.DataVisualization.Charting.Title title2 = new System.Windows.Forms.DataVisualization.Charting.Title();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea8 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            System.Windows.Forms.DataVisualization.Charting.Legend legend6 = new System.Windows.Forms.DataVisualization.Charting.Legend();
            System.Windows.Forms.DataVisualization.Charting.Title title3 = new System.Windows.Forms.DataVisualization.Charting.Title();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition7 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition8 = new Telerik.WinControls.UI.TableViewDefinition();
            TelerikCharts::Telerik.WinControls.UI.CartesianArea cartesianArea2 = new TelerikCharts::Telerik.WinControls.UI.CartesianArea();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition9 = new Telerik.WinControls.UI.TableViewDefinition();
            System.Windows.Forms.DataVisualization.Charting.ChartArea chartArea9 = new System.Windows.Forms.DataVisualization.Charting.ChartArea();
            System.Windows.Forms.DataVisualization.Charting.Legend legend7 = new System.Windows.Forms.DataVisualization.Charting.Legend();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition10 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.toolbar = new System.Windows.Forms.FlowLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.refresh = new Telerik.WinControls.UI.RadButton();
            this.csv = new Telerik.WinControls.UI.RadButton();
            this.xlsx = new Telerik.WinControls.UI.RadButton();
            this.pdf = new Telerik.WinControls.UI.RadButton();
            this.print = new Telerik.WinControls.UI.RadButton();
            this.scheduled = new Telerik.WinControls.UI.RadButton();
            this.analysis = new Telerik.WinControls.UI.RadButton();
            this.basic = new System.Windows.Forms.FlowLayoutPanel();
            this.yearLabel = new Telerik.WinControls.UI.RadLabel();
            this.year = new Telerik.WinControls.UI.RadDropDownList();
            this.coursesLabel = new Telerik.WinControls.UI.RadLabel();
            this.courses = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.sectionLabel = new Telerik.WinControls.UI.RadLabel();
            this.section = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.headLabel = new Telerik.WinControls.UI.RadLabel();
            this.head = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.structureLabel = new Telerik.WinControls.UI.RadLabel();
            this.structure = new Telerik.WinControls.UI.RadDropDownList();
            this.groupLabel = new Telerik.WinControls.UI.RadLabel();
            this.group = new Telerik.WinControls.UI.RadDropDownList();
            this.apply = new Telerik.WinControls.UI.RadButton();
            this.reset = new Telerik.WinControls.UI.RadButton();
            this.advanced = new System.Windows.Forms.FlowLayoutPanel();
            this.fromLabel = new Telerik.WinControls.UI.RadLabel();
            this.from = new Telerik.WinControls.UI.RadDateTimePicker();
            this.throughLabel = new Telerik.WinControls.UI.RadLabel();
            this.through = new Telerik.WinControls.UI.RadDateTimePicker();
            this.modesLabel = new Telerik.WinControls.UI.RadLabel();
            this.modes = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.balanceLabel = new Telerik.WinControls.UI.RadLabel();
            this.balance = new Telerik.WinControls.UI.RadDropDownList();
            this.categoryLabel = new Telerik.WinControls.UI.RadLabel();
            this.category = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.seatLabel = new Telerik.WinControls.UI.RadLabel();
            this.seat = new Telerik.WinControls.UI.RadCheckedDropDownList();
            this.populationLabel = new Telerik.WinControls.UI.RadLabel();
            this.population = new Telerik.WinControls.UI.RadDropDownList();
            this.query = new System.Windows.Forms.FlowLayoutPanel();
            this.search = new Telerik.WinControls.UI.RadTextBox();
            this.exceptions = new Telerik.WinControls.UI.RadCheckBox();
            this.savePreset = new Telerik.WinControls.UI.RadButton();
            this.loadPreset = new Telerik.WinControls.UI.RadButton();
            this.periodInfo = new Telerik.WinControls.UI.RadLabel();
            this.metrics = new System.Windows.Forms.FlowLayoutPanel();
            this.demand = new Telerik.WinControls.UI.RadLabel();
            this.collected = new Telerik.WinControls.UI.RadLabel();
            this.outstanding = new Telerik.WinControls.UI.RadLabel();
            this.concessions = new Telerik.WinControls.UI.RadLabel();
            this.credits = new Telerik.WinControls.UI.RadLabel();
            this.students = new Telerik.WinControls.UI.RadLabel();
            this.tabs = new Telerik.WinControls.UI.RadPageView();
            this.executive = new Telerik.WinControls.UI.RadPageViewPage();
            this.executiveLayout = new System.Windows.Forms.TableLayoutPanel();
            this.executiveGrid = new Telerik.WinControls.UI.RadGridView();
            this.realizationLayout = new System.Windows.Forms.TableLayoutPanel();
            this.realizationHeading = new Telerik.WinControls.UI.RadLabel();
            this.realizationChart = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.realizationSummary = new Telerik.WinControls.UI.RadLabel();
            this.revenue = new Telerik.WinControls.UI.RadPageViewPage();
            this.revenueLayout = new System.Windows.Forms.TableLayoutPanel();
            this.trendSummary = new Telerik.WinControls.UI.RadLabel();
            this.forecastDetails = new Telerik.WinControls.UI.RadButton();
            this.monthlyChart = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.revenueComposition = new System.Windows.Forms.TableLayoutPanel();
            this.revenueBridge = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.concessionImpact = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.revenueGrid = new Telerik.WinControls.UI.RadGridView();
            this.recovery = new Telerik.WinControls.UI.RadPageViewPage();
            this.recoveryLayout = new System.Windows.Forms.TableLayoutPanel();
            this.recoveryHeading = new Telerik.WinControls.UI.RadLabel();
            this.recoveryGrid = new Telerik.WinControls.UI.RadGridView();
            this.recoveryBalances = new Telerik.WinControls.UI.RadButton();
            this.recoveryActions = new System.Windows.Forms.FlowLayoutPanel();
            this.recoveryReminders = new Telerik.WinControls.UI.RadButton();
            this.recoveryCommunication = new Telerik.WinControls.UI.RadButton();
            this.recoveryHistory = new Telerik.WinControls.UI.RadButton();
            this.recoveryChart = new RadChartView();
            this.heads = new Telerik.WinControls.UI.RadPageViewPage();
            this.headsLayout = new System.Windows.Forms.TableLayoutPanel();
            this.headsGrid = new Telerik.WinControls.UI.RadGridView();
            this.headChartLayout = new System.Windows.Forms.TableLayoutPanel();
            this.headChartHeading = new Telerik.WinControls.UI.RadLabel();
            this.headContribution = new System.Windows.Forms.DataVisualization.Charting.Chart();
            this.headChartStatus = new Telerik.WinControls.UI.RadLabel();
            this.headSupporting = new Telerik.WinControls.UI.RadButton();
            this.audit = new Telerik.WinControls.UI.RadPageViewPage();
            this.auditLayout = new System.Windows.Forms.TableLayoutPanel();
            this.auditActions = new System.Windows.Forms.FlowLayoutPanel();
            this.auditViewLabel = new Telerik.WinControls.UI.RadLabel();
            this.auditView = new Telerik.WinControls.UI.RadDropDownList();
            this.inspectTransaction = new Telerik.WinControls.UI.RadButton();
            this.exportAuditSelection = new Telerik.WinControls.UI.RadButton();
            this.openFeeAuditLog = new Telerik.WinControls.UI.RadButton();
            this.auditColumns = new Telerik.WinControls.UI.RadButton();
            this.resetAuditGrid = new Telerik.WinControls.UI.RadButton();
            this.auditPageSizeLabel = new Telerik.WinControls.UI.RadLabel();
            this.auditPageSize = new Telerik.WinControls.UI.RadDropDownList();
            this.auditGridSummary = new Telerik.WinControls.UI.RadLabel();
            this.auditGrid = new Telerik.WinControls.UI.RadGridView();
            this.status = new Telerik.WinControls.UI.RadLabel();
            this.layout.SuspendLayout();
            this.toolbar.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.csv)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.xlsx)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.pdf)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.print)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.scheduled)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.analysis)).BeginInit();
            this.basic.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.coursesLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.courses)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.headLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.head)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.structureLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.structure)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.groupLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.group)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.apply)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reset)).BeginInit();
            this.advanced.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.fromLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.from)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.throughLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.through)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.modesLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.modes)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.balanceLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.balance)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.categoryLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.category)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seat)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.populationLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.population)).BeginInit();
            this.query.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.exceptions)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.savePreset)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.loadPreset)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodInfo)).BeginInit();
            this.metrics.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.demand)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.collected)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.outstanding)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessions)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.credits)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.students)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).BeginInit();
            this.tabs.SuspendLayout();
            this.executive.SuspendLayout();
            this.executiveLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.executiveGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.executiveGrid.MasterTemplate)).BeginInit();
            this.realizationLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.realizationHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.realizationChart)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.realizationSummary)).BeginInit();
            this.revenue.SuspendLayout();
            this.revenueLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.trendSummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.forecastDetails)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthlyChart)).BeginInit();
            this.revenueComposition.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.revenueBridge)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessionImpact)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.revenueGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.revenueGrid.MasterTemplate)).BeginInit();
            this.recovery.SuspendLayout();
            this.recoveryLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryBalances)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryChart)).BeginInit();
            this.heads.SuspendLayout();
            this.headsLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.headsGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.headsGrid.MasterTemplate)).BeginInit();
            this.headChartLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.headChartHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.headContribution)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.headChartStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.headSupporting)).BeginInit();
            this.audit.SuspendLayout();
            this.auditLayout.SuspendLayout();
            this.auditActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.auditViewLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditView)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.inspectTransaction)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportAuditSelection)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditColumns)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.resetAuditGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditPageSizeLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditPageSize)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditGridSummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            //
            // layout
            //
            this.layout.ColumnCount = 1;
            this.layout.Controls.Add(this.toolbar, 0, 0);
            this.layout.Controls.Add(this.basic, 0, 1);
            this.layout.Controls.Add(this.advanced, 0, 2);
            this.layout.Controls.Add(this.query, 0, 3);
            this.layout.Controls.Add(this.metrics, 0, 4);
            this.layout.Controls.Add(this.tabs, 0, 5);
            this.layout.Controls.Add(this.status, 0, 6);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Name = "layout";
            this.layout.Padding = new System.Windows.Forms.Padding(12, 8, 12, 6);
            this.layout.RowCount = 7;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 36F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 39F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 39F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 56F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.layout.Size = new System.Drawing.Size(1220, 650);
            this.layout.TabIndex = 0;
            //
            // toolbar
            //
            this.toolbar.AutoScroll = true;
            this.toolbar.Controls.Add(this.heading);
            this.toolbar.Controls.Add(this.refresh);
            this.toolbar.Controls.Add(this.csv);
            this.toolbar.Controls.Add(this.xlsx);
            this.toolbar.Controls.Add(this.pdf);
            this.toolbar.Controls.Add(this.print);
            this.toolbar.Controls.Add(this.scheduled);
            this.toolbar.Controls.Add(this.analysis);
            this.toolbar.Dock = System.Windows.Forms.DockStyle.Fill;
            this.toolbar.Location = new System.Drawing.Point(15, 11);
            this.toolbar.Name = "toolbar";
            this.toolbar.Size = new System.Drawing.Size(1190, 30);
            this.toolbar.TabIndex = 0;
            this.toolbar.WrapContents = false;
            //
            // heading
            //
            this.heading.Font = new System.Drawing.Font("Segoe UI", 13F, System.Drawing.FontStyle.Bold);
            this.heading.Location = new System.Drawing.Point(3, 3);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(145, 18);
            this.heading.TabIndex = 0;
            this.heading.Text = "Fee Intelligence";
            //
            // refresh
            //
            this.refresh.Location = new System.Drawing.Point(154, 3);
            this.refresh.Name = "refresh";
            this.refresh.Size = new System.Drawing.Size(95, 24);
            this.refresh.TabIndex = 1;
            this.refresh.Text = "Refresh Data";
            //
            // csv
            //
            this.csv.Location = new System.Drawing.Point(255, 3);
            this.csv.Name = "csv";
            this.csv.Size = new System.Drawing.Size(83, 24);
            this.csv.TabIndex = 2;
            this.csv.Text = "Export CSV";
            //
            // xlsx
            //
            this.xlsx.Location = new System.Drawing.Point(344, 3);
            this.xlsx.Name = "xlsx";
            this.xlsx.Size = new System.Drawing.Size(90, 24);
            this.xlsx.TabIndex = 3;
            this.xlsx.Text = "Export XLSX";
            //
            // pdf
            //
            this.pdf.Location = new System.Drawing.Point(440, 3);
            this.pdf.Name = "pdf";
            this.pdf.Size = new System.Drawing.Size(81, 24);
            this.pdf.TabIndex = 4;
            this.pdf.Text = "Export PDF";
            //
            // print
            //
            this.print.Location = new System.Drawing.Point(527, 3);
            this.print.Name = "print";
            this.print.Size = new System.Drawing.Size(60, 24);
            this.print.TabIndex = 5;
            this.print.Text = "Print";
            //
            // scheduled
            //
            this.scheduled.Location = new System.Drawing.Point(593, 3);
            this.scheduled.Name = "scheduled";
            this.scheduled.Size = new System.Drawing.Size(115, 24);
            this.scheduled.TabIndex = 6;
            this.scheduled.Text = "Scheduled Reports";
            //
            // analysis
            //
            this.analysis.Location = new System.Drawing.Point(714, 3);
            this.analysis.Name = "analysis";
            this.analysis.Size = new System.Drawing.Size(72, 24);
            this.analysis.TabIndex = 7;
            this.analysis.Text = "Analysis";
            //
            // basic
            //
            this.basic.AutoScroll = true;
            this.basic.Controls.Add(this.yearLabel);
            this.basic.Controls.Add(this.year);
            this.basic.Controls.Add(this.coursesLabel);
            this.basic.Controls.Add(this.courses);
            this.basic.Controls.Add(this.sectionLabel);
            this.basic.Controls.Add(this.section);
            this.basic.Controls.Add(this.headLabel);
            this.basic.Controls.Add(this.head);
            this.basic.Controls.Add(this.structureLabel);
            this.basic.Controls.Add(this.structure);
            this.basic.Controls.Add(this.groupLabel);
            this.basic.Controls.Add(this.group);
            this.basic.Controls.Add(this.apply);
            this.basic.Controls.Add(this.reset);
            this.basic.Dock = System.Windows.Forms.DockStyle.Fill;
            this.basic.Location = new System.Drawing.Point(15, 47);
            this.basic.Name = "basic";
            this.basic.Size = new System.Drawing.Size(1190, 26);
            this.basic.TabIndex = 1;
            this.basic.WrapContents = false;
            //
            // yearLabel
            //
            this.yearLabel.Location = new System.Drawing.Point(3, 8);
            this.yearLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.yearLabel.Name = "yearLabel";
            this.yearLabel.Size = new System.Drawing.Size(100, 18);
            this.yearLabel.TabIndex = 0;
            this.yearLabel.Text = "Session";
            //
            // year
            //
            this.year.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.year.Location = new System.Drawing.Point(107, 3);
            this.year.Name = "year";
            this.year.Size = new System.Drawing.Size(99, 20);
            this.year.TabIndex = 1;
            //
            // coursesLabel
            //
            this.coursesLabel.Location = new System.Drawing.Point(212, 8);
            this.coursesLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.coursesLabel.Name = "coursesLabel";
            this.coursesLabel.Size = new System.Drawing.Size(100, 18);
            this.coursesLabel.TabIndex = 2;
            this.coursesLabel.Text = "Course";
            //
            // courses
            //
            this.courses.Location = new System.Drawing.Point(316, 3);
            this.courses.Name = "courses";
            this.courses.Size = new System.Drawing.Size(105, 20);
            this.courses.TabIndex = 3;
            //
            // sectionLabel
            //
            this.sectionLabel.Location = new System.Drawing.Point(427, 8);
            this.sectionLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.sectionLabel.Name = "sectionLabel";
            this.sectionLabel.Size = new System.Drawing.Size(100, 18);
            this.sectionLabel.TabIndex = 4;
            this.sectionLabel.Text = "Section";
            //
            // section
            //
            this.section.Location = new System.Drawing.Point(531, 3);
            this.section.Name = "section";
            this.section.Size = new System.Drawing.Size(89, 20);
            this.section.TabIndex = 5;
            //
            // headLabel
            //
            this.headLabel.Location = new System.Drawing.Point(626, 8);
            this.headLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.headLabel.Name = "headLabel";
            this.headLabel.Size = new System.Drawing.Size(100, 18);
            this.headLabel.TabIndex = 6;
            this.headLabel.Text = "Fee head";
            //
            // head
            //
            this.head.Location = new System.Drawing.Point(730, 3);
            this.head.Name = "head";
            this.head.Size = new System.Drawing.Size(105, 20);
            this.head.TabIndex = 7;
            //
            // structureLabel
            //
            this.structureLabel.Location = new System.Drawing.Point(841, 8);
            this.structureLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.structureLabel.Name = "structureLabel";
            this.structureLabel.Size = new System.Drawing.Size(100, 18);
            this.structureLabel.TabIndex = 8;
            this.structureLabel.Text = "Structure";
            //
            // structure
            //
            this.structure.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.structure.Location = new System.Drawing.Point(945, 3);
            this.structure.Name = "structure";
            this.structure.Size = new System.Drawing.Size(112, 20);
            this.structure.TabIndex = 9;
            //
            // groupLabel
            //
            this.groupLabel.Location = new System.Drawing.Point(1063, 8);
            this.groupLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.groupLabel.Name = "groupLabel";
            this.groupLabel.Size = new System.Drawing.Size(100, 18);
            this.groupLabel.TabIndex = 10;
            this.groupLabel.Text = "Group by";
            //
            // group
            //
            this.group.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.group.Location = new System.Drawing.Point(1167, 3);
            this.group.Name = "group";
            this.group.Size = new System.Drawing.Size(95, 20);
            this.group.TabIndex = 11;
            //
            // apply
            //
            this.apply.Location = new System.Drawing.Point(1268, 3);
            this.apply.Name = "apply";
            this.apply.Size = new System.Drawing.Size(92, 24);
            this.apply.TabIndex = 12;
            this.apply.Text = "Apply Filters";
            //
            // reset
            //
            this.reset.Location = new System.Drawing.Point(1366, 3);
            this.reset.Name = "reset";
            this.reset.Size = new System.Drawing.Size(56, 24);
            this.reset.TabIndex = 13;
            this.reset.Text = "Reset";
            //
            // advanced
            //
            this.advanced.AutoScroll = true;
            this.advanced.Controls.Add(this.fromLabel);
            this.advanced.Controls.Add(this.from);
            this.advanced.Controls.Add(this.throughLabel);
            this.advanced.Controls.Add(this.through);
            this.advanced.Controls.Add(this.modesLabel);
            this.advanced.Controls.Add(this.modes);
            this.advanced.Controls.Add(this.balanceLabel);
            this.advanced.Controls.Add(this.balance);
            this.advanced.Controls.Add(this.categoryLabel);
            this.advanced.Controls.Add(this.category);
            this.advanced.Controls.Add(this.seatLabel);
            this.advanced.Controls.Add(this.seat);
            this.advanced.Controls.Add(this.populationLabel);
            this.advanced.Controls.Add(this.population);
            this.advanced.Dock = System.Windows.Forms.DockStyle.Fill;
            this.advanced.Location = new System.Drawing.Point(15, 79);
            this.advanced.Name = "advanced";
            this.advanced.Size = new System.Drawing.Size(1190, 33);
            this.advanced.TabIndex = 2;
            this.advanced.WrapContents = false;
            //
            // fromLabel
            //
            this.fromLabel.Location = new System.Drawing.Point(3, 8);
            this.fromLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.fromLabel.Name = "fromLabel";
            this.fromLabel.Size = new System.Drawing.Size(100, 18);
            this.fromLabel.TabIndex = 0;
            this.fromLabel.Text = "From";
            //
            // from
            //
            this.from.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.from.Location = new System.Drawing.Point(107, 3);
            this.from.Name = "from";
            this.from.ShowCheckBox = true;
            this.from.Size = new System.Drawing.Size(97, 20);
            this.from.TabIndex = 1;
            this.from.TabStop = false;
            this.from.Text = "22-11-2026";
            this.from.Value = new System.DateTime(2026, 11, 22, 19, 58, 48, 207);
            //
            // throughLabel
            //
            this.throughLabel.Location = new System.Drawing.Point(210, 8);
            this.throughLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.throughLabel.Name = "throughLabel";
            this.throughLabel.Size = new System.Drawing.Size(100, 18);
            this.throughLabel.TabIndex = 2;
            this.throughLabel.Text = "To";
            //
            // through
            //
            this.through.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.through.Location = new System.Drawing.Point(314, 3);
            this.through.Name = "through";
            this.through.ShowCheckBox = true;
            this.through.Size = new System.Drawing.Size(97, 20);
            this.through.TabIndex = 3;
            this.through.TabStop = false;
            this.through.Text = "22-11-2026";
            this.through.Value = new System.DateTime(2026, 11, 22, 19, 58, 48, 216);
            //
            // modesLabel
            //
            this.modesLabel.Location = new System.Drawing.Point(417, 8);
            this.modesLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.modesLabel.Name = "modesLabel";
            this.modesLabel.Size = new System.Drawing.Size(100, 18);
            this.modesLabel.TabIndex = 4;
            this.modesLabel.Text = "Mode";
            //
            // modes
            //
            this.modes.Location = new System.Drawing.Point(521, 3);
            this.modes.Name = "modes";
            this.modes.Size = new System.Drawing.Size(84, 20);
            this.modes.TabIndex = 5;
            //
            // balanceLabel
            //
            this.balanceLabel.Location = new System.Drawing.Point(611, 8);
            this.balanceLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.balanceLabel.Name = "balanceLabel";
            this.balanceLabel.Size = new System.Drawing.Size(100, 18);
            this.balanceLabel.TabIndex = 6;
            this.balanceLabel.Text = "Status";
            //
            // balance
            //
            this.balance.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.balance.Location = new System.Drawing.Point(715, 3);
            this.balance.Name = "balance";
            this.balance.Size = new System.Drawing.Size(78, 20);
            this.balance.TabIndex = 7;
            //
            // categoryLabel
            //
            this.categoryLabel.Location = new System.Drawing.Point(799, 8);
            this.categoryLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.categoryLabel.Name = "categoryLabel";
            this.categoryLabel.Size = new System.Drawing.Size(100, 18);
            this.categoryLabel.TabIndex = 8;
            this.categoryLabel.Text = "Category";
            //
            // category
            //
            this.category.Location = new System.Drawing.Point(903, 3);
            this.category.Name = "category";
            this.category.Size = new System.Drawing.Size(84, 20);
            this.category.TabIndex = 9;
            //
            // seatLabel
            //
            this.seatLabel.Location = new System.Drawing.Point(993, 8);
            this.seatLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.seatLabel.Name = "seatLabel";
            this.seatLabel.Size = new System.Drawing.Size(100, 18);
            this.seatLabel.TabIndex = 10;
            this.seatLabel.Text = "Seat";
            //
            // seat
            //
            this.seat.Location = new System.Drawing.Point(1097, 3);
            this.seat.Name = "seat";
            this.seat.Size = new System.Drawing.Size(82, 20);
            this.seat.TabIndex = 11;
            //
            // populationLabel
            //
            this.populationLabel.Location = new System.Drawing.Point(1185, 8);
            this.populationLabel.Margin = new System.Windows.Forms.Padding(3, 8, 1, 0);
            this.populationLabel.Name = "populationLabel";
            this.populationLabel.Size = new System.Drawing.Size(100, 18);
            this.populationLabel.TabIndex = 12;
            this.populationLabel.Text = "Population";
            //
            // population
            //
            this.population.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.population.Location = new System.Drawing.Point(1289, 3);
            this.population.Name = "population";
            this.population.Size = new System.Drawing.Size(125, 20);
            this.population.TabIndex = 13;
            //
            // query
            //
            this.query.AutoScroll = true;
            this.query.Controls.Add(this.search);
            this.query.Controls.Add(this.exceptions);
            this.query.Controls.Add(this.savePreset);
            this.query.Controls.Add(this.loadPreset);
            this.query.Controls.Add(this.periodInfo);
            this.query.Dock = System.Windows.Forms.DockStyle.Fill;
            this.query.Location = new System.Drawing.Point(15, 118);
            this.query.Name = "query";
            this.query.Size = new System.Drawing.Size(1190, 33);
            this.query.TabIndex = 3;
            this.query.WrapContents = false;
            //
            // search
            //
            this.search.Location = new System.Drawing.Point(3, 3);
            this.search.Name = "search";
            this.search.NullText = "Student, receipt or reference";
            this.search.Size = new System.Drawing.Size(190, 20);
            this.search.TabIndex = 0;
            //
            // exceptions
            //
            this.exceptions.Location = new System.Drawing.Point(199, 3);
            this.exceptions.Name = "exceptions";
            this.exceptions.Size = new System.Drawing.Size(100, 18);
            this.exceptions.TabIndex = 1;
            this.exceptions.Text = "Exceptions only";
            //
            // savePreset
            //
            this.savePreset.Location = new System.Drawing.Point(305, 3);
            this.savePreset.Name = "savePreset";
            this.savePreset.Size = new System.Drawing.Size(58, 24);
            this.savePreset.TabIndex = 2;
            this.savePreset.Text = "Save";
            //
            // loadPreset
            //
            this.loadPreset.Location = new System.Drawing.Point(369, 3);
            this.loadPreset.Name = "loadPreset";
            this.loadPreset.Size = new System.Drawing.Size(81, 24);
            this.loadPreset.TabIndex = 3;
            this.loadPreset.Text = "Load saved";
            //
            // periodInfo
            //
            this.periodInfo.Location = new System.Drawing.Point(456, 3);
            this.periodInfo.Name = "periodInfo";
            this.periodInfo.Size = new System.Drawing.Size(100, 18);
            this.periodInfo.TabIndex = 4;
            //
            // metrics
            //
            this.metrics.AutoScroll = true;
            this.metrics.Controls.Add(this.demand);
            this.metrics.Controls.Add(this.collected);
            this.metrics.Controls.Add(this.outstanding);
            this.metrics.Controls.Add(this.concessions);
            this.metrics.Controls.Add(this.credits);
            this.metrics.Controls.Add(this.students);
            this.metrics.Dock = System.Windows.Forms.DockStyle.Fill;
            this.metrics.Location = new System.Drawing.Point(15, 157);
            this.metrics.Name = "metrics";
            this.metrics.Size = new System.Drawing.Size(1190, 50);
            this.metrics.TabIndex = 4;
            this.metrics.WrapContents = false;
            //
            // demand
            //
            this.demand.AutoSize = false;
            this.demand.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(229)))), ((int)(((byte)(241)))), ((int)(((byte)(251)))));
            this.demand.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.demand.Location = new System.Drawing.Point(3, 3);
            this.demand.Name = "demand";
            this.demand.Size = new System.Drawing.Size(164, 44);
            this.demand.TabIndex = 0;
            this.demand.TextAlignment = System.Drawing.ContentAlignment.MiddleCenter;
            //
            // collected
            //
            this.collected.AutoSize = false;
            this.collected.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(229)))), ((int)(((byte)(241)))), ((int)(((byte)(251)))));
            this.collected.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.collected.Location = new System.Drawing.Point(173, 3);
            this.collected.Name = "collected";
            this.collected.Size = new System.Drawing.Size(164, 44);
            this.collected.TabIndex = 1;
            this.collected.TextAlignment = System.Drawing.ContentAlignment.MiddleCenter;
            //
            // outstanding
            //
            this.outstanding.AutoSize = false;
            this.outstanding.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(229)))), ((int)(((byte)(241)))), ((int)(((byte)(251)))));
            this.outstanding.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.outstanding.Location = new System.Drawing.Point(343, 3);
            this.outstanding.Name = "outstanding";
            this.outstanding.Size = new System.Drawing.Size(164, 44);
            this.outstanding.TabIndex = 2;
            this.outstanding.TextAlignment = System.Drawing.ContentAlignment.MiddleCenter;
            //
            // concessions
            //
            this.concessions.AutoSize = false;
            this.concessions.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(229)))), ((int)(((byte)(241)))), ((int)(((byte)(251)))));
            this.concessions.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.concessions.Location = new System.Drawing.Point(513, 3);
            this.concessions.Name = "concessions";
            this.concessions.Size = new System.Drawing.Size(164, 44);
            this.concessions.TabIndex = 3;
            this.concessions.TextAlignment = System.Drawing.ContentAlignment.MiddleCenter;
            //
            // credits
            //
            this.credits.AutoSize = false;
            this.credits.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(229)))), ((int)(((byte)(241)))), ((int)(((byte)(251)))));
            this.credits.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.credits.Location = new System.Drawing.Point(683, 3);
            this.credits.Name = "credits";
            this.credits.Size = new System.Drawing.Size(164, 44);
            this.credits.TabIndex = 4;
            this.credits.TextAlignment = System.Drawing.ContentAlignment.MiddleCenter;
            //
            // students
            //
            this.students.AutoSize = false;
            this.students.BackColor = System.Drawing.Color.FromArgb(((int)(((byte)(229)))), ((int)(((byte)(241)))), ((int)(((byte)(251)))));
            this.students.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.students.Location = new System.Drawing.Point(853, 3);
            this.students.Name = "students";
            this.students.Size = new System.Drawing.Size(164, 44);
            this.students.TabIndex = 5;
            this.students.TextAlignment = System.Drawing.ContentAlignment.MiddleCenter;
            //
            // tabs
            //
            this.tabs.Controls.Add(this.executive);
            this.tabs.Controls.Add(this.revenue);
            this.tabs.Controls.Add(this.recovery);
            this.tabs.Controls.Add(this.heads);
            this.tabs.Controls.Add(this.audit);
            this.tabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.tabs.Location = new System.Drawing.Point(15, 213);
            this.tabs.Name = "tabs";
            this.tabs.SelectedPage = this.executive;
            this.tabs.Size = new System.Drawing.Size(1190, 401);
            this.tabs.TabIndex = 5;
            //
            // executive
            //
            this.executive.Controls.Add(this.executiveLayout);
            this.executive.ItemSize = new System.Drawing.SizeF(154F, 28F);
            this.executive.Location = new System.Drawing.Point(10, 37);
            this.executive.Name = "executive";
            this.executive.Size = new System.Drawing.Size(1169, 353);
            this.executive.Text = "Executive Command Center";
            //
            // executiveLayout
            //
            this.executiveLayout.ColumnCount = 2;
            this.executiveLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 68F));
            this.executiveLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 32F));
            this.executiveLayout.Controls.Add(this.executiveGrid, 0, 0);
            this.executiveLayout.Controls.Add(this.realizationLayout, 1, 0);
            this.executiveLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.executiveLayout.Location = new System.Drawing.Point(0, 0);
            this.executiveLayout.Name = "executiveLayout";
            this.executiveLayout.RowCount = 1;
            this.executiveLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.executiveLayout.Size = new System.Drawing.Size(1169, 353);
            this.executiveLayout.TabIndex = 0;
            //
            // executiveGrid
            //
            this.executiveGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.executiveGrid.Location = new System.Drawing.Point(3, 3);
            //
            //
            //
            this.executiveGrid.MasterTemplate.AllowAddNewRow = false;
            this.executiveGrid.MasterTemplate.AllowDeleteRow = false;
            this.executiveGrid.MasterTemplate.ViewDefinition = tableViewDefinition6;
            this.executiveGrid.Name = "executiveGrid";
            this.executiveGrid.ReadOnly = true;
            this.executiveGrid.ShowGroupPanel = false;
            this.executiveGrid.Size = new System.Drawing.Size(788, 347);
            this.executiveGrid.TabIndex = 0;
            //
            // realizationLayout
            //
            this.realizationLayout.ColumnCount = 1;
            this.realizationLayout.Controls.Add(this.realizationHeading, 0, 0);
            this.realizationLayout.Controls.Add(this.realizationChart, 0, 1);
            this.realizationLayout.Controls.Add(this.realizationSummary, 0, 2);
            this.realizationLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.realizationLayout.Location = new System.Drawing.Point(797, 3);
            this.realizationLayout.Name = "realizationLayout";
            this.realizationLayout.Padding = new System.Windows.Forms.Padding(5, 0, 5, 1);
            this.realizationLayout.RowCount = 3;
            this.realizationLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.realizationLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.realizationLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 44F));
            this.realizationLayout.Size = new System.Drawing.Size(369, 347);
            this.realizationLayout.TabIndex = 1;
            //
            // realizationHeading
            //
            this.realizationHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.realizationHeading.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.realizationHeading.Location = new System.Drawing.Point(8, 3);
            this.realizationHeading.Name = "realizationHeading";
            this.realizationHeading.Size = new System.Drawing.Size(134, 21);
            this.realizationHeading.TabIndex = 0;
            this.realizationHeading.Text = "Revenue realization";
            //
            // realizationChart
            //
            chartArea5.Name = "RevenueRealization";
            this.realizationChart.ChartAreas.Add(chartArea5);
            this.realizationChart.Dock = System.Windows.Forms.DockStyle.Fill;
            legend4.Docking = System.Windows.Forms.DataVisualization.Charting.Docking.Bottom;
            legend4.Name = "Legend1";
            this.realizationChart.Legends.Add(legend4);
            this.realizationChart.Location = new System.Drawing.Point(8, 30);
            this.realizationChart.Name = "realizationChart";
            this.realizationChart.Size = new System.Drawing.Size(353, 269);
            this.realizationChart.TabIndex = 1;
            //
            // realizationSummary
            //
            this.realizationSummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.realizationSummary.Location = new System.Drawing.Point(8, 305);
            this.realizationSummary.Name = "realizationSummary";
            this.realizationSummary.Size = new System.Drawing.Size(2, 2);
            this.realizationSummary.TabIndex = 2;
            //
            // revenue
            //
            this.revenue.Controls.Add(this.revenueLayout);
            this.revenue.ItemSize = new System.Drawing.SizeF(120F, 28F);
            this.revenue.Location = new System.Drawing.Point(0, 0);
            this.revenue.Name = "revenue";
            this.revenue.Size = new System.Drawing.Size(200, 100);
            this.revenue.Text = "Revenue Intelligence";
            //
            // revenueLayout
            //
            this.revenueLayout.ColumnCount = 3;
            this.revenueLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 64F));
            this.revenueLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 36F));
            this.revenueLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 109F));
            this.revenueLayout.Controls.Add(this.trendSummary, 0, 0);
            this.revenueLayout.Controls.Add(this.forecastDetails, 2, 0);
            this.revenueLayout.Controls.Add(this.monthlyChart, 0, 1);
            this.revenueLayout.Controls.Add(this.revenueComposition, 1, 1);
            this.revenueLayout.Controls.Add(this.revenueGrid, 0, 2);
            this.revenueLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.revenueLayout.Location = new System.Drawing.Point(0, 0);
            this.revenueLayout.Name = "revenueLayout";
            this.revenueLayout.RowCount = 3;
            this.revenueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.revenueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 57F));
            this.revenueLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 43F));
            this.revenueLayout.Size = new System.Drawing.Size(200, 100);
            this.revenueLayout.TabIndex = 0;
            //
            // trendSummary
            //
            this.revenueLayout.SetColumnSpan(this.trendSummary, 2);
            this.trendSummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.trendSummary.Location = new System.Drawing.Point(3, 3);
            this.trendSummary.Name = "trendSummary";
            this.trendSummary.Size = new System.Drawing.Size(84, 28);
            this.trendSummary.TabIndex = 0;
            this.trendSummary.Text = "Collection trends";
            //
            // forecastDetails
            //
            this.forecastDetails.Dock = System.Windows.Forms.DockStyle.Fill;
            this.forecastDetails.Location = new System.Drawing.Point(93, 3);
            this.forecastDetails.Name = "forecastDetails";
            this.forecastDetails.Size = new System.Drawing.Size(104, 28);
            this.forecastDetails.TabIndex = 1;
            this.forecastDetails.Text = "Forecast method";
            //
            // monthlyChart
            //
            chartArea6.AxisX.Interval = 1D;
            chartArea6.AxisX.MajorGrid.Enabled = false;
            chartArea6.AxisY.MajorGrid.LineColor = System.Drawing.Color.Gainsboro;
            chartArea6.AxisY.Title = "Rupees";
            chartArea6.Name = "MonthlyReceipts";
            this.monthlyChart.ChartAreas.Add(chartArea6);
            this.monthlyChart.Dock = System.Windows.Forms.DockStyle.Fill;
            legend5.Docking = System.Windows.Forms.DataVisualization.Charting.Docking.Top;
            legend5.Name = "Legend1";
            this.monthlyChart.Legends.Add(legend5);
            this.monthlyChart.Location = new System.Drawing.Point(3, 37);
            this.monthlyChart.Name = "monthlyChart";
            this.monthlyChart.Size = new System.Drawing.Size(52, 31);
            this.monthlyChart.TabIndex = 2;
            //
            // revenueComposition
            //
            this.revenueComposition.ColumnCount = 2;
            this.revenueLayout.SetColumnSpan(this.revenueComposition, 2);
            this.revenueComposition.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 53F));
            this.revenueComposition.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 47F));
            this.revenueComposition.Controls.Add(this.revenueBridge, 0, 0);
            this.revenueComposition.Controls.Add(this.concessionImpact, 1, 0);
            this.revenueComposition.Dock = System.Windows.Forms.DockStyle.Fill;
            this.revenueComposition.Location = new System.Drawing.Point(61, 37);
            this.revenueComposition.Name = "revenueComposition";
            this.revenueComposition.RowCount = 1;
            this.revenueComposition.Size = new System.Drawing.Size(136, 31);
            this.revenueComposition.TabIndex = 3;
            //
            // revenueBridge
            //
            chartArea7.AxisX.Interval = 1D;
            chartArea7.AxisX.MajorGrid.Enabled = false;
            chartArea7.AxisY.MajorGrid.LineColor = System.Drawing.Color.Gainsboro;
            chartArea7.Name = "RevenueBridge";
            this.revenueBridge.ChartAreas.Add(chartArea7);
            this.revenueBridge.Dock = System.Windows.Forms.DockStyle.Fill;
            this.revenueBridge.Location = new System.Drawing.Point(3, 3);
            this.revenueBridge.Name = "revenueBridge";
            this.revenueBridge.Size = new System.Drawing.Size(66, 300);
            this.revenueBridge.TabIndex = 0;
            title2.Name = "Title1";
            title2.Text = "Revenue bridge · selected session";
            this.revenueBridge.Titles.Add(title2);
            //
            // concessionImpact
            //
            chartArea8.Name = "ConcessionImpact";
            this.concessionImpact.ChartAreas.Add(chartArea8);
            this.concessionImpact.Dock = System.Windows.Forms.DockStyle.Fill;
            legend6.Docking = System.Windows.Forms.DataVisualization.Charting.Docking.Bottom;
            legend6.Name = "Legend1";
            this.concessionImpact.Legends.Add(legend6);
            this.concessionImpact.Location = new System.Drawing.Point(75, 3);
            this.concessionImpact.Name = "concessionImpact";
            this.concessionImpact.Size = new System.Drawing.Size(58, 300);
            this.concessionImpact.TabIndex = 1;
            title3.Name = "Title1";
            title3.Text = "Concession impact";
            this.concessionImpact.Titles.Add(title3);
            //
            // revenueGrid
            //
            this.revenueLayout.SetColumnSpan(this.revenueGrid, 3);
            this.revenueGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.revenueGrid.Location = new System.Drawing.Point(3, 74);
            //
            //
            //
            this.revenueGrid.MasterTemplate.AllowAddNewRow = false;
            this.revenueGrid.MasterTemplate.AllowDeleteRow = false;
            this.revenueGrid.MasterTemplate.ViewDefinition = tableViewDefinition7;
            this.revenueGrid.Name = "revenueGrid";
            this.revenueGrid.ReadOnly = true;
            this.revenueGrid.ShowGroupPanel = false;
            this.revenueGrid.Size = new System.Drawing.Size(194, 23);
            this.revenueGrid.TabIndex = 4;
            //
            // recovery
            //
            this.recovery.Controls.Add(this.recoveryLayout);
            this.recovery.ItemSize = new System.Drawing.SizeF(141F, 28F);
            this.recovery.Location = new System.Drawing.Point(0, 0);
            this.recovery.Name = "recovery";
            this.recovery.Size = new System.Drawing.Size(200, 100);
            this.recovery.Text = "Collections && Recovery";
            //
            // recoveryLayout
            //
            this.recoveryLayout.ColumnCount = 1;
            this.recoveryLayout.Controls.Add(this.recoveryHeading, 0, 0);
            this.recoveryLayout.Controls.Add(this.recoveryGrid, 0, 1);
            this.recoveryLayout.Controls.Add(this.recoveryActions, 0, 2);
            this.recoveryLayout.Controls.Add(this.recoveryChart, 0, 3);
            this.recoveryLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.recoveryLayout.Location = new System.Drawing.Point(0, 0);
            this.recoveryLayout.Name = "recoveryLayout";
            this.recoveryLayout.RowCount = 4;
            this.recoveryLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.recoveryLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 55F));
            this.recoveryLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.AutoSize));
            this.recoveryLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 45F));
            this.recoveryLayout.Size = new System.Drawing.Size(200, 100);
            this.recoveryLayout.TabIndex = 0;
            //
            // recoveryHeading
            //
            this.recoveryHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.recoveryHeading.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.recoveryHeading.Location = new System.Drawing.Point(3, 3);
            this.recoveryHeading.Name = "recoveryHeading";
            this.recoveryHeading.Size = new System.Drawing.Size(480, 22);
            this.recoveryHeading.TabIndex = 0;
            this.recoveryHeading.Text = "Prioritized student balances";
            //
            // recoveryGrid
            //
            this.recoveryGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.recoveryGrid.Location = new System.Drawing.Point(3, 31);
            //
            //
            //
            this.recoveryGrid.MasterTemplate.AllowAddNewRow = false;
            this.recoveryGrid.MasterTemplate.AllowDeleteRow = false;
            this.recoveryGrid.MasterTemplate.ViewDefinition = tableViewDefinition8;
            this.recoveryGrid.Name = "recoveryGrid";
            this.recoveryGrid.ReadOnly = true;
            this.recoveryGrid.ShowGroupPanel = false;
            this.recoveryGrid.Size = new System.Drawing.Size(480, 16);
            this.recoveryGrid.TabIndex = 1;
            //
            // recoveryBalances
            //
            this.recoveryBalances.Location = new System.Drawing.Point(3, 53);
            this.recoveryBalances.Name = "recoveryBalances";
            this.recoveryBalances.Size = new System.Drawing.Size(210, 24);
            this.recoveryBalances.TabIndex = 2;
            this.recoveryBalances.Text = "View all supporting balances";
            this.recoveryActions.Name = "recoveryActions";
            this.recoveryActions.AutoSize = true;
            this.recoveryActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.recoveryActions.Controls.Add(this.recoveryBalances);
            this.recoveryActions.Controls.Add(this.recoveryReminders);
            this.recoveryActions.Controls.Add(this.recoveryCommunication);
            this.recoveryActions.Controls.Add(this.recoveryHistory);
            this.recoveryReminders.Name = "recoveryReminders";
            this.recoveryReminders.Text = "Fee reminders";
            this.recoveryReminders.AutoSize = true;
            this.recoveryReminders.Click += RecoveryRemindersClick;
            this.recoveryCommunication.Name = "recoveryCommunication";
            this.recoveryCommunication.Text = "Communication center";
            this.recoveryCommunication.AutoSize = true;
            this.recoveryCommunication.Click += RecoveryCommunicationClick;
            this.recoveryHistory.Name = "recoveryHistory";
            this.recoveryHistory.Text = "Reminder history";
            this.recoveryHistory.AutoSize = true;
            this.recoveryHistory.Click += RecoveryHistoryClick;
            //
            // recoveryChart
            //
            this.recoveryChart.AreaDesign = cartesianArea2;
            this.recoveryChart.Dock = System.Windows.Forms.DockStyle.Fill;
            this.recoveryChart.Location = new System.Drawing.Point(3, 85);
            this.recoveryChart.Name = "recoveryChart";
            this.recoveryChart.ShowGrid = false;
            this.recoveryChart.ShowTitle = true;
            this.recoveryChart.Size = new System.Drawing.Size(480, 12);
            this.recoveryChart.TabIndex = 3;
            this.recoveryChart.Title = "Course-wise recovery opportunity";
            //
            // heads
            //
            this.heads.Controls.Add(this.headsLayout);
            this.heads.ItemSize = new System.Drawing.SizeF(110F, 28F);
            this.heads.Location = new System.Drawing.Point(0, 0);
            this.heads.Name = "heads";
            this.heads.Size = new System.Drawing.Size(200, 100);
            this.heads.Text = "Fee Head Analytics";
            //
            // headsLayout
            //
            this.headsLayout.ColumnCount = 2;
            this.headsLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 66F));
            this.headsLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 34F));
            this.headsLayout.Controls.Add(this.headsGrid, 0, 0);
            this.headsLayout.Controls.Add(this.headChartLayout, 1, 0);
            this.headsLayout.Controls.Add(this.headSupporting, 0, 1);
            this.headsLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.headsLayout.Location = new System.Drawing.Point(0, 0);
            this.headsLayout.Name = "headsLayout";
            this.headsLayout.RowCount = 2;
            this.headsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.headsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 34F));
            this.headsLayout.Size = new System.Drawing.Size(200, 100);
            this.headsLayout.TabIndex = 0;
            //
            // headsGrid
            //
            this.headsGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.headsGrid.Location = new System.Drawing.Point(3, 3);
            //
            //
            //
            this.headsGrid.MasterTemplate.AllowAddNewRow = false;
            this.headsGrid.MasterTemplate.AllowDeleteRow = false;
            this.headsGrid.MasterTemplate.ViewDefinition = tableViewDefinition9;
            this.headsGrid.Name = "headsGrid";
            this.headsGrid.ReadOnly = true;
            this.headsGrid.ShowGroupPanel = false;
            this.headsGrid.Size = new System.Drawing.Size(126, 60);
            this.headsGrid.TabIndex = 0;
            //
            // headChartLayout
            //
            this.headChartLayout.ColumnCount = 1;
            this.headChartLayout.Controls.Add(this.headChartHeading, 0, 0);
            this.headChartLayout.Controls.Add(this.headContribution, 0, 1);
            this.headChartLayout.Controls.Add(this.headChartStatus, 0, 2);
            this.headChartLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.headChartLayout.Location = new System.Drawing.Point(135, 3);
            this.headChartLayout.Name = "headChartLayout";
            this.headChartLayout.RowCount = 3;
            this.headsLayout.SetRowSpan(this.headChartLayout, 2);
            this.headChartLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.headChartLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.headChartLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 33F));
            this.headChartLayout.Size = new System.Drawing.Size(62, 94);
            this.headChartLayout.TabIndex = 1;
            //
            // headChartHeading
            //
            this.headChartHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.headChartHeading.Font = new System.Drawing.Font("Segoe UI", 10F, System.Drawing.FontStyle.Bold);
            this.headChartHeading.Location = new System.Drawing.Point(3, 3);
            this.headChartHeading.Name = "headChartHeading";
            this.headChartHeading.Size = new System.Drawing.Size(300, 21);
            this.headChartHeading.TabIndex = 0;
            this.headChartHeading.Text = "Fee head contribution · net demand";
            //
            // headContribution
            //
            chartArea9.Name = "FeeHeadContribution";
            this.headContribution.ChartAreas.Add(chartArea9);
            this.headContribution.Dock = System.Windows.Forms.DockStyle.Fill;
            legend7.Docking = System.Windows.Forms.DataVisualization.Charting.Docking.Bottom;
            legend7.Name = "Legend1";
            this.headContribution.Legends.Add(legend7);
            this.headContribution.Location = new System.Drawing.Point(3, 30);
            this.headContribution.Name = "headContribution";
            this.headContribution.Size = new System.Drawing.Size(300, 28);
            this.headContribution.TabIndex = 1;
            //
            // headChartStatus
            //
            this.headChartStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.headChartStatus.Location = new System.Drawing.Point(3, 64);
            this.headChartStatus.Name = "headChartStatus";
            this.headChartStatus.Size = new System.Drawing.Size(300, 27);
            this.headChartStatus.TabIndex = 2;
            //
            // headSupporting
            //
            this.headSupporting.Enabled = false;
            this.headSupporting.Location = new System.Drawing.Point(3, 69);
            this.headSupporting.Name = "headSupporting";
            this.headSupporting.Size = new System.Drawing.Size(126, 24);
            this.headSupporting.TabIndex = 2;
            this.headSupporting.Text = "Supporting accounts";
            //
            // audit
            //
            this.audit.Controls.Add(this.auditLayout);
            this.audit.ItemSize = new System.Drawing.SizeF(136F, 28F);
            this.audit.Location = new System.Drawing.Point(0, 0);
            this.audit.Name = "audit";
            this.audit.Size = new System.Drawing.Size(200, 100);
            this.audit.Text = "Transactional Audit Grid";
            //
            // auditLayout
            //
            this.auditLayout.ColumnCount = 1;
            this.auditLayout.Controls.Add(this.auditActions, 0, 0);
            this.auditLayout.Controls.Add(this.auditGrid, 0, 1);
            this.auditLayout.Controls.Add(this.openFeeAuditLog, 0, 2);
            this.auditLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.auditLayout.Location = new System.Drawing.Point(0, 0);
            this.auditLayout.Name = "auditLayout";
            this.auditLayout.RowCount = 3;
            this.auditLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 32F));
            this.auditLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.auditLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.AutoSize));
            this.auditLayout.Size = new System.Drawing.Size(200, 100);
            this.auditLayout.TabIndex = 0;
            //
            // auditActions
            //
            this.auditActions.Controls.Add(this.auditViewLabel);
            this.auditActions.Controls.Add(this.auditView);
            this.auditActions.Controls.Add(this.inspectTransaction);
            this.auditActions.Controls.Add(this.exportAuditSelection);
            this.auditActions.Controls.Add(this.auditColumns);
            this.auditActions.Controls.Add(this.resetAuditGrid);
            this.auditActions.Controls.Add(this.auditPageSizeLabel);
            this.auditActions.Controls.Add(this.auditPageSize);
            this.auditActions.Controls.Add(this.auditGridSummary);
            this.auditActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.auditActions.Location = new System.Drawing.Point(3, 3);
            this.auditActions.Name = "auditActions";
            this.auditActions.Size = new System.Drawing.Size(240, 26);
            this.auditActions.TabIndex = 0;
            //
            // auditViewLabel
            //
            this.auditViewLabel.Location = new System.Drawing.Point(3, 8);
            this.auditViewLabel.Margin = new System.Windows.Forms.Padding(3, 8, 2, 0);
            this.auditViewLabel.Name = "auditViewLabel";
            this.auditViewLabel.Size = new System.Drawing.Size(100, 18);
            this.auditViewLabel.TabIndex = 0;
            this.auditViewLabel.Text = "View";
            //
            // auditView
            //
            this.auditView.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.auditView.Location = new System.Drawing.Point(3, 29);
            this.auditView.Name = "auditView";
            this.auditView.Size = new System.Drawing.Size(140, 20);
            this.auditView.TabIndex = 1;
            //
            // inspectTransaction
            //
            this.inspectTransaction.Enabled = false;
            this.inspectTransaction.Location = new System.Drawing.Point(3, 55);
            this.inspectTransaction.Name = "inspectTransaction";
            this.inspectTransaction.Size = new System.Drawing.Size(120, 24);
            this.inspectTransaction.TabIndex = 2;
            this.inspectTransaction.Text = "Inspect selection";
            //
            // exportAuditSelection
            //
            this.exportAuditSelection.Enabled = false;
            this.exportAuditSelection.Location = new System.Drawing.Point(3, 85);
            this.exportAuditSelection.Name = "exportAuditSelection";
            this.exportAuditSelection.Size = new System.Drawing.Size(109, 24);
            this.exportAuditSelection.TabIndex = 3;
            this.exportAuditSelection.Text = "Export selection";
            this.openFeeAuditLog.Name = "openFeeAuditLog";
            this.openFeeAuditLog.Text = "Open Fee Audit Log";
            this.openFeeAuditLog.AutoSize = true;
            this.openFeeAuditLog.Click += OpenFeeAuditLogClick;
            //
            // auditColumns
            //
            this.auditColumns.Location = new System.Drawing.Point(118, 85);
            this.auditColumns.Name = "auditColumns";
            this.auditColumns.Size = new System.Drawing.Size(110, 24);
            this.auditColumns.TabIndex = 4;
            this.auditColumns.Text = "Columns";
            //
            // resetAuditGrid
            //
            this.resetAuditGrid.Location = new System.Drawing.Point(3, 115);
            this.resetAuditGrid.Name = "resetAuditGrid";
            this.resetAuditGrid.Size = new System.Drawing.Size(110, 24);
            this.resetAuditGrid.TabIndex = 5;
            this.resetAuditGrid.Text = "Reset grid";
            //
            // auditPageSizeLabel
            //
            this.auditPageSizeLabel.Location = new System.Drawing.Point(119, 120);
            this.auditPageSizeLabel.Margin = new System.Windows.Forms.Padding(3, 8, 2, 0);
            this.auditPageSizeLabel.Name = "auditPageSizeLabel";
            this.auditPageSizeLabel.Size = new System.Drawing.Size(100, 18);
            this.auditPageSizeLabel.TabIndex = 6;
            this.auditPageSizeLabel.Text = "Rows per page";
            //
            // auditPageSize
            //
            this.auditPageSize.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.auditPageSize.Location = new System.Drawing.Point(3, 145);
            this.auditPageSize.Name = "auditPageSize";
            this.auditPageSize.Size = new System.Drawing.Size(58, 20);
            this.auditPageSize.TabIndex = 7;
            //
            // auditGridSummary
            //
            this.auditGridSummary.Location = new System.Drawing.Point(67, 145);
            this.auditGridSummary.Name = "auditGridSummary";
            this.auditGridSummary.Size = new System.Drawing.Size(100, 18);
            this.auditGridSummary.TabIndex = 8;
            //
            // auditGrid
            //
            this.auditGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.auditGrid.Location = new System.Drawing.Point(3, 35);
            //
            //
            //
            this.auditGrid.MasterTemplate.AllowAddNewRow = false;
            this.auditGrid.MasterTemplate.AllowDeleteRow = false;
            this.auditGrid.MasterTemplate.EnableFiltering = true;
            this.auditGrid.MasterTemplate.EnablePaging = true;
            this.auditGrid.MasterTemplate.MultiSelect = true;
            this.auditGrid.MasterTemplate.PageSize = 25;
            this.auditGrid.MasterTemplate.ViewDefinition = tableViewDefinition10;
            this.auditGrid.Name = "auditGrid";
            this.auditGrid.ReadOnly = true;
            this.auditGrid.ShowGroupPanel = false;
            this.auditGrid.Size = new System.Drawing.Size(240, 62);
            this.auditGrid.TabIndex = 1;
            //
            // status
            //
            this.status.Dock = System.Windows.Forms.DockStyle.Fill;
            this.status.Location = new System.Drawing.Point(15, 620);
            this.status.Name = "status";
            this.status.Size = new System.Drawing.Size(154, 18);
            this.status.TabIndex = 6;
            this.status.Text = "Loading the local fee ledger…";
            //
            // FeeIntelligence
            //
            this.AutoScaleDimensions = new System.Drawing.SizeF(6F, 13F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1220, 650);
            this.Controls.Add(this.layout);
            this.Name = "FeeIntelligence";
            //
            //
            //
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Fee Intelligence";
            this.layout.ResumeLayout(false);
            this.layout.PerformLayout();
            this.toolbar.ResumeLayout(false);
            this.toolbar.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.refresh)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.csv)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.xlsx)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.pdf)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.print)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.scheduled)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.analysis)).EndInit();
            this.basic.ResumeLayout(false);
            this.basic.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.year)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.coursesLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.courses)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.sectionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.section)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.headLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.head)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.structureLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.structure)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.groupLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.group)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.apply)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reset)).EndInit();
            this.advanced.ResumeLayout(false);
            this.advanced.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.fromLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.from)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.throughLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.through)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.modesLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.modes)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.balanceLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.balance)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.categoryLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.category)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seat)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.populationLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.population)).EndInit();
            this.query.ResumeLayout(false);
            this.query.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.search)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.exceptions)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.savePreset)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.loadPreset)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodInfo)).EndInit();
            this.metrics.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.demand)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.collected)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.outstanding)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessions)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.credits)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.students)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.tabs)).EndInit();
            this.tabs.ResumeLayout(false);
            this.executive.ResumeLayout(false);
            this.executiveLayout.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.executiveGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.executiveGrid)).EndInit();
            this.realizationLayout.ResumeLayout(false);
            this.realizationLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.realizationHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.realizationChart)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.realizationSummary)).EndInit();
            this.revenue.ResumeLayout(false);
            this.revenueLayout.ResumeLayout(false);
            this.revenueLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.trendSummary)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.forecastDetails)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthlyChart)).EndInit();
            this.revenueComposition.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.revenueBridge)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.concessionImpact)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.revenueGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.revenueGrid)).EndInit();
            this.recovery.ResumeLayout(false);
            this.recoveryLayout.ResumeLayout(false);
            this.recoveryLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryBalances)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.recoveryChart)).EndInit();
            this.heads.ResumeLayout(false);
            this.headsLayout.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.headsGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.headsGrid)).EndInit();
            this.headChartLayout.ResumeLayout(false);
            this.headChartLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.headChartHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.headContribution)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.headChartStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.headSupporting)).EndInit();
            this.audit.ResumeLayout(false);
            this.auditLayout.ResumeLayout(false);
            this.auditActions.ResumeLayout(false);
            this.auditActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.auditViewLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditView)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.inspectTransaction)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.exportAuditSelection)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditColumns)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.resetAuditGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditPageSizeLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditPageSize)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditGridSummary)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.auditGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.status)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }

    private TableLayoutPanel revenueComposition;
}
