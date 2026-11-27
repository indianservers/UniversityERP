using Telerik.WinControls;
using Telerik.WinControls.UI;

namespace Institute_Management_Software;

partial class ExamSeatingArrangement
{
    private TableLayoutPanel seatingLayout = null!;
    private TableLayoutPanel seatingHeader = null!;
    private RadButton openAdministration = null!;
    private RadLabel seatingHeading = null!;
    private RadLabel seatingDescription = null!;
    private RadButton reloadWorkspace = null!;
    private RadPageView seatingTabs = null!;
    private RadPageViewPage roomPage = null!;
    private RadPageViewPage constraintsPage = null!;
    private RadPageViewPage generatePage = null!;
    private RadLabel seatingStatus = null!;
    private TableLayoutPanel roomLayout = null!;
    private FlowLayoutPanel roomActions = null!;
    private RadLabel roomHeading = null!;
    private RadButton addRoom = null!;
    private RadButton removeRoom = null!;
    private RadLabel roomInstructions = null!;
    private RadGridView roomGrid = null!;
    private GridViewTextBoxColumn classroomNameColumn = null!;
    private GridViewTextBoxColumn classroomLocationColumn = null!;
    private GridViewDecimalColumn classroomCapacityColumn = null!;
    private GridViewCheckBoxColumn classroomUnavailableColumn = null!;
    private GridViewTextBoxColumn classroomBenchCountColumn = null!;
    private FlowLayoutPanel benchActions = null!;
    private RadLabel benchesHeading = null!;
    private RadButton addBench = null!;
    private RadButton removeBench = null!;
    private RadGridView benchGrid = null!;
    private GridViewDecimalColumn benchRowColumn = null!;
    private GridViewDecimalColumn benchPositionColumn = null!;
    private GridViewDecimalColumn benchCountColumn = null!;
    private GridViewTextBoxColumn benchBlockedColumn = null!;
    private GridViewTextBoxColumn benchAccessibleColumn = null!;
    private GridViewTextBoxColumn benchReservedColumn = null!;
    private TableLayoutPanel bulkLayout = null!;
    private RadLabel bulkHeading = null!;
    private RadLabel bulkRowsLabel = null!;
    private RadSpinEditor bulkRows = null!;
    private RadLabel bulkColumnsLabel = null!;
    private RadSpinEditor bulkColumns = null!;
    private RadLabel bulkSeatsLabel = null!;
    private RadSpinEditor bulkSeats = null!;
    private RadButton bulkAddBenches = null!;
    private RadButton saveRooms = null!;
    private TableLayoutPanel constraintsLayout = null!;
    private RadLabel constraintsHeading = null!;
    private TableLayoutPanel constraintsFields = null!;
    private RadLabel benchLimitLabel = null!;
    private RadSpinEditor benchLimit = null!;
    private RadLabel seatGapLabel = null!;
    private RadSpinEditor seatGap = null!;
    private RadLabel emptyBenchesLabel = null!;
    private RadSpinEditor emptyBenches = null!;
    private RadLabel spareSeatsLabel = null!;
    private RadSpinEditor spareSeats = null!;
    private RadLabel spareModeLabel = null!;
    private RadDropDownList spareMode = null!;
    private RadLabel roomUseLabel = null!;
    private RadDropDownList roomUse = null!;
    private RadLabel separationHeading = null!;
    private RadGridView separationGrid = null!;
    private GridViewTextBoxColumn separationRuleColumn = null!;
    private GridViewComboBoxColumn separationModeColumn = null!;
    private GridViewCheckBoxColumn separationBenchColumn = null!;
    private GridViewCheckBoxColumn separationSideColumn = null!;
    private GridViewCheckBoxColumn separationFrontColumn = null!;
    private GridViewCheckBoxColumn separationDiagonalColumn = null!;
    private TableLayoutPanel constraintOptions = null!;
    private RadCheckBox keepClass = null!;
    private RadCheckBox spreadPapers = null!;
    private RadCheckBox preferNearby = null!;
    private RadCheckBox preserveAssignments = null!;
    private RadButton saveConstraints = null!;

    private RadDropDownList savedExamSession = null!;
    private RadTextBox examSessionName = null!;
    private RadDateTimePicker examSessionStart = null!;
    private RadDateTimePicker examSessionEnd = null!;
    private CheckedListBox examSessionRooms = null!;
    private RadGridView examSessionGroups = null!;
    private RadGridView examSessionPlan = null!;
    private RadLabel examSessionPlanSummary = null!;

    private TableLayoutPanel sessionLayout = null!;
    private FlowLayoutPanel sessionFields = null!;
    private GroupBox sessionRoomBox = null!;
    private FlowLayoutPanel sessionGroupActions = null!;
    private FlowLayoutPanel sessionCommands = null!;
    private FlowLayoutPanel savedExamSessionPanel = null!;
    private RadLabel savedExamSessionLabel = null!;
    private FlowLayoutPanel examSessionNamePanel = null!;
    private RadLabel examSessionNameLabel = null!;
    private FlowLayoutPanel examSessionStartPanel = null!;
    private RadLabel examSessionStartLabel = null!;
    private FlowLayoutPanel examSessionEndPanel = null!;
    private RadLabel examSessionEndLabel = null!;
    private RadButton newExamSessionButton = null!;
    private RadButton addExamGroupButton = null!;
    private RadButton removeExamGroupButton = null!;
    private RadButton checkExamSessionButton = null!;
    private RadButton saveExamSessionButton = null!;
    private RadButton generateExamSessionButton = null!;
    private RadButton publishExamSessionButton = null!;
    private RadButton viewPublishedExamSessionButton = null!;
    private RadLabel examGroupHeading = null!;
    private GridViewComboBoxColumn examSessionGroupsColumnCourse = null!;
    private GridViewComboBoxColumn examSessionGroupsColumnSection = null!;
    private GridViewTextBoxColumn examSessionGroupsColumnPaper = null!;
    private GridViewTextBoxColumn examSessionGroupsColumnSubject = null!;
    private GridViewComboBoxColumn examSessionGroupsColumnRoom = null!;
    private GridViewTextBoxColumn examSessionGroupsColumnExcludedText = null!;
    private GridViewTextBoxColumn examSessionPlanColumnStudent = null!;
    private GridViewTextBoxColumn examSessionPlanColumnName = null!;
    private GridViewTextBoxColumn examSessionPlanColumnPaper = null!;
    private GridViewTextBoxColumn examSessionPlanColumnSeat = null!;
    private GridViewTextBoxColumn examSessionPlanColumnStatus = null!;

    private RadButton examRosterButton = null!;
    private RadButton examAccommodationsButton = null!;
    private RadButton examViewDraftButton = null!;
    private RadButton examMoveStudentButton = null!;
    private RadButton examPrintPlanButton = null!;

