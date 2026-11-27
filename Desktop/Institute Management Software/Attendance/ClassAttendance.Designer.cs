using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class ClassAttendance
{
    private TableLayoutPanel layout = null!;
    private RadLabel heading = null!;
    private RadLabel subtitle = null!;
    private RadLabel metrics = null!;
    private RadLabel feedback = null!;
    private RadLabel pageNote = null!;
    private TableLayoutPanel toolbar = null!;
    private RadLabel yearLabel = null!;
    private RadLabel monthLabel = null!;
    private RadLabel scopeLabel = null!;
    private RadLabel selectedClassesLabel = null!;
    private RadDropDownList academicYear = null!;
    private TableLayoutPanel monthNavigation = null!;
    private RadButton previousMonth = null!;
    private RadButton nextMonth = null!;
    private RadDropDownList monthChoice = null!;
    private RadDropDownList applyScope = null!;
    private CheckedListBox selectedClasses = null!;
    private TableLayoutPanel toolbarFooter = null!;
    private FlowLayoutPanel toolbarActions = null!;
    private RadButton copyPrevious = null!;
    private RadButton autoCalculate = null!;
    private RadButton saveCalendar = null!;
    private RadButton undoButton = null!;
    private RadButton redoButton = null!;
    private RadButton reloadCalendar = null!;
    private RadButton changeHistory = null!;
    private RadButton reconcileTotals = null!;
    private RadDropDownButton approvals = null!;
    private RadMenuItem approveMonth = null!;
    private RadMenuItem reopenMonth = null!;
    private RadMenuItem exportCalendar = null!;
    private RadMenuItem downloadImportTemplate = null!;
    private RadMenuItem importCalendar = null!;
    private RadLabel stateLabel = null!;
    private RadPageView calendarTabs = null!;
    private RadPageViewPage dayPage = null!;
    private RadPageViewPage monthPage = null!;
    private TableLayoutPanel dayLayout = null!;
    private TableLayoutPanel calendarLayout = null!;
    private FlowLayoutPanel calendarHeader = null!;
    private RadLabel monthHeading = null!;
    private RadButton today = null!;
    private RadLabel calendarTotals = null!;
    private FlowLayoutPanel bulkActions = null!;
    private RadButton markWorking = null!;
    private RadButton markHolidays = null!;
    private RadButton markWeekdays = null!;
    private RadButton markWeekends = null!;
    private RadButton clearDates = null!;
    private RadButton weeklyTemplate = null!;
    private RadGridView calendarGrid = null!;
    private GridViewTextBoxColumn daySun = null!;
    private GridViewTextBoxColumn dayMon = null!;
    private GridViewTextBoxColumn dayTue = null!;
    private GridViewTextBoxColumn dayWed = null!;
    private GridViewTextBoxColumn dayThu = null!;
    private GridViewTextBoxColumn dayFri = null!;
    private GridViewTextBoxColumn daySat = null!;
    private FlowLayoutPanel calendarFooter = null!;
    private RadButton restoreDates = null!;
    private RadButton applyRange = null!;
    private TableLayoutPanel daySidebar = null!;
    private TableLayoutPanel dayEditor = null!;
    private RadLabel editorHeading = null!;
    private RadDateTimePicker dayDate = null!;
    private FlowLayoutPanel statusOptions = null!;
    private RadRadioButton statusWorking = null!;
    private RadRadioButton statusHoliday = null!;
    private RadRadioButton statusUnmarked = null!;
    private RadLabel hoursHeading = null!;
    private RadLabel periodsHeading = null!;
    private RadTextBox dayHours = null!;
    private RadTextBox dayPeriods = null!;
    private RadLabel startHeading = null!;
    private RadLabel endHeading = null!;
    private RadTextBox dayStart = null!;
    private RadTextBox dayEnd = null!;
    private RadLabel holidayHeading = null!;
    private RadLabel noteLabel = null!;
    private RadDropDownList holidayType = null!;
    private RadTextBox dayNote = null!;
    private RadButton applyDay = null!;
    private RadLabel editorOrigin = null!;
    private RadLabel daySummaryTitle = null!;
    private RadGridView daySummary = null!;
    private GridViewTextBoxColumn daySummaryClass = null!;
    private GridViewTextBoxColumn daySummaryWorking = null!;
    private GridViewTextBoxColumn daySummaryHolidays = null!;
    private GridViewTextBoxColumn daySummaryHours = null!;
    private TableLayoutPanel monthLayout = null!;
    private TableLayoutPanel monthMatrixLayout = null!;
    private RadLabel monthGridTitle = null!;
    private RadCheckBox selectAllMonths = null!;
    private RadGridView monthGrid = null!;
    private GridViewCheckBoxColumn monthPick = null!;
    private GridViewTextBoxColumn monthCellName = null!;
    private GridViewTextBoxColumn monthCellWorking = null!;
    private GridViewTextBoxColumn monthCellHolidays = null!;
    private GridViewTextBoxColumn monthCellCalendarDays = null!;
    private GridViewTextBoxColumn monthCellHours = null!;
    private GridViewTextBoxColumn monthCellUnmarked = null!;
    private GridViewTextBoxColumn monthCellSource = null!;
    private RadLabel annualTotal = null!;
    private TableLayoutPanel monthSidebar = null!;
    private RadLabel applyWorkingHeading = null!;
    private FlowLayoutPanel monthScopeActions = null!;
    private RadButton instituteScope = null!;
    private RadButton multiScope = null!;
    private RadLabel monthScope = null!;
    private RadLabel quickHeading = null!;
    private FlowLayoutPanel quickActions = null!;
    private RadButton sameDays = null!;
    private RadButton copyMonth = null!;
    private RadButton resetMonths = null!;
    private RadButton clearMonths = null!;
    private RadButton restoreMonths = null!;
    private RadButton autoMonths = null!;
    private RadLabel monthSummaryTitle = null!;
    private RadGridView monthSummary = null!;
    private GridViewTextBoxColumn monthSummaryClass = null!;
    private GridViewTextBoxColumn monthSummaryWorking = null!;
    private GridViewTextBoxColumn monthSummaryHolidays = null!;
    private GridViewTextBoxColumn monthSummaryHours = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn11 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn1 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn12 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn13 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn14 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn15 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn16 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn17 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn18 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn19 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn20 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn21 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn22 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            this.layout = new System.Windows.Forms.TableLayoutPanel();
            this.heading = new Telerik.WinControls.UI.RadLabel();
            this.subtitle = new Telerik.WinControls.UI.RadLabel();
            this.metrics = new Telerik.WinControls.UI.RadLabel();
            this.toolbar = new System.Windows.Forms.TableLayoutPanel();
            this.yearLabel = new Telerik.WinControls.UI.RadLabel();
            this.monthLabel = new Telerik.WinControls.UI.RadLabel();
            this.scopeLabel = new Telerik.WinControls.UI.RadLabel();
            this.selectedClassesLabel = new Telerik.WinControls.UI.RadLabel();
            this.academicYear = new Telerik.WinControls.UI.RadDropDownList();
            this.monthNavigation = new System.Windows.Forms.TableLayoutPanel();
            this.previousMonth = new Telerik.WinControls.UI.RadButton();
            this.monthChoice = new Telerik.WinControls.UI.RadDropDownList();
            this.nextMonth = new Telerik.WinControls.UI.RadButton();
            this.applyScope = new Telerik.WinControls.UI.RadDropDownList();
            this.selectedClasses = new System.Windows.Forms.CheckedListBox();
            this.toolbarFooter = new System.Windows.Forms.TableLayoutPanel();
            this.toolbarActions = new System.Windows.Forms.FlowLayoutPanel();
            this.copyPrevious = new Telerik.WinControls.UI.RadButton();
            this.autoCalculate = new Telerik.WinControls.UI.RadButton();
            this.saveCalendar = new Telerik.WinControls.UI.RadButton();
            this.undoButton = new Telerik.WinControls.UI.RadButton();
            this.redoButton = new Telerik.WinControls.UI.RadButton();
            this.reloadCalendar = new Telerik.WinControls.UI.RadButton();
            this.changeHistory = new Telerik.WinControls.UI.RadButton();
            this.reconcileTotals = new Telerik.WinControls.UI.RadButton();
            this.approvals = new Telerik.WinControls.UI.RadDropDownButton();
            this.approveMonth = new Telerik.WinControls.UI.RadMenuItem();
            this.reopenMonth = new Telerik.WinControls.UI.RadMenuItem();
            this.exportCalendar = new Telerik.WinControls.UI.RadMenuItem();
            this.importCalendar = new Telerik.WinControls.UI.RadMenuItem();
            this.downloadImportTemplate = new Telerik.WinControls.UI.RadMenuItem();
            this.feedback = new Telerik.WinControls.UI.RadLabel();
            this.stateLabel = new Telerik.WinControls.UI.RadLabel();
            this.calendarTabs = new Telerik.WinControls.UI.RadPageView();
            this.dayPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.dayLayout = new System.Windows.Forms.TableLayoutPanel();
            this.calendarLayout = new System.Windows.Forms.TableLayoutPanel();
            this.calendarHeader = new System.Windows.Forms.FlowLayoutPanel();
            this.monthHeading = new Telerik.WinControls.UI.RadLabel();
            this.today = new Telerik.WinControls.UI.RadButton();
            this.calendarTotals = new Telerik.WinControls.UI.RadLabel();
            this.bulkActions = new System.Windows.Forms.FlowLayoutPanel();
            this.markWorking = new Telerik.WinControls.UI.RadButton();
            this.markHolidays = new Telerik.WinControls.UI.RadButton();
            this.markWeekdays = new Telerik.WinControls.UI.RadButton();
            this.markWeekends = new Telerik.WinControls.UI.RadButton();
            this.clearDates = new Telerik.WinControls.UI.RadButton();
            this.weeklyTemplate = new Telerik.WinControls.UI.RadButton();
            this.calendarGrid = new Telerik.WinControls.UI.RadGridView();
            this.calendarFooter = new System.Windows.Forms.FlowLayoutPanel();
            this.restoreDates = new Telerik.WinControls.UI.RadButton();
            this.applyRange = new Telerik.WinControls.UI.RadButton();
            this.daySidebar = new System.Windows.Forms.TableLayoutPanel();
            this.dayEditor = new System.Windows.Forms.TableLayoutPanel();
            this.editorHeading = new Telerik.WinControls.UI.RadLabel();
            this.dayDate = new Telerik.WinControls.UI.RadDateTimePicker();
            this.statusOptions = new System.Windows.Forms.FlowLayoutPanel();
            this.statusWorking = new Telerik.WinControls.UI.RadRadioButton();
            this.statusHoliday = new Telerik.WinControls.UI.RadRadioButton();
            this.statusUnmarked = new Telerik.WinControls.UI.RadRadioButton();
            this.hoursHeading = new Telerik.WinControls.UI.RadLabel();
            this.periodsHeading = new Telerik.WinControls.UI.RadLabel();
            this.dayHours = new Telerik.WinControls.UI.RadTextBox();
            this.dayPeriods = new Telerik.WinControls.UI.RadTextBox();
            this.startHeading = new Telerik.WinControls.UI.RadLabel();
            this.endHeading = new Telerik.WinControls.UI.RadLabel();
            this.dayStart = new Telerik.WinControls.UI.RadTextBox();
            this.dayEnd = new Telerik.WinControls.UI.RadTextBox();
            this.holidayHeading = new Telerik.WinControls.UI.RadLabel();
            this.noteLabel = new Telerik.WinControls.UI.RadLabel();
            this.holidayType = new Telerik.WinControls.UI.RadDropDownList();
            this.dayNote = new Telerik.WinControls.UI.RadTextBox();
            this.applyDay = new Telerik.WinControls.UI.RadButton();
            this.editorOrigin = new Telerik.WinControls.UI.RadLabel();
            this.daySummaryTitle = new Telerik.WinControls.UI.RadLabel();
            this.daySummary = new Telerik.WinControls.UI.RadGridView();
            this.monthPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.monthLayout = new System.Windows.Forms.TableLayoutPanel();
            this.monthMatrixLayout = new System.Windows.Forms.TableLayoutPanel();
            this.monthGridTitle = new Telerik.WinControls.UI.RadLabel();
            this.selectAllMonths = new Telerik.WinControls.UI.RadCheckBox();
            this.monthGrid = new Telerik.WinControls.UI.RadGridView();
            this.annualTotal = new Telerik.WinControls.UI.RadLabel();
            this.monthSidebar = new System.Windows.Forms.TableLayoutPanel();
            this.applyWorkingHeading = new Telerik.WinControls.UI.RadLabel();
            this.monthScopeActions = new System.Windows.Forms.FlowLayoutPanel();
            this.instituteScope = new Telerik.WinControls.UI.RadButton();
            this.multiScope = new Telerik.WinControls.UI.RadButton();
            this.monthScope = new Telerik.WinControls.UI.RadLabel();
            this.quickHeading = new Telerik.WinControls.UI.RadLabel();
            this.quickActions = new System.Windows.Forms.FlowLayoutPanel();
            this.sameDays = new Telerik.WinControls.UI.RadButton();
            this.copyMonth = new Telerik.WinControls.UI.RadButton();
            this.resetMonths = new Telerik.WinControls.UI.RadButton();
            this.clearMonths = new Telerik.WinControls.UI.RadButton();
            this.restoreMonths = new Telerik.WinControls.UI.RadButton();
            this.autoMonths = new Telerik.WinControls.UI.RadButton();
            this.monthSummaryTitle = new Telerik.WinControls.UI.RadLabel();
            this.monthSummary = new Telerik.WinControls.UI.RadGridView();
            this.pageNote = new Telerik.WinControls.UI.RadLabel();
            this.layout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.heading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.subtitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.metrics)).BeginInit();
            this.toolbar.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.scopeLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectedClassesLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicYear)).BeginInit();
            this.monthNavigation.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.previousMonth)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthChoice)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.nextMonth)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyScope)).BeginInit();
            this.toolbarFooter.SuspendLayout();
            this.toolbarActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.copyPrevious)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.autoCalculate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveCalendar)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.undoButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.redoButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reloadCalendar)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.changeHistory)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reconcileTotals)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.approvals)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.stateLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarTabs)).BeginInit();
            this.calendarTabs.SuspendLayout();
            this.dayPage.SuspendLayout();
            this.dayLayout.SuspendLayout();
            this.calendarLayout.SuspendLayout();
            this.calendarHeader.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.monthHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.today)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarTotals)).BeginInit();
            this.bulkActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.markWorking)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.markHolidays)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.markWeekdays)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.markWeekends)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearDates)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.weeklyTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarGrid.MasterTemplate)).BeginInit();
            this.calendarFooter.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.restoreDates)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyRange)).BeginInit();
            this.daySidebar.SuspendLayout();
            this.dayEditor.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.editorHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayDate)).BeginInit();
            this.statusOptions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.statusWorking)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusHoliday)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusUnmarked)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.hoursHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodsHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayHours)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayPeriods)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.startHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.endHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayStart)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayEnd)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidayHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.noteLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidayType)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayNote)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyDay)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.editorOrigin)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.daySummaryTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.daySummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.daySummary.MasterTemplate)).BeginInit();
            this.monthPage.SuspendLayout();
            this.monthLayout.SuspendLayout();
            this.monthMatrixLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.monthGridTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectAllMonths)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthGrid.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.annualTotal)).BeginInit();
            this.monthSidebar.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.applyWorkingHeading)).BeginInit();
            this.monthScopeActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.instituteScope)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.multiScope)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthScope)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.quickHeading)).BeginInit();
            this.quickActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.sameDays)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.copyMonth)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.resetMonths)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearMonths)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.restoreMonths)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.autoMonths)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthSummaryTitle)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthSummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthSummary.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.pageNote)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // layout
            // 
            this.layout.ColumnCount = 1;
            this.layout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.Controls.Add(this.heading, 0, 0);
            this.layout.Controls.Add(this.subtitle, 0, 1);
            this.layout.Controls.Add(this.metrics, 0, 2);
            this.layout.Controls.Add(this.toolbar, 0, 3);
            this.layout.Controls.Add(this.calendarTabs, 0, 4);
            this.layout.Controls.Add(this.pageNote, 0, 5);
            this.layout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.layout.Location = new System.Drawing.Point(0, 0);
            this.layout.Margin = new System.Windows.Forms.Padding(0);
            this.layout.Name = "layout";
            this.layout.Padding = new System.Windows.Forms.Padding(8);
            this.layout.RowCount = 6;
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 19F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 94F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.layout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.layout.Size = new System.Drawing.Size(1180, 690);
            this.layout.TabIndex = 0;
            // 
            // heading
            // 
            this.heading.AutoSize = false;
            this.heading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.heading.ForeColor = System.Drawing.Color.MidnightBlue;
            this.heading.Location = new System.Drawing.Point(11, 11);
            this.heading.Name = "heading";
            this.heading.Size = new System.Drawing.Size(1158, 20);
            this.heading.TabIndex = 0;
            this.heading.Text = "Class Attendance";
            // 
            // subtitle
            // 
            this.subtitle.AutoSize = false;
            this.subtitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.subtitle.Location = new System.Drawing.Point(11, 37);
            this.subtitle.Name = "subtitle";
            this.subtitle.Size = new System.Drawing.Size(1158, 13);
            this.subtitle.TabIndex = 1;
            this.subtitle.Text = "Mark working days, holidays and monthly working-day counts for your institute or " +
    "classes.";
            // 
            // metrics
            // 
            this.metrics.AutoSize = false;
            this.metrics.Dock = System.Windows.Forms.DockStyle.Fill;
            this.metrics.ForeColor = System.Drawing.Color.MidnightBlue;
            this.metrics.Location = new System.Drawing.Point(11, 56);
            this.metrics.Name = "metrics";
            this.metrics.Size = new System.Drawing.Size(1158, 17);
            this.metrics.TabIndex = 2;
            this.metrics.Text = "Working Days · Holidays · Unmarked · Classes";
            // 
            // toolbar
            // 
            this.toolbar.ColumnCount = 4;
            this.toolbar.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 140F));
            this.toolbar.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 244F));
            this.toolbar.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 214F));
            this.toolbar.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.toolbar.Controls.Add(this.yearLabel, 0, 0);
            this.toolbar.Controls.Add(this.monthLabel, 1, 0);
            this.toolbar.Controls.Add(this.scopeLabel, 2, 0);
            this.toolbar.Controls.Add(this.selectedClassesLabel, 3, 0);
            this.toolbar.Controls.Add(this.academicYear, 0, 1);
            this.toolbar.Controls.Add(this.monthNavigation, 1, 1);
            this.toolbar.Controls.Add(this.applyScope, 2, 1);
            this.toolbar.Controls.Add(this.selectedClasses, 3, 1);
            this.toolbar.Controls.Add(this.toolbarFooter, 0, 2);
            this.toolbar.Dock = System.Windows.Forms.DockStyle.Fill;
            this.toolbar.Location = new System.Drawing.Point(8, 76);
            this.toolbar.Margin = new System.Windows.Forms.Padding(0);
            this.toolbar.Name = "toolbar";
            this.toolbar.RowCount = 3;
            this.toolbar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 18F));
            this.toolbar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 31F));
            this.toolbar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 45F));
            this.toolbar.Size = new System.Drawing.Size(1164, 94);
            this.toolbar.TabIndex = 3;
            // 
            // yearLabel
            // 
            this.yearLabel.AutoSize = false;
            this.yearLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.yearLabel.Location = new System.Drawing.Point(3, 3);
            this.yearLabel.Name = "yearLabel";
            this.yearLabel.Size = new System.Drawing.Size(134, 12);
            this.yearLabel.TabIndex = 0;
            this.yearLabel.Text = "Academic Year";
            // 
            // monthLabel
            // 
            this.monthLabel.AutoSize = false;
            this.monthLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthLabel.Location = new System.Drawing.Point(143, 3);
            this.monthLabel.Name = "monthLabel";
            this.monthLabel.Size = new System.Drawing.Size(238, 12);
            this.monthLabel.TabIndex = 1;
            this.monthLabel.Text = "Month";
            // 
            // scopeLabel
            // 
            this.scopeLabel.AutoSize = false;
            this.scopeLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.scopeLabel.Location = new System.Drawing.Point(387, 3);
            this.scopeLabel.Name = "scopeLabel";
            this.scopeLabel.Size = new System.Drawing.Size(208, 12);
            this.scopeLabel.TabIndex = 2;
            this.scopeLabel.Text = "Apply To";
            // 
            // selectedClassesLabel
            // 
            this.selectedClassesLabel.AutoSize = false;
            this.selectedClassesLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.selectedClassesLabel.Location = new System.Drawing.Point(601, 3);
            this.selectedClassesLabel.Name = "selectedClassesLabel";
            this.selectedClassesLabel.Size = new System.Drawing.Size(560, 12);
            this.selectedClassesLabel.TabIndex = 3;
            this.selectedClassesLabel.Text = "Selected Classes";
            // 
            // academicYear
            // 
            this.academicYear.AccessibleName = "Academic Year";
            this.academicYear.Dock = System.Windows.Forms.DockStyle.Top;
            this.academicYear.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.academicYear.Location = new System.Drawing.Point(3, 21);
            this.academicYear.Name = "academicYear";
            this.academicYear.Size = new System.Drawing.Size(134, 20);
            this.academicYear.TabIndex = 4;
            // 
            // monthNavigation
            // 
            this.monthNavigation.ColumnCount = 3;
            this.monthNavigation.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.monthNavigation.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.monthNavigation.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.monthNavigation.Controls.Add(this.previousMonth, 0, 0);
            this.monthNavigation.Controls.Add(this.monthChoice, 1, 0);
            this.monthNavigation.Controls.Add(this.nextMonth, 2, 0);
            this.monthNavigation.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthNavigation.Location = new System.Drawing.Point(140, 18);
            this.monthNavigation.Margin = new System.Windows.Forms.Padding(0);
            this.monthNavigation.Name = "monthNavigation";
            this.monthNavigation.RowCount = 1;
            this.monthNavigation.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 31F));
            this.monthNavigation.Size = new System.Drawing.Size(244, 31);
            this.monthNavigation.TabIndex = 5;
            // 
            // previousMonth
            // 
            this.previousMonth.Location = new System.Drawing.Point(3, 3);
            this.previousMonth.Name = "previousMonth";
            this.previousMonth.Size = new System.Drawing.Size(22, 24);
            this.previousMonth.TabIndex = 0;
            this.previousMonth.Text = "‹";
            // 
            // monthChoice
            // 
            this.monthChoice.AccessibleName = "Month";
            this.monthChoice.Dock = System.Windows.Forms.DockStyle.Top;
            this.monthChoice.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.monthChoice.Location = new System.Drawing.Point(31, 3);
            this.monthChoice.Name = "monthChoice";
            this.monthChoice.Size = new System.Drawing.Size(182, 20);
            this.monthChoice.TabIndex = 1;
            // 
            // nextMonth
            // 
            this.nextMonth.Location = new System.Drawing.Point(219, 3);
            this.nextMonth.Name = "nextMonth";
            this.nextMonth.Size = new System.Drawing.Size(22, 24);
            this.nextMonth.TabIndex = 2;
            this.nextMonth.Text = "›";
            // 
            // applyScope
            // 
            this.applyScope.AccessibleName = "Apply To";
            this.applyScope.Dock = System.Windows.Forms.DockStyle.Top;
            this.applyScope.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.applyScope.Location = new System.Drawing.Point(387, 21);
            this.applyScope.Name = "applyScope";
            this.applyScope.Size = new System.Drawing.Size(208, 20);
            this.applyScope.TabIndex = 6;
            // 
            // selectedClasses
            // 
            this.selectedClasses.AccessibleName = "Selected Classes";
            this.selectedClasses.CheckOnClick = true;
            this.selectedClasses.Dock = System.Windows.Forms.DockStyle.Fill;
            this.selectedClasses.Location = new System.Drawing.Point(601, 21);
            this.selectedClasses.Name = "selectedClasses";
            this.toolbar.SetRowSpan(this.selectedClasses, 2);
            this.selectedClasses.Size = new System.Drawing.Size(560, 70);
            this.selectedClasses.TabIndex = 7;
            // 
            // toolbarFooter
            // 
            this.toolbarFooter.ColumnCount = 2;
            this.toolbar.SetColumnSpan(this.toolbarFooter, 3);
            this.toolbarFooter.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 42F));
            this.toolbarFooter.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 58F));
            this.toolbarFooter.Controls.Add(this.toolbarActions, 0, 0);
            this.toolbarFooter.Controls.Add(this.feedback, 0, 1);
            this.toolbarFooter.Controls.Add(this.stateLabel, 1, 1);
            this.toolbarFooter.Dock = System.Windows.Forms.DockStyle.Fill;
            this.toolbarFooter.Location = new System.Drawing.Point(0, 49);
            this.toolbarFooter.Margin = new System.Windows.Forms.Padding(0);
            this.toolbarFooter.Name = "toolbarFooter";
            this.toolbarFooter.RowCount = 2;
            this.toolbarFooter.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.toolbarFooter.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 17F));
            this.toolbarFooter.Size = new System.Drawing.Size(598, 45);
            this.toolbarFooter.TabIndex = 8;
            // 
            // toolbarActions
            // 
            this.toolbarFooter.SetColumnSpan(this.toolbarActions, 2);
            this.toolbarActions.Controls.Add(this.copyPrevious);
            this.toolbarActions.Controls.Add(this.autoCalculate);
            this.toolbarActions.Controls.Add(this.saveCalendar);
            this.toolbarActions.Controls.Add(this.undoButton);
            this.toolbarActions.Controls.Add(this.redoButton);
            this.toolbarActions.Controls.Add(this.reloadCalendar);
            this.toolbarActions.Controls.Add(this.changeHistory);
            this.toolbarActions.Controls.Add(this.reconcileTotals);
            this.toolbarActions.Controls.Add(this.approvals);
            this.toolbarActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.toolbarActions.Location = new System.Drawing.Point(0, 0);
            this.toolbarActions.Margin = new System.Windows.Forms.Padding(0);
            this.toolbarActions.Name = "toolbarActions";
            this.toolbarActions.Size = new System.Drawing.Size(598, 28);
            this.toolbarActions.TabIndex = 0;
            // 
            // copyPrevious
            // 
            this.copyPrevious.AutoSize = true;
            this.copyPrevious.Location = new System.Drawing.Point(3, 3);
            this.copyPrevious.Name = "copyPrevious";
            this.copyPrevious.Size = new System.Drawing.Size(114, 18);
            this.copyPrevious.TabIndex = 0;
            this.copyPrevious.Text = "Copy Previous Month";
            // 
            // autoCalculate
            // 
            this.autoCalculate.AutoSize = true;
            this.autoCalculate.Location = new System.Drawing.Point(123, 3);
            this.autoCalculate.Name = "autoCalculate";
            this.autoCalculate.Size = new System.Drawing.Size(79, 18);
            this.autoCalculate.TabIndex = 1;
            this.autoCalculate.Text = "Auto Calculate";
            // 
            // saveCalendar
            // 
            this.saveCalendar.AutoSize = true;
            this.saveCalendar.Location = new System.Drawing.Point(208, 3);
            this.saveCalendar.Name = "saveCalendar";
            this.saveCalendar.Size = new System.Drawing.Size(91, 18);
            this.saveCalendar.TabIndex = 2;
            this.saveCalendar.Text = "Save All Changes";
            // 
            // undoButton
            // 
            this.undoButton.AutoSize = true;
            this.undoButton.Location = new System.Drawing.Point(305, 3);
            this.undoButton.Name = "undoButton";
            this.undoButton.Size = new System.Drawing.Size(34, 18);
            this.undoButton.TabIndex = 3;
            this.undoButton.Text = "Undo";
            // 
            // redoButton
            // 
            this.redoButton.AutoSize = true;
            this.redoButton.Location = new System.Drawing.Point(345, 3);
            this.redoButton.Name = "redoButton";
            this.redoButton.Size = new System.Drawing.Size(32, 18);
            this.redoButton.TabIndex = 4;
            this.redoButton.Text = "Redo";
            // 
            // reloadCalendar
            // 
            this.reloadCalendar.AutoSize = true;
            this.reloadCalendar.Location = new System.Drawing.Point(383, 3);
            this.reloadCalendar.Name = "reloadCalendar";
            this.reloadCalendar.Size = new System.Drawing.Size(41, 18);
            this.reloadCalendar.TabIndex = 5;
            this.reloadCalendar.Text = "Reload";
            // 
            // changeHistory
            // 
            this.changeHistory.AutoSize = true;
            this.changeHistory.Location = new System.Drawing.Point(430, 3);
            this.changeHistory.Name = "changeHistory";
            this.changeHistory.Size = new System.Drawing.Size(83, 18);
            this.changeHistory.TabIndex = 6;
            this.changeHistory.Text = "Change History";
            // 
            // reconcileTotals
            // 
            this.reconcileTotals.AutoSize = true;
            this.reconcileTotals.Location = new System.Drawing.Point(3, 27);
            this.reconcileTotals.Name = "reconcileTotals";
            this.reconcileTotals.Size = new System.Drawing.Size(87, 18);
            this.reconcileTotals.TabIndex = 7;
            this.reconcileTotals.Text = "Reconcile Totals";
            // 
            // approvals
            // 
            this.approvals.AutoSize = true;
            this.approvals.Items.AddRange(new Telerik.WinControls.RadItem[] {
            this.approveMonth,
            this.reopenMonth,
            this.exportCalendar,
            this.importCalendar,
            this.downloadImportTemplate});
            this.approvals.Location = new System.Drawing.Point(96, 27);
            this.approvals.Name = "approvals";
            this.approvals.Size = new System.Drawing.Size(47, 20);
            this.approvals.TabIndex = 8;
            this.approvals.Text = "Tools";
            // 
            // approveMonth
            // 
            this.approveMonth.Name = "approveMonth";
            this.approveMonth.Text = "Approve / Lock Month";
            // 
            // reopenMonth
            // 
            this.reopenMonth.Name = "reopenMonth";
            this.reopenMonth.Text = "Reopen Month";
            // 
            // exportCalendar
            // 
            this.exportCalendar.Name = "exportCalendar";
            this.exportCalendar.Text = "Export / Print";
            // 
            // importCalendar
            // 
            this.importCalendar.Name = "importCalendar";
            this.importCalendar.Text = "Import CSV / Excel";
            // 
            // downloadImportTemplate
            // 
            this.downloadImportTemplate.Name = "downloadImportTemplate";
            this.downloadImportTemplate.Text = "Download Import Template";
            // 
            // feedback
            // 
            this.feedback.AutoSize = false;
            this.feedback.Dock = System.Windows.Forms.DockStyle.Fill;
            this.feedback.Location = new System.Drawing.Point(3, 31);
            this.feedback.Name = "feedback";
            this.feedback.Size = new System.Drawing.Size(245, 11);
            this.feedback.TabIndex = 1;
            // 
            // stateLabel
            // 
            this.stateLabel.AutoSize = false;
            this.stateLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.stateLabel.Location = new System.Drawing.Point(254, 31);
            this.stateLabel.Name = "stateLabel";
            this.stateLabel.Size = new System.Drawing.Size(341, 11);
            this.stateLabel.TabIndex = 2;
            this.stateLabel.Text = "Loading calendar…";
            // 
            // calendarTabs
            // 
            this.calendarTabs.Controls.Add(this.dayPage);
            this.calendarTabs.Controls.Add(this.monthPage);
            this.calendarTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.calendarTabs.Location = new System.Drawing.Point(11, 173);
            this.calendarTabs.Name = "calendarTabs";
            this.calendarTabs.SelectedPage = this.dayPage;
            this.calendarTabs.Size = new System.Drawing.Size(1158, 484);
            this.calendarTabs.TabIndex = 4;
            // 
            // dayPage
            // 
            this.dayPage.AutoScroll = true;
            this.dayPage.AutoScrollMinSize = new System.Drawing.Size(0, 359);
            this.dayPage.Controls.Add(this.dayLayout);
            this.dayPage.ItemSize = new System.Drawing.SizeF(161F, 28F);
            this.dayPage.Location = new System.Drawing.Point(10, 37);
            this.dayPage.Name = "dayPage";
            this.dayPage.Size = new System.Drawing.Size(1137, 436);
            this.dayPage.Text = "Day Wise (Institute Calendar)";
            // 
            // dayLayout
            // 
            this.dayLayout.ColumnCount = 2;
            this.dayLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 67F));
            this.dayLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33F));
            this.dayLayout.Controls.Add(this.calendarLayout, 0, 0);
            this.dayLayout.Controls.Add(this.daySidebar, 1, 0);
            this.dayLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dayLayout.Location = new System.Drawing.Point(0, 0);
            this.dayLayout.Margin = new System.Windows.Forms.Padding(0);
            this.dayLayout.MinimumSize = new System.Drawing.Size(0, 359);
            this.dayLayout.Name = "dayLayout";
            this.dayLayout.Padding = new System.Windows.Forms.Padding(5);
            this.dayLayout.RowCount = 1;
            this.dayLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.dayLayout.Size = new System.Drawing.Size(1137, 436);
            this.dayLayout.TabIndex = 0;
            // 
            // calendarLayout
            // 
            this.calendarLayout.ColumnCount = 1;
            this.calendarLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.calendarLayout.Controls.Add(this.calendarHeader, 0, 0);
            this.calendarLayout.Controls.Add(this.calendarTotals, 0, 1);
            this.calendarLayout.Controls.Add(this.bulkActions, 0, 2);
            this.calendarLayout.Controls.Add(this.calendarGrid, 0, 3);
            this.calendarLayout.Controls.Add(this.calendarFooter, 0, 4);
            this.calendarLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.calendarLayout.Location = new System.Drawing.Point(5, 5);
            this.calendarLayout.Margin = new System.Windows.Forms.Padding(0);
            this.calendarLayout.Name = "calendarLayout";
            this.calendarLayout.RowCount = 5;
            this.calendarLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.calendarLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 20F));
            this.calendarLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 58F));
            this.calendarLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.calendarLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 31F));
            this.calendarLayout.Size = new System.Drawing.Size(755, 426);
            this.calendarLayout.TabIndex = 0;
            // 
            // calendarHeader
            // 
            this.calendarHeader.Controls.Add(this.monthHeading);
            this.calendarHeader.Controls.Add(this.today);
            this.calendarHeader.Dock = System.Windows.Forms.DockStyle.Fill;
            this.calendarHeader.Location = new System.Drawing.Point(0, 0);
            this.calendarHeader.Margin = new System.Windows.Forms.Padding(0);
            this.calendarHeader.Name = "calendarHeader";
            this.calendarHeader.Size = new System.Drawing.Size(755, 26);
            this.calendarHeader.TabIndex = 0;
            // 
            // monthHeading
            // 
            this.monthHeading.AutoSize = false;
            this.monthHeading.ForeColor = System.Drawing.Color.MidnightBlue;
            this.monthHeading.Location = new System.Drawing.Point(3, 3);
            this.monthHeading.Name = "monthHeading";
            this.monthHeading.Size = new System.Drawing.Size(155, 22);
            this.monthHeading.TabIndex = 0;
            this.monthHeading.Text = "Institute Calendar";
            // 
            // today
            // 
            this.today.AutoSize = true;
            this.today.Location = new System.Drawing.Point(164, 3);
            this.today.Name = "today";
            this.today.Size = new System.Drawing.Size(37, 18);
            this.today.TabIndex = 1;
            this.today.Text = "Today";
            // 
            // calendarTotals
            // 
            this.calendarTotals.AutoSize = false;
            this.calendarTotals.Dock = System.Windows.Forms.DockStyle.Fill;
            this.calendarTotals.Location = new System.Drawing.Point(3, 29);
            this.calendarTotals.Name = "calendarTotals";
            this.calendarTotals.Size = new System.Drawing.Size(749, 14);
            this.calendarTotals.TabIndex = 1;
            // 
            // bulkActions
            // 
            this.bulkActions.Controls.Add(this.markWorking);
            this.bulkActions.Controls.Add(this.markHolidays);
            this.bulkActions.Controls.Add(this.markWeekdays);
            this.bulkActions.Controls.Add(this.markWeekends);
            this.bulkActions.Controls.Add(this.clearDates);
            this.bulkActions.Controls.Add(this.weeklyTemplate);
            this.bulkActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkActions.Location = new System.Drawing.Point(0, 46);
            this.bulkActions.Margin = new System.Windows.Forms.Padding(0);
            this.bulkActions.Name = "bulkActions";
            this.bulkActions.Size = new System.Drawing.Size(755, 58);
            this.bulkActions.TabIndex = 2;
            // 
            // markWorking
            // 
            this.markWorking.AutoSize = true;
            this.markWorking.Location = new System.Drawing.Point(3, 3);
            this.markWorking.Name = "markWorking";
            this.markWorking.Size = new System.Drawing.Size(93, 18);
            this.markWorking.TabIndex = 0;
            this.markWorking.Text = "Mark All Working";
            // 
            // markHolidays
            // 
            this.markHolidays.AutoSize = true;
            this.markHolidays.Location = new System.Drawing.Point(102, 3);
            this.markHolidays.Name = "markHolidays";
            this.markHolidays.Size = new System.Drawing.Size(94, 18);
            this.markHolidays.TabIndex = 1;
            this.markHolidays.Text = "Mark All Holidays";
            // 
            // markWeekdays
            // 
            this.markWeekdays.AutoSize = true;
            this.markWeekdays.Location = new System.Drawing.Point(202, 3);
            this.markWeekdays.Name = "markWeekdays";
            this.markWeekdays.Size = new System.Drawing.Size(93, 18);
            this.markWeekdays.TabIndex = 2;
            this.markWeekdays.Text = "Mon–Fri Working";
            // 
            // markWeekends
            // 
            this.markWeekends.AutoSize = true;
            this.markWeekends.Location = new System.Drawing.Point(301, 3);
            this.markWeekends.Name = "markWeekends";
            this.markWeekends.Size = new System.Drawing.Size(88, 18);
            this.markWeekends.TabIndex = 3;
            this.markWeekends.Text = "Sat–Sun Holiday";
            // 
            // clearDates
            // 
            this.clearDates.AutoSize = true;
            this.clearDates.Location = new System.Drawing.Point(395, 3);
            this.clearDates.Name = "clearDates";
            this.clearDates.Size = new System.Drawing.Size(68, 18);
            this.clearDates.TabIndex = 4;
            this.clearDates.Text = "Clear Month";
            // 
            // weeklyTemplate
            // 
            this.weeklyTemplate.AutoSize = true;
            this.weeklyTemplate.Location = new System.Drawing.Point(469, 3);
            this.weeklyTemplate.Name = "weeklyTemplate";
            this.weeklyTemplate.Size = new System.Drawing.Size(92, 18);
            this.weeklyTemplate.TabIndex = 5;
            this.weeklyTemplate.Text = "Weekly Template";
            // 
            // calendarGrid
            // 
            this.calendarGrid.AccessibleName = "Monthly working days";
            this.calendarGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.calendarGrid.Location = new System.Drawing.Point(3, 107);
            // 
            // 
            // 
            this.calendarGrid.MasterTemplate.AllowAddNewRow = false;
            this.calendarGrid.MasterTemplate.AllowDeleteRow = false;
            this.calendarGrid.MasterTemplate.AutoGenerateColumns = false;
            this.calendarGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "Sun";
            gridViewTextBoxColumn1.HeaderText = "Sun";
            gridViewTextBoxColumn1.Name = "Sun";
            gridViewTextBoxColumn1.Width = 105;
            gridViewTextBoxColumn1.WrapText = true;
            gridViewTextBoxColumn2.FieldName = "Mon";
            gridViewTextBoxColumn2.HeaderText = "Mon";
            gridViewTextBoxColumn2.Name = "Mon";
            gridViewTextBoxColumn2.Width = 105;
            gridViewTextBoxColumn2.WrapText = true;
            gridViewTextBoxColumn3.FieldName = "Tue";
            gridViewTextBoxColumn3.HeaderText = "Tue";
            gridViewTextBoxColumn3.Name = "Tue";
            gridViewTextBoxColumn3.Width = 105;
            gridViewTextBoxColumn3.WrapText = true;
            gridViewTextBoxColumn4.FieldName = "Wed";
            gridViewTextBoxColumn4.HeaderText = "Wed";
            gridViewTextBoxColumn4.Name = "Wed";
            gridViewTextBoxColumn4.Width = 105;
            gridViewTextBoxColumn4.WrapText = true;
            gridViewTextBoxColumn5.FieldName = "Thu";
            gridViewTextBoxColumn5.HeaderText = "Thu";
            gridViewTextBoxColumn5.Name = "Thu";
            gridViewTextBoxColumn5.Width = 105;
            gridViewTextBoxColumn5.WrapText = true;
            gridViewTextBoxColumn6.FieldName = "Fri";
            gridViewTextBoxColumn6.HeaderText = "Fri";
            gridViewTextBoxColumn6.Name = "Fri";
            gridViewTextBoxColumn6.Width = 105;
            gridViewTextBoxColumn6.WrapText = true;
            gridViewTextBoxColumn7.FieldName = "Sat";
            gridViewTextBoxColumn7.HeaderText = "Sat";
            gridViewTextBoxColumn7.Name = "Sat";
            gridViewTextBoxColumn7.Width = 104;
            gridViewTextBoxColumn7.WrapText = true;
            this.calendarGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewTextBoxColumn3,
            gridViewTextBoxColumn4,
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6,
            gridViewTextBoxColumn7});
            this.calendarGrid.MasterTemplate.EnableGrouping = false;
            this.calendarGrid.MasterTemplate.EnableSorting = false;
            this.calendarGrid.MasterTemplate.MultiSelect = true;
            this.calendarGrid.MasterTemplate.SelectionMode = Telerik.WinControls.UI.GridViewSelectionMode.CellSelect;
            this.calendarGrid.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.calendarGrid.Name = "calendarGrid";
            this.calendarGrid.ReadOnly = true;
            this.calendarGrid.ShowGroupPanel = false;
            this.calendarGrid.Size = new System.Drawing.Size(749, 285);
            this.calendarGrid.TabIndex = 3;
            ((Telerik.WinControls.UI.GridTableElement)(this.calendarGrid.GetChildAt(0).GetChildAt(0).GetChildAt(3))).RowHeight = 33;
            ((Telerik.WinControls.UI.GridTableElement)(this.calendarGrid.GetChildAt(0).GetChildAt(0).GetChildAt(3))).Text = "";
            // 
            // calendarFooter
            // 
            this.calendarFooter.Controls.Add(this.restoreDates);
            this.calendarFooter.Controls.Add(this.applyRange);
            this.calendarFooter.Dock = System.Windows.Forms.DockStyle.Fill;
            this.calendarFooter.Location = new System.Drawing.Point(0, 395);
            this.calendarFooter.Margin = new System.Windows.Forms.Padding(0);
            this.calendarFooter.Name = "calendarFooter";
            this.calendarFooter.Size = new System.Drawing.Size(755, 31);
            this.calendarFooter.TabIndex = 4;
            // 
            // restoreDates
            // 
            this.restoreDates.AutoSize = true;
            this.restoreDates.Location = new System.Drawing.Point(3, 3);
            this.restoreDates.Name = "restoreDates";
            this.restoreDates.Size = new System.Drawing.Size(132, 18);
            this.restoreDates.TabIndex = 0;
            this.restoreDates.Text = "Restore Institute Defaults";
            // 
            // applyRange
            // 
            this.applyRange.AutoSize = true;
            this.applyRange.Location = new System.Drawing.Point(141, 3);
            this.applyRange.Name = "applyRange";
            this.applyRange.Size = new System.Drawing.Size(125, 18);
            this.applyRange.TabIndex = 1;
            this.applyRange.Text = "Apply to Selected Dates";
            // 
            // daySidebar
            // 
            this.daySidebar.ColumnCount = 1;
            this.daySidebar.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.daySidebar.Controls.Add(this.dayEditor, 0, 0);
            this.daySidebar.Controls.Add(this.daySummaryTitle, 0, 1);
            this.daySidebar.Controls.Add(this.daySummary, 0, 2);
            this.daySidebar.Dock = System.Windows.Forms.DockStyle.Fill;
            this.daySidebar.Location = new System.Drawing.Point(760, 5);
            this.daySidebar.Margin = new System.Windows.Forms.Padding(0);
            this.daySidebar.Name = "daySidebar";
            this.daySidebar.RowCount = 3;
            this.daySidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 236F));
            this.daySidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 20F));
            this.daySidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.daySidebar.Size = new System.Drawing.Size(372, 426);
            this.daySidebar.TabIndex = 1;
            // 
            // dayEditor
            // 
            this.dayEditor.ColumnCount = 2;
            this.dayEditor.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.dayEditor.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.dayEditor.Controls.Add(this.editorHeading, 0, 0);
            this.dayEditor.Controls.Add(this.dayDate, 0, 1);
            this.dayEditor.Controls.Add(this.statusOptions, 0, 2);
            this.dayEditor.Controls.Add(this.hoursHeading, 0, 3);
            this.dayEditor.Controls.Add(this.periodsHeading, 1, 3);
            this.dayEditor.Controls.Add(this.dayHours, 0, 4);
            this.dayEditor.Controls.Add(this.dayPeriods, 1, 4);
            this.dayEditor.Controls.Add(this.startHeading, 0, 5);
            this.dayEditor.Controls.Add(this.endHeading, 1, 5);
            this.dayEditor.Controls.Add(this.dayStart, 0, 6);
            this.dayEditor.Controls.Add(this.dayEnd, 1, 6);
            this.dayEditor.Controls.Add(this.holidayHeading, 0, 7);
            this.dayEditor.Controls.Add(this.noteLabel, 1, 7);
            this.dayEditor.Controls.Add(this.holidayType, 0, 8);
            this.dayEditor.Controls.Add(this.dayNote, 1, 8);
            this.dayEditor.Controls.Add(this.applyDay, 0, 9);
            this.dayEditor.Controls.Add(this.editorOrigin, 1, 9);
            this.dayEditor.Dock = System.Windows.Forms.DockStyle.Fill;
            this.dayEditor.Location = new System.Drawing.Point(0, 0);
            this.dayEditor.Margin = new System.Windows.Forms.Padding(0);
            this.dayEditor.Name = "dayEditor";
            this.dayEditor.RowCount = 10;
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 25F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 19F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 19F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 19F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.dayEditor.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.dayEditor.Size = new System.Drawing.Size(372, 236);
            this.dayEditor.TabIndex = 0;
            // 
            // editorHeading
            // 
            this.editorHeading.AutoSize = false;
            this.dayEditor.SetColumnSpan(this.editorHeading, 2);
            this.editorHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.editorHeading.ForeColor = System.Drawing.Color.MidnightBlue;
            this.editorHeading.Location = new System.Drawing.Point(3, 3);
            this.editorHeading.Name = "editorHeading";
            this.editorHeading.Size = new System.Drawing.Size(366, 17);
            this.editorHeading.TabIndex = 0;
            this.editorHeading.Text = "Mark Selected Date";
            // 
            // dayDate
            // 
            this.dayDate.AccessibleName = "Date";
            this.dayEditor.SetColumnSpan(this.dayDate, 2);
            this.dayDate.Dock = System.Windows.Forms.DockStyle.Top;
            this.dayDate.Format = System.Windows.Forms.DateTimePickerFormat.Short;
            this.dayDate.Location = new System.Drawing.Point(3, 26);
            this.dayDate.Name = "dayDate";
            this.dayDate.Size = new System.Drawing.Size(366, 20);
            this.dayDate.TabIndex = 1;
            this.dayDate.TabStop = false;
            this.dayDate.Text = "22-11-2026";
            this.dayDate.Value = new System.DateTime(2026, 11, 22, 2, 57, 44, 96);
            // 
            // statusOptions
            // 
            this.dayEditor.SetColumnSpan(this.statusOptions, 2);
            this.statusOptions.Controls.Add(this.statusWorking);
            this.statusOptions.Controls.Add(this.statusHoliday);
            this.statusOptions.Controls.Add(this.statusUnmarked);
            this.statusOptions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.statusOptions.Location = new System.Drawing.Point(0, 45);
            this.statusOptions.Margin = new System.Windows.Forms.Padding(0);
            this.statusOptions.Name = "statusOptions";
            this.statusOptions.Size = new System.Drawing.Size(372, 25);
            this.statusOptions.TabIndex = 2;
            // 
            // statusWorking
            // 
            this.statusWorking.Location = new System.Drawing.Point(3, 3);
            this.statusWorking.Name = "statusWorking";
            this.statusWorking.Size = new System.Drawing.Size(110, 18);
            this.statusWorking.TabIndex = 0;
            this.statusWorking.Text = "Working Day";
            // 
            // statusHoliday
            // 
            this.statusHoliday.Location = new System.Drawing.Point(119, 3);
            this.statusHoliday.Name = "statusHoliday";
            this.statusHoliday.Size = new System.Drawing.Size(58, 18);
            this.statusHoliday.TabIndex = 1;
            this.statusHoliday.Text = "Holiday";
            // 
            // statusUnmarked
            // 
            this.statusUnmarked.Location = new System.Drawing.Point(183, 3);
            this.statusUnmarked.Name = "statusUnmarked";
            this.statusUnmarked.Size = new System.Drawing.Size(72, 18);
            this.statusUnmarked.TabIndex = 2;
            this.statusUnmarked.Text = "Unmarked";
            // 
            // hoursHeading
            // 
            this.hoursHeading.AutoSize = false;
            this.hoursHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.hoursHeading.Location = new System.Drawing.Point(3, 73);
            this.hoursHeading.Name = "hoursHeading";
            this.hoursHeading.Size = new System.Drawing.Size(180, 13);
            this.hoursHeading.TabIndex = 3;
            this.hoursHeading.Text = "Working Hours";
            // 
            // periodsHeading
            // 
            this.periodsHeading.AutoSize = false;
            this.periodsHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.periodsHeading.Location = new System.Drawing.Point(189, 73);
            this.periodsHeading.Name = "periodsHeading";
            this.periodsHeading.Size = new System.Drawing.Size(180, 13);
            this.periodsHeading.TabIndex = 4;
            this.periodsHeading.Text = "Periods";
            // 
            // dayHours
            // 
            this.dayHours.AccessibleName = "Working Hours";
            this.dayHours.Dock = System.Windows.Forms.DockStyle.Top;
            this.dayHours.Location = new System.Drawing.Point(3, 92);
            this.dayHours.MaxLength = 12;
            this.dayHours.Name = "dayHours";
            this.dayHours.NullText = "Not set";
            this.dayHours.Size = new System.Drawing.Size(180, 20);
            this.dayHours.TabIndex = 5;
            // 
            // dayPeriods
            // 
            this.dayPeriods.AccessibleName = "Periods";
            this.dayPeriods.Dock = System.Windows.Forms.DockStyle.Top;
            this.dayPeriods.Location = new System.Drawing.Point(189, 92);
            this.dayPeriods.MaxLength = 3;
            this.dayPeriods.Name = "dayPeriods";
            this.dayPeriods.NullText = "Not set";
            this.dayPeriods.Size = new System.Drawing.Size(180, 20);
            this.dayPeriods.TabIndex = 6;
            // 
            // startHeading
            // 
            this.startHeading.AutoSize = false;
            this.startHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.startHeading.Location = new System.Drawing.Point(3, 116);
            this.startHeading.Name = "startHeading";
            this.startHeading.Size = new System.Drawing.Size(180, 13);
            this.startHeading.TabIndex = 7;
            this.startHeading.Text = "Start Time (optional)";
            // 
            // endHeading
            // 
            this.endHeading.AutoSize = false;
            this.endHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.endHeading.Location = new System.Drawing.Point(189, 116);
            this.endHeading.Name = "endHeading";
            this.endHeading.Size = new System.Drawing.Size(180, 13);
            this.endHeading.TabIndex = 8;
            this.endHeading.Text = "End Time (optional)";
            // 
            // dayStart
            // 
            this.dayStart.AccessibleName = "Start Time";
            this.dayStart.Dock = System.Windows.Forms.DockStyle.Top;
            this.dayStart.Location = new System.Drawing.Point(3, 135);
            this.dayStart.MaxLength = 8;
            this.dayStart.Name = "dayStart";
            this.dayStart.NullText = "HH:mm";
            this.dayStart.Size = new System.Drawing.Size(180, 20);
            this.dayStart.TabIndex = 9;
            // 
            // dayEnd
            // 
            this.dayEnd.AccessibleName = "End Time";
            this.dayEnd.Dock = System.Windows.Forms.DockStyle.Top;
            this.dayEnd.Location = new System.Drawing.Point(189, 135);
            this.dayEnd.MaxLength = 8;
            this.dayEnd.Name = "dayEnd";
            this.dayEnd.NullText = "HH:mm";
            this.dayEnd.Size = new System.Drawing.Size(180, 20);
            this.dayEnd.TabIndex = 10;
            // 
            // holidayHeading
            // 
            this.holidayHeading.AutoSize = false;
            this.holidayHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.holidayHeading.Location = new System.Drawing.Point(3, 159);
            this.holidayHeading.Name = "holidayHeading";
            this.holidayHeading.Size = new System.Drawing.Size(180, 13);
            this.holidayHeading.TabIndex = 11;
            this.holidayHeading.Text = "Holiday Type";
            // 
            // noteLabel
            // 
            this.noteLabel.AutoSize = false;
            this.noteLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.noteLabel.Location = new System.Drawing.Point(189, 159);
            this.noteLabel.Name = "noteLabel";
            this.noteLabel.Size = new System.Drawing.Size(180, 13);
            this.noteLabel.TabIndex = 12;
            this.noteLabel.Text = "Remarks";
            // 
            // holidayType
            // 
            this.holidayType.AccessibleName = "Holiday Type";
            this.holidayType.Dock = System.Windows.Forms.DockStyle.Top;
            this.holidayType.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.holidayType.Location = new System.Drawing.Point(3, 178);
            this.holidayType.Name = "holidayType";
            this.holidayType.Size = new System.Drawing.Size(180, 20);
            this.holidayType.TabIndex = 13;
            // 
            // dayNote
            // 
            this.dayNote.AccessibleName = "Remarks";
            this.dayNote.Dock = System.Windows.Forms.DockStyle.Top;
            this.dayNote.Location = new System.Drawing.Point(189, 178);
            this.dayNote.MaxLength = 250;
            this.dayNote.Name = "dayNote";
            this.dayNote.NullText = "Optional note or holiday name";
            this.dayNote.Size = new System.Drawing.Size(180, 20);
            this.dayNote.TabIndex = 14;
            // 
            // applyDay
            // 
            this.applyDay.AutoSize = true;
            this.applyDay.Location = new System.Drawing.Point(3, 202);
            this.applyDay.Name = "applyDay";
            this.applyDay.Size = new System.Drawing.Size(25, 17);
            this.applyDay.TabIndex = 15;
            this.applyDay.Text = "Apply to Date";
            // 
            // editorOrigin
            // 
            this.editorOrigin.AutoSize = false;
            this.editorOrigin.Dock = System.Windows.Forms.DockStyle.Fill;
            this.editorOrigin.Location = new System.Drawing.Point(189, 202);
            this.editorOrigin.Name = "editorOrigin";
            this.editorOrigin.Size = new System.Drawing.Size(180, 31);
            this.editorOrigin.TabIndex = 16;
            // 
            // daySummaryTitle
            // 
            this.daySummaryTitle.AutoSize = false;
            this.daySummaryTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.daySummaryTitle.ForeColor = System.Drawing.Color.MidnightBlue;
            this.daySummaryTitle.Location = new System.Drawing.Point(3, 239);
            this.daySummaryTitle.Name = "daySummaryTitle";
            this.daySummaryTitle.Size = new System.Drawing.Size(366, 14);
            this.daySummaryTitle.TabIndex = 1;
            this.daySummaryTitle.Text = "Class-wise Monthly Summary";
            // 
            // daySummary
            // 
            this.daySummary.AccessibleName = "Class-wise Monthly Summary";
            this.daySummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.daySummary.Location = new System.Drawing.Point(3, 259);
            // 
            // 
            // 
            this.daySummary.MasterTemplate.AllowAddNewRow = false;
            this.daySummary.MasterTemplate.AllowDeleteRow = false;
            this.daySummary.MasterTemplate.AutoGenerateColumns = false;
            this.daySummary.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn8.FieldName = "Class";
            gridViewTextBoxColumn8.HeaderText = "Class / Course";
            gridViewTextBoxColumn8.Name = "Class";
            gridViewTextBoxColumn8.Width = 87;
            gridViewTextBoxColumn9.FieldName = "Working";
            gridViewTextBoxColumn9.HeaderText = "Working";
            gridViewTextBoxColumn9.Name = "Working";
            gridViewTextBoxColumn9.Width = 87;
            gridViewTextBoxColumn10.FieldName = "Holidays";
            gridViewTextBoxColumn10.HeaderText = "Holidays";
            gridViewTextBoxColumn10.Name = "Holidays";
            gridViewTextBoxColumn10.Width = 87;
            gridViewTextBoxColumn11.FieldName = "Hours";
            gridViewTextBoxColumn11.HeaderText = "Hours";
            gridViewTextBoxColumn11.Name = "Hours";
            gridViewTextBoxColumn11.Width = 87;
            this.daySummary.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9,
            gridViewTextBoxColumn10,
            gridViewTextBoxColumn11});
            this.daySummary.MasterTemplate.EnableGrouping = false;
            this.daySummary.MasterTemplate.EnableSorting = false;
            this.daySummary.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.daySummary.Name = "daySummary";
            this.daySummary.ReadOnly = true;
            this.daySummary.ShowGroupPanel = false;
            this.daySummary.Size = new System.Drawing.Size(366, 164);
            this.daySummary.TabIndex = 2;
            // 
            // monthPage
            // 
            this.monthPage.AutoScroll = true;
            this.monthPage.AutoScrollMinSize = new System.Drawing.Size(0, 320);
            this.monthPage.Controls.Add(this.monthLayout);
            this.monthPage.ItemSize = new System.Drawing.SizeF(185F, 28F);
            this.monthPage.Location = new System.Drawing.Point(0, 0);
            this.monthPage.Name = "monthPage";
            this.monthPage.Size = new System.Drawing.Size(200, 100);
            this.monthPage.Text = "Month Wise (Working Day Totals)";
            // 
            // monthLayout
            // 
            this.monthLayout.ColumnCount = 2;
            this.monthLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 67F));
            this.monthLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33F));
            this.monthLayout.Controls.Add(this.monthMatrixLayout, 0, 0);
            this.monthLayout.Controls.Add(this.monthSidebar, 1, 0);
            this.monthLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthLayout.Location = new System.Drawing.Point(0, 0);
            this.monthLayout.Margin = new System.Windows.Forms.Padding(0);
            this.monthLayout.MinimumSize = new System.Drawing.Size(0, 320);
            this.monthLayout.Name = "monthLayout";
            this.monthLayout.Padding = new System.Windows.Forms.Padding(5);
            this.monthLayout.RowCount = 1;
            this.monthLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.monthLayout.Size = new System.Drawing.Size(183, 320);
            this.monthLayout.TabIndex = 0;
            // 
            // monthMatrixLayout
            // 
            this.monthMatrixLayout.ColumnCount = 1;
            this.monthMatrixLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.monthMatrixLayout.Controls.Add(this.monthGridTitle, 0, 0);
            this.monthMatrixLayout.Controls.Add(this.selectAllMonths, 0, 1);
            this.monthMatrixLayout.Controls.Add(this.monthGrid, 0, 2);
            this.monthMatrixLayout.Controls.Add(this.annualTotal, 0, 3);
            this.monthMatrixLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthMatrixLayout.Location = new System.Drawing.Point(5, 5);
            this.monthMatrixLayout.Margin = new System.Windows.Forms.Padding(0);
            this.monthMatrixLayout.Name = "monthMatrixLayout";
            this.monthMatrixLayout.RowCount = 4;
            this.monthMatrixLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.monthMatrixLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.monthMatrixLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.monthMatrixLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.monthMatrixLayout.Size = new System.Drawing.Size(115, 310);
            this.monthMatrixLayout.TabIndex = 0;
            // 
            // monthGridTitle
            // 
            this.monthGridTitle.AutoSize = false;
            this.monthGridTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthGridTitle.ForeColor = System.Drawing.Color.MidnightBlue;
            this.monthGridTitle.Location = new System.Drawing.Point(3, 3);
            this.monthGridTitle.Name = "monthGridTitle";
            this.monthGridTitle.Size = new System.Drawing.Size(109, 20);
            this.monthGridTitle.TabIndex = 0;
            this.monthGridTitle.Text = "Month Wise Working Days";
            // 
            // selectAllMonths
            // 
            this.selectAllMonths.Location = new System.Drawing.Point(3, 29);
            this.selectAllMonths.Name = "selectAllMonths";
            this.selectAllMonths.Size = new System.Drawing.Size(100, 17);
            this.selectAllMonths.TabIndex = 1;
            this.selectAllMonths.Text = "Select all months";
            // 
            // monthGrid
            // 
            this.monthGrid.AccessibleName = "Month Wise Working Days";
            this.monthGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthGrid.Location = new System.Drawing.Point(3, 52);
            // 
            // 
            // 
            this.monthGrid.MasterTemplate.AllowAddNewRow = false;
            this.monthGrid.MasterTemplate.AllowDeleteRow = false;
            this.monthGrid.MasterTemplate.AutoGenerateColumns = false;
            this.monthGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewCheckBoxColumn1.FieldName = "Pick";
            gridViewCheckBoxColumn1.HeaderText = "Select";
            gridViewCheckBoxColumn1.Name = "Pick";
            gridViewTextBoxColumn12.FieldName = "Name";
            gridViewTextBoxColumn12.HeaderText = "Month";
            gridViewTextBoxColumn12.Name = "Name";
            gridViewTextBoxColumn12.ReadOnly = true;
            gridViewTextBoxColumn13.FieldName = "Working";
            gridViewTextBoxColumn13.HeaderText = "Working Days";
            gridViewTextBoxColumn13.Name = "Working";
            gridViewTextBoxColumn14.FieldName = "Holidays";
            gridViewTextBoxColumn14.HeaderText = "Holidays";
            gridViewTextBoxColumn14.Name = "Holidays";
            gridViewTextBoxColumn15.FieldName = "CalendarDays";
            gridViewTextBoxColumn15.HeaderText = "Calendar Days";
            gridViewTextBoxColumn15.Name = "CalendarDays";
            gridViewTextBoxColumn15.ReadOnly = true;
            gridViewTextBoxColumn16.FieldName = "Hours";
            gridViewTextBoxColumn16.HeaderText = "Working Hours";
            gridViewTextBoxColumn16.Name = "Hours";
            gridViewTextBoxColumn17.FieldName = "Unmarked";
            gridViewTextBoxColumn17.HeaderText = "Unmarked";
            gridViewTextBoxColumn17.Name = "Unmarked";
            gridViewTextBoxColumn17.ReadOnly = true;
            gridViewTextBoxColumn18.FieldName = "Source";
            gridViewTextBoxColumn18.HeaderText = "Source / Reconciliation";
            gridViewTextBoxColumn18.Name = "Source";
            gridViewTextBoxColumn18.ReadOnly = true;
            this.monthGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewCheckBoxColumn1,
            gridViewTextBoxColumn12,
            gridViewTextBoxColumn13,
            gridViewTextBoxColumn14,
            gridViewTextBoxColumn15,
            gridViewTextBoxColumn16,
            gridViewTextBoxColumn17,
            gridViewTextBoxColumn18});
            this.monthGrid.MasterTemplate.EnableGrouping = false;
            this.monthGrid.MasterTemplate.EnableSorting = false;
            this.monthGrid.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.monthGrid.Name = "monthGrid";
            this.monthGrid.ShowGroupPanel = false;
            this.monthGrid.Size = new System.Drawing.Size(109, 229);
            this.monthGrid.TabIndex = 2;
            // 
            // annualTotal
            // 
            this.annualTotal.AutoSize = false;
            this.annualTotal.Dock = System.Windows.Forms.DockStyle.Fill;
            this.annualTotal.ForeColor = System.Drawing.Color.MidnightBlue;
            this.annualTotal.Location = new System.Drawing.Point(3, 287);
            this.annualTotal.Name = "annualTotal";
            this.annualTotal.Size = new System.Drawing.Size(109, 20);
            this.annualTotal.TabIndex = 3;
            this.annualTotal.Text = "Total Working Days:";
            // 
            // monthSidebar
            // 
            this.monthSidebar.ColumnCount = 1;
            this.monthSidebar.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.monthSidebar.Controls.Add(this.applyWorkingHeading, 0, 0);
            this.monthSidebar.Controls.Add(this.monthScopeActions, 0, 1);
            this.monthSidebar.Controls.Add(this.monthScope, 0, 2);
            this.monthSidebar.Controls.Add(this.quickHeading, 0, 3);
            this.monthSidebar.Controls.Add(this.quickActions, 0, 4);
            this.monthSidebar.Controls.Add(this.monthSummaryTitle, 0, 5);
            this.monthSidebar.Controls.Add(this.monthSummary, 0, 6);
            this.monthSidebar.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthSidebar.Location = new System.Drawing.Point(120, 5);
            this.monthSidebar.Margin = new System.Windows.Forms.Padding(0);
            this.monthSidebar.Name = "monthSidebar";
            this.monthSidebar.RowCount = 7;
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 21F));
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 29F));
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 21F));
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 88F));
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 20F));
            this.monthSidebar.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.monthSidebar.Size = new System.Drawing.Size(58, 310);
            this.monthSidebar.TabIndex = 1;
            // 
            // applyWorkingHeading
            // 
            this.applyWorkingHeading.AutoSize = false;
            this.applyWorkingHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.applyWorkingHeading.ForeColor = System.Drawing.Color.MidnightBlue;
            this.applyWorkingHeading.Location = new System.Drawing.Point(3, 3);
            this.applyWorkingHeading.Name = "applyWorkingHeading";
            this.applyWorkingHeading.Size = new System.Drawing.Size(52, 15);
            this.applyWorkingHeading.TabIndex = 0;
            this.applyWorkingHeading.Text = "Apply Working Days";
            // 
            // monthScopeActions
            // 
            this.monthScopeActions.Controls.Add(this.instituteScope);
            this.monthScopeActions.Controls.Add(this.multiScope);
            this.monthScopeActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthScopeActions.Location = new System.Drawing.Point(0, 21);
            this.monthScopeActions.Margin = new System.Windows.Forms.Padding(0);
            this.monthScopeActions.Name = "monthScopeActions";
            this.monthScopeActions.Size = new System.Drawing.Size(58, 29);
            this.monthScopeActions.TabIndex = 1;
            // 
            // instituteScope
            // 
            this.instituteScope.AutoSize = true;
            this.instituteScope.Location = new System.Drawing.Point(3, 3);
            this.instituteScope.Name = "instituteScope";
            this.instituteScope.Size = new System.Drawing.Size(110, 24);
            this.instituteScope.TabIndex = 0;
            this.instituteScope.Text = "All Classes (Institute)";
            // 
            // multiScope
            // 
            this.multiScope.AutoSize = true;
            this.multiScope.Location = new System.Drawing.Point(3, 33);
            this.multiScope.Name = "multiScope";
            this.multiScope.Size = new System.Drawing.Size(110, 24);
            this.multiScope.TabIndex = 1;
            this.multiScope.Text = "Selected Classes";
            // 
            // monthScope
            // 
            this.monthScope.AutoSize = false;
            this.monthScope.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthScope.Location = new System.Drawing.Point(3, 53);
            this.monthScope.Name = "monthScope";
            this.monthScope.Size = new System.Drawing.Size(52, 15);
            this.monthScope.TabIndex = 2;
            this.monthScope.Text = "All Classes (Institute)";
            // 
            // quickHeading
            // 
            this.quickHeading.AutoSize = false;
            this.quickHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.quickHeading.ForeColor = System.Drawing.Color.MidnightBlue;
            this.quickHeading.Location = new System.Drawing.Point(3, 74);
            this.quickHeading.Name = "quickHeading";
            this.quickHeading.Size = new System.Drawing.Size(52, 17);
            this.quickHeading.TabIndex = 3;
            this.quickHeading.Text = "Quick Actions";
            // 
            // quickActions
            // 
            this.quickActions.Controls.Add(this.sameDays);
            this.quickActions.Controls.Add(this.copyMonth);
            this.quickActions.Controls.Add(this.resetMonths);
            this.quickActions.Controls.Add(this.clearMonths);
            this.quickActions.Controls.Add(this.restoreMonths);
            this.quickActions.Controls.Add(this.autoMonths);
            this.quickActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.quickActions.Location = new System.Drawing.Point(0, 94);
            this.quickActions.Margin = new System.Windows.Forms.Padding(0);
            this.quickActions.Name = "quickActions";
            this.quickActions.Size = new System.Drawing.Size(58, 88);
            this.quickActions.TabIndex = 4;
            // 
            // sameDays
            // 
            this.sameDays.AutoSize = true;
            this.sameDays.Location = new System.Drawing.Point(3, 3);
            this.sameDays.Name = "sameDays";
            this.sameDays.Size = new System.Drawing.Size(110, 24);
            this.sameDays.TabIndex = 0;
            this.sameDays.Text = "Set Same Days";
            // 
            // copyMonth
            // 
            this.copyMonth.AutoSize = true;
            this.copyMonth.Location = new System.Drawing.Point(3, 33);
            this.copyMonth.Name = "copyMonth";
            this.copyMonth.Size = new System.Drawing.Size(110, 24);
            this.copyMonth.TabIndex = 1;
            this.copyMonth.Text = "Copy Month";
            // 
            // resetMonths
            // 
            this.resetMonths.AutoSize = true;
            this.resetMonths.Location = new System.Drawing.Point(3, 63);
            this.resetMonths.Name = "resetMonths";
            this.resetMonths.Size = new System.Drawing.Size(110, 24);
            this.resetMonths.TabIndex = 2;
            this.resetMonths.Text = "Reset Selected";
            // 
            // clearMonths
            // 
            this.clearMonths.AutoSize = true;
            this.clearMonths.Location = new System.Drawing.Point(3, 93);
            this.clearMonths.Name = "clearMonths";
            this.clearMonths.Size = new System.Drawing.Size(110, 24);
            this.clearMonths.TabIndex = 3;
            this.clearMonths.Text = "Clear Selected";
            // 
            // restoreMonths
            // 
            this.restoreMonths.AutoSize = true;
            this.restoreMonths.Location = new System.Drawing.Point(3, 123);
            this.restoreMonths.Name = "restoreMonths";
            this.restoreMonths.Size = new System.Drawing.Size(110, 24);
            this.restoreMonths.TabIndex = 4;
            this.restoreMonths.Text = "Restore Defaults";
            // 
            // autoMonths
            // 
            this.autoMonths.AutoSize = true;
            this.autoMonths.Location = new System.Drawing.Point(3, 153);
            this.autoMonths.Name = "autoMonths";
            this.autoMonths.Size = new System.Drawing.Size(110, 24);
            this.autoMonths.TabIndex = 5;
            this.autoMonths.Text = "Auto Calculate";
            // 
            // monthSummaryTitle
            // 
            this.monthSummaryTitle.AutoSize = false;
            this.monthSummaryTitle.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthSummaryTitle.ForeColor = System.Drawing.Color.MidnightBlue;
            this.monthSummaryTitle.Location = new System.Drawing.Point(3, 185);
            this.monthSummaryTitle.Name = "monthSummaryTitle";
            this.monthSummaryTitle.Size = new System.Drawing.Size(52, 14);
            this.monthSummaryTitle.TabIndex = 5;
            this.monthSummaryTitle.Text = "Class-wise Academic Summary";
            // 
            // monthSummary
            // 
            this.monthSummary.AccessibleName = "Class-wise Academic Summary";
            this.monthSummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.monthSummary.Location = new System.Drawing.Point(3, 205);
            // 
            // 
            // 
            this.monthSummary.MasterTemplate.AllowAddNewRow = false;
            this.monthSummary.MasterTemplate.AllowDeleteRow = false;
            this.monthSummary.MasterTemplate.AutoGenerateColumns = false;
            this.monthSummary.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn19.FieldName = "Class";
            gridViewTextBoxColumn19.HeaderText = "Class / Course";
            gridViewTextBoxColumn19.Name = "Class";
            gridViewTextBoxColumn20.FieldName = "Working";
            gridViewTextBoxColumn20.HeaderText = "Working";
            gridViewTextBoxColumn20.Name = "Working";
            gridViewTextBoxColumn21.FieldName = "Holidays";
            gridViewTextBoxColumn21.HeaderText = "Holidays";
            gridViewTextBoxColumn21.Name = "Holidays";
            gridViewTextBoxColumn22.FieldName = "Hours";
            gridViewTextBoxColumn22.HeaderText = "Hours";
            gridViewTextBoxColumn22.Name = "Hours";
            this.monthSummary.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn19,
            gridViewTextBoxColumn20,
            gridViewTextBoxColumn21,
            gridViewTextBoxColumn22});
            this.monthSummary.MasterTemplate.EnableGrouping = false;
            this.monthSummary.MasterTemplate.EnableSorting = false;
            this.monthSummary.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.monthSummary.Name = "monthSummary";
            this.monthSummary.ReadOnly = true;
            this.monthSummary.ShowGroupPanel = false;
            this.monthSummary.Size = new System.Drawing.Size(52, 102);
            this.monthSummary.TabIndex = 6;
            // 
            // pageNote
            // 
            this.pageNote.AutoSize = false;
            this.pageNote.Dock = System.Windows.Forms.DockStyle.Fill;
            this.pageNote.Location = new System.Drawing.Point(11, 663);
            this.pageNote.Name = "pageNote";
            this.pageNote.Size = new System.Drawing.Size(1158, 16);
            this.pageNote.TabIndex = 5;
            this.pageNote.Text = "Working-day master only. Student and faculty attendance records are preserved.";
            // 
            // ClassAttendance
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(6F, 13F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1180, 690);
            this.Controls.Add(this.layout);
            this.MinimumSize = new System.Drawing.Size(960, 493);
            this.Name = "ClassAttendance";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Class Attendance";
            this.Shown += this.CalendarLoaded;
            this.FormClosing += this.CalendarClosing;
            this.academicYear.SelectedIndexChanged += this.AcademicYearChanged;
            this.monthChoice.SelectedIndexChanged += this.MonthChanged;
            this.applyScope.SelectedIndexChanged += this.ScopeChanged;
            this.selectedClasses.ItemCheck += this.SelectedClassChanged;
            this.calendarTabs.SelectedPageChanged += this.TabChanged;
            this.previousMonth.Click += this.PrevMonthClick;
            this.nextMonth.Click += this.NextMonthClick;
            this.today.Click += this.TodayClick;
            this.copyPrevious.Click += this.CopyPreviousClick;
            this.autoCalculate.Click += this.AutoToolbarClick;
            this.saveCalendar.Click += this.SaveCalendarClick;
            this.undoButton.Click += this.UndoClick;
            this.redoButton.Click += this.RedoClick;
            this.reloadCalendar.Click += this.ReloadCalendarClick;
            this.changeHistory.Click += this.ChangeHistoryClick;
            this.reconcileTotals.Click += this.ReconcileTotalsClick;
            this.approveMonth.Click += this.ApproveMonthClick;
            this.reopenMonth.Click += this.ReopenMonthClick;
            this.exportCalendar.Click += this.ExportCalendarClick;
            this.downloadImportTemplate.Click += this.DownloadImportTemplateClick;
            this.importCalendar.Click += this.ImportCalendarClick;
            this.calendarGrid.CellClick += this.CalendarCellClick;
            this.calendarGrid.CellFormatting += this.FormatCalendarCell;
            this.dayDate.ValueChanged += this.DateChanged;
            this.statusWorking.ToggleStateChanged += this.DayStatusChanged;
            this.statusHoliday.ToggleStateChanged += this.DayStatusChanged;
            this.statusUnmarked.ToggleStateChanged += this.DayStatusChanged;
            this.dayHours.TextChanged += this.EditorFieldChanged;
            this.dayPeriods.TextChanged += this.EditorFieldChanged;
            this.dayStart.TextChanged += this.EditorFieldChanged;
            this.dayEnd.TextChanged += this.EditorFieldChanged;
            this.dayNote.TextChanged += this.EditorFieldChanged;
            this.holidayType.SelectedIndexChanged += this.EditorFieldChanged;
            this.applyDay.Click += this.ApplyDateClick;
            this.applyRange.Click += this.ApplySelectedDatesClick;
            this.markWorking.Click += this.MarkWorkingClick;
            this.markHolidays.Click += this.MarkHolidaysClick;
            this.markWeekdays.Click += this.MarkWeekdaysClick;
            this.markWeekends.Click += this.MarkWeekendsClick;
            this.clearDates.Click += this.ClearDatesClick;
            this.restoreDates.Click += this.RestoreDatesClick;
            this.weeklyTemplate.Click += this.WeeklyTemplateClick;
            this.daySummary.CellClick += this.SummaryScopeClick;
            this.monthSummary.CellClick += this.SummaryScopeClick;
            this.monthGrid.CellValueChanged += this.MonthCellEdited;
            this.selectAllMonths.ToggleStateChanged += this.SelectAllMonthsChanged;
            this.sameDays.Click += this.SameDaysClick;
            this.copyMonth.Click += this.CopyMonthClick;
            this.resetMonths.Click += this.ResetMonthsClick;
            this.clearMonths.Click += this.ClearMonthsClick;
            this.restoreMonths.Click += this.RestoreMonthsClick;
            this.autoMonths.Click += this.AutoMonthsClick;
            this.instituteScope.Click += this.InstituteScopeClick;
            this.multiScope.Click += this.MultiScopeClick;
            this.layout.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.heading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.subtitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.metrics)).EndInit();
            this.toolbar.ResumeLayout(false);
            this.toolbar.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.yearLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.scopeLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectedClassesLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.academicYear)).EndInit();
            this.monthNavigation.ResumeLayout(false);
            this.monthNavigation.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.previousMonth)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthChoice)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.nextMonth)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyScope)).EndInit();
            this.toolbarFooter.ResumeLayout(false);
            this.toolbarActions.ResumeLayout(false);
            this.toolbarActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.copyPrevious)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.autoCalculate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveCalendar)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.undoButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.redoButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reloadCalendar)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.changeHistory)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reconcileTotals)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.approvals)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.feedback)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.stateLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarTabs)).EndInit();
            this.calendarTabs.ResumeLayout(false);
            this.dayPage.ResumeLayout(false);
            this.dayLayout.ResumeLayout(false);
            this.calendarLayout.ResumeLayout(false);
            this.calendarHeader.ResumeLayout(false);
            this.calendarHeader.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.monthHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.today)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarTotals)).EndInit();
            this.bulkActions.ResumeLayout(false);
            this.bulkActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.markWorking)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.markHolidays)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.markWeekdays)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.markWeekends)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearDates)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.weeklyTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.calendarGrid)).EndInit();
            this.calendarFooter.ResumeLayout(false);
            this.calendarFooter.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.restoreDates)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyRange)).EndInit();
            this.daySidebar.ResumeLayout(false);
            this.dayEditor.ResumeLayout(false);
            this.dayEditor.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.editorHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayDate)).EndInit();
            this.statusOptions.ResumeLayout(false);
            this.statusOptions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.statusWorking)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusHoliday)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.statusUnmarked)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.hoursHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.periodsHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayHours)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayPeriods)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.startHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.endHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayStart)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayEnd)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidayHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.noteLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.holidayType)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.dayNote)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.applyDay)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.editorOrigin)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.daySummaryTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.daySummary.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.daySummary)).EndInit();
            this.monthPage.ResumeLayout(false);
            this.monthLayout.ResumeLayout(false);
            this.monthMatrixLayout.ResumeLayout(false);
            this.monthMatrixLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.monthGridTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.selectAllMonths)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthGrid)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.annualTotal)).EndInit();
            this.monthSidebar.ResumeLayout(false);
            ((System.ComponentModel.ISupportInitialize)(this.applyWorkingHeading)).EndInit();
            this.monthScopeActions.ResumeLayout(false);
            this.monthScopeActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.instituteScope)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.multiScope)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthScope)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.quickHeading)).EndInit();
            this.quickActions.ResumeLayout(false);
            this.quickActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.sameDays)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.copyMonth)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.resetMonths)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.clearMonths)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.restoreMonths)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.autoMonths)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthSummaryTitle)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthSummary.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.monthSummary)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.pageNote)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }
}