    private void InitializeComponent()
    {
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn1 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn2 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn1 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn1 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn3 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition1 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn2 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn3 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewDecimalColumn gridViewDecimalColumn4 = new Telerik.WinControls.UI.GridViewDecimalColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn4 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn5 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn6 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition2 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn7 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewComboBoxColumn gridViewComboBoxColumn1 = new Telerik.WinControls.UI.GridViewComboBoxColumn();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn2 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn3 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn4 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.GridViewCheckBoxColumn gridViewCheckBoxColumn5 = new Telerik.WinControls.UI.GridViewCheckBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition3 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewComboBoxColumn gridViewComboBoxColumn2 = new Telerik.WinControls.UI.GridViewComboBoxColumn();
            Telerik.WinControls.UI.GridViewComboBoxColumn gridViewComboBoxColumn3 = new Telerik.WinControls.UI.GridViewComboBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn8 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn9 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewComboBoxColumn gridViewComboBoxColumn4 = new Telerik.WinControls.UI.GridViewComboBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn10 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition4 = new Telerik.WinControls.UI.TableViewDefinition();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn11 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn12 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn13 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn14 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.GridViewTextBoxColumn gridViewTextBoxColumn15 = new Telerik.WinControls.UI.GridViewTextBoxColumn();
            Telerik.WinControls.UI.TableViewDefinition tableViewDefinition5 = new Telerik.WinControls.UI.TableViewDefinition();
            this.seatingLayout = new System.Windows.Forms.TableLayoutPanel();
            this.seatingHeader = new System.Windows.Forms.TableLayoutPanel();
            this.openAdministration = new Telerik.WinControls.UI.RadButton();
            this.seatingHeading = new Telerik.WinControls.UI.RadLabel();
            this.reloadWorkspace = new Telerik.WinControls.UI.RadButton();
            this.seatingDescription = new Telerik.WinControls.UI.RadLabel();
            this.seatingTabs = new Telerik.WinControls.UI.RadPageView();
            this.roomPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.roomLayout = new System.Windows.Forms.TableLayoutPanel();
            this.roomActions = new System.Windows.Forms.FlowLayoutPanel();
            this.roomHeading = new Telerik.WinControls.UI.RadLabel();
            this.addRoom = new Telerik.WinControls.UI.RadButton();
            this.removeRoom = new Telerik.WinControls.UI.RadButton();
            this.roomInstructions = new Telerik.WinControls.UI.RadLabel();
            this.roomGrid = new Telerik.WinControls.UI.RadGridView();
            this.benchActions = new System.Windows.Forms.FlowLayoutPanel();
            this.benchesHeading = new Telerik.WinControls.UI.RadLabel();
            this.addBench = new Telerik.WinControls.UI.RadButton();
            this.removeBench = new Telerik.WinControls.UI.RadButton();
            this.benchGrid = new Telerik.WinControls.UI.RadGridView();
            this.bulkLayout = new System.Windows.Forms.TableLayoutPanel();
            this.bulkHeading = new Telerik.WinControls.UI.RadLabel();
            this.bulkRowsLabel = new Telerik.WinControls.UI.RadLabel();
            this.bulkRows = new Telerik.WinControls.UI.RadSpinEditor();
            this.bulkColumnsLabel = new Telerik.WinControls.UI.RadLabel();
            this.bulkColumns = new Telerik.WinControls.UI.RadSpinEditor();
            this.bulkSeatsLabel = new Telerik.WinControls.UI.RadLabel();
            this.bulkSeats = new Telerik.WinControls.UI.RadSpinEditor();
            this.bulkAddBenches = new Telerik.WinControls.UI.RadButton();
            this.saveRooms = new Telerik.WinControls.UI.RadButton();
            this.constraintsPage = new Telerik.WinControls.UI.RadPageViewPage();
            this.constraintsLayout = new System.Windows.Forms.TableLayoutPanel();
            this.constraintsHeading = new Telerik.WinControls.UI.RadLabel();
            this.constraintsFields = new System.Windows.Forms.TableLayoutPanel();
            this.benchLimitLabel = new Telerik.WinControls.UI.RadLabel();
            this.benchLimit = new Telerik.WinControls.UI.RadSpinEditor();
            this.seatGapLabel = new Telerik.WinControls.UI.RadLabel();
            this.seatGap = new Telerik.WinControls.UI.RadSpinEditor();
            this.emptyBenchesLabel = new Telerik.WinControls.UI.RadLabel();
            this.emptyBenches = new Telerik.WinControls.UI.RadSpinEditor();
            this.spareSeatsLabel = new Telerik.WinControls.UI.RadLabel();
            this.spareSeats = new Telerik.WinControls.UI.RadSpinEditor();
            this.spareModeLabel = new Telerik.WinControls.UI.RadLabel();
            this.spareMode = new Telerik.WinControls.UI.RadDropDownList();
            this.roomUseLabel = new Telerik.WinControls.UI.RadLabel();
            this.roomUse = new Telerik.WinControls.UI.RadDropDownList();
            this.separationHeading = new Telerik.WinControls.UI.RadLabel();
            this.separationGrid = new Telerik.WinControls.UI.RadGridView();
            this.constraintOptions = new System.Windows.Forms.TableLayoutPanel();
            this.keepClass = new Telerik.WinControls.UI.RadCheckBox();
            this.spreadPapers = new Telerik.WinControls.UI.RadCheckBox();
            this.preferNearby = new Telerik.WinControls.UI.RadCheckBox();
            this.preserveAssignments = new Telerik.WinControls.UI.RadCheckBox();
            this.saveConstraints = new Telerik.WinControls.UI.RadButton();
            this.generatePage = new Telerik.WinControls.UI.RadPageViewPage();
            this.sessionLayout = new System.Windows.Forms.TableLayoutPanel();
            this.sessionFields = new System.Windows.Forms.FlowLayoutPanel();
            this.savedExamSessionPanel = new System.Windows.Forms.FlowLayoutPanel();
            this.savedExamSessionLabel = new Telerik.WinControls.UI.RadLabel();
            this.savedExamSession = new Telerik.WinControls.UI.RadDropDownList();
            this.examSessionNamePanel = new System.Windows.Forms.FlowLayoutPanel();
            this.examSessionNameLabel = new Telerik.WinControls.UI.RadLabel();
            this.examSessionName = new Telerik.WinControls.UI.RadTextBox();
            this.examSessionStartPanel = new System.Windows.Forms.FlowLayoutPanel();
            this.examSessionStartLabel = new Telerik.WinControls.UI.RadLabel();
            this.examSessionStart = new Telerik.WinControls.UI.RadDateTimePicker();
            this.examSessionEndPanel = new System.Windows.Forms.FlowLayoutPanel();
            this.examSessionEndLabel = new Telerik.WinControls.UI.RadLabel();
            this.examSessionEnd = new Telerik.WinControls.UI.RadDateTimePicker();
            this.newExamSessionButton = new Telerik.WinControls.UI.RadButton();
            this.sessionRoomBox = new System.Windows.Forms.GroupBox();
            this.examSessionRooms = new System.Windows.Forms.CheckedListBox();
            this.sessionGroupActions = new System.Windows.Forms.FlowLayoutPanel();
            this.examGroupHeading = new Telerik.WinControls.UI.RadLabel();
            this.addExamGroupButton = new Telerik.WinControls.UI.RadButton();
            this.removeExamGroupButton = new Telerik.WinControls.UI.RadButton();
            this.examSessionGroups = new Telerik.WinControls.UI.RadGridView();
            this.sessionCommands = new System.Windows.Forms.FlowLayoutPanel();
            this.checkExamSessionButton = new Telerik.WinControls.UI.RadButton();
            this.saveExamSessionButton = new Telerik.WinControls.UI.RadButton();
            this.generateExamSessionButton = new Telerik.WinControls.UI.RadButton();
            this.publishExamSessionButton = new Telerik.WinControls.UI.RadButton();
            this.viewPublishedExamSessionButton = new Telerik.WinControls.UI.RadButton();
            this.examRosterButton = new Telerik.WinControls.UI.RadButton();
            this.examAccommodationsButton = new Telerik.WinControls.UI.RadButton();
            this.examViewDraftButton = new Telerik.WinControls.UI.RadButton();
            this.examMoveStudentButton = new Telerik.WinControls.UI.RadButton();
            this.examPrintPlanButton = new Telerik.WinControls.UI.RadButton();
            this.examSessionPlanSummary = new Telerik.WinControls.UI.RadLabel();
            this.examSessionPlan = new Telerik.WinControls.UI.RadGridView();
            this.seatingStatus = new Telerik.WinControls.UI.RadLabel();
            this.seatingLayout.SuspendLayout();
            this.seatingHeader.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.openAdministration)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.reloadWorkspace)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingDescription)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingTabs)).BeginInit();
            this.seatingTabs.SuspendLayout();
            this.roomPage.SuspendLayout();
            this.roomLayout.SuspendLayout();
            this.roomActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.roomHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.addRoom)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.removeRoom)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomInstructions)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomGrid.MasterTemplate)).BeginInit();
            this.benchActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.benchesHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.addBench)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.removeBench)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.benchGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.benchGrid.MasterTemplate)).BeginInit();
            this.bulkLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkRowsLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkRows)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkColumnsLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkColumns)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSeatsLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSeats)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkAddBenches)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveRooms)).BeginInit();
            this.constraintsPage.SuspendLayout();
            this.constraintsLayout.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.constraintsHeading)).BeginInit();
            this.constraintsFields.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.benchLimitLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.benchLimit)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatGapLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatGap)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.emptyBenchesLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.emptyBenches)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareSeatsLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareSeats)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareModeLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareMode)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomUseLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomUse)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.separationHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.separationGrid)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.separationGrid.MasterTemplate)).BeginInit();
            this.constraintOptions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.keepClass)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.spreadPapers)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.preferNearby)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.preserveAssignments)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveConstraints)).BeginInit();
            this.generatePage.SuspendLayout();
            this.sessionLayout.SuspendLayout();
            this.sessionFields.SuspendLayout();
            this.savedExamSessionPanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.savedExamSessionLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.savedExamSession)).BeginInit();
            this.examSessionNamePanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionNameLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionName)).BeginInit();
            this.examSessionStartPanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionStartLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionStart)).BeginInit();
            this.examSessionEndPanel.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionEndLabel)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionEnd)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.newExamSessionButton)).BeginInit();
            this.sessionRoomBox.SuspendLayout();
            this.sessionGroupActions.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examGroupHeading)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.addExamGroupButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.removeExamGroupButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionGroups)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionGroups.MasterTemplate)).BeginInit();
            this.sessionCommands.SuspendLayout();
            ((System.ComponentModel.ISupportInitialize)(this.checkExamSessionButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveExamSessionButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.generateExamSessionButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.publishExamSessionButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.viewPublishedExamSessionButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examRosterButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examAccommodationsButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examViewDraftButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examMoveStudentButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examPrintPlanButton)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionPlanSummary)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionPlan)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionPlan.MasterTemplate)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingStatus)).BeginInit();
            ((System.ComponentModel.ISupportInitialize)(this)).BeginInit();
            this.SuspendLayout();
            // 
            // seatingLayout
            // 
            this.seatingLayout.ColumnCount = 1;
            this.seatingLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.seatingLayout.Controls.Add(this.seatingHeader, 0, 0);
            this.seatingLayout.Controls.Add(this.seatingTabs, 0, 1);
            this.seatingLayout.Controls.Add(this.seatingStatus, 0, 2);
            this.seatingLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatingLayout.Location = new System.Drawing.Point(0, 0);
            this.seatingLayout.Name = "seatingLayout";
            this.seatingLayout.Padding = new System.Windows.Forms.Padding(8);
            this.seatingLayout.RowCount = 3;
            this.seatingLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 49F));
            this.seatingLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.seatingLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.seatingLayout.Size = new System.Drawing.Size(1050, 730);
            this.seatingLayout.TabIndex = 0;
            // 
            // seatingHeader
            // 
            this.seatingHeader.ColumnCount = 3;
            this.seatingHeader.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.seatingHeader.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.seatingHeader.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.seatingHeader.Controls.Add(this.openAdministration, 0, 0);
            this.seatingHeader.Controls.Add(this.seatingHeading, 1, 0);
            this.seatingHeader.Controls.Add(this.reloadWorkspace, 2, 0);
            this.seatingHeader.Controls.Add(this.seatingDescription, 0, 1);
            this.seatingHeader.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatingHeader.Location = new System.Drawing.Point(8, 8);
            this.seatingHeader.Margin = new System.Windows.Forms.Padding(0);
            this.seatingHeader.Name = "seatingHeader";
            this.seatingHeader.RowCount = 2;
            this.seatingHeader.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.seatingHeader.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 21F));
            this.seatingHeader.Size = new System.Drawing.Size(1034, 49);
            this.seatingHeader.TabIndex = 0;
            // 
            // openAdministration
            // 
            this.openAdministration.AutoSize = true;
            this.openAdministration.Location = new System.Drawing.Point(3, 3);
            this.openAdministration.Name = "openAdministration";
            this.openAdministration.Size = new System.Drawing.Size(93, 18);
            this.openAdministration.TabIndex = 0;
            this.openAdministration.Text = "← Administration";
            // 
            // seatingHeading
            // 
            this.seatingHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatingHeading.Location = new System.Drawing.Point(102, 3);
            this.seatingHeading.Name = "seatingHeading";
            this.seatingHeading.Size = new System.Drawing.Size(142, 18);
            this.seatingHeading.TabIndex = 1;
            this.seatingHeading.Text = "Exam Seating Arrangement";
            // 
            // reloadWorkspace
            // 
            this.reloadWorkspace.AutoSize = true;
            this.reloadWorkspace.Location = new System.Drawing.Point(903, 3);
            this.reloadWorkspace.Name = "reloadWorkspace";
            this.reloadWorkspace.Size = new System.Drawing.Size(128, 18);
            this.reloadWorkspace.TabIndex = 2;
            this.reloadWorkspace.Text = "Reload saved workspace";
            // 
            // seatingDescription
            // 
            this.seatingHeader.SetColumnSpan(this.seatingDescription, 3);
            this.seatingDescription.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatingDescription.Location = new System.Drawing.Point(3, 31);
            this.seatingDescription.Name = "seatingDescription";
            this.seatingDescription.Size = new System.Drawing.Size(408, 18);
            this.seatingDescription.TabIndex = 3;
            this.seatingDescription.Text = "Set up classrooms, apply seating rules, and publish a plan for each exam session." +
    "";
            // 
            // seatingTabs
            // 
            this.seatingTabs.Controls.Add(this.roomPage);
            this.seatingTabs.Controls.Add(this.constraintsPage);
            this.seatingTabs.Controls.Add(this.generatePage);
            this.seatingTabs.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatingTabs.Enabled = false;
            this.seatingTabs.Location = new System.Drawing.Point(8, 57);
            this.seatingTabs.Margin = new System.Windows.Forms.Padding(0);
            this.seatingTabs.Name = "seatingTabs";
            this.seatingTabs.SelectedPage = this.roomPage;
            this.seatingTabs.Size = new System.Drawing.Size(1034, 641);
            this.seatingTabs.TabIndex = 1;
            // 
            // roomPage
            // 
            this.roomPage.AutoScroll = true;
            this.roomPage.AutoScrollMinSize = new System.Drawing.Size(0, 339);
            this.roomPage.Controls.Add(this.roomLayout);
            this.roomPage.ItemSize = new System.Drawing.SizeF(130F, 28F);
            this.roomPage.Location = new System.Drawing.Point(10, 37);
            this.roomPage.Name = "roomPage";
            this.roomPage.Size = new System.Drawing.Size(1013, 593);
            this.roomPage.Text = "Classrooms & benches";
            // 
            // roomLayout
            // 
            this.roomLayout.ColumnCount = 1;
            this.roomLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.roomLayout.Controls.Add(this.roomActions, 0, 0);
            this.roomLayout.Controls.Add(this.roomInstructions, 0, 1);
            this.roomLayout.Controls.Add(this.roomGrid, 0, 2);
            this.roomLayout.Controls.Add(this.benchActions, 0, 3);
            this.roomLayout.Controls.Add(this.benchGrid, 0, 4);
            this.roomLayout.Controls.Add(this.bulkLayout, 0, 5);
            this.roomLayout.Controls.Add(this.saveRooms, 0, 6);
            this.roomLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.roomLayout.Location = new System.Drawing.Point(0, 0);
            this.roomLayout.MinimumSize = new System.Drawing.Size(0, 339);
            this.roomLayout.Name = "roomLayout";
            this.roomLayout.Padding = new System.Windows.Forms.Padding(6);
            this.roomLayout.RowCount = 7;
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 44F));
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 56F));
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 51F));
            this.roomLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.roomLayout.Size = new System.Drawing.Size(1013, 593);
            this.roomLayout.TabIndex = 0;
            // 
            // roomActions
            // 
            this.roomActions.Controls.Add(this.roomHeading);
            this.roomActions.Controls.Add(this.addRoom);
            this.roomActions.Controls.Add(this.removeRoom);
            this.roomActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.roomActions.Location = new System.Drawing.Point(6, 6);
            this.roomActions.Margin = new System.Windows.Forms.Padding(0);
            this.roomActions.Name = "roomActions";
            this.roomActions.Size = new System.Drawing.Size(1001, 30);
            this.roomActions.TabIndex = 0;
            // 
            // roomHeading
            // 
            this.roomHeading.Location = new System.Drawing.Point(3, 3);
            this.roomHeading.Name = "roomHeading";
            this.roomHeading.Size = new System.Drawing.Size(100, 18);
            this.roomHeading.TabIndex = 0;
            this.roomHeading.Text = "Classrooms && benches";
            // 
            // addRoom
            // 
            this.addRoom.AutoSize = true;
            this.addRoom.Location = new System.Drawing.Point(109, 3);
            this.addRoom.Name = "addRoom";
            this.addRoom.Size = new System.Drawing.Size(80, 18);
            this.addRoom.TabIndex = 1;
            this.addRoom.Text = "Add classroom";
            // 
            // removeRoom
            // 
            this.removeRoom.AutoSize = true;
            this.removeRoom.Enabled = false;
            this.removeRoom.Location = new System.Drawing.Point(195, 3);
            this.removeRoom.Name = "removeRoom";
            this.removeRoom.Size = new System.Drawing.Size(100, 18);
            this.removeRoom.TabIndex = 2;
            this.removeRoom.Text = "Remove classroom";
            // 
            // roomInstructions
            // 
            this.roomInstructions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.roomInstructions.Location = new System.Drawing.Point(9, 39);
            this.roomInstructions.Name = "roomInstructions";
            this.roomInstructions.Size = new System.Drawing.Size(444, 18);
            this.roomInstructions.TabIndex = 1;
            this.roomInstructions.Text = "Number bench rows from the front of the room. Seat numbers start at 1 on each ben" +
    "ch.";
            // 
            // roomGrid
            // 
            this.roomGrid.AccessibleName = "Classrooms";
            this.roomGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.roomGrid.Location = new System.Drawing.Point(9, 61);
            // 
            // 
            // 
            this.roomGrid.MasterTemplate.AllowAddNewRow = false;
            this.roomGrid.MasterTemplate.AllowDeleteRow = false;
            this.roomGrid.MasterTemplate.AutoGenerateColumns = false;
            this.roomGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn1.FieldName = "Name";
            gridViewTextBoxColumn1.HeaderText = "Classroom name";
            gridViewTextBoxColumn1.MaxLength = 100;
            gridViewTextBoxColumn1.Name = "Name";
            gridViewTextBoxColumn1.Width = 196;
            gridViewTextBoxColumn2.FieldName = "Location";
            gridViewTextBoxColumn2.HeaderText = "Location (optional)";
            gridViewTextBoxColumn2.MaxLength = 100;
            gridViewTextBoxColumn2.Name = "Location";
            gridViewTextBoxColumn2.Width = 196;
            gridViewDecimalColumn1.DataType = typeof(int);
            gridViewDecimalColumn1.DecimalPlaces = 0;
            gridViewDecimalColumn1.FieldName = "Capacity";
            gridViewDecimalColumn1.HeaderText = "Exam capacity";
            gridViewDecimalColumn1.Maximum = new decimal(new int[] {
            500,
            0,
            0,
            0});
            gridViewDecimalColumn1.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            gridViewDecimalColumn1.Name = "Capacity";
            gridViewDecimalColumn1.Width = 196;
            gridViewCheckBoxColumn1.FieldName = "Unavailable";
            gridViewCheckBoxColumn1.HeaderText = "Classroom unavailable";
            gridViewCheckBoxColumn1.Name = "Unavailable";
            gridViewCheckBoxColumn1.Width = 196;
            gridViewTextBoxColumn3.FieldName = "BenchCount";
            gridViewTextBoxColumn3.HeaderText = "Benches";
            gridViewTextBoxColumn3.Name = "BenchCount";
            gridViewTextBoxColumn3.ReadOnly = true;
            gridViewTextBoxColumn3.Width = 194;
            this.roomGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn1,
            gridViewTextBoxColumn2,
            gridViewDecimalColumn1,
            gridViewCheckBoxColumn1,
            gridViewTextBoxColumn3});
            this.roomGrid.MasterTemplate.EnableGrouping = false;
            this.roomGrid.MasterTemplate.EnableSorting = false;
            this.roomGrid.MasterTemplate.ViewDefinition = tableViewDefinition1;
            this.roomGrid.MinimumSize = new System.Drawing.Size(0, 66);
            this.roomGrid.Name = "roomGrid";
            // 
            // 
            // 
            this.roomGrid.RootElement.MinSize = new System.Drawing.Size(0, 66);
            this.roomGrid.ShowGroupPanel = false;
            this.roomGrid.Size = new System.Drawing.Size(995, 177);
            this.roomGrid.TabIndex = 2;
            // 
            // benchActions
            // 
            this.benchActions.Controls.Add(this.benchesHeading);
            this.benchActions.Controls.Add(this.addBench);
            this.benchActions.Controls.Add(this.removeBench);
            this.benchActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.benchActions.Location = new System.Drawing.Point(6, 241);
            this.benchActions.Margin = new System.Windows.Forms.Padding(0);
            this.benchActions.Name = "benchActions";
            this.benchActions.Size = new System.Drawing.Size(1001, 30);
            this.benchActions.TabIndex = 3;
            // 
            // benchesHeading
            // 
            this.benchesHeading.Location = new System.Drawing.Point(3, 3);
            this.benchesHeading.Name = "benchesHeading";
            this.benchesHeading.Size = new System.Drawing.Size(100, 18);
            this.benchesHeading.TabIndex = 0;
            this.benchesHeading.Text = "Benches";
            // 
            // addBench
            // 
            this.addBench.AutoSize = true;
            this.addBench.Enabled = false;
            this.addBench.Location = new System.Drawing.Point(109, 3);
            this.addBench.Name = "addBench";
            this.addBench.Size = new System.Drawing.Size(61, 18);
            this.addBench.TabIndex = 1;
            this.addBench.Text = "Add bench";
            // 
            // removeBench
            // 
            this.removeBench.AutoSize = true;
            this.removeBench.Enabled = false;
            this.removeBench.Location = new System.Drawing.Point(176, 3);
            this.removeBench.Name = "removeBench";
            this.removeBench.Size = new System.Drawing.Size(80, 18);
            this.removeBench.TabIndex = 2;
            this.removeBench.Text = "Remove bench";
            // 
            // benchGrid
            // 
            this.benchGrid.AccessibleName = "Benches in selected classroom";
            this.benchGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.benchGrid.Location = new System.Drawing.Point(9, 274);
            // 
            // 
            // 
            this.benchGrid.MasterTemplate.AllowAddNewRow = false;
            this.benchGrid.MasterTemplate.AllowDeleteRow = false;
            this.benchGrid.MasterTemplate.AutoGenerateColumns = false;
            this.benchGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewDecimalColumn2.DataType = typeof(int);
            gridViewDecimalColumn2.DecimalPlaces = 0;
            gridViewDecimalColumn2.FieldName = "Row";
            gridViewDecimalColumn2.HeaderText = "Row";
            gridViewDecimalColumn2.Maximum = new decimal(new int[] {
            200,
            0,
            0,
            0});
            gridViewDecimalColumn2.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            gridViewDecimalColumn2.Name = "Row";
            gridViewDecimalColumn2.Width = 163;
            gridViewDecimalColumn3.DataType = typeof(int);
            gridViewDecimalColumn3.DecimalPlaces = 0;
            gridViewDecimalColumn3.FieldName = "Position";
            gridViewDecimalColumn3.HeaderText = "Position";
            gridViewDecimalColumn3.Maximum = new decimal(new int[] {
            200,
            0,
            0,
            0});
            gridViewDecimalColumn3.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            gridViewDecimalColumn3.Name = "Position";
            gridViewDecimalColumn3.Width = 163;
            gridViewDecimalColumn4.DataType = typeof(int);
            gridViewDecimalColumn4.DecimalPlaces = 0;
            gridViewDecimalColumn4.FieldName = "Count";
            gridViewDecimalColumn4.HeaderText = "Seats";
            gridViewDecimalColumn4.Maximum = new decimal(new int[] {
            10,
            0,
            0,
            0});
            gridViewDecimalColumn4.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            gridViewDecimalColumn4.Name = "Count";
            gridViewDecimalColumn4.Width = 163;
            gridViewTextBoxColumn4.FieldName = "Blocked";
            gridViewTextBoxColumn4.HeaderText = "Blocked seats";
            gridViewTextBoxColumn4.Name = "Blocked";
            gridViewTextBoxColumn4.Width = 163;
            gridViewTextBoxColumn5.FieldName = "Accessible";
            gridViewTextBoxColumn5.HeaderText = "Accessible seats";
            gridViewTextBoxColumn5.Name = "Accessible";
            gridViewTextBoxColumn5.Width = 163;
            gridViewTextBoxColumn6.FieldName = "Reserved";
            gridViewTextBoxColumn6.HeaderText = "Reserved seats";
            gridViewTextBoxColumn6.Name = "Reserved";
            gridViewTextBoxColumn6.Width = 164;
            this.benchGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewDecimalColumn2,
            gridViewDecimalColumn3,
            gridViewDecimalColumn4,
            gridViewTextBoxColumn4,
            gridViewTextBoxColumn5,
            gridViewTextBoxColumn6});
            this.benchGrid.MasterTemplate.EnableGrouping = false;
            this.benchGrid.MasterTemplate.EnableSorting = false;
            this.benchGrid.MasterTemplate.ViewDefinition = tableViewDefinition2;
            this.benchGrid.MinimumSize = new System.Drawing.Size(0, 82);
            this.benchGrid.Name = "benchGrid";
            // 
            // 
            // 
            this.benchGrid.RootElement.MinSize = new System.Drawing.Size(0, 82);
            this.benchGrid.ShowGroupPanel = false;
            this.benchGrid.Size = new System.Drawing.Size(995, 228);
            this.benchGrid.TabIndex = 4;
            // 
            // bulkLayout
            // 
            this.bulkLayout.ColumnCount = 5;
            this.bulkLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.bulkLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.bulkLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.bulkLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.bulkLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle());
            this.bulkLayout.Controls.Add(this.bulkHeading, 0, 1);
            this.bulkLayout.Controls.Add(this.bulkRowsLabel, 1, 0);
            this.bulkLayout.Controls.Add(this.bulkRows, 1, 1);
            this.bulkLayout.Controls.Add(this.bulkColumnsLabel, 2, 0);
            this.bulkLayout.Controls.Add(this.bulkColumns, 2, 1);
            this.bulkLayout.Controls.Add(this.bulkSeatsLabel, 3, 0);
            this.bulkLayout.Controls.Add(this.bulkSeats, 3, 1);
            this.bulkLayout.Controls.Add(this.bulkAddBenches, 4, 1);
            this.bulkLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkLayout.Location = new System.Drawing.Point(6, 505);
            this.bulkLayout.Margin = new System.Windows.Forms.Padding(0);
            this.bulkLayout.Name = "bulkLayout";
            this.bulkLayout.RowCount = 2;
            this.bulkLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 20F));
            this.bulkLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.bulkLayout.Size = new System.Drawing.Size(1001, 51);
            this.bulkLayout.TabIndex = 5;
            // 
            // bulkHeading
            // 
            this.bulkHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkHeading.Location = new System.Drawing.Point(3, 23);
            this.bulkHeading.Name = "bulkHeading";
            this.bulkHeading.Size = new System.Drawing.Size(108, 18);
            this.bulkHeading.TabIndex = 0;
            this.bulkHeading.Text = "Add benches in bulk";
            // 
            // bulkRowsLabel
            // 
            this.bulkRowsLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkRowsLabel.Location = new System.Drawing.Point(117, 3);
            this.bulkRowsLabel.Name = "bulkRowsLabel";
            this.bulkRowsLabel.Size = new System.Drawing.Size(33, 18);
            this.bulkRowsLabel.TabIndex = 1;
            this.bulkRowsLabel.Text = "Rows";
            // 
            // bulkRows
            // 
            this.bulkRows.AccessibleName = "Rows";
            this.bulkRows.Dock = System.Windows.Forms.DockStyle.Top;
            this.bulkRows.Location = new System.Drawing.Point(117, 23);
            this.bulkRows.Maximum = new decimal(new int[] {
            200,
            0,
            0,
            0});
            this.bulkRows.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            this.bulkRows.Name = "bulkRows";
            this.bulkRows.NullableValue = new decimal(new int[] {
            4,
            0,
            0,
            0});
            this.bulkRows.Size = new System.Drawing.Size(33, 20);
            this.bulkRows.TabIndex = 2;
            this.bulkRows.Value = new decimal(new int[] {
            4,
            0,
            0,
            0});
            // 
            // bulkColumnsLabel
            // 
            this.bulkColumnsLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkColumnsLabel.Location = new System.Drawing.Point(156, 3);
            this.bulkColumnsLabel.Name = "bulkColumnsLabel";
            this.bulkColumnsLabel.Size = new System.Drawing.Size(89, 18);
            this.bulkColumnsLabel.TabIndex = 3;
            this.bulkColumnsLabel.Text = "Benches per row";
            // 
            // bulkColumns
            // 
            this.bulkColumns.AccessibleName = "Benches per row";
            this.bulkColumns.Dock = System.Windows.Forms.DockStyle.Top;
            this.bulkColumns.Location = new System.Drawing.Point(156, 23);
            this.bulkColumns.Maximum = new decimal(new int[] {
            200,
            0,
            0,
            0});
            this.bulkColumns.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            this.bulkColumns.Name = "bulkColumns";
            this.bulkColumns.NullableValue = new decimal(new int[] {
            5,
            0,
            0,
            0});
            this.bulkColumns.Size = new System.Drawing.Size(89, 20);
            this.bulkColumns.TabIndex = 4;
            this.bulkColumns.Value = new decimal(new int[] {
            5,
            0,
            0,
            0});
            // 
            // bulkSeatsLabel
            // 
            this.bulkSeatsLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.bulkSeatsLabel.Location = new System.Drawing.Point(251, 3);
            this.bulkSeatsLabel.Name = "bulkSeatsLabel";
            this.bulkSeatsLabel.Size = new System.Drawing.Size(86, 18);
            this.bulkSeatsLabel.TabIndex = 5;
            this.bulkSeatsLabel.Text = "Seats per bench";
            // 
            // bulkSeats
            // 
            this.bulkSeats.AccessibleName = "Seats per bench";
            this.bulkSeats.Dock = System.Windows.Forms.DockStyle.Top;
            this.bulkSeats.Location = new System.Drawing.Point(251, 23);
            this.bulkSeats.Maximum = new decimal(new int[] {
            10,
            0,
            0,
            0});
            this.bulkSeats.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            this.bulkSeats.Name = "bulkSeats";
            this.bulkSeats.NullableValue = new decimal(new int[] {
            2,
            0,
            0,
            0});
            this.bulkSeats.Size = new System.Drawing.Size(86, 20);
            this.bulkSeats.TabIndex = 6;
            this.bulkSeats.Value = new decimal(new int[] {
            2,
            0,
            0,
            0});
            // 
            // bulkAddBenches
            // 
            this.bulkAddBenches.AutoSize = true;
            this.bulkAddBenches.Enabled = false;
            this.bulkAddBenches.Location = new System.Drawing.Point(343, 23);
            this.bulkAddBenches.Name = "bulkAddBenches";
            this.bulkAddBenches.Size = new System.Drawing.Size(87, 18);
            this.bulkAddBenches.TabIndex = 7;
            this.bulkAddBenches.Text = "Add bench rows";
            // 
            // saveRooms
            // 
            this.saveRooms.AutoSize = true;
            this.saveRooms.Location = new System.Drawing.Point(9, 559);
            this.saveRooms.Name = "saveRooms";
            this.saveRooms.Size = new System.Drawing.Size(88, 18);
            this.saveRooms.TabIndex = 6;
            this.saveRooms.Text = "Save classrooms";
            // 
            // constraintsPage
            // 
            this.constraintsPage.AutoScroll = true;
            this.constraintsPage.AutoScrollMinSize = new System.Drawing.Size(0, 348);
            this.constraintsPage.Controls.Add(this.constraintsLayout);
            this.constraintsPage.ItemSize = new System.Drawing.SizeF(72F, 28F);
            this.constraintsPage.Location = new System.Drawing.Point(0, 0);
            this.constraintsPage.Name = "constraintsPage";
            this.constraintsPage.Size = new System.Drawing.Size(200, 100);
            this.constraintsPage.Text = "Constraints";
            // 
            // constraintsLayout
            // 
            this.constraintsLayout.ColumnCount = 1;
            this.constraintsLayout.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.constraintsLayout.Controls.Add(this.constraintsHeading, 0, 0);
            this.constraintsLayout.Controls.Add(this.constraintsFields, 0, 1);
            this.constraintsLayout.Controls.Add(this.separationHeading, 0, 2);
            this.constraintsLayout.Controls.Add(this.separationGrid, 0, 3);
            this.constraintsLayout.Controls.Add(this.constraintOptions, 0, 4);
            this.constraintsLayout.Controls.Add(this.saveConstraints, 0, 5);
            this.constraintsLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.constraintsLayout.Location = new System.Drawing.Point(0, 0);
            this.constraintsLayout.MinimumSize = new System.Drawing.Size(0, 348);
            this.constraintsLayout.Name = "constraintsLayout";
            this.constraintsLayout.Padding = new System.Windows.Forms.Padding(6);
            this.constraintsLayout.RowCount = 6;
            this.constraintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 23F));
            this.constraintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 96F));
            this.constraintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 22F));
            this.constraintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 100F));
            this.constraintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 51F));
            this.constraintsLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 30F));
            this.constraintsLayout.Size = new System.Drawing.Size(183, 348);
            this.constraintsLayout.TabIndex = 0;
            // 
            // constraintsHeading
            // 
            this.constraintsHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.constraintsHeading.Location = new System.Drawing.Point(9, 9);
            this.constraintsHeading.Name = "constraintsHeading";
            this.constraintsHeading.Size = new System.Drawing.Size(165, 17);
            this.constraintsHeading.TabIndex = 0;
            this.constraintsHeading.Text = "Seating constraints";
            // 
            // constraintsFields
            // 
            this.constraintsFields.ColumnCount = 3;
            this.constraintsFields.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33.33F));
            this.constraintsFields.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33.33F));
            this.constraintsFields.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 33.34F));
            this.constraintsFields.Controls.Add(this.benchLimitLabel, 0, 0);
            this.constraintsFields.Controls.Add(this.benchLimit, 0, 1);
            this.constraintsFields.Controls.Add(this.seatGapLabel, 1, 0);
            this.constraintsFields.Controls.Add(this.seatGap, 1, 1);
            this.constraintsFields.Controls.Add(this.emptyBenchesLabel, 2, 0);
            this.constraintsFields.Controls.Add(this.emptyBenches, 2, 1);
            this.constraintsFields.Controls.Add(this.spareSeatsLabel, 0, 2);
            this.constraintsFields.Controls.Add(this.spareSeats, 0, 3);
            this.constraintsFields.Controls.Add(this.spareModeLabel, 1, 2);
            this.constraintsFields.Controls.Add(this.spareMode, 1, 3);
            this.constraintsFields.Controls.Add(this.roomUseLabel, 2, 2);
            this.constraintsFields.Controls.Add(this.roomUse, 2, 3);
            this.constraintsFields.Dock = System.Windows.Forms.DockStyle.Fill;
            this.constraintsFields.Location = new System.Drawing.Point(6, 29);
            this.constraintsFields.Margin = new System.Windows.Forms.Padding(0);
            this.constraintsFields.Name = "constraintsFields";
            this.constraintsFields.RowCount = 4;
            this.constraintsFields.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 20F));
            this.constraintsFields.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.constraintsFields.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 20F));
            this.constraintsFields.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 27F));
            this.constraintsFields.Size = new System.Drawing.Size(171, 96);
            this.constraintsFields.TabIndex = 1;
            // 
            // benchLimitLabel
            // 
            this.benchLimitLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.benchLimitLabel.Location = new System.Drawing.Point(3, 3);
            this.benchLimitLabel.Name = "benchLimitLabel";
            this.benchLimitLabel.Size = new System.Drawing.Size(50, 14);
            this.benchLimitLabel.TabIndex = 0;
            this.benchLimitLabel.Text = "Maximum students per bench";
            // 
            // benchLimit
            // 
            this.benchLimit.AccessibleName = "Maximum students per bench";
            this.benchLimit.Dock = System.Windows.Forms.DockStyle.Top;
            this.benchLimit.Location = new System.Drawing.Point(3, 23);
            this.benchLimit.Maximum = new decimal(new int[] {
            10,
            0,
            0,
            0});
            this.benchLimit.Minimum = new decimal(new int[] {
            1,
            0,
            0,
            0});
            this.benchLimit.Name = "benchLimit";
            this.benchLimit.NullableValue = new decimal(new int[] {
            2,
            0,
            0,
            0});
            this.benchLimit.Size = new System.Drawing.Size(50, 0);
            this.benchLimit.TabIndex = 1;
            this.benchLimit.Value = new decimal(new int[] {
            2,
            0,
            0,
            0});
            // 
            // seatGapLabel
            // 
            this.seatGapLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatGapLabel.Location = new System.Drawing.Point(59, 3);
            this.seatGapLabel.Name = "seatGapLabel";
            this.seatGapLabel.Size = new System.Drawing.Size(50, 14);
            this.seatGapLabel.TabIndex = 2;
            this.seatGapLabel.Text = "Empty seats between students on a bench";
            // 
            // seatGap
            // 
            this.seatGap.AccessibleName = "Empty seats between students on a bench";
            this.seatGap.Dock = System.Windows.Forms.DockStyle.Top;
            this.seatGap.Location = new System.Drawing.Point(59, 23);
            this.seatGap.Maximum = new decimal(new int[] {
            9,
            0,
            0,
            0});
            this.seatGap.Name = "seatGap";
            this.seatGap.Size = new System.Drawing.Size(50, 0);
            this.seatGap.TabIndex = 3;
            // 
            // emptyBenchesLabel
            // 
            this.emptyBenchesLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.emptyBenchesLabel.Location = new System.Drawing.Point(115, 3);
            this.emptyBenchesLabel.Name = "emptyBenchesLabel";
            this.emptyBenchesLabel.Size = new System.Drawing.Size(53, 14);
            this.emptyBenchesLabel.TabIndex = 4;
            this.emptyBenchesLabel.Text = "Empty benches between occupied benches in a row";
            // 
            // emptyBenches
            // 
            this.emptyBenches.AccessibleName = "Empty benches between occupied benches in a row";
            this.emptyBenches.Dock = System.Windows.Forms.DockStyle.Top;
            this.emptyBenches.Location = new System.Drawing.Point(115, 23);
            this.emptyBenches.Maximum = new decimal(new int[] {
            9,
            0,
            0,
            0});
            this.emptyBenches.Name = "emptyBenches";
            this.emptyBenches.Size = new System.Drawing.Size(53, 0);
            this.emptyBenches.TabIndex = 5;
            // 
            // spareSeatsLabel
            // 
            this.spareSeatsLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.spareSeatsLabel.Location = new System.Drawing.Point(3, 50);
            this.spareSeatsLabel.Name = "spareSeatsLabel";
            this.spareSeatsLabel.Size = new System.Drawing.Size(50, 14);
            this.spareSeatsLabel.TabIndex = 6;
            this.spareSeatsLabel.Text = "Spare seats";
            // 
            // spareSeats
            // 
            this.spareSeats.AccessibleName = "Spare seats";
            this.spareSeats.Dock = System.Windows.Forms.DockStyle.Top;
            this.spareSeats.Location = new System.Drawing.Point(3, 70);
            this.spareSeats.Maximum = new decimal(new int[] {
            500,
            0,
            0,
            0});
            this.spareSeats.Name = "spareSeats";
            this.spareSeats.Size = new System.Drawing.Size(50, 0);
            this.spareSeats.TabIndex = 7;
            // 
            // spareModeLabel
            // 
            this.spareModeLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.spareModeLabel.Location = new System.Drawing.Point(59, 50);
            this.spareModeLabel.Name = "spareModeLabel";
            this.spareModeLabel.Size = new System.Drawing.Size(50, 14);
            this.spareModeLabel.TabIndex = 8;
            this.spareModeLabel.Text = "Spare seat policy";
            // 
            // spareMode
            // 
            this.spareMode.AccessibleName = "Spare seat policy";
            this.spareMode.Dock = System.Windows.Forms.DockStyle.Top;
            this.spareMode.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.spareMode.Location = new System.Drawing.Point(59, 70);
            this.spareMode.Name = "spareMode";
            this.spareMode.Size = new System.Drawing.Size(50, 0);
            this.spareMode.TabIndex = 9;
            // 
            // roomUseLabel
            // 
            this.roomUseLabel.Dock = System.Windows.Forms.DockStyle.Fill;
            this.roomUseLabel.Location = new System.Drawing.Point(115, 50);
            this.roomUseLabel.Name = "roomUseLabel";
            this.roomUseLabel.Size = new System.Drawing.Size(53, 14);
            this.roomUseLabel.TabIndex = 10;
            this.roomUseLabel.Text = "Classroom use";
            // 
            // roomUse
            // 
            this.roomUse.AccessibleName = "Classroom use";
            this.roomUse.Dock = System.Windows.Forms.DockStyle.Top;
            this.roomUse.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.roomUse.Location = new System.Drawing.Point(115, 70);
            this.roomUse.Name = "roomUse";
            this.roomUse.Size = new System.Drawing.Size(53, 0);
            this.roomUse.TabIndex = 11;
            // 
            // separationHeading
            // 
            this.separationHeading.Dock = System.Windows.Forms.DockStyle.Fill;
            this.separationHeading.Location = new System.Drawing.Point(9, 128);
            this.separationHeading.Name = "separationHeading";
            this.separationHeading.Size = new System.Drawing.Size(165, 16);
            this.separationHeading.TabIndex = 2;
            this.separationHeading.Text = "Separation policy";
            // 
            // separationGrid
            // 
            this.separationGrid.AccessibleName = "Separation rules";
            this.separationGrid.Dock = System.Windows.Forms.DockStyle.Fill;
            this.separationGrid.Location = new System.Drawing.Point(9, 150);
            // 
            // 
            // 
            this.separationGrid.MasterTemplate.AllowAddNewRow = false;
            this.separationGrid.MasterTemplate.AllowDeleteRow = false;
            this.separationGrid.MasterTemplate.AutoGenerateColumns = false;
            this.separationGrid.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn7.FieldName = "Label";
            gridViewTextBoxColumn7.HeaderText = "Rule";
            gridViewTextBoxColumn7.Name = "Label";
            gridViewTextBoxColumn7.ReadOnly = true;
            gridViewComboBoxColumn1.FieldName = "Mode";
            gridViewComboBoxColumn1.HeaderText = "Policy";
            gridViewComboBoxColumn1.Name = "Mode";
            gridViewCheckBoxColumn2.FieldName = "Bench";
            gridViewCheckBoxColumn2.HeaderText = "Same bench";
            gridViewCheckBoxColumn2.Name = "Bench";
            gridViewCheckBoxColumn3.FieldName = "Side";
            gridViewCheckBoxColumn3.HeaderText = "Side by side";
            gridViewCheckBoxColumn3.Name = "Side";
            gridViewCheckBoxColumn4.FieldName = "Front";
            gridViewCheckBoxColumn4.HeaderText = "Front to back";
            gridViewCheckBoxColumn4.Name = "Front";
            gridViewCheckBoxColumn5.FieldName = "Diagonal";
            gridViewCheckBoxColumn5.HeaderText = "Diagonal";
            gridViewCheckBoxColumn5.Name = "Diagonal";
            this.separationGrid.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn7,
            gridViewComboBoxColumn1,
            gridViewCheckBoxColumn2,
            gridViewCheckBoxColumn3,
            gridViewCheckBoxColumn4,
            gridViewCheckBoxColumn5});
            this.separationGrid.MasterTemplate.EnableGrouping = false;
            this.separationGrid.MasterTemplate.EnableSorting = false;
            this.separationGrid.MasterTemplate.ViewDefinition = tableViewDefinition3;
            this.separationGrid.MinimumSize = new System.Drawing.Size(0, 108);
            this.separationGrid.Name = "separationGrid";
            // 
            // 
            // 
            this.separationGrid.RootElement.MinSize = new System.Drawing.Size(0, 108);
            this.separationGrid.ShowGroupPanel = false;
            this.separationGrid.Size = new System.Drawing.Size(165, 108);
            this.separationGrid.TabIndex = 3;
            // 
            // constraintOptions
            // 
            this.constraintOptions.ColumnCount = 2;
            this.constraintOptions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.constraintOptions.ColumnStyles.Add(new System.Windows.Forms.ColumnStyle(System.Windows.Forms.SizeType.Percent, 50F));
            this.constraintOptions.Controls.Add(this.keepClass, 0, 0);
            this.constraintOptions.Controls.Add(this.spreadPapers, 1, 0);
            this.constraintOptions.Controls.Add(this.preferNearby, 0, 1);
            this.constraintOptions.Controls.Add(this.preserveAssignments, 1, 1);
            this.constraintOptions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.constraintOptions.Location = new System.Drawing.Point(6, 261);
            this.constraintOptions.Margin = new System.Windows.Forms.Padding(0);
            this.constraintOptions.Name = "constraintOptions";
            this.constraintOptions.RowCount = 2;
            this.constraintOptions.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.constraintOptions.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 24F));
            this.constraintOptions.Size = new System.Drawing.Size(171, 51);
            this.constraintOptions.TabIndex = 4;
            // 
            // keepClass
            // 
            this.keepClass.Dock = System.Windows.Forms.DockStyle.Fill;
            this.keepClass.Location = new System.Drawing.Point(3, 3);
            this.keepClass.Name = "keepClass";
            this.keepClass.Size = new System.Drawing.Size(79, 18);
            this.keepClass.TabIndex = 0;
            this.keepClass.Text = "Keep sections together where practical";
            // 
            // spreadPapers
            // 
            this.spreadPapers.Dock = System.Windows.Forms.DockStyle.Fill;
            this.spreadPapers.Location = new System.Drawing.Point(88, 3);
            this.spreadPapers.Name = "spreadPapers";
            this.spreadPapers.Size = new System.Drawing.Size(80, 18);
            this.spreadPapers.TabIndex = 1;
            this.spreadPapers.Text = "Spread each paper across rows and classrooms";
            // 
            // preferNearby
            // 
            this.preferNearby.Dock = System.Windows.Forms.DockStyle.Fill;
            this.preferNearby.Location = new System.Drawing.Point(3, 27);
            this.preferNearby.Name = "preferNearby";
            this.preferNearby.Size = new System.Drawing.Size(79, 21);
            this.preferNearby.TabIndex = 2;
            this.preferNearby.Text = "Prefer classrooms in the same location";
            // 
            // preserveAssignments
            // 
            this.preserveAssignments.Dock = System.Windows.Forms.DockStyle.Fill;
            this.preserveAssignments.Location = new System.Drawing.Point(88, 27);
            this.preserveAssignments.Name = "preserveAssignments";
            this.preserveAssignments.Size = new System.Drawing.Size(80, 21);
            this.preserveAssignments.TabIndex = 3;
            this.preserveAssignments.Text = "Prefer existing assignments on regeneration";
            // 
            // saveConstraints
            // 
            this.saveConstraints.AutoSize = true;
            this.saveConstraints.Location = new System.Drawing.Point(9, 315);
            this.saveConstraints.Name = "saveConstraints";
            this.saveConstraints.Size = new System.Drawing.Size(110, 24);
            this.saveConstraints.TabIndex = 5;
            this.saveConstraints.Text = "Save constraints";
            // 
            // generatePage
            // 
            this.generatePage.Controls.Add(this.sessionLayout);
            this.generatePage.ItemSize = new System.Drawing.SizeF(101F, 28F);
            this.generatePage.Location = new System.Drawing.Point(0, 0);
            this.generatePage.Name = "generatePage";
            this.generatePage.Size = new System.Drawing.Size(200, 100);
            this.generatePage.Text = "Generate seating";
            // 
            // sessionLayout
            // 
            this.sessionLayout.ColumnCount = 1;
            this.sessionLayout.Controls.Add(this.sessionFields, 0, 0);
            this.sessionLayout.Controls.Add(this.sessionRoomBox, 0, 1);
            this.sessionLayout.Controls.Add(this.sessionGroupActions, 0, 2);
            this.sessionLayout.Controls.Add(this.examSessionGroups, 0, 3);
            this.sessionLayout.Controls.Add(this.sessionCommands, 0, 4);
            this.sessionLayout.Controls.Add(this.examSessionPlanSummary, 0, 5);
            this.sessionLayout.Controls.Add(this.examSessionPlan, 0, 6);
            this.sessionLayout.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sessionLayout.Location = new System.Drawing.Point(0, 0);
            this.sessionLayout.Name = "sessionLayout";
            this.sessionLayout.Padding = new System.Windows.Forms.Padding(12);
            this.sessionLayout.RowCount = 7;
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 56F));
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 56F));
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 28F));
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 42F));
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 55F));
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Absolute, 26F));
            this.sessionLayout.RowStyles.Add(new System.Windows.Forms.RowStyle(System.Windows.Forms.SizeType.Percent, 58F));
            this.sessionLayout.Size = new System.Drawing.Size(200, 100);
            this.sessionLayout.TabIndex = 0;
            // 
            // sessionFields
            // 
            this.sessionFields.Controls.Add(this.savedExamSessionPanel);
            this.sessionFields.Controls.Add(this.examSessionNamePanel);
            this.sessionFields.Controls.Add(this.examSessionStartPanel);
            this.sessionFields.Controls.Add(this.examSessionEndPanel);
            this.sessionFields.Controls.Add(this.newExamSessionButton);
            this.sessionFields.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sessionFields.Location = new System.Drawing.Point(15, 15);
            this.sessionFields.Name = "sessionFields";
            this.sessionFields.Size = new System.Drawing.Size(1160, 50);
            this.sessionFields.TabIndex = 0;
            // 
            // savedExamSessionPanel
            // 
            this.savedExamSessionPanel.AutoSize = true;
            this.savedExamSessionPanel.Controls.Add(this.savedExamSessionLabel);
            this.savedExamSessionPanel.Controls.Add(this.savedExamSession);
            this.savedExamSessionPanel.FlowDirection = System.Windows.Forms.FlowDirection.TopDown;
            this.savedExamSessionPanel.Location = new System.Drawing.Point(3, 3);
            this.savedExamSessionPanel.Name = "savedExamSessionPanel";
            this.savedExamSessionPanel.Size = new System.Drawing.Size(236, 50);
            this.savedExamSessionPanel.TabIndex = 0;
            this.savedExamSessionPanel.WrapContents = false;
            // 
            // savedExamSessionLabel
            // 
            this.savedExamSessionLabel.Location = new System.Drawing.Point(3, 3);
            this.savedExamSessionLabel.Name = "savedExamSessionLabel";
            this.savedExamSessionLabel.Size = new System.Drawing.Size(100, 18);
            this.savedExamSessionLabel.TabIndex = 0;
            this.savedExamSessionLabel.Text = "Saved session";
            // 
            // savedExamSession
            // 
            this.savedExamSession.AccessibleName = "Saved session";
            this.savedExamSession.DropDownStyle = Telerik.WinControls.RadDropDownStyle.DropDownList;
            this.savedExamSession.Location = new System.Drawing.Point(3, 27);
            this.savedExamSession.Name = "savedExamSession";
            this.savedExamSession.Size = new System.Drawing.Size(230, 20);
            this.savedExamSession.TabIndex = 1;
            // 
            // examSessionNamePanel
            // 
            this.examSessionNamePanel.AutoSize = true;
            this.examSessionNamePanel.Controls.Add(this.examSessionNameLabel);
            this.examSessionNamePanel.Controls.Add(this.examSessionName);
            this.examSessionNamePanel.FlowDirection = System.Windows.Forms.FlowDirection.TopDown;
            this.examSessionNamePanel.Location = new System.Drawing.Point(245, 3);
            this.examSessionNamePanel.Name = "examSessionNamePanel";
            this.examSessionNamePanel.Size = new System.Drawing.Size(236, 50);
            this.examSessionNamePanel.TabIndex = 1;
            this.examSessionNamePanel.WrapContents = false;
            // 
            // examSessionNameLabel
            // 
            this.examSessionNameLabel.Location = new System.Drawing.Point(3, 3);
            this.examSessionNameLabel.Name = "examSessionNameLabel";
            this.examSessionNameLabel.Size = new System.Drawing.Size(100, 18);
            this.examSessionNameLabel.TabIndex = 0;
            this.examSessionNameLabel.Text = "Session name";
            // 
            // examSessionName
            // 
            this.examSessionName.AccessibleName = "Session name";
            this.examSessionName.Location = new System.Drawing.Point(3, 27);
            this.examSessionName.MaxLength = 120;
            this.examSessionName.Name = "examSessionName";
            this.examSessionName.Size = new System.Drawing.Size(230, 20);
            this.examSessionName.TabIndex = 1;
            // 
            // examSessionStartPanel
            // 
            this.examSessionStartPanel.AutoSize = true;
            this.examSessionStartPanel.Controls.Add(this.examSessionStartLabel);
            this.examSessionStartPanel.Controls.Add(this.examSessionStart);
            this.examSessionStartPanel.FlowDirection = System.Windows.Forms.FlowDirection.TopDown;
            this.examSessionStartPanel.Location = new System.Drawing.Point(487, 3);
            this.examSessionStartPanel.Name = "examSessionStartPanel";
            this.examSessionStartPanel.Size = new System.Drawing.Size(171, 50);
            this.examSessionStartPanel.TabIndex = 2;
            this.examSessionStartPanel.WrapContents = false;
            // 
            // examSessionStartLabel
            // 
            this.examSessionStartLabel.Location = new System.Drawing.Point(3, 3);
            this.examSessionStartLabel.Name = "examSessionStartLabel";
            this.examSessionStartLabel.Size = new System.Drawing.Size(100, 18);
            this.examSessionStartLabel.TabIndex = 0;
            this.examSessionStartLabel.Text = "Starts";
            // 
            // examSessionStart
            // 
            this.examSessionStart.AccessibleName = "Starts";
            this.examSessionStart.CustomFormat = "dd MMM yyyy HH:mm";
            this.examSessionStart.Format = System.Windows.Forms.DateTimePickerFormat.Custom;
            this.examSessionStart.Location = new System.Drawing.Point(3, 27);
            this.examSessionStart.Name = "examSessionStart";
            this.examSessionStart.Size = new System.Drawing.Size(165, 20);
            this.examSessionStart.TabIndex = 1;
            this.examSessionStart.TabStop = false;
            this.examSessionStart.Text = "22 Nov 2026 02:04";
            this.examSessionStart.Value = new System.DateTime(2026, 11, 22, 2, 4, 44, 692);
            // 
            // examSessionEndPanel
            // 
            this.examSessionEndPanel.AutoSize = true;
            this.examSessionEndPanel.Controls.Add(this.examSessionEndLabel);
            this.examSessionEndPanel.Controls.Add(this.examSessionEnd);
            this.examSessionEndPanel.FlowDirection = System.Windows.Forms.FlowDirection.TopDown;
            this.examSessionEndPanel.Location = new System.Drawing.Point(664, 3);
            this.examSessionEndPanel.Name = "examSessionEndPanel";
            this.examSessionEndPanel.Size = new System.Drawing.Size(171, 50);
            this.examSessionEndPanel.TabIndex = 3;
            this.examSessionEndPanel.WrapContents = false;
            // 
            // examSessionEndLabel
            // 
            this.examSessionEndLabel.Location = new System.Drawing.Point(3, 3);
            this.examSessionEndLabel.Name = "examSessionEndLabel";
            this.examSessionEndLabel.Size = new System.Drawing.Size(100, 18);
            this.examSessionEndLabel.TabIndex = 0;
            this.examSessionEndLabel.Text = "Ends, including extra time";
            // 
            // examSessionEnd
            // 
            this.examSessionEnd.AccessibleName = "Ends, including extra time";
            this.examSessionEnd.CustomFormat = "dd MMM yyyy HH:mm";
            this.examSessionEnd.Format = System.Windows.Forms.DateTimePickerFormat.Custom;
            this.examSessionEnd.Location = new System.Drawing.Point(3, 27);
            this.examSessionEnd.Name = "examSessionEnd";
            this.examSessionEnd.Size = new System.Drawing.Size(165, 20);
            this.examSessionEnd.TabIndex = 1;
            this.examSessionEnd.TabStop = false;
            this.examSessionEnd.Text = "22 Nov 2026 02:04";
            this.examSessionEnd.Value = new System.DateTime(2026, 11, 22, 2, 4, 44, 735);
            // 
            // newExamSessionButton
            // 
            this.newExamSessionButton.AutoSize = true;
            this.newExamSessionButton.Location = new System.Drawing.Point(841, 3);
            this.newExamSessionButton.Name = "newExamSessionButton";
            this.newExamSessionButton.Size = new System.Drawing.Size(110, 24);
            this.newExamSessionButton.TabIndex = 4;
            this.newExamSessionButton.Text = "New session";
            // 
            // sessionRoomBox
            // 
            this.sessionRoomBox.Controls.Add(this.examSessionRooms);
            this.sessionRoomBox.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sessionRoomBox.Location = new System.Drawing.Point(15, 71);
            this.sessionRoomBox.Name = "sessionRoomBox";
            this.sessionRoomBox.Size = new System.Drawing.Size(1160, 50);
            this.sessionRoomBox.TabIndex = 1;
            this.sessionRoomBox.TabStop = false;
            this.sessionRoomBox.Text = "Available classrooms for this session";
            // 
            // examSessionRooms
            // 
            this.examSessionRooms.AccessibleName = "Available classrooms for this session";
            this.examSessionRooms.CheckOnClick = true;
            this.examSessionRooms.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examSessionRooms.Location = new System.Drawing.Point(3, 18);
            this.examSessionRooms.Name = "examSessionRooms";
            this.examSessionRooms.Size = new System.Drawing.Size(1154, 29);
            this.examSessionRooms.TabIndex = 0;
            // 
            // sessionGroupActions
            // 
            this.sessionGroupActions.AutoSize = true;
            this.sessionGroupActions.Controls.Add(this.examGroupHeading);
            this.sessionGroupActions.Controls.Add(this.addExamGroupButton);
            this.sessionGroupActions.Controls.Add(this.removeExamGroupButton);
            this.sessionGroupActions.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sessionGroupActions.Location = new System.Drawing.Point(15, 127);
            this.sessionGroupActions.Name = "sessionGroupActions";
            this.sessionGroupActions.Size = new System.Drawing.Size(1160, 22);
            this.sessionGroupActions.TabIndex = 2;
            // 
            // examGroupHeading
            // 
            this.examGroupHeading.Location = new System.Drawing.Point(3, 3);
            this.examGroupHeading.Name = "examGroupHeading";
            this.examGroupHeading.Size = new System.Drawing.Size(100, 18);
            this.examGroupHeading.TabIndex = 0;
            this.examGroupHeading.Text = "Paper groups";
            // 
            // addExamGroupButton
            // 
            this.addExamGroupButton.AutoSize = true;
            this.addExamGroupButton.Location = new System.Drawing.Point(109, 3);
            this.addExamGroupButton.Name = "addExamGroupButton";
            this.addExamGroupButton.Size = new System.Drawing.Size(110, 24);
            this.addExamGroupButton.TabIndex = 1;
            this.addExamGroupButton.Text = "Add paper group";
            // 
            // removeExamGroupButton
            // 
            this.removeExamGroupButton.AutoSize = true;
            this.removeExamGroupButton.Location = new System.Drawing.Point(225, 3);
            this.removeExamGroupButton.Name = "removeExamGroupButton";
            this.removeExamGroupButton.Size = new System.Drawing.Size(110, 24);
            this.removeExamGroupButton.TabIndex = 2;
            this.removeExamGroupButton.Text = "Remove paper group";
            // 
            // examSessionGroups
            // 
            this.examSessionGroups.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examSessionGroups.Location = new System.Drawing.Point(15, 155);
            // 
            // 
            // 
            this.examSessionGroups.MasterTemplate.AllowAddNewRow = false;
            this.examSessionGroups.MasterTemplate.AutoGenerateColumns = false;
            this.examSessionGroups.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewComboBoxColumn2.FieldName = "Course";
            gridViewComboBoxColumn2.HeaderText = "Class";
            gridViewComboBoxColumn2.Name = "Course";
            gridViewComboBoxColumn3.FieldName = "Section";
            gridViewComboBoxColumn3.HeaderText = "Section";
            gridViewComboBoxColumn3.Name = "Section";
            gridViewTextBoxColumn8.FieldName = "Paper";
            gridViewTextBoxColumn8.HeaderText = "Paper name";
            gridViewTextBoxColumn8.Name = "Paper";
            gridViewTextBoxColumn9.FieldName = "Subject";
            gridViewTextBoxColumn9.HeaderText = "Subject (optional)";
            gridViewTextBoxColumn9.Name = "Subject";
            gridViewComboBoxColumn4.DisplayMember = "Caption";
            gridViewComboBoxColumn4.FieldName = "Room";
            gridViewComboBoxColumn4.HeaderText = "Designated classroom";
            gridViewComboBoxColumn4.Name = "Room";
            gridViewComboBoxColumn4.ValueMember = "Id";
            gridViewTextBoxColumn10.FieldName = "ExcludedText";
            gridViewTextBoxColumn10.HeaderText = "Excluded student IDs";
            gridViewTextBoxColumn10.Name = "ExcludedText";
            this.examSessionGroups.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewComboBoxColumn2,
            gridViewComboBoxColumn3,
            gridViewTextBoxColumn8,
            gridViewTextBoxColumn9,
            gridViewComboBoxColumn4,
            gridViewTextBoxColumn10});
            this.examSessionGroups.MasterTemplate.ViewDefinition = tableViewDefinition4;
            this.examSessionGroups.Name = "examSessionGroups";
            this.examSessionGroups.ShowGroupPanel = false;
            this.examSessionGroups.Size = new System.Drawing.Size(1160, 1);
            this.examSessionGroups.TabIndex = 3;
            // 
            // sessionCommands
            // 
            this.sessionCommands.AutoSize = true;
            this.sessionCommands.Controls.Add(this.checkExamSessionButton);
            this.sessionCommands.Controls.Add(this.saveExamSessionButton);
            this.sessionCommands.Controls.Add(this.generateExamSessionButton);
            this.sessionCommands.Controls.Add(this.publishExamSessionButton);
            this.sessionCommands.Controls.Add(this.viewPublishedExamSessionButton);
            this.sessionCommands.Controls.Add(this.examRosterButton);
            this.sessionCommands.Controls.Add(this.examAccommodationsButton);
            this.sessionCommands.Controls.Add(this.examViewDraftButton);
            this.sessionCommands.Controls.Add(this.examMoveStudentButton);
            this.sessionCommands.Controls.Add(this.examPrintPlanButton);
            this.sessionCommands.Dock = System.Windows.Forms.DockStyle.Fill;
            this.sessionCommands.Location = new System.Drawing.Point(15, 95);
            this.sessionCommands.Name = "sessionCommands";
            this.sessionCommands.Size = new System.Drawing.Size(1160, 49);
            this.sessionCommands.TabIndex = 4;
            // 
            // checkExamSessionButton
            // 
            this.checkExamSessionButton.AutoSize = true;
            this.checkExamSessionButton.Location = new System.Drawing.Point(3, 3);
            this.checkExamSessionButton.Name = "checkExamSessionButton";
            this.checkExamSessionButton.Size = new System.Drawing.Size(110, 24);
            this.checkExamSessionButton.TabIndex = 0;
            this.checkExamSessionButton.Text = "Check draft";
            // 
            // saveExamSessionButton
            // 
            this.saveExamSessionButton.AutoSize = true;
            this.saveExamSessionButton.Location = new System.Drawing.Point(119, 3);
            this.saveExamSessionButton.Name = "saveExamSessionButton";
            this.saveExamSessionButton.Size = new System.Drawing.Size(110, 24);
            this.saveExamSessionButton.TabIndex = 1;
            this.saveExamSessionButton.Text = "Save draft";
            // 
            // generateExamSessionButton
            // 
            this.generateExamSessionButton.AutoSize = true;
            this.generateExamSessionButton.Location = new System.Drawing.Point(235, 3);
            this.generateExamSessionButton.Name = "generateExamSessionButton";
            this.generateExamSessionButton.Size = new System.Drawing.Size(110, 24);
            this.generateExamSessionButton.TabIndex = 2;
            this.generateExamSessionButton.Text = "Generate seating";
            // 
            // publishExamSessionButton
            // 
            this.publishExamSessionButton.AutoSize = true;
            this.publishExamSessionButton.Location = new System.Drawing.Point(351, 3);
            this.publishExamSessionButton.Name = "publishExamSessionButton";
            this.publishExamSessionButton.Size = new System.Drawing.Size(110, 24);
            this.publishExamSessionButton.TabIndex = 3;
            this.publishExamSessionButton.Text = "Publish plan";
            // 
            // viewPublishedExamSessionButton
            // 
            this.viewPublishedExamSessionButton.AutoSize = true;
            this.viewPublishedExamSessionButton.Location = new System.Drawing.Point(467, 3);
            this.viewPublishedExamSessionButton.Name = "viewPublishedExamSessionButton";
            this.viewPublishedExamSessionButton.Size = new System.Drawing.Size(110, 24);
            this.viewPublishedExamSessionButton.TabIndex = 4;
            this.viewPublishedExamSessionButton.Text = "View published";
            // 
            // examRosterButton
            // 
            this.examRosterButton.AutoSize = true;
            this.examRosterButton.Location = new System.Drawing.Point(583, 3);
            this.examRosterButton.Name = "examRosterButton";
            this.examRosterButton.Size = new System.Drawing.Size(110, 24);
            this.examRosterButton.TabIndex = 5;
            this.examRosterButton.Text = "Student roster";
            // 
            // examAccommodationsButton
            // 
            this.examAccommodationsButton.AutoSize = true;
            this.examAccommodationsButton.Location = new System.Drawing.Point(699, 3);
            this.examAccommodationsButton.Name = "examAccommodationsButton";
            this.examAccommodationsButton.Size = new System.Drawing.Size(110, 24);
            this.examAccommodationsButton.TabIndex = 6;
            this.examAccommodationsButton.Text = "Accommodations and pairs";
            // 
            // examViewDraftButton
            // 
            this.examViewDraftButton.AutoSize = true;
            this.examViewDraftButton.Location = new System.Drawing.Point(815, 3);
            this.examViewDraftButton.Name = "examViewDraftButton";
            this.examViewDraftButton.Size = new System.Drawing.Size(110, 24);
            this.examViewDraftButton.TabIndex = 7;
            this.examViewDraftButton.Text = "View draft";
            // 
            // examMoveStudentButton
            // 
            this.examMoveStudentButton.AutoSize = true;
            this.examMoveStudentButton.Location = new System.Drawing.Point(931, 3);
            this.examMoveStudentButton.Name = "examMoveStudentButton";
            this.examMoveStudentButton.Size = new System.Drawing.Size(110, 24);
            this.examMoveStudentButton.TabIndex = 8;
            this.examMoveStudentButton.Text = "Move / lock student";
            // 
            // examPrintPlanButton
            // 
            this.examPrintPlanButton.AutoSize = true;
            this.examPrintPlanButton.Location = new System.Drawing.Point(1047, 3);
            this.examPrintPlanButton.Name = "examPrintPlanButton";
            this.examPrintPlanButton.Size = new System.Drawing.Size(110, 24);
            this.examPrintPlanButton.TabIndex = 9;
            this.examPrintPlanButton.Text = "Print plan";
            // 
            // examSessionPlanSummary
            // 
            this.examSessionPlanSummary.AutoSize = false;
            this.examSessionPlanSummary.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examSessionPlanSummary.Location = new System.Drawing.Point(15, 150);
            this.examSessionPlanSummary.Name = "examSessionPlanSummary";
            this.examSessionPlanSummary.Size = new System.Drawing.Size(1160, 20);
            this.examSessionPlanSummary.TabIndex = 5;
            // 
            // examSessionPlan
            // 
            this.examSessionPlan.Dock = System.Windows.Forms.DockStyle.Fill;
            this.examSessionPlan.Location = new System.Drawing.Point(15, 176);
            // 
            // 
            // 
            this.examSessionPlan.MasterTemplate.AllowAddNewRow = false;
            this.examSessionPlan.MasterTemplate.AutoGenerateColumns = false;
            this.examSessionPlan.MasterTemplate.AutoSizeColumnsMode = Telerik.WinControls.UI.GridViewAutoSizeColumnsMode.Fill;
            gridViewTextBoxColumn11.FieldName = "Student";
            gridViewTextBoxColumn11.HeaderText = "Student";
            gridViewTextBoxColumn11.Name = "Student";
            gridViewTextBoxColumn12.FieldName = "Name";
            gridViewTextBoxColumn12.HeaderText = "Name";
            gridViewTextBoxColumn12.Name = "Name";
            gridViewTextBoxColumn13.FieldName = "Paper";
            gridViewTextBoxColumn13.HeaderText = "Paper";
            gridViewTextBoxColumn13.Name = "Paper";
            gridViewTextBoxColumn14.FieldName = "Seat";
            gridViewTextBoxColumn14.HeaderText = "Classroom / seat";
            gridViewTextBoxColumn14.Name = "Seat";
            gridViewTextBoxColumn15.FieldName = "Status";
            gridViewTextBoxColumn15.HeaderText = "Status";
            gridViewTextBoxColumn15.Name = "Status";
            this.examSessionPlan.MasterTemplate.Columns.AddRange(new Telerik.WinControls.UI.GridViewDataColumn[] {
            gridViewTextBoxColumn11,
            gridViewTextBoxColumn12,
            gridViewTextBoxColumn13,
            gridViewTextBoxColumn14,
            gridViewTextBoxColumn15});
            this.examSessionPlan.MasterTemplate.ViewDefinition = tableViewDefinition5;
            this.examSessionPlan.Name = "examSessionPlan";
            this.examSessionPlan.ReadOnly = true;
            this.examSessionPlan.ShowGroupPanel = false;
            this.examSessionPlan.Size = new System.Drawing.Size(1160, 1);
            this.examSessionPlan.TabIndex = 6;
            // 
            // seatingStatus
            // 
            this.seatingStatus.AutoSize = false;
            this.seatingStatus.Dock = System.Windows.Forms.DockStyle.Fill;
            this.seatingStatus.Location = new System.Drawing.Point(8, 698);
            this.seatingStatus.Margin = new System.Windows.Forms.Padding(0);
            this.seatingStatus.Name = "seatingStatus";
            this.seatingStatus.Size = new System.Drawing.Size(1034, 24);
            this.seatingStatus.TabIndex = 2;
            // 
            // ExamSeatingArrangement
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(6F, 13F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1050, 730);
            this.Controls.Add(this.seatingLayout);
            this.MinimumSize = new System.Drawing.Size(800, 410);
            this.Name = "ExamSeatingArrangement";
            // 
            // 
            // 
            this.RootElement.ApplyShapeToControl = true;
            this.Text = "Exam Seating Arrangement";
            this.seatingLayout.ResumeLayout(false);
            this.seatingHeader.ResumeLayout(false);
            this.seatingHeader.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.openAdministration)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.reloadWorkspace)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingDescription)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingTabs)).EndInit();
            this.seatingTabs.ResumeLayout(false);
            this.roomPage.ResumeLayout(false);
            this.roomLayout.ResumeLayout(false);
            this.roomLayout.PerformLayout();
            this.roomActions.ResumeLayout(false);
            this.roomActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.roomHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.addRoom)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.removeRoom)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomInstructions)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomGrid)).EndInit();
            this.benchActions.ResumeLayout(false);
            this.benchActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.benchesHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.addBench)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.removeBench)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.benchGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.benchGrid)).EndInit();
            this.bulkLayout.ResumeLayout(false);
            this.bulkLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.bulkHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkRowsLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkRows)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkColumnsLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkColumns)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSeatsLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkSeats)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.bulkAddBenches)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveRooms)).EndInit();
            this.constraintsPage.ResumeLayout(false);
            this.constraintsLayout.ResumeLayout(false);
            this.constraintsLayout.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.constraintsHeading)).EndInit();
            this.constraintsFields.ResumeLayout(false);
            this.constraintsFields.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.benchLimitLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.benchLimit)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatGapLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatGap)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.emptyBenchesLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.emptyBenches)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareSeatsLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareSeats)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareModeLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.spareMode)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomUseLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.roomUse)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.separationHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.separationGrid.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.separationGrid)).EndInit();
            this.constraintOptions.ResumeLayout(false);
            this.constraintOptions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.keepClass)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.spreadPapers)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.preferNearby)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.preserveAssignments)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveConstraints)).EndInit();
            this.generatePage.ResumeLayout(false);
            this.sessionLayout.ResumeLayout(false);
            this.sessionLayout.PerformLayout();
            this.sessionFields.ResumeLayout(false);
            this.sessionFields.PerformLayout();
            this.savedExamSessionPanel.ResumeLayout(false);
            this.savedExamSessionPanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.savedExamSessionLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.savedExamSession)).EndInit();
            this.examSessionNamePanel.ResumeLayout(false);
            this.examSessionNamePanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionNameLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionName)).EndInit();
            this.examSessionStartPanel.ResumeLayout(false);
            this.examSessionStartPanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionStartLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionStart)).EndInit();
            this.examSessionEndPanel.ResumeLayout(false);
            this.examSessionEndPanel.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionEndLabel)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionEnd)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.newExamSessionButton)).EndInit();
            this.sessionRoomBox.ResumeLayout(false);
            this.sessionGroupActions.ResumeLayout(false);
            this.sessionGroupActions.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.examGroupHeading)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.addExamGroupButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.removeExamGroupButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionGroups.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionGroups)).EndInit();
            this.sessionCommands.ResumeLayout(false);
            this.sessionCommands.PerformLayout();
            ((System.ComponentModel.ISupportInitialize)(this.checkExamSessionButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.saveExamSessionButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.generateExamSessionButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.publishExamSessionButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.viewPublishedExamSessionButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examRosterButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examAccommodationsButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examViewDraftButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examMoveStudentButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examPrintPlanButton)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionPlanSummary)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionPlan.MasterTemplate)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.examSessionPlan)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this.seatingStatus)).EndInit();
            ((System.ComponentModel.ISupportInitialize)(this)).EndInit();
            this.ResumeLayout(false);

    }
}
